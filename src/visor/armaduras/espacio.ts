/**
 * El armado en el espacio (`docs/fem3d/armado-3d.md`): cada barra con su eje en coordenadas del modelo, m.
 * Lo que comparten las piezas: qué es una barra, y cómo se lleva un eje de la planta a un lado. Puro.
 */
import type { Vec2 } from "../../compilador/fisico.ts";

export type V3 = [number, number, number];

/** De qué es una barra, para su color. */
export const GRUPOS_BARRAS_3D = ["pilar", "longitudinal", "superior", "cercos", "refuerzo", "esperas", "esquina", "choque"] as const;
export type GrupoBarra3D = (typeof GRUPOS_BARRAS_3D)[number];

/** El tipo de la pieza, el del sólido: con él la ocultan los filtros de la vista. */
export type TipoArmado3D = "pilar" | "viga" | "losa" | "muro" | "zapata";

/** Dónde está una barra en su pórtico: entre qué x (m) va, y de lado (mm, + a la izquierda), lo que se aparta del eje de su viga y hasta dónde puede dentro de sus cercos. */
export interface BarraDeViga {
  /** El índice de su pórtico (en `numerarPorticos`). */
  portico: number;
  cara: "superior" | "inferior";
  x: [number, number];
  patillas: [number, number];
  a: number;
  media: number;
}

export interface Barra3D {
  /** Su eje, de punta a punta. */
  p: V3[];
  /** Vuelve al primer punto (un cerco). */
  cerrada?: true;
  /** Ø, mm. */
  d: number;
  grupo: GrupoBarra3D;
  /** El id de selección de su pieza: el del sólido («P3», «V2», «P3/Z», «M1/ZK»). */
  pieza: string;
  /** Lo que se elige con un clic en ella, si no es su pieza (un refuerzo de una losa: «L1/R2»). */
  elige?: string;
  /** En una longitudinal de viga: lo que hace falta para revisar los nudos (`nudos.ts`). */
  viga?: BarraDeViga;
  /** Su patilla es más larga que el canto en el que dobla. */
  noCabe?: true;
  tipo: TipoArmado3D;
  /** La planta de la pieza en el sólido. */
  planta: string;
}

/** `m` índices repartidos entre 0 y n − 1, con los dos extremos (uno solo, el del medio). */
export const repartidos = (m: number, n: number): number[] => (m <= 0 ? [] : m === 1 ? [Math.floor((n - 1) / 2)] : Array.from({ length: Math.min(m, n) }, (_, j) => Math.round((j * (n - 1)) / (Math.min(m, n) - 1))));

export const unitario = (a: readonly number[], b: readonly number[]): Vec2 => {
  const [x, y] = [b[0]! - a[0]!, b[1]! - a[1]!];
  const l = Math.hypot(x, y);
  return l > 1e-12 ? [x / l, y / l] : [1, 0];
};

/** Un eje de la planta llevado `e` a su izquierda (−, a su derecha), a inglete en sus quiebros. */
export function alLado<P extends readonly number[]>(ps: readonly P[], e: number): Vec2[] {
  const n = ps.length;
  return ps.map((p, i): Vec2 => {
    const u = i > 0 ? unitario(ps[i - 1]!, p) : null;
    const v = i + 1 < n ? unitario(p, ps[i + 1]!) : null;
    const [a, b] = [u ?? v ?? [1, 0], v ?? u ?? [1, 0]];
    // (en un quiebro muy cerrado, el inglete se iría lejos: hasta tres veces el desplazamiento)
    const k = Math.max(1 + a[0] * b[0] + a[1] * b[1], 0.22);
    return [p[0]! - (e * (a[1] + b[1])) / k, p[1]! + (e * (a[0] + b[0])) / k];
  });
}

/** Lo que mide una barra, m. */
export function largoBarra(b: Pick<Barra3D, "p" | "cerrada">): number {
  let l = 0;
  for (let i = 1; i < b.p.length + (b.cerrada ? 1 : 0); i++) {
    const [u, v] = [b.p[i - 1]!, b.p[i % b.p.length]!];
    l += Math.hypot(v[0] - u[0], v[1] - u[1], v[2] - u[2]);
  }
  return l;
}
