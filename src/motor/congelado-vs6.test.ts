/** VS6 (`docs/fem3d/viento-sismo.md` §15): la referencia congelada de la masa en los nudos (`validacion/vs6/congelar.ts`). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { modalDe } from "../../validacion/vs2/modelos-oraculo.ts";
import { resumen } from "../../validacion/vs6/congelar.ts";
import { MODELOS } from "../../validacion/vs6/modelos-oraculo.ts";
import { iniciarNucleo } from "../nucleo/index.ts";

const CONGELADO = JSON.parse(readFileSync(join(import.meta.dirname, "__fixtures__", "congelado-vs6.json"), "utf8")) as Record<string, unknown>;

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

function comparar(a: unknown, b: unknown, donde: string): void {
  if (typeof b === "number") return void expect(Math.abs((a as number) - b), donde).toBeLessThan(1e-7 * Math.max(1, Math.abs(b)) * (Math.abs(b) < 1e-2 ? 1e-1 : 1));
  if (Array.isArray(b)) expect((a as unknown[]).length, donde).toBe(b.length);
  for (const k of Object.keys(b as object)) comparar((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${donde}.${k}`);
}

describe("VS6: referencia congelada", () => {
  for (const [nombre, x] of Object.entries(MODELOS)) it(nombre, () => comparar(resumen(modalDe(x.modelo())), CONGELADO[nombre], nombre));
});
