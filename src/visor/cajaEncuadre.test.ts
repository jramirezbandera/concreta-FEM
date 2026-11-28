/**
 * Lo que encuadra el botón «Encuadrar» de una planta o un alzado (`cajaEncuadre`): lo dibujado, sin
 * los ejes de replanteo, sus cotas ni las líneas de nivel, que pasan de largo de las piezas (un
 * pórtico que no llega al final de su eje). Sin nada más que eso, la caja de la escena.
 */
import { describe, expect, it } from "vitest";
import type { Escena, Primitiva } from "../agente/render/escena.ts";
import { prepararEscena } from "./escena.ts";

const escena = (primitivas: Primitiva[], caja: Escena["caja"]): Escena =>
  ({ titulo: "", cabecera: [], primitivas, leyenda: [], notas: [], extremos: [], caja }) as unknown as Escena;

const pilar: Primitiva = { tipo: "poligono", anillos: [[[0, 0], [0.3, 0], [0.3, 0.3], [0, 0.3]]], estilo: "pilar-llega", objeto: "P1" };
const viga: Primitiva = { tipo: "linea", puntos: [[0.15, 0.15], [6, 0.15]], estilo: "viga", objeto: "V1" };
const eje: Primitiva = { tipo: "linea", puntos: [[-2, 0.15], [20, 0.15]], estilo: "eje", objeto: "A" };
const burbuja: Primitiva = { tipo: "marca", p: [-2.5, 0.15], forma: "circulo", radio: 8, estilo: "eje-burbuja", objeto: "A" };
const nivel: Primitiva = { tipo: "linea", puntos: [[-3, 3], [21, 3]], estilo: "nivel", objeto: "N1" };
const cota: Primitiva = { tipo: "linea", puntos: [[-2, -1], [20, -1]], estilo: "cota" };

describe("cajaEncuadre", () => {
  it("las piezas, sin ejes, burbujas, cotas ni niveles", () => {
    const e = prepararEscena(escena([eje, burbuja, nivel, cota, pilar, viga], [-3, -1, 21, 3]));
    expect(e.caja).toEqual([-3, -1, 21, 3]);
    expect(e.cajaEncuadre).toEqual([0, 0, 6, 0.3]);
  });

  it("sólo con ejes, la caja de la escena", () => {
    const e = prepararEscena(escena([eje, burbuja, cota], [-2.5, -1, 20, 0.15]));
    expect(e.cajaEncuadre).toEqual([-2.5, -1, 20, 0.15]);
  });

  it("los glifos de una pieza cuentan (un apoyo, una carga puntual)", () => {
    const carga: Primitiva = { tipo: "flecha", p: [8, 1], d: null, estilo: "carga-puntual", objeto: "Q1" };
    const e = prepararEscena(escena([eje, pilar, carga], [-2, 0, 20, 1]));
    expect(e.cajaEncuadre).toEqual([0, 0, 8, 1]);
  });
});
