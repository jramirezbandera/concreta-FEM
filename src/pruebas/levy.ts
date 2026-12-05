/**
 * Placa rectangular de Kirchhoff por la serie de Lévy (Timoshenko y Woinowsky-Krieger, §29–§30): dos
 * bordes opuestos simplemente apoyados (y = 0 e y = b) y los otros dos empotrados (x = ±a/2), con una
 * carga p(y) que no depende de x (fase MU2: el muro de un depósito cuadrado bajo el empuje del terreno).
 *
 * w = Σₙ Xₙ(x)·sin(βₙ y), βₙ = nπ/b, con p(y) = Σₙ pₙ sin(βₙ y). Cada Xₙ cumple
 * D·(X'''' − 2β²X'' + β⁴X) = pₙ: Xₙ = A cosh βx + B x sinh βx + pₙ/(Dβ⁴), simétrica, con X = X' = 0 en
 * x = a/2. Las hiperbólicas van escaladas por cosh(βa/2) para que no desborden.
 *
 * Mx = −D(w,xx + ν w,yy) y My = −D(w,yy + ν w,xx), positivos si traccionan la cara contraria a la carga.
 */

export interface PlacaLevy {
  /** Ancho entre los bordes empotrados y alto entre los apoyados, m. */
  a: number;
  b: number;
  /** Rigidez a flexión E·t³/(12(1 − ν²)) y ν. */
  D: number;
  nu: number;
  /** El coeficiente pₙ de la carga en sin(nπy/b). */
  carga: (n: number) => number;
  /** Términos de la serie (por defecto, 400). */
  terminos?: number;
}

/** La carga triangular p(y) = p₀(1 − y/b) (el empuje, máximo en el borde y = 0): pₙ = 2p₀/(nπ). */
export const cargaTriangular = (p0: number) => (n: number) => (2 * p0) / (n * Math.PI);
/** La carga uniforme p₀: pₙ = 4p₀/(nπ) en los n impares. */
export const cargaUniforme = (p0: number) => (n: number) => (n % 2 ? (4 * p0) / (n * Math.PI) : 0);

/** w, Mx y My en (x, y), con x desde el centro (|x| ≤ a/2) e y desde un borde apoyado. */
export function levy(p: PlacaLevy, x: number, y: number): { w: number; Mx: number; My: number } {
  const c = p.a / 2;
  const ax = Math.abs(x);
  let w = 0;
  let wxx = 0;
  let wyy = 0;
  for (let n = 1; n <= (p.terminos ?? 400); n++) {
    const pn = p.carga(n);
    if (pn === 0) continue;
    const b = (n * Math.PI) / p.b;
    const P = pn / (p.D * b ** 4);
    const t = Math.tanh(b * c);
    // A' = A·cosh(βc) y B' = B·cosh(βc): A' + B'·c·t = −P; A'·β·t + B'·(t + βc) = 0
    const Bp = -P / (c * t - (t + b * c) / (b * t));
    const Ap = (-Bp * (t + b * c)) / (b * t);
    // cosh(βx)/cosh(βc) y sinh(βx)/cosh(βc), sin desbordar
    const e = Math.exp(b * (ax - c));
    const den = 1 + Math.exp(-2 * b * c);
    const ch = (e * (1 + Math.exp(-2 * b * ax))) / den;
    const sh = (e * (1 - Math.exp(-2 * b * ax))) / den;
    const X = Ap * ch + Bp * ax * sh + P;
    const Xxx = Ap * b * b * ch + Bp * (2 * b * ch + b * b * ax * sh);
    const s = Math.sin(b * y);
    w += X * s;
    wxx += Xxx * s;
    wyy -= b * b * X * s;
  }
  return { w, Mx: -p.D * (wxx + p.nu * wyy), My: -p.D * (wyy + p.nu * wxx) };
}

/** La media de Mx o My en un rectángulo [x0, x1] × [y0, y1] (Simpson con 2k + 1 puntos por lado). */
export function mediaLevy(p: PlacaLevy, que: "Mx" | "My", x0: number, x1: number, y0: number, y1: number, k = 16): number {
  const pesos = (m: number) => Array.from({ length: 2 * m + 1 }, (_, i) => (i === 0 || i === 2 * m ? 1 : i % 2 ? 4 : 2));
  const [wx, wy] = [pesos(k), pesos(k)];
  const nx = x1 > x0 ? 2 * k : 0;
  const ny = y1 > y0 ? 2 * k : 0;
  let s = 0;
  let suma = 0;
  for (let i = 0; i <= nx; i++)
    for (let j = 0; j <= ny; j++) {
      const f = (nx ? wx[i]! : 1) * (ny ? wy[j]! : 1);
      s += f * levy(p, x0 + (nx ? ((x1 - x0) * i) / nx : 0), y0 + (ny ? ((y1 - y0) * j) / ny : 0))[que];
      suma += f;
    }
  return s / suma;
}
