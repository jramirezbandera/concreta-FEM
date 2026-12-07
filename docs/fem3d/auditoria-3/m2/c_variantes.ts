// Variantes del núcleo de la app: dintel largo y machones cortos; muro de doble altura; muro en voladizo.
import { readFileSync } from "node:fs";
import { iniciarNucleo } from "D:/PROGRAMACION/Concreta FEM/src/nucleo/index.ts";
import { leerProyecto } from "D:/PROGRAMACION/Concreta FEM/src/agente/proyecto.ts";
import { consultasMU3 } from "D:/PROGRAMACION/Concreta FEM/validacion/mu/congelarMuros.ts";
import { demandasMuro } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/demandas/muros.ts";
import { comprobarMuros } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/muros.ts";
import { conjuntoCombinaciones } from "D:/PROGRAMACION/Concreta FEM/src/agente/combinaciones.ts";
import { SITUACIONES_ELU } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/demandas/pilares.ts";

await iniciarNucleo(readFileSync("D:/PROGRAMACION/Concreta FEM/src/nucleo/pkg/nucleo_bg.wasm"));
const texto = readFileSync("D:/PROGRAMACION/Concreta FEM/ejemplos/app/nucleo.json", "utf8");
const cual = process.argv[2] ?? "dintel";
let j = JSON.parse(texto);
console.log("casos:", j.modelo.casos.map((c: any) => `${c.id}:${c.accion ?? ""}`).join(" "));
if (cual === "dintel") {
  j.modelo.muros[0].huecos = [{ desde: 1.0, hasta: 5.0, z0: 0, z1: 2.6 }];
} else if (cual === "dintel2") {
  j.modelo.muros[0].huecos = [{ desde: 1.0, hasta: 5.0, z0: 0, z1: 2.8 }];
} else if (cual === "doble") {
  j = JSON.parse(texto.replaceAll('"N1"', '"N2"'));
  j.modelo.plantas = [{ id: "N2", altura: null }, { id: "N1", altura: 3 }, { id: "C", altura: 3 }];
  j.modelo.muros[0].huecos = [];
} else if (cual === "voladizo-rev") {
  j.modelo.muros.push({ id: "LIBRE", puntos: [[6, -4], [0, -4]], desde: "C", hasta: "N1", espesor: 0.25, material: j.modelo.muros[0].material, base: "empotrado" });
  j.modelo.cargas.push({ tipo: "empuje", id: "EMP", caso: j.modelo.casos.find((c: any) => c.accion === "G" && !c.pesoPropio)?.id ?? j.modelo.casos[0].id, muro: "LIBRE", lado: "izquierdo", z0: 0, z1: 3, p0: 20, p1: 0 });
} else if (cual === "voladizo") {
  j.modelo.muros.push({ id: "LIBRE", puntos: [[0, -4], [6, -4]], desde: "C", hasta: "N1", espesor: 0.25, material: j.modelo.muros[0].material, base: "empotrado" });
  j.modelo.cargas.push({ tipo: "empuje", id: "EMP", caso: j.modelo.casos.find((c: any) => c.accion === "G" && !c.pesoPropio)?.id ?? j.modelo.casos[0].id, muro: "LIBRE", lado: "derecho", z0: 0, z1: 3, p0: 20, p1: 0 });
}
const l = leerProyecto(JSON.stringify(j));
if (!l.valido) throw new Error(JSON.stringify(l));
const m = { modelo: l.proyecto.modelo, ...(l.proyecto.opciones ? { opciones: l.proyecto.opciones } : {}), ...(l.proyecto.obra?.armado ? { datos: l.proyecto.obra.armado } : {}) };
const q = consultasMU3(m as any);
{
  const { compilar } = await import("D:/PROGRAMACION/Concreta FEM/src/compilador/compilar.ts");
  const c = compilar(m.modelo, (m as any).opciones);
  console.log("avisos de compilar:", [...new Set(c.diagnosticos.filter((x: any) => x.severidad !== "info").map((x: any) => x.codigo))].join(", ") || "ninguno");
  console.log("diafragmas:", JSON.stringify((c as any).hipotesis?.filter?.((h: any) => /diafragma/i.test(JSON.stringify(h))).slice(0, 2) ?? "").slice(0, 400));
}
const elu = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: [...SITUACIONES_ELU] });
if (!elu.valido) throw new Error("elu");
const pesimo = (esf: Float64Array, i: number) => {
  let peor = 0, comb = "";
  elu.valor.factores.forEach((f, k) => {
    let v: number;
    if (q.sup.esLineal(f)) v = Math.abs(q.combinar(esf, 6, f)[i]!);
    else { const p = q.sup.partir(esf, 6, f); v = Math.abs(p.estatica[i]!) + Math.abs(p.sismo[i]!); }
    if (v > peor) [peor, comb] = [v, elu.valor.nombres[k]!];
  });
  return { peor, comb };
};
const p = comprobarMuros(q, undefined, m.datos as any, { proponer: true, filas: true });
if (!p.valido) throw new Error(JSON.stringify(p.diagnosticos));
for (const w of p.valor.muros) {
  const d = demandasMuro(q, w.muro);
  if (!d.valido) continue;
  console.log(`\n══ ${w.muro}: plantas del pandeo ${JSON.stringify(d.valor.plantas)}`);
  console.log(`   propuesto: ${w.texto}; cumple=${w.cumple}; aprov=${w.aprovechamiento?.toFixed(3)}; pendientes=${JSON.stringify(w.pendientes)}; sinRefuerzo=${w.sinRefuerzo?.length ?? 0}`);
  if (w.muro === "LIBRE") { console.log("   ARMADO:", JSON.stringify(w.armado)); for (const f of w.filas ?? []) console.log(`     ${f.id} ${f.aprovechamiento?.toFixed(6)} ${f.estado}`); }
  const pan = (w.filas ?? []).filter((f) => /pandeo/.test(f.id)).sort((a, b) => (b.aprovechamiento ?? 0) - (a.aprovechamiento ?? 0)).slice(0, 3);
  for (const f of pan) console.log(`   ${f.id} ${f.descripcion}: ${f.aprovechamiento?.toFixed(3)} ${f.valor} | ${f.limite}`);
  console.log("   ids de filas:", [...new Set((w.filas ?? []).map((f) => f.id.replace(/machon\/.*\//, "machon/*/")))].join(", "));
  if (cual === "doble" || cual === "voladizo") {
    const c2 = comprobarMuros(q, { [w.muro]: { ...w.armado!, beta: 2 } }, m.datos as any, { ids: [w.muro], filas: true });
    if (c2.valido) {
      const x = c2.valor.muros[0]!;
      const pan2 = (x.filas ?? []).filter((f) => /pandeo/.test(f.id)).sort((a, b) => (b.aprovechamiento ?? 0) - (a.aprovechamiento ?? 0));
      console.log(`   CON Lk = 6 m (beta 2 escrito a mano, mismo armado): cumple=${x.cumple}; filas de pandeo que fallan: ${pan2.filter((f) => f.estado === "fail").length} de ${pan2.length}; la peor ${pan2[0]?.aprovechamiento?.toFixed(3)} ${pan2[0]?.valor}; pendientes=${JSON.stringify(x.pendientes).slice(0, 200)}`);
    }
  }
  const mr = q.machones(w.muro);
  if (mr.valido) for (const x of mr.valor) {
    if (!x.base.valido || !x.base.esfuerzos.every(Number.isFinite)) continue;
    const L = x.hasta - x.desde;
    const mz = pesimo(x.base.esfuerzos, 5);
    // N de la combinación de menos compresión
    let nMax = -Infinity;
    for (const f of elu.valor.factores) { const n = q.sup.esLineal(f) ? q.combinar(x.base.esfuerzos, 6, f)[0]! : (() => { const s = q.sup.partir(x.base.esfuerzos, 6, f); return s.estatica[0]! + Math.abs(s.sismo[0]!); })(); nMax = Math.max(nMax, n); }
    // lo que ven las franjas verticales del machón en su base: el n mayor (más tracción) de sus pares
    const fr = d.valor.franjas.filter((f) => f.franja.direccion === "vertical" && f.franja.tramo === x.tramo && f.franja.t0 >= x.desde - 1e-6 && f.franja.t1 <= x.hasta + 1e-6);
    const nFr = Math.max(...fr.flatMap((f) => f.estaciones.filter((e) => Math.abs(e.z - x.z0) < 1e-6).flatMap((e) => [...e.izquierda, ...e.derecha].map((pt) => pt.n))));
    console.log(`   machón ${x.id} L=${L.toFixed(2)}: |Mz| pésimo en su plano = ${mz.peor.toFixed(1)} kN·m (${mz.comb.slice(0, 40)}), N menos comprimido = ${nMax.toFixed(1)} kN → n de borde a mano N/L + 6M/L² = ${(nMax / L + 6 * mz.peor / L / L).toFixed(1)} kN/m; el n mayor que ven sus ${fr.length} franjas verticales en la base = ${nFr.toFixed(1)} kN/m`);
  }
  const dr = q.dinteles(w.muro);
  if (dr.valido) for (const x of dr.valor) for (const [nombre, c] of [["inicio", x.inicio], ["centro", x.centro], ["fin", x.fin]] as const) {
    if (!c.valido || !c.esfuerzos.every(Number.isFinite)) { console.log(`   dintel ${x.id} ${nombre}: sin valor`); continue; }
    console.log(`   dintel ${x.id} ${nombre} (luz ${(x.hasta - x.desde).toFixed(2)}, canto ${(x.z1 - x.z0).toFixed(2)}): |Vz| = ${pesimo(c.esfuerzos, 2).peor.toFixed(1)} kN, |My| = ${pesimo(c.esfuerzos, 4).peor.toFixed(1)} kN·m, |N| = ${pesimo(c.esfuerzos, 0).peor.toFixed(1)} kN`);
  }
  // Lo que ven las franjas horizontales que pasan por el dintel
  if (cual.startsWith("dintel")) {
    for (const f of d.valor.franjas.filter((f) => f.franja.direccion === "horizontal" && f.franja.tramo === 0)) {
      const es = f.estaciones.filter((e) => e.s > 1.01 && e.s < 4.99);
      if (!es.length) { console.log(`   franja ${f.franja.id} z ${f.franja.t0}–${f.franja.t1}: sin estaciones sobre el hueco`); continue; }
      const ns = es.flatMap((e) => [...e.izquierda, ...e.derecha].map((pt) => pt.n));
      console.log(`   franja ${f.franja.id} z ${f.franja.t0}–${f.franja.t1}: ${es.length} estaciones sobre el hueco, n ∈ [${Math.min(...ns).toFixed(1)}, ${Math.max(...ns).toFixed(1)}] kN/m, m máx = ${Math.max(...es.map((e) => Math.max(e.mIzquierda, e.mDerecha))).toFixed(1)}`);
    }
  }
}
console.log("diagnósticos:", p.diagnosticos.map((x) => `${x.severidad} ${x.codigo}: ${x.mensaje.slice(0, 160)}`).join("\n  "));
