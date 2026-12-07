import { readFileSync } from "node:fs";
import { OBRA } from "D:/PROGRAMACION/Concreta FEM/validacion/co/medirCentradoras.ts";
import { compilar } from "D:/PROGRAMACION/Concreta FEM/src/compilador/compilar.ts";
import { Consultas } from "D:/PROGRAMACION/Concreta FEM/src/compilador/consultas.ts";
import type { ModeloFisico } from "D:/PROGRAMACION/Concreta FEM/src/compilador/fisico.ts";
import { calcular } from "D:/PROGRAMACION/Concreta FEM/src/motor/calcular.ts";
import { iniciarNucleo } from "D:/PROGRAMACION/Concreta FEM/src/nucleo/index.ts";
import { comprobarCombinada, demandasCombinada, leyCombinada, proponerCombinada, type CombinadaCompleta } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/combinadas.ts";
import { datosZapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/comprobar/zapatas.ts";
import { comprobarZapatas } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/zapatas.ts";
import { sint, D0, filas, fmt } from "./comun.ts";

await iniciarNucleo(readFileSync("D:/PROGRAMACION/Concreta FEM/src/nucleo/pkg/nucleo_bg.wasm"));
const inf = { x: { diametro: 20, separacion: 150 }, y: { diametro: 16, separacion: 150 } };
const sup = { diametro: 20, separacion: 150 };

console.log("=== (a) casos sin acción: sin combinaciones ===");
{
  const pil = (id: string, x: number) => ({ id, x, y: 0, desde: "CIM", hasta: "F1", seccion: "p" });
  const f: ModeloFisico = {
    plantas: [{ id: "F1", altura: null }, { id: "CIM", altura: 3 }],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }],
    secciones: [{ id: "p", material: "H", forma: "rectangular", b: 0.4, h: 0.4 }, { id: "v", material: "H", forma: "rectangular", b: 0.3, h: 0.5 }],
    pilares: [pil("P1", 0), pil("P2", 1.8)],
    vigas: [{ id: "V1", planta: "F1", puntos: [[0, 0], [1.8, 0]], seccion: "v" }],
    casos: [{ id: "G" }, { id: "Q" }],
    cargas: ["P1", "P2"].flatMap((id, i) => [{ tipo: "puntual" as const, id: `G-${id}`, caso: "G", planta: "F1", x: i * 1.8, y: 0, F: [0, 0, -6000] as [number, number, number] }]),
    acciones: { imperfeccion: { aplicar: false }, segundoOrden: { amplificar: false } },
  };
  const c = compilar(f);
  if (!c.valido) throw new Error(JSON.stringify(c.diagnosticos));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error("calc");
  const q = new Consultas(f, c, r.casos, {}, r.modal);
  const z: CombinadaCompleta = { pilares: ["P1", "P2"], L: 2.6, B: 1.0, h: 0.4, centro: 0.9, inferior: { x: { diametro: 12, separacion: 200 }, y: { diametro: 12, separacion: 200 } } };
  const D = demandasCombinada(q, "ZC1", z);
  if (!D.valido) console.log("  demandas no válidas:", D.diagnosticos.map((x) => x.mensaje).join(" | "));
  else {
    console.log(`  combinaciones: geo=${D.valor.geo.length} elu=${D.valor.elu.length}; diagnósticos: ${D.diagnosticos.map((x) => x.codigo).join(", ")}`);
    const cc = comprobarCombinada(D.valor, z, datosZapata(25, undefined, OBRA.terreno));
    console.log(`  6 000 kN por pilar en una zapata de 2,6 × 1,0 × 0,4 con Ø12/200: cumple=${cc.cumple}; pendientes=${JSON.stringify(cc.pendientes)}; filas:\n${filas(cc)}`);
    const z0 = comprobarZapatas(q, undefined, OBRA, { combinadas: { ZC1: z }, filas: true });
    if (z0.valido) console.log("  por comprobarZapatas:", JSON.stringify(z0.valor.combinadas?.map((x) => ({ id: x.id, cumple: x.cumple, aprovechamiento: x.aprovechamiento, pendientes: x.pendientes }))), z0.diagnosticos.map((x) => x.codigo).join(", "));
    else console.log("  comprobarZapatas no válido:", z0.diagnosticos.map((x) => x.mensaje).join(" | "));
    const pr = proponerCombinada(D.valor, { pilares: ["P1", "P2"] }, datosZapata(25, undefined, OBRA.terreno));
    console.log("  proponer:", pr.zapata ? `${pr.zapata.L}×${pr.zapata.B}×${pr.zapata.h} cumple=${pr.comprobacion.cumple}` : pr.motivo);
  }
}

console.log("\n=== (b) pilar girado respecto a la zapata: la caja envolvente ===");
for (const [cx, cy, giro] of [[0.4, 0.4, 0], [0.4, 0.4, 45], [0.3, 0.6, 0], [0.3, 0.6, 45], [0.3, 0.6, 30]] as const) {
  const ps = [{ pilar: "A", x: 0, y: 0, cx, cy, giro }, { pilar: "B", x: 4, y: 0, cx, cy, giro }];
  const D = sint(ps, [[[0, 0, 2500, 0, 0], [0, 0, 2500, 0, 0]]]);
  const z: CombinadaCompleta = { pilares: ["A", "B"], L: 6.4, B: 2.6, h: 0.7, centro: 2, inferior: inf, superior: sup };
  const r = comprobarCombinada(D, z, D0);
  const g = (id: string) => fmt(r.filas.find((x) => x.id === id)?.aprovechamiento ?? NaN);
  const p = D.eje.pilares[0]!;
  console.log(`  ${cx}×${cy} a ${giro}°: ax=${fmt(p.ax)} ay=${fmt(p.ay)} perímetro=${fmt(2 * (p.ax + p.ay))} (real ${fmt(2 * (cx + cy))}) | punz-max=${g("punzonamiento-max-A")} punz=${g("punzonamiento-A")} transversal=${g("transversal-A")} flex-sup=${g("flexion-x-sup")} flex-inf=${g("flexion-x-inf")} cortante-x=${g("cortante-x")}`);
}

console.log("\n=== (c) sismo: un pilar cargado y el otro descargado (par de vuelco ±ΔN) ===");
{
  const ps = [{ pilar: "A", x: 0, y: 0 }, { pilar: "B", x: 4, y: 0 }];
  const est = [[0, 0, 1000, 0, 0], [0, 0, 1000, 0, 0]];
  const sis = [[40, 0, 400, 0, 120], [40, 0, -400, 0, 120]];
  const z: CombinadaCompleta = { pilares: ["A", "B"], L: 6.4, B: 2.4, h: 0.8, centro: 2, inferior: inf, superior: sup };
  const D = sint(ps, [est, sis], { elu: [[1, 1]], sismo: [1] });
  const r = comprobarCombinada(D, z, D0);
  // A mano: los dos signos como estados lineales, el peor de cada fila
  const peor = new Map<string, number>();
  for (const s of [1, -1]) {
    const Dl = sint(ps, [est, sis], { elu: [[1, s]] });
    const rl = comprobarCombinada(Dl, z, D0);
    for (const f of rl.filas) peor.set(f.id, Math.max(peor.get(f.id) ?? 0, f.aprovechamiento));
  }
  let menor = "";
  for (const f of r.filas) {
    const m = peor.get(f.id);
    if (m === undefined) continue;
    if (f.aprovechamiento < m - 1e-9) menor += `    ${f.id}: con sismo ${fmt(f.aprovechamiento)} < peor de los dos signos ${fmt(m)}\n`;
  }
  console.log(menor ? `  filas con MENOS que el peor de los dos signos reales:\n${menor}` : "  ninguna fila da menos que el peor de los dos signos reales");
  for (const id of ["flexion-x-sup", "flexion-x-inf", "cortante-x", "despegue-elu", "punzonamiento-A", "punzonamiento-B", "transversal-A"]) console.log(`    ${id.padEnd(18)} sismo ${fmt(r.filas.find((x) => x.id === id)?.aprovechamiento ?? NaN)}  peor real ${fmt(peor.get(id) ?? NaN)}`);
}

console.log("\n=== (d) ELU con la resultante hacia arriba o un pilar que tira ===");
{
  const ps = [{ pilar: "A", x: 0, y: 0 }, { pilar: "B", x: 4, y: 0 }];
  const z: CombinadaCompleta = { pilares: ["A", "B"], L: 6.4, B: 2.4, h: 0.8, centro: 2, inferior: inf, superior: sup };
  for (const cs of [[[0, 0, -100, 0, 0], [0, 0, 900, 0, 0]], [[0, 0, -300, 0, 0], [0, 0, 200, 0, 0]]]) {
    const r = comprobarCombinada(sint(ps, [cs]), z, D0);
    console.log(`  N=${cs.map((x) => x[2])}: cumple=${r.cumple} pendientes=${r.pendientes.map((p) => p.motivo).join(" | ")}`);
  }
}
void leyCombinada;
