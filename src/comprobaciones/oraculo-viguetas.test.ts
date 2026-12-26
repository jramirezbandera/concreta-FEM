/**
 * Fase UN2 (`docs/fem3d/unidireccionales.md` §5): las viguetas de hormigón, tal como las comprueba el
 * programa, frente a un oráculo que no es suyo (`validacion/un/oraculo_viguetas.py`): el integrador de la
 * sección, el cortante escrito aparte y la flecha por integración de la curvatura.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { armadoViguetas, enLaCapa, entradaVigueta, factorFisuradaT, fisuraSuperior, seccionesVigueta } from "./comprobar/viguetas.ts";
import { vrdcCara } from "./comprobar/losas.ts";
import { crackedDeflectionFactor } from "./concreta/lib/calculations/crackedDeflection.ts";
import { calcForjados } from "./concreta/lib/calculations/rcSlabs.ts";

interface Caso {
  id: string;
  h: number;
  hf: number;
  bw: number;
  bf: number;
  luz: number;
  fck: number;
  recubrimiento: number;
  inferior: [number, number];
  superior: [number, number];
  q: number;
  bEff: number;
  MRdPositivo: number;
  MRdNegativo: number;
  VRdcPositivo: number;
  VRdcNegativo: number;
  flechaElastica: number;
  flechaDiferida: number;
  flechaInstantanea: number;
}
const { casos } = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "validacion", "un", "oraculo-viguetas.json"), "utf8")) as { casos: Caso[] };
const cerca = (a: number, b: number, tol: number, que: string) => expect(Math.abs(a - b) / Math.abs(b), `${que}: ${a} frente a ${b}`).toBeLessThanOrEqual(tol);

describe("UN2: las viguetas de hormigón frente al oráculo independiente", () => {
  for (const c of casos)
    it(c.id, () => {
      const g = { bf: c.bf, hf: c.hf, bw: c.bw, h: c.h, fck: c.fck };
      const a = armadoViguetas({ inferior: { n: c.inferior[0], diametro: c.inferior[1] }, negativos: { n: c.superior[0], diametro: c.superior[1] } }, { recubrimiento: c.recubrimiento });
      const r = seccionesVigueta(g, a, c.luz, "apoyos").res;
      expect(r.valid).toBe(true);
      cerca(r.bEff, c.bEff, 1e-12, "ala eficaz");
      cerca(r.vano.MRd, c.MRdPositivo, 0.015, "MRd+");
      cerca(r.apoyo.MRd, c.MRdNegativo, 0.015, "MRd−");
      cerca(vrdcCara(r.vano, c.bw, c.fck), c.VRdcPositivo, 0.003, "VRd,c con la inferior");
      cerca(vrdcCara(r.apoyo, c.bw, c.fck), c.VRdcNegativo, 0.003, "VRd,c con la superior");
      // La flecha: con la rigidez de la sección más fisurada en todo el vano, no menos que la integrada; lo que
      // le sobra es mayor cuanto menos fisurada está la vigueta (hasta un 14 % en la de 20+4, que fisura sólo en el centro)
      const M = (c.q * (c.luz / 1000) ** 2) / 8;
      for (const [phi, integrada] of [[2, c.flechaDiferida], [0, c.flechaInstantanea]] as const) {
        const programa = factorFisuradaT(g, c.bEff, r.vano.As, r.vano.d, M, phi, "inferior").k * c.flechaElastica;
        expect(programa / integrada, `φ = ${phi}`).toBeGreaterThan(0.99);
        expect(programa / integrada, `φ = ${phi}`).toBeLessThan(1.15);
      }
    });
});

describe("las barras de arriba, en la capa", () => {
  const g = { bf: 700, hf: 50, bw: 150, h: 300, fck: 25 };
  it("donde también caben entre los cercos, los números del módulo", () => {
    const a = armadoViguetas({ inferior: { n: 2, diametro: 12 }, negativos: { n: 2, diametro: 16 }, cercos: { diametro: 6, separacion: 150 } });
    const M = { apoyo_Md: 20, apoyo_M_G: 14 };
    const [m, r] = [calcForjados({ ...entradaVigueta(g, a, 5000, "apoyos").entrada, ...M }), seccionesVigueta(g, a, 5000, "apoyos", M).res];
    for (const k of ["d", "As", "MRd", "wk"] as const) expect(r.apoyo[k] / m.apoyo[k], k).toBeCloseTo(1, 6);
    expect(r.vano.MRd).toBe(m.vano.MRd);
    expect(r.VRdmax).toBeCloseTo(m.VRdmax, 9);
    expect(m.apoyo.wk).toBeGreaterThan(0.05);
    expect(fisuraSuperior(g, 36, m.apoyo.As, m.apoyo.d, 16, 14, 0)).toBeCloseTo(m.apoyo.wk, 9);
  });
  it("si no caben en la capa con su recubrimiento, van entre los cercos", () => {
    const a = armadoViguetas({ inferior: { n: 2, diametro: 12 }, negativos: { n: 2, diametro: 25 } });
    expect(enLaCapa(g, a, [{ diametro: 20 }])).toBe(true);
    expect(enLaCapa(g, a, [{ diametro: 25 }])).toBe(false);
    expect(seccionesVigueta({ ...g, bw: 120 }, a, 5000, "apoyos").res.apoyo.checks.some((f) => f.id.startsWith("bar-spacing") && f.status === "fail")).toBe(true);
  });
});

describe("el factor de la T", () => {
  it("con el ala igual al nervio, es el de la sección rectangular de Concreta", () => {
    for (const [b, h, As, M, phi] of [[200, 300, 226, 20, 2], [300, 500, 942, 120, 0], [120, 300, 402, 18, 2], [150, 350, 226, 3, 1.5]] as const) {
      const d = h - 40;
      const [t, r] = [factorFisuradaT({ bf: b, hf: 50, bw: b, h, fck: 25 }, b, As, d, M, phi, "inferior"), crackedDeflectionFactor({ b, h, fck: 25, As, d, Mcp: M, phiEf: phi })];
      expect(t.k / r.k).toBeCloseTo(1, 9);
      expect(t.zeta).toBeCloseTo(r.zeta, 9);
    }
  });
});
