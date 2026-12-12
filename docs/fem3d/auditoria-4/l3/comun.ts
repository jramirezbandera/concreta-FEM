/**
 * Auditoría 4, parcela L3: lo común a los scripts. Se lanzan desde la raíz:
 *   bun docs/fem3d/auditoria-4/l3/<script>.ts
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { calcular } from "../../../../src/motor/calcular.ts";
import { Diagnosticos } from "../../../../src/motor/diagnosticos.ts";
import type { ResultadoCaso } from "../../../../src/motor/modelo.ts";
import { iniciarNucleo } from "../../../../src/nucleo/index.ts";
import { compilar, type ResultadoCompilacion } from "../../../../src/compilador/compilar.ts";
import { EsfuerzosFranjas } from "../../../../src/compilador/esfuerzosFranjas.ts";
import { resolverOpciones, type ModeloFisico, type OpcionesCompilacion, type Vec2 } from "../../../../src/compilador/fisico.ts";
import { validar, type Contexto } from "../../../../src/compilador/validar.ts";

export type Valido = Extract<ResultadoCompilacion, { valido: true }>;

export async function nucleo(): Promise<void> {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
}

export interface Resuelto {
  f: ModeloFisico;
  r: Valido;
  casos: ResultadoCaso[];
  ctx: Contexto;
  ef: EsfuerzosFranjas;
  avisos: { codigo: string; mensaje: string }[];
}

export function resolver(f: ModeloFisico, op: OpcionesCompilacion, opEf: ConstructorParameters<typeof EsfuerzosFranjas>[3] = {}): Resuelto {
  const c = compilar(f, op);
  if (!c.valido) throw new Error("no compila:\n" + c.diagnosticos.filter((d) => d.severidad === "error").map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  const res = calcular(c.modelo);
  if (!res.valido) throw new Error("cálculo no válido:\n" + res.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  const diag = new Diagnosticos();
  const ctx = validar(f, resolverOpciones(op), diag)!;
  return { f, r: c, casos: res.casos, ctx, ef: new EsfuerzosFranjas(ctx, c, res.casos, opEf), avisos: c.diagnosticos.filter((d) => d.severidad !== "error").map((d) => ({ codigo: d.codigo, mensaje: d.mensaje })) };
}

/** Giro en planta (grados) alrededor del origen, con el coseno y el seno redondeados a 1e-12. */
export function giro(grados: number): { T: (q: Vec2) => Vec2; c: number; s: number } {
  const a = (grados * Math.PI) / 180;
  const [c, s] = [Math.round(Math.cos(a) * 1e12) / 1e12, Math.round(Math.sin(a) * 1e12) / 1e12];
  return { T: ([x, y]) => [c * x - s * y, s * x + c * y], c, s };
}

export const pct = (a: number, b: number): string => (b === 0 ? "—" : `${(((a - b) / Math.abs(b)) * 100).toFixed(2)} %`);
export const f3 = (x: number): string => (Number.isFinite(x) ? x.toFixed(3) : String(x));

/** Tabla en texto. */
export function tabla(cab: string[], filas: (string | number)[][]): void {
  const t = [cab, ...filas.map((f) => f.map((x) => (typeof x === "number" ? f3(x) : x)))];
  const w = cab.map((_, j) => Math.max(...t.map((f) => String(f[j] ?? "").length)));
  for (const f of t) console.log("  " + f.map((x, j) => String(x ?? "").padStart(w[j]!)).join("  "));
}
