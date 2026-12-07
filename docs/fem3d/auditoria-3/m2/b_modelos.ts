// Modelos reales: signos, estaciones sin valor, machones y dinteles.
import { readFileSync } from "node:fs";
import { iniciarNucleo } from "D:/PROGRAMACION/Concreta FEM/src/nucleo/index.ts";
import { consultasMU3, MODELOS_CONGELADOS_MU3 } from "D:/PROGRAMACION/Concreta FEM/validacion/mu/congelarMuros.ts";
import { demandasMuro } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/demandas/muros.ts";
import { comprobarMuros } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/muros.ts";
import { conjuntoCombinaciones } from "D:/PROGRAMACION/Concreta FEM/src/agente/combinaciones.ts";
import { SITUACIONES_ELU } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/demandas/pilares.ts";

await iniciarNucleo(readFileSync("D:/PROGRAMACION/Concreta FEM/src/nucleo/pkg/nucleo_bg.wasm"));
const cual = process.argv[2] ?? "muestrario";
const m = MODELOS_CONGELADOS_MU3[cual]!();
const q = consultasMU3(m);
const elu = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: [...SITUACIONES_ELU] });
if (!elu.valido) throw new Error("elu");
for (const w of m.modelo.muros ?? []) {
  const d = demandasMuro(q, w.id);
  if (!d.valido) { console.log(w.id, "no válido", d.diagnosticos); continue; }
  const v = d.valor;
  console.log(`\n══ ${w.id}: t=${v.espesor} plantas=${JSON.stringify(v.plantas)} franjas=${v.franjas.length} betaUno=${v.betaUno} sinELS=${v.sinELS}`);
  console.log("  estaciones:", v.franjas.reduce((n, f) => n + f.estaciones.length, 0), " sin valor:", v.franjas.reduce((n, f) => n + f.sinValor, 0), v.franjas.filter((f) => f.sinValor).map((f) => `${f.franja.id}:${f.sinValor}`).join(" "));
  console.log("  franjas sin ninguna estación:", v.franjas.filter((f) => !f.estaciones.length).map((f) => f.franja.id).join(" ") || "ninguna");
  console.log("  diagnósticos:", d.diagnosticos.map((x) => `${x.codigo}: ${x.mensaje.slice(0, 110)}`).join("\n     "));
  // Signos: una franja vertical del centro del primer tramo
  const vert = v.franjas.filter((f) => f.franja.direccion === "vertical" && f.franja.tramo === 0);
  const fr = vert[Math.floor(vert.length / 2)]!;
  console.log(`  franja ${fr.franja.id} (s ${fr.franja.t0}–${fr.franja.t1}):`);
  for (const e of fr.estaciones.filter((e) => e.tipo !== "paso" || Math.abs((e.l * 4) % 4) < 1e-9)) {
    const ns = [...e.izquierda, ...e.derecha].map((p) => p.n);
    console.log(`    z=${e.l.toFixed(2)} ${e.tipo}${e.lado} planta=${e.planta} mIzq=${e.mIzquierda.toFixed(1)} mDer=${e.mDerecha.toFixed(1)} n∈[${Math.min(...ns).toFixed(0)}, ${Math.max(...ns).toFixed(0)}] v=${e.v.toFixed(1)} cpI=${e.cpIzquierda.toFixed(1)} cpD=${e.cpDerecha.toFixed(1)} nCp=${e.nCp.toFixed(1)} frontera ${e.izquierda.length}/${e.derecha.length}`);
  }
  console.log("  machones:");
  for (const x of v.machones) {
    const vmax = x.demandas.reduce((a, b) => Math.max(a, b.v), 0);
    console.log(`    ${x.id} L=${x.largo.toFixed(2)} demandas=${x.demandas.length} sinValor=${x.sinValor} Vmax=${vmax.toFixed(1)} N∈[${Math.min(...x.demandas.map((p) => p.n)).toFixed(0)}, ${Math.max(...x.demandas.map((p) => p.n)).toFixed(0)}]`);
  }
  // Los machones crudos: Mz (flexión en su plano) en la base
  const mr = q.machones(w.id);
  if (mr.valido) for (const x of mr.valor) {
    if (!x.base.valido || !x.base.esfuerzos.every(Number.isFinite)) { console.log(`    ${x.id}: base sin valor`); continue; }
    let peor = [0, 0, 0];
    for (const f of elu.valor.factores) if (q.sup.esLineal(f)) { const e = q.combinar(x.base.esfuerzos, 6, f); if (Math.abs(e[5]!) > Math.abs(peor[2]!)) peor = [e[0]!, e[1]!, e[5]!]; }
    const L = x.hasta - x.desde;
    console.log(`    ${x.id} base: Mz máx (lineales) = ${peor[2]!.toFixed(1)} kN·m con N = ${peor[0]!.toFixed(1)} kN, Vy = ${peor[1]!.toFixed(1)}; L = ${L.toFixed(2)}; n borde = N/L ± 6M/L² = ${(peor[0]! / L - 6 * Math.abs(peor[2]!) / L / L).toFixed(1)} … ${(peor[0]! / L + 6 * Math.abs(peor[2]!) / L / L).toFixed(1)} kN/m`);
  }
  const dr = q.dinteles(w.id);
  if (dr.valido) for (const x of dr.valor) {
    for (const [nombre, c] of [["inicio", x.inicio], ["centro", x.centro], ["fin", x.fin]] as const) {
      if (!c.valido || !c.esfuerzos.every(Number.isFinite)) { console.log(`    dintel ${x.id} ${nombre}: sin valor`); continue; }
      let vz = 0, my = 0, nn = 0;
      for (const f of elu.valor.factores) if (q.sup.esLineal(f)) { const e = q.combinar(c.esfuerzos, 6, f); vz = Math.max(vz, Math.abs(e[2]!)); my = Math.max(my, Math.abs(e[4]!)); nn = Math.max(nn, e[0]!); }
      console.log(`    dintel ${x.id} ${nombre} (luz ${(x.hasta - x.desde).toFixed(2)}, canto ${(x.z1 - x.z0).toFixed(2)}): |Vz| = ${vz.toFixed(1)} kN, |My| = ${my.toFixed(1)} kN·m, N máx = ${nn.toFixed(1)}`);
    }
  }
}
const p = comprobarMuros(q, undefined, m.datos, { proponer: true, filas: true });
if (p.valido) {
  for (const w of p.valor.muros) {
    console.log(`\n── propuesto ${w.muro}: ${w.texto} cumple=${w.cumple} aprov=${w.aprovechamiento} pendientes=${JSON.stringify(w.pendientes)}`);
    for (const f of w.filas ?? []) if (/machon|dintel|pandeo/.test(f.id) || f.estado === "fail") console.log(`    ${f.id} ${f.aprovechamiento?.toFixed(3)} ${f.estado} ${f.valor} | ${f.limite} ${f.franja ?? ""} ${f.l ?? ""}`);
    console.log("   ids de filas:", [...new Set((w.filas ?? []).map((f) => f.id.replace(/machon\/.*\//, "machon/*/")))].join(", "));
  }
  console.log("diagnósticos:", p.diagnosticos.map((x) => `${x.severidad} ${x.codigo}`).join("; "));
}
