/**
 * Los ejemplos de la app (`app/src/Inicio.tsx`):
 *
 *   bun scripts/ejemplos-app.ts [nombre…]          escribe ejemplos/app/<nombre>.json (sin nombres, todos)
 *
 * Son obras enteras, cada una con su módulo en `scripts/ejemplos/`, que entre todas usan lo que el programa
 * sabe hacer (lo vigila `src/agente/ejemplosApp.test.ts`). Las cargas, el terreno y las secciones son de
 * ejemplo, no de un estudio.
 *
 * Se pueden cambiar sin miedo a romper otra prueba: los de antes, con los que comparan las pruebas y los
 * bancos, están congelados en `validacion/ejemplos/app/`.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { serializar } from "../src/editor/serializar.ts";
import { casa } from "./ejemplos/casa.ts";
import type { J } from "./ejemplos/comun.ts";
import { cultural } from "./ejemplos/cultural.ts";
import { edificio } from "./ejemplos/edificio.ts";
import { madera } from "./ejemplos/madera.ts";
import { nave } from "./ejemplos/nave.ts";
import { pareadas } from "./ejemplos/pareadas.ts";
import { pueblo } from "./ejemplos/pueblo.ts";
import { vivienda } from "./ejemplos/vivienda.ts";

export const OBRAS: Record<string, () => J> = { casa, vivienda, pareadas, pueblo, madera, nave, cultural, edificio };

if (import.meta.main) {
  const pedidos = process.argv.slice(2);
  const salida = join(import.meta.dirname, "..", "ejemplos", "app");
  mkdirSync(salida, { recursive: true });
  for (const k of pedidos.length ? pedidos : Object.keys(OBRAS)) {
    if (!OBRAS[k]) throw new Error(`No hay ningún ejemplo «${k}»: ${Object.keys(OBRAS).join(", ")}.`);
    console.log(`ejemplos/app/${k}.json`);
    writeFileSync(join(salida, `${k}.json`), serializar(OBRAS[k]()));
  }
}
