// E2: pilares de medianera que tiran de su zapata en alguna combinación (viento fuerte, poca carga).
// ¿Qué envolvente lleva la centradora y qué dice de ella?
import { consultas, nucleo, n } from "./comun.ts";
import { edificioSO } from "D:/PROGRAMACION/Concreta FEM/validacion/so/modelos.ts";
import { comprobarZapatas } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/zapatas.ts";
import { demandasZapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/demandas/zapatas.ts";
import type { Zapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/armado.ts";

await nucleo();
const OBRA = { terreno: { tensionAdmisible: 200, pesoEspecifico: 18, rozamiento: 0.5, tierras: 0.5 }, armado: { recubrimientoZapatas: 50 }, materiales: { zapatas: "H" } };
const W = Number(process.argv[2] ?? 250);
const f = edificioSO({ G: 20, Q: 10, W });
const q = consultas({ ...f, acciones: { imperfeccion: { aplicar: false }, segundoOrden: { amplificar: false } } });
const Z: Record<string, Zapata> = { P1: { linderos: ["-x"], centradoras: ["P4"] }, P2: { linderos: ["-x"], centradoras: ["P5"] }, P3: { linderos: ["-x"], centradoras: ["P6"] } };
const p = comprobarZapatas(q, Z, OBRA, { proponer: true, filas: true });
if (!p.valido) throw new Error(p.diagnosticos.map((d) => d.mensaje).join("\n"));
for (const z of p.valor.zapatas) console.log(z.pilar, z.tipo, z.origen, z.texto, n(z.aprovechamiento, 3), "cumple", z.cumple, "|", z.pendientes.map((x) => x.motivo).join(" ; "));
for (const v of p.valor.vigas ?? []) {
  console.log("\n", v.id, `${v.de}→${v.a}`, v.origen, v.texto, "V", n(v.cortante, 2), "M", n(v.momento, 2), "aprov", n(v.aprovechamiento, 3), "CUMPLE", v.cumple, "| pendientes:", v.pendientes.map((x) => x.motivo).join(" ; "));
  // A mano: en todas las combinaciones de ELU de la zapata de `de`, la descarga y el momento en la cara
  const D = demandasZapata(q, v.de);
  if (!D.valido) continue;
  const z = p.valor.zapatas.find((x) => x.pilar === v.de)!.zapata!;
  if (z.B === undefined) continue;
  const e = z.B / 2 - 0.2;
  const dCara = z.B - 0.2;
  let [sup, inf, nTira] = [0, 0, 0];
  let combInf = "";
  for (const c of D.valor.cargas(z.h!).elu) {
    const R = (c.N - c.My / 6) / (1 - e / 6);
    const dN = (R * e - c.My) / 6;
    const M = dN * (6 - dCara);
    if (c.N <= 0) nTira++;
    if (M > sup) sup = M;
    if (-M > inf) { inf = -M; combInf = `${c.comb} (N = ${n(c.N, 1)})`; }
  }
  const cen = p.valor.zapatas.find((x) => x.pilar === v.de)!.centradoras[0]!;
  console.log(`   a mano (todas las comb. ELU, ${nTira} con N ≤ 0): M sup ${n(sup, 1)}  M inf ${n(inf, 1)} en ${combInf}`);
  console.log(`   código: superior ${n(cen.superior?.Md, 1)}  inferior ${n(cen.inferior?.Md, 1)}`);
  for (const fl of v.filas ?? []) if (/bending|as-min/.test(fl.id)) console.log("     ", fl.id, fl.valor, "≤", fl.limite, n(fl.aprovechamiento, 3), fl.estado);
}
console.log("\navisos:", p.diagnosticos.map((d) => d.codigo).join(", "));
