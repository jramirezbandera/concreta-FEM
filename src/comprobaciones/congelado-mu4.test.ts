/**
 * Fase MU4 (regla de oro 1): la referencia congelada de la zapata corrida de
 * `validacion/mu/congelarCorridas.ts`. La zapata propuesta de cada muro, si cumple, lo pendiente, cómo
 * se equilibra cada tramo y el estado de cada fila, idénticos; los aprovechamientos y las descargas, a
 * 1e-6 (el fixture se escribe con Bun y la prueba corre en Node). Si falla tras un cambio, o el cambio
 * es un error o es una mejora que hay que validar aparte antes de regenerar el fixture.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { MODELOS_CONGELADOS_MU4, referenciaMU4, type ReferenciaMU4 } from "../../validacion/mu/congelarCorridas.ts";
import { iniciarNucleo } from "../nucleo/index.ts";

const congelado = JSON.parse(readFileSync(join(import.meta.dirname, "__fixtures__", "congelado-mu4.json"), "utf8")) as Record<string, ReferenciaMU4>;

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const cerca = (a: number | null, b: number | null, que: string) => {
  if (a === null || b === null) expect(a, que).toBe(b);
  else expect(Math.abs(a - b), que).toBeLessThanOrEqual(1e-6 * Math.max(1, Math.abs(b)));
};

describe("fase MU4: referencia congelada de las zapatas corridas", () => {
  for (const [nombre, m] of Object.entries(MODELOS_CONGELADOS_MU4)) {
    it(nombre, () => {
      const ref = congelado[nombre]!;
      const r = referenciaMU4(m);
      expect(r.resumen).toEqual(ref.resumen);
      expect(r.corridas.length).toBe(ref.corridas.length);
      r.corridas.forEach((z, i) => {
        const o = ref.corridas[i]!;
        const { filas: _f, ...resto } = z;
        const { filas: _g, ...esperado } = o;
        expect(resto, z.muro).toEqual(esperado);
        expect(z.filas.map((x) => `${x.id}:${x.estado}`), z.muro).toEqual(o.filas.map((x) => `${x.id}:${x.estado}`));
        z.filas.forEach((x, k) => cerca(x.aprovechamiento, o.filas[k]!.aprovechamiento, `${z.muro}: ${x.id}`));
      });
      expect(r.zapatas.map((z) => [z.pilar, z.texto, z.cumple])).toEqual(ref.zapatas.map((z) => [z.pilar, z.texto, z.cumple]));
      r.zapatas.forEach((z, i) =>
        z.descargas.forEach((d, k) => {
          const o = ref.zapatas[i]!.descargas[k]!;
          expect(d[0]).toBe(o[0]);
          cerca(d[1], o[1], `${z.pilar}: descarga mínima`);
          cerca(d[2], o[2], `${z.pilar}: descarga máxima`);
        }),
      );
    }, 600_000);
  }
});
