/**
 * El aparejo con que se dibuja la fábrica: hiladas y juntas de sus piezas, para que un muro de ladrillo o
 * de bloque no se confunda con uno de hormigón, tampoco en blanco y negro (`docs/fem3d/fabrica.md` §14).
 *
 * **Es un símbolo, no el despiece:** piezas de 50 × 25 cm sea cual sea la de verdad, que a la escala de un
 * edificio no se vería.
 *
 * Puro: polígonos en su plano, con huecos (par-impar), y los segmentos que caen dentro.
 */
import type { Vec2 } from "../../compilador/fisico.ts";

/** Largo (0, sin juntas verticales) y alto de la pieza dibujada, y cada cuánto va una junta en planta, a través del muro. */
export const PIEZA_DIBUJADA = { largo: 0.5, alto: 0.25 };
export const PASO_JUNTAS_PLANTA = 0.25;

type Anillos = readonly (readonly (readonly [number, number])[])[];
const EPS = 1e-9;

/** Los trozos de la recta {eje = c} dentro de los anillos, en la otra coordenada. `eje` 0: vertical en x = c; 1: horizontal en y = c. */
function trozos(anillos: Anillos, eje: 0 | 1, c: number): [number, number][] {
  const o = eje === 0 ? 1 : 0;
  const xs: number[] = [];
  for (const r of anillos)
    for (let i = 0; i < r.length; i++) {
      const [a, b] = [r[i]!, r[(i + 1) % r.length]!];
      if (a[eje] > c !== b[eje] > c) xs.push(a[o] + ((c - a[eje]) / (b[eje] - a[eje])) * (b[o] - a[o]));
    }
  xs.sort((x, y) => x - y);
  const r: [number, number][] = [];
  for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1]! - xs[i]! > EPS) r.push([xs[i]!, xs[i + 1]!]);
  return r;
}

function limites(anillos: Anillos, k: 0 | 1): [number, number] {
  let [a, b] = [Infinity, -Infinity];
  for (const r of anillos) for (const q of r) [a, b] = [Math.min(a, q[k]), Math.max(b, q[k])];
  return [a, b];
}

/** Las hiladas y las juntas de un paño visto de frente, en (s, z): horizontales a cada alto y verticales al tresbolillo. */
export function aparejo(anillos: Anillos, pieza: { largo: number; alto: number } = PIEZA_DIBUJADA): [Vec2, Vec2][] {
  const [s0, s1] = limites(anillos, 0);
  const [z0, z1] = limites(anillos, 1);
  if (!(s1 > s0 && z1 > z0)) return [];
  const { largo, alto } = pieza;
  const r: [Vec2, Vec2][] = [];
  const hilada = (z: number) => Math.floor(z / alto + 1e-6);
  for (let k = hilada(z0); k * alto < z1 - 1e-6; k++) {
    const [b, t] = [k * alto, (k + 1) * alto];
    if (b > z0 + 1e-6) for (const [a, c] of trozos(anillos, 1, b)) r.push([[a, b], [c, b]]);
    if (!largo) continue;
    const desfase = Math.abs(k % 2) * (largo / 2);
    for (let i = Math.ceil((s0 - desfase) / largo + 1e-6); i * largo + desfase < s1 - 1e-6; i++) {
      const s = i * largo + desfase;
      for (const [a, c] of trozos(anillos, 0, s)) {
        const [x, y] = [Math.max(a, b), Math.min(c, t)];
        if (y - x > 1e-6) r.push([[s, x], [s, y]]);
      }
    }
  }
  return r;
}

/** Las juntas de un trozo de muro en planta: a través de él, cada `paso`, desde su primer punto. */
export function juntasPlanta(huella: readonly Vec2[], a: Vec2, b: Vec2, paso = PASO_JUNTAS_PLANTA): [Vec2, Vec2][] {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!(l > 0)) return [];
  const d: Vec2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  const local = huella.map((q): Vec2 => [(q[0] - a[0]) * d[0] + (q[1] - a[1]) * d[1], (q[1] - a[1]) * d[0] - (q[0] - a[0]) * d[1]]);
  const de = (s: number, t: number): Vec2 => [a[0] + s * d[0] - t * d[1], a[1] + s * d[1] + t * d[0]];
  const [s0, s1] = limites([local], 0);
  const r: [Vec2, Vec2][] = [];
  for (let i = Math.ceil(s0 / paso + 1e-6); i * paso < s1 - 1e-6; i++) for (const [x, y] of trozos([local], 0, i * paso)) r.push([de(i * paso, x), de(i * paso, y)]);
  return r;
}
