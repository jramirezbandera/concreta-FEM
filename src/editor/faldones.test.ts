/**
 * Fase VC (`docs/fem3d/viento-cubiertas.md` §4): los faldones que se proponen, la herramienta que los crea con un
 * clic, y lo que les pasa en el editor (tablas, borrar una barra, copiar, estirar, sus cargas).
 */
import { describe, expect, it } from "vitest";
import type { Proyecto } from "../agente/proyecto.ts";
import { geometriaFaldon, repartirFaldon } from "../compilador/faldones.ts";
import type { Barra, Faldon, ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { cubiertaParYNudillo } from "../pruebas/barras.ts";
import { cargaEnFaldones, cargasPieza, resumenCaso } from "./cargasPieza.ts";
import { ESTADO_INICIAL, type ContextoHerramienta } from "./dibujo/herramientas.ts";
import { indiceEnganches } from "./dibujo/enganches.ts";
import { pasoPieza } from "./dibujo/piezas.ts";
import { crearFaldones, faldonPropuestoEn, fichaFaldon, proponerFaldones } from "./faldones.ts";
import { aplicar, type Operacion } from "./operaciones.ts";
import { DEF_TABLAS, contexto } from "./tablas.ts";
import { transformar } from "./transformar.ts";

const proyecto = (modelo: ModeloFisico): Proyecto => ({ esquema: "concreta-fem/proyecto@1", modelo }) as unknown as Proyecto;
const hacer = (m: ModeloFisico, op: Operacion): ModeloFisico => {
  const r = aplicar(proyecto(m), op);
  if (!r.ok) throw new Error(JSON.stringify(r.errores));
  return r.proyecto.modelo;
};
const conFaldones = (m: ModeloFisico = cubiertaParYNudillo()) => hacer(m, crearFaldones(m, proponerFaldones(m)).operacion);

/** Una cubierta a cuatro aguas de 6 × 10 m a 45°, con pares cada metro hasta las limatesas. */
function cuatroAguas(): ModeloFisico {
  const b = (id: string, A: [number, number, number], B: [number, number, number]): Barra => ({ id, inicio: { planta: "N1", x: A[0], y: A[1], dz: A[2] }, fin: { planta: "N1", x: B[0], y: B[1], dz: B[2] }, seccion: "par" });
  const barras: Barra[] = [
    b("HI", [3, 3, 3], [3, 7, 3]),
    ...([[0, 0, 3, 3], [6, 0, 3, 3], [0, 10, 3, 7], [6, 10, 3, 7]] as const).map(([x, y, u, v], i) => b(`LT${i + 1}`, [x, y, 0], [u, v, 3])),
  ];
  for (let y = 1; y < 10; y++) {
    const h = Math.min(3, y, 10 - y);
    barras.push(b(`I${y}`, [0, y, 0], [h, y, h]), b(`D${y}`, [6, y, 0], [6 - h, y, h]));
  }
  for (let x = 1; x < 6; x++) {
    const h = Math.min(3, x, 6 - x);
    barras.push(b(`S${x}`, [x, 0, 0], [x, h, h]), b(`F${x}`, [x, 10, 0], [x, 10 - h, h]));
  }
  const f = cubiertaParYNudillo();
  return { ...f, pilares: [], vigas: [], barras, cargas: [] };
}

describe("VC1: los faldones de una cubierta", () => {
  it("dos aguas con correas: hasta los aleros, apoyados en las correas, la hilera y los durmientes", () => {
    const ps = proponerFaldones(cubiertaParYNudillo());
    expect(ps.map((p) => p.faldon)).toEqual([
      { planta: "N1", contorno: [[0, -0.5], [3, -0.5], [3, 9.5], [0, 9.5]], apoya: ["CO10", "CO24", "D1", "D2", "D3", "HI"] },
      { planta: "N1", contorno: [[3, -0.5], [6, -0.5], [6, 9.5], [3, 9.5]], apoya: ["CO36", "CO50", "D4", "D5", "D6", "HI"] },
    ]);
    expect(ps.map((p) => p.problema)).toEqual([undefined, undefined]);
  });

  it("sin correas, o con ellas más separadas que los pares, el tablero va de par a par", () => {
    const f = cubiertaParYNudillo();
    expect(proponerFaldones({ ...f, barras: f.barras!.filter((b) => !b.id.startsWith("CO")) })[0]!.faldon.apoya).toEqual(["PI1", "PI2", "PI3", "PI4"]);
  });

  it("cuatro aguas: cuatro faldones que cubren la planta, con sus limatesas", () => {
    const m = cuatroAguas();
    const ps = proponerFaldones(m);
    expect(ps.map((p) => p.pares.length).sort()).toEqual([5, 5, 9, 9]);
    expect(ps.every((p) => p.problema === undefined)).toBe(true);
    const areas = ps.map((p) => {
      const g = geometriaFaldon(m, { id: "F", ...p.faldon });
      if (!g.ok) throw new Error(g.problema.mensaje);
      const r = repartirFaldon(g.valor);
      if (!r.ok) throw new Error(r.problema.mensaje);
      expect(r.tramos.reduce((s, t) => s + ((t.qa + t.qb) / 2) * (t.hasta - t.desde), 0)).toBeCloseTo(g.valor.area, 9);
      expect(p.faldon.apoya.filter((x) => x.startsWith("LT"))).toHaveLength(2);
      expect(g.valor.pendiente).toBeCloseTo(45, 6);
      return g.valor.area;
    });
    expect(areas.sort((a, b) => a - b)).toEqual([9, 9, 21, 21].map((x) => expect.closeTo(x, 9)));
  });

  it("ni un nudillo, ni las diagonales de un faldón o de una fachada, ni dos pares sueltos hacen uno", () => {
    const f = cubiertaParYNudillo();
    expect(proponerFaldones({ ...f, barras: f.barras!.filter((b) => /^(NU|TI|AR|CO|HI)/.test(b.id)) })).toEqual([]);
    expect(proponerFaldones({ ...f, vigas: [], barras: f.barras!.filter((b) => /^PI[12]/.test(b.id)) })).toEqual([]);
    const d = (id: string, y: number): Barra => ({ id, inicio: { planta: "C", x: 0, y }, fin: { planta: "N1", x: 6, y }, seccion: "par" });
    const v = (id: string, y: number) => ({ id, planta: "N1", puntos: [[0, y], [6, y]] as [Vec2, Vec2], seccion: "durmiente" });
    const u = { id: "U", planta: "N1", puntos: [[0, 0], [0, 9]] as [Vec2, Vec2], seccion: "durmiente" };
    expect(proponerFaldones({ ...f, vigas: [v("V1", 0), v("V2", 9), u], barras: [d("X1", 0), d("X2", 9)] })).toEqual([]);
  });

  it("lo que ya está no se vuelve a proponer", () => {
    expect(proponerFaldones(conFaldones())).toEqual([]);
  });

  it("un clic crea el de debajo, y otro en el mismo sitio dice que ya está", () => {
    const f = cubiertaParYNudillo();
    const ctx = (modelo: ModeloFisico) => ({ modelo, planta: "N1", plantillas: {}, indice: indiceEnganches(modelo, "N1") }) as unknown as ContextoHerramienta;
    const clic = (m: ModeloFisico, p: Vec2) => pasoPieza("faldon", ESTADO_INICIAL, { tipo: "punto", p, cursor: p } as never, ctx(m));
    const r = clic(f, [5, 4]);
    expect(r.hecho).toEqual({ operacion: { op: "crear", coleccion: "faldones", objeto: { id: "FA1", ...faldonPropuestoEn(f, [5, 4])!.faldon } }, etiqueta: "Faldón FA1" });
    expect(clic(hacer(f, r.hecho!.operacion), [5, 4]).error).toContain("ya está el faldón FA1");
    expect(clic(f, [20, 4]).error).toContain("Aquí no hay un faldón");
  });
});

describe("VC1: un faldón en el editor", () => {
  it("su fila en la tabla es el objeto, ida y vuelta", () => {
    const m = conFaldones();
    const f = m.faldones![0]!;
    const fila = DEF_TABLAS.faldones.fila(f as never, contexto(m));
    expect(fila).toMatchObject({ contorno: "0 -0,5; 3 -0,5; 3 9,5; 0 9,5", apoya: "CO10, CO24, D1, D2, D3, HI" });
    const r = DEF_TABLAS.faldones.objeto(fila, contexto(m));
    expect(r.ok && r.objeto).toEqual(f);
    expect(DEF_TABLAS.faldones.titulo).toBe("Faldones");
  });

  it("renombrar una barra o una viga cambia dónde apoya; borrarla la quita", () => {
    const m = conFaldones();
    const cambiar = (c: "barras" | "vigas", id: string, nuevo: string) => hacer(m, { op: "cambiar", coleccion: c, id, objeto: { ...(m[c] as readonly { id: string }[]).find((x) => x.id === id)!, id: nuevo } as never });
    expect(cambiar("barras", "CO10", "C1").faldones![0]!.apoya[0]).toBe("C1");
    expect(cambiar("vigas", "D1", "DUR").faldones![0]!.apoya[2]).toBe("DUR");
    const b = hacer(m, { op: "borrar", ids: ["CO10"], dependientes: "borrar" });
    expect(b.faldones!.map((f) => f.apoya)).toEqual([["CO24", "D1", "D2", "D3", "HI"], m.faldones![1]!.apoya]);
  });

  it("copiado con sus barras, apoya en las copias y lleva sus cargas; sin ellas, no se copia", () => {
    const f = cubiertaParYNudillo();
    const m0 = conFaldones();
    const m: ModeloFisico = { ...m0, cargas: [{ tipo: "superficie", id: "T", caso: "CM", planta: "N1", faldon: "FA1", q: [0, 0, -0.6] }] };
    const todo = [...f.pilares!, ...f.vigas!, ...f.barras!, ...m.faldones!].map((x) => x.id);
    const r = transformar(m, todo, { tipo: "mover", de: [0, 0], a: [20, 0] }, { copiar: true });
    if (!r.ok) throw new Error(r.mensaje);
    const n = hacer(m, r.operacion);
    expect(n.faldones).toHaveLength(4);
    const c = n.faldones![2]!;
    expect(c.contorno[0]).toEqual([20, -0.5]);
    for (const id of c.apoya) expect(m0.barras!.some((x) => x.id === id) || m0.vigas!.some((x) => x.id === id)).toBe(false);
    expect(n.cargas!.map((x) => (x as { faldon?: string }).faldon)).toEqual(["FA1", c.id]);
    const solo = transformar(m, ["FA1"], { tipo: "mover", de: [0, 0], a: [20, 0] }, { copiar: true });
    expect(solo.ok ? solo.avisos.join() : solo.mensaje).toMatch(/no se copia|No hay nada/);
  });

  it("sus cargas, con la resultante por superficie real o en proyección", () => {
    const m0 = conFaldones();
    const m: ModeloFisico = {
      ...m0,
      cargas: [
        { tipo: "superficie", id: "T", caso: "CM", planta: "N1", faldon: "FA1", q: [0, 0, -0.6] },
        { tipo: "superficie", id: "N", caso: "S", planta: "N1", faldon: "FA1", q: [0, 0, -0.7] },
      ],
    };
    const c = cargasPieza(m, "FA1")!;
    expect(c.tipo).toBe("faldon");
    expect(c.casos.find((x) => x.caso === "CM")!.F[2]).toBeCloseTo((-0.6 * 30 * Math.hypot(3, 2)) / 3, 9);
    expect(c.casos.find((x) => x.caso === "S")!.F[2]).toBeCloseTo(-21, 9);
    expect(resumenCaso(m, "S", "N1")[0]!.F[2]).toBeCloseTo(-21, 9);
    expect(resumenCaso(m, "CM", "N1")[0]!.F[2]).toBeCloseTo((-0.6 * 30 * Math.hypot(3, 2)) / 3, 9);
    expect((m.faldones![0] as Faldon).id).toBe("FA1");
  });

  it("la nieve en todos los faldones, cada uno con el μ de su pendiente, y sólo donde no la hay", () => {
    const m0 = conFaldones(cuatroAguas());
    const m = { ...m0, acciones: { nieve: { sk: 0.8 } } } as ModeloFisico;
    // Los cuatro van a 45°: μ = 0,5
    const r = cargaEnFaldones(m, "S", "N1", "nieve");
    if (typeof r === "string") throw new Error(r);
    const n = hacer(m, r.operacion);
    expect(n.cargas!.map((c) => [c.id, (c as unknown as { faldon: string }).faldon, (c as unknown as { q: number[] }).q])).toEqual(m.faldones!.map((f, i) => [`S-${i + 1}`, f.id, [0, 0, -0.4]]));
    expect(cargaEnFaldones(n, "S", "N1", "nieve")).toContain("tienen ya una carga");
    expect(cargaEnFaldones(m, "CM", "N1", undefined)).toContain("Escriba el valor");
    expect(cargaEnFaldones(m, "S", "C", "nieve")).toContain("no tiene faldones");
  });

  it("la ficha: las piezas de su plano, las que reciben el tablero con su ancho, y lo que falla si se quitan", () => {
    const m = conFaldones();
    const f = m.faldones![0]!;
    const d = fichaFaldon(m, f);
    expect(d.geometria!.pendiente).toBeCloseTo((Math.atan(2 / 3) * 180) / Math.PI, 9);
    // También los pares, que están en el plano y no reciben el tablero; ni los nudillos ni las diagonales
    expect([...new Set(d.piezas.map((p) => p.id))].sort()).toEqual(["CO10", "CO24", "D1", "D2", "D3", "HI", "PI1", "PI2", "PI3", "PI4"]);
    expect(d.piezas.filter((p) => p.Q !== undefined).reduce((s, p) => s + p.Q!, 0)).toBeCloseTo(d.geometria!.areaReal, 9);
    // La correa de x = 1, entre el durmiente y la de x = 2,4: 1,2 m en planta; en el metro que vuela por los
    // hastiales no hay durmiente ni hilera, y el tablero va en voladizo sobre las dos correas
    expect(d.piezas.find((p) => p.id === "CO10")!.ancho).toBeCloseTo(((9 * 1.2 + (1 * 1.9 + 1.4 * 0.7 - 0.6 * 0.3) / 1.4) / 10) * d.geometria!.crece, 9);
    expect(fichaFaldon(m, { ...f, apoya: ["CO10"] }).problema).toContain("al menos dos piezas");
  });
});
