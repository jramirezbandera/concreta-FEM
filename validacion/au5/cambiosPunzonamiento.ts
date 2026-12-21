/**
 * Auditoría 5, R3: lo que cambia en la referencia congelada del punzonamiento (CO4), frente a la del commit dado.
 *
 *   bun validacion/au5/cambiosPunzonamiento.ts [commit]     por defecto, HEAD
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import type { ReferenciaCO4 } from "../co/congelarPunzonamiento.ts";

const FICHERO = "src/comprobaciones/__fixtures__/congelado-co4.json";
type Todas = Record<string, ReferenciaCO4>;
const antes = JSON.parse(execFileSync("git", ["show", `${process.argv[2] ?? "HEAD"}:${FICHERO}`], { maxBuffer: 1 << 28 }).toString()) as Todas;
const ahora = JSON.parse(readFileSync(FICHERO, "utf8")) as Todas;
const texto = (a: ReferenciaCO4["pilares"][number]["armadura"], n: number | null) => (a ? `Ø${a.diametro} ${a.ramas}R/${a.separacion} × ${n}` : "sin cercos");
for (const [m, b] of Object.entries(ahora)) {
  const a = antes[m]!;
  console.log(`\n## ${m}\nantes: ${JSON.stringify(a.resumen)}\nahora: ${JSON.stringify(b.resumen)}`);
  let iguales = 0;
  const otras: string[] = [];
  b.pilares.forEach((p, i) => {
    const o = a.pilares[i]!;
    const [ta, tb] = [texto(o.armadura, o.perimetros), texto(p.armadura, p.perimetros)];
    const nuevas = p.filas.filter((f) => !o.filas.some((g) => g.id === f.id));
    const desaparecen = o.filas.filter((g) => !p.filas.some((f) => f.id === g.id));
    if (ta !== tb || nuevas.length || desaparecen.length || o.cumple !== p.cumple) {
      const st = p.filas.find((f) => f.id.endsWith("/punz-st-max"));
      const stAntes = "";
      console.log(`${p.pilar}/${p.planta} ${p.posicion}: ${ta} → ${tb}${o.cumple !== p.cumple ? ` (cumple ${o.cumple} → ${p.cumple})` : ""}${st ? `; st ${st.aprovechamiento?.toFixed(3)}` : ""}${stAntes}${desaparecen.length ? `; desaparecen ${desaparecen.map((g) => g.id).join(", ")}` : ""}`);
      for (const f of p.filas) {
        const g = o.filas.find((x) => x.id === f.id);
        if (g && ta === tb && Math.abs((f.aprovechamiento ?? 0) - (g.aprovechamiento ?? 0)) > 1e-9) otras.push(`  ${p.pilar}/${p.planta} ${f.id} ${g.aprovechamiento?.toFixed(4)} → ${f.aprovechamiento?.toFixed(4)}`);
      }
    } else {
      for (const f of p.filas) {
        const g = o.filas.find((x) => x.id === f.id)!;
        if (Math.abs((f.aprovechamiento ?? 0) - (g.aprovechamiento ?? 0)) > 1e-9) otras.push(`  ${p.pilar}/${p.planta} ${f.id} ${g.aprovechamiento?.toFixed(4)} → ${f.aprovechamiento?.toFixed(4)}`);
        else iguales++;
      }
    }
  });
  console.log(`filas iguales: ${iguales}; con otro valor: ${otras.length}`);
  for (const l of otras.slice(0, 12)) console.log(l);
}
