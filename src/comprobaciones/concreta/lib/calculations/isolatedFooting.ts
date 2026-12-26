// Isolated footing — sigma_adm input + stress distribution classification
//
// Loads: single set {N, Mx, My, Hx, Hy} + global toggle mayoradas/sin_mayorar + γ.
//   SLS  → bearing & distribution
//   ELU  → overturning, sliding, armado
//
// Posición del pilar (`tipo`): centrada, medianera (pilar enrasado con el
// lindero x = −B/2) o de esquina (enrasado con x = −B/2 e y = −L/2). En cada
// dirección excéntrica puede haber una VIGA CENTRADORA hacia el pilar interior,
// a la luz ℓ entre ejes. Con viga, la zapata trabaja centrada en esa dirección y
// la viga se lleva la excentricidad N·e y el momento del pilar; sin viga, la
// excentricidad la absorbe el terreno. Equilibrio del sistema (T. Cabrera, UPM,
// «La zapata de medianería», con R = reacción de las cargas, sin peso propio):
//   R·(1 − Σ e/ℓ) = N − Σ M/ℓ        ΔN = (R·e − M)/ℓ  (descarga al pilar interior)
//   medianera:  R = (N·ℓ − My)/(ℓ − e)        esquina con dos vigas: R = N/(1 − ex/ℓx − ey/ℓy)
//
// Distribution classification (per ex/B/6, ey/L/6):
//   trapezoidal           : ex ≤ B/6 AND ey ≤ L/6  (closed form)
//   bitriangular_uniaxial : exactly one excentr beyond core  (closed form Meyerhof)
//   bitriangular_biaxial  : both beyond core         (Newton-Raphson)
//   overturning_fail      : ex ≥ B/2 OR ey ≥ L/2 OR NR diverges
//
// Armado gating (CE Anejo 19 §6.5):
//   rigid    (v_max ≤ 2h) → strut-tie active, bending/shear/punching neutral
//   flexible (v_max > 2h) → strut-tie neutral, bending/shear/punching active
//
// Despegue → armadura superior: donde el terreno no apoya, la zapata cuelga
// con su peso y el de las tierras de encima y tracciona la cara de arriba.

import { type IsolatedFootingInputs, type PunchingPosition, type TipoZapata } from '../../data/defaults.ts';
import { getConcrete } from '../../data/materials.ts';
import { asMinRectangular } from './cuantiaMinima.ts';
import { getBarArea } from '../../data/rebar.ts';
import { betaForPosition } from './punching.ts';
import { type CheckRow, detailingStatus, makeCheck, makeCheckQty, makeCheckNeutral, makeDetailingCheck, toStatus } from './types.ts';
import { dec } from '../units/format.ts';

export type { CheckRow } from './types.ts';

export type DistributionType =
  | 'trapezoidal'
  | 'bitriangular_uniaxial'
  | 'bitriangular_biaxial'
  | 'overturning_fail';

/** Esfuerzos de una viga centradora (los de cálculo, para armarla en su módulo). */
export interface VigaCentradoraResult {
  /** m — excentricidad e: del eje del pilar al c.d.g. de la zapata. */
  e: number;
  /** m — luz ℓ entre ejes de pilares. */
  luz: number;
  /** kN — descarga al pilar interior en servicio, ΔN = (R·e − M)/ℓ con N completo. */
  dN_sls: number;
  /** kN — cortante de cálculo MÁXIMO: en la cara interior del pilar, donde el
   *  terreno aún no ha compensado su carga. */
  Vd: number;
  /** kN — cortante de cálculo entre zapatas, constante = ΔN en ELU. */
  VdVano: number;
  /** kNm — flector de cálculo MÁXIMO: dentro de la zapata, donde se anula el
   *  cortante, o en la cara del pilar si su momento supera a R·e. */
  Md: number;
  /** kNm — flector en la cara interior de la zapata, ΔN·(ℓ − (B − bc/2)). */
  MdCara: number;
  /** kNm — el mayor flector del signo contrario al de Md; 0 si no lo hay. */
  MdContrario: number;
  /** m — distancia del eje del pilar a la cara interior de la zapata. */
  dCara: number;
  /** Cara traccionada por Md: arriba si la viga tira del pilar interior (ΔN > 0). */
  traccion: 'superior' | 'inferior';
}

export interface IsolatedFootingResult {
  valid: boolean;
  error?: string;

  // ── Posición del pilar ──
  tipo: TipoZapata;
  /** m — eje del pilar respecto al c.d.g. de la zapata (≤ 0 en las direcciones excéntricas). */
  cx_pilar: number; cy_pilar: number;
  punchingPosition: PunchingPosition;

  // ── Cargas derivadas ──
  N_sls: number; Mx_sls: number; My_sls: number;
  N_elu: number; Mx_elu: number; My_elu: number;
  /** kN — cortantes en la base del pilar, en valor absoluto (el sentido se
   *  toma el más desfavorable). H es la resultante √(Hx² + Hy²): la del deslizamiento. */
  Hx_sls: number; Hy_sls: number; H_sls: number;
  Hx_elu: number; Hy_elu: number; H_elu: number;
  /** kN — reacción del terreno debida a las cargas (sin peso propio). = N sin vigas. */
  R_sls: number; R_elu: number;

  // ── Vigas centradoras ──
  vigaX: VigaCentradoraResult | null;
  vigaY: VigaCentradoraResult | null;

  // ── Excentricidad SLS ──
  ex_sls: number; ey_sls: number;
  /** m — posición CON SIGNO de la resultante respecto al c.d.g. (servicio, con peso propio). */
  exR_sls: number; eyR_sls: number;
  ex_over_B6: number;
  ey_over_L6: number;

  // ── Distribución ──
  distributionType: DistributionType;
  sigma_max: number;
  sigma_min: number;
  loaded_area_fraction: number;
  /** Ley lineal de servicio σ(x, y) = a + bx·x + by·y (kPa, m desde el c.d.g.,
   *  +y hacia el lindero opuesto), recortada a σ ≥ 0. Es la que da σmax: el
   *  lienzo la necesita para dibujar el corte A-A y la zona apoyada en planta,
   *  que con excentricidad en y o biaxial no se deducen de `loaded_area_fraction`
   *  (es una fracción de ÁREA, no una longitud). null en vuelco. */
  planoSls: PlanoPresiones | null;
  /** kPa — presión total bruta media sobre el área equivalente B*·L* (CTE
   *  DB-SE-C 4.3.1.3, ec. 4.4). Es la que se compara con σadm. ∞ en vuelco. */
  qb: number;
  /** m — lados del cimiento equivalente: B − 2·eB, o el lado real si e < lado/20. */
  B_eq: number; L_eq: number;
  bearing_check: { utilization: number; status: 'ok' | 'warn' | 'fail' };

  // ── Estabilidad ──
  W_footing: number; W_soil: number;
  M_stab_x: number; M_dest_x: number; FS_overturn_x: number;
  M_stab_y: number; M_dest_y: number; FS_overturn_y: number;
  Rd_slide: number; FS_sliding: number;

  // ── ELU armado ──
  /** Presión neta de cálculo (kPa, sin peso propio) a lo largo de x (m), media en
   *  el ancho L, con el sentido del cortante que más arma pide en x. Vacía si la
   *  resultante sale de la zapata. */
  leyEd_x: { x: number; sigma: number }[];
  /** kPa — el máximo de `leyEd_x`. */
  sigma_Ed_max: number;
  /** m — resultante ELU (sin peso propio) de esa ley respecto al c.d.g., CON SIGNO. */
  exE_elu: number; eyE_elu: number;
  /** ¿Vuelan como ménsula las barras de cada dirección? No las paralelas a la única viga centradora. */
  mensulaX: boolean; mensulaY: boolean;
  d_x: number; d_y: number;
  isRigid: boolean; v_max: number;

  // ── Cantilevers / spans (mm) ──
  /** mm — el mayor vuelo en cada dirección (en medianera, el único). */
  ax: number; ay: number;
  /** mm — vuelos a cada lado del pilar: −x, +x, −y, +y. */
  vuelos: { xNeg: number; xPos: number; yNeg: number; yPos: number };
  ell_x: number; ell_y: number;

  // ── Bending / strut-tie ──
  MEd_x: number; MEd_y: number;
  Td_x: number; Td_y: number;
  As_req_x: number; As_req_y: number;
  As_min_x: number; As_min_y: number;
  As_adopted_x: number; As_adopted_y: number;
  As_prov_x: number; As_prov_y: number;

  // ── Armadura superior (despegue) ──
  /** kNm/m — flector que tracciona la cara superior (0 si no hay despegue). */
  MEd_sup_x: number; MEd_sup_y: number;
  necesitaSup_x: boolean; necesitaSup_y: boolean;
  /** kNm/m — lo que la cara superior aguanta SIN armar: fct,d·(0,85·h)²/6. */
  M_fis_sup: number;
  As_sup_adopted_x: number; As_sup_adopted_y: number;
  As_prov_sup_x: number; As_prov_sup_y: number;

  // ── Shear ──
  VEd_x: number; VEd_y: number;
  VRd_x: number; VRd_y: number;

  // ── Punching ──
  d_avg: number;
  /** mm — perímetro a 2d del pilar (referencia). */
  u1: number;
  /** mm — distancia del pilar al perímetro crítico (≤ 2d) y su longitud. */
  a_punch: number; u_punch: number;
  /** MPa — en el perímetro crítico: tensión, resistencia base y resistencia ·2d/a. */
  vEd_punch: number; vRdc_punch: number; vRd_punch: number;

  checks: CheckRow[];
}

const GAMMA_C_RC = 25;       // kN/m³ — reinforced concrete unit weight
const GAMMA_G_DESF = 1.35;   // peso propio desfavorable (cuelga en la zona despegada)
const FS_VUELCO_MIN = 2.0;   // CTE DB-SE-C tabla 2.1 (vuelco): 1,8/0,9 sobre características
const FS_SLIDE_MIN = 1.5;    // CTE DB-SE-C tabla 2.1 (deslizamiento): γR = 1,5 con γF = 1
/** CE Anejo 19 §9.8.2.1(1): diámetro mínimo de la armadura principal de una zapata. */
const PHI_MIN_ZAPATA = 12;
/** N/mm² — tope de la armadura de los tirantes, EHE-08 40.2. */
const FYD_TIRANTE_MAX = 400;
const NR_MAX_ITER = 50;
const NR_TOL = 1e-7;         // dimensionless residuals (/N) tolerance
/** kNm/m — por debajo no se rotula la tracción superior (ruido del muestreo). */
const M_SUP_MIN = 0.5;
/** CE Anejo 19 §12.3.1: αct,pl del hormigón en masa (valor recomendado). */
const ALPHA_CT_PL = 0.8;

const EMPTY: IsolatedFootingResult = {
  valid: false,
  tipo: 'centrada', cx_pilar: 0, cy_pilar: 0, punchingPosition: 'interior',
  N_sls: 0, Mx_sls: 0, My_sls: 0, Hx_sls: 0, Hy_sls: 0, H_sls: 0,
  N_elu: 0, Mx_elu: 0, My_elu: 0, Hx_elu: 0, Hy_elu: 0, H_elu: 0,
  R_sls: 0, R_elu: 0,
  vigaX: null, vigaY: null,
  ex_sls: 0, ey_sls: 0, exR_sls: 0, eyR_sls: 0, ex_over_B6: 0, ey_over_L6: 0,
  distributionType: 'trapezoidal',
  sigma_max: 0, sigma_min: 0, loaded_area_fraction: 0, planoSls: null,
  qb: 0, B_eq: 0, L_eq: 0,
  bearing_check: { utilization: 0, status: 'ok' },
  W_footing: 0, W_soil: 0,
  M_stab_x: 0, M_dest_x: 0, FS_overturn_x: 0,
  M_stab_y: 0, M_dest_y: 0, FS_overturn_y: 0,
  Rd_slide: 0, FS_sliding: 0,
  leyEd_x: [], sigma_Ed_max: 0, exE_elu: 0, eyE_elu: 0, mensulaX: true, mensulaY: true,
  d_x: 0, d_y: 0, isRigid: false, v_max: 0,
  ax: 0, ay: 0, vuelos: { xNeg: 0, xPos: 0, yNeg: 0, yPos: 0 }, ell_x: 0, ell_y: 0,
  MEd_x: 0, MEd_y: 0, Td_x: 0, Td_y: 0,
  As_req_x: 0, As_req_y: 0, As_min_x: 0, As_min_y: 0,
  As_adopted_x: 0, As_adopted_y: 0, As_prov_x: 0, As_prov_y: 0,
  MEd_sup_x: 0, MEd_sup_y: 0, necesitaSup_x: false, necesitaSup_y: false, M_fis_sup: 0,
  As_sup_adopted_x: 0, As_sup_adopted_y: 0, As_prov_sup_x: 0, As_prov_sup_y: 0,
  VEd_x: 0, VEd_y: 0, VRd_x: 0, VRd_y: 0,
  d_avg: 0, u1: 0, a_punch: 0, u_punch: 0, vEd_punch: 0, vRdc_punch: 0, vRd_punch: 0,
  checks: [],
};

function invalid(msg: string): IsolatedFootingResult {
  return { ...EMPTY, error: msg };
}

/**
 * Aviso que acompaña al deslizamiento y al vuelco cuando hay cortante: el motor
 * no combina, y la hipótesis peor para estas dos es la de axil mínimo.
 */
export const AVISO_AXIL_MINIMO =
  'El vuelco y el deslizamiento se comprueban con el axil N introducido. Si Hx o Hy proceden del viento o del sismo, compruebe también la hipótesis de axil mínimo: la carga permanente sola, sin sobrecarga de uso ni nieve, con los cortantes de esa misma combinación. Con menos axil bajan el rozamiento y el momento estabilizador.';

/**
 * Los momentos del cortante que cargan el terreno: «el momento Hx·h», «el
 * momento Hy·h», «los momentos Hx·h y Hy·h» o '' si no hay ninguno. En una
 * dirección con viga centradora el momento es de la viga, no del terreno.
 */
export function momentosCortante(r: Pick<IsolatedFootingResult, 'Hx_sls' | 'Hy_sls' | 'vigaX' | 'vigaY'>): string {
  const x = r.Hx_sls > 0 && !r.vigaX, y = r.Hy_sls > 0 && !r.vigaY;
  return x && y ? 'los momentos Hx·h y Hy·h' : x ? 'el momento Hx·h' : y ? 'el momento Hy·h' : '';
}

// ── Cortante de las obras de antes ───────────────────────────────────────────
/**
 * Hasta el 2026-12-10 la zapata pedía un solo cortante `H`, sin dirección, y
 * el motor lo probaba en x y en y. Desde entonces pide Hx y Hy, que es lo que
 * da el análisis de la estructura. Una obra, un enlace o una pieza del anejo
 * de antes trae `H` y no trae Hx ni Hy (o los trae a cero, de los valores por
 * defecto): se lee como Hx = H, Hy = 0. Siempre devuelve el objeto sin `H`.
 */
export function migrarCortante<T extends Partial<Pick<IsolatedFootingInputs, 'Hx' | 'Hy'>>>(
  inp: T & { H?: unknown },
): Omit<T, 'H'> & Pick<IsolatedFootingInputs, 'Hx' | 'Hy'> {
  const { H, ...resto } = inp;
  const Hx = Number.isFinite(resto.Hx) ? (resto.Hx as number) : 0;
  const Hy = Number.isFinite(resto.Hy) ? (resto.Hy as number) : 0;
  const viejo = typeof H === 'number' && Number.isFinite(H) && H !== 0 && Hx === 0 && Hy === 0;
  return { ...resto, Hx: viejo ? (H as number) : Hx, Hy };
}

// ── Derive SLS / ELU loads from single input set + toggle ────────────────────
function deriveLoads(inp: IsolatedFootingInputs) {
  const f = inp.loadFactor;
  const factored = inp.loadsAreFactored;
  // El sentido del cortante no se pide: se toma el que más carga (ver momentosBase).
  const Hx = Math.abs(inp.Hx), Hy = Math.abs(inp.Hy);
  const H = Math.hypot(Hx, Hy);
  if (factored) {
    return {
      N_sls: inp.N / f, Mx_sls: inp.Mx / f, My_sls: inp.My / f, Hx_sls: Hx / f, Hy_sls: Hy / f, H_sls: H / f,
      N_elu: inp.N,     Mx_elu: inp.Mx,     My_elu: inp.My,     Hx_elu: Hx,     Hy_elu: Hy,     H_elu: H,
    };
  }
  return {
    N_sls: inp.N,     Mx_sls: inp.Mx,     My_sls: inp.My,     Hx_sls: Hx,     Hy_sls: Hy,     H_sls: H,
    N_elu: inp.N * f, Mx_elu: inp.Mx * f, My_elu: inp.My * f, Hx_elu: Hx * f, Hy_elu: Hy * f, H_elu: H * f,
  };
}

// ── Posición del pilar y vigas activas ───────────────────────────────────────

/** Eje del pilar respecto al c.d.g. de la zapata (m). Enrasado con el lindero. */
export function posicionPilar(inp: Pick<IsolatedFootingInputs, 'tipo' | 'B' | 'L' | 'bc' | 'hc'>): { cx: number; cy: number } {
  const tipo = inp.tipo ?? 'centrada';
  const cx = tipo === 'centrada' ? 0 : -(inp.B - inp.bc) / 2;
  const cy = tipo === 'esquina' ? -(inp.L - inp.hc) / 2 : 0;
  return { cx, cy };
}

/** Las vigas que cuentan: x en medianera y esquina, y sólo en esquina. */
export function vigasActivas(inp: Pick<IsolatedFootingInputs, 'tipo' | 'vigaX' | 'vigaY'>): { x: boolean; y: boolean } {
  const tipo = inp.tipo ?? 'centrada';
  return {
    x: tipo !== 'centrada' && !!inp.vigaX,
    y: tipo === 'esquina' && !!inp.vigaY,
  };
}

/**
 * Equilibrio de la zapata con sus vigas centradoras para un juego de cargas.
 * Devuelve la reacción del terreno debida a las cargas (R, sin peso propio),
 * las descargas a los pilares interiores y los momentos respecto al c.d.g. que
 * recibe el terreno (Mx_c → excentricidad en y, My_c → en x; 0 donde hay viga).
 * Convenio de signos: My > 0 comprime el lado +x (el interior en medianera).
 */
function equilibrio(
  N: number, Mx: number, My: number,
  cx: number, cy: number,
  vx: boolean, vy: boolean, luzX: number, luzY: number,
) {
  const ex0 = -cx;   // ≥ 0: del pilar al c.d.g., hacia el interior
  const ey0 = -cy;
  const den = 1 - (vx ? ex0 / luzX : 0) - (vy ? ey0 / luzY : 0);
  const R = (N - (vx ? My / luzX : 0) - (vy ? Mx / luzY : 0)) / den;
  const dNx = vx ? (R * ex0 - My) / luzX : 0;
  const dNy = vy ? (R * ey0 - Mx) / luzY : 0;
  // Momento respecto al c.d.g. que llega al terreno en las direcciones sin viga:
  // la viga de la OTRA dirección pasa por la línea del pilar, así que su fuerza
  // tiene el mismo brazo que N (de ahí R·c y no N·c).
  const My_c = vx ? 0 : R * cx + My;
  const Mx_c = vy ? 0 : R * cy + Mx;
  return { R, dNx, dNy, My_c, Mx_c, den };
}

// ── Classify distribution from ex, ey vs núcleo central ─────────────────────
// El núcleo central de un rectángulo es un ROMBO: hay contacto pleno solo si
// ex/B + ey/L ≤ 1/6 (se deduce de σmin = N/A·(1 − 6ex/B − 6ey/L) ≥ 0). La
// condición rectangular (ex ≤ B/6 Y ey ≤ L/6) clasificaba como trapezoidal
// casos biaxiales con despegue real (p.ej. ex=B/8, ey=L/8), subestimando σmax.
// Fuera del rombo: Meyerhof uniaxial solo si la excentricidad secundaria es
// despreciable; con ambas no nulas, contacto parcial general (Newton-Raphson).
function classifyDistribution(ex: number, ey: number, B: number, L: number): DistributionType {
  if (ex >= B / 2 || ey >= L / 2) return 'overturning_fail';
  const exRel = ex / B;
  const eyRel = ey / L;
  if (exRel + eyRel <= 1 / 6) return 'trapezoidal';
  if (Math.min(exRel, eyRel) < 1e-3) return 'bitriangular_uniaxial';
  return 'bitriangular_biaxial';
}

/**
 * Resultante y momentos (ΣF, Σσ·y, Σσ·x) de la ley σ = a + bx·x + by·y, sólo
 * donde σ ≥ 0, sobre el rectángulo [x0, x1] × [y0, y1]. EXACTA: la región
 * apoyada es el rectángulo recortado por una recta —un polígono convexo—, y σ,
 * σ·x y σ·y son polinomios de grado ≤ 2, que la cuadratura de los puntos medios
 * de los lados integra sin error en cada triángulo. Antes se sumaba sobre una
 * malla de 16 × 16 celdas y σmax salía entre un 0,7 y un 2 % por encima de la
 * solución cerrada del triángulo de esquina.
 */
function integraRect(
  { a, bx, by }: PlanoPresiones, x0: number, x1: number, y0: number, y1: number,
): { F: number; Mx: number; My: number; A_loaded: number } {
  if (!(x1 > x0) || !(y1 > y0)) return { F: 0, Mx: 0, My: 0, A_loaded: 0 };
  // Parche de Concreta FEM, por velocidad: el polígono, en dos vectores que se reutilizan, y no en arrays de
  // pares nuevos en cada llamada. Las mismas cuentas en el mismo orden.
  let n = 0;
  for (let i = 0; i < 4; i++) {
    const Px = i === 0 || i === 3 ? x0 : x1, Py = i < 2 ? y0 : y1;
    const Qx = i === 0 || i === 1 ? x1 : x0, Qy = i === 1 || i === 2 ? y1 : y0;
    const fp = a + bx * Px + by * Py, fq = a + bx * Qx + by * Qy;
    if (fp >= 0) { poliX[n] = Px; poliY[n++] = Py; }
    if ((fp >= 0) !== (fq >= 0)) {
      const t = fp / (fp - fq);
      poliX[n] = Px + t * (Qx - Px); poliY[n++] = Py + t * (Qy - Py);
    }
  }
  let F = 0, Mx = 0, My = 0, A_loaded = 0;
  const xa = poliX[0], ya = poliY[0];
  for (let i = 1; i < n - 1; i++) {
    const xb = poliX[i], yb = poliY[i], xc = poliX[i + 1], yc = poliY[i + 1];
    const area = Math.abs((xb - xa) * (yc - ya) - (xc - xa) * (yb - ya)) / 2;
    const w = area / 3;
    let mx = (xa + xb) / 2, my = (ya + yb) / 2;
    let sg = a + bx * mx + by * my;
    F += sg * w; Mx += sg * my * w; My += sg * mx * w;
    mx = (xb + xc) / 2; my = (yb + yc) / 2;
    sg = a + bx * mx + by * my;
    F += sg * w; Mx += sg * my * w; My += sg * mx * w;
    mx = (xc + xa) / 2; my = (yc + ya) / 2;
    sg = a + bx * mx + by * my;
    F += sg * w; Mx += sg * my * w; My += sg * mx * w;
    A_loaded += area;
  }
  return { F, Mx, My, A_loaded };
}

// ── Newton-Raphson for biaxial bitriangular ──────────────────────────────────
// Linear pressure: σ(x, y) = a + bx·x + by·y over the loaded region (σ ≥ 0).
// Three unknowns (a, bx, by), three equilibrium residuals (N, Mx, My).
// Loaded region = polygon where σ ≥ 0; integrals are exact (see `integrate`).
//
// Returns sigma_max, sigma_min (=0 by definition for partial contact),
// loaded_area_fraction and the plane (a, bx, by) with the high corner at
// (+B/2, +L/2), or null on divergence.
interface BiaxialNRResult {
  sigma_max: number;
  loaded_area_fraction: number;
  a: number; bx: number; by: number;
}

function solveBiaxialNR(
  N: number, Mx_app: number, My_app: number,
  B: number, L: number,
): BiaxialNRResult | null {
  // Coordinates: x ∈ [-B/2, B/2] (along B), y ∈ [-L/2, L/2] (along L).
  // Mx applied = moment about x-axis (positive y-side compressed)
  // My applied = moment about y-axis (positive x-side compressed)
  // Sign of moments collapsed to absolute since we already know the high-corner.
  // Place high corner at (+B/2, +L/2) by orienting eccentricities positive.
  const Mx = Math.abs(Mx_app);
  const My = Math.abs(My_app);

  const integrate = (a: number, bx: number, by: number) =>
    integraRect({ a, bx, by }, -B / 2, B / 2, -L / 2, L / 2);

  // Initial guess: assume full contact trapezoid
  const A = B * L;
  let a = N / A;
  let bx = (12 * My) / (A * B * B);   // σ-slope along x
  let by = (12 * Mx) / (A * L * L);   // σ-slope along y

  for (let iter = 0; iter < NR_MAX_ITER; iter++) {
    const f0 = integrate(a, bx, by);
    const r1 = (f0.F - N) / N;
    const r2 = (f0.Mx - Mx) / N;
    const r3 = (f0.My - My) / N;
    const maxRes = Math.max(Math.abs(r1), Math.abs(r2), Math.abs(r3));
    if (maxRes < NR_TOL) {
      // Compute σmax at corner (+B/2, +L/2) — guaranteed peak in loaded region
      const sigmaMax = a + bx * (B / 2) + by * (L / 2);
      if (sigmaMax <= 0 || !isFinite(sigmaMax)) return null;
      return { sigma_max: sigmaMax, loaded_area_fraction: f0.A_loaded / A, a, bx, by };
    }

    // Numeric Jacobian (forward differences on a, bx, by)
    const ha  = Math.max(Math.abs(a)  * 1e-4, 1e-3);
    const hbx = Math.max(Math.abs(bx) * 1e-4, 1e-3);
    const hby = Math.max(Math.abs(by) * 1e-4, 1e-3);

    const fa  = integrate(a + ha, bx, by);
    const fbx = integrate(a, bx + hbx, by);
    const fby = integrate(a, bx, by + hby);

    // Jacobian rows: ∂(F, Mx, My) / ∂(a, bx, by)
    const J = [
      [(fa.F  - f0.F)  / ha, (fbx.F  - f0.F)  / hbx, (fby.F  - f0.F)  / hby],
      [(fa.Mx - f0.Mx) / ha, (fbx.Mx - f0.Mx) / hbx, (fby.Mx - f0.Mx) / hby],
      [(fa.My - f0.My) / ha, (fbx.My - f0.My) / hbx, (fby.My - f0.My) / hby],
    ];
    const r = [-(f0.F - N), -(f0.Mx - Mx), -(f0.My - My)];

    const delta = solve3x3(J, r);
    if (!delta) return null;
    a  += delta[0];
    bx += delta[1];
    by += delta[2];

    if (!isFinite(a) || !isFinite(bx) || !isFinite(by)) return null;
  }
  return null; // did not converge
}

function solve3x3(A: number[][], b: number[]): number[] | null {
  // Cramer's rule for a 3×3 system
  function det3(m: number[][]): number {
    return (
      m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
      m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
      m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])
    );
  }
  const D = det3(A);
  if (Math.abs(D) < 1e-12) return null;
  const M0 = [[b[0], A[0][1], A[0][2]], [b[1], A[1][1], A[1][2]], [b[2], A[2][1], A[2][2]]];
  const M1 = [[A[0][0], b[0], A[0][2]], [A[1][0], b[1], A[1][2]], [A[2][0], b[2], A[2][2]]];
  const M2 = [[A[0][0], A[0][1], b[0]], [A[1][0], A[1][1], b[1]], [A[2][0], A[2][1], b[2]]];
  return [det3(M0) / D, det3(M1) / D, det3(M2) / D];
}

// ── Solve stress (σmax, σmin, loaded fraction) for given distribution type ───
interface StressResult {
  sigma_max: number;
  sigma_min: number;
  loaded_area_fraction: number;
  distributionType: DistributionType;
}

function solveStress(
  dist: DistributionType,
  ex: number, ey: number,
  N: number, B: number, L: number,
): StressResult {
  if (dist === 'overturning_fail') {
    return { sigma_max: Infinity, sigma_min: 0, loaded_area_fraction: 0, distributionType: 'overturning_fail' };
  }

  const A = B * L;
  const sigma_c = N / A;

  if (dist === 'trapezoidal') {
    // Closed form: σ = N/A · (1 ± 6e/B ± 6e/L). Boundary ex=B/6 → σmin=0.
    const sigma_max = sigma_c * (1 + 6 * ex / B + 6 * ey / L);
    const sigma_min = sigma_c * (1 - 6 * ex / B - 6 * ey / L);
    return {
      sigma_max,
      sigma_min: Math.max(sigma_min, 0),
      loaded_area_fraction: 1.0,
      distributionType: 'trapezoidal',
    };
  }

  if (dist === 'bitriangular_uniaxial') {
    // One eccentricity beyond core. Meyerhof closed form on the dominant axis.
    // Loaded region is a triangle (in 1D: a strip of width = 3·(B/2 − ex)).
    // σmax = 2N / [3·L · (B/2 − ex)]  (when ex governs)
    let sigma_max: number;
    let loaded_fraction: number;
    if (ex > B / 6) {
      const lc = 3 * (B / 2 - ex);
      if (lc <= 0) return { sigma_max: Infinity, sigma_min: 0, loaded_area_fraction: 0, distributionType: 'overturning_fail' };
      sigma_max = (2 * N) / (3 * L * (B / 2 - ex));
      loaded_fraction = lc / B;
    } else {
      const lc = 3 * (L / 2 - ey);
      if (lc <= 0) return { sigma_max: Infinity, sigma_min: 0, loaded_area_fraction: 0, distributionType: 'overturning_fail' };
      sigma_max = (2 * N) / (3 * B * (L / 2 - ey));
      loaded_fraction = lc / L;
    }
    return {
      sigma_max,
      sigma_min: 0,
      loaded_area_fraction: loaded_fraction,
      distributionType: 'bitriangular_uniaxial',
    };
  }

  // bitriangular_biaxial → Newton-Raphson
  // Mx_app and My_app reconstructed from ex, ey, N
  const Mx_app = ey * N;
  const My_app = ex * N;
  const nr = solveBiaxialNR(N, Mx_app, My_app, B, L);
  if (!nr) {
    return { sigma_max: Infinity, sigma_min: 0, loaded_area_fraction: 0, distributionType: 'overturning_fail' };
  }
  return {
    sigma_max: nr.sigma_max,
    sigma_min: 0,
    loaded_area_fraction: nr.loaded_area_fraction,
    distributionType: 'bitriangular_biaxial',
  };
}

// ── Ley lineal de presiones (terreno, armado y despegue) ───────────────────────────────
// σ(x, y) = max(0, a + bx·x + by·y) con la resultante V en (ex, ey) CON SIGNO.
// Devuelve null si la resultante sale de la zapata (vuelco).
export type PlanoPresiones = { a: number; bx: number; by: number };
type Plano = PlanoPresiones;

function planoPresiones(V: number, ex: number, ey: number, B: number, L: number): Plano | null {
  const sx = ex < 0 ? -1 : 1;
  const sy = ey < 0 ? -1 : 1;
  const ax = Math.abs(ex), ay = Math.abs(ey);
  const dist = classifyDistribution(ax, ay, B, L);
  if (dist === 'overturning_fail') return null;
  const A = B * L;
  let p: Plano;
  if (dist === 'trapezoidal') {
    p = { a: V / A, bx: (12 * V * ax) / (A * B * B), by: (12 * V * ay) / (A * L * L) };
  } else if (dist === 'bitriangular_uniaxial') {
    if (ax / B >= ay / L) {
      const lc = 3 * (B / 2 - ax);
      const sMax = (2 * V) / (3 * L * (B / 2 - ax));
      const bx = sMax / lc;
      p = { a: sMax - bx * (B / 2), bx, by: 0 };
    } else {
      const lc = 3 * (L / 2 - ay);
      const sMax = (2 * V) / (3 * B * (L / 2 - ay));
      const by = sMax / lc;
      p = { a: sMax - by * (L / 2), bx: 0, by };
    }
  } else {
    const nr = solveBiaxialNR(V, ay * V, ax * V, B, L);
    if (!nr) return null;
    p = { a: nr.a, bx: nr.bx, by: nr.by };
  }
  // Volver a los signos reales: el pico estaba en (+B/2, +L/2).
  return { a: p.a, bx: sx * p.bx, by: sy * p.by };
}

/**
 * Mayor flector que tracciona la cara SUPERIOR en la dirección dada, por metro
 * de ancho (kNm/m, positivo; 0 si no hay). Viga de ancho completo cargada con
 * el terreno hacia arriba y el peso (zapata + tierras, mayorado) hacia abajo,
 * con las secciones en los vuelos (de la cara del pilar al borde).
 */
function flectorSuperior(
  plano: Plano, qPeso: number, dir: 'x' | 'y',
  B: number, L: number, caraNeg: number, caraPos: number,
): number {
  const largo = dir === 'x' ? B : L;
  const ancho = dir === 'x' ? L : B;
  // Parche de Concreta FEM, por velocidad: si en toda la zapata el terreno empuja más que el peso, no hay
  // tracción arriba (todos los p de abajo son ≥ 0)
  if (plano.a - (Math.abs(plano.bx) * B) / 2 - (Math.abs(plano.by) * L) / 2 > qPeso * (1 + 1e-9)) return 0;
  const n = 160, m = 60;
  const dt = largo / n, dw = ancho / m;
  // p(t): resultante por unidad de longitud a lo largo de `dir` (kN/m). Sólo en los vuelos, que es donde
  // se usa; lo que no depende de t, una vez. Las mismas cuentas en el mismo orden.
  const t = flectorT, p = flectorP, fijo = flectorFijo;
  for (let j = 0; j < m; j++) {
    const wj = -ancho / 2 + (j + 0.5) * dw;
    fijo[j] = dir === 'x' ? plano.by * wj : plano.a + plano.bx * wj;
  }
  const desdePos = Math.min(caraPos, largo / 2), hastaNeg = Math.max(caraNeg, -largo / 2);
  let menosPos = false, menosNeg = false;
  for (let i = 0; i < n; i++) {
    const ti = -largo / 2 + (i + 0.5) * dt;
    t[i] = ti;
    if (!(ti > desdePos) && !(ti < hastaNeg)) continue;
    let s = 0;
    if (dir === 'x') {
      const base = plano.a + plano.bx * ti;
      for (let j = 0; j < m; j++) {
        const q = base + fijo[j];
        s += (q > 0 ? q : 0) * dw;
      }
    } else {
      const suma = plano.by * ti;
      for (let j = 0; j < m; j++) {
        const q = fijo[j] + suma;
        s += (q > 0 ? q : 0) * dw;
      }
    }
    p[i] = s - qPeso * ancho;
    if (p[i] < 0) {
      if (ti > desdePos) menosPos = true;
      if (ti < hastaNeg) menosNeg = true;
    }
  }
  let peor = 0;
  // Vuelo positivo: secciones t0 ∈ [caraPos, largo/2]. Sin ningún p < 0 en él, M ≥ 0 en todas.
  if (menosPos)
    for (let k = 0; k <= 40; k++) {
      const t0 = caraPos + ((largo / 2 - caraPos) * k) / 40;
      let M = 0;
      let i = n;
      while (i > 0 && t[i - 1] > t0) i--;
      for (; i < n; i++) M += p[i] * (t[i] - t0) * dt;
      if (-M > peor) peor = -M;
    }
  // Vuelo negativo: secciones t0 ∈ [−largo/2, caraNeg].
  if (menosNeg)
    for (let k = 0; k <= 40; k++) {
      const t0 = -largo / 2 + ((caraNeg + largo / 2) * k) / 40;
      let M = 0;
      for (let i = 0; i < n && t[i] < t0; i++) M += p[i] * (t0 - t[i]) * dt;
      if (-M > peor) peor = -M;
    }
  return peor / ancho;
}
/** Los puntos de `flectorSuperior` (parche de Concreta FEM). */
const flectorT = new Float64Array(160), flectorP = new Float64Array(160), flectorFijo = new Float64Array(60);

// ── Esfuerzos de armado con la ley lineal ────────────────────────────────────
// Hasta el 2026-12-25 los vuelos se cargaban con el bloque uniforme de Meyerhof,
// que es un modelo de HUNDIMIENTO del terreno: con momento pedía hasta un 16 %
// menos de armadura que la ley lineal de presiones.
interface LeyElu {
  /** kN — reacción de las cargas, sin peso propio, y su posición (m) respecto al c.d.g., como mucho en el borde. */
  R: number; ex: number; ey: number;
  /** Ley lineal con el peso; null si la resultante sale de la zapata. */
  plano: PlanoPresiones | null;
  /** kPa — peso de zapata y tierras, que se descuenta: baja, y no flecta. */
  q: number;
}

/** Resultante NETA (kN) y su momento (kNm) respecto a la recta `t = eje` de lo
 *  que hay entre t0 y t1 en la dirección dada, en la franja [w0, w1] del ancho. */
function netoEntre(
  ley: LeyElu, dir: 'x' | 'y', eje: number, t0: number, t1: number, w0: number, w1: number,
): { F: number; M: number } {
  if (!(t1 > t0)) return { F: 0, M: 0 };
  if (!ley.plano) {
    // Vuelco: no hay ley que valga. Toda la carga en su punto, o en el borde.
    const e = dir === 'x' ? ley.ex : ley.ey;
    return e >= t0 && e <= t1 ? { F: ley.R, M: ley.R * (e - eje) } : { F: 0, M: 0 };
  }
  const r = dir === 'x'
    ? integraRect(ley.plano, t0, t1, w0, w1)
    : integraRect(ley.plano, w0, w1, t0, t1);
  const peso = ley.q * (t1 - t0) * (w1 - w0);
  return {
    F: r.F - peso,
    M: (dir === 'x' ? r.My : r.Mx) - r.F * eje - peso * ((t0 + t1) / 2 - eje),
  };
}

interface EsfuerzosVuelo { M: number; V: number; Td: number }

/**
 * Lo que pide una ley de presiones en una dirección, el peor de los dos vuelos:
 * flector en la cara del pilar y cortante a d (por metro de ancho) y tracción
 * del tirante (EHE-08 58.4.1.1), Td = R1d·(x1 − 0,25a)/(0,85d), con R1d la
 * resultante del eje del pilar al borde y x1 su distancia al eje. Con zapata
 * centrada sin momento se reduce al σ·L·B·(B − bc)/(6,8d) clásico.
 *
 * Con excentricidad también en la otra dirección, los tres son los de la mitad
 * más cargada del ancho: la media de todo el ancho los repartiría por igual
 * entre el lado cargado y el descargado. Td se da para el ancho entero, con esa
 * mitad en los dos lados.
 */
function esfuerzosVuelo(
  ley: LeyElu, dir: 'x' | 'y', B: number, L: number,
  eje: number, a: number, d: number,
): EsfuerzosVuelo {
  const borde = (dir === 'x' ? B : L) / 2, w = (dir === 'x' ? L : B) / 2;
  const pend = ley.plano ? (dir === 'x' ? ley.plano.by : ley.plano.bx) : 0;
  const [w0, w1] = Math.abs(pend) * w < 1e-9 ? [-w, w] : pend > 0 ? [0, w] : [-w, 0];
  const peor: EsfuerzosVuelo = { M: 0, V: 0, Td: 0 };
  for (const s of [1, -1]) {
    const tramo = (desde: number, ref: number, wa: number, wb: number) => {
      const r = s > 0
        ? netoEntre(ley, dir, ref, desde, borde, wa, wb)
        : netoEntre(ley, dir, ref, -borde, desde, wa, wb);
      return { F: r.F, M: s * r.M };
    };
    const cara = eje + (s * a) / 2;
    peor.M = Math.max(peor.M, tramo(cara, cara, w0, w1).M / (w1 - w0));
    peor.V = Math.max(peor.V, tramo(cara + s * d, cara, w0, w1).F / (w1 - w0));
    const medio = tramo(eje, eje, w0, w1);
    peor.Td = Math.max(peor.Td, ((medio.M - 0.25 * a * medio.F) / (0.85 * d)) * ((2 * w) / (w1 - w0)));
  }
  return peor;
}

/** Ø y separación (múltiplo de 25 mm, entre 100 y 300) que dan al menos As (mm²/m). */
function proponerBarras(As: number): string {
  for (const phi of [12, 16, 20, 25]) {
    const s = Math.min(300, Math.floor((getBarArea(phi) * 1000) / As / 25) * 25);
    if (s >= 100) return `Ø${phi} c/${s}`;
  }
  return 'Ø25 c/100';
}

/**
 * La integral de las esquinas redondeadas del perímetro de punzonamiento (`reaccionDentro`): de cada punto
 * medio θ de [th0, th1], la x = cara + s·a·sen θ, la media altura g del contorno en ella (la de `alto`) y
 * cos θ, con las mismas cuentas en el mismo orden. Sólo dependen de la geometría del pilar y de a, no de las
 * cargas, así que se repiten de una llamada a otra: se guardan (parche de Concreta FEM, por velocidad).
 */
interface PuntosTramo {
  cara: number; s: number; th0: number; th1: number; n: number;
  /** x, g y cos θ de cada punto. */
  t: Float64Array;
}
/** Por las caras del pilar según x, y dentro por a. La última geometría, a mano: casi todas las llamadas la repiten. */
const puntosGuardados = new Map<string, Map<number, PuntosTramo[]>>();
let puntosCuenta = 0;
let ultimaXneg = NaN, ultimaXpos = NaN;
let ultimaGeometria: Map<number, PuntosTramo[]> | null = null;
function puntosTramo(caraXneg: number, caraXpos: number, cara: number, s: 1 | -1, a: number, th0: number, th1: number, n: number): PuntosTramo {
  if (!(ultimaGeometria && caraXneg === ultimaXneg && caraXpos === ultimaXpos)) {
    const clave = `${caraXneg}|${caraXpos}`;
    let g = puntosGuardados.get(clave);
    if (!g) {
      if (puntosCuenta >= 2048) {
        puntosGuardados.clear();
        puntosCuenta = 0;
      }
      puntosGuardados.set(clave, (g = new Map()));
    }
    [ultimaXneg, ultimaXpos, ultimaGeometria] = [caraXneg, caraXpos, g];
  }
  let lista = ultimaGeometria.get(a);
  if (lista) {
    for (const p of lista) if (p.th1 === th1 && p.th0 === th0 && p.cara === cara && p.s === s && p.n === n) return p;
  } else ultimaGeometria.set(a, (lista = []));
  const t = new Float64Array(3 * n);
  for (let i = 0; i < n; i++) {
    const th = th0 + ((i + 0.5) * (th1 - th0)) / n;
    const x = cara + s * a * Math.sin(th);
    const fuera = Math.max(caraXneg - x, x - caraXpos, 0);
    t[3 * i] = x;
    t[3 * i + 1] = fuera >= a ? 0 : Math.sqrt(a * a - fuera * fuera);
    t[3 * i + 2] = Math.cos(th);
  }
  const p: PuntosTramo = { cara, s, th0, th1, n, t };
  lista.push(p);
  puntosCuenta++;
  return p;
}

/**
 * Las sumas de los puntos medios de una esquina entera (θ de 0 a π/2): Σ cos θ, Σ cos² θ, Σ sen θ·cos θ,
 * Σ sen θ·cos² θ y Σ cos³ θ, por Δθ. Con ellas, la integral de una presión lineal dentro de un perímetro
 * sale sin recorrer sus puntos (parche de Concreta FEM, por velocidad).
 */
const SUMAS_ESQUINA = (() => {
  const n = 256, dth = Math.PI / 2 / n, r = [0, 0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const c = Math.cos((i + 0.5) * dth), s = Math.sin((i + 0.5) * dth);
    r[0] += c * dth; r[1] += c * c * dth; r[2] += s * c * dth; r[3] += s * c * c * dth; r[4] += c * c * c * dth;
  }
  return r;
})();
/** Las cotas de cada perímetro, y el polígono de `integraRect` (parche de Concreta FEM). */
const cotasPunz = new Float64Array(1 + 4 * 80);
const poliX = new Float64Array(8), poliY = new Float64Array(8);

export function calcIsolatedFooting(entrada: IsolatedFootingInputs): IsolatedFootingResult {
  const inp: IsolatedFootingInputs = migrarCortante(entrada);
  // ── Validation ────────────────────────────────────────────────────────────
  const B  = inp.B, L = inp.L, h = inp.h, bc = inp.bc, hc = inp.hc, Df = inp.Df;
  const cover = inp.cover;
  const tipo: TipoZapata = inp.tipo ?? 'centrada';

  if (B <= 0 || L <= 0 || h <= 0) return invalid('B, L y h deben ser > 0');
  if (bc <= 0 || hc <= 0) return invalid('bc y hc deben ser > 0');
  if (bc >= B || hc >= L) return invalid('El pilar debe ser menor que la zapata');
  if (Df <= 0) return invalid('Df debe ser > 0');
  if (h > Df) return invalid('El canto h no puede superar la profundidad Df');
  if (cover <= 0) return invalid('Recubrimiento debe ser > 0');
  if (inp.s_x <= 0 || inp.s_y <= 0) return invalid('Separación de barras debe ser > 0');
  if (inp.phi_x <= 0 || inp.phi_y <= 0) return invalid('Diámetro de barras debe ser > 0');
  if (inp.sigma_adm <= 0) return invalid('σadm debe ser > 0');
  if (inp.loadFactor <= 0) return invalid('Factor de mayoración debe ser > 0');
  if (inp.N <= 0) return invalid('N debe ser > 0 (compresión)');

  const { cx, cy } = posicionPilar(inp);
  const vigas = vigasActivas(inp);
  const luzX = inp.luzX ?? 0, luzY = inp.luzY ?? 0;
  // La cara interior de la zapata, medida desde el eje del pilar.
  const caraX = B / 2 - cx;
  const caraY = L / 2 - cy;
  if (vigas.x && !(luzX > caraX)) {
    return invalid(`La luz de la viga centradora en x debe superar ${dec(caraX, 2)} m: el pilar interior ha de quedar fuera de la zapata`);
  }
  if (vigas.y && !(luzY > caraY)) {
    return invalid(`La luz de la viga centradora en y debe superar ${dec(caraY, 2)} m: el pilar interior ha de quedar fuera de la zapata`);
  }
  const usaSup = !!inp.supLleva;
  if (usaSup && (!(inp.phi_sup_x > 0) || !(inp.phi_sup_y > 0) || !(inp.s_sup_x > 0) || !(inp.s_sup_y > 0))) {
    return invalid('Diámetro y separación de la armadura superior deben ser > 0');
  }

  // ── Loads ─────────────────────────────────────────────────────────────────
  const {
    N_sls, Mx_sls, My_sls, Hx_sls, Hy_sls, H_sls,
    N_elu, Mx_elu, My_elu, Hx_elu, Hy_elu, H_elu,
  } = deriveLoads(inp);

  // En una dirección con viga centradora el momento del cortante en la base de
  // la zapata (Hx·h a My, Hy·h a Mx) no va al terreno: lo recoge la viga, así
  // que entra en su equilibrio. El sentido del cortante no se pide: s = −1
  // resta del momento del pilar, que es lo que sube R y la descarga ΔN; s = +1
  // es el contrario, que sólo manda en la viga cuando ΔN cambia de signo (un
  // momento de pilar mayor que R·e). Hasta el 2026-12-10 ese momento se perdía:
  // ni terreno ni viga. El armado prueba los dos sentidos (ver `leyesElu`).
  const equilibrioConCortante = (
    N: number, Mx: number, My: number, Hx: number, Hy: number, s: 1 | -1,
  ) => equilibrio(
    N, vigas.y ? Mx + s * Hy * h : Mx, vigas.x ? My + s * Hx * h : My,
    cx, cy, vigas.x, vigas.y, luzX, luzY,
  );
  const eqS = equilibrioConCortante(N_sls, Mx_sls, My_sls, Hx_sls, Hy_sls, -1);
  const eqE = equilibrioConCortante(N_elu, Mx_elu, My_elu, Hx_elu, Hy_elu, -1);
  const eqS_inv = equilibrioConCortante(N_sls, Mx_sls, My_sls, Hx_sls, Hy_sls, 1);
  const eqE_inv = equilibrioConCortante(N_elu, Mx_elu, My_elu, Hx_elu, Hy_elu, 1);
  // Los dos sentidos del cortante: si uno de ellos levanta la zapata, la viga
  // tendría que tirar de ella hacia abajo y no hay equilibrio con el terreno.
  if (eqS.den <= 0 || eqS.R <= 0 || eqE.R <= 0 || eqS_inv.R <= 0 || eqE_inv.R <= 0) {
    return invalid('Las vigas centradoras no equilibran la zapata: la reacción del terreno saldría nula o negativa');
  }
  const R_sls = eqS.R, R_elu = eqE.R;
  // La R del otro sentido del cortante, la menor: es la que estabiliza frente
  // al deslizamiento y al vuelco. Sin viga, o sin cortante en su dirección, es
  // la misma. Hasta el 2026-12-21 se usaba la mayor, del lado inseguro.
  const R_sls_min = Math.min(eqS.R, eqS_inv.R);

  // ── Self weights ──────────────────────────────────────────────────────────
  const W_footing = GAMMA_C_RC * B * L * h;
  const W_soil = inp.gamma_soil_kN_m3 * Math.max(Df - h, 0) * (B * L - bc * hc);

  // ── Presión del terreno (servicio) ────────────────────────────────────────
  // N, M, Hx y Hy se dan en la base del pilar: en la base de la zapata cada
  // cortante añade su momento, Hx·h a My y Hy·h a Mx, los dos a la vez. El
  // sentido del cortante no se pide: se suma en el que aumenta la
  // excentricidad. En una dirección con viga centradora ese momento es de la
  // viga. Hasta el 2026-12-10 había un solo H, que se probaba en x y en y.
  const Ntot_sls = R_sls + W_footing + W_soil;
  const signo = (v: number) => (v < 0 ? -1 : 1);
  const momentosBase = (My_c: number, Mx_c: number, Hx: number, Hy: number) => ({
    My: My_c + (vigas.x ? 0 : signo(My_c) * Hx * h),
    Mx: Mx_c + (vigas.y ? 0 : signo(Mx_c) * Hy * h),
  });
  // CTE DB-SE-C 4.3.1.3: cimiento equivalente B* = B − 2·eB, L* = L − 2·eL
  // (4.2, 4.3) y presión total bruta media qb = V/(B*·L*) (4.4). Con e < lado/20
  // vale la sección real (punto 5).
  const ladoEq = (e: number, lado: number) => (e < lado / 20 ? lado : lado - 2 * e);
  const caso = (() => {
    const m = momentosBase(eqS.My_c, eqS.Mx_c, Hx_sls, Hy_sls);
    const exR = m.My / Ntot_sls, eyR = m.Mx / Ntot_sls;
    const ex = Math.abs(exR), ey = Math.abs(eyR);
    const st = solveStress(classifyDistribution(ex, ey, B, L), ex, ey, Ntot_sls, B, L);
    const Beq = ladoEq(ex, B), Leq = ladoEq(ey, L);
    const q = st.distributionType === 'overturning_fail' || Beq <= 0 || Leq <= 0 ? Infinity : Ntot_sls / (Beq * Leq);
    return { exR, eyR, st, Beq, Leq, q };
  })();
  const exR_sls = caso.exR;
  const eyR_sls = caso.eyR;
  const ex_sls = Math.abs(exR_sls);
  const ey_sls = Math.abs(eyR_sls);
  const ex_over_B6 = ex_sls / (B / 6);
  const ey_over_L6 = ey_sls / (L / 6);
  const stress = caso.st;
  const planoSls = stress.distributionType === 'overturning_fail'
    ? null
    : planoPresiones(Ntot_sls, exR_sls, eyR_sls, B, L);
  const qb = caso.q;
  const B_eq = Math.max(caso.Beq, 0), L_eq = Math.max(caso.Leq, 0);

  const bearing_util = qb === Infinity ? Infinity : qb / inp.sigma_adm;
  const bearing_status: 'ok' | 'warn' | 'fail' = toStatus(bearing_util);

  // ── EQU overturning (CTE DB-SE-C Tabla 2.1) ──────────────────────────────
  // Acciones CARACTERÍSTICAS con γ_dst = 1.8 / γ_stb = 0.9 → FS equivalente
  // sobre características = 2.0. El axil N es la PRINCIPAL acción
  // estabilizadora de una zapata (antes se omitía y además se acumulaba
  // γ_ELU=1.35 × FS=1.5 ≈ 2.0 sobre el desestabilizador: falsos fallos de
  // vuelco con la resultante dentro del núcleo central).
  // Respecto a cada borde: el axil (con las descargas de las vigas de la otra
  // dirección, que pasan por la línea del pilar) estabiliza con su brazo REAL
  // hasta ese borde —en medianera, bc/2 hasta el lindero—, el peso con B/2; el
  // momento que empuja hacia ese borde y el cortante de esa dirección por el
  // canto (Hx·h en x, Hy·h en y) desestabilizan. Se toma el peor
  // borde. En una dirección con viga centradora no hay vuelco: lo impide la viga.
  // Convention: FS_overturn_x = tipping in x direction (about y-axis edge).
  const W_tot = W_footing + W_soil;
  const vuelcoDir = (M: number, H: number, c: number, semi: number) => {
    let peor = { stab: 0, dest: 0, FS: Infinity };
    for (const s of [1, -1]) {
      const dest = Math.max(s * M, 0) + H * h;
      if (dest <= 0) continue;
      const stab = R_sls_min * (semi - s * c) + W_tot * semi;
      const FS = stab / dest;
      if (FS < peor.FS) peor = { stab, dest, FS };
    }
    return peor;
  };
  const vx_ = vigas.x ? { stab: 0, dest: 0, FS: Infinity } : vuelcoDir(My_sls, Hx_sls, cx, B / 2);
  const vy_ = vigas.y ? { stab: 0, dest: 0, FS: Infinity } : vuelcoDir(Mx_sls, Hy_sls, cy, L / 2);
  const M_dest_x = vx_.dest, M_stab_x = vx_.stab, FS_overturn_x = vx_.FS;
  const M_dest_y = vy_.dest, M_stab_y = vy_.stab, FS_overturn_y = vy_.FS;

  // ── Deslizamiento (CTE DB-SE-C 4.2.2.1.2 y tabla 2.1) ─────────────────────
  // γR = 1,5 con γF = 1: acciones CARACTERÍSTICAS. Antes se comparaban las de
  // cálculo, con el peso sin mayorar: un 4 % del lado seguro y otro criterio
  // que el del vuelco. La zapata desliza en la dirección de la resultante
  // H = √(Hx² + Hy²). Con viga centradora, con la R menor de los dos sentidos
  // del cortante.
  const Rd_slide = inp.mu_friction * (R_sls_min + W_footing + W_soil);
  const FS_sliding = H_sls > 0 ? Rd_slide / H_sls : Infinity;

  // ── Effective depths (mm) ─────────────────────────────────────────────────
  const d_x = h * 1000 - cover - inp.phi_x / 2;
  const d_y = h * 1000 - cover - inp.phi_x - inp.phi_y / 2;
  if (d_x <= 0 || d_y <= 0) return invalid('Canto insuficiente para el recubrimiento indicado');

  // ── Materials ─────────────────────────────────────────────────────────────
  const mat = getConcrete(inp.fck);
  const fcd = mat.fcd;
  const fctm = mat.fctm;
  const fyd = inp.fyk / 1.15;

  // ── Vuelos a cada lado (m) ────────────────────────────────────────────────
  const caraXneg = cx - bc / 2, caraXpos = cx + bc / 2;
  const caraYneg = cy - hc / 2, caraYpos = cy + hc / 2;
  const vuelos = {
    xNeg: (caraXneg + B / 2) * 1000, xPos: (B / 2 - caraXpos) * 1000,
    yNeg: (caraYneg + L / 2) * 1000, yPos: (L / 2 - caraYpos) * 1000,
  };
  const ax = Math.max(vuelos.xNeg, vuelos.xPos);
  const ay = Math.max(vuelos.yNeg, vuelos.yPos);

  // ¿Trabajan las barras de cada dirección como ménsula? No las paralelas a una
  // viga centradora sin viga en la otra dirección: esa flexión es de la viga
  // (la zapata es su ensanche) y la parrilla queda en cuantía mínima. Con dos
  // vigas (esquina), cada parrilla vuela desde la viga de la otra dirección.
  const mensulaX = !(vigas.x && !vigas.y);
  const mensulaY = !(vigas.y && !vigas.x);

  // ── Rigid/flexible classification ─────────────────────────────────────────
  const v_max = Math.max(mensulaX ? ax / 1000 : 0, mensulaY ? ay / 1000 : 0);
  const isRigid = v_max <= 2 * h;

  // ── ELU armado: leyes lineales de presión, una por sentido del cortante ───
  // El sentido no se pide, y el que más aleja la resultante del centro —el peor
  // para el terreno— no es siempre el peor para el armado: en medianera y
  // esquina el contrario carga el vuelo interior, el único que hay. Hasta el
  // 2026-12-25 sólo se probaba el primero. Peso propio sin mayorar, que con
  // despegue es lo que más concentra la presión; se descuenta de la ley, porque
  // baja a la vez que el terreno sube.
  const combinaciones = (Hx_elu > 0 ? [1, -1] : [1]).flatMap((sx) => (Hy_elu > 0 ? [1, -1] : [1]).map((sy) => {
    const MxH = Mx_elu + sy * Hy_elu * h, MyH = My_elu + sx * Hx_elu * h;
    const eq = equilibrio(
      N_elu, vigas.y ? MxH : Mx_elu, vigas.x ? MyH : My_elu,
      cx, cy, vigas.x, vigas.y, luzX, luzY,
    );
    const My = vigas.x ? 0 : eq.My_c + sx * Hx_elu * h;
    const Mx = vigas.y ? 0 : eq.Mx_c + sy * Hy_elu * h;
    return { eq, Mx, My, sx, sy };
  }));
  const leyesElu: LeyElu[] = combinaciones.map(({ eq, Mx, My }) => {
    const V = eq.R + W_tot;
    return {
      R: eq.R,
      ex: Math.max(-B / 2, Math.min(B / 2, My / eq.R)), ey: Math.max(-L / 2, Math.min(L / 2, Mx / eq.R)),
      plano: inp.soloTerreno ? null : planoPresiones(V, My / V, Mx / V, B, L), q: W_tot / (B * L),
    };
  });
  const esfX = leyesElu.map((ley) => (mensulaX ? esfuerzosVuelo(ley, 'x', B, L, cx, bc, d_x / 1000) : { M: 0, V: 0, Td: 0 }));
  const esfY = leyesElu.map((ley) => (mensulaY ? esfuerzosVuelo(ley, 'y', B, L, cy, hc, d_y / 1000) : { M: 0, V: 0, Td: 0 }));
  const peorDe = (esf: EsfuerzosVuelo[], k: keyof EsfuerzosVuelo) => Math.max(...esf.map((e) => e[k]));

  // ── Bending at column face (always computed; check active only if flexible)
  const MEd_x = peorDe(esfX, 'M');   // kNm/m
  const MEd_y = peorDe(esfY, 'M');

  // La ley que se dibuja en la vista Modelo: la que más pide en x, como presión
  // neta media en el ancho L a lo largo de x.
  const iModelo = Math.max(0, esfX.findIndex((e) => (isRigid ? e.Td : e.M) === peorDe(esfX, isRigid ? 'Td' : 'M')));
  const leyModelo = leyesElu[iModelo];
  const leyEd_x = leyModelo.plano
    ? Array.from({ length: 25 }, (_, i) => {
      const x = -B / 2 + (B * i) / 24, dx = B / 2400;
      const x0 = Math.max(-B / 2, x - dx), x1 = Math.min(B / 2, x + dx);
      return { x, sigma: Math.max(0, netoEntre(leyModelo, 'x', 0, x0, x1, -L / 2, L / 2).F / ((x1 - x0) * L)) };
    })
    : [];
  const sigma_Ed_max = leyModelo.plano ? Math.max(...leyEd_x.map((p) => p.sigma)) : Infinity;

  function reqAs(MEd: number, d: number): number {
    if (MEd <= 0) return 0;
    const mu_dim = (MEd * 1e6) / (1000 * d * d * fcd);
    if (mu_dim >= 0.5) return Infinity;
    const omega = 1 - Math.sqrt(1 - 2 * mu_dim);
    return (omega * 1000 * d * fcd) / fyd;
  }
  // As,min por metro, CE Anejo 19 §9.2.1.1 (9.1) sobre la franja 1000 × h de
  // la zapata (hasta el 2026-09-25, el 0,26·fctm/fyk·b·d del Eurocódigo, que
  // el CE no adopta). Es el mismo en las dos direcciones: depende de h, no de d.
  const As_min_franja = asMinRectangular(1000, h * 1000, fctm, fyd);

  const As_req_bend_x = reqAs(MEd_x, d_x);
  const As_req_bend_y = reqAs(MEd_y, d_y);

  // ── Strut-tie tie force (EHE-08 art. 58.4.1.1), el peor lado ──────────────
  const Td_x = peorDe(esfX, 'Td');   // kN
  const Td_y = peorDe(esfY, 'Td');
  // El tirante, con fyd ≤ 400 N/mm² (EHE-08 58.4.1.1 y 40.2): limita la
  // fisuración sin tener que comprobarla. Igual que en los encepados.
  const fyd_tie = Math.min(fyd, FYD_TIRANTE_MAX);
  const As_req_tie_x = (Td_x * 1000 / fyd_tie) / L;   // mm²/m (spread across L)
  const As_req_tie_y = (Td_y * 1000 / fyd_tie) / B;   // mm²/m (spread across B)

  const As_req_x = isRigid ? As_req_tie_x : As_req_bend_x;
  const As_req_y = isRigid ? As_req_tie_y : As_req_bend_y;
  const As_min_x = As_min_franja;
  const As_min_y = As_min_franja;
  const As_adopted_x = Math.max(As_req_x, As_min_x);
  const As_adopted_y = Math.max(As_req_y, As_min_y);
  const As_prov_x = (getBarArea(inp.phi_x) / inp.s_x) * 1000;
  const As_prov_y = (getBarArea(inp.phi_y) / inp.s_y) * 1000;

  // ── Armadura superior por despegue ────────────────────────────────────────
  // La misma ley lineal, con el peso mayorado: aquí es lo que cuelga. Sólo en
  // las direcciones sin viga: con viga el terreno apoya entero en esa dirección.
  const qPeso = GAMMA_G_DESF * (GAMMA_C_RC * h + inp.gamma_soil_kN_m3 * Math.max(Df - h, 0));   // kPa
  let MEd_sup_x = 0, MEd_sup_y = 0;
  for (const { eq, Mx, My } of combinaciones) {
    const V_sup = eq.R + GAMMA_G_DESF * W_tot;
    const plano = inp.soloTerreno ? null : planoPresiones(V_sup, My / V_sup, Mx / V_sup, B, L);
    if (plano && !vigas.x) MEd_sup_x = Math.max(MEd_sup_x, flectorSuperior(plano, qPeso, 'x', B, L, caraXneg, caraXpos));
    if (plano && !vigas.y) MEd_sup_y = Math.max(MEd_sup_y, flectorSuperior(plano, qPeso, 'y', B, L, caraYneg, caraYpos));
  }
  // La parrilla superior la pide el flector que el hormigón en masa NO
  // aguanta. Es el criterio de la zapata sin armar del CE Anejo 19 §12.9.3
  // —0,85·hF/a ≥ √(3σgd/fct,d) es M ≤ fct,d·(0,85·h)²/6 con σgd·a²/2—, con
  // fct,d = αct,pl·fctk,0,05/γc (§12.3.1). Antes bastaba con 0,5 kNm/m: una
  // zapata centrada de 0,60 m con la resultante apenas fuera del núcleo pedía
  // parrilla, e INCUMPLÍA, por 1,2 kNm/m frente a unos 40 que aguanta.
  const fctd_pl = (ALPHA_CT_PL * 0.7 * fctm) / 1.5;               // MPa
  const M_fis_sup = (fctd_pl * 1000 * (0.85 * h) ** 2) / 6;      // kNm/m
  const necesitaSup_x = MEd_sup_x > Math.max(M_fis_sup, M_SUP_MIN);
  const necesitaSup_y = MEd_sup_y > Math.max(M_fis_sup, M_SUP_MIN);
  const phiSupX = inp.phi_sup_x > 0 ? inp.phi_sup_x : 12;
  const phiSupY = inp.phi_sup_y > 0 ? inp.phi_sup_y : 12;
  const d_sup_x = h * 1000 - cover - phiSupX / 2;
  const d_sup_y = h * 1000 - cover - phiSupX - phiSupY / 2;
  const As_sup_adopted_x = necesitaSup_x ? Math.max(reqAs(MEd_sup_x, d_sup_x), As_min_franja) : 0;
  const As_sup_adopted_y = necesitaSup_y ? Math.max(reqAs(MEd_sup_y, d_sup_y), As_min_franja) : 0;
  const As_prov_sup_x = usaSup ? (getBarArea(inp.phi_sup_x) / inp.s_sup_x) * 1000 : 0;
  const As_prov_sup_y = usaSup ? (getBarArea(inp.phi_sup_y) / inp.s_sup_y) * 1000 : 0;

  // ── Shear (CE Anejo 19 §6.2, at d from column face) ─────────────────────────────
  const ell_x = Math.max(ax - d_x, 0);
  const ell_y = Math.max(ay - d_y, 0);
  const VEd_x = peorDe(esfX, 'V');   // kN/m
  const VEd_y = peorDe(esfY, 'V');

  const k_sh_x = Math.min(1 + Math.sqrt(200 / d_x), 2.0);
  const rhoL_x = Math.min(As_prov_x / (1000 * d_x), 0.02);
  const vRdc_x = Math.max(
    (0.18 / 1.5) * k_sh_x * Math.pow(100 * rhoL_x * inp.fck, 1 / 3),
    0.035 * Math.pow(k_sh_x, 1.5) * Math.sqrt(inp.fck),
  );
  const k_sh_y = Math.min(1 + Math.sqrt(200 / d_y), 2.0);
  const rhoL_y = Math.min(As_prov_y / (1000 * d_y), 0.02);
  const vRdc_y = Math.max(
    (0.18 / 1.5) * k_sh_y * Math.pow(100 * rhoL_y * inp.fck, 1 / 3),
    0.035 * Math.pow(k_sh_y, 1.5) * Math.sqrt(inp.fck),
  );
  // VRd por metro de ancho = vRdc [N/mm²] · d [mm] → kN/m
  const VRd_x = vRdc_x * d_x;
  const VRd_y = vRdc_y * d_y;

  // ── Punching (CE Anejo 19 §6.4) ───────────────────────────────────────────
  // Posición: medianera = borde (el lindero corta el perímetro), esquina =
  // esquina. Convenio del §6.4.5(3): c2 paralelo al borde libre, c1 perpendicular.
  //
  // §6.4.4(2): en la base de un pilar se comprueban los perímetros situados
  // DENTRO de 2d, no sólo el de 2d. A la distancia a del pilar la resistencia
  // crece con 2d/a (6.50), pero el perímetro se acorta y el terreno descuenta
  // menos (6.48): el crítico suele caer hacia a ≈ d. Comprobar sólo a 2d daba
  // entre 1,2 y 1,9 veces menos aprovechamiento del real (auditoría 2026-11-05).
  const punchingPosition: PunchingPosition =
    tipo === 'medianera' ? 'borde' : tipo === 'esquina' ? 'esquina' : 'interior';
  const d_avg = (d_x + d_y) / 2;
  const dm = d_avg / 1000;
  const bcm = bc * 1000, hcm = hc * 1000;
  const perimetro = (a: number) =>            // m
    punchingPosition === 'borde'   ? hc + 2 * bc + Math.PI * a
    : punchingPosition === 'esquina' ? bc + hc + (Math.PI * a) / 2
    : 2 * (bc + hc) + 2 * Math.PI * a;
  // Presión neta dentro del contorno a distancia a del pilar (el pilar dilatado
  // con esquinas redondeadas) y de la zapata. En borde y esquina el pilar está
  // enrasado con el lindero, así que recortar con la zapata deja el contorno
  // abierto de la figura A19.6.21.
  const reaccionDentro = (a: number, ley: LeyElu) => {   // kN
    const plano = ley.plano;
    if (!plano) return 0;
    const x0 = Math.max(-B / 2, caraXneg - a), x1 = Math.min(B / 2, caraXpos + a);
    // ∫ (max(0, σ) − q) dy en la vertical x: σ es lineal en y, así que lo que
    // queda bajo cero es un tramo de recta.
    const alto = (x: number) => {
      const fuera = Math.max(caraXneg - x, x - caraXpos, 0);
      const g = fuera >= a ? 0 : Math.sqrt(a * a - fuera * fuera);
      return altoCon(x, g);
    };
    const altoCon = (x: number, g: number) => {
      const y0 = Math.max(-L / 2, caraYneg - g), y1 = Math.min(L / 2, caraYpos + g);
      const len = y1 - y0;
      if (len <= 0) return 0;
      const s0 = plano.a + plano.bx * x + plano.by * y0, s1 = s0 + plano.by * len;
      const positiva = s0 >= 0 && s1 >= 0 ? (s0 + s1) / 2
        : s0 <= 0 && s1 <= 0 ? 0
        : (Math.max(s0, s1) ** 2) / (2 * Math.abs(s1 - s0));
      return (positiva - ley.q) * len;
    };
    // Las esquinas redondeadas, por puntos medios en
    // x = cara ± a·sen θ, que quita la singularidad de la raíz en el borde.
    const tramo = (cara: number, s: 1 | -1, t0: number, t1: number) => {
      const th0 = Math.asin(Math.min(1, t0 / a)), th1 = Math.asin(Math.min(1, t1 / a));
      if (!(th1 > th0)) return 0;
      const n = 256;
      const t = puntosTramo(caraXneg, caraXpos, cara, s, a, th0, th1, n).t;
      let suma = 0;
      for (let i = 0; i < n; i++) suma += altoCon(t[3 * i], t[3 * i + 1]) * a * t[3 * i + 2];
      return (suma * (th1 - th0)) / n;
    };
    const m0 = Math.max(x0, caraXneg), m1 = Math.min(x1, caraXpos);
    let recto = 0;
    for (let i = 0; i < 16; i++) recto += (alto(m0 + ((i + 0.5) * (m1 - m0)) / 16) * (m1 - m0)) / 16;
    return (a > 0 ? tramo(caraXneg, -1, 0, caraXneg - x0) : 0)
      + recto
      + (a > 0 ? tramo(caraXpos, 1, 0, x1 - caraXpos) : 0);
  };
  const u1_rect = perimetro(2 * dm) * 1000;   // mm — el de 2d, de referencia
  // β por transferencia de momento, (6.43): β = 1 + 1,8·√[(ey/bz)² + (ez/by)²],
  // con la excentricidad según un eje dividida por la dimensión del perímetro
  // según EL OTRO (antes iban emparejadas, que sólo coincide con pilar
  // cuadrado). La excentricidad es la del MOMENTO DEL PILAR (M/N), no la del
  // pilar respecto a la zapata. En borde y esquina, al menos los 1,4 / 1,5 de
  // la figura A19.6.21.
  const eColX = Math.abs(My_elu) / N_elu;     // m, a lo largo de x
  const eColY = Math.abs(Mx_elu) / N_elu;     // m, a lo largo de y
  const betaEn = (a: number) => {
    const formula = 1 + 1.8 * Math.hypot(eColX / (hc + 2 * a), eColY / (bc + 2 * a));
    return punchingPosition === 'interior' ? formula : Math.max(formula, betaForPosition(punchingPosition));
  };
  const beta_punch = betaEn(2 * dm);
  const k_p = Math.min(1 + Math.sqrt(200 / d_avg), 2.0);
  // ρl = √(ρlx·ρly) ≤ 0,02 (6.47): media GEOMÉTRICA, cada cuantía con su canto.
  // La aritmética que había es mayor en cuanto las dos parrillas difieren.
  const rhoL_punch = Math.min(
    Math.sqrt((As_prov_x / (1000 * d_x)) * (As_prov_y / (1000 * d_y))),
    0.02,
  );
  const vRdc_punch = Math.max(
    (0.18 / 1.5) * k_p * Math.pow(100 * rhoL_punch * inp.fck, 1 / 3),
    0.035 * Math.pow(k_p, 1.5) * Math.sqrt(inp.fck),
  );
  // ΔVEd (6.48): la reacción neta del terreno dentro del perímetro, sólo la
  // que cae DENTRO de la zapata, con la ley lineal de cada sentido del cortante.
  // La carga que baja al perímetro es R, no N: con viga centradora la viga
  // entrega su descarga ΔN = R − N en el nudo del pilar (sin vigas, R = N).
  const punzEn = (a: number, ley: LeyElu) => punzCon(a, ley, reaccionDentro(a, ley));
  // Parche de Concreta FEM, por velocidad: una cota inferior de `reaccionDentro`. La presión recortada en
  // cero no es menor que la ley lineal sin recortar, y la suma de ésta en los puntos sale de una fórmula:
  // el perímetro sólo se corta en los linderos (`a` no pasa del vuelo libre menor), así que cada esquina
  // está entera. El margen, para el redondeo (asin cerca de 1 pierde la mitad de las cifras).
  const [S1, S2, S3, S4, S5] = SUMAS_ESQUINA;
  const abajo = punchingPosition === 'esquina' ? 0 : 1;   // el lado −y, libre o en el lindero
  const alturaP = caraYpos - (abajo ? caraYneg : -L / 2), anchoP = caraXpos - caraXneg;
  const cotaDentro = (a: number, ley: LeyElu): number => {
    const plano = ley.plano;
    if (!plano) return 0;
    const f = 1 + abajo;
    // Una esquina: ancho a·cos θ·dθ, alto alturaP + f·a·cos θ, y su x a ±a·sen θ de la cara
    const Ac = a * (alturaP * S1 + f * a * S2);
    const Xc = a * a * (alturaP * S3 + f * a * S4);
    const Ar = anchoP * (alturaP + f * a);
    const caras = punchingPosition === 'interior' ? 2 : 1;
    const A = Ar + caras * Ac;
    const Sx = (Ar * (caraXneg + caraXpos)) / 2 + caraXpos * Ac + Xc + (caras === 2 ? caraXneg * Ac - Xc : 0);
    // El centro en y: el del pilar o, en el lindero, el de lo que queda por encima de él (alto²/2)
    const alto2 = anchoP * (alturaP + a) ** 2 + caras * a * (alturaP * alturaP * S1 + 2 * alturaP * a * S2 + a * a * S5);
    const Sy = abajo ? (A * (caraYneg + caraYpos)) / 2 : (-L / 2) * A + alto2 / 2;
    const margen = 1e-6 * A * (Math.abs(plano.a) + (Math.abs(plano.bx) * B) / 2 + (Math.abs(plano.by) * L) / 2 + ley.q);
    return plano.a * A + plano.bx * Sx + plano.by * Sy - ley.q * A - margen;
  };
  const punzCon = (a: number, ley: LeyElu, dentro: number) => {
    const VEd_red = Math.max(0, ley.R - dentro);
    const beta = betaEn(a);
    // (6.51): vEd = VEd,red/(u·d) + k·MEd/(W·d). El término del momento NO se
    // reduce con el terreno: (β − 1)·VEd. En borde y esquina β es un mínimo
    // forfatario de reparto, que sí acompaña al cortante neto.
    const V_ef = punchingPosition === 'interior' ? VEd_red + (beta - 1) * ley.R : beta * VEd_red;
    const vEd = V_ef / (perimetro(a) * dm) / 1000;      // MPa
    const vRd = vRdc_punch * (2 * dm) / a;              // MPa, (6.50)
    return { a, vEd, vRd, util: vEd / vRd };
  };
  // El perímetro tiene que caber en la zapata: más allá del borde libre más
  // cercano deja de ser un perímetro cerrado y lo que queda es cortante de viga
  // ancha, que tiene su propia comprobación.
  const vuelosLibres = [
    vuelos.xPos, vuelos.yPos,
    ...(punchingPosition === 'interior' ? [vuelos.xNeg] : []),
    ...(punchingPosition === 'esquina' ? [] : [vuelos.yNeg]),
  ].map((v) => v / 1000);
  const a_max_punch = Math.min(2 * dm, ...vuelosLibres);
  // El de más aprovechamiento (el primero, a igualdad): el de `a_max_punch` con la primera ley y los 80 de
  // cada una. Con la cota, sólo se integran los que pueden serlo: los demás quedan por debajo de uno ya integrado
  const perimetroCritico = () => {
    const n = 1 + 80 * leyesElu.length;
    const aDe = (j: number) => (j === 0 ? a_max_punch : (a_max_punch * (((j - 1) % 80) + 1)) / 80);
    const leyDe = (j: number) => leyesElu[j === 0 ? 0 : Math.floor((j - 1) / 80)];
    let mayor = 0;
    for (let j = 0; j < n; j++) {
      const a = aDe(j), ley = leyDe(j);
      cotasPunz[j] = punzCon(a, ley, cotaDentro(a, ley)).util * (1 + 1e-9);
      if (cotasPunz[j] > cotasPunz[mayor]) mayor = j;
    }
    const delMayor = punzEn(aDe(mayor), leyDe(mayor));
    let peor: typeof delMayor | null = null;
    for (let j = 0; j < n; j++) {
      if (j !== mayor && cotasPunz[j] < delMayor.util) continue;
      const p = j === mayor ? delMayor : punzEn(aDe(j), leyDe(j));
      if (!peor || p.util > peor.util) peor = p;
    }
    return peor ?? delMayor;
  };
  const punz = inp.soloTerreno ? { a: a_max_punch, vEd: 0, vRd: 1, util: 0 } : perimetroCritico();
  const vEd_punch = punz.vEd;
  const vRd_punch = punz.vRd;
  const a_punch = punz.a * 1000;                        // mm
  const u_punch = perimetro(punz.a) * 1000;             // mm
  // vEd ≤ vRd,max en el perímetro del pilar u0 (6.53) — obligatoria; VEd
  // completo (sin deducción) en u0. vRd,max = 0,4·ν·fcd: es el valor del CE
  // (hasta el 2026-11-05 se usaba 0,5, que no es de este Código).
  const u0_punch =
    punchingPosition === 'borde'   ? Math.min(hcm + 3 * d_avg, hcm + 2 * bcm)
    : punchingPosition === 'esquina' ? Math.min(3 * d_avg, bcm + hcm)
    : 2 * (bc + hc) * 1000;
  const nu_punch = 0.6 * (1 - inp.fck / 250);
  const vRd_max_punch = 0.4 * nu_punch * fcd;
  const vEd_u0_punch = (beta_punch * R_elu * 1000) / (u0_punch * d_avg);

  // ── Anclaje de la armadura (CE Anejo 19 §8.4 y §9.8.2) ──────────────────
  // lbd = (φ/4)·(σsd/fbd) con σsd proporcional a As,req/As,prov, suelo
  // lb,min = max(0.3·lb(fyd), 10φ, 100). Longitud disponible: vuelo − cover
  // lateral. Sin input de patilla: si la recta no cabe pero la patilla sí
  // (α1 = 0.7 si cd > 3φ) → warn 'detallar con patilla'; si ni con patilla → fail.
  const fctd_anch = (0.7 * fctm) / 1.5;
  const fbd_anch = 2.25 * fctd_anch;   // η1 = 1.0 (posición I, parrilla inferior)
  //
  // Además, §9.8.2.2: la tracción Fs(x) = R·ze/zi (9.13) que hay a una distancia
  // x del borde se ancla en esa misma x, desde x = h/2. ze va hasta 0,15·b por
  // dentro de la cara del pilar y zi = 0,9d. Cerca del borde hay menos tracción
  // pero mucha menos barra: hasta el 2026-12-25 sólo se comparaba con el vuelo
  // entero. Aquí α2 (tabla 8.2, recubrimiento) sí entra: es un anclaje de
  // cálculo, sin los mínimos de lb, que ya se piden en la cara del pilar.
  const alfa2 = (r: number) => Math.min(1, Math.max(0.7, 1 - 0.15 * r));
  const anclajeBorde = (dir: 'x' | 'y', phi: number, As_prov: number, vuelo_mm: number, s_b: number) => {
    const eje = dir === 'x' ? cx : cy, a = dir === 'x' ? bc : hc;
    const borde = (dir === 'x' ? B : L) / 2, w = (dir === 'x' ? L : B) / 2;
    const d_m = (dir === 'x' ? d_x : d_y) / 1000;
    // cd de la barra recta: el menor entre el recubrimiento y medio hueco.
    const alpha2 = alfa2((Math.min(cover, (s_b - phi) / 2) - phi) / phi);
    let peor = { x: 0, lbd: 0, lbSinAlfa: 0, disp: 1, util: 0 };
    const v = vuelo_mm / 1000, x0 = Math.min(h / 2, v);
    for (const ley of leyesElu) {
      if (!ley.plano) continue;
      const pend = dir === 'x' ? ley.plano.by : ley.plano.bx;
      const [w0, w1] = Math.abs(pend) * w < 1e-9 ? [-w, w] : pend > 0 ? [0, w] : [-w, 0];
      for (const s of [1, -1]) {
        if (Math.abs(borde - s * eje - a / 2 - v) > 1e-6) continue;   // sólo el vuelo mayor
        const ref = eje + s * (a / 2 - 0.15 * a);
        for (let k = 0; k <= 20; k++) {
          const x = x0 + ((v - x0) * k) / 20;
          const n = s > 0
            ? netoEntre(ley, dir, ref, borde - x, borde, w0, w1)
            : netoEntre(ley, dir, ref, -borde, -borde + x, w0, w1);
          const Fs = Math.max(0, (s * n.M) / (w1 - w0)) / (0.9 * d_m);      // kN/m
          const lbd = (alpha2 * (phi / 4) * ((Fs * 1000) / Math.max(As_prov, 1e-9))) / fbd_anch;
          const disp = Math.max(x * 1000 - cover, 1);
          if (lbd / disp > peor.util) peor = { x: x * 1000, lbd, lbSinAlfa: lbd / alpha2, disp, util: lbd / disp };
        }
      }
    }
    return peor;
  };
  const anchorageRow = (
    id: string, descr: string, phi: number,
    As_need: number, As_prov: number, vuelo_mm: number, dir: 'x' | 'y', s_b: number,
  ): CheckRow => {
    const sigma_sd = fyd * Math.min(1, As_need / Math.max(As_prov, 1e-9));
    const lb_full = (phi / 4) * (fyd / fbd_anch);
    const lbd = Math.max((phi / 4) * (sigma_sd / fbd_anch), 0.3 * lb_full, 10 * phi, 100);
    const disponible = Math.max(vuelo_mm - cover, 1);
    const cara = lbd / disponible;
    const mensula = dir === 'x' ? mensulaX : mensulaY;
    const punta = mensula ? anclajeBorde(dir, phi, As_prov, vuelo_mm, s_b) : { x: 0, lbd: 0, lbSinAlfa: 0, disp: 1, util: 0 };
    const util = Math.max(cara, punta.util);
    // Patilla: α1 = 0,7 sólo si cd > 3φ (tabla 8.2), con cd medio hueco entre las
    // barras de la parrilla (figura A19.8.3 b; el recubrimiento lateral sólo
    // cuenta en la primera y la última). En la punta lleva además su α2, con
    // cd − 3φ, y no el de la barra recta.
    const cdPatilla = (s_b - phi) / 2;
    const alpha1 = cdPatilla > 3 * phi ? 0.7 : 1;
    const lbdPatilla = alpha1 * alfa2((cdPatilla - 3 * phi) / phi) * punta.lbSinAlfa;
    const fitsHook = alpha1 * lbd <= disponible && (punta.util <= 1 || lbdPatilla <= punta.disp);
    const rigePunta = punta.util > cara;
    // Regla constructiva: la recta cabe o no (lbd = disponible cabe, y sin
    // advertencia al 95 %); si no cabe pero cabe con patilla, aviso de detalle.
    const status: 'ok' | 'warn' | 'fail' =
      detailingStatus(util) === 'ok' ? 'ok' : fitsHook ? 'warn' : 'fail';
    return {
      id,
      description: descr
        + (rigePunta ? `, a ${punta.x.toFixed(0)} mm del borde` : '')
        + (util > 1 && fitsHook ? ' — recta no cabe: detallar con patilla' : ''),
      value: `lbd = ${(rigePunta ? punta.lbd : lbd).toFixed(0)} mm`,
      limit: `disp. = ${(rigePunta ? punta.disp : disponible).toFixed(0)} mm`,
      utilization: util,
      status,
      article: rigePunta ? 'CE Anejo 19 §9.8.2.2 (9.13)' : 'CE Anejo 19 §8.4 y §9.8.2.1',
    };
  };

  // ── Vigas centradoras ─────────────────────────────────────────────────────
  // La viga cruza la zapata: la carga P del pilar baja en su eje (con lo que le
  // entregue la viga de la otra dirección, P = R − ΔN), el terreno sube con
  // R/lado repartido, y fuera sólo queda ΔN. El cortante se anula DENTRO de la
  // zapata, y ahí está el flector máximo. Hasta el 2026-12-25 se daban los de la
  // cara interior de la zapata: un 6 % menos de flector y la mitad de cortante
  // en la zapata corriente. Con cortante, el sentido de Hx·h (o Hy·h) que más
  // cargue cada esfuerzo.
  const vigaRes = (
    lado: number, a: number, luz: number, e: number, dCara: number,
    dN_sls: number[], casos: { R: number; dN: number; M: number }[],
  ): VigaCentradoraResult => {
    let sup = 0, inf = 0, Vd = 0, dNe = 0;
    for (const { R, dN, M } of casos) {
      const P = R - dN, r = R / lado;
      // u: distancia al lindero. M(u) > 0 tracciona la cara superior.
      const flector = (u: number) => P * (u - a / 2) - (r * u * u) / 2 - M;
      const u0 = Math.min(lado, Math.max(a, P / r));
      for (const u of [a, u0, lado]) {
        sup = Math.max(sup, flector(u));
        inf = Math.max(inf, -flector(u));
      }
      Vd = Math.max(Vd, Math.abs(P - r * a), Math.abs(dN));
      if (Math.abs(dN) > Math.abs(dNe)) dNe = dN;
    }
    return {
      e, luz, dCara,
      dN_sls: dN_sls.reduce((p, v) => (Math.abs(v) > Math.abs(p) ? v : p), 0),
      Vd, VdVano: Math.abs(dNe),
      Md: Math.max(sup, inf), MdCara: Math.abs(dNe) * (luz - dCara), MdContrario: Math.min(sup, inf),
      traccion: sup >= inf ? 'superior' : 'inferior',
    };
  };
  const vigaX = vigas.x
    ? vigaRes(B, bc, luzX, -cx, caraX, [eqS.dNx, eqS_inv.dNx],
      combinaciones.map(({ eq, sx }) => ({ R: eq.R, dN: eq.dNx, M: My_elu + sx * Hx_elu * h })))
    : null;
  const vigaY = vigas.y
    ? vigaRes(L, hc, luzY, -cy, caraY, [eqS.dNy, eqS_inv.dNy],
      combinaciones.map(({ eq, sy }) => ({ R: eq.R, dN: eq.dNy, M: Mx_elu + sy * Hy_elu * h })))
    : null;

  // ── Build checks[] ────────────────────────────────────────────────────────
  const checks: CheckRow[] = [];

  // Presión del terreno: qb sobre el área equivalente frente a σadm.
  const ART_PRESION = 'CTE DB-SE-C 4.3.1.3 y 4.2.2.1.1';
  if (qb === Infinity) {
    checks.push({
      id: 'bearing',
      description: 'Presión sobre el terreno — la resultante cae fuera de la zapata',
      valueStr: '∞',
      limitNum: inp.sigma_adm,
      limitQty: 'soilPressure',
      utilization: Infinity,
      status: 'fail',
      article: ART_PRESION,
    });
  } else {
    checks.push(makeCheckQty(
      'bearing', 'Presión sobre el área equivalente, qb ≤ σadm',
      qb, inp.sigma_adm,
      'soilPressure', ART_PRESION,
    ));
    // Excentricidad grande: no es un incumplimiento, pero el Eurocódigo 7 pide
    // precauciones especiales por encima de un tercio del lado.
    for (const [dir, e, lado, nombre] of [['x', ex_sls, B, 'B'], ['y', ey_sls, L, 'L']] as const) {
      if (e > lado / 3) {
        checks.push({
          id: `excentricidad-${dir}`,
          description: `Excentricidad en ${dir} mayor que ${nombre}/3: requiere precauciones especiales`,
          value: `e = ${dec(e, 2)} m`,
          limit: `${nombre}/3 = ${dec(lado / 3, 2)} m`,
          utilization: e / (lado / 3),
          status: 'warn',
          article: 'UNE-EN 1997-1 §6.5.4',
        });
      }
    }
  }

  // Overturning x (only if destabilizing moment exists)
  const ART_VUELCO = 'CTE DB-SE-C 4.2.2.1.3 (tabla 2.1)';
  if (M_dest_x > 0) {
    const u_x = FS_VUELCO_MIN / FS_overturn_x;
    checks.push({
      id: 'overturn-x',
      description: 'Vuelco dir. x (FS ≥ 2,0)',
      value: `FS = ${dec(FS_overturn_x, 2)}`,
      limit: `≥ ${dec(FS_VUELCO_MIN, 2)}`,
      utilization: u_x,
      status: toStatus(u_x),
      article: ART_VUELCO,
    });
  }
  if (M_dest_y > 0) {
    const u_y = FS_VUELCO_MIN / FS_overturn_y;
    checks.push({
      id: 'overturn-y',
      description: 'Vuelco dir. y (FS ≥ 2,0)',
      value: `FS = ${dec(FS_overturn_y, 2)}`,
      limit: `≥ ${dec(FS_VUELCO_MIN, 2)}`,
      utilization: u_y,
      status: toStatus(u_y),
      article: ART_VUELCO,
    });
  }

  // Sliding (only if H > 0)
  if (H_sls > 0) {
    const u_s = FS_SLIDE_MIN / FS_sliding;
    checks.push({
      id: 'sliding',
      description: 'Deslizamiento (FS ≥ 1,5)',
      value: `FS = ${dec(FS_sliding, 2)}`,
      limit: `≥ ${dec(FS_SLIDE_MIN, 2)}`,
      utilization: u_s,
      status: toStatus(u_s),
      article: 'CTE DB-SE-C 4.2.2.1.2 (tabla 2.1)',
    });
  }

  // ── ELU group: armado (gated by isRigid) ──────────────────────────────────
  // Flexible: bending + shear + punching active, strut-tie neutral
  // Rigid:    strut-tie active, bending + shear + punching neutral
  // Una dirección sin ménsula (paralela a la única viga centradora) va entera
  // a neutro: su flexión y su cortante son de la viga.
  const NA_VIGA = 'viga centradora — N/A';
  const pushDir = (dir: 'x' | 'y') => {
    const ensula = dir === 'x' ? mensulaX : mensulaY;
    const As_ad = dir === 'x' ? As_adopted_x : As_adopted_y;
    const As_pr = dir === 'x' ? As_prov_x : As_prov_y;
    const As_rq = dir === 'x' ? As_req_x : As_req_y;
    if (!ensula) {
      checks.push(makeCheckNeutral(`biela-tirante-${dir}`, `Armadura dir. ${dir} (biela-tirante)`, NA_VIGA, 'CE Anejo 19 §6.5'));
      checks.push(makeCheckNeutral(`flexion-${dir}`, `Flexión dir. ${dir}`, NA_VIGA, 'CE Anejo 19 §9.2.1.1'));
      checks.push(makeCheckNeutral(`cortante-${dir}`, `Cortante dir. ${dir}`, NA_VIGA, 'CE Anejo 19 §6.2'));
      return;
    }
    if (isRigid) {
      pushBendingOrTie(checks, `biela-tirante-${dir}`, `Armadura dir. ${dir} (biela-tirante)`, As_ad, As_pr, As_rq, 'CE Anejo 19 §6.5 (EHE-08 58.4.1.1)');
      checks.push(makeCheckNeutral(`flexion-${dir}`, `Flexión dir. ${dir}`, 'rígida — N/A', 'CE Anejo 19 §9.2.1.1'));
      checks.push(makeCheckNeutral(`cortante-${dir}`, `Cortante dir. ${dir}`, 'rígida — N/A', 'CE Anejo 19 §6.2'));
      return;
    }
    checks.push(makeCheckNeutral(`biela-tirante-${dir}`, `Armadura dir. ${dir} (biela-tirante)`, 'flexible — N/A', 'CE Anejo 19 §6.5'));
    pushBendingOrTie(checks, `flexion-${dir}`, `Armadura flexión dir. ${dir}`, As_ad, As_pr, As_rq, 'CE Anejo 19 §9.2.1.1');
    const ell = dir === 'x' ? ell_x : ell_y;
    if (ell > 0) {
      checks.push(makeCheckQty(`cortante-${dir}`, `Cortante dir. ${dir} (a d del pilar)`,
        dir === 'x' ? VEd_x : VEd_y, dir === 'x' ? VRd_x : VRd_y, 'linearLoad', 'CE Anejo 19 §6.2'));
    } else {
      checks.push(makeCheckNeutral(`cortante-${dir}`, `Cortante dir. ${dir}`, `d ≥ a${dir} — N/A`, 'CE Anejo 19 §6.2'));
    }
  };
  pushDir('x');
  pushDir('y');
  // Mantener el orden histórico de las filas: biela x, biela y, flexión x, flexión y, cortante x, cortante y.
  const orden = ['biela-tirante-x', 'biela-tirante-y', 'flexion-x', 'flexion-y', 'cortante-x', 'cortante-y'];
  const armado = checks.splice(checks.length - 6, 6).sort((a, b) => orden.indexOf(a.id) - orden.indexOf(b.id));
  checks.push(...armado);

  // Punzonamiento: también en zapata rígida. El «no hace falta» era de la
  // EHE-08; el CE (§6.4.4(2)) lo pide en la base de todo pilar.
  {
    const pos = punchingPosition === 'interior' ? '' : punchingPosition === 'borde' ? ', borde' : ', esquina';
    checks.push(makeCheckQty(
      'punzonamiento', `Punzonamiento (perímetro crítico a ${dec(a_punch / d_avg, 2)}·d${pos})`,
      vEd_punch, vRd_punch, 'stress', 'CE Anejo 19 §6.4.4(2)',
    ));
    checks.push(makeCheckQty('punzonamiento-max', 'Punzonamiento vRd,max (perímetro u0)', vEd_u0_punch, vRd_max_punch, 'stress', 'CE Anejo 19 §6.4.5(3)'));
  }

  // Anclaje de la armadura (always active — exigido en rígida y flexible)
  // Se comprueba con el vuelo mayor. En la dirección de un lindero el otro
  // extremo muere bajo el pilar, sin vuelo: ahí la barra va con patilla.
  const enLindero = (dir: 'x' | 'y') => (dir === 'x' ? tipo !== 'centrada' : tipo === 'esquina');
  const descrAnclaje = (dir: 'x' | 'y') => `Anclaje armadura dir. ${dir}${enLindero(dir) ? ' (en el lindero, patilla)' : ''}`;
  checks.push(anchorageRow('anclaje-x', descrAnclaje('x'), inp.phi_x, As_adopted_x, As_prov_x, ax, 'x', inp.s_x));
  checks.push(anchorageRow('anclaje-y', descrAnclaje('y'), inp.phi_y, As_adopted_y, As_prov_y, ay, 'y', inp.s_y));

  // Cuantía mínima x/y (always active). Reglas constructivas: cumplen o no.
  checks.push(makeDetailingCheck(
    'cuantia-min-x', 'Cuantía mínima dir. x',
    As_min_x, As_prov_x,
    `${As_min_x.toFixed(0)} mm²/m`, `${As_prov_x.toFixed(0)} mm²/m`,
    'CE Anejo 19 §9.2.1.1 (9.1)',
  ));
  checks.push(makeDetailingCheck(
    'cuantia-min-y', 'Cuantía mínima dir. y',
    As_min_y, As_prov_y,
    `${As_min_y.toFixed(0)} mm²/m`, `${As_prov_y.toFixed(0)} mm²/m`,
    'CE Anejo 19 §9.2.1.1 (9.1)',
  ));

  // Separación x/y (always active, max 300 mm). Regla constructiva: c/300
  // cumple y c/290 no es una advertencia.
  const s_max = 300;
  checks.push({
    id: 'separacion-x',
    description: 'Separación barras dir. x',
    value: `${inp.s_x.toFixed(0)} mm`,
    limit: `${s_max} mm`,
    utilization: inp.s_x / s_max,
    status: detailingStatus(inp.s_x / s_max),
    article: 'CE Anejo 19 §9.3.1.1(3)',
  });
  checks.push({
    id: 'separacion-y',
    description: 'Separación barras dir. y',
    value: `${inp.s_y.toFixed(0)} mm`,
    limit: `${s_max} mm`,
    utilization: inp.s_y / s_max,
    status: detailingStatus(inp.s_y / s_max),
    article: 'CE Anejo 19 §9.3.1.1(3)',
  });

  // Diámetro mínimo de la armadura principal (el menor de los dispuestos).
  const phiMenor = Math.min(inp.phi_x, inp.phi_y, ...(usaSup ? [inp.phi_sup_x, inp.phi_sup_y] : []));
  checks.push({
    id: 'diametro-min',
    description: 'Diámetro mínimo de la armadura',
    value: `Ø${phiMenor} mm`,
    limit: `≥ Ø${PHI_MIN_ZAPATA} mm`,
    utilization: PHI_MIN_ZAPATA / phiMenor,
    status: detailingStatus(PHI_MIN_ZAPATA / phiMenor),
    article: 'CE Anejo 19 §9.8.2.1(1)',
  });

  // ── Armadura superior ─────────────────────────────────────────────────────
  // Sólo aparece si el despegue la pide o si la zapata la lleva. Pedida y no
  // puesta: no cumple, con el área necesaria y unas barras que la dan.
  const filaSup = (dir: 'x' | 'y') => {
    const necesita = dir === 'x' ? necesitaSup_x : necesitaSup_y;
    const As_ad = dir === 'x' ? As_sup_adopted_x : As_sup_adopted_y;
    const As_pr = dir === 'x' ? As_prov_sup_x : As_prov_sup_y;
    const MEd_sup = dir === 'x' ? MEd_sup_x : MEd_sup_y;
    const id = `armado-sup-${dir}`;
    const art = 'CE Anejo 19 §9.8.2.1(3)';
    if (!necesita) {
      // Hay tracción arriba pero la aguanta el hormigón: se comprueba como tal.
      if (MEd_sup > M_SUP_MIN) {
        checks.push(makeCheck(
          `traccion-sup-${dir}`, `Tracción cara superior dir. ${dir} (hormigón sin armar)`,
          MEd_sup, M_fis_sup,
          `${dec(MEd_sup, 1)} kNm/m`, `${dec(M_fis_sup, 1)} kNm/m`,
          'CE Anejo 19 §9.8.2.1(3) y §12.9.3',
        ));
      }
      if (usaSup) {
        checks.push(makeCheckNeutral(id, `Armadura superior dir. ${dir}`,
          MEd_sup > M_SUP_MIN ? 'la tracción la aguanta el hormigón — no necesaria' : 'sin despegue — no necesaria', art));
      }
      return;
    }
    if (!usaSup) {
      checks.push({
        id,
        description: `Armadura superior ${dir}: la pide el despegue (p. ej. ${proponerBarras(As_ad)})`,
        value: `${As_ad.toFixed(0)} mm²/m`,
        limit: 'no lleva',
        utilization: 2,
        status: 'fail',
        article: art,
      });
      return;
    }
    checks.push(makeCheck(
      id, `Armadura superior dir. ${dir} (despegue)`,
      As_ad, As_pr,
      `${As_ad.toFixed(0)} mm²/m`, `${As_pr.toFixed(0)} mm²/m`,
      art,
    ));
  };
  filaSup('x');
  filaSup('y');
  if (usaSup) {
    for (const dir of ['x', 'y'] as const) {
      const s = dir === 'x' ? inp.s_sup_x : inp.s_sup_y;
      checks.push({
        id: `separacion-sup-${dir}`,
        description: `Separación armadura superior dir. ${dir}`,
        value: `${s.toFixed(0)} mm`,
        limit: `${s_max} mm`,
        utilization: s / s_max,
        status: detailingStatus(s / s_max),
        article: 'CE Anejo 19 §9.3.1.1(3)',
      });
    }
  }

  // Las vigas centradoras NO van como filas: no son comprobaciones de la
  // zapata, y sus esfuerzos (vigaX/vigaY) tienen su propio bloque en
  // resultados y en el PDF. Como filas «N/A» repetían esos datos y en el PDF
  // se iban solas a una segunda página.

  const overall_fail = checks.some((c) => c.status === 'fail');

  return {
    valid: !overall_fail,
    tipo, cx_pilar: cx, cy_pilar: cy, punchingPosition,
    N_sls, Mx_sls, My_sls, Hx_sls, Hy_sls, H_sls,
    N_elu, Mx_elu, My_elu, Hx_elu, Hy_elu, H_elu,
    R_sls, R_elu,
    vigaX, vigaY,
    ex_sls, ey_sls, exR_sls, eyR_sls, ex_over_B6, ey_over_L6,
    distributionType: stress.distributionType,
    sigma_max: stress.sigma_max,
    sigma_min: stress.sigma_min,
    loaded_area_fraction: stress.loaded_area_fraction,
    planoSls,
    qb, B_eq, L_eq,
    bearing_check: { utilization: bearing_util, status: bearing_status },
    W_footing, W_soil,
    M_stab_x, M_dest_x, FS_overturn_x,
    M_stab_y, M_dest_y, FS_overturn_y,
    Rd_slide, FS_sliding,
    leyEd_x, sigma_Ed_max, exE_elu: leyModelo.ex, eyE_elu: leyModelo.ey, mensulaX, mensulaY,
    d_x, d_y, isRigid, v_max,
    ax, ay, vuelos, ell_x, ell_y,
    MEd_x, MEd_y, Td_x, Td_y,
    As_req_x, As_req_y, As_min_x, As_min_y,
    As_adopted_x, As_adopted_y, As_prov_x, As_prov_y,
    MEd_sup_x, MEd_sup_y, necesitaSup_x, necesitaSup_y, M_fis_sup,
    As_sup_adopted_x, As_sup_adopted_y, As_prov_sup_x, As_prov_sup_y,
    VEd_x, VEd_y, VRd_x, VRd_y,
    d_avg, u1: u1_rect, a_punch, u_punch, vEd_punch, vRdc_punch, vRd_punch,
    checks,
  };
}

function pushBendingOrTie(
  checks: CheckRow[],
  id: string, description: string,
  As_adopted: number, As_prov: number, As_req: number,
  article: string,
): void {
  if (As_req === Infinity) {
    checks.push({
      id, description: `${description} — sección sobrearmada`,
      value: '∞', limit: `${As_prov.toFixed(0)} mm²/m`,
      utilization: 2, status: 'fail', article,
    });
    return;
  }
  checks.push(makeCheck(
    id, description,
    As_adopted, As_prov,
    `${As_adopted.toFixed(0)} mm²/m`, `${As_prov.toFixed(0)} mm²/m`,
    article,
  ));
}
