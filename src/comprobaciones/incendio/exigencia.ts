/**
 * Fase IN (`docs/fem3d/incendio.md` §4): la resistencia al fuego que se le pide a una pieza y de dónde
 * sale. Manda lo más concreto que esté escrito:
 *
 *  1. la de la pieza (`armado.incendio.<id>.resistencia`);
 *  2. la de las zonas dibujadas en su planta que la contienen. Si cae en varias, o parte en una y parte
 *     fuera, la mayor de las que le tocan (también la de fuera);
 *  3. la de su planta: la de su forjado. Un tramo de pilar es de la planta a la que llega, y una barra,
 *     de la más alta de las dos que une: todos dan al recinto de debajo de ese forjado (DB SI 6, tabla 3.1);
 *  4. la de la obra.
 *
 * Una pieza que va justo por el borde de una zona está a los dos lados de ella: cuenta lo que hay a un
 * lado y al otro (sin contar lo que cae fuera de los forjados de la planta, que es el exterior).
 *
 * Puro: sin IO.
 */
import type { ModeloFisico, Vec2 } from "../../compilador/fisico.ts";
import { puntoEnPoligono, puntoEnRegion } from "../../compilador/poligonos.ts";
import type { DatosIncendioProyecto, IncendioObra, Resistencia, ZonaIncendio } from "./datos.ts";

/** Lo del incendio del proyecto que las comprobaciones necesitan (`obra.incendio` y `armado.incendio`). */
export interface ContextoIncendio {
  obra?: IncendioObra;
  piezas?: DatosIncendioProyecto;
}

export interface Exigencia {
  /** Minutos; 0, no se le pide ninguna. */
  resistencia: Resistencia;
  origen: "pieza" | "zona" | "planta" | "obra";
  /** El nombre de la zona o de la planta. */
  nombre?: string;
}

/** A esta distancia del eje se mira qué hay a cada lado, m. */
const AL_LADO = 0.1;
/** Los puntos de una pieza lineal que se miran, en fracciones de su longitud. */
const PUNTOS = [0.02, 0.1, 0.25, 0.4, 0.5, 0.6, 0.75, 0.9, 0.98];

/** ¿Hay alguna resistencia escrita en el proyecto? Si no, el incendio no se comprueba (IN-a). */
export const hayIncendio = (c: ContextoIncendio | undefined): boolean =>
  !!c && (c.obra?.resistencia !== undefined || Object.keys(c.obra?.plantas ?? {}).length > 0 || !!c.obra?.zonas?.length || Object.values(c.piezas ?? {}).some((p) => p.resistencia !== undefined));

/** Los puntos de una polilínea a unas fracciones de su longitud, movidos `AL_LADO` a cada lado. */
function aLosLados(puntos: readonly Vec2[], desde = 0, hasta = Infinity): Vec2[] {
  const r: Vec2[] = [];
  const largos = puntos.slice(1).map((p, i) => Math.hypot(p[0] - puntos[i]![0], p[1] - puntos[i]![1]));
  const L = largos.reduce((a, x) => a + x, 0);
  if (!(L > 1e-9)) return puntos[0] ? [puntos[0]] : [];
  const [a, b] = [Math.max(0, desde), Math.min(L, hasta)];
  for (const f of PUNTOS) {
    let s = a + f * (b - a);
    let i = 0;
    while (i + 1 < largos.length && s > largos[i]!) s -= largos[i++]!;
    const [p, q] = [puntos[i]!, puntos[i + 1]!];
    const l = largos[i]! || 1;
    const u: Vec2 = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
    for (const lado of [1, -1]) r.push([p[0] + u[0] * s - lado * AL_LADO * u[1], p[1] + u[1] * s + lado * AL_LADO * u[0]]);
  }
  return r;
}

/** Puntos del interior de una losa, en una rejilla de `N_REJILLA` por lado de su caja. */
const N_REJILLA = 24;
function rejilla(l: { contorno: readonly Vec2[]; huecos?: readonly (readonly Vec2[])[] }): Vec2[] {
  const region = { contorno: l.contorno, huecos: l.huecos ?? [] };
  const [xs, ys] = [l.contorno.map((p) => p[0]), l.contorno.map((p) => p[1])];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const r: Vec2[] = [];
  for (let i = 0; i < N_REJILLA; i++)
    for (let j = 0; j < N_REJILLA; j++) {
      const p: Vec2 = [x0 + ((i + 0.5) * (x1 - x0)) / N_REJILLA, y0 + ((j + 0.5) * (y1 - y0)) / N_REJILLA];
      if (puntoEnRegion(p, region)) r.push(p);
    }
  return r;
}

/** Los vértices de una zona, un poco hacia dentro, y su centro: para no saltarse una zona pequeña dentro de una losa. */
function puntosZona(z: ZonaIncendio): Vec2[] {
  const n = z.contorno.length;
  const c: Vec2 = [z.contorno.reduce((a, p) => a + p[0], 0) / n, z.contorno.reduce((a, p) => a + p[1], 0) / n];
  return [c, ...z.contorno.map((p): Vec2 => [p[0] + 0.02 * (c[0] - p[0]), p[1] + 0.02 * (c[1] - p[1])])].filter((p) => puntoEnPoligono(p, z.contorno));
}

/** La parte de una pieza: la planta de la cabeza de un tramo de pilar, las estaciones de un vano o el eje de una vigueta de un paño. */
export interface TramoPieza {
  planta?: string;
  desde?: number;
  hasta?: number;
  linea?: readonly Vec2[];
}

/** Dónde está una pieza: su planta y los puntos que la representan en ella. `tramo`: la planta de la cabeza de un tramo de pilar, o las estaciones de un vano. */
export function sitioPieza(m: ModeloFisico, pieza: string, tramo?: TramoPieza): { planta: string; puntos: Vec2[] } | null {
  const p = m.pilares?.find((x) => x.id === pieza);
  if (p) return { planta: tramo?.planta ?? p.hasta, puntos: [[p.x, p.y], ...([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).map(([x, y]): Vec2 => [p.x + AL_LADO * x, p.y + AL_LADO * y])] };
  const v = m.vigas?.find((x) => x.id === pieza);
  if (v) return { planta: v.planta, puntos: aLosLados(v.puntos, tramo?.desde, tramo?.hasta) };
  // Un paño de viguetas: la vigueta que se dé (o su contorno, si no se da ninguna)
  const f = m.panos?.find((x) => x.id === pieza);
  if (f) return { planta: f.planta, puntos: aLosLados(tramo?.linea ?? [...f.contorno, f.contorno[0]!]) };
  // Una losa: los puntos de su interior (`exigenciaDe` añade los de las zonas que caen en ella)
  const l = m.losas?.find((x) => x.id === pieza);
  if (l) return { planta: l.planta, puntos: rejilla(l) };
  // Un muro: su eje, en la planta que se dé (o la de su cabeza)
  const w = m.muros?.find((x) => x.id === pieza);
  if (w) return { planta: tramo?.planta ?? w.hasta, puntos: aLosLados(w.puntos) };
  const b = m.barras?.find((x) => x.id === pieza);
  if (b) {
    const k = (id: string) => m.plantas.findIndex((x) => x.id === id);
    const planta = k(b.inicio.planta) <= k(b.fin.planta) ? b.inicio.planta : b.fin.planta;
    const [A, B]: [Vec2, Vec2] = [[b.inicio.x, b.inicio.y], [b.fin.x, b.fin.y]];
    return { planta, puntos: aLosLados([A, B]) };
  }
  return null;
}

/** La resistencia que se le pide a una pieza; null si no hay ninguna escrita que le toque. */
export function exigenciaDe(m: ModeloFisico, c: ContextoIncendio | undefined, pieza: string, tramo?: TramoPieza): Exigencia | null {
  const suya = c?.piezas?.[pieza]?.resistencia;
  if (suya !== undefined) return { resistencia: suya, origen: "pieza" };
  const o = c?.obra;
  const sitio = sitioPieza(m, pieza, tramo);
  const general: Exigencia | null = sitio && o?.plantas?.[sitio.planta] !== undefined ? { resistencia: o.plantas[sitio.planta]!, origen: "planta", nombre: sitio.planta } : o?.resistencia !== undefined ? { resistencia: o.resistencia, origen: "obra" } : null;
  const zonas = sitio ? (o?.zonas ?? []).filter((z) => z.planta === sitio.planta) : [];
  if (!sitio || !zonas.length) return general;
  const regiones = [...(m.losas ?? []), ...(m.panos ?? [])].filter((f) => f.planta === sitio.planta).map((f) => ({ contorno: f.contorno, huecos: f.huecos ?? [] }));
  // Lo que cae fuera de los forjados es el exterior y no cuenta (sin forjados no se sabe: cuenta todo)
  // Una losa que cruza varias zonas se mira en cada una: también en las que su rejilla se salta
  const l = m.losas?.find((x) => x.id === pieza);
  if (l) sitio.puntos.push(...zonas.flatMap(puntosZona).filter((p) => puntoEnRegion(p, { contorno: l.contorno, huecos: l.huecos ?? [] })));
  const dentro = regiones.length ? sitio.puntos.filter((p) => regiones.some((r) => puntoEnRegion(p, r))) : sitio.puntos;
  let peor: Exigencia | null = null;
  const mayor = (x: Exigencia | null) => {
    if (x && (!peor || x.resistencia > peor.resistencia)) peor = x;
  };
  for (const p of dentro.length ? dentro : sitio.puntos) {
    const suyas: ZonaIncendio[] = zonas.filter((z) => puntoEnPoligono(p, z.contorno));
    if (!suyas.length) mayor(general);
    for (const z of suyas) mayor({ resistencia: z.resistencia, origen: "zona", nombre: z.id });
  }
  return peor;
}

/** «R 60 (zona Garaje)». */
export const textoExigencia = (e: Exigencia): string => `R ${e.resistencia} (${e.origen === "zona" ? `zona ${e.nombre}` : e.origen === "planta" ? `planta ${e.nombre}` : e.origen === "pieza" ? "escrita en la pieza" : "la de la obra"})`;
