/**
 * CO1-b (`docs/fem3d/comprobaciones.md` §8.42): el cortante de un pilar circular frente a un oráculo que
 * no razona la peor orientación, sino que gira el anillo por fuerza bruta (`validacion/co/oraculo_cortante_circular.py`,
 * Python sin dependencias, áreas de barra y fcd sin redondear). El JSON congelado lo escribe ese script.
 * - El menor d de todos los giros es el del programa, y la orientación que manda, una de sus candidatas.
 * - VRd y VRd,máx de las filas `cortante` y `biela`, a menos del 0,5 % (los redondeos del módulo).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { DemandasTramo } from "./demandas/pilares.ts";
import { comprobarTramo, seccionesCortanteCircular, type ArmadoPilar } from "./comprobar/pilares.ts";

interface Caso {
  id: string;
  D: number;
  fck: number;
  fyk: number;
  recubrimiento: number;
  cerco: number;
  separacion: number;
  anillo: [number, number];
  N: number;
  dMinimo: number;
  manda: { d: number; bw: number; nTraccion: number };
  VRd: number;
  VRdmax: number;
}

const { casos } = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "validacion", "co", "oraculo-cortante-circular.json"), "utf8")) as { casos: Caso[] };

const armado = (c: Caso): ArmadoPilar => ({
  recubrimiento: c.recubrimiento,
  fyk: c.fyk,
  cercos: { diametro: c.cerco, separacion: c.separacion },
  anillo: { n: c.anillo[0], diametro: c.anillo[1] },
});

function tramo(c: Caso, esfuerzos: number[]): DemandasTramo {
  return {
    planta: "P1",
    plantaBase: "P0",
    seccion: { id: "s", forma: "circular", D: c.D / 1000, material: "HA" },
    material: { id: "HA", tipo: "hormigon", fck: c.fck },
    giro: 0,
    longitud: 3,
    longitudLibre: 2.7,
    base: { s: 0, demandas: [{ comb: "oráculo", esfuerzos }] },
    cabeza: { s: 2.7, demandas: [] },
  };
}

describe("cortante del pilar circular frente al oráculo (CO1-b)", () => {
  it("el menor d de todos los giros, y la orientación que manda entre las candidatas", () => {
    for (const c of casos) {
      const s = seccionesCortanteCircular(c.D, armado(c));
      expect(s[0]!.d, c.id).toBeCloseTo(c.dMinimo, 6);
      expect(Math.min(...s.map((x) => x.d)), c.id).toBeCloseTo(c.dMinimo, 6);
      // La que manda en el oráculo es una de las candidatas, con su bw (2 000 cuerdas: a 0,05 mm)
      const igual = s.find((x) => x.nTraccion === c.manda.nTraccion && Math.abs(x.d - c.manda.d) < 1e-6);
      expect(igual, c.id).toBeDefined();
      expect(Math.abs(igual!.bw - c.manda.bw), c.id).toBeLessThan(0.05);
    }
  });

  it("VRd y VRd,máx de las filas, a menos del 0,5 % del oráculo", () => {
    const V = 50;
    for (const c of casos) {
      // El cortante, en una dirección cualquiera: la sección es isótropa
      const r = comprobarTramo(tramo(c, [c.N, 0.6 * V, -0.8 * V, 0, 5, 3]), armado(c));
      const fila = (id: string) => r.filas.find((f) => f.id === id)!;
      const VRd = V / fila("cortante").aprovechamiento;
      const VRdmax = V / fila("biela").aprovechamiento;
      expect(Math.abs(VRd / c.VRd - 1), `${c.id}: VRd ${VRd} frente a ${c.VRd}`).toBeLessThan(0.005);
      expect(Math.abs(VRdmax / c.VRdmax - 1), `${c.id}: VRd,máx ${VRdmax} frente a ${c.VRdmax}`).toBeLessThan(0.005);
    }
  });
});
