/** Si las barras caben en un nudo (`docs/fem3d/nudos.md`), con cuentas a mano. */
import { describe, expect, it } from "vitest";
import type { ArmadoVanoViga } from "./armado.ts";
import { colocarDeLado, HOLGURA_CRUCE, perdidaMRd, revisarNudo, type BarraNudo, type CapaNudo, type EntradaNudo } from "./nudos.ts";

const barra = (id: number, v: number, d = 16, x: Partial<BarraNudo> = {}): BarraNudo => ({ id, d, v, z: 0, lo: -110, hi: 110, s: [-3000, 3000], ...x });
const capa = (u: [number, number], viga: string, z: number, vs: number[], d = 16): CapaNudo => ({ u, vigas: [viga], barras: vs.map((v, i) => barra(1000 * (u[0] ? 1 : 2) + i + (z < 0 ? 100 : 0), v, d, { z })) });
/** Un pilar con una vertical en cada esquina, a ±a. */
const esquinas = (a: number, d = 16) => () => [[-a, -a], [a, -a], [a, a], [-a, a]].map((p) => ({ p: p as [number, number], d }));

describe("de lado", () => {
  it("sin obstáculos, cada una en su sitio", () => {
    const r = colocarDeLado([barra(1, -90), barra(2, 0), barra(3, 90)], [])!;
    expect([...r.v]).toEqual([[1, -90], [2, 0], [3, 90]]);
    expect(r.desvio).toBe(0);
  });
  it("la que cae sobre una vertical se aparta los dos medios diámetros y la holgura", () => {
    const r = colocarDeLado([barra(1, 0)], [{ v: 2, d: 20 }])!;
    // Por el lado corto: -18 - 3 + 2 = -19
    expect(r.v.get(1)).toBeCloseTo(2 - (20 + 16) / 2 - HOLGURA_CRUCE, 6);
    expect(r.desvio).toBeCloseTo(19, 6);
  });
  it("entre paralelas, 25 mm libres o su diámetro", () => {
    // De eje a eje, 41 (Ø16) y 64 (Ø32): caben justas en ese ancho y no en uno menor
    for (const [d, paso] of [[16, 41], [32, 64]] as const) {
      const en = (ancho: number) => colocarDeLado([0, 1, 2].map((i) => barra(i, 0, d, { lo: -ancho / 2, hi: ancho / 2 })), []);
      expect(en(2 * paso + 0.01), `Ø${d}`).not.toBeNull();
      expect(en(2 * paso - 0.1), `Ø${d}`).toBeNull();
    }
  });
  it("dos que se empalman en el nudo pueden ir en contacto; dos que lo cruzan, no", () => {
    const [a, b] = [{ lo: -20, hi: 20 }, { s: [-4000, 300] as const }];
    const r = colocarDeLado([barra(1, 0, 16, { ...a, ...b }), barra(2, 0, 16, { ...a, s: [-300, 4000] })], [])!;
    expect(Math.abs(r.v.get(1)! - r.v.get(2)!)).toBeCloseTo(16, 6);
    expect(colocarDeLado([barra(1, 0, 16, a), barra(2, 0, 16, a)], [])).toBeNull();
  });
  it("con muchas al azar: lo que da respeta las distancias, y no se aparta más de lo que hace falta", () => {
    let semilla = 7;
    const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
    let caben = 0;
    for (let k = 0; k < 400; k++) {
      const n = 1 + Math.floor(azar() * 4);
      const bs = Array.from({ length: n }, (_, i) => barra(i, -100 + 200 * azar(), [12, 16, 20][Math.floor(azar() * 3)]!));
      const os = Array.from({ length: Math.floor(azar() * 4) }, () => ({ v: -120 + 240 * azar(), d: 16 }));
      const r = colocarDeLado(bs, os);
      if (!r) continue;
      caben++;
      const x = bs.map((b) => ({ ...b, v: r.v.get(b.id)! }));
      for (const [i, a] of x.entries()) {
        expect(a.v).toBeGreaterThanOrEqual(a.lo - 1e-3);
        expect(a.v).toBeLessThanOrEqual(a.hi + 1e-3);
        expect(Math.abs(a.v - bs[i]!.v)).toBeLessThanOrEqual(r.desvio + 1e-6);
        for (const o of os) expect(Math.abs(a.v - o.v)).toBeGreaterThanOrEqual((a.d + o.d) / 2 + HOLGURA_CRUCE - 1e-3);
        for (const b of x.slice(i + 1)) expect(Math.abs(a.v - b.v)).toBeGreaterThanOrEqual(Math.max(25, a.d, b.d) + (a.d + b.d) / 2 - 1e-3);
      }
      // Una sola barra: el mínimo se sabe por fuerza bruta
      if (n === 1) {
        const libre = (v: number) => Math.abs(v) <= 110 && os.every((o) => Math.abs(v - o.v) >= (bs[0]!.d + o.d) / 2 + HOLGURA_CRUCE);
        const minimo = Math.min(...Array.from({ length: 2201 }, (_, i) => -110 + i / 10).filter(libre).map((v) => Math.abs(v - bs[0]!.v)));
        expect(r.desvio).toBeLessThanOrEqual(minimo + 0.5);
      }
    }
    expect(caben).toBeGreaterThan(150);
  });
  it("lo que dice que no cabe, no cabe en ningún orden (fuerza bruta a 2 mm, tres barras iguales)", () => {
    let semilla = 11;
    const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
    let no = 0;
    for (let k = 0; k < 120; k++) {
      const bs = [0, 1, 2].map((i) => barra(i, 0, 16, { lo: -75, hi: 75 }));
      const os = Array.from({ length: 4 }, () => ({ v: -80 + 160 * azar(), d: 16 }));
      if (colocarDeLado(bs, os)) continue;
      no++;
      const sitios = Array.from({ length: 76 }, (_, i) => -75 + 2 * i).filter((v) => os.every((o) => Math.abs(v - o.v) >= 16 + HOLGURA_CRUCE));
      const cabe = sitios.some((a) => sitios.some((b) => b >= a + 41 && sitios.some((c) => c >= b + 41)));
      expect(cabe).toBe(false);
    }
    expect(no).toBeGreaterThan(10);
  });
});

describe("el nudo", () => {
  const e = (x: Partial<EntradaNudo> = {}): EntradaNudo => ({ superior: [capa([1, 0], "V1", 1000, [-90, 90])], inferior: [], verticales: esquinas(120), ...x });
  it("una viga sola no baja", () => {
    const r = revisarNudo(e());
    expect(r.estado).toBe("cabe");
    expect(r.capas[0]).toMatchObject({ baja: 0, orden: 0, cabe: true });
  });
  it("dos vigas a la misma altura: una entra lo que mide la otra, hacia dentro en cada cara", () => {
    const r = revisarNudo(e({ superior: [capa([1, 0], "V1", 1000, [-90, 90], 16), capa([0, 1], "V2", 998, [-90, 90], 20)], inferior: [capa([1, 0], "V1", -1000, [-90, 90], 16), capa([0, 1], "V2", -998, [-90, 90], 20)] }));
    expect(r.estado).toBe("cabe");
    for (const cara of ["superior", "inferior"] as const) {
      const [a, b] = r.capas.filter((c) => c.cara === cara).sort((x, y) => x.orden - y.orden);
      const [z, w] = [a!.barras[0]!, b!.barras[0]!];
      expect(Math.abs(z.z - w.z)).toBeCloseTo(18, 6);
      expect(Math.sign(z.z) * (z.z - w.z)).toBeGreaterThan(0);
      expect(b!.bajo).toEqual(a!.vigas);
    }
  });
  it("si una va inclinada, la distancia basta en la barra más apartada", () => {
    // 30 % de pendiente y barras de la otra a ±90: 27 mm más que los 16 del cruce
    const r = revisarNudo(e({ superior: [capa([1, 0], "V1", 1000, [-90, 90]), { ...capa([0, 1], "V2", 1000, [-90, 90]), pendiente: 0.3 }] }));
    const [a, b] = r.capas.map((c) => c.barras[0]!.z);
    expect(Math.abs(a! - b!)).toBeCloseTo(16 + 0.3 * 90, 6);
  });
  it("pasa por dentro la que menos sufre, y si las dos dejan de cumplir el nudo queda justo", () => {
    const capas = [capa([1, 0], "V1", 1000, [-90, 90]), capa([0, 1], "V2", 1000, [-90, 90])];
    const con = (ap: Record<string, number>) => revisarNudo(e({ superior: capas, perdida: (c, _, b) => ({ clave: `${c.vigas[0]}/1`, antes: ap[c.vigas[0]!]!, despues: ap[c.vigas[0]!]! * (1 + b / 400) }) }));
    expect(con({ V1: 0.99, V2: 0.6 }).capas.find((c) => c.baja > 0)!.vigas).toEqual(["V2"]);
    expect(con({ V1: 0.6, V2: 0.99 }).capas.find((c) => c.baja > 0)!.vigas).toEqual(["V1"]);
    expect(con({ V1: 0.6, V2: 0.99 }).estado).toBe("cabe");
    expect(con({ V1: 0.99, V2: 0.99 }).estado).toBe("justa");
    // Lo que ya no cumplía no es cosa del nudo
    expect(con({ V1: 1.2, V2: 1.3 }).estado).toBe("cabe");
  });
  it("si no caben, lo dice y cuántas sí", () => {
    // Entre verticales a ±45, Ø16: quedan 2·(45 − 19) = 52 mm para los ejes: dos barras, y fuera ninguna (los cercos, a ±40)
    const c = { u: [1, 0] as const, vigas: ["V1"], barras: [-30, 0, 30].map((v, i) => barra(i, v, 16, { lo: -40, hi: 40 })) };
    const r = revisarNudo(e({ superior: [c], verticales: esquinas(45) }));
    expect(r.estado).toBe("no-cabe");
    expect(r.capas[0]).toMatchObject({ cabe: false, n: 3, caben: 2 });
    // La que sobra, en segunda capa: 16 + 25 = 41 mm más adentro una de tres, 13,7 mm de media
    let baja = 0;
    const s = revisarNudo(e({ superior: [c], verticales: esquinas(45), perdida: (_c, _k, b) => ((baja = b), { clave: "V1/0", antes: 0.9, despues: 0.95 }) }));
    expect(baja).toBeCloseTo(41 / 3, 6);
    expect(s.capas[0]!.segundaCapa).toEqual({ clave: "V1/0", antes: 0.9, despues: 0.95 });
  });
  it("la patilla de una viga estorba a la otra", () => {
    const con = (pata: boolean) => revisarNudo(e({ verticales: () => [], superior: [{ u: [1, 0], vigas: ["V1"], barras: [barra(1, 0, 16, { z: 1000, s: [0, 3000], ...(pata ? { pata: { p: [0, 0], z: [700, 1000] } } : {}) })] }, capa([0, 1], "V2", 900, [0])] }));
    expect(con(false).capas.find((c) => c.vigas[0] === "V2")!.desvio).toBe(0);
    expect(con(true).capas.find((c) => c.vigas[0] === "V2")!.desvio).toBeCloseTo(19, 6);
  });
});

describe("lo que se pierde de resistencia", () => {
  const a = { inferior: { n: 3, diametro: 16 }, superior: { n: 2, diametro: 16 }, superiorInicio: { n: 4, diametro: 16 }, superiorFin: { n: 4, diametro: 16 }, cercos: { diametro: 8, separacion: 150 } } as ArmadoVanoViga;
  it("es casi lo que se pierde de brazo", () => {
    const g = { b: 300, h: 500, fck: 25 };
    // d = 500 − 30 − 8 − 8 = 454; x·0,8 = As·fyd/(b·fcd) = 804·434,8/(300·16,67) = 69,9 → z = 419
    const r = perdidaMRd(g, a, "inicio", "superior", 16)!;
    expect(r).toBeGreaterThan(419 / 403 - 0.01);
    expect(r).toBeLessThan(419 / 403 + 0.01);
    expect(perdidaMRd(g, a, "inicio", "superior", 0)).toBeCloseTo(1, 9);
  });
  it("en una viga plana pesa más", () => {
    expect(perdidaMRd({ b: 300, h: 300, fck: 25 }, a, "fin", "superior", 16)!).toBeGreaterThan(perdidaMRd({ b: 300, h: 500, fck: 25 }, a, "fin", "superior", 16)!);
  });
});
