/**
 * Fase CO5, criterio 11 (`docs/fem3d/comprobaciones.md` §8.33; auditoría 3, Z1-H2): el módulo de
 * zapatas, como lo llama `comprobar/zapatas.ts`, frente al oráculo independiente en Python
 * (`validacion/co/oraculo_zapata.py`, que escribe `oraculo-zapata.json`): la ley de presiones por
 * franjas, el área equivalente, el vuelco y el deslizamiento por la estática de cada borde, la flexión,
 * el cortante, el tirante y el punzonamiento con la presión lineal, por franjas. Un FS sin momento volcador va en el
 * JSON como null (infinito). El punzonamiento del oráculo va con ρl = √(ρx·ρy), como el módulo.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isolatedFootingDefaults, type IsolatedFootingInputs } from "./concreta/data/defaults.ts";
import { calcIsolatedFooting } from "./concreta/lib/calculations/isolatedFooting.ts";

interface CasoZapata {
  id: string;
  tipo: IsolatedFootingInputs["tipo"];
  B: number;
  L: number;
  h: number;
  bc: number;
  hc: number;
  Df: number;
  cover: number;
  fck: number;
  fyk: number;
  phix: number;
  sx: number;
  phiy: number;
  sy: number;
  gamma: number;
  mu: number;
  N: number;
  Mx: number;
  My: number;
  H: number;
  terreno: { qb: number; sigmaMax: number; sigmaMin: number; FSvuelcoX: number | null; FSvuelcoY: number | null; FSdeslizamiento: number };
  armado: { rigida: boolean; MEdx: number; MEdy: number; VEdx: number; VEdy: number; Tdx: number; Tdy: number; AsTirantex: number; AsTirantey: number; punzonamiento: number };
}

const { casos } = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "validacion", "co", "oraculo-zapata.json"), "utf8")) as { casos: CasoZapata[] };
const inf = (x: number | null) => x ?? Infinity;

describe("CO5: el módulo de zapatas frente al oráculo", () => {
  it("el JSON del oráculo es válido y tiene sus casos", () => {
    expect(casos.length).toBeGreaterThanOrEqual(7);
  });
  for (const c of casos) {
    it(c.id, () => {
      const base: IsolatedFootingInputs = { ...isolatedFootingDefaults, title: "", tipo: c.tipo, B: c.B, L: c.L, h: c.h, bc: c.bc, hc: c.hc, Df: c.Df, cover: c.cover, sigma_adm: 200, loadFactor: 1, fck: c.fck, fyk: c.fyk, phi_x: c.phix, s_x: c.sx, phi_y: c.phiy, s_y: c.sy, gamma_soil_kN_m3: c.gamma, mu_friction: c.mu, vigaX: false, vigaY: false, supLleva: false, N: c.N, Mx: c.Mx, My: c.My, Hx: 0, Hy: 0, loadsAreFactored: false };
      const t = calcIsolatedFooting(base);
      const a = calcIsolatedFooting({ ...base, loadsAreFactored: true });
      expect(t.error ?? a.error).toBeFalsy();
      const cerca = (x: number, y: number, tol: number, que: string) => {
        if (!Number.isFinite(y)) return expect(x, que).toBe(y);
        expect(Math.abs(x - y), `${que}: ${x} frente a ${y}`).toBeLessThanOrEqual(tol * Math.max(Math.abs(y), 1));
      };
      // El terreno
      cerca(t.qb, c.terreno.qb, 1e-6, "qb");
      cerca(t.sigma_max, c.terreno.sigmaMax, 1e-4, "σmáx");
      cerca(t.sigma_min, c.terreno.sigmaMin, 1e-4, "σmín");
      cerca(t.FS_overturn_x, inf(c.terreno.FSvuelcoX), 1e-6, "FS vuelco x");
      cerca(t.FS_overturn_y, inf(c.terreno.FSvuelcoY), 1e-6, "FS vuelco y");
      if (c.H > 0) cerca(calcIsolatedFooting({ ...base, Hx: c.H * 0.6, Hy: c.H * 0.8 }).FS_sliding, c.terreno.FSdeslizamiento, 1e-6, "FS deslizamiento");
      // El armado
      expect(a.isRigid).toBe(c.armado.rigida);
      cerca(a.MEd_x, c.armado.MEdx, 1e-4, "MEd x");
      cerca(a.MEd_y, c.armado.MEdy, 1e-4, "MEd y");
      cerca(a.VEd_x, c.armado.VEdx, 1e-4, "VEd x");
      cerca(a.VEd_y, c.armado.VEdy, 1e-4, "VEd y");
      cerca(a.Td_x, c.armado.Tdx, 1e-4, "Td x");
      cerca(a.Td_y, c.armado.Tdy, 1e-4, "Td y");
      if (a.isRigid) {
        cerca(a.As_req_x, c.armado.AsTirantex, 1e-4, "As del tirante x");
        cerca(a.As_req_y, c.armado.AsTirantey, 1e-4, "As del tirante y");
      }
      // El punzonamiento: el oráculo busca el peor perímetro en 400 puntos (≤ 0,5 %)
      cerca(a.checks.find((x) => x.id === "punzonamiento")!.utilization, c.armado.punzonamiento, 5e-3, "punzonamiento");
    });
  }
});
