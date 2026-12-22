/**
 * SM-4: el cortante de las vigas planas del 01A junto al pilar, y qué le llega al pilar por la viga y
 * por la losa (caso por caso, 1,35·(PP + CM) + 1,5·Qa).
 *
 *   bun validacion/sombra/encargo/cortante_vigas.ts [h] [clave=valor …]     opciones del compilador
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sha256 } from "../../../src/compilador/huella.ts";
import { iniciarNucleo } from "../../../src/nucleo/index.ts";
import { Sesion } from "../../../src/visor/sesion.ts";

const AQUI = import.meta.dirname;
const WASM = readFileSync(join(AQUI, "..", "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm"));
await iniciarNucleo(WASM);
const p = JSON.parse(readFileSync(join(AQUI, ".datos", "e-01A", "proyecto.json"), "utf8"));
const [h, ...resto] = process.argv.slice(2);
p.opciones = { ...p.opciones, ...(h ? { tamanoMalla: Number(h) } : {}), ...Object.fromEntries(resto.map((x) => { const [k, v] = x.split("="); return [k!, JSON.parse(v!)]; })) };
p.modelo.acciones = { segundoOrden: { amplificar: false }, imperfeccion: { aplicar: false } };
const a = Sesion.abrir(JSON.stringify(p), sha256(new Uint8Array(WASM)));
if (!a.valido) throw new Error(JSON.stringify(a.diagnosticos));
const k = await a.sesion.calcular();
if (!k.ok) throw new Error(JSON.stringify(k.diagnosticos));
const q = a.sesion.q!;
const fac = Float64Array.from(q.fisico.casos, (c) => (c.id === "PP" || c.id === "CM" ? 1.35 : c.id === "Qa" ? 1.5 : 0));
const f1 = (v: number) => v.toFixed(1).padStart(7);
console.log(`# h = ${h ?? "0,75"} ${resto.join(" ")}`);
for (const pl of ["F3", "F2", "F1"]) {
  for (const pil of ["P1", "P4", "P5"]) {
    const t = q.punzonamiento(pil, pl, [fac]);
    const v = t.valido && t.valor ? t.valor[0]!.estatica : null;
    const tr = (q.pilar(pil) as { valor: { planta: string; base: { esfuerzos: Float64Array }; cabeza: { esfuerzos: Float64Array } }[] }).valor;
    const i = tr.findIndex((x) => x.planta === pl);
    const N = (e: Float64Array) => -q.combinar(e, 6, fac)[0]!;
    const j = tr.findIndex((x) => x.planta === (pl === "F1" ? "F2" : pl === "F2" ? "F3" : "-"));
    const dN = N(tr[i]!.cabeza.esfuerzos) - (j >= 0 ? N(tr[j]!.base.esfuerzos) : 0);
    console.log(`${pl} ${pil}: salto de axil ${f1(dN)} | losa ${v ? f1(-v[0]!) : "—"} | vigas ${v ? f1(-v[3]!) : "—"}`);
  }
  for (const id of [`${pl}-VP1-P4`]) {
    const V = q.viga(id);
    if (!V.valido) throw new Error();
    const xs = [0.2001, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.8, 1, 1.5, 2, 3, 4, 4.5, 5, 5.2, 5.4, 5.5, 5.6, 5.65, 5.7, 5.75, 5.7999];
    const e = q.esfuerzoEn(id, fac, xs, 2), m = q.esfuerzoEn(id, fac, xs, 4), T = q.esfuerzoEn(id, fac, xs, 3);
    console.log(`  ${id} x  ${xs.map((x) => x.toFixed(2).padStart(7)).join("")}\n     Vz ${e.map(f1).join("")}\n     My ${m.map(f1).join("")}\n     T  ${T.map(f1).join("")}`);
  }
}
