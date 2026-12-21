/**
 * Torsión de los pilares (TP): compara dos salidas de `medir.ts` (base y j01) del mismo modelo.
 *
 *   bun validacion/tp/comparar.ts <base.json> <j01.json> [--todos]
 */
import { readFileSync } from "node:fs";
const [fb, fj] = process.argv.slice(2) as [string, string];
const todos = process.argv.includes("--todos");
const b = JSON.parse(readFileSync(fb, "utf8"));
const j = JSON.parse(readFileSync(fj, "utf8"));
const pct = (a: number, c: number) => (Math.abs(a) < 1e-6 ? (Math.abs(c) < 1e-6 ? "0" : "—") : `${(((c - a) / Math.abs(a)) * 100).toFixed(1)} %`);
const f2 = (x: number | null | undefined) => (x == null ? "—" : x.toFixed(2));
console.log(`periodos: ${b.periodos.slice(0, 3).map((x: number) => x.toFixed(3)).join(" ")} → ${j.periodos.slice(0, 3).map((x: number) => x.toFixed(3)).join(" ")}`);

// Esfuerzos de los tramos de pilar: el mayor cambio de cada componente, sin T
const nombres = ["N", "Vy", "Vz", "T", "My", "Mz"];
const mayor = nombres.map(() => ({ d: 0, k: "", a: 0, c: 0 }));
let tMax = { a: 0, c: 0, k: "" };
let conT = 0;
for (const [k, x] of Object.entries<any>(b.pilares)) {
  const y = j.pilares[k];
  if (!y) continue;
  x.esf.forEach((a: number, i: number) => {
    const c = y.esf[i];
    const ref = Math.max(...Object.values<any>(b.pilares).map((z) => z.esf[i])) * 0.05; // cambios en lo que cuenta: > 5 % del mayor
    if (a > ref) {
      const d = Math.abs(c - a) / a;
      if (d > mayor[i]!.d) mayor[i] = { d, k, a, c };
    }
  });
  if (x.esf[3] > tMax.a) tMax = { a: x.esf[3], c: y.esf[3], k };
  if (x.esf[3] > 1) conT++;
}
console.log(`tramos de pilar: ${Object.keys(b.pilares).length}; con |T| > 1 kN·m: ${conT}; mayor T: ${tMax.k} ${tMax.a.toFixed(1)} → ${tMax.c.toFixed(1)} kN·m`);
mayor.forEach((m, i) => console.log(`  ${nombres[i]}: mayor cambio ${(m.d * 100).toFixed(1)} % en ${m.k} (${m.a.toFixed(1)} → ${m.c.toFixed(1)})`));

// Reacciones
const rm = nombres.map(() => ({ d: 0, k: "", a: 0, c: 0 }));
for (const [k, x] of Object.entries<any>(b.reacciones)) {
  const y = j.reacciones[k];
  x.forEach((a: number, i: number) => {
    const ref = Math.max(...Object.values<any>(b.reacciones).map((z) => z[i])) * 0.05;
    if (a > ref) {
      const d = Math.abs(y[i] - a) / a;
      if (d > rm[i]!.d) rm[i] = { d, k, a, c: y[i] };
    }
  });
}
console.log("reacciones (máximo en ELU de cada componente, F y M):");
rm.forEach((m, i) => console.log(`  ${["Fx", "Fy", "Fz", "Mx", "My", "Mz"][i]}: mayor cambio ${(m.d * 100).toFixed(1)} % en ${m.k} (${m.a.toFixed(1)} → ${m.c.toFixed(1)})`));

// Vigas
const vn = ["M+", "M−", "V", "T"];
const vm = vn.map(() => ({ d: 0, k: "", a: 0, c: 0 }));
for (const [k, x] of Object.entries<any>(b.vigas)) {
  const y = j.vigas[k];
  if (!y) continue;
  x.forEach((a: number, i: number) => {
    const ref = Math.max(...Object.values<any>(b.vigas).map((z) => z[i])) * 0.05;
    if (a > ref) {
      const d = Math.abs(y[i] - a) / a;
      if (d > vm[i]!.d) vm[i] = { d, k, a, c: y[i] };
    }
  });
}
console.log(`zonas de viga: ${Object.keys(b.vigas).length}`);
vm.forEach((m, i) => console.log(`  ${vn[i]}: mayor cambio ${(m.d * 100).toFixed(1)} % en ${m.k} (${m.a.toFixed(1)} → ${m.c.toFixed(1)})`));

// Comprobación de los pilares
console.log(`pilares, lo propuesto: ${JSON.stringify(b.propuesto.resumen)} → ${JSON.stringify(j.propuesto.resumen)}`);
const torsionArmada = (t: any) => t && "torsion-cercos" in t.filas;
let armadaB = 0;
let armadaJ = 0;
let cambian = 0;
let bajaAprov = 0;
for (const [k, t] of Object.entries<any>(b.propuesto.tramos)) {
  const tj = j.propuesto.tramos[k];
  const cb = j.conArmadoBase?.tramos[k];
  if (torsionArmada(t)) armadaB++;
  if (torsionArmada(cb)) armadaJ++;
  if (t.texto !== tj?.texto) cambian++;
  if (cb && t.aprov != null && cb.aprov != null && cb.aprov < t.aprov - 1e-6) bajaAprov++;
  const tor = b.pilares[k]?.esf[3] ?? 0;
  if (todos || torsionArmada(t) || t.texto !== tj?.texto || !t.cumple) {
    const ft = Object.entries<any>(t.filas)
      .filter(([id, v]) => /torsion-(cercos|longitudinal|biela)/.test(id) && v != null)
      .map(([id, v]) => `${id.slice(8)} ${f2(v)}`)
      .join(", ");
    console.log(
      `  ${k} ${b.pilares[k]?.seccion ?? ""} T ${tor.toFixed(1)}→${(j.pilares[k]?.esf[3] ?? 0).toFixed(1)} | base: ${t.texto ?? "sin propuesta"} aprov ${f2(t.aprov)} (${t.manda ?? "—"}${ft ? `; ${ft}` : ""}) | j01 con ese armado: ${f2(cb?.aprov)} (${cb?.manda ?? "—"}) | j01 propone: ${tj?.texto ?? "sin propuesta"}`,
    );
  }
}
console.log(`tramos con la torsión armada (filas de cercos de torsión): base ${armadaB}, j01 con el mismo armado ${armadaJ}; el armado propuesto cambia en ${cambian}; con el mismo armado, el aprovechamiento baja en ${bajaAprov}`);
if (b.vigasPropuesto && j.vigasPropuesto) {
  let cv = 0;
  for (const [k, v] of Object.entries<any>(b.vigasPropuesto.vanos)) if (v.texto !== j.vigasPropuesto.vanos[k]?.texto) cv++;
  console.log(`vigas, lo propuesto: ${JSON.stringify(b.vigasPropuesto.resumen)} → ${JSON.stringify(j.vigasPropuesto.resumen)}; armado distinto en ${cv} vanos`);
}
