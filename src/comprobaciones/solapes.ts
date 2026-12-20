/**
 * El solape de las barras en el pie de un pilar: lo usan la propuesta (`armar/pilares.ts`), la
 * comprobación de una estación interior (¿en qué zona de cercos cae?) y el dibujo.
 */
import { DATOS_ARMADO, DIAMETROS, type DatosArmado } from "./armado.ts";
import { getFyd } from "./concreta/data/materials.ts";
import { computeAnchorage, fctmAdherencia } from "./concreta/lib/calculations/rcSlabs.ts";

/** Solape de las barras en el arranque de un tramo: α6·lb,rqd con todas solapadas en la misma sección (CE A19 §8.7.3). */
export const ALFA_SOLAPE = 1.5;

/**
 * El solape de cada diámetro en el pie de un pilar, m: α6·lb,rqd a fyd, con adherencia buena (barras
 * verticales), de `computeAnchorage` del módulo de forjados. Con Ø > 14, la zona densificada del pie
 * llega hasta ahí (§9.5.3(4)).
 */
export function solapesPilar(fck: number, datos?: DatosArmado): Record<number, number> {
  const fyd = getFyd(datos?.fyk ?? DATOS_ARMADO.fyk);
  const fctm = fctmAdherencia(fck);
  const r: Record<number, number> = {};
  for (const o of DIAMETROS) r[o] = (ALFA_SOLAPE * computeAnchorage(o, fctm, fyd, "inf", 300).lb_rqd) / 1000;
  return r;
}
