/** Fase PL, PL8: la medición de los perfiles y las escuadrías, contra cuentas a mano. */
import { describe, expect, it } from "vitest";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import { cubiertaParYNudillo } from "../pruebas/barras.ts";
import { nombresSeguidos, piezasPerfil, resumenPerfiles, type PiezaPerfil } from "./medicionPerfiles.ts";

const M: ModeloFisico = {
  plantas: [{ id: "N2", altura: null }, { id: "N1", altura: 3 }, { id: "C", altura: 4 }],
  materiales: [{ id: "S275", tipo: "acero" }, { id: "C24", tipo: "madera", clase: "C24" }, { id: "HA", tipo: "hormigon", fck: 25 }],
  secciones: [
    { id: "a", material: "S275", forma: "rectangular", b: 0.1, h: 0.2 },
    { id: "b", material: "S275", forma: "rectangular", b: 0.1, h: 0.1 },
    { id: "m", material: "C24", forma: "rectangular", b: 0.1, h: 0.2 },
    { id: "h", material: "HA", forma: "rectangular", b: 0.3, h: 0.3 },
    { id: "R", material: "S275", forma: "general", A: 0.5, Iy: 1, Iz: 1, J: 1 },
  ],
  pilares: [
    { id: "P1", x: 0, y: 0, desde: "C", hasta: "N2", seccion: "a" },
    { id: "P2", x: 5, y: 0, desde: "C", hasta: "N2", seccion: "a", tramos: [{ planta: "N2", seccion: "b" }] },
    { id: "P3", x: 9, y: 0, desde: "C", hasta: "N2", seccion: "h" },
  ],
  vigas: [
    { id: "V1", planta: "N1", puntos: [[0, 0], [5, 0], [5, 2]], seccion: "a" },
    { id: "V2", planta: "N1", puntos: [[0, 0], [0.3, 0]], seccion: "R" },
  ],
  barras: [{ id: "D1", inicio: { planta: "C", x: 0, y: 0 }, fin: { planta: "N1", x: 3, y: 0 }, seccion: "m" }],
  casos: [{ id: "G", pesoPropio: true }],
};
const de = (ps: readonly PiezaPerfil[], id: string) => ps.filter((p) => p.id === id).map((p) => [p.seccion.id, Number(p.largo.toFixed(6))]);

describe("PL8 · la medición de perfiles", () => {
  it("el largo real de cada pieza; un pilar, una por sección; el hormigón no cuenta", () => {
    const { piezas } = piezasPerfil(M);
    expect(de(piezas, "P1")).toEqual([["a", 7]]);
    expect(de(piezas, "P2")).toEqual([["a", 4], ["b", 3]]);
    expect(de(piezas, "P3")).toEqual([]);
    expect(de(piezas, "V1")).toEqual([["a", 7]]);
    expect(de(piezas, "D1")).toEqual([["m", 5]]);
  });

  it("una sección escrita por sus propiedades no es un perfil: no se suma y se dice", () => {
    const { piezas, sinPerfil } = piezasPerfil(M);
    expect(de(piezas, "V2")).toEqual([]);
    expect(sinPerfil.map((p) => p.id)).toEqual(["V2"]);
  });

  it("las sumas por sección: kg con 7850 kg/m³ y m³ de madera, y los grupos por largo", () => {
    const r = resumenPerfiles(M, piezasPerfil(M).piezas, (s) => s.id);
    expect(r.map((x) => [x.material, x.secciones.map((s) => s.nombre)])).toEqual([["S275", ["a", "b"]], ["C24", ["m"]]]);
    const [a, b] = r[0]!.secciones;
    expect(a!.largo).toBeCloseTo(18, 9);
    expect(a!.kg).toBeCloseTo(18 * 0.02 * 7850, 6);
    expect(b!.kg).toBeCloseTo(3 * 0.01 * 7850, 6);
    expect(a!.grupos.map((g) => [g.clase, g.ids, g.largo])).toEqual([["pilares", ["P1"], 7], ["pilares", ["P2"], 4], ["vigas", ["V1"], 7]]);
    const m = r[1]!.secciones[0]!;
    expect(m.kg).toBeUndefined();
    expect(m.m3).toBeCloseTo(5 * 0.02, 9);
    for (const x of r) for (const s of x.secciones) expect(s.grupos.reduce((t, g) => t + g.total, 0)).toBeCloseTo(s.largo, 9);
  });

  it("un par de cubierta mide lo que su hipotenusa, no su planta", () => {
    const { piezas } = piezasPerfil(cubiertaParYNudillo());
    expect(piezas.find((p) => p.id === "PI1")!.largo).toBeCloseTo(Math.hypot(3, 2), 9);
    expect(piezas.find((p) => p.id === "CO10")!.largo).toBeCloseTo(10, 9);
  });

  it("las viguetas salen de la compilación: sin ella se dice qué forjado falta", () => {
    const f: ModeloFisico = {
      plantas: [{ id: "N1", altura: null }, { id: "C", altura: 3 }],
      materiales: M.materiales,
      secciones: M.secciones,
      pilares: [[0, 0], [4, 0], [0, 5], [4, 5]].map(([x, y], i) => ({ id: `P${i + 1}`, x: x!, y: y!, desde: "C", hasta: "N1", seccion: "h" })),
      vigas: [[[0, 0], [0, 5]], [[4, 0], [4, 5]]].map((puntos, i) => ({ id: `V${i + 1}`, planta: "N1", puntos: puntos as [number, number][], seccion: "h" })),
      panos: [{ id: "F1", planta: "N1", contorno: [[0, 0], [4, 0], [4, 5], [0, 5]], direccion: 0, intereje: 0.6, seccion: "m", pp: 0.5 }],
      casos: [{ id: "G", pesoPropio: true }],
    };
    expect(piezasPerfil(f).sinMedir).toEqual(["F1"]);
    const c = compilar(f);
    if (!c.valido) throw new Error(JSON.stringify(c.diagnosticos));
    const { piezas, sinMedir } = piezasPerfil(f, new Consultas(f, c, new Array(c.modelo.casos.length) as never));
    const v = piezas.filter((p) => p.clase === "viguetas");
    expect(sinMedir).toEqual([]);
    expect(v.length).toBe(c.mapeo.panos!.F1!.length);
    for (const p of v) expect(p.largo).toBeCloseTo(4, 6);
  });

  it("los nombres seguidos, resumidos", () => {
    expect(nombresSeguidos(["CO10", "CO1", "CO2", "CO3", "P7", "P8", "DU1-1", "DU1-2", "DU1-3", "X"])).toBe("CO1 a CO3, CO10, DU1-1 a DU1-3, P7, P8 y X");
    expect(nombresSeguidos(["V01", "V02", "V03"])).toBe("V01, V02 y V03");
    expect(nombresSeguidos(["A"])).toBe("A");
  });
});
