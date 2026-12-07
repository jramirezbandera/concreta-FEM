// Depósito cerrado: simetría entre tramos, muro al revés, y triángulo (esquinas de 60°)
import { nucleo, preparar, material, plantas } from "./lib.ts";
await nucleo();
function dep(pts: [number, number][], lado: "derecho" | "izquierdo", t = 0.1) {
  const H = 3;
  return {
    plantas: plantas(["P1", "P0"], [null, H]), materiales: [material], secciones: [],
    muros: [{ id: "M", puntos: pts, desde: "P0", hasta: "P1", espesor: t, material: "H", base: "articulado" }],
    apoyosLineales: [{ id: "A", planta: "P1", puntos: pts, coartados: [true, true, false, false, false, false] }],
    casos: [{ id: "EMPUJE" }],
    cargas: [{ tipo: "empuje", id: "E", caso: "EMPUJE", muro: "M", lado, z0: 0, z1: H, p0: 30, p1: 0 }],
  } as any;
}
function resumen(fm: any, id: string) {
  const r = fm.estaciones(id);
  if (!r) return "no existe";
  const env = fm.envolvente(id, [[1]]);
  return r.estaciones.filter((e: any) => e.tipo !== "paso").map((e: any, i: number) => {
    const k = r.estaciones.indexOf(e);
    return `${e.tipo}@${e.l.toFixed(2)}${e.lado > 0 ? "+" : "-"} ${e.metodo === "campos" ? "(campos)" : ""} mx=${e.medios[0].toFixed(3)} my=${e.medios[1].toFixed(3)} n=${e.membrana[0].toFixed(2)} izq=${env[k].izquierda.toFixed(3)} der=${env[k].derecha.toFixed(3)}${e.valido ? "" : " NO VALIDA"}`;
  }).join("\n   ");
}
const a = 4;
const cuad: [number, number][] = [[0, 0], [a, 0], [a, a], [0, a], [0, 0]];
for (const h of [0.75]) {
  const A = preparar(dep(cuad, "derecho"), { tamanoMalla: h, modificadores: {} });
  console.log("CUADRADO antihorario, terreno derecha", A.avisos);
  for (const t of [1, 2, 3, 4]) for (const fr of ["H1", "H2", "V1", "V2"]) console.log(` T${t}:${fr}\n   ` + resumen(A.fm, `M:T${t}:${fr}`));
  const B = preparar(dep([...cuad].reverse() as any, "izquierdo"), { tamanoMalla: h, modificadores: {} });
  console.log("CUADRADO horario, terreno izquierda");
  for (const t of [1]) for (const fr of ["H1", "H2", "V1", "V2"]) console.log(` T${t}:${fr}\n   ` + resumen(B.fm, `M:T${t}:${fr}`));
}
// triángulo equilátero de lado 4
const tri: [number, number][] = [[0, 0], [4, 0], [2, 2 * Math.sqrt(3)], [0, 0]];
const T = preparar(dep(tri, "derecho"), { tamanoMalla: 0.75, modificadores: {} });
console.log("TRIANGULO", T.avisos);
for (const t of [1, 2, 3]) for (const fr of ["H1", "H2", "V1", "V2"]) console.log(` T${t}:${fr}\n   ` + resumen(T.fm, `M:T${t}:${fr}`));
