/**
 * Las vigas peraltadas (`Viga.posicion`): la cara inferior en la del forjado y el resto del canto por
 * encima.
 * - sin `posicion`, con "descolgada" escrita o con una viga plana peraltada, el mismo modelo analítico;
 * - sólo cambia lo que la viga ocupa en el nudo de cada pilar: el tramo de debajo, libre hasta la cara
 *   inferior del forjado; el de encima arranca sobre la viga (a mano, con los dos planos del forjado);
 * - el peso es el de la descolgada (se solapa con el forjado en todo su canto), y sobre un muro, además,
 *   lo que sube sobre la cota; el esperado de A3, sin la malla, es el calculado;
 * - con el eje en el centro de la viga, su sitio de verdad, que puede quedar por encima del plano;
 * - lo que no se puede: un forjado inclinado, una sección que no es rectangular de hormigón;
 * - el sólido: sube hasta donde dice el compilador, también a través de un paño.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { pesoPropioEsperado, Plantas } from "../agente/sensatez.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { casosValidos } from "../pruebas/comparar.ts";
import { valido } from "../pruebas/metamorficasFisicas.ts";
import { piezasSolido } from "../visor/solido.ts";
import { compilar, type ResultadoCompilacion } from "./compilar.ts";
import { desnivelesVigasFisico } from "./desniveles.ts";
import type { ModeloFisico, OpcionesCompilacion, Vec2, Viga } from "./fisico.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

type Valido = Extract<ResultadoCompilacion, { valido: true }>;
const L = 6;
const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const op: OpcionesCompilacion = { tamanoMalla: 1 };

/** Dos plantas; en N1, una losa de 25 en dos vanos y una viga V en x = 6 entre pilares. */
function modelo(v: Partial<Viga> = {}, o: { h?: number; desnivel?: number; muro?: boolean; pano?: boolean } = {}): ModeloFisico {
  const contorno = rect(-0.15, -0.15, 2 * L + 0.15, L + 0.15);
  return {
    plantas: [
      { id: "N2", altura: null },
      { id: "N1", altura: 3 },
      { id: "N0", altura: 3 },
    ],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }],
    secciones: [
      { id: "p", material: "H", forma: "rectangular", b: 0.3, h: 0.3 },
      { id: "v", material: "H", forma: "rectangular", b: 0.3, h: o.h ?? 0.6 },
      { id: "t", material: "H", forma: "T", bf: 0.7, hf: 0.05, bw: 0.12, h: 0.25 },
    ],
    pilares: [0, L, 2 * L].flatMap((x, i) => [0, L].map((y, j) => ({ id: `P${i + 1}${j + 1}`, x, y, desde: "N0", hasta: "N2", seccion: "p" }))),
    vigas: [
      { id: "V", planta: "N1", puntos: [[L, 0], [L, L]], seccion: "v", ...v },
      ...(o.pano ? ([[0, "VA"], [2 * L, "VB"]] as const).map(([x, id]): Viga => ({ id, planta: "N1", puntos: [[x, 0], [x, L]], seccion: "p" })) : []),
    ],
    ...(o.muro ? { muros: [{ id: "M", desde: "N0", hasta: "N1", puntos: [[L, 0], [L, L]] as Vec2[], espesor: 0.2, material: "H" }] } : {}),
    losas: o.pano ? [] : [{ id: "A", planta: "N1", material: "H", espesor: 0.25, contorno, ...(o.desnivel !== undefined ? { desnivel: o.desnivel } : {}) }],
    ...(o.pano ? { panos: [{ id: "F", planta: "N1", contorno: rect(0, 0, 2 * L, L), direccion: 0, intereje: 0.7, seccion: "t" }] } : {}),
    casos: [{ id: "G", pesoPropio: true }],
    cargas: [],
  };
}

const red = (v?: readonly number[]) => v?.map((x) => Math.round(x * 1e12) / 1e12 + 0);
const offsets = (r: Valido, id: string) => {
  const o = r.modelo.barras!.find((b) => b.id === id)!.offsets ?? {};
  return { i: red(o.i), j: red(o.j) };
};
const peso = (f: ModeloFisico) => {
  const c = casosValidos(calcular(valido(compilar(f, op)).modelo))[0]!;
  let s = 0;
  for (let i = 2; i < c.reacciones.length; i += 6) s += c.reacciones[i]!;
  return s;
};
const esperado = (f: ModeloFisico) => pesoPropioEsperado(f, new Plantas(f)).reduce((s, x) => s + x.esperado, 0);

describe("vigas peraltadas", () => {
  it("sin posición, con «descolgada» o con una viga plana, el mismo modelo analítico", () => {
    const sin = valido(compilar(modelo(), op));
    expect(JSON.stringify(valido(compilar(modelo({ posicion: "descolgada" }), op)).modelo)).toBe(JSON.stringify(sin.modelo));
    const plana = valido(compilar(modelo({}, { h: 0.25 }), op));
    const planaP = valido(compilar(modelo({ posicion: "peraltada" }, { h: 0.25 }), op));
    expect(JSON.stringify(planaP.modelo)).toBe(JSON.stringify(plana.modelo));
    expect(planaP.hipotesis.some((h) => h.startsWith("Vigas peraltadas"))).toBe(false);
  });

  it("el nudo del pilar: libre hasta el forjado por debajo y sobre la viga por encima", () => {
    const d = valido(compilar(modelo(), op));
    expect(offsets(d, "P21:N1").j).toEqual([0, 0, -0.6]);
    expect(offsets(d, "P21:N2").i).toBeUndefined();
    const p = valido(compilar(modelo({ posicion: "peraltada" }), op));
    expect(offsets(p, "P21:N1").j).toEqual([0, 0, -0.25]);
    expect(offsets(p, "P21:N2").i).toEqual([0, 0, 0.35]);
    // Los pilares a los que no llega, como antes; y la viga, con el eje en el plano
    expect(offsets(p, "P11:N1")).toEqual(offsets(d, "P11:N1"));
    expect(offsets(p, "P11:N2")).toEqual(offsets(d, "P11:N2"));
    expect(p.modelo.barras!.filter((b) => b.id.startsWith("V:"))).toEqual(d.modelo.barras!.filter((b) => b.id.startsWith("V:")));
    expect(p.hipotesis.find((h) => h.startsWith("Vigas peraltadas"))).toContain("V, 0,35 m sobre la cota");
    expect(p.hipotesis.some((h) => h.startsWith("Forjados con desnivel"))).toBe(false);
  });

  it("con el plano medio, medio canto del forjado por debajo y el resto por encima", () => {
    const p = valido(compilar(modelo({ posicion: "peraltada" }), { ...op, planoForjado: "medio" }));
    expect(offsets(p, "P21:N1").j).toEqual([0, 0, -0.125]);
    expect(offsets(p, "P21:N2").i).toEqual([0, 0, 0.475]);
  });

  it("junto a un forjado con desnivel, desde su cara inferior", () => {
    const f = modelo({ posicion: "peraltada" }, { desnivel: -0.1 });
    expect(desnivelesVigasFisico(f).get("V")).toBeCloseTo(0.25, 12);
    const p = valido(compilar(f, op));
    expect(offsets(p, "P21:N1").j).toEqual([0, 0, -0.35]);
    expect(offsets(p, "P21:N2").i).toEqual([0, 0, 0.25]);
  });

  it("pesa lo que la descolgada; sobre un muro, además, lo que sube sobre la cota", () => {
    expect(peso(modelo({ posicion: "peraltada" }))).toBeCloseTo(peso(modelo()), 9);
    const muro = { muro: true };
    // El muro de 20 llega a la cota: en sus 6 m, γ·0,2·0,35 más que la descolgada (que cuelga dentro de él)
    expect(peso(modelo({ posicion: "peraltada" }, muro)) - peso(modelo({}, muro))).toBeCloseTo(25 * 0.2 * 0.35 * L, 6);
    for (const f of [modelo({ posicion: "peraltada" }), modelo({ posicion: "peraltada" }, { desnivel: -0.1 }), modelo({ posicion: "peraltada" }, muro), modelo({ posicion: "peraltada" }, { pano: true })])
      expect(esperado(f)).toBeCloseTo(peso(f), 6);
  });

  it("con el eje en el centro de la viga, en su sitio de verdad", () => {
    const z = (v: Partial<Viga>) => {
      const r = valido(compilar(modelo({ insercion: "superior", ...v }), op));
      const b = r.modelo.barras!.find((x) => x.id.startsWith("V:"))!;
      return red(b.offsets!.i)![2];
    };
    expect(z({})).toBe(-0.3);
    expect(z({ posicion: "peraltada" })).toBe(0.05); // de −0,25 a +0,35, el centro a +0,05
  });

  it("lo que no se puede, con su motivo", () => {
    const codigos = (f: ModeloFisico) => compilar(f, op).diagnosticos;
    const T = modelo({ posicion: "peraltada", seccion: "t" });
    expect(codigos(T).find((d) => d.severidad === "error")?.mensaje).toContain("rectangular de hormigón");
    const inclinada = modelo({ posicion: "peraltada" });
    const g: ModeloFisico = { ...inclinada, losas: [{ ...inclinada.losas![0]!, planta: "N2", plano: [{ x: 0, y: 0 }, { x: 2 * L, y: 0, dz: 1 }] } as never], vigas: [{ ...inclinada.vigas![0]!, planta: "N2" }] };
    expect(codigos(g).map((d) => d.codigo)).toContain("viga/peraltada-inclinada");
    const sola = codigos({ ...inclinada, losas: [] });
    expect(sola.find((d) => d.codigo === "viga/peraltada-sin-forjado")?.severidad).toBe("aviso");
    expect(compilar({ ...inclinada, vigas: [{ ...inclinada.vigas![0]!, posicion: "arriba" as never }] }, op).valido).toBe(false);
  });

  it("el sólido sube hasta la cara superior de la viga, también a través de un paño", () => {
    for (const pano of [false, true]) {
      const s = piezasSolido(modelo({ posicion: "peraltada" }, { pano }));
      const z = s.piezas.find((x) => x.id === "V")!.caras.flatMap((c) => c.p.map((q) => q[2]));
      expect(Math.max(...z)).toBeCloseTo(3.35, 9);
      // Bajo el paño no queda nada de ella: su parte de dentro la dibuja el paño
      expect(Math.min(...z)).toBeCloseTo(pano ? 3 : 2.75, 9);
    }
  });
});
