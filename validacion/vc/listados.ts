/**
 * VC1: el reparto de los faldones frente a las cargas de los listados de las cinco cubiertas calculadas (a
 * cuatro aguas, 6 × 15 m). De cada caso de superficie, la carga por m² que da su total, repartida por
 * `repartirFaldon` en los faldones propuestos, y lo que se separa de la del listado barra a barra. Los datos no
 * están en el repositorio.
 *
 * Uso: `bun validacion/vc/listados.ts` (escribe out_listados.txt).
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { geometriaFaldon, repartirFaldon } from "../../src/compilador/faldones.ts";
import { proponerFaldones } from "../../src/editor/faldones.ts";
import { datosCubierta, fisicoCubierta } from "../md3/cubiertas.ts";

const l: string[] = [];
for (const c of ["01", "02", "03", "04", "05"]) {
  const d = datosCubierta(c);
  if (!d) continue;
  const f = fisicoCubierta(d).fisico;
  const mia = new Map<string, number>();
  let [planta, real] = [0, 0];
  const ps = proponerFaldones(f);
  for (const p of ps) {
    const g = geometriaFaldon(f, { id: "F", ...p.faldon });
    const r = g.ok ? repartirFaldon(g.valor) : g;
    if (!g.ok || !r.ok) throw new Error(c);
    planta += g.valor.area;
    real += g.valor.areaReal;
    for (const t of r.tramos) mia.set(t.pieza, (mia.get(t.pieza) ?? 0) + ((t.qa + t.qb) / 2) * (t.hasta - t.desde));
  }
  l.push(`${c}: ${ps.length} faldones, ${planta.toFixed(2)} m² en planta y ${real.toFixed(2)} reales`);
  for (const caso of f.casos) {
    const suya = new Map<string, number>();
    for (const q of f.cargas ?? []) if (q.caso === caso.id && q.tipo === "barra") suya.set(q.barra, (suya.get(q.barra) ?? 0) - ((q.q[2] + (q.qb ?? q.q)[2]) / 2) * (q.hasta! - q.desde!));
    const total = [...suya.values()].reduce((a, b) => a + b, 0);
    if (!(Math.abs(total) > 1)) continue;
    const peores = [...new Set([...suya.keys(), ...mia.keys()])].map((b) => ({ b, s: suya.get(b) ?? 0, m: ((mia.get(b) ?? 0) * total) / planta })).sort((a, b) => Math.abs(b.s - b.m) - Math.abs(a.s - a.m));
    const mal = peores.reduce((a, x) => a + Math.abs(x.s - x.m), 0) / 2 / Math.abs(total);
    l.push(`  ${caso.id}: ${total.toFixed(1)} kN = ${(total / planta).toFixed(3)} kN/m² en planta (${(total / real).toFixed(3)} reales); en otra barra, el ${(100 * mal).toFixed(1)} %; las que más: ${peores.slice(0, 4).map((x) => `${x.b} ${x.s.toFixed(2)}/${x.m.toFixed(2)}`).join(", ")}`);
  }
}
console.log(l.join("\n"));
writeFileSync(join(import.meta.dirname, "out_listados.txt"), l.join("\n") + "\n");
