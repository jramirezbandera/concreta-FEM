/**
 * Fase FA: los muros de fábrica fuera del compilador: la sensatez (FA-e), que no se les propone armado, la
 * imperfección global y las tablas del editor. Su comprobación, en `comprobaciones/fabrica/fabrica.test.ts`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { edificio } from "../../validacion/fa/modelos.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { Material, ModeloFisico } from "../compilador/fisico.ts";
import { calcularImperfeccion } from "../compilador/imperfeccion.ts";
import { armadoPropuestoMuros, comprobarMuros } from "../comprobaciones/muros.ts";
import { MATERIALES_TIPICOS } from "../editor/gestores.ts";
import { DEF_TABLAS } from "../editor/tablas.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { resumen } from "./consultas.ts";
import { sinNadaDebajo, sensatezResultados } from "./sensatezResultados.ts";

const FAB: Material = { id: "FAB", tipo: "fabrica", pieza: "perforado", fb: 10, fm: 5 };

/** El edificio de `validacion/fa/`, con un tabique de carga que arranca de la losa de P2. */
function modelo(viga: boolean): ModeloFisico {
  const e = edificio("interior", 0.24, 4);
  return {
    ...e,
    materiales: e.materiales.map((m) => (m.id === "FAB" ? FAB : m)),
    secciones: [...e.secciones, { id: "V", material: "HA-25", forma: "rectangular", b: 0.3, h: 0.5 }],
    vigas: viga ? [{ id: "V1", planta: "P2", puntos: [[0, 0], [0, 5]], seccion: "V" }] : [],
    muros: [...e.muros!, { id: "K", puntos: viga ? [[0, 1], [0, 4]] : [[2.5, 1], [2.5, 4]], desde: "P2", hasta: "P3", espesor: 0.12, material: "FAB", base: "ninguno" }],
  } as ModeloFisico;
}

function consultas(f: ModeloFisico) {
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return { c, q: new Consultas(f, c, r.casos, {}, r.modal) };
}

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

describe("un muro de fábrica que arranca de una losa (FA-e)", () => {
  it("sabe dónde no tiene nada debajo", () => {
    const f = modelo(false);
    expect(sinNadaDebajo(f, f.muros![1]!)).toEqual([[0, 3]]);
    const g = modelo(true);
    expect(sinNadaDebajo(g, g.muros![1]!)).toEqual([]);
  });

  it("se calcula y se avisa, con la carga por metro que deja; sobre una viga, no", () => {
    const sale = (viga: boolean) => {
      const { q, c } = consultas(modelo(viga));
      const res = resumen({ esquema: "concreta-fem/proyecto@1", modelo: modelo(viga) } as never, c);
      if (!res.valido) throw new Error("resumen");
      return sensatezResultados(q, res.valor).comprobaciones.find((x) => x.codigo === "sensatez/fabrica-sobre-losa")!;
    };
    const a = sale(false);
    expect(a.estado).toBe("avisos");
    expect(a.avisos[0]!.ids).toEqual(["K"]);
    // Como poco, su peso: 15 · 0,12 · 3 = 5,4 kN/m
    expect(a.avisos[0]!.detalles!.cargaPorMetro as number).toBeGreaterThan(5);
    expect(sale(true).estado).toBe("bien");
  });
});

describe("la comprobación de los muros", () => {
  it("sin combinaciones no se comprueba, y lo dice; con ellas, sale la fábrica y no se propone un armado", () => {
    const { q } = consultas(modelo(false));
    expect(comprobarMuros(q, undefined, undefined, { filas: true }).valido).toBe(false);
    const f = modelo(false);
    const acciones: Record<string, unknown> = { G: { tipo: "G" }, Q: { tipo: "Q", psi: "uso-A" }, WX: { tipo: "W", psi: "viento", familia: "W", direccion: "X" }, WY: { tipo: "W", psi: "viento", familia: "W", direccion: "Y" } };
    const c = consultas({ ...f, casos: f.casos.map((x) => ({ ...x, accion: acciones[x.id] })) } as ModeloFisico);
    for (const proponer of [false, true]) {
      const r = comprobarMuros(c.q, undefined, undefined, { proponer, filas: true });
      if (!r.valido) throw new Error("comprobar");
      expect(r.valor.muros.map((m) => [m.muro, m.origen, m.cumple])).toEqual([["M", "fabrica", true], ["K", "fabrica", false]]);
      // El tabique apoya en una losa que cede: en parte de su largo la de encima lo suelta
      expect(r.valor.muros[1]).toMatchObject({ fallan: 0, pendientes: [{ motivo: expect.stringMatching(/tira/) }] });
      expect(r.valor.resumen).toMatchObject({ muros: 2, cumplen: 1, noCumplen: 1, sinArmado: 0, fabrica: 2 });
      expect(armadoPropuestoMuros(r.valor, undefined)).toEqual({});
    }
  });
});

describe("la imperfección global", () => {
  it("no cuenta los muros de fábrica entre los elementos que resisten lo horizontal", () => {
    const f = modelo(false);
    const con = (m: ModeloFisico) => calcularImperfeccion({ ...m, casos: m.casos.map((c) => (c.id === "G" ? { ...c, accion: { tipo: "G" } } : c)) } as ModeloFisico).imperfeccion!.inclinacion;
    expect(con(f)).toBe(con({ ...f, muros: [] }));
  });
});

describe("el editor", () => {
  const t = DEF_TABLAS.materiales;
  const ctx = { modelo: modelo(false) } as never;
  it("un material de fábrica va y vuelve por la tabla, y los típicos también", () => {
    for (const m of [FAB, { id: "X", tipo: "fabrica", pieza: "macizo", fk: 2.7, peso: 17 } as Material, ...MATERIALES_TIPICOS]) {
      const r = t.objeto(t.fila(m as never, ctx), ctx, undefined as never);
      expect(r).toMatchObject({ ok: true });
      if (r.ok) expect(JSON.parse(JSON.stringify(r.objeto))).toEqual(m);
    }
  });
  it("no mezcla sus campos con los de otro material", () => {
    const fila = { ...t.fila(FAB as never, ctx), fck: "25" };
    expect(t.objeto(fila, ctx, undefined as never).ok).toBe(false);
    expect(t.objeto({ ...t.fila({ id: "HA", tipo: "hormigon", fck: 25 } as never, ctx), fk: "4" }, ctx, undefined as never).ok).toBe(false);
  });
});
