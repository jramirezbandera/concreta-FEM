/**
 * Fase MU2 (`docs/fem3d/muros.md` §8): las franjas de armado de los muros del muestrario.
 *
 * - M1 (sótano con empuje): Wood–Armer de las franjas verticales en la base, por metro a lo largo del
 *   tramo largo (MU-2: el momento cae junto a las esquinas) y el de las horizontales junto a las
 *   esquinas (la flexión en dos direcciones del recuadro).
 * - M2 (núcleo con una puerta): n mínimo en la base de cada franja vertical (MU-3).
 * - El tiempo de un muro, como información.
 *
 *   bun validacion/mu/franjas.ts > validacion/mu/out_franjas.txt
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import type { ModeloFisico } from "../../src/compilador/fisico.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));

const proyecto = JSON.parse(readFileSync(join(RAIZ, "validacion", "ejemplos", "app", "muestrario.json"), "utf8"));
const fisico = proyecto.modelo as ModeloFisico;
const r = compilar(fisico, {});
if (!r.valido) throw new Error(r.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.mensaje).join("\n"));
const c = calcular(r.modelo);
if (!c.valido) throw new Error("no calcula");
const q = new Consultas(fisico, r, c.casos, {}, c.modal);
const comb = q.combinaciones();
if (!comb.valido) throw new Error("sin combinaciones");
const elu = comb.valor.filter((x) => x.situacion.startsWith("ELU"));
const factores = elu.map((x) => x.factores);
const nombres = elu.map((x) => x.id);
const f = (x: number, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : "—");

console.log("# validacion/mu/franjas.ts: las franjas de armado de los muros del muestrario (MU2)\n");
console.log(`${factores.length} combinaciones de ELU.\n`);
for (const muro of ["M1", "M2"]) {
  const t0 = performance.now();
  const fr = q.franjasMuro(muro);
  if (!fr.valido) throw new Error("sin franjas");
  console.log(`## ${muro}: ${fr.valor.length} franjas\n`);
  console.log("| franja | estaciones | izq. máx (l, comb) | der. máx (l, comb) | n mín base | v máx |");
  console.log("|---|---|---|---|---|---|");
  for (const fj of fr.valor) {
    const e = q.franjaMuro(fj.id);
    const w = q.armadoFranjaMuro(fj.id, factores);
    if (!e.valido || !w.valido) throw new Error(fj.id);
    let iz = { v: 0, l: NaN, c: "" };
    let de = { v: 0, l: NaN, c: "" };
    let vmax = 0;
    w.valor.forEach((x, i) => {
      const l = e.valor.estaciones[i]!.l;
      if (x.izquierda > iz.v) iz = { v: x.izquierda, l, c: nombres[x.combIzquierda]! };
      if (x.derecha > de.v) de = { v: x.derecha, l, c: nombres[x.combDerecha]! };
      vmax = Math.max(vmax, x.v);
    });
    const ib = e.valor.estaciones.findIndex((x) => x.tipo === "base" || (x.tipo === "extremo" && x.lado === 1));
    console.log(`| ${fj.id} | ${e.valor.estaciones.length} | ${f(iz.v)} (${f(iz.l, 2)}, ${iz.c}) | ${f(de.v)} (${f(de.l, 2)}, ${de.c}) | ${fj.direccion === "vertical" ? (ib >= 0 ? f(w.valor[ib]!.nMin) : "sin base (hueco)") : ""} | ${f(vmax)} |`);
  }
  console.log(`\n${muro}: ${f(performance.now() - t0, 0)} ms (información).\n`);
}
