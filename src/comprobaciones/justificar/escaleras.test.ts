/** JU5 (`docs/fem3d/justificacion.md` §10): cada comprobación de una escalera (la losa, el murete y la viga del rellano) llega a su número. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { consultasDe } from "../../../validacion/ae/congelar.ts";
import type { Escalera, ModeloFisico, Vec2 } from "../../compilador/fisico.ts";
import { iniciarNucleo } from "../../nucleo/index.ts";
import { conDato } from "../../../validacion/es/sismo.ts";
import { comprobarEscaleras } from "../escaleras.ts";
import type { FabricaObra } from "../fabrica/datos.ts";
import { justificarEscalera } from "./index.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const rect = (x0: number, x1: number, y0: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const U = {
  id: "ES1", desde: "P0", hasta: "P2", forma: "U", inicio: [1, 1.5], direccion: 0, giro: "izquierda", ancho: 1, ojo: 0.1, huella: 0.28, tabicas: [9, 9],
  canto: 0.16, material: "HA", rellano: { en: "fondo", apoyo: "murete", espesor: 0.12, material: "LP" }, solado: 1, uso: 3,
  bordes: { izquierdo: { tipo: "barandilla", peso: 0.5 } }, deslizante: true,
} as Escalera;
const con = (cambio: Partial<Escalera>, en = "fondo") => ({ ...U, ...cambio, rellano: { ...U.rellano!, en } }) as Escalera;
function edificio(e: Escalera, hueco = rect(1, 4.24, 1, 3.1), mas: Record<string, unknown> = {}, pilares: [string, number, number][] = [], fk: Record<string, unknown> = { pieza: "macizo", fk: 4 }): ModeloFisico {
  const pl = ["P2", "P1"];
  return {
    plantas: [{ id: "P2", altura: null }, { id: "P1", altura: 3 }, { id: "P0", altura: 3 }],
    materiales: [{ id: "HA", tipo: "hormigon", fck: 25 }, { id: "LP", tipo: "fabrica", ...fk }],
    secciones: [{ id: "p", material: "HA", forma: "rectangular", b: 0.3, h: 0.3 }, { id: "v", material: "HA", forma: "rectangular", b: 0.3, h: 0.4 }],
    pilares: [["C1", 0, 0], ["C2", 7, 0], ["C3", 0, 6], ["C4", 7, 6], ...pilares].map(([id, x, y]) => ({ id, x, y, desde: "P0", hasta: "P2", seccion: "p" })),
    vigas: pl.flatMap((p) => ([[[0, 0], [7, 0]], [[0, 6], [7, 6]], [[0, 0], [0, 6]], [[7, 0], [7, 6]]] as Vec2[][]).map((puntos, i) => ({ id: `V${p}${i}`, planta: p, puntos, seccion: "v" }))),
    losas: pl.map((p) => ({ id: `L${p}`, planta: p, material: "HA", espesor: 0.2, contorno: rect(0, 7, 0, 6), huecos: [hueco] })),
    casos: [{ id: "PP", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
    escaleras: [e],
    ...mas,
  } as unknown as ModeloFisico;
}
const SISMO = { acciones: { sismo: { ab: 0.12, K: 1, terreno: "II", mu: 2, escaleras: true } } };
const VIGA = { en: "fondo", apoyo: "viga", pilares: ["E1", "E2"], b: 0.25, h: 0.3 };
const CASOS: [string, () => ModeloFisico, FabricaObra?][] = [
  ["en U, con murete", () => edificio(U)],
  ["en U, con el rellano entre lados", () => edificio(con({}, "lados"))],
  ["en U, con murete en el quiebro y sismo", () => edificio(con({ deslizante: false }, "arranque"), undefined, SISMO), { control: "I", ejecucion: "A" }],
  ["en U, con viga entre pilares", () => edificio({ ...U, rellano: VIGA } as unknown as Escalera, undefined, {}, [["E1", 4.24, 0.7], ["E2", 4.24, 3.4]])],
  ["en L", () => edificio(con({ forma: "L", tabicas: [10, 8], canto: 0.18, uso: 6 }), [[1, 1], [4.52, 1], [4.52, 3.96], [3.52, 3.96], [3.52, 2], [1, 2]]), { control: "II", ejecucion: "C" }],
  ["en C, con murete de bloque", () => edificio(con({ forma: "C", ojo: undefined, tabicas: [6, 6, 6], uso: 12 }), rect(1, 3.4, 1, 4.4), {}, [], { pieza: "bloque-hueco", fk: 3 })],
  ["en U, unida a los forjados, con sismo", () => conDato("murete", "medio")],
  ["en U entre lados, con más sismo", () => edificio(con({ deslizante: false, canto: 0.2 }, "lados"), undefined, SISMO)],
  ["recta, de un tramo", () => edificio({ ...U, forma: "recta", tabicas: [18], rellano: undefined, giro: undefined, huella: 0.25, canto: 0.2, bordes: {} } as unknown as Escalera, rect(1, 5.25, 1, 2))],
];
const vistas = new Set<string>();
const desglosadas = new Set<string>();
let casos = 0;
it.each(CASOS)("%s", (_, modelo, fabrica) => {
  const q = consultasDe(modelo());
  const op = { filas: true, ...(fabrica ? { fabrica } : {}) };
  const p = comprobarEscaleras(q, undefined, undefined, { ...op, proponer: true });
  if (!p.valido) throw new Error(JSON.stringify(p.diagnosticos));
  const suyo = p.valor.escaleras[0]!.armado;
  expect(suyo, JSON.stringify(p.valor.escaleras[0]!.pendientes)).toBeDefined();
  // Lo propuesto y uno que se queda corto
  for (const armado of [suyo!, { ...suyo!, inferior: { diametro: 8, separacion: 250 }, superior: { diametro: 16, separacion: 100 }, reparto: { diametro: 6, separacion: 300 } }]) {
    const r = comprobarEscaleras(q, { ES1: armado }, undefined, op);
    if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
    const malas: string[] = [];
    for (const f of r.valor.escaleras[0]!.filas!) {
      vistas.add(f.id);
      const j = justificarEscalera(q, "ES1", { id: f.id, aprovechamiento: f.aprovechamiento }, { ES1: armado }, undefined, fabrica);
      if (!j.valido) malas.push(`${f.id}: ${j.diagnosticos[0]!.mensaje}`);
      else if (j.valor.sinDesarrollo) malas.push(`${f.id}: sin desarrollo`);
      else if (j.valor.solicitacion) desglosadas.add(f.id);
      else if (/inf\/bending|shear$|compresion|inf-bending$/.test(f.id) && !f.comb?.startsWith("ELU-SIS")) malas.push(`${f.id}: sin desglose`);
    }
    expect(malas).toEqual([]);
  }
  casos++;
}, 240_000);
afterAll(() => {
  if (casos < CASOS.length) return;
  for (const id of ["losa/sismo-inferior", "losa/sismo-superior", "losa/sismo-cortante", "losa/sismo-rellano-inferior", "losa/reparto", "losa/reparto-separacion", "losa/sujeta", "losa/flecha-total", "losa/flecha-activa", "murete/compresion/cabeza", "murete/compresion/centro", "murete/compresion/pie", "murete/esbeltez", "murete/espesor", "murete/sismo/espesor", "murete/sismo/altura"]) expect(vistas.has(id), `${id} · ${[...vistas].join(" ")}`).toBe(true);
  expect([...vistas].some((x) => x.startsWith("viga/"))).toBe(true);
  for (const id of ["losa/x-inf/bending", "losa/x/shear", "losa/y-inf/bending", "murete/compresion/pie", "viga/centro/inf-bending", "viga/inicio/shear"]) expect(desglosadas.has(id), id).toBe(true);
});
