/**
 * Coordinador · la cubierta a cuatro aguas al 10 %: la losa F1 propuesta sale «cumple» con un
 * aprovechamiento de 1,447 (L4, out_losas.txt). ¿Qué fila es, y por qué no hace fallar a la losa?
 *
 * bun docs/fem3d/auditoria-4/c/cumple_1447.ts
 */
import { piramide } from "../../../../src/pruebas/cubiertas.ts";
import { proponerLosa } from "../../../../src/comprobaciones/armar/losas.ts";
import { armadoLosa, comprobarLosa } from "../../../../src/comprobaciones/comprobar/losas.ts";
import { cargada, demandas, nucleo, resolver } from "../l4/comun.ts";

await nucleo();
for (const p of [0.1, 0.3]) {
  const { q } = resolver(cargada(piramide(p)));
  const d = demandas(q, "F1");
  const pr = proponerLosa(d);
  const c = comprobarLosa(d, armadoLosa(pr.armado!));
  console.log(`\ncuatro aguas ${100 * p} %, F1: cumple=${c.cumple}, aprovechamiento=${c.aprovechamiento.toFixed(3)}, pendientes=${c.pendientes.length}, sinRefuerzo=${pr.sinRefuerzo.length}`);
  const estados = new Map<string, number>();
  for (const f of c.filas) estados.set(f.estado, (estados.get(f.estado) ?? 0) + 1);
  console.log(`  filas por estado: ${[...estados].map(([k, v]) => `${k} ${v}`).join(", ")}`);
  const peores = [...c.filas].filter((f) => Number.isFinite(f.aprovechamiento)).sort((a, b) => b.aprovechamiento - a.aprovechamiento).slice(0, 6);
  for (const f of peores)
    console.log(`  ${f.aprovechamiento.toFixed(3)} [${f.estado}] ${f.id} · ${f.seccion} · ${f.armado ?? ""} · ${f.descripcion} · ${f.franja ?? ""} s=${f.s ?? ""} ${f.comb ?? ""} · valor ${JSON.stringify((f as { valor?: unknown }).valor ?? null)} límite ${JSON.stringify((f as { limite?: unknown }).limite ?? null)}`);
}
