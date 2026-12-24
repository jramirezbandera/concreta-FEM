/** Fase UN4: la chapa colaborante en la tabla Forjados, en la herramienta Forjado y en los materiales de la obra. */
import { describe, expect, it } from "vitest";
import type { ChapaColaborante, ModeloFisico, PanoUnidireccional } from "../compilador/fisico.ts";
import { CHAPAS, espesoresChapa, fichaDeChapa, lineaChapa } from "../secciones/chapas.ts";
import { comoOtra, leerChapa, textoChapa } from "./chapas.ts";
import { faltaForjado, pesoPlantillaForjado, viguetaPlantilla } from "./dibujo/piezas.ts";
import { croquisForjado } from "./ficha.ts";
import { piezasACambiar } from "./obra.ts";
import { aChapa, CHAPA_TIPICA, contexto, DEF_TABLAS, tipologiaFila } from "./tablas.ts";

const T = DEF_TABLAS.forjados;
const chapa: ChapaColaborante = { perfil: "MT-60", espesor: 0.75, canto: 0.12, material: "HA-25" };
const pano: PanoUnidireccional = { id: "F1", planta: "N1", contorno: [[0, 0], [5, 0], [5, 3], [0, 3]], direccion: 90, intereje: 1, chapa };
const m = (p: PanoUnidireccional = pano): ModeloFisico =>
  ({ plantas: [{ id: "N1", altura: null }, { id: "N0", altura: 3 }], materiales: [{ id: "HA-25", tipo: "hormigon", fck: 25 }, { id: "HA-30", tipo: "hormigon", fck: 30 }], secciones: [], panos: [p], casos: [{ id: "G", pesoPropio: true }], cargas: [] }) as ModeloFisico;

describe("la celda de la chapa", () => {
  it("ida y vuelta de las del catálogo, con otro acero y con su ficha", () => {
    for (const c of CHAPAS)
      for (const espesor of espesoresChapa(c.id)) {
        expect(leerChapa(textoChapa({ perfil: c.id, espesor }))).toEqual({ perfil: c.id, espesor });
        expect(leerChapa(textoChapa({ perfil: c.id, espesor, fyp: 280 }))).toEqual({ perfil: c.id, espesor, fyp: 280 });
        const otra = { perfil: "Chapa X 59", espesor, ficha: { ...fichaDeChapa({ perfil: c.id, espesor })!, fuente: "Fabricante, 2025; hoja 3" } };
        expect(leerChapa(textoChapa(otra))).toEqual(otra);
        expect(leerChapa(textoChapa(comoOtra({ perfil: c.id, espesor })))).toEqual(comoOtra({ perfil: c.id, espesor }));
      }
  });
  it.each([
    ["mt60 0.75", { perfil: "MT-60", espesor: 0.75 }],
    ["MT-60 0,75 mm S280GD", { perfil: "MT-60", espesor: 0.75, fyp: 280 }],
  ])("admite «%s»", (t, c) => expect(leerChapa(t)).toEqual(c));
  it.each([
    ["MT-60", /espesor/],
    ["MT-60 0,9", /0,75/],
    ["XX 1", /catálogo/],
    ["X 1 { alto=60 }", /falta/],
    ["X 1 { alto=60; cosa=3 }", /cosa/],
  ])("dice qué le pasa a «%s»", (t, dice) => expect(leerChapa(t)).toMatch(dice));
});

describe("la tabla Forjados", () => {
  const ctx = contexto(m());
  it("ida y vuelta, también con la ficha propia y continua", () => {
    for (const p of [pano, { ...pano, continuas: true }, { ...pano, chapa: { ...chapa, perfil: "Otra", ficha: comoOtra(chapa).ficha! } }]) {
      const x = contexto(m(p));
      const f = T.fila(p as never, x);
      expect(tipologiaFila(f, x)).toBe("chapa");
      const r = T.objeto(f, x);
      expect(r).toMatchObject({ ok: true, coleccion: "panos", objeto: p });
    }
  });
  it("de viguetas de hormigón a chapa y al revés, sin restos", () => {
    const f = T.fila(pano as never, ctx);
    const viguetas = T.conValor!(f, "chapa", "");
    expect(T.objeto(viguetas, ctx)).toMatchObject({ ok: true, objeto: { intereje: 0.7, vigueta: { ancho: 0.12, material: "HA-25" } } });
    const vuelta = T.conValor!(viguetas, "chapa", CHAPA_TIPICA.chapa);
    expect(T.objeto(vuelta, ctx)).toMatchObject({ ok: true, objeto: pano });
    const maciza = T.conValor!(f, "tipo", "maciza");
    expect(T.objeto(maciza, ctx)).toMatchObject({ ok: true, coleccion: "losas", objeto: { espesor: 0.12, material: "HA-25" } });
  });
  it("sólo enseña lo suyo", () => {
    const f = T.fila(pano as never, ctx);
    for (const k of ["seccion", "nervio", "cantoBovedilla", "capa", "bovedilla", "relleno"]) expect(T.sobra!(k, ctx, f), k).toBe(true);
    for (const k of ["chapa", "espesor", "material", "continuas"]) expect(T.sobra!(k, ctx, f) || !T.aplica!(k, f), k).toBe(false);
  });
  it("el canto de partida es el menor de la chapa, si pide más", () => {
    for (const c of CHAPAS) {
      const p = { ...pano, chapa: { perfil: c.id, espesor: espesoresChapa(c.id)[0]!, canto: Number(aChapa(textoChapa({ perfil: c.id, espesor: espesoresChapa(c.id)[0]! }), "HA-25").espesor!.replace(",", ".")), material: "HA-25" } };
      expect(p.chapa.canto).toBeGreaterThanOrEqual(0.12);
    }
  });
  it("el croquis lleva la chapa, y el material de la obra le llega", () => {
    expect(croquisForjado(T.fila(pano as never, ctx), ctx)).toMatchObject({ canto: 0.12, chapa: { perfil: "MT-60", espesor: 0.75 } });
    expect(piezasACambiar(m(), "forjados", "HA-30")).toEqual(["F1"]);
  });
});

describe("la herramienta Forjado", () => {
  it("da el paño con su chapa y dice qué falta", () => {
    const t = { tipo: "unidireccional" as const, vigueta: "chapa" as const, chapa: { perfil: "MT-60", espesor: 0.75 }, espesor: 0.12, material: "HA-25" };
    expect(viguetaPlantilla(m(), t)).toEqual({ intereje: 1, chapa });
    expect(pesoPlantillaForjado(m(), t)!.pp).toBeGreaterThan(1.8);
    expect(faltaForjado(m(), t)).toBeNull();
    expect(faltaForjado(m(), { ...t, espesor: undefined as never })).toMatch(/canto/);
    expect(faltaForjado(m(), { ...t, espesor: 0.08 })).toMatch(/hormigón|canto/);
    expect(faltaForjado(m(), { ...t, chapa: undefined as never })).toMatch(/chapa/);
  });
});

it("la línea de la chapa deja el hormigón de su ficha", () => {
  for (const c of CHAPAS) {
    const f = fichaDeChapa({ perfil: c.id, espesor: espesoresChapa(c.id)[0]! })!;
    const L = lineaChapa(f, f.paso);
    const bajo = L.slice(1).reduce((s, [x, y], i) => s + ((x - L[i]![0]) * (y + L[i]![1])) / 2, 0);
    expect(bajo / f.paso, c.id).toBeCloseTo(f.hueco, 0);
  }
});
