/**
 * Fase VC (`docs/fem3d/viento-cubiertas.md` §4): el reparto de un faldón a sus piezas, frente a la estática a
 * mano, con el equilibrio de fuerza y momento en faldones cualesquiera, y en una cubierta calculada.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { calcular } from "../motor/calcular.ts";
import type { Vec3 } from "../motor/modelo.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { cubiertaParYNudillo } from "../pruebas/barras.ts";
import { casosValidos } from "../pruebas/comparar.ts";
import { compilar } from "./compilar.ts";
import { Consultas } from "./consultas.ts";
import { cargasFaldon, geometriaFaldon, repartirFaldon, resolverFaldones, type CampoFaldon, type GeometriaFaldon, type TramoFaldon } from "./faldones.ts";
import type { Barra, CargaFisica, Faldon, ModeloFisico, Vec2 } from "./fisico.ts";

beforeAll(async () => iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm"))));

/** Unas barras en el aire sobre una planta a cota 0: [id, x0, y0, z0, x1, y1, z1]. */
function modelo(barras: readonly [string, number, number, number, number, number, number][], f: Omit<Faldon, "id" | "planta" | "apoya"> & { apoya?: string[] }): ModeloFisico {
  return {
    plantas: [{ id: "N", altura: null }],
    materiales: [{ id: "GL24h", tipo: "madera", clase: "GL24h" }],
    secciones: [{ id: "s", material: "GL24h", forma: "rectangular", b: 0.1, h: 0.2 }],
    barras: barras.map(([id, x0, y0, z0, x1, y1, z1]): Barra => ({ id, inicio: { planta: "N", x: x0, y: y0, dz: z0 }, fin: { planta: "N", x: x1, y: y1, dz: z1 }, seccion: "s" })),
    casos: [{ id: "G", accion: { tipo: "G" } }, { id: "S", accion: { tipo: "S", psi: "nieve-hasta-1000" } }],
    faldones: [{ id: "F", planta: "N", apoya: barras.map((b) => b[0]), ...f }],
  } as ModeloFisico;
}
const geometria = (m: ModeloFisico, i = 0): GeometriaFaldon => {
  const g = geometriaFaldon(m, m.faldones![i]!);
  if (!g.ok) throw new Error(g.problema.mensaje);
  return g.valor;
};
const repartir = (g: GeometriaFaldon, campo?: CampoFaldon): TramoFaldon[] => {
  const r = repartirFaldon(g, campo);
  if (!r.ok) throw new Error(r.problema.mensaje);
  return r.tramos;
};
const problema = (m: ModeloFisico) => {
  const g = geometriaFaldon(m, m.faldones![0]!);
  const r = g.ok ? repartirFaldon(g.valor) : g;
  return r.ok ? null : r.problema;
};
/** La fuerza de los tramos y sus momentos respecto al origen, en planta: [ΣP, ΣP·x, ΣP·y]. */
function resultante(g: GeometriaFaldon, tramos: readonly TramoFaldon[]): [number, number, number] {
  const r: [number, number, number] = [0, 0, 0];
  for (const t of tramos) {
    const a = g.apoyos.find((x) => x.pieza === t.pieza && t.desde >= x.s0 - 1e-9 && t.hasta <= x.s0 + x.L + 1e-9)!;
    const L = t.hasta - t.desde;
    const P = ((t.qa + t.qb) / 2) * L;
    const M = (t.qa / 6 + t.qb / 3) * L * L + P * (t.desde - a.s0);
    r[0] += P;
    r[1] += P * a.A[0] + (M * (a.B[0] - a.A[0])) / a.L;
    r[2] += P * a.A[1] + (M * (a.B[1] - a.A[1])) / a.L;
  }
  return r;
}

describe("VC1: el reparto de un faldón", () => {
  const correas: [string, number, number, number, number, number, number][] = [
    ["A", 1, 0, 1, 1, 10, 1],
    ["B", 3, 0, 3, 3, 10, 3],
    ["C", 6, 0, 6, 6, 10, 6],
  ];
  const contorno: Vec2[] = [[0, 0], [6, 0], [6, 10], [0, 10]];

  it("tres correas y un alero, a mano", () => {
    const g = geometria(modelo(correas, { contorno }));
    expect(g.pendiente).toBeCloseTo(45, 9);
    expect(g.crece).toBeCloseTo(Math.SQRT2, 12);
    expect(g.normal).toEqual([-Math.SQRT1_2, 0, Math.SQRT1_2].map((x) => expect.closeTo(x, 12)));
    const q = Object.fromEntries(repartir(g).map((t) => [t.pieza, t]));
    // El alero (1 m) sobre A y B, a 2 m: A lleva 1·2,5/2 y B se descarga 0,25; los vanos, por mitades
    expect(q.A!.qa).toBeCloseTo(1.25 + 1, 12);
    expect(q.B!.qa).toBeCloseTo(-0.25 + 1 + 1.5, 12);
    expect(q.C!.qa).toBeCloseTo(1.5, 12);
    for (const t of Object.values(q)) expect([t.desde, t.hasta, t.qb]).toEqual([0, 10, t.qa].map((x) => expect.closeTo(x, 12)));
  });

  it("los pares, si no hay correas: por metro de su longitud real", () => {
    const pares = [0, 1, 2].map((k): [string, number, number, number, number, number, number] => [`P${k}`, 0, 2 * k, 0, 3, 2 * k, 4]);
    const q = Object.fromEntries(repartir(geometria(modelo(pares, { contorno: [[0, 0], [3, 0], [3, 4], [0, 4]] }))).map((t) => [t.pieza, t]));
    // 2 m de ancho en planta; 5 m reales por cada 3 en planta
    expect(q.P1!.qa).toBeCloseTo((2 * 3) / 5, 12);
    expect(q.P0!.qa).toBeCloseTo((1 * 3) / 5, 12);
    expect(q.P1!.hasta).toBeCloseTo(5, 12);
  });

  it("un hueco pasa por encima: lo de alrededor, a los apoyos de los lados", () => {
    const g = geometria(modelo(correas.slice(0, 2), { contorno: [[1, 0], [3, 0], [3, 10], [1, 10]], huecos: [[[1, 4], [2, 4], [2, 6], [1, 6]]] }));
    const de = (id: string, s: number) => repartir(g).find((t) => t.pieza === id && t.desde <= s && s <= t.hasta)!.qa;
    expect(de("A", 1)).toBeCloseTo(1, 12);
    expect(de("A", 5)).toBeCloseTo(0.25, 12);
    expect(de("B", 5)).toBeCloseTo(0.75, 12);
  });

  it("un campo que cambia en unas rectas se reparte exacto", () => {
    const g = geometria(modelo(correas, { contorno }));
    // 5 en la esquina de 2 × 1 m junto al alero y 1 en el resto
    const campo: CampoFaldon = { lineas: [[[2, 0], [2, 1]], [[0, 1], [1, 1]]], valor: ([x, y]) => (x < 2 && y < 1 ? 5 : 1) };
    const r = repartir(g, campo);
    expect(resultante(g, r)).toEqual([60 + 8, 180 + 8, 300 + 4].map((x) => expect.closeTo(x, 9)));
    const A0 = r.find((t) => t.pieza === "A" && t.desde === 0)!;
    // En la esquina: el alero, 5·1,25; el vano A-B, 5 en su primera mitad y 1 en la otra
    expect(A0.qa).toBeCloseTo(6.25 + 5 * 0.75 + 0.25, 12);
    expect(A0.hasta).toBeCloseTo(1, 12);
  });

  it("cuadra en fuerza y en momento con limatesas, apoyos oblicuos, huecos y cualquier giro", () => {
    let semilla = 7;
    const azar = () => ((semilla = (semilla * 48271) % 2147483647) / 2147483647);
    for (let n = 0; n < 60; n++) {
      const [a, b] = [azar() - 0.5, azar() - 0.5];
      const z = (x: number, y: number) => a * x + b * y;
      const fi = n % 4 === 0 ? 0 : azar() * Math.PI;
      const [c, s] = [Math.cos(fi), Math.sin(fi)];
      const [ox, oy] = n % 3 === 0 ? [500, -300] : [0, 0];
      const G = (x: number, y: number): Vec2 => [ox + c * x - s * y, oy + s * x + c * y];
      const barra = (id: string, p: Vec2, q: Vec2): [string, number, number, number, number, number, number] => [id, p[0], p[1], z(p[0] - ox, p[1] - oy), q[0], q[1], z(q[0] - ox, q[1] - oy)];
      // Un faldón de limatesas: alero de 10 m y dos lados oblicuos que se juntan
      const [H, k] = [3 + 2 * azar(), 0.2 + 0.6 * azar()];
      const barras = [barra("AL", G(-0.5, 0), G(10.5, 0.03 * azar())), barra("LI", G(0, 0), G(H * k + 0.01, H)), barra("LD", G(10, 0), G(10 - H * k - 0.01, H)), barra("CU", G(0, H), G(10, H)), barra("CO", G(-1, H * (0.4 + 0.2 * azar())), G(11, H * (0.4 + 0.2 * azar())))];
      const hueco: Vec2[] = [G(4, 0.8), G(5.3, 0.9), G(5.1, 1.7), G(4.2, 1.6)];
      const contorno = [G(0, 0), G(10, 0), G(10 - H * k, H), G(H * k, H)];
      const g = geometria(modelo(barras, { contorno, huecos: [hueco] }));
      const area = (p: readonly Vec2[]) => {
        let [A, x, y] = [0, 0, 0];
        p.forEach((q, i) => {
          const r = p[(i + 1) % p.length]!;
          const w = (q[0] - ox) * (r[1] - oy) - (r[0] - ox) * (q[1] - oy);
          A += w / 2;
          x += (w * (q[0] + r[0] - 2 * ox)) / 6;
          y += (w * (q[1] + r[1] - 2 * oy)) / 6;
        });
        return [A, x, y];
      };
      const [t, h] = [area(contorno), area(hueco)];
      const r = resultante(g, repartir(g));
      const esperado = [t[0]! - h[0]!, t[1]! - h[1]!, t[2]! - h[2]!];
      const de = [r[0], r[1] - ox * r[0], r[2] - oy * r[0]];
      esperado.forEach((e, i) => expect(Math.abs(de[i]! - e)).toBeLessThan(1e-9 * 200));
    }
  });

  it("la punta de un alero junto a la limatesa va entera a ella; si es más que una punta, es un error", () => {
    const barras = (v: number): typeof correas => [["D", v, v, 0, 10 - v, v, 0], ["LI", 0, 0, 0, 5, 5, 0], ["LD", 10, 0, 0, 5, 5, 0]];
    const contorno: Vec2[] = [[0, 0], [10, 0], [5, 5]];
    const g = geometria(modelo(barras(0.5), { contorno }));
    expect(resultante(g, repartir(g))[0]).toBeCloseTo(25, 9);
    expect(problema(modelo(barras(1.5), { contorno }))).toMatchObject({ codigo: "faldon/sin-apoyo" });
  });

  it("lo que no se sostiene es un error, y no se reparte de otra forma", () => {
    expect(problema(modelo(correas.slice(0, 1), { contorno }))).toMatchObject({ codigo: "faldon/sin-apoyo" });
    // C acaba a mitad del faldón, y B no llega: en esa franja sólo queda A
    const corta = correas.map((b): typeof b => (b[0] === "A" ? b : [b[0], b[1], 0, b[3], b[4], 5, b[6]]));
    expect(problema(modelo(corta, { contorno }))).toMatchObject({ codigo: "faldon/sin-apoyo", mensaje: expect.stringContaining("5,00 m junto a (3,00; 7,50) el tablero sólo tiene un apoyo") });
    expect(problema(modelo([correas[0]!, ["T", 3, 0, 1, 3, 10, 1], correas[2]!], { contorno }))).toMatchObject({ codigo: "faldon/plano" });
    expect(problema(modelo([correas[0]!, ["T", 0, 5, 0, 6, 5, 6]], { contorno }))).toMatchObject({ codigo: "faldon/direccion" });
    expect(problema(modelo([["A", 1, 0, 0, 1, 10, 0], ["A2", 1, 0, 0.2, 1, 10, 0.2]], { contorno }))).toMatchObject({ codigo: "faldon/plano" });
    expect(problema(modelo([correas[0]!, ["V", 3, 0, 0, 3, 0, 3]], { contorno }))).toMatchObject({ codigo: "faldon/apoyo-vertical" });
    expect(problema(modelo(correas, { contorno, apoya: ["A", "no"] }))).toMatchObject({ codigo: "fisico/referencia" });
    expect(problema(modelo(correas, { contorno: [[0, 0], [6, 10], [6, 0], [0, 10]] }))).toMatchObject({ codigo: "fisico/valor-no-valido" });
  });

  it("avisa de un vuelo mayor que lo que lo sujeta y de una pieza que no recibe carga", () => {
    const g = repartirFaldon(geometria(modelo([["A", 4, 0, 4, 4, 10, 4], ["C", 6, 0, 6, 6, 10, 6], ["P", 0, 5, 0, 6, 5, 6]], { contorno })));
    expect(g.ok && g.avisos.map((a) => a.codigo)).toEqual(["faldon/apoyo-sin-carga", "faldon/vuelo"]);
  });
});

/** La cubierta de prueba, con sus cargas por m² en dos faldones en lugar de barra a barra. */
function conFaldones(): ModeloFisico {
  const f = cubiertaParYNudillo();
  const F = (id: string, x0: number, x1: number, apoya: string[]): Faldon => ({ id, planta: "N1", contorno: [[x0, -0.5], [x1, -0.5], [x1, 9.5], [x0, 9.5]], apoya });
  const cargas: CargaFisica[] = ["FI", "FD"].flatMap((faldon): CargaFisica[] => [
    { tipo: "superficie", id: `TEJA-${faldon}`, caso: "CM", planta: "N1", faldon, q: [0, 0, -0.6] },
    { tipo: "superficie", id: `NIEVE-${faldon}`, caso: "S", planta: "N1", faldon, q: [0, 0, -0.7] },
  ]);
  return { ...f, faldones: [F("FI", 0, 3, ["CO10", "CO24", "HI"]), F("FD", 3, 6, ["HI", "CO36", "CO50"])], cargas };
}

describe("VC1: una cubierta con sus cargas por m²", () => {
  it("las reacciones son la teja por su superficie real y la nieve en proyección", () => {
    const f = conFaldones();
    const c = compilar(f);
    expect(c.diagnosticos.filter((d) => d.severidad === "error")).toEqual([]);
    if (!c.valido) return;
    const q = new Consultas(f, c, casosValidos(calcular(c.modelo)));
    const Fz = (caso: string) => {
      const k = q.fisico.casos.findIndex((x) => x.id === caso);
      return f.pilares!.reduce((s, p) => ((r) => s + (r.valido ? r.valor.resultante[6 * k + 2]! : NaN))(q.reacciones(p.id)), 0);
    };
    expect(Fz("CM")).toBeCloseTo((0.6 * 60 * Math.hypot(3, 2)) / 3, 8);
    expect(Fz("S")).toBeCloseTo(0.7 * 60, 8);
    // Las cargas de las barras se llaman como la suya
    const r = resolverFaldones(f);
    expect(r.origen.get("TEJA-FI:HI")).toBe("TEJA-FI");
    expect(r.origen.get("TEJA-FI:CO10:1")).toBe("TEJA-FI");
    expect(r.modelo.cargas!.every((x) => x.tipo === "barra")).toBe(true);
  });

  it("sin faldones, el mismo objeto; con uno mal, el compilador dice por qué", () => {
    const f = cubiertaParYNudillo();
    expect(resolverFaldones(f).modelo).toBe(f);
    const g = conFaldones();
    const errores = (m: ModeloFisico) => compilar(m).diagnosticos.filter((d) => d.severidad === "error").map((d) => d.codigo);
    expect(errores({ ...g, faldones: [{ ...g.faldones![0]!, apoya: ["CO10"] }, g.faldones![1]!] })).toEqual(["faldon/sin-apoyo"]);
    expect(errores({ ...g, faldones: g.faldones!.slice(1) })).toEqual(["fisico/referencia", "fisico/referencia"]);
    expect(errores({ ...g, cargas: [{ ...(g.cargas![0] as Extract<CargaFisica, { tipo: "superficie" }>), zona: [[0, 0], [1, 0], [1, 1]] }] })).toEqual(["fisico/valor-no-valido"]);
    expect(errores({ ...g, faldones: [...g.faldones!, { ...g.faldones![0]!, id: "CO10" }] })).toEqual(["fisico/id-duplicado"]);
  });

  it("un empuje perpendicular se reparte igual que un peso, y el orden de las piezas no cambia nada", () => {
    const f = conFaldones();
    const a = cargasFaldon(f, { tipo: "superficie", id: "X", caso: "S", planta: "N1", faldon: "FI", q: [0, 0, -1] });
    const g = { ...f, faldones: [{ ...f.faldones![0]!, apoya: ["HI", "CO24", "CO10"] }] };
    const b = cargasFaldon(g, { tipo: "superficie", id: "X", caso: "S", planta: "N1", faldon: "FI", q: [0, 0, -1] });
    if (!a.ok || !b.ok) throw new Error("no se reparte");
    const suma = (x: typeof a.cargas, p: string) => x.filter((c) => c.tipo === "barra" && c.barra === p).reduce((s, c) => s + ((c.q as Vec3)[2] + (c.qb ?? c.q)[2]!) / 2 * (c.hasta! - c.desde!), 0);
    for (const p of ["CO10", "CO24", "HI"]) expect(suma(a.cargas, p)).toBeCloseTo(suma(b.cargas, p), 12);
  });
});
