/**
 * Fase VC2 (`docs/fem3d/viento-cubiertas.md` §8), el viento de los faldones y de las fachadas:
 * 1. los coeficientes, contra valores leídos aparte del Anejo D.3;
 * 2. lo que recibe cada pieza, contra una cuenta por fuerza bruta escrita aquí con las figuras de la norma;
 * 3. el equilibrio con las reacciones, también con un forjado debajo y lo que baja por el pie de las fachadas;
 * 4. girar la cubierta 90° cambia X por Y, y darle la vuelta no cambia nada;
 * 5. los coeficientes a mano, lo que no se admite y los avisos;
 * 6. el segundo orden no da por inestable una cubierta de la que tira el viento.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { calcular } from "../motor/calcular.ts";
import { coeficienteExposicion } from "../normas/cteViento.ts";
import { coeficiente, coeficienteFachada, cpeArea, D5_ALTO, D5_BAJO, D5_LATERAL, D6_PARALELA, D6_PERPENDICULAR } from "../normas/cteVientoCubiertas.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { conCaras, dosAguas, girado90, sobreForjado, unAgua } from "../pruebas/cubiertasViento.ts";
import { cubiertaParYNudillo } from "../pruebas/barras.ts";
import { compilar } from "./compilar.ts";
import { Consultas } from "./consultas.ts";
import { geometriaFachada, repartirFachada } from "./fachadas.ts";
import type { CargaFisica, ModeloFisico, Vec2 } from "./fisico.ts";
import { calcularViento, resolverViento, type VientoCalculado } from "./viento.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const viento = (m: ModeloFisico): VientoCalculado => {
  const v = calcularViento(m)!;
  expect(v.errores).toEqual([]);
  return v.viento!;
};
/** La fuerza de unas cargas repartidas, por pieza. */
function porPieza(cs: readonly CargaFisica[], caso: string, de?: string): Map<string, [number, number, number]> {
  const r = new Map<string, [number, number, number]>();
  for (const c of cs) {
    if (c.caso !== caso || (c.tipo !== "barra" && c.tipo !== "viga" && c.tipo !== "pilar") || (de && !c.id.startsWith(`${caso}@${de}:`))) continue;
    const id = c.tipo === "barra" ? c.barra : c.tipo === "viga" ? c.viga : c.pilar;
    const L = c.hasta! - c.desde!;
    const a = r.get(id) ?? [0, 0, 0];
    r.set(id, a.map((x, i) => x + ((c.q[i]! + (c.qb ?? c.q)[i]!) / 2) * L) as [number, number, number]);
  }
  return r;
}

describe("los coeficientes del Anejo D.3", () => {
  it("las casillas, en sus dos áreas, y entre dos pendientes, lineales", () => {
    expect(coeficiente(D6_PERPENDICULAR, "F", 30, "succion")).toEqual([-0.5, -1.5]);
    expect(coeficiente(D6_PERPENDICULAR, "H", 45, "presion")).toEqual([0.6, 0.6]);
    expect(coeficiente(D6_PARALELA, "G", 15, "succion")).toEqual([-1.3, -2]);
    expect(coeficiente(D5_BAJO, "H", 30, "presion")).toEqual([0.4, 0.4]);
    expect(coeficiente(D5_ALTO, "F", 15, "succion")).toEqual([-2.5, -2.8]);
    expect(coeficiente(D5_LATERAL, "Fsup", 15, "succion")).toEqual([-2.4, -2.9]);
    const c = coeficiente(D5_BAJO, "F", 20, "succion")!;
    expect(c[0]).toBeCloseTo(-0.9 + 0.4 / 3, 12);
    expect(c[1]).toBeCloseTo(-2 + 0.5 / 3, 12);
    // A 60° barlovento sólo tiene presión
    expect(coeficiente(D6_PERPENDICULAR, "F", 50, "succion")).toBeNull();
  });
  it("el área de influencia, logarítmica entre 1 y 10 m² (D.4)", () => {
    expect(cpeArea([-0.5, -1.5], 1)).toBe(-1.5);
    expect(cpeArea([-0.5, -1.5], 30)).toBe(-0.5);
    expect(cpeArea([-0.5, -1.5], Math.sqrt(10))).toBeCloseTo(-1, 12);
  });
  it("las fachadas (tabla D.3), por h/d y área", () => {
    expect(coeficienteFachada("D", 1, 10)).toBe(0.8);
    expect(coeficienteFachada("D", 0.25, 12)).toBe(0.7);
    expect(coeficienteFachada("E", 5, 1)).toBe(-0.7);
    expect(coeficienteFachada("A", 1, 10)).toBe(-1.2);
    expect(coeficienteFachada("E", 0.625, 10)).toBeCloseTo(-0.4, 12);
  });
});

/** Cuadrícula de paso `n` partes en un rectángulo: [punto, área]. */
function* celdas(x0: number, x1: number, y0: number, y1: number, nx: number, ny: number): Generator<[number, number, number]> {
  const [dx, dy] = [(x1 - x0) / nx, (y1 - y0) / ny];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) yield [x0 + (i + 0.5) * dx, y0 + (j + 0.5) * dy, dx * dy];
}
/** A quién va una carga en `s`, entre apoyos ordenados: la regla de la palanca (y el vuelo, con los dos primeros). */
function palanca(ap: readonly (readonly [string, number])[], s: number): [string, number][] {
  let k = ap.findIndex((a) => a[1] > s);
  k = k < 0 ? ap.length - 1 : Math.max(1, k);
  const [[a, sa], [b, sb]] = [ap[k - 1]!, ap[k]!];
  const t = (s - sa) / (sb - sa);
  return [[a, 1 - t], [b, t]];
}

describe("lo que recibe cada pieza, por fuerza bruta", () => {
  it("dos aguas, de frente y a lo largo, con los aleros de los hastiales", () => {
    const m = dosAguas();
    const v = viento(m);
    const cs = resolverViento(m).modelo.cargas!;
    const qe = 0.42 * coeficienteExposicion(5, "IV");
    const tan = 2 / 3;
    const crece = Math.hypot(1, tan);
    const alfa = (Math.atan(tan) * 180) / Math.PI;
    const inf = v.caras!.caras.find((c) => c.id === "FA1")!.influencia;
    // El faldón de la izquierda: x de 0 a 3, y de −0,5 a 9,5. El recinto, de 0 a 6 × 0 a 9
    // (los durmientes y la hilera acaban en los hastiales: el alero es de las dos correas)
    const ap = [["D", 0], ["CO10", 1], ["CO24", 2.4], ["HI", 3]] as const;
    const A = (id: string) => inf[id === "D" ? "D1" : id]!;
    const enFachada = (y: number, z: "D" | "E" | "AB", d: number, a: number): number => {
      if (y >= 0 && y <= 9) return 0;
      return z === "AB" ? coeficienteFachada(d < 0.9 ? "A" : "B", 5 / 6, a) : coeficienteFachada(z, 5 / 9, a);
    };
    const comprobar = (caso: string, cpe: (x: number, y: number, a: number) => number) => {
      const R = new Map<string, number>();
      for (const [x, y, dA] of celdas(0, 3, -0.5, 9.5, 600, 1000))
        for (const [id, w] of palanca(y > 0 && y < 9 ? ap : ap.slice(1, 3), x)) R.set(id, (R.get(id) ?? 0) + w * dA * crece * qe * cpe(x, y, A(id)));
      const suyas = porPieza(cs, caso, "FA1");
      const D = ["D1", "D2", "D3"].reduce((s, id) => s + (suyas.get(id)?.[2] ?? 0), 0);
      // La presión empuja hacia abajo y hacia +X: la normal hacia arriba es (−tan, 0, 1)/crece
      for (const [id, r] of R) {
        const z = id === "D" ? D : suyas.get(id)![2];
        expect(Math.abs(z + r / crece), `${caso} ${id}: ${z} y ${-r / crece}`).toBeLessThan(0.012 * Math.max(...[...R.values()].map(Math.abs)));
        if (id !== "D") expect(suyas.get(id)![0]).toBeCloseTo(-z * tan, 9);
      }
    };
    // De frente, e = min(10; 2 · 5) = 10: F y G hasta 1 m del alero, F en 2,5 m de los extremos. Debajo del alero
    // del hastial, las laterales: el edificio mide 6 × 9, e = 9, la A llega a 0,9 m
    for (const [caso, signo] of [["W+X1", "succion"], ["W+X2", "presion"]] as const)
      comprobar(caso, (x, y, a) => cpeArea(coeficiente(D6_PERPENDICULAR, x < 1 ? (y < 2 || y > 7 ? "F" : "G") : "H", alfa, signo)!, a) - enFachada(y, "AB", x, a));
    // A sotavento: la J, 1 m junto a la cumbrera; el viento viene de x = 6
    comprobar("W-X1", (x, y, a) => cpeArea(coeficiente(D6_PERPENDICULAR, x > 2 ? "J" : "I", alfa, "succion")!, a) - enFachada(y, "AB", 6 - x, a));
    // A lo largo, e = min(6; 10) = 6: F y G en 0,6 m, F en 1,5 m del alero, H hasta 3 m
    comprobar("W+Y", (x, y, a) => cpeArea(coeficiente(D6_PARALELA, y + 0.5 < 0.6 ? (x < 1.5 ? "F" : "G") : y + 0.5 < 3 ? "H" : "I", alfa, "succion")!, a) - enFachada(y, y < 0 ? "D" : "E", 0, a));
  });

  it("un agua, con aleros por los dos lados: contra el bajo, contra el alto y a lo largo", () => {
    const m = conCaras(unAgua(20, 0.6));
    const v = viento(m);
    expect(v.casos).toEqual(["W+X1", "W+X2", "W-X", "W+Y", "W-Y"]);
    const cs = resolverViento(m).modelo.cargas!;
    const tan = Math.tan(Math.PI / 9);
    const h = 3 + 6.6 * tan;
    const qe = 0.42 * coeficienteExposicion(h, "IV");
    const inf = v.caras!.caras.find((c) => c.id === "FA1")!.influencia;
    const ap = [["PR1", 0], ["PR2", 3], ["PR3", 6], ["PR4", 9]] as const;
    const comprobar = (caso: string, cpe: (x: number, y: number, a: number) => number) => {
      const R = new Map<string, number>();
      for (const [x, y, dA] of celdas(-0.6, 6.6, 0, 9, 1440, 900)) for (const [id, w] of palanca(ap, y)) R.set(id, (R.get(id) ?? 0) + w * dA * qe * cpe(x, y, inf[id]!));
      const suyas = porPieza(cs, caso, "FA1");
      for (const [id, r] of R) expect(Math.abs(suyas.get(id)![2] + r), `${caso} ${id}: ${suyas.get(id)![2]} y ${-r}`).toBeLessThan(0.005 * Math.max(...[...R.values()].map(Math.abs)));
    };
    // e = min(9; 2h) = 9; el recinto, de 6 × 9: h/d = h/6 de frente y h/9 a lo largo
    const debajo = (x: number, y: number, a: number, w: "X" | "Y", s: 1 | -1): number => {
      if (x >= 0 && x <= 6) return 0;
      if (w === "X") return coeficienteFachada(x < 0 === s > 0 ? "D" : "E", h / 6, a);
      const d = s > 0 ? y : 9 - y;
      return coeficienteFachada(d < 0.6 ? "A" : d < 6 ? "B" : "C", h / 9, a);
    };
    const FG = (y: number) => (y < 2.25 || y > 6.75 ? "F" : "G");
    comprobar("W+X1", (x, y, a) => cpeArea(coeficiente(D5_BAJO, x + 0.6 < 0.9 ? FG(y) : "H", 20, "succion")!, a) - debajo(x, y, a, "X", 1));
    comprobar("W+X2", (x, y, a) => cpeArea(coeficiente(D5_BAJO, x + 0.6 < 0.9 ? FG(y) : "H", 20, "presion")!, a) - debajo(x, y, a, "X", 1));
    comprobar("W-X", (x, y, a) => cpeArea(coeficiente(D5_ALTO, 6.6 - x < 0.9 ? FG(y) : "H", 20, "succion")!, a) - debajo(x, y, a, "X", -1));
    // A lo largo, b = 7,2 con los aleros: e = 7,2
    const lateral = (d: number, x: number) => (d < 0.72 ? (x + 0.6 < 1.8 ? "Finf" : x + 0.6 > 5.4 ? "Fsup" : "G") : d < 3.6 ? "H" : "I");
    comprobar("W+Y", (x, y, a) => cpeArea(coeficiente(D5_LATERAL, lateral(y, x), 20, "succion")!, a) - debajo(x, y, a, "Y", 1));
    comprobar("W-Y", (x, y, a) => cpeArea(coeficiente(D5_LATERAL, lateral(9 - y, x), 20, "succion")!, a) - debajo(x, y, a, "Y", -1));
  });

  it("la fachada de abajo arriba: la mitad al pie y la mitad al durmiente; de lado, por zonas", () => {
    const m = dosAguas();
    const cs = resolverViento(m).modelo.cargas!;
    const qe = 0.42 * coeficienteExposicion(5, "IV");
    // FC4 es la de x = 0, de 9 × 3 m, a barlovento con +X: D con h/d = 5/6 y 4,5 m² por durmiente
    const D = coeficienteFachada("D", 5 / 6, 4.5);
    const f4 = porPieza(cs, "W+X1", "FC4");
    for (const id of ["D1", "D2", "D3"]) expect(f4.get(id)![0]).toBeCloseTo(qe * D * 3 * 1.5, 9);
    // Con +Y es una lateral: el edificio mide 6 de ancho, e = 6: A hasta 0,6 y B hasta 6
    const c = (z: "A" | "B" | "C") => coeficienteFachada(z, 5 / 9, 4.5);
    const f4y = porPieza(cs, "W+Y", "FC4");
    expect(f4y.get("D1")![0]).toBeCloseTo(qe * 1.5 * (0.6 * c("A") + 2.4 * c("B")), 9);
    expect(f4y.get("D3")![0]).toBeCloseTo(qe * 1.5 * 3 * c("C"), 9);
    // Entre todas, lo que dicen las caras menos el pie: la mitad del rectángulo del hastial y lo que toque a los pares
    const g = geometriaFachada(m, m.fachadas![0]!);
    const r = g.ok ? repartirFachada(g.valor) : null;
    expect(r?.ok && r.tramos.reduce((s, t) => s + ((t.qa + t.qb) / 2) * (t.hasta - t.desde), 0)).toBeCloseTo(24, 9);
  });
});

/** La fuerza de todas las cargas de un caso en sus piezas. */
const suma = (cs: readonly CargaFisica[], caso: string): number[] => [...porPieza(cs, caso).values()].reduce<number[]>((a, x) => a.map((y, j) => y + x[j]!), [0, 0, 0]);
function calculado(m: ModeloFisico) {
  const c = compilar(m);
  if (!c.valido) throw new Error(JSON.stringify(c.diagnosticos.filter((d) => d.severidad === "error").slice(0, 3)));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos.slice(0, 3)));
  return { r, q: new Consultas(m, c, r.casos as never) };
}

describe("el equilibrio", () => {
  it("de las cargas y las caras: lo que no llega a las piezas baja por el pie al suelo", () => {
    for (const m of [dosAguas(), conCaras(unAgua())]) {
      const v = viento(m);
      const cs = resolverViento(m).modelo.cargas!;
      v.caras!.variantes.forEach((va, i) => {
        const S = suma(cs, va.casos[0]!);
        const F = v.caras!.caras.reduce((a, c) => a.map((y, j) => y + c.casos[i]!.F[j]!), [0, 0, 0]);
        expect(S[2]).toBeCloseTo(F[2]!, 9);
        expect(Math.abs(S[0]!)).toBeLessThanOrEqual(Math.abs(F[0]!) + 1e-9);
      });
    }
  });
  it("sobre un forjado, el pie de los hastiales va al diafragma, con su momento", () => {
    const m = sobreForjado();
    const v = viento(m);
    const cs = resolverViento(m).modelo.cargas!;
    v.caras!.variantes.forEach((va, i) => {
      const caso = va.casos[0]!;
      const pie = cs.find((c) => c.id === `${caso}@pie:N1`)! as Extract<CargaFisica, { tipo: "puntual" }>;
      const S = suma(cs, caso);
      const F = v.caras!.caras.reduce((a, c) => a.map((y, j) => y + c.casos[i]!.F[j]!), [0, 0, 0]);
      for (const j of [0, 1]) expect(S[j]! + pie.F![j]!).toBeCloseTo(F[j]!, 9);
      // El par de los dos hastiales: con +X, cada uno tira hacia fuera con las mismas zonas, y con ±Y van por x = 3 (simétrico)
      const mitad = (id: string) => v.caras!.caras.find((c) => c.id === id)!.casos[i]!.F[1];
      if (va.sentido[1] === "Y") expect(pie.F![1]).toBeLessThan(Math.abs(mitad("FC1") + mitad("FC2")));
    });
  });
  it("con las reacciones del cálculo, a 1e-9", () => {
    for (const m of [dosAguas(), sobreForjado(), conCaras(unAgua())]) {
      const { r, q } = calculado(m);
      const cs = resolverViento(m).modelo.cargas!;
      for (const caso of viento(m).casos) {
        const k = q.fisico.casos.findIndex((x) => x.id === caso);
        const S = suma(cs, caso);
        for (const p of cs) if (p.tipo === "puntual" && p.caso === caso) for (const j of [0, 1, 2]) S[j]! += p.F![j]!;
        const F = r.casos[k]!.cargas.F;
        for (const j of [0, 1, 2]) expect(Math.abs(F[j]! - S[j]!), `${caso} ${j}`).toBeLessThan(1e-9 * 100);
      }
    }
  });
});

describe("la geometría no manda", () => {
  const girar: Record<string, string> = { "+X": "+Y", "+Y": "-X", "-X": "-Y", "-Y": "+X" };
  it("girada 90°, el viento según X pasa a ser según Y", () => {
    for (const m of [dosAguas(), conCaras(unAgua(20, 0.6)), sobreForjado()]) {
      const [a, b] = [m, girado90(m)].map((x) => ({ v: viento(x), cs: resolverViento(x).modelo.cargas! })) as [{ v: VientoCalculado; cs: CargaFisica[] }, { v: VientoCalculado; cs: CargaFisica[] }];
      for (const va of a.v.caras!.variantes) {
        const vb = b.v.caras!.variantes.find((x) => x.sentido === girar[va.sentido] && x.nombre === va.nombre)!;
        const [pa, pb] = [porPieza(a.cs, va.casos[0]!), porPieza(b.cs, vb.casos[0]!)];
        for (const [id, f] of pa) {
          const g = pb.get(id) ?? [0, 0, 0];
          expect(g[0]).toBeCloseTo(-f[1], 8);
          expect(g[1]).toBeCloseTo(f[0], 8);
          expect(g[2]).toBeCloseTo(f[2], 8);
        }
      }
    }
  });
  it("es simétrica: −X da en un faldón lo que +X en el otro", () => {
    const m = dosAguas();
    const cs = resolverViento(m).modelo.cargas!;
    for (let n = 1; n <= 4; n++) {
      const [a, b] = [porPieza(cs, `W+X${n}`), porPieza(cs, `W-X${n}`)];
      for (const [p, q] of [["CO10", "CO50"], ["CO24", "CO36"], ["D1", "D4"], ["D2", "D5"]] as const) {
        expect(b.get(q)![0]).toBeCloseTo(-a.get(p)![0], 9);
        expect(b.get(q)![2]).toBeCloseTo(a.get(p)![2], 9);
      }
    }
  });
  it("girada 30°, cada sentido toma la tabla del eje más cercano y la fuerza sigue a la cara", () => {
    const m = dosAguas();
    const [c, s] = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)];
    const g = (p: readonly number[]): Vec2 => [c * p[0]! - s * p[1]!, s * p[0]! + c * p[1]!];
    const xy = <T extends { x: number; y: number }>(p: T): T => ((q) => ({ ...p, x: q[0], y: q[1] }))(g([p.x, p.y]));
    const f = cubiertaParYNudillo();
    const r = conCaras({ ...f, pilares: f.pilares!.map((p) => ({ ...xy(p), giro: 30 })), vigas: f.vigas!.map((v) => ({ ...v, puntos: v.puntos.map(g) })), barras: f.barras!.map((b) => ({ ...b, inicio: xy(b.inicio), fin: xy(b.fin) })) });
    const [v, w] = [viento(m), viento(r)];
    expect(w.casos).toEqual(v.casos);
    const total = (x: VientoCalculado, i: number) => x.caras!.caras.reduce((a, k) => a.map((y, j) => y + k.casos[i]!.F[j]!), [0, 0, 0]);
    v.casos.forEach((_, i) => {
      const [a, b] = [total(v, i), total(w, i)];
      expect(b[0]).toBeCloseTo(c * a[0]! - s * a[1]!, 6);
      expect(b[1]).toBeCloseTo(s * a[0]! + c * a[1]!, 6);
      expect(b[2]).toBeCloseTo(a[2]!, 6);
    });
  });
});

/** Los puntos de la derecha de la cumbrera, bajando con `tan` desde ella. */
const baja = <T extends { x: number; dz?: number }>(p: T, tan: number): T => (p.x > 3 ? { ...p, dz: 2 - (p.x - 3) * tan } : p);

describe("a mano, y lo que no se admite", () => {
  it("un coeficiente a mano vale en toda la cara y sólo en su sentido", () => {
    const m0 = dosAguas();
    const m: ModeloFisico = { ...m0, faldones: m0.faldones!.map((f) => (f.id === "FA1" ? { ...f, cpe: { "+X": -1 } } : f)) };
    const v = viento(m);
    // Barlovento ya no tiene dos signos: con +X quedan los dos de sotavento
    expect(v.caras!.variantes.filter((x) => x.sentido === "+X").length).toBe(2);
    expect(v.caras!.variantes.filter((x) => x.sentido === "-X").length).toBe(4);
    const c = v.caras!.caras.find((x) => x.id === "FA1")!;
    expect(c.casos[0]).toMatchObject({ aMano: true, tabla: "a mano" });
    expect(c.casos[0]!.F[2]).toBeCloseTo(c.qe * 30, 9);
  });
  it("un coeficiente que no es un número, o casi plana junto a otra inclinada", () => {
    const m = conCaras(unAgua());
    expect(calcularViento({ ...m, faldones: m.faldones!.map((f) => ({ ...f, cpe: { "+X": Number.NaN } })) })!.errores[0]!.codigo).toBe("viento/cpe");
    // A dos aguas, con la de la derecha a 3°
    const d = dosAguas();
    const tan = Math.tan(Math.PI / 60);
    const casi: ModeloFisico = { ...d, barras: d.barras!.map((b) => ({ ...b, inicio: baja(b.inicio, tan), fin: baja(b.fin, tan) })), faldones: d.faldones!.map((f) => (f.apoya.includes("CO36") ? { ...f, apoya: ["CO36", "CO50"] } : f)) };
    expect(calcularViento(casi)!.errores[0]!.codigo).toBe("viento/faldon-casi-plano");
    const cpe = { "+X": -0.7, "-X": -0.7, "+Y": -0.7, "-Y": -0.7 };
    expect(calcularViento({ ...casi, faldones: casi.faldones!.map((f) => (f.apoya.includes("CO36") ? { ...f, cpe } : f)) })!.errores).toEqual([]);
  });
  it("sin fachadas, el error de siempre con su remedio; con una de menos, también es un error", () => {
    const m = dosAguas();
    const { fachadas, ...sin } = m;
    expect(calcularViento(sin)!.errores[0]).toMatchObject({ codigo: "viento/planta-sin-diafragma", mensaje: expect.stringContaining("«Cubierta ligera»") });
    const v = calcularViento({ ...m, fachadas: fachadas!.slice(1) })!;
    expect(v.errores.map((a) => a.codigo)).toEqual(["viento/fachadas-abiertas"]);
    expect(v.errores[0]!.mensaje).toContain("de (0; 0) a (6; 0)");
  });
  it("un muro que cierra un lado: ahí no va una fachada, y se avisa de que su viento no está", () => {
    const f = dosAguas();
    const oeste = f.fachadas!.find((x) => x.apoya?.includes("D1"))!;
    const m: ModeloFisico = { ...f, muros: [{ id: "M1", puntos: [[0, 0], [0, 9]], desde: "C", hasta: "N1", espesor: 0.2, material: "HA-25" }], fachadas: f.fachadas!.filter((x) => x !== oeste) };
    const v = calcularViento(m)!;
    expect(v.errores).toEqual([]);
    expect(v.avisos.map((a) => [a.codigo, a.ids])).toEqual([["viento/muro-sin-viento", ["N1", "M1"]]]);
  });

  it("una fachada que no sujeta nada arriba, fuera de su plano o contra un forjado rígido", () => {
    const m = dosAguas();
    const con = (x: object) => geometriaFachada(m, { ...m.fachadas![3]!, ...x });
    const g = con({ apoya: ["D1"] });
    expect(g.ok && repartirFachada(g.valor)).toMatchObject({ ok: false, problema: { codigo: "fachada/sin-apoyo" } });
    expect(con({ apoya: ["D1", "D2", "D3", "HI"] })).toMatchObject({ ok: false, problema: { codigo: "fachada/fuera-de-su-plano" } });
    const r = sobreForjado();
    expect(geometriaFachada(r, { ...r.fachadas![0]!, desde: "C" })).toMatchObject({ ok: false, problema: { codigo: "fachada/planta-rigida" } });
  });
  it("una entreplanta que sólo llega a parte de la nave: las fachadas pasan por delante, y su viento no se cuenta dos veces", () => {
    const base = cubiertaParYNudillo();
    /** La nave de 6 × 9 con un forjado a 1,5 m entre y = y0 e y = y1. */
    const nave = (y0: number, y1: number): ModeloFisico =>
      conCaras({
        ...base,
        plantas: [base.plantas[0]!, { id: "EN", altura: 1.5, diafragma: "rigido" }, { ...base.plantas[1]!, altura: 1.5 }],
        losas: [{ id: "LE", planta: "EN", contorno: [[0, y0], [6, y0], [6, y1], [0, y1]], espesor: 0.2, material: "HA-25" }],
      });
    // En medio, no llega a los hastiales y sólo a un trozo de los aleros: las cuatro, desde el suelo
    const m = nave(3, 6);
    expect(m.fachadas!.map((f) => f.desde)).toEqual(["C", "C", "C", "C"]);
    const g = geometriaFachada(m, m.fachadas!.find((f) => f.puntos[0][0] === 6 && f.puntos[1][0] === 6)!);
    expect(g.ok && g.valor.porDelante).toEqual(["EN"]);
    const v = viento(m);
    // Todo lo recogen ellas: la entreplanta no lleva nada, y las caras llevan lo de la nave sin entreplanta
    expect([...v.x.plantas, ...v.y.plantas]).toEqual([]);
    const F = (w: VientoCalculado) => w.caras!.caras.filter((c) => c.tipo === "fachada").map((c) => c.casos.map((x) => x.F));
    expect(F(v)).toEqual(F(viento(conCaras(base))));
    expect(v.caras!.caras.find((c) => c.tipo === "fachada")!.decisiones.some((d) => d.que === "Pasa por delante de EN")).toBe(true);
    const c = compilar(m);
    expect(c.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.mensaje)).toEqual([]);
    // Hasta un hastial, ése arranca de ella (la recorre entera), y los otros tres siguen desde el suelo
    const h = nave(0, 3);
    const deHastial = (f: { puntos: readonly Vec2[] }) => f.puntos.every((p) => Math.abs(p[1]) < 0.01);
    expect(h.fachadas!.map((f) => (deHastial(f) ? "hastial " : "") + f.desde).sort()).toEqual(["C", "C", "C", "hastial EN"]);
    expect(calcularViento(h)!.errores).toEqual([]);
    // Según Y, por delante lleva lo de la pared que arranca de ella; según X, nada
    expect(viento(h).x.plantas).toEqual([]);
    expect(viento(h).y.plantas.map((p) => p.planta)).toEqual(["EN"]);
    // Entera, como siempre: ninguna puede pasar por delante
    const entera = nave(0, 9);
    expect(entera.fachadas!.map((f) => f.desde)).toEqual(["EN", "EN", "EN", "EN"]);
    expect(geometriaFachada(entera, { ...entera.fachadas![0]!, desde: "C" })).toMatchObject({ ok: false, problema: { codigo: "fachada/planta-rigida" } });
  });
  it("sin faldones ni fachadas, los ocho casos de antes", () => {
    const { faldones: _f, fachadas: _g, ...m } = sobreForjado();
    expect(viento(m).casos).toEqual(["W+X+e", "W+X-e", "W-X+e", "W-X-e", "W+Y+e", "W+Y-e", "W-Y+e", "W-Y-e"]);
    expect(viento(m).caras).toBeUndefined();
  });
});

describe("el segundo orden", () => {
  it("un viento que tira de la cubierta toma el índice de la imperfección, y no da inestable en falso", () => {
    const { q } = calculado(dosAguas({ zona: "C", aspereza: "II" }));
    const so = q.segundoOrden();
    expect(so.valido).toBe(true);
    if (!so.valido) return;
    const hs = so.valor.hipotesis;
    const w = hs.filter((h) => h.caso.startsWith("W"));
    expect(w).toHaveLength(10);
    for (const h of w) {
      const imp = hs.filter((x) => x.caso.startsWith(`IMP-${h.caso[2]}`));
      expect(h.referencia).toMatch(new RegExp(`^IMP-${h.caso[2]}`));
      for (const g of so.valor.gravitatorios) expect(h.C[g]).toBe(Math.max(...imp.map((x) => x.C[g]!)));
    }
    const cs = q.combinaciones();
    expect(cs.valido).toBe(true);
  });
});
