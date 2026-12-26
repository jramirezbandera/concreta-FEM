/**
 * Fase PL (`docs/fem3d/planos.md` §17): las barras en el replanteo de una planta. Ninguna queda encima
 * de una viga ni de otra barra, cada una lleva su nombre sobre su línea, y la flecha va a su extremo alto.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Proyecto } from "../agente/proyecto.ts";
import type { Barra, ModeloFisico } from "../compilador/fisico.ts";
import { cubiertaParYNudillo } from "../pruebas/barras.ts";
import { barrasPlanta } from "./barrasPlanta.ts";
import type { Vec2 } from "./dibujo.ts";
import { replanteo } from "./replanteo.ts";

const casa = (JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "validacion", "ejemplos", "app", "madera.json"), "utf8")) as Proyecto).modelo;
const suyas = (f: ModeloFisico, planta: string, id: string) => replanteo(f, undefined, planta, 50).dibujo.primitivas.filter((p) => p.de?.tipo === "pieza" && p.de.id === id);

/** Un vano de viga con las barras que se le pongan, de la planta de abajo a la de arriba. */
const vano = (barras: Barra[]): ModeloFisico => ({ ...casa, losas: [], panos: [], barras });
const barra = (id: string, de: [string, number, number], a: [string, number, number], mas: Partial<Barra> = {}): Barra => ({ id, seccion: "B140x140", inicio: { planta: de[0], x: de[1], y: de[2] }, fin: { planta: a[0], x: a[1], y: a[2] }, ...mas });

describe("las diagonales de la casa de madera", () => {
  it("la que sube y la que llega van a los dos lados de su viga, con la flecha en el extremo alto", () => {
    for (const [id, capa, lado] of [["D1-S2", "barras", 1], ["D0-S2", "barrasDebajo", -1]] as const) {
      const ps = suyas(casa, "PL1", id);
      const ys = ps.flatMap((p) => (p.tipo === "linea" ? p.puntos.map((q) => q[1]) : []));
      expect(ps.filter((p) => p.tipo === "linea").every((p) => p.capa === capa)).toBe(true);
      // La viga va por y = 0 y tiene 14 cm
      expect(ys.length).toBeGreaterThan(0);
      for (const y of ys) expect(lado * y).toBeGreaterThan(0.07);
      // Las dos suben de x = 12 a x = 8
      const punta = ps.find((p) => p.tipo === "relleno");
      if (punta?.tipo !== "relleno") throw new Error("sin flecha");
      expect(Math.min(...punta.anillos[0]!.map((q) => q[0]))).toBeCloseTo(8 + 0.325, 6);
      expect(punta.anillos[0]![0]![0]).toBeLessThan(punta.anillos[0]![1]![0]);
      // Su nombre, sobre su línea y sin que la línea lo cruce
      const t = ps.find((p) => p.tipo === "texto");
      if (t?.tipo !== "texto") throw new Error("sin rótulo");
      expect(t.texto).toBe(`${id} 14×14`);
      expect(t.p[1]).toBeCloseTo(ys[0]!, 9);
      for (const p of ps) if (p.tipo === "linea") expect(p.puntos.every((q) => q[0] < t.p[0]) || p.puntos.every((q) => q[0] > t.p[0])).toBe(true);
    }
  });

  it("todas las de una planta salen, y ninguna dos veces", () => {
    for (const planta of ["CIM", "PL1", "CUB"]) {
      const de = casa.barras!.filter((b) => b.inicio.planta === planta || b.fin.planta === planta).map((b) => b.id).sort();
      const textos = replanteo(casa, undefined, planta, 50).dibujo.primitivas.flatMap((p) => (p.tipo === "texto" && p.de?.tipo === "pieza" && de.includes(p.de.id) ? [p.de.id] : []));
      expect(textos.sort()).toEqual(de);
    }
  });

  it("en el fondo de otro plano, las apartadas no se dibujan", () => {
    const r = replanteo(casa, undefined, "PL1", 50, [], () => {});
    expect(r.dibujo.primitivas.some((p) => p.de?.tipo === "pieza" && p.de.id === "D1-S2")).toBe(false);
  });
});

describe("dónde va cada barra", () => {
  const viga = [{ a: [0, 0] as Vec2, b: [4, 0] as Vec2, ancho: 0.14, z: 3 }];

  it("una cruz de San Andrés comparte línea, con una flecha en cada punta", () => {
    const f = vano([barra("X1", ["PL1", 0, 0], ["CUB", 4, 0]), barra("X2", ["PL1", 4, 0], ["CUB", 0, 0])]);
    const { inclinadas } = barrasPlanta(f, "PL1", viga);
    expect(inclinadas).toHaveLength(1);
    expect(inclinadas[0]!.barras.map((b) => b.id)).toEqual(["X1", "X2"]);
    expect([...inclinadas[0]!.sube].sort()).toEqual(["a", "b"]);
    const { dibujo } = replanteo(f, undefined, "PL1", 50);
    expect(dibujo.primitivas.some((p) => p.tipo === "texto" && p.texto === "X1 y X2 14×14")).toBe(true);
  });

  it("dos iguales en el mismo vano van en dos filas; la que no cae sobre nada se queda en su sitio", () => {
    const { inclinadas } = barrasPlanta(vano([barra("A", ["PL1", 0, 0], ["CUB", 4, 0]), barra("B", ["PL1", 0, 0], ["CUB", 4, 0]), barra("C", ["PL1", 0, 0], ["CUB", 4, 3])]), "PL1", viga);
    expect(inclinadas.map((x) => [x.barras[0]!.id, x.aparte?.fila])).toEqual([["A", 0], ["B", 1], ["C", undefined]]);
  });

  it("el lado no depende de en qué sentido se dibuja la barra", () => {
    const de = (b: Barra) => {
      const x = barrasPlanta(vano([b]), "PL1", viga).inclinadas[0]!;
      return x.aparte!.lado * Math.sign(x.b[0] - x.a[0]);
    };
    expect(de(barra("A", ["PL1", 0, 0], ["CUB", 4, 0]))).toBe(de(barra("A", ["CUB", 4, 0], ["PL1", 0, 0])));
  });

  it("en una cubierta de pares, el nudillo y el tirante quedan debajo de los pares", () => {
    const { inclinadas } = barrasPlanta(cubiertaParYNudillo(), "N1", []);
    const de = (id: string) => inclinadas.find((x) => x.barras[0]!.id === id)!;
    expect([de("PI1").aparte, de("PD1").aparte]).toEqual([undefined, undefined]);
    for (const id of ["NU1", "TI1"]) expect(de(id)).toMatchObject({ debajo: true, aparte: { lado: -1 } });
    expect(de("NU1").aparte!.fila).not.toBe(de("TI1").aparte!.fila);
  });

  it("una vertical se dibuja con su sección en las plantas de sus dos extremos", () => {
    const f = vano([barra("M", ["CIM", 2, 1], ["PL1", 2, 1], { giro: 30 })]);
    for (const [planta, sigue] of [["CIM", true], ["PL1", false]] as const) {
      expect(barrasPlanta(f, planta, []).verticales).toMatchObject([{ p: [2, 1], giro: 30, sigue }]);
      const ps = suyas(f, planta, "M");
      const anillo = ps.find((p) => p.tipo === "linea" && p.cerrada);
      if (anillo?.tipo !== "linea") throw new Error("sin sección");
      expect(anillo.puntos.reduce((s, q) => s + q[0], 0) / 4).toBeCloseTo(2, 9);
      expect(ps.some((p) => p.tipo === "texto" && p.texto === "M")).toBe(true);
    }
    // Dibujada de arriba abajo, sus ejes giran al revés
    expect(barrasPlanta(vano([barra("M", ["PL1", 2, 1], ["CIM", 2, 1], { giro: 30 })]), "PL1", []).verticales[0]!.giro).toBe(-30);
  });
});
