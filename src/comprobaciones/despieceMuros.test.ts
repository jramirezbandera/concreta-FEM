/**
 * MU5 (`docs/fem3d/muros.md` §16): el despiece del muro y de su zapata corrida, frente a cuentas a mano.
 */
import { describe, expect, it } from "vitest";
import { pesoBarra } from "./despieceVigas.ts";
import { cruzaEspera, despieceCorrida, despieceMuro, type Despiece, type GeometriaDespieceMuro, type PosicionDespiece } from "./despieceMuros.ts";
import type { ArmadoMuro } from "./armadoMuros.ts";

const ANCLAJES = { 10: [0.35, 0.5], 12: [0.4, 0.55], 16: [0.55, 0.75] } as const;
const DATOS = { recubrimiento: 30, anclajes: ANCLAJES };
const ARMADO: ArmadoMuro = {
  vertical: { izquierda: { diametro: 12, separacion: 200 }, derecha: { diametro: 12, separacion: 200 } },
  horizontal: { izquierda: { diametro: 10, separacion: 200 }, derecha: { diametro: 10, separacion: 200 } },
};
const recto = (L = 6, H = 3): GeometriaDespieceMuro => ({ muro: "M", espesor: 0.3, largo: L, alto: H, plantas: [{ id: "N0", z: 0 }, { id: "N1", z: H }], huecos: [], quiebros: [], extremos: { inicio: null, fin: null }, zapata: { h: 0.5, recubrimiento: 0.05 } });
const de = (d: Despiece, papel: PosicionDespiece["papel"], que?: RegExp) => d.posiciones.filter((p) => p.papel === papel && (!que || que.test(p.que)));
const suma = (d: Despiece, papel: PosicionDespiece["papel"], que?: RegExp) => de(d, papel, que).reduce((t, p) => t + p.n, 0);

describe("D1: los cercos de borde de una pantalla (NCSE-02, figura 4.21; auditoría NCSE-02, 2)", () => {
  const malla = { izquierda: { diametro: 12, separacion: 150 }, derecha: { diametro: 12, separacion: 150 } };
  const a: ArmadoMuro = { vertical: malla, horizontal: malla, cercosBorde: { diametro: 8, separacion: 80 } };
  const g = (huecos: GeometriaDespieceMuro["huecos"] = []): GeometriaDespieceMuro => ({ ...recto(5, 6), plantas: [{ id: "N0", z: 0 }, { id: "N1", z: 3 }, { id: "N2", z: 6 }], zapata: null, huecos });
  const borde = (h?: GeometriaDespieceMuro["huecos"]) => {
    const d = despieceMuro(g(h), a, DATOS);
    return { filas: d.posiciones.filter((p) => p.origen === "cercosBorde").map((p) => ({ n: p.n, ancho: /de (\d,\d+) m/.exec(p.que)![1] })), avisos: d.avisos.filter((x) => /borde/.test(x)) };
  };
  // Cercos cada 80 mm de 0 a z (con los dos de las puntas)
  const filas = (z: number) => Math.ceil(z / 0.08 - 1e-9) + 1;

  it("un muro ciego de 5 m: los dos bordes de h/5 = 1,00 m, hasta h = 5 m", () => {
    expect(borde()).toEqual({ filas: [{ n: 2 * filas(5), ancho: "1,00" }], avisos: [] });
  });

  it("una ventana que no llega al arranque no parte la pantalla: los mismos bordes, y se dice que la figura no la cubre", () => {
    const r = borde([{ desde: 2, hasta: 3, z0: 3.5, z1: 5.5 }]);
    expect(r.filas).toEqual([{ n: 2 * filas(5), ancho: "1,00" }]);
    expect(r.avisos).toHaveLength(1);
    // Por encima de lo confinado (5 m), no afecta
    expect(borde([{ desde: 2, hasta: 3, z0: 5, z1: 5.8 }])).toEqual(borde());
  });

  it("una puerta desde el arranque: dos pantallas de 2 m, con sus cuatro bordes de 0,40 hasta 2 m", () => {
    const r = borde([{ desde: 2, hasta: 3, z0: 0, z1: 2.1 }]);
    expect(r).toEqual({ filas: [{ n: 4 * filas(2), ancho: "0,40" }], avisos: [] });
    // La puerta de la planta de arriba, sobre la de abajo, no añade nada
    expect(borde([{ desde: 2, hasta: 3, z0: 0, z1: 2.1 }, { desde: 2, hasta: 3, z0: 3, z1: 5.1 }])).toEqual(r);
  });

  it("una ventana que corta el borde: los cercos que caen en ella no se cuentan, y se avisa", () => {
    const r = borde([{ desde: 0.5, hasta: 1.5, z0: 1, z1: 2 }]);
    // En el borde izquierdo, sin los que caen dentro de 1 a 2 m
    const paso = 5 / (filas(5) - 1);
    const dentro = Array.from({ length: filas(5) }, (_, i) => i * paso).filter((z) => z > 1 && z < 2).length;
    expect(r.filas[0]!.n).toBe(2 * filas(5) - dentro);
    expect(r.avisos).toHaveLength(1);
  });
});

describe("MU5: el despiece del muro", () => {
  it("un muro recto de una planta: verticales con su patilla en la cabeza, esperas en la zapata y horizontales de punta a punta", () => {
    const d = despieceMuro(recto(), ARMADO, DATOS);
    // Verticales: de 0,03 a 5,97 cada 0,20 → 31 por cara; de la base a la cabeza menos el recubrimiento, con 10 Ø (0,15) arriba
    const v = de(d, "vertical", /izquierda/);
    expect(v).toHaveLength(1);
    expect(v[0]!.n).toBe(31);
    expect([...v[0]!.forma.tramos].map((x) => Math.round(x * 1000) / 1000).sort((a, b) => a - b)).toEqual([0.15, 2.97]);
    expect(v[0]!.largo).toBeCloseTo(3.12, 9);
    // Esperas: recto en la zapata 0,45 ≥ lb 0,40 → la pata mínima (0,15); arriba, el solape 1,5·0,40 = 0,60
    const e = de(d, "espera", /izquierda/);
    expect(e[0]!.n).toBe(31);
    expect(e[0]!.largo).toBeCloseTo(0.15 + 0.45 + 0.6, 9);
    // Horizontales: de 0,03 a 2,97 cada 0,20 → 16 filas; de 0,03 a 5,97 con 10 Ø (0,10) en cada punta
    const h = de(d, "horizontal", /izquierda/);
    expect(h).toHaveLength(1);
    expect(h[0]!.n).toBe(16);
    expect(h[0]!.largo).toBeCloseTo(5.94 + 0.2, 9);
    // La medición: cada fila, n · largo · kg/m; el total, la suma
    for (const f of d.medicion) expect(f.kg).toBeCloseTo(f.n * f.largo * pesoBarra(f.diametro), 9);
    expect(d.acero.total).toBeCloseTo(d.medicion.reduce((t, f) => t + f.kg, 0), 9);
    expect(suma(d, "vertical")).toBe(62);
  });

  it("la patilla de las esperas cruza por debajo del muro si cabe antes del borde de la zapata", () => {
    const rec = { muro: 0.04, zapata: 0.05 };
    // Muro de 30: con vuelo caben 0,30 − 0,04 + 0,40 − 0,05 = 0,61; contra el lindero, 0,21
    expect(cruzaEspera(0.61, 0.3, 0.4, rec)).toBe(true);
    expect(cruzaEspera(0.62, 0.3, 0.4, rec)).toBe(false);
    expect(cruzaEspera(0.21, 0.3, 0, rec)).toBe(true);
    expect(cruzaEspera(0.25, 0.3, 0, rec)).toBe(false);
  });

  it("dos plantas: la vertical de abajo sube su solape por encima del forjado; sin zapata, no hay esperas y se dice", () => {
    const g: GeometriaDespieceMuro = { ...recto(6, 6), plantas: [{ id: "N0", z: 0 }, { id: "N1", z: 3 }, { id: "N2", z: 6 }], zapata: null };
    const d = despieceMuro(g, ARMADO, DATOS);
    expect(de(d, "espera")).toHaveLength(0);
    expect(d.avisos.some((x) => /esperas/.test(x))).toBe(true);
    const [abajo] = de(d, "vertical", /izquierda, N0 → N1/);
    expect(abajo!.largo).toBeCloseTo(3 + 0.6, 9);
    const [arriba] = de(d, "vertical", /izquierda, N1 → N2/);
    expect(arriba!.largo).toBeCloseTo(6 - 0.03 - 3 + 0.15, 9);
  });

  it("un muro de 20 m: las horizontales se empalman en dos piezas con su solape (1,5·lb de la cara superior)", () => {
    const d = despieceMuro(recto(20), ARMADO, DATOS);
    const h = de(d, "horizontal", /izquierda/);
    // Dos piezas iguales (una al revés de la otra): (19,94 + 0,75)/2 a lo largo, más la patilla de su punta
    expect(h).toHaveLength(1);
    expect(h[0]!.n).toBe(2 * 16);
    expect(Math.abs(h[0]!.largo - ((19.94 + 0.75) / 2 + 0.1))).toBeLessThanOrEqual(0.0051);
    expect(h[0]!.largo).toBeLessThanOrEqual(12);
  });

  it("un muro en L: rectas por tramo; las de dentro cruzan y se anclan, y las de fuera se solapan con una pieza en L", () => {
    const g: GeometriaDespieceMuro = { ...recto(10), quiebros: [{ s: 5, giro: Math.PI / 2 }] };
    const d = despieceMuro(g, ARMADO, DATOS);
    const e = 0.15 - 0.03 - 0.005;
    const [izq] = de(d, "horizontal", /izquierda/);
    const [der] = de(d, "horizontal", /derecha/);
    // De la punta libre (3 cm) a la cara de fuera del otro tramo, con patilla de 10 cm en las dos puntas
    expect(izq!.largo).toBeCloseTo(5 - 0.03 + e + 0.2, 1);
    expect(izq!.forma.tramos).toHaveLength(3);
    // La de fuera, igual de larga y sin patilla en la esquina
    expect(der!.largo).toBeCloseTo(5 - 0.03 + e + 0.1, 1);
    expect(der!.forma.tramos).toHaveLength(2);
    // La pieza: un solape (1,5 · 0,50) por lado, una por cada fila de una cara
    const [l] = de(d, "esquina");
    expect(l!.forma.tramos).toEqual([0.75, 0.75]);
    expect(l!.n).toBe(suma(d, "horizontal", /derecha/) / 2);
  });

  it("una junta con otro muro: las horizontales llegan a su cara de fuera", () => {
    const d = despieceMuro({ ...recto(), extremos: { inicio: 0.15, fin: null } }, ARMADO, DATOS);
    const [h] = de(d, "horizontal", /izquierda/);
    expect(h!.largo).toBeCloseTo(5.97 + 0.15 - 0.03 + 0.2, 9);
  });

  it("una puerta: las verticales que caen en ella arrancan en su dintel, sin esperas; las horizontales, a sus dos lados", () => {
    const g: GeometriaDespieceMuro = { ...recto(), huecos: [{ desde: 2, hasta: 3, z0: 0, z1: 2.1 }] };
    const d = despieceMuro(g, ARMADO, DATOS);
    // De las 31 verticales, las de s = 2,03 … 2,83 (5) caen en la puerta
    const v = de(d, "vertical", /izquierda/);
    const cortadas = v.find((p) => p.forma.tramos.length === 3)!;
    expect(cortadas.n).toBe(5);
    expect(cortadas.largo).toBeCloseTo(0.15 + (2.97 - 2.13) + 0.15, 9);
    expect(suma(d, "espera", /izquierda/)).toBe(26);
    // Las filas por debajo de 2,10 (11), en dos trozos: de 0,03 a 1,97 y de 3,03 a 5,97
    const h = de(d, "horizontal", /izquierda/);
    expect(suma(d, "horizontal", /izquierda/)).toBe(16 - 11 + 2 * 11);
    expect(h.map((p) => p.largo).sort((a, b) => a - b)).toEqual([1.94 + 0.2, 2.94 + 0.2, 5.94 + 0.2].map((x) => Math.round(x * 100) / 100));
  });

  it("un muro cerrado (un núcleo de 4 × 4): cuatro rectas por fila y cara, y cuatro piezas en L por fuera", () => {
    const g: GeometriaDespieceMuro = { ...recto(16), cerrado: true, quiebros: [4, 8, 12, 16].map((s) => ({ s, giro: Math.PI / 2 })), extremos: { inicio: null, fin: null } };
    const d = despieceMuro(g, ARMADO, DATOS);
    const e = 0.15 - 0.03 - 0.005;
    const total = (papel: "horizontal" | "esquina", que?: RegExp) => de(d, papel, que).reduce((t, p) => t + p.n * p.largo, 0) / 16;
    // Por dentro (la izquierda, girando a la izquierda): cada una, de cara de fuera a cara de fuera y con sus dos patillas
    expect(total("horizontal", /izquierda/)).toBeCloseTo(4 * (4 + 2 * e + 0.2), 1);
    expect(total("horizontal", /derecha/)).toBeCloseTo(4 * (4 + 2 * e), 1);
    expect(total("esquina")).toBeCloseTo(4 * 1.5, 2);
    expect(de(d, "horizontal").every((p) => p.largo <= 12)).toBe(true);
  });

  it("refuerzos, dinteles y horquillas", () => {
    const g: GeometriaDespieceMuro = { ...recto(), huecos: [{ desde: 2, hasta: 3.5, z0: 1, z1: 2.2 }] };
    const a: ArmadoMuro = {
      ...ARMADO,
      refuerzos: [{ direccion: "vertical", cara: "derecha", s: [0.5, 1.5], z: [0.5, 1.5], barras: { diametro: 16, separacion: 200 } }],
      dinteles: { "M:H1": { inferior: { n: 2, diametro: 12 }, superior: { n: 2, diametro: 12 }, cercos: { diametro: 8, separacion: 150 } } },
      horquillas: { diametro: 8, porM2: 4 },
    };
    const d = despieceMuro(g, a, DATOS);
    // El refuerzo: 6 barras de 0,5 − 0,55 → 0 (la base) a 1,5 + 0,55, y el aviso de sus esperas
    const [r] = de(d, "refuerzo");
    expect(r!.n).toBe(6);
    expect(r!.largo).toBeCloseTo(2.05, 9);
    expect(d.avisos.some((x) => /refuerzo 1 llega a la base/.test(x))).toBe(true);
    // El dintel: 1,5 + 2·0,55
    const di = de(d, "dintel");
    expect(di.map((p) => p.n)).toEqual([2, 2]);
    expect(di[0]!.largo).toBeCloseTo(1.5 + 1.1, 9);
    // Sus cercos: de 2,05 a 3,45 cada 0,15 → 11
    expect(de(d, "cercos")[0]!.n).toBe(11);
    // Las horquillas: 4 por m² de 6 × 3 − 1,5 × 1,2
    expect(de(d, "horquillas")[0]!.n).toBe(Math.ceil(4 * (18 - 1.8)));
  });
});

describe("MU5: el despiece de la zapata corrida", () => {
  const datos = { recubrimiento: 50, anclajes: { 12: 0.4, 16: 0.6 } };
  const parrilla = { transversal: { diametro: 12, separacion: 200 }, longitudinal: { diametro: 12, separacion: 250 } };

  it("un tramo recto centrado: la transversal recta (su anclaje cabe desde la cara del muro) y la longitudinal de punta a punta", () => {
    const d = despieceCorrida({ espesor: 0.3, tramos: [{ largo: 6, vi: 0.6, vd: 0.6 }], giros: [], extremos: { inicio: null, fin: null } }, { h: 0.5, inferior: parrilla }, datos);
    const [tr] = de(d, "transversal");
    expect(tr!.n).toBe(31);
    expect(tr!.forma.tramos).toEqual([1.4]);
    const [lg] = de(d, "longitudinal");
    expect(lg!.n).toBe(7);
    expect(lg!.largo).toBeCloseTo(5.9, 9);
  });

  it("de medianera: la transversal lleva patilla del lado del lindero (0,7·lb − lo que cabe, al alza a 5 cm)", () => {
    const d = despieceCorrida({ espesor: 0.3, tramos: [{ largo: 6, vi: 0, vd: 1 }], giros: [], extremos: { inicio: null, fin: null } }, { h: 0.5, inferior: parrilla }, datos);
    const [tr] = de(d, "transversal");
    // Lo que cabe: 0 + 0,105 − 0,05 = 0,055; 0,7·0,40 − 0,055 = 0,225 → 0,25
    expect([...tr!.forma.tramos].sort((a, b) => a - b)).toEqual([0.25, 1.2]);
    expect(d.avisos).toHaveLength(0);
  });

  it("en L: la longitudinal de cada tramo cruza la esquina hasta el borde de fuera del otro", () => {
    const d = despieceCorrida({ espesor: 0.3, tramos: [{ largo: 5, vi: 0.6, vd: 0.6 }, { largo: 4, vi: 0.6, vd: 0.6 }], giros: [Math.PI / 2], extremos: { inicio: null, fin: null } }, { h: 0.5, inferior: parrilla }, datos);
    const l = de(d, "longitudinal");
    expect(l.map((p) => p.largo).sort((a, b) => a - b)).toEqual([4 - 0.05 + 0.75 - 0.05, 5 - 0.05 + 0.75 - 0.05].map((x) => Math.round(x * 100) / 100));
  });

  it("con armadura arriba (ZT3): las barras a lo largo del muro, como las de abajo, y se dice que van sobre caballetes", () => {
    const g = { espesor: 0.3, tramos: [{ largo: 5, vi: 0.6, vd: 0.6 }, { largo: 4, vi: 0.6, vd: 0.6 }], giros: [Math.PI / 2], extremos: { inicio: null, fin: null } };
    const d = despieceCorrida(g, { h: 0.5, inferior: parrilla, superior: { diametro: 16, separacion: 200 } }, datos);
    const [abajo, arriba] = (["longitudinal", "superior"] as const).map((k) => d.posiciones.filter((p) => p.papel === k));
    expect(arriba!.map((p) => p.diametro)).toEqual([16, 16]);
    // Los mismos largos que las de abajo: de punta a punta, cruzando la esquina
    expect(arriba!.map((p) => p.forma.tramos)).toEqual(abajo!.map((p) => p.forma.tramos));
    // B = 1,50 m con 5 cm de recubrimiento, a 20 cm: 8 barras
    expect(arriba!.every((p) => p.n === 8)).toBe(true);
    expect(d.avisos.some((a) => a.includes("caballetes"))).toBe(true);
  });

  it("la zapata común: la parrilla inferior en las dos direcciones y la superior", () => {
    const d = despieceCorrida({ espesor: 0.3, tramos: [], giros: [], extremos: { inicio: null, fin: null }, comun: { Lu: 5, Ln: 4, vuelo: 1 } }, { h: 0.8, inferior: parrilla, superior: { diametro: 12, separacion: 200 } }, datos);
    expect(de(d, "transversal")[0]!.forma.tramos).toEqual([3.9]);
    expect(de(d, "longitudinal")[0]!.forma.tramos).toEqual([4.9]);
    expect(de(d, "superior")).toHaveLength(2);
  });
});
