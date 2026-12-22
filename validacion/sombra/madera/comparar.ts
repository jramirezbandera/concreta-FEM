/**
 * Prueba en sombra: las cubiertas de madera calculadas por el usuario en CYPE 3D 2027 (GL24h, y C24 en
 * la 02; barras de 100 × 70 a 200 × 160), con el motor. Son modelos de barras: se montan tal cual del listado
 * (`leer.py`, o `leer_pdf.py` y `leer_tsv.py` si es un PDF: nudos, vínculos, barras, secciones, cargas) y se comparan los desplazamientos, las
 * reacciones y los esfuerzos de cada barra en sus tres estaciones, por hipótesis.
 *
 * El listado no dice qué extremos están articulados: se leen de los resultados (los de una pieza con
 * My = Mz = 0 en todas las hipótesis). Salvo en el 04, falta el listado de cargas: salen de las
 * diferencias de N, Vy y Vz entre estaciones (el equilibrio de cada medio tramo, sin la rigidez).
 *
 *   bun validacion/sombra/madera/comparar.ts     escribe out_madera.txt
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { calcular } from "../../../src/motor/index.ts";
import { DiagramasBarras } from "../../../src/motor/barras.ts";
import { iniciarNucleo } from "../../../src/nucleo/index.ts";
import { montar, type Datos } from "./modelo.ts";

const AQUI = import.meta.dirname;
await iniciarNucleo(readFileSync(join(AQUI, "..", "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
const out: string[] = [];
const log = (l = "") => void (out.push(l), console.log(l));
const nombres: Record<string, string> = { "01": "01 Parhilera", "02": "02 Parhilera con tirante", "03": "03 Parhilera con tirante y cuadral", "04": "04 Par y nudillo", "05": "05 Par y nudillo ochavado" };
const med = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]! : NaN);

for (const m of process.argv.slice(2).length ? process.argv.slice(2) : ["01", "02", "03", "04", "05"]) {
  const d = JSON.parse(readFileSync(join(AQUI, ".datos", `${m}.json`), "utf8")) as Datos;
  const { nid, bid, barras, casos, modelo } = montar(d);
  const r = calcular(modelo);
  log(`\n## ${nombres[m]}: ${nid.length} nudos, ${bid.length} barras, ${barras.reduce((t, b) => t + (b.liberaciones?.i ? 1 : 0) + (b.liberaciones?.j ? 1 : 0), 0)} extremos articulados`);
  if (!r.valido) { log(JSON.stringify(r.diagnosticos).slice(0, 900)); continue; }
  const D = new DiagramasBarras(modelo);
  casos.forEach((c, ic) => {
    const res = r.casos[ic]!;
    const K = ["N", "Vy", "Vz", "Mt", "My", "Mz"] as const;
    const dif: number[][] = [[], [], [], [], [], []], peor = K.map(() => ({ d: 0, t: "" })), mx = K.map(() => 0);
    bid.forEach((b, i) => {
      const e = d.esf[b]!, f = e.h[c.id]!;
      const di = D.diagrama(i, ic, res);
      const L = Math.hypot(...([0, 1, 2] as const).map((k) => d.nudos[b.split("/")[1]!]!.p[k] - d.nudos[b.split("/")[0]!]!.p[k]));
      e.x.forEach((x, k) => {
        const v = di.esfuerzosEn(Math.min(L, (x / e.x[e.x.length - 1]!) * L), k === 0 ? 1 : -1);
        K.forEach((q, j) => {
          const y = f[q][k]!;
          mx[j] = Math.max(mx[j]!, Math.abs(y));
          const w = Math.abs(v[j]! - y);
          dif[j]!.push(w);
          if (w > peor[j]!.d) peor[j] = { d: w, t: `${b} x=${x}: ${y} / ${v[j]!.toFixed(3)}` };
        });
      });
    });
    log(`${c.id}`);
    K.forEach((q, j) => { const s = [...dif[j]!].sort((a, b) => a - b); log(`  ${q}: mayor del listado ${mx[j]!.toFixed(3)}; |dif.| mediana ${med(s).toFixed(4)}, p95 ${s[Math.floor(0.95 * s.length)]!.toFixed(4)}, máxima ${peor[j]!.d.toFixed(4)} (${peor[j]!.t})`); });
    const u = res.u;
    for (const k of [0, 1, 2]) {
      const p = nid.map((n, i) => [d.desp[n]![c.id]![k] ?? 0, 1000 * u[6 * i + k]!, n] as const);
      const w = p.reduce((a, b) => (Math.abs(b[1] - b[0]) > Math.abs(a[1] - a[0]) ? b : a));
      const g = p.reduce((a, b) => (Math.abs(b[0]) > Math.abs(a[0]) ? b : a));
      log(`  u${"xyz"[k]}: el mayor, ${g[2]}: ${g[0]} / ${g[1].toFixed(3)} mm; |dif.| máxima ${Math.abs(w[1] - w[0]).toFixed(3)} (${w[2]}: ${w[0]} / ${w[1].toFixed(3)})`);
    }
    const S = [0, 1, 2].map((k) => Object.values(d.reac).reduce((t, v) => t + (v[c.id]?.[k] ?? 0), 0)), T = [0, 1, 2].map((k) => nid.reduce((t, _n, i) => t + res.reacciones[6 * i + k]!, 0));
    log(`  Suma de reacciones (kN): ${S.map((x) => x.toFixed(2)).join(", ")} / ${T.map((x) => x.toFixed(2)).join(", ")}`);
  });
}
writeFileSync(join(AQUI, "out_madera.txt"), out.join("\n").trimStart() + "\n");
