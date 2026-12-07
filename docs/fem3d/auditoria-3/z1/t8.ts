// El camino de la búsqueda en P1 (esquina, sismo): qué sube en cada paso
import { calculado } from "./comun.ts";
import { edificioZapatas } from "D:/PROGRAMACION/Concreta FEM/validacion/co/modelosZapatas.ts";
import { demandasZapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/demandas/zapatas.ts";
import { datosZapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/comprobar/zapatas.ts";
import { buscarZapata, LADOS, CANTOS } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/armar/zapatas.ts";
const d = datosZapata(25, { recubrimientoZapatas: 50 } as any, { tensionAdmisible: 200, pesoEspecifico: 18, rozamiento: 0.5, tierras: 0.5 });
const q = calculado(edificioZapatas({ G: 60, Q: 30, sismo: true } as any));
const D = demandasZapata(q, "P1"); if (!D.valido) throw 1;
const vistas = new Map<string, any>();
const b = buscarZapata(D.valor, { linderos: ["-x", "-y"] } as any, d, [], false, vistas);
let prev = "";
for (const [k, c] of vistas) {
  const [bx, by, canto, ix, iy, sx, sy] = k.split("|")[0]!.split(",").map(Number);
  const s = `B=${LADOS[bx!]} h=${CANTOS[canto!]} ix=${ix} iy=${iy} sx=${sx} sy=${sy}`;
  const fails = c.filas.filter((f: any) => f.estado === "fail").map((f: any) => `${f.id}[${f.grupo}]${f.aprovechamiento.toFixed(2)}`).join(" ");
  const linea = `${s} rig=${c.rigida} → ${fails}`;
  if (linea !== prev) console.log(linea); prev = linea;
}
console.log(b.motivo);
