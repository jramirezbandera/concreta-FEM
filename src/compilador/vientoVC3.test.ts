/**
 * Fase VC3 (`docs/fem3d/viento-cubiertas.md` §9): las cubiertas planas y a cuatro aguas, los porches y la presión
 * interior.
 * 1. los coeficientes de los porches y del interior, contra cuentas hechas con la norma;
 * 2. lo que recibe cada pieza, por fuerza bruta, con las figuras D.4, D.7, D.10 y D.11 escritas otra vez aquí;
 * 3. dónde queda la resultante de un porche a un agua y el viento en un solo faldón;
 * 4. lo que añade el viento de dentro: cpi·qe en todas las caras del recinto, y nada en conjunto en horizontal;
 * 5. girar y darle la vuelta; el equilibrio con las reacciones; lo que no se admite.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { calcular } from "../motor/calcular.ts";
import { coeficienteExposicion } from "../normas/cteViento.ts";
import { CF_UN_AGUA, coeficiente, coeficienteFachada, coeficienteMarquesina, cpeArea, D10_UN_AGUA, D11_DOS_AGUAS, D4_PLANA, D7_CUATRO, presionInterior } from "../normas/cteVientoCubiertas.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { abierto, casaConPorche, conCaras, cuatroAguas, dosAguas, girado90, porche, sobreForjado, unAgua } from "../pruebas/cubiertasViento.ts";
import { compilar } from "./compilar.ts";
import { Consultas } from "./consultas.ts";
import { contornoCubierta } from "./fachadas.ts";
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
const cargas = (m: ModeloFisico) => resolverViento(m).modelo.cargas!;
type V3 = [number, number, number];
/** La fuerza de unas cargas repartidas, por pieza. */
function porPieza(cs: readonly CargaFisica[], caso: string, de?: string): Map<string, V3> {
  const r = new Map<string, V3>();
  for (const c of cs) {
    if (c.caso !== caso || (c.tipo !== "barra" && c.tipo !== "viga" && c.tipo !== "pilar") || (de && !c.id.startsWith(`${caso}@${de}:`))) continue;
    const id = c.tipo === "barra" ? c.barra : c.tipo === "viga" ? c.viga : c.pilar;
    const a = r.get(id) ?? [0, 0, 0];
    r.set(id, a.map((x, i) => x + ((c.q[i]! + (c.qb ?? c.q)[i]!) / 2) * (c.hasta! - c.desde!)) as V3);
  }
  return r;
}
const suma = (p: Iterable<V3>): V3 => [...p].reduce<V3>((a, x) => [a[0] + x[0], a[1] + x[1], a[2] + x[2]], [0, 0, 0]);
/** La estación media de lo vertical de una pieza, desde su inicio. */
function estacion(cs: readonly CargaFisica[], caso: string, barra: string): number {
  let [Q, S] = [0, 0];
  for (const c of cs) {
    if (c.caso !== caso || c.tipo !== "barra" || c.barra !== barra) continue;
    const [a, b, q0, q1] = [c.desde!, c.hasta!, c.q[2]!, (c.qb ?? c.q)[2]!];
    Q += ((q0 + q1) / 2) * (b - a);
    S += ((b - a) / 6) * (q0 * (2 * a + b) + q1 * (a + 2 * b));
  }
  return S / Q;
}
/** Por fuerza bruta: a quién va cada celda, entre los apoyos que tiene a los lados. */
function bruta(x: [number, number], y: [number, number], n: [number, number], cp: (x: number, y: number, id: string) => number, apoyos: (x: number, y: number) => { s: number; ap: [string, number][] } | null): Map<string, number> {
  const R = new Map<string, number>();
  const [dx, dy] = [(x[1] - x[0]) / n[0], (y[1] - y[0]) / n[1]];
  for (let i = 0; i < n[0]; i++)
    for (let j = 0; j < n[1]; j++) {
      const [px, py] = [x[0] + (i + 0.5) * dx, y[0] + (j + 0.5) * dy];
      const a = apoyos(px, py);
      if (!a) continue;
      const k = Math.min(a.ap.length - 1, Math.max(1, a.ap.findIndex((q) => q[1] > a.s) < 0 ? a.ap.length - 1 : a.ap.findIndex((q) => q[1] > a.s)));
      const [[ia, sa], [ib, sb]] = [a.ap[k - 1]!, a.ap[k]!];
      const t = (a.s - sa) / (sb - sa);
      for (const [id, w] of [[ia, 1 - t], [ib, t]] as const) R.set(id, (R.get(id) ?? 0) + w * dx * dy * cp(px, py, id));
    }
  return R;
}
/** Lo vertical de cada pieza de un faldón, contra la fuerza bruta (positiva, hacia abajo, por kN/m² de qe). */
function comparar(cs: readonly CargaFisica[], caso: string, faldon: string, R: Map<string, number>, qe: number, tol = 0.012): void {
  const suyas = porPieza(cs, caso, faldon);
  const mayor = Math.max(...[...R.values()].map(Math.abs)) * qe;
  for (const [id, r] of R) expect(Math.abs((suyas.get(id)?.[2] ?? 0) + r * qe), `${caso} ${faldon} ${id}: ${suyas.get(id)?.[2]} y ${-r * qe}`).toBeLessThan(tol * mayor + 1e-9);
  for (const id of suyas.keys()) expect(R.has(id), id).toBe(true);
}

describe("los coeficientes", () => {
  it("un porche: hacia arriba, el peor entre su obstrucción y el paso libre; sin decirla, el peor de todos", () => {
    expect(coeficienteMarquesina(D10_UN_AGUA, "A", 5, "presion", 0)).toBe(0.8);
    expect(coeficienteMarquesina(D10_UN_AGUA, "A", 5, "succion", 0)).toBe(-1.1);
    expect(coeficienteMarquesina(D10_UN_AGUA, "A", 5, "succion", 0.4)).toBeCloseTo(-1.3, 12);
    expect(coeficienteMarquesina(D10_UN_AGUA, "A", 5, "succion")).toBe(-1.6);
    // Con 25°, cerrar el paso baja la succión: manda el paso libre
    expect(coeficienteMarquesina(D10_UN_AGUA, "A", 25, "succion", 1)).toBe(-2.6);
    expect(coeficienteMarquesina(D11_DOS_AGUAS, "D", 12.5, "succion", 0)).toBeCloseTo(-1.6, 12);
    expect(coeficienteMarquesina(D11_DOS_AGUAS, "B", -15, "presion")).toBe(1.5);
    expect(coeficienteMarquesina(CF_UN_AGUA, "cf", 7.5, "presion")).toBeCloseTo(0.45, 12);
  });
  it("la presión interior: el doble de huecos en una fachada, 0,75; el triple, 0,9; si no, la tabla 3.6", () => {
    const D = { cpe: 0.8 };
    const E = { cpe: -0.5 };
    expect(presionInterior([{ area: 10, ...D }], 1)).toBeCloseTo(0.72, 12);
    expect(presionInterior([{ area: 10, ...D }, { area: 5, ...E }], 1)).toBeCloseTo(0.6, 12);
    expect(presionInterior([{ area: 12.5, ...D }, { area: 5, ...E }], 1)).toBeCloseTo(0.825 * 0.8, 12);
    expect(presionInterior([{ area: 20, ...E }, { area: 5, ...D }], 1)).toBeCloseTo(-0.45, 12);
    // Mitad y mitad: 0,5 en succión; con esbeltez 2,5, a medias entre 0,1 y 0,1
    expect(presionInterior([{ area: 10, ...D }, { area: 10, ...E }], 0.5)).toBeCloseTo(0.1, 12);
    // Tres partes de cuatro en succión, ninguna el doble que las demás: entre −0,1 y −0,3
    expect(presionInterior([{ area: 5, ...D }, { area: 7.5, ...E }, { area: 7.5, cpe: -1.2 }], 1)).toBeCloseTo(-0.2, 12);
    expect(presionInterior([{ area: 5, ...D }, { area: 7.5, ...E }, { area: 7.5, cpe: -1.2 }], 2.5)).toBeCloseTo((-0.2 - 0.15) / 2, 12);
    expect(presionInterior([], 1)).toBe(0);
  });
});

describe("cuatro aguas (D.7)", () => {
  // Con r = 3 las limas van a 45° y con r = 2 no
  for (const r of [3, 2])
    it(`por fuerza bruta en los cuatro faldones, con la cumbrera de y = ${r} a y = ${9 - r}`, () => {
      const m = cuatroAguas(6, 9, 2, r);
      const v = viento(m);
      expect(v.casos).toEqual(["W+X1", "W+X2", "W-X1", "W-X2", "W+Y1", "W+Y2", "W-Y1", "W-Y2"]);
      const cs = cargas(m);
      const qe = 0.42 * coeficienteExposicion(5, "IV");
      const de = (pieza: string) => m.faldones!.find((f) => f.apoya.includes(pieza))!.id;
      const [izq, der, ini, fin] = [de("PI1"), de("PD1"), de("TA2"), de("TB2")];
      expect(new Set([izq, der, ini, fin]).size).toBe(4);
      const cara = (id: string) => v.caras!.caras.find((c) => c.id === id)!;
      const [largo, corto] = [(Math.atan(2 / 3) * 180) / Math.PI, (Math.atan(2 / r) * 180) / Math.PI];
      const pend = (id: string) => cara(id).pendiente!;
      expect(pend(izq)).toBeCloseTo(largo, 9);
      expect(pend(ini)).toBeCloseTo(corto, 9);
      const c = (z: string, alfa: number, s: "succion" | "presion") => coeficiente(D7_CUATRO, z, alfa, s) ?? coeficiente(D7_CUATRO, z, alfa, "succion")!;
      const inf = (f: string, id: string) => cara(f).influencia[id]!;
      const y0 = (x: number) => (x * r) / 3; // la limatesa de abajo, en el faldón izquierdo
      const x0 = (y: number) => (y * 3) / r;
      // Los apoyos del faldón izquierdo (x de 0 a 3, a lo largo de y) y del de y = 0 (a lo largo de x)
      const pares = m.barras!.filter((b) => b.id.startsWith("PI")).map((b) => ({ id: b.id, y: b.inicio.y, x: b.fin.x }));
      const apIzq = (x: number, y: number) => {
        const [a, b] = [y0(x), 9 - y0(x)];
        if (y < a || y > b) return null;
        return { s: y, ap: [["LT1", a], ...pares.filter((p) => p.x > x && p.y > a && p.y < b).map((p) => [p.id, p.y]), ["LT3", b]].sort((p, q) => (p[1] as number) - (q[1] as number)) as [string, number][] };
      };
      const apDer = (x: number, y: number) => {
        const a = apIzq(6 - x, y);
        return a && { s: a.s, ap: a.ap.map(([id, s]) => [id === "LT1" ? "LT2" : id === "LT3" ? "LT4" : id.replace("PI", "PD"), s] as [string, number]) };
      };
      const apIni = (x: number, y: number) => {
        const [a, b] = [x0(y), 6 - x0(y)];
        if (x < a || x > b) return null;
        return { s: x, ap: [["LT1", a], ...[["TA1", 1.5], ["TA2", 3], ["TA3", 4.5]].filter(([, s]) => (s as number) > a && (s as number) < b), ["LT2", b]] as [string, number][] };
      };
      for (const [n, s] of [["1", "succion"], ["2", "presion"]] as const) {
        // Con +X: el izquierdo a barlovento; e = min(9, 10) = 9. La pendiente, la suya en todos
        const X = (z: string, f: string, id: string) => cpeArea(c(z, largo, s), inf(f, id));
        comparar(cs, `W+X${n}`, izq, bruta([0, 3], [0, 9], [600, 900], (x, y, id) => X(x < 0.9 ? (y < 2.25 || y > 6.75 ? "F" : "G") : "H", izq, id), apIzq), qe);
        // A sotavento: K, a 0,9 m de la cumbrera; J, a 0,9 de la limatesa, a lo largo o de través; con r = 2 la que más da es de través
        const j = (x: number, y: number) => Math.min(...[y, 9 - y].map((t) => { const dx = x - (6 - x0(t)); return Math.min(dx, dx * (r / 3)); }));
        comparar(cs, `W+X${n}`, der, bruta([3, 6], [0, 9], [600, 900], (x, y, id) => X(x - 3 < 0.9 && y > r - 0 && y < 9 - r ? "K" : x - 3 < 0.9 ? "K" : j(x, y) < 0.9 ? "J" : "I", der, id), apDer), qe);
        // De lado: L, a 0,9 m de la limatesa de barlovento, y M hasta el final
        comparar(cs, `W+X${n}`, ini, bruta([0, 6], [0, r], [1200, 400], (x, y, id) => X(x - x0(y) < 0.9 ? "L" : "M", ini, id), apIni), qe);
        // Con +Y, el de y = 0 a barlovento; b = 6 = e
        const Y = (z: string, f: string, id: string) => cpeArea(c(z, corto, s), inf(f, id));
        comparar(cs, `W+Y${n}`, ini, bruta([0, 6], [0, r], [1200, 400], (x, y, id) => Y(y < 0.6 ? (x < 1.5 || x > 4.5 ? "F" : "G") : "H", ini, id), apIni), qe);
        comparar(cs, `W+Y${n}`, izq, bruta([0, 3], [0, 9], [600, 900], (x, y, id) => Y(y - y0(x) < 0.6 ? "L" : y < 3 ? "M" : "N", izq, id), apIzq), qe);
        // Y con −Y ese mismo queda detrás, sin K: la J, a 0,6 de las dos limatesas
        const jy = (x: number, y: number) => Math.min(...[x, 6 - x].map((t) => { const dy = y0(t) - y; return Math.min(dy, dy * (3 / r)); }));
        comparar(cs, `W-Y${n}`, ini, bruta([0, 6], [0, r], [1200, 400], (x, y, id) => Y(jy(x, y) < 0.6 ? "J" : "I", ini, id), apIni), qe);
      }
      // Las zonas dibujadas suman la superficie de cada faldón
      for (const f of v.caras!.caras.filter((x) => x.tipo === "faldon")) for (const k of f.casos) expect(k.zonas.reduce((t, z) => t + z.area, 0)).toBeCloseTo(f.area, 6);
    });

  it("una pirámide no tiene cumbrera: la M acaba en e/2 en los dos sentidos, y es simétrica", () => {
    const m = cuatroAguas(6, 6, 2, 3);
    const v = viento(m);
    const zonas = new Set(v.caras!.caras.filter((c) => c.tipo === "faldon").flatMap((c) => c.casos.flatMap((k) => k.zonas.map((z) => z.zona))));
    expect([...zonas].sort()).toEqual(["F", "G", "H", "I", "J", "L", "M", "N"]);
    const total = (s: string) => v.caras!.variantes.flatMap((va, i) => (va.sentido === s ? [v.caras!.caras.reduce((t, c) => t + c.casos[i]!.F[2], 0)] : []));
    for (const s of ["-X", "+Y", "-Y"]) total(s).forEach((x, i) => expect(x).toBeCloseTo(total("+X")[i]!, 8));
  });
});

it("casi plana (D.4): F, G, H e I, la I con los dos signos", () => {
  const m0 = conCaras(unAgua());
  const m: ModeloFisico = { ...m0, barras: unAgua(3).barras! };
  const v = viento(m);
  expect(v.casos).toEqual(["W+X1", "W+X2", "W-X1", "W-X2", "W+Y1", "W+Y2", "W-Y1", "W-Y2"]);
  const h = 3 + 6 * Math.tan(Math.PI / 60);
  const qe = 0.42 * coeficienteExposicion(h, "IV");
  const e = Math.min(9, 2 * h);
  const inf = v.caras!.caras.find((c) => c.id === "FA1")!.influencia;
  const ap = (_x: number, y: number) => ({ s: y, ap: [["PR1", 0], ["PR2", 3], ["PR3", 6], ["PR4", 9]] as [string, number][] });
  for (const [caso, s] of [["W+X1", "succion"], ["W+X2", "presion"]] as const)
    comparar(cargas(m), caso, "FA1", bruta([0, 6], [0, 9], [1200, 900], (x, y, id) => cpeArea(coeficiente(D4_PLANA, x < e / 10 ? (y < e / 4 || y > 9 - e / 4 ? "F" : "G") : x < e / 2 ? "H" : "I", 5, x > e / 2 ? s : "succion")!, inf[id]!), ap), qe, 0.006);
});

describe("los porches", () => {
  it("a un agua (D.10): las zonas en todo el tablero, y la resultante a un cuarto del borde de barlovento", () => {
    const m = porche(10, 0.6);
    const v = viento(m);
    expect(v.casos).toEqual(["W+X1", "W+X2", "W+X3", "W+X4", "W-X1", "W-X2", "W-X3", "W-X4", "W+Y1", "W+Y2", "W+Y3", "W+Y4", "W-Y1", "W-Y2", "W-Y3", "W-Y4"]);
    expect(v.caras!.variantes.slice(0, 4).map((x) => x.nombre)).toEqual(["hacia arriba", "hacia abajo", "hacia arriba, descentrado", "hacia abajo, descentrado"]);
    const cs = cargas(m);
    const tan = Math.tan(Math.PI / 18);
    const qe = 0.42 * coeficienteExposicion(3 + 6.6 * tan, "IV");
    const ap = (_x: number, y: number) => ({ s: y, ap: [["PR1", 0], ["PR2", 3], ["PR3", 6], ["PR4", 9]] as [string, number][] });
    // A 10°, hacia arriba, el peor de φ = 0 y φ = 1: −2,1, −2,6 y −2,7. Las bandas: 0,9 m a los lados y 0,72 arriba y abajo
    const zona = (x: number, y: number) => (y < 0.9 || y > 8.1 ? 1 : x + 0.6 < 0.72 || x + 0.6 > 6.48 ? 2 : 0);
    for (const s of ["+X", "-X", "+Y", "-Y"]) {
      comparar(cs, `W${s}1`, "FA1", bruta([-0.6, 6.6], [0, 9], [1000, 900], (x, y) => [-2.1, -2.6, -2.7][zona(x, y)]!, ap), qe, 0.003);
      comparar(cs, `W${s}2`, "FA1", bruta([-0.6, 6.6], [0, 9], [1000, 900], (x, y) => [1.2, 2.4, 1.6][zona(x, y)]!, ap), qe, 0.003);
    }
    // La resultante: cf · qe · A, con cf = −1,4 y 0,5 (EN 1991-1-4), a 7,2/4 del borde de barlovento
    const crece = Math.hypot(1, tan);
    for (const [caso, cf, x] of [["W+X3", -1.4, 1.2], ["W+X4", 0.5, 1.2], ["W-X3", -1.4, 4.8], ["W-X4", 0.5, 4.8]] as const) {
      const F = suma(porPieza(cs, caso).values());
      expect(F[2]).toBeCloseTo(-cf * qe * 7.2 * 9, 8);
      // Perpendicular al tablero
      expect(F[0]).toBeCloseTo(-F[2] * tan, 8);
      for (const b of ["PR1", "PR2", "PR3", "PR4"]) expect(estacion(cs, caso, b) / crece - 0.6).toBeCloseTo(x, 8);
    }
    // De lado, a 9/4 = 2,25 de y = 0: los momentos de los cuatro pares respecto a y = 0
    const My = (caso: string) => ((p) => (3 * p.get("PR2")![2] + 6 * (p.get("PR3")?.[2] ?? 0) + 9 * (p.get("PR4")?.[2] ?? 0)) / suma(p.values())[2])(porPieza(cs, caso));
    expect(My("W+Y3")).toBeCloseTo(2.25, 8);
    expect(My("W-Y3")).toBeCloseTo(6.75, 8);
  });

  it("con su obstrucción, la suya; y llano, las bandas van con el viento", () => {
    const de = (phi?: number) => viento(porche(5, 0, phi)).caras!.caras[0]!.casos[0]!.zonas.find((z) => z.zona === "A")!.cpe10;
    expect(de(0)).toBe(-1.1);
    expect(de(0.5)).toBeCloseTo(-1.35, 12);
    expect(de()).toBe(-1.6);
    expect(calcularViento(porche(5, 0, 1.2))!.errores[0]!.codigo).toBe("viento/obstruccion");
    // A 2°: C, 0,6 m de los bordes de x con ±X y 0,9 de los de y con ±Y
    const m = porche(2);
    const v = viento(m);
    const c = (s: string) => v.caras!.caras[0]!.casos[v.caras!.variantes.findIndex((x) => x.sentido === s)]!.zonas.find((z) => z.zona === "C")!.area;
    const crece = 1 / Math.cos(Math.PI / 90);
    expect(c("+X")).toBeCloseTo(2 * 0.6 * 7.2 * crece, 8);
    expect(c("+Y")).toBeCloseTo(2 * 0.9 * 4.8 * crece, 8);
  });

  it("a dos aguas (D.11): en los dos faldones y en uno solo, hacia arriba y hacia abajo", () => {
    const m = abierto(dosAguas());
    // El de la prueba tiene 33,7°: más de lo que da la norma
    expect(calcularViento(m)!.errores.map((x) => x.codigo)).toEqual(["viento/porche-forma"]);
    const baja = (x: ModeloFisico): ModeloFisico => ({ ...x, barras: x.barras!.map((b) => ({ ...b, inicio: { ...b.inicio, ...(b.inicio.dz ? { dz: b.inicio.dz / 2 } : {}) }, fin: { ...b.fin, ...(b.fin.dz ? { dz: b.fin.dz / 2 } : {}) } })) });
    const n = baja(m);
    const v = viento(n);
    const cs = cargas(n);
    expect(v.caras!.variantes.filter((x) => x.sentido === "+X").map((x) => x.nombre)).toEqual(["hacia arriba", "hacia abajo", "hacia arriba, descentrado", "hacia abajo, descentrado", "hacia arriba, descentrado al otro lado", "hacia abajo, descentrado al otro lado"]);
    const alfa = (Math.atan(1 / 3) * 180) / Math.PI;
    const crece = Math.hypot(1, 1 / 3);
    const qe = 0.42 * coeficienteExposicion(4, "IV");
    // d = 6 y b = 10: C, 0,6 m; D, 0,6 a cada lado de la cumbrera; B, 1 m en los extremos
    const total = (s: "succion" | "presion") => {
      const k = (z: string) => coeficienteMarquesina(D11_DOS_AGUAS, z, alfa, s);
      return 2 * 3 * k("B") + 8 * (0.6 * k("C") + 1.8 * k("A") + 0.6 * k("D"));
    };
    const F = (caso: string, f: string) => suma(porPieza(cs, caso, f).values());
    for (const s of ["+X", "-X", "+Y", "-Y"])
      for (const [i, sg] of [[1, "succion"], [2, "presion"]] as const) {
        for (const f of ["FA1", "FA2"]) expect(F(`W${s}${i}`, f)[2]).toBeCloseTo(-total(sg) * qe, 8);
        const [a, b] = [`W${s}${i + 2}`, `W${s}${i + 4}`];
        const primero = s === "-X" ? "FA2" : "FA1";
        const otro = primero === "FA1" ? "FA2" : "FA1";
        if (s[1] === "X") {
          expect(F(a, primero)[2]).toBeCloseTo(-total(sg) * qe, 8);
          expect(F(a, otro)[2]).toBeCloseTo(0, 12);
          expect(F(b, otro)[2]).toBeCloseTo(-total(sg) * qe, 8);
          expect(F(b, primero)[2]).toBeCloseTo(0, 12);
        } else expect(F(a, "FA1")[2]! + F(b, "FA1")[2]!).toBeCloseTo(-total(sg) * qe, 8);
      }
    expect(v.caras!.caras[0]!.area).toBeCloseTo(30 * crece, 9);
  });

  it("la casa con su porche: el porche no la cierra, va aparte y sin fachadas", () => {
    const m = casaConPorche();
    // La fachada de la casa bajo el porche sigue; el porche no tiene ninguna
    expect(contornoCubierta(m, "N1").map((l) => l.puntos.flat())).toEqual(contornoCubierta(dosAguas(), "N1").map((l) => l.puntos.flat()));
    const v = viento(m);
    const po = v.caras!.caras.find((c) => c.abierta)!;
    expect(po.pendiente).toBeCloseTo((Math.atan(0.2) * 180) / Math.PI, 9);
    const lugar = (x: ModeloFisico, id: string) => JSON.stringify(x.fachadas!.find((f) => f.id === id)?.puntos ?? x.faldones!.find((f) => f.id === id)!.apoya);
    // La casa, como sola; y cada caso suyo, con el porche en el mismo sentido
    const sola = viento(dosAguas());
    const casa = v.caras!.caras.filter((c) => !c.abierta);
    v.caras!.variantes.forEach((x, i) => {
      const k = sola.caras!.variantes.findIndex((y) => y.sentido === x.sentido && x.nombre.startsWith(y.nombre || "porches"));
      expect(k, x.nombre).toBeGreaterThanOrEqual(0);
      for (const c of casa) c.casos[i]!.F.forEach((f, j) => expect(f, `${x.nombre} ${c.id}`).toBeCloseTo(sola.caras!.caras.find((y) => lugar(dosAguas(), y.id) === lugar(m, c.id))!.casos[k]!.F[j]!, 8));
      const arriba = x.nombre.includes("porches hacia arriba");
      if (!x.nombre.includes("otro lado")) expect(Math.sign(po.casos[i]!.F[2]), x.nombre).toBe(arriba ? 1 : -1);
    });
    expect(v.caras!.variantes.filter((x) => x.sentido === "+X").length).toBe(6);
  });

  it("una pared bajo un porche es una pared libre: pide sus coeficientes", () => {
    const m = porche();
    const f = conCaras(unAgua(10)).fachadas![0]!;
    expect(calcularViento({ ...m, fachadas: [f] })!.errores.map((e) => e.codigo)).toEqual(["viento/pared-en-porche"]);
    const cpe = { "+X": 1.3, "-X": -1.3, "+Y": 0, "-Y": 0 };
    expect(calcularViento({ ...m, fachadas: [{ ...f, cpe }] })!.errores).toEqual([]);
  });
  it("cuatro aguas o más de 30°: con sus coeficientes a mano", () => {
    const m = abierto(cuatroAguas());
    expect(calcularViento(m)!.errores[0]).toMatchObject({ codigo: "viento/porche-forma", mensaje: expect.stringContaining("tiene 4 aguas") });
    const cpe = { "+X": -1, "-X": -1, "+Y": -1, "-Y": -1 };
    expect(calcularViento({ ...m, faldones: m.faldones!.map((f) => ({ ...f, cpe })) })!.errores).toEqual([]);
  });
});

describe("el viento de dentro", () => {
  const con = (h: Record<string, number>, m = dosAguas()): ModeloFisico => ({ ...m, fachadas: m.fachadas!.map((f) => (h[f.id] ? { ...f, huecos: h[f.id]! } : f)) });
  it("un portón a barlovento: 0,9 de su cpe, contra todas las caras desde dentro, y los mismos casos sin él", () => {
    const m = con({ FC4: 20 });
    const [v, base] = [viento(m), viento(dosAguas())];
    const qe = 0.42 * coeficienteExposicion(5, "IV");
    const nX = (x: VientoCalculado) => x.caras!.variantes.filter((y) => y.sentido === "+X");
    expect(nX(v).map((x) => x.nombre)).toEqual([...nX(base).map((x) => x.nombre), ...nX(base).map((x) => `${x.nombre}, con el viento dentro`)]);
    const cpi = { "+X": 0.9 * coeficienteFachada("D", 5 / 6, 10), "-X": 0.9 * coeficienteFachada("E", 5 / 6, 10), "+Y": 0.9 * -1.2, "-Y": 0.9 * -1.2 };
    for (const s of ["+X", "-X", "+Y", "-Y"] as const) {
      const is = v.caras!.variantes.flatMap((x, i) => (x.sentido === s ? [i] : []));
      const n = is.length / 2;
      const js = base.caras!.variantes.flatMap((x, i) => (x.sentido === s ? [i] : []));
      const D = [0, 0, 0];
      for (let k = 0; k < n; k++)
        for (const c of v.caras!.caras) {
          const b = base.caras!.caras.find((x) => x.id === c.id)!;
          c.casos[is[k]!]!.F.forEach((f, j) => expect(f).toBeCloseTo(b.casos[js[k]!]!.F[j]!, 10));
          const mas = c.casos[is[n + k]!]!;
          expect(mas.cpi).toBeCloseTo(cpi[s], 12);
          const d = mas.F.map((f, j) => f - b.casos[js[k]!]!.F[j]!);
          // En los faldones, sólo lo que cierra el edificio: 3 × 9 m de cada uno, y no los aleros de los hastiales
          if (c.tipo === "faldon") expect(d[2]).toBeCloseTo(cpi[s] * qe * 27, 8);
          else expect(Math.hypot(d[0]!, d[1]!)).toBeCloseTo(Math.abs(cpi[s]) * qe * c.area, 8);
          if (k === 0) d.forEach((x, j) => (D[j]! += x));
        }
      // Empuja igual a todos los lados: nada en horizontal, y la cubierta hacia arriba o hacia abajo
      expect(D[0]).toBeCloseTo(0, 8);
      expect(D[1]).toBeCloseTo(0, 8);
      expect(D[2]).toBeCloseTo(cpi[s] * qe * 54, 8);
    }
  });
  it("repartidos en dos fachadas enfrentadas, la tabla 3.6", () => {
    const v = viento(con({ FC2: 8, FC4: 8 }));
    const c = v.caras!.caras[0]!;
    const de = (s: string) => c.casos[v.caras!.variantes.findIndex((x) => x.sentido === s && x.nombre.includes("dentro"))]!.cpi;
    // Con ±X, la mitad en succión: 0,1; con ±Y las dos: −0,5 (h/d = 5/9)
    expect([de("+X"), de("-X"), de("+Y"), de("-Y")].map((x) => Number(x!.toFixed(12)))).toEqual([0.1, 0.1, -0.5, -0.5]);
  });
  it("más huecos que pared, un error; y más del 30 % en dos lados, el aviso de que es un porche", () => {
    expect(calcularViento(con({ FC4: 40 }))!.errores.map((x) => x.codigo)).toEqual(["viento/huecos"]);
    expect(calcularViento(con({ FC4: 10 }))!.avisos.map((x) => x.codigo)).toEqual([]);
    const a = calcularViento(con({ FC4: 10, FC2: 10 }))!.avisos;
    expect(a.map((x) => x.codigo)).toEqual(["viento/muy-abierto"]);
    expect(a[0]!.mensaje).toContain("en 2 lados");
  });
});

describe("el equilibrio y la geometría", () => {
  it("con las reacciones del cálculo", () => {
    for (const m of [cuatroAguas(), cuatroAguas(6, 9, 2, 2), porche(), { ...sobreForjado(), fachadas: sobreForjado().fachadas!.map((f, i) => (i ? f : { ...f, huecos: 4 })) }]) {
      const c = compilar(m);
      if (!c.valido) throw new Error(JSON.stringify(c.diagnosticos.filter((d) => d.severidad === "error").slice(0, 3)));
      const r = calcular(c.modelo);
      if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos.slice(0, 3)));
      const q = new Consultas(m, c, r.casos as never);
      const cs = cargas(m);
      for (const caso of viento(m).casos) {
        const S = suma(porPieza(cs, caso).values());
        for (const p of cs) if (p.tipo === "puntual" && p.caso === caso) for (const j of [0, 1, 2]) S[j]! += p.F![j]!;
        const F = r.casos[q.fisico.casos.findIndex((x) => x.id === caso)]!.cargas.F;
        for (const j of [0, 1, 2]) expect(Math.abs(F[j]! - S[j]!), `${caso} ${j}`).toBeLessThan(1e-7);
      }
    }
  });
  it("girada 90°, el viento según X pasa a ser según Y", () => {
    const girar: Record<string, string> = { "+X": "+Y", "+Y": "-X", "-X": "-Y", "-Y": "+X" };
    for (const m of [cuatroAguas(6, 9, 2, 2), porche(10, 0.6), { ...dosAguas(), fachadas: dosAguas().fachadas!.map((f) => (f.id === "FC1" ? { ...f, huecos: 6 } : f)) }]) {
      const [a, b] = [m, girado90(m)].map((x) => ({ v: viento(x), cs: cargas(x) })) as [{ v: VientoCalculado; cs: CargaFisica[] }, { v: VientoCalculado; cs: CargaFisica[] }];
      for (const va of a.v.caras!.variantes) {
        const vb = b.v.caras!.variantes.find((x) => x.sentido === girar[va.sentido] && x.nombre === va.nombre)!;
        const [pa, pb] = [porPieza(a.cs, va.casos[0]!), porPieza(b.cs, vb.casos[0]!)];
        for (const [id, f] of pa) ((g) => [-f[1], f[0], f[2]].forEach((x, j) => expect(g[j]).toBeCloseTo(x, 7)))(pb.get(id) ?? [0, 0, 0]);
      }
    }
  });
  it("el contorno del modelo no cambia de sitio", () => {
    expect(contornoCubierta(cuatroAguas(), "N1").map((l): Vec2[] => [...l.puntos])).toHaveLength(4);
  });
});
