/**
 * Fase ES (`docs/fem3d/escaleras.md` §4): una escalera de ida y vuelta escrita con lo que hay hoy, dos rampas
 * y una meseta en una planta intermedia, suelta y dentro de un edificio de pórticos. Sólo para medir.
 */
import type { ApoyoLineal, CargaFisica, Losa, ModeloFisico, Planta, Vec2 } from "../../src/compilador/fisico.ts";

/** Ancho de tramo, ojo, largo en planta de un tramo, meseta y losa, m. */
export const [B, OJO, L, LM, T] = [1.1, 0.2, 2.24, 1.1, 0.16];
export const ANCHO = 2 * B + OJO;
/** kN/m² en proyección: el peldañeado y el solado, y el uso (vivienda, 2 + 1). */
export const [CM, Q] = [2.5, 3];
const rect = (x0: number, x1: number, y0: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** Los dos tramos y la meseta entre la planta `abajo` y la `arriba`, con la meseta en la planta `medio`; arranca y llega en x = x0. */
export function escalera(id: string, abajo: string, medio: string, arriba: string, x0: number, y0: number, material = "H"): { losas: Losa[]; cargas: CargaFisica[] } {
  const xm = x0 + L;
  const losa = (n: string, planta: string, contorno: Vec2[], plano?: Losa["plano"]): Losa => ({ id: `${id}${n}`, planta, material, espesor: T, contorno, ...(plano ? { plano } : {}) });
  const ya = y0 + B / 2;
  const yb = y0 + B + OJO + B / 2;
  const losas = [
    losa("1", medio, rect(x0, xm, y0, y0 + B), [{ x: xm, y: ya }, { x: x0, y: ya, planta: abajo }]),
    losa("M", medio, rect(xm, xm + LM, y0, y0 + ANCHO)),
    losa("2", arriba, rect(x0, xm, y0 + B + OJO, y0 + ANCHO), [{ x: x0, y: yb }, { x: xm, y: yb, planta: medio }]),
  ];
  const cargas = losas.flatMap((l): CargaFisica[] => [
    { tipo: "superficie", id: `cm-${l.id}`, caso: "G", planta: l.planta, losa: l.id, q: [0, 0, l.plano ? -CM : -1], ...(l.plano ? { medida: "proyeccion" as const } : {}) },
    { tipo: "superficie", id: `q-${l.id}`, caso: "Q", planta: l.planta, losa: l.id, q: [0, 0, -Q], ...(l.plano ? { medida: "proyeccion" as const } : {}) },
  ]);
  return { losas, cargas };
}

type Vinculo = ApoyoLineal["coartados"];
const V = (ux: boolean, uy: boolean, uz: boolean): Vinculo => [ux, uy, uz, false, false, false];

export interface Suelta {
  /** Lo horizontal en los dos forjados: sujeta en los dos, o la llegada desliza. */
  horizontal: "sujeta" | "desliza";
  /** El rellano: en un muro en su fondo, en tres lados o al aire. */
  rellano: "fondo" | "tres" | "nada";
}

export function suelta(o: Suelta): ModeloFisico {
  const e = escalera("E", "B", "R", "A", 0, 0);
  const lado = (id: string, planta: string, puntos: Vec2[], coartados: Vinculo): ApoyoLineal => ({ id, planta, puntos, coartados });
  const [xm, xf] = [L, L + LM];
  return {
    plantas: [{ id: "A", altura: null }, { id: "R", altura: 1.5 }, { id: "B", altura: 1.5 }].map((p) => ({ ...p, diafragma: "ninguno" }) as Planta),
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }],
    secciones: [],
    pilares: [],
    losas: e.losas,
    apoyosLineales: [
      lado("abajo", "B", [[0, 0], [0, B]], V(true, true, true)),
      lado("arriba", "A", [[0, B + OJO], [0, ANCHO]], V(o.horizontal === "sujeta", true, true)),
      ...(o.rellano === "nada" ? [] : [lado("fondo", "R", [[xf, 0], [xf, ANCHO]], V(false, false, true))]),
      ...(o.rellano === "tres" ? [lado("lado1", "R", [[xm, 0], [xf, 0]], V(false, false, true)), lado("lado2", "R", [[xm, ANCHO], [xf, ANCHO]], V(false, false, true))] : []),
    ],
    casos: [{ id: "G", pesoPropio: true }, { id: "Q" }],
    cargas: e.cargas,
  } as ModeloFisico;
}

/** Largo en planta de una escalera recta de un tramo, m. */
export const LR = 4.2;
/** Una losa recta de forjado a forjado. */
function recta(id: string, abajo: string, arriba: string, x0: number, y0: number): { losas: Losa[]; cargas: CargaFisica[] } {
  const y = y0 + B / 2;
  const l: Losa = { id, planta: arriba, material: "H", espesor: T, contorno: rect(x0, x0 + LR, y0, y0 + B), plano: [{ x: x0 + LR, y }, { x: x0, y, planta: abajo }] };
  return { losas: [l], cargas: [{ tipo: "superficie", id: `cm-${id}`, caso: "G", planta: arriba, losa: id, q: [0, 0, -CM], medida: "proyeccion" }] };
}

/**
 * Un edificio de 3 plantas y 3 × 2 vanos de 5 m, con pilares de 30 × 30, vigas de 30 × 50 y losas de 20, y la
 * escalera en el vano de en medio o en el de la esquina: de ida y vuelta con el rellano al aire, la misma con
 * el rellano sobre un murete (sólo vertical), o recta de un tramo.
 */
export function edificio(con: null | "aire" | "murete" | "recta", donde: "medio" | "esquina", hueco2: "u" | "recta" = con === "recta" ? "recta" : "u"): ModeloFisico {
  const plantas = hueco2 === "u" ? ["P3", "M3", "P2", "M2", "P1", "M1", "P0"] : ["P3", "P2", "P1", "P0"];
  const forjados = ["P3", "P2", "P1"];
  const [xs, ys] = [[0, 5, 10, 15], [0, 5, 10]];
  const x0 = (donde === "medio" ? 5 : 0) + (hueco2 === "u" ? 1.2 : 0.4);
  const y0 = 1.3;
  const hueco = hueco2 === "u" ? rect(x0, x0 + L + LM, y0, y0 + ANCHO) : rect(x0, x0 + LR, y0, y0 + B);
  const pisos = [["P0", "M1", "P1"], ["P1", "M2", "P2"], ["P2", "M3", "P3"]];
  const es = con ? pisos.map(([a, m, b], i) => (con === "recta" ? recta(`E${i + 1}`, a!, b!, x0, y0) : escalera(`E${i + 1}`, a!, m!, b!, x0, y0))) : [];
  return {
    plantas: plantas.map((id, i) => ({ id, altura: i === 0 ? null : hueco2 === "u" ? 1.5 : 3, ...(forjados.includes(id) ? {} : { diafragma: "ninguno" }) })),
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }],
    secciones: [{ id: "p", material: "H", forma: "rectangular", b: 0.3, h: 0.3 }, { id: "v", material: "H", forma: "rectangular", b: 0.3, h: 0.5 }],
    pilares: xs.flatMap((x) => ys.map((y) => ({ id: `P${x}-${y}`, x, y, desde: "P0", hasta: "P3", seccion: "p" }))),
    vigas: forjados.flatMap((planta) => [
      ...ys.map((y) => ({ id: `X${y}-${planta}`, planta, puntos: xs.map((x) => [x, y]), seccion: "v" })),
      ...xs.map((x) => ({ id: `Y${x}-${planta}`, planta, puntos: ys.map((y) => [x, y]), seccion: "v" })),
      // La viga de la que arranca y a la que llega la escalera
      { id: `VE-${planta}`, planta, puntos: [[x0, 0], [x0, 5]], seccion: "v" },
      ...(hueco2 === "recta" ? [{ id: `VF-${planta}`, planta, puntos: [[x0 + LR, 0], [x0 + LR, 5]], seccion: "v" }] : []),
    ]),
    losas: [...forjados.map((planta) => ({ id: `L-${planta}`, planta, material: "H", espesor: 0.2, contorno: rect(0, 15, 0, 10), huecos: [hueco] })), ...es.flatMap((e) => e.losas)],
    ...(con ? { apoyosLineales: [{ id: "pie", planta: "P0", puntos: [[x0, y0], [x0, y0 + B]], coartados: V(true, true, true) }, ...(con === "murete" ? pisos.map(([, m]) => ({ id: `R-${m}`, planta: m, puntos: [[x0 + L + LM, y0], [x0 + L + LM, y0 + ANCHO]], coartados: V(false, false, true) })) : [])] } : {}),
    casos: [{ id: "G", pesoPropio: true }, { id: "Q" }, { id: "X" }, { id: "Y" }],
    cargas: [
      ...es.flatMap((e) => e.cargas),
      ...forjados.flatMap((planta, i) => (["X", "Y"] as const).map((caso) => ({ tipo: "puntual", id: `${caso}-${planta}`, caso, planta, x: 7.5, y: 5, F: caso === "X" ? [100 * (3 - i), 0, 0] : [0, 100 * (3 - i), 0] }))),
    ],
  } as unknown as ModeloFisico;
}
