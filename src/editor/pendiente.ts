/**
 * El plano de un forjado inclinado, dado como se piensa en obra (`docs/fem3d/losas-inclinadas.md` §20):
 * cuál es su lado bajo y a qué altura quedan el bajo y el alto, o la pendiente. El fichero sigue
 * llevando los puntos de `Losa.plano`; aquí se pasa de una forma a la otra, para la ficha
 * de Propiedades («Cota y pendiente») y para la herramienta «Inclinar».
 *
 * - **El lado bajo** es un lado del contorno. El plano sube desde él, en perpendicular, hasta el
 *   vértice más alejado: ése es el lado alto.
 * - **Las alturas** son de la cara superior sobre la cota de una planta: la del forjado o, en el lado
 *   bajo de una rampa, la de debajo.
 * - Un plano escrito con tres puntos cualesquiera puede no tener ningún lado horizontal abajo: se lee
 *   igual (sus alturas y su pendiente), sin lado bajo.
 *
 * Puro: sin IO.
 */
import { cotasPlantas } from "../compilador/cotas.ts";
import type { Losa, ModeloFisico, PuntoPlano, Vec2 } from "../compilador/fisico.ts";
import { cotaPlano, inclinacionFisico, PENDIENTE_MAXIMA, planoDeLosa, type InclinacionFisico, type PlanoLosa } from "../compilador/inclinacion.ts";
import { distanciaABorde, puntoEnPoligono } from "../compilador/poligonos.ts";
import { textoNumero, textoPlano } from "./celdas.ts";

/** Dos vértices están a la misma altura si difieren menos, m. */
const MISMA_ALTURA = 1e-3;
/** A cuánto del borde de otro forjado un vértice cuenta como de los dos, m. */
const JUNTO = 0.05;

/** La altura de un extremo del plano, m sobre la cota de `planta` (sin ella, la del forjado). */
export interface AlturaPlano {
  planta?: string;
  dz: number;
}

const redondo = (x: number) => Math.round(x * 1e9) / 1e9 + 0;

/** La dirección de ab, ° desde +X en [0, 180), a 1e-6° (exacta en los tramos según X o Y). */
export function anguloTramo(a: Vec2, b: Vec2): number {
  const g = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  const r = Math.round((((g % 180) + 180) % 180) * 1e6) / 1e6;
  return r === 180 ? 0 : r;
}

/** ¿Va `direccion` según el tramo ab o a 90° de él? */
export function segunTramo(direccion: number, a: Vec2, b: Vec2): boolean {
  const d = (((anguloTramo(a, b) - direccion) % 90) + 90) % 90;
  return Math.min(d, 90 - d) <= 1e-6;
}

/** Hacia dónde sube desde ab (unitario), hasta dónde (h, la distancia del vértice más alejado) y ese vértice. */
export function subeDesde(contorno: readonly Vec2[], a: Vec2, b: Vec2): { n: Vec2; h: number; v: Vec2 } {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let n: Vec2 = a[1] === b[1] ? [0, 1] : a[0] === b[0] ? [1, 0] : [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  let h = 0;
  let v: Vec2 = a;
  for (const q of contorno) {
    const d = (q[0] - a[0]) * n[0] + (q[1] - a[1]) * n[1];
    if (Math.abs(d) > Math.abs(h)) [h, v] = [d, q];
  }
  if (h < 0) [n, h] = [[-n[0], -n[1]], -h];
  return { n, h, v };
}

/**
 * Los puntos del plano que sube desde el lado bajo ab hasta el vértice más alejado, con sus dos alturas.
 * Con ab según X o según Y, dos puntos de la línea de máxima pendiente con los números del contorno; si
 * no, los dos del lado bajo y el vértice más alejado.
 */
export function planoEntre(contorno: readonly Vec2[], a: Vec2, b: Vec2, bajo: AlturaPlano, alto: AlturaPlano): { plano: NonNullable<Losa["plano"]>; h: number; arriba: Vec2 } {
  const { n, h, v } = subeDesde(contorno, a, b);
  const punto = (q: Vec2, z: AlturaPlano): PuntoPlano => ({ x: q[0], y: q[1], ...(redondo(z.dz) ? { dz: redondo(z.dz) } : {}), ...(z.planta !== undefined ? { planta: z.planta } : {}) });
  if (n[0] === 0 || n[1] === 0) {
    const arriba: Vec2 = [redondo(a[0] + n[0] * h), redondo(a[1] + n[1] * h)];
    return { plano: [punto(a, bajo), punto(arriba, alto)], h, arriba };
  }
  return { plano: [punto(a, bajo), punto(b, bajo), punto(v, alto)], h, arriba: v };
}

/** El plano que sube desde ab con la pendiente p (en tanto por uno), desde la cota de la planta más `dz0`. */
export function planoDesdeAlero(contorno: readonly Vec2[], a: Vec2, b: Vec2, p: number, dz0 = 0): ReturnType<typeof planoEntre> {
  return planoEntre(contorno, a, b, { dz: dz0 }, { dz: dz0 + p * subeDesde(contorno, a, b).h });
}

/** El lado del contorno más cercano a q: el lado bajo que se elegiría con un clic ahí (`i`, de `i` al siguiente). */
export function ladoCercano(contorno: readonly Vec2[], q: Vec2): number {
  let [mejor, dm] = [0, Infinity];
  contorno.forEach((a, i) => {
    const b = contorno[(i + 1) % contorno.length]!;
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2)) : 0;
    const d = Math.hypot(a[0] + t * dx - q[0], a[1] + t * dy - q[1]);
    if (d < dm) [mejor, dm] = [i, d];
  });
  return mejor;
}

/** Los dos extremos del lado i. */
export const lado = (contorno: readonly Vec2[], i: number): [Vec2, Vec2] => [contorno[i]!, contorno[(i + 1) % contorno.length]!];

// ─── Leer un plano ──────────────────────────────────────────────────────────────────────────────

/** Lo que hace falta de un forjado: el del modelo o el de su fila a medio escribir. */
export interface ForjadoPlano {
  planta: string;
  contorno: readonly Vec2[];
  plano?: Losa["plano"];
}

export interface PlanoLeido {
  /** Los lados del contorno (de `i` al siguiente) que son su lado bajo; ninguno si el plano no baja hasta un lado horizontal. */
  bajos: number[];
  bajo: AlturaPlano;
  alto: AlturaPlano;
  /** Las cotas de los dos, absolutas. */
  zBajo: number;
  zAlto: number;
  /** En tanto por uno. */
  pendiente: number;
  /** Hacia dónde sube (unitario). */
  sube: Vec2;
  /** De lado a lado, en planta y según la pendiente, m. */
  largo: number;
  /** Sus alturas van sobre plantas distintas: la pendiente sale de ellas (una rampa). */
  entrePlantas: boolean;
  /** La cota de la cara superior en cada vértice. */
  z: number[];
}

/** Las cotas de las plantas por su id (las que se saben). */
export function cotasPorId(m: Pick<ModeloFisico, "plantas">): Map<string, number> {
  const c = cotasPlantas(m.plantas);
  return new Map(m.plantas.flatMap((p, i) => (c[i] === null || c[i] === undefined ? [] : [[p.id, c[i]!] as const])));
}

/** La planta de debajo de `planta`, si la hay. */
export const plantaDebajo = (m: Pick<ModeloFisico, "plantas">, planta: string): string | undefined => {
  const k = m.plantas.findIndex((p) => p.id === planta);
  return k < 0 ? undefined : m.plantas[k + 1]?.id;
};

/** El plano de un forjado como su lado bajo, sus dos alturas y su pendiente (null: horizontal), o por qué no vale. */
export function leerPlanoForjado(m: Pick<ModeloFisico, "plantas">, f: ForjadoPlano): PlanoLeido | null | { error: string } {
  if (!f.plano || f.contorno.length < 3) return null;
  const cotas = cotasPorId(m);
  const pl = planoDeLosa({ plano: f.plano, planta: f.planta }, (id) => (m.plantas.some((p) => p.id === id) ? (cotas.get(id) ?? Number.NaN) : undefined));
  if (pl === null) return null;
  if ("error" in pl) return { error: pl.error };
  const z = f.contorno.map((q) => cotaPlano(pl, q[0], q[1]));
  const [zBajo, zAlto] = [Math.min(...z), Math.max(...z)];
  // Cada extremo, sobre la planta que nombra el punto más bajo o el más alto de los escritos
  const puntos = [...f.plano].sort((p, q) => cotaPlano(pl, p.x, p.y) - cotaPlano(pl, q.x, q.y));
  const altura = (p: PuntoPlano, cota: number): AlturaPlano => {
    const planta = p.planta !== undefined && p.planta !== f.planta ? p.planta : undefined;
    return { ...(planta !== undefined ? { planta } : {}), dz: redondo(cota - cotas.get(planta ?? f.planta)!) };
  };
  const [bajo, alto] = [altura(puntos[0]!, zBajo), altura(puntos.at(-1)!, zAlto)];
  const n = z.length;
  return {
    bajos: z.flatMap((c, i) => (c - zBajo <= MISMA_ALTURA && z[(i + 1) % n]! - zBajo <= MISMA_ALTURA ? [i] : [])),
    bajo,
    alto,
    zBajo,
    zAlto,
    pendiente: pl.pendiente,
    sube: [pl.gx / pl.pendiente + 0, pl.gy / pl.pendiente + 0],
    largo: (zAlto - zBajo) / pl.pendiente,
    entrePlantas: bajo.planta !== alto.planta,
    z,
  };
}

// ─── Inclinar un forjado ────────────────────────────────────────────────────────────────────────

/** Las celdas de su fila de Forjados que cambian al inclinarlo (o por qué no se puede). */
export type Inclinado = { ok: true; cambios: Record<string, string>; plano: NonNullable<Losa["plano"]>; pendiente: number } | { ok: false; mensaje: string };

/** Un número con coma y dos decimales como mucho. */
const num = (v: number) => String(Math.round(v * 100) / 100).replace(".", ",");

/**
 * El forjado con su lado bajo en ab, a la altura `bajo`, y el alto a la altura dada o a la que sale de
 * una pendiente (en tanto por uno). La altura del bajo va en el plano, así que el desnivel se vacía. La
 * dirección de una losa pasa a la del lado bajo si no iba según él o a 90° (su eje 1 tiene que ir según
 * la pendiente o según la horizontal); la de unas viguetas es del ingeniero, y se dice.
 */
export function inclinar(m: Pick<ModeloFisico, "plantas">, f: ForjadoPlano & { direccion: number; viguetas: boolean }, a: Vec2, b: Vec2, bajo: AlturaPlano, alto: AlturaPlano | { pendiente: number; planta?: string }): Inclinado {
  const mal = (mensaje: string): Inclinado => ({ ok: false, mensaje });
  const cotas = cotasPorId(m);
  const [cb, ca] = [cotas.get(bajo.planta ?? f.planta), cotas.get(alto.planta ?? f.planta)];
  if (cb === undefined || ca === undefined) return mal("No se sabe la cota de su planta: falta la altura de alguna.");
  const { h } = subeDesde(f.contorno, a, b);
  if (!(h > 1e-6)) return mal("Ese lado no tiene forjado enfrente.");
  const sube = "pendiente" in alto ? alto.pendiente * h : ca + alto.dz - cb - bajo.dz;
  const pendiente = sube / h;
  if (!(sube > MISMA_ALTURA)) return mal(sube < -MISMA_ALTURA ? "El lado alto quedaría por debajo del bajo: suba uno, baje el otro o elija el lado contrario." : "Los dos lados quedarían a la misma altura: eso es un forjado horizontal.");
  if (pendiente > PENDIENTE_MAXIMA + 1e-9) return mal(`Saldría al ${num(100 * pendiente)} %, más de 45°: de ahí en adelante es un muro.`);
  let direccion: string | undefined;
  if (!segunTramo(f.direccion, a, b)) {
    if (f.viguetas) return mal(`Las viguetas (${num(f.direccion)}°) tienen que ir según la pendiente o según el lado bajo (${num(anguloTramo(a, b))}°): elija otro lado o cambie antes su dirección.`);
    direccion = textoNumero(anguloTramo(a, b));
  }
  const { plano } = planoEntre(f.contorno, a, b, bajo, "pendiente" in alto ? { ...(alto.planta !== undefined ? { planta: alto.planta } : {}), dz: cb + bajo.dz + sube - ca } : alto);
  return { ok: true, cambios: { plano: textoPlano(plano), desnivel: "", ...(direccion !== undefined ? { direccion } : {}) }, plano, pendiente };
}

// ─── Lo que hay al lado ─────────────────────────────────────────────────────────────────────────

export interface VecinoPlano {
  id: string;
  /** Su cota en ese lado, absoluta. */
  z: number;
}

/**
 * Los forjados de su planta que tocan todo su lado bajo o alto (los vértices de `puntos`) a otra altura:
 * en la cumbrera, dos faldones tienen que coincidir (`losa/planos-no-casan`). Con la cota a la que están.
 */
export function vecinosQueNoCasan(m: ModeloFisico, id: string, planta: string, puntos: readonly Vec2[], z: number, inc: InclinacionFisico = inclinacionFisico(m)): VecinoPlano[] {
  if (puntos.length < 2) return [];
  return [...(m.losas ?? []), ...(m.panos ?? [])].flatMap((f) => {
    if (f.id === id || f.planta !== planta || inc.esRampa(f.id) || !Array.isArray(f.contorno) || f.contorno.length < 3) return [];
    if (!puntos.every((q) => distanciaABorde(q, f.contorno) <= JUNTO)) return [];
    const zs = puntos.map((q) => inc.cotaLosa(f.id, q[0], q[1]));
    const c = zs[0];
    if (c === null || c === undefined || zs.some((x) => x === null || Math.abs(x - c) > MISMA_ALTURA) || Math.abs(c - z) <= MISMA_ALTURA) return [];
    return [{ id: f.id, z: redondo(c) }];
  });
}

/** A cuánto de la cara superior de un forjado puede estar un punto del 3D para ser suyo (una viga o su cara inferior), m. */
const CERCA_3D = 0.6;

/** El forjado (sin las losas de cimentación) del que es un punto del 3D: el que lo tiene en planta y con la cara superior más cerca. */
export function forjadoEn3D(m: ModeloFisico, p: readonly [number, number, number], inc: InclinacionFisico = inclinacionFisico(m)): string | null {
  const q: Vec2 = [p[0], p[1]];
  let mejor: { id: string; d: number } | null = null;
  for (const f of [...(m.losas ?? []).filter((l) => !l.cimentacion), ...(m.panos ?? [])]) {
    if (!Array.isArray(f.contorno) || f.contorno.length < 3) continue;
    const fuera = puntoEnPoligono(q, f.contorno) ? 0 : distanciaABorde(q, f.contorno);
    const z = fuera <= CERCA_3D ? inc.cotaLosa(f.id, p[0], p[1]) : null;
    if (z === null || Math.abs(z - p[2]) > CERCA_3D) continue;
    const d = fuera + Math.abs(z - p[2]);
    if (!mejor || d < mejor.d) mejor = { id: f.id, d };
  }
  return mejor?.id ?? null;
}

export type { PlanoLosa };
