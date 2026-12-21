/**
 * Fase ZT2 (docs/fem3d/comprobaciones.md §8.49): la referencia congelada de las zapatas en el cálculo.
 *
 *   bun validacion/zt/congelar.ts     escribe src/comprobaciones/__fixtures__/congelado-zt2.json
 *
 * De cada modelo de `modelos.ts`: las ecuaciones, los avisos, lo que carga cada muro en el terreno y su
 * presión, y cada fila de sus zapatas con su aprovechamiento y su estado. No la combinación que manda.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { iniciar } from "./comun.ts";
import { calcularZT2, MODELOS_ZT2 } from "./modelos.ts";

export interface ReferenciaZT2 {
  ecuaciones: number;
  diagnosticos: string[];
  muros: Record<string, { area: number; N: number[]; maxima: number; minima: number }>;
  zapatas: { id: string; cumple: boolean; maxima: number | null; filas: [string, number | null, string][] }[];
}

const finito = (x: number | null | undefined) => (typeof x === "number" && Number.isFinite(x) ? x : null);

export function referenciaZT2(nombre: string): ReferenciaZT2 {
  const x = calcularZT2(MODELOS_ZT2[nombre]!());
  const filas = (fs: readonly { id: string; aprovechamiento: number | null; estado?: string }[] | undefined): [string, number | null, string][] => (fs ?? []).map((f) => [f.id, finito(f.aprovechamiento), f.estado ?? ""]);
  const c = x.comprobacion;
  return {
    ecuaciones: x.ecuaciones,
    diagnosticos: x.diagnosticos,
    muros: Object.fromEntries(
      (c.corridas ?? []).map((z) => {
        const t = x.q.terrenoMuro(z.muro);
        if (!t.valido) throw new Error(`${nombre}: ${z.muro} no va sobre el terreno`);
        return [z.muro, { area: t.valor.area, N: [...t.valor.N], maxima: z.terreno!.maxima, minima: z.terreno!.minima }];
      }),
    ),
    zapatas: [
      ...(c.corridas ?? []).map((z) => ({ id: z.muro, cumple: z.cumple, maxima: finito(z.terreno?.maxima), filas: filas(z.filas) })),
      ...c.zapatas.map((z) => ({ id: z.pilar, cumple: z.cumple, maxima: finito(z.terreno?.maxima), filas: filas(z.filas) })),
      ...(c.combinadas ?? []).map((z) => ({ id: z.id, cumple: z.cumple, maxima: finito(z.terreno?.maxima), filas: filas(z.filas) })),
    ],
  };
}

if (import.meta.main) {
  await iniciar();
  const salida: Record<string, ReferenciaZT2> = {};
  for (const nombre of Object.keys(MODELOS_ZT2)) {
    const r = (salida[nombre] = referenciaZT2(nombre));
    console.log(nombre.padEnd(24), String(r.ecuaciones).padStart(6), r.zapatas.map((z) => `${z.id} ${z.cumple ? "cumple" : "NO"} (${z.filas.length})`).join(", "), "·", r.diagnosticos.map((d) => d.split("/")[1]).join(" "));
  }
  writeFileSync(join(import.meta.dirname, "..", "..", "src", "comprobaciones", "__fixtures__", "congelado-zt2.json"), JSON.stringify(salida, null, 1) + "\n", "utf8");
}
