/** Fases IN2 e IN3: unos edificios mínimos, de hormigón y de acero, para probar el incendio de cada tipo de pieza. */
import type { ModeloFisico, Vec2 } from "../../src/compilador/fisico.ts";
import { seccionCatalogo } from "../ae/modelos.ts";

/**
 * Una planta: dos pilares de 30 × 40, una viga de 25 × 50 articulada en ellos con 6 m, y a 10 m, una losa
 * maciza de 20 sobre dos muros de 25.
 */
/** La carga muerta y la sobrecarga de la viga, kN/m, y su luz, m. */
export const [CARGA, SOBRECARGA, LUZ] = [12, 8, 6];
const MY = [false, false, false, false, true, true] as const;
const g90 = (p: Vec2): Vec2 => [-p[1], p[0]];
export function edificioHormigon(giro = false): ModeloFisico {
  const g = (p: Vec2): Vec2 => (giro ? g90(p) : p);
  const u = (x: number, y: number) => ({ x: g([x, y])[0], y: g([x, y])[1] });
  return {
    plantas: [{ id: "N1", altura: null, diafragma: "ninguno" }, { id: "N0", altura: 3 }],
    materiales: [{ id: "HA", tipo: "hormigon", fck: 25 }],
    secciones: [{ id: "P", material: "HA", forma: "rectangular", b: 0.3, h: 0.4 }, { id: "V", material: "HA", forma: "rectangular", b: 0.25, h: 0.5 }],
    pilares: [0, LUZ].map((x, i) => ({ id: `P${i + 1}`, ...u(x, 0), desde: "N0", hasta: "N1", seccion: "P", base: "empotrado" as const, giro: giro ? 90 : 0 })),
    vigas: [{ id: "V1", planta: "N1", puntos: [g([0, 0]), g([LUZ, 0])], seccion: "V", liberaciones: { inicio: MY, fin: MY } }],
    muros: [10, 15].map((y, i) => ({ id: `M${i + 1}`, desde: "N0", hasta: "N1", puntos: [g([0, y]), g([6, y])], espesor: 0.25, material: "HA", base: "empotrado" as const })),
    losas: [{ id: "L1", planta: "N1", contorno: ([[0, 10], [6, 10], [6, 15], [0, 15]] as Vec2[]).map(g), espesor: 0.2, material: "HA", eje1: giro ? 90 : 0 }],
    casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
    cargas: [
      { tipo: "viga", id: "cm", caso: "CM", viga: "V1", ejes: "global", q: [0, 0, -CARGA] },
      { tipo: "viga", id: "q", caso: "Q", viga: "V1", ejes: "global", q: [0, 0, -SOBRECARGA] },
      { tipo: "superficie", id: "ql", caso: "Q", planta: "N1", losa: "L1", q: [0, 0, -2] },
    ],
  } as ModeloFisico;
}

export interface VarianteMetal {
  /** La carga muerta y la sobrecarga de la viga, kN/m. */
  carga?: number;
  sobrecarga?: number;
  /** Lo que lleva encima la viga: nada, una losa o un forjado de viguetas de madera. */
  forjado?: "losa" | "madera";
  /** Una segunda planta igual encima. */
  dosPlantas?: boolean;
  pilar?: string;
  /** Todo girado 90° en planta. */
  giro?: boolean;
}

/** Fase IN3: dos pilares de acero de 4 m y una viga IPE 240 articulada en ellos con 6 m, en una planta (o en dos). */
export function edificioMetal(v: VarianteMetal = {}): ModeloFisico {
  const g = (p: Vec2): Vec2 => (v.giro ? g90(p) : p);
  const u = (x: number, y: number) => ({ x: g([x, y])[0], y: g([x, y])[1] });
  const pisos = v.dosPlantas ? ["N2", "N1"] : ["N1"];
  const contorno = ([[0, 0], [LUZ, 0], [LUZ, 3], [0, 3]] as Vec2[]).map(g);
  return {
    plantas: [...pisos.map((id, i) => ({ id, altura: i ? 4 : null, diafragma: "ninguno" as const })), { id: "N0", altura: 4 }],
    materiales: [{ id: "S275", tipo: "acero" }, { id: "HA", tipo: "hormigon", fck: 25 }, { id: "C24", tipo: "madera", clase: "C24" }],
    secciones: [seccionCatalogo(v.pilar ?? "HEB200"), seccionCatalogo("IPE240"), { id: "V", material: "C24", forma: "rectangular", b: 0.1, h: 0.2 }],
    pilares: [[0, 0], [LUZ, 0], ...(v.forjado ? [[0, 3], [LUZ, 3]] : [])].map(([x, y], i) => ({ id: `P${i + 1}`, ...u(x!, y!), desde: "N0", hasta: pisos[0]!, seccion: v.pilar ?? "HEB200", base: "empotrado" as const, giro: v.giro ? 90 : 0 })),
    vigas: pisos.flatMap((planta) => [0, ...(v.forjado ? [3] : [])].map((y, i) => ({ id: `V${i + 1}-${planta}`, planta, puntos: [g([0, y]), g([LUZ, y])], seccion: "IPE240", liberaciones: { inicio: MY, fin: MY } }))),
    ...(v.forjado === "losa" ? { losas: pisos.map((planta) => ({ id: `L-${planta}`, planta, contorno, espesor: 0.15, material: "HA", eje1: v.giro ? 90 : 0 })) } : {}),
    ...(v.forjado === "madera" ? { panos: pisos.map((planta) => ({ id: `F-${planta}`, planta, contorno, direccion: v.giro ? 180 : 90, intereje: 0.6, seccion: "V", pp: 0.4 })) } : {}),
    casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
    cargas: pisos.flatMap((planta) => [
      { tipo: "viga", id: `cm-${planta}`, caso: "CM", viga: `V1-${planta}`, ejes: "global", q: [0, 0, -(v.carga ?? 10)] },
      { tipo: "viga", id: `q-${planta}`, caso: "Q", viga: `V1-${planta}`, ejes: "global", q: [0, 0, -(v.sobrecarga ?? 8)] },
    ]),
  } as unknown as ModeloFisico;
}
