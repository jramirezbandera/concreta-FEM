/**
 * Fase ZT3 (docs/fem3d/comprobaciones.md §8.50): los esfuerzos de la zapata corrida a lo largo del muro en
 * el cálculo (las barras `<muro>:zapata<n>`), por tramo, en ELU, y el tirante de la base
 * (`tirantesBase`), con dos balastos y dos mallas.
 *   bun validacion/zt3/medir.ts [caso…]   (> out_medir.txt)
 */
import { readFileSync } from "node:fs";
import { modeloCalculo, type ProyectoCimentacion } from "../../src/agente/cimentacionCalculo.ts";
import { demandasCorrida } from "../../src/comprobaciones/corridas.ts";
import { conCimentacion } from "../../src/comprobaciones/enCalculo.ts";
import { iniciar, leer, resolver } from "../zt/comun.ts";
import { MODELOS_ZT2 } from "../zt/modelos.ts";

await iniciar();
const f = (x: number, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : "—").padStart(8);
const pedidos = process.argv.slice(2);
const nombres = pedidos.length ? pedidos : ["nucleo", ...Object.keys(MODELOS_ZT2)];
for (const n of nombres) {
  for (const k of [15000, 45000])
    for (const h of [0.75, 0.375]) {
      let p: ProyectoCimentacion & { opciones?: object };
      if (n === "nucleo" || n === "muestrario") {
        p = leer(n);
        p.armado = { ...p.armado, ...JSON.parse(readFileSync(`${import.meta.dirname}/../zt/${n}.armado.json`, "utf8")) };
      } else p = MODELOS_ZT2[n]!() as ProyectoCimentacion;
      const mc = modeloCalculo(p, k);
      const { q } = resolver(mc.modelo, { ...p.opciones, tamanoMalla: h });
      conCimentacion(q, mc.cimentacion);
      for (const w of mc.cimentacion!.muros.keys()) {
        const D = demandasCorrida(q, w);
        if (!D.valido) continue;
        for (const t of D.valor.tramos) {
          const m = { Mmax: 0, Mmin: 0, V: 0, T: 0, tmax: 0, tmin: 0 };
          for (const x of (D.valor.enCalculo?.largo ?? []).filter((y) => y.tramo === t.tramo))
            for (const c of x.partes()) {
              const [e, a] = [c.estatica, c.sismo ?? [0, 0, 0, 0]];
              m.V = Math.max(m.V, Math.abs(e[0]!) + a[0]!);
              m.T = Math.max(m.T, Math.abs(e[1]!) + a[1]!);
              m.Mmax = Math.max(m.Mmax, e[2]! + a[2]!);
              m.Mmin = Math.min(m.Mmin, e[2]! - a[2]!);
              m.tmax = Math.max(m.tmax, e[3]! + a[3]!);
              m.tmin = Math.min(m.tmin, e[3]! - a[3]!);
            }
          console.log(`${n.padEnd(22)} k ${k} h ${h} ${w} T${t.tramo + 1} L ${t.largo.toFixed(2)} huecos ${t.huecos.length} | My+ ${f(m.Mmax)} My- ${f(m.Mmin)} Vz ${f(m.V)} T ${f(m.T)} | tirante ${f(m.tmax)} ${f(m.tmin)}`);
        }
      }
    }
}
