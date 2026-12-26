/**
 * Auditoría 5, R4 (`docs/fem3d/auditoria-5.md` §12): lo que se propone y si cumple en las losas y los
 * muros de los ejemplos de la app (o de los proyectos dados).
 *
 *   bun validacion/au5/losasMuros.ts [raíz del repositorio] [proyecto.json …]
 *
 * Con otra raíz (un árbol de trabajo en el commit de antes) mide con su código: lo de antes. De cada
 * losa, si su planta tiene diafragma rígido, la mayor tracción de membrana de sus franjas, su armado y
 * si cumple; de cada muro, su armado y si cumple. Lo de las capas (F26) se calcula aquí, también para
 * el código de antes, que no lo miraba.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const RAIZ = process.argv[2] && !process.argv[2].endsWith(".json") ? process.argv[2] : join(import.meta.dirname, "..", "..");
const I = (p: string) => import(pathToFileURL(join(RAIZ, "src", p)).href);
const { iniciarNucleo } = await I("nucleo/index.ts");
const { compilar } = await I("compilador/compilar.ts");
const { calcular } = await I("motor/calcular.ts");
const { Consultas } = await I("compilador/consultas.ts");
const { comprobarLosas } = await I("comprobaciones/losas.ts");
const { comprobarMuros } = await I("comprobaciones/muros.ts");
const { demandasLosa } = await I("comprobaciones/demandas/losas.ts");
const { modeloCalculo } = await I("agente/cimentacionCalculo.ts");
await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));

const vale = (r: any) => {
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos).slice(0, 400));
  return r;
};
const ficheros = process.argv.slice(2).filter((a) => a.endsWith(".json"));
const proyectos = ficheros.length ? ficheros : ["1022", "edificio", "ejemplo", "muestrario", "nucleo", "vivienda", "viviendas"].map((n) => join(import.meta.dirname, "..", "..", "validacion", "ejemplos", "app", `${n}.json`));
/** El canto de las cuatro capas (F26), con el mayor Ø de cada capa: 2·r + Σ Ø + máx(Ø interior, 20). */
const canto = (r: number, ds: number[]) => 2 * r + ds.reduce((s, x) => s + x, 0) + Math.max(20, ds[1]!, ds[3]!);
for (const ruta of proyectos) {
  const p = JSON.parse(readFileSync(ruta, "utf8"));
  const datos = p.obra?.armado;
  const rec = datos?.recubrimiento ?? 30;
  const mc = modeloCalculo(p);
  if (mc.cimentacion) p.modelo = mc.modelo;
  const c = vale(compilar(p.modelo, p.opciones ?? {}));
  const m = vale(calcular(c.modelo));
  const q = new Consultas(p.modelo, c, m.casos, p.opciones ?? {}, m.modal);
  const L = vale(comprobarLosas(q, undefined, datos, { proponer: true })).valor;
  console.log(`\n## ${ruta.split(/[\\/]/).pop()}: losas ${L.resumen.cumplen}/${L.resumen.losas} cumplen`);
  for (const x of L.losas) {
    const d = demandasLosa(q, x.losa);
    const tr = d.valido ? Math.max(0, ...d.valor.direcciones.flatMap((y: any) => y.estaciones.map((e: any) => e.axil?.traccion ?? 0))) : NaN;
    const capa = (arm: string, en?: string) => Math.max(x.armado?.[en ? "abacos" : "base"]?.[arm]?.diametro ?? 0, ...(x.armado?.refuerzos ?? []).filter((r: any) => r.armadura === arm && (en === "abacos") === (r.en === "abacos") && r.barras.separacion).map((r: any) => r.barras.diametro));
    const h = 1000 * (p.modelo.losas.find((l: any) => l.id === x.losa)?.espesor ?? 0);
    const ds = ["x-inf", "y-inf", "x-sup", "y-sup"].map((a) => capa(a));
    const k = x.armado && x.tipo === "maciza" ? `${canto(rec, ds).toFixed(0)}/${h.toFixed(0)} mm` : "";
    console.log(`  ${x.losa} ${x.tipo}${d.valido && d.valor.inclinada ? " (con membrana)" : ""} tracción ${tr.toFixed(1)} kN/m · ${x.cumple ? "cumple" : "no cumple"} ${x.aprovechamiento?.toFixed(3) ?? ""} · capas ${k} · ${x.texto ?? x.pendientes?.[0]?.motivo ?? ""}`);
  }
  const M = comprobarMuros(q, undefined, datos, { proponer: true });
  if (!M.valido) continue;
  if (!M.valor.muros.length) continue;
  console.log(`  muros ${M.valor.resumen.cumplen}/${M.valor.resumen.muros} cumplen`);
  for (const x of M.valor.muros) {
    const a = x.armado;
    const cap = (dir: string, cara: string) => Math.max(a?.[dir]?.[cara]?.diametro ?? 0, ...(a?.refuerzos ?? []).filter((r: any) => r.direccion === dir && r.cara === cara).map((r: any) => r.barras.diametro));
    const k = a ? canto(rec, [cap("horizontal", "izquierda"), cap("vertical", "izquierda"), cap("horizontal", "derecha"), cap("vertical", "derecha")]) : NaN;
    console.log(`  ${x.muro} t ${(1000 * x.espesor).toFixed(0)} · ${x.cumple ? "cumple" : "no cumple"} ${x.aprovechamiento?.toFixed(3) ?? ""} · capas ${k.toFixed(0)} mm · ${x.texto ?? ""}${x.motivo ? ` · ${x.motivo}` : ""}`);
  }
}
