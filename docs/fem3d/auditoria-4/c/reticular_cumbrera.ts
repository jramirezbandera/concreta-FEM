/** A4-6: qué falla en la cubierta reticular de LI5 con la estación nueva de la cumbrera. */
import { readFileSync } from "node:fs";
import { iniciarNucleo } from "../../../../src/nucleo/index.ts";
import { losaCongelada } from "../../../../validacion/li/congelar-li5.ts";
await iniciarNucleo(readFileSync("src/nucleo/pkg/nucleo_bg.wasm"));
const antes = JSON.parse(readFileSync(process.argv[2]!, "utf8")).losas["dos-aguas-30-reticular"];
const l = losaCongelada("dos-aguas-30-reticular");
console.log("cumple", l.cumple, "pendientes", l.pendientes.map((x) => x.slice(0, 300)));
const peores = [...l.filas].filter((f) => (f.aprovechamiento ?? 0) > 0.98).sort((a, b) => (b.aprovechamiento ?? 0) - (a.aprovechamiento ?? 0)).slice(0, 10);
for (const f of peores) console.log(JSON.stringify(f));
console.log("antes: cumple", antes.cumple, "filas", antes.filas.length, "peor", Math.max(...antes.filas.map((f: { aprovechamiento: number | null }) => f.aprovechamiento ?? 0)).toFixed(3));
console.log("armado antes:", JSON.stringify(antes.armado).slice(0, 500));
console.log("armado ahora:", JSON.stringify(l.armado).slice(0, 500));
