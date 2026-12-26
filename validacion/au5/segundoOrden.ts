/**
 * Auditoría 5, R6 (`docs/fem3d/auditoria-5.md` §14): el segundo orden de los ejemplos de la app (o de
 * los proyectos dados), para ver lo que cambia F11 (lo que cae en los apoyos ya no cuenta), y los
 * avisos de F05 (ψ escritos con números).
 *
 *   bun validacion/au5/segundoOrden.ts [raíz del repositorio] [proyecto.json …]
 *
 * Con otra raíz (un árbol de trabajo en el commit de antes) mide con su código: lo de antes. De cada
 * hipótesis horizontal, su cortante V, su momento volcador M_H y lo peor de su γz con la combinación;
 * las que quedan sin carga o sin momento, y los avisos de los casos.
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
const { modeloCalculo } = await I("agente/cimentacionCalculo.ts");
await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));

const vale = (r: any) => {
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos).slice(0, 400));
  return r;
};
const ficheros = process.argv.slice(2).filter((a) => a.endsWith(".json"));
const proyectos = ficheros.length ? ficheros : ["1022", "edificio", "ejemplo", "muestrario", "nucleo", "vivienda", "viviendas"].map((n) => join(import.meta.dirname, "..", "..", "validacion", "ejemplos", "app", `${n}.json`));
for (const ruta of proyectos) {
  const p = JSON.parse(readFileSync(ruta, "utf8"));
  const mc = modeloCalculo(p);
  if (mc.cimentacion) p.modelo = mc.modelo;
  const c = vale(compilar(p.modelo, p.opciones ?? {}));
  const m = vale(calcular(c.modelo));
  const q = new Consultas(p.modelo, c, m.casos, p.opciones ?? {}, m.modal);
  console.log(`\n## ${ruta.split(/[\\/]/).pop()}`);
  for (const d of c.diagnosticos.filter((x: any) => x.codigo === "caso/psi-con-numeros")) console.log(`  aviso ${d.codigo}: ${d.ids.join(", ")}`);
  const so = q.segundoOrden();
  if (!so.valido) {
    console.log(`  segundo orden: ${JSON.stringify(so.diagnosticos).slice(0, 200)}`);
    continue;
  }
  const v = so.valor;
  for (const h of v.hipotesis) {
    const mx = v.maximos.find((x: any) => x.caso === h.caso);
    console.log(`  ${h.caso} · dir (${h.direccion.map((x: number) => x.toFixed(3)).join(", ")}) · V ${h.V.toFixed(3)} · MH ${h.MH.toFixed(3)} · z0 ${h.z0.toFixed(2)} · γz ${mx?.coeficiente?.toFixed(5) ?? "—"} (${mx?.combinacion ?? "—"})`);
  }
  if (v.sinCarga.length) console.log(`  sin carga: ${v.sinCarga.join(", ")}`);
  if (v.sinMomento?.length) console.log(`  sin momento: ${v.sinMomento.join(", ")}`);
  const codigos = so.diagnosticos.map((d: any) => d.codigo);
  if (codigos.length) console.log(`  diagnósticos: ${codigos.join(", ")}`);
}
