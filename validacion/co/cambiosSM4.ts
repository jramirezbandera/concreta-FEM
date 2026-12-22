/**
 * SM-4a y SM-4b (docs/fem3d/comprobaciones.md §8.54): qué cambia en las referencias congeladas de CO3,
 * CO4, LI3 y LI5 al regenerarlas a sabiendas.
 *
 *   bun validacion/co/cambiosSM4.ts [commit de antes, por defecto HEAD]   escribe out_cambiosSM4.txt
 *
 *  - SM-4a: el punzonamiento, con lo que pasan las vigas planas, también en los pilares metidos en su ancho;
 *  - SM-4b: el cortante de la losa en la cara de una viga, sin lo que entra en un pilar enrasado con ella.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ReferenciaCO3 } from "./congelarLosas.ts";
import type { ReferenciaCO4 } from "./congelarPunzonamiento.ts";

const RAIZ = join(import.meta.dirname, "..", ".."), COMMIT = process.argv[2] ?? "HEAD";
const dos = <T,>(ruta: string): [T, T] => [JSON.parse(execFileSync("git", ["show", `${COMMIT}:${ruta}`], { cwd: RAIZ, encoding: "utf8", maxBuffer: 1 << 29 })), JSON.parse(readFileSync(join(RAIZ, ruta), "utf8"))];
const out: string[] = [];
const log = (l = "") => void out.push(l);
const f = (x: number | null | undefined) => (x === null || x === undefined ? "—" : x.toFixed(3));
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const FIX = "src/comprobaciones/__fixtures__/";

for (const [nombre, ruta] of [["CO3, las losas", "congelado-co3.json"], ["LI5, las losas inclinadas", "congelado-li5.json"]] as const) {
  const [a0, b0] = dos<Record<string, unknown>>(FIX + ruta);
  // (la de LI5 guarda cada losa en `losas`, sin resumen)
  const forma = (x: Record<string, unknown>) => ("panos" in x ? Object.fromEntries(Object.entries(x.losas as Record<string, object>).map(([m, l]) => [m, { resumen: null, losas: [{ losa: m, ...l }] }])) : x) as unknown as Record<string, ReferenciaCO3>;
  const [a, b] = [forma(a0), forma(b0)];
  log(`== ${nombre}`);
  for (const [m, r] of Object.entries(b)) {
    if (igual(a[m], r)) { log(`${m}: igual`); continue; }
    log(`${m}: resumen ${igual(a[m]!.resumen, r.resumen) ? "igual" : `${JSON.stringify(a[m]!.resumen)} → ${JSON.stringify(r.resumen)}`}`);
    for (const l of r.losas) {
      const o = a[m]!.losas.find((x) => x.losa === l.losa)!;
      if (igual(o, l)) continue;
      const n = l.filas.filter((x, i) => !igual(x, o.filas[i])).map((x) => { const y = o.filas.length === l.filas.length ? o.filas[l.filas.indexOf(x)] : undefined; return `${x.id} ${f(y?.aprovechamiento)} → ${f(x.aprovechamiento)}`; });
      log(`  ${l.losa}: cumple ${o.cumple} → ${l.cumple}; armado ${igual(o.armado, l.armado) ? "igual" : "distinto"}; filas: ${n.join(", ") || "iguales"}`);
      if (!igual(o.armado, l.armado)) for (const k of ["base", "abacos", "refuerzos", "cercos"] as const) { const [p, q] = [(o.armado as unknown as Record<string, unknown>)?.[k], (l.armado as unknown as Record<string, unknown>)?.[k]]; if (!igual(p, q)) log(`    ${k}: ${Array.isArray(p) ? p.length : JSON.stringify(p)} → ${Array.isArray(q) ? q.length : JSON.stringify(q)}`); }
    }
  }
  log();
}

const [a4, b4] = dos<Record<string, ReferenciaCO4>>(`${FIX}congelado-co4.json`);
log("== CO4, el punzonamiento");
for (const [m, r] of Object.entries(b4)) {
  if (igual(a4[m], r)) { log(`${m}: igual`); continue; }
  log(`${m}: ${JSON.stringify(a4[m]!.resumen)} → ${JSON.stringify(r.resumen)}`);
  const fila = (p: (typeof r.pilares)[number] | undefined) => f(p?.filas.find((x) => x.id.endsWith("/punz-ved-vrdc"))?.aprovechamiento);
  for (const p of r.pilares) {
    const o = a4[m]!.pilares.find((x) => x.pilar === p.pilar && x.planta === p.planta);
    if (!igual(o, p)) log(`  ${p.pilar}@${p.planta} (${p.posicion}): VEd ${o?.VEd?.toFixed(1) ?? "sin comprobar"} → ${p.VEd?.toFixed(1)}; vEd/vRd,c ${fila(o)} → ${fila(p)}; cumple ${o?.cumple ?? "—"} → ${p.cumple}${igual(o?.armadura ?? null, p.armadura) ? "" : `; armadura ${JSON.stringify(o?.armadura ?? null)} → ${JSON.stringify(p.armadura)}`}`);
  }
}
log();

// LI3: las franjas; sólo puede cambiar el cortante de las estaciones de apoyo
const [a3, b3] = dos<unknown>("src/compilador/__fixtures__/congelado-li3.json");
const rutas = new Map<string, number>();
const comparar = (p: unknown, q: unknown, r: string) => {
  if (p !== null && q !== null && typeof p === "object" && typeof q === "object") for (const k of new Set([...Object.keys(p), ...Object.keys(q)])) comparar((p as Record<string, unknown>)[k], (q as Record<string, unknown>)[k], /^\d+$/.test(k) ? r : `${r}/${k}`);
  else if (p !== q) { const k = r.split("/").at(-1)!, c = typeof p === "number" && typeof q === "number" && Math.abs(p - q) <= 1e-9 * Math.max(1, Math.abs(p)) ? "ruido" : "cambia"; rutas.set(`${r.split("/")[1]} · ${k} · ${c}`, (rutas.get(`${r.split("/")[1]} · ${k} · ${c}`) ?? 0) + 1); }
};
comparar(a3, b3, "");
log("== LI3, las franjas (números que cambian, por modelo y campo)");
for (const [k, n] of rutas) log(`${k}: ${n}`);
writeFileSync(join(import.meta.dirname, "out_cambiosSM4.txt"), out.join("\n") + "\n");
console.log(out.join("\n"));
