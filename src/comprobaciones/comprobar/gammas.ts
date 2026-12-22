/**
 * SM-1 y CO-e (`docs/fem3d/comprobaciones.md` §8.53): los coeficientes parciales de los materiales de los
 * pilares en la situación sísmica.
 *
 * γc = 1,3 y γs = 1,0, los de la situación accidental (Código Estructural, Anejo 19, tabla A19.2.1): la
 * NCSE-02 (§3.4) toma la hipótesis sísmica como una situación accidental. En las demás situaciones, los
 * del módulo, 1,5 y 1,15. Sólo los llevan los pilares de hormigón: vigas, losas, muros y zapatas siguen
 * con 1,5 y 1,15 también con el sismo (del lado seguro).
 */
import { GAMMA_C, GAMMA_S } from "../concreta/data/factors.ts";
import { getConcrete, getFyd } from "../concreta/data/materials.ts";

export interface Gammas {
  c: number;
  s: number;
}
export const GAMMAS_SISMO: Gammas = { c: 1.3, s: 1.0 };
export const TEXTO_GAMMAS_SISMO = "γc = 1,3 y γs = 1,0";

/** fcd, fyd y fctd (MPa) con los γ dados; sin ellos, los del módulo, con las mismas cuentas que sus copias. */
export function resistencias(fck: number, fyk: number, g?: Gammas): { fcd: number; fyd: number; fctd: number } {
  const mat = getConcrete(fck);
  return {
    fcd: g ? (mat.fcd * GAMMA_C) / g.c : mat.fcd,
    fyd: g ? (getFyd(fyk) * GAMMA_S) / g.s : getFyd(fyk),
    fctd: (0.7 * mat.fctm) / (g?.c ?? GAMMA_C),
  };
}
