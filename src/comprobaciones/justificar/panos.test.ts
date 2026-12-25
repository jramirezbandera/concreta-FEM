/**
 * JU5 (`docs/fem3d/justificacion.md` §10): cada comprobación de un forjado de viguetas de hormigón, metálicas o de chapa
 * tiene su desarrollo, y llega a su número (si no, `justificarPano` da un error). Con vanos cortos y largos, vuelos,
 * con cercos y sin ellos, con puntales, y con el armado propuesto y otro que se queda corto.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { consultasDe } from "../../../validacion/ae/congelar.ts";
import type { ModeloFisico, PanoUnidireccional, Vec2 } from "../../compilador/fisico.ts";
import { iniciarNucleo } from "../../nucleo/index.ts";
import { perfilDeCatalogo } from "../../secciones/perfiles.ts";
import { comprobarViguetas, type OpcionesViguetas } from "../viguetas.ts";
import { justificarPano } from "./index.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

/** Un forjado de 6 m de ancho sobre muros, con una viga en cada borde libre. `vuelo`, m más allá del último muro. */
function modelo(vanos: readonly number[], pano: Partial<PanoUnidireccional>, q = 2, vuelo = 0): ModeloFisico {
  const ys = vanos.reduce<number[]>((a, l) => [...a, a.at(-1)! + l], [0]);
  const fin = ys.at(-1)! + vuelo;
  return {
    plantas: [{ id: "N1", altura: null }, { id: "N0", altura: 3 }],
    materiales: [{ id: "HA", tipo: "hormigon", fck: 25 }, { id: "S275", tipo: "acero" }],
    secciones: [{ id: "Z", material: "HA", forma: "rectangular", b: 0.3, h: 0.3 }, { id: "IPE160", material: "S275", forma: "I", perfil: perfilDeCatalogo("IPE", 160)!.perfil }],
    muros: ys.map((y, i) => ({ id: `M${i + 1}`, desde: "N0", hasta: "N1", puntos: [[0, y], [6, y]] as Vec2[], espesor: 0.2, material: "HA" })),
    vigas: [0, 6].map((x, i) => ({ id: `Z${i + 1}`, planta: "N1", puntos: [...ys, ...(vuelo ? [fin] : [])].map((y): Vec2 => [x, y]), seccion: "Z" })),
    panos: [{ id: "F1", planta: "N1", contorno: [[0, 0], [6, 0], [6, fin], [0, fin]], direccion: 90, intereje: 0.7, ...pano } as PanoUnidireccional],
    casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
    cargas: (["CM", "Q"] as const).map((caso) => ({ tipo: "superficie" as const, id: `q-${caso}`, caso, planta: "N1", pano: "F1", q: [0, 0, -q] as [number, number, number] })),
  } as ModeloFisico;
}

const HORMIGON: Partial<PanoUnidireccional> = { vigueta: { ancho: 0.12, bovedilla: 0.25, capa: 0.05, material: "HA" } };
const CHAPA = (canto: number): Partial<PanoUnidireccional> => ({ intereje: 1, chapa: { perfil: "MT-60", espesor: 1, canto, material: "HA" } });
const vistas = new Set<string>();

function todas(m: ModeloFisico, op: OpcionesViguetas = {}): void {
  const q = consultasDe(m);
  const r = comprobarViguetas(q, { filas: true, ...op });
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
  const p = r.valor.panos[0]!;
  expect(p.filas?.length, JSON.stringify(p.pendientes)).toBeGreaterThan(0);
  const usado = { ...op, ...(p.armado ? { armado: { F1: p.armado } } : {}), ...(p.chapa?.armado ? { chapas: { F1: p.chapa.armado } } : {}) };
  delete usado.proponer;
  const malas: string[] = [];
  for (const f of p.filas!) {
    const j = justificarPano(q, "F1", { id: f.id, aprovechamiento: f.aprovechamiento, ...(f.comb ? { comb: f.comb } : {}), ...(f.s !== undefined ? { s: f.s } : {}) }, usado);
    if (!j.valido) malas.push(`${f.id}: ${j.diagnosticos[0]!.mensaje}`);
    else if (j.valor.sinDesarrollo) malas.push(`${f.id}: sin desarrollo`);
    // Lo que sale de una combinación se desglosa, salvo el cortante que se descuenta junto al apoyo y las reglas de obra
    else if (f.comb && f.s !== undefined && !/shear|cortante|rasante|flecha/.test(f.id) && !j.valor.solicitacion) malas.push(`${f.id}: sin desglose`);
    vistas.add(f.id);
  }
  expect(malas).toEqual([]);
}

describe("las viguetas de hormigón", () => {
  it.each([[[5], 2, 0], [[4, 5.5], 3, 0], [[5.5], 2.5, 0], [[5], 2, 1.2]] as const)("vanos de %j m, con %d kN/m² y un vuelo de %d m", (vanos, q, vuelo) => todas(modelo(vanos, HORMIGON, q, vuelo), { proponer: true }), 240_000);
  it("con cercos, y con menos armadura de la que hace falta", () => {
    todas(modelo([5], HORMIGON), { armado: { F1: { inferior: { n: 2, diametro: 12 }, negativos: { n: 2, diametro: 10 }, montaje: { n: 1, diametro: 8 }, cercos: { diametro: 6, separacion: 150 } } } });
    todas(modelo([4, 5], HORMIGON, 5), { armado: { F1: { inferior: { n: 1, diametro: 10 } } } });
    todas(modelo([5], HORMIGON, 5), { armado: { F1: { inferior: { n: 3, diametro: 20 }, montaje: { n: 2, diametro: 16 } } } });
    for (const id of ["cortante/shear", "cortante/shear-max", "cortante/rho-w-min", "negativos/minimo", "inferior/cracking", "flecha-activa"]) expect(vistas.has(id), id).toBe(true);
  }, 240_000);
});

describe("las viguetas metálicas", () => {
  it.each([[true], [false]])("con capa encima: %s", (capa) => todas(modelo([4, 5], { seccion: "IPE160", continuas: true, ...(capa ? { capa: 0.05 } : { pp: 1.5 }) } as Partial<PanoUnidireccional>)), 240_000);
});

describe("la chapa colaborante", () => {
  it.each([[[2.5], 0.12, 2, false], [[2.8], 0.14, 2, false], [[2.5, 3], 0.14, 3, true]] as const)("vanos de %j m, canto %d, %d kN/m², continua: %s", (vanos, canto, q, continuas) => todas(modelo(vanos, { ...CHAPA(canto), ...(continuas ? { continuas } : {}) } as Partial<PanoUnidireccional>, q), { proponer: true }), 240_000);
  it("con lo que se le ponga, aunque no llegue", () => {
    todas(modelo([4, 4], { ...CHAPA(0.12), continuas: true } as Partial<PanoUnidireccional>, 5, 1), { chapas: { F1: { puntales: 0, malla: { diametro: 5, separacion: 200 }, negativos: { diametro: 10, separacion: 200 } } } });
    for (const id of ["obra/flexion", "obra/flecha", "flexion", "rasante", "cortante/shear", "negativos/bending", "negativos/cracking", "malla/minima", "flecha-total"]) expect(vistas.has(id), id).toBe(true);
  }, 240_000);
});
