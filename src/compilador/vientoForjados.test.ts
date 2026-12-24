/**
 * El viento por zonas de los forjados inclinados (`docs/fem3d/viento-cubiertas.md` §12).
 * 1. lo que recibe cada faldón, en fuerza y en momento, por fuerza bruta: las figuras de las tablas D.5 y D.6 y los
 *    aleros, escritos otra vez aquí, sumados punto a punto;
 * 2. lo mismo ya en el modelo que se calcula, en viguetas y en losa, y el equilibrio con las reacciones;
 * 3. el empuje horizontal de la planta: sólo las paredes;
 * 4. qué forjados son cubierta y cuáles no; las formas que la norma no da;
 * 5. la malla de la losa no cambia por las zonas; girar 90°.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { calcular } from "../motor/calcular.ts";
import { coeficienteExposicion } from "../normas/cteViento.ts";
import { coeficienteFachada, cpeArea } from "../normas/cteVientoCubiertas.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { cubierta, cubiertaConAcciones, piramide } from "../pruebas/cubiertas.ts";
import { valido } from "../pruebas/metamorficasFisicas.ts";
import { resultanteAnalitica } from "./cargas.ts";
import { compilar } from "./compilar.ts";
import type { CargaFisica, Losa, ModeloFisico, PanoUnidireccional, Vec2 } from "./fisico.ts";
import { calcularViento, resolverViento, type VientoCalculado } from "./viento.ts";
import { calcularVientoCaras } from "./vientoCaras.ts";
import { forjadosCubierta } from "./vientoForjados.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const viento = (m: ModeloFisico): VientoCalculado => {
  const v = calcularViento(m)!;
  expect(v.errores).toEqual([]);
  return v.viento!;
};
const sinSismo = (f: ModeloFisico): ModeloFisico => ({ ...f, acciones: { ...f.acciones, sismo: undefined } }) as ModeloFisico;
type V6 = [number, number, number, number, number, number];

const [LARGO, FONDO, ALTO] = [12, 8, 3];
/**
 * Una casa de 12 × 8 m con la cumbrera según X y un forjado horizontal a 3 m; la cubierta, a dos aguas (o a una) con
 * `vuelo` de alero, en viguetas o en losa, que nace a 6 m.
 */
function casa(o: { p?: number; vuelo?: number; aguas?: 1 | 2; losa?: boolean } = {}): ModeloFisico {
  const { p = 0.3, vuelo = 0, aguas = 2, losa = false } = o;
  const M = aguas === 2 ? FONDO / 2 : FONDO;
  const [x0, x1] = [-vuelo, LARGO + vuelo];
  const caja = (a: number, b: number): Vec2[] => [[x0, a], [x1, a], [x1, b], [x0, b]];
  const plano = (y0: number, y1: number): Losa["plano"] => [{ x: 0, y: y0 }, { x: 0, y: y1, dz: p * Math.abs(y1 - y0) }];
  const pano = (id: string, planta: string, contorno: Vec2[], pl?: Losa["plano"]): PanoUnidireccional => ({ id, planta, contorno, direccion: 90, intereje: 0.6, seccion: "vg", pp: 1, ...(pl ? { plano: pl } : {}) });
  const faldon = (id: string, a: number, b: number, pl: Losa["plano"]) => (losa ? { id, planta: "N2", contorno: caja(a, b), material: "H", espesor: 0.2, eje1: 0, plano: pl } : pano(id, "N2", caja(a, b), pl));
  const cub = aguas === 2 ? [faldon("A", -vuelo, M, plano(0, M)), faldon("B", M, FONDO + vuelo, plano(FONDO, M))] : [faldon("A", -vuelo, FONDO + vuelo, plano(0, FONDO))];
  const ys = aguas === 2 ? [0, M, FONDO] : [0, FONDO / 2, FONDO];
  return {
    plantas: [{ id: "N2", altura: null }, { id: "N1", altura: ALTO }, { id: "N0", altura: ALTO }],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }],
    secciones: [
      { id: "p", material: "H", forma: "rectangular", b: 0.3, h: 0.3 },
      { id: "v", material: "H", forma: "rectangular", b: 0.3, h: 0.4 },
      { id: "vg", material: "H", forma: "rectangular", b: 0.12, h: 0.2 },
    ],
    pilares: ys.flatMap((y, j) => [0, 6, 12].map((x, i) => ({ id: `P${3 * j + i + 1}`, x, y, desde: "N0", hasta: "N2", seccion: "p" }))),
    vigas: ["N1", "N2"].flatMap((planta) => [...ys.map((y, j) => ({ id: `VX${j}-${planta}`, planta, puntos: (planta === "N2" ? [[x0, y], [x1, y]] : [[0, y], [LARGO, y]]) as Vec2[], seccion: "v" })), ...[0, 6, 12].map((x, j) => ({ id: `VY${j}-${planta}`, planta, puntos: [[x, 0], [x, FONDO]] as Vec2[], seccion: "v" }))]),
    losas: losa ? (cub as Losa[]) : [],
    panos: [pano("F1", "N1", [[0, 0], [LARGO, 0], [LARGO, FONDO], [0, FONDO]]), ...(losa ? [] : (cub as PanoUnidireccional[]))],
    casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }],
    cargas: [],
    acciones: { viento: { zona: "B", aspereza: "III" }, imperfeccion: { aplicar: false } },
  };
}

/** La D.6 a 15° y a 30°, y la D.5 igual, sólo las casillas que hacen falta (cpe,10 y cpe,1; succión y presión). */
type Celda = [s10: number, s1: number, p10: number, p1: number];
const TABLA: Record<string, Record<string, [Celda, Celda]>> = {
  // a 15° y a 30°
  "D6a": {
    F: [[-0.9, -2, 0.2, 0.2], [-0.5, -1.5, 0.7, 0.7]],
    G: [[-0.8, -1.5, 0.2, 0.2], [-0.5, -1.5, 0.7, 0.7]],
    H: [[-0.3, -0.3, 0.2, 0.2], [-0.2, -0.2, 0.4, 0.4]],
    I: [[-0.4, -0.4, 0, 0], [-0.4, -0.4, 0, 0]],
    J: [[-1, -1.5, 0, 0], [-0.5, -0.5, 0, 0]],
  },
  "D6b": {
    F: [[-1.3, -2, -1.3, -2], [-1.1, -1.5, -1.1, -1.5]],
    G: [[-1.3, -2, -1.3, -2], [-1.4, -2, -1.4, -2]],
    H: [[-0.6, -1.2, -0.6, -1.2], [-0.8, -1.2, -0.8, -1.2]],
    I: [[-0.5, -0.5, -0.5, -0.5], [-0.5, -0.5, -0.5, -0.5]],
  },
};
const P = 0.3;
const alfa = (Math.atan(P) * 180) / Math.PI;
const cp = (t: string, z: string, presion: boolean, A: number): number => {
  const [a, b] = TABLA[t]![z]!;
  const f = (alfa - 15) / 15;
  const k = (i: number) => a[i]! + f * (b[i]! - a[i]!);
  const w = A >= 10 ? 1 : A <= 1 ? 0 : Math.log10(A);
  return presion ? k(3) + w * (k(2) - k(3)) : k(1) + w * (k(0) - k(1));
};

/**
 * La resultante del viento en la cubierta de `casa`, punto a punto. `s`, el sentido: +Y (de frente a A) o +X (a lo
 * largo). Los signos, los de barlovento y sotavento.
 */
function bruta(o: { vuelo: number; s: "+X" | "+Y"; bar: boolean; sot: boolean; A: number }): V6 {
  const H = 2 * ALTO + P * (FONDO / 2);
  const qe = 0.45 * coeficienteExposicion(H, "III");
  const [X0, X1, Y0, Y1] = [-o.vuelo, LARGO + o.vuelo, -o.vuelo, FONDO + o.vuelo];
  const b = o.s === "+Y" ? X1 - X0 : Y1 - Y0;
  const e = Math.min(b, 2 * H);
  const M = FONDO / 2;
  const [t10, t4] = [e / 10, e / 4];
  const zona = (x: number, y: number): number => {
    if (o.s === "+Y") {
      if (y > M) return cp("D6a", y < M + t10 ? "J" : "I", o.sot, o.A);
      const [d, w] = [y - Y0, x - X0];
      return cp("D6a", d < t10 ? (w < t4 || w > b - t4 ? "F" : "G") : "H", o.bar, o.A);
    }
    const [d, w] = [x - X0, y - Y0];
    return cp("D6b", d < t10 ? (w < t4 || w > b - t4 ? "F" : "G") : d < e / 2 ? "H" : "I", o.bar, o.A);
  };
  // El alero: la fachada que tiene al lado, con el ancho y el fondo del forjado de debajo; en la esquina, la mayor
  const [bf, df] = o.s === "+Y" ? [LARGO, FONDO] : [FONDO, LARGO];
  const ef = Math.min(bf, 2 * H);
  const lateral = (d: number) => (d < ef / 10 ? "A" : d < ef ? "B" : "C");
  const debajo = (x: number, y: number): number => {
    const c: number[] = [];
    const [u, w, U, W] = o.s === "+Y" ? [y, x, FONDO, LARGO] : [x, y, LARGO, FONDO];
    if (u < 0) c.push(coeficienteFachada("D", H / df, o.A));
    if (u > U) c.push(coeficienteFachada("E", H / df, o.A));
    if (w < 0 || w > W) c.push(coeficienteFachada(lateral(u), H / df, o.A));
    return c.length ? Math.max(...c) : 0;
  };
  const r: V6 = [0, 0, 0, 0, 0, 0];
  const n = 480;
  const [dx, dy] = [(X1 - X0) / n, (Y1 - Y0) / n];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const [x, y] = [X0 + (i + 0.5) * dx, Y0 + (j + 0.5) * dy];
      const z = 2 * ALTO + P * (y < M ? y : FONDO - y);
      const f = (zona(x, y) - debajo(x, y)) * qe * dx * dy;
      // Contra la cara: −n·√(1+p²) por metro de planta
      const F = [0, (y < M ? P : -P) * f, -f];
      r[0] += F[0]!; r[1] += F[1]!; r[2] += F[2]!;
      r[3] += y * F[2]! - z * F[1]!;
      r[4] += z * F[0]! - x * F[2]!;
      r[5] += x * F[1]! - y * F[0]!;
    }
  return r;
}

const area = (p: readonly Vec2[]) => p.reduce((s, a, i) => ((q) => s + (a[0] * q[1] - a[1] * q[0]) / 2)(p[(i + 1) % p.length]!), 0);
/** La resultante de las cargas de superficie de un caso en la cubierta: su zona, recortada con el faldón (rectangular). */
function deCargas(m: ModeloFisico, caso: string): V6 {
  const r: V6 = [0, 0, 0, 0, 0, 0];
  const R = resolverViento(m).modelo;
  for (const c of R.cargas!) {
    if (c.caso !== caso || c.tipo !== "superficie") continue;
    const f = [...(R.losas ?? []), ...(R.panos ?? [])].find((x) => x.id === (c.losa ?? c.pano))!;
    const [x0, y0, x1, y1] = [Math.min(...f.contorno.map((q) => q[0])), Math.min(...f.contorno.map((q) => q[1])), Math.max(...f.contorno.map((q) => q[0])), Math.max(...f.contorno.map((q) => q[1]))];
    // Las zonas de una casa a dos aguas son rectángulos según X e Y
    const [a, b] = [[Math.max(x0, Math.min(...c.zona!.map((q) => q[0]))), Math.min(x1, Math.max(...c.zona!.map((q) => q[0])))], [Math.max(y0, Math.min(...c.zona!.map((q) => q[1]))), Math.min(y1, Math.max(...c.zona!.map((q) => q[1])))]];
    expect(Math.abs(area(c.zona!))).toBeCloseTo((Math.max(...c.zona!.map((q) => q[0])) - Math.min(...c.zona!.map((q) => q[0]))) * (Math.max(...c.zona!.map((q) => q[1])) - Math.min(...c.zona!.map((q) => q[1]))), 9);
    const [dx, dy, x, y] = [a[1]! - a[0]!, b[1]! - b[0]!, (a[0]! + a[1]!) / 2, (b[0]! + b[1]!) / 2];
    expect(dx).toBeGreaterThan(0);
    expect(dy).toBeGreaterThan(0);
    const F = c.q.map((q) => q * dx * dy) as [number, number, number];
    const z = 2 * ALTO + P * (y < FONDO / 2 ? y : FONDO - y);
    r[0] += F[0]; r[1] += F[1]; r[2] += F[2];
    r[3] += y * F[2] - z * F[1];
    r[4] += z * F[0] - x * F[2];
    r[5] += x * F[1] - y * F[0];
  }
  return r;
}

describe("1. Las zonas, por fuerza bruta", () => {
  for (const vuelo of [0, 0.8])
    for (const losa of [false, true])
      it(`${losa ? "losa" : "viguetas"} a dos aguas al 30 %, ${vuelo ? "con aleros de 0,80 m" : "sin aleros"}`, () => {
        const m = casa({ vuelo, losa });
        const v = viento(m);
        const c = v.caras!;
        expect(c.caras.map((x) => [x.id, x.forjado, x.casos[0]!.tabla.slice(0, 3)])).toEqual([["A", losa ? "losa" : "pano", "D.6"], ["B", losa ? "losa" : "pano", "D.6"]]);
        // La vigueta, de viga a viga: 4 m en planta
        const A = losa ? 10 : 0.6 * 4 * Math.hypot(1, P);
        expect(c.caras[0]!.influencia.A).toBeCloseTo(A, 9);
        const nombres = { ss: "barlovento con succión, sotavento con succión", ps: "barlovento con presión, sotavento con succión", pp: "barlovento con presión, sotavento con presión", sp: "barlovento con succión, sotavento con presión" };
        for (const [k, nombre] of Object.entries(nombres)) {
          const va = c.variantes.find((x) => x.sentido === "+Y" && x.nombre === nombre)!;
          const [r, b] = [deCargas(m, va.casos[0]!), bruta({ vuelo, s: "+Y", bar: k[0] === "p", sot: k[1] === "p", A })];
          const mayor = 100;
          for (let i = 0; i < 6; i++) expect(Math.abs(r[i]! - b[i]!), `${k} ${i}: ${r[i]} ${b[i]}`).toBeLessThan((i < 3 ? 0.004 : 0.03) * mayor);
        }
        const va = c.variantes.find((x) => x.sentido === "+X")!;
        const [r, b] = [deCargas(m, va.casos[0]!), bruta({ vuelo, s: "+X", bar: false, sot: false, A })];
        for (let i = 0; i < 6; i++) expect(Math.abs(r[i]! - b[i]!), `+X ${i}: ${r[i]} ${b[i]}`).toBeLessThan(i < 3 ? 0.4 : 3);
      });
});

describe("2. En el modelo que se calcula", () => {
  for (const [nombre, m, exacto] of [
    ["viguetas con aleros", casa({ vuelo: 0.8 }), true],
    ["losa con aleros", casa({ vuelo: 0.8, losa: true }), false],
  ] as const)
    it(`${nombre}: la resultante, la de las zonas, y las reacciones la equilibran`, () => {
      const r = valido(compilar(m, { tamanoMalla: 0.75 }));
      const res = calcular(r.modelo);
      if (!res.valido) throw new Error("el cálculo no es válido");
      const v = viento(m);
      for (const caso of v.casos) {
        const k = r.modelo.casos.findIndex((c) => c.id === caso);
        const R = resultanteAnalitica(r.modelo, k, [0, 0, 0]);
        const z = deCargas(m, caso);
        // Lo que va en puntuales a las plantas, sólo horizontal
        const h = resolverViento(m).modelo.cargas!.filter((c): c is Extract<CargaFisica, { tipo: "puntual" }> => c.caso === caso && c.tipo === "puntual");
        for (const i of [0, 1, 2]) expect(R.F[i]!).toBeCloseTo(z[i]! + h.reduce((s, c) => s + (c.F?.[i] ?? 0), 0), 8);
        // Mz, sin la cota: exacto en viguetas; en la losa, dentro de cada lámina va uniforme
        const Mz = z[5]! + h.reduce((s, c) => s + c.x * (c.F?.[1] ?? 0) - c.y * (c.F?.[0] ?? 0) + (c.M?.[2] ?? 0), 0);
        expect(Math.abs(R.M[2]! - Mz)).toBeLessThan(exacto ? 1e-7 : 2);
        for (const eje of [0, 1, 2]) {
          const reaccion = (r.modelo.apoyos ?? []).reduce((t, a) => t + res.casos[k]!.reacciones[6 * a.nudo + eje]!, 0);
          expect(Math.abs(reaccion + R.F[eje]!)).toBeLessThan(1e-7);
        }
      }
    }, 60_000);

  it("las zonas no entran en la malla de la losa", () => {
    const m = casa({ vuelo: 0.8, losa: true });
    const [a, b] = [m, { ...m, acciones: { imperfeccion: { aplicar: false } } }].map((x) => valido(compilar(x as ModeloFisico, { tamanoMalla: 0.75 })).modelo);
    expect(a!.nudos).toEqual(b!.nudos);
    expect(a!.laminas).toEqual(b!.laminas);
  });
});

describe("3. El empuje horizontal de la planta: sólo las paredes", () => {
  const plantaDe = (m: ModeloFisico, d: "x" | "y", id = "N2") => viento(m)[d].plantas.find((p) => p.planta === id)!;
  it("a dos aguas, los hastiales a lo largo y nada de frente; el faldón empuja con su presión", () => {
    const m = casa();
    expect(plantaDe(m, "y").area).toBeCloseTo((ALTO / 2) * LARGO, 9);
    expect(plantaDe(m, "x").area).toBeCloseTo((ALTO / 2) * FONDO + (P * (FONDO / 2) * FONDO) / 2, 9);
    expect(viento(m).altura).toBeCloseTo(2 * ALTO + P * (FONDO / 2), 12);
    // El conjunto empuja en el sentido del viento también en la cubierta: presión a barlovento y succión a sotavento
    const c = viento(m).caras!;
    const i = c.variantes.findIndex((x) => x.sentido === "+Y" && x.nombre.includes("barlovento con presión, sotavento con succión"));
    expect(c.caras[0]!.casos[i]!.F[1]).toBeGreaterThan(0);
    expect(c.caras[1]!.casos[i]!.F[1]).toBeGreaterThan(0);
  });
  it("a un agua, la pared del lado alto, en los dos sentidos", () => {
    const m = casa({ aguas: 1 });
    expect(plantaDe(m, "y").area).toBeCloseTo((ALTO / 2 + P * FONDO) * LARGO, 9);
    expect(plantaDe(m, "x").area).toBeCloseTo((ALTO / 2 + (P * FONDO) / 2) * FONDO, 9);
    expect(viento(m).caras!.caras[0]!.casos.map((k) => k.tabla.slice(0, 6))).toEqual(expect.arrayContaining(["D.5 a)", "D.5 b)", "D.5 c)"]));
  });
  it("en una pirámide no hay paredes, y lleva la tabla de cuatro aguas", () => {
    const f: ModeloFisico = { ...piramide(0.3), casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }], cargas: [], acciones: { viento: { zona: "A", aspereza: "IV" } }, plantas: [{ id: "N1", altura: null, diafragma: "rigido" }, { id: "N0", altura: 3 }] };
    const v = viento(f);
    expect(v.x.plantas[0]!.area).toBeCloseTo(1.5 * 12.3, 9);
    expect(v.y.plantas[0]!.area).toBeCloseTo(1.5 * 12.3, 9);
    expect(v.caras!.caras.map((x) => x.id)).toEqual(["F1", "F2", "F3", "F4"]);
    for (const x of v.caras!.caras) for (const k of x.casos) expect(k.tabla).toMatch(/^D\.7/);
  });
  it("un escalón entre dos faldones: la pared que queda entre los dos", () => {
    const m = casa({ losa: true });
    const alto = 0.6;
    // El faldón B sube 0,60 m: por el lado de fuera y en la cumbrera
    const B = m.losas![1]!;
    const n: ModeloFisico = { ...m, losas: [m.losas![0]!, { ...B, plano: B.plano!.map((q) => ({ ...q, dz: (q.dz ?? 0) + alto })) as unknown as NonNullable<Losa["plano"]> }] };
    expect(plantaDe(n, "y").area).toBeCloseTo((ALTO / 2 + alto) * LARGO, 9);
  });
});

describe("4. Qué es cubierta", () => {
  const ids = (m: ModeloFisico) => forjadosCubierta(m).map((x) => x.g.faldon.id);
  it("sin forjados inclinados, o con menos de 5°, el viento de siempre", () => {
    expect(ids(cubierta())).toEqual([]);
    const m = casa({ p: 0.05 });
    expect(ids(m)).toEqual([]);
    const v = viento(m);
    expect(v.caras).toBeUndefined();
    expect(v.casos).toContain("W-Y-e");
    // De frente se cuenta lo que sube, como antes
    expect(v.y.plantas.find((p) => p.planta === "N2")!.area).toBeCloseTo((ALTO / 2 + 0.05 * (FONDO / 2)) * LARGO, 9);
  });
  it("un forjado inclinado bajo otro no la recibe; tapado en menos de la mitad, sí", () => {
    const m = casa();
    const tapa = (y1: number): ModeloFisico => ({ ...m, plantas: [{ id: "N3", altura: null }, { id: "N2", altura: 4 }, ...m.plantas.slice(1)], panos: [...m.panos!, { ...m.panos![0]!, id: "T", planta: "N3", contorno: [[0, 0], [LARGO, 0], [LARGO, y1], [0, y1]] }] });
    expect(ids(m)).toEqual(["A", "B"]);
    expect(ids(tapa(FONDO))).toEqual([]);
    expect(ids(tapa(FONDO / 2))).toEqual(["B"]);
    expect(ids(tapa(1.5))).toEqual(["A", "B"]);
  });
  it("una cubierta que no está en las tablas: cada agua, como si estuviera sola, y se dice", () => {
    // Una pirámide sin uno de sus faldones: tres aguas
    const f = piramide(0.3);
    const m: ModeloFisico = { ...f, losas: f.losas!.slice(0, 3), casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }], cargas: [], acciones: { viento: { zona: "A", aspereza: "IV" } }, plantas: [{ id: "N1", altura: null, diafragma: "rigido" }, { id: "N0", altura: 3 }] };
    const c = viento(m).caras!;
    expect(c.caras).toHaveLength(3);
    for (const x of c.caras) {
      for (const k of x.casos) expect(k.tabla).toMatch(/^D\.5/);
      expect(x.decisiones[0]!.que).toMatch(/^Cada agua, como si estuviera sola/);
      expect(x.decisiones[0]!.revisar).toBe(true);
    }
  });
  it("bajo la rasante o mal escrito, no se cae", () => {
    const m = casa();
    expect(calcularViento({ ...m, acciones: { viento: { zona: "B", aspereza: "III", rasante: 30 } } })!.viento).toBeNull();
    for (const contorno of [[], [[0, 0], [1, 1]], [[0, 0], [NaN, 1], [2, 2]]]) expect(() => calcularViento({ ...m, panos: [{ ...m.panos![1]!, contorno: contorno as never }] })).not.toThrow();
  });
});

describe("5. Girar", () => {
  it("la cubierta girada 90° lleva las mismas fuerzas, giradas", () => {
    const m = casa({ vuelo: 0.8 });
    const g = (p: readonly number[]): Vec2 => [-p[1]! || 0, p[0]!];
    const G: ModeloFisico = {
      ...m,
      pilares: m.pilares!.map((p) => ({ ...p, x: -p.y || 0, y: p.x })),
      vigas: m.vigas!.map((v) => ({ ...v, puntos: v.puntos.map(g) })),
      panos: m.panos!.map((p) => ({ ...p, direccion: 180, contorno: p.contorno.map(g), ...(p.plano ? { plano: p.plano.map((q) => ({ ...q, x: -q.y || 0, y: q.x })) as unknown as NonNullable<Losa["plano"]> } : {}) })),
    };
    const v = { qb: 0.45, aspereza: "III" as const, rasante: 0 };
    const [a, b] = [calcularVientoCaras(m, v)!, calcularVientoCaras(G, v)!];
    const pasa = { "+X": "+Y", "+Y": "-X", "-X": "-Y", "-Y": "+X" } as const;
    a.variantes.forEach((va, i) => {
      const j = b.variantes.findIndex((x) => x.sentido === pasa[va.sentido] && x.nombre === va.nombre);
      a.caras.forEach((c, k) => {
        const [p, q] = [c.casos[i]!.F, b.caras[k]!.casos[j]!.F];
        expect(q[0]).toBeCloseTo(-p[1], 9);
        expect(q[1]).toBeCloseTo(p[0], 9);
        expect(q[2]).toBeCloseTo(p[2], 9);
      });
    });
  });
  it("con las acciones de la cubierta de referencia, el coeficiente de la losa es el de 10 m²", () => {
    const v = viento(sinSismo(cubiertaConAcciones(0.3, false, 2)));
    const x = v.caras!.caras[0]!;
    expect(x.influencia[x.id]).toBe(10);
    expect(cpeArea([-0.8, -1.5], 10)).toBe(-0.8);
  });
});
