/**
 * Fase ZT2 (regla de oro 1): la referencia congelada de `validacion/zt/congelar.ts`. Las ecuaciones, los
 * avisos y el estado de cada fila, idénticos; los números, a 1e-6 (el fixture se escribe con Bun y la prueba
 * corre en Node). Si falla tras un cambio, o el cambio es un error o es una mejora que hay que validar aparte
 * antes de regenerar el fixture.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { referenciaZT2, type ReferenciaZT2 } from "../../validacion/zt/congelar.ts";
import { iniciarNucleo } from "../nucleo/index.ts";

const congelado = JSON.parse(readFileSync(join(import.meta.dirname, "__fixtures__", "congelado-zt2.json"), "utf8")) as Record<string, ReferenciaZT2>;

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const cerca = (a: number | null, b: number | null, que: string) => {
  if (a === null || b === null) expect(a, que).toBe(b);
  else expect(Math.abs(a - b), que).toBeLessThanOrEqual(1e-6 * Math.max(1, Math.abs(b)));
};

describe("fase ZT2: referencia congelada de las zapatas en el cálculo", () => {
  for (const [nombre, ref] of Object.entries(congelado))
    it(nombre, () => {
      const r = referenciaZT2(nombre);
      expect(r.ecuaciones).toBe(ref.ecuaciones);
      expect(r.diagnosticos).toEqual(ref.diagnosticos);
      expect(Object.keys(r.muros)).toEqual(Object.keys(ref.muros));
      for (const [id, m] of Object.entries(r.muros)) {
        const o = ref.muros[id]!;
        cerca(m.area, o.area, `${id}: área`);
        cerca(m.maxima, o.maxima, `${id}: presión máxima`);
        cerca(m.minima, o.minima, `${id}: presión mínima`);
        m.N.forEach((v, k) => cerca(v, o.N[k]!, `${id}: N del caso ${k}`));
      }
      expect(r.zapatas.map((z) => [z.id, z.cumple, z.filas.map((f) => `${f[0]}:${f[2]}`)])).toEqual(ref.zapatas.map((z) => [z.id, z.cumple, z.filas.map((f) => `${f[0]}:${f[2]}`)]));
      r.zapatas.forEach((z, i) => z.filas.forEach((f, k) => cerca(f[1], ref.zapatas[i]!.filas[k]![1], `${z.id}: ${f[0]}`)));
    });
});
