/**
 * Fase MU3, criterio 4 (regla de oro 1): la referencia congelada de la comprobación de los muros de
 * `validacion/mu/congelarMuros.ts`. El armado propuesto de cada muro, si cumple, lo pendiente y el
 * estado de cada fila, idénticos; los aprovechamientos, a 1e-6 (el fixture se escribe con Bun y la
 * prueba corre en Node). Si falla tras un cambio, o el cambio es un error o es una mejora que hay que
 * validar aparte antes de regenerar el fixture.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { MODELOS_CONGELADOS_MU3, referenciaMU3, type ReferenciaMU3 } from "../../validacion/mu/congelarMuros.ts";
import { iniciarNucleo } from "../nucleo/index.ts";

const congelado = JSON.parse(readFileSync(join(import.meta.dirname, "__fixtures__", "congelado-mu3.json"), "utf8")) as Record<string, ReferenciaMU3>;

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

describe("fase MU3: referencia congelada de los muros", () => {
  for (const [nombre, f] of Object.entries(MODELOS_CONGELADOS_MU3)) {
    it(nombre, () => {
      const ref = congelado[nombre]!;
      const r = referenciaMU3(f());
      expect(r.resumen).toEqual(ref.resumen);
      expect(r.muros.length).toBe(ref.muros.length);
      r.muros.forEach((w, i) => {
        const o = ref.muros[i]!;
        expect({ muro: w.muro, armado: w.armado, cumple: w.cumple, pendientes: w.pendientes, sinRefuerzo: w.sinRefuerzo }, w.muro).toEqual({ muro: o.muro, armado: o.armado, cumple: o.cumple, pendientes: o.pendientes, sinRefuerzo: o.sinRefuerzo });
        expect(w.filas.map((x) => `${x.id}:${x.estado}`), w.muro).toEqual(o.filas.map((x) => `${x.id}:${x.estado}`));
        w.filas.forEach((x, k) => {
          const y = o.filas[k]!.aprovechamiento;
          if (x.aprovechamiento === null || y === null) expect(x.aprovechamiento, `${w.muro}: ${x.id}`).toBe(y);
          else expect(Math.abs(x.aprovechamiento - y), `${w.muro}: ${x.id}`).toBeLessThanOrEqual(1e-6 * Math.max(1, Math.abs(y)));
        });
      });
    }, 240_000);
  }
});
