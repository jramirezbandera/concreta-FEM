/**
 * Fase FA (`docs/fem3d/fabrica.md` §5.1): cuánta flexión se deja al muro de fábrica fuera de su plano.
 * Con f11 y f12 ×1e-4, la parte del viento perpendicular al muro que se lleva en cada planta, el momento
 * que le mete el forjado y el pilar que más nota la diferencia, con la flexión ×0,1, ×0,01 y ×0,001.
 *
 *   bun validacion/fa/flexion.ts > validacion/fa/out_flexion.txt
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { edificio, PLANTAS, VIENTO } from "./modelos.ts";

await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
for (const donde of ["interior", "extremo"] as const) {
  const f = edificio(donde, 0.24, 4);
  const c = compilar(f);
  if (!c.valido) throw new Error("no compila");
  const suyas = new Set(c.mapeo.muros!.M!);
  console.log(`\n== Muro ${donde} de 240 mm, viento perpendicular a él ==`);
  for (const m of [0.1, 0.01, 0.001]) {
    const modelo = { ...c.modelo, laminas: c.modelo.laminas!.map((l, i) => (suyas.has(i) ? { ...l, multiplicadores: { f11: 1e-4, f12: 1e-4, m11: m, m22: m, m12: m } } : l)) };
    const r = calcular(modelo);
    if (!r.valido) throw new Error("no calcula");
    const q = new Consultas(f, { modelo, mapeo: c.mapeo }, r.casos, {}, r.modal);
    const ma = q.machones("M");
    if (!ma.valido) throw new Error("machones");
    const partes = ma.valor.map((x) => {
      const total = PLANTAS.slice(0, PLANTAS.indexOf(x.planta as (typeof PLANTAS)[number]) + 1).reduce((s, p) => s + VIENTO[p], 0);
      const v = (e: { esfuerzos: ArrayLike<number> }) => ((100 * Math.abs(e.esfuerzos[6 * 2 + 2]!)) / total).toFixed(2);
      return `${x.planta} base ${v(x.base)} % cabeza ${v(x.cabeza)} % · M(G) cabeza ${(x.cabeza.esfuerzos[4]! / 10).toFixed(3)} kN·m/m`;
    });
    const p = q.pilar("P0-0");
    const u = Math.max(...Array.from({ length: modelo.nudos.length }, (_, n) => Math.abs(r.casos[2]!.u[6 * n]!)));
    console.log(`flexión ×${m}: ${partes.join(" | ")} · pilar P0-0, base, My(WX) ${p.valido ? p.valor[p.valor.length - 1]!.base!.esfuerzos[6 * 2 + 4]!.toFixed(3) : "?"} · ux máx ${(1000 * u).toFixed(3)} mm`);
  }
}
