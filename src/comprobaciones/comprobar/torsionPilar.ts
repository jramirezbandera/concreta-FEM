/**
 * Auditoría 5, R2 (F18, `docs/fem3d/auditoria-5.md` §9): el torsor de un pilar de hormigón, Código
 * Estructural Anejo 19 §6.3, con el cortante y la flexocompresión de la misma demanda. Código propio
 * (Concreta no tiene torsión de pilares), sobre las propiedades de `torsion.ts`.
 *
 * El cortante de las dos direcciones (ΣVEd/VRd abajo) se combina con la interacción cuadrática de la fila
 * `cortante-esviado`, √(Σ(VEd/VRd)²) (CO1-c, desde el 2026-12-21; antes, la suma).
 *
 *  - **Si basta el hormigón** (6.31): TEd/TRd,c + ΣVEd/VRd,c ≤ 1. No hace falta más armadura que la
 *    mínima, y la única fila es ésa. Un pilar lleva en el cálculo toda su rigidez a torsión, así que
 *    aquí no se distingue la torsión de equilibrio de la de compatibilidad (§6.3.1).
 *  - **Si no,** se arma toda (celosía de bielas a cot θ = 2, la del cortante):
 *    - `torsion-biela`: TEd/TRd,máx + ΣVEd/VRd,máx ≤ 1 (6.29);
 *    - `torsion-cercos`: los cercos del cortante más los del torsor, ΣVEd/VRd,s + TEd/TRd,s ≤ 1. Con
 *      torsión armada el hormigón no resta cortante: las dos celosías se suman (§6.3.2(2)). Con un torsor
 *      pequeño (`TORSOR_PEQUENO`), ΣVEd/VRd + TEd/TRd,s, con el VRd del cortante solo: si no, medio kN·m
 *      que pase de (6.31) quitaba de golpe el hormigón a todo el cortante y pedía hasta un 24 % más de
 *      cercos. El torsor se arma igual, entero;
 *    - `torsion-longitudinal`: la armadura longitudinal del torsor (6.28) equivale a una tracción F
 *      repartida por el perímetro, así que la sección resiste la flexocompresión con el axil bajado en F
 *      (la compresión del pilar la descuenta: §6.3.2(3)). Los momentos, los totales de la demanda, con
 *      sus excentricidades. Lo comprueba quien llama, que tiene el módulo de pilares;
 *    - `torsion-separacion` y `torsion-barras` (§9.2.3(3) y (4)): cercos a no más de u/8 ni de la menor
 *      dimensión y barras a no más de 350 mm. Son reglas de la armadura de torsión de las vigas: no se
 *      piden con un torsor pequeño.
 *
 * Con axil de tracción, el torsor de fisuración baja: TRd,c·√(1 − σt/fctd), de la tensión principal. La
 * compresión, que lo sube, no se cuenta.
 *
 * El círculo, con las mismas definiciones de pared delgada: tef = D/4 (no menos que 2·c'), Ak y uk los
 * del círculo medio. El cerco circular trabaja entero a torsión.
 *
 * Unidades: mm, MPa, kN y kN·m.
 */
import { COT_THETA_CORTANTE, GAMMA_C } from "../concreta/data/factors.ts";
import { getConcrete, getFyd } from "../concreta/data/materials.ts";
import { getBarArea } from "../concreta/data/rebar.ts";
import { detailingStatus, makeCheck, toStatus, type CheckRow } from "../concreta/lib/calculations/types.ts";
import { dec } from "../concreta/lib/units/format.ts";
import type { ArmadoPilar } from "../armado.ts";
import type { GeometriaPilar } from "./entradaPilar.ts";
import { SEPARACION_BARRAS_TORSION, torsionRC, traccionTorsion, type TorsionRC } from "./torsion.ts";

/** Torsor (kN·m) por debajo del cual no hay torsión: ruido del cálculo. */
export const TORSOR_NULO = 1e-6;
/** Hasta esta fracción de TRd,c el torsor es pequeño (cabecera). Criterio propio, no de la norma. */
export const TORSOR_PEQUENO = 0.1;

/**
 * Los aprovechamientos a cortante de las dos direcciones de un pilar, combinados: √(Σ u²), la
 * interacción cuadrática (CO1-c, decisión del usuario del 2026-12-21; antes, la suma). La usan la fila
 * `cortante-esviado` y la parte del cortante de las filas del torsor.
 */
export function combinaCortantes(u: readonly number[]): number {
  let s = 0;
  for (const x of u) {
    if (!Number.isFinite(x)) return Infinity;
    s += x * x;
  }
  return Math.sqrt(s);
}

/** El cortante de la demanda en una dirección, con lo que resiste la sección (kN). */
export interface CortantePilar {
  V: number;
  VRdc: number;
  VRds: number;
  VRdMax: number;
  /** El de su comprobación sin torsor: el mayor del hormigón y de los cercos (con su biela). */
  VRd: number;
}

/** Las propiedades a torsión de la sección con ese armado; null si la pared eficaz no cabe. */
export function torsionPilar(geo: GeometriaPilar, a: ArmadoPilar): TorsionRC | null {
  const cPrima = a.recubrimiento + a.cercos.diametro + (a.anillo?.diametro ?? a.esquinas ?? 0) / 2;
  if (geo.sectionType === "rectangular") return torsionRC({ b: geo.b, h: geo.h, fck: geo.fck, fyk: a.fyk, cPrima });
  const D = geo.D!;
  const tef = Math.max(D / 4, 2 * cPrima);
  if (!(tef < D / 2)) return null;
  const mat = getConcrete(geo.fck);
  const Dk = D - tef;
  const Ak = (Math.PI * Dk * Dk) / 4;
  const cotTheta = COT_THETA_CORTANTE;
  const nu = 0.6 * (1 - geo.fck / 250);
  return {
    tef,
    Ak,
    uk: Math.PI * Dk,
    u: Math.PI * D,
    cotTheta,
    fyd: getFyd(a.fyk),
    TRdMax: (2 * nu * mat.fcd * Ak * tef * (cotTheta / (1 + cotTheta * cotTheta))) / 1e6,
    TRdC: (2 * Ak * tef * ((0.7 * mat.fctm) / GAMMA_C)) / 1e6,
  };
}

/** Mayor separación entre ejes de barras a lo largo del perímetro, mm. */
function separacionBarras(geo: GeometriaPilar, a: ArmadoPilar): number {
  if (geo.sectionType === "circular") {
    const o = a.anillo?.diametro ?? 0;
    const n = a.anillo?.n ?? 0;
    return n > 0 ? (Math.PI * (geo.D! - 2 * (a.recubrimiento + a.cercos.diametro) - o)) / n : Infinity;
  }
  const eje = a.recubrimiento + a.cercos.diametro + (a.esquinas ?? 0) / 2;
  return Math.max((geo.b - 2 * eje) / ((a.caraB?.n ?? 0) + 1), (geo.h - 2 * eje) / ((a.caraH?.n ?? 0) + 1));
}

export interface TorsorPilar {
  filas: CheckRow[];
  /** La tracción longitudinal del torsor, kN, si hay que armarlo: el axil que se le quita a la sección. */
  traccion: number;
}

/**
 * Las filas del torsor `T` con el cortante de la misma demanda y el axil `N` (N > 0 tracciona), sin la
 * longitudinal; null si la pared eficaz no cabe en la sección (queda pendiente).
 */
export function filasTorsorPilar(geo: GeometriaPilar, a: ArmadoPilar, T: number, N: number, cortantes: readonly CortantePilar[]): TorsorPilar | null {
  const t = torsionPilar(geo, a);
  if (!t) return null;
  const TEd = Math.abs(T);
  // El cortante de las dos direcciones, con la misma interacción que la fila `cortante-esviado` (CO1-c)
  const suma = (de: (c: CortantePilar) => number) => combinaCortantes(cortantes.filter((c) => c.V > 1e-6).map((c) => (de(c) > 0 ? c.V / de(c) : Infinity)));
  const Ac = geo.sectionType === "circular" ? (Math.PI * geo.D! * geo.D!) / 4 : geo.b * geo.h;
  const fctd = (0.7 * getConcrete(geo.fck).fctm) / GAMMA_C;
  const TRdC = t.TRdC * Math.sqrt(Math.max(0, 1 - Math.max(0, (N * 1000) / Ac) / fctd));
  const c = (TRdC > 0 ? TEd / TRdC : Infinity) + suma((x) => x.VRdc);
  const filas: CheckRow[] = [
    {
      id: "torsion-hormigon",
      description: "Torsión sin más armadura que la mínima: TEd/TRd,c + VEd/VRd,c",
      value: `TEd = ${dec(TEd, 1)} kN·m; ${Number.isFinite(c) ? dec(c, 2) : "—"}`,
      limit: c <= 1 ? "≤ 1: basta el hormigón" : "> 1: se arma",
      // La mayor de las demandas es la que se enseña (`esPeor`, en `pilares.ts`)
      valueNum: c,
      utilization: 0,
      status: "neutral",
      neutral: true,
      article: "CE Anejo 19 §6.3.2(5)",
    },
  ];
  if (c <= 1) return { filas, traccion: 0 };
  const fila = (id: string, description: string, u: number, article: string) =>
    filas.push({ id, description, value: Number.isFinite(u) ? dec(u, 3) : "—", limit: "≤ 1,0", utilization: u, status: toStatus(u), article });
  fila("torsion-biela", "Torsión con cortante: TEd/TRd,máx + VEd/VRd,máx ≤ 1", TEd / t.TRdMax + suma((x) => x.VRdMax), "CE Anejo 19 §6.3.2(4)");
  const TRdS = a.cercos.separacion > 0 ? (2 * t.Ak * (getBarArea(a.cercos.diametro) / a.cercos.separacion) * t.fyd * t.cotTheta) / 1e6 : 0;
  const pequeno = TEd <= TORSOR_PEQUENO * t.TRdC;
  fila("torsion-cercos", `Cercos a cortante y torsión: VEd/${pequeno ? "VRd" : "VRd,s"} + TEd/TRd,s ≤ 1`, (TRdS > 0 ? TEd / TRdS : Infinity) + suma((x) => (pequeno ? x.VRd : x.VRds)), "CE Anejo 19 §6.3.2(2)");
  if (!pequeno) {
    const s = a.cercos.separacion;
    const sMax = Math.min(t.u / 8, geo.b, geo.h);
    filas.push({ ...makeCheck("torsion-separacion", "Separación de los cercos de torsión", s, sMax, `s = ${dec(s, 0)} mm`, `s,max = ${dec(sMax, 0)} mm`, "CE Anejo 19 §9.2.3(3)"), status: detailingStatus(s / sMax) });
    const e = separacionBarras(geo, a);
    filas.push({
      ...makeCheck("torsion-barras", "Separación de las barras longitudinales en el perímetro", e, SEPARACION_BARRAS_TORSION, `${dec(e, 0)} mm`, `${SEPARACION_BARRAS_TORSION} mm`, "CE Anejo 19 §9.2.3(4)"),
      status: detailingStatus(e / SEPARACION_BARRAS_TORSION),
    });
  }
  return { filas, traccion: traccionTorsion(t, TEd) / 1000 };
}
