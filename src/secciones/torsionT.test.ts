/**
 * Hueco 9 de `auditoria.md` §5: un oráculo independiente de la J de la sección en T. La función de
 * tensiones de Prandtl, ∇²φ = −2 con φ = 0 en el contorno y J = 2·∫φ dA, resuelta por diferencias
 * finitas (5 puntos) en una retícula que sigue los lados de la sección, con gradiente conjugado. No
 * usa nada de `seccion3D.ts`.
 *
 * - El oráculo, frente a la serie exacta del rectángulo: converge con orden 2 y la extrapolación de
 *   Richardson queda a ≤ 1e-4.
 * - En la T, la suma de los dos rectángulos de `seccionT` es menor que la J de verdad (del lado de
 *   la flexibilidad, como dice su comentario) y no se aleja de ella más de lo que aporta la unión.
 */
import { describe, expect, it } from "vitest";
import { hormigon, seccionT, torsionRectangulo } from "./seccion3D.ts";

/**
 * J de un dominio hecho de rectángulos [x0, x1] × [y0, y1] cuyos lados caen en la retícula de paso h
 * (h tiene que dividir sus medidas).
 * Los nudos de dentro son las incógnitas; los del contorno y los de fuera valen 0.
 */
function torsionPrandtl(rects: readonly [number, number, number, number][], h: number): number {
  const xs = rects.flatMap((r) => [r[0], r[1]]);
  const ys = rects.flatMap((r) => [r[2], r[3]]);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const nx = Math.round((Math.max(...xs) - x0) / h);
  const ny = Math.round((Math.max(...ys) - y0) / h);
  // Un punto está dentro si cae estrictamente dentro de la unión (no en su contorno)
  const dentroCerrado = (x: number, y: number) => rects.some((r) => x >= r[0] - 1e-12 && x <= r[1] + 1e-12 && y >= r[2] - 1e-12 && y <= r[3] + 1e-12);
  const e = h / 2;
  const dentro = (i: number, j: number) => {
    const [x, y] = [x0 + i * h, y0 + j * h];
    return dentroCerrado(x - e, y - e) && dentroCerrado(x + e, y - e) && dentroCerrado(x - e, y + e) && dentroCerrado(x + e, y + e);
  };
  const id = new Int32Array((nx + 1) * (ny + 1)).fill(-1);
  let n = 0;
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) if (dentro(i, j)) id[i * (ny + 1) + j] = n++;
  const vecinos: Int32Array[] = [];
  for (let i = 0; i <= nx; i++)
    for (let j = 0; j <= ny; j++) {
      if (id[i * (ny + 1) + j]! < 0) continue;
      const v = new Int32Array(4);
      [
        [i - 1, j],
        [i + 1, j],
        [i, j - 1],
        [i, j + 1],
      ].forEach(([a, b], k) => (v[k] = a! < 0 || a! > nx || b! < 0 || b! > ny ? -1 : id[a! * (ny + 1) + b!]!));
      vecinos.push(v);
    }
  // A·φ = b con A = (4φ − Σ vecinos)/h² (simétrica y definida positiva) y b = 2
  const mul = (p: Float64Array, r: Float64Array) => {
    for (let k = 0; k < n; k++) {
      let s = 4 * p[k]!;
      for (const v of vecinos[k]!) if (v >= 0) s -= p[v]!;
      r[k] = s / (h * h);
    }
  };
  const phi = new Float64Array(n);
  const r = new Float64Array(n).fill(2);
  const p = Float64Array.from(r);
  const Ap = new Float64Array(n);
  let rr = 2 * 2 * n;
  for (let it = 0; it < 20 * n && rr > 1e-26 * 4 * n; it++) {
    mul(p, Ap);
    let pAp = 0;
    for (let k = 0; k < n; k++) pAp += p[k]! * Ap[k]!;
    const a = rr / pAp;
    let rr1 = 0;
    for (let k = 0; k < n; k++) {
      phi[k] += a * p[k]!;
      r[k] -= a * Ap[k]!;
      rr1 += r[k]! * r[k]!;
    }
    const b = rr1 / rr;
    for (let k = 0; k < n; k++) p[k] = r[k]! + b * p[k]!;
    rr = rr1;
  }
  let suma = 0;
  for (let k = 0; k < n; k++) suma += phi[k]!;
  return 2 * suma * h * h;
}

/** T con el ala arriba: ala bf × hf centrada sobre un alma bw de canto total h. */
const rectsT = (bf: number, hf: number, bw: number, h: number): [number, number, number, number][] => [
  [-bw / 2, bw / 2, 0, h - hf],
  [-bf / 2, bf / 2, h - hf, h],
];

describe("hueco 9: oráculo de la J de la sección en T", () => {
  it("el oráculo da la serie exacta del rectángulo (orden 2; Richardson a ≤ 1e-4)", () => {
    // El paso divide los dos lados (los lados de la sección van por la retícula)
    for (const [b, h, paso] of [
      [0.3, 0.3, 0.003],
      [0.12, 0.25, 0.00125],
    ] as const) {
      const exacta = torsionRectangulo(b, h);
      const [g, f] = [torsionPrandtl([[0, b, 0, h]], 2 * paso), torsionPrandtl([[0, b, 0, h]], paso)];
      expect(Math.log2((exacta - g) / (exacta - f))).toBeGreaterThan(1.9);
      expect(Math.abs((4 * f - g) / 3 / exacta - 1)).toBeLessThan(1e-4);
    }
  });

  it("en la T, la suma de los dos rectángulos queda por debajo de la J de verdad y a menos de lo que aporta la unión", () => {
    const H = hormigon(25);
    // Viguetas en T (ala de capa y alma), de cantos y anchos de obra
    for (const [bf, hf, bw, h] of [
      [0.7, 0.05, 0.12, 0.3],
      [0.6, 0.04, 0.1, 0.25],
      [0.8, 0.05, 0.14, 0.35],
      [0.3, 0.1, 0.1, 0.4],
    ] as const) {
      const programa = seccionT(bf, hf, bw, h, H).seccion.J;
      const paso = 0.0025;
      const [g, f] = [torsionPrandtl(rectsT(bf, hf, bw, h), 2 * paso), torsionPrandtl(rectsT(bf, hf, bw, h), paso)];
      // El oráculo ha convergido (las dos mallas a ≤ 1 %); su valor, el de la malla fina
      expect(Math.abs(g / f - 1)).toBeLessThan(0.01);
      // Del lado de la flexibilidad
      expect(programa).toBeLessThan(f);
      // Lo que falta es la unión: menos del 25 % de la J de verdad en estas proporciones
      expect(1 - programa / f).toBeLessThan(0.25);
    }
  });
});
