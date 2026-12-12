/**
 * L2: pilares en las esquinas de la rampa y vigas en las costuras (escenario b2 de uniones.ts).
 * Los pares de nudos coincidentes sin unir por la misma restricción: ¿a qué va cada uno?
 */
import type { Vec2 } from "../../../../src/compilador/fisico.ts";
import { rampa, X0, X1, Y0, Y1 } from "../../../../src/pruebas/rampas.ts";
import { coincidentes, comp, iniciar, resolver, type Valido } from "./util.ts";

await iniciar();
const f0 = rampa({ vigas: true });
const pilares = [...f0.pilares!, ...([[X0, Y0], [X0, Y1], [X1, Y0], [X1, Y1]] as Vec2[]).map((q, i) => ({ id: `Q${i + 1}`, x: q[0], y: q[1], desde: "C", hasta: "P1", seccion: "p" }))];
const r = comp({ ...f0, pilares }, { tamanoMalla: 0.75 }, "b2") as Valido;
const m = r.modelo;
const de = (n: number) => {
  const rs = (m.restricciones ?? []).filter((x) => x.maestro === n || x.esclavos.includes(n)).map((x) => `${x.id}${x.maestro === n ? "(maestro)" : ""}→maestro ${x.maestro} @(${m.nudos[x.maestro]!.x.toFixed(2)},${m.nudos[x.maestro]!.y.toFixed(2)},${m.nudos[x.maestro]!.z.toFixed(2)})`);
  const ls = m.laminas!.filter((l) => l.nudos.includes(n)).map((l) => l.id.split(":")[0]);
  const bs = (m.barras ?? []).filter((b) => b.nudos.includes(n)).map((b) => b.id);
  return `nudo ${n} ${m.nudos[n]!.id}: restricciones [${rs.join("; ")}], láminas [${[...new Set(ls)].join(",")}], barras [${bs.join(",")}]`;
};
for (const p of coincidentes(m).filter((x) => !x.unidos)) {
  console.log(`par en (${p.pos.map((v) => v.toFixed(3)).join(", ")}):`);
  console.log("   " + de(p.a));
  console.log("   " + de(p.b));
}
// ¿Se mueven igual? (si los dos cuelgan rígidos del mismo nudo por cadenas distintas, sí)
const { casos } = resolver(m);
if (casos)
  for (const p of coincidentes(m).filter((x) => !x.unidos)) {
    for (const k of [0, 1, 2]) {
      const d = [0, 1, 2, 3, 4, 5].map((g) => casos[k]!.u[6 * p.a + g]! - casos[k]!.u[6 * p.b + g]!);
      const esc = Math.max(...Array.from(casos[k]!.u).map(Math.abs));
      console.log(`   caso ${k}: salto de desplazamientos entre los dos = [${d.map((v) => v.toExponential(2)).join(", ")}] (máx |u| del caso ${esc.toExponential(2)})`);
    }
  }
