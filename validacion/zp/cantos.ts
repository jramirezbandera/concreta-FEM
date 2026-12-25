/**
 * Cuánto hormigón cuesta dejar las zapatas de una obra en 1, 2 o 3 cantos (`docs/fem3d/comprobaciones.md` §8.70).
 *
 *   node --experimental-strip-types validacion/zp/cantos.ts <proyecto.json> [cantosZapatas en JSON]…
 *
 * Por cada valor dado (por defecto, 0: cada zapata el suyo), propone todas las zapatas y da los cantos, el
 * hormigón, el acero y el tiempo.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { leerProyecto } from "../../src/agente/proyecto.ts";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import { comprobarZapatas } from "../../src/comprobaciones/zapatas.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";

await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
const l = leerProyecto(readFileSync(process.argv[2]!, "utf8"));
if (!l.valido) throw new Error(JSON.stringify(l));
const p = l.proyecto;
const c = compilar(p.modelo, p.opciones);
if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("; "));
const r = calcular(c.modelo);
if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("; "));
const q = new Consultas(p.modelo, c, r.casos, p.opciones ?? {}, r.modal);
/** kg de una parrilla: barras de lado a lado, sin patillas. */
const kg = (b: { diametro: number; separacion: number }, largo: number, ancho: number) => ((Math.PI * b.diametro ** 2) / 4 / 1e6) * 7850 * largo * (ancho / (b.separacion / 1000));
for (const v of process.argv.length > 3 ? process.argv.slice(3) : ["0"]) {
  const obra = { ...p.obra, armado: { ...p.obra?.armado, cantosZapatas: JSON.parse(v) } };
  const t0 = performance.now();
  const x = comprobarZapatas(q, p.armado?.zapatas, obra as never, { proponer: true, ...(p.armado?.zapatasCorridas ? { corridas: p.armado.zapatasCorridas } : {}) });
  if (!x.valido) throw new Error(JSON.stringify(x.diagnosticos));
  const s = (performance.now() - t0) / 1000;
  const cuantas = new Map<number, number>();
  let [m3, acero] = [0, 0];
  for (const { zapata: z } of x.valor.zapatas) {
    if (!z?.h || !z.B || !z.L || !z.inferior) continue;
    cuantas.set(z.h, (cuantas.get(z.h) ?? 0) + 1);
    m3 += z.B * z.L * z.h;
    for (const pr of [z.inferior, z.superior]) if (pr) acero += kg(pr.x, z.B, z.L) + kg(pr.y, z.L, z.B);
  }
  const lista = [...cuantas].sort((a, b) => a[0] - b[0]).map(([h, n]) => `${h.toFixed(2)}×${n}`);
  console.log(`${v.padEnd(10)} ${lista.length} cantos: ${lista.join(" ")} · ${m3.toFixed(1)} m³ · ${(acero / 1000).toFixed(2)} t · cumplen ${x.valor.zapatas.filter((z) => z.cumple).length}/${x.valor.zapatas.length} · ${s.toFixed(1)} s`);
  if (process.env.VER) console.log(JSON.stringify(x.valor.zapatas.map((z) => [z.pilar, z.zapata?.B, z.zapata?.L, z.zapata?.h])));
}
