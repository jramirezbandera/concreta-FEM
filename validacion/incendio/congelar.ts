/**
 * Fase IN2 (`docs/fem3d/incendio.md` §8): la referencia congelada del hormigón en incendio, en el muestrario
 * (losa maciza, reticular con ábacos, vigas, pilares y muros de sótano y de núcleo) con un armado fijo, el
 * mismo en todas las piezas de cada tipo: no depende de lo que proponga el programa.
 *
 *   bun validacion/incendio/congelar.ts     escribe src/comprobaciones/__fixtures__/congelado-in2.json
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ModeloFisico } from "../../src/compilador/fisico.ts";
import type { ArmadoForjado } from "../../src/comprobaciones/armado.ts";
import type { ContextoIncendio } from "../../src/comprobaciones/incendio/exigencia.ts";
import type { ResultadoIncendio } from "../../src/comprobaciones/incendio/resultado.ts";
import { comprobarLosas } from "../../src/comprobaciones/losas.ts";
import { comprobarMuros } from "../../src/comprobaciones/muros.ts";
import { comprobarPilares } from "../../src/comprobaciones/pilares.ts";
import { comprobarVigas } from "../../src/comprobaciones/vigas.ts";
import type { Consultas } from "../../src/compilador/consultas.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { consultasDe } from "../ae/congelar.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
export const muestrario = (): ModeloFisico => JSON.parse(readFileSync(join(RAIZ, "ejemplos", "muestrario", "proyecto.json"), "utf8")).modelo;

export const CASOS_IN2: Record<string, ContextoIncendio> = {
  r90: { obra: { resistencia: 90 } },
  "r180-calizos-revestido": { obra: { resistencia: 180, aridos: "calizos", proteccion: { vigas: { tipo: "guarnecido", espesor: 15 }, losas: { tipo: "guarnecido", espesor: 15 } } }, piezas: { L1: { resistencia: 120, relacionLuces: 1.4 }, M1: { proteccion: { tipo: "ensayo", resistencia: 180 } } } },
};

export type ReferenciaIN2 = Record<string, Omit<ResultadoIncendio, "texto">>;

export function referenciaIN2(q: Consultas, incendio: ContextoIncendio): ReferenciaIN2 {
  const m = q.fisico;
  const pilares = Object.fromEntries((m.pilares ?? []).map((p) => [p.id, Object.fromEntries(m.plantas.map((x) => [x.id, { ...(m.secciones.find((s) => s.id === p.seccion)!.forma === "circular" ? { anillo: { n: 8, diametro: 16 } } : { esquinas: 16, caraH: { n: 1, diametro: 16 }, caraB: { n: 1, diametro: 12 } }), cercos: { diametro: 6, separacion: 150 } }]))]));
  const vigas = Object.fromEntries((m.vigas ?? []).map((v) => [v.id, Array.from({ length: 12 }, () => ({ inferior: { n: 3, diametro: 12 }, superior: { n: 2, diametro: 12 }, superiorInicio: { n: 2, diametro: 16 }, superiorFin: { n: 2, diametro: 16 }, cercos: { diametro: 6, separacion: 150 } }))]));
  const forjados = Object.fromEntries((m.losas ?? []).map((l): [string, ArmadoForjado] => {
    const b = l.reticular ? { n: 2, diametro: 12 } : { diametro: 12, separacion: 150 };
    const parrilla = { diametro: 12, separacion: 150 };
    return [l.id, { base: { "x-inf": b, "x-sup": b, "y-inf": b, "y-sup": b }, ...(l.reticular ? { abacos: { "x-inf": parrilla, "x-sup": parrilla, "y-inf": parrilla, "y-sup": parrilla } } : {}) } as ArmadoForjado];
  }));
  const muros = Object.fromEntries((m.muros ?? []).map((w) => [w.id, { vertical: { izquierda: { diametro: 12, separacion: 200 }, derecha: { diametro: 12, separacion: 200 } }, horizontal: { izquierda: { diametro: 10, separacion: 200 }, derecha: { diametro: 10, separacion: 200 } } }]));
  const rs = { p: comprobarPilares(q, pilares, undefined, { incendio }), v: comprobarVigas(q, vigas, undefined, { incendio }), l: comprobarLosas(q, forjados, undefined, { incendio }), w: comprobarMuros(q, muros, undefined, { incendio }) };
  if (!rs.p.valido || !rs.v.valido || !rs.l.valido || !rs.w.valido) throw new Error(JSON.stringify(Object.values(rs).flatMap((r) => (r.valido ? [] : r.diagnosticos))));
  const r: ReferenciaIN2 = {};
  const poner = (id: string, x: ResultadoIncendio | undefined) => {
    if (x) {
      const { texto: _, ...resto } = x;
      r[id] = resto;
    }
  };
  for (const p of rs.p.valor.pilares) for (const t of p.tramos) poner(`${p.pilar}/${t.planta}`, t.incendio);
  for (const v of rs.v.valor.vigas) for (const t of v.vanos) poner(`${v.viga}/${t.vano}`, t.incendio);
  for (const l of rs.l.valor.losas) poner(l.losa, l.incendio);
  for (const w of rs.w.valor.muros) poner(w.muro, w.incendio);
  return r;
}

if (import.meta.main) {
  await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));
  const q = consultasDe(muestrario());
  const r = Object.fromEntries(Object.entries(CASOS_IN2).map(([k, c]) => [k, referenciaIN2(q, c)]));
  writeFileSync(join(RAIZ, "src", "comprobaciones", "__fixtures__", "congelado-in2.json"), `${JSON.stringify(r, null, 1)}\n`);
  for (const [k, x] of Object.entries(r)) console.log(k, Object.values(x).reduce<Record<string, number>>((n, y) => ({ ...n, [y.estado]: (n[y.estado] ?? 0) + 1 }), {}), JSON.stringify(x.L1), JSON.stringify(x.L2), JSON.stringify(x.M2));
}
