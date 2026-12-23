/**
 * `seccionNM.ts`: la bisección de `computeAxis` con las integraciones justas da los mismos bits que la de
 * Concreta (rehecha aquí con su `calcNM`, que no lleva parche), en secciones al azar: poco y mucho armado,
 * simétricas y no, con barras intermedias, de fck 25 a 90, con los γ del sismo, y con axiles desde casi la
 * tracción pura hasta casi NRd,máx (la fibra neutra dentro y fuera de la sección).
 */
import { describe, expect, it } from "vitest";
import { getConcrete, getFyd } from "./concreta/data/materials.ts";
import { calcNM, computeAxis, type BarGroup, type PRDiagram } from "./concreta/lib/calculations/rcColumns.ts";
import { SeccionNM } from "./seccionNM.ts";

/** El cuerpo de `computeAxis` sin el parche (`scripts/parches-concreta/pilar-axil.de.txt`). */
function bisectar(NEd: number, depth: number, width: number, bars: BarGroup[], fcd: number, fyd: number, pr: PRDiagram): { x: number; M: number } {
  let xLo = 1e-3;
  let xHi = 2 * depth;
  for (let g = 0; g < 24 && calcNM(xHi, width, depth, bars, fcd, fyd, pr).NRd < NEd; g++) xHi *= 2;
  for (let i = 0; i < 80; i++) {
    const xMid = (xLo + xHi) / 2;
    if (calcNM(xMid, width, depth, bars, fcd, fyd, pr).NRd < NEd) xLo = xMid;
    else xHi = xMid;
  }
  const x = (xLo + xHi) / 2;
  return { x, M: calcNM(x, width, depth, bars, fcd, fyd, pr).MRd };
}

function azar(semilla: number): () => number {
  let s = semilla >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

/** Cuántas secciones; `SECCIONES=…` para una pasada larga. */
const N = Number(process.env.SECCIONES ?? 800);
const AXILES = 12;

describe("la bisección del axil", () => {
  it("con los mismos bits que la de Concreta", () => {
    const r = azar(20261223);
    const elegir = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
    let dentro = 0;
    let fuera = 0;
    let cotas = 0;
    let holgura = 0;
    for (let k = 0; k < N; k++) {
      const mat = getConcrete(elegir([25, 30, 35, 40, 50, 60, 80]));
      const depth = elegir([120, 200, 250, 300, 350, 400, 600, 1000, 3000]) + (r() < 0.3 ? Math.round(50 * r()) : 0);
      const width = elegir([1000, 250, 300, 400, 200, 720]);
      const sismo = r() < 0.3;
      const fcd = sismo ? (mat.fcd * 1.5) / 1.3 : mat.fcd;
      const fyd = getFyd(elegir([400, 500])) * (sismo ? 1.15 : 1);
      const pr: PRDiagram = { epsC2: mat.eps_c2, epsCu: mat.eps_cu, nExp: mat.n };
      const rec = 30 + 25 * r();
      const cuantia = elegir([0.0005, 0.002, 0.005, 0.01, 0.03]) * depth * width;
      const bars: BarGroup[] = [
        { y: rec, area: cuantia * r() },
        { y: depth - 30 - 25 * r(), area: cuantia * r() },
      ];
      const n = elegir([0, 0, 1, 3, 8]);
      for (let i = 1; i <= n; i++) bars.push({ y: rec + (i * (depth - 2 * rec)) / (n + 1), area: (cuantia * r()) / 4 });
      const As = bars.reduce((x, b) => x + b.area, 0);
      const NRdMax = fcd * (depth * width - As) + Math.min(fyd, 400) * As;
      const NtRd = As * fyd;
      // La rejilla de la cota, hecha desde el principio (en la obra, tras unas cuantas consultas)
      const seccion = new SeccionNM(depth, width, bars, fcd, fyd, pr, NRdMax);
      for (let i = 0; i < 20; i++) seccion.momentoMinimo(0);
      for (let i = 0; i < AXILES; i++) {
        const NEd = i === 0 ? 0 : i === 1 ? -NtRd * (1 - 1e-6 * r()) : i === 2 ? NRdMax * (1 - 1e-3 * r()) : i === 3 ? NRdMax * (0.6 + 0.4 * r()) : -NtRd + (NtRd + 0.6 * NRdMax) * r();
        const a = bisectar(NEd, depth, width, bars, fcd, fyd, pr);
        const b = computeAxis(NEd, depth, width, bars, fcd, fyd, pr, NRdMax);
        if (!Object.is(a.x, b.x_star) || !Object.is(a.M, b.MRd_Nmm)) expect({ k, i, x: b.x_star, M: b.MRd_Nmm, depth, width, bars, NEd }).toEqual({ k, i, x: a.x, M: a.M, depth, width, bars, NEd });
        // `momentoMinimo`: nunca por encima del momento de verdad, y cerca de él
        const minimo = seccion.momentoMinimo(NEd);
        if (minimo > 0) {
          if (!(minimo <= a.M)) expect({ k, i, minimo }).toEqual({ k, i, minimo: `≤ ${a.M}` });
          cotas++;
          holgura += minimo / a.M;
        }
        if (a.x <= depth) dentro++;
        else fuera++;
      }
    }
    expect(dentro).toBeGreaterThan(N);
    expect(fuera).toBeGreaterThan(N);
    expect(cotas).toBeGreaterThan(N * 4);
    expect(holgura / cotas).toBeGreaterThan(0.85);
  });
});
