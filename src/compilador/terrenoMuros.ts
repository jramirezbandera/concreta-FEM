/**
 * Fase ZT2 (`docs/fem3d/comprobaciones.md` §8.49): el terreno bajo la zapata corrida de un muro, como
 * muelles en los nudos de su base. Winkler lineal, como LC y ZT.
 *
 * La zapata es rígida a través del muro y sigue a su base: en un punto P de su planta, a la altura de
 * la estación s del tramo, el asiento es el de la base interpolado entre los dos nudos que rodean s, más
 * el giro de la base por el brazo de P a través del muro. Cada nudo j recibe entonces
 *
 *     K_j = k · ∫ φ_j · v·vᵀ dA,   v = [1, d_y, −d_x]   sobre (uz, rx, ry)
 *
 * con φ_j la función lineal del nudo a lo largo del tramo y d el vector del eje a P (la fila sumada,
 * como la de las losas de cimentación, CB-b): exacta en la fuerza y en los momentos de un asiento y un
 * giro a través cualesquiera, con la excentricidad de cada tramo. Más allá del último nudo (la esquina, el borde
 * que asoma), la zapata sigue rígida con él y d es el brazo entero. Bajo una puerta que llega a la base,
 * la franja va a los nudos de las dos jambas.
 *
 * A lo largo, la zapata es una barra (`CimentacionMuro.seccion`, `cimentacion.ts`): con la excentricidad de
 * un lado, su torsión se la lleva a las esquinas, donde el muro que llega la sujeta (medido frente a la
 * zapata mallada como losa, `validacion/zt/comparar.ts`).
 *
 *  - **Base articulada:** la zapata asienta con el muro y gira libre a través de él: su giro se
 *    condensa (el que anula el momento a través), nudo a nudo.
 *  - **Zapata común (`rigida`):** toda la base, un enlace rígido; el terreno, un muelle 6×6 en su
 *    maestro con todas las piezas.
 */
import type { Vec2 } from "./fisico.ts";

/** Lo del polígono con (P − O)·n ≥ 0. */
function semiplano(p: readonly Vec2[], O: Vec2, n: Vec2): Vec2[] {
  const r: Vec2[] = [];
  const d = (q: Vec2) => (q[0] - O[0]) * n[0] + (q[1] - O[1]) * n[1];
  for (let i = 0; i < p.length; i++) {
    const [a, b] = [p[i]!, p[(i + 1) % p.length]!];
    const [da, db] = [d(a), d(b)];
    if (da >= 0) r.push(a);
    if (da >= 0 !== db >= 0) {
      const t = da / (da - db);
      r.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    }
  }
  return r;
}

/** Una banda de una pieza de la zapata: el trozo de su polígono entre dos estaciones, con los nudos que la llevan. */
interface Banda {
  poligono: Vec2[];
  /** Índices de sus nudos en la cadena: uno en los extremos, dos dentro. */
  i: number;
  j: number | null;
}

/** Las bandas de una pieza convexa entre las estaciones `s` (crecientes) del tramo que sale de A con la dirección u. */
function bandas(poligono: readonly Vec2[], A: Vec2, u: Vec2, s: readonly number[]): Banda[] {
  const r: Banda[] = [];
  const en = (x: number): Vec2 => [A[0] + x * u[0], A[1] + x * u[1]];
  const menos: Vec2 = [-u[0], -u[1]];
  const poner = (p: Vec2[], i: number, j: number | null) => p.length >= 3 && r.push({ poligono: p, i, j });
  poner(semiplano(poligono, en(s[0]!), menos), 0, null);
  for (let k = 0; k + 1 < s.length; k++) poner(semiplano(semiplano(poligono, en(s[k]!), u), en(s[k + 1]!), menos), k, k + 1);
  poner(semiplano(poligono, en(s[s.length - 1]!), u), s.length - 1, null);
  return r;
}

/** Cuadratura de grado 4 en un triángulo (Dunavant, 6 puntos, pesos > 0): [λ1, λ2, peso]. */
const T4: readonly (readonly [number, number, number])[] = [
  [0.445948490915965, 0.445948490915965, 0.223381589678011],
  [0.10810301816807, 0.445948490915965, 0.223381589678011],
  [0.445948490915965, 0.10810301816807, 0.223381589678011],
  [0.091576213509771, 0.091576213509771, 0.109951743655322],
  [0.816847572980459, 0.091576213509771, 0.109951743655322],
  [0.091576213509771, 0.816847572980459, 0.109951743655322],
];

/** Lo que cada nudo de la banda pone en P: su índice en la cadena, φ y v = [1, d_y, −d_x]. */
function aporte(b: Banda, P: Vec2, X: readonly Vec2[], A: Vec2, u: Vec2, s: readonly number[]): { i: number; f: number; v: [number, number, number] }[] {
  if (b.j === null) {
    const Q = X[b.i]!;
    return [{ i: b.i, f: 1, v: [1, P[1] - Q[1], -(P[0] - Q[0])] }];
  }
  const t = ((P[0] - A[0]) * u[0] + (P[1] - A[1]) * u[1] - s[b.i]!) / (s[b.j]! - s[b.i]!);
  return ([[b.i, 1 - t], [b.j, t]] as const).map(([i, f]) => {
    const [dx, dy] = [P[0] - X[i]![0], P[1] - X[i]![1]];
    const a = dx * u[0] + dy * u[1];
    return { i, f, v: [1, dy - a * u[1], -(dx - a * u[0])] };
  });
}

/** El tramo de un muro sobre su zapata: los nudos de su base (en su orden a lo largo de él) y sus piezas. */
export interface TramoTerreno {
  A: Vec2;
  B: Vec2;
  nudos: readonly Vec2[];
  piezas: readonly (readonly Vec2[])[];
}

function ejes(t: TramoTerreno): { u: Vec2; s: number[]; orden: number[] } {
  const L = Math.hypot(t.B[0] - t.A[0], t.B[1] - t.A[1]);
  const u: Vec2 = [(t.B[0] - t.A[0]) / L, (t.B[1] - t.A[1]) / L];
  const s = t.nudos.map((X) => (X[0] - t.A[0]) * u[0] + (X[1] - t.A[1]) * u[1]);
  const orden = s.map((_, i) => i).sort((a, b) => s[a]! - s[b]!);
  return { u, s, orden };
}

/** Por nudo del tramo (en el orden de `nudos`), su K de 3×3 sobre (uz, rx, ry), por filas. */
export function rigidezTramo(t: TramoTerreno, k: number, articulado = false): number[][] {
  const { u, s, orden } = ejes(t);
  const X = orden.map((i) => t.nudos[i]!);
  const so = orden.map((i) => s[i]!);
  const K = t.nudos.map(() => new Array<number>(9).fill(0));
  for (const p of t.piezas)
    for (const b of bandas(p, t.A, u, so))
      for (let c = 1; c + 1 < b.poligono.length; c++) {
        const [P0, P1, P2] = [b.poligono[0]!, b.poligono[c]!, b.poligono[c + 1]!];
        const area = Math.abs((P1[0] - P0[0]) * (P2[1] - P0[1]) - (P1[1] - P0[1]) * (P2[0] - P0[0])) / 2;
        if (!(area > 0)) continue;
        for (const [l1, l2, w] of T4) {
          const l3 = 1 - l1 - l2;
          const P: Vec2 = [l1 * P0[0] + l2 * P1[0] + l3 * P2[0], l1 * P0[1] + l2 * P1[1] + l3 * P2[1]];
          for (const { i, f, v } of aporte(b, P, X, t.A, u, so)) {
            const M = K[orden[i]!]!;
            for (let g = 0; g < 3; g++) for (let h = 0; h < 3; h++) M[3 * g + h]! += k * w * area * f * (v[g]! * v[h]!);
          }
        }
      }
  return articulado ? K.map((M) => condensada(M, u).K) : K;
}

/**
 * La K de una zapata que gira libre alrededor del eje del tramo (u), y ese giro como función de lo del
 * muro: θ = g·(uz, rx, ry), que se suma al del nudo a lo largo de u.
 */
function condensada(M: readonly number[], u: Vec2): { K: number[]; g: [number, number, number] } {
  const a = [0, u[0], u[1]];
  const Ka = [0, 1, 2].map((r) => a[0]! * M[3 * r]! + a[1]! * M[3 * r + 1]! + a[2]! * M[3 * r + 2]!);
  const aKa = a.reduce((x, v, r) => x + v * Ka[r]!, 0);
  if (!(aKa > 0)) return { K: [...M], g: [0, 0, 0] };
  return { K: M.map((v, i) => v - (Ka[Math.floor(i / 3)]! * Ka[i % 3]!) / aKa), g: [-Ka[0]! / aKa, -Ka[1]! / aKa, -Ka[2]! / aKa] };
}

/** Un punto de la zapata y su asiento −uz como combinación de lo de los nudos del tramo: Σ c·(uz, rx, ry)_nudo. */
export interface PuntoTerreno {
  P: Vec2;
  /** Índices en `nudos` y sus coeficientes sobre (uz, rx, ry): uz(P) = Σ c·q. */
  c: { i: number; c: [number, number, number] }[];
}

/** Los vértices de las bandas de la zapata: en ellos están los extremos de la presión (es lineal en cada una). */
export function puntosTramo(t: TramoTerreno, k: number, articulado = false): PuntoTerreno[] {
  const { u, s, orden } = ejes(t);
  const X = orden.map((i) => t.nudos[i]!);
  const so = orden.map((i) => s[i]!);
  // Con la base articulada, el giro de la zapata de cada nudo es el del muro más θ = g·q
  const g = articulado ? rigidezTramo(t, k).map((M) => condensada(M, u).g) : null;
  return t.piezas.flatMap((p) =>
    bandas(p, t.A, u, so).flatMap((b) =>
      b.poligono.map((P) => ({
        P,
        c: aporte(b, P, X, t.A, u, so).map(({ i, f, v }) => {
          const n = orden[i]!;
          const va = v[1] * u[0] + v[2] * u[1];
          const h = g ? g[n]! : [0, 0, 0];
          return { i: n, c: [f * (v[0] + va * h[0]!), f * (v[1] + va * h[1]!), f * (v[2] + va * h[2]!)] as [number, number, number] };
        }),
      })),
    ),
  );
}

/** La K de 3×3 sobre (uz, rx, ry) de un sólido rígido que se apoya en las piezas, en el punto X. */
export function rigidezRigida(piezas: readonly (readonly Vec2[])[], X: Vec2, k: number): number[] {
  const K = new Array<number>(9).fill(0);
  for (const p of piezas)
    for (let c = 1; c + 1 < p.length; c++) {
      const [P0, P1, P2] = [p[0]!, p[c]!, p[c + 1]!];
      const area = Math.abs((P1[0] - P0[0]) * (P2[1] - P0[1]) - (P1[1] - P0[1]) * (P2[0] - P0[0])) / 2;
      for (const [l1, l2, w] of T4) {
        const l3 = 1 - l1 - l2;
        const v = [1, l1 * P0[1] + l2 * P1[1] + l3 * P2[1] - X[1], -(l1 * P0[0] + l2 * P1[0] + l3 * P2[0] - X[0])];
        for (let g = 0; g < 3; g++) for (let h = 0; h < 3; h++) K[3 * g + h]! += k * w * area * (v[g]! * v[h]!);
      }
    }
  return K;
}

/** El área de un polígono (positiva). */
export function areaPieza(p: readonly Vec2[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) a += p[i]![0] * p[(i + 1) % p.length]![1] - p[(i + 1) % p.length]![0] * p[i]![1];
  return Math.abs(a) / 2;
}

/** El defecto de una pieza de la zapata de un muro (tiene que ser un polígono convexo con área), o null. */
export function piezaNoValida(p: unknown): string | null {
  if (!Array.isArray(p) || p.length < 3 || p.some((q) => !Array.isArray(q) || q.length !== 2 || q.some((x) => typeof x !== "number" || !Number.isFinite(x)))) return "tiene que ser un polígono de al menos tres puntos";
  const P = p as Vec2[];
  if (!(areaPieza(P) > 1e-9)) return "no tiene área";
  const escala = Math.max(...P.map((q) => Math.hypot(q[0] - P[0]![0], q[1] - P[0]![1])));
  let signo = 0;
  for (let i = 0; i < P.length; i++) {
    const [a, b, c] = [P[i]!, P[(i + 1) % P.length]!, P[(i + 2) % P.length]!];
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cr) <= 1e-9 * escala * escala) continue;
    if (signo && Math.sign(cr) !== signo) return "no es convexa";
    signo = Math.sign(cr);
  }
  return null;
}
