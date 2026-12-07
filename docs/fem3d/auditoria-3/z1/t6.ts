// «Sin propuesta: ninguna parrilla basta» en una esquina que sí tiene zapata válida
import { calculado } from "./comun.ts";
import { edificioZapatas } from "D:/PROGRAMACION/Concreta FEM/validacion/co/modelosZapatas.ts";
import { demandasZapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/demandas/zapatas.ts";
import { comprobarZapata, datosZapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/comprobar/zapatas.ts";
import { proponerZapata, buscarZapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/armar/zapatas.ts";
const d = datosZapata(25, { recubrimientoZapatas: 50 } as any, { tensionAdmisible: 200, pesoEspecifico: 18, rozamiento: 0.5, tierras: 0.5 });
const q = calculado(edificioZapatas({ G: 60, Q: 30, sismo: true } as any));
for (const [id, linderos] of [["P1", ["-x", "-y"]], ["P9", ["+x", "+y"]]] as const) {
  const D = demandasZapata(q, id); if (!D.valido) throw 1;
  const p = proponerZapata(D.valor, { linderos: [...linderos] } as any, d);
  console.log(id, "propuesta:", p.zapata ? `${p.zapata.B}×${p.zapata.L}×${p.zapata.h}` : "ninguna", "|", p.motivo, "| probados", p.probados);
  for (const rect of [false, true]) { const b = buscarZapata(D.valor, { linderos: [...linderos] } as any, d, [], rect); console.log("   rect", rect, b.zapata ? `${b.zapata.B}×${b.zapata.L}×${b.zapata.h}` : "ninguna", b.motivo, "último fallo:", b.comprobacion.filas.filter((f) => f.estado === "fail").map((f) => `${f.id}(${f.grupo}) ${f.aprovechamiento.toFixed(2)}`).join(", "), "rígida", b.comprobacion.rigida); }
  // ¿Cumple la que se propuso para la otra esquina en el modelo girado?
  for (const [B, L, h, ph, s] of [[3.25, 3.25, 1.45, 25, 275], [3.25, 3.25, 1.65, 25, 250], [3.5, 3.5, 1.6, 25, 200]] as const) {
    const z: any = { B, L, h, linderos: [...linderos], inferior: { x: { diametro: ph, separacion: s }, y: { diametro: ph, separacion: s } } };
    const c = comprobarZapata(D.valor, z, d);
    console.log("   ", B, L, h, `Ø${ph}/${s}`, "cumple", c.cumple, "rígida", c.rigida, "fallan", c.filas.filter((f) => f.estado === "fail").map((f) => `${f.id} ${f.aprovechamiento.toFixed(3)}`).join(", "), "pend", c.pendientes.map((x) => x.motivo).join("|"));
  }
}
