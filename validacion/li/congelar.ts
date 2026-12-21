/**
 * Referencia congelada de la fase LI (criterio de LI1, `docs/fem3d/losas-inclinadas.md`): las cubiertas
 * inclinadas de `src/pruebas/cubiertas.ts` (a dos aguas sin vigas y con ellas, con un muro debajo,
 * girada 30 grados y a cuatro aguas) y, de LI2, las rampas de `src/pruebas/rampas.ts` (entre dos losas; con
 * pilares partidos y vigas, girada; y arrancando de un apoyo lineal), con las opciones por defecto. El test
 * (src/compilador/congelado-li.test.ts) los recompila y recalcula con los dos solvers.
 *
 * TP: los de antes, con el D4 de antes (`conD4Antes`); el terminado en `-tp`, con el de por defecto.
 *
 * Solo se regenera a sabiendas (un cambio validado aparte):
 *   bun validacion/li/congelar.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { cubierta, piramide } from "../../src/pruebas/cubiertas.ts";
import { rampa } from "../../src/pruebas/rampas.ts";
import { MODIFICADORES_D4 } from "../../src/compilador/fisico.ts";
import type { ModeloCongelado } from "../c1/congelar.ts";
import { referenciaC2 } from "../c2/congelar.ts";

export const MODELOS_CONGELADOS_LI: Record<string, () => ModeloCongelado> = {
  "dos-aguas-30": () => ({ fisico: cubierta({ p: 0.3 }) }),
  "dos-aguas-30-vigas": () => ({ fisico: cubierta({ p: 0.3, vigas: true }) }),
  "dos-aguas-30-muro": () => ({ fisico: cubierta({ p: 0.3, muro: true }) }),
  "dos-aguas-60-vigas-girada": () => ({ fisico: cubierta({ p: 0.6, vigas: true, giro: 30, mover: [100, -40] }) }),
  "cuatro-aguas-30-vigas": () => ({ fisico: piramide(0.3, true) }),
  // LI2: la rampa entre dos plantas (`src/pruebas/rampas.ts`)
  rampa: () => ({ fisico: rampa() }),
  "rampa-pilares-vigas-girada": () => ({ fisico: rampa({ pilaresLado: true, vigas: true, giro: 30, mover: [100, -40] }) }),
  "rampa-sobre-apoyo": () => ({ fisico: rampa({ sinLosaAbajo: true, pilaresLado: true }) }),
  // TP (2026-12-21): la rampa que parte los pilares, con su torsión ×0,1 (el D4 de por defecto; los demás, el de antes)
  "rampa-pilares-vigas-girada-tp": () => ({ fisico: rampa({ pilaresLado: true, vigas: true, giro: 30, mover: [100, -40] }), opciones: { modificadores: MODIFICADORES_D4 } }),
};

if (import.meta.main) {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
  const salida = Object.fromEntries(Object.entries(MODELOS_CONGELADOS_LI).map(([k, f]) => [k, referenciaC2(f)]));
  const ruta = join(import.meta.dirname, "..", "..", "src", "compilador", "__fixtures__", "congelado-li.json");
  writeFileSync(ruta, JSON.stringify(salida, (_k, v: unknown) => (typeof v === "number" && v !== 0 && Number.isFinite(v) ? Number(v.toPrecision(13)) : v)));
  console.log(`Escrito ${ruta}`);
}
