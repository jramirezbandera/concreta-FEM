/** JU5 (`docs/fem3d/justificacion.md` §10): cada comprobación de los encepados de micropilotes, de los pilares y de los muros, llega a su número. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { edificioZapatas } from "../../../validacion/co/modelosZapatas.ts";
import { MODELOS_CONGELADOS_EP4 } from "../../../validacion/ep/congelarCorridos.ts";
import { MODELOS_CONGELADOS_EP1, OBRA_EP } from "../../../validacion/ep/congelarEncepados.ts";
import { consultasCorrida } from "../../../validacion/mu/modelosCorrida.ts";
import type { ArmadoProyecto } from "../../agente/armaduraBase.ts";
import type { ObraProyecto } from "../../agente/obra.ts";
import type { Consultas } from "../../compilador/consultas.ts";
import { iniciarNucleo } from "../../nucleo/index.ts";
import type { Encepado } from "../armadoEncepados.ts";
import type { VigaCimentacion } from "../armado.ts";
import { comprobarEncepados } from "../encepados.ts";
import { armadoPropuestoMuros, comprobarMuros } from "../muros.ts";
import { justificarEncepado } from "./index.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const vistas = new Set<string>();
let lotes = 0;
/** Todas las filas de los encepados, los corridos y las vigas de un proyecto escrito. */
function todas(q: Consultas, armado: ArmadoProyecto, obra: ObraProyecto): void {
  lotes++;
  const ids = [...Object.keys(armado.encepados ?? {}), ...Object.keys(armado.encepadosCorridos ?? {})];
  const r = comprobarEncepados(q, armado, obra, { ids, filas: true });
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
  const malas: string[] = [];
  const ver = (id: string, de: string[], filas: readonly { id: string; aprovechamiento: number | null }[] | undefined, que: string) => {
    for (const f of filas ?? []) {
      vistas.add(`${que}/${f.id}`);
      const j = justificarEncepado(q, id, de, { id: f.id, aprovechamiento: f.aprovechamiento }, armado, obra);
      if (!j.valido) malas.push(`${id} ${f.id} (${f.aprovechamiento}): ${j.diagnosticos[0]!.mensaje}`);
      else if (j.valor.sinDesarrollo) malas.push(`${id} ${f.id}: sin desarrollo`);
    }
  };
  for (const e of r.valor.encepados) ver(e.pilar, [e.pilar], e.filas, "pilar");
  for (const c of r.valor.corridos ?? []) ver(c.muro, [c.muro], c.filas, "muro");
  for (const v of r.valor.vigas ?? []) ver(v.id, [v.de, v.a], v.filas, "viga");
  expect(malas).toEqual([]);
}
function propuesta(q: Consultas, armado: ArmadoProyecto, obra: ObraProyecto, todos = false): void {
  const p = comprobarEncepados(q, armado, obra, { proponer: true, filas: true, ...(todos ? { todos: true } : { ids: [...Object.keys(armado.encepados ?? {}), ...Object.keys(armado.encepadosCorridos ?? {})] }) });
  if (!p.valido) throw new Error(JSON.stringify(p.diagnosticos));
  const v = p.valor;
  todas(q, {
    ...armado,
    ...(v.micropilote ? { micropilote: v.micropilote.micropilote } : {}),
    // De un edificio, los tres primeros: los demás son iguales
    encepados: Object.fromEntries(v.encepados.filter((e) => e.origen !== "sin-encepado").slice(0, 3).map((e) => [e.pilar, e.encepado!])),
    encepadosCorridos: Object.fromEntries((v.corridos ?? []).filter((c) => c.origen !== "sin-encepado").map((c) => [c.muro, c.encepado!])),
    vigasCimentacion: Object.fromEntries((v.vigas ?? []).map((x) => [x.id, x.viga as VigaCimentacion])),
  }, obra);
}

describe("los que propone el programa, en los pilares", () => {
  for (const [nombre, f] of Object.entries(MODELOS_CONGELADOS_EP1))
    if (nombre !== "vivienda")
      it(nombre, () => {
        const m = f();
        propuesta(consultasCorrida(m.modelo, m.opciones), m.armado ?? {}, m.obra ?? OBRA_EP, !m.armado);
      }, 240_000);
});
describe("los corridos de los muros", () => {
  for (const [nombre, m] of Object.entries(MODELOS_CONGELADOS_EP4))
    it(nombre, () => {
      const f = m.modelo();
      const q = consultasCorrida(f);
      const w = comprobarMuros(q, undefined, {}, { proponer: true });
      if (!w.valido) throw new Error("muros");
      const muros = armadoPropuestoMuros(w.valor, undefined);
      propuesta(q, { ...(muros ? { muros } : {}), encepadosCorridos: Object.fromEntries(f.muros!.map((x) => [x.id, m.e])) }, OBRA_EP);
    }, 240_000);
});
it("de dos, tres, cuatro y seis, con mucha y con poca armadura", () => {
  const b = (diametro: number, separacion: number) => ({ diametro, separacion });
  const base: Encepado = { n: 4, separacion: 0.75, h: 0.7, inferior: { diametro: 16, nx: 6, ny: 5 }, superior: { diametro: 12, n: 3 }, cercos: b(10, 200), caras: b(12, 200), malla: b(12, 200) };
  for (const sismo of [false, true]) {
    const q = consultasCorrida(edificioZapatas(sismo ? { sismo: true } : {}));
    const escritos: Record<string, Encepado>[] = [
      { P1: base, P2: { ...base, n: 3 }, P3: { ...base, n: 6, separacionX: 1 }, P5: { ...base, n: 2, giro: 90 } },
      { P1: { ...base, h: 1.4 }, P2: { ...base, n: 3, separacion: 1.2, h: 0.5, inferior: { diametro: 20, nx: 1 } }, P3: { ...base, n: 6, separacion: 0.6, malla: b(10, 350) }, P5: { ...base, n: 2 } },
    ];
    for (const encepados of escritos) for (const placa of [220, 150]) todas(q, { micropilote: { tubo: { de: 114.3, e: 9 }, longitud: 12, placa }, encepados }, OBRA_EP);
  }
}, 240_000);
afterAll(() => {
  // Sólo si ha corrido el fichero entero
  if (lotes < 17) return;
  for (const id of ["pilar/micropilote-compresion", "pilar/micropilote-traccion", "pilar/horizontal", "pilar/strut-angle", "pilar/strut-capacity", "pilar/tie-steel-3p", "pilar/tie-steel-x", "pilar/tie-steel-y", "pilar/tie-steel-min-x", "pilar/top-steel", "pilar/grid-h", "pilar/anchorage", "pilar/traccion-superior", "pilar/traccion-cercos", "pilar/momento-lado", "muro/micropilote-compresion", "muro/arranque-muro", "muro/tie-steel", "muro/largo-inferior", "muro/largo-cercos", "muro/largo-biela", "muro/anclaje-largo", "viga/inicio/sup-bending"]) expect(vistas.has(id), `${id} · ${[...vistas].join(" ")}`).toBe(true);
});
