/**
 * La herramienta «Zapata» (CO5 en Modelo): la zapata aislada de un pilar, en la planta donde arranca.
 *
 * - **Un clic en un pilar** que llega a la cimentación le pone su zapata, del tipo de la plantilla.
 *   En una medianera, el lindero es la cara del pilar más cercana al clic; en una de esquina, las dos
 *   del cuadrante del clic (`linderosDeClic`).
 * - **Una ventana**, una zapata centrada en cada pilar de dentro que no la tenga.
 * - **En el 3D**, el clic y la ventana dan las piezas (`pieza`, `piezas`): la zapata va en la planta donde
 *   arranca cada pilar, sin depender de la planta de la vista.
 * - Las medidas, si la plantilla las da; si no, la zapata queda sin medidas y las propone
 *   Comprobación (se dibuja con un contorno provisional).
 *
 * La zapata va a `armado.zapatas` (fuera del modelo y de la huella: no recalcula).
 *
 * Puro: sin IO.
 */
import { huellaSeccion, PlantaFisica } from "../../agente/render/modelo.ts";
import type { Pilar, Vec2 } from "../../compilador/fisico.ts";
import { distanciaABorde, puntoEnPoligono } from "../../compilador/poligonos.ts";
import { contornoDibujo, geometriaZapata, motivoSinZapata, nombreZapata, operacionZapatas, pilarCimentado, zapataNueva, type GeometriaZapata, type PlantillaZapata } from "../zapatas.ts";
import { ESTADO_INICIAL, type Borrador, type ContextoHerramienta, type EstadoHerramienta, type Evento, type Paso } from "./herramientas.ts";

export type { PlantillaZapata };

/** Los pilares que arrancan en la planta de la vista (los que pueden llevar aquí su zapata). */
export function arrancan(ctx: ContextoHerramienta) {
  return new PlantaFisica(ctx.modelo, ctx.planta).pilares().filter((x) => !x.llega && x.p.desde === ctx.planta);
}

/** Los pilares de una ventana: en el 3D, los suyos; en planta, los que arrancan en ella con el eje dentro. */
export function pilaresVentana(ctx: ContextoHerramienta, ev: Extract<Evento, { tipo: "ventana" }>): { p: Pilar; g: GeometriaZapata }[] {
  const lista = ev.piezas ? (ctx.modelo.pilares ?? []).filter((p) => ev.piezas!.includes(p.id)) : arrancan(ctx).map((x) => x.p);
  const [x0, y0, x1, y1] = ev.caja;
  return lista.flatMap((p) => {
    const g = geometriaZapata(ctx.modelo, p.id);
    if (!g) return [];
    const dentro = !!ev.piezas || (g.punto[0] >= Math.min(x0, x1) && g.punto[0] <= Math.max(x0, x1) && g.punto[1] >= Math.min(y0, y1) && g.punto[1] <= Math.max(y0, y1));
    return dentro ? [{ p, g }] : [];
  });
}

/** El pilar de un clic: en el 3D, la pieza que da; en planta, el que hay debajo. */
export function pilarDeClic(ctx: ContextoHerramienta, ev: Extract<Evento, { tipo: "punto" }>): { id: string; g: GeometriaZapata | null } | null {
  if (ev.pieza === undefined) return pilarEn(ctx, ev.cursor ?? ev.p, ev.radio ?? 0);
  return (ctx.modelo.pilares ?? []).some((p) => p.id === ev.pieza) ? { id: ev.pieza, g: geometriaZapata(ctx.modelo, ev.pieza) } : null;
}

/** El pilar que arranca en la planta bajo q (en su huella, o con su eje a menos de `radio`). */
export function pilarEn(ctx: ContextoHerramienta, q: Vec2, radio: number): { id: string; g: GeometriaZapata | null } | null {
  let mejor: { id: string; g: GeometriaZapata | null; d: number } | null = null;
  for (const { p, seccion } of arrancan(ctx)) {
    const h = huellaSeccion(p, seccion);
    const g = geometriaZapata(ctx.modelo, p.id);
    const eje = g?.punto ?? ([p.x, p.y] as Vec2);
    const d = Math.hypot(q[0] - eje[0], q[1] - eje[1]);
    const dentro = h ? ("anillo" in h ? puntoEnPoligono(q, h.anillo) || distanciaABorde(q, h.anillo) <= radio : Math.hypot(q[0] - h.centro[0], q[1] - h.centro[1]) <= h.radio + radio) : d <= radio;
    if (!dentro && d > radio) continue;
    if (!mejor || d < mejor.d) mejor = { id: p.id, g, d };
  }
  return mejor;
}

const plantilla = (ctx: ContextoHerramienta): PlantillaZapata => ctx.plantillas.zapata ?? {};

/** Por qué en esta planta no se ponen zapatas ni encepados (null si arranca algún pilar). */
export function sinPilares(ctx: ContextoHerramienta, que = "las zapatas"): string | null {
  if (arrancan(ctx).length) return null;
  const bases = [...new Set((ctx.modelo.pilares ?? []).filter((p) => pilarCimentado(ctx.modelo, p)).map((p) => p.desde))];
  return `En ${ctx.planta} no arranca ningún pilar: ${que} van en la planta donde arrancan${bases.length ? ` (${bases.join(", ")})` : ""}.`;
}

export function pasoZapata(e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  const m = ctx.modelo;
  const t = plantilla(ctx);
  const armado = ctx.armado;
  if (ev.tipo === "ventana") {
    if ((t.tipo ?? "centrada") !== "centrada") return { estado: e, error: "Con una ventana sólo se ponen zapatas centradas: una medianera o una de esquina, de una en una (el clic dice el lado del lindero)." };
    const nuevas: Record<string, ReturnType<typeof zapataNueva>> = {};
    for (const { p, g } of pilaresVentana(ctx, ev)) {
      if (!pilarCimentado(m, p) || armado?.zapatas?.[p.id] || armado?.encepados?.[p.id] || enCombinada(armado, p.id)) continue;
      nuevas[p.id] = zapataNueva(g, t, null);
    }
    const ids = Object.keys(nuevas);
    if (!ids.length) return { estado: e, error: (ev.piezas ? null : sinPilares(ctx)) ?? "En la ventana no hay ningún pilar sin zapata que llegue a la cimentación (de derecha a izquierda, la ventana coge también lo que sólo toca)." };
    return { estado: ESTADO_INICIAL, hecho: { operacion: operacionZapatas(armado, nuevas), etiqueta: ids.length > 1 ? `${ids.length} zapatas` : `Zapata de ${ids[0]}`, elegir: [] } };
  }
  if (ev.tipo === "retroceso") return { estado: ESTADO_INICIAL };
  if (ev.tipo !== "punto") return { estado: e };
  const q = ev.cursor ?? ev.p;
  const x = pilarDeClic(ctx, ev);
  if (!x) return { estado: e, error: ev.pieza !== undefined ? "Haga clic en un pilar." : sinPilares(ctx) ?? "Un clic en un pilar que arranque en esta planta (o una ventana para varios)." };
  const p = (m.pilares ?? []).find((y) => y.id === x.id)!;
  const motivo = motivoSinZapata(m, p);
  if (motivo) return { estado: e, error: motivo };
  if (!x.g) return { estado: e, error: `La sección de la base de ${x.id} no es rectangular, circular ni un perfil de acero: su zapata no se comprueba.` };
  if (armado?.zapatas?.[x.id]) return { estado: e, error: `${x.id} ya tiene zapata: elíjala (con Elegir) para cambiarla.` };
  if (armado?.encepados?.[x.id]) return { estado: e, error: `${x.id} va sobre un encepado de micropilotes: elíjalo (con Elegir) y quítelo para darle zapata.` };
  const zc = enCombinada(armado, x.id);
  if (zc) return { estado: e, error: `${x.id} está en la zapata combinada ${zc}: sepárela (con Elegir) para darle una aislada.` };
  const z = zapataNueva(x.g, t, q);
  return { estado: ESTADO_INICIAL, hecho: { operacion: operacionZapatas(armado, { [x.id]: z }), etiqueta: `Zapata de ${x.id}`, elegir: [] } };
}

export function borradorZapata(_e: EstadoHerramienta, cursor: Vec2 | null, ctx: ContextoHerramienta, r: Borrador, crudo: Vec2 | null, radio = 0): void {
  const q = crudo ?? cursor;
  if (!q) return;
  const x = pilarEn(ctx, q, radio);
  if (!x?.g || ctx.armado?.zapatas?.[x.id] || ctx.armado?.encepados?.[x.id] || enCombinada(ctx.armado, x.id)) return;
  const p = (ctx.modelo.pilares ?? []).find((y) => y.id === x.id);
  if (!p || !pilarCimentado(ctx.modelo, p)) return;
  r.anillos.push(contornoDibujo(x.g, zapataNueva(x.g, plantilla(ctx), q)).contorno);
}

export function ayudaZapata(t: PlantillaZapata | undefined): string {
  const tipo = t?.tipo ?? "centrada";
  const que = tipo === "centrada" ? "Zapata centrada: un clic en un pilar, o una ventana para varios." : tipo === "medianera" ? "Zapata de medianera: un clic en el pilar, junto a la cara del lindero." : "Zapata de esquina: un clic en el pilar, junto a la esquina de los linderos.";
  return `${que} ${t?.medidas ? "Con las medidas de Propiedades." : "Sin medidas: las propone Comprobación."} Esc vuelve a Elegir.`;
}

export { nombreZapata };

/** ZC-e: la zapata combinada en la que está un pilar (un pilar con combinada no lleva aislada), o null. */
function enCombinada(armado: { zapatasCombinadas?: Readonly<Record<string, { pilares: readonly string[] }>> } | undefined, pilar: string): string | null {
  return Object.entries(armado?.zapatasCombinadas ?? {}).find(([, z]) => z.pilares.includes(pilar))?.[0] ?? null;
}
