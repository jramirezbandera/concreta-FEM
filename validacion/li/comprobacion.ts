/**
 * Fase LI5 (LI-i, `docs/fem3d/losas-inclinadas.md` §12): lo que cambia la tracción de membrana en el
 * armado de una cubierta inclinada. La cubierta a dos aguas de §3 (2 × 2 vanos de 6 m, losa de 25 cm),
 * con y sin vigas y con varias pendientes, frente a la misma horizontal: lo propuesto, su acero y las
 * filas que mandan.
 *
 *   bun validacion/li/comprobacion.ts > validacion/li/out_comprobacion.txt
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import type { ModeloFisico } from "../../src/compilador/fisico.ts";
import { areaBarrasForjado } from "../../src/comprobaciones/armado.ts";
import { proponerLosa } from "../../src/comprobaciones/armar/losas.ts";
import { armadoLosa, comprobarLosa } from "../../src/comprobaciones/comprobar/losas.ts";
import { demandasLosa } from "../../src/comprobaciones/demandas/losas.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { cubierta, piramide } from "../../src/pruebas/cubiertas.ts";

/** La cubierta con sus acciones: el peso propio y 1,5 de cargas muertas (G) y 1 de uso (Q, en proyección). */
export function cubiertaCargada(f: ModeloFisico): ModeloFisico {
  const losas = f.losas!.map((l) => l.id);
  return {
    ...f,
    casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-G1" } }],
    cargas: [
      ...losas.map((l) => ({ tipo: "superficie" as const, id: `cm-${l}`, caso: "CM", planta: "N1", losa: l, q: [0, 0, -1.5] as [number, number, number] })),
      ...losas.map((l) => ({ tipo: "superficie" as const, id: `q-${l}`, caso: "Q", planta: "N1", losa: l, q: [0, 0, -1] as [number, number, number] })),
    ],
    acciones: { imperfeccion: { aplicar: false } },
  } as ModeloFisico;
}

/** La misma, reticular 25+5 a 80/12 con ábacos de 2 m en los pilares. */
export function cubiertaReticular(f: ModeloFisico): ModeloFisico {
  return { ...f, losas: f.losas!.map((l) => ({ ...l, espesor: 0.3, reticular: { intereje: 0.8, nervio: 0.12, capa: 0.05, abacosPilares: { lado: 2 } } })) } as ModeloFisico;
}

export function consultas(f: ModeloFisico): Consultas {
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return new Consultas(f, c, r.casos, {}, r.modal);
}

if (import.meta.main) {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
  const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : "∞");
  const casos: [string, ModeloFisico, string][] = [
    ["dos aguas, horizontal", cubierta({}), "A"],
    ["dos aguas, 10 %", cubierta({ p: 0.1 }), "A"],
    ["dos aguas, 30 %", cubierta({ p: 0.3 }), "A"],
    ["dos aguas, 60 %", cubierta({ p: 0.6 }), "A"],
    ["dos aguas con vigas, horizontal", cubierta({ vigas: true }), "A"],
    ["dos aguas con vigas, 30 %", cubierta({ p: 0.3, vigas: true }), "A"],
    ["cuatro aguas, 30 %", piramide(0.3), "F1"],
    ["dos aguas reticular, horizontal", cubiertaReticular(cubierta({})), "A"],
    ["dos aguas reticular, 30 %", cubiertaReticular(cubierta({ p: 0.3 })), "A"],
  ];
  for (const [nombre, f, losa] of casos) {
    const q = consultas(cubiertaCargada(f));
    const dr = demandasLosa(q, losa);
    if (!dr.valido) throw new Error(dr.diagnosticos.map((x) => x.mensaje).join("\n"));
    const d = dr.valor;
    const es = d.direcciones.flatMap((x) => x.estaciones);
    const tr = es.reduce((m, e) => Math.max(m, e.axil?.traccion ?? 0), 0);
    const co = es.reduce((m, e) => Math.max(m, e.axil?.compresion ?? 0), 0);
    const p = proponerLosa(d);
    console.log(`\n== ${nombre} (losa ${losa}): ${es.length} estaciones; tracción máx. ${f1(tr)} kN/m, compresión máx. ${f1(co)} kN/m`);
    if (!p.armado) {
      console.log(`  sin propuesta: ${p.motivo ?? ""}`);
      continue;
    }
    const a = p.armado;
    const c = comprobarLosa(d, armadoLosa(a));
    const base = (["x-inf", "x-sup", "y-inf", "y-sup"] as const).map((k) => `${k} ${a.base[k].n !== undefined ? `${a.base[k].n}Ø${a.base[k].diametro}` : `Ø${a.base[k].diametro}/${a.base[k].separacion}`}`).join(", ");
    const ref = (a.refuerzos ?? []).reduce((m, r) => m + areaBarrasForjado(r.barras) * (r.s[1] - r.s[0]) * (r.t[1] - r.t[0]), 0);
    console.log(`  base: ${base}`);
    console.log(`  refuerzos: ${(a.refuerzos ?? []).length} (${(ref * 7.85e-3).toFixed(0)} kg); cercos: ${(a.cercos ?? []).length}; cumple: ${c.cumple}; aprovechamiento ${c.aprovechamiento.toFixed(3)}; pendientes: ${c.pendientes.map((x) => x.motivo).join(" | ") || "—"}`);
    for (const id of ["x-inf/bending", "x-sup/bending", "y-inf/bending", "y-sup/bending", "x/shear", "y/shear", "x-sup/cracking", "y-sup/cracking"]) {
      const fs = c.filas.filter((x) => x.id === id);
      if (!fs.length) continue;
      const m = fs.reduce((u, x) => (x.aprovechamiento > u.aprovechamiento ? x : u));
      console.log(`  ${id.padEnd(15)} ${m.aprovechamiento.toFixed(3)}  ${m.franja ?? ""} s=${m.s?.toFixed(2) ?? ""} ${m.comb ?? ""}  ${m.descripcion}`);
    }
  }
}
