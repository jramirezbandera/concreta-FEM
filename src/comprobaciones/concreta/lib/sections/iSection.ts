// I-section adapter (IPE / HEA / HEB / IPN) — wraps the steel-profile catalog
// and encodes EC3 classification, buckling curves, and LTB behaviour for
// rolled open symmetric I/H profiles.

import type {
  SectionGeometry,
  ColumnBeamSection,
  CrossSectionPrimitives,
  ReducedMoments,
  ClassifyMode,
  CombinedClassifyOpts,
  PiezaClase,
} from './types.ts';
import { getProfile, type SteelProfile } from '../../data/steelProfiles.ts';

type SteelTipo = 'IPE' | 'HEA' | 'HEB' | 'IPN';

/** EC3 Table 5.2 limits for outstand flange in pure compression. */
const FLANGE_COMP_LIMITS = [9, 10, 14] as const;  // c/(t·ε)
/** EC3 Table 5.2 limits for internal web in pure compression. */
const WEB_COMP_LIMITS = [33, 38, 42] as const;
/** EC3 Table 5.2 limits for internal web in pure bending. */
const WEB_BEND_LIMITS = [72, 83, 124] as const;

function classifyElement(cOverTEps: number, limits: readonly [number, number, number]): 1 | 2 | 3 | 4 {
  if (cOverTEps <= limits[0]) return 1;
  if (cOverTEps <= limits[1]) return 2;
  if (cOverTEps <= limits[2]) return 3;
  return 4;
}

export class ISectionAdapter implements ColumnBeamSection {
  readonly kind = 'I' as const;
  readonly label: string;

  readonly A: number;
  readonly Iy: number;
  readonly Iz: number;
  readonly Wpl_y: number;
  readonly Wpl_z: number;
  readonly Wel_y: number;
  readonly Wel_z: number;
  readonly It: number;
  readonly Iw: number;

  readonly h: number;
  readonly b: number;
  readonly tf: number;
  readonly tw: number;
  readonly r: number;

  /** Underlying catalog record — exposed for callers that need it. */
  readonly profile: SteelProfile;

  constructor(profile: SteelProfile) {
    this.profile = profile;
    this.label = profile.label;
    this.A = profile.A;
    this.Iy = profile.Iy;
    this.Iz = profile.Iz;
    this.Wpl_y = profile.Wpl_y;
    // Wpl_z / Wel_z aren't carried by the catalog — derived from geometry.
    this.Wpl_z = wplZForI(profile);
    this.Wel_y = profile.Wel_y;
    this.Wel_z = welZForI(profile);
    this.It = profile.It;
    this.Iw = profile.Iw;
    this.h = profile.h;
    this.b = profile.b;
    this.tf = profile.tf;
    this.tw = profile.tw;
    this.r = profile.r;
  }

  classify(fy: number, mode: ClassifyMode = 'compression', opts?: CombinedClassifyOpts): number {
    return Math.max(...this.piezasClase(fy, mode, opts).map((p) => p.clase));
  }

  piezasClase(fy: number, mode: ClassifyMode = 'compression', opts?: CombinedClassifyOpts): PiezaClase[] {
    const eps = Math.sqrt(235 / fy);
    const c_f = (this.b - this.tw - 2 * this.r) / 2;
    const c_w = this.h - 2 * this.tf - 2 * this.r;
    // Flange: pure-compression outstand limits — conservative for any moment sign.
    const vF = c_f / (this.tf * eps);
    const ala: PiezaClase = {
      id: 'ala', c: c_f, t: this.tf, esbeltez: vF, limites: [...FLANGE_COMP_LIMITS],
      clase: classifyElement(vF, FLANGE_COMP_LIMITS), reparto: 'compresion',
    };

    if (mode === 'combined' && opts) {
      // EC3 Tab 5.2 «parts in bending and compression» (auditoría #91):
      // límites del alma con la distribución REAL N+M — α plástica para
      // clase 1/2, ψ elástica para clase 3. Con α=1/ψ=1 se reduce a los
      // límites de compresión pura (33/38/42); con α=0.5/ψ=−1, a flexión
      // pura (72/83/124). Evita rechazar como clase 4 perfiles que solo lo
      // serían en compresión pura (p.ej. todos los IPE≥300 en S355).
      const a = Math.min(1, Math.max(0, opts.alphaWeb));
      const psi = Math.min(1, Math.max(-3, opts.psiWeb));
      const lim1 = a > 0.5 ? (396 * eps) / (13 * a - 1) : (36 * eps) / Math.max(a, 1e-6);
      const lim2 = a > 0.5 ? (456 * eps) / (13 * a - 1) : (41.5 * eps) / Math.max(a, 1e-6);
      const lim3 = psi > -1
        ? (42 * eps) / (0.67 + 0.33 * psi)
        : 62 * eps * (1 - psi) * Math.sqrt(-psi);
      const ct = c_w / this.tw;
      const alma: PiezaClase = {
        id: 'alma', c: c_w, t: this.tw, esbeltez: ct / eps, limites: [lim1 / eps, lim2 / eps, lim3 / eps],
        clase: ct <= lim1 ? 1 : ct <= lim2 ? 2 : ct <= lim3 ? 3 : 4, reparto: 'combinado', alfa: a, psi,
      };
      return [ala, alma];
    }
    const webLimits = mode === 'bending' ? WEB_BEND_LIMITS : WEB_COMP_LIMITS;
    const vW = c_w / (this.tw * eps);
    return [ala, {
      id: 'alma', c: c_w, t: this.tw, esbeltez: vW, limites: [...webLimits],
      clase: classifyElement(vW, webLimits), reparto: mode === 'bending' ? 'flexion' : 'compresion',
    }];
  }

  getBucklingAlpha(): { alpha_y: number; alpha_z: number } {
    // CE Anejo 22 §6.3.1.2 Tabla 6.2 (S275/S355) — rolled I/H:
    //   h/b > 1.2 and tf ≤ 40mm → curve a (y) / curve b (z)
    //   h/b ≤ 1.2 and tf ≤ 100mm → curve b (y) / curve c (z)
    // IPE is always slender (h/b > 1) and treated with curve a/b.
    const hb = this.h / this.b;
    const isSlender = this.profile.tipo === 'IPE' || hb > 1.2;
    return isSlender
      ? { alpha_y: 0.21, alpha_z: 0.34 }  // curve a / curve b
      : { alpha_y: 0.34, alpha_z: 0.49 }; // curve b / curve c
  }

  getLTBAlpha(): number {
    // CE Anejo 22 §6.3.2.3 Tabla 6.5 — rolled I/H:
    //   h/b ≤ 2 → curve b (α = 0.34)
    //   h/b > 2 → curve c (α = 0.49)
    return this.h / this.b <= 2 ? 0.34 : 0.49;
  }

  shearAreaZ(): number {
    // CE Anejo 22 §6.2.6(3)(a) — rolled I/H, load parallel to web, with the
    // η·hw·tw floor (η = 1). Formula moved verbatim from calcSteelBeam.
    const A_mm2 = this.A * 100;
    const Av = A_mm2 - 2 * this.b * this.tf + (this.tw + 2 * this.r) * this.tf;
    return Math.max(Av, this.tw * (this.h - 2 * this.tf));
  }

  computeMcr(Lcr: number, C1: number, E: number, G: number, C2 = 0, zg = 0): number {
    // EC3 Eq. F.2 — LTB formula for doubly-symmetric sections, with the
    // load-height term C2·zg (auditoría #61): for transverse loads applied
    // above the shear centre (zg > 0, e.g. gravity UDL on the top flange,
    // destabilizing) Mcr = C1·(π²EIz/L²)·[√(Iw/Iz + L²GIt/(π²EIz) + (C2·zg)²) − C2·zg].
    // With C2=0 or zg=0 it reduces to the classical shear-centre formula.
    const Iz_mm4 = this.Iz * 1e4;
    const It_mm4 = this.It * 1e4;
    const Iw_mm6 = this.Iw * 1e6;
    const L = Lcr;
    const factor1 = (Math.PI * Math.PI * E * Iz_mm4) / (L * L);  // N
    const term2 = Iw_mm6 / Iz_mm4 + (L * L * G * It_mm4) / (Math.PI * Math.PI * E * Iz_mm4);
    if (!(term2 > 0) || !isFinite(term2)) return Infinity;
    const czg = C2 * zg;  // mm
    return (C1 * factor1 * (Math.sqrt(term2 + czg * czg) - czg)) / 1e6; // N·mm → kNm
  }

  reduceDesignMoments(My: number, Mz: number): ReducedMoments {
    return { My, Mz };
  }

  getPrimitives(): CrossSectionPrimitives {
    // Centre the I-section on the centroid. +x right, +y down; h vertical.
    const { h, b, tf, tw } = this;
    const hx = b / 2;
    const hy = h / 2;
    return {
      kind: 'I',
      shapes: [
        // Top flange
        { type: 'rect', x: -hx, y: -hy, w: b, h: tf },
        // Bottom flange
        { type: 'rect', x: -hx, y: hy - tf, w: b, h: tf },
        // Web
        { type: 'rect', x: -tw / 2, y: -hy + tf, w: tw, h: h - 2 * tf },
      ],
      bbox: { minX: -hx, minY: -hy, maxX: hx, maxY: hy },
    };
  }
}

// ─── Helpers — Wpl_z / Wel_z for I-section when not on catalog ────────────────
// Derived from steelColumns.ts to keep numerical compatibility.

function wplZForI(p: SteelProfile): number {
  // Wpl_z for I-section (plastic modulus about weak axis)
  //   = 2 · [b²·tf/4] + tw·(h−2tf)²·tw/4 … simplified standard expression:
  //   = b²·tf/2 + (h−2tf)·tw²/4
  // Units: mm³; divide by 1000 → cm³.
  const h = p.h, b = p.b, tf = p.tf, tw = p.tw;
  const wpl_mm3 = (b * b * tf) / 2 + ((h - 2 * tf) * tw * tw) / 4;
  return wpl_mm3 / 1000;
}

function welZForI(p: SteelProfile): number {
  // Wel_z = Iz / (b/2) — Iz in cm⁴, b/2 in cm → cm³.
  return (p.Iz * 2) / (p.b / 10);
}

/** Factory helper used by callers that still key by (tipo, size). */
export function makeISectionBySize(tipo: SteelTipo, size: number): ISectionAdapter | undefined {
  const p = getProfile(tipo, size);
  return p ? new ISectionAdapter(p) : undefined;
}

// Re-export SectionGeometry type path for convenience.
export type { SectionGeometry };
