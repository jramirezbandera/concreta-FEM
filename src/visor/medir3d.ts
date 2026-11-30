/**
 * Medir en la vista 3D: distancias por una polilínea y áreas por un polígono, con puntos del espacio.
 * Puro: la vista le da los puntos (m, en x, y, z del modelo) y pinta lo que sale.
 *
 * En 3D un píxel no es un punto: es un rayo. Por eso un punto de medir sólo sale de algo que se ve
 * (`engancharSegmentos3D`: un vértice, el punto medio o el punto más cercano de una arista del sólido
 * o de un eje del alámbrico; o el punto de la cara que corta el rayo, que pone la vista) o, con Mayús,
 * de una recta según X, Y o Z desde el último punto (`sobreEjes`). Nunca de un plano supuesto.
 */
import type { Vec2 } from "../agente/render/escena.ts";
import { centroide, poligonoSeCruza, type ModoMedir } from "./medir.ts";

export type Vec3 = readonly [number, number, number];

export interface ResultadoMedida3D {
  /** La longitud de cada tramo (en un área, también el de cierre). */
  tramos: number[];
  /** La suma de los tramos: la longitud de la polilínea o el perímetro. */
  total: number;
  /** Del primer punto al último. */
  dx: number;
  dy: number;
  dz: number;
  /** El área (≥ 0) del polígono y su centroide; sólo con tres puntos o más, en un área. */
  area: number | null;
  centroide: Vec3 | null;
  /** Lo que más se separa un vértice del plano medio del polígono, m (0 con tres puntos). */
  alabeo: number;
  /** Los vértices no están en un plano (`alabeo` por encima de la tolerancia): el área es la de su proyección en el plano medio. */
  noPlano: boolean;
  /** El contorno, en su plano, se corta a sí mismo. */
  seCruza: boolean;
}

/** Un polígono es plano si ningún vértice se separa de su plano medio más de 1 mm + 1e-4 de su perímetro. */
export const toleranciaPlano = (perimetro: number): number => 1e-3 + 1e-4 * perimetro;

const resta = (a: Vec3, b: Vec3): [number, number, number] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const punto = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vectorial = (a: Vec3, b: Vec3): [number, number, number] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norma = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);

/** Lo que mide una polilínea (distancia) o un polígono (área) con sus puntos del espacio. */
export function medir3D(modo: ModoMedir, ps: readonly Vec3[]): ResultadoMedida3D {
  const tramos: number[] = [];
  for (let i = 1; i < ps.length; i++) tramos.push(norma(resta(ps[i]!, ps[i - 1]!)));
  const cerrado = modo === "area" && ps.length >= 3;
  if (cerrado) tramos.push(norma(resta(ps[0]!, ps[ps.length - 1]!)));
  const total = tramos.reduce((s, x) => s + x, 0);
  const [a, b] = [ps[0], ps[ps.length - 1]];
  const d = a && b ? resta(b, a) : [0, 0, 0];
  const r: ResultadoMedida3D = { tramos, total, dx: d[0]!, dy: d[1]!, dz: d[2]!, area: null, centroide: null, alabeo: 0, noPlano: false, seCruza: false };
  if (!cerrado) return r;
  // El plano medio: su normal, la de Newell (respecto al primer vértice, para no perder cifras lejos del origen)
  const o = ps[0]!;
  const q = ps.map((p) => resta(p, o));
  const N: [number, number, number] = [0, 0, 0];
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
    const c = vectorial(q[j]!, q[i]!);
    N[0] += c[0];
    N[1] += c[1];
    N[2] += c[2];
  }
  const nn = norma(N);
  // Un lazo simétrico (un «ocho») tiene la normal de Newell nula: su plano, el de los tres primeros vértices no alineados
  let Nd: Vec3 = N;
  if (nn < 1e-12) {
    const otra = q.slice(2).map((p) => vectorial(q[1]!, p)).find((c) => norma(c) > 1e-12);
    if (!otra) return { ...r, area: 0, centroide: [ps.reduce((s, p) => s + p[0], 0) / ps.length, ps.reduce((s, p) => s + p[1], 0) / ps.length, ps.reduce((s, p) => s + p[2], 0) / ps.length] };
    Nd = otra;
  }
  const nd = norma(Nd);
  const n: Vec3 = [Nd[0] / nd, Nd[1] / nd, Nd[2] / nd];
  // El plano pasa por la media de los vértices
  const media = q.reduce((s, p) => s + punto(p, n), 0) / q.length;
  const alabeo = Math.max(...q.map((p) => Math.abs(punto(p, n) - media)));
  // Una base del plano: u, perpendicular a n y al eje del mundo que menos se le parece; v = n × u
  const eje: Vec3 = Math.abs(n[0]) <= Math.abs(n[1]) && Math.abs(n[0]) <= Math.abs(n[2]) ? [1, 0, 0] : Math.abs(n[1]) <= Math.abs(n[2]) ? [0, 1, 0] : [0, 0, 1];
  const u0 = vectorial(eje, n);
  const lu = norma(u0);
  const u: Vec3 = [u0[0] / lu, u0[1] / lu, u0[2] / lu];
  const v = vectorial(n, u);
  const plano: Vec2[] = q.map((p) => [punto(p, u), punto(p, v)]);
  const c = centroide(plano);
  return {
    ...r,
    area: nn / 2,
    centroide: [o[0] + c[0] * u[0] + c[1] * v[0] + media * n[0], o[1] + c[0] * u[1] + c[1] * v[1] + media * n[1], o[2] + c[0] * u[2] + c[1] * v[2] + media * n[2]],
    alabeo,
    noPlano: alabeo > toleranciaPlano(total),
    seCruza: poligonoSeCruza(plano),
  };
}

/** Un punto del espacio en px de la vista y su profundidad (menor, más cerca); null detrás de la cámara. */
export type Proyector = (x: number, y: number, z: number) => readonly [number, number, number] | null;

export type TipoEnganche3D = "vertice" | "medio" | "cercano";

export interface Enganche3D {
  /** El punto, en las coordenadas de los segmentos. */
  p: [number, number, number];
  tipo: TipoEnganche3D;
  /** Lo que dista del cursor en pantalla, px, y su profundidad. */
  d: number;
  z: number;
}

const ORDEN: Record<TipoEnganche3D, number> = { vertice: 0, medio: 1, cercano: 2 };

/**
 * Los puntos de unos segmentos (x, y, z de sus dos extremos, seguidos) a menos de `radio` px del
 * cursor, del mejor al peor: primero los vértices, luego los puntos medios y luego el punto más
 * cercano de un segmento; a igual tipo, el más cercano al cursor en pantalla y, empatados (a medio
 * píxel), el más cercano a la cámara. `cuales`: los índices de los segmentos que cuentan (null,
 * todos). Como mucho `tope` de cada tipo: quien los usa descarta los que no se ven.
 *
 * El «cercano» es el punto del segmento que se proyecta más cerca del cursor: se busca en pantalla
 * y se lleva al espacio con la corrección de la perspectiva (`proyecta` lo comprueba).
 */
export function engancharSegmentos3D(seg: Float32Array, cuales: ArrayLike<number> | null, proyecta: Proyector, x: number, y: number, radio: number, tope = 4): Enganche3D[] {
  const listas: Record<TipoEnganche3D, Enganche3D[]> = { vertice: [], medio: [], cercano: [] };
  const mejor = (a: Enganche3D, b: Enganche3D) => (Math.abs(a.d - b.d) > 0.5 ? a.d - b.d : a.z - b.z);
  const poner = (tipo: TipoEnganche3D, p: [number, number, number], q: readonly [number, number, number]) => {
    const d = Math.hypot(q[0] - x, q[1] - y);
    if (d > radio) return;
    const l = listas[tipo];
    const e: Enganche3D = { p, tipo, d, z: q[2] };
    // El mismo punto (el vértice que comparten dos aristas) no entra dos veces
    for (const o of l) if (Math.abs(o.p[0] - p[0]) < 1e-4 && Math.abs(o.p[1] - p[1]) < 1e-4 && Math.abs(o.p[2] - p[2]) < 1e-4) return;
    l.push(e);
    l.sort(mejor);
    if (l.length > tope) l.pop();
  };
  const n = cuales ? cuales.length : seg.length / 6;
  for (let k = 0; k < n; k++) {
    const i = 6 * (cuales ? cuales[k]! : k);
    const A: [number, number, number] = [seg[i]!, seg[i + 1]!, seg[i + 2]!];
    const B: [number, number, number] = [seg[i + 3]!, seg[i + 4]!, seg[i + 5]!];
    const a = proyecta(A[0], A[1], A[2]);
    const b = proyecta(B[0], B[1], B[2]);
    if (!a || !b) continue;
    // Fuera de la caja del segmento en pantalla ampliada con el radio, nada
    if (x < Math.min(a[0], b[0]) - radio || x > Math.max(a[0], b[0]) + radio || y < Math.min(a[1], b[1]) - radio || y > Math.max(a[1], b[1]) + radio) continue;
    poner("vertice", A, a);
    poner("vertice", B, b);
    const M: [number, number, number] = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2];
    const m = proyecta(M[0], M[1], M[2]);
    if (m) poner("medio", M, m);
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const l2 = dx * dx + dy * dy;
    if (l2 <= 0) continue;
    // El parámetro en pantalla, y dos pasos de corrección con la proyección de verdad (la perspectiva no es lineal a lo largo del segmento)
    let t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2));
    let C: [number, number, number] = [A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1]), A[2] + t * (B[2] - A[2])];
    let c = proyecta(C[0], C[1], C[2]);
    for (let paso = 0; paso < 4 && c; paso++) {
      const falta = ((x - c[0]) * dx + (y - c[1]) * dy) / l2;
      if (Math.abs(falta) < 1e-5) break;
      t = Math.max(0, Math.min(1, t + falta));
      C = [A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1]), A[2] + t * (B[2] - A[2])];
      c = proyecta(C[0], C[1], C[2]);
    }
    if (c) poner("cercano", C, c);
  }
  return [...listas.vertice, ...listas.medio, ...listas.cercano].sort((p, q) => ORDEN[p.tipo] - ORDEN[q.tipo] || mejor(p, q));
}

export interface Ortogonal3D {
  p: [number, number, number];
  /** 0, 1 o 2: según X, Y o Z. */
  eje: 0 | 1 | 2;
}

/**
 * Ortogonal en 3D: el punto de la recta según X, Y o Z por `desde` más cercano al rayo del cursor
 * (origen O y dirección D unitaria), en el eje cuya recta pasa más cerca del cursor en pantalla.
 * Con `hasta` (un enganche), el eje se elige igual y el punto es la proyección de `hasta` sobre él:
 * «en vertical hasta la cota de ese vértice».
 */
export function sobreEjes(desde: Vec3, O: Vec3, D: Vec3, proyecta: Proyector, x: number, y: number, hasta: Vec3 | null = null): Ortogonal3D | null {
  let mejor: { p: [number, number, number]; eje: 0 | 1 | 2; d: number } | null = null;
  const w = resta(desde, O);
  for (const eje of [0, 1, 2] as const) {
    const a: [number, number, number] = [0, 0, 0];
    a[eje] = 1;
    const b = punto(a, D);
    const den = 1 - b * b;
    // El eje, casi de punta: su recta es un punto en pantalla
    if (den < 1e-4) continue;
    const s = (b * punto(D, w) - punto(a, w)) / den;
    const p: [number, number, number] = [desde[0], desde[1], desde[2]];
    p[eje] = desde[eje]! + s;
    const q = proyecta(p[0], p[1], p[2]);
    if (!q) continue;
    const d = Math.hypot(q[0] - x, q[1] - y);
    if (!mejor || d < mejor.d) mejor = { p, eje, d };
  }
  if (!mejor) return null;
  if (hasta) {
    const p: [number, number, number] = [desde[0], desde[1], desde[2]];
    p[mejor.eje] = hasta[mejor.eje]!;
    return { p, eje: mejor.eje };
  }
  return { p: mejor.p, eje: mejor.eje };
}

/** Lo dibujado va en Float32 respecto a su origen: el punto se redondea a 0,1 mm (sus cifras de más son ruido). */
export const limpio3D = (p: Vec3): [number, number, number] => [Math.round(p[0] * 1e4) / 1e4 + 0, Math.round(p[1] * 1e4) / 1e4 + 0, Math.round(p[2] * 1e4) / 1e4 + 0];
