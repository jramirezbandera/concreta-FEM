/**
 * `docs/fem3d/muros.md` §17: cada barra del despiece de un muro sabe dónde va, los tramos se las reparten
 * sin perder ni repetir ninguna, y su número cae sobre una de ellas.
 */
import { describe, expect, it } from "vitest";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { colocarMarcas, posicionesTramo } from "./alzadoDespiece.ts";
import type { ArmadoMuro } from "./armadoMuros.ts";
import { carasMuro, conNombresDeCaras } from "./carasMuro.ts";
import { despieceMuro, type Despiece, type GeometriaDespieceMuro } from "./despieceMuros.ts";

const DATOS = { recubrimiento: 30, anclajes: { 10: [0.35, 0.5], 12: [0.4, 0.55], 16: [0.55, 0.75] } as const };
const Ø = (diametro: number, separacion: number) => ({ diametro, separacion });
const ARMADO: ArmadoMuro = {
  vertical: { izquierda: Ø(12, 200), derecha: Ø(12, 250) },
  horizontal: { izquierda: Ø(10, 200), derecha: Ø(10, 250) },
};
const R = Math.PI / 2;
const muro = (largo: number, mas: Partial<GeometriaDespieceMuro> = {}): GeometriaDespieceMuro => ({ muro: "M", espesor: 0.3, largo, alto: 3, plantas: [{ id: "N0", z: 0 }, { id: "N1", z: 3 }], huecos: [], quiebros: [], extremos: { inicio: null, fin: null }, zapata: { h: 0.5, recubrimiento: 0.05 }, ...mas });
const nucleo = muro(16, { cerrado: true, quiebros: [0, 4, 8, 12].map((s) => ({ s, giro: R })) });
const TRAMOS4: [number, number][] = [[0, 4], [4, 8], [8, 12], [12, 16]];

/** Todas las posiciones con sitio tienen uno por barra, y lo recto mide lo que dice su forma. */
function comprobarSitios(d: Despiece) {
  for (const p of d.posiciones) {
    if (p.papel === "horquillas") continue;
    expect(p.sitios, p.que).toHaveLength(p.n);
    if (p.papel === "cercos" || p.papel === "esquina" || p.forma.tramos.length > 3) continue;
    const [recto, otro = 0] = [...p.forma.tramos].sort((a, b) => b - a);
    // Doblada en una esquina, no: su sitio la recorre entera
    if (otro > 0.3) continue;
    // La forma va al centímetro
    for (const s of p.sitios!) expect(Math.abs(s.hasta - s.desde - recto!), p.que).toBeLessThanOrEqual(0.005 + 1e-9);
  }
}
/** Entre todos los tramos, las barras que hay. */
function comprobarReparto(d: Despiece, m: Parameters<typeof posicionesTramo>[1]) {
  const n = new Map<number, number>();
  m.tramos.forEach((_, i) => posicionesTramo(d, m, i).forEach((x) => n.set(x.p.marca, (n.get(x.p.marca) ?? 0) + x.n)));
  for (const p of d.posiciones) if (p.sitios) expect(n.get(p.marca), p.que).toBe(p.n);
}

describe("el sitio de cada barra y su reparto por tramos", () => {
  const casos: [string, GeometriaDespieceMuro, [number, number][], ArmadoMuro?][] = [
    ["recto", muro(6), [[0, 6]]],
    ["de 20 m, empalmado", muro(20), [[0, 20]]],
    ["en L", muro(10, { quiebros: [{ s: 5, giro: R }] }), [[0, 5], [5, 10]]],
    ["en L hacia el otro lado, con puerta junto a la esquina", muro(10, { quiebros: [{ s: 5, giro: -R }], huecos: [{ desde: 5.4, hasta: 6.4, z0: 0, z1: 2.1 }] }), [[0, 5], [5, 10]]],
    ["núcleo cerrado", nucleo, TRAMOS4],
    ["núcleo con puerta, refuerzos, dintel y cercos de borde", { ...nucleo, huecos: [{ desde: 1, hasta: 2, z0: 0, z1: 2 }] }, TRAMOS4, {
      ...ARMADO,
      cercosBorde: { diametro: 8, separacion: 100 },
      dinteles: { "M:H1": { inferior: { n: 2, diametro: 12 }, superior: { n: 3, diametro: 12 }, cercos: { diametro: 8, separacion: 150 } } },
      refuerzos: [
        { direccion: "vertical", cara: "derecha", s: [3, 4], z: [2, 3], barras: Ø(16, 200) },
        { direccion: "horizontal", cara: "derecha", s: [3, 4], z: [1, 2], barras: Ø(12, 200) },
        { direccion: "horizontal", cara: "izquierda", s: [12, 13], z: [1, 2], barras: Ø(12, 200) },
      ],
    }],
  ];
  for (const [nombre, g, tramos, a] of casos)
    it(nombre, () => {
      const d = despieceMuro(g, a ?? ARMADO, DATOS);
      comprobarSitios(d);
      comprobarReparto(d, { largo: g.largo, ...(g.cerrado ? { cerrado: true } : {}), tramos });
      // Cada número, sobre una barra suya y separado de los demás
      tramos.forEach((_, i) => {
        const ps = posicionesTramo(d, { largo: g.largo, ...(g.cerrado ? { cerrado: true } : {}), tramos }, i).filter((x) => x.barras.some((b) => b.cara !== "izquierda"));
        const ms = colocarMarcas(ps, { radio: 0.09, huecos: [] });
        expect(ms.map((m) => m.marca)).toEqual(ps.map((x) => x.p.marca).sort((x, y) => x - y));
        for (const m of ms) {
          const [t, u] = m.barra.eje === "z" ? m.en : [m.en[1], m.en[0]];
          expect(t).toBeCloseTo(m.barra.en, 9);
          expect(u).toBeGreaterThanOrEqual(m.barra.desde - 1e-9);
          expect(u).toBeLessThanOrEqual(m.barra.hasta + 1e-9);
          for (const o of ms) if (o !== m) expect(Math.hypot(o.en[0] - m.en[0], o.en[1] - m.en[1]), `${m.marca} y ${o.marca}`).toBeGreaterThan(0.18);
        }
      });
    });
});

describe("a qué tramo va cada barra", () => {
  it("la última de un refuerzo que acaba en la esquina es de su tramo, no la primera del siguiente", () => {
    const g = { ...nucleo, zapata: null };
    const d = despieceMuro(g, { ...ARMADO, refuerzos: [{ direccion: "vertical", cara: "derecha", s: [3, 4], z: [2, 3], barras: Ø(16, 200) }, { direccion: "vertical", cara: "derecha", s: [4, 5], z: [2, 3], barras: Ø(16, 200) }] }, DATOS);
    const n = (i: number) => posicionesTramo(d, { largo: 16, cerrado: true, tramos: TRAMOS4 }, i).filter((x) => x.p.papel === "refuerzo").map((x) => [x.p.origen, x.n]);
    expect(n(0)).toEqual([["refuerzos.0", 6]]);
    expect(n(1)).toEqual([["refuerzos.1", 6]]);
  });
});

describe("las esquinas", () => {
  const e = 0.15 - 0.03 - 0.005;
  const de = (d: Despiece, papel: string, cara: string) => d.posiciones.filter((p) => p.papel === papel && p.que.includes(cara));

  it("en un núcleo, la cara de fuera lleva una L por esquina y fila, con un solape en cada lado; la de dentro, ninguna", () => {
    const d = despieceMuro(nucleo, ARMADO, DATOS);
    // Por fuera (la derecha), a 250: 13 filas; el solape, 1,5 · 0,50 = 0,75
    const [l, ...otras] = de(d, "esquina", "derecha");
    expect(otras).toHaveLength(0);
    expect(l!.n).toBe(4 * 13);
    expect(l!.forma.tramos).toEqual([0.75, 0.75]);
    expect(Math.abs(l!.forma.giros[0]!)).toBeCloseTo(R, 9);
    expect(de(d, "esquina", "izquierda")).toHaveLength(0);
    // Las rectas de fuera, iguales y sin patillas: de eje a eje de las barras de las esquinas
    const h = de(d, "horizontal", "derecha");
    expect(h).toHaveLength(1);
    expect(h[0]!.forma.tramos).toHaveLength(1);
    expect(h[0]!.largo).toBeCloseTo(4 + 2 * e, 2);
    // Las de dentro cruzan hasta la cara de fuera: 0,7·0,50 − (0,115 + 0,15) = 0,085 → la patilla de 10 Ø
    const v = de(d, "horizontal", "izquierda");
    expect(v).toHaveLength(1);
    expect(v[0]!.n).toBe(4 * 16);
    expect(v[0]!.largo).toBeCloseTo(4 + 2 * e + 0.2, 2);
  });

  it("un hueco a menos de un solape de la esquina corta su lado de la L, que acaba con patilla y hace de barra", () => {
    // Giro a la derecha: por fuera, la izquierda. De la barra de la esquina (5 − e) al hueco menos el recubrimiento
    const d = despieceMuro(muro(10, { quiebros: [{ s: 5, giro: -R }], huecos: [{ desde: 5.4, hasta: 6.4, z0: 0, z1: 2.1 }] }), ARMADO, DATOS);
    const cortadas = de(d, "esquina", "izquierda").find((p) => p.forma.tramos.length === 3)!;
    expect(cortadas.forma.tramos.map((x) => Math.round(x * 1000) / 1000).sort((a, b) => a - b)).toEqual([0.1, Math.round((0.4 - 0.03 + e) * 100 + 1e-6) / 100, 0.75]);
    // En esas filas no queda una recta de 40 cm entre la esquina y el hueco
    expect(de(d, "horizontal", "izquierda").every((p) => p.largo > 1)).toBe(true);
  });

  it("dos muros en esquina: los dos llegan rectos por fuera y la pieza se cuenta en uno", () => {
    const g = (pieza: boolean) => muro(6, { extremos: { inicio: null, fin: 0.15 }, esquinas: { fin: { giro: R, pieza, otro: "N" } } });
    const [con, sin] = [true, false].map((p) => despieceMuro(g(p), ARMADO, DATOS));
    expect(de(con!, "esquina", "derecha")[0]!.n).toBe(13);
    expect(de(sin!, "esquina", "derecha")).toHaveLength(0);
    // Con o sin la pieza, la recta de fuera acaba sin patilla en la esquina
    for (const d of [con!, sin!]) expect(de(d, "horizontal", "derecha")[0]!.forma.tramos).toHaveLength(2);
  });

  it("un quiebro de menos de 30° no es una esquina: la barra se dobla y sigue", () => {
    const d = despieceMuro(muro(10, { quiebros: [{ s: 5, giro: Math.PI / 9 }] }), ARMADO, DATOS);
    expect(d.posiciones.filter((p) => p.papel === "esquina")).toHaveLength(0);
    expect(de(d, "horizontal", "izquierda")[0]!.forma.tramos).toHaveLength(4);
  });

  it("un refuerzo junto a la esquina: por fuera dobla con ella; por dentro, se ancla en la cara de enfrente", () => {
    const refuerzo = (cara: "izquierda" | "derecha") => despieceMuro(nucleo, { ...ARMADO, refuerzos: [{ direccion: "horizontal", cara, s: [3, 4], z: [1, 2], barras: Ø(12, 200) }] }, DATOS).posiciones.filter((p) => p.papel === "refuerzo");
    const [f] = refuerzo("derecha");
    expect(f!.forma.giros.some((x) => Math.abs(Math.abs(x) - R) < 1e-9)).toBe(true);
    expect(f!.sitios![0]!.hasta).toBeCloseTo(4.55, 9);
    const dentro = refuerzo("izquierda");
    expect(dentro).toHaveLength(1);
    expect(dentro[0]!.sitios![0]!.hasta).toBeCloseTo(4 + 0.15 - 0.03 - 0.006, 9);
  });
});

describe("cómo se llama cada cara", () => {
  const cuadrado = [[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]] as [number, number][];
  const base = { plantas: [{ id: "N1" }, { id: "N0" }] } as unknown as ModeloFisico;
  const w = (puntos: [number, number][]) => ({ id: "M", puntos, espesor: 0.3, desde: "N0", hasta: "N1" });
  const losa = (x0: number, x1: number) => ({ id: "L", planta: "N1", contorno: [[x0, 0], [x1, 0], [x1, 6], [x0, 6]] });

  it("en un muro cerrado, la de dentro del recinto, en los dos sentidos", () => {
    expect(carasMuro(base, w(cuadrado))).toEqual({ izquierda: "interior", derecha: "exterior" });
    expect(carasMuro(base, w([...cuadrado].reverse()))).toEqual({ izquierda: "exterior", derecha: "interior" });
  });
  it("en un núcleo en U, la de dentro, en los dos sentidos; en un muro en L o en zigzag, sin nombre", () => {
    const u: [number, number][] = [[0, 0], [0, 3], [3, 3], [3, 0]];
    expect(carasMuro(base, w(u))).toEqual({ izquierda: "exterior", derecha: "interior" });
    expect(carasMuro(base, w([...u].reverse()))).toEqual({ izquierda: "interior", derecha: "exterior" });
    expect(carasMuro(base, w([[0, 0], [0, 3], [3, 3]])).izquierda).toBe("izquierda");
    expect(carasMuro(base, w([[0, 0], [0, 3], [3, 3], [3, 6]])).izquierda).toBe("izquierda");
  });
  it("con un empuje, la de tierras; con los dos lados, sin nombre", () => {
    const empuje = (lado: string) => ({ tipo: "empuje", muro: "M", lado });
    const f = (...cargas: unknown[]) => ({ ...base, cargas }) as unknown as ModeloFisico;
    expect(carasMuro(f(empuje("derecho")), w([[0, 0], [0, 6]]))).toEqual({ izquierda: "interior", derecha: "de tierras" });
    expect(carasMuro(f(empuje("derecho"), empuje("izquierdo")), w([[0, 0], [0, 6]])).izquierda).toBe("izquierda");
  });
  it("abierto, la del forjado; con forjado a los dos lados, izquierda y derecha", () => {
    const f = (...losas: unknown[]) => ({ ...base, losas }) as unknown as ModeloFisico;
    expect(carasMuro(f(losa(0, 8)), w([[0, 0], [0, 6]]))).toEqual({ izquierda: "exterior", derecha: "interior" });
    expect(carasMuro(f(losa(-8, 8)), w([[0, 0], [0, 6]]))).toEqual({ izquierda: "izquierda", derecha: "derecha" });
  });
  it("en los textos de las comprobaciones", () => {
    expect(conNombresDeCaras("Fisuración, cara izquierda (Ø10/300)", { izquierda: "interior", derecha: "de tierras" })).toBe("Fisuración, cara interior (Ø10/300)");
    expect(conNombresDeCaras("tracciona la cara derecha", { izquierda: "interior", derecha: "de tierras" })).toBe("tracciona la cara de tierras");
  });
});
