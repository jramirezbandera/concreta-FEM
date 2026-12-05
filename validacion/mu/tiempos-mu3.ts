/** MU3: dónde se va el tiempo de comprobar y proponer los muros del muestrario. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { leerProyecto } from "../../src/agente/proyecto.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import { compilar } from "../../src/compilador/compilar.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { demandasMuro } from "../../src/comprobaciones/demandas/muros.ts";
import { proponerMuro } from "../../src/comprobaciones/armar/muros.ts";
import { armadoMuroObra, comprobarMuro } from "../../src/comprobaciones/comprobar/muros.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
await iniciarNucleo(readFileSync(join(RAIZ, "src/nucleo/pkg/nucleo_bg.wasm")));
const p = leerProyecto(readFileSync(join(RAIZ, process.argv[2] ?? "ejemplos/muestrario/proyecto.json"), "utf8"));
if (!p.valido) throw new Error("proyecto");
const c = compilar(p.proyecto.modelo, p.proyecto.opciones);
if (!c.valido) throw new Error("compilar");
const r = calcular(c.modelo);
if (!r.valido) throw new Error("calcular");
const q = new Consultas(p.proyecto.modelo, c, r.casos, p.proyecto.opciones, r.modal);
for (const m of p.proyecto.modelo.muros ?? []) {
  let t = performance.now();
  const d = demandasMuro(q, m.id);
  if (!d.valido) throw new Error(JSON.stringify(d.diagnosticos));
  const tD = performance.now() - t;
  const pts = d.valor.franjas.reduce((n, f) => n + f.estaciones.reduce((k, e) => k + e.izquierda.length + e.derecha.length, 0), 0);
  const est = d.valor.franjas.reduce((n, f) => n + f.estaciones.length, 0);
  t = performance.now();
  const pr = proponerMuro(d.valor, p.proyecto.obra?.armado);
  const tP = performance.now() - t;
  t = performance.now();
  const co = comprobarMuro(d.valor, armadoMuroObra(pr.armado, p.proyecto.obra?.armado));
  const tC = performance.now() - t;
  console.log(`${m.id}: ${est} estaciones, ${pts} pares (${(pts / est).toFixed(1)} por estación); demandas ${(tD / 1000).toFixed(2)} s, proponer ${(tP / 1000).toFixed(2)} s (${pr.probados} pruebas), comprobar ${(tC / 1000).toFixed(2)} s (${co.llamadas} llamadas)`);
}
