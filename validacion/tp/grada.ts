/**
 * Torsión de los pilares (TP): un graderío de cine de 18 × 18 m que cruza los pilares a media altura.
 *
 *   bun validacion/tp/grada.ts [sinvigas]   escribe validacion/tp/grada.json (o grada-sinvigas.json)
 *
 * Con `sinvigas`, la grada apoya directamente en los pilares (sin las vigas según y de la grada).
 *
 * - C (±0), P0 (+4): vestíbulo, losa maciza de 25 en y ∈ [0, 6]; P1 (+8): losa de 25 en y ∈ [0, 6]
 *   y la grada, una losa de 25 de P0 (y = 6) a P1 (y = 18), al 33 %; P2 (+12): cubierta, losa de 25 entera.
 * - Pilares en la retícula de 6 m. Los de la fila y = 12 los cruza la grada a +6: los de los extremos,
 *   30 × 50; los de dentro, circulares de 50. Los demás, 40 × 40.
 * - Vigas de 40 × 60 en todas las líneas de pilares de cada losa; las de la grada (según y), con ella.
 * - Málaga, viento y sismo del programa, como los ejemplos de la app.
 */
import { writeFileSync } from "node:fs";

type V2 = [number, number];
const sinVigas = process.argv.includes("sinvigas");
const X = [0, 6, 12, 18];
const Y = [0, 6, 12, 18];
const seccion = (x: number, y: number) => (y === 12 ? (x === 0 || x === 18 ? "p3050" : "pD50") : "p4040");
const pilares = X.flatMap((x) => Y.map((y) => ({ id: `P${X.indexOf(x)}${Y.indexOf(y)}`, x, y, desde: "C", hasta: "P2", seccion: seccion(x, y) })));
let n = 0;
const viga = (planta: string, a: V2, b: V2) => ({ id: `V${++n}`, planta, puntos: [a, b], seccion: "v4060" });
const vigas = [
  // P0 y P1: el vestíbulo
  ...["P0", "P1"].flatMap((p) => [
    ...[0, 6].flatMap((y) => [0, 1, 2].map((i) => viga(p, [X[i]!, y], [X[i + 1]!, y]))),
    ...X.map((x) => viga(p, [x, 0], [x, 6])),
  ]),
  // P1: la grada (según y, con la rampa) y su borde alto
  ...(sinVigas ? [] : X.flatMap((x) => [viga("P1", [x, 6], [x, 12]), viga("P1", [x, 12], [x, 18])])),
  ...[0, 1, 2].map((i) => viga("P1", [X[i]!, 18], [X[i + 1]!, 18])),
  // P2: todas
  ...Y.flatMap((y) => [0, 1, 2].map((i) => viga("P2", [X[i]!, y], [X[i + 1]!, y]))),
  ...X.flatMap((x) => [0, 1, 2].map((i) => viga("P2", [x, Y[i]!], [x, Y[i + 1]!]))),
];
const rect = (x0: number, y0: number, x1: number, y1: number): V2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const modelo = {
  plantas: [
    { id: "P2", altura: null },
    { id: "P1", altura: 4 },
    { id: "P0", altura: 4 },
    { id: "C", altura: 4 },
  ],
  materiales: [{ id: "HA-30", tipo: "hormigon", fck: 30 }],
  secciones: [
    { id: "p4040", material: "HA-30", forma: "rectangular", b: 0.4, h: 0.4 },
    { id: "p3050", material: "HA-30", forma: "rectangular", b: 0.3, h: 0.5 },
    { id: "pD50", material: "HA-30", forma: "circular", D: 0.5 },
    { id: "v4060", material: "HA-30", forma: "rectangular", b: 0.4, h: 0.6 },
  ],
  pilares,
  vigas,
  losas: [
    { id: "L0", planta: "P0", material: "HA-30", espesor: 0.25, contorno: rect(-0.2, -0.2, 18.2, 6) },
    { id: "L1", planta: "P1", material: "HA-30", espesor: 0.25, contorno: rect(-0.2, -0.2, 18.2, 6) },
    { id: "GR", planta: "P1", material: "HA-30", espesor: 0.25, contorno: rect(-0.2, 6, 18.2, 18), plano: [{ x: 9, y: 18 }, { x: 9, y: 6, planta: "P0" }] },
    { id: "CU", planta: "P2", material: "HA-30", espesor: 0.25, contorno: rect(-0.2, -0.2, 18.2, 18.2) },
  ],
  casos: [
    { id: "G", pesoPropio: true, accion: { tipo: "G" } },
    { id: "CM", accion: { tipo: "G" } },
    { id: "Q", accion: { tipo: "Q", psi: "uso-C" } },
    { id: "QC", accion: { tipo: "Q", psi: "uso-G1" } },
  ],
  cargas: [
    ...[["L0", "P0"], ["L1", "P1"], ["GR", "P1"]].flatMap(([l, p]) => [
      { tipo: "superficie", id: `cm-${l}`, caso: "CM", planta: p, losa: l, q: [0, 0, -1.5] },
      { tipo: "superficie", id: `q-${l}`, caso: "Q", planta: p, losa: l, q: [0, 0, -5] },
    ]),
    { tipo: "superficie", id: "cm-CU", caso: "CM", planta: "P2", losa: "CU", q: [0, 0, -2] },
    { tipo: "superficie", id: "q-CU", caso: "QC", planta: "P2", losa: "CU", q: [0, 0, -1] },
  ],
  acciones: {
    emplazamiento: { ine: "29067", municipio: "Málaga", altitud: 10 },
    viento: { zona: "A", aspereza: "IV" },
    sismo: { terreno: "II", mu: 2 },
  },
};
const proyecto = {
  esquema: "concreta-fem/proyecto@1",
  nombre: "Graderío (torsión de los pilares)",
  modelo,
  obra: { armado: { fyk: 500, recubrimiento: 30, exposicion: "XC2", flechaActiva: 400, recubrimientoZapatas: 50 } },
};
writeFileSync(`${import.meta.dirname}/grada${sinVigas ? "-sinvigas" : ""}.json`, JSON.stringify(proyecto, null, 2));
console.log(`${pilares.length} pilares, ${vigas.length} vigas`);
