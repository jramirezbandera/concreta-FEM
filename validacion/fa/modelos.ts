/** Fase FA: el edificio de hormigón con un muro de fábrica de `medir.ts` y `juntas.ts`. */
import type { ModeloFisico } from "../../src/compilador/fisico.ts";

export const PLANTAS = ["P3", "P2", "P1"] as const;
export const CASOS = ["G", "Q", "WX", "WY"] as const;
/** Fuerza de viento por planta, kN: 10 m de frente, 3 m de altura y 1 kN/m² (media en la cubierta). */
export const VIENTO: Record<(typeof PLANTAS)[number], number> = { P3: 15, P2: 30, P1: 30 };

export function edificio(donde: "interior" | "extremo", t: number, fk: number): ModeloFisico {
  const xm = donde === "interior" ? 5 : 0;
  const E = 1000 * fk * 1000; // kN/m²
  const xs = [0, 5, 10].filter((x) => x !== xm);
  return {
    plantas: [...PLANTAS.map((id, i) => ({ id, altura: i ? 3 : 0 })), { id: "CIM", altura: 3 }],
    materiales: [
      { id: "HA-25", tipo: "hormigon", fck: 25 },
      { id: "FAB", tipo: "general", E, G: 0.4 * E, peso: 15 },
    ],
    secciones: [{ id: "P30", material: "HA-25", forma: "rectangular", b: 0.3, h: 0.3 }],
    casos: CASOS.map((id) => ({ id, ...(id === "G" ? { pesoPropio: true } : {}) })),
    pilares: xs.flatMap((x) => [0, 5, 10].map((y) => ({ id: `P${x}-${y}`, x, y, desde: "CIM", hasta: "P3", seccion: "P30" }))),
    vigas: [],
    losas: PLANTAS.map((planta) => ({ id: `L-${planta}`, planta, material: "HA-25", espesor: 0.22, contorno: [[-0.15, -0.15], [10.15, -0.15], [10.15, 10.15], [-0.15, 10.15]] })),
    muros: [{ id: "M", puntos: [[xm, 0], [xm, 10]], desde: "CIM", hasta: "P3", espesor: t, material: "FAB" }],
    cargas: PLANTAS.flatMap((planta) => [
      { tipo: "superficie", id: `cm-${planta}`, caso: "G", planta, losa: `L-${planta}`, q: [0, 0, -2] },
      { tipo: "superficie", id: `q-${planta}`, caso: "Q", planta, losa: `L-${planta}`, q: [0, 0, planta === "P3" ? -1 : -2] },
      { tipo: "puntual", id: `wx-${planta}`, caso: "WX", planta, x: 5, y: 5, F: [VIENTO[planta], 0, 0] },
      { tipo: "puntual", id: `wy-${planta}`, caso: "WY", planta, x: 5, y: 5, F: [0, VIENTO[planta], 0] },
    ]),
  } as unknown as ModeloFisico;
}
