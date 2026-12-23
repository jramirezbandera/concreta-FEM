/**
 * Fases MD e IN (regla de oro 1): la referencia congelada de la madera y su incendio, de
 * `validacion/md/congelar.ts`. La sección de cada pieza, si cumple, lo pendiente y el estado de cada
 * fila, idénticos; los aprovechamientos, a 1e-9. Si falla tras un cambio, o el cambio es un error o es
 * una mejora que hay que validar aparte antes de regenerar el fixture.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { CASOS_CONGELADOS_MD, referenciaMD, type ReferenciaMD } from "../../validacion/md/congelar.ts";
import { iniciarNucleo } from "../nucleo/index.ts";

const congelado = JSON.parse(readFileSync(join(import.meta.dirname, "__fixtures__", "congelado-md.json"), "utf8")) as Record<string, ReferenciaMD>;

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

describe("fases MD e IN: referencia congelada de la madera", () => {
  for (const [nombre, c] of Object.entries(CASOS_CONGELADOS_MD)) {
    it(nombre, () => {
      const ref = congelado[nombre]!;
      const r = referenciaMD(c);
      for (const grupo of ["tramos", "vanos", "barras", "viguetas"] as const) {
        expect(r[grupo].map((x) => x.id)).toEqual(ref[grupo].map((x) => x.id));
        r[grupo].forEach((t, i) => {
          const o = ref[grupo][i]!;
          expect({ texto: t.texto, cumple: t.cumple, pendientes: t.pendientes }, t.id).toEqual({ texto: o.texto, cumple: o.cumple, pendientes: o.pendientes });
          const [i1, i0] = [t.incendio, o.incendio];
          expect({ ...i1, aprovechamiento: null, residual: null }, t.id).toEqual({ ...i0, aprovechamiento: null, residual: null });
          if (i0?.aprovechamiento) expect(Math.abs(i1!.aprovechamiento! / i0.aprovechamiento - 1), t.id).toBeLessThanOrEqual(1e-8);
          if (i0?.residual) for (const k of ["b", "h"] as const) expect(Math.abs(i1!.residual![k] - i0.residual[k]), t.id).toBeLessThan(1e-9);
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
