/** Fase IN2: el hormigón en incendio en el muestrario, con un armado fijo, frente a la referencia congelada (`validacion/incendio/congelar.ts`). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, expect, it } from "vitest";
import { consultasDe } from "../../validacion/ae/congelar.ts";
import { CASOS_IN2, muestrario, referenciaIN2, type ReferenciaIN2 } from "../../validacion/incendio/congelar.ts";
import { iniciarNucleo } from "../nucleo/index.ts";

const REF: Record<string, ReferenciaIN2> = JSON.parse(readFileSync(join(import.meta.dirname, "__fixtures__", "congelado-in2.json"), "utf8"));
let q: ReturnType<typeof consultasDe>;
beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
  q = consultasDe(muestrario());
}, 120_000);

for (const [k, c] of Object.entries(CASOS_IN2))
  it(`${k}, la referencia congelada`, { timeout: 120_000 }, () => {
    const r = referenciaIN2(q, c);
    expect(Object.keys(r)).toEqual(Object.keys(REF[k]!));
    for (const [id, x] of Object.entries(r)) {
      const f = REF[k]![id]!;
      const { tabla, ...resto } = x;
      const { tabla: t0, ...resto0 } = f;
      // El texto de la tabla lleva la distancia con una cifra: se compara aparte
      const sinCifras = (y: typeof resto) => ({ ...y, ...(y.manda ? { manda: { ...y.manda, descripcion: "" } } : {}) });
      expect(sinCifras(resto), id).toEqual(sinCifras(resto0));
      if (t0) for (const p of ["b", "eje", "mufi"] as const) expect(Math.abs((tabla?.[p] ?? 0) - (t0[p] ?? 0)), `${id}: ${p}`).toBeLessThanOrEqual(0.11);
    }
  });
