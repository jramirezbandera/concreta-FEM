// Propuesta en el edificio (viento), con linderos sin centradoras; re-comprobar desde cero; girar 90°
import { calculado } from "./comun.ts";
import { edificioZapatas } from "D:/PROGRAMACION/Concreta FEM/validacion/co/modelosZapatas.ts";
import { comprobarZapatas, armadoPropuestoZapatas } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/zapatas.ts";
const OBRA: any = { terreno: { tensionAdmisible: 200, pesoEspecifico: 18, rozamiento: 0.5, tierras: 0.5 }, armado: { recubrimientoZapatas: 50 }, materiales: { zapatas: "H" } };
const Z: any = { P1: { linderos: ["-x", "-y"] }, P2: { linderos: ["-x"] }, P4: { linderos: ["-y"] }, P8: { linderos: ["+x"] }, P9: { linderos: ["+x", "+y"] }, P6: { linderos: ["+y"] } };
const sismo = process.argv.includes("sismo");
const res: any[] = [];
for (const giro of [0, 90]) {
  const f = edificioZapatas({ giro, G: 60, Q: 30, ...(sismo ? { sismo: true } : {}) } as any);
  const q = calculado(f);
  const p = comprobarZapatas(q, Z, OBRA, { proponer: true, filas: true, unir: false });
  if (!p.valido) throw new Error(JSON.stringify(p.diagnosticos));
  const armado = armadoPropuestoZapatas(p.valor, Z);
  const q2 = calculado(edificioZapatas({ giro, G: 60, Q: 30, ...(sismo ? { sismo: true } : {}) } as any));
  const c = comprobarZapatas(q2, armado, OBRA, { filas: true });
  if (!c.valido) throw 1;
  const fila = (z: any) => `${z.pilar} ${z.tipo} ${z.texto ?? "—"} cumple=${z.cumple} u=${z.aprovechamiento?.toFixed(3)} manda=${z.manda?.id} rig=${z.rigida} pend=${z.pendientes.map((x: any) => x.motivo.slice(0, 60)).join("|")}`;
  for (const [i, z] of p.valor.zapatas.entries()) {
    const y = c.valor.zapatas[i]!;
    const mismas = JSON.stringify(z.filas) === JSON.stringify(y.filas);
    console.log(giro, fila(z), "| recomprobada cumple=", y.cumple, "filas iguales", mismas);
    if (!mismas) for (const a of z.filas ?? []) { const b = y.filas?.find((x: any) => x.id === a.id); if (JSON.stringify(a) !== JSON.stringify(b)) console.log("    ", a.id, a.aprovechamiento, a.comb, "≠", b?.aprovechamiento, b?.comb); }
  }
  res.push(p.valor.zapatas.map((z: any) => `${z.pilar} ${z.texto} ${z.aprovechamiento?.toFixed(4)}`));
  console.log(p.diagnosticos.map((d: any) => d.codigo).join(", "));
}
console.log("giro 0 = giro 90:", JSON.stringify(res[0]) === JSON.stringify(res[1]));
if (JSON.stringify(res[0]) !== JSON.stringify(res[1])) res[0].forEach((x: string, i: number) => x !== res[1][i] && console.log("  ", x, " ≠ ", res[1][i]));
