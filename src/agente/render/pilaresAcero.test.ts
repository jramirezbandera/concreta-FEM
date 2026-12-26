/**
 * Los pilares de acero en planta, con la forma de su perfil (antes, todos con el rectángulo de su
 * caja, como si fueran de hormigón): una I de 12 vértices con el canto y el ancho del catálogo, girada
 * con el pilar; un tubo circular, con su hueco. Los de hormigón, como antes.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ModeloFisico, Pilar, Seccion } from "../../compilador/fisico.ts";
import { anillosPilar, fondoModelo, huellaSeccion, PlantaFisica } from "./modelo.ts";

const RAIZ = join(import.meta.dirname, "..", "..", "..");
const caja = (a: readonly (readonly number[])[]) => [Math.min(...a.map((q) => q[0]!)), Math.min(...a.map((q) => q[1]!)), Math.max(...a.map((q) => q[0]!)), Math.max(...a.map((q) => q[1]!))];

describe("pilares de acero en planta", () => {
  const perfil = { A: 239, Iy: 107200, Iz: 12620, It: 538, h: 500, b: 300, tf: 28, tw: 14.5 };
  const heb: Seccion = { id: "HEB500", material: "S275", forma: "I", perfil };
  const p: Pilar = { id: "P1", x: 2, y: 3, desde: "B", hasta: "N1", seccion: "HEB500" };

  it("una I con el canto según el giro y el ancho a 90°, en la caja de la huella", () => {
    const [a] = anillosPilar(p, heb)!;
    expect(a).toHaveLength(12);
    // Sin giro, el canto h según X y el ancho b según Y: la caja de la huella
    const h = huellaSeccion(p, heb) as { anillo: [number, number][] };
    caja(a!).forEach((v, i) => expect(v).toBeCloseTo(caja(h.anillo)[i]!, 12));
    [2 - 0.25, 3 - 0.15, 2 + 0.25, 3 + 0.15].forEach((v, i) => expect(caja(a!)[i]).toBeCloseTo(v, 12));
    expect(caja(a!)[2]! - caja(a!)[0]!).toBeCloseTo(0.5, 12);
    expect(caja(a!)[3]! - caja(a!)[1]!).toBeCloseTo(0.3, 12);
    // Girado 90°, el canto según Y
    const [g] = anillosPilar({ ...p, giro: 90 }, heb)!;
    expect(caja(g!)[2]! - caja(g!)[0]!).toBeCloseTo(0.3, 12);
    expect(caja(g!)[3]! - caja(g!)[1]!).toBeCloseTo(0.5, 12);
  });

  it("un tubo circular, con su hueco; uno de hormigón, como su huella", () => {
    const chs: Seccion = { id: "CHS", material: "S275", forma: "perfil", serie: "CHS", perfil: { A: 59.4, Iy: 4160, Iz: 4160, It: 8320, h: 244.5, b: 244.5, tf: 8, tw: 8 } };
    expect(anillosPilar(p, chs)).toHaveLength(2);
    const r: Seccion = { id: "P30", material: "H", forma: "rectangular", b: 0.3, h: 0.3 };
    expect(anillosPilar(p, r)).toEqual([(huellaSeccion(p, r) as { anillo: [number, number][] }).anillo]);
  });

  it("en el dibujo de la planta del ejemplo de acero, cada pilar con su I", () => {
    const f = JSON.parse(readFileSync(join(RAIZ, "validacion", "ejemplos", "app", "1022.json"), "utf8")).modelo as ModeloFisico;
    const pl = new PlantaFisica(f, "N3");
    const { primitivas } = fondoModelo(pl, { atenuado: false });
    const ids = new Set(pl.pilares().map((x) => x.p.id));
    const pil = primitivas.filter((x) => x.tipo === "poligono" && x.objeto && ids.has(x.objeto));
    expect(pil.length).toBe(ids.size);
    for (const x of pil) if (x.tipo === "poligono") expect(x.anillos[0]).toHaveLength(12);
  });
});
