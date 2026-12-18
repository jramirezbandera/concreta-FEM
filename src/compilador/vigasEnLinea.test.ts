/**
 * Dos vigas del mismo ancho que se encuentran en un pilar casi en línea (una riostra que llega a un
 * pilar y otra que sale un poco girada, por el punto fijo de un pilar): a escuadra, las esquinas de sus
 * anchos quedaban a milímetros, menos que ε_snap y más que ε_geom, y la malla no las unía
 * (`malla/lado-perdido`, `malla/punto-perdido`; lo encontró la cimentación en el cálculo del cine, ZT).
 * Ahora se cortan a inglete y comparten sus esquinas (`anchosVigas.ts`, `enLinea`).
 *
 * Y la riostra algo inclinada que llega a una zapata de medianera con su pilar metálico enrasado en
 * el borde (P93 del cine): la junta de su ancho en la cara de la zapata iba a escuadra con el eje, la
 * esquina de la zapata se iba a ella y el borde se torcía unas micras, fuera de la cara del pilar. Ahora
 * la junta va por el borde de la losa (`juntaEnBorde`).
 *
 * Y la centradora ancha, algo inclinada, cuya cara pasa a 5 cm de la esquina del pilar al que llega
 * (P80 del cine): la esquina iba a la cara a escuadra y se apartaba unas centésimas de mm de la recta
 * de la cara del pilar, que la losa lleva como trazo exacto. Ahora va por su lado de la huella
 * (`porSuLado`, en `losas.ts`).
 */
import { describe, expect, it } from "vitest";
import { compilar } from "./compilar.ts";
import type { ModeloFisico } from "./fisico.ts";
import { modeloCalculo } from "../agente/cimentacionCalculo.ts";

/** Una losa con dos vigas de 30 que se encuentran en B: V1 de A a B y V2 de B a D, con D desplazado dy. */
function modelo(dy: number, al_reves = false): ModeloFisico {
  return {
    plantas: [
      { id: "P1", altura: null },
      { id: "C", altura: 3 },
    ],
    materiales: [{ id: "HA-25", tipo: "hormigon", fck: 25 }],
    secciones: [
      { id: "p30", material: "HA-25", forma: "rectangular", b: 0.3, h: 0.3 },
      { id: "v30", material: "HA-25", forma: "rectangular", b: 0.3, h: 0.5 },
    ],
    pilares: (
      [
        ["A", 0, 0],
        ["B", 5, 0],
        ["D", 10, dy],
        ["E", 0, 5],
        ["F", 10, 5],
      ] as const
    ).map(([id, x, y]) => ({ id, x, y, desde: "C", hasta: "P1", seccion: "p30" })),
    vigas: [
      { id: "V1", planta: "P1", puntos: [[0, 0], [5, 0]], seccion: "v30" },
      { id: "V2", planta: "P1", puntos: al_reves ? [[10, dy], [5, 0]] : [[5, 0], [10, dy]], seccion: "v30" },
    ],
    losas: [{ id: "L1", planta: "P1", contorno: [[-1, -1], [11, -1], [11, 6], [-1, 6]], espesor: 0.25, material: "HA-25" }],
    casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }],
    cargas: [],
  };
}

const errores = (f: ModeloFisico) => compilar(f).diagnosticos.filter((d) => d.severidad === "error").map((d) => d.codigo);

describe("dos vigas casi en línea en un pilar", () => {
  it("se mallan, en los dos sentidos de la segunda y a los dos lados (antes, malla/lado-perdido con 3 y 5 cm en 5 m)", () => {
    for (const dy of [0.03, 0.05, -0.05])
      for (const al_reves of [false, true]) expect([dy, al_reves, errores(modelo(dy, al_reves))]).toEqual([dy, al_reves, []]);
  });

  it("lo que ya iba no cambia: en línea, y con un giro claro (a escuadra, como siempre)", () => {
    for (const dy of [0, 0.5]) for (const al_reves of [false, true]) expect([dy, al_reves, errores(modelo(dy, al_reves))]).toEqual([dy, al_reves, []]);
  });

  it("ZT: dos riostras que llegan a una zapata casi en línea (el caso del cine)", () => {
    const f = modelo(0.05);
    const mc = modeloCalculo({
      modelo: { ...f, vigas: [], losas: [] },
      armado: {
        cimentacionEnCalculo: { balasto: 30000 },
        zapatas: { A: { B: 1.5, L: 1.5, h: 0.6 }, B: { B: 1.5, L: 1.5, h: 0.6 }, D: { B: 1.5, L: 1.5, h: 0.6 } },
        vigasCimentacion: { R1: { de: "A", a: "B", b: 0.3, h: 0.4 }, R2: { de: "B", a: "D", b: 0.3, h: 0.4 } },
      },
    });
    expect(mc.cimentacion?.vigas.size).toBe(2);
    expect(errores(mc.modelo)).toEqual([]);
  });
});

describe("la riostra inclinada que llega a una zapata de medianera con el pilar enrasado", () => {
  const caso = (dy: number, lindero: boolean) =>
    modeloCalculo({
      modelo: {
        plantas: [
          { id: "P1", altura: null },
          { id: "C", altura: 3 },
        ],
        materiales: [
          { id: "HA-25", tipo: "hormigon", fck: 25 },
          { id: "S275", tipo: "acero" },
        ],
        secciones: [
          { id: "p30", material: "HA-25", forma: "rectangular", b: 0.3, h: 0.3 },
          { id: "HEB160", material: "S275", forma: "I", perfil: { A: 54.3, Iy: 2492, Iz: 889.2, It: 31.2, h: 160, b: 160, tf: 13, tw: 8 } },
        ],
        pilares: [
          { id: "A", x: 0, y: 0, desde: "C", hasta: "P1", seccion: "p30" },
          { id: "B", x: 2.83, y: dy, desde: "C", hasta: "P1", seccion: "HEB160", giro: 90 },
        ],
        casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }],
        cargas: [],
      },
      armado: {
        cimentacionEnCalculo: { balasto: 30000 },
        zapatas: { A: { B: 1.5, L: 1.5, h: 0.6 }, B: { B: 0.65, L: 1.55, h: 0.5, ...(lindero ? { linderos: ["+x" as const] } : {}) } },
        vigasCimentacion: { R1: { de: "A", a: "B", b: 0.3, h: 0.3 } },
      },
    });

  it("se malla (antes, malla/lado-perdido en la cara del pilar con 4 cm de desnivel en 2,83 m)", () => {
    for (const dy of [0.04, -0.04, 0])
      for (const lindero of [true, false]) {
        const mc = caso(dy, lindero);
        // El pilar, enrasado con el borde de su zapata
        if (lindero) expect(Math.max(...mc.modelo.losas!.find((l) => l.id === "Z-B")!.contorno.map((q) => q[1]))).toBeCloseTo(dy + 0.08, 9);
        expect([dy, lindero, errores(mc.modelo)]).toEqual([dy, lindero, []]);
      }
  });
});

describe("la centradora ancha y algo inclinada con la cara a 5 cm de la esquina del pilar", () => {
  const caso = (dy: number, balasto: number) =>
    modeloCalculo({
      modelo: {
        plantas: [
          { id: "P1", altura: null },
          { id: "C", altura: 3 },
        ],
        materiales: [{ id: "HA-25", tipo: "hormigon", fck: 25 }],
        secciones: [
          { id: "P50x30", material: "HA-25", forma: "rectangular", b: 0.5, h: 0.3 },
          { id: "P30x50", material: "HA-25", forma: "rectangular", b: 0.3, h: 0.5 },
        ],
        pilares: [
          { id: "A", x: 0, y: 0, desde: "C", hasta: "P1", seccion: "P50x30", giro: 90 },
          { id: "B", x: 6.95, y: -dy, desde: "C", hasta: "P1", seccion: "P30x50", giro: 90, fijo: "mitad-inferior" },
        ],
        casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }],
        cargas: [],
      },
      armado: {
        cimentacionEnCalculo: { balasto },
        zapatas: { A: { B: 1.6, L: 1.6, h: 0.6 }, B: { B: 2.4, L: 1, h: 0.6, linderos: ["-y" as const], centradoras: ["A"] } },
        vigasCimentacion: { VC: { de: "B", a: "A", b: 0.4, h: 0.5 } },
      },
    });

  it("se malla (antes, malla/lado-perdido en la esquina del pilar con 27 000 y 54 000)", () => {
    for (const dy of [0.01, -0.01, 0.02])
      for (const balasto of [13500, 27000, 54000]) expect([dy, balasto, errores(caso(dy, balasto).modelo)]).toEqual([dy, balasto, []]);
  });
});
