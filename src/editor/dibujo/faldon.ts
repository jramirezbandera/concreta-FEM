/**
 * La herramienta «Faldón» (fase VC, `docs/fem3d/viento-cubiertas.md` §4): un clic en la planta, sobre los pares,
 * crea el faldón que se ve en las barras (`../faldones.ts`), con su contorno y las piezas en que apoya. Con el
 * cursor encima se marca lo que se va a crear. Lo que salga se corrige en Propiedades o con sus pinzamientos.
 *
 * Puro: sin IO.
 */
import type { Vec2 } from "../../compilador/fisico.ts";
import { puntoEnPoligono } from "../../compilador/poligonos.ts";
import { crearFaldones, faldonPropuestoEn } from "../faldones.ts";
import { ESTADO_INICIAL, type Borrador, type ContextoHerramienta, type EstadoHerramienta, type Evento, type Paso } from "./herramientas.ts";

export function pasoFaldon(e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  if (ev.tipo !== "punto") return { estado: e };
  const q = ev.cursor ?? ev.p;
  const p = faldonPropuestoEn(ctx.modelo, q);
  if (!p) {
    const ya = (ctx.modelo.faldones ?? []).find((f) => puntoEnPoligono(q, f.contorno));
    return { estado: e, error: ya ? `Aquí ya está el faldón ${ya.id}. Para cambiarlo, elíjalo.` : "Aquí no hay un faldón: hacen falta dos o más pares paralelos en la misma pendiente." };
  }
  if (p.problema) return { estado: e, error: `Se ve el faldón de ${p.pares.slice(0, 3).join(", ")}${p.pares.length > 3 ? "…" : ""}, pero ${p.problema}` };
  const { operacion, ids } = crearFaldones(ctx.modelo, [p]);
  return { estado: ESTADO_INICIAL, hecho: { operacion, etiqueta: `Faldón ${ids[0]}` } };
}

export function borradorFaldon(ctx: ContextoHerramienta, r: Borrador, crudo: Vec2 | null): void {
  const p = crudo && faldonPropuestoEn(ctx.modelo, crudo);
  if (p) r.anillos.push(p.faldon.contorno.map((q): Vec2 => [q[0], q[1]]));
}

export const ayudaFaldon = (): string => "Un clic sobre los pares de una vertiente crea su faldón (se marca antes). Esc vuelve a Elegir.";
