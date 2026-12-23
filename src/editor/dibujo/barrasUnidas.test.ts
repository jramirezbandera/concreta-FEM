/**
 * Fase MD3 (`docs/fem3d/madera.md` §8): dibujar una cubierta de barras: los pares, a la cumbre tecleada y al
 * extremo del otro; el nudillo, de par a par y a nivel; y la correa, en planta, de par a par a su altura. Lo
 * dibujado compila sin avisos y cada pieza queda unida a la suya.
 */
import { describe, expect, it } from "vitest";
import { planoDeEje } from "../../agente/render/alzado.ts";
import type { Proyecto } from "../../agente/proyecto.ts";
import { compilar } from "../../compilador/compilar.ts";
import type { Barra, ModeloFisico, Vec2 } from "../../compilador/fisico.ts";
import { aplicar } from "../operaciones.ts";
import { proyectoNuevo } from "../plantilla.ts";
import { contexto, DEF_TABLAS } from "../tablas.ts";
import { transformar } from "../transformar.ts";
import { ponerUniones, marcasUniones } from "../uniones.ts";
import { indiceAlzado, piezaEnAlzado } from "./alzado.ts";
import { COMO_VIGA } from "./barra.ts";
import { apuntar, indiceEnganches, nivelDe, RADIO_ENGANCHE } from "./enganches.ts";
import { ESTADO_INICIAL, paso, ultimoPunto, type EstadoHerramienta, type Plantillas } from "./herramientas.ts";

const RADIO = RADIO_ENGANCHE / 50;
const T: Plantillas = { pilar: {}, viga: {}, barraNiveles: { seccion: "par" } };
const DESCANSA: Plantillas = { ...T, barraNiveles: { seccion: "par", descansa: true } };

const partida = (): Proyecto => ({
  ...proyectoNuevo("cubierta"),
  modelo: {
    plantas: [{ id: "D", altura: null, diafragma: "ninguno" }],
    materiales: [{ id: "M", tipo: "madera", clase: "C24" }],
    secciones: [{ id: "par", material: "M", forma: "rectangular", b: 0.1, h: 0.2 }],
    ejes: [
      { id: "1", desde: [-1, 0], hasta: [7, 0] },
      { id: "2", desde: [-1, 3], hasta: [7, 3] },
    ],
    apoyos: [[0, 0], [6, 0], [0, 3], [6, 3]].map(([x, y], i) => ({ id: `A${i}`, planta: "D", x: x!, y: y!, coartados: [true, true, true, true, false, true] as const })),
    casos: [{ id: "G" }],
  } as unknown as ModeloFisico,
});

/** Un punto en una vista (un eje o la planta), tecleado o con su enganche. */
type Punto = { eje?: string; q: Vec2; tecleado?: boolean };

function dibujar(p: Proyecto, t: Plantillas, puntos: Punto[]): { p: Proyecto; avisos: string[]; rotulos: string[] } {
  let e: EstadoHerramienta = ESTADO_INICIAL;
  let q = p;
  const avisos: string[] = [];
  const rotulos: string[] = [];
  for (const x of puntos) {
    const ix = x.eje ? indiceAlzado(q.modelo, planoDeEje(q.modelo, x.eje)!, `alzado ${x.eje}`) : indiceEnganches(q.modelo, "D");
    const a = x.tecleado ? { p: x.q, enganche: null } : apuntar(ix, x.q, RADIO, { ultimo: ultimoPunto(e, ix), barras: true });
    if (a.enganche) rotulos.push(a.enganche.rotulo ?? `${a.enganche.tipo} ${a.enganche.objeto}`);
    const r = paso("barraNiveles", e, { tipo: "punto", p: a.p, enganche: a.enganche, cursor: x.q, radio: RADIO }, { modelo: q.modelo, planta: "D", indice: ix, plantillas: t });
    if (r.error) throw new Error(r.error);
    e = r.estado;
    if (r.hecho) {
      const h = aplicar(q, r.hecho.operacion);
      if (!h.ok) throw new Error(h.errores.map((y) => y.mensaje).join(" "));
      q = h.proyecto;
      avisos.push(...(r.hecho.avisos ?? []));
    }
  }
  return { p: q, avisos, rotulos };
}

/** Dos cerchas de par y nudillo, dibujadas en sus alzados (u = x + 1), y una correa en planta. */
function cubierta() {
  let p = partida();
  const rotulos: string[] = [];
  for (const eje of ["1", "2"]) {
    const uno = (pts: Punto[]) => {
      const r = dibujar(p, T, pts.map((x) => ({ ...x, eje })));
      p = r.p;
      rotulos.push(...r.rotulos);
    };
    uno([{ q: [1, 0], tecleado: true }, { q: [4, 3], tecleado: true }]);
    uno([{ q: [7, 0], tecleado: true }, { q: [4.06, 2.95] }]);
    uno([{ q: [2.5, 1.5], tecleado: true }, { q: [5.47, 1.55] }]);
  }
  const r = dibujar(p, DESCANSA, [{ q: [1.02, 0.03] }, { q: [0.98, 3.04] }]);
  return { p: r.p, rotulos: [...rotulos, ...r.rotulos] };
}

describe("MD3: dibujar una cubierta de barras", () => {
  const { p, rotulos } = cubierta();
  const de = (id: string) => p.modelo.barras!.find((b) => b.id === id)!;

  it("los pares llegan a la cumbre; el nudillo, a nivel de par a par; la correa, a la altura de los pares", () => {
    expect(de("B1").fin).toEqual({ planta: "D", x: 3, y: 0, dz: 3 });
    expect(de("B2").fin).toEqual({ planta: "D", x: 3, y: 0, dz: 3 });
    expect([de("B3").inicio, de("B3").fin]).toEqual([{ planta: "D", x: 1.5, y: 0, dz: 1.5 }, { planta: "D", x: 4.5, y: 0, dz: 1.5 }]);
    expect(rotulos.slice(0, 2)).toEqual(["extremo B1", "B2, en horizontal desde el primero"]);
    // En planta: sobre el par, a 1 m de su pie, y a su altura
    const c = de("B7");
    expect(c.descansa).toBe(true);
    for (const e of [c.inicio, c.fin]) expect([e.planta, e.dz]).toEqual(["D", expect.closeTo(e.x, 9)]);
    expect(c.inicio.x).toBeCloseTo(1, 1);
    expect(c.fin.y).toBe(3);
  });

  it("compila sin avisos y une cada pieza: los pares, partidos por el nudillo y la correa", () => {
    const r = compilar(p.modelo);
    expect(r.diagnosticos.filter((d) => d.severidad !== "info").map((d) => d.mensaje)).toEqual([]);
    if (!r.valido) return;
    expect(["B1", "B2", "B3"].map((id) => r.mapeo.piezas[id]!.length)).toEqual([3, 2, 1]);
  });

  it("la fila de la tabla da lo mismo: ida y vuelta, con su altura y si descansa", () => {
    for (const b of p.modelo.barras!) {
      const o = DEF_TABLAS.barras.objeto(DEF_TABLAS.barras.fila(b as never, contexto(p.modelo)), contexto(p.modelo), b as never);
      expect(o.ok && o.objeto, b.id).toEqual(b);
    }
  });

  it("copiar, girar y las uniones llevan la altura", () => {
    const t = transformar(p.modelo, ["B1", "B2", "B3"], { tipo: "mover", de: [0, 0], a: [0, 6] }, { copiar: true });
    expect(t.ok).toBe(true);
    if (!t.ok) return;
    const q = aplicar(p, t.operacion);
    expect(q.ok && t.nuevos.map((id) => q.proyecto.modelo.barras!.find((b) => b.id === id)!.fin)).toEqual([
      { planta: "D", x: 3, y: 6, dz: 3 },
      { planta: "D", x: 3, y: 6, dz: 3 },
      { planta: "D", x: 4.5, y: 6, dz: 1.5 },
    ]);
    expect(marcasUniones(p.modelo).find((m) => m.id === "B1" && m.extremo === "fin")!.p).toEqual([3, 0, 3]);
    const u = ponerUniones(p.modelo, [{ id: "B1", fin: "empotrada" }])!;
    const v = aplicar(p, u);
    expect(v.ok && (v.proyecto.modelo.barras!.find((b) => b.id === "B1") as Barra).fin.dz).toBe(3);
  });

  it("en el alzado, la carga por elemento coge la barra a su altura", () => {
    const ix = indiceAlzado(p.modelo, planoDeEje(p.modelo, "1")!, "a");
    expect(piezaEnAlzado(p.modelo, ix.alzado!, [3.9, 1.52], RADIO)).toMatchObject({ tipo: "barra", id: "B3" });
  });
});

describe("MD3: el nivel de un punto y la viga dibujada como barra", () => {
  it("la planta en la que cae o la de debajo; bajo todas, la más baja, en negativo", () => {
    const n = [{ planta: "P1", z: 3 }, { planta: "C", z: 0 }];
    expect(nivelDe(n, [1, 2], 3)).toEqual({ planta: "P1", p: [1, 2] });
    expect(nivelDe(n, [1, 2], 2.4)).toEqual({ planta: "C", p: [1, 2], dz: 2.4 });
    expect(nivelDe(n, [1, 2], 4.1)).toEqual({ planta: "P1", p: [1, 2], dz: 1.1 });
    expect(nivelDe(n, [1, 2], -0.5)).toEqual({ planta: "C", p: [1, 2], dz: -0.5 });
  });
  it("horizontal de pilar a pilar en una planta: avisa de que es una viga", () => {
    const p = partida();
    p.modelo = { ...p.modelo, plantas: [{ id: "T", altura: null }, { id: "D", altura: 3 }], pilares: [0, 6].map((x) => ({ id: `P${x}`, x, y: 0, desde: "D", hasta: "T", seccion: "par" })) } as unknown as ModeloFisico;
    expect(dibujar(p, T, [{ q: [0, 0] }, { q: [6, 0] }]).avisos).toEqual([COMO_VIGA]);
    expect(dibujar(p, { ...T, barraNiveles: { seccion: "par", fin: "T" } }, [{ q: [0, 0] }, { q: [6, 0] }]).avisos).toEqual([]);
  });
});
