/**
 * Auditoría 5, R-b (F03): lo que cambia en las referencias congeladas de las comprobaciones al poner
 * la cubierta de la vivienda y del muestrario como G1, que va sola en las combinaciones.
 *
 *   bun validacion/au5/cambiosG1.ts [commit]     por defecto, HEAD
 *
 * Recorre cada fichero de antes y de ahora y da, por modelo, los textos que cambian (armados,
 * veredictos, combinaciones que mandan) y los números que suben o bajan, con el que más.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const FICHEROS = ["co1", "co2", "co3", "co4", "mu3", "mu4"].map((x) => `src/comprobaciones/__fixtures__/congelado-${x}.json`);
const commit = process.argv[2] ?? "HEAD";
type V = unknown;
for (const f of FICHEROS) {
  const antes = JSON.parse(execFileSync("git", ["show", `${commit}:${f}`], { maxBuffer: 1 << 28 }).toString()) as Record<string, V>;
  const ahora = JSON.parse(readFileSync(f, "utf8")) as Record<string, V>;
  console.log(`\n# ${f.split("/").pop()}`);
  for (const m of Object.keys(ahora)) {
    const textos: string[] = [];
    let suben = 0;
    let bajan = 0;
    let peor = { d: 0, ruta: "", a: 0, b: 0 };
    const recorrer = (a: V, b: V, ruta: string) => {
      if (typeof a === "number" && typeof b === "number") {
        if (Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a))) return;
        if (Math.abs(b) > Math.abs(a)) suben++;
        else bajan++;
        const d = Math.abs(b) - Math.abs(a);
        if (d > peor.d) peor = { d, ruta, a, b };
        return;
      }
      if (typeof a === "string" || typeof b === "string" || a === null || b === null || typeof a !== typeof b) {
        if (JSON.stringify(a) !== JSON.stringify(b)) textos.push(`${ruta}: ${JSON.stringify(a)} → ${JSON.stringify(b)}`);
        return;
      }
      if (typeof a === "object") {
        const ka = Object.keys(a as object);
        const kb = Object.keys(b as object);
        for (const k of new Set([...ka, ...kb])) recorrer((a as Record<string, V>)[k], (b as Record<string, V>)[k], `${ruta}/${k}`);
      } else if (a !== b) textos.push(`${ruta}: ${String(a)} → ${String(b)}`);
    };
    recorrer(antes[m], ahora[m], "");
    if (!textos.length && !suben && !bajan) continue;
    console.log(`## ${m}: ${suben} números suben, ${bajan} bajan${peor.d > 0 ? `; el que más sube, ${peor.ruta} ${peor.a} → ${peor.b}` : ""}`);
    for (const t of textos.slice(0, 25)) console.log(`  ${t.slice(0, 220)}`);
    if (textos.length > 25) console.log(`  … y ${textos.length - 25} textos más`);
  }
}
