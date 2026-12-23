/**
 * BN3 (`docs/fem3d/barras.md` §6): la herramienta Barra, que dibuja una barra entre dos niveles con
 * dos clics, en un alzado o en planta. Lo que hace es el punto del modelo de cada clic (planta, x, y):
 *
 * - **En un alzado:** el punto del modelo del enganche (`alzado.ts`): el nudo de un pilar, un punto de
 *   una viga o de un muro, el cruce con un eje, un punto de otra barra o de una línea de nivel. Uno que no
 *   engancha, a su altura sobre la planta de debajo (`dz`, MD3).
 * - **En planta:** el primer clic, en la planta de la vista; el segundo, en la de la plantilla (`fin`)
 *   o, si no dice ninguna, en la de la vista del segundo clic: con dos vistas de planta, cada clic en
 *   la suya. Con las alturas de la plantilla (`dzInicio`, `dzFin`), sobre ellas. Encima de otra barra, el
 *   punto de ésa, a su altura: una correa se dibuja en planta de par a par.
 *
 * El primer extremo es del modelo, así que no se pierde al pasar a otra vista: se ve en todas y el
 * segundo clic puede ir en cualquiera. Lo que se crea es lo mismo que daría la fila de la tabla
 * Barras: el inicio, el primer clic; la sección, el giro, «sólo tracción» y, con `articulada`, las
 * liberaciones de una diagonal (los giros de flexión libres en los dos extremos y la torsión en el
 * fin, `LIBERACIONES_ARTICULADA`).
 *
 * Puro: sin IO, sin React ni DOM.
 */
import { seccionDeMadera } from "../madera.ts";
import { rotulo } from "../../agente/render/escena.ts";
import type { Barra, ModeloFisico, Vec2 } from "../../compilador/fisico.ts";
import type { Objeto } from "../referencias.ts";
import { idNuevo } from "../tablas.ts";
import { puntoBarraAlzado, puntoEnVista } from "./alzado.ts";
import type { Enganche, PuntoModelo } from "./enganches.ts";
import { ESTADO_INICIAL, igual, seccionValida, type Borrador, type ContextoHerramienta, type EstadoHerramienta, type Evento, type Paso, type Plantillas } from "./herramientas.ts";

export type NombreBarra = "barraNiveles";

export interface PlantillaBarra {
  seccion?: string;
  /** De la sección alrededor del eje de la barra, °. */
  giro?: number;
  /** Las uniones de una diagonal de arriostramiento (`LIBERACIONES_ARTICULADA`). */
  articulada?: boolean;
  soloTraccion?: boolean;
  /** En planta, la planta del segundo extremo; sin ella, la de la vista del segundo clic. */
  fin?: string;
  /** En planta, la altura de cada extremo sobre su planta, m. */
  dzInicio?: number;
  dzFin?: number;
  /** Descansa en lo que cruza (`Barra.descansa`). */
  descansa?: boolean;
}

/** Las liberaciones de una barra articulada: My y Mz en los dos extremos y la torsión en el fin (sin ella, un mecanismo). */
export const LIBERACIONES_ARTICULADA: NonNullable<Barra["liberaciones"]> = {
  inicio: [false, false, false, false, true, true],
  fin: [false, false, false, true, true, true],
};

const SIN_NIVEL = "Este alzado no tiene ninguna planta con cota: no se puede colocar la barra.";
export const SIN_SECCION = "Elija en Propiedades la sección de la barra (o cree una).";

/** «P1 (5; 0)», «P1 +1,20 (5; 0)»: un punto del modelo. */
export const textoPunto = (q: PuntoModelo) => `${q.planta}${q.dz ? ` ${q.dz > 0 ? "+" : "−"}${rotulo(Math.abs(q.dz), 4)}` : ""} (${rotulo(q.p[0], 4)}; ${rotulo(q.p[1], 4)})`;

/** El punto del modelo del clic p (con su enganche); `primero`, el del primer extremo. */
export function extremoBarra(p: Vec2, enganche: Enganche | null | undefined, ctx: ContextoHerramienta, primero: boolean): { ok: true; extremo: PuntoModelo } | { ok: false; mensaje: string } {
  const a = ctx.indice.alzado;
  if (a) {
    const q = puntoBarraAlzado(a, p, enganche);
    return q ? { ok: true, extremo: q } : { ok: false, mensaje: SIN_NIVEL };
  }
  if (enganche?.barra) return { ok: true, extremo: enganche.barra };
  const t = ctx.plantillas.barraNiveles;
  const dz = primero ? t?.dzInicio : t?.dzFin;
  const planta = primero ? ctx.planta : t?.fin || ctx.planta;
  if (!ctx.modelo.plantas.some((x) => x.id === planta)) return { ok: false, mensaje: `No hay ninguna planta «${planta}»: elija otra en Propiedades.` };
  return { ok: true, extremo: { planta, p, ...(dz ? { dz } : {}) } };
}

/** La barra de a a b con la plantilla, sin id, en el orden de la fila de la tabla. */
export function barraDe(a: PuntoModelo, b: PuntoModelo, t: PlantillaBarra, /** De madera: articulada si la plantilla no dice otra cosa (MD-i). */ madera = false): Omit<Barra, "id"> {
  return {
    inicio: { planta: a.planta, x: a.p[0], y: a.p[1], ...(a.dz ? { dz: a.dz } : {}) },
    fin: { planta: b.planta, x: b.p[0], y: b.p[1], ...(b.dz ? { dz: b.dz } : {}) },
    seccion: t.seccion!,
    ...(t.giro ? { giro: t.giro } : {}),
    ...(t.soloTraccion ? { soloTraccion: true } : {}),
    ...(t.descansa ? { descansa: true } : {}),
    ...((t.articulada ?? madera) ? { liberaciones: { inicio: [...LIBERACIONES_ARTICULADA.inicio!], fin: [...LIBERACIONES_ARTICULADA.fin!] } } : {}),
  } as Omit<Barra, "id">;
}

export function pasoBarra(e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  if (ev.tipo === "retroceso") return { estado: ESTADO_INICIAL };
  if (ev.tipo !== "punto") return { estado: e };
  const t = ctx.plantillas.barraNiveles ?? {};
  if (!seccionValida(ctx.modelo, t.seccion)) return { estado: e, error: SIN_SECCION };
  const r = extremoBarra(ev.p, ev.enganche, ctx, !e.extremo);
  if (!r.ok) return { estado: e, error: r.mensaje };
  const a = e.extremo;
  if (!a) return { estado: { puntos: [{ p: ev.p }], extremo: r.extremo } };
  // El segundo clic de un doble clic, en el mismo punto, no es una barra
  if (a.planta === r.extremo.planta && igual(a.p, r.extremo.p) && (a.dz ?? 0) === (r.extremo.dz ?? 0)) return { estado: e };
  const id = idNuevo(ctx.modelo, "B");
  const barra = { id, ...barraDe(a, r.extremo, t, seccionDeMadera(ctx.modelo, t.seccion)) };
  return { estado: ESTADO_INICIAL, hecho: { operacion: { op: "crear", coleccion: "barras", objeto: barra as unknown as Objeto }, etiqueta: `Barra ${id}, de ${a.planta} a ${r.extremo.planta}`, ...(comoViga(ctx.modelo, a, r.extremo) ? { avisos: [COMO_VIGA] } : {}) } };
}

/** MD3: una barra horizontal, en el plano de una planta y de pilar a pilar, es una viga dibujada como barra. */
export const COMO_VIGA = "Va horizontal de pilar a pilar en una planta: si es una viga, dibújela con Viga, que lleva el forjado, su armado y su flecha entre apoyos.";
function comoViga(m: ModeloFisico, a: PuntoModelo, b: PuntoModelo): boolean {
  if (a.planta !== b.planta || a.dz || b.dz) return false;
  const k = m.plantas.findIndex((p) => p.id === a.planta);
  const enPilar = (p: Vec2) =>
    (m.pilares ?? []).some((x) => Math.abs(x.x - p[0]) < 0.05 && Math.abs(x.y - p[1]) < 0.05 && m.plantas.findIndex((q) => q.id === x.hasta) <= k && m.plantas.findIndex((q) => q.id === x.desde) >= k);
  return enPilar(a.p) && enPilar(b.p);
}

/** El primer extremo en la vista, y la línea hasta el cursor. */
export function borradorBarra(e: EstadoHerramienta, cursor: Vec2 | null, ctx: ContextoHerramienta, r: Borrador): void {
  r.puntos = [];
  const a = e.extremo ? puntoEnVista(e.extremo, ctx.indice) : null;
  if (!a) return;
  r.puntos.push(a);
  if (cursor && !igual(cursor, a)) r.lineas.push([a, cursor]);
}

/** Lo que dice la herramienta; `alzado`, si el cursor está en un alzado. */
export function ayudaBarra(e: EstadoHerramienta, t: Plantillas, alzado: boolean): string {
  const fin = t.barraNiveles?.fin;
  if (!e.extremo)
    return alzado
      ? "Barra: el primer extremo (un pilar, una viga, otra barra, una línea de nivel o cualquier altura; o «u; z» e Intro). Esc vuelve a Elegir."
      : "Barra: el primer extremo, en esta planta o sobre otra barra (o en un alzado, a cualquier altura). Esc vuelve a Elegir.";
  const donde = alzado ? "a cualquier altura" : fin ? `en ${fin} (Propiedades)` : "en la planta de la vista";
  return `Barra desde ${textoPunto(e.extremo)}: el segundo extremo, ${donde}. Retroceso o Esc lo quitan.`;
}

/** Lo que dice la barra de estado del punto del cursor: dónde quedaría el extremo. */
export function cursorBarra(p: Vec2, enganche: Enganche | null | undefined, ctx: ContextoHerramienta, primero: boolean): string | null {
  const r = extremoBarra(p, enganche, ctx, primero);
  return r.ok ? `→ ${textoPunto(r.extremo)}` : null;
}

/** La sección de por defecto de la herramienta: la más usada por las barras; si no, ninguna (se propone acero al crearla). */
export function seccionBarra(m: ModeloFisico): string | undefined {
  const n = new Map<string, number>();
  for (const b of m.barras ?? []) n.set(b.seccion, (n.get(b.seccion) ?? 0) + 1);
  let mejor: string | undefined;
  for (const [s, k] of n) if (m.secciones.some((x) => x.id === s) && (!mejor || k > n.get(mejor)!)) mejor = s;
  return mejor;
}
