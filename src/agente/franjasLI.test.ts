/**
 * LI3 (`docs/fem3d/losas-inclinadas.md` §10): lo que dan las consultas en una losa inclinada.
 * - `fem consultar franjas` y `franja`: las franjas existen (ya no hay aviso), con su escala, el ancho
 *   real y el axil de cada estación, que es el de `EsfuerzosFranjas` combinado;
 * - `Consultas.viga`: las caras de los apoyos de una viga inclinada, a su distancia real, y su axil con
 *   valor (sus nudos no son del diafragma);
 * - los mapas de membrana de una losa inclinada no son nulos.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { casosValidos } from "../pruebas/comparar.ts";
import { cubierta } from "../pruebas/cubiertas.ts";
import { valido } from "../pruebas/metamorficasFisicas.ts";
import { conjuntoCombinaciones } from "./combinaciones.ts";
import { franja, franjas } from "./consultas.ts";
import { envolventeCampo, ResultadosRender } from "./render/index.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const OP = { tamanoMalla: 0.75 };
function consultas(f: ModeloFisico): Consultas {
  const r = valido(compilar(f, OP));
  return new Consultas(f, r, casosValidos(calcular(r.modelo)), OP);
}

describe("LI3: las consultas de una losa inclinada", () => {
  it("franjas y franja: sin el aviso de antes, con la escala, el ancho real y el axil", () => {
    const q = consultas(cubierta({ p: 0.3 }));
    const cj = conjuntoCombinaciones(q, { tipo: "expresiones", expresiones: ["G", "1.35*G+1.5*CM"] });
    if (!cj.valido) throw new Error("sin combinaciones");
    const todas = franjas(q, cj.valor, { losa: "A" });
    if (!todas.valido) throw new Error("franjas no válidas");
    expect(todas.diagnosticos.some((d) => d.codigo === "franja/losa-inclinada")).toBe(false);
    expect(todas.valor.franjas.length).toBeGreaterThan(10);
    const k = Math.hypot(1, 0.3);
    for (const f of todas.valor.franjas) {
      expect(f.escala!.d).toBeCloseTo(f.direccion === 1 ? k : 1, 12);
      expect(f.escala!.n).toBeCloseTo(f.direccion === 1 ? 1 : k, 12);
      expect(f.traccion !== null || f.compresion !== null).toBe(true);
    }
    // Una franja a lo largo de la pendiente: el axil de cada estación, el de EsfuerzosFranjas combinado
    const id = todas.valor.franjas.find((f) => f.direccion === 1 && f.t[0] < 6 && f.t[1] > 6)!.id;
    const una = franja(q, cj.valor, id);
    if (!una.valido) throw new Error("franja no válida");
    expect(una.valor.escala).toEqual({ d: k, n: 1 });
    const est = q.franja(id);
    if (!est.valido) throw new Error("franja no válida");
    una.valor.estaciones.forEach((e, i) => {
      const ax = est.valor.estaciones[i]!.axiles!;
      const [a, b] = [ax[0]!, 1.35 * ax[0]! + 1.5 * ax[1]!];
      expect(e.axilMax![0]).toBeCloseTo(Math.max(a, b), 9);
      expect(e.axilMin![0]).toBeCloseTo(Math.min(a, b), 9);
      expect(e.axilMax![1]).toBe(a >= b ? "G" : "1.35*G+1.5*CM");
    });
    // La horizontal, sin axiles ni escala
    const h = consultas(cubierta({}));
    const cjh = conjuntoCombinaciones(h, { tipo: "expresiones", expresiones: ["G"] });
    if (!cjh.valido) throw new Error("sin combinaciones");
    const fh = franjas(h, cjh.valor, { losa: "A" });
    if (!fh.valido) throw new Error("franjas no válidas");
    for (const f of fh.valor.franjas) expect("escala" in f || "traccion" in f).toBe(false);
  });

  it("los vanos de una viga inclinada: las caras de sus apoyos a su distancia real y el axil con valor", () => {
    const q = consultas(cubierta({ p: 0.3, vigas: true }));
    const k = Math.hypot(1, 0.3);
    // VX1 sube por el faldón A de P4 a P5 y baja por el B hasta P6: pilares de 30 × 30
    const v = q.viga("VX1");
    if (!v.valido) throw new Error("viga no válida");
    expect(v.valor.apoyos.map((a) => a.objeto)).toEqual(["P4", "P5", "P6"]);
    expect(v.valor.apoyos[0]!.caras[1]).toBeCloseTo(0.15 * k, 9);
    expect(v.valor.apoyos[1]!.s).toBeCloseTo(6 * k, 9);
    expect(v.valor.apoyos[1]!.caras[0]).toBeCloseTo((6 - 0.15) * k, 9);
    expect(v.valor.vanos[0]!.hasta - v.valor.vanos[0]!.desde).toBeCloseTo(5.7 * k, 9);
    expect(v.valor.axilSinValor).toBe(false);
    // La cumbrera es horizontal, pero sus nudos tampoco son del diafragma
    const c = q.viga("VY1");
    if (!c.valido) throw new Error("viga no válida");
    expect(c.valor.apoyos[0]!.caras[1]).toBeCloseTo(0.15, 12);
    expect(c.valor.axilSinValor).toBe(false);
    // En la cubierta horizontal, lo de siempre
    const h = consultas(cubierta({ vigas: true })).viga("VX1");
    if (!h.valido) throw new Error("viga no válida");
    expect(h.valor.apoyos[0]!.caras[1]).toBe(0.15);
    expect(h.valor.axilSinValor).toBe(true);
  });

  it("los mapas de membrana de una cubierta inclinada no son nulos (en la horizontal con diafragma, sí)", () => {
    for (const [p, nulo] of [[0.3, false], [0, true]] as const) {
      const f = cubierta({ p });
      const r = valido(compilar(f, OP));
      const q = new Consultas(f, r, casosValidos(calcular(r.modelo)), OP);
      const cj = conjuntoCombinaciones(q, { tipo: "expresiones", expresiones: ["G", "G+CM"] });
      if (!cj.valido) throw new Error("sin combinaciones");
      const rr = new ResultadosRender(q, r);
      for (const campo of ["f11", "f22", "f12"] as const) {
        const { v } = envolventeCampo(rr, "N1", campo, cj.valor, "max");
        // (las láminas rígidas de las huellas de los pilares no tienen valor)
        const mayor = Math.max(...Array.from(v).filter(Number.isFinite).map(Math.abs));
        if (nulo) expect(mayor).toBeLessThan(1e-6);
        else expect(mayor).toBeGreaterThan(5);
      }
    }
  });
});
