// Timber Column calculations — EN 1995-1-1 (EC5) + EN 1995-1-2 (fire)
// Spanish National Annex: UNE-EN 1995-1-1:2016/NA
// All dimensions in mm, forces in kN/kNm as noted.
//
// User provides design values (already factored): Nd, Vd, Md.
// Moment acts on one axis only (strong or weak), from wind loading.
//
// Checks:
//   ELU: Shear (§6.1.7), Buckling+Bending interaction (§6.3.3 eq 6.23 + 6.24)
//   Fuego: Reduced section (EN 1995-1-2 §4.2.2), checks on residual section

import { type TimberColumnInputs } from '../../data/defaults.ts';
import { WARN_UTIL } from './types.ts';
import type { Quantity } from '../units/types.ts';
import { dec } from '../units/format.ts';
import {
  getTimberGrade,
  getKmod,
  getGammaM,
  getBetaN,
  getKh,
  type LoadDurationClass,
  type ServiceClass,
} from '../../data/timberGrades.ts';

export type CheckStatus = 'ok' | 'warn' | 'fail';

/**
 * Una fila de comprobación; mismo contrato que el `CheckRow` compartido (ver
 * `lib/calculations/types.ts`) más el grupo de este módulo. La ruta buena es la
 * numérica: `valueNum` + `valueQty` guardan el valor EN SI y su magnitud, y
 * quien la pinta la convierte al sistema activo. `value`/`limit` quedan para lo
 * que no es una magnitud del catálogo (un cociente, una esbeltez).
 */
export interface TimberColumnCheckRow {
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
  group: 'elu' | 'fire';
  neutral?: boolean;
  tag?: string;
}

export interface TimberColumnResult {
  valid: boolean;
  error?: string;
  // Material
  kmod: number;
  gammaM: number;
  // Design strengths (N/mm²)
  fc0_d: number;
  fm_d: number;
  fv_d: number;
  // Section geometry
  A: number;        // mm²
  iy: number;       // mm — radius of gyration strong axis
  iz: number;       // mm — radius of gyration weak axis
  // Material
  kh: number;        // size factor (EC5 §3.2/§3.3)
  // Buckling
  betaC: number;
  Lef: number;       // mm — strong axis (display)
  Lef_y: number;     // mm — strong axis
  Lef_z: number;     // mm — weak axis
  lambda_y: number;
  lambda_z: number;
  lambda_rel_y: number;
  lambda_rel_z: number;
  kc_y: number;
  kc_z: number;
  // Stresses (N/mm²)
  sigma_c: number;  // axial compression
  sigma_m: number;  // bending (on selected axis)
  tau_d: number;    // shear
  // Utilizations for individual checks
  util_623: number;
  util_624: number;
  util_635: number;  // vuelco lateral + compresión (solo M eje fuerte)
  kcrit_m: number;   // factor de vuelco del pilar (ec. 6.35)
  kfi: number;       // 1.25 aserrada / 1.15 glulam (fuego)
  // Los términos de las ecuaciones tal como se suman (el lienzo los dibuja uno
  // a uno): util_623 = term_c_y + term_m_y + km·term_m_z, util_624 =
  // term_c_z + km·term_m_y + term_m_z, util_635 = term_crit + term_c_z.
  km: number;        // 0,7 — sección rectangular (EC5 §6.1.6(2))
  Wy: number;        // mm³ — módulo resistente, eje fuerte
  Wz: number;        // mm³ — módulo resistente, eje débil
  term_c_y: number;  // σc,0,d / (kc,y·fc,0,d)
  term_c_z: number;  // σc,0,d / (kc,z·fc,0,d)
  term_m_y: number;  // σm,y,d / fm,d
  term_m_z: number;  // σm,z,d / fm,d
  term_crit: number; // (σm,y,d / (kcrit·fm,d))² — 0 si no hay 6.35
  // Fire
  fireActive: boolean;
  t_fire: number;
  betaN: number;
  dchar: number;
  def: number;
  b_ef: number;
  h_ef: number;
  kc_y_fi: number;
  kc_z_fi: number;
  sigma_c_fi: number;
  sigma_m_fi: number;
  tau_fi: number;
  // Incendio, lo que ya se calculaba y se usa en las filas de fuego
  fc0_d_fi: number;       // N/mm² — kfi·fc,0,k (γM,fi = 1)
  fm_d_fi: number;        // N/mm² — kfi·fm,k
  fv_d_fi: number;        // N/mm² — kfi·fv,k
  Nd_fi: number;          // kN — ηfi·Nd
  Md_fi: number;          // kNm — ηfi·Md
  e_fi: number;           // mm — excentricidad de la residual con 3 caras (def/2)
  sigma_m_ecc_fi: number; // N/mm² — flexión en y que el axil hace con e_fi
  term_c_y_fi: number;
  term_c_z_fi: number;
  term_m_y_fi: number;    // incluye la excentricidad
  term_m_z_fi: number;
  // 6.35 en incendio: vuelco de la sección eficaz con la flexión en y (la de
  // Md,fi y la de la excentricidad) — 0 / 1 si no hay flexión en y
  kcrit_fi: number;
  term_crit_fi: number;   // (σm,y,fi / (kcrit,fi·fm,fi))²
  util_635_fi: number;
  // Checks
  checks: TimberColumnCheckRow[];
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

/**
 * Una fila de comprobación por la ruta numérica: la demanda y la capacidad SON el valor y el
 * límite que se enseñan, así que no hay que volver a escribirlos con su unidad.
 */
function mkCheckQ(
  id: string,
  description: string,
  demand: number,
  capacity: number,
  qty: Quantity,
  article: string,
  group: TimberColumnCheckRow['group'],
): TimberColumnCheckRow {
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
  group: TimberColumnCheckRow['group'],
): TimberColumnCheckRow {
  return { id, description, value: '', limit: '', utilization: 0, status: 'ok', article, group, neutral: true, tag };
}

function invalidResult(error: string): TimberColumnResult {
  return {
    valid: false, error,
    kmod: 0, gammaM: 0, kh: 1, fc0_d: 0, fm_d: 0, fv_d: 0,
    A: 0, iy: 0, iz: 0,
    betaC: 0, Lef: 0, Lef_y: 0, Lef_z: 0,
    lambda_y: 0, lambda_z: 0, lambda_rel_y: 0, lambda_rel_z: 0,
    kc_y: 0, kc_z: 0,
    sigma_c: 0, sigma_m: 0, tau_d: 0,
    util_623: 0, util_624: 0, util_635: 0, kcrit_m: 1, kfi: 0,
    km: 0.7, Wy: 0, Wz: 0, term_c_y: 0, term_c_z: 0, term_m_y: 0, term_m_z: 0, term_crit: 0,
    fireActive: false, t_fire: 0, betaN: 0, dchar: 0, def: 0,
    b_ef: 0, h_ef: 0, kc_y_fi: 0, kc_z_fi: 0,
    sigma_c_fi: 0, sigma_m_fi: 0, tau_fi: 0,
    fc0_d_fi: 0, fm_d_fi: 0, fv_d_fi: 0, Nd_fi: 0, Md_fi: 0, e_fi: 0, sigma_m_ecc_fi: 0,
    term_c_y_fi: 0, term_c_z_fi: 0, term_m_y_fi: 0, term_m_z_fi: 0,
    kcrit_fi: 1, term_crit_fi: 0, util_635_fi: 0,
    checks: [],
  };
}

// Compute kc buckling reduction factor from λrel and βc (EC5 §6.3.2).
// Exported: timberFrameMember.ts (FEM 2D) reuses the exact same reduction.
export function calcKc(lambda_rel: number, betaC: number): number {
  if (lambda_rel <= 0.3) return 1.0;
  const k = 0.5 * (1 + betaC * (lambda_rel - 0.3) + lambda_rel * lambda_rel);
  return 1 / (k + Math.sqrt(k * k - lambda_rel * lambda_rel));
}

// Compute relative slenderness for column buckling (EC5 §6.3.2).
// Exported: timberFrameMember.ts (FEM 2D) reuses it.
export function calcLambdaRel(lambda: number, fc0_k: number, E0_05_Nmm2: number): number {
  return (lambda / Math.PI) * Math.sqrt(fc0_k / E0_05_Nmm2);
}

// Compute residual section after fire (same as beams, EN 1995-1-2 §4.2.2)
// For columns: 4 faces → both b and h reduced on two sides each
//              3 faces → b reduced both sides, h reduced one side (one face protected)
function calcResidualSection(b: number, h: number, def: number, faces: number) {
  const b_ef = Math.max(b - 2 * def, 0);
  const h_ef = faces === 4
    ? Math.max(h - 2 * def, 0)
    : Math.max(h - def, 0);
  return { b_ef, h_ef };
}

export function calcTimberColumn(inp: TimberColumnInputs): TimberColumnResult {
  const grade = getTimberGrade(inp.gradeId);
  if (!grade) return invalidResult('Clase resistente no encontrada');
  if (inp.b <= 0 || inp.h <= 0) return invalidResult('Dimensiones inválidas');
  if (inp.L <= 0) return invalidResult('Longitud inválida');
  if (inp.Nd < 0) return invalidResult('El axil Nd debe ser ≥ 0');
  if (inp.Vd < 0) return invalidResult('El cortante Vd debe ser ≥ 0');
  if (inp.Md < 0) return invalidResult('El momento Md debe ser ≥ 0');
  if (inp.beta_y <= 0 || inp.beta_z <= 0) return invalidResult('Factor β inválido');
  // El eje fuerte (y) es el de h: con b > h el módulo llamaría «fuerte» al
  // débil (selector, etiquetas, 6.35, la cara que el muro protege). El pilar
  // se entra con h ≥ b, girándolo si hace falta.
  if (inp.b > inp.h) {
    return invalidResult(
      `El canto h tiene que ser ≥ el ancho b (ahora b = ${inp.b} mm y h = ${inp.h} mm): h es la dimensión del eje fuerte y. `
      + 'Gira la sección: intercambia b y h, y con ellos βy y βz, y el eje del momento.',
    );
  }

  const { b, h } = inp;
  const Nd = inp.Nd;  // kN
  const Vd = inp.Vd;  // kN
  const Md = inp.Md;  // kNm

  // ── Material parameters ────────────────────────────────────────────────────
  const kmod   = getKmod(inp.loadDuration as LoadDurationClass, inp.serviceClass as ServiceClass);
  const gammaM = getGammaM(grade.type);
  const betaC  = grade.type === 'glulam' ? 0.1 : 0.2;

  const fc0_d = kmod * grade.fc0_k / gammaM;  // N/mm²
  const fv_d  = kmod * grade.fv_k  / gammaM;  // N/mm²

  // kh — size factor (EC5 §3.2 sawn / §3.3 glulam)
  // Relevant dimension for kh is the section depth in the direction of bending.
  // For columns with single-axis moment: use h (strong axis) or b (weak axis).
  // For stability/compression only (no bending), kh does not apply to fc0.
  const bendingDim = inp.momentAxis === 'strong' ? inp.h : inp.b;  // mm
  const kh = getKh(grade, bendingDim);   // §3.2(3): sin bonificación si ρk > 700

  const fm_d  = kmod * kh * grade.fm_k / gammaM;  // N/mm² — with size factor

  const E0_05_Nmm2 = grade.E0_05 * 1000;  // kN/mm² → N/mm²

  // ── Section properties ─────────────────────────────────────────────────────
  const A  = b * h;              // mm²
  // Radii of gyration: iy for strong axis (bending in h-direction), iz for weak axis (bending in b-direction)
  const iy = h / Math.sqrt(12);  // mm — strong axis (Iy = b·h³/12)
  const iz = b / Math.sqrt(12);  // mm — weak axis  (Iz = h·b³/12)
  // Section moduli
  const Wy = b * h * h / 6;     // mm³ — strong axis (moment about y-y)
  const Wz = h * b * b / 6;     // mm³ — weak axis   (moment about z-z)
  const W  = inp.momentAxis === 'strong' ? Wy : Wz;

  // ── Effective lengths (independent per axis) ──────────────────────────────
  const Lef_y = inp.beta_y * inp.L * 1000;  // mm — strong axis (y-y)
  const Lef_z = inp.beta_z * inp.L * 1000;  // mm — weak axis  (z-z)
  const Lef = Lef_y;  // kept for SVG/PDF display (strong axis governs in most cases)

  // ── Slenderness ───────────────────────────────────────────────────────────
  const lambda_y = Lef_y / iy;
  const lambda_z = Lef_z / iz;
  const lambda_rel_y = calcLambdaRel(lambda_y, grade.fc0_k, E0_05_Nmm2);
  const lambda_rel_z = calcLambdaRel(lambda_z, grade.fc0_k, E0_05_Nmm2);
  const kc_y = calcKc(lambda_rel_y, betaC);
  const kc_z = calcKc(lambda_rel_z, betaC);

  // ── Stresses ──────────────────────────────────────────────────────────────
  const sigma_c = Nd * 1e3 / A;           // N/mm² (kN → N)
  const sigma_m = Md > 0 ? Md * 1e6 / W : 0;  // N/mm² (kNm → Nmm)

  const kcr  = 0.67;  // shear area factor EC5 §6.1.7(2)
  const A_ef = kcr * A;
  const tau_d = Vd > 0 ? 1.5 * Vd * 1e3 / A_ef : 0;  // N/mm²

  // ── km — redistribution factor for rectangular sections (EC5 §6.3.3) ──────
  const km = 0.7;

  // ── EC5 §6.3.3 interaction equations ──────────────────────────────────────
  // Stress components on each axis
  const sigma_m_y = inp.momentAxis === 'strong' ? sigma_m : 0;
  const sigma_m_z = inp.momentAxis === 'weak'   ? sigma_m : 0;

  // EC5 §6.3.2(3) — columns with buckling + combined bending. Compression
  // term is LINEAR (not squared). The squared form belongs to §6.2.4
  // eqs (6.19)/(6.20) for members WITHOUT buckling risk, using fc0,d
  // directly (no kc). Previous implementation mixed the two — it kept the
  // squared form AND inserted kc — which systematically under-reports
  // utilization for slender columns.
  //
  // Eq (6.23): σc,0,d/(kc,y·fc,0,d) + σm,y,d/fm,y,d + km·σm,z,d/fm,z,d ≤ 1
  // Eq (6.24): σc,0,d/(kc,z·fc,0,d) + km·σm,y,d/fm,y,d + σm,z,d/fm,z,d ≤ 1
  const term_c_y = fc0_d > 0 && kc_y > 0 ? sigma_c / (kc_y * fc0_d) : 0;
  const term_c_z = fc0_d > 0 && kc_z > 0 ? sigma_c / (kc_z * fc0_d) : 0;
  const term_m_y = fm_d > 0 ? sigma_m_y / fm_d : 0;
  const term_m_z = fm_d > 0 ? sigma_m_z / fm_d : 0;
  const util_623 = term_c_y + term_m_y + km * term_m_z;
  const util_624 = term_c_z + km * term_m_y + term_m_z;

  // ── EC5 §6.3.3(4) ec. (6.35) — vuelco lateral + compresión (fix #120) ─────
  // Para flexión sobre el eje FUERTE con compresión: (σm/(kcrit·fm))² +
  // σc/(kc,z·fc0) ≤ 1. Gobierna con h≫b (pilares de viento) y también con
  // kcrit=1 cuando σm/fm > km. Longitud de vuelco = Lef_z (arriostramientos
  // laterales del eje débil; momento ~constante → sin corrección +2h).
  const calcKcrit = (sigma_crit: number): number => {
    const lr = Math.sqrt(grade.fm_k / sigma_crit);
    return lr <= 0.75 ? 1.0 : lr <= 1.40 ? 1.56 - 0.75 * lr : 1.0 / (lr * lr);
  };
  let kcrit_m = 1.0;
  let util_635 = 0;
  let term_crit = 0;
  if (inp.momentAxis === 'strong' && Md > 0) {
    const sigma_m_crit = 0.78 * b * b * E0_05_Nmm2 / (h * Math.max(Lef_z, 1));
    kcrit_m = calcKcrit(sigma_m_crit);
    const m_ratio = fm_d > 0 ? sigma_m_y / (kcrit_m * fm_d) : 0;
    term_crit = m_ratio * m_ratio;
    util_635 = term_crit + term_c_z;
  }

  // ── FIRE — EN 1995-1-2 ────────────────────────────────────────────────────
  const fireActive = inp.fireResistance !== 'R0';
  const t_fire = fireActive ? parseInt(inp.fireResistance.slice(1), 10) : 0;
  const betaN  = getBetaN(grade);
  const d0     = 7;  // mm — zero-strength layer
  const dchar  = betaN * t_fire;
  const def    = fireActive ? dchar + d0 : 0;

  const { b_ef, h_ef } = fireActive
    ? calcResidualSection(b, h, def, inp.exposedFaces)
    : { b_ef: b, h_ef: h };

  // Fire design strengths: fd,fi = kfi·fk (percentil 20%, EN 1995-1-2 §2.3:
  // kfi = 1.25 aserrada / 1.15 glulam) con kmod,fi = γM,fi = 1.0 — fix #122,
  // consistente con timberBeams #117. λrel,fi NO cambia: f20 = kfi·fk y
  // E20 = kfi·E0,05 → el cociente cancela el kfi.
  const kfi = grade.type === 'glulam' ? 1.15 : 1.25;
  const fc0_d_fi = kfi * grade.fc0_k;
  const fm_d_fi  = kfi * grade.fm_k;
  const fv_d_fi  = kfi * grade.fv_k;

  // Residual section properties
  const A_fi  = b_ef * h_ef;
  const iy_fi = h_ef / Math.sqrt(12);
  const iz_fi = b_ef / Math.sqrt(12);
  const Wy_fi = b_ef * h_ef * h_ef / 6;
  const Wz_fi = h_ef * b_ef * b_ef / 6;
  const W_fi  = inp.momentAxis === 'strong' ? Wy_fi : Wz_fi;

  // Buckling on residual section (independent Lef per axis)
  const lambda_y_fi = iy_fi > 0 ? Lef_y / iy_fi : Infinity;
  const lambda_z_fi = iz_fi > 0 ? Lef_z / iz_fi : Infinity;
  const lambda_rel_y_fi = calcLambdaRel(lambda_y_fi, grade.fc0_k, E0_05_Nmm2);
  const lambda_rel_z_fi = calcLambdaRel(lambda_z_fi, grade.fc0_k, E0_05_Nmm2);
  const kc_y_fi = calcKc(lambda_rel_y_fi, betaC);
  const kc_z_fi = calcKc(lambda_rel_z_fi, betaC);

  // Fire combination load (Nd_fi = etaFi × Nd)
  const etaFi = fireActive ? Math.max(0, Math.min(1, inp.etaFi)) : 0;
  const Nd_fi = etaFi * Nd;
  const Vd_fi = etaFi * Vd;
  const Md_fi = etaFi * Md;

  const sigma_c_fi = A_fi > 0 ? Nd_fi * 1e3 / A_fi : 0;
  const sigma_m_fi = W_fi > 0 && Md_fi > 0 ? Md_fi * 1e6 / W_fi : 0;
  const A_ef_fi    = kcr * A_fi;
  const tau_fi     = A_ef_fi > 0 && Vd_fi > 0 ? 1.5 * Vd_fi * 1e3 / A_ef_fi : 0;

  // Excentricidad de la sección residual ASIMÉTRICA (fix auditoría #119):
  // con 3 caras expuestas h se reduce por un solo lado y el centroide
  // residual se desplaza def/2 respecto al eje original del pilar — el axil
  // genera un momento adicional ΔM = Nd,fi·def/2 sobre el eje fuerte que
  // antes se omitía (FAIL ocultos demostrados en la auditoría).
  const e_fi = (fireActive && inp.exposedFaces === 3) ? def / 2 : 0;
  const sigma_m_ecc_fi = (Wy_fi > 0 && Nd_fi > 0) ? Nd_fi * 1e3 * e_fi / Wy_fi : 0;

  const sigma_m_y_fi = (inp.momentAxis === 'strong' ? sigma_m_fi : 0) + sigma_m_ecc_fi;
  const sigma_m_z_fi = inp.momentAxis === 'weak'   ? sigma_m_fi : 0;

  const term_c_y_fi  = fc0_d_fi > 0 && kc_y_fi > 0 ? sigma_c_fi / (kc_y_fi * fc0_d_fi) : 0;
  const term_c_z_fi  = fc0_d_fi > 0 && kc_z_fi > 0 ? sigma_c_fi / (kc_z_fi * fc0_d_fi) : 0;
  const term_m_y_fi  = fm_d_fi > 0 ? sigma_m_y_fi / fm_d_fi : 0;
  const term_m_z_fi  = fm_d_fi > 0 ? sigma_m_z_fi / fm_d_fi : 0;
  // Fire combo — same linear EC5 §6.3.2(3) interaction on residual section.
  const util_623_fi  = term_c_y_fi + term_m_y_fi + km * term_m_z_fi;
  const util_624_fi  = term_c_z_fi + km * term_m_y_fi + term_m_z_fi;

  // EC5 §6.3.3(4) ec. (6.35) sobre la sección eficaz: la residual es más
  // esbelta que la original y su vuelco no se comprobaba. Vale con flexión en
  // y, sea la de Md,fi (eje fuerte) o la del axil excéntrico (3 caras).
  // λrel,m con fm,k y E0,05: f20 = kfi·fk y E20 = kfi·E0,05 (EN 1995-1-2
  // §2.3), así que kfi se anula en el cociente, como en λrel del pandeo.
  const conVuelcoFi = fireActive && b_ef > 0 && h_ef > 0 && sigma_m_y_fi > 0;
  let kcrit_fi = 1.0;
  let term_crit_fi = 0;
  let util_635_fi = 0;
  if (conVuelcoFi) {
    const sigma_m_crit_fi = 0.78 * b_ef * b_ef * E0_05_Nmm2 / (h_ef * Math.max(Lef_z, 1));
    kcrit_fi = calcKcrit(sigma_m_crit_fi);
    const m_ratio_fi = fm_d_fi > 0 ? sigma_m_y_fi / (kcrit_fi * fm_d_fi) : 0;
    term_crit_fi = m_ratio_fi * m_ratio_fi;
    util_635_fi = term_crit_fi + term_c_z_fi;
  }

  // ── Build check rows ───────────────────────────────────────────────────────
  const checks: TimberColumnCheckRow[] = [];

  checks.push(mkNeutral('elu-header', 'ELU — Estado Límite Último', 'EC5 §6', 'EN 1995-1-1 §6', 'elu'));

  // Shear §6.1.7
  checks.push(mkCheckQ(
    'shear',
    'Cortante τd ≤ fv,d — Av=kcr·b·h (§6.1.7)',
    tau_d, fv_d, 'stress',
    'EN 1995-1-1 §6.1.7(2) — Cortante (kcr=0.67, área efectiva)',
    'elu',
  ));

  // §6.3.3 Eq 6.23/6.24 — etiquetas según el eje del momento (fix #124: con
  // eje débil la 6.23 lleva km·σm y la 6.24 lleva σm completo — antes las
  // etiquetas estaban en espejo; las utilizaciones siempre fueron correctas).
  const isStrong = inp.momentAxis === 'strong';
  const axisLabel = isStrong ? 'eje fuerte (y)' : 'eje débil (z)';
  const mTerm623 = isStrong ? 'σm,d/fm,d' : 'km·σm,d/fm,d';
  const mTerm624 = isStrong ? 'km·σm,d/fm,d' : 'σm,d/fm,d';
  const label_623 = `σc/(kcy·fc0,d) + ${mTerm623} ≤ 1 — M en ${axisLabel}, kcy=${dec(kc_y, 3)}`;
  checks.push({
    id: 'comb-623',
    description: label_623,
    value: dec(util_623, 3),
    limit: '1.000',
    utilization: util_623,
    status: toStatus(util_623),
    article: 'EN 1995-1-1 §6.3.2(3) Eq. 6.23 — Pandeo eje fuerte + flexión',
    group: 'elu',
  });

  const label_624 = `σc/(kcz·fc0,d) + ${mTerm624} ≤ 1 — kcz=${dec(kc_z, 3)}`;
  checks.push({
    id: 'comb-624',
    description: label_624,
    value: dec(util_624, 3),
    limit: '1.000',
    utilization: util_624,
    status: toStatus(util_624),
    article: 'EN 1995-1-1 §6.3.2(3) Eq. 6.24 — Pandeo eje débil + flexión (km=0.7)',
    group: 'elu',
  });

  // §6.3.3(4) Eq 6.35 — vuelco lateral + compresión (fix #120)
  if (isStrong && Md > 0) {
    checks.push({
      id: 'comb-635',
      description: `(σm/(kcrit·fm,d))² + σc/(kcz·fc0,d) ≤ 1 — kcrit=${dec(kcrit_m, 3)}`,
      value: dec(util_635, 3),
      limit: '1.000',
      utilization: util_635,
      status: toStatus(util_635),
      article: 'EN 1995-1-1 §6.3.3(4) Eq. 6.35 — Vuelco lateral + compresión',
      group: 'elu',
    });
  }

  // Nota de alcance (fix #123): inputs ya mayorados → la combinación
  // solo-permanente no es comprobable automáticamente aquí.
  checks.push(mkNeutral(
    'kmod-note',
    'Nd/Vd/Md ya mayorados con un único kmod: verificar aparte la combinación solo-permanente (kmod=0.60) si la carga variable es pequeña',
    'NOTA',
    'EN 1995-1-1 §3.1.3(2)',
    'elu',
  ));

  // ── Fire checks ───────────────────────────────────────────────────────────
  if (fireActive) {
    const sectionLost = b_ef <= 0 || h_ef <= 0;

    checks.push(mkNeutral(
      'fire-header',
      `Fuego — R${t_fire} (${inp.exposedFaces} caras)`,
      `EN 1995-1-2`,
      'EN 1995-1-2 §4.2.2 — Método sección reducida',
      'fire',
    ));

    if (sectionLost) {
      checks.push({
        id: 'fire-section-lost',
        description: 'Sección residual agotada — aumentar dimensiones',
        value: '—',
        limit: '—',
        utilization: Infinity,
        status: 'fail',
        article: 'EN 1995-1-2 §4.2.2',
        group: 'fire',
      });
    } else {
      // Fire shear
      checks.push(mkCheckQ(
        'fire-shear',
        `Cortante (fuego) τfi ≤ fv,fi — sección ${b_ef.toFixed(0)}×${h_ef.toFixed(0)} mm`,
        tau_fi, fv_d_fi, 'stress',
        'EN 1995-1-2 §4.2.2 — Cortante en sección residual (γM,fi=1.0)',
        'fire',
      ));

      // Etiquetas de incendio según el eje del momento, como las de ELU (#124):
      // con eje débil la 6.23 lleva km·σm,z y la 6.24 σm,z entero. Las
      // resistencias son fc,0,fi = kfi·fc,0,k y fm,fi = kfi·fm,k, y con 3 caras
      // σm,y,fi lleva además la flexión del axil excéntrico.
      const excentrico = sigma_m_ecc_fi > 0;
      const conE = excentrico ? ' · σm,y,fi con ΔM = Nd,fi·e' : '';
      const m623fi = isStrong ? 'σm,y,fi/fm,fi' : `km·σm,z,fi/fm,fi${excentrico ? ' + σm,y,fi/fm,fi' : ''}`;
      const m624fi = isStrong ? 'km·σm,y,fi/fm,fi' : `σm,z,fi/fm,fi${excentrico ? ' + km·σm,y,fi/fm,fi' : ''}`;

      // Fire combined 6.23
      const label_623_fi = `σc/(kcy,fi·fc0,fi) + ${m623fi} ≤ 1 — M en ${axisLabel}, kcy,fi=${dec(kc_y_fi, 3)}${conE}`;
      checks.push({
        id: 'fire-comb-623',
        description: label_623_fi,
        value: dec(util_623_fi, 3),
        limit: '1.000',
        utilization: util_623_fi,
        status: toStatus(util_623_fi),
        article: 'EN 1995-1-2 §4.2.2 + EN 1995-1-1 §6.3.2(3) Eq. 6.23 — Pandeo eje fuerte + flexión (fuego)',
        group: 'fire',
      });

      // Fire combined 6.24
      const label_624_fi = `σc/(kcz,fi·fc0,fi) + ${m624fi} ≤ 1 — kcz,fi=${dec(kc_z_fi, 3)}${conE}`;
      checks.push({
        id: 'fire-comb-624',
        description: label_624_fi,
        value: dec(util_624_fi, 3),
        limit: '1.000',
        utilization: util_624_fi,
        status: toStatus(util_624_fi),
        article: 'EN 1995-1-2 §4.2.2 + EN 1995-1-1 §6.3.2(3) Eq. 6.24 — Pandeo eje débil + flexión (fuego)',
        group: 'fire',
      });

      // Fire 6.35 — vuelco lateral de la sección eficaz
      if (conVuelcoFi) {
        checks.push({
          id: 'fire-comb-635',
          description: `(σm,y,fi/(kcrit,fi·fm,fi))² + σc/(kcz,fi·fc0,fi) ≤ 1 — kcrit,fi=${dec(kcrit_fi, 3)}${conE}`,
          value: dec(util_635_fi, 3),
          limit: '1.000',
          utilization: util_635_fi,
          status: toStatus(util_635_fi),
          article: 'EN 1995-1-2 §4.2.2 + EN 1995-1-1 §6.3.3(4) Eq. 6.35 — Vuelco lateral + compresión (fuego)',
          group: 'fire',
        });
      }
    }
  }

  return {
    valid: true,
    kmod, gammaM, kh, fc0_d, fm_d, fv_d,
    A, iy, iz, betaC, Lef, Lef_y, Lef_z,
    lambda_y, lambda_z, lambda_rel_y, lambda_rel_z,
    kc_y, kc_z, sigma_c, sigma_m, tau_d,
    util_623, util_624, util_635, kcrit_m, kfi,
    km, Wy, Wz, term_c_y, term_c_z, term_m_y, term_m_z, term_crit,
    fireActive, t_fire, betaN, dchar, def,
    b_ef, h_ef, kc_y_fi, kc_z_fi,
    sigma_c_fi, sigma_m_fi, tau_fi,
    fc0_d_fi, fm_d_fi, fv_d_fi, Nd_fi, Md_fi, e_fi, sigma_m_ecc_fi,
    term_c_y_fi, term_c_z_fi, term_m_y_fi, term_m_z_fi,
    kcrit_fi, term_crit_fi, util_635_fi,
    checks,
  };
}

// ── Diagrama de interacción N–M ───────────────────────────────────────────────
// Las ecuaciones 6.23, 6.24 y 6.35 despejadas en N para cada M, con los mismos
// kc, fc,0,d, fm,d y kcrit del cálculo: el lienzo las dibuja y no rehace nada.
// No añade hipótesis salvo la de la `reserva`, que supone que Nd y Md crecen
// a la vez (carga proporcional).

export interface CurvaNM {
  id: '6.23' | '6.24' | '6.35';
  /** Axil (kN) con el que la ecuación se agota con el momento M (kNm); < 0 si ni sin axil llega. */
  N: (M: number) => number;
  /** Momento (kNm) con el que la ecuación se agota sin axil. */
  Mfin: number;
}

export interface InteraccionNM {
  curvas: CurvaNM[];
  /** Lo que admite la sección con M (kNm): el mínimo de las curvas, en kN, nunca negativo. */
  envolvente: (M: number) => number;
  /** Momento con el que la envolvente llega a N = 0 (kNm). */
  Mfin: number;
  /** Por cuánto se pueden multiplicar Nd y Md a la vez hasta agotar, y qué ecuación llega antes; null sin esfuerzos. */
  reserva: { factor: number; id: CurvaNM['id'] } | null;
}

export function interaccionPilarMadera(inp: TimberColumnInputs, r: TimberColumnResult): InteraccionNM | null {
  if (!r.valid) return null;
  const fuerte = inp.momentAxis === 'strong';
  const A = inp.b * inp.h;
  const N0y = (r.kc_y * r.fc0_d * A) / 1000;
  const N0z = (r.kc_z * r.fc0_d * A) / 1000;
  const M0 = (r.fm_d * (fuerte ? r.Wy : r.Wz)) / 1e6;
  if (!(N0y > 0) || !(N0z > 0) || !(M0 > 0)) return null;
  const km = r.km;
  const conVuelco = fuerte && inp.Md > 0;   // el motor sólo comprueba la 6.35 así
  const curvas: CurvaNM[] = fuerte
    ? [
        { id: '6.23', N: (M) => N0y * (1 - M / M0), Mfin: M0 },
        { id: '6.24', N: (M) => N0z * (1 - (km * M) / M0), Mfin: M0 / km },
      ]
    : [
        { id: '6.23', N: (M) => N0y * (1 - (km * M) / M0), Mfin: M0 / km },
        { id: '6.24', N: (M) => N0z * (1 - M / M0), Mfin: M0 },
      ];
  if (conVuelco) curvas.push({ id: '6.35', N: (M) => N0z * (1 - (M / (r.kcrit_m * M0)) ** 2), Mfin: r.kcrit_m * M0 });
  const envolvente = (M: number) => Math.max(0, Math.min(...curvas.map((c) => c.N(M))));

  const factores: { factor: number; id: CurvaNM['id'] }[] = [];
  if (r.util_623 > 0) factores.push({ factor: 1 / r.util_623, id: '6.23' });
  if (r.util_624 > 0) factores.push({ factor: 1 / r.util_624, id: '6.24' });
  if (conVuelco && r.util_635 > 0) {
    // (γ·a)²·… : term_crit crece con γ², term_c_z con γ.
    const a = r.term_crit, b = r.term_c_z;
    factores.push({ factor: a > 0 ? (-b + Math.sqrt(b * b + 4 * a)) / (2 * a) : 1 / b, id: '6.35' });
  }
  factores.sort((p, q) => p.factor - q.factor);
  return { curvas, envolvente, Mfin: Math.min(...curvas.map((c) => c.Mfin)), reserva: factores[0] ?? null };
}
