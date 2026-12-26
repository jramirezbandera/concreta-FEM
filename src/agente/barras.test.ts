/**
 * Fase BN2 (`docs/fem3d/barras.md` §5): las barras entre dos niveles en la capa de agente.
 * - Peso propio de A3: el esperado (γ·A por la longitud real, en la planta del extremo alto salvo la
 *   zona rígida del bajo) es el del cálculo, planta a planta, a precisión de máquina.
 * - Bajada tributaria: el peso y las cargas verticales de una barra, a sus dos extremos como una
 *   biapoyada; con una barra en un pórtico sin losas, la suma de las bajadas es la de las cargas.
 * - `barra/compresion`: la diagonal «sólo tracción» comprimida con la gravedad, y sólo si hay alguna.
 * - `fem consultar pieza` de una barra: sus extremos a lo largo de ella.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { cubiertaParYNudillo, porticoAcero, porticoArriostrado } from "../pruebas/barras.ts";
import { casosValidos } from "../pruebas/comparar.ts";
import { conjuntoCombinaciones } from "./combinaciones.ts";
import { pieza, resumen } from "./consultas.ts";
import { VERSION_ESQUEMA } from "./proyecto.ts";
import { pesoPropioCalculado, pesoPropioEsperado, Plantas, sensatezPrevia } from "./sensatez.ts";
import { sensatezResultados } from "./sensatezResultados.ts";
import { bajadaTributaria } from "./tributaria.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

function preparar(f: ModeloFisico) {
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const casos = casosValidos(calcular(c.modelo));
  const q = new Consultas(f, c, casos);
  const res = resumen({ esquema: VERSION_ESQUEMA, modelo: f }, c);
  if (!res.valido) throw new Error("sin resumen");
  return { c, q, res: res.valor };
}

describe("BN2: peso propio esperado de A3", () => {
  for (const [nombre, f] of [["arriostrado", porticoArriostrado()], ["acero", porticoAcero()], ["cubierta (MD3)", cubiertaParYNudillo()]] as [string, ModeloFisico][]) {
    it(`${nombre}: el esperado es el del cálculo en cada planta`, () => {
      const esperado = pesoPropioEsperado(f, new Plantas(f));
      const calculado = pesoPropioCalculado(f, undefined)!;
      for (const x of esperado) {
        const c = calculado.get(x.planta) ?? 0;
        expect(Math.abs(c - x.esperado) / Math.max(1, Math.abs(c)), x.planta).toBeLessThan(1e-9);
      }
      expect(esperado.some((x) => (x.barras ?? 0) > 0)).toBe(true);
    });
  }
  it("sin barras, no hay campo de barras", () => {
    const f = { ...porticoArriostrado(), barras: undefined, cargas: porticoArriostrado().cargas!.filter((c) => c.tipo !== "barra") };
    expect(pesoPropioEsperado(f, new Plantas(f)).every((x) => !("barras" in x))).toBe(true);
  });
});

describe("BN2: bajada tributaria", () => {
  it("sin losas, la suma de las bajadas en la base es el peso y las cargas verticales (barras incluidas)", () => {
    const f = porticoAcero();
    const casos = new Set(["G", "Q"]);
    const bajadas = bajadaTributaria(f, casos);
    // Lo que llega a la cabeza de los tramos de la planta más baja, más el peso de esos tramos
    const { q } = preparar(f);
    let reaccion = 0;
    const k = f.casos.findIndex((c) => c.id === "G");
    const kq = f.casos.findIndex((c) => c.id === "Q");
    for (const p of f.pilares!) {
      const n = q.mapeo.nudosPilar[`${p.id}@C`]!;
      reaccion += q.casos[k]!.reacciones[6 * n + 2]! + q.casos[kq]!.reacciones[6 * n + 2]!;
    }
    // El peso de los tramos de abajo (de C a P1), que la bajada no lleva a la cabeza
    const A = (f.secciones.find((s) => s.id === "HEB") as Extract<ModeloFisico["secciones"][number], { forma: "general" }>).A;
    const abajo = f.pilares!.length * 78.5 * A * 4;
    const enCabeza = bajadas.filter((b) => b.planta === "P1").reduce((s, b) => s + b.bajada, 0);
    // Las barras que arrancan en C (X1, X2, T4) dejan parte de lo suyo en la base, fuera de los pilares
    expect(enCabeza + abajo).toBeLessThan(reaccion);
    expect((enCabeza + abajo) / reaccion).toBeGreaterThan(0.97);
  });
});

describe("BN2: barra/compresion y la consulta de una barra", () => {
  let M: ReturnType<typeof preparar>;
  beforeAll(() => {
    M = preparar(porticoArriostrado());
  });
  it("la diagonal sólo a tracción comprimida con la gravedad lleva el aviso", () => {
    const s = sensatezResultados(M.q, M.res);
    const c = s.comprobaciones.find((x) => x.codigo === "barra/compresion")!;
    expect(c.estado).toBe("avisos");
    expect(c.avisos.map((a) => a.ids)).toEqual([["X1"]]);
  });
  it("sin barras sólo a tracción, no hay comprobación", () => {
    const f = porticoArriostrado();
    const g = { ...f, barras: f.barras!.map(({ soloTraccion: _s, ...b }) => b) };
    const x = preparar(g);
    expect(sensatezResultados(x.q, x.res).comprobaciones.some((c) => c.codigo === "barra/compresion")).toBe(false);
  });
  it("fem consultar pieza: los extremos a lo largo de la barra", () => {
    const cj = conjuntoCombinaciones(M.q, { tipo: "casos" });
    if (!cj.valido) throw new Error("sin conjunto");
    const r = pieza(M.q, cj.valor, "X1");
    if (!r.valido) throw new Error(r.diagnosticos[0]!.mensaje);
    const v = r.valor as { tipo: string; leyenda: { orden: string[]; pesimos?: string }; extremos: Record<string, { v: number; comb: string }> };
    expect(v.tipo).toBe("barra");
    // sin el sismo del programa, la leyenda no habla de signos pésimos
    expect(v.leyenda.orden).toEqual(["N", "Vy", "Vz", "T", "My", "Mz"]);
    expect(v.leyenda.pesimos).toBeUndefined();
    expect(v.extremos["N+"]!.comb).toBe("W");
    // 3,6909 desde TP (la torsión de los pilares de hormigón ×0,1; antes 3,7066, desde la fase PB, y 3,7060)
    expect(v.extremos["N+"]!.v).toBeCloseTo(3.691, 3);
    expect(v.extremos["N-"]!.v).toBeLessThan(0);
  });
});

describe("el umbral de las secciones de barras (`dimensionBarra`, de 0,01 a 1 m)", () => {
  const aviso = (D: number) => {
    const f = porticoArriostrado();
    const ids = new Set(f.barras!.map((b) => b.seccion));
    f.secciones = f.secciones.map((s) => (ids.has(s.id) ? { id: s.id, material: s.material, forma: "circular" as const, D } : s));
    return sensatezPrevia(f).find((c) => c.codigo === "sensatez/seccion")!.avisos.length > 0;
  };
  it("un redondo de Ø10 a Ø60 no avisa; uno en cm (Ø20 como «2») o en mm, sí", () => {
    expect(aviso(0.01)).toBe(false);
    expect(aviso(0.02)).toBe(false);
    expect(aviso(0.6)).toBe(false);
    expect(aviso(2)).toBe(true);
    expect(aviso(0.008)).toBe(true);
  });
});

describe("MD3: una cubierta de barras apoyadas en otras", () => {
  const f = cubiertaParYNudillo();
  it("la bajada llega entera a los pilares, pasando de las correas a los pares y de los pares a los durmientes", () => {
    const { q } = preparar(f);
    const casos = new Set(["G", "CM", "S"]);
    const r = bajadaTributaria(f, casos);
    const total = r.reduce((s, x) => s + x.bajada, 0);
    // El axil de la cabeza de cada pilar en los tres casos, a compresión positiva
    const N = (id: string) => {
      const t = q.pilar(id);
      if (!t.valido) throw new Error("pilar");
      return -[0, 1, 2].reduce((s, k) => s + t.valor[0]!.cabeza.esfuerzos[6 * k]!, 0);
    };
    // Lo que llega a la base menos el peso de los ocho pilares (3 m de 25 × 25)
    const base = f.pilares!.reduce((s, p) => s + ((t) => (t.valido ? -[0, 1, 2].reduce((a, k) => a + t.valor[0]!.base.esfuerzos[6 * k]!, 0) : NaN))(q.pilar(p.id)), 0);
    expect(total / (base - 8 * 25 * 0.0625 * 3)).toBeCloseTo(1, 9);
    for (const x of r) expect(x.bajada / N(x.pilar), x.pilar).toBeGreaterThan(0.9), expect(x.bajada / N(x.pilar), x.pilar).toBeLessThan(1.1);
  });
  it("sin avisos de sensatez propios de las barras; dibujar un durmiente como barra, sí", () => {
    const avisa = (g: ModeloFisico) => sensatezPrevia(g).flatMap((c) => (c.codigo === "sensatez/barra-como-viga" ? c.avisos : []));
    expect(avisa(f)).toEqual([]);
    const g: ModeloFisico = { ...f, vigas: f.vigas!.slice(1), barras: [...f.barras!, { id: "D1", inicio: { planta: "N1", x: 0, y: 0 }, fin: { planta: "N1", x: 0, y: 3 }, seccion: "durmiente" }], cargas: [...f.cargas!, { tipo: "barra", id: "q", caso: "CM", barra: "D1", ejes: "global", q: [0, 0, -1] }] };
    expect(avisa(g)).toHaveLength(1);
    // Una barra que pasa por debajo de un forjado: el forjado no apoya en ella
    const h: ModeloFisico = { ...porticoArriostrado(), barras: [...porticoArriostrado().barras!, { id: "BF", inicio: { planta: "P1", x: 0, y: 2 }, fin: { planta: "P1", x: 5, y: 2 }, seccion: "v" }] };
    expect(avisa(h).map((a) => a.ids?.[0])).toEqual(["BF"]);
    expect(avisa(porticoArriostrado())).toEqual([]);
  });
  it("la diagonal de una fachada no es un par, aunque al pilar le llegue el par de un porche", () => {
    const pilar = (id: string, x: number, y: number) => ({ id, x, y, desde: "C", hasta: "N1", seccion: "P25x25" });
    const g: ModeloFisico = {
      ...f,
      pilares: [pilar("A", 20, 0), pilar("B", 23, 0)],
      vigas: [],
      barras: [
        { id: "DG", inicio: { planta: "C", x: 20, y: 0 }, fin: { planta: "N1", x: 23, y: 0 }, seccion: "correa" },
        // Los pares del porche, a 10°, que mueren en la cabeza de los pilares
        ...[20, 23].map((x, i) => ({ id: `PP${i}`, inicio: { planta: "N1", x, y: 0 }, fin: { planta: "N1", x, y: -3, dz: -0.53 }, seccion: "par" })),
      ],
      cargas: [],
      faldones: [],
    };
    expect(sensatezPrevia(g).flatMap((c) => (c.codigo === "sensatez/faldon-sin-arriostrar" ? c.avisos : []))).toEqual([]);
  });
  it("un faldón sin diagonales avisa; con una diagonal, un forjado inclinado o las correas hasta un muro, no", () => {
    const avisa = (g: ModeloFisico) => sensatezPrevia(g).flatMap((c) => (c.codigo === "sensatez/faldon-sin-arriostrar" ? c.avisos : []));
    const sin = (...ids: string[]): ModeloFisico => ({ ...f, barras: f.barras!.filter((b) => !ids.some((x) => b.id.startsWith(x))) });
    expect(avisa(f)).toEqual([]);
    // Los dos faldones, cada uno con sus pares
    expect(avisa(sin("AR")).map((a) => a.ids)).toEqual([["PI1", "PI2", "PI3", "PI4"], ["PD1", "PD2", "PD3", "PD4"]]);
    expect(avisa(sin("ARI")).map((a) => a.ids![0])).toEqual(["PI1"]);
    expect(avisa(sin("ARI"))[0]!.mensaje).toContain("CO10, CO24, HI");
    // Sin correas, la hilera también necesita quien la sujete; sin ninguna, no hay nada que avisar
    expect(avisa(sin("AR", "CO"))).toHaveLength(2);
    expect(avisa(sin("AR", "CO", "HI"))).toEqual([]);
    // Un muro en el hastial, al que llegan
    const muro: ModeloFisico = { ...sin("AR"), muros: [{ id: "MH", puntos: [[0, 9.5], [6, 9.5]], desde: "C", hasta: "N1", espesor: 0.25, material: "HA-25" }] };
    expect(avisa(muro)).toEqual([]);
    const tablero: ModeloFisico = { ...sin("AR"), losas: [{ id: "T", planta: "N1", contorno: [[0, 0], [3, 0], [3, 9], [0, 9]], espesor: 0.1, material: "HA-25", plano: [{ x: 0, y: 0 }, { x: 3, y: 0, dz: 2 }] }] };
    expect(avisa(tablero).map((a) => a.ids![0])).toEqual(["PD1"]);
  });
});
