/**
 * Torsión de los pilares (TP): lo que cambia con la J de los pilares de hormigón ×0,1, como la de las vigas (D4).
 *
 *   bun validacion/tp/medir.ts <proyecto.json> <base|j01> <salida.json> [armado-de-base.json]
 *
 * Calcula el modelo con los modificadores de D4 (`base`) o con además J ×0,1 en los pilares de hormigón
 * (`j01`), y guarda: los periodos, las reacciones de cada pilar (máximo en ELU de cada componente), los
 * esfuerzos de cada tramo de pilar (máximo en ELU), los de cada zona de viga, y las comprobaciones de los
 * pilares (lo propuesto y, si se da, con el armado propuesto en `base`) y de las vigas.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const R = `${import.meta.dirname.replace(/\\/g, "/")}/../../src/`;
const I = (p: string) => import(pathToFileURL(R + p).href);
const { iniciarNucleo } = await I("nucleo/index.ts");
const { compilar } = await I("compilador/compilar.ts");
const { calcular } = await I("motor/calcular.ts");
const { Consultas } = await I("compilador/consultas.ts");
const { comprobarPilares, armadoPropuesto } = await I("comprobaciones/pilares.ts");
const { comprobarVigas } = await I("comprobaciones/vigas.ts");
const { demandasPilar } = await I("comprobaciones/demandas/pilares.ts");
const { demandasViga } = await I("comprobaciones/demandas/vigas.ts");
const { modeloCalculo } = await I("agente/cimentacionCalculo.ts");
await iniciarNucleo(readFileSync(R + "nucleo/pkg/nucleo_bg.wasm"));
const ok = (r: any) => {
  if (!r.valido) throw Error(JSON.stringify(r.diagnosticos).slice(0, 600));
  return r;
};
const [ruta, variante, salida, armadoBase] = process.argv.slice(2) as [string, "base" | "j01", string, string | undefined];
const p = JSON.parse(readFileSync(ruta, "utf8"));
const datos = p.obra?.armado;
{
  const mc = modeloCalculo(p);
  if (mc.cimentacion) p.modelo = mc.modelo;
}
const opciones = { ...(p.opciones ?? {}) };
if (variante === "j01") opciones.modificadores = { pilares: { todos: { A: 2 }, hormigon: { J: 0.1 } }, vigas: { hormigon: { J: 0.1 } } };
const t0 = performance.now();
const c = ok(compilar(p.modelo, opciones));
const m = ok(calcular(c.modelo));
const q = new Consultas(p.modelo, c, m.casos, opciones, m.modal);
const elu = ok(q.combinaciones({ situaciones: ["ELU-PT", "ELU-ACC", "ELU-SIS"] })).valor;
const maxAbs = (v: Float64Array | number[]) => {
  const r = [0, 0, 0, 0, 0, 0];
  for (const cb of elu) {
    if (q.sup.esLineal(cb.factores)) {
      const x = q.combinar(v, 6, cb.factores);
      for (let k = 0; k < 6; k++) r[k] = Math.max(r[k]!, Math.abs(x[k]!));
    } else {
      const x = q.sup.partir(v, 6, cb.factores);
      for (let k = 0; k < 6; k++) r[k] = Math.max(r[k]!, Math.abs(x.estatica[k]!) + x.sismo[k]!);
    }
  }
  return r;
};
const out: any = { variante, periodos: (m.modal?.modos ?? []).slice(0, 6).map((x: any) => x.periodo), reacciones: {}, pilares: {}, vigas: {} };
for (const pil of p.modelo.pilares ?? []) {
  const r = q.reacciones(pil.id);
  if (r.valido) out.reacciones[pil.id] = maxAbs(r.valor.resultante);
  const d = demandasPilar(q, pil.id);
  if (!d.valido) continue;
  for (const t of d.valor.tramos) {
    (t.trozos ?? [t]).forEach((z: any, i: number) => {
      const e = [0, 0, 0, 0, 0, 0];
      for (const s of [z.base, z.centro, z.cabeza].filter(Boolean)) for (const dm of s.demandas) dm.esfuerzos.forEach((x: number, k: number) => (e[k] = Math.max(e[k]!, Math.abs(x))));
      for (const dm of z.interior ?? []) dm.esfuerzos.forEach((x: number, k: number) => (e[k] = Math.max(e[k]!, Math.abs(x))));
      out.pilares[`${pil.id}/${t.planta}${t.trozos ? `#${i + 1}` : ""}`] = { seccion: z.seccion.forma === "circular" ? `D${z.seccion.D}` : `${z.seccion.b}x${z.seccion.h}`, esf: e };
    });
  }
}
for (const v of p.modelo.vigas ?? []) {
  const d = demandasViga(q, v.id);
  if (!d.valido) continue;
  for (const vano of d.valor.vanos) for (const z of vano.zonas) out.vigas[`${v.id}/${vano.indice}/${z.zona}`] = [z.positivo?.valor ?? 0, z.negativo?.valor ?? 0, z.cortante?.valor ?? 0, z.torsion?.valor ?? 0];
}
const resumenTramos = (cp: any) =>
  Object.fromEntries(
    cp.pilares.flatMap((pl: any) =>
      pl.tramos.map((t: any) => [
        `${pl.pilar}/${t.planta}`,
        {
          texto: t.texto,
          cumple: t.cumple,
          aprov: t.aprovechamiento,
          manda: t.manda?.id,
          filas: Object.fromEntries((t.filas ?? []).filter((f: any) => /torsion|shear|cortante/.test(f.id)).map((f: any) => [f.id, f.aprovechamiento ?? f.valor ?? null])),
        },
      ]),
    ),
  );
const pp = ok(comprobarPilares(q, undefined, datos, { proponer: true, filas: true }));
out.propuesto = { resumen: pp.valor.resumen, tramos: resumenTramos(pp.valor) };
out.armadoPropuesto = armadoPropuesto(pp.valor, undefined);
if (armadoBase) {
  const a = JSON.parse(readFileSync(armadoBase, "utf8")).armadoPropuesto;
  const cb = ok(comprobarPilares(q, a, datos, { filas: true }));
  out.conArmadoBase = { resumen: cb.valor.resumen, tramos: resumenTramos(cb.valor) };
}
if ((p.modelo.pilares ?? []).length <= 30) {
  const pv = ok(comprobarVigas(q, undefined, datos, { proponer: true }));
  out.vigasPropuesto = { resumen: pv.valor.resumen, vanos: Object.fromEntries(pv.valor.vigas.flatMap((g: any) => g.vanos.map((x: any) => [`${g.viga}/${x.vano}`, { texto: x.texto, cumple: x.cumple, aprov: x.aprovechamiento }]))) };
}
out.segundos = (performance.now() - t0) / 1000;
writeFileSync(salida, JSON.stringify(out));
console.log(variante, ruta.split("/").pop(), "periodos", out.periodos.slice(0, 3).map((x: number) => x.toFixed(3)).join(" "), "pilares", JSON.stringify(pp.valor.resumen), `${out.segundos.toFixed(1)} s`);
