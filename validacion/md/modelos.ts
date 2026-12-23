/**
 * Fases MD e IN (`docs/fem3d/madera.md`, `docs/fem3d/incendio.md`): el edificio de madera de las pruebas.
 *
 * Dos plantas de 8 × 5 m con seis pilares de 160 × 160 GL24h empotrados:
 *  - P1 (a 3 m): vigas de 140 × 320 GL24h según X, de dos vanos de 4 m, con un paño de viguetas de 100 × 200
 *    C24 encima (sujeta su borde superior; no es un diafragma: MD-k), y vigas de 120 × 240 C24 según Y;
 *  - CUB (a 5,8 m): las mismas vigas sin forjado, con sus cargas en ellas: vuelcan con su luz;
 *  - una diagonal de 120 × 120 C24, un tirante sólo a tracción de 100 × 100 C24 y una barra horizontal
 *    en la cubierta.
 *
 * Con peso propio, cargas muertas, sobrecarga de uso, nieve y viento en las dos direcciones.
 */
import type { CargaFisica, Liberacion, ModeloFisico } from "../../src/compilador/fisico.ts";

export const ARTICULADA: { inicio: Liberacion; fin: Liberacion } = { inicio: [false, false, false, false, true, true], fin: [false, false, false, true, true, true] };

export function edificioMadera(): ModeloFisico {
  const XS = [0, 4, 8];
  const YS = [0, 5];
  const pilares = XS.flatMap((x, i) => YS.map((y, j) => ({ id: `S${2 * i + j + 1}`, x, y, desde: "C", hasta: "CUB", seccion: "P160" })));
  const vigas = ["P1", "CUB"].flatMap((planta) => [
    ...YS.map((y, j) => ({ id: `${planta}-X${j}`, planta, puntos: XS.map((x) => [x, y] as [number, number]), seccion: "V140x320", liberaciones: ARTICULADA })),
    ...XS.map((x, i) => ({ id: `${planta}-Y${i}`, planta, puntos: YS.map((y) => [x, y] as [number, number]), seccion: "V120x240", liberaciones: ARTICULADA })),
  ]);
  const cargas: CargaFisica[] = [
    { tipo: "superficie", id: "cm-P1", caso: "CM", planta: "P1", pano: "F1", q: [0, 0, -1] },
    { tipo: "superficie", id: "q-P1", caso: "Q", planta: "P1", pano: "F1", q: [0, 0, -2] },
  ];
  for (const viga of vigas.filter((x) => x.planta === "CUB")) {
    const ancho = viga.id.includes("-X") ? 2.5 : 0.5;
    cargas.push({ tipo: "viga", id: `cm-${viga.id}`, caso: "CM", viga: viga.id, ejes: "global", q: [0, 0, -0.5 * ancho] });
    cargas.push({ tipo: "viga", id: `s-${viga.id}`, caso: "S", viga: viga.id, ejes: "global", q: [0, 0, -1 * ancho] });
  }
  for (const [planta, f] of [["P1", 1], ["CUB", 0.6]] as const) {
    for (const y of YS) cargas.push({ tipo: "puntual", id: `wx-${planta}-${y}`, caso: "WX", planta, x: 0, y, F: [2 * f, 0, 0] });
    for (const x of XS) cargas.push({ tipo: "puntual", id: `wy-${planta}-${x}`, caso: "WY", planta, x, y: 0, F: [0, 2 * f, 0] });
  }
  return {
    plantas: [
      { id: "CUB", altura: null },
      { id: "P1", altura: 2.8 },
      { id: "C", altura: 3 },
    ],
    materiales: [
      { id: "GL24h", tipo: "madera", clase: "GL24h" },
      { id: "C24", tipo: "madera", clase: "C24" },
    ],
    secciones: [
      { id: "P160", material: "GL24h", forma: "rectangular", b: 0.16, h: 0.16 },
      { id: "V140x320", material: "GL24h", forma: "rectangular", b: 0.14, h: 0.32 },
      { id: "V120x240", material: "C24", forma: "rectangular", b: 0.12, h: 0.24 },
      { id: "VG100x200", material: "C24", forma: "rectangular", b: 0.1, h: 0.2 },
      { id: "B120", material: "C24", forma: "rectangular", b: 0.12, h: 0.12 },
      { id: "B100", material: "C24", forma: "rectangular", b: 0.1, h: 0.1 },
    ],
    pilares,
    vigas,
    panos: [{ id: "F1", planta: "P1", contorno: [[0, 0], [8, 0], [8, 5], [0, 5]], direccion: 90, intereje: 0.6, seccion: "VG100x200", pp: 0.6 }],
    barras: [
      { id: "D1", inicio: { planta: "C", x: 0, y: 0 }, fin: { planta: "P1", x: 4, y: 0 }, seccion: "B120", liberaciones: ARTICULADA },
      { id: "T1", inicio: { planta: "C", x: 8, y: 0 }, fin: { planta: "P1", x: 8, y: 5 }, seccion: "B100", soloTraccion: true, liberaciones: ARTICULADA },
      { id: "H1", inicio: { planta: "CUB", x: 0, y: 0 }, fin: { planta: "CUB", x: 4, y: 5 }, seccion: "B120", liberaciones: ARTICULADA },
    ],
    casos: [
      { id: "G", pesoPropio: true, accion: { tipo: "G" } },
      { id: "CM", accion: { tipo: "G" } },
      { id: "Q", accion: { tipo: "Q", psi: "uso-A" } },
      { id: "S", accion: { tipo: "S", psi: "nieve-hasta-1000" } },
      { id: "WX", accion: { tipo: "W", direccion: "X", familia: "viento", psi: "viento" } },
      { id: "WY", accion: { tipo: "W", direccion: "Y", familia: "viento", psi: "viento" } },
    ],
    cargas,
  };
}
