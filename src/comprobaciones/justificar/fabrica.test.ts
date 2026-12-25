/** JU5 (`docs/fem3d/justificacion.md` §10): cada comprobación de un muro de fábrica llega a su número y se desglosa por hipótesis. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, expect, it } from "vitest";
import { consultasDe } from "../../../validacion/ae/congelar.ts";
import { conFabrica, VARIANTES } from "../../../validacion/fa/variantes.ts";
import type { ModeloFisico, Vec2 } from "../../compilador/fisico.ts";
import { iniciarNucleo } from "../../nucleo/index.ts";
import type { ContextoFabrica } from "../fabrica/datos.ts";
import { comprobarMuros } from "../muros.ts";
import { justificarMuro } from "./index.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const vistas = new Set<string>();
function todas(m: ModeloFisico, fabrica: ContextoFabrica = {}): void {
  const q = consultasDe(m);
  const r = comprobarMuros(q, undefined, undefined, { filas: true, fabrica });
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
  const malas: string[] = [];
  for (const w of r.valor.muros.filter((x) => x.origen === "fabrica"))
    w.filas!.forEach((f, i) => {
      vistas.add(f.id.replace(/\/.*\//, "/"));
      const j = justificarMuro(q, w.muro, i, { id: f.id, aprovechamiento: f.aprovechamiento }, undefined, undefined, fabrica);
      if (!j.valido) malas.push(`${f.id}: ${j.diagnosticos[0]!.mensaje}`);
      else if (j.valor.sinDesarrollo) malas.push(`${f.id}: sin desarrollo`);
      else if (f.comb && !j.valor.solicitacion) malas.push(`${f.id}: sin desglose`);
    });
  expect(malas).toEqual([]);
}
const LADRILLO = { pieza: "perforado", fb: 10, fm: 5 };
const conSismo = (f: ModeloFisico, ab: number) => ({ ...f, acciones: { sismo: { ab, K: 1, terreno: "II", mu: 2 } } }) as unknown as ModeloFisico;

it("los edificios de prueba", () => {
  for (const v of VARIANTES) todas(v.fisico, { ...(v.obra ? { obra: v.obra } : {}), ...(v.datos ? { muros: { M: v.datos } } : {}) });
}, 240_000);
it("con entrega, bloques, vigas que apoyan y sismo", () => {
  todas(conFabrica("extremo", 0.24, LADRILLO), { obra: { control: "I", ejecucion: "A" }, muros: { M: { entrega: 180, interior: true } } });
  todas(conFabrica("interior", 0.14, { pieza: "bloque-hueco", fk: 3 }), { obra: { control: "II", ejecucion: "C" } });
  const f = conFabrica("interior", 0.24, { pieza: "macizo", fb: 10, fm: 5 });
  todas({ ...f, secciones: [...f.secciones, { id: "V", material: "HA-25", forma: "rectangular", b: 0.3, h: 0.5 }], vigas: [{ id: "V1", planta: "P3", puntos: [[0, 5], [5, 5]] as Vec2[], seccion: "V" }] } as ModeloFisico);
  todas(conSismo(conFabrica("interior", 0.115, LADRILLO), 0.16));
  todas(conSismo(conFabrica("extremo", 0.24, LADRILLO, {}, [{ desde: 4, hasta: 5, z0: 0, z1: 2.1 }]), 0.16));
  for (const id of ["compresion/cabeza", "compresion/centro", "compresion/pie", "espesor", "apoyo/tension", "apoyo/excentricidad", "sismo/alturas", "sismo/espesor", "sismo/altura", "sismo/huecos"]) expect(vistas.has(id), `${id} · ${[...vistas].join(" ")}`).toBe(true);
}, 240_000);
