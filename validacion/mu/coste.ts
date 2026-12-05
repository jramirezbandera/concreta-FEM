/**
 * MU2-2: el coste en ecuaciones del refinamiento de los muros junto a sus esquinas y encuentros
 * (`refinoMuros`), en los edificios objetivo con muros y en los modelos de muros de C3.
 *
 * Uso: bun validacion/mu/coste.ts   (escribe out_coste.txt)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import type { ModeloFisico } from "../../src/compilador/fisico.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { edificioObjetivoMuros, reticulaConNucleo } from "../c3/modelos.ts";

await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
const muestrario = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "ejemplos", "muestrario", "proyecto.json"), "utf8")).modelo as ModeloFisico;
const modelos: [string, ModeloFisico][] = [
  ["edificio objetivo con muros (7 plantas)", edificioObjetivoMuros()],
  ["retícula con núcleo", reticulaConNucleo()],
  ["muestrario", muestrario],
];
const lineas = ["# validacion/mu/coste.ts: ecuaciones con y sin el refinamiento de los muros (MU2-2)", "", "| modelo | ecuaciones sin | con | + | láminas de muros sin | con |", "|---|---|---|---|---|---|"];
for (const [nombre, f] of modelos) {
  const r = [false, true].map((refinoMuros) => {
    const c = compilar(f, { refinoMuros });
    if (!c.valido) throw new Error(`${nombre}: ${c.diagnosticos.map((d) => d.mensaje).join("; ")}`);
    const k = calcular(c.modelo);
    return { eq: k.valido ? k.estadisticas.ecuaciones : NaN, lm: c.estadisticas.laminasMuros };
  });
  lineas.push(`| ${nombre} | ${r[0]!.eq} | ${r[1]!.eq} | ${((100 * (r[1]!.eq - r[0]!.eq)) / r[0]!.eq).toFixed(1)} % | ${r[0]!.lm} | ${r[1]!.lm} |`);
  console.log(lineas.at(-1));
}
writeFileSync(join(import.meta.dirname, "out_coste.txt"), lineas.join("\n") + "\n");
