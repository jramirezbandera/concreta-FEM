import { consultas, nucleo, n } from "./comun.ts";
import { edificioZapatas } from "D:/PROGRAMACION/Concreta FEM/validacion/co/modelosZapatas.ts";
import { OBRA, ZAPATAS_BORDE } from "D:/PROGRAMACION/Concreta FEM/validacion/co/medirCentradoras.ts";
import { comprobarZapatas } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/zapatas.ts";
await nucleo();
let ref = "";
for (const giro of [0, 90, 30, 217]) {
  const q = consultas(edificioZapatas({ sinImperfeccion: true, ...(giro ? { giro } : {}) }));
  const p = comprobarZapatas(q, ZAPATAS_BORDE, OBRA, { proponer: true });
  if (!p.valido) throw new Error("x");
  const f = [...p.valor.zapatas.map((z) => `${z.pilar} ${z.texto} ${n(z.aprovechamiento, 6)}`), ...p.valor.vigas!.map((v) => `${v.de}→${v.a} ${n(v.cortante, 6)} ${n(v.momento, 5)} ${v.texto} ${n(v.aprovechamiento, 6)} ${n(v.libre, 6)}`)].join("\n");
  if (!giro) ref = f;
  console.log(`giro ${giro}: ${f === ref ? "idéntico al de 0°" : "DISTINTO"}`);
  if (f !== ref) { const [a, b] = [ref.split("\n"), f.split("\n")]; a.forEach((x, i) => x !== b[i] && console.log("   ", x, " ≠ ", b[i])); }
}
