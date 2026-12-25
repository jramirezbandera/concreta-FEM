/** Fase PL (`docs/fem3d/planos.md` §19): el despiece y la lámina de los forjados de viguetas y de chapa. */
import { describe, expect, it } from "vitest";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico, PanoUnidireccional, Vec2 } from "../compilador/fisico.ts";
import { anclajeBasico } from "../comprobaciones/despieceLosas.ts";
import { despieceViguetas } from "../comprobaciones/despieceViguetas.ts";
import { pesoBarra } from "../comprobaciones/despieceVigas.ts";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import { AVISO_FABRICANTE } from "../secciones/chapas.ts";
import { esquinasTexto, mPorMm, partesCota, type Dibujo, type Vec2 as V } from "./dibujo.ts";
import { dxfLaminas } from "./dxf.ts";
import { claveLosa, FALLA } from "./estado.ts";
import { juegoPlanos } from "./juego.ts";
import { sePisan } from "./rotulos.ts";
import { panosArmados } from "./viguetas.ts";

const VIGUETA = { vigueta: { ancho: 0.12, bovedilla: 0.25, capa: 0.05, material: "HA" } };
const CHAPA = { intereje: 1, chapa: { perfil: "MT-60", espesor: 0.75, canto: 0.12, material: "HA" }, continuas: true };
const rad = (g: number) => (g * Math.PI) / 180;

/** Vigas de 30 según X cada tramo de `ys`, con sus pilares; los forjados, de `x0` a `x1` y de `y0` a `y1`, con las viguetas según Y. Todo girado `giro` grados. */
function modelo(ys: number[], xs: number[], panos: [string, number, number, number, number, Partial<PanoUnidireccional>][], giro = 0): ModeloFisico {
  const P = (x: number, y: number): Vec2 => (giro ? [x * Math.cos(rad(giro)) - y * Math.sin(rad(giro)), x * Math.sin(rad(giro)) + y * Math.cos(rad(giro))] : [x, y]);
  return {
    plantas: [{ id: "N1", altura: null }, { id: "N0", altura: 3 }],
    materiales: [{ id: "HA", tipo: "hormigon", fck: 25 }],
    secciones: [{ id: "S", material: "HA", forma: "rectangular", b: 0.3, h: 0.3 }, { id: "V", material: "HA", forma: "rectangular", b: 0.3, h: 0.5 }],
    pilares: xs.flatMap((x, i) => ys.map((y, j) => ({ id: `P${i * ys.length + j + 1}`, x: P(x, y)[0], y: P(x, y)[1], giro, desde: "N0", hasta: "N1", seccion: "S" }))),
    vigas: [...ys.map((y, j) => ({ id: `V${j + 1}`, planta: "N1", puntos: xs.map((x) => P(x, y)), seccion: "V" })), ...xs.map((x, i) => ({ id: `Z${i + 1}`, planta: "N1", puntos: ys.map((y) => P(x, y)), seccion: "V" }))],
    panos: panos.map(([id, x0, y0, x1, y1, mas]) => ({ id, planta: "N1", contorno: [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)], direccion: 90 + giro, intereje: 0.7, ...mas }) as PanoUnidireccional),
    casos: [{ id: "G", pesoPropio: true }],
  } as ModeloFisico;
}
const consultas = (f: ModeloFisico) => {
  const c = compilar(f);
  if (!c.valido) throw new Error(JSON.stringify(c.diagnosticos));
  return new Consultas(f, c, new Array(c.modelo.casos.length) as never);
};
const despiece = (f: ModeloFisico, armado: ArmadoProyecto) => despieceViguetas(consultas(f), panosArmados(f, armado, "N1"));
const NEG = { inferior: { n: 2, diametro: 12 }, negativos: { n: 1, diametro: 12 } };
const alza5 = (x: number) => Math.ceil(x / 0.05 - 1e-6) * 0.05;

describe("el despiece de los negativos", () => {
  const lb = anclajeBasico(12, 25, undefined, "superior", 0.3);
  // Desde la cara: el cuarto de la luz o el anclaje, más el canto
  const llega = (L: number) => alza5(Math.max(L / 4, lb) + 0.3);

  it("sobre un apoyo interior pasa a los dos lados y en los extremos acaba con patilla en el borde", () => {
    const f = modelo([0, 5, 9], [0, 5], [["F1", 0, 0, 5, 9, VIGUETA]]);
    const d = despiece(f, { viguetas: { F1: NEG } });
    expect(d.negativos).toHaveLength(3);
    const [a, b, c] = [...d.negativos].sort((p, q) => p.r.x.s[0] - q.r.x.s[0]);
    // Seis viguetas: a 0,70 de la primera, y ninguna que toque un zuncho
    for (const x of d.negativos) expect([x.r.lineas.length, x.r.n, x.tipo, x.panos]).toEqual([6, 6, "viguetas", ["F1"]]);
    const T = (x: typeof a) => x!.r.lineas[0]!.tramos[0]!;
    expect(T(a).s[0]).toBeCloseTo(-0.15 + 0.03, 9);
    expect(T(a).s[1]).toBeCloseTo(0.15 + llega(4.7), 9);
    expect(T(a).patillas[0]).toBeGreaterThanOrEqual(0.12);
    expect(T(a).patillas[1]).toBe(0);
    expect(T(b).s).toEqual([expect.closeTo(4.85 - llega(4.7), 9), expect.closeTo(5.15 + llega(3.7), 9)]);
    expect(T(b).patillas).toEqual([0, 0]);
    expect(T(c).s[1]).toBeCloseTo(9.15 - 0.03, 9);
    expect(T(c).patillas[1]).toBeGreaterThanOrEqual(0.12);
    const m = d.negativos.reduce((s, x) => s + x.r.lineas.reduce((v, l) => v + l.tramos.reduce((w, t) => w + t.largo, 0), 0), 0);
    expect(d.negativos.reduce((s, x) => s + x.r.kg, 0)).toBeCloseTo(m * pesoBarra(12), 9);
  });

  it("entre dos forjados que se siguen, una sola barra si llevan la misma; si no, cada uno la suya, anclada en el otro", () => {
    const f = modelo([0, 5, 9], [0, 5], [["F1", 0, 0, 5, 5, VIGUETA], ["F2", 0, 5, 5, 9, VIGUETA]]);
    const uno = despiece(modelo([0, 5, 9], [0, 5], [["F1", 0, 0, 5, 9, VIGUETA]]), { viguetas: { F1: NEG } });
    const dos = despiece(f, { viguetas: { F1: NEG, F2: NEG } });
    const firma = (d: typeof uno) => d.negativos.map((x) => x.r.lineas[0]!.tramos[0]!.s.map((v) => v.toFixed(6)).join(" ")).sort();
    expect(firma(dos)).toEqual(firma(uno));
    expect(dos.negativos.find((x) => x.panos.length === 2)?.panos).toEqual(["F1", "F2"]);
    const otra = despiece(f, { viguetas: { F1: NEG, F2: { ...NEG, negativos: { n: 1, diametro: 16 } } } });
    expect(otra.negativos).toHaveLength(4);
    const deF1 = otra.negativos.find((x) => x.panos[0] === "F1" && x.r.x.s[1] > 5)!;
    // Más allá de la cara de su apoyo, al menos su anclaje
    expect(deF1.r.lineas[0]!.tramos[0]!.s[1]).toBeGreaterThanOrEqual(4.85 + lb - 1e-9);
    expect(deF1.r.lineas[0]!.tramos[0]!.patillas).toEqual([0, 0]);
  });

  it("en un vano corto, los dos que se pisan son una sola barra", () => {
    const f = modelo([0, 5, 6.2, 11], [0, 5], [["F1", 0, 0, 5, 11, VIGUETA]]);
    const d = despiece(f, { viguetas: { F1: NEG } });
    expect(d.negativos).toHaveLength(3);
    const medio = d.negativos.find((x) => x.r.x.s[0] > 1 && x.r.x.s[1] < 10)!.r.lineas[0]!.tramos;
    expect(medio).toHaveLength(1);
    expect(medio[0]!.s).toEqual([expect.closeTo(4.85 - llega(4.7), 9), expect.closeTo(6.35 + llega(4.5), 9)]);
  });

  it("en un voladizo llega hasta la punta", () => {
    const f = modelo([0, 5], [0, 5], [["F1", 0, -1.5, 5, 5, VIGUETA]]);
    const d = despiece(f, { viguetas: { F1: NEG } });
    const t = [...d.negativos].sort((p, q) => p.r.x.s[0] - q.r.x.s[0])[0]!.r.lineas[0]!.tramos[0]!;
    expect(t.s[0]).toBeCloseTo(-1.5 + 0.03, 9);
    expect(t.patillas[0]).toBeGreaterThan(0);
  });

  it("la chapa: 0,3 de la luz a cada lado, sus barras repartidas en todo el ancho y los puntales, de lado a lado", () => {
    const f = modelo([0, 4, 8], [0, 5], [["F1", 0, 0, 5, 8, CHAPA]]);
    const d = despiece(f, { chapas: { F1: { puntales: 2, malla: { diametro: 6, separacion: 200 }, negativos: { diametro: 10, separacion: 200 } } } });
    const medio = d.negativos.find((x) => x.r.x.s[0] > 1 && x.r.x.s[1] < 7)!;
    const L = 3.7;
    const m = alza5(Math.max(0.3 * L, anclajeBasico(10, 25, undefined, "superior", 0.12)) + 0.12);
    expect(medio.r.lineas[0]!.tramos[0]!.s).toEqual([expect.closeTo(3.85 - m, 9), expect.closeTo(4.15 + m, 9)]);
    // Las franjas del cálculo, de metro en metro, con cinco barras cada una
    expect(medio.r.n).toBe(5 * d.panos[0]!.ejes.length);
    const paso = medio.r.lineas.slice(1).map((l, i) => l.t - medio.r.lineas[i]!.t);
    for (const p of paso) expect(p).toBeCloseTo(0.2, 6);
    expect(d.panos[0]!.puntales).toHaveLength(4);
    for (const l of d.panos[0]!.puntales) expect(Math.hypot(l[1]![0] - l[0]![0], l[1]![1] - l[0]![1])).toBeCloseTo(5, 6);
    expect(d.panos[0]!.puntales.map((l) => l[0]![1]).sort((a, b) => a - b)[0]).toBeCloseTo(0.15 + L / 3, 6);
  });

  it("sin negativos no hay barras, y girado todo sale igual", () => {
    const { negativos: _, ...sin } = NEG;
    expect(despiece(modelo([0, 5], [0, 5], [["F1", 0, 0, 5, 5, VIGUETA]]), { viguetas: { F1: sin } }).negativos).toEqual([]);
    const largos = (g: number) => despiece(modelo([0, 5, 9], [0, 5], [["F1", 0, 0, 5, 9, VIGUETA]], g), { viguetas: { F1: NEG } }).negativos.map((x) => x.r.largos.map((v) => v.toFixed(4)).join()).sort();
    for (const g of [30, 90, 200]) expect(largos(g)).toEqual(largos(0));
  });
});

const textos = (d: Dibujo) => d.primitivas.flatMap((x) => (x.tipo === "texto" ? [x.texto] : []));
function pisados(d: Dibujo): string[] {
  const k = mPorMm(d.escala);
  const c = d.primitivas.flatMap((x): { t: string; q: V[] }[] => {
    const t = x.tipo === "texto" ? x : x.tipo === "cota" ? partesCota(x, k).texto : null;
    return t ? [{ t: t.texto, q: esquinasTexto(t, k) }] : [];
  });
  return c.flatMap((a, i) => c.slice(i + 1).flatMap((b) => (sePisan(a.q, b.q) ? [`${a.t} / ${b.t}`] : [])));
}

describe("la lámina", () => {
  const f = modelo([0, 5, 9], [0, 5, 10], [["F1", 0, 0, 5, 9, VIGUETA], ["F2", 5, 0, 10, 9, CHAPA]]);
  const armado: ArmadoProyecto = {
    viguetas: { F1: { ...NEG, montaje: { n: 1, diametro: 8 }, cercos: { diametro: 6, separacion: 150 } } },
    chapas: { F2: { puntales: 1, malla: { diametro: 6, separacion: 200 }, negativos: { diametro: 10, separacion: 200 } } },
  };
  const q = consultas(f);
  const p = { modelo: f, armado, nombre: "x" };
  const j = juegoPlanos(p, { consultas: q });
  const l = j.laminas.find((x) => x.id === "forjado-N1-viguetas")!;

  it("dice lo de cada forjado y de cada negativo, sin que nada se pise", () => {
    const ts = textos(l.ventanas[0]!.dibujo);
    expect(ts).toEqual(expect.arrayContaining(["F1 · 25+5/70", "inferior 2Ø12 por vigueta", "montaje 1Ø8, cØ6c/15", "F2 · MT-60/12", "malla Ø6c/20", "1 puntal por vano"]));
    expect(ts.filter((t) => /^1Ø12 en 6 viguetas L=\d+/.test(t))).toHaveLength(3);
    expect(ts.filter((t) => /^\d+Ø10c\/20 L=\d+/.test(t))).toHaveLength(3);
    expect(pisados(l.ventanas[0]!.dibujo)).toEqual([]);
    expect(l.avisos).toEqual([]);
    expect(j.avisos.join(" ")).not.toMatch(/viguetas/);
    // La ficha del fabricante manda, y el plano lo dice
    const papel = l.papel.flatMap((x) => (x.tipo === "texto" ? [x.texto] : [])).join(" ");
    expect(papel).toContain(AVISO_FABRICANTE.slice(0, 60));
    expect(dxfLaminas(j.laminas)).toContain("EST-VIGUETAS");
  });
  it("el replanteo dice en qué lámina está, y con un forjado que no cumple sale en borrador", () => {
    const r = j.laminas.find((x) => x.id === "replanteo-N1")!;
    expect(r.papel.some((x) => x.tipo === "texto" && x.texto === l.numero)).toBe(true);
    const mal = juegoPlanos(p, { consultas: q, borrador: { [claveLosa("F1")]: [FALLA] } }).laminas.find((x) => x.id === l.id)!;
    expect(mal.borrador).toEqual(["No cumplen: F1."]);
  });
  it("sin armado o sin calcular, lo dice", () => {
    expect(juegoPlanos({ modelo: f, nombre: "x" }, { consultas: q }).avisos.join(" ")).toMatch(/sin armado, sin dibujar: F1, F2/);
    const sin = juegoPlanos(p);
    expect(sin.laminas.some((x) => x.id === l.id)).toBe(false);
    expect(sin.avisos.join(" ")).toMatch(/salen con el modelo calculado/);
  });
});
