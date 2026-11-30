/**
 * La herramienta «Viga de cimentación» (CO5-j en Modelo): una viga centradora o de atado entre los
 * pilares de dos zapatas, en la planta donde arrancan.
 *
 * - **Dos clics**, uno en cada pilar. Si une una zapata de medianera o de esquina que aún admite una
 *   centradora con otro pilar, es su centradora (se apunta en la zapata, en el mismo paso; con la
 *   casilla de la plantilla quitada, de atado); si no, de atado.
 * - La sección, si la plantilla la da; si no, la propone Comprobación (se dibuja con un ancho
 *   provisional).
 *
 * La viga va a `armado.vigasCimentacion` (fuera del modelo y de la huella: no recalcula).
 *
 * Puro: sin IO.
 */
import { huellaSeccion, PlantaFisica } from "../../agente/render/modelo.ts";
import type { Vec2 } from "../../compilador/fisico.ts";
import { distanciaABorde, puntoEnPoligono } from "../../compilador/poligonos.ts";
import { geometriaEntre, idVigaCimentacion, vigaCimentacionNueva, type PlantillaVigaCimentacion } from "../vigasCimentacion.ts";
import { geometriaZapata, motivoSinZapata, pilarCimentado } from "../zapatas.ts";
import { ESTADO_INICIAL, type Borrador, type ContextoHerramienta, type EstadoHerramienta, type Evento, type Paso } from "./herramientas.ts";

export type { PlantillaVigaCimentacion };

/** Los pilares que arrancan en la planta de la vista. */
function arrancan(ctx: ContextoHerramienta) {
  return new PlantaFisica(ctx.modelo, ctx.planta).pilares().filter((x) => !x.llega && x.p.desde === ctx.planta);
}

/** El pilar que arranca en la planta bajo q (en su huella, o con su eje a menos de `radio`). */
function pilarEn(ctx: ContextoHerramienta, q: Vec2, radio: number): string | null {
  let mejor: { id: string; d: number } | null = null;
  for (const { p, seccion } of arrancan(ctx)) {
    const h = huellaSeccion(p, seccion);
    const eje = geometriaZapata(ctx.modelo, p.id)?.punto ?? ([p.x, p.y] as Vec2);
    const d = Math.hypot(q[0] - eje[0], q[1] - eje[1]);
    const dentro = h ? ("anillo" in h ? puntoEnPoligono(q, h.anillo) || distanciaABorde(q, h.anillo) <= radio : Math.hypot(q[0] - h.centro[0], q[1] - h.centro[1]) <= h.radio + radio) : d <= radio;
    if (!dentro && d > radio) continue;
    if (!mejor || d < mejor.d) mejor = { id: p.id, d };
  }
  return mejor?.id ?? null;
}

const plantilla = (ctx: ContextoHerramienta): PlantillaVigaCimentacion => ctx.plantillas.vigaCimentacion ?? {};

function sinPilares(ctx: ContextoHerramienta): string | null {
  if (arrancan(ctx).length) return null;
  const bases = [...new Set((ctx.modelo.pilares ?? []).filter((p) => pilarCimentado(ctx.modelo, p)).map((p) => p.desde))];
  return `En ${ctx.planta} no arranca ningún pilar: las vigas de cimentación van en la planta donde arrancan${bases.length ? ` (${bases.join(", ")})` : ""}.`;
}

export function pasoVigaCimentacion(e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  const m = ctx.modelo;
  if (ev.tipo === "retroceso") return { estado: ESTADO_INICIAL };
  if (ev.tipo !== "punto") return { estado: e };
  const q = ev.cursor ?? ev.p;
  const id = pilarEn(ctx, q, ev.radio ?? 0);
  if (!id) return { estado: e, error: sinPilares(ctx) ?? (e.objeto ? `Un clic en el otro pilar (el primero, ${e.objeto}).` : "Un clic en cada uno de los dos pilares que une la viga.") };
  const p = (m.pilares ?? []).find((y) => y.id === id)!;
  const motivo = motivoSinZapata(m, p);
  if (motivo) return { estado: e, error: motivo };
  if (!e.objeto) return { estado: { puntos: [], objeto: id } };
  if (e.objeto === id) return { estado: e, error: `El primer pilar ya es ${id}: un clic en el otro.` };
  const r = vigaCimentacionNueva(m, ctx.armado, e.objeto, id, plantilla(ctx));
  if (!r.ok) return { estado: e, error: r.mensaje };
  return { estado: ESTADO_INICIAL, hecho: { operacion: r.operacion, etiqueta: `Viga ${r.centradora ? "centradora" : "de atado"} ${r.id} (${r.viga.de}–${r.viga.a})`, elegir: [idVigaCimentacion(r.id)] } };
}

export function borradorVigaCimentacion(e: EstadoHerramienta, cursor: Vec2 | null, ctx: ContextoHerramienta, r: Borrador, crudo: Vec2 | null, radio = 0): void {
  const q = crudo ?? cursor;
  if (!e.objeto) return;
  const g0 = geometriaZapata(ctx.modelo, e.objeto);
  if (!g0) return;
  const otro = q ? pilarEn(ctx, q, radio) : null;
  if (otro && otro !== e.objeto) {
    const t = plantilla(ctx);
    const g = geometriaEntre(ctx.modelo, ctx.armado, { de: e.objeto, a: otro, ...(t.seccion ? { b: t.seccion.b } : {}) });
    if (g?.banda.length) return void r.anillos.push(g.banda);
    if (g) return void r.lineas.push(g.eje);
  }
  if (q) r.lineas.push([g0.punto, q]);
}

export function ayudaVigaCimentacion(e: EstadoHerramienta, t: PlantillaVigaCimentacion | undefined): string {
  const paso = e.objeto ? `Desde ${e.objeto}: un clic en el otro pilar.` : "Viga de cimentación: un clic en cada uno de los dos pilares que une.";
  return `${paso} ${t?.centradora === false ? "De atado." : "Si une una zapata de medianera o de esquina con otro pilar, es su centradora; si no, de atado."} ${t?.seccion ? "Con la sección de Propiedades." : "Sin sección: la propone Comprobación."} Esc vuelve a Elegir.`;
}
