/**
 * CO1-g (docs/fem3d/comprobaciones.md §8.31): lo que cambia en la referencia congelada de los pilares
 * cuando una sección que sólo tracciona comprueba las reglas de sus cercos (antes, sólo las secciones
 * comprimidas: los cercos del centro de un tramo que tracciona en el centro no se comprobaban).
 *
 *   bun validacion/co/cambiosCercosTraccion.ts > validacion/co/out_cambiosCercosTraccion.txt
 *
 * Compara el fixture de antes (src/comprobaciones/__fixtures__/congelado-co1.json, sin regenerar) con
 * lo de ahora, tramo a tramo: el armado propuesto, lo que cumple y cada fila que cambia.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { MODELOS_CONGELADOS_CO1, referenciaCO1, type ReferenciaCO1 } from "./congelar.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));
const antes = JSON.parse(readFileSync(join(RAIZ, "src", "comprobaciones", "__fixtures__", "congelado-co1.json"), "utf8")) as Record<string, ReferenciaCO1>;

for (const [nombre, f] of Object.entries(MODELOS_CONGELADOS_CO1)) {
  const ahora = referenciaCO1(f());
  const a = antes[nombre]!;
  console.log(`== ${nombre}: ${ahora.tramos.length} tramos`);
  console.log(`  resumen antes ${JSON.stringify(a.resumen)}`);
  console.log(`  resumen ahora ${JSON.stringify(ahora.resumen)}`);
  let iguales = 0;
  ahora.tramos.forEach((t, i) => {
    const x = a.tramos[i]!;
    if (x.pilar !== t.pilar || x.planta !== t.planta) throw new Error(`${nombre}: los tramos no casan en ${i}`);
    const cambios: string[] = [];
    if (x.texto !== t.texto) cambios.push(`armado «${x.texto}» → «${t.texto}»`);
    if (x.cumple !== t.cumple) cambios.push(`cumple ${x.cumple} → ${t.cumple}`);
    const de = new Map(x.filas.map((y) => [y.id, y]));
    for (const y of t.filas) {
      const z = de.get(y.id);
      if (!z) cambios.push(`fila nueva ${y.id} ${y.aprovechamiento?.toFixed(3)} ${y.estado}`);
      else if (z.estado !== y.estado || Math.abs((y.aprovechamiento ?? 0) - (z.aprovechamiento ?? 0)) > 1e-9)
        cambios.push(`${y.id} ${z.aprovechamiento?.toFixed(3)} ${z.estado} → ${y.aprovechamiento?.toFixed(3)} ${y.estado}`);
      de.delete(y.id);
    }
    for (const z of de.values()) cambios.push(`fila que se va ${z.id}`);
    if (cambios.length) console.log(`  ${t.pilar}/${t.planta}: ${cambios.join("; ")}`);
    else iguales++;
  });
  console.log(`  ${iguales} tramos sin cambios\n`);
}
