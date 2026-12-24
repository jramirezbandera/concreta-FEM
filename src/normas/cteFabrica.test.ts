/** Fase FA: la tabla 4.4 del DB SE-F entera, y lo que sale de ella. */
import { describe, expect, it } from "vitest";
import { defectoFabrica, fabricaElastica, fkFabrica, fkTabla, morterosDe, PIEZAS_FABRICA, type PiezaFabrica } from "./cteFabrica.ts";

// Tal como está impresa en la página SE-F-11 del texto de 20 de diciembre de 2019
const OFICIAL = `
fb                      5    5    10   10   15   15   20   20   25
fm                      2,5  3,5  5    7,5  7,5  10   10   15   15
macizo-junta-delgada    -    -    3    3    3    3    3    3    3
macizo                  2    2    4    4    6    6    8    8    10
perforado               2    2    4    4    5    6    7    8    9
bloque-aligerado        2    2    3    4    5    5    6    7    8
bloque-hueco            1    1    2    3    4    4    5    6    6
`;

describe("DB SE-F, tabla 4.4", () => {
  const filas = OFICIAL.trim()
    .split("\n")
    .map((l) => l.trim().split(/\s+/));
  const numero = (t: string) => (t === "-" ? null : Number(t.replace(",", ".")));
  const [fb, fm] = [filas[0]!.slice(1).map(numero), filas[1]!.slice(1).map(numero)];

  it("es la oficial, casilla a casilla", () => {
    expect(filas.slice(2).map((f) => f[0])).toEqual([...PIEZAS_FABRICA]);
    for (const f of filas.slice(2)) f.slice(1).forEach((v, i) => expect(fkTabla(f[0] as PiezaFabrica, fb[i]!, fm[i]!), `${f[0]} ${fb[i]}/${fm[i]}`).toBe(numero(v)));
  });

  it("no inventa las casillas que no están", () => {
    for (const p of PIEZAS_FABRICA) {
      expect(fkTabla(p, 5, 5)).toBeNull();
      expect(fkTabla(p, 12, 5)).toBeNull();
    }
    expect(morterosDe("macizo-junta-delgada")).toHaveLength(7);
    expect(morterosDe("perforado")).toHaveLength(9);
  });

  it("E = 1000·fk y G = 0,4·E; la fk escrita manda", () => {
    expect(fabricaElastica({ pieza: "perforado", fb: 10, fm: 5 })).toEqual({ E: 4e6, G: 1.6e6, peso: 15 });
    expect(fkFabrica({ pieza: "perforado", fb: 10, fm: 5, fk: 3.2 })).toBe(3.2);
    expect(fkFabrica({ pieza: "perforado" })).toBeNull();
  });

  it("dice por qué unos datos no valen", () => {
    expect(defectoFabrica({ pieza: "perforado", fb: 10, fm: 5 })).toBeNull();
    expect(defectoFabrica({ pieza: "macizo", fk: 2.7 })).toBeNull();
    expect(defectoFabrica({ pieza: "adobe", fk: 1 })).toMatch(/pieza/);
    expect(defectoFabrica({ pieza: "perforado" })).toMatch(/necesita fk/);
    expect(defectoFabrica({ pieza: "macizo-junta-delgada", fb: 5, fm: 2.5 })).toMatch(/no da fk/);
    expect(defectoFabrica({ pieza: "perforado", fk: 0 })).toMatch(/fk/);
    expect(defectoFabrica({ pieza: "perforado", fk: 4, fb: Number.NaN })).toMatch(/fb/);
  });
});
