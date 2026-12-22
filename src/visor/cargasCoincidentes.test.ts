/**
 * Segunda auditoría en el navegador, H2 y H5 (`docs/fem3d/auditoria-ui-navegador-2.md`):
 * - dos cargas en el mismo sitio se rotulan con su suma y cuántas son, y un segundo clic elige la otra;
 *   las que sólo se solapan en parte, cada una con su valor;
 * - con una retícula y un pilar, «Encuadrar» incluye los cruces de los ejes.
 */
import { describe, expect, it } from "vitest";
import { cargasCoincidentes } from "../agente/render/coincidentes.ts";
import type { Escena, Primitiva } from "../agente/render/escena.ts";
import { vistaCargas } from "../agente/render/modelo.ts";
import type { CargaFisica, ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { objetoEn, prepararEscena } from "./escena.ts";

const modelo = (cargas: CargaFisica[]): ModeloFisico => ({
  plantas: [{ id: "N1", altura: null }, { id: "C", altura: 3 }],
  materiales: [{ id: "HA", tipo: "hormigon", fck: 25 }],
  secciones: [{ id: "v", material: "HA", forma: "rectangular", b: 0.3, h: 0.5 }],
  pilares: [],
  vigas: [{ id: "V1", planta: "N1", puntos: [[0, 0], [6, 0]], seccion: "v" }],
  losas: [{ id: "L1", planta: "N1", espesor: 0.25, material: "HA", contorno: [[0, 0], [6, 0], [6, 5], [0, 5]], huecos: [[[1, 1], [2, 1], [2, 2], [1, 2]]] }],
  casos: [{ id: "G", pesoPropio: true }, { id: "CM" }, { id: "Q" }],
  cargas,
});
const sup = (id: string, q: number, extra: object = { losa: "L1" }, caso = "CM") => ({ id, caso, tipo: "superficie", planta: "N1", q: [0, 0, q], ...extra }) as CargaFisica;
const rotulos = (cargas: CargaFisica[], clase: "dato" | "id" = "dato") => vistaCargas(modelo(cargas), "N1", "CM", { nombre: "x", huella: "0" } as never).primitivas.flatMap((p) => (p.tipo === "texto" && p.clase === clase && cargas.some((c) => c.id === p.objeto) ? [p.texto] : []));

describe("cargas en el mismo sitio", () => {
  it("dos en el mismo paño: la suma y cuántas son; el id de cada una, con su valor", () => {
    expect(rotulos([sup("CM-3", -3), sup("CM-4", -2)])).toEqual(["↓ 5 kN/m² · 2 cargas"]);
    expect(rotulos([sup("CM-3", -3), sup("CM-4", -2)], "id")).toEqual(["CM-3 ↓ 3 kN/m²", "CM-4 ↓ 2 kN/m²"]);
  });
  it("de sentido contrario, la resultante; las de otro caso no cuentan", () => {
    expect(rotulos([sup("A", -3), sup("B", 1), sup("C", -9, undefined, "Q")])).toEqual(["↓ 2 kN/m² · 2 cargas"]);
  });
  it("un solape parcial no se suma: cada una con su rótulo, sin pisarse", () => {
    const zona: Vec2[] = [[0, 0], [6, 0], [6, 4], [0, 4]];
    expect(rotulos([sup("A", -3), sup("B", -2, { losa: "L1", zona })])).toEqual(["↓ 3 kN/m²", "↓ 2 kN/m² (sólo en L1)"]);
  });
  it("lineales, puntuales y de viga: sólo si ocupan lo mismo", () => {
    const viga = (id: string, q: number, extra: object = {}) => ({ id, caso: "CM", tipo: "viga", viga: "V1", ejes: "global", q: [0, 0, q], ...extra }) as CargaFisica;
    const p = (id: string, F: number) => ({ id, caso: "CM", tipo: "puntual", planta: "N1", x: 3, y: 0, F: [0, 0, F] }) as CargaFisica;
    expect(rotulos([viga("A", -1.1), viga("B", -2.2)])).toEqual([`${rotulos([viga("A", -3.3)])[0]} · 2 cargas`]);
    expect([...cargasCoincidentes(modelo([]), [viga("A", -1), viga("B", -2, { hasta: 3 }), p("P", -5), p("Q", -7)]).keys()]).toEqual(["P", "Q"]);
  });
  it("otro clic en el mismo sitio da la siguiente; con otra cosa elegida, la primera", () => {
    const e = vistaCargas(modelo([sup("CM-3", -3), sup("CM-4", -2)]), "N1", "CM", { nombre: "x", huella: "0" } as never);
    expect(objetoEn(e, [4, 3], 0.1)).toBe("CM-3");
    expect(objetoEn(e, [4, 3], 0.1, undefined, "CM-3")).toBe("CM-4");
    expect(objetoEn(e, [4, 3], 0.1, undefined, "CM-4")).toBe("CM-3");
    expect(objetoEn(e, [4, 3], 0.1, undefined, "L1")).toBe("CM-3");
  });
});

describe("encuadrar una obra que empieza", () => {
  const pilar: Primitiva = { tipo: "poligono", anillos: [[[0, 0], [0.3, 0], [0.3, 0.3], [0, 0.3]]], estilo: "pilar-llega", objeto: "P1" };
  const eje = (a: Vec2, b: Vec2): Primitiva => ({ tipo: "linea", puntos: [a, b], estilo: "eje", objeto: "e" });
  const ejes = [eje([-2, 0], [8, 0]), eje([-2, 5], [8, 5]), eje([0, -2], [0, 7]), eje([6, -2], [6, 7])];
  const caja = (ps: Primitiva[]) => prepararEscena({ titulo: "", cabecera: [], primitivas: ps, leyenda: [], notas: [], extremos: [], caja: [-3, -3, 9, 8] } as unknown as Escena);
  it("un pilar en una retícula de 6 × 5: los cuatro cruces", () => {
    expect(caja([...ejes, pilar]).cajaEncuadre).toEqual([0, 0, 6, 5]);
    expect(caja([...ejes, pilar]).cajaPiezas).toEqual([0, 0, 0.3, 0.3]);
  });
  it("con la planta casi llena, sólo lo dibujado", () => {
    const losa: Primitiva = { tipo: "poligono", anillos: [[[0, 0], [6, 0], [6, 4], [0, 4]]], estilo: "losa", objeto: "L1" };
    expect(caja([...ejes, losa]).cajaEncuadre).toEqual([0, 0, 6, 4]);
  });
});
