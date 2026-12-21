/**
 * §15 (`docs/fem3d/muros.md`): las juntas entre las zapatas corridas de dos muros. La geometría: qué
 * juntas hay y cómo se corta en ellas cada zapata, para que las dos sean una pieza sin solaparse.
 * La comprobación del bloque, frente al oráculo y en un modelo, en `corridas.test.ts`.
 */
import { describe, expect, it } from "vitest";
import type { Vec2 } from "../compilador/fisico.ts";
import { areaMomento, interseccionConvexos } from "./esquinasCorrida.ts";
import { contactosMuros, cortesMuros, type MuroCorrida } from "./juntasMuros.ts";
import { plantaCorrida } from "./plantaCorrida.ts";

const area = (anillos: readonly (readonly Vec2[])[]) => anillos.reduce((a, p) => a + Math.abs(areaMomento(p).A), 0);

/** Lo que se solapan dos plantas: la suma de las intersecciones de sus trozos convexos (y sus cuñas). */
function solape(a: ReturnType<typeof plantaCorrida>, b: ReturnType<typeof plantaCorrida>): number {
  let s = 0;
  for (const p of [...a.trozos, ...a.cunas]) for (const q of [...b.trozos, ...b.cunas]) s += Math.abs(areaMomento(interseccionConvexos(p, q)).A);
  return s;
}

const planta = (w: MuroCorrida, cortes: ReturnType<typeof cortesMuros>) => plantaCorrida(w.puntos, w.espesor, w.vuelos, cortes.get(w.id) ?? {});

describe("§15: las juntas entre muros", () => {
  it("una L de dos muros: esquina, y sus dos zapatas cortadas por el inglete son la del muro en L, sin solaparse", () => {
    for (const giro of [0, 0.4, 1.3]) {
      const R = (x: number, y: number): Vec2 => [x * Math.cos(giro) - y * Math.sin(giro), x * Math.sin(giro) + y * Math.cos(giro)];
      for (const [vi, vd] of [[0.5, 0.3], [0, 0.8], [0.6, 0]] as const) {
        const A: MuroCorrida = { id: "A", puntos: [R(0, 6), R(0, 0)], espesor: 0.3, vuelos: [[vi, vd]] };
        const B: MuroCorrida = { id: "B", puntos: [R(0, 0), R(5, 0)], espesor: 0.25, vuelos: [[vi, vd]] };
        const [c, ...mas] = contactosMuros([A, B]);
        expect(mas).toHaveLength(0);
        expect(c!.tipo).toBe("esquina");
        const cortes = cortesMuros([A, B]);
        const [pa, pb] = [planta(A, cortes), planta(B, cortes)];
        expect(solape(pa, pb)).toBeLessThan(1e-9);
        // Con el mismo espesor, la del muro en L de un muro; con dos, los dos rectángulos hasta la recta del inglete
        const L: MuroCorrida = { id: "L", puntos: [R(0, 6), R(0, 0), R(5, 0)], espesor: 0.3, vuelos: [[vi, vd], [vi, vd]] };
        const igual = { ...B, espesor: 0.3 };
        const c2 = cortesMuros([A, igual]);
        expect(area(planta(A, c2).anillos) + area(planta(igual, c2).anillos)).toBeCloseTo(area(planta(L, new Map()).anillos), 9);
      }
    }
  });

  it("una L en la que el segundo muro va al revés: la misma junta y las mismas zapatas", () => {
    const A: MuroCorrida = { id: "A", puntos: [[0, 6], [0, 0]], espesor: 0.3, vuelos: [[0.4, 0.2]] };
    const B: MuroCorrida = { id: "B", puntos: [[0, 0], [5, 0]], espesor: 0.3, vuelos: [[0.4, 0.2]] };
    // Al revés, sus vuelos se cambian de lado
    const Br: MuroCorrida = { id: "B", puntos: [[5, 0], [0, 0]], espesor: 0.3, vuelos: [[0.2, 0.4]] };
    const [c1, c2] = [cortesMuros([A, B]), cortesMuros([A, Br])];
    expect(area(planta(B, c1).anillos)).toBeCloseTo(area(planta(Br, c2).anillos), 12);
    expect(area(planta(A, c1).anillos)).toBeCloseTo(area(planta(A, c2).anillos), 12);
    expect(solape(planta(A, c2), planta(Br, c2))).toBeLessThan(1e-9);
  });

  it("una T: el muro que llega acaba en el borde de la zapata del que pasa, del lado por el que llega", () => {
    for (const lado of [1, -1]) {
      const P: MuroCorrida = { id: "P", puntos: [[-4, 0], [4, 0]], espesor: 0.3, vuelos: [[0.5, 0.7]] };
      const Q: MuroCorrida = { id: "Q", puntos: [[1, 0], [1, lado * 5]], espesor: 0.25, vuelos: [[0.3, 0.3]] };
      const [c, ...mas] = contactosMuros([P, Q]);
      expect(mas).toHaveLength(0);
      expect(c!.tipo).toBe("te");
      if (c!.tipo !== "te") return;
      expect(c!.pasa.muro).toBe("P");
      expect(c!.pasa.s).toBeCloseTo(5, 12);
      const cortes = cortesMuros([P, Q]);
      expect(cortes.has("P")).toBe(false);
      const [pp, pq] = [planta(P, cortes), planta(Q, cortes)];
      expect(solape(pp, pq)).toBeLessThan(1e-9);
      // La izquierda de P (+y) vuela 0,5 y su derecha (−y), 0,7
      const borde = 0.15 + (lado > 0 ? 0.5 : 0.7);
      expect(area(pq.anillos)).toBeCloseTo((5 - borde) * (0.25 + 0.6), 9);
    }
  });

  it("un muro que llega con su extremo dentro del espesor del otro (dibujado hasta su cara), también en T", () => {
    const P: MuroCorrida = { id: "P", puntos: [[0, 0], [8, 0]], espesor: 0.3, vuelos: [[0.4, 0.4]] };
    const Q: MuroCorrida = { id: "Q", puntos: [[3, 0.15], [3, 5]], espesor: 0.3, vuelos: [[0.3, 0.3]] };
    const [c] = contactosMuros([P, Q]);
    expect(c!.tipo).toBe("te");
    const cortes = cortesMuros([P, Q]);
    expect(solape(planta(P, cortes), planta(Q, cortes))).toBeLessThan(1e-9);
    expect(area(planta(Q, cortes).anillos)).toBeCloseTo((5 - 0.55) * 0.9, 9);
  });

  it("lo que no se une así: dos que se cruzan, uno que llega a un quiebro del otro y dos que se doblan más de 120°", () => {
    const cruz = contactosMuros([
      { id: "A", puntos: [[-3, 0], [3, 0]], espesor: 0.3 },
      { id: "B", puntos: [[0, -3], [0, 3]], espesor: 0.3 },
    ]);
    expect(cruz.map((c) => c.tipo)).toEqual(["otro"]);
    const quiebro = contactosMuros([
      { id: "A", puntos: [[0, 5], [0, 0], [5, 0]], espesor: 0.3 },
      { id: "B", puntos: [[0, 0], [-4, -4]], espesor: 0.3 },
    ]);
    expect(quiebro.map((c) => c.tipo)).toEqual(["otro"]);
    const agudo = contactosMuros([
      { id: "A", puntos: [[0, 0], [5, 0]], espesor: 0.3 },
      { id: "B", puntos: [[5, 0], [0, 1]], espesor: 0.3 },
    ]);
    expect(agudo.map((c) => c.tipo)).toEqual(["otro"]);
  });

  it("dos muros en línea, o separados, no tienen junta", () => {
    expect(
      contactosMuros([
        { id: "A", puntos: [[0, 0], [5, 0]], espesor: 0.3 },
        { id: "B", puntos: [[5, 0], [9, 0]], espesor: 0.3 },
      ]),
    ).toEqual([]);
    expect(
      contactosMuros([
        { id: "A", puntos: [[0, 0], [5, 0]], espesor: 0.3 },
        { id: "B", puntos: [[0, 1], [5, 1]], espesor: 0.3 },
      ]),
    ).toEqual([]);
  });

  it("un rectángulo de cuatro muros: cuatro esquinas y ninguna zapata pisa a otra", () => {
    const ws: MuroCorrida[] = [
      { id: "S", puntos: [[0, 0], [6, 0]], espesor: 0.3, vuelos: [[0.5, 0.2]] },
      { id: "E", puntos: [[6, 0], [6, 4]], espesor: 0.3, vuelos: [[0.5, 0.2]] },
      { id: "N", puntos: [[6, 4], [0, 4]], espesor: 0.3, vuelos: [[0.5, 0.2]] },
      { id: "O", puntos: [[0, 4], [0, 0]], espesor: 0.3, vuelos: [[0.5, 0.2]] },
    ];
    expect(contactosMuros(ws).map((c) => c.tipo)).toEqual(["esquina", "esquina", "esquina", "esquina"]);
    const cortes = cortesMuros(ws);
    const pl = ws.map((w) => planta(w, cortes));
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) expect(solape(pl[i]!, pl[j]!)).toBeLessThan(1e-9);
    // Lo mismo que el muro cerrado de una pieza
    const cerrado = plantaCorrida([[0, 0], [6, 0], [6, 4], [0, 4], [0, 0]], 0.3, ws.map((w) => w.vuelos[0]!));
    expect(pl.reduce((a, p) => a + area(p.anillos), 0)).toBeCloseTo(area([...cerrado.trozos, ...cerrado.cunas]), 9);
  });
});
