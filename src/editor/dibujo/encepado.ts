/**
 * La herramienta «Encepado» (EP3 en Modelo): el encepado de micropilotes de un pilar, en la planta donde
 * arranca. Como la de Zapata: un clic en un pilar, o una ventana para todos los de dentro. Si el pilar
 * tiene zapata, el encepado va en su lugar, en el mismo paso. EP4: y en un muro, su encepado corrido
 * (`encepadosCorridos.ts`): centrado o, en una medianera, con el lindero en la cara del clic.
 *
 * Va a `armado.encepados` (fuera del modelo y de la huella: no recalcula). Cuántos micropilotes, si la
 * plantilla los da; si no, los propone Comprobación, como la separación, el canto y el armado.
 *
 * Puro: sin IO.
 */
import type { Vec2 } from "../../compilador/fisico.ts";
import { DATOS_MICROPILOTES } from "../../comprobaciones/armadoEncepados.ts";
import { dibujoEncepado, encepadoNuevo, motivoSinEncepado, operacionEncepados, type Encepado, type PlantillaEncepado } from "../encepados.ts";
import { dibujosCorridos, encepadoCorridoNuevo, motivoSinEncepadoCorrido, operacionEncepadosCorridos, type EncepadoCorrido } from "../encepadosCorridos.ts";
import { geometriaZapata } from "../zapatas.ts";
import { caraDeClic } from "../zapatasCorridas.ts";
import { ESTADO_INICIAL, type Borrador, type ContextoHerramienta, type EstadoHerramienta, type Evento, type Paso } from "./herramientas.ts";
import { arrancan, pilarEn, sinPilares } from "./zapata.ts";
import { murosQueArrancan, muroEn } from "./zapataCorrida.ts";

export type { PlantillaEncepado };

const plantilla = (ctx: ContextoHerramienta): PlantillaEncepado => ctx.plantillas.encepado ?? {};

export function pasoEncepado(e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  const armado = ctx.armado;
  const t = plantilla(ctx);
  if (ev.tipo === "ventana") {
    const [x0, y0, x1, y1] = ev.caja;
    const nuevos: Record<string, Encepado> = {};
    for (const { p } of arrancan(ctx)) {
      const g = geometriaZapata(ctx.modelo, p.id);
      if (!g || motivoSinEncepado(ctx.modelo, armado, p)) continue;
      if (g.punto[0] < Math.min(x0, x1) || g.punto[0] > Math.max(x0, x1) || g.punto[1] < Math.min(y0, y1) || g.punto[1] > Math.max(y0, y1)) continue;
      nuevos[p.id] = encepadoNuevo(t);
    }
    const corridos: Record<string, EncepadoCorrido> = {};
    if (!t.medianera)
      for (const w of murosQueArrancan(ctx)) if (!motivoSinEncepadoCorrido(ctx.modelo, armado, w) && w.puntos.some((q) => q[0] >= Math.min(x0, x1) && q[0] <= Math.max(x0, x1) && q[1] >= Math.min(y0, y1) && q[1] <= Math.max(y0, y1))) corridos[w.id] = encepadoCorridoNuevo(null);
    const [ids, muros] = [Object.keys(nuevos), Object.keys(corridos)];
    if (!ids.length && !muros.length) return { estado: e, error: t.medianera ? "Con una ventana, los encepados corridos van centrados: los de una medianera, de uno en uno (el clic dice la cara del lindero)." : murosQueArrancan(ctx).length ? "En la ventana no hay ningún pilar ni ningún muro sin encepado que llegue a la cimentación." : (sinPilares(ctx, "los encepados") ?? "En la ventana no hay ningún pilar sin encepado que llegue a la cimentación.") };
    const a1 = operacionEncepados(armado, nuevos) as { op: "armado"; armado: NonNullable<typeof armado> | null };
    const etiqueta = ids.length + muros.length > 1 ? `${ids.length + muros.length} encepados` : ids.length ? `Encepado de ${ids[0]}` : `Encepado corrido de ${muros[0]}`;
    return { estado: ESTADO_INICIAL, hecho: { operacion: muros.length ? operacionEncepadosCorridos(a1.armado ?? undefined, corridos) : a1, etiqueta, elegir: [] } };
  }
  if (ev.tipo === "retroceso") return { estado: ESTADO_INICIAL };
  if (ev.tipo !== "punto") return { estado: e };
  const x = pilarEn(ctx, ev.cursor ?? ev.p, ev.radio ?? 0);
  // EP4: en un muro, su encepado corrido
  const w = x ? null : muroEn(ctx, ev.cursor ?? ev.p, ev.radio ?? 0);
  if (w) {
    const motivo = motivoSinEncepadoCorrido(ctx.modelo, armado, w);
    if (motivo) return { estado: e, error: motivo };
    return { estado: ESTADO_INICIAL, hecho: { operacion: operacionEncepadosCorridos(armado, { [w.id]: encepadoCorridoNuevo(t.medianera ? caraDeClic(w, ev.cursor ?? ev.p) : null) }), etiqueta: `Encepado corrido de ${w.id}${armado?.zapatasCorridas?.[w.id] ? ", en lugar de su zapata" : ""}`, elegir: [] } };
  }
  if (!x) return { estado: e, error: murosQueArrancan(ctx).length ? "Un clic en un pilar o en un muro que arranque en esta planta (o una ventana para varios)." : sinPilares(ctx, "los encepados") ?? "Un clic en un pilar que arranque en esta planta (o una ventana para varios)." };
  const motivo = motivoSinEncepado(ctx.modelo, armado, (ctx.modelo.pilares ?? []).find((y) => y.id === x.id)!);
  if (motivo) return { estado: e, error: motivo };
  return { estado: ESTADO_INICIAL, hecho: { operacion: operacionEncepados(armado, { [x.id]: encepadoNuevo(t) }), etiqueta: `Encepado de ${x.id}${armado?.zapatas?.[x.id] ? ", en lugar de su zapata" : ""}`, elegir: [] } };
}

export function borradorEncepado(_e: EstadoHerramienta, cursor: Vec2 | null, ctx: ContextoHerramienta, r: Borrador, crudo: Vec2 | null, radio = 0): void {
  const q = crudo ?? cursor;
  const x = q ? pilarEn(ctx, q, radio) : null;
  const w = q && !x ? muroEn(ctx, q, radio) : null;
  if (w && q && !motivoSinEncepadoCorrido(ctx.modelo, ctx.armado, w)) {
    const m = ctx.armado?.micropilote;
    const corridos = { ...ctx.armado?.encepadosCorridos, [w.id]: encepadoCorridoNuevo(plantilla(ctx).medianera ? caraDeClic(w, q) : null) };
    r.anillos.push(...(dibujosCorridos(ctx.modelo, { encepados: {}, corridos, perforacion: DATOS_MICROPILOTES.perforacion, ...(m ? { micropilote: m } : {}) }).get(w.id)?.planta.anillos ?? []));
    return;
  }
  const p = x && (ctx.modelo.pilares ?? []).find((y) => y.id === x.id);
  if (!x?.g || !p || motivoSinEncepado(ctx.modelo, ctx.armado, p)) return;
  const m = ctx.armado?.micropilote;
  r.anillos.push(dibujoEncepado(x.g, encepadoNuevo(plantilla(ctx)), { perforacion: DATOS_MICROPILOTES.perforacion, ...(m ? { micropilote: m } : {}) }).contorno);
}

export function ayudaEncepado(t: PlantillaEncepado | undefined): string {
  return `Encepado de micropilotes: un clic en un pilar o en un muro${t?.medianera ? " (junto a la cara de la medianera)" : ""}, o una ventana para varios. ${t?.n ? `Los de los pilares, con ${t.n} micropilotes.` : "Cuántos lleva, lo propone Comprobación."} Esc vuelve a Elegir.`;
}
