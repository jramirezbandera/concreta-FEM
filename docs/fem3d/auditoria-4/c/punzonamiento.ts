/**
 * Coordinador · el punzonamiento bajo una cubierta inclinada sin vigas (dos aguas, nueve pilares).
 *  1. ¿La suma de lo que la losa pasa a los pilares (Fz) es la carga de la cubierta? (invariante de CO4)
 *  2. El pilar bajo la cumbrera es de dos losas (A y B): ¿a cuál se une, y con qué fuerza horizontal
 *     (la componente que no se comprueba, §12.5)?
 *
 * bun docs/fem3d/auditoria-4/c/punzonamiento.ts
 */
import { cubierta } from "../../../../src/pruebas/cubiertas.ts";
import { FuerzasNodales } from "../../../../src/motor/fuerzasNodales.ts";
import { cargada, nucleo, resolver } from "../l4/comun.ts";

await nucleo();
for (const p of [0, 0.3, 0.6]) {
  const f = cargada(cubierta({ p }));
  const { c, r, q } = resolver(f);
  const m = c.modelo;
  const iCM = m.casos.findIndex((x) => x.id === "CM");
  const cos = 1 / Math.hypot(1, p);
  const aMano = (1.5 * 144) / cos;
  let suma = 0;
  console.log(`\n=== dos aguas sin vigas, ${100 * p} %: caso CM (1,5 kN/m² de superficie real: ${aMano.toFixed(3)} kN)`);
  for (const pl of f.pilares!) {
    const t = q.transmitidoPilar(pl.id, "N1");
    if (!t.valido || !t.valor) {
      console.log(`  ${pl.id}: sin unión (${t.diagnosticos.map((d) => d.codigo).join(", ")})`);
      continue;
    }
    const v = t.valor;
    const [Fz, Mx, My] = [v.porBase[6 * iCM]!, v.porBase[6 * iCM + 1]!, v.porBase[6 * iCM + 2]!];
    suma += Fz;
    if (["P2", "P5", "P4"].includes(pl.id)) console.log(`  ${pl.id} (${pl.x}; ${pl.y}): losa «${v.losa}», canto ${v.espesor}, ${v.nudos} nudos rígidos, ${v.laminas} láminas; Fz = ${Fz.toFixed(3)} kN, Mx = ${Mx.toFixed(3)}, My = ${My.toFixed(3)} kN·m`);
  }
  console.log(`  Σ Fz de los nueve pilares = ${suma.toFixed(3)} kN; carga = ${aMano.toFixed(3)} kN; diferencia ${(100 * (Math.abs(suma) / aMano - 1)).toFixed(4)} %`);
  // La fuerza horizontal que la losa pasa al pilar del alero P4 (0; 6) y al de cumbrera P5: de las reacciones de la base
  const caso = r.casos[iCM]!;
  for (const id of ["P4", "P5"]) {
    const b = m.barras!.findIndex((x) => x.id.startsWith(`${id}:`));
    const e = caso.esfuerzosBarras;
    console.log(`  ${id}: en la base, N = ${e[12 * b]!.toFixed(2)} kN, Vy = ${e[12 * b + 1]!.toFixed(2)}, Vz = ${e[12 * b + 2]!.toFixed(2)} kN (la fuerza horizontal que le pasa la cubierta)`);
  }
  void FuerzasNodales;
}
