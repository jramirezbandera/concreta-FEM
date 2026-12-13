/**
 * Fase MU4: lo que tarda la zapata corrida (demandas, proponer y comprobar lo propuesto), en Bun.
 *
 *   bun validacion/mu/tiempos-mu4.ts [modelo…] > validacion/mu/out_tiempos-mu4.txt
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { datosZapata } from "../../src/comprobaciones/comprobar/zapatas.ts";
import { demandasCorrida, murosConCorrida, pasosCorridas } from "../../src/comprobaciones/corridas.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { MODELOS_CONGELADOS_MU4 } from "./congelarCorridas.ts";

await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
void datosZapata;
const s = (t0: number) => `${((performance.now() - t0) / 1000).toFixed(2)} s`;
const cuales = process.argv.slice(2);
for (const [nombre, m] of Object.entries(MODELOS_CONGELADOS_MU4)) {
  if (cuales.length && !cuales.includes(nombre)) continue;
  const q = m.q();
  let t0 = performance.now();
  const muros = murosConCorrida(q);
  let ventanas = 0;
  for (const w of muros) {
    const D = demandasCorrida(q, w);
    if (D.valido) ventanas += D.valor.tramos.reduce((a, t) => a + t.ventanas.length, 0);
  }
  const tD = s(t0);
  t0 = performance.now();
  const g = pasosCorridas(q, m.corridas, m.obra, { proponer: true, filas: true, ...(m.armadoMuros ? { armadoMuros: m.armadoMuros } : {}) });
  let r = g.next();
  while (!r.done) r = g.next();
  const tP = s(t0);
  const v = r.value;
  if (!v.valido) throw new Error(nombre);
  t0 = performance.now();
  const propuestas = Object.fromEntries(v.valor.corridas.filter((z) => z.zapata).map((z) => [z.muro, z.zapata!]));
  const g2 = pasosCorridas(q, propuestas, m.obra, { filas: true, ...(m.armadoMuros ? { armadoMuros: m.armadoMuros } : {}) });
  let r2 = g2.next();
  while (!r2.done) r2 = g2.next();
  console.log(`${nombre}: ${muros.length} muros, ${ventanas} ventanas · demandas ${tD} · proponer ${tP} · comprobar ${s(t0)} · ${v.valor.corridas.map((z) => `${z.muro}: ${z.texto ?? z.pendientes[0]?.motivo.slice(0, 80)} (${z.probados ?? 0} probadas)`).join("; ")}`);
}
