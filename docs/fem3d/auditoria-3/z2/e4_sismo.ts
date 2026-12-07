// E4: el edificio con sismo. Axil de atado a mano, flexotracción a mano, y coherencia de ids/soloViga/conservar.
import { consultas, nucleo, n } from "./comun.ts";
import { edificioZapatas } from "D:/PROGRAMACION/Concreta FEM/validacion/co/modelosZapatas.ts";
import { OBRA, ZAPATAS_BORDE } from "D:/PROGRAMACION/Concreta FEM/validacion/co/medirCentradoras.ts";
import { armadoPropuestoVigasCimentacion, armadoPropuestoZapatas, comprobarZapatas } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/zapatas.ts";
import type { VigaCimentacion } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/armado.ts";

await nucleo();
const q = consultas(edificioZapatas({ sismo: true }));
const riostras: Record<string, VigaCimentacion> = { R1: { de: "P4", a: "P7" }, R2: { de: "P5", a: "P8" } };
const p = comprobarZapatas(q, ZAPATAS_BORDE, OBRA, { proponer: true, vigas: riostras, filas: true });
if (!p.valido) throw new Error("p");
console.log(JSON.stringify(p.valor.resumen), JSON.stringify(p.valor.resumenVigas));
for (const z of p.valor.zapatas) console.log(z.pilar, z.tipo, z.texto, n(z.aprovechamiento, 4), z.cumple, z.pendientes.map((x) => x.motivo).join(";"), (z.descargas ?? []).map((d) => `${d.de}:${n(d.minima, 1)}…${n(d.maxima, 1)}`).join(" "));
// Axil a mano: reacción horizontal de la base en las combinaciones sísmicas
const combs = q.combinaciones({ situaciones: ["ELU-SIS"] });
if (!combs.valido) throw new Error("c");
const Hmano = (id: string) => {
  const rr = q.reacciones(id);
  if (!rr.valido) throw new Error("r");
  let m = 0;
  for (const cb of combs.valor) {
    const { estatica: S, sismo: A } = q.sup.partir(rr.valor.resultante, 6, cb.factores);
    m = Math.max(m, Math.hypot(Math.abs(S[0]!) + A[0]!, Math.abs(S[1]!) + A[1]!));
  }
  return m;
};
for (const v of p.valor.vigas ?? []) {
  console.log(`\n${v.id} ${v.de}→${v.a} ${v.tipo} ${v.texto} libre ${n(v.libre, 2)} V ${n(v.cortante, 1)} M ${n(v.momento, 1)} N ${n(v.axil?.valor, 2)} (${v.axil?.pilar}; a mano ${n(Math.max(Hmano(v.de), Hmano(v.a)), 2)}) aprov ${n(v.aprovechamiento, 3)} cumple ${v.cumple} ${v.pendientes.map((x) => x.motivo).join(";")}`);
  if (["P1", "P2", "P4"].includes(v.de)) for (const f of v.filas ?? []) if (!/as-m|spacing|stirrup|separ/.test(f.id)) console.log("   ", f.id.padEnd(34), String(f.valor).padEnd(34), "≤", String(f.limite).padEnd(14), n(f.aprovechamiento, 3), f.estado, f.comb ?? "");
}
console.log("\navisos:", p.diagnosticos.map((d) => d.codigo).join(", "));
// Coherencia
const zapatas = armadoPropuestoZapatas(p.valor, ZAPATAS_BORDE);
const vigas = armadoPropuestoVigasCimentacion(p.valor, riostras);
const firmaV = (r: typeof p) => (r.valido ? Object.fromEntries((r.valor.vigas ?? []).map((v) => [`${v.de}→${v.a}`, `${v.texto}|${v.cumple}|${n(v.aprovechamiento, 6)}|${n(v.axil?.valor, 6)}`])) : {});
const firmaZ = (r: typeof p) => (r.valido ? Object.fromEntries(r.valor.zapatas.map((z) => [z.pilar, `${z.texto}|${z.cumple}|${n(z.aprovechamiento, 6)}`])) : {});
const todo = comprobarZapatas(q, zapatas, OBRA, { vigas });
const [fv, fz] = [firmaV(todo), firmaZ(todo)];
console.log("\ncomo del proyecto = propuesto:", JSON.stringify(fv) === JSON.stringify(firmaV(p)), JSON.stringify(fz) === JSON.stringify(firmaZ(p)));
for (const id of ["P1", "P2", "P5", "P4", "P8"]) {
  const uno = comprobarZapatas(q, zapatas, OBRA, { vigas, ids: [id] });
  const [a, b] = [firmaV(uno), firmaZ(uno)];
  const malV = Object.entries(a).filter(([k, x]) => fv[k] !== x);
  const malZ = Object.entries(b).filter(([k, x]) => fz[k] !== x);
  console.log(`ids=[${id}]: zapatas ${Object.keys(b).join()} vigas ${Object.keys(a).join()} → distintas de la pasada entera: ${JSON.stringify(malV)} ${JSON.stringify(malZ)}`);
}
// soloViga: sólo cambia esa
const sv = comprobarZapatas(q, zapatas, OBRA, { vigas, proponer: true, soloViga: ["P2", "P5"] });
console.log("soloViga P2–P5: iguales a la entera:", JSON.stringify(firmaV(sv)) === JSON.stringify(fv), JSON.stringify(firmaZ(sv)) === JSON.stringify(fz), sv.valido && sv.valor.vigas!.map((v) => v.origen).join());
const cons = comprobarZapatas(q, zapatas, OBRA, { vigas, proponer: true, conservar: true });
console.log("conservar: iguales a la entera:", JSON.stringify(firmaV(cons)) === JSON.stringify(fv), JSON.stringify(firmaZ(cons)) === JSON.stringify(fz));
