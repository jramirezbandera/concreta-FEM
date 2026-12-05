/**
 * Los diámetros de obra (docs/fem3d/comprobaciones.md §8.39; decisión del usuario, 2026-12-05): lo que
 * cambia en las referencias congeladas de CO2, CO3 y CO4 al regenerarlas a sabiendas, con la base y la
 * parrilla de los ábacos de las losas desde Ø10 (el Ø8 longitudinal, sólo en refuerzos) y los cercos de
 * Ø12 en las tablas de las vigas y de las losas.
 *
 *   bun validacion/co/cambiosDiametros.ts <co2-antes.json> <co3-antes.json> <co4-antes.json> > validacion/co/out_cambiosDiametros.txt
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ReferenciaCO2 } from "./congelarVigas.ts";
import type { ReferenciaCO3 } from "./congelarLosas.ts";
import type { ReferenciaCO4 } from "./congelarPunzonamiento.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const leer = <T,>(r: string) => JSON.parse(readFileSync(r, "utf8")) as Record<string, T>;
const ahora = <T,>(n: string) => leer<T>(join(RAIZ, "src", "comprobaciones", "__fixtures__", `congelado-${n}.json`));
const [co2a, co3a, co4a] = [leer<ReferenciaCO2>(process.argv[2]!), leer<ReferenciaCO3>(process.argv[3]!), leer<ReferenciaCO4>(process.argv[4]!)];
const [co2, co3, co4] = [ahora<ReferenciaCO2>("co2"), ahora<ReferenciaCO3>("co3"), ahora<ReferenciaCO4>("co4")];
const f = (x: number | null | undefined) => (x === null || x === undefined ? "—" : x.toFixed(3));
const lista = (x: unknown) => ((x as unknown[] | undefined) ?? []).map((y) => JSON.stringify(y));
const peor = (filas: { aprovechamiento: number | null }[]) => Math.max(0, ...filas.map((y) => y.aprovechamiento ?? 0));

console.log("== CO2, las vigas (cercos de Ø12 en la tabla)");
for (const [m, r] of Object.entries(co2)) {
  const a = co2a[m]!;
  const cambian = r.vanos.filter((v) => JSON.stringify(a.vanos.find((x) => x.viga === v.viga && x.vano === v.vano)) !== JSON.stringify(v));
  console.log(`${m}: ${JSON.stringify(a.resumen)} → ${JSON.stringify(r.resumen)}; vanos que cambian: ${cambian.length} de ${r.vanos.length}`);
  for (const v of cambian) {
    const o = a.vanos.find((x) => x.viga === v.viga && x.vano === v.vano)!;
    console.log(`  ${v.viga}#${v.vano}: cumple ${o.cumple} → ${v.cumple}; peor ${f(peor(o.filas))} → ${f(peor(v.filas))}${o.texto !== v.texto ? `\n    ${o.texto}\n  → ${v.texto}` : ""}`);
  }
}

console.log("\n== CO3, las losas (base y ábacos desde Ø10; cercos de Ø12 en ábacos y macizas)");
for (const [m, r] of Object.entries(co3)) {
  const a = co3a[m]!;
  console.log(`${m}: ${JSON.stringify(a.resumen)} → ${JSON.stringify(r.resumen)}`);
  for (const l of r.losas) {
    const o = a.losas.find((x) => x.losa === l.losa)!;
    const [ao, al] = [o.armado as { base?: unknown; abacos?: unknown; refuerzos?: unknown[]; cercos?: unknown[] } | null, l.armado as typeof o.armado];
    console.log(`  ${l.losa}: cumple ${o.cumple} → ${l.cumple}; la peor fila ${f(peor(o.filas))} → ${f(peor(l.filas))}`);
    if (JSON.stringify(ao?.base) !== JSON.stringify(al?.base)) console.log(`    base: ${JSON.stringify(ao?.base)}\n       → ${JSON.stringify(al?.base)}`);
    if (JSON.stringify(ao?.abacos) !== JSON.stringify(al?.abacos)) console.log(`    ábacos: ${JSON.stringify(ao?.abacos)}\n         → ${JSON.stringify(al?.abacos)}`);
    for (const que of ["refuerzos", "cercos"] as const) {
      const [x, y] = [lista(ao?.[que]), lista(al?.[que])];
      const [fuera, dentro] = [x.filter((z) => !y.includes(z)), y.filter((z) => !x.includes(z))];
      if (fuera.length || dentro.length) console.log(`    ${que}: ${x.length} → ${y.length}${fuera.map((z) => `\n      − ${z}`).join("")}${dentro.map((z) => `\n      + ${z}`).join("")}`);
    }
  }
}

console.log("\n== CO4, el punzonamiento (con la base nueva de las losas)");
for (const [m, r] of Object.entries(co4)) {
  const a = co4a[m]!;
  const cambian = r.pilares.filter((p) => JSON.stringify(a.pilares.find((x) => x.pilar === p.pilar && x.planta === p.planta)) !== JSON.stringify(p));
  console.log(`${m}: ${JSON.stringify(a.resumen)} → ${JSON.stringify(r.resumen)}; uniones que cambian: ${cambian.length}`);
  for (const p of cambian) {
    const o = a.pilares.find((x) => x.pilar === p.pilar && x.planta === p.planta)!;
    const fila = (x: typeof p, id: string) => x.filas.find((y) => y.id.endsWith(id))?.aprovechamiento ?? null;
    const arm = JSON.stringify(o.armadura) === JSON.stringify(p.armadura) ? "" : `; armadura ${JSON.stringify(o.armadura)} → ${JSON.stringify(p.armadura)}`;
    console.log(`  ${p.pilar}@${p.planta}: vEd/vRd,c ${f(fila(o, "/punz-ved-vrdc"))} → ${f(fila(p, "/punz-ved-vrdc"))}; ρl,min/ρl ${f(fila(o, "/punz-rho-min"))} → ${f(fila(p, "/punz-rho-min"))}; cumple ${o.cumple} → ${p.cumple}${arm}`);
  }
}
