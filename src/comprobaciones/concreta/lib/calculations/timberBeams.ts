// Timber Beam calculations — EN 1995-1-1 (EC5) + EN 1995-1-2 (fire)
// Spanish National Annex: UNE-EN 1995-1-1:2016/NA
// All dimensions in mm, forces in N/kN/kNm as noted.
//
// Checks:
//   ELU: Bending (§6.1.6), Shear (§6.1.7), LTB (§6.3.3)
//   ELS: CTE DB-SE 4.3.3 — integridad (activa, L/500-300 según tabiquería),
//        confort (sobrecarga inst., L/350), apariencia (final, L/300); en
//        ménsula, con luz 2L (4.3.3.1(4))
//   Fuego: Sección reducida (§4.2.2, EN 1995-1-2)

import { type TimberBeamInputs } from '../../data/defaults.ts';
import { WARN_UTIL } from './types.ts';
import type { Quantity } from '../units/types.ts';
import {
  getTimberGrade,
  getKmod,
  getKdef,
  getGammaM,
  getBetaN,
  getKh,
  type LoadDurationClass,
  type ServiceClass,
} from '../../data/timberGrades.ts';
// Los esfuerzos y la flecha ya NO salen de los coeficientes cerrados de
// BEAM_CASES (calibrados solo para UDL): con una carga puntual no se pueden
// superponer máximos. beamResponse resuelve el vano de verdad y reproduce esos
// mismos coeficientes cuando no hay puntual — ver beamResponse.test.ts.
import { beamResponse, beamDeflection, type PointLoad, type SupportKind } from './beamResponse.ts';
import { dec } from '../units/format.ts';

// γG, γQ ULS
const γG = 1.35;
const γQ = 1.50;
// ψ2 — quasi-permanent combination factor for ELS final. CTE DB SE
// tabla 4.2: residential = A, office = B, parking = E, roof = G (cubierta sólo
// de mantenimiento; una transitable va con el ψ del uso desde el que se accede).
const PSI2_TABLE: Record<string, number> = {
  residential: 0.30,
  office:      0.30,
  parking:     0.60,
  roof:        0.00,
  custom:      0.30, // placeholder — overridden by psi2Custom
};

// ψ1 — valor frecuente, el de la variable PRINCIPAL en incendio (DB SI 6 §5-3
// remite al DB SE 4.2.2: G + Ad + ψ1,1·Qk,1 + Σψ2,i·Qk,i). CTE DB SE tabla 4.2.
const PSI1_TABLE: Record<string, number> = {
  residential: 0.50,
  office:      0.50,
  parking:     0.70,
  roof:        0.00,
  custom:      0.50, // placeholder — overridden by psi1Custom
};

/** ψ1 a medida por defecto (el de las categorías A y B, pareja del ψ2 0,30). */
export const PSI1_CUSTOM_DEFAULT = 0.5;

/**
 * `loadType: 'storage'` (almacén, ψ₂ = 0,80 del EN 1990) salió del catálogo el
 * 2026-10-03: el CTE no tiene categoría de almacén y remite a un valor propio
 * (DB SE-AE art. 3.1-2). Una obra o un enlace de antes se lee como lo que era,
 * un ψ₂ elegido a mano: 'custom' con 0,80, el mismo resultado que daba.
 */
export function migrarUsoAlmacen<T extends Pick<TimberBeamInputs, 'loadType' | 'psi2Custom'>>(inp: T): T {
  // ψ1 = 0,9 del almacén en el EN 1990 tabla A1.1, pareja del ψ2 = 0,8.
  return inp.loadType === 'storage' ? { ...inp, loadType: 'custom', psi2Custom: 0.8, psi1Custom: 0.9 } : inp;
}

/**
 * ψ₂ EFECTIVO, resolviendo el escape de `loadType: 'custom'` hacia `psi2Custom`.
 * Exportado porque es la magnitud que hay que vigilar en el guardarraíl del
 * asistente: ni el enum ni `psi2Custom` por separado dicen la verdad (ver
 * ai/modules/timberBeams.ts, fuga 2). Gobierna la flecha final/activa (u_fin,
 * u_active) y la combinación de incendio.
 */
export function psi2ForLoadType(inp: Pick<TimberBeamInputs, 'loadType' | 'psi2Custom'>): number {
  const u = migrarUsoAlmacen(inp);
  return u.loadType === 'custom' ? u.psi2Custom : (PSI2_TABLE[u.loadType] ?? 0.30);
}

/**
 * ψ₁ EFECTIVO, el de la sobrecarga en la combinación de incendio. En 'custom'
 * sale de `psi1Custom` y nunca baja del ψ₂ (el valor frecuente no es menor que
 * el casi permanente): una obra de antes de este campo, con un ψ₂ a medida de
 * 0,8, no se queda con el 0,5 por defecto.
 */
export function psi1ForLoadType(
  inp: Pick<TimberBeamInputs, 'loadType' | 'psi2Custom'> & { psi1Custom?: number },
): number {
  const u = migrarUsoAlmacen(inp);
  if (u.loadType !== 'custom') return PSI1_TABLE[u.loadType] ?? PSI1_CUSTOM_DEFAULT;
  const v = Number.isFinite(u.psi1Custom) ? u.psi1Custom! : PSI1_CUSTOM_DEFAULT;
  return Math.max(v, u.psi2Custom);
}

export type CheckStatus = 'ok' | 'warn' | 'fail';

/**
 * Una fila de comprobación. Mismo contrato que el `CheckRow` compartido (ver
 * `lib/calculations/types.ts`) más el grupo de este módulo, así que la ruta
 * numérica es la buena:
 *
 * - `valueNum` + `valueQty` guardan el valor EN SI y la magnitud, y quien la
 *   pinta la convierte al sistema activo (`checkValueStr(check, system)`).
 * - `value`/`limit` son el texto ya montado, para lo que no es una magnitud
 *   —una esbeltez, una flecha en mm, un cociente—.
 *
 * Escribir la unidad a mano en `value` no sólo deja la fila en el SI: le da al
 * asistente de IA el texto del usuario en lugar de un número.
 */
export interface TimberCheckRow {
  id: string;
  description: string;
  /** Valor en SI; con `valueQty`, se convierte al pintar. */
  valueNum?: number;
  valueQty?: Quantity;
  /** Límite en SI; con `limitQty`, se convierte al pintar. */
  limitNum?: number;
  limitQty?: Quantity;
  /** Texto ya montado, para lo que no es una magnitud del catálogo. */
  value?: string;
  limit?: string;
  utilization: number;
  status: CheckStatus;
  article: string;
  group: 'elu' | 'els' | 'fire';
  neutral?: boolean;
  tag?: string;
}

/**
 * Reacción en un apoyo. Es un valor INFORMATIVO, no una comprobación: no lleva
 * id de check, no entra en `checks[]` y no puede alterar el veredicto.
 * `R_d`/`M_d` son de la combinación ELU que gobierna; el desglose característico
 * `Gk`/`Qk` es lo que hay que llevarse al pilar o a la zapata, que aplican SUS
 * propias combinaciones.
 */
export interface TimberSupportReaction {
  id: 'left' | 'right';
  label: string;
  kind: SupportKind;
  R_d: number;   // kN — reacción vertical de cálculo (hacia arriba)
  M_d: number;   // kNm — momento de empotramiento de cálculo (0 si articulado)
  R_Gk: number;  // kN — característica permanente
  M_Gk: number;  // kNm
  R_Qk: number;  // kN — característica variable
  M_Qk: number;  // kNm
}

export interface TimberBeamResult {
  valid: boolean;
  error?: string;
  // Material
  kmod: number;
  kdef: number;
  gammaM: number;
  psi2: number;
  /** ψ1 de la sobrecarga en incendio (DB SI 6 §5, DB SE 4.2.2). */
  psi1: number;
  kh: number;       // size factor (EC5 §3.2/§3.3)
  kcr: number;      // shear crack factor (EC5 §6.1.7(2)) — always 0.67
  ksys: number;     // system strength factor (EC5 §6.6) — 1.10 or 1.0
  // Derived design strengths
  fm_d: number;     // N/mm²  (without kh — reference)
  fm_d_kh: number;  // N/mm²  (with kh — governs bending check)
  fv_d: number;     // N/mm²
  // ELU forces
  MEd: number;      // kNm
  VEd: number;      // kN
  xM: number;       // m — sección de MEd (desde el extremo izquierdo)
  /** Reacciones en los apoyos — 1 entrada en ménsula, 2 en el resto. */
  reactions: TimberSupportReaction[];
  // ELU checks
  sigma_m: number;  // N/mm²
  tau_d: number;    // N/mm²
  // LTB
  sigma_m_crit: number;
  lambda_rel_m: number;
  kcrit: number;
  /** mm — longitud eficaz de vuelco (Tabla 6.1 con la carga en la cara comprimida). */
  Lef: number;
  // ELS deflections (mm) — CTE DB-SE 4.3.3
  u_inst: number;        // instantánea total G+Q (informativa)
  u_inst_G: number;      // instantánea de la permanente (máx.)
  u_inst_Q: number;      // instantánea de la variable (máx.) — la de confort
  u_fin: number;         // final total (apariencia, comb. característica)
  u_active: number;      // ACTIVA = u_G·kdef + u_Q·(1+ψ2·kdef) (integridad)
  u_confort: number;     // instantánea de la sobrecarga (confort)
  u_inst_lim: number;
  u_fin_lim: number;
  u_active_lim: number;
  u_confort_lim: number;
  /**
   * Luz con la que se toman los límites de flecha: L, o 2L en ménsula. El DB SE
   * 4.3.3.1(4) los aplica «entre dos puntos cualesquiera de la planta, tomando
   * como luz el doble de la distancia entre ellos»: en un voladizo, el apoyo y
   * la punta están a L.
   */
  luzLimites: 'L' | '2L';
  // ELU combination bookkeeping
  permGoverns: boolean;  // la combinación solo-permanente gobierna (EC5 §3.1.3(2))
  // Fire
  fireActive: boolean;
  t_fire: number;           // min
  betaN: number;            // mm/min
  dchar: number;            // mm
  def: number;              // mm effective
  b_ef: number;             // mm residual width
  h_ef: number;             // mm residual height
  MEd_fi: number;           // kNm fire combination
  VEd_fi: number;           // kN
  sigma_m_fi: number;       // N/mm²
  tau_fi: number;           // N/mm²
  kfi: number;              // 1.25 aserrada / 1.15 glulam (EN 1995-1-2 §2.3)
  kcrit_fi: number;         // LTB en fuego (1.0 si arriostrada o sin vuelco posible)
  /** El vuelco en incendio se comprueba (false: sin fuego, o tablero que arriostra
   *  declarado en biapoyada). */
  fireLtbChecked: boolean;
  fm_k_fi: number;          // N/mm² = kfi·fm_k (γM,fi = 1.0)
  fv_k_fi: number;          // N/mm² = kfi·fv_k
  // Results
  checks: TimberCheckRow[];
}

/** Rigideces a flexión y a cortante de la sección bruta (N·mm² y N): E y G en kN/mm², b y h en mm. */
function rigidez(E0_mean: number, G_mean: number, b: number, h: number): { EI: number; GA: number } {
  return { EI: E0_mean * 1000 * (b * h ** 3) / 12, GA: G_mean * 1000 * b * h };
}

/**
 * Cargas de una combinación ELU (kN/m y kN): la de G+Q del usuario o la sólo
 * permanente (EC5 §3.1.3(2)). Una sola definición para el cálculo y para las
 * leyes que se dibujan.
 */
function cargasElu(inp: TimberBeamInputs, soloPermanente: boolean): { w: number; P: number } {
  return soloPermanente
    ? { w: γG * inp.gk, P: γG * inp.P_G }
    : { w: γG * inp.gk + γQ * inp.qk, P: γG * inp.P_G + γQ * inp.P_Q };
}

function toStatus(util: number): CheckStatus {
  // Un aprovechamiento negativo no existe: demanda y capacidad son magnitudes.
  // Sale de un dato con el signo cambiado (un cortante o un momento negativo
  // guardado o llegado por enlace) y, sin esto, «−549 %» caía en «cumple».
  // NaN también incumple (ninguna comparación lo deja pasar).
  if (!(util >= 0)) return 'fail';
  if (util < WARN_UTIL) return 'ok';
  if (util < 1.0) return 'warn';
  return 'fail';
}

function mkCheck(
  id: string,
  description: string,
  demand: number,
  capacity: number,
  valueStr: string,
  limitStr: string,
  article: string,
  group: TimberCheckRow['group'],
): TimberCheckRow {
  const util = capacity > 0 ? demand / capacity : Infinity;
  return { id, description, value: valueStr, limit: limitStr, utilization: util, status: toStatus(util), article, group };
}

/**
 * Lo mismo, pero por la ruta numérica: la demanda y la capacidad SON el valor y
 * el límite que se enseñan, así que no hay que volver a escribirlos con su
 * unidad. Para todo lo que sea una magnitud del catálogo.
 */
function mkCheckQ(
  id: string,
  description: string,
  demand: number,
  capacity: number,
  qty: Quantity,
  article: string,
  group: TimberCheckRow['group'],
): TimberCheckRow {
  const util = capacity > 0 ? demand / capacity : Infinity;
  return {
    id, description,
    valueNum: demand, valueQty: qty,
    limitNum: capacity, limitQty: qty,
    utilization: util, status: toStatus(util), article, group,
  };
}

function mkNeutral(
  id: string,
  description: string,
  tag: string,
  article: string,
  group: TimberCheckRow['group'],
): TimberCheckRow {
  return { id, description, value: '', limit: '', utilization: 0, status: 'ok', article, group, neutral: true, tag };
}

function invalidResult(error: string): TimberBeamResult {
  return {
    valid: false, error,
    kmod: 0, kdef: 0, gammaM: 0, psi2: 0, psi1: 0, kh: 1.0, kcr: 0.67, ksys: 1.0,
    fm_d: 0, fm_d_kh: 0, fv_d: 0,
    MEd: 0, VEd: 0, xM: 0, reactions: [], sigma_m: 0, tau_d: 0,
    sigma_m_crit: 0, lambda_rel_m: 0, kcrit: 0, Lef: 0,
    u_inst: 0, u_inst_G: 0, u_inst_Q: 0, u_fin: 0, u_active: 0, u_confort: 0,
    u_inst_lim: 0, u_fin_lim: 0, u_active_lim: 0, u_confort_lim: 0, luzLimites: 'L',
    permGoverns: false,
    fireActive: false, t_fire: 0, betaN: 0, dchar: 0, def: 0,
    b_ef: 0, h_ef: 0, MEd_fi: 0, VEd_fi: 0,
    sigma_m_fi: 0, tau_fi: 0, kfi: 0, kcrit_fi: 1, fireLtbChecked: false, fm_k_fi: 0, fv_k_fi: 0,
    checks: [],
  };
}

export function calcTimberBeam(inp: TimberBeamInputs): TimberBeamResult {
  const grade = getTimberGrade(inp.gradeId);
  if (!grade) return invalidResult('Clase resistente no encontrada');
  if (inp.b <= 0 || inp.h <= 0) return invalidResult('Dimensiones inválidas');
  if (inp.L <= 0) return invalidResult('Luz inválida');
  if (inp.gk < 0 || inp.qk < 0) return invalidResult('Cargas negativas no permitidas');
  if (inp.P_G < 0 || inp.P_Q < 0) return invalidResult('Cargas negativas no permitidas');

  const { b, h, L } = inp;
  const bc = inp.beamType;

  // ── Carga puntual ─────────────────────────────────────────────────────────
  // P_G = P_Q = 0 ⇒ no hay carga puntual (una puntual nula no produce efecto:
  // el centinela es la física, no una bandera aparte).
  const hasPoint = inp.P_G + inp.P_Q > 0;
  if (hasPoint && (inp.aP < 0 || inp.aP > L)) {
    return invalidResult('La carga puntual cae fuera del vano');
  }
  /** Cargas puntuales en la convención de esfuerzos (kN, m). */
  const pt = (P: number): PointLoad[] => (P > 0 ? [{ P, a: inp.aP }] : []);
  /** Cargas puntuales en la convención de flechas (N, mm). */
  const ptMm = (P: number): PointLoad[] => (P > 0 ? [{ P: P * 1000, a: inp.aP * 1000 }] : []);

  // Sección APAISADA (b ≥ h): tabla, tablero, dintel plano o refuerzo adosado
  // bajo un forjado existente. Es una geometría legítima —no se rechaza—: toda
  // la formulación de abajo (W = bh²/6, I = bh³/12, Av = kcr·bh, kh sobre el
  // canto de flexión h) vale igual. Lo único que cambia es el VUELCO LATERAL:
  // §6.3.3 se deduce para h > b y con b ≥ h la rigidez lateral iguala o supera
  // a la del plano de flexión, así que el vuelco es imposible → kcrit = 1.
  const noLtb = b >= h;
  const flatSection = b > h;

  // ── Material parameters ────────────────────────────────────────────────────
  const kmod_user = getKmod(inp.loadDuration as LoadDurationClass, inp.serviceClass as ServiceClass);
  const kdef   = getKdef(grade.type, inp.serviceClass as ServiceClass);
  const gammaM = getGammaM(grade.type);
  const psi2   = psi2ForLoadType(inp);
  const psi1   = psi1ForLoadType(inp);

  // ── Section properties ────────────────────────────────────────────────────
  const A = b * h;                    // mm²
  const W = b * h * h / 6;           // mm³

  const L_m = L;                     // m (already)

  // ── kcr — crack factor for shear area (EC5 §6.1.7(2)) ────────────────────
  // Av_ef = kcr × b × h (rectangular section).
  // kcr = 0.67 for solid timber and glulam (EN 1995-1-1 §6.1.7(2)).
  // Without this the shear capacity is 1/0.67 ≈ 1.5× overestimated — unsafe.
  const kcr   = 0.67;
  const A_ef  = kcr * A;   // mm² — effective shear area

  // ── kh — size factor (EC5 §3.2(3) sawn, ρk ≤ 700 / §3.3(3) glulam) ───────
  // Centralizado en timberGrades.getKh: la condición de densidad del §3.2(3)
  // se había perdido en las tres copias del cálculo.
  const kh = getKh(grade, h);

  // ── ksys — system strength factor (EC5 §6.6) ─────────────────────────────
  // Applies when ≥ 4 parallel members share load via a distributing element
  // (floor/roof decking). ksys = 1.10. Only bending & axial — NOT shear, ELS, fire.
  const ksys = inp.isSystem ? 1.10 : 1.0;

  // ── ELU — LTB (EC5 §6.3.3) — rectangular section ─────────────────────────
  // Lef per EC5 Tabla 6.1 CON la corrección de carga en el borde COMPRIMIDO
  // (+2h, el caso físico habitual de carga sobre el cordón superior): ss/ff/fp
  // UDL → 0.9·L + 2h; ménsula UDL → 0.5·L + 2h. Antes se usaba 1.0·L sin +2h
  // (no conservador para L < 20h) y 2.0·L en ménsula sin respaldo en la tabla
  // (fix auditoría #112).
  // Los factores tabulados dependen del TIPO de carga: con carga concentrada la
  // Tabla 6.1 da 0.8 tanto en biapoyada («fuerza concentrada en el centro del
  // vano») como en ménsula («fuerza concentrada en el extremo libre»). Para
  // ss/fp/ff mantener 0.9 es conservador, pero en MÉNSULA quedarse en 0.5 con
  // una carga puntual sería NO conservador ⇒ sube a 0.8.
  const lefFactor = bc === 'cantilever' ? (hasPoint ? 0.8 : 0.5) : 0.9;
  const Lef = lefFactor * L_m * 1000 + 2 * h;   // mm

  // Critical bending stress (rectangular section, major axis bending):
  // σm,crit = 0.78 × b² × E0,05 / (h × Lef)
  const E0_05_Nmm2 = grade.E0_05 * 1000;   // kN/mm² → N/mm²
  const sigma_m_crit = 0.78 * b * b * E0_05_Nmm2 / (h * Lef);

  // Relative slenderness for bending
  const lambda_rel_m = Math.sqrt(grade.fm_k / sigma_m_crit);

  let kcrit: number;
  if (noLtb || lambda_rel_m <= 0.75) {
    kcrit = 1.0;
  } else if (lambda_rel_m <= 1.40) {
    kcrit = 1.56 - 0.75 * lambda_rel_m;
  } else {
    kcrit = 1.0 / (lambda_rel_m * lambda_rel_m);
  }

  // ── ELU — combinaciones (EC5 §3.1.3(2), fix auditoría #113) ───────────────
  // Cada combinación se verifica con el kmod de su acción más corta. Además
  // de la combinación G+Q del usuario hay que comprobar la SOLO-PERMANENTE
  // (1.35·gk con kmod permanente): gobierna cuando qk < ~0.3·gk.
  //
  // La regla vieja comparaba w/kmod, apoyada en que la demanda es proporcional
  // a w. Con una carga puntual hay DOS magnitudes independientes y esa
  // proporcionalidad se rompe, así que la comparación se hace donde siempre
  // vale: sobre la UTILIZACIÓN. Como fm,d y fv,d son ∝ kmod, con P = 0 esta
  // regla se reduce EXACTAMENTE a la anterior.
  const kmod_perm = getKmod('permanent', inp.serviceClass as ServiceClass);
  const cargas = (perm: boolean) => cargasElu(inp, perm);
  const Cm = kcrit * ksys * kh * grade.fm_k / gammaM;   // fm_d_eff = kmod · Cm
  const Cv = grade.fv_k / gammaM;                        // fv_d     = kmod · Cv

  const evalCombo = (w: number, P: number, km: number) => {
    const resp = beamResponse(bc, L_m, w, pt(P));
    const sm = resp.MEd * 1e6 / W;              // N/mm²
    const td = 1.5 * resp.VEd * 1e3 / A_ef;     // N/mm²
    const util = Math.max(
      Cm > 0 ? sm / (km * Cm) : Infinity,
      Cv > 0 ? td / (km * Cv) : Infinity,
    );
    return { resp, util };
  };

  const comboMain = evalCombo(cargas(false).w, cargas(false).P, kmod_user);
  const comboPerm = evalCombo(cargas(true).w, cargas(true).P, kmod_perm);

  const permGoverns = comboPerm.util > comboMain.util;
  const respElu = permGoverns ? comboPerm.resp : comboMain.resp;
  const kmod    = permGoverns ? kmod_perm : kmod_user;

  const MEd = respElu.MEd;   // kNm
  const VEd = respElu.VEd;   // kN
  const xM  = respElu.xM;    // m

  const fm_d     = kmod * grade.fm_k / gammaM;        // N/mm²  (without kh — kept for reference)
  const fv_d     = kmod * grade.fv_k / gammaM;        // N/mm²
  const fm_d_kh  = kmod * kh * grade.fm_k / gammaM;   // N/mm² — with size factor
  const fm_d_sys = ksys * fm_d_kh;                    // N/mm² — with ksys
  const fm_d_eff = kcrit * fm_d_sys;   // effective bending strength after LTB (kh + ksys + kcrit)

  // ── ELU — Flexión (EC5 §6.1.6) ───────────────────────────────────────────
  const sigma_m = MEd * 1e6 / W;   // N/mm²  (MEd kNm → Nmm)

  // ── ELU — Cortante (EC5 §6.1.7) ──────────────────────────────────────────
  // τd = 1.5 × VEd / A_ef ≤ fv,d
  const tau_d = 1.5 * VEd * 1e3 / A_ef;   // N/mm²

  // ── Reacciones en apoyos ─────────────────────────────────────────────────
  // De cálculo (combinación que gobierna) + desglose característico G/Q, que es
  // lo que hay que llevarse al pilar o a la zapata: esos módulos aplican SUS
  // propias combinaciones y no pueden partir de un valor ya mayorado.
  const respGk = beamResponse(bc, L_m, inp.gk, pt(inp.P_G));
  const respQk = beamResponse(bc, L_m, inp.qk, pt(inp.P_Q));
  const reactions: TimberSupportReaction[] = respElu.reactions.map((r, i) => ({
    id: r.id, label: r.label, kind: r.kind,
    R_d: r.R,  M_d: r.M,
    R_Gk: respGk.reactions[i].R, M_Gk: respGk.reactions[i].M,
    R_Qk: respQk.reactions[i].R, M_Qk: respQk.reactions[i].M,
  }));

  // ── ELS — Flechas (CTE DB-SE 4.3.3 — fixes auditoría #109, #110, #114) ───
  // Flexión + cortante por trabajos virtuales (beamResponse.ts). Con κ=1.2 el
  // término de cortante vale un 6-10% en madera (E/G ≈ 16), no es despreciable
  // (#114). Se evalúan por separado el grupo G y el grupo Q y se SUMAN sus
  // máximos: es lo que hacía el código anterior y es conservador si los dos
  // máximos caen en secciones distintas.
  const L_mm  = L_m * 1000;             // mm
  const { EI, GA } = rigidez(grade.E0_mean, grade.G_mean, b, h);

  // w en N/mm ≡ kN/m numéricamente; P en N; a en mm ⇒ flecha en mm
  const u_inst_G2 = beamDeflection(bc, L_mm, inp.gk, ptMm(inp.P_G), EI, GA).max;
  const u_inst_Q  = beamDeflection(bc, L_mm, inp.qk, ptMm(inp.P_Q), EI, GA).max;
  const u_inst    = u_inst_G2 + u_inst_Q;

  // Final total (combinación característica con fluencia EC5 §2.2.3)
  const u_fin_G = u_inst_G2 * (1 + kdef);
  const u_fin_Q = u_inst_Q  * (1 + psi2 * kdef);
  const u_fin   = u_fin_G + u_fin_Q;

  // INTEGRIDAD — flecha ACTIVA: la producida después de construir los
  // elementos frágiles = u_fin − u_inst,G = u_G·kdef + u_Q·(1+ψ2·kdef).
  // Antes se omitía la fluencia diferida de G (u_G·kdef — hasta el 83% del
  // valor con kdef=2.0), fix auditoría #109.
  const u_active = u_inst_G2 * kdef + u_inst_Q * (1 + psi2 * kdef);

  // CONFORT — sobrecarga característica, solo flecha instantánea
  const u_confort = u_inst_Q;

  // Límites CTE DB-SE 4.3.3 (fix #110 — antes límites mezclados citando un
  // «NA España» inexistente): integridad según tabiquería (L/500 frágiles,
  // L/400 ordinarios, L/300 sin tabiques); confort L/350; apariencia L/300
  // (el check de apariencia usa u_fin de la combinación característica,
  // ligeramente conservador frente a la casi permanente del CTE).
  // En MÉNSULA la luz de los límites es 2L (DB SE 4.3.3.1(4): «entre dos
  // puntos cualesquiera de la planta, tomando como luz el doble de la
  // distancia entre ellos»; la flecha de la punta se mide respecto del
  // empotramiento, a L). Hasta el 2026-09-26 se tomaba L: el doble de estricto.
  const integDenom = inp.partitionType === 'fragile' ? 500
                   : inp.partitionType === 'none'    ? 300
                   : 400;
  const luzLimites: 'L' | '2L' = bc === 'cantilever' ? '2L' : 'L';
  const Lref_mm = luzLimites === '2L' ? 2 * L_mm : L_mm;
  const u_active_lim  = Lref_mm / integDenom;
  const u_confort_lim = Lref_mm / 350;
  const u_fin_lim     = Lref_mm / 300;
  const u_inst_lim    = Lref_mm / 300;   // informativo (no es check CTE)

  // ── FIRE — EN 1995-1-2 (sección reducida) ────────────────────────────────
  const fireActive = inp.fireResistance !== 'R0';
  const t_fire = fireActive ? parseInt(inp.fireResistance.slice(1), 10) : 0;
  const betaN  = getBetaN(grade);
  const d0     = 7;   // mm — zero-strength layer (EN 1995-1-2 §3.4.3(4))
  const dchar  = betaN * t_fire;                // mm — char depth
  const def    = fireActive ? dchar + d0 : 0;  // mm — effective penetration

  // Residual section
  const b_ef = fireActive ? Math.max(b - 2 * def, 0) : b;
  const h_ef = fireActive
    ? (inp.exposedFaces === 4 ? Math.max(h - 2 * def, 0) : Math.max(h - def, 0))
    : h;

  const A_fi = b_ef * h_ef;
  const W_fi = b_ef * h_ef * h_ef / 6;

  // Combinación de incendio: situación extraordinaria del DB SE 4.2.2, a la
  // que remite el DB SI 6 §5-3. La sobrecarga es la variable principal y va
  // con su valor FRECUENTE, ψ1·Qk; coeficientes parciales a 1,0. Antes iba con
  // ψ2 (EN 1995-1-2 §4.1 con la recomendación del EN 1990): entre un 9 % y un
  // 25 % menos de demanda en fuego.
  const w_fi = inp.gk + psi1 * inp.qk;          // kN/m
  const P_fi = inp.P_G + psi1 * inp.P_Q;        // kN
  const respFi = fireActive ? beamResponse(bc, L_m, w_fi, pt(P_fi)) : null;
  const MEd_fi = respFi ? respFi.MEd : 0;
  const VEd_fi = respFi ? respFi.VEd : 0;

  // Fire design strengths: fd,fi = kfi·fk (percentil 20%) con kmod,fi = 1.0 y
  // γM,fi = 1.0 — EN 1995-1-2 §2.3/Tabla 2.1: kfi = 1.25 aserrada / 1.15
  // glulam. Antes se usaba fk directamente (−13/−20% de capacidad sin
  // documentar), fix auditoría #117.
  const kfi = grade.type === 'glulam' ? 1.15 : 1.25;
  const fm_k_fi = kfi * grade.fm_k;
  const fv_k_fi = kfi * grade.fv_k;

  const A_fi_ef    = kcr * A_fi;   // effective shear area in fire section
  const sigma_m_fi = (fireActive && W_fi > 0)     ? MEd_fi * 1e6 / W_fi : 0;
  const tau_fi     = (fireActive && A_fi_ef > 0)  ? 1.5 * VEd_fi * 1e3 / A_fi_ef : 0;

  // LTB en situación de incendio (fix auditoría #111): la sección residual es
  // muy esbelta (R60 con defaults: 40×345, h/b≈8.6) y §6.3.3 aplica con la
  // geometría residual. Hasta el 2026-12-20, con 3 caras expuestas se suponía
  // que el tablero arriostraba el borde comprimido y no se comprobaba; pero que
  // la cara superior no se queme no dice que el tablero y sus fijaciones sigan
  // arriostrando durante la R exigida (auditoría 2026-12, hallazgo 05). Ahora
  // se exime sólo si el usuario lo declara, y sólo en biapoyada: en ménsula y
  // con empotramientos el borde comprimido es el inferior junto al apoyo, y un
  // tablero encima no lo sujeta.
  // Con sección residual apaisada (h_ef ≤ b_ef) tampoco hay vuelco: kcrit,fi = 1.
  const fireLtbBraced = inp.exposedFaces !== 4 && inp.fireTopBraced === true && bc === 'ss';
  const fireLtbChecked = fireActive && !fireLtbBraced;
  let kcrit_fi = 1.0;
  if (fireLtbChecked && b_ef > 0 && h_ef > b_ef) {
    const sigma_m_crit_fi = 0.78 * b_ef * b_ef * E0_05_Nmm2 / (h_ef * Lef);
    const lambda_rel_fi = Math.sqrt(fm_k_fi / sigma_m_crit_fi);
    kcrit_fi = lambda_rel_fi <= 0.75 ? 1.0
             : lambda_rel_fi <= 1.40 ? 1.56 - 0.75 * lambda_rel_fi
             : 1.0 / (lambda_rel_fi * lambda_rel_fi);
  }

  // ── Build check rows ───────────────────────────────────────────────────────
  const checks: TimberCheckRow[] = [];

  // — ELU header —
  checks.push(mkNeutral('elu-header', 'ELU — Estado Límite Último', 'EC5 §6', 'EN 1995-1-1 §6', 'elu'));

  // Sección apaisada: no es un error, pero conviene que sea EXPLÍCITO en pantalla
  // y en el PDF — quien lea el listado tiene que ver que el canto de flexión es
  // el menor de los dos y que por eso desaparece el vuelco lateral.
  if (flatSection) {
    checks.push(mkNeutral(
      'flat-section',
      `Sección apaisada: b = ${b} mm > h = ${h} mm. La flexión se comprueba con el canto h `
      + '(tabla, dintel plano o refuerzo adosado) y el vuelco lateral no aplica (kcrit = 1,00)',
      'APAISADA',
      'EN 1995-1-1 §6.1.6 — Flexión respecto al eje de canto h; §6.3.3 sin vuelco (b ≥ h)',
      'elu',
    ));
  }

  // Carga puntual: el dato tiene que ser EXPLÍCITO en pantalla y en el PDF —
  // quien lea el listado debe ver dónde está y con qué valor de cálculo.
  if (hasPoint) {
    const P_d = γG * inp.P_G + γQ * inp.P_Q;
    checks.push(mkNeutral(
      'point-load',
      `Carga puntual Pd = ${dec(P_d, 2)} kN (Gk ${dec(inp.P_G, 2)} + Qk ${dec(inp.P_Q, 2)}) `
      + `en a = ${dec(inp.aP, 2)} m del extremo izquierdo. MEd en x = ${dec(xM, 2)} m`,
      'PUNTUAL',
      'EN 1995-1-1 §6.1.6/§6.1.7 — esfuerzos por superposición de la repartida y la puntual',
      'elu',
    ));
  }

  // Combinación que gobierna (fix #113)
  if (permGoverns) {
    checks.push(mkNeutral(
      'elu-perm-combo',
      `Gobierna la combinación solo-permanente: 1.35·gk${hasPoint ? ' y 1.35·P_G' : ''} `
      + `con kmod=${dec(kmod, 2)} (EC5 §3.1.3(2))`,
      'G SOLO',
      'EN 1995-1-1 §3.1.3(2)',
      'elu',
    ));
  }

  // Bending (uses fm_d_sys = ksys × kmod×kh×fm_k/γM)
  const khLabel   = kh   > 1.0 ? `·kh=${dec(kh, 3)}`   : '';
  const ksysLabel = ksys > 1.0 ? `·ksys=${dec(ksys, 2)}` : '';
  checks.push(mkCheckQ(
    'bending',
    `Flexión σm,d ≤ kmod${khLabel}${ksysLabel}·fm,k/γM (§6.1.6)`,
    sigma_m, fm_d_sys, 'stress',
    'EN 1995-1-1 §6.1.6 — Resistencia a flexión (con factor de tamaño kh y sistema ksys)',
    'elu',
  ));

  // Shear
  checks.push(mkCheckQ(
    'shear',
    'Cortante τd ≤ fv,d — Av=kcr·b·h (§6.1.7)',
    tau_d, fv_d, 'stress',
    'EN 1995-1-1 §6.1.7(2) — Cortante (kcr=0.67, área efectiva)',
    'elu',
  ));

  // LTB
  const ltbUtil = fm_d_eff > 0 ? sigma_m / fm_d_eff : Infinity;
  const kcritLabel = noLtb
    ? 'kcrit=1.0 (sección con b ≥ h: sin vuelco lateral posible)'
    : lambda_rel_m <= 0.75
      ? `kcrit=1.0 (λrel,m=${dec(lambda_rel_m, 2)} ≤ 0.75)`
      : `kcrit=${dec(kcrit, 3)} (λrel,m=${dec(lambda_rel_m, 2)})`;
  checks.push({
    id: 'ltb',
    description: `Pandeo lateral σm,d ≤ kcrit·fm,d (§6.3.3) — ${kcritLabel}`,
    valueNum: sigma_m, valueQty: 'stress',
    limitNum: fm_d_eff, limitQty: 'stress',
    utilization: ltbUtil,
    status: toStatus(ltbUtil),
    article: 'EN 1995-1-1 §6.3.3 — Pandeo lateral (vuelco lateral)',
    group: 'elu',
  });

  // — ELS header — límites del CTE DB-SE 4.3.3 (fix #110: España no tiene
  // Anejo Nacional publicado a EC5; las flechas van por DB-SE)
  checks.push(mkNeutral('els-header', 'ELS — Estado Límite de Servicio', 'CTE DB-SE 4.3.3', 'CTE DB-SE 4.3.3 + EC5 §7.2 (fluencia)', 'els'));

  const notaMensula = luzLimites === '2L' ? '; ménsula: luz 2L (4.3.3.1(4))' : '';
  const partLabel = inp.partitionType === 'fragile' ? 'tabiques frágiles'
                  : inp.partitionType === 'none'    ? 'sin tabiques'
                  : 'tabiques ordinarios';
  checks.push(mkCheck(
    'defl-active',
    `Integridad — flecha activa (u_G·kdef + u_Q·(1+ψ2·kdef)) ≤ ${luzLimites}/${integDenom} (${partLabel})`,
    u_active, u_active_lim,
    `${dec(u_active, 1)} mm`,
    `${dec(u_active_lim, 1)} mm  (${luzLimites}/${integDenom})`,
    `CTE DB-SE 4.3.3.1.a — integridad de elementos constructivos${notaMensula}`,
    'els',
  ));

  checks.push(mkCheck(
    'defl-confort',
    `Confort — sobrecarga instantánea u_Q ≤ ${luzLimites}/350`,
    u_confort, u_confort_lim,
    `${dec(u_confort, 1)} mm`,
    `${dec(u_confort_lim, 1)} mm  (${luzLimites}/350)`,
    `CTE DB-SE 4.3.3.1.b — confort de usuarios${notaMensula}`,
    'els',
  ));

  checks.push(mkCheck(
    'defl-fin',
    `Apariencia — flecha final u_fin ≤ ${luzLimites}/300`,
    u_fin, u_fin_lim,
    `${dec(u_fin, 1)} mm`,
    `${dec(u_fin_lim, 1)} mm  (${luzLimites}/300)`,
    `CTE DB-SE 4.3.3.1.c — apariencia (comb. característica con fluencia, lado seguro)${notaMensula}`,
    'els',
  ));

  // — FIRE checks —
  if (fireActive) {
    checks.push(mkNeutral(
      'fire-header',
      `Incendio ${inp.fireResistance} — Sección reducida, con G + ψ1·Q (ψ1 = ${dec(psi1, 2)})`,
      `def=${dec(def, 1)} mm`,
      'EN 1995-1-2 §4.2.2',
      'fire',
    ));

    if (W_fi > 0) {
      checks.push(mkCheckQ(
        'fire-bending',
        `Incendio — Flexión σm,fi ≤ kfi·fm,k (kfi=${dec(kfi, 2)})`,
        sigma_m_fi, fm_k_fi, 'stress',
        'EN 1995-1-2 §4.2.2 + §2.3 — Flexión en incendio (f20 = kfi·fk, γM,fi=1.0)',
        'fire',
      ));

      checks.push(mkCheckQ(
        'fire-shear',
        `Incendio — Cortante τfi ≤ kfi·fv,k`,
        tau_fi, fv_k_fi, 'stress',
        'EN 1995-1-2 §4.2.2 + §2.3 — Cortante en incendio (γM,fi=1.0)',
        'fire',
      ));

      // LTB en fuego — salvo tablero que arriostra declarado en biapoyada; la
      // sección residual es muy esbelta (fix auditoría #111, hallazgo 05 de 2026-12)
      if (fireLtbChecked) {
        const fm_fi_eff = kcrit_fi * fm_k_fi;
        const porQue = inp.exposedFaces === 4
          ? '4 caras, sin arriostrar'
          : inp.fireTopBraced && bc !== 'ss'
            ? 'el tablero no sujeta el borde inferior, comprimido junto al empotramiento'
            : '3 caras, sin arriostramiento acreditado en incendio';
        checks.push(mkCheckQ(
          'fire-ltb',
          `Incendio — Pandeo lateral σm,fi ≤ kcrit,fi·kfi·fm,k (kcrit,fi=${dec(kcrit_fi, 2)}, sección residual ${dec(b_ef, 0)}×${dec(h_ef, 0)} mm)`,
          sigma_m_fi, fm_fi_eff, 'stress',
          `EN 1995-1-2 §4.2.2 + EN 1995-1-1 §6.3.3 — LTB de la sección residual (${porQue})`,
          'fire',
        ));
      } else {
        checks.push(mkNeutral(
          'fire-ltb-braced',
          'Incendio — Pandeo lateral: no aplica, el tablero arriostra el borde comprimido durante el incendio (declarado; justificar sus fijaciones para la R exigida)',
          'DECLARADO',
          'EN 1995-1-1 §6.3.3 / DB SI Anejo E',
          'fire',
        ));
      }
    } else {
      // Sin sección residual no hay resistencia: es un INCUMPLE con estado,
      // no una fila informativa. Antes iba con mkNeutral y la pantalla, el PDF
      // y la IA (que descartan las neutras al formar el veredicto) daban
      // CUMPLE con la vigueta entera carbonizada. Igual que timberColumns.
      checks.push({
        id: 'fire-section-lost',
        description: 'Sección residual agotada — sección insuficiente para el tiempo de exposición',
        value: '—',
        limit: '—',
        utilization: Infinity,
        status: 'fail',
        article: 'DB SI Anejo E.2.1 / EN 1995-1-2 §4.2.2',
        group: 'fire',
      });
    }
  }

  // Límites declarados del módulo (fix auditoría #115/#116): visibles en UI
  // y PDF para que el gap de alcance no sea silencioso.
  // Con carga puntual cerca de un apoyo, §6.1.7(3) permitiría no contar su
  // aportación al cortante. No se aplica: mantenerlo es conservador, pero el
  // margen tiene que estar declarado, no escondido.
  // OJO con la ménsula: su extremo derecho es LIBRE, no un apoyo. Medir
  // min(aP, L−aP) diría "pegada al apoyo" justo con la carga en la punta, que
  // es el caso opuesto. La distancia se mide a los apoyos que existen.
  const distToSupport = bc === 'cantilever' ? inp.aP : Math.min(inp.aP, L - inp.aP);
  const nearSupport = hasPoint && distToSupport * 1000 < h;
  checks.push(mkNeutral(
    'scope-note',
    'No incluido: compresión perpendicular en apoyos (EC5 §6.1.5) ni vibración de forjados (§7.3) — verificar aparte si aplican'
    + (nearSupport
      ? '. La carga puntual está a menos de h del apoyo: §6.1.7(3) permitiría descontar su aportación al cortante, aquí se cuenta entera (lado seguro)'
      : ''),
    'LÍMITES',
    `EN 1995-1-1 §6.1.5 / §7.3${nearSupport ? ' / §6.1.7(3)' : ''}`,
    'els',
  ));

  return {
    valid: true,
    kmod, kdef, gammaM, psi2, psi1, kh, kcr, ksys,
    fm_d, fm_d_kh, fv_d,
    MEd, VEd, xM, reactions,
    sigma_m, tau_d,
    sigma_m_crit, lambda_rel_m, kcrit, Lef,
    u_inst, u_inst_G: u_inst_G2, u_inst_Q, u_fin, u_active, u_confort,
    u_inst_lim, u_fin_lim, u_active_lim, u_confort_lim, luzLimites,
    permGoverns,
    fireActive, t_fire, betaN, dchar, def,
    b_ef, h_ef,
    MEd_fi, VEd_fi,
    sigma_m_fi, tau_fi,
    kfi, kcrit_fi, fireLtbChecked, fm_k_fi, fv_k_fi,
    checks,
  };
}

// ── Leyes para el dibujo ──────────────────────────────────────────────────────

/**
 * Las leyes del vano tal y como las usa `calcTimberBeam`, para DIBUJARLAS: los
 * esfuerzos de la combinación que gobierna y las flechas instantáneas de G y
 * de Q con las mismas rigideces. El lienzo no rehace ninguna cuenta: si algún
 * día el motor cambia de combinación o de rigidez, cambia aquí también (y el
 * test del lienzo comprueba que los máximos de estas curvas son los de la
 * tabla).
 */
export interface LeyesVigaMadera {
  /** Carga repartida y puntual de la combinación ELU que gobierna (kN/m, kN). */
  wEd: number;
  PEd: number;
  /** Flector (positivo el que tracciona la cara inferior) y cortante de esa combinación; x en m. */
  M: (x: number) => number;
  V: (x: number) => number;
  /** Cortante justo a la DERECHA de x (en una puntual, `V` da el de la izquierda). */
  Vd: (x: number) => number;
  /** Flecha instantánea de G y de Q, mm y positiva hacia abajo; x en m. */
  flechaG: (x: number) => number;
  flechaQ: (x: number) => number;
}

export function leyesDeLaViga(inp: TimberBeamInputs, r: TimberBeamResult): LeyesVigaMadera | null {
  const grade = getTimberGrade(inp.gradeId);
  if (!r.valid || !grade) return null;
  const { w, P } = cargasElu(inp, r.permGoverns);
  const hayP = inp.P_G + inp.P_Q > 0;
  const resp = beamResponse(inp.beamType, inp.L, w, hayP && P > 0 ? [{ P, a: inp.aP }] : []);
  const { EI, GA } = rigidez(grade.E0_mean, grade.G_mean, inp.b, inp.h);
  const Lmm = inp.L * 1000;
  const ptMm = (Pk: number): PointLoad[] => (Pk > 0 ? [{ P: Pk * 1000, a: inp.aP * 1000 }] : []);
  const dG = beamDeflection(inp.beamType, Lmm, inp.gk, ptMm(inp.P_G), EI, GA);
  const dQ = beamDeflection(inp.beamType, Lmm, inp.qk, ptMm(inp.P_Q), EI, GA);
  const eps = 1e-9 * Math.max(inp.L, 1);
  return {
    wEd: w,
    PEd: P,
    M: resp.M,
    V: resp.V,
    Vd: (x) => resp.V(Math.min(x + eps, inp.L)),
    flechaG: (x) => dG.at(x * 1000),
    flechaQ: (x) => dQ.at(x * 1000),
  };
}
