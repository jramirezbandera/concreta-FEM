import { describe, expect, it } from "vitest";
import { ejesAlzado } from "../vistas/Zona.tsx";

describe("ejesAlzado: el icono y el cursor del alzado", () => {
  it("un eje según X rotula X y Z, con la X global en su principio", () => {
    expect(ejesAlzado({ desde: [-2, 5], hasta: [18, 5] })).toEqual({ nombres: ["X", "Z"], coord: { base: -2, signo: 1 } });
  });
  it("según Y, Y; dibujado al revés, con el signo", () => {
    expect(ejesAlzado({ desde: [3, 0], hasta: [3, 12] })).toEqual({ nombres: ["Y", "Z"], coord: { base: 0, signo: 1 } });
    expect(ejesAlzado({ desde: [10, 4], hasta: [0, 4] })).toEqual({ nombres: ["−X", "Z"], coord: { base: 10, signo: -1 } });
  });
  it("un eje oblicuo o de largo nulo se queda con u", () => {
    expect(ejesAlzado({ desde: [0, 0], hasta: [5, 5] })).toBeNull();
    expect(ejesAlzado({ desde: [1, 1], hasta: [1, 1] })).toBeNull();
  });
});
