/**
 * A4-28: la losa horizontal que recibe el empuje de una inclinada de su planta. A, horizontal; B, sube
 * desde x = 6 al 30 %. Con diafragma rígido en la planta y sin él.
 *   bun docs/fem3d/auditoria-4/e/empuje.ts
 */
import { compilar } from "../../../../src/compilador/compilar.ts";
import { Consultas } from "../../../../src/compilador/consultas.ts";
import { calcular } from "../../../../src/motor/calcular.ts";
import type { ModeloFisico } from "../../../../src/compilador/fisico.ts";
import { cubierta, L } from "../../../../src/pruebas/cubiertas.ts";
import { comprobarLosa } from "../../../../src/comprobaciones/comprobar/losas.ts";
import { demandasLosa } from "../../../../src/comprobaciones/demandas/losas.ts";
import { proponerLosa } from "../../../../src/comprobaciones/armar/losas.ts";
import { nucleo } from "../l4/comun.ts";
await nucleo();

export function mixta(diafragma?: "ninguno"): ModeloFisico {
  const b = cubierta({ p: 0.3, ...(diafragma ? { diafragma } : {}) });
  const ids = ["A", "B"];
  return {
    ...b,
    losas: b.losas!.map((l) => (l.id === "A" ? (({ plano: _p, ...r }) => r)(l) : { ...l, plano: [{ x: L, y: 0 }, { x: 2 * L, y: 0, dz: 0.3 * L }] })),
    casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-G" } }],
    cargas: ids.flatMap((losa, i) => [
      { tipo: "superficie" as const, id: `cm-${i}`, caso: "CM", planta: "N1", losa, q: [0, 0, -1.5] },
      { tipo: "superficie" as const, id: `q-${i}`, caso: "Q", planta: "N1", losa, q: [0, 0, -1] },
    ]),
    acciones: { imperfeccion: { aplicar: false } },
  } as ModeloFisico;
}
for (const d of [undefined, "ninguno"] as const) {
  const f = mixta(d);
  const c = compilar(f);
  console.log(`\n== diafragma ${d ?? "rígido"}: ${c.valido ? "compila" : "NO"}; ${c.diagnosticos.filter((x) => x.severidad !== "info").map((x) => x.codigo).join(", ")}`);
  if (!c.valido) continue;
  const r = calcular(c.modelo);
  if (!r.valido) { console.log("no calcula"); continue; }
  const q = new Consultas(f, c, r.casos, {}, r.modal);
  console.log("empuje A:", q.empujeLosa("A"), "· B:", q.empujeLosa("B"));
  const dm = demandasLosa(q, "A");
  if (!dm.valido) { console.log("sin demandas", dm.diagnosticos.map((x) => x.mensaje)); continue; }
  let [tr, co, quien] = [0, 0, ""];
  for (const dir of dm.valor.direcciones) for (const e of dir.estaciones) if (e.axil) { if (e.axil.traccion > tr) [tr, quien] = [e.axil.traccion, `${e.franja} s=${e.s.toFixed(2)}`]; co = Math.max(co, e.axil.compresion); }
  console.log(`A: inclinada=${dm.valor.inclinada ?? false}, empujeEnDiafragma=${dm.valor.empujeEnDiafragma ?? false}, mayor tracción ${tr.toFixed(1)} kN/m (${quien}), mayor compresión ${co.toFixed(1)} kN/m`);
  const p = proponerLosa(dm.valor, {});
  const cc = comprobarLosa(dm.valor, p.armado);
  console.log(`A con lo propuesto: cumple=${cc.cumple}; pendientes: ${cc.pendientes.map((x) => JSON.stringify(x)).join(" | ") || "—"}`);
}
