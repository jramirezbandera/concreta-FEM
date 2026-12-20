/**
 * CO1-b (docs/fem3d/comprobaciones.md §8.42): lo que cambia el cortante de un pilar circular al pasar del
 * cuadrado inscrito (2026-11-21) a las definiciones del CE aplicadas al círculo (2026-12-17).
 *
 *   bun validacion/co/cambiosCircular.ts > validacion/co/out_cambiosCircular.txt
 *
 * El cuadrado inscrito va escrito aquí tal como estaba en `filasCortanteCircular` (lado D/√2, d desde su
 * cara, ⌊n/4⌋ barras a tracción, σcp con el área del cuadrado si tracciona); lo de ahora, por las filas
 * `cortante` y `biela` de `comprobarTramo`. Las referencias congeladas de CO1 no tienen pilares circulares.
 */
import { calcRcShear } from "../../src/comprobaciones/concreta/lib/calculations/rcBeams.ts";
import { getConcrete, getFyd } from "../../src/comprobaciones/concreta/data/materials.ts";
import { getBarArea } from "../../src/comprobaciones/concreta/data/rebar.ts";
import { comprobarTramo, type ArmadoPilar } from "../../src/comprobaciones/comprobar/pilares.ts";
import type { DemandasTramo } from "../../src/comprobaciones/demandas/pilares.ts";

function antes(D: number, fck: number, a: ArmadoPilar, N: number) {
  const s = D / Math.SQRT2;
  const diam = a.anillo!.diametro;
  const d = s - (a.recubrimiento + a.cercos.diametro + diam / 2);
  const As = Math.floor(a.anillo!.n / 4) * getBarArea(diam);
  const Asw = a.cercos.separacion > 0 ? ((Math.PI / 4) * 2 * getBarArea(a.cercos.diametro)) / a.cercos.separacion : 0;
  const area = N > 0 ? s * s : (Math.PI * D * D) / 4;
  const c = calcRcShear({ b: s, d, fck, fcd: getConcrete(fck).fcd, fyd: getFyd(a.fyk), As, Asw, hasStirrups: Asw > 0, sigmaCp: (-N * 1000) / area });
  return { VRdc: c.VRdc, VRds: Asw > 0 ? c.VRds : 0, VRd: Math.max(c.VRdc, Math.min(c.VRds, c.VRdmax)), VRdmax: c.VRdmax };
}

function ahora(D: number, fck: number, a: ArmadoPilar, N: number) {
  const t: DemandasTramo = {
    planta: "P1",
    plantaBase: "P0",
    seccion: { id: "s", forma: "circular", D: D / 1000, material: "HA" },
    material: { id: "HA", tipo: "hormigon", fck },
    giro: 0,
    longitud: 3,
    longitudLibre: 2.7,
    base: { s: 0, demandas: [{ comb: "c", esfuerzos: [N, 0, -50, 0, 5, 0] }] },
    cabeza: { s: 2.7, demandas: [] },
  };
  const r = comprobarTramo(t, a);
  const f = (id: string) => 50 / r.filas.find((x) => x.id === id)!.aprovechamiento;
  return { VRd: f("cortante"), VRdmax: f("biela"), texto: r.filas.find((x) => x.id === "cortante")!.descripcion };
}

const pct = (x: number) => `${x >= 0 ? "+" : ""}${(x * 100).toFixed(1)} %`;
console.log("Cortante de un pilar circular: cuadrado inscrito → definiciones del CE (CO1-b, §8.42)");
console.log("fck 25, recubrimiento 30 mm; VRd = máx(VRd,c, mín(VRd,s, VRd,máx)), kN\n");
for (const [D, n, diam] of [[300, 6, 12], [400, 6, 16], [450, 8, 16], [500, 8, 20], [500, 16, 25], [600, 10, 16], [600, 12, 20], [600, 20, 25], [800, 16, 25]] as const) {
  for (const [cerco, sep] of [[6, 0], [6, 150], [8, 100]] as const) {
    for (const N of [-0.15 * (Math.PI * D * D) / 4 * 16.7 / 1000, 0, 100]) {
      const a: ArmadoPilar = { recubrimiento: 30, fyk: 500, cercos: { diametro: cerco, separacion: sep }, anillo: { n, diametro: diam } };
      const o = antes(D, 25, a, N);
      const r = ahora(D, 25, a, N);
      console.log(`Ø${D / 10} ${n}Ø${diam} ${sep > 0 ? `cØ${cerco}/${sep}` : "sin cercos"} N = ${N.toFixed(0).padStart(5)} kN: VRd ${o.VRd.toFixed(1).padStart(6)} → ${r.VRd.toFixed(1).padStart(6)} (${pct(r.VRd / o.VRd - 1)}), VRd,máx ${o.VRdmax.toFixed(0)} → ${r.VRdmax.toFixed(0)} (${pct(r.VRdmax / o.VRdmax - 1)})`);
    }
  }
}
