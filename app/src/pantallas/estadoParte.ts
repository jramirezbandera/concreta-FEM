/** El estado de una parte comprobada (Comprobación), en palabras y con su tono, y cuántas hay en cada uno. */
import type { ParteComprobada } from "../../../src/visor/comprobaciones.ts";
import { necesitaProteccion } from "../../../src/visor/incendioParte.ts";

export type TonoParte = "ok" | "fail" | "neu" | "warn";

export interface EstadoParte {
  texto: string;
  tono: TonoParte;
}

export function estadoDe(p: ParteComprobada): EstadoParte {
  if (p.origen === "no-aplica") return { texto: "No se comprueba", tono: "neu" };
  if (p.origen === "sin-armado") return { texto: "Sin armado", tono: "neu" };
  // Cumple como estructura y no llega a su resistencia al fuego: ni «Cumple» a secas ni «No cumple» (IN-b)
  if (necesitaProteccion(p)) return { texto: "Necesita protección", tono: "warn" };
  if (p.cumple) return { texto: "Cumple", tono: "ok" };
  // Nada falla, pero algo no se ha podido comprobar: no es lo mismo que no cumplir
  if (!p.fallan && p.pendientes.length) return { texto: "Sin comprobar", tono: "warn" };
  return { texto: "No cumple", tono: "fail" };
}

export interface CuentasEstado {
  cumplen: number;
  noCumplen: number;
  sinComprobar: number;
  /** Cumplen, pero no llegan a la resistencia al fuego que se les pide. */
  sinProteger: number;
  sinArmado: number;
  noAplica: number;
}

export function cuentasEstado(partes: readonly ParteComprobada[]): CuentasEstado {
  const r: CuentasEstado = { cumplen: 0, noCumplen: 0, sinComprobar: 0, sinProteger: 0, sinArmado: 0, noAplica: 0 };
  for (const p of partes) {
    if (p.origen === "no-aplica") r.noAplica++;
    else if (p.origen === "sin-armado") r.sinArmado++;
    else if (necesitaProteccion(p)) r.sinProteger++;
    else r[({ ok: "cumplen", fail: "noCumplen", warn: "sinComprobar", neu: "sinArmado" } as const)[estadoDe(p).tono]]++;
  }
  return r;
}

/** «2 no cumplen · 1 sin comprobar»: lo que pide atención, o vacío. */
export const textoCuentas = (c: CuentasEstado): string =>
  [c.noCumplen ? `${c.noCumplen} no ${c.noCumplen === 1 ? "cumple" : "cumplen"}` : "", c.sinComprobar ? `${c.sinComprobar} sin comprobar` : "", c.sinProteger ? `${c.sinProteger} sin proteger` : ""].filter(Boolean).join(" · ");
