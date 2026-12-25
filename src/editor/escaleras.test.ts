/**
 * Fase ES1 (`docs/fem3d/escaleras.md`): las escaleras en las operaciones del editor. No tienen todavía tabla ni
 * herramienta (ES3), pero mover, girar, estirar, renombrar y borrar no las dejan atrás ni con ids que no existen.
 */
import { describe, expect, it } from "vitest";
import { VERSION_ESQUEMA, type Proyecto } from "../agente/proyecto.ts";
import { calcularEscalera } from "../compilador/escaleras.ts";
import type { Escalera, ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { estirar } from "./estirar.ts";
import { aplicar, type Operacion } from "./operaciones.ts";
import { referenciasRotas } from "./referencias.ts";
import { transformar, type Transformacion } from "./transformar.ts";

const E: Escalera = {
  id: "ES1", desde: "P0", hasta: "P1", forma: "U", inicio: [1, 1.5], direccion: 0, giro: "izquierda", ancho: 1, ojo: 0.1, huella: 0.28, tabicas: [9, 9],
  canto: 0.16, material: "HA", rellano: { en: "fondo", apoyo: "murete", espesor: 0.12, material: "LP", pie: "P0" }, solado: 1, uso: 3,
  bordes: { izquierdo: { tipo: "barandilla", peso: 0.5 } }, casos: { uso: "Q" }, deslizante: true,
};
const modelo = {
  plantas: [{ id: "P1", altura: null }, { id: "P0", altura: 3 }],
  materiales: [{ id: "HA", tipo: "hormigon", fck: 25 }, { id: "LP", tipo: "fabrica", pieza: "macizo", fk: 4 }],
  secciones: [],
  losas: [{ id: "L1", planta: "P1", material: "HA", espesor: 0.2, contorno: [[0, 0], [7, 0], [7, 6], [0, 6]], huecos: [[[1, 1], [4.24, 1], [4.24, 3.1], [1, 3.1]]] }],
  casos: [{ id: "PP", pesoPropio: true, accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
  escaleras: [E],
} as unknown as ModeloFisico;
const p = (m: ModeloFisico): Proyecto => ({ esquema: VERSION_ESQUEMA, modelo: m });
const aplicado = (m: ModeloFisico, o: Operacion): ModeloFisico => {
  const a = aplicar(p(m), o);
  if (!a.ok) throw new Error(a.errores.map((x) => x.mensaje).join(" | "));
  return a.proyecto.modelo;
};
const tras = (t: Transformacion, ids = ["ES1", "L1"], m = modelo) => {
  const r = transformar(m, ids, t);
  if (!r.ok) throw new Error(r.mensaje);
  return aplicado(m, r.operacion);
};
const escalera = (m: ModeloFisico) => m.escaleras![0]!;
const vale = (m: ModeloFisico) => {
  const r = calcularEscalera(m, escalera(m));
  if (!r.ok) throw new Error(r.problemas.map((x) => x.mensaje).join(" | "));
  return r.valor.cargas.map((c) => (c.tipo === "lineal" ? c.q[2] : 0));
};

describe("las escaleras en el editor", () => {
  it("se mueve, se gira y se refleja con su forjado, y sigue apoyando con las mismas cargas", () => {
    const ref = vale(modelo);
    const movida = tras({ tipo: "mover", de: [0, 0], a: [2, 1] });
    expect(escalera(movida).inicio).toEqual([3, 2.5]);
    const girada = tras({ tipo: "girar", centro: [0, 0], angulo: 90 });
    expect(escalera(girada)).toMatchObject({ inicio: [-1.5, 1], direccion: 90, giro: "izquierda" });
    const reflejada = tras({ tipo: "simetria", a: [0, 0], b: [1, 0] });
    expect(escalera(reflejada)).toMatchObject({ inicio: [1, -1.5], direccion: 0, giro: "derecha", bordes: { derecho: { tipo: "barandilla" } } });
    expect(escalera(reflejada).bordes).not.toHaveProperty("izquierdo");
    for (const m of [movida, girada, reflejada]) vale(m).forEach((q, i) => expect(q).toBeCloseTo(ref[i]!, 9));
    expect(tras({ tipo: "simetria", a: [0, 0], b: [1, 0] }, ["ES1", "L1"], reflejada)).toEqual(modelo);
  });
  it("una copia lleva su id", () => {
    const r = transformar(modelo, ["ES1"], { tipo: "mover", de: [0, 0], a: [0, 3] }, { copiar: true });
    if (!r.ok) throw new Error(r.mensaje);
    expect(aplicado(modelo, r.operacion).escaleras!.map((x) => x.id)).toEqual(["ES1", "ES2"]);
  });
  it("al estirar va con lo que se mueve, entera", () => {
    const r = estirar(modelo, { n: [1, 0] as Vec2, fijo: 0, movil: 1 }, 1.5);
    if (!r.ok) throw new Error(r.mensaje);
    expect(escalera(aplicado(modelo, r.operacion)).inicio).toEqual([1.5, 1.5]);
  });
  it("al renombrar una planta, un material o un caso, los sigue; al borrar el que usa, lo dice", () => {
    let m = modelo;
    for (const [coleccion, id, nuevo] of [["plantas", "P0", "CIM"], ["materiales", "LP", "FAB"], ["casos", "Q", "USO"]] as const) {
      const o = (m[coleccion] as readonly { id: string }[]).find((x) => x.id === id)!;
      m = aplicado(m, { op: "cambiar", coleccion, id, objeto: { ...o, id: nuevo } } as Operacion);
    }
    expect(escalera(m)).toMatchObject({ desde: "CIM", rellano: { material: "FAB", pie: "CIM" }, casos: { uso: "USO" } });
    expect(referenciasRotas(m)).toEqual([]);
    const a = aplicar(p(modelo), { op: "borrar", ids: ["LP"] } as unknown as Operacion);
    expect(a.ok).toBe(false);
    if (!a.ok) expect(a.usos?.map((u) => u.id)).toEqual(["ES1"]);
  });
});
