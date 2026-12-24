/** Fase PL, PL4 (`docs/fem3d/planos.md` §13): el despiece de un pilar y el de una zapata, frente a cuentas a mano. */
import { describe, expect, it } from "vitest";
import type { ArmadoTramoPilar } from "./armado.ts";
import { despiecePilar, type ArranquePilar, type TramoDespiece } from "./despiecePilares.ts";
import { despieceZapata } from "./despieceZapatas.ts";
import { pesoBarra } from "./despieceVigas.ts";

const SOLAPES = { 12: 0.61, 16: 0.83, 20: 1.04 };
const ANCLAJES = { 12: 0.41, 16: 0.55, 20: 0.69 };
const ARMADO: ArmadoTramoPilar = { esquinas: 16, caraB: { n: 1, diametro: 12 }, cercos: { diametro: 8, separacion: 150 } };
const tramo = (clave: string, mas: Partial<TramoDespiece> = {}): TramoDespiece => ({ clave, seccion: { b: 300, h: 300 }, armado: ARMADO, altura: 3, libre: 2.7, solapes: SOLAPES, anclajes: ANCLAJES, ...mas });
const ZAPATA: ArranquePilar = { en: "la zapata", canto: 0.6, recubrimiento: 0.05 };
const largos = (xs: readonly { grupo: string; n: number; diametro: number; largo: number; que?: string }[]) => xs.map((x) => [x.grupo, x.n, x.diametro, x.largo, x.que ?? "sigue"]);

describe("PL4: el despiece de un pilar", () => {
  it("dos plantas iguales: esperas, barras con su solape y las últimas con patilla", () => {
    const d = despiecePilar([tramo("P1/N1"), tramo("P1/N2")], ZAPATA, 30);
    // De la parrilla (0,60 − 0,05) al solape de la mayor (0,83 → 0,85), con la patilla de 10 Ø
    expect(largos(d.esperas)).toEqual([["esquinas", 4, 16, 1.6, "espera"], ["caraB", 2, 12, 1.55, "espera"]]);
    expect(largos(d.tramos[0]!.barras)).toEqual([["esquinas", 4, 16, 3.85, "sigue"], ["caraB", 2, 12, 3.85, "sigue"]]);
    // 3,00 − 0,03 y su patilla: el anclaje de 0,55 no cabe en 0,27 → 0,7·0,55 − 0,27 = 0,115 → 0,20 (10 Ø, a 5 cm)
    expect(largos(d.tramos[1]!.barras)).toEqual([["esquinas", 4, 16, 3.17, "sigue"], ["caraB", 2, 12, 3.12, "sigue"]]);
    expect(d.tramos[1]!.barras.map((b) => Number(b.patilla!.toFixed(6)))).toEqual([0.2, 0.15]);
    expect(d.avisos).toEqual([]);
  });

  it("los cercos caben en el tramo libre y el acero es el de sus barras", () => {
    const d = despiecePilar([tramo("P1/N1")], ZAPATA, 30);
    const cs = d.tramos[0]!.cercos;
    expect(cs.reduce((s, c) => s + c.largo, 0)).toBeCloseTo(2.7, 6);
    const kg = new Map<number, number>();
    for (const b of [...d.esperas, ...d.tramos[0]!.barras]) kg.set(b.diametro, (kg.get(b.diametro) ?? 0) + b.n * b.largo * pesoBarra(b.diametro));
    for (const c of cs) kg.set(8, (kg.get(8) ?? 0) + c.n * c.desarrollo * pesoBarra(8));
    for (const a of d.acero) expect(a.kg).toBeCloseTo(kg.get(a.diametro)!, 9);
  });

  it("los cercos interiores, con cada cerco y en el acero", () => {
    // 60 × 30 con 3Ø16 en cada cara larga: una horquilla de 0,392 → 0,39 m en cada nivel
    const a: ArmadoTramoPilar = { esquinas: 16, caraH: { n: 3, diametro: 16 }, cercos: { diametro: 8, separacion: 150 } };
    const con = (x: Partial<ArmadoTramoPilar>) => despiecePilar([tramo("P1/N1", { seccion: { b: 300, h: 600 }, armado: { ...a, ...x } })], ZAPATA, 30);
    const [solo, sin] = [con({}), con({ interiores: { caraH: 0 } })];
    for (const c of solo.tramos[0]!.cercos) expect(c.interiores).toEqual([{ tipo: "horquilla", n: 1, desarrollo: 0.39 }]);
    expect(sin.tramos[0]!.cercos.every((c) => c.interiores === undefined)).toBe(true);
    const de8 = (d: typeof solo) => d.acero.find((x) => x.diametro === 8)!.kg;
    const n = solo.tramos[0]!.cercos.reduce((s, c) => s + c.n, 0);
    expect(de8(solo) - de8(sin)).toBeCloseTo(n * 0.39 * pesoBarra(8), 9);
  });

  it("con menos barras arriba, las que sobran acaban; con más, arrancan ancladas", () => {
    const tres = { ...ARMADO, caraB: { n: 3, diametro: 12 } };
    const menos = despiecePilar([tramo("a", { armado: tres }), tramo("b")], ZAPATA, 30).tramos[0]!;
    expect(largos(menos.barras)).toEqual([["esquinas", 4, 16, 3.85, "sigue"], ["caraB", 2, 12, 3.85, "sigue"], ["caraB", 4, 12, 3.12, "acaba"]]);
    const mas = despiecePilar([tramo("a"), tramo("b", { armado: tres })], ZAPATA, 30).tramos[0]!;
    // 0,41 → 0,45 por debajo del forjado y 0,85 de solape
    expect(largos(mas.esperas)).toEqual([["caraB", 4, 12, 1.3, "espera"]]);
  });

  it("un cambio de sección se dobla hasta canto/6; más allá, esperas propias", () => {
    const con = (desplaza: number) => despiecePilar([tramo("a", { desplaza }), tramo("b")], ZAPATA, 30).tramos[0]!;
    expect(con(0.05).barras.map((b) => b.que)).toEqual(["doblada", "doblada"]);
    expect(con(0.05).esperas).toEqual([]);
    expect(con(0.06).barras.map((b) => b.que)).toEqual(["acaba", "acaba"]);
    expect(con(0.06).esperas.reduce((s, b) => s + b.n, 0)).toBe(6);
  });

  it("sin saber lo que tiene debajo, lo dice", () => {
    const d = despiecePilar([tramo("a")], null, 30);
    expect(d.esperas).toEqual([]);
    expect(d.avisos.join()).toMatch(/esperas de su arranque no se despiezan/);
  });
});

describe("PL4: el despiece de una zapata", () => {
  const datos = { recubrimiento: 50, anclajes: { 16: 0.55, 20: 0.9 } };
  it("rectas si anclan en el vuelo; con patilla si no", () => {
    const d = despieceZapata({ x: 2, y: 2, h: 0.5, vuelosX: [0.85, 0.85], vuelosY: [0.85, 0.85] }, { inferior: { x: { diametro: 16, separacion: 200 }, y: { diametro: 20, separacion: 200 } } }, datos);
    const [x, y] = d.posiciones;
    // De 0,05 a 1,95: 1,90 m; a 20 cm, 10,5 huecos → 11 barras
    expect([x!.n, x!.largo]).toEqual([11, 1.9]);
    // 0,9 no cabe en 0,80: 0,7·0,9 − 0,80 < 0 → la mínima, 10 Ø = 0,20, en las dos puntas
    expect([y!.n, y!.largo]).toEqual([11, 2.3]);
  });
  it("la superior, con patilla de 10 Ø", () => {
    const d = despieceZapata({ x: 3, y: 2, h: 0.5, vuelosX: [1.3, 1.3], vuelosY: [0.8, 0.8] }, { superior: { x: { diametro: 16, separacion: 250 } } }, datos);
    expect(d.posiciones.map((p) => [p.papel, p.n, p.largo])).toEqual([["superior", 9, 2.9 + 2 * 0.2]]);
  });
});
