// El vértice de un muro movido por eps_snap de lado: ¿qué da `fem consultar muro`?
import { nucleo, preparar, material, plantas } from "./lib.ts";
import { Consultas } from "D:/PROGRAMACION/Concreta FEM/src/compilador/consultas.ts";
import { muro } from "D:/PROGRAMACION/Concreta FEM/src/agente/muros.ts";
await nucleo();
function modelo(x0: number, y0 = 0) {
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
const cj: any = { nombres: ["EMPUJE"], factores: [[1]], descripcion: "caso" };
for (const [x0, y0] of [[8, 0], [8.002, 0], [8.01, 0], [8.03, 0], [8, -0.03]]) {
  const op = { tamanoMalla: 0.75, modificadores: {} };
  const f = modelo(x0, y0);
  const { c, casos, avisos, fm } = preparar(f, op);
  const q = new Consultas(f, c, casos, op);
  const r: any = muro(q, cj, "B");
  console.log(`\n## B desde (${x0}, ${y0})`, avisos.filter((a: string) => a.startsWith("muro")));
  if (!r.valido) { console.log("  NO VALIDO", r.diagnosticos); continue; }
  console.log("  diagnósticos de la consulta:", r.diagnosticos.map((d: any) => d.codigo));
  const fr = r.valor.franjas;
  const conDemanda = fr.filter((x: any) => x.izquierda || x.derecha).length;
  console.log(`  franjas: ${fr.length}, con demanda en alguna cara: ${conDemanda}; mayor derecha: ${Math.max(0, ...fr.map((x: any) => x.derecha?.v ?? 0)).toFixed(2)}, mayor izquierda: ${Math.max(0, ...fr.map((x: any) => x.izquierda?.v ?? 0)).toFixed(2)}`);
  console.log("  base:", JSON.stringify(r.valor.base));
  console.log("  machones:", r.valor.machones.map((m: any) => `My base ${m.base.My[0].toFixed(1)}`).join(", "));
  let nEst = 0, w = 0;
  for (const x of fm.franjas("B")) { const e = fm.estaciones(x.id)!.estaciones; nEst += e.length; if (x.direccion === "vertical") w += e.find((y: any) => y.tipo === "base")?.anchoEnMuro ?? 0; }
  console.log("  estaciones en total:", nEst, " Σ anchoEnMuro de la base:", w.toFixed(3), "largo", fm.franjas("B").filter((x: any) => x.direccion === "vertical").at(-1)!.t1.toFixed(3));
  console.log("  anchos base:", fm.franjas("B").filter((x: any) => x.direccion === "vertical").map((x: any) => (fm.estaciones(x.id)!.estaciones.find((y: any) => y.tipo === "base")?.anchoEnMuro ?? 0).toFixed(3)).join(" "));
}
