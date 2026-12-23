/**
 * La armadura base de una losa, desde Propiedades del forjado en Modelo (2026-12-05, a petición del
 * usuario: «es importante que en el forjado se pueda definir el armado base, para que luego se
 * respete en el armado»). Puro: lo usa la ficha del forjado; que el dato valga lo decide la operación
 * `armado`.
 *
 * La base escrita aquí queda en `armado.forjados.<losa>` con `baseFija`: «Proponer» la conserva (y la
 * parrilla de los ábacos, si se da) y sólo propone los refuerzos y los cercos
 * (`comprobaciones/armar/losas.ts`). Lo demás del armado de la losa (refuerzos y cercos ya
 * propuestos) se conserva al cambiarla.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import { ARMADURAS_FORJADO, type ArmadoForjado, type ArmaduraForjado, type BarrasForjado } from "../comprobaciones/armado.ts";

/** Los diámetros que se ofrecen en la base: desde Ø10 (el Ø8 longitudinal, sólo en refuerzos; decisión del usuario, 2026-12-05). */
export const DIAMETROS_BASE = [10, 12, 16, 20, 25] as const;
/** Las separaciones que se ofrecen en una parrilla, mm (se puede escribir otra). */
export const SEPARACIONES_BASE = [300, 250, 200, 150, 125, 100] as const;

export const NOMBRE_ARMADURA: Record<ArmaduraForjado, string> = { "x-inf": "X inferior", "x-sup": "X superior", "y-inf": "Y inferior", "y-sup": "Y superior" };

/** Lo que hay de la base de una losa en el armado: la base y la parrilla de los ábacos, y si es del usuario. */
export function baseDeLosa(armado: ArmadoProyecto | undefined, losa: string): { base?: ArmadoForjado["base"]; abacos?: ArmadoForjado["abacos"]; fija: boolean; refuerzos: number; cercos: number } {
  const a = armado?.forjados?.[losa];
  return { ...(a?.base ? { base: a.base } : {}), ...(a?.abacos ? { abacos: a.abacos } : {}), fija: !!a?.baseFija || !!a?.fijas?.some((k) => k.startsWith("base.")), refuerzos: a?.refuerzos?.length ?? 0, cercos: a?.cercos?.length ?? 0 };
}

/** El borrador de una armadura: «Ø» y «separación» (mm) en una parrilla, «n» y «Ø» en los nervios. */
export interface BorradorBarras {
  diametro: string;
  /** La separación (parrilla) o el número de barras por nervio. */
  cuanto: string;
}
export type BorradorBase = Record<ArmaduraForjado, BorradorBarras>;

export const borradorDe = (r: Record<ArmaduraForjado, BarrasForjado> | undefined, porNervio: boolean): BorradorBase =>
  Object.fromEntries(ARMADURAS_FORJADO.map((k) => [k, { diametro: r?.[k] ? String(r[k].diametro) : "", cuanto: r?.[k] ? String(porNervio ? r[k].n : r[k].separacion) : "" }])) as BorradorBase;

const entero = (t: string): number | null => {
  const v = Number(t.trim().replace(",", "."));
  return Number.isFinite(v) && t.trim() !== "" ? v : null;
};

/** Las cuatro armaduras de un borrador; null en `error` si falta o no vale algo. Todo vacío: `vacio`. */
export function barrasDeBorrador(b: BorradorBase, porNervio: boolean, que: string): { ok: true; barras: Record<ArmaduraForjado, BarrasForjado> } | { ok: true; vacio: true } | { ok: false; error: string } {
  if (ARMADURAS_FORJADO.every((k) => !b[k].diametro.trim() && !b[k].cuanto.trim())) return { ok: true, vacio: true };
  const r = {} as Record<ArmaduraForjado, BarrasForjado>;
  for (const k of ARMADURAS_FORJADO) {
    const d = entero(b[k].diametro);
    const c = entero(b[k].cuanto);
    const donde = `${que} ${NOMBRE_ARMADURA[k].toLowerCase()}`;
    if (d === null) return { ok: false, error: `Falta el diámetro de ${donde}.` };
    if (c === null) return { ok: false, error: porNervio ? `Faltan las barras por nervio de ${donde}.` : `Falta la separación de ${donde}.` };
    if (porNervio) {
      if (!Number.isInteger(c) || c < 1) return { ok: false, error: `${c} barras por nervio no vale en ${donde} (un entero desde 1).` };
      r[k] = { diametro: d, n: c };
    } else {
      if (!(c > 0)) return { ok: false, error: `La separación de ${donde} no vale (mm, mayor que 0).` };
      r[k] = { diametro: d, separacion: c };
    }
  }
  return { ok: true, barras: r };
}

/** El armado del proyecto con la base del usuario en la losa (y la parrilla de los ábacos, o sin ella), conservando sus refuerzos y cercos. */
export function ponerBaseLosa(armado: ArmadoProyecto | undefined, losa: string, base: Record<ArmaduraForjado, BarrasForjado>, abacos?: Record<ArmaduraForjado, BarrasForjado>): ArmadoProyecto {
  const previo = armado?.forjados?.[losa];
  const { abacos: _a, fijas: _f, ...resto } = previo ?? ({} as Partial<ArmadoForjado>);
  const nueva: ArmadoForjado = { ...resto, base, ...(abacos ? { abacos } : {}), baseFija: true };
  return { ...armado, forjados: { ...armado?.forjados, [losa]: nueva } };
}

/**
 * La base vuelve a ser del programa: sin `baseFija` ni ninguna de sus armaduras fijada. Si la losa sólo tenía la base (ni refuerzos ni
 * cercos), su armado se quita entero y «Proponer» la arma de cero.
 */
export function soltarBaseLosa(armado: ArmadoProyecto | undefined, losa: string): ArmadoProyecto | undefined {
  const previo = armado?.forjados?.[losa];
  if (!armado || !previo) return armado;
  const forjados = { ...armado.forjados };
  if (!previo.refuerzos?.length && !previo.cercos?.length) delete forjados[losa];
  else {
    const { baseFija: _f, fijas: _x, ...resto } = previo;
    forjados[losa] = resto;
  }
  const r: ArmadoProyecto = { ...armado, forjados };
  if (!Object.keys(forjados).length) delete r.forjados;
  return r;
}
