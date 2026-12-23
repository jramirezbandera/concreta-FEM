/**
 * Fase LI (`docs/fem3d/losas-inclinadas.md`): las losas inclinadas.
 *
 * El compilador sigue trabajando por planta en 2D: la malla, las huellas, las uniones y las cargas se
 * hacen con la losa en el plano horizontal de su planta, como siempre. Al final, `inclinarModelo` sube
 * cada nudo del forjado a la cota del plano de su losa (LI-b, medido: la malla hecha en planta no
 * empeora con la pendiente). Así, sin ninguna losa con `plano`, la salida es la de antes bit a bit.
 *
 * Las cargas se calculan en planta con su total verdadero (las que van por superficie real, ya
 * multiplicadas por 1/cos θ en `cargas.ts`), y el paso final conserva la resultante de cada una: lo
 * que el motor reparte por superficie o por longitud real se divide por lo que ha crecido.
 */
import type { CargaBarra, CargaLamina, CasoCarga, ModeloAnalitico, Vec3 } from "../motor/modelo.ts";
import { cotasPlantas } from "./cotas.ts";
import { ejesBarra, puntosBarra } from "./barras.ts";
import type { Barra, Losa, ModeloFisico, Planta, Vec2, Viga } from "./fisico.ts";
import { rampaDeSegmento, type RampaGeo } from "./vigasRampa.ts";
import type { Recta } from "./piezas.ts";
import { distanciaABorde, puntoEnRegion } from "./poligonos.ts";

/** Pendiente máxima de una losa (45°): de ahí en adelante es un muro. */
export const PENDIENTE_MAXIMA = 1;
/** Lo que pueden diferir, en m, las cotas de dos planos en un nudo que comparten (el motor exige láminas planas a 1e-9). */
export const TOL_PLANOS = 1e-3;
/** A4-7: por debajo, dos planos dan la misma cota (el redondeo de la cuenta); hasta `TOL_PLANOS`, casan y el punto va a su media. */
export const TOL_PLANOS_EXACTO = 1e-10;
/** A4-7: lo que el eje 1 de una losa inclinada puede separarse de su línea de máxima pendiente o de la horizontal, rad (0,1°). */
export const TOL_EJE1_INCLINADA = 2e-3;
/** LI2: lo que puede separarse de la cota de una planta el lado de una rampa que se cose con ella, m. */
export const TOL_COSTURA = 1e-6;
/** Una fila de un muro bajo una losa inclinada no puede quedar con menos de esta parte de su altura. */
export const FILA_MINIMA = 1 / 3;
/** A4-2: el tramo libre mínimo de un pilar cuyo nudo sube una losa inclinada, m. */
export const TRAMO_MINIMO_PILAR = 0.1;

/** El plano de la cara superior de una losa: z = z0 + gx·(x − x0) + gy·(y − y0), en cotas absolutas. */
export interface PlanoLosa {
  x0: number;
  y0: number;
  z0: number;
  gx: number;
  gy: number;
  /** |∇z|: 0,3 es el 30 %. */
  pendiente: number;
  /** cos θ = 1/√(1 + pendiente²): superficie en planta entre superficie real. */
  cos: number;
}

export const cotaPlano = (p: PlanoLosa, x: number, y: number): number => p.z0 + p.gx * (x - p.x0) + p.gy * (y - p.y0);

/**
 * El plano de una losa con `plano`, o por qué no vale. `null` si es el horizontal de su planta (el mismo
 * modelo que sin él).
 */
export function planoDeLosa(l: Pick<Losa, "plano" | "planta">, cota: (planta: string) => number | undefined): PlanoLosa | null | { error: string; codigo?: string } {
  const pts = l.plano as unknown;
  if (!Array.isArray(pts) || (pts.length !== 2 && pts.length !== 3)) return { error: "el plano se da con dos puntos (la línea de máxima pendiente) o con tres, cada uno con su x, su y y, si no es la de la losa, su planta y su dz" };
  const P: [number, number, number][] = [];
  for (const q of pts as Record<string, unknown>[]) {
    if (typeof q !== "object" || q === null || !Number.isFinite(q.x) || !Number.isFinite(q.y)) return { error: "cada punto del plano necesita x e y (m)" };
    if (q.dz !== undefined && !Number.isFinite(q.dz)) return { error: "el dz de un punto del plano tiene que ser un número (m sobre la cota de su planta)" };
    if (q.planta !== undefined && typeof q.planta !== "string") return { error: "la planta de un punto del plano tiene que ser el id de una planta" };
    const c = cota((q.planta as string | undefined) ?? l.planta);
    if (c === undefined) return { error: `la planta «${String(q.planta)}» de un punto del plano no existe` };
    if (Number.isNaN(c)) return { error: `no se puede saber la cota de la planta ${String(q.planta ?? l.planta)} de un punto del plano` };
    P.push([q.x as number, q.y as number, c + ((q.dz as number | undefined) ?? 0)]);
  }
  const [A, B, C] = P as [[number, number, number], [number, number, number], [number, number, number] | undefined];
  let gx: number;
  let gy: number;
  const d1: Vec2 = [B[0] - A[0], B[1] - A[1]];
  const L1 = Math.hypot(d1[0], d1[1]);
  if (!(L1 > 1e-6)) return { error: "dos puntos del plano coinciden en planta" };
  if (!C) {
    // Dos puntos: la recta que los une es la línea de máxima pendiente
    const k = (B[2] - A[2]) / (L1 * L1);
    gx = d1[0] * k;
    gy = d1[1] * k;
  } else {
    const d2: Vec2 = [C[0] - A[0], C[1] - A[1]];
    const L2 = Math.hypot(d2[0], d2[1]);
    if (!(L2 > 1e-6) || !(Math.hypot(C[0] - B[0], C[1] - B[1]) > 1e-6)) return { error: "dos puntos del plano coinciden en planta" };
    const det = d1[0] * d2[1] - d1[1] * d2[0];
    if (!(Math.abs(det) > 1e-6 * L1 * L2)) return { error: "los tres puntos del plano están alineados en planta" };
    gx = ((B[2] - A[2]) * d2[1] - (C[2] - A[2]) * d1[1]) / det;
    gy = ((C[2] - A[2]) * d1[0] - (B[2] - A[2]) * d2[0]) / det;
  }
  const pendiente = Math.hypot(gx, gy);
  if (pendiente > PENDIENTE_MAXIMA + 1e-9)
    return { codigo: "losa/pendiente-excesiva", error: `la pendiente del plano es del ${(100 * pendiente).toFixed(0)} %, más de 45°: de ahí en adelante es un muro` };
  const cotaLosa = cota(l.planta)!;
  if (pendiente <= 1e-12) {
    if (Math.abs(A[2] - cotaLosa) <= 1e-9) return null;
    return { error: "el plano es horizontal y no está en la cota de su planta: eso es un desnivel (el campo desnivel), no un plano" };
  }
  return { x0: A[0], y0: A[1], z0: A[2], gx, gy, pendiente, cos: 1 / Math.sqrt(1 + pendiente * pendiente) };
}

interface Faldon {
  losa: number;
  id: string;
  contorno: readonly Vec2[];
  plano: PlanoLosa;
}

export interface Subida {
  /** Lo que sube el punto sobre la cota de su planta, m. */
  dz: number;
  /** ¿Queda fuera del diafragma rígido de su planta? (LI-a: lo que es sólo de losas inclinadas.) */
  fuera: boolean;
  /** Los planos que no casan en el punto: las losas y lo que difieren, m. */
  conflicto?: { ids: string[]; diferencia: number };
}

/** Dónde está cada losa inclinada y cuánto sube cada punto de su planta. */
export class Inclinacion {
  private readonly plantas = new Map<number, { faldones: Faldon[]; horizontales: (readonly Vec2[])[]; alcance: number }>();
  private readonly cache = new Map<string, Subida | null>();
  /** LI2: las rampas (por su índice en `ctx.losas`): van en su capa, no en la malla de su planta. */
  private readonly rampas = new Map<number, PlanoLosa>();

  private readonly cotas: readonly number[];
  /** Un nudo es de una losa si está en ella o en su contorno (a ε_geom: la geometría dibujada no se mueve). */
  private readonly eps: number;
  /** Lo que el arreglo puede haber unido (ε_snap): un nudo fuera de todo forjado por menos sigue al más cercano. */
  private readonly epsSnap: number;

  constructor(cotas: readonly number[], eps: number, epsSnap: number) {
    this.cotas = cotas;
    this.eps = eps;
    this.epsSnap = epsSnap;
  }

  private de(k: number) {
    let p = this.plantas.get(k);
    if (!p) this.plantas.set(k, (p = { faldones: [], horizontales: [], alcance: 0 }));
    return p;
  }

  faldon(k: number, losa: number, id: string, contorno: readonly Vec2[], plano: PlanoLosa): void {
    this.de(k).faldones.push({ losa, id, contorno, plano });
  }

  /** LI2: una rampa. No cuenta en lo que sube cada punto de su planta: sus nudos son sólo suyos. */
  rampa(losa: number, plano: PlanoLosa): void {
    this.rampas.set(losa, plano);
  }

  /** Un forjado horizontal de la planta (una losa sin plano o un paño): sus nudos van en la cota. */
  horizontal(k: number, contorno: readonly Vec2[]): void {
    this.de(k).horizontales.push(contorno);
  }

  /** Hasta dónde llega el plano de una losa fuera de su contorno: el ancho de la viga más ancha de la planta. */
  alcance(k: number, b: number): void {
    const p = this.de(k);
    p.alcance = Math.max(p.alcance, b);
  }

  get hay(): boolean {
    return this.rampas.size > 0 || [...this.plantas.values()].some((p) => p.faldones.length > 0);
  }

  /** ¿Tiene la planta alguna losa inclinada? */
  enPlanta(k: number): boolean {
    return (this.plantas.get(k)?.faldones.length ?? 0) > 0;
  }

  private static distancia(q: Vec2, c: readonly Vec2[]): number {
    return puntoEnRegion(q, { contorno: c, huecos: [] }) ? 0 : distanciaABorde(q, c);
  }

  /** Lo que sube un punto de la planta k, o null si no le toca ninguna losa inclinada. */
  subida(k: number, x: number, y: number): Subida | null {
    const p = this.plantas.get(k);
    if (!p || !p.faldones.length) return null;
    const clave = `${k}|${x}|${y}`;
    const ya = this.cache.get(clave);
    if (ya !== undefined) return ya;
    const q: Vec2 = [x, y];
    const d = p.faldones.map((f) => Inclinacion.distancia(q, f.contorno));
    let dentro = p.faldones.filter((_, i) => d[i]! <= this.eps);
    const enHorizontal = p.horizontales.some((c) => Inclinacion.distancia(q, c) <= this.eps);
    if (!dentro.length && !enHorizontal) {
      // Fuera de todo forjado: el eje de una viga de borde enrasada por fuera sigue al plano de su losa
      let mejor = -1;
      for (let i = 0; i < d.length; i++) if (d[i]! <= Math.max(p.alcance, this.epsSnap) + this.eps && (mejor < 0 || d[i]! < d[mejor]!)) mejor = i;
      if (mejor >= 0) dentro = [p.faldones[mejor]!];
    }
    let r: Subida | null = null;
    if (dentro.length) {
      const zs = dentro.map((f) => cotaPlano(f.plano, x, y) - this.cotas[k]!);
      const [lo, hi] = [Math.min(...zs), Math.max(...zs)];
      // A4-7: planos dados con coordenadas redondeadas (al milímetro) no casan a 1e-10: hasta 1 mm, a su media
      r = { dz: hi - lo > TOL_PLANOS_EXACTO ? (lo + hi) / 2 : zs[0]!, fuera: !enHorizontal };
      if (hi - lo > TOL_PLANOS) r.conflicto = { ids: dentro.map((f) => f.id), diferencia: hi - lo };
      else if (enHorizontal) {
        if (Math.max(Math.abs(lo), Math.abs(hi)) > TOL_PLANOS) r.conflicto = { ids: dentro.map((f) => f.id), diferencia: Math.max(Math.abs(lo), Math.abs(hi)) };
        r.dz = 0;
      }
    }
    this.cache.set(clave, r);
    return r;
  }

  /** LI5: el índice con que se registra el faldón de un paño (por su índice en `ctx.panos`), aparte de los de las losas. */
  static pano(i: number): number {
    return -1 - i;
  }

  /** 1/cos θ de una losa (por su índice en `ctx.losas`; un paño, `Inclinacion.pano(i)`): lo que crece su superficie; 1 si es horizontal. */
  crece(losa: number): number {
    const r = this.rampas.get(losa);
    if (r) return 1 / r.cos;
    for (const p of this.plantas.values()) for (const f of p.faldones) if (f.losa === losa) return 1 / f.plano.cos;
    return 1;
  }

  /**
   * Peso por metro en planta de una pieza recta de la planta k que pesa w por metro real, de la estación
   * a a la b de la recta O + σ·e: trozos [σ0, σ1, largo real/largo en planta, pendiente con signo], partidos donde la
   * recta cruza el contorno de una losa inclinada.
   */
  trozosPeso(k: number, O: readonly number[], e: readonly number[], a: number, b: number): [number, number, number, number][] {
    const p = this.plantas.get(k);
    if (!p || !p.faldones.length || !(b > a)) return [[a, b, 1, 0]];
    const cortes = [a, b];
    for (const f of p.faldones) {
      const c = f.contorno;
      for (let i = 0; i < c.length; i++) {
        const [A, B] = [c[i]!, c[(i + 1) % c.length]!];
        const [ux, uy] = [B[0] - A[0], B[1] - A[1]];
        const det = e[0]! * uy - e[1]! * ux;
        if (Math.abs(det) < 1e-12) continue;
        const [wx, wy] = [A[0] - O[0]!, A[1] - O[1]!];
        const s = (wx * uy - wy * ux) / det;
        const t = (wx * e[1]! - wy * e[0]!) / det;
        if (t >= -1e-9 && t <= 1 + 1e-9 && s > a + 1e-9 && s < b - 1e-9) cortes.push(s);
      }
    }
    cortes.sort((x, y) => x - y);
    const r: [number, number, number, number][] = [];
    for (let i = 0; i + 1 < cortes.length; i++) {
      const [s0, s1] = [cortes[i]!, cortes[i + 1]!];
      if (!(s1 - s0 > 1e-9)) continue;
      // La pendiente del trozo, con dos puntos de su interior (los extremos pueden ser de dos planos)
      const [u, v] = [s0 + (s1 - s0) / 4, s1 - (s1 - s0) / 4];
      const dz = (this.subida(k, O[0]! + v * e[0]!, O[1]! + v * e[1]!)?.dz ?? 0) - (this.subida(k, O[0]! + u * e[0]!, O[1]! + u * e[1]!)?.dz ?? 0);
      r.push([s0, s1, Math.hypot(v - u, dz) / (v - u), dz / (v - u)]);
    }
    return r.length ? r : [[a, b, 1, 0]];
  }
}

const resta = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const largo = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const escala = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];

function areaLamina(m: ModeloAnalitico, i: number, dz?: Float64Array): number {
  const P = m.laminas![i]!.nudos.map((n): Vec3 => [m.nudos[n]!.x, m.nudos[n]!.y, m.nudos[n]!.z + (dz ? dz[n]! : 0)]);
  const [a, b] = [resta(P[2]!, P[0]!), resta(P[3]!, P[1]!)];
  return 0.5 * Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]);
}

export interface ModeloInclinado {
  modelo: ModeloAnalitico;
  /** Por barra: lo que crece de nudo a nudo y si es vertical (un pilar o una barra): sus zonas rígidas conservan su largo y su carga va por metro real. */
  barras: { crece: number; fijas: boolean }[];
}

/**
 * Los offsets de una barra cuando su eje de nudo a nudo pasa de `eje` a `eje2`: los de una vertical
 * (`fijas`), los mismos; en las demás, los extremos del tramo flexible siguen en la recta que une los
 * nudos, a la misma fracción.
 */
function offsetsInclinados(eje: Vec3, eje2: Vec3, di: Vec3, dj: Vec3, vertical: boolean): { fijas: boolean; ei: Vec3; ej: Vec3 } {
  const Ln = largo(eje);
  const fijas = vertical || !(Math.hypot(eje[0], eje[1]) > 1e-9);
  if (fijas) return { fijas, ei: di, ej: dj };
  const mover = (d: Vec3): Vec3 => {
    const t = (d[0] * eje[0] + d[1] * eje[1] + d[2] * eje[2]) / (Ln * Ln);
    return [d[0] + t * (eje2[0] - eje[0]), d[1] + t * (eje2[1] - eje[1]), d[2] + t * (eje2[2] - eje[2])];
  };
  return { fijas, ei: mover(di), ej: mover(dj) };
}

/**
 * La recta de una barra (fase BN) ya inclinada: su eje, sus estaciones y sus ejes locales son los de la
 * barra de verdad, con los extremos de su tramo flexible donde los deja `inclinarModelo`. `null` si la
 * barra se queda sin longitud.
 * - `ip` y `jp`: los extremos del tramo flexible en plano, en las estaciones `s[1]` y `s[2]` de [0, s[3]].
 * - `Xi` y `Xj`: los nudos, en plano; `sube`, lo que sube cada nudo de la topología.
 */
export function inclinarRecta(r: Recta, b: { i: number; j: number; ip: Vec3; jp: Vec3; s: readonly number[] }, Xi: Vec3, Xj: Vec3, sube: Float64Array, giro: number, eps: number): Recta | null {
  const [Yi, Yj]: [Vec3, Vec3] = [[Xi[0], Xi[1], Xi[2] + sube[b.i]!], [Xj[0], Xj[1], Xj[2] + sube[b.j]!]];
  const { ei, ej } = offsetsInclinados(resta(Xj, Xi), resta(Yj, Yi), resta(b.ip, Xi), resta(b.jp, Xj), false);
  const [ip, jp]: [Vec3, Vec3] = [[Yi[0] + ei[0], Yi[1] + ei[1], Yi[2] + ei[2]], [Yj[0] + ej[0], Yj[1] + ej[1], Yj[2] + ej[2]]];
  const Lr = largo(resta(jp, ip));
  if (!(Lr > eps)) return null;
  // Lo que mide de verdad cada metro en plano: las zonas rígidas (CB-f, hasta la cara del pilar) crecen igual
  const k = Lr / (b.s[2]! - b.s[1]!);
  const u = escala(resta(jp, ip), 1 / Lr);
  const en = (s: number): Vec3 => [ip[0] + s * u[0], ip[1] + s * u[1], ip[2] + s * u[2]];
  const [O, fin] = [en(-b.s[1]! * k), en((b.s[3]! - b.s[1]!) * k)];
  const { ex, ey, ez } = ejesBarra(O, fin, giro);
  return {
    ...r,
    O,
    e: ex,
    len: r.len * k,
    ex,
    ey,
    ez,
    trozos: r.trozos.map((t) => ("barra" in t ? { ...t, desde: t.desde * k, hasta: t.hasta * k, ip: t.ip * k } : { ...t, desde: t.desde * k, hasta: t.hasta * k })),
    sube,
  };
}

/**
 * El modelo con cada nudo en su cota (`dz`, por nudo del modelo, lo que sube).
 * - Las barras verticales (`vertical[i]`: los pilares) conservan sus offsets: su zona rígida mide lo
 *   mismo y el tramo flexible se alarga o se acorta. En las demás, los extremos del tramo flexible
 *   siguen en la recta que une los nudos, a la misma fracción.
 * - Las cargas de las barras de la fase BN con un extremo que sube no vienen en `m`: van por su
 *   longitud, sus estaciones y sus ejes reales, y las pone `compilar` sobre su recta ya inclinada
 *   (`inclinarRecta`).
 * - Las cargas de las láminas de las losas (las primeras `nLosas`) y las de las barras no verticales
 *   conservan su resultante: lo que va por superficie o por longitud real se divide por lo que crece.
 *   Las de los muros y las de los pilares siguen por superficie y por longitud real.
 */
export function inclinarModelo(m: ModeloAnalitico, dz: Float64Array, vertical: readonly boolean[], nLosas: number): ModeloInclinado {
  const X = (n: number, sube: boolean): Vec3 => [m.nudos[n]!.x, m.nudos[n]!.y, m.nudos[n]!.z + (sube ? dz[n]! : 0)];
  const info: ModeloInclinado["barras"] = [];
  /** Largo del tramo flexible en plano y ya inclinado, por barra. */
  const flex: [number, number][] = [];
  const barras = (m.barras ?? []).map((b, i) => {
    const [ni, nj] = b.nudos;
    const cero: Vec3 = [0, 0, 0];
    const [di, dj] = [b.offsets?.i ?? cero, b.offsets?.j ?? cero];
    const [Xi, Xj, Yi, Yj] = [X(ni, false), X(nj, false), X(ni, true), X(nj, true)];
    const Lf = largo(resta(resta(Xj, Xi), resta(di, dj)));
    if (dz[ni] === 0 && dz[nj] === 0) {
      info.push({ crece: 1, fijas: vertical[i]! });
      flex.push([Lf, Lf]);
      return b;
    }
    const eje = resta(Xj, Xi);
    const Ln = largo(eje);
    const eje2 = resta(Yj, Yi);
    const { fijas, ei, ej } = offsetsInclinados(eje, eje2, di, dj, vertical[i]!);
    info.push({ crece: largo(eje2) / Ln, fijas });
    flex.push([Lf, largo(resta(resta(Yj, Yi), resta(ei, ej)))]);
    const nulo = (d: Vec3) => d[0] === 0 && d[1] === 0 && d[2] === 0;
    const { offsets: _, ...resto } = b;
    return nulo(ei) && nulo(ej) ? resto : { ...resto, offsets: { ...(nulo(ei) ? {} : { i: ei }), ...(nulo(ej) ? {} : { j: ej }) } };
  });
  const areas = new Map<number, number>();
  const razonArea = (l: number) => {
    let k = areas.get(l);
    if (k === undefined) areas.set(l, (k = l < nLosas && m.laminas![l]!.nudos.some((n) => dz[n] !== 0) ? areaLamina(m, l) / areaLamina(m, l, dz) : 1));
    return k;
  };
  const cargaBarra = (cb: CargaBarra): CargaBarra => {
    const [Lf, Lr] = flex[cb.barra]!;
    // Una barra que no crece (a un ulp, que cambia con el motor de JavaScript): su carga, tal cual
    if (Math.abs(Lr - Lf) <= 1e-12 * Lf) return cb;
    const k = Lr / Lf;
    // A4-10: en un pilar o un muro (`fijas`: la carga sigue por metro real) las posiciones son cotas de
    // verdad y no se estiran con él: si crece (sube la cabeza), se quedan; si mengua (sube la base, en el
    // tramo de encima de un faldón), bajan lo que sube la base. Una carga hasta el final sigue hasta el final
    const fijas = info[cb.barra]!.fijas;
    const pos = (s: number) => (fijas ? Math.min(Math.max(s - Math.max(Lf - Lr, 0), 0), Lr) : Math.min(s * k, Lr));
    if (cb.tipo === "puntual") return { ...cb, x: pos(cb.x) };
    const r = { ...cb };
    if (cb.a !== undefined) r.a = pos(cb.a);
    if (cb.b !== undefined) {
      // Hasta el final del tramo flexible: sin `b`, para que el redondeo no lo saque de él
      if (cb.b >= Lf - 1e-9) delete r.b;
      else r.b = pos(cb.b);
    }
    if (!info[cb.barra]!.fijas) {
      r.qa = escala(cb.qa, 1 / k);
      if (cb.qb) r.qb = escala(cb.qb, 1 / k);
    }
    return r;
  };
  const cargaLamina = (cl: CargaLamina): CargaLamina => {
    if (cl.tipo !== "superficie") return cl;
    const k = razonArea(cl.lamina);
    if (k === 1) return cl;
    const q = cl.q as Vec3 | readonly Vec3[];
    return { ...cl, q: (typeof q[0] === "number" ? escala(q as Vec3, k) : (q as readonly Vec3[]).map((v) => escala(v, k))) as typeof cl.q };
  };
  const casos: CasoCarga[] = m.casos.map((c) => ({
    ...c,
    ...(c.barras ? { barras: c.barras.map(cargaBarra) } : {}),
    ...(c.laminas ? { laminas: c.laminas.map(cargaLamina) } : {}),
  }));
  return {
    modelo: { ...m, nudos: m.nudos.map((n, i) => (dz[i] === 0 ? n : { ...n, z: n.z + dz[i]! })), barras, casos },
    barras: info,
  };
}

/** Lo que hace falta saber de las losas inclinadas para dibujar el modelo físico (LI4). */
export interface InclinacionFisico {
  /** ¿Hay alguna losa inclinada? Sin ninguna, todo lo demás es nulo. */
  hay: boolean;
  /** El plano de la cara superior de una losa inclinada (faldón o rampa), por su id. */
  plano(losa: string): PlanoLosa | undefined;
  /** ¿Es una rampa (LI2)? Va de su planta a la de debajo y no sube nada de su planta. */
  esRampa(losa: string): boolean;
  /** ¿Tiene la planta k alguna losa inclinada (sin contar las rampas)? */
  enPlanta(k: number): boolean;
  /** Lo que sube sobre la cota de la planta k un punto suyo (0 si no le toca ningún faldón). */
  subida(k: number, x: number, y: number): number;
  /** La cota de la cara superior de la losa en (x, y): la de su plano o la de su planta más su desnivel. */
  cotaLosa(losa: string, x: number, y: number): number | null;
  /**
   * El segmento a–b de la planta k, partido donde cruza el borde de un faldón (una cumbrera, un alero):
   * sus puntos de a a b, con lo que sube cada uno. Entre dos seguidos, la subida es lineal.
   */
  partir(k: number, a: Vec2, b: Vec2): { p: Vec2; dz: number }[];
  /**
   * LI7: `partir` para el tramo a–b de una viga: si va con una rampa (dibujada dentro de ella, o en su
   * borde según la regla de `rampaDeSegmento`), baja a su plano.
   */
  partirViga(v: Pick<Viga, "planta" | "nivel">, a: Vec2, b: Vec2): { p: Vec2; dz: number }[];
  /** LI7: lo que sube el punto (x, y) de la cara de arriba de una viga: con el tramo más cercano de su eje. */
  subidaViga(v: Pick<Viga, "planta" | "nivel" | "puntos">, x: number, y: number): number;
}

/** `puntosBarra` con cada extremo que cae en una losa inclinada en su plano: la barra de verdad (fase BN). */
export function puntosBarraInclinada(plantas: readonly Planta[], b: Pick<Barra, "inicio" | "fin">, inc: InclinacionFisico): [Vec3, Vec3] | null {
  const AB = puntosBarra(plantas, b);
  if (!AB || !inc.hay) return AB;
  const sube = ([x, y, z]: Vec3, planta: string): Vec3 => [x, y, z + inc.subida(plantas.findIndex((p) => p.id === planta), x, y)];
  return [sube(AB[0], b.inicio.planta), sube(AB[1], b.fin.planta)];
}

/**
 * Los planos de las losas inclinadas del modelo físico y lo que sube cada punto, con las reglas del
 * compilador (`validar`): lo dibujado va donde se calcula. Tolera un modelo a medias (lo que no vale
 * se queda horizontal).
 */
export function inclinacionFisico(f: ModeloFisico, eps = 1e-6, epsSnap = 0.05): InclinacionFisico {
  const plantas = f.plantas ?? [];
  const indice = new Map(plantas.map((p, i) => [p.id, i]));
  const cotas = cotasPlantas(plantas);
  const losas = f.losas ?? [];
  const planos = new Map<string, PlanoLosa>();
  const rampas = new Set<string>();
  const porIdLosa = new Map(losas.map((l) => [l.id, l]));
  const panos = f.panos ?? [];
  const cotaLosa = (id: string, x: number, y: number): number | null => {
    const l = porIdLosa.get(id) ?? panos.find((p) => p.id === id);
    const pl = planos.get(id);
    if (pl) return cotaPlano(pl, x, y);
    const k = l ? indice.get(l.planta) : undefined;
    const z = k === undefined ? null : (cotas[k] ?? null);
    return z === null ? null : z + (l!.desnivel ?? 0);
  };
  const nulo: InclinacionFisico = { hay: false, plano: () => undefined, esRampa: () => false, enPlanta: () => false, subida: () => 0, cotaLosa, partir: (_k, a, b) => [{ p: a, dz: 0 }, { p: b, dz: 0 }], partirViga: (_v, a, b) => [{ p: a, dz: 0 }, { p: b, dz: 0 }], subidaViga: () => 0 };
  if (!losas.some((l) => l.plano !== undefined) && !panos.some((p) => p.plano !== undefined)) return nulo;
  const inc = new Inclinacion(cotas.map((c) => c ?? Number.NaN), eps, epsSnap);
  const bordes = new Map<number, (readonly Vec2[])[]>();
  const rampasGeo = new Map<number, RampaGeo[]>();
  losas.forEach((l, i) => {
    const k = indice.get(l.planta);
    if (k === undefined || !Array.isArray(l.contorno) || l.contorno.length < 3) return;
    const pl = l.plano === undefined ? null : planoDeLosa(l, (id) => (indice.has(id) ? (cotas[indice.get(id)!] ?? Number.NaN) : undefined));
    if (pl === null || "error" in pl) {
      inc.horizontal(k, l.contorno);
      return;
    }
    planos.set(l.id, pl);
    const zs = l.contorno.map((q) => cotaPlano(pl, q[0], q[1]));
    const zd = k + 1 < cotas.length ? (cotas[k + 1] ?? Number.NaN) : Number.NaN;
    if (Number.isFinite(zd) && Math.min(...zs) <= zd + TOL_COSTURA) {
      rampas.add(l.id);
      inc.rampa(i, pl);
      const huecos = (Array.isArray(l.huecos) ? l.huecos : []).filter((h) => Array.isArray(h) && h.length >= 3) as Vec2[][];
      rampasGeo.set(k, [...(rampasGeo.get(k) ?? []), { ref: i, region: { contorno: l.contorno as Vec2[], huecos }, plano: pl, zk: cotas[k] ?? Number.NaN, zd }]);
    } else {
      inc.faldon(k, i, l.id, l.contorno, pl);
      bordes.set(k, [...(bordes.get(k) ?? []), l.contorno]);
    }
  });
  // Los paños de viguetas inclinados (LI5): faldones, como en `validar` (nunca rampas)
  panos.forEach((p, i) => {
    const k = indice.get(p.planta);
    if (k === undefined || !Array.isArray(p.contorno) || p.contorno.length < 3) return;
    const pl = p.plano === undefined ? null : planoDeLosa(p, (id) => (indice.has(id) ? (cotas[indice.get(id)!] ?? Number.NaN) : undefined));
    if (pl === null || "error" in pl) {
      inc.horizontal(k, p.contorno);
      return;
    }
    planos.set(p.id, pl);
    inc.faldon(k, Inclinacion.pano(i), p.id, p.contorno, pl);
    bordes.set(k, [...(bordes.get(k) ?? []), p.contorno]);
  });
  if (!planos.size) return nulo;
  const subida = (k: number, x: number, y: number) => (Number.isFinite(x) && Number.isFinite(y) ? (inc.subida(k, x, y)?.dz ?? 0) : 0);
  const seccion = new Map((f.secciones ?? []).map((s) => [s.id, s]));
  for (const v of f.vigas ?? []) {
    const k = indice.get(v.planta);
    const s = seccion.get(v.seccion);
    if (k !== undefined) inc.alcance(k, s && s.forma === "rectangular" ? s.b : 0.3);
  }
  // LI7: las vigas que van con una rampa, con la regla del compilador
  const enForjado = (k: number) => (q: Vec2) =>
    losas.some((l) => indice.get(l.planta) === k && !rampas.has(l.id) && Array.isArray(l.contorno) && l.contorno.length >= 3 && (puntoEnRegion(q, { contorno: l.contorno, huecos: [] }) || distanciaABorde(q, l.contorno) <= eps) && !(l.huecos ?? []).some((h) => puntoEnRegion(q, { contorno: h, huecos: [] }) && distanciaABorde(q, h) > eps)) ||
    panos.some((p) => indice.get(p.planta) === k && Array.isArray(p.contorno) && p.contorno.length >= 3 && puntoEnRegion(q, { contorno: p.contorno, huecos: [] }));
  const rampaDeViga = (v: Pick<Viga, "planta" | "nivel">, a: Vec2, b: Vec2): RampaGeo | undefined => {
    const k = indice.get(v.planta);
    const rs = k === undefined ? undefined : rampasGeo.get(k);
    if (!rs || ![a, b].every((q) => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1]))) return undefined;
    const r = rampaDeSegmento(v.nivel, a, b, rs, enForjado(k!), eps, epsSnap).rampa;
    return r === undefined ? undefined : rs.find((x) => x.ref === r);
  };
  const partir = (k: number, a: Vec2, b: Vec2) => {
    const ts = [0, 1];
    const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
    for (const c of bordes.get(k) ?? [])
      for (let i = 0; i < c.length; i++) {
        const [A, B] = [c[i]!, c[(i + 1) % c.length]!];
        const [ux, uy] = [B[0] - A[0], B[1] - A[1]];
        const det = ex * uy - ey * ux;
        if (Math.abs(det) < 1e-12) continue;
        const [wx, wy] = [A[0] - a[0], A[1] - a[1]];
        const s = (wx * uy - wy * ux) / det;
        const t = (wx * ey - wy * ex) / det;
        if (t >= -1e-9 && t <= 1 + 1e-9 && s > 1e-9 && s < 1 - 1e-9) ts.push(s);
      }
    ts.sort((x, y) => x - y);
    const r: { p: Vec2; dz: number }[] = [];
    for (const t of ts) {
      const p: Vec2 = t === 0 ? a : t === 1 ? b : [a[0] + t * ex, a[1] + t * ey];
      const u = r[r.length - 1];
      if (u && Math.hypot(p[0] - u.p[0], p[1] - u.p[1]) <= 1e-9) continue;
      r.push({ p, dz: subida(k, p[0], p[1]) });
    }
    return r;
  };
  return {
    hay: true,
    plano: (id) => planos.get(id),
    esRampa: (id) => rampas.has(id),
    enPlanta: (k) => bordes.has(k),
    subida,
    cotaLosa,
    partirViga: (v, a, b) => {
      const g = rampaDeViga(v, a, b);
      if (g) return [a, b].map((p) => ({ p, dz: cotaPlano(g.plano, p[0], p[1]) - g.zk }));
      return partir(indice.get(v.planta) ?? -1, a, b);
    },
    subidaViga: (v, x, y) => {
      const k = indice.get(v.planta) ?? -1;
      let mejor: { d: number; g: RampaGeo | undefined } | null = null;
      for (let i = 1; i < (v.puntos?.length ?? 0); i++) {
        const [a, b] = [v.puntos[i - 1]!, v.puntos[i]!];
        const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
        const l2 = ex * ex + ey * ey;
        if (!(l2 > 0)) continue;
        const s = Math.min(1, Math.max(0, ((x - a[0]) * ex + (y - a[1]) * ey) / l2));
        const d = Math.hypot(x - a[0] - s * ex, y - a[1] - s * ey);
        if (!mejor || d < mejor.d - 1e-9) mejor = { d, g: rampaDeViga(v, a, b) };
      }
      return mejor?.g ? cotaPlano(mejor.g.plano, x, y) - mejor.g.zk : subida(k, x, y);
    },
    partir,
  };
}
