// Fuzz de los parches: módulo parcheado frente al original (deshaciendo los parches), con geometrías intercaladas
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { PARCHES } from "D:/PROGRAMACION/Concreta FEM/scripts/copiar-concreta.ts";
import { isolatedFootingDefaults } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/concreta/data/defaults.ts";
import { calcIsolatedFooting } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/concreta/lib/calculations/isolatedFooting.ts";
const FICHERO = "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/concreta/lib/calculations/isolatedFooting.ts";
let texto = readFileSync(FICHERO, "utf8");
for (const p of [...PARCHES].reverse()) { if (texto.split(p.a).length !== 2) throw new Error("parche"); texto = texto.replace(p.a, () => p.de); }
texto = texto.replace(/(from\s+['"])(\.[^'"]+)(['"])/g, (_, a, r, c) => `${a}${pathToFileURL(resolve(dirname(FICHERO), r)).href}${c}`);
const f = join(import.meta.dirname, "tmp_orig", "isolatedFooting.ts"); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, texto);
const original = (await import(pathToFileURL(f).href)).calcIsolatedFooting;
let s = 12345; const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const el = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
const bits = (x: unknown) => JSON.stringify(x, (_k, v) => { if (typeof v !== "number") return v; const b = new DataView(new ArrayBuffer(8)); b.setFloat64(0, v); return "n" + b.getBigUint64(0).toString(16); });
let dif = 0, n = 0, punz = 0;
for (let k = 0; k < 6000; k++) {
  const tipo = el(["centrada", "medianera", "esquina"] as const);
  const bc = el([0.3, 0.4]); const hc = el([0.3, 0.4, 0.6]);
  const B = el([1.0, 1.5, 2.0, 3.0]); const L = el([1.0, 1.5, 2.0, 3.0, 4.0]); const h = el([0.4, 0.5, 0.8]);
  const N = 100 + 2000 * r(); const e = el([0, 0.05, 0.3, 0.8, 1.2]);
  const inp = { ...isolatedFootingDefaults, tipo, bc, hc, B, L, h, Df: h + el([0, 0.5]), cover: 50, phi_x: el([12, 16]), phi_y: el([12, 20]), s_x: 200, s_y: 200,
    ...(tipo !== "centrada" && r() < 0.4 ? { vigaX: true, luzX: 5 } : {}), ...(tipo === "esquina" && r() < 0.4 ? { vigaY: true, luzY: 5 } : {}),
    loadsAreFactored: r() < 0.6, loadFactor: 1, N, Mx: (r() - 0.5) * 2 * e * N, My: (r() - 0.5) * 2 * e * N, H: 0 };
  const a = bits(calcIsolatedFooting(inp as any)), b = bits(original(inp)); n++;
  if (a !== b) { dif++; if (dif < 4) console.log("DIF", JSON.stringify(inp)); }
  if (a.includes("punzonamiento")) punz++;
}
console.log("entradas", n, "distintas", dif, "con punzonamiento", punz);
