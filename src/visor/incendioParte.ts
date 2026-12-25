/**
 * El incendio junto a las demás comprobaciones de una parte (`docs/fem3d/incendio.md` §11): cuál manda y si la pieza
 * llega a lo que se le pide. Lo usan la app, la hoja y los colores de las vistas.
 *
 * El «cumple» de la estructura no cambia (IN-b): la que no llega sale como «Necesita protección». Una comprobación de
 * incendio manda si está más aprovechada que las de en frío; sólo en la madera, que es la que se comprueba con sus
 * esfuerzos (en hormigón y en acero la tabla no da un aprovechamiento que se pueda comparar).
 *
 * Puro y sin dependencias: va también en el hilo de la app.
 */
import type { ExtremoRotulado } from "../agente/render/escena.ts";
import type { FilaModulo, ParteComprobada } from "./comprobaciones.ts";

type Parte = Pick<ParteComprobada, "aprovechamiento" | "manda" | "incendio" | "cumple">;

/** La estructura cumple y el incendio no: hay que protegerla (o darle más sección). */
export const necesitaProteccion = (p: Pick<Parte, "cumple" | "incendio">): boolean => p.cumple && p.incendio?.estado === "necesita-proteccion";

/** La comprobación que manda contando el incendio, y su aprovechamiento (null si no queda sección: no hay cociente). */
export function mandaDe(p: Parte): { aprovechamiento: number | null; manda?: FilaModulo } {
  const m = p.incendio?.manda;
  const suya = { aprovechamiento: p.aprovechamiento, ...(p.manda ? { manda: p.manda } : {}) };
  // Lo que ya no cumple en frío va por delante. Sólo la madera da la sección que queda: sin cociente, es que no queda ninguna
  if (!m || !p.cumple || (m.aprovechamiento === null ? !p.incendio!.residual : m.aprovechamiento <= (p.aprovechamiento ?? 0))) return suya;
  const { descripcion, aprovechamiento } = m;
  return {
    aprovechamiento,
    manda: { id: `incendio/${m.id}`, descripcion: `Incendio, R ${p.incendio!.exigida}: ${descripcion[0]!.toLowerCase()}${descripcion.slice(1)}`, articulo: m.articulo, aprovechamiento, estado: aprovechamiento === null || aprovechamiento > 1 ? "fail" : "ok", ...(m.comb ? { comb: m.comb } : {}), ...(m.s !== undefined ? { s: m.s } : {}), incendio: true },
  };
}

/** Lo que una parte dice de sí misma en un extremo rotulado; ninguno, si no hay cociente. */
export function extremoDe(p: ParteComprobada, punto: ExtremoRotulado["punto"]): ExtremoRotulado[] {
  const { aprovechamiento, manda } = mandaDe(p);
  return aprovechamiento === null ? [] : [{ que: `aprovechamiento de ${p.clave}${manda ? ` (${manda.descripcion})` : ""}`, valor: aprovechamiento, unidad: "", objeto: p.pieza, punto, ...(manda?.comb ? { comb: manda.comb } : {}) }];
}
