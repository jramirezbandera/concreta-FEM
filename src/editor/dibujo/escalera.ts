/**
 * La herramienta «Escalera» (ES3, `docs/fem3d/escaleras.md` §12), en planta y con tres clics: la esquina de
 * fuera del primer peldaño, hacia dónde sube y a qué lado queda. Con la plantilla de Propiedades sale la
 * escalera entera, de su planta de arranque a la de llegada, y el hueco en los forjados que cruza
 * (`../escaleras.ts`). Mientras se dibuja se ve su contorno con los peldaños.
 *
 * Puro: sin IO.
 */
import type { Escalera, Vec2 } from "../../compilador/fisico.ts";
import { plantaEscalera } from "../../compilador/plantaEscalera.ts";
import { conPeldanos, crearEscalera, datosEscalera, murosDelRellano, opcionesPeldanos, situarEscalera } from "../escaleras.ts";
import { ESTADO_INICIAL, igual, type Borrador, type ContextoHerramienta, type EstadoHerramienta, type Evento, type Paso } from "./herramientas.ts";

export function pasoEscalera(e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  if (ctx.indice.alzado) return ev.tipo === "punto" ? { estado: e, error: "La escalera se dibuja en una planta." } : { estado: e };
  if (ev.tipo === "retroceso") return { estado: e.puntos.length > 1 ? { ...e, puntos: e.puntos.slice(0, -1) } : ESTADO_INICIAL };
  if (ev.tipo !== "punto") return { estado: e };
  const t = ctx.plantillas.escalera ?? {};
  const d = datosEscalera(ctx.modelo, ctx.planta, t, ctx.obra);
  if ("error" in d) return { estado: e, error: d.error };
  const ultimo = e.puntos[e.puntos.length - 1]?.p;
  if (ultimo && igual(ultimo, ev.p)) return { estado: e };
  if (e.puntos.length < 2) return { estado: { puntos: [...e.puntos, { p: ev.p }] } };
  // El lado se elige con el ratón, sin enganche: basta con estar a un lado
  const s0 = situarEscalera(d.e, e.puntos[0]!.p, e.puntos[1]!.p, ev.cursor ?? ev.p, ctx.indice.direccion);
  if (!s0) return { estado: ESTADO_INICIAL };
  const s = conPeldanos(ctx.modelo, s0, opcionesPeldanos(t));
  if (s.rellano?.apoyo === "muro" && !s.rellano.muros.length && !murosDelRellano(ctx.modelo, { id: "", ...s } as Escalera)) return { estado: e, error: "El rellano no queda junto a un muro que suba con la escalera. Muévala o cambie en Propiedades en qué apoya." };
  const r = crearEscalera(ctx.modelo, s, t, d.materiales);
  return { estado: ESTADO_INICIAL, hecho: { operacion: r.operacion, etiqueta: r.etiqueta, elegir: [r.id], ...(r.avisos.length ? { avisos: r.avisos } : {}) } };
}

/** El contorno de la escalera y sus peldaños, en líneas. */
export function lineasEscalera(e: Escalera): { anillos: Vec2[][]; lineas: Vec2[][] } {
  const p = plantaEscalera(e);
  const lineas: Vec2[][] = [];
  for (const x of p.subidas) {
    const n: Vec2 = [-x.d[1], x.d[0]];
    for (let i = 0; i < x.tabicas; i++) {
      const s = i * e.huella;
      lineas.push([-1, 1].map((k): Vec2 => [x.origen[0] + s * x.d[0] + (k * e.ancho * n[0]) / 2, x.origen[1] + s * x.d[1] + (k * e.ancho * n[1]) / 2]));
    }
  }
  return { anillos: [...p.tramos, ...(p.rellano ? [p.rellano] : [])], lineas };
}

export function borradorEscalera(e: EstadoHerramienta, cursor: Vec2 | null, ctx: ContextoHerramienta, r: Borrador, crudo: Vec2 | null): void {
  const q = crudo ?? cursor;
  if (!e.puntos.length || !cursor || !q) return;
  const d = datosEscalera(ctx.modelo, ctx.planta, ctx.plantillas.escalera ?? {}, ctx.obra);
  if ("error" in d) return;
  const [a, b] = [e.puntos[0]!.p, e.puntos[1]?.p];
  if (!b) {
    r.lineas.push([a, cursor]);
    return;
  }
  const s0 = situarEscalera(d.e, a, b, q, ctx.indice.direccion);
  if (!s0) return;
  const s = conPeldanos(ctx.modelo, s0, opcionesPeldanos(ctx.plantillas.escalera ?? {}));
  const x = lineasEscalera({ id: "", ...s } as Escalera);
  r.anillos.push(...x.anillos);
  r.lineas.push(...x.lineas);
}

export function ayudaEscalera(e: EstadoHerramienta, alzado = false): string {
  if (alzado) return "Escalera: se dibuja en una planta. Esc vuelve a Elegir.";
  if (!e.puntos.length) return "Escalera: la esquina de fuera del primer peldaño. Esc vuelve a Elegir.";
  if (e.puntos.length === 1) return "Escalera: un punto hacia donde sube el primer tramo. Retroceso quita el último; Esc anula.";
  return "Escalera: un clic al lado en que queda. Retroceso quita el último; Esc anula.";
}
