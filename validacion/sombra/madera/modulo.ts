/**
 * Fase MD (`docs/fem3d/madera.md` §5): las comprobaciones de madera del programa (`src/comprobaciones/madera/`)
 * en las cubiertas que traen las suyas en el listado, con los criterios del listado: sus valores
 * característicos, γM de siempre, β = 1 entre nudos y sin vuelco. Lo mismo que `comprobar.ts`, que tiene las
 * fórmulas escritas aparte, con el módulo de verdad.
 *
 * El listado aplica kh también a la tracción y el programa no (del lado seguro): aquí se le da ya puesto.
 *
 *   bun validacion/sombra/madera/modulo.ts     escribe out_modulo.txt
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DiagramasBarras } from "../../../src/motor/barras.ts";
import { calcular } from "../../../src/motor/index.ts";
import { iniciarNucleo } from "../../../src/nucleo/index.ts";
import { getGammaM, getKh, getTimberGrade, type TimberGrade } from "../../../src/comprobaciones/concreta/data/timberGrades.ts";
import { FILAS_MADERA, prepararSeccion, type FilaMadera } from "../../../src/comprobaciones/madera/seccion.ts";
import { montar, type Datos } from "./modelo.ts";

const AQUI = import.meta.dirname;
await iniciarNucleo(readFileSync(join(AQUI, "..", "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
const out: string[] = [];
const log = (l = "") => void (out.push(l), console.log(l));

/** Los valores del listado: GL24h, la tabla E.3 del DB; C24, la EN 338:2009. */
const DEL_LISTADO: Record<string, TimberGrade> = {
  GL24h: { ...getTimberGrade("GL24h")!, ft0_k: 16.5, fv_k: 2.7, E0_05: 9.4 },
  C24: { ...getTimberGrade("C24")!, ft0_k: 14, fc0_k: 21, fv_k: 4, E0_05: 7.4 },
};
/** Las columnas del listado y las filas del programa que son lo mismo (la mayor de ellas). */
const IGUALES: [string, readonly FilaMadera[]][] = [
  ["NtM", ["flexotraccion"]],
  ["NcM", ["flexocompresion", "pandeo-y", "pandeo-z"]],
  ["Vy", ["cortante-y"]],
  ["Vz", ["cortante-z"]],
  ["Mx", ["torsion"]],
  ["MV", ["cortante-torsion"]],
];

const total = { iguales: 0, sismo: 0, mayores: 0, max: 0 };
for (const n of ["01", "02", "04"]) {
  const d = JSON.parse(readFileSync(join(AQUI, ".datos", `${n}.json`), "utf8")) as Datos;
  const cype = JSON.parse(readFileSync(join(AQUI, ".datos", `${n}-comp.json`), "utf8")) as Record<string, Record<string, number>>;
  const { bid, modelo } = montar(d);
  const r = calcular(modelo);
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos).slice(0, 500));
  const D = new DiagramasBarras(modelo);
  const g0 = DEL_LISTADO[d.material === "C24" ? "C24" : "GL24h"]!;
  const gM = getGammaM(g0.type);
  const lineas = new Map<string, { n: number; max: number; donde: string }>();
  const suyo = { iguales: 0, sismo: 0, mayores: [] as string[], max: 0 };
  bid.forEach((b, i) => {
    const s = d.barras[b]!;
    const [h, a] = s.perfil.replace(/^[A-Z]+-/, "").split("x").map(Number) as [number, number];
    const L = 1000 * Math.hypot(...([0, 1, 2] as const).map((k) => d.nudos[b.split("/")[1]!]!.p[k] - d.nudos[b.split("/")[0]!]!.p[k]));
    const sec = prepararSeccion({ grado: { ...g0, ft0_k: g0.ft0_k * getKh(g0, Math.max(h, a)) }, b: a, h, Lky: L, Lkz: L, lcrSup: 0, lcrInf: 0 });
    const peor = new Map<FilaMadera, number>();
    const dg = [0, 1].map((c) => D.diagrama(i, c, r.casos[c]!));
    for (let k = 0; k <= 10; k++) {
      const [G, Q] = dg.map((x) => x.esfuerzosEn((L * k) / 1e4, k === 0 ? 1 : -1)) as unknown as [number[], number[]];
      for (const g of [0.8, 1.35])
        for (const q of [0, 1.5]) {
          const u = sec.evaluar([0, 1, 2, 3, 4, 5].map((c) => g * G[c]! + q * Q[c]!), (q ? 0.8 : 0.6) / gM);
          FILAS_MADERA.forEach((f, j) => {
            if (u[j]! > (peor.get(f) ?? 0)) peor.set(f, u[j]!);
          });
        }
    }
    const c = cype[b]!;
    // Las barras en que manda el sismo no se comparan aquí (el listado es mayor que lo persistente): `comprobar.ts` las acota
    for (const [col, filas] of IGUALES) {
      const [x, y] = [c[col] ?? 0, 100 * Math.max(0, ...filas.map((f) => peor.get(f) ?? 0))];
      if (!x) continue;
      const dif = Math.abs(x - y);
      if (dif > Math.max(0.6, 0.01 * x)) continue;
      const w = lineas.get(col) ?? { n: 0, max: 0, donde: "" };
      w.n++;
      if (dif > w.max) Object.assign(w, { max: dif, donde: `${b}: ${x} / ${y.toFixed(1)}` });
      lineas.set(col, w);
    }
    // Lo que manda en la barra: igual, mayor en el listado (manda el sismo) o mayor aquí
    const [x, y] = [c.total!, 100 * Math.max(...peor.values())];
    if (Math.abs(x - y) <= Math.max(0.6, 0.01 * x)) {
      suyo.iguales++;
      suyo.max = Math.max(suyo.max, Math.abs(x - y));
    } else if (x > y) suyo.sismo++;
    else suyo.mayores.push(`${b}: ${x} / ${y.toFixed(1)}`);
  });
  log(`${n} (${g0.id}), ${bid.length} barras. La que manda, igual en ${suyo.iguales} (máx. ${suyo.max.toFixed(2)} puntos), mayor en el listado en ${suyo.sismo} (el sismo, que aquí no va) y mayor aquí en ${suyo.mayores.length}${suyo.mayores.length ? ` (${suyo.mayores.join("; ")})` : ""}`);
  total.iguales += suyo.iguales;
  total.sismo += suyo.sismo;
  total.mayores += suyo.mayores.length;
  total.max = Math.max(total.max, suyo.max);
  for (const [col, w] of lineas) log(`  ${col.padEnd(4)} iguales en ${w.n}; máx. ${w.max.toFixed(2)} puntos (${w.donde})`);
}
log(`En total: iguales ${total.iguales} (máx. ${total.max.toFixed(2)} puntos), con el sismo ${total.sismo}, mayores aquí ${total.mayores}.`);
writeFileSync(join(AQUI, "out_modulo.txt"), `${out.join("\n")}\n`);
