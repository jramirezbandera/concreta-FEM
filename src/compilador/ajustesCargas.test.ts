/**
 * Lo que el compilador mueve unos centímetros para unir (C2-b) no puede perder carga (`cargas/perdidas`). Dos casos
 * de los ejemplos (`docs/fem3d/ejemplos.md` §4) que daban ese error y no se podían calcular:
 * - una carga por el borde de una losa que forma una cuña de décimas de grado con el lado de un ábaco: la malla une
 *   dos puntos del borde saltándose los de en medio, y a la carga le faltaba ese trozo;
 * - un hueco dibujado contra el borde de un paño: el borde y el hueco se ajustaban cada uno por su lado, y el hueco se
 *   salía del paño.
 */
import { describe, expect, it } from "vitest";
import { compilar } from "./compilar.ts";
import type { ModeloFisico, Vec2 } from "./fisico.ts";

const errores = (m: ModeloFisico) => compilar(m).diagnosticos.filter((d) => d.severidad === "error").map((d) => `${d.codigo}: ${d.mensaje}`);
const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** Un reticular con un ábaco que pasa a la terraza de al lado, más baja de canto, con su peto por el borde. */
function terraza(): ModeloFisico {
  const pilar = (id: string, x: number, y: number, seccion: string) => ({ id, x, y, desde: "PB", hasta: "N1", seccion });
  const seccion = (id: string, b: number, h: number) => ({ id, material: "HA-25", forma: "rectangular" as const, b, h });
  return {
    plantas: [{ id: "N1", altura: null }, { id: "PB", altura: 3 }],
    materiales: [{ id: "HA-25", tipo: "hormigon", fck: 25 }],
    secciones: [seccion("P30", 0.3, 0.3), seccion("P35", 0.35, 0.35), seccion("V35x35", 0.35, 0.35), seccion("V30x20", 0.3, 0.2)],
    pilares: [pilar("P1", 0, 0, "P35"), pilar("P2", 4, 0, "P35"), pilar("P3", 0, 5, "P35"), pilar("P4", 4, 5, "P35"), pilar("P5", 0, 7.85, "P30"), pilar("P6", 4, 7.85, "P30")],
    vigas: [
      { id: "V1", planta: "N1", puntos: [[0, 0], [4, 0]], seccion: "V35x35" },
      { id: "V2", planta: "N1", puntos: [[4, 0], [4, 5.175]], seccion: "V35x35" },
      { id: "V3", planta: "N1", puntos: [[0, 5.175], [0, 0]], seccion: "V35x35" },
      { id: "V4", planta: "N1", puntos: [[4, 5.175], [4, 7.85]], seccion: "V30x20" },
      { id: "V5", planta: "N1", puntos: [[4, 7.85], [0, 7.85]], seccion: "V30x20" },
      { id: "V6", planta: "N1", puntos: [[0, 7.85], [0, 5.175]], seccion: "V30x20" },
    ],
    losas: [
      { id: "L", planta: "N1", contorno: rect(-0.175, -0.175, 4.175, 5.175), espesor: 0.35, material: "HA-25", reticular: { intereje: 0.8, nervio: 0.12, capa: 0.05, abacos: [rect(-0.175, 3.54, 0.86, 6.06), rect(3.14, 3.54, 4.175, 6.06), rect(-0.175, -0.175, 0.86, 1.46), rect(3.14, -0.175, 4.175, 1.46)] } },
      { id: "T", planta: "N1", contorno: rect(-0.175, 5.175, 4.175, 8), espesor: 0.2, material: "HA-25" },
    ],
    casos: [{ id: "CM" }],
    cargas: [{ tipo: "borde", id: "PETO", caso: "CM", losa: "T", q: [0, 0, -2.5], excepto: [{ junto: "L" }] }],
  } as ModeloFisico;
}

const mover = (m: ModeloFisico, dx: number, dy: number): ModeloFisico => {
  const v = (p: Vec2): Vec2 => [Number((p[0] + dx).toFixed(6)), Number((p[1] + dy).toFixed(6))];
  return {
    ...m,
    pilares: m.pilares!.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })),
    vigas: m.vigas!.map((x) => ({ ...x, puntos: x.puntos.map(v) })),
    losas: m.losas!.map((l) => ({ ...l, contorno: l.contorno.map(v), ...(l.reticular ? { reticular: { ...l.reticular, abacos: l.reticular.abacos!.map((a) => a.map(v)) } } : {}) })),
  };
};

/** Un forjado de viguetas entre muros y vigas, dibujado a 3 cm de sus ejes por los lados, con un hueco contra el borde. */
function hueco(x: number): ModeloFisico {
  const seccion = (id: string, b: number, h: number) => ({ id, material: "HA-25", forma: "rectangular" as const, b, h });
  return {
    plantas: [{ id: "N1", altura: null }, { id: "PB", altura: 3 }],
    materiales: [{ id: "HA-25", tipo: "hormigon", fck: 25 }],
    secciones: [seccion("P30", 0.3, 0.3), seccion("V30x35", 0.3, 0.35)],
    pilares: ([[0, 0], [3.35, 0], [0, 10.7], [3.35, 10.7], [0, 3.55], [0, 7.15]] as Vec2[]).map(([px, py], i) => ({ id: `P${i + 1}`, x: px, y: py, desde: "PB", hasta: "N1", seccion: "P30" })),
    muros: [{ id: "M", puntos: [[x, 0.5], [x, 10.2]], desde: "PB", hasta: "N1", espesor: 0.24, material: "HA-25" }],
    vigas: [
      { id: "V1", planta: "N1", puntos: [[0, 0], [3.35, 0]], seccion: "V30x35" },
      { id: "V2", planta: "N1", puntos: [[0, 10.7], [3.35, 10.7]], seccion: "V30x35" },
      { id: "V3", planta: "N1", puntos: [[0, 0], [0, 10.7]], seccion: "V30x35" },
      { id: "V4", planta: "N1", puntos: [[0, 3.55], [x, 3.55]], seccion: "V30x35" },
      { id: "V5", planta: "N1", puntos: [[0, 7.15], [x, 7.15]], seccion: "V30x35" },
      { id: "V6", planta: "N1", puntos: [[1.1, 7.15], [1.1, 3.55]], seccion: "V30x35" },
    ],
    panos: [{ id: "F", planta: "N1", contorno: rect(0, 0, x, 10.7), huecos: [[[1.1, 3.55], [x, 3.55], [x, 7.15], [1.1, 7.15]]], direccion: 0, intereje: 0.7, vigueta: { ancho: 0.12, bovedilla: 0.25, capa: 0.05, material: "HA-25" } }],
    casos: [{ id: "CM" }],
    cargas: [{ tipo: "superficie", id: "Q", caso: "CM", planta: "N1", pano: "F", q: [0, 0, -2] }],
  } as ModeloFisico;
}

describe("lo ajustado no pierde carga", () => {
  it("el peto de una terraza con el ábaco del forjado de al lado encima", () => {
    // Que los triángulos salieran nulos dependía del redondeo: con el código de antes fallaban todas menos la primera
    for (const [dx, dy] of [[0, 0], [12, 5], [7, 5], [16, 5], [17, 3]] as const) {
      const m = mover(terraza(), dx, dy);
      expect(errores(m), `${dx}, ${dy}`).toEqual([]);
      expect(compilar(m).diagnosticos.some((d) => d.codigo === "losa/ajuste" && d.ids?.includes("PETO"))).toBe(true);
    }
  });
  it("un hueco contra el borde de un paño que se ajusta: se siguen tocando", () => {
    const m = hueco(3.38);
    expect(errores(m)).toEqual([]);
    expect(compilar(m).diagnosticos.some((d) => d.codigo === "pano/ajuste")).toBe(true);
    // Sin nada que ajustar, los mismos vértices de antes
    expect(errores(hueco(3.35))).toEqual([]);
  });
});
