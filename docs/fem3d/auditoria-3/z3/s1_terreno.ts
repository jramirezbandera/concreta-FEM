// Terreno: ¿la excentricidad a lo largo va con L y la transversal con B? ¿peso propio? ¿H·h?
import { comprobarCombinada, type CombinadaCompleta } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/combinadas.ts";
import { sint, D0, filas } from "./comun.ts";

const ps = [{ pilar: "A", x: 0, y: 0 }, { pilar: "B", x: 4, y: 0 }];
const z: CombinadaCompleta = { pilares: ["A", "B"], L: 6, B: 2, h: 0.8, centro: 2, inferior: { x: { diametro: 16, separacion: 150 }, y: { diametro: 16, separacion: 150 } }, superior: { diametro: 16, separacion: 150 } };
const mano = (N: number, eL: number, eB: number) => {
  const W = 25 * 6 * 2 * 0.8;
  const Nt = N + W;
  const [el, eb] = [(N * eL) / Nt, (N * eB) / Nt];
  return { W, sigMax: (Nt / 12) * (1 + (6 * el) / 6 + (6 * eb) / 2), qbMeyerhof: Nt / ((6 - 2 * Math.abs(el)) * (2 - 2 * Math.abs(eb))) };
};
const casos: [string, number[][]][] = [
  ["centrada N=600+600", [[0, 0, 600, 0, 0], [0, 0, 600, 0, 0]]],
  ["a lo largo: A=300, B=900 (e=+1,0 m)", [[0, 0, 300, 0, 0], [0, 0, 900, 0, 0]]],
  ["a lo largo por My=+600 en A", [[0, 0, 600, 0, 600], [0, 0, 600, 0, 0]]],
  ["a lo ancho por Mx=-240 en A (e_y=+0,2)", [[0, 0, 600, -240, 0], [0, 0, 600, 0, 0]]],
  ["Hx=100 en A (My=+80 por el canto)", [[100, 0, 600, 0, 0], [0, 0, 600, 0, 0]]],
  ["Hy=100 en A (Mx=-80 -> e_y=+0,0667)", [[0, 100, 600, 0, 0], [0, 0, 600, 0, 0]]],
];
for (const [n, c] of casos) {
  const D = sint(ps, [c], { geo: [[1]], elu: [[1]] });
  const r = comprobarCombinada(D, z, D0);
  const N = c[0]![2]! + c[1]![2]!;
  const My = c.reduce((s, q, i) => s + q[4]! + 0.8 * q[0]! + q[2]! * (i === 0 ? -2 : 2), 0);
  const Mx = c.reduce((s, q) => s + q[3]! - 0.8 * q[1]!, 0);
  const m = mano(N, My / N, -Mx / N);
  console.log(`\n${n}\n  código: qb=${r.presion?.qb.toFixed(2)} sigMax=${r.presion?.sigmaMax.toFixed(2)} sigMin=${r.presion?.sigmaMin.toFixed(2)}\n  a mano: sigMax(Navier)=${m.sigMax.toFixed(2)} qb(Meyerhof)=${m.qbMeyerhof.toFixed(2)} (W=${m.W})`);
  console.log(filas(r, "exc") + "\n" + filas(r, "bear") + "\n" + filas(r, "over") + "\n" + filas(r, "slid") + "\n" + filas(r, "despegue"));
}
