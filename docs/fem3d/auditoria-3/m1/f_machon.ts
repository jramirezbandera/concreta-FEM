// Machones y dinteles (C5) del muro B con un vértice movido 2 mm de lado; y un pilar embebido en el muro A
import { nucleo, preparar, material, plantas } from "./lib.ts";
import { EsfuerzosMuros } from "D:/PROGRAMACION/Concreta FEM/src/compilador/esfuerzosMuros.ts";
await nucleo();
const H = 3;
function modelo(x0: number) {
  return {
    plantas: plantas(["P1", "P0"], [null, H]), materiales: [material], secciones: [],
    muros: [
      { id: "A", puntos: [[0, 0], [8, 0]], desde: "P0", hasta: "P1", espesor: 0.25, material: "H" },
      { id: "B", puntos: [[x0, 0], [8, 6]], desde: "P0", hasta: "P1", espesor: 0.25, material: "H", huecos: [{ desde: 2, hasta: 3, z0: 0, z1: 2.1 }] },
    ],
    casos: [{ id: "EMPUJE" }, { id: "HOR" }],
    cargas: [{ tipo: "empuje", id: "E", caso: "EMPUJE", muro: "B", lado: "derecho", z0: 0, z1: H, p0: 30, p1: 30 }, { tipo: "lineal", id: "h", caso: "HOR", planta: "P1", puntos: [[8, 0], [8, 6]], q: [0, 20, -50] }],
  } as any;
}
for (const x0 of [8, 8.002]) {
  const f = modelo(x0);
  const op = { tamanoMalla: 0.75, modificadores: {} };
  const { c, casos } = preparar(f, op);
  const em = new EsfuerzosMuros(f, c, casos as any, op as any);
  console.log(`\n## x0 = ${x0}`);
  for (const m of em.machones("B")!) console.log(`  ${m.id} [${m.desde.toFixed(2)}, ${m.hasta.toFixed(2)}] base valido=${m.base.valido} N(H)=${m.base.esfuerzos[6]!.toFixed(2)} Vy(H)=${m.base.esfuerzos[7]!.toFixed(2)} Mz(H)=${m.base.esfuerzos[11]!.toFixed(2)} My(E)=${m.base.esfuerzos[4]!.toFixed(2)} | cabeza valido=${m.cabeza.valido} N(H)=${m.cabeza.esfuerzos[6]!.toFixed(2)}`);
  for (const d of em.dinteles("B")!) console.log(`  ${d.id} inicio valido=${d.inicio.valido} Vz(H)=${d.inicio.esfuerzos[8]!.toFixed(2)} My(H)=${d.inicio.esfuerzos[10]!.toFixed(2)} | centro ${d.centro.valido} Vz=${d.centro.esfuerzos[8]!.toFixed(2)} | fin ${d.fin.valido} Vz(H)=${d.fin.esfuerzos[8]!.toFixed(2)}`);
}
