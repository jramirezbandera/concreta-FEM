/**
 * Fase IN3 (`docs/fem3d/incendio.md` §9): lo que sale del incendio del acero en el edificio de las pruebas de
 * AE y en el ejemplo de acero de la app.
 *
 *   bun validacion/incendio/medir_acero.ts [R]
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ModeloFisico } from "../../src/compilador/fisico.ts";
import { comprobarBarras } from "../../src/comprobaciones/barras.ts";
import type { Resistencia } from "../../src/comprobaciones/incendio/datos.ts";
import type { ContextoIncendio } from "../../src/comprobaciones/incendio/exigencia.ts";
import type { ResultadoIncendio } from "../../src/comprobaciones/incendio/resultado.ts";
import { comprobarPilares } from "../../src/comprobaciones/pilares.ts";
import { comprobarVigas } from "../../src/comprobaciones/vigas.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { consultasDe } from "../ae/congelar.ts";
import { edificioAcero } from "../ae/modelos.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));
const R = Number(process.argv[2] ?? 60) as Resistencia;
const modelos: [string, ModeloFisico][] = [
  ["edificio de AE", edificioAcero()],
  ["acero (ejemplo de la app)", JSON.parse(readFileSync(join(RAIZ, "validacion", "ejemplos", "app", "1022.json"), "utf8")).modelo],
];
for (const [nombre, m] of modelos) {
  const q = consultasDe(m);
  const so = q.segundoOrden({ situaciones: ["ELU-PT"] });
  console.log(`\n== ${nombre}, R ${R}; γz máximo ${so.valido ? Math.max(...so.valor.maximos.map((x) => x.coeficiente ?? Infinity)).toFixed(3) : "—"}`);
  const incendio: ContextoIncendio = { obra: { resistencia: R, sectorPorPlanta: true } };
  const [p, v, b] = [comprobarPilares(q, undefined, undefined, { incendio }), comprobarVigas(q, undefined, undefined, { incendio }), comprobarBarras(q, { incendio })];
  if (!p.valido || !v.valido || !b.valido) throw new Error("sin comprobar");
  const lista: [string, string, ResultadoIncendio | undefined][] = [
    ...p.valor.pilares.flatMap((x) => x.tramos.map((t): [string, string, ResultadoIncendio | undefined] => [`${x.pilar}/${t.planta}`, t.texto ?? "", t.incendio])),
    ...v.valor.vigas.flatMap((x) => x.vanos.map((t): [string, string, ResultadoIncendio | undefined] => [`${x.viga}/${t.vano}`, t.texto ?? "", t.incendio])),
    ...b.valor.barras.map((t): [string, string, ResultadoIncendio | undefined] => [t.barra, t.texto ?? "", t.incendio]),
  ];
  // Una línea por texto distinto, con cuántas piezas lo llevan
  const vistos = new Map<string, string[]>();
  for (const [id, texto, r] of lista) if (r) { const k = `${texto}: ${r.texto}${r.acero ? ` [Am/V ${r.acero.masividad}]` : ""}`; vistos.set(k, [...(vistos.get(k) ?? []), `${id}${r.acero ? ` (${r.acero.mufi})` : ""}`]); }
  for (const [k, ids] of vistos) console.log(`${ids.length} × ${k}\n     ${ids.slice(0, 4).join(", ")}`);
}
