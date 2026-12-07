// El módulo (como lo llama comprobar/zapatas.ts) frente al oráculo independiente de Python
import { readFileSync } from "node:fs";
import { isolatedFootingDefaults } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/concreta/data/defaults.ts";
import { calcIsolatedFooting } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/concreta/lib/calculations/isolatedFooting.ts";
const o = JSON.parse(readFileSync("D:/PROGRAMACION/Concreta FEM/validacion/co/oraculo-zapata.json", "utf8").split("Infinity").join("1e999"));
const rel = (a: number, b: number) => (a === b ? 0 : Math.abs(a - b) / Math.max(Math.abs(b), 1e-12));
let peor = 0;
for (const c of o.casos) {
  const base: any = { ...isolatedFootingDefaults, title: "", tipo: c.tipo, B: c.B, L: c.L, h: c.h, bc: c.bc, hc: c.hc, Df: c.Df, cover: c.cover, sigma_adm: 200, loadFactor: 1, fck: c.fck, fyk: c.fyk, phi_x: c.phix, s_x: c.sx, phi_y: c.phiy, s_y: c.sy, gamma_soil_kN_m3: c.gamma, mu_friction: c.mu, vigaX: false, vigaY: false, supLleva: false, N: c.N, Mx: c.Mx, My: c.My };
  const t = calcIsolatedFooting({ ...base, loadsAreFactored: false, H: 0 });
  const s = c.H > 0 ? calcIsolatedFooting({ ...base, loadsAreFactored: false, H: c.H }) : null;
  const a = calcIsolatedFooting({ ...base, loadsAreFactored: true, H: 0 });
  const punz = a.checks.find((x) => x.id === "punzonamiento")!.utilization;
  const pares: [string, number, number][] = [
    ["qb", t.qb, c.terreno.qb], ["σmax", t.sigma_max, c.terreno.sigmaMax], ["σmin", t.sigma_min, c.terreno.sigmaMin],
    ["FSvx", t.FS_overturn_x, c.terreno.FSvuelcoX ?? Infinity], ["FSvy", t.FS_overturn_y, c.terreno.FSvuelcoY ?? Infinity],
    ...(s ? [["FSd", s.FS_sliding, c.terreno.FSdeslizamiento] as [string, number, number]] : []),
    ["σEd", a.sigma_Ed_uniform, c.armado.sigma], ["MEdx", a.MEd_x, c.armado.MEdx], ["MEdy", a.MEd_y, c.armado.MEdy], ["VEdx", a.VEd_x, c.armado.VEdx], ["VEdy", a.VEd_y, c.armado.VEdy],
    ["Tdx", a.Td_x, c.armado.Tdx], ["Tdy", a.Td_y, c.armado.Tdy], ["punz", punz, c.armado.punzonamiento],
  ];
  console.log(c.id, "rígida", a.isRigid, c.armado.rigida, pares.map(([n, x, y]) => { const r = rel(x, y); if (Number.isFinite(r)) peor = Math.max(peor, r); return `${n} ${(r * 100).toFixed(2)}%`; }).join(" "));
}
console.log("peor", (peor * 100).toFixed(2), "%");
