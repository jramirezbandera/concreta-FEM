/** JU5 (`docs/fem3d/justificacion.md` §10): cada comprobación de las zapatas corridas de los muros, y de la común, llega a su número. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MODELOS_CONGELADOS_MU4 } from "../../../validacion/mu/congelarCorridas.ts";
import { consultasCorrida, medianera, medianeraEnT, muroSuelto, nucleoU, OBRA_CORRIDA } from "../../../validacion/mu/modelosCorrida.ts";
import { calcularZT2, MODELOS_ZT2 } from "../../../validacion/zt/modelos.ts";
import type { ObraProyecto } from "../../agente/obra.ts";
import type { Consultas } from "../../compilador/consultas.ts";
import { iniciarNucleo } from "../../nucleo/index.ts";
import type { ZapataCorrida } from "../armadoCorridas.ts";
import type { ArmadoMuro } from "../armadoMuros.ts";
import { armadoPropuestoCorridas } from "../corridas.ts";
import { comprobarZapatas, type OpcionesZapatas } from "../zapatas.ts";
import { justificarCorrida } from "./index.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const vistas = new Set<string>();
let lotes = 0;
function todas(q: Consultas, op: OpcionesZapatas, obra: ObraProyecto = OBRA_CORRIDA): void {
  lotes++;
  const r = comprobarZapatas(q, undefined, obra, { ...op, filas: true });
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
  const malas: string[] = [];
  for (const c of r.valor.corridas ?? [])
    for (const f of c.filas ?? []) {
      vistas.add(f.id.replace(/^T\d+(-\w+)?:/, (_, x: string) => (x ? "junta:" : "")).replace(/^centradora-\w+/, "centradora"));
      const j = justificarCorrida(q, c.muro, { id: f.id, aprovechamiento: f.aprovechamiento }, undefined, obra, op);
      if (!j.valido) malas.push(`${c.muro} ${f.id} (${f.aprovechamiento}): ${j.diagnosticos[0]!.mensaje}`);
      else if (j.valor.sinDesarrollo) malas.push(`${c.muro} ${f.id}: sin desarrollo`);
    }
  expect(malas).toEqual([]);
}
/** La que propone el programa, y luego comprobada como del proyecto. */
function propuesta(q: Consultas, op: OpcionesZapatas, obra: ObraProyecto = OBRA_CORRIDA): void {
  const p = comprobarZapatas(q, undefined, obra, { ...op, proponer: true });
  if (!p.valido) throw new Error(JSON.stringify(p.diagnosticos));
  todas(q, { ...op, corridas: armadoPropuestoCorridas({ corridas: p.valor.corridas ?? [] } as unknown as Parameters<typeof armadoPropuestoCorridas>[0], op.corridas) }, obra);
}
const b = (diametro: number, separacion: number) => ({ diametro, separacion });
const inferior = { transversal: b(12, 200), longitudinal: b(12, 250) };
const ARMADO: ArmadoMuro = { vertical: { izquierda: b(16, 150), derecha: b(12, 200) }, horizontal: { izquierda: b(10, 200), derecha: b(10, 200) } };
const corrida = (x: Partial<ZapataCorrida>): ZapataCorrida => ({ vueloIzquierda: 0.6, vueloDerecha: 0.6, h: 0.5, inferior, ...x });

describe("lo que propone el programa", () => {
  for (const [nombre, m] of Object.entries(MODELOS_CONGELADOS_MU4))
    it(nombre, () => propuesta(m.q(), { ...(m.corridas ? { corridas: m.corridas } : {}), ...(m.armadoMuros ? { armadoMuros: m.armadoMuros } : {}) }, m.obra), 240_000);
});

it("flexibles, descentradas, que despegan, cortas o con poca armadura", () => {
  const q = consultasCorrida(muroSuelto());
  for (const x of [corrida({ vueloIzquierda: 0.9, vueloDerecha: 0.9, h: 0.3 }), corrida({ vueloIzquierda: 0.1, vueloDerecha: 1.6, h: 0.3 }), corrida({ vueloIzquierda: 0, vueloDerecha: 0.9, h: 0.5, tierras: { izquierda: 0.4, derecha: 1 } }), corrida({ vueloIzquierda: 0.15, vueloDerecha: 0.15, superior: b(12, 200) })]) todas(q, { corridas: { M: x } });
  const m = consultasCorrida(medianera());
  for (const x of [corrida({ vueloIzquierda: 0, vueloDerecha: 1.3, h: 0.4, lindero: "izquierda", reparto: "lineal" }), corrida({ vueloIzquierda: 0, vueloDerecha: 1.3, h: 0.4, lindero: "izquierda" })]) todas(m, { corridas: { M: x }, armadoMuros: { M: ARMADO } });
}, 240_000);
it("la junta de dos muros y la zapata común, rígida y flexible", () => {
  todas(consultasCorrida(medianeraEnT()), { corridas: { M: corrida({ vueloIzquierda: 0, vueloDerecha: 0.8, lindero: "izquierda", reparto: "lineal" }), MT: corrida({}) } });
  const q = consultasCorrida(nucleoU());
  for (const x of [{ vuelo: 0.6, h: 0.8 }, { vuelo: 1.4, h: 0.4 }]) for (const superior of [undefined, b(16, 150)]) todas(q, { corridas: { U: { comun: { vuelo: x.vuelo }, h: x.h, inferior, ...(superior ? { superior } : {}) } } });
}, 240_000);
it("con la cimentación en el cálculo", () => {
  for (const id of ["medianera", "medianera-articulada", "medianera-centradoras", "te", "pilar-en-muro"]) {
    const x = MODELOS_ZT2[id]!();
    const c = calcularZT2(x);
    todas(c.q, { corridas: x.armado.zapatasCorridas! });
    if (id === "medianera") todas(c.q, { corridas: Object.fromEntries(Object.entries(x.armado.zapatasCorridas!).map(([k, z]) => [k, { ...z, superior: b(12, 200) }])) });
  }
}, 240_000);
afterAll(() => {
  // Sólo si ha corrido el fichero entero
  if (lotes < 28) return;
  for (const id of ["presion", "vuelco", "deslizamiento", "tirante-derecha", "flexion-derecha", "cortante-derecha", "traccion-superior", "arranque-muro", "levantamiento", "solido-presion", "hueco-1-inferior", "junta:presion", "largo-inferior", "largo-superior", "largo-cortante", "comun:presion", "comun:tirante-vuelo", "comun:flexion-vuelo", "comun:interior-superior", "centradora/inicio/sup-bending", "anclaje-transversal"]) expect(vistas.has(id), `${id} · ${[...vistas].join(" ")}`).toBe(true);
});
