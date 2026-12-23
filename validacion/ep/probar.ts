/** EP1: los encepados propuestos en un edificio de prueba (3 × 3 pilares) con un terreno de ejemplo. `bun validacion/ep/probar.ts [sismo]` */
import { readFileSync } from "node:fs";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { edificioZapatas } from "../co/modelosZapatas.ts";
import { consultasCorrida } from "../mu/modelosCorrida.ts";
import { comprobarEncepados } from "../../src/comprobaciones/encepados.ts";
await iniciarNucleo(readFileSync(new URL("../../src/nucleo/pkg/nucleo_bg.wasm", import.meta.url)));
const q = consultasCorrida(edificioZapatas(process.argv[2] === "sismo" ? { sismo: true } : {}));
const obra = { materiales: {}, terreno: { cota: 0, nivelFreatico: 4, capas: [{ espesor: 2, tipo: "granular", rflim: 0, nspt: 12, E: 10000 }, { espesor: 20, tipo: "cohesivo", rflim: 0.12, nspt: 20, E: 25000 }] }, micropilotes: { inyeccion: "IU" } } as const;
let t = performance.now();
const r = comprobarEncepados(q, undefined, obra as never, { proponer: true, todos: true, filas: false });
if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
console.log((performance.now() - t).toFixed(0), "ms", r.valor.resumen, r.valor.micropilote?.texto, r.valor.micropilote?.capacidad);
console.table(r.valor.micropilote?.alternativas?.map((a) => ({ tubo: `${a.tubo.de}x${a.tubo.e}`, L: a.longitud, n: a.micropilotes, m: a.metros, kg: Math.round(a.kg), C: Math.round(a.compresion), T: Math.round(a.traccion), sin: a.sin.length })) ?? []);
for (const e of r.valor.encepados) console.log(e.pilar, e.origen, e.cumple, e.aprovechamiento?.toFixed(3), e.texto, "|", e.manda?.id, "| R", e.maxima?.valor.toFixed(0), e.minima?.valor.toFixed(0), e.conVigas?.momento.toFixed(0), e.pendientes.map((p) => p.motivo).join("; "));
for (const d of r.diagnosticos) console.log(d.severidad, d.codigo, d.mensaje.slice(0, 200));
