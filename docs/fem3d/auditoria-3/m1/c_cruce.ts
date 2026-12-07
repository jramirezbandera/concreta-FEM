// Muro A con empuje y un contrafuerte B: en T (el extremo de B sobre A) y en cruz (B pasa por A)
import { nucleo, preparar, material, plantas } from "./lib.ts";
await nucleo();
function modelo(B: [number, number][], xB = 4) {
  const H = 3;
  return {
    plantas: plantas(["P1", "P0"], [null, H]), materiales: [material], secciones: [],
    muros: [
      { id: "A", puntos: [[0, 0], [8, 0]], desde: "P0", hasta: "P1", espesor: 0.25, material: "H" },
      { id: "B", puntos: B, desde: "P0", hasta: "P1", espesor: 0.25, material: "H" },
    ],
    casos: [{ id: "EMPUJE" }],
    cargas: [{ tipo: "empuje", id: "E", caso: "EMPUJE", muro: "A", lado: "derecho", z0: 0, z1: H, p0: 30, p1: 30 }],
  } as any;
}
function ver(nombre: string, f: any, h: number, xB: number) {
  const { fm, avisos } = preparar(f, { tamanoMalla: h, modificadores: {} });
  console.log(`\n## ${nombre}, h = ${h}`, avisos);
  for (const id of ["A:T1:H3"]) {
    const r = fm.estaciones(id)!;
    const cerca = r.estaciones.filter((e: any) => Math.abs(e.l - xB) < 0.8);
    console.log(id, cerca.map((e: any) => `${e.tipo}@${e.l.toFixed(3)}${e.lado ? (e.lado > 0 ? "+" : "-") : ""}${e.metodo === "campos" ? "c" : "n"}: ${e.medios[0].toFixed(2)}`).join(" | "));
    const mayor = Math.max(...r.estaciones.map((e: any) => Math.abs(e.medios[0])));
    console.log("  mayor |mx| de la franja:", mayor.toFixed(2), " tipos:", [...new Set(r.estaciones.map((e: any) => e.tipo))].join(","));
  }
}
for (const h of [0.75, 0.25]) {
  ver("T (B de (4,0) a (4,3))", modelo([[4, 0], [4, 3]]), h, 4);
  ver("CRUZ (B de (4,-3) a (4,3))", modelo([[4, -3], [4, 3]]), h, 4);
  ver("CRUZ en x=4.1", modelo([[4.1, -3], [4.1, 3]], 4.1), h, 4.1);
  ver("CRUZ, B polilínea con vértice en A", modelo([[4, -3], [4, 0], [4, 3]]), h, 4);
}
