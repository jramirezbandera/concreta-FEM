/**
 * La herramienta «Zapata corrida» (MU5 en Modelo): la zapata corrida de un muro, en la planta donde
 * arranca.
 *
 * - **Un clic en un muro** que llega a la cimentación le pone su zapata corrida. Centrada, sin lindero;
 *   de medianera, con el lindero en la cara del muro más cercana al clic (`caraDeClic`).
 * - **Una ventana**, una zapata corrida centrada en cada muro que tenga algún punto dentro y no la tenga.
 * - Los vuelos y el canto, si la plantilla los da; si no, la zapata queda sin medidas y las propone
 *   Comprobación (se dibuja con unos vuelos provisionales).
 *
 * La zapata va a `armado.zapatasCorridas` (fuera del modelo y de la huella: no recalcula).
 *
 * Puro: sin IO.
 */
import { huellaMuro, PlantaFisica } from "../../agente/render/modelo.ts";
import type { Muro, Vec2 } from "../../compilador/fisico.ts";
import { distanciaABorde, puntoEnPoligono } from "../../compilador/poligonos.ts";
import type { CaraMuro } from "../../comprobaciones/armadoMuros.ts";
import { caraDeClic, contornoCorrida, cortesCorridas, motivoSinCorrida, muroCimentado, operacionCorridas, type ZapataCorrida } from "../zapatasCorridas.ts";
import { ESTADO_INICIAL, type Borrador, type ContextoHerramienta, type EstadoHerramienta, type Evento, type Paso } from "./herramientas.ts";

/** La plantilla de la herramienta: centrada o de medianera y, si se dan, los vuelos y el canto (m). */
export interface PlantillaZapataCorrida {
  tipo?: "centrada" | "medianera";
  medidas?: { vuelo: number; h: number };
}

/** Los muros que arrancan en la planta de la vista (los que pueden llevar aquí su zapata corrida o su encepado). */
export function murosQueArrancan(ctx: ContextoHerramienta): Muro[] {
  return new PlantaFisica(ctx.modelo, ctx.planta)
    .muros()
    .filter((x) => !x.llega && x.m.desde === ctx.planta)
    .map((x) => x.m);
}

/** El muro que arranca en la planta bajo q (en su huella, o a menos de `radio` de ella). */
export function muroEn(ctx: ContextoHerramienta, q: Vec2, radio: number): Muro | null {
  let mejor: { w: Muro; d: number } | null = null;
  for (const w of murosQueArrancan(ctx))
    for (const a of huellaMuro(w.puntos, w.espesor)) {
      const d = puntoEnPoligono(q, a) ? 0 : distanciaABorde(q, a);
      if (d <= radio && (!mejor || d < mejor.d)) mejor = { w, d };
    }
  return mejor?.w ?? null;
}

const plantilla = (ctx: ContextoHerramienta): PlantillaZapataCorrida => ctx.plantillas.zapataCorrida ?? {};

/** La zapata corrida nueva de un muro: con el lindero de la cara del clic (medianera) y las medidas de la plantilla. */
export function corridaNueva(t: PlantillaZapataCorrida, lindero: CaraMuro | null): ZapataCorrida {
  const z: ZapataCorrida = {};
  if (lindero) z.lindero = lindero;
  if (t.medidas) {
    if (lindero !== "izquierda") z.vueloIzquierda = t.medidas.vuelo;
    if (lindero !== "derecha") z.vueloDerecha = t.medidas.vuelo;
    z.h = t.medidas.h;
  }
  return z;
}

/** Por qué en esta planta no se ponen zapatas corridas (null si arranca algún muro). */
function sinMuros(ctx: ContextoHerramienta): string | null {
  if (murosQueArrancan(ctx).length) return null;
  const bases = [...new Set((ctx.modelo.muros ?? []).filter((w) => muroCimentado(ctx.modelo, w)).map((w) => w.desde))];
  return `En ${ctx.planta} no arranca ningún muro: las zapatas corridas van en la planta donde arranca el muro${bases.length ? ` (${bases.join(", ")})` : ""}.`;
}

export function pasoZapataCorrida(e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  const m = ctx.modelo;
  const t = plantilla(ctx);
  const armado = ctx.armado;
  if (ev.tipo === "ventana") {
    if ((t.tipo ?? "centrada") !== "centrada") return { estado: e, error: "Con una ventana sólo se ponen zapatas corridas centradas: las de medianera, de una en una (el clic dice la cara del lindero)." };
    const [x0, y0, x1, y1] = ev.caja;
    const dentro = (q: readonly number[]) => q[0]! >= Math.min(x0, x1) && q[0]! <= Math.max(x0, x1) && q[1]! >= Math.min(y0, y1) && q[1]! <= Math.max(y0, y1);
    const nuevas: Record<string, ZapataCorrida> = {};
    for (const w of murosQueArrancan(ctx)) {
      if (!muroCimentado(m, w) || armado?.zapatasCorridas?.[w.id] || armado?.encepadosCorridos?.[w.id] || !w.puntos.some(dentro)) continue;
      nuevas[w.id] = corridaNueva(t, null);
    }
    const ids = Object.keys(nuevas);
    if (!ids.length) return { estado: e, error: sinMuros(ctx) ?? "En la ventana no hay ningún muro sin zapata corrida que llegue a la cimentación." };
    return { estado: ESTADO_INICIAL, hecho: { operacion: operacionCorridas(armado, nuevas), etiqueta: ids.length > 1 ? `${ids.length} zapatas corridas` : `Zapata corrida de ${ids[0]}`, elegir: [] } };
  }
  if (ev.tipo === "retroceso") return { estado: ESTADO_INICIAL };
  if (ev.tipo !== "punto") return { estado: e };
  const q = ev.cursor ?? ev.p;
  const w = muroEn(ctx, q, ev.radio ?? 0);
  if (!w) return { estado: e, error: sinMuros(ctx) ?? "Un clic en un muro que arranque en esta planta (o una ventana para varios)." };
  const motivo = motivoSinCorrida(m, w);
  if (motivo) return { estado: e, error: motivo };
  if (armado?.zapatasCorridas?.[w.id]) return { estado: e, error: `${w.id} ya tiene zapata corrida: elíjala (con Elegir) para cambiarla.` };
  if (armado?.encepadosCorridos?.[w.id]) return { estado: e, error: `${w.id} va sobre un encepado corrido de micropilotes: elíjalo (con Elegir) y quítelo para darle zapata.` };
  const z = corridaNueva(t, (t.tipo ?? "centrada") === "medianera" ? caraDeClic(w, q) : null);
  return { estado: ESTADO_INICIAL, hecho: { operacion: operacionCorridas(armado, { [w.id]: z }), etiqueta: `Zapata corrida de ${w.id}`, elegir: [] } };
}

export function borradorZapataCorrida(_e: EstadoHerramienta, cursor: Vec2 | null, ctx: ContextoHerramienta, r: Borrador, crudo: Vec2 | null, radio = 0): void {
  const q = crudo ?? cursor;
  if (!q) return;
  const w = muroEn(ctx, q, radio);
  if (!w || ctx.armado?.zapatasCorridas?.[w.id] || ctx.armado?.encepadosCorridos?.[w.id] || !muroCimentado(ctx.modelo, w)) return;
  const t = plantilla(ctx);
  const nueva = corridaNueva(t, (t.tipo ?? "centrada") === "medianera" ? caraDeClic(w, q) : null);
  // Cortada en su junta con las de los muros que ya la tienen (§15)
  const c = contornoCorrida(w, nueva, cortesCorridas(ctx.modelo, { ...ctx.armado?.zapatasCorridas, [w.id]: nueva }).get(w.id));
  r.anillos.push(...c.anillos);
}

export function ayudaZapataCorrida(t: PlantillaZapataCorrida | undefined): string {
  const que = (t?.tipo ?? "centrada") === "centrada" ? "Zapata corrida centrada: un clic en un muro, o una ventana para varios." : "Zapata corrida de medianera: un clic en el muro, junto a la cara del lindero.";
  return `${que} ${t?.medidas ? "Con los vuelos y el canto de Propiedades." : "Sin medidas: las propone Comprobación."} Esc vuelve a Elegir.`;
}
