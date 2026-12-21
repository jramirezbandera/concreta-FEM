/**
 * §14 (docs/fem3d/muros.md): lo que cambia en la referencia congelada de la zapata corrida con la
 * esquina como una pieza.
 *
 *   bun validacion/mu/cambiosEsquina.ts <congelado de antes>     escribe validacion/mu/out_cambiosEsquina.txt
 *
 * El de antes, de `git show <commit>:src/comprobaciones/__fixtures__/congelado-mu4.json`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { textoZapataCorrida } from "../../src/comprobaciones/armadoCorridas.ts";
import type { ReferenciaMU4 } from "./congelarCorridas.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const antes = JSON.parse(readFileSync(process.argv[2]!, "utf8")) as Record<string, ReferenciaMU4>;
const ahora = JSON.parse(readFileSync(join(RAIZ, "src", "comprobaciones", "__fixtures__", "congelado-mu4.json"), "utf8")) as Record<string, ReferenciaMU4>;
const l: string[] = ["# La esquina de la zapata corrida como una pieza (§14): la referencia congelada de MU4, antes y ahora", ""];
const vuelos = (z: ReferenciaMU4["corridas"][number]["zapata"]) => (z ? textoZapataCorrida(z) : "sin zapata");
const presion = (z: ReferenciaMU4["corridas"][number]) => z.filas.filter((f) => /:presion$/.test(f.id)).map((f) => `${f.id} ${f.aprovechamiento?.toFixed(3) ?? "—"}`).join(", ");
for (const [nombre, r] of Object.entries(ahora)) {
  const a = antes[nombre];
  for (const z of r.corridas) {
    const za = a?.corridas.find((x) => x.muro === z.muro);
    const igual = !!za && JSON.stringify(za) === JSON.stringify(z);
    l.push(`## ${nombre} · ${z.muro}${!a ? " (nuevo)" : igual ? " (igual)" : ""}`);
    if (igual) continue;
    if (za) l.push(`- antes: ${vuelos(za.zapata)}; ${za.cumple ? "cumple" : "no cumple"}; ${presion(za)}`);
    l.push(`- ahora: ${vuelos(z.zapata)}; ${z.cumple ? "cumple" : "no cumple"}; ${presion(z)}`);
    l.push("");
  }
}
writeFileSync(join(import.meta.dirname, "out_cambiosEsquina.txt"), l.join("\n") + "\n", "utf8");
console.log(l.join("\n"));
