/** PL5: los detalles de las escaleras de losa (`docs/fem3d/planos.md` §15). El programa no las calcula: se añaden a mano. Puro. */
import type { Vec2 } from "../dibujo.ts";
import { cada, Lapiz, type DetalleDibujado } from "./lapiz.ts";

/** Huella, tabica y grueso de la losa. */
const [H, T, E] = [0.28, 0.175, 0.18];
const m = T / H;
const [cos, sin] = [H / Math.hypot(H, T), T / Math.hypot(H, T)];
/** Lo que baja la cara de abajo respecto a la línea de los rincones, en vertical. */
const G = E / cos;
/** Los puntos de n peldaños desde un rincón, hacia arriba. */
const sube = (x: number, y: number, n: number): Vec2[] => Array.from({ length: n }, (_, i): Vec2[] => [[x + H * i, y + T * i], [x + H * i, y + T * (i + 1)]]).flat().concat([[x + H * n, y + T * n]]);
const REGLA = "En un rincón, la barra traccionada no se dobla siguiéndolo: se cortan dos, se cruzan y cada una se ancla recta.";
const CALCULO = "La escalera se calcula aparte: Ø y separación, los de su cuadro.";

export function escaleraArranque(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(25);
  const n = 5;
  const [ex, ey] = [H * n, T * n];
  const x0 = G / m;
  l.corte([...sube(0, 0, n), [ex + E * sin, ey - E * cos], [x0, 0], [0.5, 0], [0.5, -0.45], [-0.2, -0.45], [-0.2, 0]], [sube(0, 0, n).length - 1]);
  l.junta([0, 0], [x0, 0]);
  l.limpieza(-0.28, -0.55, 0.58, -0.45);
  // Las de abajo y las de arriba, y sus esperas
  const en = (d: number, x: number): Vec2 => [x, m * x - d / cos];
  const fin = (d: number): Vec2 => [ex + d * sin, ey - d * cos];
  l.barra([en(E - 0.03, x0 - 0.03), fin(E - 0.03)]);
  l.barra([en(0.035, 0.09), fin(0.035)]);
  l.barra([[0.03, -0.38], [0.2, -0.38], [0.2, -0.03], en(E - 0.05, 0.92)]);
  l.barra([[-0.12, -0.35], [0.06, -0.35], [0.06, -0.03], en(0.055, 0.72)]);
  for (const x of cada(0.45, 1.3, 0.17)) l.puntos([[x + 0.03 * sin, m * x - (E - 0.05) / cos + 0.02], [x, m * x - 0.075 / cos]], 10);
  l.nota("der", "Longitudinal inferior: la que trabaja", en(E - 0.03, 1.2));
  l.nota("izq", "Longitudinal superior", en(0.035, 1.15));
  l.nota("izq", "Esperas, con su solape", en(0.055, 0.5));
  l.nota("der", "Junta rugosa y limpia", [x0 - 0.02, 0]);
  l.nota("izq", "Zanja o losa de cimentación", [-0.1, -0.2]);
  return l.dibujo(id, titulo, [CALCULO, "Los peldaños, de hormigón en masa y a la vez que la losa."]);
}

export function escaleraEntrega(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(25);
  const n = 4;
  const [ax, ay] = [-H * n, -T * (n + 1)];
  const P = sube(ax, ay, n + 1).slice(0, -1);
  const V = 0.42;
  const xv = (-V + T + G) / m;
  l.corte([...P, [1.05, 0], [1.05, -0.25], [0.3, -0.25], [0.3, -V], [xv, -V], [ax + E * sin, ay - E * cos]], [P.length, P.length + 5]);
  const en = (d: number, x: number): Vec2 => [x, m * x - T - d / cos];
  const ini = (d: number): Vec2 => [ax + d * sin, ay - d * cos];
  // La de abajo sube recta hasta arriba del forjado; la de arriba del forjado baja por la losa
  l.barra([ini(E - 0.03), [0.467, -0.06], [0.85, -0.06]]);
  l.barra([[1.05, -0.035], [0.29, -0.035], en(0.035, -0.75)]);
  l.barra([ini(0.06), en(0.06, -0.3)]);
  l.barra([[1.05, -0.215], [0.06, -0.215]]);
  l.cerco(0.035, -V + 0.035, 0.265, -0.05, false);
  l.puntos([[0.052, -V + 0.052], [0.248, -V + 0.052], [0.248, -0.067], [0.052, -0.067]], 16);
  for (const x of cada(-1.0, -0.2, 0.17)) l.puntos([[x, m * x - T - (E - 0.055) / cos], [x, m * x - T - 0.09 / cos]], 10);
  l.nota("der", "La superior del forjado baja por la losa y se solapa", [0.8, -0.035]);
  l.nota("der", "Viga o zuncho de apoyo, según planta", [0.265, -0.32]);
  l.nota("izq", "Longitudinal inferior: cruza la viga y se ancla arriba", en(E - 0.03, -0.75));
  l.nota("izq", "Longitudinal superior", en(0.06, -0.5));
  return l.dibujo(id, titulo, [REGLA, CALCULO]);
}

export function escaleraRellano(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(30);
  const [L, n] = [1.25, 3];
  const [ax, ay] = [-H * n, -T * (n + 1)];
  const izq = sube(ax, ay, n + 1).slice(0, -1);
  const der = sube(L, 0, n);
  const [bx, by] = [L + H * n, T * n];
  const xa = (T + G - E) / m;
  const xb = L + (G - E) / m;
  l.corte([...izq, ...der, [bx + E * sin, by - E * cos], [xb, -E], [xa, -E], [ax + E * sin, ay - E * cos]], [izq.length + der.length - 1, izq.length + der.length + 3]);
  const a = (d: number, x: number): Vec2 => [x, m * x - T - d / cos];
  const b = (d: number, x: number): Vec2 => [x, m * (x - L) - d / cos];
  // Rincón de abajo: la del tramo sube recta y la del rellano entra recta en el tramo
  l.barra([[ax + (E - 0.03) * sin, ay - (E - 0.03) * cos], [0.467, -0.06], [0.85, -0.06]]);
  l.barra([[xb + 0.0, -E + 0.03], [0.04, -E + 0.03], [-0.17, -E + 0.03]]);
  l.barra([[xb, -E + 0.03], [bx + (E - 0.03) * sin, by - (E - 0.03) * cos]]);
  // Rincón de arriba: igual, al revés
  l.barra([a(0.04, -0.55), [0.3, -0.035], [L + 0.22, -0.035]]);
  l.barra([[bx + 0.04 * sin, by - 0.04 * cos], [L - 0.125, -E + 0.055], [L - 0.5, -E + 0.055]]);
  l.fila([0.5, -0.083], [1.1, -0.083], 4, 10);
  l.fila([0.35, -E + 0.052], [0.7, -E + 0.052], 3, 10);
  l.nota("izq", "Rincón de abajo: la inferior del tramo sube recta y se ancla en la cara de arriba del rellano", a(E - 0.03, -0.1));
  l.nota("der", "Rincón de arriba: la superior del tramo baja recta y se ancla en la cara de abajo del rellano", b(0.04, L + 0.25));
  l.nota("izq", "La inferior del rellano entra recta en el tramo", [-0.1, -E + 0.03]);
  l.nota("der", "Por fuera del quiebro la barra sí se puede doblar", [xb, -E + 0.03]);
  return l.dibujo(id, titulo, [REGLA, CALCULO]);
}

export function escaleraSeccion(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(15);
  l.corte([[-0.55, 0], [0.55, 0], [0.55, E], [-0.55, E]]);
  l.vista([[-0.55, E], [0.55, E], [0.55, E + T], [-0.55, E + T]], [], [0]);
  l.barra([[-0.515, 0.13], [-0.515, 0.03], [0.515, 0.03], [0.515, 0.13]]);
  l.barra([[-0.5, 0.06], [-0.5, E - 0.03], [0.5, E - 0.03], [0.5, 0.06]]);
  l.fila([-0.46, 0.048], [0.46, 0.048], 8, 12);
  l.fila([-0.46, E - 0.048], [0.46, E - 0.048], 6, 10);
  l.nota("der", "Peldaño, en masa", [0.3, E + 0.09]);
  l.nota("der", "Longitudinal superior", [0.46, E - 0.048]);
  l.nota("der", "Reparto: dobla en los dos cantos de la losa", [0.35, 0.03]);
  l.nota("izq", "Longitudinal inferior: la que trabaja", [-0.46, 0.048]);
  return l.dibujo(id, titulo, [CALCULO]);
}
