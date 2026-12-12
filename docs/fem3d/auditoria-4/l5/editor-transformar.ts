/**
 * L5: Mover, Girar un ángulo cualquiera y Simetría de un modelo entero con losas inclinadas.
 * ¿El modelo transformado compila y da el mismo plano transformado (la misma pendiente, la misma
 * cumbrera, la misma carga)?
 *
 * bun docs/fem3d/auditoria-4/l5/editor-transformar.ts
 */
import type { ModeloFisico } from "../../../../src/compilador/fisico.ts";
import { transformar, type Transformacion } from "../../../../src/editor/transformar.ts";
import { cubierta, cubiertaViguetas, piramide } from "../../../../src/pruebas/cubiertas.ts";
import { rampa } from "../../../../src/pruebas/rampas.ts";
import { aplicado, f, resumenCompilado, todos } from "./comun.ts";

const modelos: [string, ModeloFisico][] = [
  ["dos aguas", cubierta({ p: 0.3 })],
  ["dos aguas con vigas", cubierta({ p: 0.3, vigas: true })],
  ["cuatro aguas", piramide(0.3)],
  ["viguetas", cubiertaViguetas({ p: 0.3 })],
  ["rampa pilares+vigas", rampa({ pilaresLado: true, vigas: true })],
];
const ts: [string, Transformacion][] = [
  ["mover (10,123; -4,7)", { tipo: "mover", de: [0, 0], a: [10.123, -4.7] }],
  ["girar 90°", { tipo: "girar", centro: [0, 0], angulo: 90 }],
  ["girar 30°", { tipo: "girar", centro: [0, 0], angulo: 30 }],
  ["girar 37° c(3,3;1,7)", { tipo: "girar", centro: [3.3, 1.7], angulo: 37 }],
  ["girar 17,3°", { tipo: "girar", centro: [0, 0], angulo: 17.3 }],
  ["simetría eje X", { tipo: "simetria", a: [0, 0], b: [1, 0] }],
  ["simetría eje 45°", { tipo: "simetria", a: [0, 0], b: [1, 1] }],
  ["simetría eje (2;1)", { tipo: "simetria", a: [0, 0], b: [2, 1] }],
];

console.log("modelo | transformación | aplica | compila | nudos antes→después | zmax antes→después | pendientes | ΣFz casos (dif. rel. máx) | errores");
for (const [nombre, m] of modelos) {
  const base = resumenCompilado(m);
  for (const [nt, t] of ts) {
    const r = transformar(m, todos(m), t, {});
    if (!r.ok) {
      console.log(`${nombre} | ${nt} | NO: ${r.mensaje}`);
      continue;
    }
    const a = aplicado(m, r.operacion);
    if (!a.ok) {
      console.log(`${nombre} | ${nt} | aplicar falla: ${a.error}`);
      continue;
    }
    const d = resumenCompilado(a.modelo);
    const dp = Object.keys(base.pendientes).map((k) => Math.abs((d.pendientes[k] ?? NaN) - base.pendientes[k]!));
    const dfz = d.valido ? Math.max(...base.fz.map((x, i) => Math.abs((d.fz[i]! - x) / (Math.abs(x) || 1)))) : NaN;
    console.log(
      `${nombre} | ${nt} | sí${r.avisos.length ? ` (avisos: ${r.avisos.length})` : ""} | ${d.valido ? "sí" : "NO"} | ${base.nudos}→${d.nudos} | ${f(base.zmax)}→${f(d.zmax)} | máx Δp ${Math.max(...dp).toExponential(1)} | ${dfz.toExponential(1)} | ${d.errores.join(" ; ")}`,
    );
  }
}
