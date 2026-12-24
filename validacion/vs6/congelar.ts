/**
 * VS6: la referencia congelada del sismo con la masa en los nudos: de los modelos del oráculo
 * (`modelos-oraculo.ts`), masas, periodos, participaciones, masa residual, cortante en la base y
 * desplazamientos por espectros. La prueba es `src/motor/congelado-vs6.test.ts`.
 *
 * Uso: bun validacion/vs6/congelar.ts (regenerarla sólo a sabiendas).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ResultadoModal } from "../../src/motor/modelo.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { modalDe } from "../vs2/modelos-oraculo.ts";
import { MODELOS, respuesta, variables } from "./modelos-oraculo.ts";

/** Lo que se congela, sin signos ni reparto entre modos de igual periodo. */
export function resumen(md: ResultadoModal) {
  return {
    masas: [md.masas.total, md.masas.diafragmas, md.masas.terreno],
    niveles: md.diafragmas.map((d) => [d.masa, d.z, d.cm[0], d.cm[1], d.J]),
    periodos: md.modos.map((m) => m.periodo),
    residual: md.residual!,
    ...respuesta(md, variables(md)),
  };
}

if (import.meta.main) {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
  writeFileSync(join(import.meta.dirname, "..", "..", "src", "motor", "__fixtures__", "congelado-vs6.json"), JSON.stringify(Object.fromEntries(Object.entries(MODELOS).map(([n, x]) => [n, resumen(modalDe(x.modelo()))])), null, 1));
}
