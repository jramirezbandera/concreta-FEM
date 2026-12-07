import { readFileSync } from "node:fs";
import { calcular } from "D:/PROGRAMACION/Concreta FEM/src/motor/calcular.ts";
import { Diagnosticos } from "D:/PROGRAMACION/Concreta FEM/src/motor/diagnosticos.ts";
import { iniciarNucleo } from "D:/PROGRAMACION/Concreta FEM/src/nucleo/index.ts";
import { casosValidos } from "D:/PROGRAMACION/Concreta FEM/src/pruebas/comparar.ts";
import { compilar } from "D:/PROGRAMACION/Concreta FEM/src/compilador/compilar.ts";
import { resolverOpciones } from "D:/PROGRAMACION/Concreta FEM/src/compilador/fisico.ts";
import { EsfuerzosFranjasMuros } from "D:/PROGRAMACION/Concreta FEM/src/compilador/franjasMuros.ts";
import { validar } from "D:/PROGRAMACION/Concreta FEM/src/compilador/validar.ts";
export const E = 3e7, NU = 0.2;
export const material = { id: "H", tipo: "general" as const, E, G: E / (2 * (1 + NU)), peso: 0 };
export const plantas = (ids: string[], alturas: (number | null)[]) => ids.map((id, i) => ({ id, altura: alturas[i]!, diafragma: "ninguno" as const }));
export async function nucleo() { await iniciarNucleo(readFileSync("D:/PROGRAMACION/Concreta FEM/src/nucleo/pkg/nucleo_bg.wasm")); }
export function preparar(f: any, op: any = { tamanoMalla: 0.75, modificadores: {} }) {
  const c: any = compilar(f, op);
  if (!c.valido) throw new Error(c.diagnosticos.map((d: any) => d.codigo + ": " + d.mensaje).join("\n"));
  const avisos = c.diagnosticos.filter((d: any) => d.severidad !== "info").map((d: any) => d.codigo + ": " + d.mensaje);
  const casos = casosValidos(calcular(c.modelo));
  const ctx = validar(f, resolverOpciones(op), new Diagnosticos())!;
  return { c, casos, ctx, avisos, fm: new EsfuerzosFranjasMuros(ctx, c, casos) };
}
