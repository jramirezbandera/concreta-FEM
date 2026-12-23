/**
 * Fase MD (`docs/fem3d/madera.md`, MD-b): los estados límite últimos de una sección rectangular de madera
 * con sus seis esfuerzos (CTE DB SE-M), en los dos ejes.
 *
 * El catálogo, los factores y las curvas de pandeo son los de Concreta (copiados sin tocar en
 * `../concreta/`). Sus módulos de barra sólo miran un plano, y en una cubierta hay flexión en los dos y
 * torsión: las fórmulas van aquí. Con flexión en un solo plano dan lo de `calcTimberFrameMember`
 * (`madera.test.ts`).
 *
 * | Fila | Qué | DB SE-M |
 * |---|---|---|
 * | `flexion` | σmy/fmy + km·σmz/fmz y al revés, sin axil | 6.1.7 (6.11, 6.12) |
 * | `flexotraccion` | más σt/ft | 6.2.2 (6.17, 6.18) |
 * | `flexocompresion` | más (σc/fc)² | 6.2.3 (6.19, 6.20) |
 * | `pandeo-y`, `pandeo-z` | σc/(χ·fc) más la flexión, si λrel > 0,3 en algún plano | 6.3.2 (6.34, 6.35) |
 * | `vuelco` | σmy/(kcrit·fmy); con compresión, su cuadrado más σc/(χz·fc) | 6.3.3 (6.40, 6.43) |
 * | `cortante-z`, `cortante-y` | 1,5·V/(kcr·A) | 6.1.8 |
 * | `torsion` | τtor/(kforma·fv) | 6.1.9 (6.14) |
 * | `cortante-torsion` | la suma de los dos; el DB no da regla: es del lado seguro | — |
 *
 * **El vuelco (MD-e):** Lef es la distancia entre los puntos que sujetan de lado el borde comprimido, con
 * βv = 1 y 2·h más por la carga en ese borde (tabla 6.2); con el borde sujeto en continuo, no vuelca
 * y no se comprueba (6.3.3.1(1)). Con λrel,m ≤ 0,75 el DB dispensa a las vigas: aquí se comprueba igual, con
 * kcrit = 1, porque con compresión la 6.43 puede mandar (del lado seguro).
 *
 * **kh** sólo aumenta la resistencia a flexión, no la de tracción (como en los módulos de Concreta: del
 * lado seguro). En incendio no se aplica.
 *
 * Todas las resistencias llevan el mismo factor kmod/γM: los cocientes se hacen con las características y
 * se dividen por él, así que una sección se prepara una vez para todas las combinaciones.
 *
 * Unidades: b, h y longitudes en mm; esfuerzos en kN y kN·m, N > 0 tracciona. Puro: sin IO.
 */
import { getKh, type TimberGrade } from "../concreta/data/timberGrades.ts";
import { calcKc, calcLambdaRel } from "../concreta/lib/calculations/timberColumns.ts";

/** Redistribución de tensiones en una sección rectangular (6.1.7). */
export const KM = 0.7;
/** Influencia de las fendas en el cortante (6.1.8). */
export const KCR = 0.67;
/** Por debajo de esto (kN, kN·m), un esfuerzo es cero. */
const MINIMO = 1e-6;

export const FILAS_MADERA = ["flexion", "flexotraccion", "flexocompresion", "pandeo-y", "pandeo-z", "vuelco", "cortante-z", "cortante-y", "torsion", "cortante-torsion"] as const;
export type FilaMadera = (typeof FILAS_MADERA)[number];

/** Factor de forma de la torsión de una sección rectangular (6.15). */
export const kForma = (b: number, h: number): number => Math.min(1 + (0.15 * Math.max(b, h)) / Math.min(b, h), 2);

/** Módulo resistente elástico a torsión de un rectángulo (Saint-Venant, aproximación de Roark), mm³. */
export function moduloTorsion(b: number, h: number): number {
  const [max, min] = [Math.max(b, h), Math.min(b, h)];
  const r = min / max;
  return (max * min * min) / (3 * (1 + 0.6095 * r + 0.8865 * r ** 2 - 1.8023 * r ** 3 + 0.91 * r ** 4));
}

export interface EntradaSeccion {
  grado: TimberGrade;
  /** Ancho (según y local) y canto (según z), mm. */
  b: number;
  h: number;
  /** Longitudes de pandeo en el plano del canto y en el perpendicular, mm. */
  Lky: number;
  Lkz: number;
  /** Entre puntos que sujetan de lado el borde superior y el inferior, mm (0: en continuo). */
  lcrSup: number;
  lcrInf: number;
  /** Carga compartida (2.2.1.2(4)): multiplica todas las resistencias (viguetas unidas por un entablado). Por defecto, 1. */
  ksys?: number;
  /** En incendio: las características por kfi, sin kh y sin cortante (DB SI E.2.1 y E.3.1(2)). */
  kfi?: number;
}

export interface SeccionPreparada {
  entrada: EntradaSeccion;
  lambdaRelY: number;
  lambdaRelZ: number;
  chiY: number;
  chiZ: number;
  khY: number;
  khZ: number;
  /** λrel,m y kcrit con el borde superior comprimido y con el inferior. */
  lambdaM: [number, number];
  kcrit: [number, number];
  /** Los aprovechamientos de cada fila (en el orden de `FILAS_MADERA`) con unos esfuerzos y kmod/γM; NaN, la fila no toca. Se reutiliza. */
  evaluar(e: ArrayLike<number>, k: number): Float64Array;
}

/** kcrit de una esbeltez relativa a flexión (6.3.3.3). */
export const kCrit = (l: number): number => (l <= 0.75 ? 1 : l <= 1.4 ? 1.56 - 0.75 * l : 1 / (l * l));

export function prepararSeccion(x: EntradaSeccion): SeccionPreparada {
  const { grado: g, b, h } = x;
  const A = b * h;
  const [Wy, Wz, Wt] = [(b * h * h) / 6, (h * b * b) / 6, moduloTorsion(b, h)];
  const fuego = x.kfi !== undefined;
  const f = (x.kfi ?? 1) * (x.ksys ?? 1);
  const [khY, khZ] = fuego ? [1, 1] : [getKh(g, h), getKh(g, b)];
  const [fmy, fmz, ft, fc, fv] = [f * khY * g.fm_k, f * khZ * g.fm_k, f * g.ft0_k, f * g.fc0_k, f * g.fv_k];
  // La estabilidad, con los características y E0,k (5.1); en incendio, kfi multiplica las dos cosas y se va
  const E = 1000 * g.E0_05;
  const beta = g.type === "glulam" ? 0.1 : 0.2;
  const [lambdaRelY, lambdaRelZ] = [calcLambdaRel(x.Lky / (h / Math.sqrt(12)), g.fc0_k, E), calcLambdaRel(x.Lkz / (b / Math.sqrt(12)), g.fc0_k, E)];
  const [chiY, chiZ] = [calcKc(lambdaRelY, beta), calcKc(lambdaRelZ, beta)];
  const esbelta = lambdaRelY > 0.3 || lambdaRelZ > 0.3;
  const lm = (lcr: number) => (lcr > 0 ? Math.sqrt(g.fm_k / ((0.78 * b * b * E) / (h * (lcr + 2 * h)))) : 0);
  const lambdaM: [number, number] = [lm(x.lcrSup), lm(x.lcrInf)];
  const kcrit: [number, number] = [kCrit(lambdaM[0]), kCrit(lambdaM[1])];
  const libre = [x.lcrSup > 0, x.lcrInf > 0] as const;
  const kf = kForma(b, h);
  const r = new Float64Array(FILAS_MADERA.length);
  const evaluar = (e: ArrayLike<number>, k: number): Float64Array => {
    r.fill(NaN);
    const [N, Vy, Vz, T, My, Mz] = [e[0]!, Math.abs(e[1]!), Math.abs(e[2]!), Math.abs(e[3]!), e[4]!, Math.abs(e[5]!)];
    const [my, mz] = [(Math.abs(My) * 1e6) / Wy / (k * fmy), (Mz * 1e6) / Wz / (k * fmz)];
    const flecta = Math.abs(My) > MINIMO || Mz > MINIMO;
    const m = Math.max(my + KM * mz, KM * my + mz);
    const lado = My >= 0 ? 0 : 1;
    const kc = kcrit[lado];
    const vuelca = libre[lado] && Math.abs(My) > MINIMO;
    if (N > MINIMO) r[1] = (N * 1e3) / A / (k * ft) + m;
    else if (N < -MINIMO) {
      const c = (-N * 1e3) / A / (k * fc);
      r[2] = c * c + m;
      if (esbelta) {
        r[3] = c / chiY + my + KM * mz;
        r[4] = c / chiZ + KM * my + mz;
      }
      if (vuelca) r[5] = (my / kc) ** 2 + c / chiZ;
    } else if (flecta) r[0] = m;
    if (!(N < -MINIMO) && vuelca) r[5] = my / kc;
    const tor = (T * 1e6) / Wt / (k * kf * fv);
    if (T > MINIMO) r[8] = tor;
    // En incendio, el cortante de una sección rectangular se puede despreciar (DB SI E.3.1(2))
    if (!fuego) {
      const [vz, vy] = [(1.5 * Vz * 1e3) / (KCR * A) / (k * fv), (1.5 * Vy * 1e3) / (KCR * A) / (k * fv)];
      if (Vz > MINIMO) r[6] = vz;
      if (Vy > MINIMO) r[7] = vy;
      if (T > MINIMO && (Vz > MINIMO || Vy > MINIMO)) r[9] = tor + Math.max(vz, vy);
    }
    return r;
  };
  return { entrada: x, lambdaRelY, lambdaRelZ, chiY, chiZ, khY, khZ, lambdaM, kcrit, evaluar };
}
