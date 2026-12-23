/**
 * Los cercos de suspensión de una viga peraltada (`docs/fem3d/comprobaciones.md` §8.56): el forjado le
 * llega junto a la cara inferior, así que su carga hay que subirla hasta la superior con armadura
 * vertical, **además** de la del cortante (Código Estructural, Anejo 19, §6.2.1(9)). Es también la
 * armadura de un apoyo indirecto, «para la reacción mutua», de §9.2.5(1), que vale para una losa que no
 * apoya en la parte superior de la viga.
 *
 *   Asw/s ≥ VEd/(z·fyd·cot θ) + ramas·TEd/(2·Ak·fyd·cot θ) + F/fyd
 *
 *  - F, la fuerza por metro que tiene que caber en todas las ramas (`fuerzaCuelgue`): la del lado que
 *    más carga cuelga sólo de las ramas de su mitad, así que cuenta el doble. No se descuenta la parte
 *    que entra por encima de la cara inferior (el canto del forjado).
 *  - El cortante sólo pide cercos si VEd > VRd,c (§6.2.1(3) y (5)) o si la sección se arma a torsión;
 *    si no, los que hay, aunque sean los mínimos, sirven para colgar.
 *  - La torsión, si se arma: lo de una rama exterior, en todas.
 *
 * Código propio: Concreta no lo tiene. Unidades: mm, MPa, kN, kN·m y kN/m.
 */
import { COT_THETA_CORTANTE } from "../concreta/data/factors.ts";
import { getBarArea } from "../concreta/data/rebar.ts";
import { toStatus, type CheckRow } from "../concreta/lib/calculations/types.ts";
import { dec } from "../concreta/lib/units/format.ts";
import { cercoTorsion, type TorsionRC } from "./torsion.ts";

export interface SeccionSuspension {
  /** Canto útil, mm, y cortante que resiste sin cercos, kN: los menores de las dos caras. */
  d: number;
  VRdC: number;
  fyd: number;
  /** Las propiedades a torsión, si se arma a torsión. */
  torsion: TorsionRC | null;
}

export function filaSuspension(e: { fuerza: number; V: number; T: number }, s: SeccionSuspension, c: { diametro: number; separacion: number; ramas: number }): CheckRow {
  // mm²/mm; kN/m = N/mm
  const suspension = e.fuerza / s.fyd;
  const cortante = s.torsion || e.V > s.VRdC ? (e.V * 1000) / (0.9 * s.d * s.fyd * COT_THETA_CORTANTE) : 0;
  const torsion = s.torsion ? c.ramas * cercoTorsion(s.torsion, e.T) : 0;
  const hay = c.separacion > 0 ? (c.ramas * getBarArea(c.diametro)) / c.separacion : 0;
  const pide = suspension + cortante + torsion;
  const u = hay > 0 ? pide / hay : Infinity;
  const mm = (x: number) => dec(1000 * x, 0);
  return {
    id: "suspension",
    description: "Cercos para colgar el forjado, además del cortante",
    value: `${mm(pide)} mm²/m (colgar ${mm(suspension)}${cortante ? ` + cortante ${mm(cortante)}` : ""}${torsion ? ` + torsión ${mm(torsion)}` : ""})`,
    limit: `${mm(hay)} mm²/m`,
    utilization: u,
    status: toStatus(u),
    article: "CE Anejo 19 §6.2.1(9) y §9.2.5",
  };
}
