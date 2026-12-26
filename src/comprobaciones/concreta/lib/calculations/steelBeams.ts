// Steel Beam calculations — CE Anejo 22; CTE DB SE para la flecha
// All units: mm, N, MPa (unless noted), results in kN/kNm.
//
// Key articles:
//   CE Anejo 22 §5.5.2 — Section classification (Tabla 5.2)
//   CE Anejo 22 §6.2.5 — Bending resistance
//   CE Anejo 22 §6.2.6 — Shear resistance
//   CE Anejo 22 §6.2.8 — M-V interaction
//   CE Anejo 22 §6.3.2.3 — Lateral-torsional buckling (rolled sections)
//   CTE DB SE §4.3.3   — Deflection (SLS)

import { type BeamType, type SteelBeamInputs } from '../../data/defaults.ts';
import { type SteelProfile } from '../../data/steelProfiles.ts';
import {
  createSection,
  ISectionAdapter,
  type ColumnBeamSection,
  type SectionDescriptor,
} from '../sections/index.ts';
import type { PiezaClase } from '../sections/types.ts';
import { BEAM_CASES } from './beamCases.ts';
import type { LoadGenResult } from './loadGen.ts';
import { type CheckRow, type CheckStatus, makeCheckQty, WARN_UTIL } from './types.ts';
import { GAMMA_STEEL } from '../frame-core/sections.ts';
import { dec } from '../units/format.ts';

// CE Anejo 22 constants (§3.2.6, γM del Anejo Nacional)
const E = 210000;   // N/mm²  — Young's modulus
const G = 81000;    // N/mm²  — Shear modulus
const γM0 = 1.05;
const γM1 = 1.05;

// Re-export the unified types under the legacy steel names so the 5 existing
// consumers (SteelBeamsResults, SteelColumnsResults, pdf/steelBeams,
// pdf/steelColumns, calculations/steelColumns) keep working without churn.
export type SteelCheckStatus = CheckStatus;
export type SteelCheckRow = CheckRow;

export interface SteelBeamResult {
  valid: boolean;
  error?: string;
  /** Catalog record — set only for I/H families (IPE/HEA/HEB/IPN). */
  profile: SteelProfile | undefined;
  /** Polymorphic section adapter (always set on valid results) — label,
   *  dims and primitives for SVG/PDF; tubes/2UPN have no `profile`. */
  section?: ColumnBeamSection;
  sectionClass: 1 | 2 | 3 | 4;
  // Bending
  Mc_Rd: number;
  eta_M: number;
  // Shear
  Av: number;
  Vc_Rd: number;
  eta_V: number;
  // M-V interaction
  VEd_interaction: number;
  rho: number;
  Mv_Rd: number;
  eta_MV: number;
  /** kN — abolladura del alma por cortante (CE Anejo 25 §5). null si el alma no
   *  es esbelta (hw/t ≤ 72·ε) y no hay que comprobarla. eta_V va con la menor. */
  Vb_Rd: number | null;
  // LTB
  Mcr: number;
  lambda_LT: number;
  chi_LT: number;
  Mb_Rd: number;
  eta_LTB: number;
  // Deflection
  delta_max: number;
  delta_adm: number;
  eta_delta: number;
  /** Luz de la flecha admisible: L, o 2L en voladizo (DB SE 4.3.3.1(4)); ver `luzDeLimites`. */
  luzLimites: 'L' | '2L';
  // Governing
  governing: 'bending' | 'shear' | 'interaction' | 'ltb' | 'deflection' | 'class4';
  utilization: number;
  checks: SteelCheckRow[];
  /**
   * Los pasos intermedios que la tabla no enseña y el lienzo dibuja: la clase
   * de cada parte de la sección, los términos de Mcr y el χ que haría falta.
   * Presente siempre que la sección se resuelve (también en clase 4, donde
   * sólo valen `fy`, `eps` y `partes`).
   */
  detalle?: DetalleVigaAcero;
}

/** Mcr = C1 · euler · brazo, con brazo = √(alabeo + torsión + alturaCarga²) − alturaCarga. */
export interface TerminosMcr {
  C1: number;
  C2: number;
  /** Altura de la carga sobre el centro de esfuerzos cortantes, mm (+h/2: ala superior). */
  zg: number;
  /** π²·E·Iz / Lcr², kN. */
  euler: number;
  /** Iw / Iz, mm². */
  alabeo: number;
  /** Lcr²·G·It / (π²·E·Iz), mm². */
  torsion: number;
  /** C2·zg, mm. */
  alturaCarga: number;
  /** √(alabeo + torsión + alturaCarga²) − alturaCarga, mm. */
  brazo: number;
}

export interface DetalleVigaAcero {
  fy: number;
  eps: number;
  /** Módulo con el que se calcula: Wpl,y en clase 1-2, Wel,y en clase 3; mm³. */
  W_bend: number;
  plastico: boolean;
  /** Cada pieza frente a la tabla 5.2 a flexión simple: la misma cuenta que `classify`. */
  partes: PiezaClase[];
  /** Sólo en perfiles en I: las secciones cerradas no vuelcan. */
  mcr: TerminosMcr | null;
  /** αLT de la curva de vuelco (tabla 6.5), o null si no vuelca. */
  alphaLT: number | null;
  /** El χLT con el que Mb,Rd igualaría a MEd: MEd / (W·fy/γM1). */
  chiNecesario: number;
}

function toStatus(util: number): SteelCheckStatus {
  // Un aprovechamiento negativo no existe: demanda y capacidad son magnitudes.
  // Sale de un dato con el signo cambiado (un cortante o un momento negativo
  // guardado o llegado por enlace) y, sin esto, «−549 %» caía en «cumple».
  // NaN también incumple (ninguna comparación lo deja pasar).
  if (!(util >= 0)) return 'fail';
  if (util < WARN_UTIL) return 'ok';
  if (util < 1.0) return 'warn';
  return 'fail';
}

function check(
  id: string,
  description: string,
  demand: number,
  capacity: number,
  demandStr: string,
  capacityStr: string,
  article: string,
): SteelCheckRow {
  const util = capacity > 0 ? demand / capacity : Infinity;
  return {
    id,
    description,
    value: demandStr,
    limit: capacityStr,
    utilization: util,
    status: toStatus(util),
    article,
  };
}

function checkNeutral(id: string, description: string, tag: string, article: string): SteelCheckRow {
  return {
    id,
    description,
    value: '',
    limit: '',
    utilization: 0,
    status: 'neutral',
    article,
    neutral: true,
    tag,
  };
}

function invalidResult(
  error: string,
  profile: SteelProfile | undefined,
  sectionClass: 1 | 2 | 3 | 4 = 1,
  governing: SteelBeamResult['governing'] = 'bending',
  checks: SteelCheckRow[] = [],
  section?: ColumnBeamSection,
  detalle?: DetalleVigaAcero,
): SteelBeamResult {
  return {
    valid: false,
    error,
    profile: profile as SteelProfile,
    section,
    detalle,
    sectionClass,
    Mc_Rd: 0, eta_M: 0,
    Av: 0, Vc_Rd: 0, Vb_Rd: null, eta_V: 0,
    VEd_interaction: 0, rho: 0, Mv_Rd: 0, eta_MV: 0,
    Mcr: 0, lambda_LT: 0, chi_LT: 0, Mb_Rd: 0, eta_LTB: 0,
    delta_max: 0, delta_adm: 0, eta_delta: 0, luzLimites: 'L',
    governing,
    utilization: 0,
    checks,
  };
}

/** Build the polymorphic descriptor from the raw input fields (mirror of
 *  steelColumns.buildDescriptor — SHS collapses to RHS with b = h). */
function buildBeamDescriptor(inp: SteelBeamInputs): SectionDescriptor {
  switch (inp.tipo) {
    case '2UPN':
      return { kind: '2UPN', size: inp.size };
    case 'CHS':
      return { kind: 'CHS', D: inp.chs_D, t: inp.chs_t, process: inp.tube_process };
    case 'SHS':
      return { kind: 'RHS', h: inp.rhs_h, b: inp.rhs_h, t: inp.rhs_t, process: inp.tube_process, square: true };
    case 'RHS':
      // `square: false` aunque salga h === b: la familia la declara el usuario
      // en el selector y el rótulo no puede desmentirla.
      return { kind: 'RHS', h: inp.rhs_h, b: inp.rhs_b, t: inp.rhs_t, process: inp.tube_process, square: false };
    default:
      return { kind: 'I', tipo: inp.tipo, size: inp.size };
  }
}

/**
 * Peso propio del perfil [kN/m]: 78,5 kN/m³ (el alto del 77,0 a 78,5 de la
 * tabla C.1 del DB SE-AE, el mismo γ que el FEM) por el área de la sección. Lo suma `deriveFromLoads` a la
 * permanente: la casilla g es la carga ADICIONAL al perfil. 0 sin sección.
 */
export function pesoPropioViga(inp: SteelBeamInputs): number {
  const s = createSection(buildBeamDescriptor(inp));
  return s && s.A > 0 ? GAMMA_STEEL * s.A * 1e-4 : 0;  // cm² → m²
}

export function calcSteelBeam(inp: SteelBeamInputs): SteelBeamResult {
  // 1. Resolve polymorphic section (classification / LTB / buckling curves /
  //    shear area are the same code path used by steelColumns).
  const section = createSection(buildBeamDescriptor(inp));
  if (!section) {
    return invalidResult('Perfil no encontrado', undefined);
  }
  // Tubos degenerados (t=0, dims ≤ 2t…): el adapter produce sección nula en
  // vez de lanzar — rechazo explícito.
  if (section.kind !== 'I' && !(section.A > 0)) {
    return invalidResult('Dimensiones de tubo no válidas (se requiere h, b, D > 2t y t > 0)', undefined);
  }
  /** Catalog record — only I/H families carry one (SVG/PDF back-compat). */
  const profile = section instanceof ISectionAdapter ? section.profile : undefined;

  // 2. Convert units: cm/cm²/cm³/cm⁴ → mm (retained for shear-area
  //    and deflection formulas that still work in raw units).
  const Iy_mm   = section.Iy * 1e4;       // cm⁴ → mm⁴
  const Wpl_y_mm = section.Wpl_y * 1e3;   // cm³ → mm³
  const Wel_y_mm = section.Wel_y * 1e3;   // cm³ → mm³

  // 3. Steel yield strength — reduced for thick flanges/walls (normas de
  //    producto EN 10025-2, EN 10210/10219; la Tabla 3.1 del CE Anejo 22 solo
  //    corta en 40 mm): 16 < t ≤ 40 mm → S275: 265,
  //    S355: 345). El catálogo I incluye ~14 perfiles con tf > 16; usar el fy
  //    nominal sobreestimaba las resistencias 3-4% (auditoría #62).
  const fy_nominal = inp.steel === 'S275' ? 275 : 355;
  const fy = section.tf > 16 ? fy_nominal - 10 : fy_nominal;

  // 4. Section classification (CE Anejo 22 §5.5.2 Tabla 5.2) — bending mode: outstand flange +
  //    internal web in bending (limits 72/83/124·ε).
  const sectionClass = Math.min(4, Math.max(1, section.classify(fy, 'bending'))) as 1 | 2 | 3 | 4;

  // 4b. Class 4 — not supported in v1
  if (sectionClass === 4) {
    const classRow = checkNeutral(
      'classification',
      'Clasificación sección (CE Anejo 22 §5.5.2)',
      'CLASE 4',
      'CE Anejo 22 §5.5.2 — Tabla 5.2',
    );
    // La sección resuelta viaja con el resultado inválido: el bloque de
    // propiedades se pinta junto al aviso «elija un perfil más robusto», y
    // los dos lectores de `result.section` (SVG y etiqueta del PDF) dejan de
    // caer al fallback `${tipo} ${size}`, que en un tubo imprime basura.
    // El detalle de la clase viaja también: el lienzo enseña QUÉ parte la
    // lleva a clase 4, que es lo que hay que cambiar.
    return invalidResult(
      'Sección clase 4 — no implementado en v1',
      profile,
      4,
      'class4',
      [classRow],
      section,
      { fy, eps: Math.sqrt(235 / fy), W_bend: 0, plastico: false, partes: section.piezasClase(fy, 'bending'), mcr: null, alphaLT: null, chiNecesario: 0 },
    );
  }

  // 5. W for bending (class 1–2: plastic; class 3: elastic)
  const W_bend = sectionClass <= 2 ? Wpl_y_mm : Wel_y_mm;

  // 6. Bending resistance (CE Anejo 22 §6.2.5)
  const Mc_Rd = (W_bend * fy) / γM0 / 1e6;     // kNm
  const eta_M = Mc_Rd > 0 ? inp.MEd / Mc_Rd : Infinity;

  // 7. Shear resistance (CE Anejo 22 §6.2.6) — Av delegado al adapter (§6.2.6(3):
  //    fórmula de alma para I, A·h/(b+h) para RHS/SHS, 2A/π para CHS, suma
  //    de almas para 2UPN). Para I es la fórmula histórica movida verbatim.
  const Av = section.shearAreaZ();
  const Vc_Rd = (Av * (fy / Math.sqrt(3))) / γM0 / 1000;   // kN
  // Alma esbelta: la abolladura por cortante puede mandar sobre Vc,Rd. Hasta la
  // auditoría del 2026-12-25 no se miraba: un RHS 300×100×3 en S355 daba 343 kN
  // donde el alma abolla con 205.
  const Vb_Rd = abolladuraPorCortante(section, fy);
  const V_Rd = Vb_Rd === null ? Vc_Rd : Math.min(Vc_Rd, Vb_Rd);
  const eta_V = V_Rd > 0 ? inp.VEd / V_Rd : Infinity;

  // 8. M-V interaction (CE Anejo 22 §6.2.8)
  // VEd_interaction is the shear at the critical M section (beam-type specific).
  // Always provided via effectiveInputs from index.tsx (set by deriveFromLoads).
  const VEd_interaction = inp.VEd_interaction;

  let rho = 0;
  let Mv_Rd = Mc_Rd;

  // Con el alma esbelta, el cortante de referencia es Vb,Rd (CE Anejo 25 §7.1):
  // quita la misma parte de momento del alma, (2·VEd/Vb,Rd − 1)².
  if (VEd_interaction / V_Rd > 0.5) {
    rho = Math.min(1, Math.pow(2 * VEd_interaction / V_Rd - 1, 2));
    const hw = section.h - 2 * section.tf;
    if (section.kind === 'I') {
      if (sectionClass <= 2) {
        const Aw = section.tw * hw;
        const Wpl_y_red = Wpl_y_mm - (rho * Aw * Aw) / (4 * section.tw);
        Mv_Rd = (Wpl_y_red * fy) / γM0 / 1e6;
      } else {
        // Class 3 (auditoría #72): CE Anejo 22 §6.2.8(3) — limite elastico reducido
        // (1−ρ)·fy en el area de cortante (alma). Criterio elastico de primera
        // plastificacion: el alma alcanza (1−ρ)·fy en y=hw/2 → la capacidad es
        // min(Wel·fy, (1−ρ)·fy·Iy/(hw/2)).
        const M_web_limited = ((1 - rho) * fy * Iy_mm) / (hw / 2) / γM0 / 1e6;
        Mv_Rd = Math.min(Mc_Rd, M_web_limited);
      }
    } else if (section.kind === 'RHS' || section.kind === '2UPN') {
      if (sectionClass <= 2) {
        // Dos almas de espesor tw y canto hw: módulo plástico del bloque de
        // almas = Aw²/(8·tw) (análogo de §6.2.8(5) para cajón). hw = h − 2·tf
        // incluye la esquina → reducción ligeramente mayor (lado seguro).
        const Aw = 2 * section.tw * hw;
        const Wpl_y_red = Wpl_y_mm - (rho * Aw * Aw) / (8 * section.tw);
        Mv_Rd = Math.min(Mc_Rd, (Wpl_y_red * fy) / γM0 / 1e6);
      } else {
        // Clase 3: primera plastificación del alma en la fibra extrema
        // (las almas de un tubo llegan a ±h/2) con (1−ρ)·fy. O las alas solas,
        // sin las esquinas, con el alma entera para el cortante: por debajo de
        // Mf,Rd no hay interacción (CE Anejo 25 §7.1(1)).
        const Mf_Rd = ((section.b - 2 * section.tw) * section.tf * (section.h - section.tf) * fy) / γM0 / 1e6;
        Mv_Rd = Math.max((1 - rho) * Mc_Rd, Math.min(Mc_Rd, Mf_Rd));
      }
    } else {
      // CHS: área de cortante distribuida — reducción global (1−ρ)·Mc,Rd
      // (§6.2.8(3), lado seguro).
      Mv_Rd = (1 - rho) * Mc_Rd;
    }
  }
  const eta_MV = Mv_Rd > 0 ? inp.MEd / Mv_Rd : Infinity;

  // 9. LTB (CE Anejo 22 / CE Anejo 22 §6.3.2.3, caso laminados) — Mcr y α_LT delegados
  //    al section adapter. Mcr incluye el término de altura de aplicación de
  //    la carga C2·zg con zg=+h/2 (UDL gravitatoria en ala superior,
  //    desestabilizante — auditoría #61). Secciones cerradas (2UPN/SHS/RHS/
  //    CHS): Mcr = ∞ → λ̄LT = 0 → χLT = 1 (no vuelcan).
  const C1 = BEAM_CASES[inp.beamType].C1;
  const C2 = BEAM_CASES[inp.beamType].C2;
  const zg = section.h / 2;  // mm — carga en ala superior
  const Mcr = section.computeMcr(inp.Lcr, C1, E, G, C2, zg);  // kNm (∞ en cerradas)

  const lambda_LT = Math.sqrt((W_bend * fy) / (Mcr * 1e6));
  const αLT = section.getLTBAlpha();
  const chi_LT = chiVuelco(lambda_LT, αLT);

  const Mb_Rd = (chi_LT * W_bend * fy) / γM1 / 1e6;   // kNm
  const eta_LTB = Mb_Rd > 0 ? inp.MEd / Mb_Rd : Infinity;

  // 10. Deflection (CTE DB SE §4.3.3)
  const k = BEAM_CASES[inp.beamType].k_defl;
  const delta_max = (k * inp.Mser * 1e6 * inp.L ** 2) / (E * Iy_mm);   // mm
  // En voladizo, con luz 2L (DB SE 4.3.3.1(4)): ver `luzDeLimites`. Hasta el
  // 2026-09-26 se tomaba L: el doble de estricto que la norma.
  const luzLimites = luzDeLimites(inp.beamType);
  const delta_adm = (luzLimites === '2L' ? 2 * inp.L : inp.L) / inp.deflLimit;
  const eta_delta = delta_adm > 0 ? delta_max / delta_adm : Infinity;

  // 11. Build check rows
  const checks: SteelCheckRow[] = [];

  checks.push(
    checkNeutral(
      'classification',
      'Clasificación sección (CE Anejo 22 §5.5.2)',
      `CLASE ${sectionClass}`,
      'CE Anejo 22 §5.5.2 — Clasificación de secciones transversales (Tabla 5.2)',
    ),
  );

  checks.push(
    makeCheckQty(
      'bending',
      'Flexión Mc,Rd (CE Anejo 22 §6.2.5)',
      inp.MEd,
      Mc_Rd,
      'moment',
      'CE Anejo 22 §6.2.5 — Resistencia a flexión',
    ),
  );

  checks.push(
    makeCheckQty(
      'shear',
      'Cortante Vc,Rd (CE Anejo 22 §6.2.6)',
      inp.VEd,
      Vc_Rd,
      'force',
      'CE Anejo 22 §6.2.6 — Resistencia a cortante',
    ),
  );

  if (Vb_Rd !== null) {
    checks.push(
      makeCheckQty(
        'shear-buckling',
        'Abolladura del alma por cortante Vb,Rd (CE Anejo 25 §5.2)',
        inp.VEd,
        Vb_Rd,
        'force',
        'CE Anejo 22 §6.2.6(6) y Anejo 25 §5.2 — Alma esbelta (hw/t > 72·ε) sin rigidizadores',
      ),
    );
  }

  // For ss beam type VEd_interaction=0 — skip M-V row (would always show 0%, duplicate bending).
  // For cantilever/fp/ff the critical section has significant shear — show the check.
  if (VEd_interaction > 0) {
    checks.push(
      makeCheckQty(
        'interaction',
        'Interacción M-V (CE Anejo 22 §6.2.8)',
        inp.MEd,
        Mv_Rd,
        'moment',
        'CE Anejo 22 §6.2.8 — Interacción cortante y flexión',
      ),
    );
  }

  // Aviso si Lcr pasa de la natural del esquema, casi siempre una errata de
  // entrada (el resultado queda del lado seguro): L, o 2L en ménsula, que es
  // la que pone el propio módulo. Hasta el 2026-09-28 se comparaba siempre con
  // L y TODA ménsula salía con «REVISAR». +1 mm por el redondeo de la auto.
  const lcrFactor = BEAM_CASES[inp.beamType].Lcr_factor;
  const lcrNatural = lcrFactor * inp.L;
  if (inp.Lcr > lcrNatural + 1) {
    checks.push(
      checkNeutral(
        'lcr-warning',
        `Lcr (${dec((inp.Lcr / 1000), 2)} m) > ${lcrFactor === 2 ? '2L' : 'L'} (${dec((lcrNatural / 1000), 2)} m) — verificar longitud de pandeo`,
        'REVISAR',
        'CE Anejo 22 §6.3.2 — Pandeo lateral torsional',
      ),
    );
  }

  // Con momentos en los apoyos, junto a ellos se comprime el ala inferior, que
  // el forjado no sujeta. Una Lcr menor que la natural sólo vale si también esa
  // ala está arriostrada, y el módulo no lo puede saber.
  if (inp.beamType !== 'ss' && section.kind === 'I' && inp.Lcr < lcrNatural - 1) {
    checks.push(
      checkNeutral(
        'lcr-ala-inferior',
        `Lcr (${dec((inp.Lcr / 1000), 2)} m) vale si el arriostramiento sujeta también el ala inferior, comprimida junto al empotramiento`,
        'REVISAR',
        'CE Anejo 22 §6.3.2 — Pandeo lateral torsional',
      ),
    );
  }

  // Apoyo simple de extremo: el alma sin rigidizador recibe la reacción como
  // carga concentrada (CE Anejo 25 §6). El módulo no pide la entrega; dice la que
  // hace falta.
  if ((inp.beamType === 'ss' || inp.beamType === 'fp') && section.kind === 'I' && inp.VEd > 0) {
    const ss = entregaSinRigidizador(section, fy, inp.VEd);
    checks.push(
      checkNeutral(
        'apoyo-extremo',
        ss === null
          ? `Apoyo de extremo: el alma no resiste la reacción de ${dec(inp.VEd, 0)} kN sin rigidizador; hay que disponerlo y calcularlo`
          : `Apoyo de extremo sin rigidizador: válido con una entrega de ${ss} mm o más; con menos, disponer rigidizador`,
        'ALCANCE',
        'CE Anejo 25 §6 — Resistencia a cargas transversales',
      ),
    );
  }

  // Cita el método realmente implementado: caso laminados de EC3/CE Anejo 22
  // §6.3.2.3 (λLT,0=0.4, β=0.75, curvas Tabla 6.5), no el método general del
  // CTE DB-SE-A §6.3.2 (λLT,0=0.2, β=1), que daría χLT menores (auditoría #73).
  checks.push(
    makeCheckQty(
      'ltb',
      'Pandeo lateral Mb,Rd (CE Anejo 22 §6.3.2.3)',
      inp.MEd,
      Mb_Rd,
      'moment',
      'CE Anejo 22 §6.3.2.3 — Pandeo lateral torsional (LTB), secciones laminadas',
    ),
  );

  checks.push(
    check(
      'deflection',
      'Flecha δmax (CTE DB-SE §4.3.3)',
      delta_max,
      delta_adm,
      `${dec(delta_max, 1)} mm`,
      `${luzLimites}/${inp.deflLimit} = ${dec(delta_adm, 1)} mm`,
      articuloFlecha(luzLimites),
    ),
  );

  // 12. Governing check
  const etas = {
    bending: eta_M,
    shear: eta_V,
    interaction: eta_MV,
    ltb: eta_LTB,
    deflection: eta_delta,
  } as const;

  let governing: SteelBeamResult['governing'] = 'bending';
  let utilization = 0;
  for (const [key, val] of Object.entries(etas)) {
    if (val > utilization) {
      utilization = val;
      governing = key as keyof typeof etas;
    }
  }

  return {
    valid: true,
    profile,
    section,
    sectionClass,
    Mc_Rd, eta_M,
    Av, Vc_Rd, Vb_Rd, eta_V,
    VEd_interaction, rho, Mv_Rd, eta_MV,
    Mcr, lambda_LT, chi_LT, Mb_Rd, eta_LTB,
    delta_max, delta_adm, eta_delta, luzLimites,
    governing,
    utilization,
    checks,
    detalle: {
      fy,
      eps: Math.sqrt(235 / fy),
      W_bend,
      plastico: sectionClass <= 2,
      partes: section.piezasClase(fy, 'bending'),
      mcr: section.kind === 'I' ? terminosMcr(section, inp.Lcr, C1, C2, zg) : null,
      alphaLT: Number.isFinite(αLT) ? αLT : null,
      chiNecesario: (inp.MEd * γM1 * 1e6) / (W_bend * fy),
    },
  };
}

/**
 * Abolladura de las almas por cortante, sin rigidizadores (CE Anejo 25 §5.2 y
 * §5.3), en kN; null si hw/t ≤ 72·ε (Anejo 22, ec. 6.22). Con η = 1, que la nota
 * del 6.2.6(6) da como valor conservador, y sin contar las alas.
 */
export function abolladuraPorCortante(section: ColumnBeamSection, fy: number): number | null {
  if (section.kind === 'CHS') return null;
  const ε = Math.sqrt(235 / fy);
  const hw = section.h - 2 * section.tf;
  const esb = hw / section.tw;
  if (!(esb > 72 * ε)) return null;
  const lambda_w = esb / (86.4 * ε);
  const chi_w = Math.min(1, 0.83 / lambda_w);
  const almas = section.kind === 'I' ? 1 : 2;
  return (almas * chi_w * fy * hw * section.tw) / (Math.sqrt(3) * γM1) / 1000;
}

/**
 * Resistencia del alma a la reacción en un apoyo de extremo, kN: tipo (c) de la
 * figura A25.6.1, sin vuelo tras el apoyo (c = 0) y con el mismo fy en alas y alma.
 */
export function resistenciaApoyoExtremo(section: ColumnBeamSection, fy: number, ss: number): number {
  const { b, tf, tw } = section;
  const hw = section.h - 2 * tf;
  const kF = Math.min(6, 2 + (6 * ss) / hw);
  const Fcr = (0.9 * kF * E * tw ** 3) / hw;
  const m1 = b / tw;
  const le = Math.min((kF * E * tw ** 2) / (2 * fy * hw), ss);
  const ancho = (m2: number) => Math.min(
    ss + 2 * tf * (1 + Math.sqrt(m1 + m2)),
    le + tf * Math.sqrt(m1 / 2 + (le / tf) ** 2 + m2),
    le + tf * Math.sqrt(m1 + m2),
  );
  const esbeltez = (l: number) => Math.sqrt((l * tw * fy) / Fcr);
  // m2 sólo cuenta si λ̄F > 0,5.
  let ly = ancho(0.02 * (hw / tf) ** 2);
  if (esbeltez(ly) <= 0.5) ly = ancho(0);
  return (Math.min(1, 0.5 / esbeltez(ly)) * ly * tw * fy) / γM1 / 1000;
}

/** Entrega mínima (múltiplo de 10 mm, desde 50) con la que el alma resiste R sin
 *  rigidizador; null si no le basta ni una entrega igual al canto del alma. */
export function entregaSinRigidizador(section: ColumnBeamSection, fy: number, R: number): number | null {
  const hw = section.h - 2 * section.tf;
  for (let ss = 50; ss <= hw; ss += 10) {
    if (resistenciaApoyoExtremo(section, fy, ss) >= R) return ss;
  }
  return null;
}

/**
 * Los términos de la ecuación F.2 por separado, con la misma cuenta que
 * `ISectionAdapter.computeMcr`: C1 · euler · brazo es su Mcr.
 */
function terminosMcr(section: ColumnBeamSection, Lcr: number, C1: number, C2: number, zg: number): TerminosMcr {
  const Iz = section.Iz * 1e4, It = section.It * 1e4, Iw = section.Iw * 1e6;
  const eulerN = (Math.PI * Math.PI * E * Iz) / (Lcr * Lcr);
  const alabeo = Iw / Iz;
  const torsion = (Lcr * Lcr * G * It) / (Math.PI * Math.PI * E * Iz);
  const alturaCarga = C2 * zg;
  const brazo = Math.sqrt(alabeo + torsion + alturaCarga * alturaCarga) - alturaCarga;
  return { C1, C2, zg, euler: eulerN / 1000, alabeo, torsion, alturaCarga, brazo };
}

/**
 * χLT del caso laminados (A22 6.3.2.3: λ̄LT,0 = 0,4 y β = 0,75) para una
 * esbeltez y un αLT. Es la curva que el lienzo dibuja: la misma función.
 */
export function chiVuelco(lambda: number, alphaLT: number): number {
  const λLT_0 = 0.4;
  const β = 0.75;
  if (!(lambda > λLT_0)) return 1.0;
  const Φ_LT = 0.5 * (1 + alphaLT * (lambda - λLT_0) + β * lambda ** 2);
  const disc = Math.max(0, Φ_LT ** 2 - β * lambda ** 2);
  // Tope adicional χLT ≤ 1/λ̄² de la ec. 6.57 (auditoría #63): con β=0.75 la
  // fórmula puede superar el límite elástico Mcr (χ > 1/λ̄² ⇒ Mb,Rd > Mcr).
  return Math.min(1.0, 1.0 / lambda ** 2, 1.0 / (Φ_LT + Math.sqrt(disc)));
}

/**
 * La Lcr con la que el vuelco agotaría la viga (MEd = Mb,Rd), mm: el mismo
 * cálculo con otra Lcr, por bisección. Infinity si no agota ni con 40 m; null
 * si la sección no vuelca (cerrada) o el cálculo no es válido. Es lo que
 * responde «¿cada cuánto hay que arriostrar?», que la tabla no dice.
 */
export function lcrLimiteVuelco(inp: SteelBeamInputs): number | null {
  const base = calcSteelBeam(inp);
  if (!base.valid || base.section?.kind !== 'I') return null;
  const eta = (lcr: number) => calcSteelBeam({ ...inp, Lcr: lcr }).eta_LTB;
  let a = 50;
  let b = 40000;
  if (eta(b) < 1) return Infinity;
  if (eta(a) >= 1) return 0;
  for (let i = 0; i < 60 && b - a > 0.5; i++) {
    const m = (a + b) / 2;
    if (eta(m) < 1) a = m; else b = m;
  }
  return a;
}

/**
 * Luz con la que se toma la flecha admisible L/n: L, o 2L en voladizo. El DB SE
 * 4.3.3.1(4) aplica los límites «entre dos puntos cualesquiera de la planta,
 * tomando como luz el doble de la distancia entre ellos»; en un voladizo el
 * empotramiento y la punta están a L. La usan el cálculo, el panel de datos y
 * el dibujo, para que los tres digan lo mismo.
 */
export function luzDeLimites(beamType: BeamType): 'L' | '2L' {
  return beamType === 'cantilever' ? '2L' : 'L';
}

/** Referencia de la fila de flecha, con la luz que se ha usado. */
export function articuloFlecha(luz: 'L' | '2L'): string {
  return `CTE DB-SE §4.3.3 — Estados límite de servicio. Flechas${luz === '2L' ? '; voladizo: luz 2L (4.3.3.1(4))' : ''}`;
}

// ── Leyes de la viga, para dibujarlas ───────────────────────────────────────

export interface ReaccionVigaAcero {
  id: 'left' | 'right';
  empotrada: boolean;
  /** Reacción de cálculo (ELU) y sus partes características, kN. */
  R_d: number;
  R_G: number;
  R_Q: number;
  /** En un empotramiento, el momento: de cálculo y característicos, kNm. */
  M_d?: number;
  M_G?: number;
  M_Q?: number;
}

export interface LeyesVigaAcero {
  /** Luz, m. */
  L: number;
  /** Carga de cálculo, kN/m. */
  wEd: number;
  /** Cortante de cálculo en x (m desde el extremo izquierdo), kN. */
  V: (x: number) => number;
  /** Flector de cálculo en x, kNm; positivo con la cara inferior traccionada. */
  M: (x: number) => number;
  /** Sección de MEd, m (en la biempotrada, el apoyo izquierdo; el derecho vale lo mismo). */
  xM: number;
  reacciones: ReaccionVigaAcero[];
  /** Deformada normalizada a 1 en su máximo. */
  forma: (x: number) => number;
  /** Dónde está el máximo de la flecha, m. */
  xFlecha: number;
  /** Las dos partes de δmax: la permanente y la variable (con su ψ), mm. */
  delta_G: number;
  delta_Q: number;
}

/**
 * Las leyes de la combinación ELU, las reacciones con su parte permanente y
 * variable y la flecha partida, para el esquema de un vano con carga
 * repartida. Son las fórmulas de `BEAM_CASES` escritas en cada sección: el
 * máximo de M es el MEd del cálculo y δG + δQ su δmax (lo comprueba un test).
 * Devuelve null si el resultado no es válido.
 */
export function leyesVigaAcero(inp: SteelBeamInputs, lg: LoadGenResult, r: SteelBeamResult): LeyesVigaAcero | null {
  if (!r.valid || !r.section || !(inp.L > 0)) return null;
  const bt = inp.beamType;
  const spec = BEAM_CASES[bt];
  const L = inp.L / 1000;
  const w = lg.wEd;
  const V = (x: number) => (bt === 'cantilever' ? w * (L - x) : bt === 'fp' ? w * ((5 * L) / 8 - x) : w * (L / 2 - x));
  const M = (x: number) => {
    if (bt === 'ss') return (w * x * (L - x)) / 2;
    if (bt === 'cantilever') return (-w * (L - x) ** 2) / 2;
    if (bt === 'fp') return (-w * L * L) / 8 + (5 * w * L * x) / 8 - (w * x * x) / 2;
    return (-w * L * L) / 12 + (w * L * x) / 2 - (w * x * x) / 2;
  };
  const reac = (q: number): { R: [number, number | null]; M: [number | null, number | null] } => {
    if (bt === 'ss') return { R: [(q * L) / 2, (q * L) / 2], M: [null, null] };
    if (bt === 'cantilever') return { R: [q * L, null], M: [(q * L * L) / 2, null] };
    if (bt === 'fp') return { R: [(5 * q * L) / 8, (3 * q * L) / 8], M: [(q * L * L) / 8, null] };
    return { R: [(q * L) / 2, (q * L) / 2], M: [(q * L * L) / 12, (q * L * L) / 12] };
  };
  const d = reac(w), g = reac(lg.Gk_line), q = reac(lg.Qk_line);
  const reacciones: ReaccionVigaAcero[] = [];
  (['left', 'right'] as const).forEach((id, i) => {
    const R = d.R[i];
    if (R === null) return;
    const Md = d.M[i];
    reacciones.push({
      id, empotrada: Md !== null, R_d: R, R_G: g.R[i] as number, R_Q: q.R[i] as number,
      ...(Md !== null ? { M_d: Md, M_G: g.M[i] as number, M_Q: q.M[i] as number } : {}),
    });
  });
  // Deformadas elásticas del vano bajo carga repartida, con t = x/L.
  const tFp = (15 - Math.sqrt(33)) / 16;
  const fp = (t: number) => t * t * (1 - t) * (3 - 2 * t);
  const formaT: (t: number) => number =
    bt === 'ss' ? (t) => ((t - 2 * t ** 3 + t ** 4) * 16) / 5
      : bt === 'ff' ? (t) => 16 * t * t * (1 - t) ** 2
        : bt === 'cantilever' ? (t) => (6 * t * t - 4 * t ** 3 + t ** 4) / 3
          : (t) => fp(t) / fp(tFp);
  const tMax = bt === 'cantilever' ? 1 : bt === 'fp' ? tFp : 0.5;
  // δ = k·Mser·L²/(E·Iy), con el Mser de cada parte.
  const EIy = E * r.section.Iy * 1e4;
  const delta = (qLinea: number) => (spec.k_defl * spec.MEd(qLinea, L) * 1e6 * inp.L ** 2) / EIy;
  return {
    L, wEd: w, V, M,
    xM: bt === 'ss' ? L / 2 : 0,
    reacciones,
    forma: (x: number) => formaT(Math.min(Math.max(x / L, 0), 1)),
    xFlecha: tMax * L,
    delta_G: delta(lg.Gk_line),
    delta_Q: delta(lg.psi * lg.Qk_line),
  };
}
