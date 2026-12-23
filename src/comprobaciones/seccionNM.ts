/**
 * La bisección de `computeAxis` (el módulo de pilares de Concreta), rápida y con los mismos bits.
 *
 * `computeAxis` busca la fibra neutra x con la que la sección equilibra un axil: 80 bisecciones, y en
 * cada una integra el hormigón en 240 tiras (`calcNM`). La usan los pilares, los muros, las losas con
 * axil y las vigas con flexión compuesta, miles de veces por pieza: era lo que más pesaba de
 * Comprobación (`docs/fem3d/optimizacion.md`).
 *
 * **Lo que se hace aquí.** El resultado es el punto donde acaba la bisección, que sólo depende de una
 * pregunta en cada paso: ¿N(x) < NEd? Se contesta sin integrar cuando ya se sabe:
 *  - para x ≤ canto (pivote B) N(x) no decrece con x: cada fibra se comprime más (la de una barra
 *    comprimida, con el hormigón que desplaza descontado, gana menos que el hormigón bruto de su
 *    altura). Si N(x₀) < NEd − δ, también lo es para todo x ≤ x₀; y al revés por arriba;
 *  - δ (`HOLGURA` · NRd,máx) deja fuera el redondeo de la suma: por debajo de esa distancia se integra
 *    siempre, con las mismas cuentas que `calcNM` y en el mismo orden;
 *  - la raíz se busca antes (regla falsa) y se acota a los dos lados, así que la bisección sólo integra
 *    en sus últimos ~17 pasos, los que están dentro de esa cota;
 *  - si un paso no mueve el intervalo, los siguientes tampoco: se acaba.
 * Con la fibra neutra fuera de la sección (pivote C), donde N(x) puede no ser monótona con mucho acero
 * comprimido, se bisecciona como antes.
 *
 * Integrar también cuesta menos: las tiras con el hormigón a fcd llevan la suma hecha (`plenoN`,
 * `plenoM`: son las primeras y su término no depende de x), y el cuadrado de la parábola va como x·x
 * (lo que da `Math.pow(x, 2)`).
 *
 * **Una cota sin resolver nada** (`momentoMinimo`): entre dos fibras neutras x₁ < x₂ cada fibra está entre
 * sus dos tensiones, así que el momento no baja de tomar las que suman en x₁ y las que restan en x₂. Con
 * una rejilla de x se tiene un MRd,mín(N) a menos de un ~5 %, y quien busca el peor de miles de pares
 * (M, N) sólo resuelve los que pueden serlo.
 *
 * La prueba (`seccionNM.test.ts`) compara los bits con el módulo sin el parche en miles de secciones.
 *
 * Unidades: mm, N, MPa.
 */
import { Es } from "./concreta/data/materials.ts";

interface Barra {
  y: number;
  area: number;
}
interface Diagrama {
  epsC2: number;
  epsCu: number;
  nExp: number;
}

/** Las tiras de `calcNM` (`N_STRIPS_FIBER`). */
const TIRAS = 240;
/** δ en partes de NRd,máx: ~40 veces el redondeo de la suma de las tiras. */
const HOLGURA = 2e-13;
/** La rejilla de `momentoMinimo`: la razón entre dos x seguidas, y con cuántas consultas compensa hacerla. */
const RAZON_REJILLA = 1.05;
const CONSULTAS_REJILLA = 12;
/** Cuántas secciones se guardan, y cuántos puntos (x, N) de cada una. */
const SECCIONES = 64;
const PUNTOS = 128;

export class SeccionNM {
  private readonly dy: number;
  private readonly ys = new Float64Array(TIRAS);
  private readonly brazos = new Float64Array(TIRAS);
  /** La suma de las k primeras tiras a fcd, en N y en M. */
  private readonly plenoN = new Float64Array(TIRAS + 1);
  private readonly plenoM = new Float64Array(TIRAS + 1);
  private readonly delta: number;
  /** Los puntos (x, N) ya integrados con x ≤ canto, por x: acotan la raíz del siguiente axil. */
  private readonly xs: number[] = [];
  private readonly ns: number[] = [];
  /** N fuera de la sección (los primeros pasos de toda bisección caen en los mismos x). */
  private readonly fuera = new Map<number, number>();
  /** La rejilla de `momentoMinimo`: N en cada x y el momento mínimo entre esa x y la siguiente. */
  private rejilla: { n: Float64Array; minimo: Float64Array } | null = null;
  private consultas = 0;
  /** El M de la última integración. */
  private m = 0;
  readonly depth: number;
  readonly width: number;
  readonly barras: readonly Barra[];
  readonly fcd: number;
  readonly fyd: number;
  readonly pr: Diagrama;

  constructor(depth: number, width: number, barras: readonly Barra[], fcd: number, fyd: number, pr: Diagrama, NRdMax: number) {
    this.depth = depth;
    this.width = width;
    this.barras = barras.map((b) => ({ y: b.y, area: b.area }));
    this.fcd = fcd;
    this.fyd = fyd;
    this.pr = { epsC2: pr.epsC2, epsCu: pr.epsCu, nExp: pr.nExp };
    this.dy = depth / TIRAS;
    this.delta = HOLGURA * Math.abs(NRdMax);
    let [N, M] = [0, 0];
    for (let i = 0; i < TIRAS; i++) {
      const y = (i + 0.5) * this.dy;
      this.ys[i] = y;
      this.brazos[i] = depth / 2 - y;
      N += fcd * width * this.dy;
      M += fcd * width * this.dy * (depth / 2 - y);
      this.plenoN[i + 1] = N;
      this.plenoM[i + 1] = M;
    }
    for (const x of [1e-3, depth]) this.anotar(x, this.integrar(x, false));
  }

  /** ¿Es esta sección? */
  es(depth: number, width: number, barras: readonly Barra[], fcd: number, fyd: number, pr: Diagrama): boolean {
    if (depth !== this.depth || width !== this.width || fcd !== this.fcd || fyd !== this.fyd || barras.length !== this.barras.length) return false;
    if (pr.epsC2 !== this.pr.epsC2 || pr.epsCu !== this.pr.epsCu || pr.nExp !== this.pr.nExp) return false;
    for (let i = 0; i < barras.length; i++) if (barras[i]!.y !== this.barras[i]!.y || barras[i]!.area !== this.barras[i]!.area) return false;
    return true;
  }

  private sigma(eps: number): number {
    if (eps <= 0) return 0;
    if (eps >= this.pr.epsC2) return this.fcd;
    const r = 1 - eps / this.pr.epsC2;
    return this.fcd * (1 - (this.pr.nExp === 2 ? r * r : Math.pow(r, this.pr.nExp)));
  }

  /** N(x) y, con `conM`, el momento (`this.m`): las cuentas de `calcNM`, en su orden. */
  private integrar(x: number, conM: boolean): number {
    const { depth, width, dy, ys, brazos, fcd, fyd } = this;
    const { epsC2, epsCu, nExp } = this.pr;
    const dentro = x <= depth;
    const yC = depth * (1 - epsC2 / epsCu);
    let [N, M] = [0, 0];
    let i = 0;
    if (dentro) {
      // Las tiras a fcd: hasta la última con ε ≥ εc2 (ε decrece con y)
      i = Math.max(0, Math.min(TIRAS, Math.floor((x * (1 - epsC2 / epsCu)) / dy + 0.5)));
      while (i > 0 && !((epsCu * (x - ys[i - 1]!)) / x >= epsC2)) i--;
      while (i < TIRAS && (epsCu * (x - ys[i]!)) / x >= epsC2) i++;
      N = this.plenoN[i]!;
      M = this.plenoM[i]!;
    }
    for (; i < TIRAS; i++) {
      const y = ys[i]!;
      const eps = dentro ? (epsCu * (x - y)) / x : (epsC2 * (x - y)) / (x - yC);
      if (eps <= 0) break;
      let sc = fcd;
      if (!(eps >= epsC2)) {
        const r = 1 - eps / epsC2;
        sc = fcd * (1 - (nExp === 2 ? r * r : Math.pow(r, nExp)));
      }
      if (sc <= 0) break;
      const f = sc * width * dy;
      N += f;
      if (conM) M += f * brazos[i]!;
    }
    for (const b of this.barras) {
      const eps = dentro ? (epsCu * (x - b.y)) / x : (epsC2 * (x - b.y)) / (x - yC);
      const sig = Math.max(-fyd, Math.min(fyd, Es * eps)) - this.sigma(eps);
      N += b.area * sig;
      if (conM) M += b.area * sig * (depth / 2 - b.y);
    }
    this.m = M;
    return N;
  }

  /** El puesto del primer punto guardado con x mayor. */
  private puesto(x: number): number {
    let [a, b] = [0, this.xs.length];
    while (a < b) {
      const c = (a + b) >> 1;
      if (this.xs[c]! <= x) a = c + 1;
      else b = c;
    }
    return a;
  }

  private anotar(x: number, N: number): void {
    if (this.xs.length >= PUNTOS) return;
    const k = this.puesto(x);
    if (k > 0 && this.xs[k - 1] === x) return;
    this.xs.splice(k, 0, x);
    this.ns.splice(k, 0, N);
  }

  /** Una cota [a, b] de la raíz de N(x) = NEd con x ≤ canto: N(a) < NEd − δ y N(b) > NEd + δ. null si no está dentro. */
  private cotas(NEd: number): [number, number] | null {
    const { xs, ns, delta } = this;
    const [bajo, alto] = [NEd - delta, NEd + delta];
    if (!(ns[0]! < bajo) || !(ns[ns.length - 1]! > alto)) return null;
    // Los puntos guardados van por x y, dentro de la sección, también por N
    let [p, q] = [0, ns.length - 1];
    while (q - p > 1) {
      const c = (p + q) >> 1;
      if (ns[c]! < bajo) p = c;
      else if (ns[c]! > alto) q = c;
      else break;
    }
    while (p > 0 && !(ns[p]! < bajo)) p--;
    while (q < ns.length - 1 && !(ns[q]! > alto)) q++;
    let [a, b, Na, Nb] = [xs[p]!, xs[q]!, ns[p]!, ns[q]!];
    // Regla falsa (Illinois) hasta caer a menos de δ de NEd
    let [fa, fb] = [Na - NEd, Nb - NEd];
    let lado = 0;
    for (let k = 0; k < 60; k++) {
      const x = a - (fa * (b - a)) / (fb - fa);
      if (!(x > a && x < b)) break;
      const N = this.integrar(x, false);
      if (N < bajo) {
        [a, Na, fa] = [x, N, N - NEd];
        if (lado === -1) fb /= 2;
        lado = -1;
      } else if (N > alto) {
        [b, Nb, fb] = [x, N, N - NEd];
        if (lado === 1) fa /= 2;
        lado = 1;
      } else {
        // En la raíz: las cotas, a los dos lados, donde N ya se separa de NEd más de δ
        let w = (4 * delta * (b - a)) / (Nb - Na);
        for (let j = 0; j < 8 && x - w > a; j++, w *= 2)
          if (this.integrar(x - w, false) < bajo) {
            a = x - w;
            break;
          }
        w = (4 * delta * (b - a)) / (Nb - Na);
        for (let j = 0; j < 8 && x + w < b; j++, w *= 2)
          if (this.integrar(x + w, false) > alto) {
            b = x + w;
            break;
          }
        break;
      }
      this.anotar(x, N);
    }
    return [a, b];
  }

  /** La fibra neutra y el momento de `computeAxis` con ese axil (N, menor que NRd,máx y mayor que la tracción pura). */
  equilibrio(NEd: number): { x: number; M: number } {
    const { depth } = this;
    const c = this.cotas(NEd);
    const menor = (x: number): boolean => {
      if (x <= depth) {
        if (c && x <= c[0]) return true;
        if (c && x >= c[1]) return false;
        return this.integrar(x, false) < NEd;
      }
      let N = this.fuera.get(x);
      if (N === undefined) {
        N = this.integrar(x, false);
        if (this.fuera.size < PUNTOS) this.fuera.set(x, N);
      }
      return N < NEd;
    };
    let xLo = 1e-3;
    let xHi = 2 * depth;
    for (let g = 0; g < 24 && menor(xHi); g++) xHi *= 2;
    for (let i = 0; i < 80; i++) {
      const xMid = (xLo + xHi) / 2;
      const [a, b] = [xLo, xHi];
      if (menor(xMid)) xLo = xMid;
      else xHi = xMid;
      // Sin mover el intervalo, los pasos que quedan son el mismo
      if (a === xLo && b === xHi) break;
    }
    const x = (xLo + xHi) / 2;
    this.integrar(x, true);
    return { x, M: this.m };
  }

  private hacerRejilla(): { n: Float64Array; minimo: Float64Array } {
    const { depth, width, dy, ys, brazos, fyd } = this;
    const { epsCu } = this.pr;
    const x: number[] = [1e-3];
    for (let v = depth * 0.004; v < depth; v *= RAZON_REJILLA) x.push(v);
    x.push(depth);
    const k = x.length;
    const n = new Float64Array(k);
    // De cada x, el momento de lo que comprime por encima del centro y por debajo: el hormigón bruto, el
    // acero y el hormigón que desplaza
    const [cp, cn, sp, sn, hp, hn] = [0, 1, 2, 3, 4, 5].map(() => new Float64Array(k)) as [Float64Array, Float64Array, Float64Array, Float64Array, Float64Array, Float64Array];
    for (let j = 0; j < k; j++) {
      const X = x[j]!;
      n[j] = this.integrar(X, false);
      for (let i = 0; i < TIRAS; i++) {
        const sc = this.sigma((epsCu * (X - ys[i]!)) / X);
        if (sc <= 0) break;
        const f = sc * width * dy * brazos[i]!;
        if (f >= 0) cp[j]! += f;
        else cn[j]! += f;
      }
      for (const b of this.barras) {
        const eps = (epsCu * (X - b.y)) / X;
        const brazo = depth / 2 - b.y;
        const [s, h] = [b.area * Math.max(-fyd, Math.min(fyd, Es * eps)) * brazo, b.area * this.sigma(eps) * brazo];
        if (brazo >= 0) {
          sp[j]! += s;
          hp[j]! += h;
        } else {
          sn[j]! += s;
          hn[j]! += h;
        }
      }
    }
    const minimo = new Float64Array(k - 1);
    for (let j = 0; j + 1 < k; j++) {
      const m = cp[j]! + cn[j + 1]! + sp[j]! + sn[j + 1]! - hp[j + 1]! - hn[j]!;
      // El redondeo de las sumas, de sobra
      const escala = Math.abs(cp[j]!) + Math.abs(cn[j + 1]!) + Math.abs(sp[j]!) + Math.abs(sn[j + 1]!) + Math.abs(hp[j + 1]!) + Math.abs(hn[j]!);
      minimo[j] = m - 1e-9 * escala;
    }
    return { n, minimo };
  }

  /**
   * Un momento que el de `equilibrio(NEd)` no baja de él, sin resolver el equilibrio; 0 si no se sabe (la
   * fibra neutra puede caer fuera de la sección, o la sección se ha consultado poco y no compensa la rejilla).
   */
  momentoMinimo(NEd: number): number {
    if (!this.rejilla) {
      if (++this.consultas < CONSULTAS_REJILLA) return 0;
      this.rejilla = this.hacerRejilla();
    }
    const { n, minimo } = this.rejilla;
    const { delta } = this;
    let [p, q] = [0, n.length - 1];
    if (!(n[p]! < NEd - delta) || !(n[q]! > NEd + delta)) return 0;
    while (q - p > 1) {
      const c = (p + q) >> 1;
      if (n[c]! < NEd - delta) p = c;
      else if (n[c]! > NEd + delta) q = c;
      // Justo en un punto de la rejilla: los dos intervalos que lo tocan
      else return Math.max(0, Math.min(minimo[c - 1]!, minimo[c]!));
    }
    return Math.max(0, minimo[p]!);
  }
}

/** Las últimas secciones, la más reciente al final: un pilar o un muro repite la suya con cada combinación. */
const guardadas: SeccionNM[] = [];

export function seccionNM(depth: number, width: number, barras: readonly Barra[], fcd: number, fyd: number, pr: Diagrama, NRdMax: number): SeccionNM {
  for (let i = guardadas.length - 1; i >= 0; i--) {
    const s = guardadas[i]!;
    if (!s.es(depth, width, barras, fcd, fyd, pr)) continue;
    if (i < guardadas.length - 1) {
      guardadas.splice(i, 1);
      guardadas.push(s);
    }
    return s;
  }
  const s = new SeccionNM(depth, width, barras, fcd, fyd, pr, NRdMax);
  if (guardadas.length >= SECCIONES) guardadas.shift();
  guardadas.push(s);
  return s;
}
