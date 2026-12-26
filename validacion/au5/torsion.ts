/**
 * Auditoría 5, F20: contraste de la torsión de equilibrio de las vigas (`demandas/torsionEquilibrio.ts`).
 * Se recalcula cada modelo con la rigidez a torsión de sus vigas dividida por 10: la de compatibilidad
 * baja con ella y la de equilibrio no. Uso: node validacion/au5/torsion.ts [proyecto.json …]
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const raiz = resolve(fileURLToPath(import.meta.url), "../../..");
const I = (p: string) => import(pathToFileURL(resolve(raiz, "src", p)).href);
const { iniciarNucleo } = await I("nucleo/index.ts");
await iniciarNucleo(readFileSync(resolve(raiz, "src/nucleo/pkg/nucleo_bg.wasm")));
const { compilar } = await I("compilador/compilar.ts");
const { calcular } = await I("motor/calcular.ts");
const { Consultas } = await I("compilador/consultas.ts");
const { demandasViga } = await I("comprobaciones/demandas/vigas.ts");
const { torsionRC } = await I("comprobaciones/comprobar/torsion.ts");

const ficheros = process.argv.slice(2);
if (!ficheros.length) ficheros.push(...["ejemplo", "muestrario", "vivienda", "nucleo", "viviendas"].map((x) => resolve(raiz, `validacion/ejemplos/app/${x}.json`)));
for (const ruta of ficheros) {
  const p = JSON.parse(readFileSync(ruta, "utf8"));
  const c = compilar(p.modelo, p.opciones ?? {});
  if (!c.valido) throw new Error(`${ruta}: ${JSON.stringify(c.diagnosticos).slice(0, 400)}`);
  const torsores = (modelo: typeof c.modelo): Map<string, { T: number; motivo: string; tc: number }> => {
    const m = calcular(modelo);
    if (!m.valido) throw new Error(`${ruta}: no calcula`);
    const q = new Consultas(p.modelo, { ...c, modelo }, m.casos, p.opciones ?? {}, m.modal);
    const r = new Map();
    for (const v of p.modelo.vigas ?? []) {
      const d = demandasViga(q, v.id);
      if (!d.valido || d.valor.seccion.forma !== "rectangular" || d.valor.material.tipo !== "hormigon") continue;
      const t = torsionRC({ b: 1000 * d.valor.seccion.b, h: 1000 * d.valor.seccion.h, fck: d.valor.material.fck, fyk: 500, cPrima: 45 });
      for (const x of d.valor.vanos)
        r.set(`${v.id}/${x.indice}`, { T: Math.max(...x.zonas.map((z: { torsion: { valor: number } }) => z.torsion.valor)), motivo: x.torsionEquilibrio ? "compilador" : (x.torsionAplicada ?? ""), tc: t?.TRdC ?? 0 });
    }
    return r;
  };
  const normal = torsores(c.modelo);
  const blanda = torsores({ ...c.modelo, barras: c.modelo.barras.map((b: { modificadores?: { J?: number } }, i: number) => (c.mapeo.barras[i].tipo === "viga" ? { ...b, modificadores: { ...b.modificadores, J: (b.modificadores?.J ?? 1) / 10 } } : b)) });
  const filas = [...normal].map(([id, x]) => ({ id, ...x, queda: blanda.get(id)!.T / x.T, u: x.T / x.tc })).filter((x) => x.u > 0.05);
  const noBaja = filas.filter((x) => x.queda > 0.8);
  console.log(`${ruta.split(/[\\/]/).pop()}: ${normal.size} vanos, ${filas.length} con más del 5 % de TRd,c; marcados ${filas.filter((x) => x.motivo).length}; no baja (> 0,8) en ${noBaja.length}, de ellos sin marcar ${noBaja.filter((x) => !x.motivo).length}`);
  for (const x of filas.filter((y) => y.motivo || y.queda > 0.5 || y.u > 1).sort((a, b) => b.u - a.u).slice(0, 40)) console.log(`  ${x.id}: T/TRd,c = ${x.u.toFixed(2)}, con J/10 queda ${(100 * x.queda).toFixed(0)} %, ${x.motivo || "sin marcar"}`);
}
