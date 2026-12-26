/**
 * Auditoría 5, R5 (`docs/fem3d/auditoria-5.md` §13): lo que se propone y si cumple en las zapatas y
 * los muros de los ejemplos de la app (o de los proyectos dados).
 *
 *   bun validacion/au5/zapatasMuros.ts [raíz del repositorio] [proyecto.json …]
 *
 * Con otra raíz (un árbol de trabajo en el commit de antes) mide con su código: lo de antes. De cada
 * zapata, lo propuesto y si cumple, con el deslizamiento, el deslizamiento con el par alrededor de la
 * vertical (F19; con su par, en la fila) y el vuelco; de las corridas y las combinadas, lo
 * propuesto; de cada muro, su armado y si cumple, con sus pendientes.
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
const { comprobarZapatas } = await I("comprobaciones/zapatas.ts");
const { comprobarMuros } = await I("comprobaciones/muros.ts");
const { modeloCalculo } = await I("agente/cimentacionCalculo.ts");
await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));

const vale = (r: any) => {
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos).slice(0, 400));
  return r;
};
const ficheros = process.argv.slice(2).filter((a) => a.endsWith(".json"));
const proyectos = ficheros.length ? ficheros : ["1022", "edificio", "ejemplo", "muestrario", "nucleo", "vivienda", "viviendas"].map((n) => join(import.meta.dirname, "..", "..", "validacion", "ejemplos", "app", `${n}.json`));
const f2 = (x: number | null | undefined) => (x === null || x === undefined ? "—" : x.toFixed(3));
for (const ruta of proyectos) {
  const p = JSON.parse(readFileSync(ruta, "utf8"));
  const mc = modeloCalculo(p);
  if (mc.cimentacion) p.modelo = mc.modelo;
  const c = vale(compilar(p.modelo, p.opciones ?? {}));
  const m = vale(calcular(c.modelo));
  const q = new Consultas(p.modelo, c, m.casos, p.opciones ?? {}, m.modal);
  const obra = p.obra;
  const Z = comprobarZapatas(q, undefined, obra, { proponer: true, filas: true, vigas: p.armado?.vigasCimentacion });
  console.log(`\n## ${ruta.split(/[\\/]/).pop()}`);
  if (Z.valido) {
    const r = Z.valor.resumen;
    console.log(`  zapatas ${r.cumplen}/${r.zapatas} cumplen · ${r.sinZapata} sin zapata · ${r.pendientes} con pendientes`);
    for (const z of Z.valor.zapatas) {
      const fs = (z.filas ?? []) as { id: string; aprovechamiento: number; valor?: string }[];
      const u = (id: string) => fs.find((f) => f.id === id)?.aprovechamiento;
      const giro = fs.find((f) => f.id === "deslizamiento-giro")?.valor;
      console.log(`  ${z.pilar}${giro ? ` (${giro})` : ""} · ${z.cumple ? "cumple" : "no cumple"} ${f2(z.aprovechamiento)} · desliz ${f2(u("sliding"))} · giro ${f2(u("deslizamiento-giro"))} · vuelco ${f2(Math.max(u("overturn-x") ?? -1, u("overturn-y") ?? -1))} · ${z.texto ?? z.motivo ?? z.pendientes?.[0]?.motivo ?? ""}`);
    }
    for (const z of Z.valor.combinadas ?? []) console.log(`  combinada ${z.id} (${z.pilares.join(", ")}) · ${z.cumple ? "cumple" : "no cumple"} ${f2(z.aprovechamiento)} · ${z.texto ?? z.pendientes?.[0]?.motivo ?? ""}`);
    for (const z of Z.valor.corridas ?? []) console.log(`  corrida ${z.muro} · ${z.cumple ? "cumple" : "no cumple"} ${f2(z.aprovechamiento)} · ${z.texto ?? z.motivo ?? z.pendientes?.[0]?.motivo ?? ""}`);
  } else console.log(`  zapatas: ${JSON.stringify(Z.diagnosticos).slice(0, 200)}`);
  const M = comprobarMuros(q, undefined, obra?.armado, { proponer: true });
  if (!M.valido || !M.valor.muros.length) continue;
  console.log(`  muros ${M.valor.resumen.cumplen}/${M.valor.resumen.muros} cumplen`);
  for (const x of M.valor.muros) console.log(`  ${x.muro} t ${(1000 * x.espesor).toFixed(0)} · ${x.cumple ? "cumple" : "no cumple"} ${f2(x.aprovechamiento)} · ${x.texto ?? ""}${x.pendientes?.length ? ` · pendientes: ${x.pendientes.map((y: any) => y.motivo).join(" | ")}` : ""}`);
}
