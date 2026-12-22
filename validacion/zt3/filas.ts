/**
 * Fase ZT3 (docs/fem3d/comprobaciones.md §8.50): las filas de la zapata a lo largo del muro en los modelos de
 * ZT2 (`validacion/zt/modelos.ts`) y en el núcleo de los ejemplos.
 *   bun validacion/zt3/filas.ts   (> out_filas.txt)
 */
import { readFileSync } from "node:fs";
import { modeloCalculo } from "../../src/agente/cimentacionCalculo.ts";
import { conCimentacion } from "../../src/comprobaciones/enCalculo.ts";
import { comprobarZapatas } from "../../src/comprobaciones/zapatas.ts";
import { iniciar, leer, resolver } from "../zt/comun.ts";
import { calcularZT2, MODELOS_ZT2 } from "../zt/modelos.ts";

await iniciar();
const ver = (n: string, cs: readonly { muro: string; cumple: boolean; filas?: { id: string; aprovechamiento: number | null; estado: string; valor?: string; limite?: string; comb?: string }[] }[]) => {
  for (const c of cs) {
    console.log(`${n} · ${c.muro}${c.cumple ? "" : " (no cumple)"}`);
    for (const f of c.filas ?? []) if (/:largo-|:hueco-/.test(f.id)) console.log(`   ${f.id.padEnd(22)} ${(f.aprovechamiento ?? Infinity).toFixed(2)} ${f.estado.padEnd(5)} ${f.valor}  ≤  ${f.limite}  ${f.comb ?? ""}`);
  }
};
for (const [n, f] of Object.entries(MODELOS_ZT2)) ver(n, calcularZT2(f()).comprobacion.corridas ?? []);
const p = leer("nucleo");
p.armado = { ...p.armado, ...JSON.parse(readFileSync(`${import.meta.dirname}/../zt/nucleo.armado.json`, "utf8")) };
const mc = modeloCalculo(p, 15000);
const { q } = resolver(mc.modelo, p.opciones);
conCimentacion(q, mc.cimentacion);
const z = comprobarZapatas(q, p.armado.zapatas, p.obra, { corridas: p.armado.zapatasCorridas, vigas: p.armado.vigasCimentacion, armadoMuros: p.armado.muros, filas: true });
if (z.valido) ver("nucleo (k = 15000)", z.valor.corridas ?? []);
