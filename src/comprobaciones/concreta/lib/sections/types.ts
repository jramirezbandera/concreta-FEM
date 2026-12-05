// Polymorphic cross-section abstraction — two tiers:
//
//   SectionGeometry      — pure geometry + visual primitives, shared by all
//                          consumers that only need physical properties
//                          (compositeSection, anchorPlate).
//
//   ColumnBeamSection    — extends SectionGeometry with EC3 column/beam
//                          behavior: classification, buckling curves, LTB,
//                          Mcr, and moment reduction for biaxial interaction.
//                          Used by steelColumns and steelBeams.
//
// CHS (circular hollow section): no LTB (computeMcr returns Infinity; the
// Euler formula with Iw=0 and closed-tube It gives λ̄_LT → 0 → χ_LT = 1),
// single buckling curve per process (a for EN 10210 hot-finished, c for
// EN 10219 cold-formed), and biaxial moment interaction uses
// M_res = √(My² + Mz²) because CHS is axially symmetric.

/** Discriminant for each concrete section type. */
export type SectionKind = 'I' | '2UPN' | 'CHS' | 'RHS';

/** Pure visual primitives — SVG renderer composes labels/dim-arrows itself. */
export interface CrossSectionPrimitives {
  kind: SectionKind;
  /**
   * All coordinates in mm, origin at cross-section centroid. +x along weak
   * axis (plate_b direction), +y downward along strong axis (plate_a / h).
   * Bounding box is derived from the section's h × b.
   */
  shapes: Shape[];
  /** Real-world bbox in mm — viewport fit by the renderer. */
  bbox: { minX: number; minY: number; maxX: number; maxY: number };
}

export type Shape =
  | { type: 'rect'; x: number; y: number; w: number; h: number }
  | { type: 'circle'; cx: number; cy: number; r: number }
  | { type: 'ring'; cx: number; cy: number; rOuter: number; rInner: number }
  | { type: 'line'; x1: number; y1: number; x2: number; y2: number; dashed?: boolean };

/** Base interface — pure physical geometry. */
export interface SectionGeometry {
  readonly kind: SectionKind;
  /** Short human label, e.g. "HEB 200", "2UPN 200", "CHS 168.3×8 (10210)". */
  readonly label: string;

  // Section properties (standard units)
  readonly A: number;      // cm²
  readonly Iy: number;     // cm⁴ — strong axis (major)
  readonly Iz: number;     // cm⁴ — weak axis (minor)
  readonly Wpl_y: number;  // cm³
  readonly Wpl_z: number;  // cm³
  readonly Wel_y: number;  // cm³
  readonly Wel_z: number;  // cm³
  readonly It: number;     // cm⁴ — Saint-Venant torsional constant
  readonly Iw: number;     // cm⁶ — warping constant (0 for closed / CHS)

  // Bounding box / equivalent element thicknesses (mm)
  readonly h: number;      // overall height parallel to strong axis (= D for CHS)
  readonly b: number;      // overall width parallel to weak axis  (= D for CHS)
  readonly tf: number;     // flange thickness (= t for CHS, = UPN tf for 2UPN)
  readonly tw: number;     // web thickness    (= t for CHS)
  readonly r: number;      // fillet radius (0 for CHS)

  /**
   * SOLO `kind: 'RHS'` — designación SHS (tubo cuadrado). La declara quien
   * construye la sección; las geometrías planas que no la fijan (p.ej. el
   * contorno que arma SteelColumnsSVG) la dejan sin definir y el consumidor
   * cae a h === b. Ninguna otra familia la define.
   */
  readonly isSquare?: boolean;

  /** Returns minimal primitives for the SVG renderer to draw the shape. */
  getPrimitives(): CrossSectionPrimitives;
}

/** Interaction formulation used by the caller when reducing design moments. */
export interface ReducedMoments {
  /** Resistant moment per y axis (kept equal to My_Ed unless collapsed). */
  My: number;
  /** Resistant moment per z axis. */
  Mz: number;
  /**
   * For CHS interaction only: resultant moment √(My² + Mz²) consumed by the
   * single axisymmetric check. For I / 2UPN box this is undefined and the
   * caller uses the classical two-term interaction with My and Mz separately.
   */
  M_res?: number;
}

/**
 * Column/beam-specific behaviour. Extends SectionGeometry so everywhere that
 * needs only geometry (composite / anchor-plate) stays decoupled from these
 * methods.
 */
/** Web stress distribution for `classify(mode='combined')` (EC3 Tab 5.2). */
export interface CombinedClassifyOpts {
  /** Plastic compressed fraction of the web depth α ∈ [0,1] (class 1/2 limits). */
  alphaWeb: number;
  /** Elastic stress ratio ψ = σ_min/σ_max at web ends (class 3 limit). */
  psiWeb: number;
}

export type ClassifyMode = 'compression' | 'bending' | 'combined';

/**
 * Una pieza de la sección frente a la tabla 5.2: lo que la clasifica. Sale del
 * MISMO cálculo que `classify` (que devuelve la peor de ellas), para que el
 * dibujo enseñe qué pieza fija la clase sin repetir los límites.
 */
export interface PiezaClase {
  /** I: `ala` | `alma`; tubo rectangular: `paredes-b` | `paredes-h`; cajón: `alas` | `almas`; circular: `tubo`. */
  id: 'ala' | 'alma' | 'paredes-b' | 'paredes-h' | 'alas' | 'almas' | 'tubo';
  /** Ancho c y espesor t de la pieza, mm (en el tubo circular, D y t). */
  c: number;
  t: number;
  /** c/(t·ε); en el tubo circular D/(t·ε²). */
  esbeltez: number;
  /** Límites de las clases 1, 2 y 3, en la misma escala que `esbeltez`. */
  limites: [number, number, number];
  clase: 1 | 2 | 3 | 4;
  /** Reparto con el que se clasifica la pieza. */
  reparto: 'compresion' | 'flexion' | 'combinado';
  /** Sólo el alma en N + M: fracción comprimida α (plástica) y ψ (elástica). */
  alfa?: number;
  psi?: number;
}

export interface ColumnBeamSection extends SectionGeometry {
  /**
   * CE Anejo 22 §5.5 Table 5.2 classification. Returns 1..4. Input is the yield
   * strength fy in MPa (the method already applies ε = √(235/fy)). The
   * optional `mode` selects web limits: `compression` uses 33/38/42·ε;
   * `bending` uses 72/83/124·ε; `combined` (auditoría #91) interpola con la
   * distribución real N+M del alma vía α (plástica) y ψ (elástica) de
   * `opts`. CHS ignores the mode (D/t limits are axis-independent).
   * Defaults to `compression` for column use.
   */
  classify(fy: number, mode?: ClassifyMode, opts?: CombinedClassifyOpts): number;

  /**
   * Las piezas de la clasificación, cada una con su esbeltez, sus límites y su
   * clase. `classify` devuelve la mayor de estas clases.
   */
  piezasClase(fy: number, mode?: ClassifyMode, opts?: CombinedClassifyOpts): PiezaClase[];

  /**
   * Flexural buckling imperfection factors α per CE Anejo 22 §6.3.1.2 Tab 6.1/6.2.
   * For CHS: both axes share the same curve (a for hot-finished, c for
   * cold-formed). For I: depends on h/b ratio and steel grade. For 2UPN
   * box: curve b both axes. RHS/SHS: a (hot) / c (cold) both axes.
   */
  getBucklingAlpha(): { alpha_y: number; alpha_z: number };

  /**
   * Shear area A_v in mm² for shear parallel to the strong axis (V_z), per
   * CE Anejo 22 §6.2.6(3):
   *   - I laminado: A − 2·b·tf + (tw + 2r)·tf, con suelo η·hw·tw (η = 1).
   *   - RHS/SHS:    A·h/(b + h).
   *   - 2UPN cajón: 2·(h − 2·tf)·tw (suma de almas).
   *   - CHS:        2·A/π.
   */
  shearAreaZ(): number;

  /**
   * LTB imperfection factor α_LT per CE Anejo 22 §6.3.2.3 Tabla 6.5 (rolled I).
   * Returns NaN when LTB does not apply (CHS, 2UPN box, or axisymmetric).
   */
  getLTBAlpha(): number;

  /**
   * Elastic critical moment for lateral-torsional buckling (kNm).
   *   - I-section: classical Eq. F.2 with Iz, It, Iw, and factor C1.
   *   - 2UPN box / CHS: returns Infinity (sentinel) — downstream the
   *     dimensionless slenderness λ̄_LT = √(Wpl·fy / Mcr) → 0 → χ_LT = 1.
   *
   * @param Lcr — unbraced length in mm
   * @param C1  — moment distribution factor (1.0 for uniform moment)
   * @param E   — Young's modulus in MPa
   * @param G   — Shear modulus in MPa
   * @param C2  — load-height factor (optional; 0 = load at shear centre)
   * @param zg  — load application height above shear centre in mm (optional;
   *              +h/2 = top flange, destabilizing for gravity loads)
   */
  computeMcr(Lcr: number, C1: number, E: number, G: number, C2?: number, zg?: number): number;

  /**
   * Hook for the caller to transform biaxial (My_Ed, Mz_Ed) into the form
   * consumed by the interaction check.
   *   - I / 2UPN box: identity (returns {My, Mz}).
   *   - CHS: returns {My: M_res, Mz: 0, M_res} so the two-term interaction
   *     collapses to a single-axis check, matching EC3's treatment of
   *     axisymmetric sections. Wpl_y = Wpl_z already, so the single check
   *     suffices.
   */
  reduceDesignMoments(My: number, Mz: number): ReducedMoments;
}
