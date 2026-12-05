/**
 * Fase AE (regla de oro 1): la referencia congelada de las comprobaciones de acero de
 * `validacion/ae/congelar.ts`. El perfil de cada pieza, si cumple, lo pendiente y el estado de cada
 * fila, idénticos; los aprovechamientos, a 1e-9. Si falla tras un cambio, o el cambio es un error o es
 * una mejora que hay que validar aparte antes de regenerar el fixture.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { MODELOS_CONGELADOS_AE, referenciaAE, type ReferenciaAE } from "../../validacion/ae/congelar.ts";
import { iniciarNucleo } from "../nucleo/index.ts";

const congelado = JSON.parse(readFileSync(join(import.meta.dirname, "__fixtures__", "congelado-ae.json"), "utf8")) as Record<string, ReferenciaAE>;

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

describe("fase AE: referencia congelada del acero", () => {
  for (const [nombre, f] of Object.entries(MODELOS_CONGELADOS_AE)) {
    it(nombre, () => {
      const ref = congelado[nombre]!;
      const r = referenciaAE(f());
      expect(r.resumen).toEqual(ref.resumen);
      for (const grupo of ["tramos", "vanos", "barras"] as const) {
        expect(r[grupo].map((x) => x.id)).toEqual(ref[grupo].map((x) => x.id));
        r[grupo].forEach((t, i) => {
          const o = ref[grupo][i]!;
          expect({ texto: t.texto, cumple: t.cumple, pendientes: t.pendientes }, t.id).toEqual({ texto: o.texto, cumple: o.cumple, pendientes: o.pendientes });
          expect(t.filas.map((x) => `${x.id}:${x.estado}`), t.id).toEqual(o.filas.map((x) => `${x.id}:${x.estado}`));
          t.filas.forEach((x, k) => {
            const y = o.filas[k]!.aprovechamiento;
            if (x.aprovechamiento === null || y === null) expect(x.aprovechamiento, `${t.id}: ${x.id}`).toBe(y);
            else expect(Math.abs(x.aprovechamiento - y), `${t.id}: ${x.id}`).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(y)));
          });
        });
      }
    });
  }
});
