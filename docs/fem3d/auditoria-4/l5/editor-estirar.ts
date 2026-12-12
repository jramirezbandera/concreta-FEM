/**
 * L5: Estirar un vano de un modelo con losas inclinadas. ¿Qué pasa con la pendiente y con la cota de la
 * cumbrera, se avisa, y el modelo sigue compilando?
 *
 * bun docs/fem3d/auditoria-4/l5/editor-estirar.ts
 */
import type { Losa, ModeloFisico } from "../../../../src/compilador/fisico.ts";
import { estirar, type Estiramiento } from "../../../../src/editor/estirar.ts";
import { cubierta, cubiertaViguetas, piramide, L } from "../../../../src/pruebas/cubiertas.ts";
import { rampa } from "../../../../src/pruebas/rampas.ts";
import { aplicado, f, resumenCompilado } from "./comun.ts";

const p = 0.3;
/** La cubierta a dos aguas con los planos dados por puntos del interior de cada faldón (no en el alero ni en la cumbrera). */
function interior(): ModeloFisico {
  const m = cubierta({ p });
  const [A, B] = m.losas as [Losa, Losa];
  return {
    ...m,
    losas: [
      { ...A, plano: [{ x: 1, y: 3, dz: p * 1 }, { x: 2, y: 3, dz: p * 2 }] },
      { ...B, plano: [{ x: 11, y: 3, dz: p * 1 }, { x: 10, y: 3, dz: p * 2 }] },
    ],
  };
}
const c30 = Math.round(Math.cos(Math.PI / 6) * 1e12) / 1e12;
const casos: [string, ModeloFisico, Estiramiento, number][] = [
  ["dos aguas, vano de A (x 0→6) a 7", cubierta({ p }), { n: [1, 0], fijo: 0, movil: L }, 7],
  ["dos aguas, vano de B (x 6→12) a 7", cubierta({ p }), { n: [1, 0], fijo: L, movil: 2 * L }, 7],
  ["dos aguas, vano de A desde la cumbrera (fijo 6, móvil 0) a 7", cubierta({ p }), { n: [1, 0], fijo: L, movil: 0 }, 7],
  ["dos aguas, vano en Y (0→6) a 7", cubierta({ p }), { n: [0, 1], fijo: 0, movil: L }, 7],
  ["dos aguas con vigas, vano de A a 7", cubierta({ p, vigas: true }), { n: [1, 0], fijo: 0, movil: L }, 7],
  ["dos aguas, planos por puntos interiores, vano de A a 7", interior(), { n: [1, 0], fijo: 0, movil: L }, 7],
  ["cuatro aguas, vano x 0→6 a 7", piramide(p), { n: [1, 0], fijo: 0, movil: L }, 7],
  ["viguetas, vano de A a 7", cubiertaViguetas({ p }), { n: [1, 0], fijo: 0, movil: L }, 7],
  ["dos aguas girada 30°, vano de A a 7", cubierta({ p, giro: 30 }), { n: [c30, 0.5], fijo: 0, movil: L }, 7],
  ["rampa, vano x 6→12 (corte en 11,5) a 7", rampa({ pilaresLado: true }), { n: [1, 0], fijo: 6, movil: 12 }, 7],
  ["rampa, vano x 0→6 (corte en 5,5: un punto del plano a cada lado) a 7", rampa({ pilaresLado: true }), { n: [1, 0], fijo: 0, movil: 6 }, 7],
];

for (const [nombre, m, e, valor] of casos) {
  const base = resumenCompilado(m);
  const r = estirar(m, e, valor);
  console.log(`\n## ${nombre}`);
  if (!r.ok) {
    console.log(`  estirar: NO: ${r.mensaje}`);
    continue;
  }
  console.log(`  avisos de estirar: ${r.avisos.length ? r.avisos.join(" | ") : "ninguno"}`);
  const a = aplicado(m, r.operacion);
  if (!a.ok) {
    console.log(`  aplicar falla: ${a.error}`);
    continue;
  }
  const d = resumenCompilado(a.modelo);
  const pend = (x: Record<string, number>) => Object.entries(x).map(([k, v]) => `${k} ${f(100 * v, 2)} %`).join(", ");
  console.log(`  antes:   compila ${base.valido}, zmax ${f(base.zmax)}, pendientes ${pend(base.pendientes)}`);
  console.log(`  después: compila ${d.valido}, zmax ${f(d.zmax)}, pendientes ${pend(d.pendientes)}`);
  for (const l of [...(a.modelo.losas ?? []), ...(a.modelo.panos ?? [])]) if (l.plano) console.log(`    ${l.id}.plano = ${JSON.stringify(l.plano)}`);
  if (d.errores.length) console.log(`  errores: ${d.errores.join("\n           ")}`);
}
