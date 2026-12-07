// E8: la descarga levanta el pilar interior (N neto ≤ 0): ¿qué dice su zapata?
import { sintetica } from "D:/PROGRAMACION/Concreta FEM/validacion/co/modelosZapatas.ts";
import { comprobarZapata, datosZapata, type ZapataCompleta } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/comprobar/zapatas.ts";
import { proponerZapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/armar/zapatas.ts";
import { conDescargas } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/zapatas.ts";
import type { CargaZapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/demandas/zapatas.ts";
const carga = (comb: string, situacion: CargaZapata["situacion"], N: number, o: Partial<CargaZapata> = {}): CargaZapata => ({ comb, situacion, N, Hx: 0, Hy: 0, Mx: 0, My: 0, ...o });
const DATOS = datosZapata(25, { recubrimientoZapatas: 50 }, { tensionAdmisible: 200, pesoEspecifico: 18, rozamiento: 0.5, tierras: 0 });
const D = sintetica([carga("G1", "GEO", 100)], [carga("E1", "ELU-PT", 140)]);
const z: ZapataCompleta = { B: 1.2, L: 1.2, h: 0.5, inferior: { x: { diametro: 12, separacion: 150 }, y: { diametro: 12, separacion: 150 } } };
const X = conDescargas(D, [{ geo: { G1: [120, 120] }, elu: { E1: [170, 170] } }]);
const c = comprobarZapata(X, z, DATOS);
console.log("comprobada: cumple", c.cumple, "| pendientes:", c.pendientes.map((p) => p.motivo).join(" ; "));
const p = proponerZapata(X, undefined, DATOS);
console.log("propuesta:", p.zapata ? `${p.zapata.B}×${p.zapata.L}×${p.zapata.h}` : "ninguna", "| cumple", p.comprobacion.cumple, "| pendientes:", p.comprobacion.pendientes.map((x) => x.motivo).join(" ; "), "| motivo:", p.motivo);
