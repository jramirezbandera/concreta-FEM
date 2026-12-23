/** Fase PL, PL3: el despiece de los refuerzos de una losa, contra cuentas hechas a mano. */
import { describe, expect, it } from "vitest";
import type { Vec2 } from "../compilador/fisico.ts";
import type { RefuerzoForjado } from "./armado.ts";
import { despieceLosa, type EntornoLosa } from "./despieceLosas.ts";
import { pesoBarra } from "./despieceVigas.ts";
import { getFyd } from "./concreta/data/materials.ts";
import { computeAnchorage, fctmAdherencia } from "./concreta/lib/calculations/rcSlabs.ts";

const caja = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const LOSA: EntornoLosa = { region: { contorno: caja(0, 0, 6, 5), huecos: [] }, canto: 0.25, fck: 25, vecinas: [], apoyos: [] };
const refuerzo = (armadura: RefuerzoForjado["armadura"], s: [number, number], t: [number, number], barras: RefuerzoForjado["barras"]): RefuerzoForjado => ({ armadura, s, t, barras });
const uno = (e: Partial<EntornoLosa>, r: RefuerzoForjado) => {
  const d = despieceLosa({ refuerzos: [r] }, { ...LOSA, ...e }, { recubrimiento: 30, fyk: 500 } as never);
  return { r: d.refuerzos[0]!, d };
};
const lb = (o: number, cara: "inf" | "sup", h = 250) => computeAnchorage(o, fctmAdherencia(25), getFyd(500), cara, h).lb_rqd / 1000;
const alza = (x: number) => Math.ceil(x / 0.05 - 1e-6) * 0.05;
const S12 = { diametro: 12, separacion: 200 };

describe("despiece de los refuerzos de una losa", () => {
  it("dentro de la losa, recta y como está; a una separación, el ancho entre ella al alza", () => {
    const { r, d } = uno({}, refuerzo("x-sup", [2, 4.4], [1, 2.1], S12));
    // 1,10 m a 20 cm: 6 barras, centradas en el ancho
    expect(r.lineas.map((l) => l.t)).toEqual([0, 1, 2, 3, 4, 5].map((i) => expect.closeTo(1 + ((i + 0.5) * 1.1) / 6, 9)));
    for (const l of r.lineas) expect(l.tramos).toEqual([{ s: [2, 4.4], patillas: [0, 0], largo: expect.closeTo(2.4, 9) }]);
    expect(r.n).toBe(6);
    expect(r.kg).toBeCloseTo(6 * 2.4 * pesoBarra(12), 9);
    expect(d.acero).toBeCloseTo(r.kg, 9);
    expect(d.avisos).toEqual([]);
  });

  it("en un borde con viga: hasta el recubrimiento y con lo que le falta de anclaje en la patilla", () => {
    // Viga de 30 × 40 con su eje en el borde de la losa: de −0,15 a 0,15
    const { r } = uno({ apoyos: [{ anillo: caja(-0.15, 0, 0.15, 5), canto: 0.4 }] }, refuerzo("x-sup", [0, 1.5], [2, 3], S12));
    const patilla = alza(Math.max(0.7 * lb(12, "sup") - 0.27, 0.12));
    expect(patilla).toBeGreaterThan(0.12);
    const z = r.lineas[0]!.tramos[0]!;
    expect(z.s).toEqual([expect.closeTo(-0.12, 9), 1.5]);
    expect(z.patillas).toEqual([expect.closeTo(patilla, 9), 0]);
    expect(z.largo).toBeCloseTo(1.62 + patilla, 9);
    // La que se queda a menos de 15 cm de la cara de la viga entra en ella
    expect(uno({ apoyos: [{ anillo: caja(-0.15, 0, 0.15, 5), canto: 0.4 }] }, refuerzo("x-inf", [0.25, 1.5], [2, 3], S12)).r.lineas[0]!.tramos[0]!.s[0]).toBeCloseTo(-0.12, 9);
    expect(uno({ apoyos: [{ anillo: caja(-0.15, 0, 0.15, 5), canto: 0.4 }] }, refuerzo("x-inf", [0.35, 1.5], [2, 3], S12)).r.lineas[0]!.tramos[0]!.s[0]).toBeCloseTo(0.35, 9);
  });

  it("si la patilla no cabe en el canto, la que cabe, y se avisa", () => {
    const { r, d } = uno({ apoyos: [{ anillo: caja(-0.1, 0, 0.1, 5), canto: 0.25 }] }, refuerzo("x-sup", [0, 2], [2, 3], { diametro: 20, separacion: 200 }));
    const pide = alza(0.7 * lb(20, "sup") - 0.17);
    expect(pide).toBeGreaterThan(0.19);
    expect(r.lineas[0]!.tramos[0]!.patillas[0]).toBeCloseTo(0.15, 9);
    expect(d.avisos).toEqual([{ armadura: "x-sup", texto: `las barras Ø20 superiores que acaban en un borde piden una patilla de ${Math.round(100 * pide)} cm para anclarse y en el canto cabe una de 15.` }]);
  });

  it("en un borde libre, con la patilla mínima la superior y recta la inferior", () => {
    expect(uno({}, refuerzo("y-sup", [0, 1], [2, 3], S12)).r.lineas[0]!.tramos[0]).toEqual({ s: [expect.closeTo(0.03, 9), 1], patillas: [expect.closeTo(0.15, 9), 0], largo: expect.closeTo(1.12, 9) });
    expect(uno({}, refuerzo("y-inf", [0, 1], [2, 3], S12)).r.lineas[0]!.tramos[0]).toEqual({ s: [expect.closeTo(0.03, 9), 1], patillas: [0, 0], largo: expect.closeTo(0.97, 9) });
  });

  it("si la losa sigue al otro lado de la viga, recta hasta anclarse desde su cara", () => {
    const { r } = uno({ vecinas: [{ contorno: caja(-6, 0, 0, 5), huecos: [] }], apoyos: [{ anillo: caja(-0.15, 0, 0.15, 5), canto: 0.4 }] }, refuerzo("x-sup", [0, 1.5], [2, 3], S12));
    expect(r.lineas[0]!.tramos[0]!.s[0]).toBeCloseTo(0.15 - alza(lb(12, "sup")), 9);
    expect(r.lineas[0]!.tramos[0]!.patillas).toEqual([0, 0]);
    // Una viga que va a lo largo de la barra no cambia dónde se ancla
    const conOtra = uno({ vecinas: [{ contorno: caja(-6, 0, 0, 5), huecos: [] }], apoyos: [{ anillo: caja(-0.15, 0, 0.15, 5), canto: 0.4 }, { anillo: caja(-6, 2, 6, 3), canto: 0.4 }] }, refuerzo("x-sup", [0, 1.5], [2, 3], S12));
    expect(conOtra.r.lineas).toEqual(r.lineas);
  });

  it("un hueco la corta en dos, y las dos cuentan", () => {
    const { r } = uno({ region: { contorno: caja(0, 0, 6, 5), huecos: [caja(2.5, 1, 3.5, 4)] } }, refuerzo("x-inf", [1, 5], [2, 3], S12));
    expect(r.lineas[0]!.tramos.map((z) => z.s)).toEqual([[1, expect.closeTo(2.47, 9)], [expect.closeTo(3.53, 9), 5]]);
    expect(r.n).toBe(2 * 5);
    // El trozo corto de un lado del hueco, de 1 m
    const corto = uno({ region: { contorno: caja(0, 0, 6, 5), huecos: [caja(2.5, 1, 3.5, 4)] } }, refuerzo("x-inf", [2.1, 5], [2, 3], S12)).r;
    expect(corto.lineas[0]!.tramos[0]!.s).toEqual([expect.closeTo(1.5, 9), expect.closeTo(2.47, 9)]);
  });

  it("las que doblan en un pilar y las de la viga en que está, iguales", () => {
    const { r } = uno({ apoyos: [{ anillo: caja(-0.15, 0, 0.15, 5), canto: 0.4 }, { anillo: caja(-0.2, 2.3, 0.2, 2.7), canto: Infinity }] }, refuerzo("x-sup", [0, 1.5], [1.5, 3.5], S12));
    expect(new Set(r.lineas.map((l) => JSON.stringify(l.tramos))).size).toBe(1);
    expect(r.lineas[0]!.tramos[0]!.s[0]).toBeCloseTo(-0.12, 9);
  });

  it("más de 12 m, en piezas iguales que se solapan", () => {
    const { r } = uno({ region: { contorno: caja(0, 0, 30, 5), huecos: [] } }, refuerzo("x-inf", [1, 26], [2, 3], S12));
    const z = r.lineas[0]!.tramos[0]!;
    const solape = alza(1.5 * lb(12, "inf"));
    expect(r.solape).toBeCloseTo(solape, 9);
    expect(z.piezas).toHaveLength(3);
    const L = alza((25 + 2 * solape) / 3);
    for (const [a, b] of z.piezas!) expect(b - a).toBeCloseTo(L, 9);
    expect(z.piezas![0]![0]).toBeCloseTo(1, 9);
    expect(z.piezas![2]![1]).toBeCloseTo(26, 9);
    for (const i of [0, 1]) expect(z.piezas![i]![1] - z.piezas![i + 1]![0]).toBeGreaterThanOrEqual(solape - 1e-9);
    expect(z.largo).toBeCloseTo(3 * L, 9);
  });

  it("por nervio, las suyas en el eje de cada uno; y en una losa inclinada, el largo real", () => {
    const n = { nervios: { x: [0.4, 1.2], y: [0.5, 1.3, 2.1, 2.9] } };
    const { r } = uno(n, refuerzo("x-inf", [2, 4], [0.9, 2.5], { diametro: 12, n: 2 }));
    expect(r.lineas.map((l) => l.t)).toEqual([1.3, 2.1]);
    expect([r.porLinea, r.n]).toEqual([2, 4]);
    expect(uno({ ...n, escala: { x: 1.25, y: 1 } }, refuerzo("x-inf", [2, 4], [0.9, 2.5], { diametro: 12, n: 2 })).r.largos).toEqual([2.5, 2.5]);
  });

  it("girar la losa con todo lo suyo no cambia las barras", () => {
    const g = (p: Vec2): Vec2 => [p[0] * Math.cos(0.5) - p[1] * Math.sin(0.5), p[0] * Math.sin(0.5) + p[1] * Math.cos(0.5)];
    const apoyos = [{ anillo: caja(-0.15, 0, 0.15, 5), canto: 0.4 }];
    const r = refuerzo("x-sup", [0, 1.5], [2, 3], S12);
    const a = uno({ apoyos }, r).r;
    const b = uno({ region: { contorno: LOSA.region.contorno.map(g), huecos: [] }, eje1: (0.5 * 180) / Math.PI, apoyos: apoyos.map((x) => ({ ...x, anillo: x.anillo.map(g) })) }, r).r;
    expect([b.n, ...b.largos, b.kg]).toEqual([a.n, ...a.largos, a.kg].map((x) => expect.closeTo(x, 6)));
  });
});
