/**
 * SM-1 (`docs/fem3d/comprobaciones.md` §8.53): la flexión esviada de los pilares con la sección exacta y los
 * γ de la situación sísmica.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getBarArea } from "../concreta/data/rebar.ts";
import { getConcrete, getFyd } from "../concreta/data/materials.ts";
import { calcRCColumn } from "../concreta/lib/calculations/rcColumns.ts";
import type { ArmadoPilar } from "../armado.ts";
import type { Demanda, DemandasTramo } from "../demandas/pilares.ts";
import type { EntradaPilar } from "./entradaPilar.ts";
import { momentoEsviado, superficieEsviada, type SeccionEsviada } from "./flexionEsviada.ts";
import { GAMMAS_SISMO, resistencias } from "./gammas.ts";
import { comprobarTramo, entradaModulo } from "./pilares.ts";

interface Caso { b: number; h: number; fck: number; gc: number; gs: number; rec: number; cerco: number; esq: number; nB: number; oB: number; nH: number; oH: number; N: number; beta: number; MRd: number }
const CASOS = JSON.parse(readFileSync(new URL("../__fixtures__/oraculo-esviada.json", import.meta.url), "utf8")) as Caso[];

function seccion(c: Omit<Caso, "N" | "beta" | "MRd">, area = (o: number) => (Math.PI * o * o) / 4): SeccionEsviada {
  const d = c.rec + c.cerco + c.esq / 2;
  const [v, w] = [c.h / 2 - d, c.b / 2 - d];
  const barras: { v: number; w: number; area: number }[] = [];
  for (const i of [-1, 1]) {
    for (const j of [-1, 1]) barras.push({ v: i * v, w: j * w, area: area(c.esq) });
    for (let k = 1; k <= c.nB; k++) barras.push({ v: i * v, w: -w + (2 * w * k) / (c.nB + 1), area: area(c.oB) });
    for (let k = 1; k <= c.nH; k++) barras.push({ v: -v + (2 * v * k) / (c.nH + 1), w: i * w, area: area(c.oH) });
  }
  return { b: c.b, h: c.h, barras, fcd: c.fck / c.gc, fyd: 500 / c.gs, epsC2: 0.002, epsCu: 0.0035, nExp: 2 };
}
const armadoDe = (c: Omit<Caso, "N" | "beta" | "MRd" | "gc" | "gs">): ArmadoPilar => ({
  esquinas: c.esq, caraB: { n: c.nB, diametro: c.oB }, caraH: { n: c.nH, diametro: c.oH }, cercos: { diametro: c.cerco, separacion: 100 }, recubrimiento: c.rec, fyk: 500,
});
const BASE = { b: 300, h: 400, fck: 30, rec: 30, cerco: 6, esq: 20, nB: 1, oB: 16, nH: 1, oH: 16 };
const tramo = (demandas: Demanda[]): DemandasTramo => ({
  planta: "F1", plantaBase: "CIM", seccion: { id: "P", forma: "rectangular", material: "HA-30", b: 0.3, h: 0.4 } as DemandasTramo["seccion"],
  material: { id: "HA-30", tipo: "hormigon", fck: 30 } as DemandasTramo["material"], giro: 0, longitud: 3, longitudLibre: 2.6,
  base: { s: 0, demandas }, cabeza: { s: 2.6, demandas: [] },
});
const fila = (d: Demanda, id: string, a = armadoDe(BASE)) => comprobarTramo(tramo([d]), a).filas.find((f) => f.id === id)!;

describe("SM-1: la flexión esviada con la sección exacta", () => {
  it("frente a un oráculo de fibras en Python, a ≤ 0,6 % y nunca por encima", () => {
    let peor = 0;
    for (const c of CASOS) {
      const t = (c.beta * Math.PI) / 180;
      const M = momentoEsviado(superficieEsviada(seccion(c)), c.N, Math.cos(t), Math.sin(t))!;
      expect(M / c.MRd, JSON.stringify(c)).toBeLessThan(1.001);
      peor = Math.max(peor, 1 - M / c.MRd);
    }
    expect(peor).toBeLessThan(0.006);
  });

  it("con el momento en un eje, lo del módulo de pilares", () => {
    for (const g of [undefined, GAMMAS_SISMO])
      for (const N of [50, 400, 1200, 2000]) {
        const e: EntradaPilar = { sectionType: "rectangular", b: 300, h: 400, fck: 30, Nd: N, MEdy: 10, MEdz: 10, L: 3, beta: 1 };
        const r = calcRCColumn(entradaModulo(e, armadoDe(BASE), g));
        const s = superficieEsviada({ ...seccion({ ...BASE, gc: 1.5, gs: 1.15 }, getBarArea), ...resistencias(30, 500, g) });
        expect(s.NRdMax).toBeCloseTo(r.NRd_max, 6);
        for (const [y, z, MRd] of [[1, 0, r.MRdy], [0, 1, r.MRdz]] as const) {
          const M = momentoEsviado(s, N, y, z)!;
          expect(M / MRd).toBeLessThan(1.0005);
          expect(M / MRd).toBeGreaterThan(0.995);
        }
      }
  });

  it("nunca menos que el mayor de los dos ejes, ni más que su suma", () => {
    for (const N of [-200, 60, 300, 900, 1800])
      for (const [My, Mz] of [[40, 5], [40, 30], [10, 50]] as const) {
        const s = superficieEsviada(seccion({ ...BASE, gc: 1.5, gs: 1.15 }));
        const u = Math.hypot(My, Mz) / momentoEsviado(s, N, My, Mz)!;
        const [uy, uz] = [My / momentoEsviado(s, N, 1, 0)!, Mz / momentoEsviado(s, N, 0, 1)!];
        expect(u).toBeGreaterThanOrEqual(Math.max(uy, uz) - 1e-9);
        expect(u).toBeLessThanOrEqual(uy + uz + 1e-9);
      }
  });

  it("sin equilibrio posible no da resistencia", () => {
    const s = superficieEsviada(seccion({ ...BASE, gc: 1.5, gs: 1.15 }));
    expect(momentoEsviado(s, s.NRdMax, 1, 1)).toBeNull();
    expect(momentoEsviado(s, -s.NtRd, 1, 1)).toBeNull();
    expect(comprobarTramo(tramo([{ comb: "x", esfuerzos: [-1e4, 0, 0, 0, 10, 10] }]), armadoDe(BASE)).cumple).toBe(false);
  });
});

describe("SM-1: los γ de la situación sísmica", () => {
  it("fcd, fyd y fctd con 1,3 y 1,0; sin ellos, los del módulo", () => {
    expect(resistencias(30, 500, GAMMAS_SISMO).fcd).toBeCloseTo(30 / 1.3, 12);
    expect(resistencias(30, 500, GAMMAS_SISMO).fyd).toBeCloseTo(500, 12);
    expect(resistencias(30, 500, GAMMAS_SISMO).fctd).toBeCloseTo((0.7 * getConcrete(30).fctm) / 1.3, 12);
    expect(resistencias(30, 500).fcd).toBe(getConcrete(30).fcd);
    expect(resistencias(30, 500).fyd).toBe(getFyd(500));
  });

  it("sólo las demandas de la situación sísmica los llevan, y con ellos cada fila resistente baja", () => {
    const esfuerzos = [-300, 40, 60, 0, 90, 40];
    const pt: Demanda = { comb: "ELU-PT-1", esfuerzos };
    const sis: Demanda = { comb: "ELU-SIS-1", esfuerzos, sismica: true };
    for (const id of ["nd-max", "nm-y", "nm-z", "biaxial-check", "cortante-y", "cortante-z", "biela-z"]) {
      expect(fila(sis, id).aprovechamiento, id).toBeLessThan(fila(pt, id).aprovechamiento);
      expect(fila(sis, id).descripcion).toContain("γc = 1,3");
      expect(fila(pt, id).descripcion).not.toContain("γc = 1,3");
    }
    // Cercos: VRd,s crece justo con γs
    expect(fila(pt, "cortante-z").aprovechamiento / fila(sis, "cortante-z").aprovechamiento).toBeCloseTo(1.15, 3);
    // Las reglas de armado no cambian
    for (const id of ["stirrup-spacing", "as-max", "as-min"]) expect(fila(sis, id).aprovechamiento).toBe(fila(pt, id).aprovechamiento);
  });

  it("también en tracción y con torsor", () => {
    const con = (esfuerzos: number[], id: string) => [fila({ comb: "a", esfuerzos }, id), fila({ comb: "b", esfuerzos, sismica: true }, id)] as const;
    for (const [e, id] of [[[200, 0, 0, 0, 20, 10], "traccion"], [[200, 0, 0, 0, 20, 10], "flexotraccion"], [[-200, 20, 40, 15, 20, 10], "torsion-cercos"], [[-200, 20, 40, 15, 20, 10], "torsion-biela"], [[-200, 20, 40, 15, 20, 10], "torsion-longitudinal"]] as const) {
      const [p, s] = con([...e], id);
      expect(s.aprovechamiento, id).toBeLessThan(p.aprovechamiento);
    }
  });
});
