/**
 * Fase EP4 (regla de oro 1): la referencia congelada de los encepados corridos propuestos
 * (`validacion/ep/congelarCorridos.ts`). Los textos, lo pendiente y el estado de cada fila, idénticos; las
 * reacciones y los aprovechamientos, a 1e-4. Si falla tras un cambio, o es un error o es una mejora que hay
 * que validar antes de regenerarla.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { MODELOS_CONGELADOS_EP4, referenciaEP4, type ReferenciaEP4 } from "../../validacion/ep/congelarCorridos.ts";
import { iniciarNucleo } from "../nucleo/index.ts";

const congelado = JSON.parse(readFileSync(join(import.meta.dirname, "__fixtures__", "congelado-ep4.json"), "utf8")) as Record<string, ReferenciaEP4>;

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

describe("fase EP4: referencia congelada de los encepados corridos", () => {
  for (const [nombre, f] of Object.entries(MODELOS_CONGELADOS_EP4))
    it(nombre, () => {
      const [r, ref] = [referenciaEP4(f), congelado[nombre]!];
      const sin = (x: ReferenciaEP4) => ({ ...x, corridos: x.corridos.map((c) => ({ ...c, maxima: null, minima: null, filas: c.filas.map((y) => `${y.id}:${y.estado}`) })) });
      expect(sin(r)).toEqual(sin(ref));
      const cerca = (a: number | null, b: number | null, que: string) => (a === null || b === null ? expect(a, que).toBe(b) : expect(Math.abs(a - b), que).toBeLessThanOrEqual(1e-4 * Math.max(1, Math.abs(b))));
      r.corridos.forEach((c, i) => {
        const o = ref.corridos[i]!;
        cerca(c.maxima, o.maxima, `${c.muro}: máxima`);
        cerca(c.minima, o.minima, `${c.muro}: mínima`);
        c.filas.forEach((x, j) => cerca(x.aprovechamiento, o.filas[j]!.aprovechamiento, `${c.muro}: ${x.id}`));
      });
    });
});
