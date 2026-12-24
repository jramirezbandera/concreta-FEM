/** FA2: el edificio de `modelos.ts` comprobado: `bun validacion/fa/comprobar.ts [interior|extremo] [espesor]`. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import type { ModeloFisico } from "../../src/compilador/fisico.ts";
import { comprobarFabrica } from "../../src/comprobaciones/fabrica/comprobar.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { edificio } from "./modelos.ts";

await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
const donde = (process.argv[2] ?? "interior") as "interior" | "extremo";
const t = Number(process.argv[3] ?? 0.24);
const e = edificio(donde, t, 4);
const acciones = { G: { tipo: "G" }, Q: { tipo: "Q", psi: "uso-A" }, WX: { tipo: "W", psi: "viento", familia: "W", direccion: "X" }, WY: { tipo: "W", psi: "viento", familia: "W", direccion: "Y" } } as Record<string, unknown>;
const f = {
  ...e,
  materiales: e.materiales.map((m) => (m.id === "FAB" ? { id: "FAB", tipo: "fabrica", pieza: "perforado", fb: 10, fm: 5 } : m)),
  casos: e.casos.map((c) => ({ ...c, accion: acciones[c.id] })),
} as ModeloFisico;
const c = compilar(f);
if (!c.valido) throw new Error(JSON.stringify(c.diagnosticos.slice(0, 5)));
const r = calcular(c.modelo);
if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos.slice(0, 5)));
const q = new Consultas(f, c, r.casos, {}, r.modal);
const cr = q.cargasFabrica("M");
if (!cr.valido) throw new Error("cargas");
for (const p of cr.valor.plantas) {
  const s = [0, 1, 2, 3].map((l) => p.forjado[0]!.reduce((a, n) => a + n.F[l]!, 0));
  console.log(p.planta, `canto ${p.canto}`, p.lados, "G por lados [izq, der, eje, resto]:", s.map((x) => x.toFixed(2)).join(" "));
}
for (const m of cr.valor.machones) console.log(m.id, "G cabeza, pie:", m.cabeza.reduce((a, n) => a + n.N[0]!, 0).toFixed(3), m.base.reduce((a, n) => a + n.N[0]!, 0).toFixed(3));
const t0 = performance.now();
const k = comprobarFabrica(q, f.muros![0]!, f.materiales[1] as never, undefined, undefined);
if (!k.valido) throw new Error(JSON.stringify(k.diagnosticos));
console.log(`${(performance.now() - t0).toFixed(0)} ms, ${k.valor.combinaciones} combinaciones, ${k.valor.ventanas} ventanas`);
for (const x of k.valor.filas) console.log(x.estado.padEnd(5), x.aprovechamiento.toFixed(3), x.id, "|", x.valor, "|", x.limite, "|", x.comb ?? "", x.l?.toFixed(2) ?? "");
console.log(k.valor.pendientes, k.valor.harianFalta, k.valor.seccion);
