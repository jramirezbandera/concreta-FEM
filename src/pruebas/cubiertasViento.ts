/** Cubiertas de barras con sus faldones y sus fachadas, para probar el viento de la fase VC. */
import { contornoCubierta, piezasFachada } from "../compilador/fachadas.ts";
import type { Barra, Fachada, Faldon, ModeloFisico, Vec2, VientoEdificio } from "../compilador/fisico.ts";
import { proponerFaldones } from "../editor/faldones.ts";
import { cubiertaParYNudillo } from "./barras.ts";

export const VIENTO: VientoEdificio = { zona: "A", aspereza: "IV" };

/** El modelo con los faldones y las fachadas que propone el programa, y su viento. */
export function conCaras(f: ModeloFisico, viento: VientoEdificio = VIENTO): ModeloFisico {
  const faldones: Faldon[] = f.faldones ? [...f.faldones] : proponerFaldones(f).map((x, i) => ({ id: `FA${i + 1}`, ...x.faldon }));
  const m: ModeloFisico = { ...f, faldones, acciones: { ...f.acciones, viento } };
  const fachadas: Fachada[] = [...new Set(faldones.map((x) => x.planta))]
    .flatMap((p) => contornoCubierta(m, p))
    .map(({ muro: _m, ...x }) => x)
    .filter((x) => piezasFachada(m, x).length)
    .map((x, i) => ({ id: `FC${i + 1}`, ...x, apoya: piezasFachada(m, x) }));
  return { ...m, fachadas };
}

/** La cubierta a dos aguas de par y nudillo, de 6 × 9 m, cerrada y con viento. */
export const dosAguas = (viento?: VientoEdificio): ModeloFisico => conCaras(cubiertaParYNudillo(), viento);

/**
 * Un cobertizo cerrado a un agua, de A × B m: pilares de hormigón con vigas en sus cabezas, los de x = A más altos,
 * y pares de una a otra cada B/3. El alero bajo, a 3 m; la pendiente, según +X. Con `vuelo`, los pares pasan de las vigas (sólo
 * para el viento: sus extremos no caen en nada y no compila).
 */
export function unAgua(grados = 20, vuelo = 0, A = 6, B = 9): ModeloFisico {
  const tan = Math.tan((grados * Math.PI) / 180);
  const ys = [0, B / 3, (2 * B) / 3, B];
  const n = (x: number, y: number) => ({ planta: "N1", x, y, dz: x * tan });
  const barras: Barra[] = ys.map((y, i) => ({ id: `PR${i + 1}`, inicio: n(-vuelo, y), fin: n(A + vuelo, y), seccion: "par" }));
  // El dintel alto, sobre los pilares altos: una barra a la cota de los pares
  barras.push({ id: "DA", inicio: n(A, 0), fin: n(A, B), seccion: "par" });
  for (const y of [0, B]) barras.push({ id: `PA${y}`, inicio: { planta: "N1", x: A, y }, fin: n(A, y), seccion: "par" });
  return {
    plantas: [
      { id: "N1", altura: null, diafragma: "ninguno" },
      { id: "C", altura: 3, diafragma: "ninguno" },
    ],
    materiales: [
      { id: "HA-25", tipo: "hormigon", fck: 25 },
      { id: "GL24h", tipo: "madera", clase: "GL24h" },
    ],
    secciones: [
      { id: "P25x25", material: "HA-25", forma: "rectangular", b: 0.25, h: 0.25 },
      { id: "V25x40", material: "HA-25", forma: "rectangular", b: 0.25, h: 0.4 },
      { id: "par", material: "GL24h", forma: "rectangular", b: 0.14, h: 0.28 },
    ],
    pilares: [0, B].flatMap((y, i) => [0, A].map((x, j) => ({ id: `P${2 * i + j + 1}`, x, y, desde: "C", hasta: "N1", seccion: "P25x25" }))),
    vigas: [
      { id: "V1", planta: "N1", puntos: [[0, 0], [0, B]] as [Vec2, Vec2], seccion: "V25x40" },
      { id: "V2", planta: "N1", puntos: [[A, 0], [A, B]] as [Vec2, Vec2], seccion: "V25x40" },
      { id: "V3", planta: "N1", puntos: [[0, 0], [A, 0]] as [Vec2, Vec2], seccion: "V25x40" },
      { id: "V4", planta: "N1", puntos: [[0, B], [A, B]] as [Vec2, Vec2], seccion: "V25x40" },
    ],
    barras,
    casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }],
  } as ModeloFisico;
}

/** La cubierta a dos aguas sobre un forjado con diafragma rígido, a 3 m, de una casa de una planta. */
export function sobreForjado(viento?: VientoEdificio): ModeloFisico {
  const f = cubiertaParYNudillo();
  return conCaras(
    {
      ...f,
      plantas: [{ id: "N1", altura: null, diafragma: "rigido" }, f.plantas[1]!],
      losas: [{ id: "L1", planta: "N1", contorno: [[0, 0], [6, 0], [6, 9], [0, 9]], espesor: 0.25, material: "HA-25" }],
    },
    viento,
  );
}

/** El modelo girado 90° a la izquierda alrededor del origen: (x, y) → (−y, x). */
export function girado90(f: ModeloFisico): ModeloFisico {
  const g = (p: readonly number[]): Vec2 => [-p[1]! || 0, p[0]!];
  const xy = <T extends { x: number; y: number }>(p: T): T => ({ ...p, x: -p.y || 0, y: p.x });
  return {
    ...f,
    pilares: f.pilares!.map(xy),
    vigas: f.vigas!.map((v) => ({ ...v, puntos: v.puntos.map(g) })),
    barras: f.barras!.map((b) => ({ ...b, inicio: xy(b.inicio), fin: xy(b.fin) })),
    ...(f.losas ? { losas: f.losas.map((l) => ({ ...l, contorno: l.contorno.map(g) })) } : {}),
    ...(f.faldones ? { faldones: f.faldones.map((x) => ({ ...x, contorno: x.contorno.map(g) })) } : {}),
    ...(f.fachadas ? { fachadas: f.fachadas.map((x) => ({ ...x, puntos: x.puntos.map(g) as [Vec2, Vec2] })) } : {}),
  };
}
