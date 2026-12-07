// ¿Cuándo dice «ninguna parrilla basta» habiendo zapata válida? Demandas sintéticas, sólo axil (y con momento)
import { sintetica } from "D:/PROGRAMACION/Concreta FEM/validacion/co/modelosZapatas.ts";
import { comprobarZapata, datosZapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/comprobar/zapatas.ts";
import { proponerZapata, LADOS, CANTOS, tablaBarrasZapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/armar/zapatas.ts";
const d = datosZapata(25, { recubrimientoZapatas: 50 } as any, { tensionAdmisible: 200, pesoEspecifico: 18, rozamiento: 0.5, tierras: 0.5 });
const c = (comb: string, situacion: any, N: number, Mx = 0, My = 0) => ({ comb, situacion, N, Mx, My, Hx: 0, Hy: 0 });
const barras = tablaBarrasZapata();
for (const linderos of [[], ["-x"], ["-x", "-y"]] as const) for (const N of [300, 600, 900, 1200, 1800, 2500]) for (const e of [0, 0.15]) {
  const D = sintetica([c("GEO-1", "GEO", N, e * N * 0.5, -e * N)], [c("ELU-1", "ELU-PT", 1.4 * N, 1.4 * e * N * 0.5, -1.4 * e * N)]);
  const p = proponerZapata(D, { linderos: [...linderos] } as any, d);
  let alt = "";
  if (!p.zapata) {
    // búsqueda bruta gruesa: cuadradas cada 25 cm, cantos cada 10 cm con h ≥ vuelo/2, todas las parrillas iguales en x e y
    busca: for (const B of LADOS.filter((_, i) => i % 5 === 0)) for (const h of CANTOS.filter((_, i) => i % 2 === 0)) for (const b of barras) {
      const z: any = { B, L: B, h, linderos: [...linderos], inferior: { x: b, y: b } };
      const r = comprobarZapata(D, z, d, [], { parar: true });
      if (r.filas.some((f) => f.grupo === "planta" && f.estado === "fail")) continue busca;
      if (r.cumple) { alt = ` PERO cumple ${B}×${B}×${h} Ø${b.diametro}/${b.separacion} rígida=${r.rigida}`; break busca; }
    }
  }
  console.log(linderos.join(",") || "centrada", "N", N, "e", e, "→", p.zapata ? `${p.zapata.B}×${p.zapata.L}×${p.zapata.h}${p.aviso ? " (flexible, aviso)" : ""}` : `SIN PROPUESTA: ${p.motivo}`, alt);
}
