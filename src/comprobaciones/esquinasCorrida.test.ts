/**
 * `areaEquivalente` hace sus cuentas sin crear polígonos: los mismos bits que con `interseccionConvexos` y
 * `areaMomento`, en piezas al azar (rectángulos y trapecios girados, en los dos sentidos, que se tocan, se
 * solapan o quedan lejos).
 */
import { describe, expect, it } from "vitest";
import type { Vec2 } from "../compilador/fisico.ts";
import { AreasEquivalentes, areaEquivalente, areaMomento, interseccionConvexos } from "./esquinasCorrida.ts";

function deAntes(piezas: readonly (readonly Vec2[])[], p: Vec2): number {
  const simetricas = piezas.map((x) => x.map((y): Vec2 => [2 * p[0] - y[0], 2 * p[1] - y[1]]));
  let A = 0;
  for (const x of piezas) for (const y of simetricas) A += areaMomento(interseccionConvexos(x, y)).A;
  return A;
}

describe("areaEquivalente", () => {
  it("con los mismos bits que con los polígonos", () => {
    let s = 20261223;
    const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    let con = 0;
    for (let k = 0; k < 40000; k++) {
      const giro = r() < 0.4 ? 0 : 2 * Math.PI * r();
      const [c, d] = [Math.cos(giro), Math.sin(giro)];
      const a = 0.4 + 2 * r();
      const piezas: Vec2[][] = [];
      let x0 = -2 * r();
      const n = 1 + Math.floor(4 * r());
      let corte = r() < 0.5 ? 0 : 0.8 * (r() - 0.5);
      for (let i = 0; i < n; i++) {
        const x1 = x0 + 0.3 + 2 * r();
        const otro = r() < 0.5 ? 0 : 0.8 * (r() - 0.5);
        const q: Vec2[] = [[x0 - corte / 2, 0], [x1 - otro / 2, 0], [x1 + otro / 2, a], [x0 + corte / 2, a]];
        if (r() < 0.3) q.reverse();
        piezas.push(q.map(([u, v]): Vec2 => [u * c - v * d, u * d + v * c]));
        [x0, corte] = [x1, otro];
      }
      const p: Vec2 = [(r() - 0.3) * 3, r() * a * 1.2];
      const g: Vec2 = r() < 0.1 ? [0, 0] : [p[0] * c - p[1] * d, p[0] * d + p[1] * c];
      const [x, y] = [areaEquivalente(piezas, g), deAntes(piezas, g)];
      if (!Object.is(x, y)) expect({ k, x }).toEqual({ k, x: y });
      if (x > 0) con++;
    }
    expect(con).toBeGreaterThan(10000);
  });

  it("la cota de las demás cargas nunca pasa del área de verdad, y descarta casi todas", () => {
    let s = 7;
    const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    let [preguntas, descartes] = [0, 0];
    for (let k = 0; k < 300; k++) {
      // Dos brazos a inglete, como la esquina de un muro
      const [B, L1, L2, a] = [0.6 + 2 * r(), 0.5 + 2 * r(), 0.5 + 2 * r(), Math.PI * (0.25 + 0.5 * r())];
      const [c, d] = [Math.cos(a), Math.sin(a)];
      const m = B / 2 / Math.tan(a / 2);
      const brazos: Vec2[][] = [
        [[m, B / 2], [-m, -B / 2], [L1 + m, -B / 2], [L1 + m, B / 2]],
        [[m, B / 2], [-m, -B / 2], [(L2 + m) * c + (d * B) / 2, (L2 + m) * d - (c * B) / 2], [(L2 + m) * c - (d * B) / 2, (L2 + m) * d + (c * B) / 2]],
      ];
      const piezas = brazos.map((q) => (areaMomento(q).A < 0 ? q.slice().reverse() : q));
      const areas = new AreasEquivalentes(piezas);
      const G: Vec2 = [(L1 + L2 * c) / 3, (L2 * d) / 3];
      let peor = 0;
      for (let i = 0; i < 400; i++) {
        const p: Vec2 = [G[0] + 0.5 * (r() - 0.5), G[1] + 0.5 * (r() - 0.5)];
        const N = 1 + r();
        const A = areaEquivalente(piezas, p);
        preguntas++;
        if (peor > 0 && areas.pasa(p, N / peor)) {
          descartes++;
          if (!(A > N / peor)) expect({ k, i, A }).toEqual({ k, i, A: N / peor });
          continue;
        }
        expect(Object.is(areas.area(p), A)).toBe(true);
        if (A > 1e-9) peor = Math.max(peor, N / A);
      }
    }
    expect(descartes / preguntas).toBeGreaterThan(0.5);
  });
});
