/** Un proyecto con sus vigas, sus losas y su punzonamiento armados por el programa, para sacar sus planos: `node validacion/pl/armar.ts <proyecto.json> <salida.json>`. */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import { armadoPropuestoLosas, comprobarLosas } from "../../src/comprobaciones/losas.ts";
import { armadoPropuestoPunzonamiento, comprobarPunzonamientos } from "../../src/comprobaciones/punzonamiento.ts";
import { armadoPropuestoVigas, comprobarVigas } from "../../src/comprobaciones/vigas.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";

await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
const [, , entrada, salida] = process.argv;
const p = JSON.parse(readFileSync(entrada!, "utf8"));
const c = compilar(p.modelo, p.opciones);
if (!c.valido) throw new Error("no compila");
const r = calcular(c.modelo);
if (!r.valido) throw new Error("no calcula");
const q = new Consultas(p.modelo, c, r.casos, p.opciones ?? {}, r.modal);
const v = comprobarVigas(q, undefined, p.obra?.armado, { proponer: true });
if (!v.valido) throw new Error(v.diagnosticos.map((d) => d.mensaje).join(" "));
const l = comprobarLosas(q, undefined, p.obra?.armado, { proponer: true });
if (!l.valido) throw new Error(l.diagnosticos.map((d) => d.mensaje).join(" "));
const forjados = armadoPropuestoLosas(l.valor, p.armado?.forjados);
const z = comprobarPunzonamientos(q, forjados, undefined, p.obra?.armado, { proponer: true });
if (!z.valido) throw new Error(z.diagnosticos.map((d) => d.mensaje).join(" "));
p.armado = { ...p.armado, forjados, punzonamiento: armadoPropuestoPunzonamiento(z.valor, p.armado?.punzonamiento), vigas: armadoPropuestoVigas(v.valor, p.armado?.vigas) };
writeFileSync(salida!, JSON.stringify(p));
console.log(salida, Object.keys(p.armado.vigas).length, "vigas armadas,", Object.keys(forjados).length, "losas");
