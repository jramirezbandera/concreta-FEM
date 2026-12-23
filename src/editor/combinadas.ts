/**
 * Fase ZC en el editor (`docs/fem3d/comprobaciones.md` §8.38): las zapatas combinadas en Modelo.
 *
 * Como las aisladas, están fuera del modelo (`armado.zapatasCombinadas`, fuera de la huella). Aquí:
 *
 * - su id de selección, `<id>/ZC`;
 * - su geometría desde el modelo (los ejes de sus pilares, con su punto fijo) y su contorno, el de las
 *   comprobaciones; sin medidas, uno provisional, para verla en el dibujo;
 * - «Unir» (ZC-a): varias zapatas elegidas, de pilares alineados en la misma planta, en una combinada
 *   (sus aisladas se quitan, ZC-e); con el lindero del pilar de un extremo, si lo tiene hacia fuera;
 * - cambiarla y separarla (sus pilares vuelven a una aislada sin medidas).
 *
 * Puro: sin IO.
 */
import { marcarMedidas } from "../comprobaciones/fijas.ts";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { erroresZapataCombinada, textoZapataCombinada, type Zapata, type ZapataCombinada } from "../comprobaciones/armado.ts";
import { anchoMinimo, centroCombinada, contornoCombinada, ejeCombinada, largoMinimo, ordenarAlineados, type EjeCombinada } from "../comprobaciones/combinadas.ts";
import { linderoDeGrupo } from "../comprobaciones/zapatas.ts";
import type { Operacion } from "./operaciones.ts";
import { geometriaZapata, pilarCimentado } from "./zapatas.ts";

export { textoZapataCombinada };
export type { ZapataCombinada };

const SUFIJO = "/ZC";

/** El id de selección de una zapata combinada. */
export const idCombinada = (id: string): string => `${id}${SUFIJO}`;

/** La combinada de un id de selección (si está en el proyecto), o null. */
export function leerIdCombinada(armado: ArmadoProyecto | undefined, id: string): string | null {
  if (!id.endsWith(SUFIJO)) return null;
  const c = id.slice(0, -SUFIJO.length);
  return armado?.zapatasCombinadas?.[c] ? c : null;
}

/** ¿Tiene sus tres medidas? */
export const conMedidasCombinada = (z: ZapataCombinada): z is ZapataCombinada & { L: number; B: number; h: number } => z.L !== undefined && z.B !== undefined && z.h !== undefined;

export interface GeometriaCombinada {
  id: string;
  /** La planta de la base de sus pilares (su cara superior). */
  planta: string;
  eje: EjeCombinada;
  /** El centro a lo largo (m desde el primer pilar), el contorno en planta y si es provisional (sin medidas). */
  centro: number;
  L: number;
  B: number;
  contorno: Vec2[];
  provisional: boolean;
}

/** La geometría de una combinada (null si sus pilares no valen: no existen, no están alineados o no llegan a la cimentación). */
export function geometriaCombinada(m: ModeloFisico, id: string, z: ZapataCombinada): GeometriaCombinada | null {
  const gs = z.pilares.map((p) => geometriaZapata(m, p));
  if (gs.some((g) => !g) || new Set(gs.map((g) => g!.planta)).size !== 1) return null;
  const ej = ejeCombinada(gs.map((g) => g!));
  if (!ej.valido) return null;
  const e = ej.eje;
  const provisional = !conMedidasCombinada(z);
  // Sin medidas: el centro dado o el del lindero o, si no, a mitad, con 0,4 m más allá de las caras y de los pilares
  const c0 = centroCombinada(e, { ...(z.centro !== undefined ? { centro: z.centro } : {}), ...(z.lindero ? { lindero: z.lindero } : {}) }, 0);
  const L = provisional ? largoMinimo(e, z, c0) + 0.5 : z.L!;
  const B = provisional ? Math.max(1.2, anchoMinimo(e) + 0.5) : z.B!;
  const centro = centroCombinada(e, z, L);
  return { id, planta: gs[0]!.planta, eje: e, centro, L, B, contorno: contornoCombinada(e, centro, L, B), provisional };
}

/** El bloque `armado` con las combinadas cambiadas (null quita una) y, si se dan, las aisladas: la operación del editor. */
export function operacionCombinadas(armado: ArmadoProyecto | undefined, cambios: Readonly<Record<string, ZapataCombinada | null>>, aisladas?: Readonly<Record<string, Zapata | null>>): Operacion {
  const combinadas: Record<string, ZapataCombinada> = { ...(armado?.zapatasCombinadas ?? {}) };
  for (const [id, z] of Object.entries(cambios)) {
    if (z) combinadas[id] = z;
    else delete combinadas[id];
  }
  const zapatas: Record<string, Zapata> = { ...(armado?.zapatas ?? {}) };
  for (const [p, z] of Object.entries(aisladas ?? {})) {
    if (z) zapatas[p] = z;
    else delete zapatas[p];
  }
  const { zapatas: _z, zapatasCombinadas: _c, ...resto } = armado ?? {};
  const nuevo: ArmadoProyecto = { ...resto, ...(Object.keys(zapatas).length ? { zapatas } : {}), ...(Object.keys(combinadas).length ? { zapatasCombinadas: combinadas } : {}) };
  return { op: "armado", armado: Object.keys(nuevo).length ? nuevo : null };
}

/** Un id nuevo, «ZC1», «ZC2»… */
export function idNuevoCombinada(armado: ArmadoProyecto | undefined): string {
  for (let n = 1; ; n++) if (!armado?.zapatasCombinadas?.[`ZC${n}`]) return `ZC${n}`;
}

/**
 * ZC-a, «Unir»: las zapatas de unos pilares en una combinada. Los pilares, ordenados a lo largo de su
 * recta; tienen que llegar a la cimentación en la misma planta, estar alineados (como mucho 15° de la
 * recta) y no estar en otra combinada. Sus aisladas se quitan; su hormigón y sus tierras, si son
 * iguales, pasan a la combinada, y el lindero del pilar de un extremo hacia fuera, también.
 */
export function unirZapatas(m: ModeloFisico, armado: ArmadoProyecto | undefined, pilares: readonly string[]): { ok: true; id: string; zapata: ZapataCombinada; operacion: Operacion } | { ok: false; mensaje: string } {
  const unicos = [...new Set(pilares)];
  if (unicos.length < 2) return { ok: false, mensaje: "Para unir hacen falta las zapatas de dos pilares o más." };
  for (const p of unicos) {
    const pil = (m.pilares ?? []).find((x) => x.id === p);
    if (!pil || !pilarCimentado(m, pil)) return { ok: false, mensaje: `${p} no llega a la cimentación: no lleva zapata.` };
    const otra = Object.entries(armado?.zapatasCombinadas ?? {}).find(([, z]) => z.pilares.includes(p));
    if (otra) return { ok: false, mensaje: `${p} ya está en la zapata combinada ${otra[0]}.` };
  }
  const gs = unicos.map((p) => geometriaZapata(m, p));
  if (gs.some((g) => !g)) return { ok: false, mensaje: "Algún pilar no tiene una sección rectangular o circular en su base." };
  if (new Set(gs.map((g) => g!.planta)).size > 1) return { ok: false, mensaje: "Los pilares no arrancan en la misma planta." };
  const ps = ordenarAlineados(gs.map((g) => g!));
  const ej = ejeCombinada(ps);
  if (!ej.valido) return { ok: false, mensaje: `No se pueden unir: ${ej.motivo}. Hace falta una losa.` };
  const lindero = linderoDeGrupo(ps, (p) => armado?.zapatas?.[p]);
  if (lindero === null) return { ok: false, mensaje: "Algún pilar tiene un lindero que no es el de un extremo de la recta (hacia fuera): una combinada sólo puede ir enrasada en sus extremos. Quítalo antes de unir." };
  const comun = <K extends "material" | "tierras">(k: K) => {
    const vs = unicos.map((p) => armado?.zapatas?.[p]?.[k]);
    return vs.every((v) => v !== undefined && v === vs[0]) ? vs[0] : undefined;
  };
  const material = comun("material");
  const tierras = comun("tierras");
  const z: ZapataCombinada = { pilares: ps.map((p) => p.pilar), ...(lindero ? { lindero } : {}), ...(material !== undefined ? { material } : {}), ...(tierras !== undefined ? { tierras } : {}) };
  const id = idNuevoCombinada(armado);
  // Las centradoras de otras zapatas que iban a estos pilares, fuera (la combinada no las lleva)
  const aisladas: Record<string, Zapata | null> = Object.fromEntries(unicos.map((p) => [p, null]));
  for (const [p, a] of Object.entries(armado?.zapatas ?? {})) {
    if (unicos.includes(p) || !a.centradoras?.some((c) => unicos.includes(c))) continue;
    const resto = a.centradoras.filter((c) => !unicos.includes(c));
    const { centradoras: _c, ...sin } = a;
    aisladas[p] = resto.length ? { ...sin, centradoras: resto } : sin;
  }
  return { ok: true, id, zapata: z, operacion: operacionCombinadas(armado, { [id]: z }, aisladas) };
}

/** Separar una combinada: se quita y cada pilar vuelve a una aislada centrada sin medidas (las propone Comprobación). */
export function separarCombinada(armado: ArmadoProyecto | undefined, id: string): Operacion {
  const z = armado?.zapatasCombinadas?.[id];
  return operacionCombinadas(armado, { [id]: null }, Object.fromEntries((z?.pilares ?? []).map((p) => [p, z?.material !== undefined ? { material: z.material } : {}])));
}

/** Cambia una combinada con lo de un formulario (lo que no vale, en palabras). */
export function combinadaCambiada(z: ZapataCombinada, cambio: Partial<ZapataCombinada>): { ok: true; zapata: ZapataCombinada } | { ok: false; mensaje: string } {
  const n: ZapataCombinada = { ...z, ...cambio };
  for (const k of Object.keys(n) as (keyof ZapataCombinada)[]) if (n[k] === undefined) delete n[k];
  if (n.lindero) delete n.centro;
  const e = erroresZapataCombinada(n);
  return e.length ? { ok: false, mensaje: `${e[0]![0]!.toUpperCase()}${e[0]!.slice(1)}.` } : { ok: true, zapata: marcarMedidas(z, n, ["L", "B", "h"]) };
}

/** Lo que se lee de una combinada en una línea: «combinada P1–P2 · 6,80 × 1,70 × 0,75». */
export function resumenCombinada(z: ZapataCombinada): string {
  return `combinada ${z.pilares.join("–")}${conMedidasCombinada(z) ? ` · ${textoZapataCombinada(z)}` : " · sin medidas (las propone Comprobación)"}`;
}
