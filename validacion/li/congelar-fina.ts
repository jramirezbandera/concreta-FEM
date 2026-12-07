/**
 * Criterio 8 de LI1 (`docs/fem3d/losas-inclinadas.md`): la referencia fina de la regresión de precisión de
 * la malla. Las cubiertas a dos aguas de `src/pruebas/cubiertas.ts` (horizontal sin diafragma, al 30 % y al
 * 60 %, sin vigas y con ellas) con h = 0,125, y de cada una las medidas de `medidasCubierta`. La prueba
 * (`src/compilador/precision-li.test.ts`) compara con ellas la malla por defecto (h = 0,75).
 *
 * Sólo se regenera a sabiendas:   bun validacion/li/congelar-fina.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import type { OpcionesCompilacion } from "../../src/compilador/fisico.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { casosValidos } from "../../src/pruebas/comparar.ts";
import { cubierta, medidasCubierta } from "../../src/pruebas/cubiertas.ts";

export const H_FINA = 0.125;
export const CUBIERTAS_PRECISION: Record<string, { p: number; vigas: boolean }> = {
  "plana": { p: 0, vigas: false },
  "30 %": { p: 0.3, vigas: false },
  "60 %": { p: 0.6, vigas: false },
  "plana, vigas": { p: 0, vigas: true },
  "30 %, vigas": { p: 0.3, vigas: true },
  "60 %, vigas": { p: 0.6, vigas: true },
};

export function medir(nombre: string, opciones: OpcionesCompilacion = {}): Record<string, number> {
  const c = compilar(cubierta({ ...CUBIERTAS_PRECISION[nombre]!, diafragma: "ninguno" }), opciones);
  if (!c.valido) throw new Error(`${nombre}: ${c.diagnosticos.map((d) => d.mensaje).join("\n")}`);
  return medidasCubierta(c.modelo, c.mapeo, casosValidos(calcular(c.modelo)));
}

if (import.meta.main) {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
  const lineas: string[] = [];
  const fina: Record<string, Record<string, number>> = {};
  for (const nombre of Object.keys(CUBIERTAS_PRECISION)) {
    fina[nombre] = medir(nombre, { tamanoMalla: H_FINA });
    const [media, gruesa] = [medir(nombre, { tamanoMalla: 0.25 }), medir(nombre)];
    lineas.push(`── ${nombre}`, `   ${"".padEnd(10)} ${"h = 0,125".padStart(11)} ${"h = 0,25".padStart(9)} ${"h = 0,75".padStart(9)}`);
    for (const [k, v] of Object.entries(fina[nombre]!))
      lineas.push(`   ${k.padEnd(10)} ${v.toFixed(3).padStart(11)} ${(100 * (media[k]! / v - 1)).toFixed(2).padStart(7)} % ${(100 * (gruesa[k]! / v - 1)).toFixed(2).padStart(7)} %`);
  }
  console.log(lineas.join("\n"));
  writeFileSync(join(import.meta.dirname, "out_precision.txt"), lineas.join("\n") + "\n");
  writeFileSync(join(import.meta.dirname, "..", "..", "src", "compilador", "__fixtures__", "precision-li.json"), JSON.stringify(fina, (_k, v: unknown) => (typeof v === "number" ? Number(v.toPrecision(12)) : v), 1));
}
