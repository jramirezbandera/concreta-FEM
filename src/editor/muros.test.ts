/**
 * Fase MU1 (`docs/fem3d/muros.md` §4.1): los muros en el editor. Con el muestrario: M1, el sótano
 * perimetral de 18 × 11 m (de CIM a PB, 3,5 m), y M2, el núcleo en U de tres tramos de 3 m (de CIM a
 * CUB) con una puerta en la base (H1, de 4 a 5 m) y dos ventanas en el último tramo.
 */
import { describe, expect, it } from "vitest";
import type { Proyecto } from "../agente/proyecto.ts";
import { compilar } from "../compilador/compilar.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import type { Muro } from "../compilador/fisico.ts";
import { indiceAlzado } from "./dibujo/alzado.ts";
import type { DatosAlzado } from "./dibujo/enganches.ts";
import { ESTADO_INICIAL, paso, type ContextoHerramienta } from "./dibujo/herramientas.ts";
import { alzadoMuro, borrarHuecos, cambiarHueco, coeficienteEmpuje, crearHueco, empujesDesdeTerreno, huecoDesdeAlzado, idHueco, leerIdHueco, leyEmpuje, muroEnAlzado, nombreHueco, problemaTerreno, type ResultadoMuro } from "./muros.ts";
import { aplicar } from "./operaciones.ts";
import { leerEjemplo } from "./serializar.test.ts";

const { proyecto } = leerEjemplo("muestrario");
const m = proyecto.modelo;
const muro = (p: Proyecto, id: string) => p.modelo.muros!.find((x) => x.id === id) as Muro;

/** El proyecto tras la operación (falla si no entra), que tiene que compilar. */
function tras(r: ResultadoMuro, p: Proyecto = proyecto): Proyecto {
  if (!r.ok) throw new Error(r.mensaje);
  const a = aplicar(p, r.operacion);
  if (!a.ok) throw new Error(a.errores.map((x) => x.mensaje).join(" "));
  const c = compilar(a.proyecto.modelo);
  expect(c.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.mensaje)).toEqual([]);
  return a.proyecto;
}
const error = (r: ResultadoMuro) => (r.ok ? null : r.mensaje);

describe("MU1: los ids de los huecos", () => {
  it("cada hueco se elige por <muro>/H<n>, que no es un id del modelo", () => {
    expect(leerIdHueco(m, "M2/H1")).toEqual({ muro: muro(proyecto, "M2"), i: 0 });
    expect(leerIdHueco(m, "M2/H3")?.i).toBe(2);
    expect(leerIdHueco(m, "M2/H4")).toBeNull();
    expect(leerIdHueco(m, "M1/H1")).toBeNull();
    expect(leerIdHueco(m, "M2")).toBeNull();
    expect(nombreHueco("M2/H3")).toBe("H3 de M2");
    expect(idHueco("M2", 0)).toBe("M2/H1");
  });
});

describe("MU1: el alzado desarrollado", () => {
  it("tramos, plantas sobre la base, huecos y empujes", () => {
    const a = alzadoMuro(m, "M2")!;
    expect(a.largo).toBeCloseTo(9, 12);
    [[0, 3], [3, 6], [6, 9]].forEach(([s0, s1], i) => {
      expect(a.tramos[i]!.s0).toBeCloseTo(s0!, 12);
      expect(a.tramos[i]!.s1).toBeCloseTo(s1!, 12);
    });
    const cotas = cotasPlantas(m.plantas);
    const zb = cotas[m.plantas.findIndex((p) => p.id === "CIM")]!;
    expect(a.plantas.map((p) => p.id)).toEqual(["CIM", "PB", "PL1", "CUB"]);
    a.plantas.forEach((p) => expect(p.z).toBeCloseTo(cotas[m.plantas.findIndex((x) => x.id === p.id)]! - zb, 12));
    expect(a.alto).toBeCloseTo(9.7, 12);
    expect(a.huecos.map((h) => [h.id, h.tramo])).toEqual([
      ["M2/H1", 1],
      ["M2/H2", 2],
      ["M2/H3", 2],
    ]);
    expect(alzadoMuro(m, "M1")!.empujes).toEqual([{ id: "EMP-M1", caso: "ET", lado: "derecho", z0: 0, z1: 3.5, p0: 36.5, p1: 5 }]);
    expect(alzadoMuro(m, "NO")).toBeNull();
  });
});

describe("MU1: los huecos", () => {
  it("crear, cambiar y borrar, y lo que sale compila", () => {
    const p1 = tras(crearHueco(m, "M2", { desde: 0.5, hasta: 1.5, z0: 1, z1: 2.2 }));
    expect(muro(p1, "M2").huecos!.at(-1)).toEqual({ desde: 0.5, hasta: 1.5, z0: 1, z1: 2.2 });
    const r = crearHueco(m, "M2", { desde: 0.5, hasta: 1.5, z0: 1, z1: 2.2 });
    expect(r.ok && r.elegidos).toEqual(["M2/H4"]);
    const p2 = tras(cambiarHueco(m, "M2/H1", { desde: 4.2, hasta: 5.2, z0: 0, z1: 2.3 }));
    expect(muro(p2, "M2").huecos![0]).toEqual({ desde: 4.2, hasta: 5.2, z0: 0, z1: 2.3 });
    const p3 = tras(borrarHuecos(m, ["M2/H1", "M2/H3"]));
    expect(muro(p3, "M2").huecos).toEqual([m.muros![1]!.huecos![1]]);
    // Sin huecos, el campo se va
    const p4 = tras(borrarHuecos(m, ["M2/H1", "M2/H2", "M2/H3"]));
    expect("huecos" in muro(p4, "M2")).toBe(false);
  });

  it("las reglas del compilador: un tramo, sobre la base, bajo la cabeza, sin solaparse", () => {
    expect(error(crearHueco(m, "M2", { desde: 2.5, hasta: 3.5, z0: 0, z1: 2 }))).toMatch(/esquina/);
    expect(error(crearHueco(m, "M2", { desde: 4.5, hasta: 5.5, z0: 1, z1: 2 }))).toMatch(/solapa con el hueco H1 de M2/);
    expect(error(crearHueco(m, "M2", { desde: 0.5, hasta: 1, z0: -0.1, z1: 2 }))).toMatch(/base/);
    expect(error(crearHueco(m, "M2", { desde: 0.5, hasta: 1, z0: 9, z1: 10 }))).toMatch(/cabeza/);
    expect(error(crearHueco(m, "M2", { desde: 0.5, hasta: 0.505, z0: 1, z1: 2 }))).toMatch(/ancho/);
    expect(error(crearHueco(m, "M1", { desde: 60, hasta: 61, z0: 1, z1: 2 }))).toMatch(/tramo/);
    // Un hueco puede cambiar sin chocar consigo mismo
    expect(cambiarHueco(m, "M2/H1", { desde: 4, hasta: 5, z0: 0, z1: 2.4 }).ok).toBe(true);
  });
});

describe("MU1: el hueco desde un alzado", () => {
  // El alzado por el tramo central de M2 (y = 10), mirando según +X
  const plano: DatosAlzado = { desde: [0, 10], dir: [1, 0], niveles: [] };
  const zb = cotasPlantas(m.plantas)[m.plantas.findIndex((p) => p.id === "CIM")]!;

  it("el muro paralelo bajo el cursor, con su estación y su altura sobre la base", () => {
    const en = muroEnAlzado(m, plano, [14.5, zb + 1], 0.5)!;
    expect(en.muro.id).toBe("M2");
    expect(en.tramo.i).toBe(1);
    expect(en.s).toBeCloseTo(4.1, 12);
    expect(en.z).toBeCloseTo(1, 12);
    // Fuera de la profundidad, o de lado, no hay
    expect(muroEnAlzado(m, { ...plano, desde: [0, 12] }, [14.5, zb + 1], 0.5)).toBeNull();
    expect(muroEnAlzado(m, { desde: [13.4, 0], dir: [0, 1], niveles: [] }, [8, zb + 1], 0.5)?.tramo.i).toBe(0);
  });

  it("dos esquinas dan el hueco, y lo que sale de la cabeza se recorta", () => {
    const p = tras(huecoDesdeAlzado(m, plano, [15.5, zb + 0.5], [16.2, zb + 1.5], 0.5));
    const h = muro(p, "M2").huecos!.at(-1)!;
    expect(h.desde).toBeCloseTo(5.1, 9);
    expect(h.hasta).toBeCloseTo(5.8, 9);
    expect(h.z0).toBeCloseTo(0.5, 9);
    expect(h.z1).toBeCloseTo(1.5, 9);
    expect(error(huecoDesdeAlzado(m, plano, [14.0, zb + 0.5], [14.8, zb + 1.5], 0.5))).toMatch(/solapa/);
    expect(error(huecoDesdeAlzado(m, plano, [5, zb + 0.5], [6, zb + 1.5], 0.5))).toMatch(/muro paralelo/);
  });
});

describe("MU1: la herramienta Hueco en un alzado", () => {
  it("dos clics en un muro paralelo dan el hueco, elegido, y fuera de un muro lo dice", () => {
    const zb = cotasPlantas(m.plantas)[m.plantas.findIndex((p) => p.id === "CIM")]!;
    const indice = indiceAlzado(m, { desde: [0, 10], hasta: [18, 10] }, "alzado");
    expect(indice.alzado).toBeDefined();
    const ctx: ContextoHerramienta = { modelo: m, planta: "alzado", indice, plantillas: { pilar: {}, viga: {} } };
    const fuera = paso("hueco", ESTADO_INICIAL, { tipo: "punto", p: [5, zb + 1] }, ctx);
    expect(fuera.error).toMatch(/muro paralelo/);
    const e1 = paso("hueco", ESTADO_INICIAL, { tipo: "punto", p: [15.5, zb + 0.5] }, ctx);
    expect(e1.estado.objeto).toBe("M2");
    const e2 = paso("hueco", e1.estado, { tipo: "punto", p: [16.2, zb + 1.5] }, ctx);
    expect(e2.hecho?.elegir).toEqual(["M2/H4"]);
    const p = tras({ ok: true, operacion: e2.hecho!.operacion, etiqueta: "", elegidos: [] });
    expect(muro(p, "M2").huecos!.at(-1)!.desde).toBeCloseTo(5.1, 9);
  });
});

describe("MU1: el empuje desde el terreno", () => {
  it("los coeficientes: K₀, Rankine y Coulomb", () => {
    expect(coeficienteEmpuje({ phi: 30, coeficiente: "reposo" })).toBeCloseTo(0.5, 12);
    expect(coeficienteEmpuje({ phi: 30, coeficiente: "activo" })).toBeCloseTo(1 / 3, 12);
    // Coulomb, φ = 30°, δ = 20°, trasdós vertical y terreno horizontal: Ka = 0,2973 (tablas), horizontal Ka·cos δ
    const ka = (Math.cos(Math.PI / 6) ** 2) / (Math.cos(Math.PI / 9) * (1 + Math.sqrt((Math.sin((50 * Math.PI) / 180) * 0.5) / Math.cos(Math.PI / 9))) ** 2);
    expect(ka).toBeCloseTo(0.2973, 4);
    expect(coeficienteEmpuje({ phi: 30, coeficiente: "activo", delta: 20 })).toBeCloseTo(ka * Math.cos(Math.PI / 9), 12);
  });

  it("la ley, seca y con nivel freático, a mano", () => {
    expect(leyEmpuje({ gamma: 18, phi: 30, altura: 3.5, q: 10, coeficiente: "reposo" }).tramos).toEqual([{ z0: 0, z1: 3.5, p0: 36.5, p1: 5 }]);
    // Freático a 1,5 m: en él, 0,5·(10 + 27) = 18,5; en la base, 0,5·(10 + 27 + 10·2) + 10·2 = 48,5
    expect(leyEmpuje({ gamma: 18, phi: 30, altura: 3.5, q: 10, freatico: 1.5, gammaSat: 20, coeficiente: "reposo" }).tramos).toEqual([
      { z0: 0, z1: 2, p0: 48.5, p1: 18.5 },
      { z0: 2, z1: 3.5, p0: 18.5, p1: 5 },
    ]);
    // Freático en la rasante: un solo tramo; por debajo de la base, sin agua
    expect(leyEmpuje({ gamma: 18, phi: 30, altura: 3, freatico: 0, coeficiente: "reposo" }).tramos).toHaveLength(1);
    expect(leyEmpuje({ gamma: 18, phi: 30, altura: 3, freatico: 5, coeficiente: "reposo" }).tramos).toEqual([{ z0: 0, z1: 3, p0: 27, p1: 0 }]);
    expect(problemaTerreno({ gamma: 18, phi: 60, altura: 3, coeficiente: "reposo" })).toMatch(/rozamiento interno/);
  });

  it("escribe las cargas de empuje del caso, y sustituye las que había", () => {
    const t = { gamma: 18, phi: 30, altura: 3.5, q: 10, coeficiente: "reposo" as const };
    // Las del muestrario, otra vez: el mismo empuje con otro id, en lugar del de antes
    const p = tras(empujesDesdeTerreno(m, "M1", "derecho", "ET", t, true));
    const e = p.modelo.cargas!.filter((c) => c.tipo === "empuje");
    expect(e).toEqual([{ tipo: "empuje", id: "ET-1", caso: "ET", muro: "M1", lado: "derecho", z0: 0, z1: 3.5, p0: 36.5, p1: 5 }]);
    // Sin sustituir, se suman
    const q = tras(empujesDesdeTerreno(m, "M1", "derecho", "ET", { ...t, freatico: 1.5 }, false));
    expect(q.modelo.cargas!.filter((c) => c.tipo === "empuje")).toHaveLength(3);
    expect(error(empujesDesdeTerreno(m, "M1", "derecho", "ET", { ...t, altura: 5 }, true))).toMatch(/cabeza/);
    expect(error(empujesDesdeTerreno(m, "M1", "derecho", "NO", t, true))).toMatch(/caso/);
  });
});
