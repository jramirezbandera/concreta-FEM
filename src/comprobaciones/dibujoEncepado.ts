/**
 * Fase EP3: dónde van los tirantes de un encepado en planta, barra a barra, para dibujarlos: una banda
 * por cada par de micropilotes contiguos, del ancho de la perforación más dos recubrimientos (el del
 * módulo de encepados); con dos micropilotes, repartidas en todo el ancho. Cada barra llega al borde menos
 * el recubrimiento. Puro: vale en los ejes que se le den (los del pilar o los de la planta).
 */
import { salida } from "./armado.ts";
import type { Encepado } from "./armadoEncepados.ts";

type Vec2 = [number, number];

/** Las bandas, por los índices de sus dos micropilotes extremos (`posicionesMicropilotes`), y si llevan las barras de x o las de y. */
const BANDAS: Record<number, readonly [number, number, "x" | "y"][]> = {
  2: [[0, 1, "x"]],
  3: [[0, 1, "x"], [1, 2, "x"], [2, 0, "x"]],
  4: [[0, 1, "x"], [2, 3, "x"], [0, 2, "y"], [1, 3, "y"]],
  6: [[0, 1, "x"], [2, 3, "x"], [4, 5, "x"], [0, 4, "y"], [1, 5, "y"]],
};

/** Las barras de abajo de un encepado, cada una con sus dos puntas, m. `perforacion` y `recubrimiento`, en mm. */
export function tirantesEncepado(e: Pick<Encepado, "n" | "inferior">, micropilotes: readonly Vec2[], contorno: readonly Vec2[], perforacion: number, recubrimiento: number): Vec2[][] {
  const inf = e.inferior;
  if (!inf || e.n === undefined || micropilotes.length !== e.n || contorno.length < 3) return [];
  const c = recubrimiento / 1000;
  const r: Vec2[][] = [];
  for (const [i, j, dir] of BANDAS[e.n] ?? []) {
    const [a, b] = [micropilotes[i]!, micropilotes[j]!];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!(L > 1e-9)) continue;
    const u: Vec2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const v: Vec2 = [-u[1], u[0]];
    const barras = dir === "x" ? inf.nx : (inf.ny ?? inf.nx);
    if (!(barras >= 1) || barras > 60) continue;
    const ancho = e.n === 2 ? Math.max(0.1, 2 * salida(contorno, a, v) - 2 * c) : perforacion / 1000 + 2 * c;
    for (let k = 0; k < barras; k++) {
      const t = barras > 1 ? -ancho / 2 + (k * ancho) / (barras - 1) : 0;
      const p: Vec2 = [a[0] + t * v[0], a[1] + t * v[1]];
      const q: Vec2 = [b[0] + t * v[0], b[1] + t * v[1]];
      const [s0, s1] = [Math.max(0, salida(contorno, p, [-u[0], -u[1]]) - c), Math.max(0, salida(contorno, q, u) - c)];
      r.push([[p[0] - u[0] * s0, p[1] - u[1] * s0], [q[0] + u[0] * s1, q[1] + u[1] * s1]]);
    }
  }
  return r;
}
