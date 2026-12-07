// De punta a punta: el muro B con su primer vértice a 2 mm (de lado) del extremo de A: ¿qué propone y comprueba MU3?
import { nucleo } from "./lib.ts";
import { calcular } from "D:/PROGRAMACION/Concreta FEM/src/motor/calcular.ts";
import { compilar } from "D:/PROGRAMACION/Concreta FEM/src/compilador/compilar.ts";
import { Consultas } from "D:/PROGRAMACION/Concreta FEM/src/compilador/consultas.ts";
import { hormigon } from "D:/PROGRAMACION/Concreta FEM/src/secciones/seccion3D.ts";
import { demandasMuro } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/demandas/muros.ts";
import { proponerMuro } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/armar/muros.ts";
await nucleo();
function modelo(x0: number) {
  const H = 3;
  return {
    plantas: [{ id: "P1", altura: null, diafragma: "ninguno" }, { id: "P0", altura: H, diafragma: "ninguno" }], materiales: [{ id: "H", tipo: "hormigon", fck: 30 }], secciones: [],
    muros: [
      { id: "A", puntos: [[0, 0], [8, 0]], desde: "P0", hasta: "P1", espesor: 0.25, material: "H" },
      { id: "B", puntos: [[x0, 0], [8, 6]], desde: "P0", hasta: "P1", espesor: 0.25, material: "H" },
    ],
    casos: [{ id: "PP", pesoPropio: true, accion: { tipo: "G" } }, { id: "EMPUJE", accion: { tipo: "G", permanente: "empuje" } }],
    cargas: [{ tipo: "empuje", id: "E", caso: "EMPUJE", muro: "B", lado: "derecho", z0: 0, z1: H, p0: 30, p1: 30 }],
    acciones: { imperfeccion: { aplicar: false }, segundoOrden: { amplificar: false } },
  } as any;
}
for (const x0 of [8, 8.002]) {
  const f = modelo(x0);
  const c: any = compilar(f, {});
  if (!c.valido) { console.log(c.diagnosticos.map((d: any) => d.codigo + " " + d.mensaje)); continue; }
  const res: any = calcular(c.modelo);
  const q = new Consultas(f, c, res.casos, {});
  const d: any = demandasMuro(q, "B");
  console.log(`\n## B desde x = ${x0}:`, c.diagnosticos.filter((x: any) => x.codigo.startsWith("muro")).map((x: any) => x.mensaje));
  if (!d.valido) { console.log("demandas no válidas", d.diagnosticos); continue; }
  console.log("  diagnósticos de las demandas:", d.diagnosticos.map((x: any) => x.codigo));
  console.log("  franjas:", d.valor.franjas.length, "estaciones:", d.valor.franjas.reduce((a: number, x: any) => a + x.estaciones.length, 0), "franjas sin estaciones:", d.valor.franjas.filter((x: any) => !x.estaciones.length).length, "machones con demandas:", d.valor.machones.filter((m: any) => m.demandas.length).length, "/", d.valor.machones.length);
  const p = proponerMuro(d.valor);
  const mayor = (re: RegExp) => Math.max(0, ...p.comprobacion.filas.filter((x: any) => re.test(x.id)).map((x: any) => x.aprovechamiento ?? 0));
  console.log("  propuesta: vertical", JSON.stringify(p.armado.vertical), "horizontal", JSON.stringify(p.armado.horizontal), "refuerzos:", (p.armado as any).refuerzos?.length ?? 0);
  console.log("  cumple:", p.comprobacion.cumple, "pendientes:", p.comprobacion.pendientes.map((x: any) => x.motivo), "filas:", p.comprobacion.filas.length, "sinRefuerzo:", p.sinRefuerzo.length);
}
