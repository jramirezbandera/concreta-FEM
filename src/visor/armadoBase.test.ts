/**
 * CO6 (`docs/fem3d/comprobaciones.md` §8.20): la armadura base de una losa, barra a barra; el armado de
 * las losas en el 3D, con lo que se ve y lo que se elige; y el sólido sin los casetones de los reticulares.
 */
import { describe, expect, it } from "vitest";
import { regionesLosas } from "../agente/render/armado.ts";
import { nerviosLosa } from "../compilador/abacos.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import type { Losa, ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import type { ArmadoForjado } from "../comprobaciones/armado.ts";
import { cercosDibujados, puntosCercos } from "../comprobaciones/dibujoArmado.ts";
import { baseDibujada, BARRAS_BASE_MAXIMAS, DESVIO_BASE } from "./armadoBase.ts";
import type { Barra3D } from "./armaduras/espacio.ts";
import { barrasLosas } from "./armaduras/losas.ts";
import { piezasSolido, volumen } from "./solido.ts";

const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const MACIZA: Losa = { id: "L1", planta: "P1", material: "HA", espesor: 0.25, contorno: rect(0, 0, 6, 4), huecos: [rect(2, 1, 3, 2)] } as Losa;
const RETICULAR: Losa = { id: "L2", planta: "P1", material: "HA", espesor: 0.3, contorno: rect(10, 0, 16, 5), reticular: { intereje: 0.8, nervio: 0.12, capa: 0.05, abacos: [rect(10, 0, 11.2, 1.2)] } } as Losa;
const parrilla = { diametro: 12, separacion: 200 };
const A_MACIZA: ArmadoForjado = { base: { "x-inf": parrilla, "x-sup": parrilla, "y-inf": parrilla, "y-sup": { diametro: 10, separacion: 250 } }, refuerzos: [{ armadura: "x-sup", s: [1, 3], t: [0.5, 1.5], barras: parrilla }] };
const nervio = { diametro: 8, n: 2 };
const A_RETICULAR: ArmadoForjado = {
  base: { "x-inf": nervio, "x-sup": { diametro: 16, n: 1 }, "y-inf": nervio, "y-sup": { diametro: 16, n: 1 } },
  refuerzos: [{ armadura: "x-inf", s: [12, 15], t: [1.6, 3.2], barras: { diametro: 12, n: 2 }, en: "nervios" }],
  cercos: [{ direccion: "y", s: [1, 3], t: [12, 13.6], cercos: { diametro: 6, separacion: 150 } }],
} as ArmadoForjado;
const MODELO = {
  plantas: [{ id: "P1", altura: 3 }, { id: "PB", altura: 0 }],
  materiales: [{ id: "HA", tipo: "hormigon", E: 3e7, nu: 0.2, gamma: 25 }],
  secciones: [],
  pilares: [],
  vigas: [],
  losas: [MACIZA, RETICULAR],
  casos: [],
  cargas: [],
} as unknown as ModeloFisico;
const regiones = regionesLosas(MODELO.losas);

describe("§8.20: la armadura base de una losa, barra a barra", () => {
  it("maciza: una barra cada separación, recortada con la losa y su hueco; cada cara, a un lado de su sitio", () => {
    const b = baseDibujada(MACIZA, A_MACIZA, regiones.get("L1"));
    expect(b.map((x) => x.armadura)).toEqual(["x-inf", "x-sup", "y-inf", "y-sup"]);
    const xi = b[0]!;
    expect(xi).toMatchObject({ cara: "inferior", porNervio: false, texto: "Ø12/200", una: 1 });
    // 4 m a 0,20: 20 barras según X; las que cruzan el hueco (y de 1 a 2), en dos trozos
    const ys = [...new Set(xi.tramos.map((t) => Math.round(t[0][1] * 1e6) / 1e6))];
    expect(ys).toHaveLength(20);
    expect(ys[1]! - ys[0]!).toBeCloseTo(0.2, 9);
    // La inferior, DESVIO_BASE hacia −n; la superior, hacia +n: entre las dos, el doble
    const ysSup = [...new Set(b[1]!.tramos.map((t) => Math.round(t[0][1] * 1e6) / 1e6))];
    expect(ysSup[0]! - ys[0]!).toBeCloseTo(2 * DESVIO_BASE, 9);
    for (const [p, q] of xi.tramos) {
      expect(p[1]).toBe(q[1]);
      const enHueco = p[1] > 1 && p[1] < 2;
      // Ningún trozo pasa por dentro del hueco
      if (enHueco) expect(Math.max(p[0], q[0]) <= 2 + 1e-9 || Math.min(p[0], q[0]) >= 3 - 1e-9).toBe(true);
      else expect(Math.abs(q[0] - p[0])).toBeCloseTo(6, 9);
    }
    // Y superior, a 250: 6 m / 0,25 = 24 barras según Y
    expect(new Set(b[3]!.tramos.map((t) => Math.round(t[0][0] * 1e6))).size).toBe(24);
  });

  it("con muchas barras, una de cada pocas; con una cara, sólo la suya; con «cercos» o sin armado, nada", () => {
    const grande: Losa = { ...MACIZA, contorno: rect(0, 0, 6, 40), huecos: [] } as Losa;
    const x = baseDibujada(grande, A_MACIZA, undefined, "inferior");
    expect(x.map((b) => b.armadura)).toEqual(["x-inf", "y-inf"]);
    expect(x[0]!.una).toBe(Math.ceil(200 / BARRAS_BASE_MAXIMAS));
    expect(x[0]!.tramos.length).toBeLessThanOrEqual(BARRAS_BASE_MAXIMAS);
    expect(baseDibujada(MACIZA, A_MACIZA, undefined, "cercos")).toEqual([]);
    expect(baseDibujada(MACIZA, undefined, undefined)).toEqual([]);
  });

  it("reticular: una línea por nervio paralelo a la armadura, en su zona aligerada", () => {
    const b = baseDibujada(RETICULAR, A_RETICULAR, regiones.get("L2"));
    const nervios = nerviosLosa(RETICULAR);
    const segunX = nervios.filter(([p, q]) => Math.abs(q[1] - p[1]) < 1e-9);
    const xi = b.find((x) => x.armadura === "x-inf")!;
    expect(xi).toMatchObject({ porNervio: true, texto: "2Ø8" });
    expect(xi.tramos).toHaveLength(segunX.length);
    expect(b.find((x) => x.armadura === "y-sup")!.tramos).toHaveLength(nervios.length - segunX.length);
    // Cada tramo, el del nervio desplazado como mucho un cuarto de su ancho
    xi.tramos.forEach(([p], i) => {
      expect(p[0]).toBeCloseTo(segunX[i]![0][0], 9);
      expect(Math.abs(p[1] - segunX[i]![0][1])).toBeCloseTo(Math.min(DESVIO_BASE, 0.12 / 4), 9);
    });
  });
});

describe("la parrilla de los ábacos de un reticular", () => {
  const A: ArmadoForjado = { ...A_RETICULAR, abacos: { "x-inf": parrilla, "x-sup": { diametro: 16, separacion: 150 }, "y-inf": parrilla, "y-sup": parrilla } };

  it("las dos caras y las dos direcciones, a su separación y dentro del ábaco; los nervios, como sin ella", () => {
    const b = baseDibujada(RETICULAR, A, regiones.get("L2"));
    const suyas = b.filter((x) => x.abacos);
    expect(suyas.map((x) => [x.armadura, x.cara, x.diametro])).toEqual([["x-inf", "inferior", 12], ["x-sup", "superior", 16], ["y-inf", "inferior", 12], ["y-sup", "superior", 12]]);
    // 1,20 m: 6 barras a 200 y 8 a 150, de borde a borde del ábaco
    expect(suyas.map((x) => x.tramos.length)).toEqual([6, 8, 6, 6]);
    for (const t of suyas.flatMap((x) => x.tramos)) {
      expect(Math.hypot(t[1][0] - t[0][0], t[1][1] - t[0][1])).toBeCloseTo(1.2, 9);
      for (const q of t) expect(q[0] >= 10 - 1e-9 && q[0] <= 11.2 + 1e-9 && q[1] >= -1e-9 && q[1] <= 1.2 + 1e-9).toBe(true);
    }
    expect(b.filter((x) => !x.abacos)).toEqual(baseDibujada(RETICULAR, A_RETICULAR, regiones.get("L2")));
  });

  it("en el 3D, también con los ábacos dados por pilares, y la inferior junto a la cara de abajo", () => {
    const m = {
      ...MODELO,
      secciones: [{ id: "S", forma: "rectangular", b: 0.3, h: 0.3, material: "HA" }],
      pilares: [{ id: "P", x: 13, y: 2.5, desde: "PB", hasta: "P1", seccion: "S" }],
      losas: [{ ...RETICULAR, reticular: { intereje: 0.8, nervio: 0.12, capa: 0.05, abacosPilares: { lado: 1.6 } } }],
    } as unknown as ModeloFisico;
    const de = (a: ArmadoForjado) => barrasLosas(m, { forjados: { L2: { base: a.base, ...(a.abacos ? { abacos: a.abacos } : {}) } } }, undefined, { cara: "inferior" });
    const [con, sin] = [de(A), de(A_RETICULAR)];
    // 1,60 m a 200: 8 según X y 8 según Y
    const nuevas = con.filter((b) => b.d === 12);
    expect(nuevas).toHaveLength(16);
    expect(con.length - sin.length).toBe(16);
    const abajo = cotasPlantas(m.plantas)[0]! - 0.3;
    // A 30 mm de recubrimiento y medio Ø12; las de Y, por dentro de las de X
    expect(new Set(nuevas.map((b) => Math.round((b.p[0]![2] - abajo) * 1e6) / 1e6))).toEqual(new Set([0.036, 0.048]));
  });
});

describe("el armado de las losas en el espacio: lo que se ve y lo que se elige", () => {
  const armado = { forjados: { L1: A_MACIZA, L2: A_RETICULAR } };
  const de = (o?: Parameters<typeof barrasLosas>[3]) => barrasLosas(MODELO, armado, undefined, o);
  const arriba = cotasPlantas(MODELO.plantas)[0]!;
  const deBase = (b: Barra3D) => b.elige === undefined;

  it("cada refuerzo y cada zona de cercos se eligen con los ids de la planta; la base, con su losa", () => {
    expect([...new Set(de().flatMap((b) => b.elige ?? []))].sort()).toEqual(["L1/R1", "L2/C1", "L2/R1"]);
    expect(new Set(de().filter(deBase).map((b) => b.grupo))).toEqual(new Set(["longitudinal", "superior"]));
  });

  it("los cercos de los nervios: uno por punto de la planta, cerrado, de su nervio y dentro del canto", () => {
    const cs = de({ cara: "cercos" });
    const z = cercosDibujados(RETICULAR.eje1, A_RETICULAR, true)[0]!;
    expect(cs).toHaveLength(puntosCercos(z, nerviosLosa(RETICULAR)).length);
    for (const c of cs) {
      expect(c).toMatchObject({ cerrada: true, d: 6, grupo: "cercos", pieza: "L2", elige: "L2/C1", tipo: "losa", planta: "P1" });
      expect(c.p).toHaveLength(4);
      const zs = c.p.map((p) => p[2]);
      // A un recubrimiento (30 mm) y medio diámetro de las dos caras
      expect(Math.max(...zs)).toBeCloseTo(arriba - 0.033, 9);
      expect(Math.min(...zs)).toBeCloseTo(arriba - 0.3 + 0.033, 9);
      // Los nervios según Y: el cerco, a través, en los 12 cm del suyo
      const xs = c.p.map((p) => p[0]);
      expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(0.12 - 0.066, 9);
    }
    // Los de una maciza van por metro: rama a rama
    const maciza = barrasLosas(MODELO, { forjados: { L1: { ...A_MACIZA, cercos: [{ direccion: "x", s: [4, 5], t: [1, 2], cercos: { diametro: 8, separacion: 100, ramas: 5 } }] } } }, undefined, { cara: "cercos" });
    expect(maciza).toHaveLength(10 * 5);
    expect(maciza.every((b) => b.p.length === 2 && b.p[0]![0] === b.p[1]![0] && b.p[0]![1] === b.p[1]![1])).toBe(true);
  });

  it("sin la base, lo demás igual; con una cara, sólo la suya", () => {
    expect(de({ base: false })).toEqual(de().filter((b) => !deBase(b)));
    const inf = de({ cara: "inferior" });
    expect(new Set(inf.map((b) => b.grupo))).toEqual(new Set(["longitudinal", "refuerzo"]));
    expect(new Set(inf.flatMap((b) => b.elige ?? []))).toEqual(new Set(["L2/R1"]));
    expect(new Set(de({ cara: "superior", base: false }).map((b) => b.elige))).toEqual(new Set(["L1/R1"]));
  });
});

describe("§8.20: el sólido sin los casetones de los reticulares", () => {
  it("el reticular queda como una maciza de su canto; lo demás, igual", () => {
    const con = piezasSolido(MODELO).piezas;
    const sin = piezasSolido(MODELO, null, { casetones: false }).piezas;
    const de = (ps: typeof con, id: string) => ps.find((p) => p.id === id)!;
    expect(volumen(de(sin, "L2").caras)).toBeCloseTo(6 * 5 * 0.3, 9);
    expect(volumen(de(con, "L2").caras)).toBeLessThan(6 * 5 * 0.3 - 1);
    expect(de(sin, "L2").casetones).toBeUndefined();
    expect(de(sin, "L1")).toEqual(de(con, "L1"));
  });
});
