/**
 * La herramienta «Fachada» (fase VC, `docs/fem3d/viento-cubiertas.md` §8): un clic en un lado de la cubierta crea la
 * pared que se marca, que recoge el viento de lo que no tiene un forjado rígido arriba. Lo que salga se corrige en
 * Propiedades o con sus pinzamientos.
 *
 * Puro: sin IO.
 */
import type { Vec2 } from "../../compilador/fisico.ts";
import { crearFachadas, fachadaPropuestaEn, proponerFachadas } from "../fachadas.ts";
import { ESTADO_INICIAL, type Borrador, type ContextoHerramienta, type EstadoHerramienta, type Evento, type Paso } from "./herramientas.ts";

/** Un lado se coge a esta distancia como mínimo, m: los aleros quedan por fuera de él. */
const CERCA = 1;

export function pasoFachada(e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  if (ev.tipo !== "punto") return { estado: e };
  const p = fachadaPropuestaEn(ctx.modelo, ctx.planta, ev.cursor ?? ev.p, Math.max(CERCA, ev.radio ?? 0));
  if (!p) {
    const sinFaldones = !ctx.modelo.faldones?.some((f) => f.planta === ctx.planta);
    const error = sinFaldones
      ? "En esta planta no hay faldones: cree antes los de la cubierta, en «Faldones»."
      : proponerFachadas(ctx.modelo).some((x) => x.fachada.planta === ctx.planta)
        ? "Un clic en un lado de la cubierta que no tenga fachada."
        : "Todos los lados de la cubierta tienen ya su fachada. Para cambiar una, elíjala.";
    return { estado: e, error };
  }
  const { operacion, ids } = crearFachadas(ctx.modelo, [p]);
  // Una que no se sostiene se crea igual: en su ficha se ve qué le falta
  return { estado: ESTADO_INICIAL, hecho: { operacion, etiqueta: `Fachada ${ids[0]}` } };
}

export function borradorFachada(ctx: ContextoHerramienta, r: Borrador, crudo: Vec2 | null): void {
  const p = crudo && fachadaPropuestaEn(ctx.modelo, ctx.planta, crudo, Math.max(CERCA, ctx.radio ?? 0));
  if (!p) return;
  const [a, b] = p.fachada.puntos;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n: Vec2 = [((b[1] - a[1]) / L) * 0.3, (-(b[0] - a[0]) / L) * 0.3];
  r.anillos.push([a, b, [b[0] + n[0], b[1] + n[1]], [a[0] + n[0], a[1] + n[1]]]);
}

export const ayudaFachada = (): string => "Un clic en un lado de la cubierta crea la fachada de debajo (se marca antes). Esc vuelve a Elegir.";
