/**
 * Auditoría 5, R3 (`docs/fem3d/auditoria-5.md` §11): el punzonamiento con la amplitud del sismo en las
 * dos caras (F09), la disposición de los cercos (separación tangencial, F24, y sección mínima de rama,
 * A5-30) y la distancia de un pilar circular a un hueco (F13).
 */
import { describe, expect, it } from "vitest";
import type { Vec2 } from "../compilador/fisico.ts";
import { ejesArmado } from "../compilador/franjas.ts";
import { proponerPunzonamiento, tablaPunzonamiento } from "./armar/punzonamiento.ts";
import { armadoPunzonamiento, comprobarPunzonamiento, disposicionCercos, geometria } from "./comprobar/punzonamiento.ts";
import { getBarArea } from "./concreta/data/rebar.ts";
import { areaCargada, type DemandaPunzonamiento } from "./demandas/punzonamiento.ts";

const contornos: Vec2[][] = [[[-3, -3], [3, -3], [3, 3], [-3, 3]]];
const punto: Vec2 = [0, 0];
const area = (cara: "inferior" | "superior") => areaCargada(punto, 0, { tipo: "rectangulo", h: 0.4, b: 0.4 }, "S", cara, contornos, null);
const base: Omit<DemandaPunzonamiento, "combos"> = {
  pilar: "P",
  planta: "F",
  losa: "L",
  espesor: 0.25,
  material: { id: "H", tipo: "hormigon", fck: 25 } as DemandaPunzonamiento["material"],
  reticular: false,
  cimentacion: false,
  ejes: ejesArmado({ eje1: 0 }),
  punto,
  areas: { inferior: area("inferior"), superior: area("superior") },
  contornos,
  huecos: [],
  vigasPlanas: [],
  vigas: [],
};
const combo = (Fz: number, aFz = 0, nombre = "C") => ({ nombre, Fz, aFz, Mx: 0, My: 0, aMx: 0, aMy: 0, FzVigasPlanas: 0 });
const inf = { diametro: 12, separacion: 175 };
const sup = { diametro: 20, separacion: 100 };
const armado = armadoPunzonamiento({ base: { "x-inf": inf, "y-inf": inf, "x-sup": sup, "y-sup": sup } }, undefined);

describe("F09: con el sismo, una combinación carga las dos caras (V = ±Fz + aFz)", () => {
  it("−10 ± 580 comprueba la inferior con 570 kN, como +570 sin sismo", () => {
    const r = comprobarPunzonamiento({ ...base, combos: [combo(-10, 580)] }, armado);
    const s = comprobarPunzonamiento({ ...base, combos: [combo(570)] }, armado);
    expect(r.casos.map((c) => [c.cara, c.VEd])).toEqual([["superior", 590], ["inferior", 570]]);
    expect(r.cumple).toBe(false);
    const fi = r.filas.find((f) => f.id === "inferior/punz-ved-vrdc")!;
    expect(fi.aprovechamiento).toBeCloseTo(s.filas.find((f) => f.id === "inferior/punz-ved-vrdc")!.aprovechamiento, 12);
  });

  it("0 ± 1000 comprueba las dos caras (antes, ninguna: «cumple» con 0)", () => {
    const r = comprobarPunzonamiento({ ...base, combos: [combo(0, 1000)] }, armado);
    expect(r.casos.map((c) => c.cara)).toEqual(["superior", "inferior"]);
    expect(r.cumple).toBe(false);
  });

  it("el conjunto nunca da menos que una combinación sola", () => {
    const combos = [combo(-300, 100, "A"), combo(-50, 400, "B"), combo(40, 380, "C"), combo(-500, 0, "D"), combo(0, 250, "E")];
    const todas = comprobarPunzonamiento({ ...base, combos }, armado);
    for (const c of combos) {
      const una = comprobarPunzonamiento({ ...base, combos: [c] }, armado);
      for (const f of una.filas) {
        const g = todas.filas.find((x) => x.id === f.id);
        expect(g, `${c.nombre}: ${f.id}`).toBeDefined();
        expect(g!.aprovechamiento).toBeGreaterThanOrEqual(f.aprovechamiento - 1e-12);
      }
    }
  });

  it("la propuesta prueba cercos aunque la parte estática sea nula", () => {
    const p = proponerPunzonamiento({ ...base, combos: [combo(0, 500)] }, armado);
    expect(p.probados).toBeGreaterThan(0);
    expect(p.comprobacion.cumple).toBe(true);
    expect(p.comprobacion.casos.map((c) => c.cara)).toEqual(["superior", "inferior"]);
  });
});

describe("F24 y A5-30: la disposición de los cercos (§9.4.3)", () => {
  const modulo = { cx: 400, cy: 400, circular: false, position: "interior" as const };

  it("la separación tangencial, u(r)/n contra 1,5·d dentro de 2·d y 2·d fuera, a mano", () => {
    const d = 200;
    // Ø8 2R: 8 ramas por perímetro; filas a 100, 250 y 400 mm (r = 400 = 2·d, dentro)
    const x = disposicionCercos(modulo, d, { diametro: 8, ramas: 2, separacion: 150 }, [100, 250, 400], 25, 500);
    const st = x.find((f) => f.id === "punz-st-max")!;
    expect(st.aprovechamiento).toBeCloseTo((1600 + 2 * Math.PI * 400) / 8 / 300, 12);
    expect(st.estado).toBe("fail");
    // Un perímetro más, a 550 (fuera de 2·d): su límite es 2·d = 400
    const y = disposicionCercos(modulo, d, { diametro: 8, ramas: 4, separacion: 150 }, [100, 250, 400, 550], 25, 500);
    const sy = y.find((f) => f.id === "punz-st-max")!;
    const u = Math.max((1600 + 2 * Math.PI * 400) / 16 / 300, (1600 + 2 * Math.PI * 550) / 16 / 400);
    expect(sy.aprovechamiento).toBeCloseTo(u, 12);
    expect(sy.estado).toBe("ok");
  });

  it("en un borde, tres caras con ramas", () => {
    const x = disposicionCercos({ cx: 400, cy: 400, circular: false, position: "borde" }, 200, { diametro: 8, ramas: 2, separacion: 150 }, [100, 250], 25, 500);
    expect(x[0]!.aprovechamiento).toBeCloseTo((400 + 800 + Math.PI * 250) / 6 / 300, 12);
  });

  it("la sección mínima de una rama (9.11), a mano", () => {
    const x = disposicionCercos(modulo, 200, { diametro: 8, ramas: 2, separacion: 150 }, [100, 250, 400], 30, 500);
    const st = (1600 + 2 * Math.PI * 400) / 8;
    const minimo = (0.08 * Math.sqrt(30) * 150 * st) / (500 * 1.5);
    expect(x.find((f) => f.id === "punz-asw-min")!.aprovechamiento).toBeCloseTo(minimo / getBarArea(8), 12);
  });

  it("lo propuesto cumple su disposición; los cercos de antes (2 ramas por cara, 8 por perímetro) ya no", () => {
    for (const V of [680, 700, 800, 1000]) {
      const D = { ...base, combos: [combo(-V)] };
      const p = proponerPunzonamiento(D, armado);
      expect(p.armadura, `${V} kN`).not.toBeNull();
      const st = p.comprobacion.filas.find((f) => f.id === "superior/punz-st-max")!;
      expect(st.estado, `${V} kN`).toBe("ok");
      expect(p.comprobacion.cumple).toBe(true);
    }
    const antes = comprobarPunzonamiento({ ...base, combos: [combo(-700)] }, armadoPunzonamiento(armado.losa, { diametro: 8, ramas: 2, separacion: 150 }));
    expect(antes.filas.find((f) => f.id === "superior/punz-st-max")!.estado).toBe("fail");
    expect(antes.cumple).toBe(false);
  });

  it("la tabla llega a ramas que dan la separación lejos del pilar", () => {
    expect(Math.max(...tablaPunzonamiento().map((c) => c.ramas))).toBe(8);
  });
});

describe("F13: un pilar circular, desde su borde hasta el hueco", () => {
  const circular = areaCargada([0, 0], 0, { tipo: "circulo", D: 0.4 }, "S", "inferior", [[[-4, -4], [4, -4], [4, 4], [-4, 4]]], null);
  const hueco = (x: number, ang: number): Vec2[][] => [
    ([[x, -0.6], [x + 0.2, -0.6], [x + 0.2, 0.6], [x, 0.6]] as Vec2[]).map(([u, v]) => [u * Math.cos(ang) - v * Math.sin(ang), u * Math.sin(ang) + v * Math.cos(ang)] as Vec2),
  ];
  const eficaz = (x: number, ang: number) => {
    const g = geometria({ contornos: [[[-4, -4], [4, -4], [4, 4], [-4, 4]]], huecos: hueco(x, ang) }, circular, 0.2);
    if ("motivo" in g) throw new Error(g.motivo);
    return g.u1Eficaz;
  };

  it("girar el hueco alrededor del pilar no cambia el perímetro eficaz", () => {
    for (const x of [1.35, 1.44, 1.55]) expect(eficaz(x, Math.PI / 4)).toBeCloseTo(eficaz(x, 0), 6);
  });

  it("con el centro justo en el borde del hueco, lo mismo por los cuatro lados: la losa de medio pilar", () => {
    const lados = [0, 1, 2, 3].map((k) => eficaz(0, (k * Math.PI) / 2));
    for (const x of lados) expect(x).toBeCloseTo(lados[0]!, 6);
    // El hueco tapa algo menos de media vuelta (mide 1,2 m, no llega al infinito)
    expect(lados[0]! / (Math.PI * 1200)).toBeGreaterThan(0.45);
    expect(lados[0]! / (Math.PI * 1200)).toBeLessThan(0.55);
    // Dentro del hueco, sí que no se puede
    expect(() => eficaz(-0.05, 0)).toThrow("cae en un hueco");
  });

  it("la frontera de 6·d, desde el borde del pilar (0,20 + 1,20 m del centro)", () => {
    const u1 = Math.PI * (400 + 2 * 400);
    expect(eficaz(1.39, Math.PI / 4)).toBeLessThan(u1 - 1);
    expect(eficaz(1.41, Math.PI / 4)).toBeCloseTo(u1, 9);
  });
});
