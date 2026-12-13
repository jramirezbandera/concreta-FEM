/**
 * Fase MU4: lo medido de la zapata corrida en los modelos de prueba y en el muestrario.
 *
 *   bun validacion/mu/corrida.ts > validacion/mu/out_corrida.txt
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { leerProyecto } from "../../src/agente/proyecto.ts";
import type { ZapataCorrida } from "../../src/comprobaciones/armadoCorridas.ts";
import { demandasCorrida } from "../../src/comprobaciones/corridas.ts";
import { comprobarZapatas } from "../../src/comprobaciones/zapatas.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { consultasCorrida, medianera, muroSuelto, MURO_SUELTO, OBRA_CORRIDA } from "./modelosCorrida.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));
const f = (x: number, n = 2) => x.toFixed(n);

function ver(nombre: string, q: ReturnType<typeof consultasCorrida>, corridas: Record<string, ZapataCorrida> | undefined, obra = OBRA_CORRIDA, proponer = true) {
  const t0 = performance.now();
  const r = comprobarZapatas(q, undefined, obra, { proponer, filas: true, ...(corridas ? { corridas } : {}) });
  console.log(`\n== ${nombre} (${f((performance.now() - t0) / 1000, 1)} s)`);
  if (!r.valido) return console.log(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  for (const z of r.valor.corridas ?? []) {
    console.log(`  ${z.muro}: ${z.origen} · ${z.texto ?? "—"} · cumple=${z.cumple} · manda ${z.manda?.id} ${z.manda?.aprovechamiento?.toFixed(3)} · probados ${z.probados ?? "—"}`);
    for (const t of z.tramos ?? []) console.log(`    T${t.tramo}: ${f(t.largo)} m, B = ${f(t.B)} (izq ${f(t.vueloIzquierda)}, der ${f(t.vueloDerecha)}), ${t.modo}`);
    if (z.tirante) console.log(`    tirante del forjado: ${f(z.tirante.valor, 1)} kN/m (${z.tirante.comb})`);
    for (const c of z.centradoras ?? []) console.log(`    centradora a ${c.pilar}: trozo ${f(c.tributaria[0])}–${f(c.tributaria[1])}, luz ${f(c.luz)}, Vd ${f(c.Vd, 1)}, Md ${f(c.Md, 1)}, descarga ${f(c.descargaMinima, 1)}…${f(c.descargaMaxima, 1)} kN, ${c.origen}, viga ${c.viga?.b}×${c.viga?.h}, cumple=${c.cumple}`);
    for (const p of z.pendientes) console.log(`    PENDIENTE: ${p.motivo}`);
    for (const x of z.filas ?? []) console.log(`    ${x.estado.padEnd(7)} ${(x.aprovechamiento ?? NaN).toFixed(3).padStart(7)}  ${x.id}  ${x.valor ?? ""} / ${x.limite ?? ""}  [${x.comb ?? ""}]`);
  }
  for (const z of r.valor.zapatas) console.log(`  zapata ${z.pilar}: ${z.texto} cumple=${z.cumple} ${z.descargas ? `descargas ${JSON.stringify(z.descargas.map((d) => [d.de, +d.minima.toFixed(1), +d.maxima.toFixed(1)]))}` : ""}`);
  for (const d of r.diagnosticos) console.log(`  [${d.severidad}] ${d.codigo}: ${d.mensaje.slice(0, 200)}`);
}

// 1. El muro suelto: el perfil de su base frente a la solución cerrada
{
  const q = consultasCorrida(muroSuelto());
  const D = demandasCorrida(q, "M");
  if (!D.valido) throw new Error("sin demandas");
  const { q: qq, w, H, t, gamma } = MURO_SUELTO;
  console.log(`== muro suelto: por metro, N = ${qq + gamma * t * H}; con el viento, H = ${w} y M = ${w * H} (hacia la derecha)`);
  const v = D.valor.tramos[0]!.ventanas;
  for (const i of [0, Math.floor(v.length / 2), v.length - 1]) console.log(`  ventana ${f(v[i]!.desde)}–${f(v[i]!.hasta)}: G [N, M, H] = ${[0, 1, 2].map((k) => f(v[i]!.porCaso[k]!, 3)).join(", ")} · W = ${[3, 4, 5].map((k) => f(v[i]!.porCaso[k]!, 3)).join(", ")}`);
  ver("muro suelto, centrada (reparto lineal)", q, undefined);
}
// 2. La medianera: uniforme (el par, al muro), lineal y con centradoras
{
  const q = consultasCorrida(medianera());
  ver("medianera, reparto uniforme (MU-j)", q, { M: { lindero: "izquierda" } });
  ver("medianera, reparto lineal", q, { M: { lindero: "izquierda", reparto: "lineal" } });
  ver("medianera, con centradoras a P1, P2 y P3", q, { M: { lindero: "izquierda", centradoras: { P1: {}, P2: {}, P3: {} } } });
}
// 3. El muestrario
{
  const l = leerProyecto(readFileSync(join(RAIZ, "ejemplos", "muestrario", "proyecto.json"), "utf8"));
  if (!l.valido) throw new Error("muestrario");
  const q = consultasCorrida(l.proyecto.modelo, l.proyecto.opciones ?? {});
  ver("muestrario", q, undefined, { ...l.proyecto.obra, terreno: { tensionAdmisible: 200, ...l.proyecto.obra?.terreno } } as never);
}
