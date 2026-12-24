/**
 * FA2: lo que el cálculo aparte necesita de cada variante, en JSON por la salida: los axiles por nudo y caso,
 * las combinaciones y los datos del muro. `bun validacion/fa/oraculo-datos.ts > datos.json` y luego
 * `oraculo_fabrica.py datos.json src/comprobaciones/__fixtures__/oraculo-fabrica.json`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { conjuntoCombinaciones } from "../../src/agente/combinaciones.ts";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { VARIANTES } from "./variantes.ts";

await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
const salida = VARIANTES.map((v) => {
  const c = compilar(v.fisico);
  if (!c.valido) throw new Error(JSON.stringify(c.diagnosticos.slice(0, 5)));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos.slice(0, 5)));
  const q = new Consultas(v.fisico, c, r.casos, {}, r.modal);
  const k = q.cargasFabrica("M");
  const e = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: ["ELU-PT", "ELU-ACC", "ELU-SIS"] });
  if (!k.valido || !e.valido) throw new Error("sin datos");
  const nudos = (l: { s: number; N: Float64Array }[]) => l.map((x) => ({ s: x.s, N: [...x.N] }));
  return {
    nombre: v.nombre,
    material: v.fisico.materiales[1],
    espesor: v.fisico.muros![0]!.espesor,
    obra: v.obra ?? null,
    datos: v.datos ?? null,
    casos: q.fisico.casos.map((x) => ({ id: x.id, tipo: x.accion?.tipo ?? null })),
    combinaciones: e.valor.nombres.map((nombre, i) => ({ nombre, situacion: e.valor.situaciones![i], factores: [...e.valor.factores[i]!] })),
    plantas: k.valor.plantas.map((p) => ({ planta: p.planta, z0: p.z0, z1: p.z1, canto: p.canto, lados: p.lados[0], forjado: p.forjado[0]!.map((x) => ({ s: x.s, F: [...x.F] })) })),
    machones: k.valor.machones.map((m) => ({ id: m.id, planta: m.planta, desde: m.desde, hasta: m.hasta, z0: m.z0, z1: m.z1, base: nudos(m.base), cabeza: nudos(m.cabeza) })),
  };
});
console.log(JSON.stringify(salida));
