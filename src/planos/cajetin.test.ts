/** PL5 (`docs/fem3d/planos.md` §14.2): el cajetín propio, con un DXF escrito aquí. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { datoDeEtiqueta, dibujarCajetin, esCajetin, leerCajetin } from "./cajetin.ts";
import { anchoTexto, type Primitiva, type Vec2 } from "./dibujo.ts";
import { dxfLaminas } from "./dxf.ts";
import { esquinasTexto } from "./dibujo.ts";
import { juegoPlanos, NOTA_VALIDACION, type ProyectoPlanos } from "./juego.ts";
import { cajetinDePrueba as dxf, type Par } from "../pruebas/cajetinDePrueba.ts";
import { sePisan } from "./rotulos.ts";
import { svgLamina } from "./svg.ts";

const area = (a: readonly Vec2[]) => Math.abs(a.reduce((s, p, i) => s + p[0] * a[(i + 1) % a.length]![1] - a[(i + 1) % a.length]![0] * p[1], 0)) / 2;
const textos = (ps: readonly Primitiva[]) => ps.flatMap((q) => (q.tipo === "texto" ? [q] : []));

describe("leer el cajetín de un DXF", () => {
  const { cajetin: c, avisos } = leerCajetin(dxf(1));

  it("mide lo que mide en papel, esté dibujado en mm, en cm o en m", () => {
    expect([c.nombre, c.ancho, c.alto]).toEqual(["CAJETIN", 140, 56]);
    for (const u of [10, 0.01]) expect(leerCajetin(dxf(u)).cajetin).toEqual(c);
    expect(esCajetin(JSON.parse(JSON.stringify(c)))).toBe(true);
    expect(esCajetin({ ...c, ancho: 900 })).toBe(false);
  });

  it("sus rellenos, con sus huecos", () => {
    expect(c.rellenos).toHaveLength(1);
    const [fuera, dentro] = c.rellenos[0]!.map(area).sort((a, b) => b - a);
    expect(fuera).toBeCloseTo(100, 6);
    expect(dentro! / (Math.PI * 9)).toBeGreaterThan(0.995);
  });

  it("sus atributos: lo que pone cada uno y lo que puede ocupar", () => {
    const de = (d: string) => c.campos.filter((x) => x.dato === d);
    expect([de("obra").length, de("titulo").length, de("numero").length, de("escala").length, de("fecha").length]).toEqual([2, 2, 1, 1, 1]);
    // El plano, hasta la raya del número; la escala, hasta el rótulo de la fecha
    expect(de("titulo")[0]!.ancho).toBeCloseTo(60, 6);
    expect(de("escala")[0]!.ancho).toBeCloseTo(22, 6);
    expect(de("numero")[0]!.ancho).toBeCloseTo(22, 6);
    expect(avisos).toEqual(["El atributo «TELEFONO» no es de los que rellena el programa: sale siempre «000»."]);
    expect(["Nº_PROYECTO", "Promotor 2", "OBSERVACIONES"].map(datoDeEtiqueta)).toEqual(["expediente", "promotor", null]);
  });

  it("lo que no vale se dice", () => {
    expect(() => leerCajetin(new TextEncoder().encode("AC1032      "))).toThrow(/DWG/);
    expect(() => leerCajetin(new TextEncoder().encode("0\nSECTION\n2\nENTITIES\n0\nENDSEC\n0\nEOF\n"))).toThrow(/ningún bloque de cajetín/);
    // Con el marco de la hoja dentro
    const marco: Par[] = [[0, "LINE"], [8, "0"], [10, -40], [20, 0], [30, 0], [11, -40], [21, 28], [31, 0]];
    expect(() => leerCajetin(dxf(1, [marco]))).toThrow(/la hoja entera/);
  });
});

describe("el cajetín propio en las láminas", () => {
  const { cajetin } = leerCajetin(dxf(1));
  const p = JSON.parse(readFileSync("validacion/ejemplos/app/muestrario.json", "utf8")) as ProyectoPlanos;

  it("un título largo encoge hasta caber en sus renglones", () => {
    for (const titulo of ["Pilares", "Forjado de la planta primera: refuerzos superiores en X", "Forjado de la planta de instalaciones y casetones: refuerzos inferiores en X (zona 12 de 14)"]) {
      const t = textos(dibujarCajetin(cajetin, [0, 0], { titulo })).filter((q) => q.negrita && q.texto !== "000");
      expect(t.length).toBeLessThanOrEqual(2);
      for (const q of t) expect(anchoTexto(q.texto, q.h, true)).toBeLessThanOrEqual(60 + 1e-9);
      expect(t.map((q) => q.texto).join(" ")).toBe(titulo);
    }
  });

  it.each([{}, { formato: "A1" as const }, { formato: "A3" as const, escala: 100 as const }])("con %j, ni textos pisados ni nada fuera, y sus datos", (planos) => {
    const j = juegoPlanos({ ...p, planos: { ...planos, fecha: "Diciembre 2026" } }, { cajetin });
    expect(j.laminas.length).toBeGreaterThan(3);
    for (const l of j.laminas) {
      const ts = textos(l.papel).map((q) => ({ q, e: esquinasTexto(q, 1) }));
      for (const { q, e } of ts) for (const [x, y] of e) expect(x > 0 && x < l.ancho && y > 0 && y < l.alto, q.texto).toBe(true);
      for (let a = 0; a < ts.length; a++) for (let b = a + 1; b < ts.length; b++) if (sePisan(ts[a]!.e, ts[b]!.e)) expect.fail(`${l.numero}: «${ts[a]!.q.texto}» y «${ts[b]!.q.texto}» se pisan`);
      const t = ts.map((x) => x.q.texto);
      for (const x of [l.numero, "Diciembre 2026", `FORMATO ${l.formato}`, NOTA_VALIDACION]) expect(t, l.numero).toContain(x);
      // El dibujo no entra en el cajetín
      for (const v of l.ventanas) expect(v.rect[0] + v.rect[2] <= l.ancho - 10 - 140 + 1e-6 || v.rect[1] >= 10 + 56 - 1e-6, l.numero).toBe(true);
    }
    expect(dxfLaminas(j.laminas)).toContain("Diciembre 2026");
    expect(svgLamina(j.laminas[0]!)).toContain("Diciembre 2026");
  });

  it("un borrador no lleva la firma", () => {
    const lineas = (borrador: boolean) => juegoPlanos(p, { cajetin, ...(borrador ? { borrador: { "*": ["x"] } } : {}) }).laminas[1]!.papel.filter((q) => q.tipo === "linea").length;
    expect(cajetin.firma).toHaveLength(1);
    expect(lineas(false) - lineas(true)).toBe(1);
  });
});
