/** A4-6: las estaciones de la franja de borde A:X1 de la cubierta reticular junto a la cumbrera. */
import { readFileSync } from "node:fs";
import { iniciarNucleo } from "../../../../src/nucleo/index.ts";
import { consultas, cubiertaCargada } from "../../../../validacion/li/comprobacion.ts";
import { LOSAS_LI5 } from "../../../../validacion/li/congelar-li5.ts";
await iniciarNucleo(readFileSync("src/nucleo/pkg/nucleo_bg.wasm"));
const q = consultas(cubiertaCargada(LOSAS_LI5["dos-aguas-30-reticular"]!()));
for (const id of ["A:X1", "A:X2", "A:X8"]) {
  const r = q.franja(id);
  if (!r.valido) throw new Error("franja");
  const f = r.valor;
  console.log(id, "t", f.franja.t0.toFixed(3), f.franja.t1.toFixed(3));
  for (const e of f.estaciones.filter((x) => x.s > 5.3)) console.log(`   s ${e.s.toFixed(3)} ${e.tipo} lado ${e.lado} ancho ${e.anchoEnLosa.toFixed(3)} valido ${e.valido} piezas ${e.piezas.join(",")} mx[0..2] ${[0, 1, 2].map((c) => (e.medios[3 * c] ?? NaN).toFixed(2)).join(" ")} ${e.metodo}`);
}
import { demandasLosa } from "../../../../src/comprobaciones/demandas/losas.ts";
const d = demandasLosa(q, "A");
if (!d.valido) throw new Error("demandas");
for (const dir of d.valor.direcciones) for (const e of dir.estaciones) if (e.franja === "A:X1" && e.s > 5.5) console.log(JSON.stringify(e, (k, v) => (Array.isArray(v) && v.length > 6 ? `[${v.length}]` : typeof v === "number" ? Number(v.toFixed(3)) : v)).slice(0, 700));
