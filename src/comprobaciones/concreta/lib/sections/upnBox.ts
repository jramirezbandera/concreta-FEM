// 2UPN closed box adapter — dos UPN ENFRENTADOS formando un cajón rectangular
// cerrado: las almas quedan FUERA (paredes izquierda y derecha, canto h) y las
// alas apuntan hacia dentro y se sueldan punta con punta en el centro, sin
// separación. Cajón: H = h_UPN, B = 2·b_UPN.
//
// OJO, no es la otra disposición: dos UPN «adosados» (almas juntas, alas hacia
// fuera) son una sección DISTINTA, con la misma A y la misma Iy pero una Iz
// entre un 62 % y un 80 % menor. Esta cabecera decía «welded web-to-web», que
// describe justo esa otra, mientras el cálculo y el dibujo hacían el cajón
// (corregido 2026-09-24). La distancia al eje de la fórmula de Iz, (b_upn − e1),
// es la que distingue una de la otra.
//
// Sin vuelco lateral (sección cerrada → Iw = 0 y domina la torsión de
// St. Venant), curva de pandeo b en los dos ejes.

import type {
  ColumnBeamSection,
  CrossSectionPrimitives,
  PiezaClase,
  ReducedMoments,
} from './types.ts';
import { buildUPNBox, type UPNBoxProfile } from '../../data/steelProfiles.ts';

// 2UPN box: both web and flange become internal (closed box) → Tab 5.2 internal limits.
const INTERNAL_COMP_LIMITS = [33, 38, 42] as const;

function classifyElement(cOverTEps: number, limits: readonly [number, number, number]): 1 | 2 | 3 | 4 {
  if (cOverTEps <= limits[0]) return 1;
  if (cOverTEps <= limits[1]) return 2;
  if (cOverTEps <= limits[2]) return 3;
  return 4;
}

export class UPNBoxAdapter implements ColumnBeamSection {
  readonly kind = '2UPN' as const;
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

  /** Underlying box record — exposed for callers that need b_upn etc. */
  readonly box: UPNBoxProfile;

  constructor(box: UPNBoxProfile) {
    this.box = box;
    this.label = `2UPN ${box.size}`;
    this.A = box.A;
    this.Iy = box.Iy;
    this.Iz = box.Iz;
    this.Wpl_y = box.Wpl_y;
    this.Wpl_z = box.Wpl_z;
    this.Wel_y = box.Wel_y;
    this.Wel_z = welZForBox(box);
    this.It = box.It;
    this.Iw = 0;
    this.h = box.h;
    this.b = box.b;  // 2 · b_upn
    this.tf = box.tf;
    this.tw = box.tw;
    this.r = 0;
  }

  classify(fy: number, _mode: 'compression' | 'bending' | 'combined' = 'compression'): number {
    void _mode;
    return Math.max(...this.piezasClase(fy).map((p) => p.clase));
  }

  piezasClase(fy: number, _mode: 'compression' | 'bending' | 'combined' = 'compression'): PiezaClase[] {
    // Box elements are INTERNAL (both faces welded) except the UPN flange tips.
    // Conservative approach (matches existing steelColumns.ts):
    //   - treat both web c/t and flange c/t against INTERNAL limits
    //     (box is axially symmetric, mode has no practical effect under M+N).
    void _mode;
    const eps = Math.sqrt(235 / fy);
    const c_w = Math.max(0, this.h - 2 * this.tf);
    const c_f = Math.max(0, this.b - 2 * this.tw);  // internal distance between webs
    const vW = c_w / (this.tw * eps);
    const vF = c_f / (this.tf * eps);
    return [
      { id: 'almas', c: c_w, t: this.tw, esbeltez: vW, limites: [...INTERNAL_COMP_LIMITS], clase: classifyElement(vW, INTERNAL_COMP_LIMITS), reparto: 'compresion' },
      { id: 'alas', c: c_f, t: this.tf, esbeltez: vF, limites: [...INTERNAL_COMP_LIMITS], clase: classifyElement(vF, INTERNAL_COMP_LIMITS), reparto: 'compresion' },
    ];
  }

  getBucklingAlpha(): { alpha_y: number; alpha_z: number } {
    // Welded / rolled box — curve b both axes per EC3 Tab 6.2.
    return { alpha_y: 0.34, alpha_z: 0.34 };
  }

  getLTBAlpha(): number {
    return NaN;  // LTB doesn't apply to closed sections
  }

  shearAreaZ(): number {
    // Two webs (one per UPN channel), each (h − 2·tf) × tw — CE Anejo 22
    // §6.2.6(3), suma de almas de un cajón soldado.
    return 2 * (this.h - 2 * this.tf) * this.tw;
  }

  computeMcr(_Lcr: number, _C1: number, _E: number, _G: number): number {
    // Closed section: Iw = 0, torsional stiffness GIt very large. Mcr → ∞
    // (numerically very large), so λ̄_LT = √(Wpl·fy / Mcr) → 0 → χ_LT = 1.
    void _Lcr; void _C1; void _E; void _G;
    return Infinity;
  }

  reduceDesignMoments(My: number, Mz: number): ReducedMoments {
    return { My, Mz };
  }

  getPrimitives(): CrossSectionPrimitives {
    // Render as two facing UPN channels. Origin at centroid.
    const { h, b, tf, tw, box } = this;
    const hx = b / 2;
    const hy = h / 2;
    const half_b_upn = box.b_upn;
    // Left UPN: web at left, flanges extend right
    // Right UPN: web at right, flanges extend left
    return {
      kind: '2UPN',
      shapes: [
        // Left UPN web
        { type: 'rect', x: -hx, y: -hy, w: tw, h: h },
        // Left UPN top flange
        { type: 'rect', x: -hx, y: -hy, w: half_b_upn, h: tf },
        // Left UPN bottom flange
        { type: 'rect', x: -hx, y: hy - tf, w: half_b_upn, h: tf },
        // Right UPN web
        { type: 'rect', x: hx - tw, y: -hy, w: tw, h: h },
        // Right UPN top flange
        { type: 'rect', x: 0, y: -hy, w: half_b_upn, h: tf },
        // Right UPN bottom flange
        { type: 'rect', x: 0, y: hy - tf, w: half_b_upn, h: tf },
        // Weld lines at centre junction (inside top flange)
        { type: 'line', x1: 0, y1: -hy + 2, x2: 0, y2: -hy + tf - 2, dashed: true },
        // Weld lines at centre junction (inside bottom flange)
        { type: 'line', x1: 0, y1: hy - tf + 2, x2: 0, y2: hy - 2, dashed: true },
      ],
      bbox: { minX: -hx, minY: -hy, maxX: hx, maxY: hy },
    };
  }
}

function welZForBox(box: UPNBoxProfile): number {
  // Wel_z = Iz_box / b_upn — extreme fibre is at b_upn from the centroid.
  const b_upn_cm = box.b_upn / 10;
  return b_upn_cm > 0 ? box.Iz / b_upn_cm : 0;
}

export function makeUPNBoxBySize(size: number): UPNBoxAdapter | undefined {
  const box = buildUPNBox(size);
  return box ? new UPNBoxAdapter(box) : undefined;
}
