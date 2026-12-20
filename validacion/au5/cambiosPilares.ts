/**
 * Auditoría 5, R2: lo que cambia en la referencia congelada de los pilares (CO1), frente a la del commit dado.
 *
 *   bun validacion/au5/cambiosPilares.ts [commit]     por defecto, HEAD
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import type { ReferenciaCO1 } from "../co/congelar.ts";

const FICHERO = "src/comprobaciones/__fixtures__/congelado-co1.json";
type Todas = Record<string, ReferenciaCO1>;
const antes = JSON.parse(execFileSync("git", ["show", `${process.argv[2] ?? "HEAD"}:${FICHERO}`], { maxBuffer: 1 << 28 }).toString()) as Todas;
const ahora = JSON.parse(readFileSync(FICHERO, "utf8")) as Todas;
for (const [m, b] of Object.entries(ahora)) {
  const a = antes[m]!;
  console.log(`\n## ${m}\nantes: ${JSON.stringify(a.resumen)}\nahora: ${JSON.stringify(b.resumen)}`);
  const nuevas = new Map<string, { n: number; max: number }>();
  const suben: string[] = [];
  const bajan: string[] = [];
  let iguales = 0;
  b.tramos.forEach((t, i) => {
    const o = a.tramos[i]!;
    if (o.texto !== t.texto) console.log(`${t.pilar} en ${t.planta}: ${o.texto} → ${t.texto}`);
    for (const f of t.filas) {
      const g = o.filas.find((x) => x.id === f.id);
      if (!g) {
        const n = nuevas.get(f.id) ?? nuevas.set(f.id, { n: 0, max: 0 }).get(f.id)!;
        n.n++;
        n.max = Math.max(n.max, f.aprovechamiento ?? Infinity);
      } else if (o.texto === t.texto && Math.abs((f.aprovechamiento ?? 0) - (g.aprovechamiento ?? 0)) > 1e-9) (f.aprovechamiento! > g.aprovechamiento! ? suben : bajan).push(`${t.pilar}/${t.planta} ${f.id} ${g.aprovechamiento!.toFixed(4)} → ${f.aprovechamiento!.toFixed(4)}`);
      else if (o.texto === t.texto) iguales++;
    }
    for (const g of o.filas) if (!t.filas.some((x) => x.id === g.id)) console.log(`${t.pilar}/${t.planta}: desaparece ${g.id}`);
  });
  console.log(`filas nuevas: ${[...nuevas].map(([id, x]) => `${id} ×${x.n} (hasta ${x.max.toFixed(3)})`).join(", ") || "ninguna"}`);
  console.log(`con el mismo armado: ${iguales} filas iguales; suben ${suben.length}; bajan ${bajan.length}`);
  for (const l of [...suben, ...bajan].slice(0, 12)) console.log(`  ${l}`);
}
