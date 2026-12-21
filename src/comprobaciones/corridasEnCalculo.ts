/**
 * Fase ZT2 (`docs/fem3d/comprobaciones.md` §8.49): la planta de las zapatas corridas de los muros en el
 * cálculo (`Muro.cimentacion`), en piezas convexas, cada una de su tramo, sin que ningún trozo de terreno
 * se cuente dos veces: los tramos, a inglete en los quiebros del muro y en sus juntas con otros (la de una
 * pieza de las comprobaciones, `plantaCorrida.ts` y `juntasMuros.ts`); y lo que se pisa con otra zapata,
 * de la primera que lo toma.
 *
 * Puro: sin IO.
 */
import type { Muro, PiezaCimentacionMuro, Vec2 } from "../compilador/fisico.ts";
import { corridaCompleta, vuelosDeTramo, type CorridaCompleta, type ZapataCorrida } from "./armadoCorridas.ts";
import { geometriaComun } from "./corridaComun.ts";
import { areaMomento, convexo, recortarSemiplano, type Poligono } from "./esquinasCorrida.ts";
import { cortesMuros, type MuroCorrida } from "./juntasMuros.ts";
import { plantaCorridaDetalle, type CortesCorrida } from "./plantaCorrida.ts";

/** Una zapata que ya ocupa su terreno: su planta, convexa. */
export interface TerrenoTomado {
  id: string;
  poligono: readonly Vec2[];
}

/** La planta de la zapata corrida de un muro, para el cálculo. */
export interface PlantaEnCalculo {
  piezas: PiezaCimentacionMuro[];
  rigida?: true;
  /** Las zapatas que se pisan con ella y se quedan con el terreno común. */
  solapa: string[];
}

/** m²: por debajo, dos zapatas se tocan y no se pisan. */
const AREA_MINIMA = 1e-4;

const antihorario = (p: readonly Vec2[]): Poligono => {
  let a = 0;
  for (let i = 0; i < p.length; i++) a += p[i]![0] * p[(i + 1) % p.length]![1] - p[(i + 1) % p.length]![0] * p[i]![1];
  return a < 0 ? [...p].reverse() : [...p];
};

/** p menos q (los dos convexos), en piezas convexas que no se solapan. */
export function restarConvexo(p: readonly Vec2[], q: readonly Vec2[]): Poligono[] {
  const r: Poligono[] = [];
  const Q = antihorario(q);
  let resto: Poligono = [...p];
  for (let i = 0; i < Q.length && resto.length >= 3; i++) {
    const [a, b] = [Q[i]!, Q[(i + 1) % Q.length]!];
    const fuera: Vec2 = [b[1] - a[1], -(b[0] - a[0])];
    const f = recortarSemiplano(resto, a, fuera);
    if (f.length >= 3 && areaMomento(f).A > 1e-9) r.push(f);
    resto = recortarSemiplano(resto, a, [-fuera[0], -fuera[1]]);
  }
  return resto.length >= 3 && areaMomento(resto).A > 1e-9 ? r : [[...p]];
}

/** El eje de un muro en tramos: su primer punto, su dirección y su largo. */
export const tramosDeMuro = (w: Pick<Muro, "puntos">): { A: [number, number]; u: [number, number]; largo: number }[] =>
  w.puntos.slice(1).map((B, i) => {
    const A = w.puntos[i]!;
    const largo = Math.hypot(B[0] - A[0], B[1] - A[1]);
    return { A: [A[0], A[1]], u: [(B[0] - A[0]) / largo, (B[1] - A[1]) / largo], largo };
  });

const vuelosDe = (w: Muro, z: CorridaCompleta): [number, number][] =>
  w.puntos.slice(1).map((_, i) => {
    const v = vuelosDeTramo(z, i);
    return [v.izquierda!, v.derecha!];
  });

/** La zapata corrida (o común) de un muro con sus medidas, o por qué no se puede meter en el cálculo. */
export function corridaParaCalculo(w: Muro, z: ZapataCorrida | undefined): { z: CorridaCompleta } | { motivo: "sin-dimensiones" | "comun-articulada" | "comun-abierta" } {
  if (!corridaCompleta(z, w.puntos.length - 1)) return { motivo: "sin-dimensiones" };
  if (!z.comun) return { z };
  if (w.base === "articulado") return { motivo: "comun-articulada" };
  return geometriaComun({ tramos: tramosDeMuro(w), espesor: w.espesor }, z.comun.vuelo!) ? { z } : { motivo: "comun-abierta" };
}

/** Los cortes de las corridas de unos muros de la misma planta en sus juntas (las comunes ni cortan ni se cortan). */
export function cortesEnCalculo(muros: readonly { w: Muro; z: CorridaCompleta }[]): Map<string, CortesCorrida> {
  const ws = muros.filter((x) => !x.z.comun).map(({ w, z }): MuroCorrida => ({ id: w.id, puntos: w.puntos, espesor: w.espesor, vuelos: vuelosDe(w, z) }));
  return ws.length > 1 ? cortesMuros(ws) : new Map();
}

/** La planta de la zapata de un muro en piezas de sus tramos, menos lo que ya toman otras. */
export function plantaEnCalculo(w: Muro, z: CorridaCompleta, cortes: CortesCorrida | undefined, tomado: readonly TerrenoTomado[]): PlantaEnCalculo {
  let piezas: { tramo: number; p: Poligono }[];
  const comun = z.comun ? geometriaComun({ tramos: tramosDeMuro(w), espesor: w.espesor }, z.comun.vuelo!) : null;
  if (comun) piezas = [{ tramo: 1, p: comun.contorno }];
  else {
    const vuelos = vuelosDe(w, z);
    const d = plantaCorridaDetalle(w.puntos, w.espesor, vuelos, cortes);
    const bien = d.trozos.length === w.puntos.length - 1 && d.trozos.every((t) => t.length >= 3 && convexo(t) && areaMomento(t).A > 1e-6);
    if (bien) piezas = [...d.trozos.map((p, i) => ({ tramo: i + 1, p })), ...d.juntas.flatMap((j) => (j.cuna ? [{ tramo: j.a + 1, p: j.cuna }] : []))];
    else {
      // Un tramo más corto que el ancho de su zapata: los rectángulos de los tramos, cada uno sin lo de los anteriores
      piezas = [];
      tramosDeMuro(w).forEach((t, i) => {
        const [y0, y1] = [-w.espesor / 2 - vuelos[i]![0], w.espesor / 2 + vuelos[i]![1]];
        const P = (s: number, y: number): Vec2 => [t.A[0] + s * t.u[0] + y * t.u[1], t.A[1] + s * t.u[1] - y * t.u[0]];
        let ps: Poligono[] = [[P(0, y0), P(t.largo, y0), P(t.largo, y1), P(0, y1)]];
        for (const x of [...piezas]) ps = ps.flatMap((p) => restarConvexo(p, x.p));
        piezas.push(...ps.map((p) => ({ tramo: i + 1, p })));
      });
    }
  }
  const solapa: string[] = [];
  for (const t of tomado) {
    const antes = piezas.reduce((a, x) => a + areaMomento(x.p).A, 0);
    const nuevas = piezas.flatMap((x) => restarConvexo(x.p, t.poligono).map((p) => ({ tramo: x.tramo, p })));
    if (antes - nuevas.reduce((a, x) => a + areaMomento(x.p).A, 0) <= AREA_MINIMA) continue;
    piezas = nuevas;
    if (!solapa.includes(t.id)) solapa.push(t.id);
  }
  return { piezas: piezas.map((x) => ({ tramo: x.tramo, poligono: x.p.map((q): Vec2 => [q[0], q[1]]) })), ...(comun ? { rigida: true as const } : {}), solapa };
}

/** Dónde sale del muro la viga centradora a un pilar: su punto en el eje, su tramo (desde 0) y el lado (+1, la derecha); null si no cae frente a ninguno. */
export function salidaCentradora(w: Pick<Muro, "puntos">, P: readonly [number, number]): { tramo: number; S: Vec2; luz: number; lado: number } | null {
  let mejor: { tramo: number; S: Vec2; luz: number; lado: number } | null = null;
  tramosDeMuro(w).forEach((t, i) => {
    const [dx, dy] = [P[0] - t.A[0], P[1] - t.A[1]];
    const a = dx * t.u[0] + dy * t.u[1];
    const y = dx * t.u[1] - dy * t.u[0];
    if (a < -1e-6 || a > t.largo + 1e-6) return;
    if (!mejor || Math.abs(y) < mejor.luz) mejor = { tramo: i, S: [t.A[0] + a * t.u[0], t.A[1] + a * t.u[1]], luz: Math.abs(y), lado: Math.sign(y) };
  });
  return mejor;
}
