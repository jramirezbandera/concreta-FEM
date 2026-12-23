/**
 * Las lecturas y las sumas rápidas de `Tramos` dan los mismos bits que las de una en una: `leer`, los de
 * `en` por los dos lados, y `combinacion` (que se salta los coeficientes y los saltos nulos), los de sumar
 * todos.
 */
import { describe, expect, it } from "vitest";
import { NC, Tramos } from "./tramos.ts";

let s = 11;
const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;

function alAzar(cortes: Float64Array): Tramos {
  const n = cortes.length - 1;
  const c = new Float64Array(NC * n);
  const grado = Math.floor(r() * (NC + 1)) - 1;
  for (let k = 0; k < n; k++) for (let p = 0; p <= grado; p++) c[NC * k + p] = r() < 0.2 ? -0 : 20 * (r() - 0.5);
  const saltos = new Float64Array(n + 1);
  if (r() < 0.5) for (let i = 0; i <= n; i++) if (r() < 0.5) saltos[i] = 10 * (r() - 0.5);
  return new Tramos(cortes, c, saltos, r() < 0.5 ? 0 : r());
}
const cortesAlAzar = () => {
  const L = 0.3 + 6 * r();
  return Float64Array.from([0, ...Array.from({ length: Math.floor(4 * r()) }, () => L * r()).sort((a, b) => a - b), L]);
};
const distintos = (a: ArrayLike<number>, b: ArrayLike<number>) => a.length !== b.length || Array.from(a).some((v, i) => !Object.is(v, b[i]));

describe("Tramos", () => {
  it("leer: los valores de `en`, bit a bit", () => {
    for (let k = 0; k < 3000; k++) {
      const cortes = cortesAlAzar();
      const L = cortes[cortes.length - 1]!;
      const f = alAzar(cortes);
      const xs = [...new Set([0, L / 4, L / 2, L, ...cortes, ...Array.from({ length: 6 }, () => L * r())])].sort((a, b) => a - b);
      const [izq, der] = [new Float64Array(2 * xs.length + 1), new Float64Array(2 * xs.length + 1)];
      f.leer(xs, xs.length, izq, der, 1, 2);
      const mal = xs.findIndex((x, i) => !Object.is(izq[2 * i + 1], f.en(x, -1)) || !Object.is(der[2 * i + 1], f.en(x, 1)));
      if (mal >= 0) expect({ k, x: xs[mal], izq: izq[2 * mal + 1], der: der[2 * mal + 1] }).toEqual({ k, x: xs[mal], izq: f.en(xs[mal]!, -1), der: f.en(xs[mal]!, 1) });
    }
  });

  it("combinacion: los bits de sumar todos los coeficientes", () => {
    for (let k = 0; k < 3000; k++) {
      const cortes = cortesAlAzar();
      const fs = Array.from({ length: 1 + Math.floor(5 * r()) }, () => alAzar(cortes));
      const as = fs.map(() => (r() < 0.2 ? 0 : 3 * (r() - 0.5)));
      let suma = Tramos.cero(cortes);
      fs.forEach((f, i) => (suma = suma.mas(f, as[i]!)));
      const c = Tramos.combinacion(cortes, fs, as);
      expect([distintos(c.c, suma.c), distintos(c.saltos, suma.saltos), Object.is(c.inicial, suma.inicial)]).toEqual([false, false, true]);
    }
  });
});
