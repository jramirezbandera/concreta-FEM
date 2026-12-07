// Punzonamiento: ρl del módulo (media aritmética) frente a √(ρx·ρy) del CE A19 §6.4.4(1)
import { readFileSync } from "node:fs";
import { isolatedFootingDefaults } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/concreta/data/defaults.ts";
import { calcIsolatedFooting } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/concreta/lib/calculations/isolatedFooting.ts";
const o = JSON.parse(readFileSync("D:/PROGRAMACION/Concreta FEM/validacion/co/oraculo-zapata.json", "utf8").split("Infinity").join("1e999"));
const c = o.casos[6];
const base: any = { ...isolatedFootingDefaults, title: "", tipo: c.tipo, B: c.B, L: c.L, h: c.h, bc: c.bc, hc: c.hc, Df: c.Df, cover: c.cover, sigma_adm: 200, loadFactor: 1, fck: c.fck, fyk: c.fyk, phi_x: c.phix, s_x: c.sx, phi_y: c.phiy, s_y: c.sy, gamma_soil_kN_m3: c.gamma, mu_friction: c.mu, vigaX: false, vigaY: false, supLleva: false, N: c.N, Mx: c.Mx, My: c.My, loadsAreFactored: true, H: 0 };
const a = calcIsolatedFooting(base);
console.log("caso", c.id, "módulo u =", a.checks.find((x) => x.id === "punzonamiento")!.utilization.toFixed(4), "oráculo (√ρxρy) u =", c.armado.punzonamiento.toFixed(4));
// Barrido: una zapata flexible con parrillas muy distintas
for (const [px, sx, py, sy] of [[16, 200, 16, 200], [20, 125, 12, 200], [25, 100, 12, 300], [20, 100, 12, 250]]) {
  const r = calcIsolatedFooting({ ...base, B: 3, L: 3, h: 0.5, bc: 0.4, hc: 0.4, N: 1800, Mx: 0, My: 0, phi_x: px, s_x: sx, phi_y: py, s_y: sy });
  const ax = Math.PI * px * px / 4 / sx * 1000, ay = Math.PI * py * py / 4 / sy * 1000;
  const rx = ax / (1000 * r.d_x), ry = ay / (1000 * r.d_y), rm = Math.min((ax + ay) / 2 / (1000 * r.d_avg), 0.02), rg = Math.min(Math.sqrt(rx * ry), 0.02);
  const k = Math.min(1 + Math.sqrt(200 / r.d_avg), 2), vmin = 0.035 * k ** 1.5 * Math.sqrt(25);
  const v = (rho: number) => Math.max(0.12 * k * (100 * rho * 25) ** (1 / 3), vmin);
  console.log(`Ø${px}/${sx} + Ø${py}/${sy}: vRd,c módulo ${r.vRdc_punch.toFixed(4)} (media ${v(rm).toFixed(4)}), con √ρxρy ${v(rg).toFixed(4)} → el módulo da +${((r.vRdc_punch / v(rg) - 1) * 100).toFixed(1)} % de resistencia; u ${r.checks.find((x) => x.id === "punzonamiento")!.utilization.toFixed(3)} → ${(r.checks.find((x) => x.id === "punzonamiento")!.utilization * r.vRdc_punch / v(rg)).toFixed(3)}`);
}
