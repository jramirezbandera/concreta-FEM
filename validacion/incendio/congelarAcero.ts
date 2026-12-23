/**
 * Fase IN3 (`docs/fem3d/incendio.md` §9): la referencia congelada del acero en incendio, en el edificio de las
 * pruebas de AE (pilares, vigas con forjado y sin él, tirantes, diagonales y un montante).
 *
 *   bun validacion/incendio/congelarAcero.ts     escribe src/comprobaciones/__fixtures__/congelado-in3.json
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Consultas } from "../../src/compilador/consultas.ts";
import { comprobarBarras } from "../../src/comprobaciones/barras.ts";
import type { ContextoIncendio } from "../../src/comprobaciones/incendio/exigencia.ts";
import type { ResultadoIncendio } from "../../src/comprobaciones/incendio/resultado.ts";
import { comprobarPilares } from "../../src/comprobaciones/pilares.ts";
import { comprobarVigas } from "../../src/comprobaciones/vigas.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { consultasDe } from "../ae/congelar.ts";
import { edificioAcero } from "../ae/modelos.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
/** La cubierta, arriostrada cada 1,5 m: sin ello sus vigas no van por la tabla. */
const ACERO = { "CUB-X0": { lcrSup: 1.5 }, "CUB-Y1": { lcrSup: 1.5 } };
export const CASOS_IN3: Record<string, ContextoIncendio> = {
  "r60-sin-decir-los-sectores": { obra: { resistencia: 60 } },
  "r120-revestido": {
    obra: { resistencia: 120, sectorPorPlanta: true, plantas: { CUB: 30 }, proteccion: { pilares: { tipo: "yeso", clase: "F", espesor: 37.5 }, vigas: { tipo: "aislamiento", dLambda: 0.15 }, barras: { tipo: "yeso", espesor: 25 } } },
    piezas: { S1: { resistencia: 180 }, "P1-X0": { proteccion: { tipo: "ensayo", resistencia: 120 } }, D1: { proteccion: { tipo: "aislamiento", dLambda: 0.2, forma: "cajon" } } },
  },
};

export type ReferenciaIN3 = Record<string, ResultadoIncendio>;

export function referenciaIN3(q: Consultas, incendio: ContextoIncendio): ReferenciaIN3 {
  const op = { incendio, acero: ACERO };
  const [p, v, b] = [comprobarPilares(q, undefined, undefined, op), comprobarVigas(q, undefined, undefined, op), comprobarBarras(q, op)];
  if (!p.valido || !v.valido || !b.valido) throw new Error("no se puede comprobar");
  const r: ReferenciaIN3 = {};
  for (const x of p.valor.pilares) for (const t of x.tramos) if (t.incendio) r[`${x.pilar}/${t.planta}`] = t.incendio;
  for (const x of v.valor.vigas) for (const t of x.vanos) if (t.incendio) r[`${x.viga}/${t.vano}`] = t.incendio;
  for (const t of b.valor.barras) if (t.incendio) r[t.barra] = t.incendio;
  return r;
}

if (import.meta.main) {
  await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));
  const q = consultasDe(edificioAcero());
  const r = Object.fromEntries(Object.entries(CASOS_IN3).map(([k, c]) => [k, referenciaIN3(q, c)]));
  writeFileSync(join(RAIZ, "src", "comprobaciones", "__fixtures__", "congelado-in3.json"), `${JSON.stringify(r, null, 1)}\n`);
  for (const [k, x] of Object.entries(r)) for (const [id, y] of Object.entries(x)) console.log(k, id, `R ${y.exigida}`, y.estado, y.texto.slice(0, 160));
}
