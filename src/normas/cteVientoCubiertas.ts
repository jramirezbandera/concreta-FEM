/**
 * Coeficientes de presión exterior del Anejo D.3 del DB SE-AE (abril de 2009) para las fachadas y las cubiertas a
 * un agua y a dos aguas (fase VC, `docs/fem3d/viento-cubiertas.md`): las tablas D.3, D.5 y D.6, su interpolación en
 * la pendiente (D.3-2) y en el área de influencia (D.4).
 *
 * Copiado de Concreta (wh0am1-dev/concreta, commit ab594239): las tablas D.3 y D.6, de
 * `src/lib/acciones/tablasAE.ts`. La D.5 está transcrita aquí de la publicación oficial (p. 31–33). Las tres se
 * vuelven a leer del texto de la norma con `validacion/vc/tablas.ts`.
 *
 * **Dos erratas de la D.5,** que se resuelven con la EN 1991-1-4 (la admite el D.3-6): en la c), la Fsup de 15° con
 * A ≤ 1 m² pone 2,9 sin signo, y es −2,9; en la b), la figura dibuja F y G en el alero bajo, y van en el de
 * barlovento, que es el alto. La figura c) rotula las dos esquinas «Finf»: la de arriba es Fsup.
 */
import { interpolar } from "./cteViento.ts";

/**
 * Una casilla: [succión, presión]. La norma da a veces dos valores de distinto signo («deben considerarse las dos
 * posibilidades», D.3-2), y los ceros, para interpolar cada serie. `null`, la serie no está en la casilla.
 */
export type CeldaCpe = readonly [succion: number | null, presion: number | null];

export interface FilaCpe {
  /** Pendiente, grados. */
  alpha: number;
  /** cpe,10 (A ≥ 10 m²) y cpe,1 (A ≤ 1 m²), en el orden de las zonas. */
  A10: readonly CeldaCpe[];
  A1: readonly CeldaCpe[];
}

export interface TablaCpe {
  zonas: readonly string[];
  filas: readonly FilaCpe[];
}

const s = (...v: number[]): CeldaCpe[] => v.map((x) => [x, null]);
const p = (...v: number[]): CeldaCpe[] => v.map((x) => [null, x]);

/** Tabla D.5 a), viento contra el alero bajo (−45° ≤ θ ≤ 45°). */
export const D5_BAJO: TablaCpe = {
  zonas: ["F", "G", "H"],
  filas: [
    { alpha: 5, A10: [[-1.7, 0], [-1.2, 0], [-0.6, 0]], A1: [[-2.5, 0], [-2, 0], [-1.2, 0]] },
    { alpha: 15, A10: [[-0.9, 0.2], [-0.8, 0.2], [-0.3, 0.2]], A1: [[-2, 0.2], [-1.5, 0.2], [-0.3, 0.2]] },
    { alpha: 30, A10: [[-0.5, 0.7], [-0.5, 0.7], [-0.2, 0.4]], A1: [[-1.5, 0.7], [-1.5, 0.7], [-0.2, 0.4]] },
    { alpha: 45, A10: [[0, 0.7], [0, 0.7], [0, 0.6]], A1: [[0, 0.7], [0, 0.7], [0, 0.6]] },
    { alpha: 60, A10: p(0.7, 0.7, 0.7), A1: p(0.7, 0.7, 0.7) },
    { alpha: 75, A10: p(0.8, 0.8, 0.8), A1: p(0.8, 0.8, 0.8) },
  ],
};

/** Tabla D.5 b), viento contra el alero alto (135° ≤ θ ≤ 225°). */
export const D5_ALTO: TablaCpe = {
  zonas: ["F", "G", "H"],
  filas: [
    { alpha: 5, A10: s(-2.3, -1.3, -0.8), A1: s(-2.5, -2, -1.2) },
    { alpha: 15, A10: s(-2.5, -1.3, -0.9), A1: s(-2.8, -2, -1.2) },
    { alpha: 30, A10: s(-1.1, -0.8, -0.8), A1: s(-2.3, -1.5, -0.8) },
    { alpha: 45, A10: s(-0.6, -0.5, -0.7), A1: s(-1.3, -0.5, -0.7) },
    { alpha: 60, A10: s(-0.5, -0.5, -0.5), A1: s(-1, -0.5, -0.5) },
    { alpha: 75, A10: s(-0.5, -0.5, -0.5), A1: s(-1, -0.5, -0.5) },
  ],
};

/** Tabla D.5 c), viento a lo largo del alero (45° ≤ θ ≤ 135°). */
export const D5_LATERAL: TablaCpe = {
  zonas: ["Finf", "Fsup", "G", "H", "I"],
  filas: [
    { alpha: 5, A10: s(-2.1, -2.1, -1.8, -0.6, -0.5), A1: s(-2.4, -2.6, -2, -1.2, -0.5) },
    { alpha: 15, A10: s(-1.6, -2.4, -1.9, -0.8, -0.7), A1: s(-2.4, -2.9, -2.5, -1.2, -1.2) },
    { alpha: 30, A10: s(-1.3, -2.1, -1.5, -1, -0.8), A1: s(-2, -2.9, -2, -1.3, -1.2) },
    { alpha: 45, A10: s(-1.3, -1.5, -1.4, -1, -0.9), A1: s(-2, -2.4, -2, -1.3, -1.2) },
    { alpha: 60, A10: s(-1.2, -1.2, -1.2, -1, -0.7), A1: s(-2, -2, -2, -1.3, -1.2) },
    { alpha: 75, A10: s(-1.2, -1.2, -1.2, -1, -0.5), A1: s(-2, -2, -2, -1.3, -0.5) },
  ],
};

/** Tabla D.6 a), viento perpendicular a la cumbrera (−45° ≤ θ ≤ 45°). F, G y H, en el faldón de barlovento; I y J, en el de sotavento. */
export const D6_PERPENDICULAR: TablaCpe = {
  zonas: ["F", "G", "H", "I", "J"],
  filas: [
  //                    F             G             H             I             J
  { alpha: -45, A10: [[-0.6, null], [-0.6, null], [-0.8, null], [-0.7, null], [-1, null]],
                A1:  [[-0.6, null], [-0.6, null], [-0.8, null], [-0.7, null], [-1.5, null]] },
  { alpha: -30, A10: [[-1.1, null], [-0.8, null], [-0.8, null], [-0.6, null], [-0.8, null]],
                A1:  [[-2, null],   [-1.5, null], [-0.8, null], [-0.6, null], [-1.4, null]] },
  { alpha: -15, A10: [[-2.5, null], [-1.3, null], [-0.9, null], [-0.5, null], [-0.7, null]],
                A1:  [[-2.8, null], [-2, null],   [-1.2, null], [-0.5, null], [-1.2, null]] },
  { alpha: -5,  A10: [[-2.3, null], [-1.2, null], [-0.8, null], [-0.6, 0.2],  [-0.6, 0.2]],
                A1:  [[-2.5, null], [-2, null],   [-1.2, null], [-0.6, 0.2],  [-0.6, 0.2]] },
  { alpha: 5,   A10: [[-1.7, 0],    [-1.2, 0],    [-0.6, 0],    [-0.6, null], [-0.6, 0.2]],
                A1:  [[-2.5, 0],    [-2, 0],      [-1.2, 0],    [-0.6, null], [-0.6, 0.2]] },
  { alpha: 15,  A10: [[-0.9, 0.2],  [-0.8, 0.2],  [-0.3, 0.2],  [-0.4, 0],    [-1, 0]],
                A1:  [[-2, 0.2],    [-1.5, 0.2],  [-0.3, 0.2],  [-0.4, 0],    [-1.5, 0]] },
  { alpha: 30,  A10: [[-0.5, 0.7],  [-0.5, 0.7],  [-0.2, 0.4],  [-0.4, 0],    [-0.5, 0]],
                A1:  [[-1.5, 0.7],  [-1.5, 0.7],  [-0.2, 0.4],  [-0.4, 0],    [-0.5, 0]] },
  { alpha: 45,  A10: [[0, 0.7],     [0, 0.7],     [0, 0.6],     [-0.2, 0],    [-0.3, 0]],
                A1:  [[0, 0.7],     [0, 0.7],     [0, 0.6],     [-0.2, 0],    [-0.3, 0]] },
  { alpha: 60,  A10: [[null, 0.7],  [null, 0.7],  [null, 0.7],  [-0.2, null], [-0.3, null]],
                A1:  [[null, 0.7],  [null, 0.7],  [null, 0.7],  [-0.2, null], [-0.3, null]] },
  { alpha: 75,  A10: [[null, 0.8],  [null, 0.8],  [null, 0.8],  [-0.2, null], [-0.3, null]],
                A1:  [[null, 0.8],  [null, 0.8],  [null, 0.8],  [-0.2, null], [-0.3, null]] },
],
};

/** Tabla D.6 b), viento a lo largo de la cumbrera (45° ≤ θ ≤ 135°). */
export const D6_PARALELA: TablaCpe = {
  zonas: ["F", "G", "H", "I"],
  filas: [
  //                    F             G             H             I
  { alpha: -45, A10: [[-1.4, null], [-1.2, null], [-1.0, null], [-0.9, null]],
                A1:  [[-2.0, null], [-2.0, null], [-1.3, null], [-1.2, null]] },
  { alpha: -30, A10: [[-1.5, null], [-1.2, null], [-1.0, null], [-0.9, null]],
                A1:  [[-2.1, null], [-2.0, null], [-1.3, null], [-1.2, null]] },
  { alpha: -15, A10: [[-1.9, null], [-1.2, null], [-0.8, null], [-0.8, null]],
                A1:  [[-2.5, null], [-2.0, null], [-1.2, null], [-1.2, null]] },
  { alpha: -5,  A10: [[-1.8, null], [-1.2, null], [-0.7, null], [-0.6, null]],
                A1:  [[-2.5, null], [-2.0, null], [-1.2, null], [-1.2, null]] },
  { alpha: 5,   A10: [[-1.6, null], [-1.3, null], [-0.7, null], [-0.6, null]],
                A1:  [[-2.2, null], [-2.0, null], [-1.2, null], [-0.6, null]] },
  { alpha: 15,  A10: [[-1.3, null], [-1.3, null], [-0.6, null], [-0.5, null]],
                A1:  [[-2.0, null], [-2.0, null], [-1.2, null], [-0.5, null]] },
  { alpha: 30,  A10: [[-1.1, null], [-1.4, null], [-0.8, null], [-0.5, null]],
                A1:  [[-1.5, null], [-2.0, null], [-1.2, null], [-0.5, null]] },
  { alpha: 45,  A10: [[-1.1, null], [-1.4, null], [-0.9, null], [-0.5, null]],
                A1:  [[-1.5, null], [-2.0, null], [-1.2, null], [-0.5, null]] },
  { alpha: 60,  A10: [[-1.1, null], [-1.2, null], [-0.8, null], [-0.5, null]],
                A1:  [[-1.5, null], [-2.0, null], [-1.0, null], [-0.5, null]] },
  { alpha: 75,  A10: [[-1.1, null], [-1.2, null], [-0.8, null], [-0.5, null]],
                A1:  [[-1.5, null], [-2.0, null], [-1.0, null], [-0.5, null]] },
],
};

export type ZonaParamento = "A" | "B" | "C" | "D" | "E";

/** Tabla D.3, paramentos verticales. Por zona, una fila por área de influencia (10, 5, 2 y 1 m²) con los valores de h/d = 5, 1 y 0,25. */
export const TABLA_D3: Readonly<Record<ZonaParamento, readonly (readonly number[])[]>> = {
  //   h/d:  5     1     0,25          A (m²)
  A: [
    [-1.2, -1.2, -1.2], // ≥ 10
    [-1.3, -1.3, -1.3], // 5
    [-1.3, -1.3, -1.3], // 2
    [-1.4, -1.4, -1.4], // ≤ 1
  ],
  B: [
    [-0.8, -0.8, -0.8],
    [-0.9, -0.9, -0.9],
    [-1.0, -1.0, -1.0],
    [-1.1, -1.1, -1.1],
  ],
  C: [
    [-0.5, -0.5, -0.5],
    [-0.5, -0.5, -0.5],
    [-0.5, -0.5, -0.5],
    [-0.5, -0.5, -0.5],
  ],
  D: [
    [0.8, 0.8, 0.7],
    [0.9, 0.9, 0.8],
    [0.9, 0.9, 0.7],
    [1.0, 1.0, 1.0],
  ],
  E: [
    [-0.7, -0.5, -0.3],
    [-0.7, -0.5, -0.3],
    [-0.7, -0.5, -0.3],
    [-0.7, -0.5, -0.3],
  ],
};

/** Áreas de influencia de las filas de la tabla D.3, m², y esbelteces h/d de sus columnas. */
export const AREAS_D3 = [10, 5, 2, 1] as const;
export const ESBELTECES_D3 = [5, 1, 0.25] as const;

/** Las tablas D.5 y D.6 van de 5° a 75° (la D.6, también de −5° a −45°, para faldones hacia el centro). */
export const PENDIENTES_CPE = { min: 5, max: 75 } as const;

/** El peso de cpe,10 para un área de influencia A, m²: la fórmula D.4 (1 con A ≥ 10, 0 con A ≤ 1). */
export const pesoArea = (A: number): number => (A >= 10 ? 1 : A <= 1 ? 0 : Math.log10(A));

/** Un coeficiente con sus dos extremos en el área: [cpe,10, cpe,1]. */
export type Extremos = readonly [c10: number, c1: number];
export const cpeArea = ([c10, c1]: Extremos, A: number): number => c1 + (c10 - c1) * pesoArea(A);

export type Signo = "succion" | "presion";

/** Los dos extremos de una zona para una pendiente y un signo, o null si ese signo no se da en ella. */
export function coeficiente(t: TablaCpe, zona: string, pendiente: number, signo: Signo): Extremos | null {
  const z = t.zonas.indexOf(zona);
  if (z < 0) return null;
  const lado = signo === "succion" ? 0 : 1;
  const k = t.filas.findIndex((f) => f.alpha >= pendiente - 1e-9);
  if (k < 0) return null;
  const b = t.filas[k]!;
  const valor = (cual: "A10" | "A1"): number | null => {
    const vb = b[cual][z]![lado];
    if (Math.abs(b.alpha - pendiente) <= 1e-9) return vb;
    const a = t.filas[k - 1];
    const va = a ? a[cual][z]![lado] : null;
    return va === null || vb === null ? null : va + ((vb - va) * (pendiente - a!.alpha)) / (b.alpha - a!.alpha);
  };
  const [c10, c1] = [valor("A10"), valor("A1")];
  return c10 === null || c1 === null ? null : [c10, c1];
}

/** Tabla D.3 interpolada en h/d y en el área de influencia. */
export function coeficienteFachada(zona: ZonaParamento, esbeltez: number, A: number): number {
  const xs = [...ESBELTECES_D3].reverse();
  const porArea = TABLA_D3[zona].map((fila) => interpolar(esbeltez, xs, [...fila].reverse()));
  return interpolar(A, [...AREAS_D3].reverse(), [...porArea].reverse());
}
