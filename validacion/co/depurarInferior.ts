/**
 * Depuración: qué estaciones de una losa pide reforzar `proponerLosa` en la armadura inferior con sólo la
 * base, y con qué demanda.
 *
 *   bun validacion/co/depurarInferior.ts <proyecto.json> <losa>
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { leerProyecto } from "../../src/agente/proyecto.ts";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import { armadoLosa, comprobarLosa, estacionesQueFallan } from "../../src/comprobaciones/comprobar/losas.ts";
import { demandasLosa } from "../../src/comprobaciones/demandas/losas.ts";
import { proponerLosa } from "../../src/comprobaciones/armar/losas.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));
const [fichero, losa] = process.argv.slice(2) as [string, string];
const l = leerProyecto(readFileSync(fichero, "utf8"));
if (!("proyecto" in l)) throw new Error(JSON.stringify(l).slice(0, 500));
const p = l.proyecto;
const c = compilar(p.modelo, p.opciones);
if (!c.valido) throw new Error("no compila");
const r = calcular(c.modelo);
if (!r.valido) throw new Error("no calcula");
const q = new Consultas(p.modelo, c, r.casos, p.opciones, r.modal);
const d = demandasLosa(q, losa);
if (!d.valido) throw new Error("sin demandas");
const dem = d.valor;
const datos = p.obra?.armado;
const prop = proponerLosa(dem, datos);
console.log("base propuesta", JSON.stringify(prop.armado?.base), "refuerzos", prop.armado?.refuerzos?.length);
const soloBase = armadoLosa({ base: prop.armado!.base }, datos);
for (const arm of ["x-inf", "y-inf"] as const) {
  const f = estacionesQueFallan(dem, soloBase, arm);
  console.log(arm, "fallan con sólo la base:", f.length);
  for (const e of f.slice(0, 12)) console.log("  ", JSON.stringify({ franja: e.franja, s: e.s, a: e.a, b: e.b, t0: e.t0, t1: e.t1, ancho: e.ancho, inferior: e.inferior, cpInferior: e.cpInferior, superior: e.superior, seccion: e.seccion, tipo: (e as { tipo?: string }).tipo }));
}
const cb = comprobarLosa(dem, soloBase);
for (const f of cb.filas) if (f.armadura?.endsWith("inf")) console.log(JSON.stringify(f));
const ri = (prop.armado?.refuerzos ?? []).filter((x) => x.armadura.endsWith("inf"));
console.log("refuerzos inferiores propuestos:", ri.length);
// El propuesto sin los inferiores: ¿cumple?
const sinInf = armadoLosa({ ...prop.armado!, refuerzos: (prop.armado!.refuerzos ?? []).filter((x) => !x.armadura.endsWith("inf")) }, datos);
const cs = comprobarLosa(dem, sinInf);
console.log("propuesto sin los refuerzos inferiores:", JSON.stringify(cs.filas.filter((f) => f.estado === "fail").map((f) => ({ id: f.id, armado: (f as { armado?: unknown }).armado, apr: f.aprovechamiento, franja: f.franja, s: f.s, comb: f.comb }))));
