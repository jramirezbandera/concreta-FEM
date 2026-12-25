/** §8.68: por dónde se pasa con las flechas del banco de armado. */
import { describe, expect, it } from "vitest";
import { paradasDe, parteDeParada, type PorticoObra } from "./recorrido.ts";

const parte = (pieza: string, n: number, cumple = true, nombre = `vano ${n + 1}`) => ({ clave: `${pieza}/${n}`, pieza, parte: nombre, cumple });
const PORTICOS: PorticoObra[] = [
  { nombre: "P1 – P2 – P3", planta: "N1", numero: 1, vigas: ["V7", "V2"] },
  { nombre: "P4 – P5", planta: "N1", numero: 2, vigas: ["V1"] },
  { nombre: "P1 – P2", planta: "N2", numero: 1, vigas: ["V3"] },
];
const VIGAS = [parte("V1", 0), parte("V2", 0), parte("V2", 1, false), parte("V3", 0), parte("V7", 0), parte("B1", 0, true, "barra")];

describe("paradasDe", () => {
  it("las vigas, de pórtico en pórtico con el orden y el número de los planos; lo que no está en ninguno, detrás", () => {
    const x = paradasDe(VIGAS, PORTICOS);
    expect(x.map((p) => p.claves)).toEqual([["V7/0", "V2/0", "V2/1"], ["V1/0"], ["V3/0"], ["B1/0"]]);
    expect(x.map((p) => p.sitio)).toEqual(["Pórtico 1 de 2 · N1", "Pórtico 2 de 2 · N1", "Pórtico 1 de 1 · N2", "1 de 1"]);
    // Cada parte, en una parada y sólo en una
    expect(x.flatMap((p) => p.claves).sort()).toEqual(VIGAS.map((p) => p.clave).sort());
  });

  it("sin pórticos, una a una en el orden de la tabla", () => {
    expect(paradasDe([parte("P1", 0), parte("P1", 1), parte("P2", 0)]).map((x) => [x.claves[0], x.sitio])).toEqual([["P1/0", "1 de 3"], ["P1/1", "2 de 3"], ["P2/0", "3 de 3"]]);
    expect(paradasDe([])).toEqual([]);
  });

  it("al llegar se abre la que no cumple; si todas cumplen, la primera", () => {
    const x = paradasDe(VIGAS, PORTICOS);
    expect(parteDeParada(x[0]!, VIGAS)).toBe("V2/1");
    expect(parteDeParada(x[1]!, VIGAS)).toBe("V1/0");
  });
});
