/**
 * Los ejemplos de la app (`app/src/Inicio.tsx`):
 *
 *   bun scripts/ejemplos-app.ts [nombre…]          escribe los que se pidan (sin nombres, todos)
 *
 * Los de `ejemplos/basicos/` son casos de manual (`scripts/ejemplos/basicos.ts`), con la cuenta que tiene que
 * dar en su descripción. Los de `ejemplos/app/` son obras enteras, cada una con su módulo en `scripts/ejemplos/`, que entre todas usan lo que el programa
 * sabe hacer (lo vigila `src/agente/ejemplosApp.test.ts`). Las cargas, el terreno y las secciones son de
 * ejemplo, no de un estudio.
 *
 * Se pueden cambiar sin miedo a romper otra prueba: los de antes, con los que comparan las pruebas y los
 * bancos, están congelados en `validacion/ejemplos/app/`.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { serializar } from "../src/editor/serializar.ts";
import { BASICOS } from "./ejemplos/basicos.ts";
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
  const raiz = join(import.meta.dirname, "..", "ejemplos");
  const todos = Object.entries({ app: OBRAS, basicos: BASICOS }).flatMap(([carpeta, xs]) => Object.entries(xs).map(([k, hacer]) => ({ carpeta, k, hacer })));
  for (const k of pedidos) if (!todos.some((x) => x.k === k)) throw new Error(`No hay ningún ejemplo «${k}»: ${todos.map((x) => x.k).join(", ")}.`);
  for (const { carpeta, k, hacer } of todos) {
    if (pedidos.length && !pedidos.includes(k)) continue;
    console.log(`ejemplos/${carpeta}/${k}.json`);
    mkdirSync(join(raiz, carpeta), { recursive: true });
    writeFileSync(join(raiz, carpeta, `${k}.json`), serializar(hacer()));
  }
}
