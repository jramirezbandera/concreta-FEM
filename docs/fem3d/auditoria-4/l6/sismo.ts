/**
 * L6: el sismo del programa con la cubierta inclinada (fuera del diafragma, LI-a) frente a la misma
 * cubierta horizontal en la cota media de los faldones, con su diafragma.
 *  - Σ m·g frente al peso de los casos que hacen de masa;
 *  - a qué diafragma va la masa de la cubierta, su cota, cm y J;
 *  - periodo, cortante en la base, momento de vuelco de las fuerzas equivalentes;
 *  - cortante de los pilares del tramo bajo la cubierta y del de abajo, y axil de un pilar de fachada, con EX+e.
 *   bun docs/fem3d/auditoria-4/l6/sismo.ts
 */
import type { ModeloFisico } from "../../../../src/compilador/fisico.ts";
import { rampa } from "../../../../src/pruebas/rampas.ts";
import { edificio, f2, nucleo, pct, reaccion, resolver, type Resuelto } from "./comun.ts";

await nucleo();

function medir(nombre: string, f: ModeloFisico): Record<string, number> {
  const x = resolver(f, { tamanoMalla: 0.75 });
  console.log(`\n── ${nombre}`);
  for (const d of x.r.diagnosticos) if (/sismo|modal/.test(d.codigo)) console.log(`   [${d.severidad}] ${d.codigo}: ${d.mensaje.slice(0, 330)}`);
  const md = x.res.modal!;
  // el peso de los casos que hacen de masa: G + CM + 0,5·Q (uso A)
  const ids = x.r.modelo.casos.map((c) => c.id);
  const W = -reaccion(x, ids.indexOf("G"))[2]! * -1 + reaccion(x, ids.indexOf("CM"))[2]! + (ids.includes("Q") ? 0.5 * reaccion(x, ids.indexOf("Q"))[2]! : 0);
  console.log(`   masas: total ${f2(md.masas.total, 3)} t (·g = ${f2(md.masas.total * md.g, 2)} kN; peso de G + CM + 0,5·Q = ${f2(W, 2)} kN), en diafragmas ${f2(md.masas.diafragmas, 3)}, al terreno ${f2(md.masas.terreno, 3)}, repartida ${f2(md.masas.repartida, 3)}`);
  const m = x.q.modos();
  if (m.valido) for (const p of m.valor.plantas) console.log(`   diafragma ${p.planta}: cota ${f2(p.cota)}, masa ${f2(p.masa, 2)} t (de fuera de él ${f2(p.repartida, 2)}), cm (${f2(p.cm[0])}, ${f2(p.cm[1])}), J ${f2(p.J, 1)}`);
  const s = x.q.sismo();
  if (!s.valido) throw new Error(s.diagnosticos.map((d) => d.mensaje).join("; "));
  const r: Record<string, number> = {};
  const z0 = 0;
  for (const d of s.valor.direcciones) {
    const vuelco = d.niveles.reduce((t, n) => t + n.fuerza * (n.cota - z0), 0);
    console.log(`   ${d.eje}: T1 ${f2(d.dominante.periodo, 4)} s, basal ${f2(d.basal, 2)} kN (${f2(100 * d.coeficiente, 1)} % del peso), niveles ${d.niveles.map((n) => `${n.plantas.join("/")}@${f2(n.cota)}: F ${f2(n.fuerza, 1)} V ${f2(n.cortante, 1)}`).join("; ")}, vuelco de las fuerzas ${f2(vuelco, 1)} kN·m, desplazamiento máx. ${f2(1000 * d.desplazamientoMaximo, 2)} mm`);
    r[`T1 ${d.eje}`] = d.dominante.periodo;
    r[`basal ${d.eje}`] = d.basal;
    r[`vuelco ${d.eje}`] = vuelco;
  }
  // con EX+e solo: esfuerzos de los pilares
  const fx = new Float64Array(x.q.nl);
  fx[x.q.fisico.casos.findIndex((c) => c.id === "EX+e")] = 1;
  const pil = (id: string, planta: string, donde: "base" | "cabeza") => {
    const t = x.q.pilar(id);
    if (!t.valido) throw new Error("pilar");
    return x.q.combinar(t.valor.find((y) => y.planta === planta)![donde].esfuerzos, 6, fx);
  };
  const plantas = x.f.plantas.map((p) => p.id);
  const [arriba, abajo] = [plantas[0]!, plantas[plantas.length - 2]!];
  let [Va, Vb] = [0, 0];
  for (const p of ["P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8", "P9"]) {
    const [a, b] = [pil(p, arriba, "cabeza"), pil(p, abajo, "base")];
    Va += Math.hypot(a[1]!, a[2]!);
    Vb += Math.hypot(b[1]!, b[2]!);
  }
  r["Σ|V| pilares bajo la cubierta"] = Va;
  r["Σ|V| pilares de abajo"] = Vb;
  r["P4 bajo la cubierta: |M| cabeza"] = Math.hypot(pil("P4", arriba, "cabeza")[4]!, pil("P4", arriba, "cabeza")[5]!);
  r["P5 bajo la cubierta: |M| base"] = Math.hypot(pil("P5", arriba, "base")[4]!, pil("P5", arriba, "base")[5]!);
  r["P4 abajo: |N|"] = Math.abs(pil("P4", abajo, "base")[0]!);
  r["P4 abajo: |M| base"] = Math.hypot(pil("P4", abajo, "base")[4]!, pil("P4", abajo, "base")[5]!);
  // desplazamiento de la cumbrera (P5 en la cubierta) con EX+e, por μ
  const n5 = x.r.mapeo.nudosPilar[`P5@${arriba}`]!;
  const ux = new Float64Array(x.q.nb);
  x.q.casos.forEach((c, j) => (ux[j] = c.u[6 * n5]!));
  r["ux cabeza de P5 (mm, por μ)"] = 1000 * Math.abs(x.q.combinar(ux, 1, fx, true)[0]!);
  return r;
}

function comparar(titulo: string, a: Record<string, number>, b: Record<string, number>) {
  console.log(`\n══ ${titulo}: inclinada (programa) | horizontal en la cota media (referencia) | inclinada/referencia − 1`);
  for (const k of Object.keys(a)) console.log(`${k} | ${f2(a[k]!, 3)} | ${f2(b[k]!, 3)} | ${pct(a[k]!, b[k]!)}`);
}

for (const [np, cm] of [[1, 1.5], [2, 1.5], [1, 4]] as const) {
  const a = medir(`cubierta al 30 % sobre ${np} forjado(s), CM ${cm}`, edificio({ p: 0.3, plantas: np, sismo: true, vigas: true, cm, imperfeccion: false }));
  const b = medir(`cubierta horizontal en la cota media (+0,9 m), ${np} forjado(s), CM ${cm}`, edificio({ p: 0, plantas: np, subeCubierta: 0.9, sismo: true, vigas: true, cm, imperfeccion: false }));
  comparar(`${np} forjado(s) + cubierta, CM ${cm}`, a, b);
}

// La rampa entre dos plantas, con el sismo del programa: Σ m·g y a qué plantas va su masa
{
  const base = rampa({ pilaresLado: true, vigas: true });
  const f = { ...base, casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }], cargas: base.cargas!.filter((c) => c.caso === "Q"), acciones: { emplazamiento: { ine: "04013", altitud: 20 }, sismo: { terreno: "II", mu: 2 }, imperfeccion: { aplicar: false } } } as ModeloFisico;
  const x: Resuelto = resolver(f, { tamanoMalla: 0.75 });
  console.log("\n── rampa entre P0 y P1 con el sismo del programa");
  for (const d of x.r.diagnosticos) if (/sismo|modal/.test(d.codigo)) console.log(`   [${d.severidad}] ${d.codigo}: ${d.mensaje.slice(0, 200)}`);
  const md = x.res.modal!;
  const ids = x.r.modelo.casos.map((c) => c.id);
  const W = reaccion(x, ids.indexOf("G"))[2]! + 0.5 * reaccion(x, ids.indexOf("Q"))[2]!;
  console.log(`   masas: total·g ${f2(md.masas.total * md.g, 3)} kN; peso G + 0,5·Q ${f2(W, 3)} kN; en diafragmas ${f2(md.masas.diafragmas * md.g, 2)}, al terreno ${f2(md.masas.terreno * md.g, 2)}, repartida ${f2(md.masas.repartida * md.g, 2)}`);
  const m = x.q.modos();
  if (m.valido) for (const p of m.valor.plantas) console.log(`   diafragma ${p.planta}: cota ${f2(p.cota)}, masa·g ${f2(p.masa * md.g, 2)} kN (de fuera ${f2(p.repartida * md.g, 2)}), cm (${f2(p.cm[0])}, ${f2(p.cm[1])})`);
}
