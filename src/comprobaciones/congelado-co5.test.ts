/**
 * Fase CO5 (regla de oro 1; auditoría 3, Z1-H2): la referencia congelada de las zapatas, las vigas
 * centradoras y la combinada de `validacion/co/congelarZapatas.ts`. Lo propuesto, si cumple, lo
 * pendiente y el estado de cada fila, idénticos; los aprovechamientos, a 1e-4 (el fixture se escribe
 * con Bun y la prueba corre en Node, CO3-6). Si falla tras un cambio, o el cambio es un error o es una
 * mejora que hay que validar aparte antes de regenerar el fixture.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { MODELOS_CONGELADOS_CO5, referenciaCO5, type ReferenciaCO5 } from "../../validacion/co/congelarZapatas.ts";
import { iniciarNucleo } from "../nucleo/index.ts";

const congelado = JSON.parse(readFileSync(join(import.meta.dirname, "__fixtures__", "congelado-co5.json"), "utf8")) as Record<string, ReferenciaCO5>;

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const cerca = (a: number | null, b: number | null, que: string) => {
  if (a === null || b === null) expect(a, que).toBe(b);
  else expect(Math.abs(a - b), que).toBeLessThanOrEqual(1e-4 * Math.max(1, Math.abs(b)));
};

describe("fase CO5: referencia congelada de las zapatas", () => {
  for (const [nombre, m] of Object.entries(MODELOS_CONGELADOS_CO5)) {
    it(nombre, () => {
      const ref = congelado[nombre]!;
      const r = referenciaCO5(m);
      for (const k of ["zapatas", "vigas", "combinadas"] as const) {
        expect(r[k].length, k).toBe(ref[k].length);
        r[k].forEach((t, i) => {
          const o = ref[k][i]!;
          const { filas: ft, ...fijoT } = t;
          const { filas: fo, ...fijoO } = o;
          expect(fijoT, `${k} ${i}`).toEqual(fijoO);
          expect(ft.map((x) => `${x.id}:${x.estado}`), `${k} ${i}`).toEqual(fo.map((x) => `${x.id}:${x.estado}`));
          ft.forEach((x, j) => cerca(x.aprovechamiento, fo[j]!.aprovechamiento, `${k} ${i}: ${x.id}`));
        });
      }
    }, 240_000);
  }
});
