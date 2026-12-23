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

/**
 * Cubierta a cuatro aguas de A × B m sobre pilares y vigas de hormigón a 3 m: la cumbrera, a H, de y = r a y = B − r (sin
 * ella, una pirámide), las cuatro limatesas y pares cada A/4 en los dos sentidos, que acaban en las limatesas.
 */
export function cuatroAguas(A = 6, B = 9, H = 2, r = 3, viento?: VientoEdificio): ModeloFisico {
  const n = (x: number, y: number, dz = 0) => ({ planta: "N1", x, y, ...(dz ? { dz } : {}) });
  const M = A / 2;
  const barras: Barra[] = [
    ...(B - 2 * r > 0.1 ? [{ id: "CU", inicio: n(M, r, H), fin: n(M, B - r, H), seccion: "par" }] : []),
    ...[[0, 0, r], [A, 0, r], [0, B, B - r], [A, B, B - r]].map(([x, y, yc], i) => ({ id: `LT${i + 1}`, inicio: n(x!, y!), fin: n(M, yc!, H), seccion: "par" })),
  ];
  const paso = A / 4;
  const ys = [...new Set([...Array.from({ length: Math.round(B / paso) - 1 }, (_, i) => (i + 1) * paso), r, B - r])].sort((a, b) => a - b);
  ys.forEach((y, i) => {
    // A menos de r del extremo, el par acaba en la limatesa
    const f = Math.min(1, Math.min(y, B - y) / r);
    barras.push({ id: `PI${i + 1}`, inicio: n(0, y), fin: n(M * f, y, H * f), seccion: "par" }, { id: `PD${i + 1}`, inicio: n(A, y), fin: n(A - M * f, y, H * f), seccion: "par" });
  });
  [paso, M, A - paso].forEach((x, i) => {
    const f = Math.min(x, A - x) / M;
    barras.push({ id: `TA${i + 1}`, inicio: n(x, 0), fin: n(x, r * f, H * f), seccion: "par" }, { id: `TB${i + 1}`, inicio: n(x, B), fin: n(x, B - r * f, H * f), seccion: "par" });
  });
  const base = unAgua(20, 0, A, B);
  return conCaras({ ...base, barras }, viento);
}

/** El porche a un agua de `unAgua`, sin cerrar. */
export function porche(grados = 10, vuelo = 0, obstruccion?: number): ModeloFisico {
  return abierto(conCaras(unAgua(grados, vuelo)), obstruccion);
}
/** Una cubierta abierta por debajo: sus faldones, porches, y sin fachadas. */
export function abierto(m: ModeloFisico, obstruccion?: number): ModeloFisico {
  const { fachadas: _f, ...r } = m;
  return { ...r, faldones: m.faldones!.map((f) => ({ ...f, abierta: true, ...(obstruccion === undefined ? {} : { obstruccion }) })) };
}

/** La casa a dos aguas con un porche de 3 m delante de la fachada de x = 6, a un agua y más bajo (sólo para el viento: no compila). */
export function casaConPorche(viento?: VientoEdificio): ModeloFisico {
  const f = cubiertaParYNudillo();
  const pares: Barra[] = [0, 3, 6, 9].map((y, i) => ({ id: `PO${i + 1}`, inicio: { planta: "N1", x: 6, y }, fin: { planta: "N1", x: 9, y, dz: -0.6 }, seccion: "par" }));
  const m = conCaras({ ...f, barras: [...f.barras!, ...pares] }, viento);
  const po = m.faldones!.find((x) => x.apoya.includes("PO1"))!;
  const con: ModeloFisico = { ...m, faldones: m.faldones!.map((x) => (x === po ? { ...x, abierta: true } : x)), fachadas: [] };
  return conCaras(con, viento);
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
