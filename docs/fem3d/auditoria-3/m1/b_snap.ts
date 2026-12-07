// Dos muros en L: B empieza justo en el extremo de A, 3 cm corto o 3 cm pasado (dentro de eps_snap = 5 cm)
import { nucleo, preparar, material, plantas } from "./lib.ts";
await nucleo();
function modelo(y0: number, x0 = 8) {
  const H = 3;
  return {
    plantas: plantas(["P1", "P0"], [null, H]), materiales: [material], secciones: [],
    muros: [
      { id: "A", puntos: [[0, 0], [8, 0]], desde: "P0", hasta: "P1", espesor: 0.25, material: "H" },
      { id: "B", puntos: [[x0, y0], [8, 6]], desde: "P0", hasta: "P1", espesor: 0.25, material: "H" },
    ],
    casos: [{ id: "EMPUJE" }],
    cargas: [{ tipo: "empuje", id: "E", caso: "EMPUJE", muro: "B", lado: "derecho", z0: 0, z1: H, p0: 30, p1: 30 }],
  } as any;
}
for (const [nombre, y0, x0] of [["exacto", 0, 8], ["3 cm corto", 0.03, 8], ["3 cm pasado", -0.03, 8], ["3 cm de lado", 0, 8.03]] as const) {
  const { fm, avisos, c } = preparar(modelo(y0, x0));
  console.log(`\n## B empieza ${nombre}`, avisos);
  const ys = [...new Set(c.modelo.nudos.filter((n: any) => Math.abs(n.x - 8) < 0.06 && n.y < 0.5).map((n: any) => n.x.toFixed(3) + "," + n.y.toFixed(3)))];
  console.log(" nudos junto a la esquina:", ys.join(" "));
  for (const id of ["B:T1:H1", "B:T1:H3"]) {
    const r = fm.estaciones(id)!;
    const e = r.estaciones.slice(0, 4);
    console.log(" " + id, e.map((x: any) => `${x.tipo}@${x.l.toFixed(3)}${x.lado ? (x.lado > 0 ? "+" : "-") : ""}${x.metodo === "campos" ? "c" : "n"}: mx=${x.medios[0].toFixed(2)}${x.valido ? "" : "(NO VALIDA)"} ${x.diagnosticos.map((d: any) => d.codigo).join(",")}`).join(" | "));
  }
  const p = fm.perfilBase("B")![0]!;
  console.log(" perfil base B: valido", p.valido, "s[0..2]", p.s.slice(0, 3).map((x: number) => x.toFixed(3)).join(" "), "Σtrib", p.tributaria.reduce((a: number, b: number) => a + b, 0).toFixed(3), p.diagnosticos.map((d: any) => d.codigo));
  const v1 = fm.estaciones("B:T1:V1")!.estaciones.filter((x: any) => x.tipo === "base" || x.tipo === "cabeza");
  console.log(" B:T1:V1", v1.map((x: any) => `${x.tipo} ${x.metodo} ancho=${x.anchoEnMuro.toFixed(3)} mx=${x.medios[0].toFixed(2)} n=${x.membrana[0].toFixed(2)} ${x.valido ? "" : "(NO VALIDA)"}`).join(" | "));
}
