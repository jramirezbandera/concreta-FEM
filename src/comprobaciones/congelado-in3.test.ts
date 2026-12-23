/** Fase IN3: el acero en incendio en el edificio de AE, frente a la referencia congelada (`validacion/incendio/congelarAcero.ts`). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, expect, it } from "vitest";
import { consultasDe } from "../../validacion/ae/congelar.ts";
import { edificioAcero } from "../../validacion/ae/modelos.ts";
import { CASOS_IN3, referenciaIN3, type ReferenciaIN3 } from "../../validacion/incendio/congelarAcero.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import type { ResultadoIncendio } from "./incendio/resultado.ts";

const REF: Record<string, ReferenciaIN3> = JSON.parse(readFileSync(join(import.meta.dirname, "__fixtures__", "congelado-in3.json"), "utf8"));
let q: ReturnType<typeof consultasDe>;
beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
  q = consultasDe(edificioAcero());
}, 60_000);

for (const [k, c] of Object.entries(CASOS_IN3))
  it(`${k}, la referencia congelada`, () => {
    const r = referenciaIN3(q, c);
    expect(Object.keys(r)).toEqual(Object.keys(REF[k]!));
    // El μfi, a una milésima; lo demás, igual (la combinación y la estación que mandan pueden empatar)
    const limpio = ({ acero, manda: _, ...x }: ResultadoIncendio) => ({ ...x, acero: acero && { ...acero, mufi: 0 } });
    for (const [id, x] of Object.entries(r)) {
      const f = REF[k]![id]!;
      expect(limpio(x), id).toEqual(limpio(f));
      expect(Math.abs((x.acero?.mufi ?? 0) - (f.acero?.mufi ?? 0)), id).toBeLessThanOrEqual(0.0011);
    }
  });
