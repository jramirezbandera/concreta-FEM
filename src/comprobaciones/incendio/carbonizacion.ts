/**
 * Fase IN: cuánta madera se quema (CTE DB SI, anejo E, método de la sección reducida).
 *
 * La profundidad eficaz es def = dchar,n + k0·d0 (E.2.1), con d0 = 7 mm. Sin protección, dchar,n = βn·t.
 * Con ella (E.2.3.2), la madera no empieza a quemarse hasta tch; desde que la protección se cae (tf) se
 * quema al doble hasta que lo quemado llega a 25 mm o a lo que se habría quemado sin protección, y luego
 * al ritmo normal. Con una placa de yeso F que aguanta más allá de tch, entre los dos tiempos se quema a
 * k2·βn, con k2 = 1 − 0,018·hp.
 *
 * Unidades: mm y minutos. Puro: sin IO.
 */
import type { Proteccion } from "./datos.ts";

export const D0 = 7;
const CARBON_RAPIDO = 25;

/** Lo que una protección retrasa la carbonización. `ensayo` no se calcula. */
export interface Retraso {
  /** Inicio de la carbonización y fallo de la protección, min. */
  tch: number;
  tf: number;
  k2: number;
}

/** tch y tf de una protección (E.2.3.2.2 y E.2.3.2.3); null si no se calculan (un ensayo). */
export function retrasoDe(p: Proteccion): Retraso | null {
  if (p.tipo === "yeso") {
    const tch = Math.max(0, 2.8 * p.espesor - (p.juntasAbiertas ? 23 : 14));
    // El fallo de una F es el del fabricante; sin él, y en las A y las H, el de tch
    const tf = p.clase === "F" && p.fallo !== undefined ? Math.max(tch, p.fallo) : tch;
    return { tch, tf, k2: Math.max(0, 1 - 0.018 * p.espesor) };
  }
  if (p.tipo === "tablero") {
    const rho = p.densidad ?? 450;
    const beta0 = (p.clase === "contrachapado" ? 1 : 0.9) * Math.sqrt(450 / rho) * Math.max(Math.sqrt(20 / p.espesor), 1);
    const tch = p.espesor / beta0;
    return { tch, tf: tch, k2: 1 };
  }
  return null;
}

/** La profundidad carbonizada nominal en t minutos con βn (mm/min), sin protección o con ella. */
export function carbonizado(betaN: number, t: number, r?: Retraso | null): number {
  if (!r) return betaN * t;
  if (t <= r.tch) return 0;
  if (t <= r.tf) return r.k2 * betaN * (t - r.tch);
  const d1 = r.k2 * betaN * (r.tf - r.tch);
  // Al doble desde el fallo, hasta 25 mm o hasta alcanzar a la superficie sin proteger
  const rapido = d1 + 2 * betaN * (t - r.tf);
  const sin = betaN * t;
  if (rapido <= Math.min(CARBON_RAPIDO, sin)) return rapido;
  const ta = Math.min(r.tf + Math.max(0, CARBON_RAPIDO - d1) / (2 * betaN), Math.max(r.tf, 2 * r.tf - d1 / betaN));
  const da = d1 + 2 * betaN * (ta - r.tf);
  return Math.min(sin, da + betaN * (t - ta));
}

/** k0 (E.2.1): crece hasta 1 en 20 minutos o, si la protección retrasa más el inicio, en tch. */
export const k0 = (t: number, r?: Retraso | null): number => Math.min(1, t / Math.max(20, r && r.tch > 20 ? r.tch : 20));

/** La profundidad eficaz de carbonización en t minutos, mm. */
export const profundidadEficaz = (betaN: number, t: number, r?: Retraso | null): number => carbonizado(betaN, t, r) + k0(t, r) * D0;
