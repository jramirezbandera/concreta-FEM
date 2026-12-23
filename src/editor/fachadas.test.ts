/** Las fachadas del viento en el editor (fase VC2, `docs/fem3d/viento-cubiertas.md` §8). */
import { describe, expect, it } from "vitest";
import type { Fachada, ModeloFisico } from "../compilador/fisico.ts";
import { sensatezPrevia } from "../agente/sensatez.ts";
import type { Proyecto } from "../agente/proyecto.ts";
import { dosAguas, sobreForjado } from "../pruebas/cubiertasViento.ts";
import { cubiertaParYNudillo } from "../pruebas/barras.ts";
import { crearFachadas, fachadaPropuestaEn, fichaFachada, proponerFachadas } from "./fachadas.ts";
import { aplicar } from "./operaciones.ts";
import { DEF_TABLAS, contexto } from "./tablas.ts";
import { transformar, type Transformacion } from "./transformar.ts";

const proyecto = (modelo: ModeloFisico): Proyecto => ({ esquema: "concreta-fem/proyecto@1", modelo }) as unknown as Proyecto;
const aplicado = (p: Proyecto, op: Parameters<typeof aplicar>[1]): Proyecto => {
  const r = aplicar(p, op);
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.proyecto;
};
const sinFachadas = (f: ModeloFisico): ModeloFisico => (({ fachadas: _f, ...x }) => x)(f);
const ids = (m: ModeloFisico) => (m.fachadas ?? []).map((x) => x.id);

describe("VC2: proponer las fachadas de una cubierta", () => {
  it("las cuatro de un dos aguas, con el edificio a la izquierda: los durmientes en los aleros y los pares en los hastiales", () => {
    const m = sinFachadas(dosAguas());
    const ps = proponerFachadas(m);
    expect(ps.map((p) => p.problema)).toEqual([undefined, undefined, undefined, undefined]);
    const { operacion, ids: nuevas } = crearFachadas(m, ps);
    expect(nuevas).toEqual(["FC1", "FC2", "FC3", "FC4"]);
    const q = aplicado(proyecto(m), operacion).modelo;
    for (const fc of q.fachadas!) {
      const [[ax, ay], [bx, by]] = fc.puntos;
      // El centro (3; 4,5) queda a la izquierda
      expect((bx - ax) * (4.5 - ay) - (by - ay) * (3 - ax)).toBeGreaterThan(0);
    }
    expect(q.fachadas!.map((x) => x.apoya)).toEqual(ps.map((p) => p.fachada.apoya));
    expect(proponerFachadas(q)).toEqual([]);
  });

  it("un clic coge la más cercana de la planta, y lejos de todas, ninguna", () => {
    const m = sinFachadas(dosAguas());
    expect(fachadaPropuestaEn(m, "N1", [-0.2, 4], 0.5)!.fachada.apoya).toEqual(["D1", "D2", "D3"]);
    expect(fachadaPropuestaEn(m, "N1", [3, 4.5], 0.5)).toBeNull();
    expect(fachadaPropuestaEn(m, "C", [0, 4], 0.5)).toBeNull();
  });

  it("sobre un forjado rígido sólo hacen falta en los hastiales", () => {
    const m = sinFachadas(sobreForjado());
    const ps = proponerFachadas(m);
    expect(ps.map((p) => p.fachada.puntos[0]![1] === p.fachada.puntos[1]![1])).toEqual([true, true]);
  });
});

describe("VC2: una fachada en el editor", () => {
  const m0 = dosAguas();
  const con = (x: Partial<Fachada>): ModeloFisico => ({ ...m0, fachadas: m0.fachadas!.map((f, i) => (i === 3 ? { ...f, ...x } : f)) });

  it("su fila en la tabla es el objeto, ida y vuelta, con sus coeficientes a mano", () => {
    const m = con({ nombre: "Oeste", trabaja: "horizontal", apoya: ["P1", "P3", "P5", "P7"], cpe: { "+X": 0.9, "-Y": -0.7 } });
    const d = DEF_TABLAS.fachadas;
    for (const f of m.fachadas!) {
      const r = d.objeto(d.fila(f as never, contexto(m)), contexto(m));
      expect(r.ok && r.objeto).toEqual(f);
    }
  });

  it("renombrar una viga cambia dónde apoya; borrarla la quita", () => {
    const p = aplicado(proyecto(m0), { op: "cambiar", coleccion: "vigas", id: "D2", objeto: { ...m0.vigas!.find((v) => v.id === "D2")!, id: "Z9" } } as never);
    expect(p.modelo.fachadas![3]!.apoya).toEqual(["D1", "Z9", "D3"]);
    const q = aplicado(proyecto(m0), { op: "borrar", ids: ["D2"], dependientes: "borrar" });
    expect(q.modelo.fachadas![3]!.apoya).toEqual(["D1", "D3"]);
  });

  it("al girar y en la simetría van con la cubierta: el edificio sigue a la izquierda y el coeficiente, con el lado", () => {
    const m = con({ cpe: { "+X": 0.9 } });
    const todos = [...m.pilares!, ...m.vigas!, ...m.barras!, ...m.faldones!, ...m.fachadas!].map((x) => x.id);
    const izquierda = (q: ModeloFisico) => {
      const c = q.pilares!.reduce((s, p) => [s[0]! + p.x / q.pilares!.length, s[1]! + p.y / q.pilares!.length], [0, 0]);
      return q.fachadas!.every(({ puntos: [a, b] }) => (b[0] - a[0]) * (c[1]! - a[1]) - (b[1] - a[1]) * (c[0]! - a[0]) > 0);
    };
    const hacer = (t: Transformacion) => {
      const r = transformar(m, todos, t, { copiar: false });
      if (!r.ok) throw new Error(r.mensaje);
      return aplicado(proyecto(m), r.operacion).modelo;
    };
    const g = hacer({ tipo: "girar", centro: [0, 0], angulo: 90 });
    expect(g.fachadas![3]!.cpe).toEqual({ "+Y": 0.9 });
    expect(izquierda(g)).toBe(true);
    const s = hacer({ tipo: "simetria", a: [0, 0], b: [0, 1] });
    expect(s.fachadas![3]!.cpe).toEqual({ "-X": 0.9 });
    expect(izquierda(s)).toBe(true);
  });

  it("la ficha: las piezas de su plano y lo que recoge cada una; con un apoyo solo en medio, el problema", () => {
    const f = fichaFachada(m0, m0.fachadas![3]!);
    expect(f.problema).toBeUndefined();
    expect(f.piezas.filter((x) => x.apoya).map((x) => x.id).sort()).toEqual(["D1", "D2", "D3"]);
    expect(f.pie + f.piezas.reduce((s, x) => s + (x.Q ?? 0), 0)).toBeCloseTo(27, 9);
    expect(fichaFachada(m0, { ...m0.fachadas![3]!, desde: "C", apoya: [] }).problema).toBeTruthy();
  });
});

describe("VC2: la sensatez avisa de una cubierta de barras sin su viento", () => {
  const avisos = (f: ModeloFisico) => sensatezPrevia(f).flatMap((c) => (c.codigo === "sensatez/cubierta-sin-viento" ? c.avisos.map((a) => a.mensaje) : []));
  it("con el viento del programa y sin faldones; con ellos o sin viento, nada", () => {
    const f = cubiertaParYNudillo();
    expect(avisos({ ...f, acciones: { viento: { zona: "A", aspereza: "IV" } } })).toHaveLength(1);
    expect(avisos({ ...f, acciones: { viento: { zona: "A", aspereza: "IV" } } })[0]).toMatch(/2 vertientes/);
    expect(avisos(dosAguas())).toEqual([]);
    expect(avisos(f)).toEqual([]);
    expect(ids(dosAguas())).toHaveLength(4);
  });
});

describe("VC3: porches y grandes huecos, en las tablas", () => {
  it("se escriben y se leen; vacíos, no están", () => {
    const m = dosAguas();
    const ctx = contexto(m);
    const ida = (tabla: "faldones" | "fachadas", o: object) => {
      const r = DEF_TABLAS[tabla].objeto(DEF_TABLAS[tabla].fila(o as never, ctx), ctx);
      if (!r.ok) throw new Error(JSON.stringify(r));
      return JSON.parse(JSON.stringify(r.objeto));
    };
    const [f, c] = [m.faldones![0]!, m.fachadas![0]!];
    for (const x of [f, { ...f, abierta: true }, { ...f, abierta: true, obstruccion: 0.5 }, { ...f, abierta: true, obstruccion: 0 }]) expect(ida("faldones", x)).toEqual(JSON.parse(JSON.stringify(x)));
    for (const x of [c, { ...c, huecos: 12.5 }]) expect(ida("fachadas", x)).toEqual(JSON.parse(JSON.stringify(x)));
    const mal = DEF_TABLAS.faldones.objeto({ ...DEF_TABLAS.faldones.fila(f as never, ctx), obstruccion: "1,4" }, ctx);
    expect(mal.ok).toBe(false);
  });
});
