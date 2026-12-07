/**
 * Fase LI5 (LI-h, `docs/fem3d/losas-inclinadas.md` §13): los paños de viguetas inclinados.
 *
 * - Oráculo analítico: la vigueta biempotrada inclinada con carga uniforme (cortante, axil y momento de
 *   empotramiento exactos), con el peso propio y una carga por superficie real y otra en proyección.
 * - La cubierta a dos aguas de viguetas: los nudos, en su plano y fuera del diafragma; la carga de cada
 *   vigueta y la resultante de cada caso, con la superficie real; según la pendiente y según la horizontal.
 * - Sin `plano`, o con el plano horizontal de la planta, el modelo de siempre.
 * - Girada 90° y trasladada, lo mismo. Un paño y una losa inclinados que comparten la cumbrera.
 * - Los errores: con desnivel, una «rampa» de viguetas y los planos que no casan.
 * - El viento y el sismo del programa con la cubierta de viguetas.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { calcular } from "../motor/calcular.ts";
import type { ResultadoCaso } from "../motor/modelo.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { casosValidos } from "../pruebas/comparar.ts";
import { cubierta, cubiertaConAcciones, cubiertaViguetas, INTEREJE, L, PP_PANO } from "../pruebas/cubiertas.ts";
import { valido } from "../pruebas/metamorficasFisicas.ts";
import { Plantas, pesoPropioEsperado } from "../agente/sensatez.ts";
import { compilar, type ResultadoCompilacion } from "./compilar.ts";
import type { ModeloFisico } from "./fisico.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

type Valido = Extract<ResultadoCompilacion, { valido: true }>;

function resolver(f: ModeloFisico): { r: Valido; casos: ResultadoCaso[] } {
  const r = valido(compilar(f));
  return { r, casos: casosValidos(calcular(r.modelo)) };
}

/** Las barras de las viguetas, con su pieza. */
const viguetas = (r: Valido) => r.mapeo.barras.flatMap((b, i) => (b.tipo === "vigueta" ? [{ i, pieza: b.pieza }] : []));
/** Σ Fz de las reacciones de un caso. */
const sumaFz = (c: ResultadoCaso) => {
  let s = 0;
  for (let n = 0; n < c.reacciones.length / 6; n++) s += c.reacciones[6 * n + 2]!;
  return s;
};

describe("LI5: la vigueta biempotrada inclinada", () => {
  // Un paño de 6 × 3 m al 40 % entre dos vigas, con las viguetas (a 0,75) empotradas en apoyos en sus dos
  // extremos. La del centro lleva su intereje entero: W = s·L·w de carga vertical, con w por m² en planta.
  // Es una viga biempotrada de largo real Lr = L/cos θ con la carga normal W·cos θ: cortante W·cos θ/2,
  // momento de empotramiento W·cos θ·Lr/12 y, con los dos extremos fijos, axil ±W·sen θ/2
  const p = 0.4;
  const ys = [0.75, 1.5, 2.25];
  const [pp, q] = [3.5, 2];
  const f = {
    plantas: [{ id: "N1", altura: null, diafragma: "ninguno" }, { id: "N0", altura: 3 }],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }],
    secciones: [
      { id: "v", material: "H", forma: "rectangular", b: 0.3, h: 0.5 },
      { id: "T", material: "H", forma: "T", bf: 0.75, hf: 0.05, bw: 0.12, h: 0.3 },
    ],
    pilares: [],
    vigas: [
      { id: "VA", planta: "N1", puntos: [[0, 0], [0, 3]], seccion: "v" },
      { id: "VB", planta: "N1", puntos: [[6, 0], [6, 3]], seccion: "v" },
    ],
    apoyos: [0, 6].flatMap((x) => ys.map((y, j) => ({ id: `a${x}${j}`, planta: "N1", x, y, coartados: [true, true, true, true, true, true] }))),
    panos: [{ id: "F", planta: "N1", contorno: [[0, 0], [6, 0], [6, 3], [0, 3]], direccion: 0, intereje: 0.75, seccion: "T", pp, plano: [{ x: 0, y: 0 }, { x: 6, y: 0, dz: 6 * p }] }],
    casos: [{ id: "G", pesoPropio: true }, { id: "S", accion: { tipo: "S", psi: "nieve-hasta-1000" } }, { id: "CM" }],
    cargas: [
      { tipo: "superficie", id: "nieve", caso: "S", planta: "N1", pano: "F", q: [0, 0, -q] },
      { tipo: "superficie", id: "cm", caso: "CM", planta: "N1", pano: "F", q: [0, 0, -q] },
    ],
  } as unknown as ModeloFisico;
  const cos = 1 / Math.hypot(1, p);
  const sen = p * cos;
  const Lr = 6 / cos;
  // Carga por m² de planta de cada caso: el peso y la carga muerta, por superficie real; la nieve, en proyección
  const w = [pp / cos, q, q / cos];

  it("cortante, axil y momento de empotramiento, exactos", () => {
    const { r, casos } = resolver(f);
    const v2 = viguetas(r).filter((x) => x.pieza === "F:v2");
    expect(v2.length).toBe(1);
    const [ni, nj] = r.modelo.barras![v2[0]!.i]!.nudos.map((n) => r.modelo.nudos[n]!);
    expect([ni!.x, ni!.z, nj!.x, nj!.z]).toEqual([0, 3, 6, 3 + 6 * p]);
    casos.forEach((c, k) => {
      const W = 0.75 * 6 * w[k]!;
      const e = c.esfuerzosBarras.slice(12 * v2[0]!.i, 12 * v2[0]!.i + 12);
      // [N, Vy, Vz, T, My, Mz] en cada extremo
      expect(Math.abs(e[2]!)).toBeCloseTo((W * cos) / 2, 9);
      expect(Math.abs(e[8]!)).toBeCloseTo((W * cos) / 2, 9);
      expect(Math.abs(e[0]!)).toBeCloseTo((W * sen) / 2, 9);
      expect(e[0]! + e[6]!).toBeCloseTo(0, 9);
      expect(Math.abs(e[4]!)).toBeCloseTo((W * cos * Lr) / 12, 8);
      expect(Math.abs(e[10]!)).toBeCloseTo((W * cos * Lr) / 12, 8);
      for (const j of [1, 3, 5, 7, 9, 11]) expect(Math.abs(e[j]!)).toBeLessThan(1e-9);
      // Y todo el paño: 6 × 3 m. En el peso propio, además, las dos vigas (0,3 × 0,5 × 25 × 3) menos lo
      // que el paño ya pesa en la mitad de su ancho (AU-4: 0,15 m por viga)
      const total = 18 * w[k]! + (k === 0 ? 2 * (0.3 * 0.5 * 25 * 3 - 0.15 * pp * 3) : 0);
      expect(sumaFz(c)).toBeCloseTo(total, 8);
    });
  });

  it("con `medida`, la carga muerta en proyección y la nieve por superficie real", () => {
    const g = { ...f, cargas: [{ ...f.cargas![0]!, medida: "real" }, { ...f.cargas![1]!, medida: "proyeccion" }] } as unknown as ModeloFisico;
    const { casos } = resolver(g);
    expect(sumaFz(casos[1]!)).toBeCloseTo((18 * q) / cos, 8);
    expect(sumaFz(casos[2]!)).toBeCloseTo(18 * q, 8);
  });
});

describe("LI5: la cubierta a dos aguas de viguetas", () => {
  const p = 0.3;
  const cos = 1 / Math.hypot(1, p);

  it("los nudos de las viguetas, en su plano y fuera del diafragma; la horizontal, con él", () => {
    const h = resolver(cubiertaViguetas({}));
    expect((h.r.modelo.restricciones ?? []).filter((x) => x.tipo === "diafragma").length).toBe(1);
    const { r } = resolver(cubiertaViguetas({ p }));
    expect((r.modelo.restricciones ?? []).filter((x) => x.tipo === "diafragma")).toEqual([]);
    const vs = viguetas(r);
    expect(vs.length).toBe(viguetas(h.r).length);
    for (const v of vs)
      for (const n of r.modelo.barras![v.i]!.nudos) {
        const nd = r.modelo.nudos[n]!;
        expect(nd.z).toBeCloseTo(3 + p * (L - Math.abs(nd.x - L)), 9);
      }
    expect(r.hipotesis.some((t) => t.includes("Paños inclinados (LI5): A (30 %), B (30 %)"))).toBe(true);
  });

  for (const direccion of [0, 90])
    it(`viguetas a ${direccion}°: la carga de cada caso, con la superficie real, y la de una vigueta interior`, () => {
      const f = cubiertaViguetas({ p, direccion });
      const { r, casos } = resolver(f);
      // CM: 1,5 kN/m² por superficie real (el caso no tiene acción) sobre 12 × 12 m en planta
      expect(sumaFz(casos[1]!)).toBeCloseTo((144 * 1.5) / cos, 8);
      // El peso propio de los paños, por su superficie real, menos lo que ya pesan las vigas de 30 en la
      // mitad de su ancho bajo cada paño (AU-4): 48 m de lado de viga horizontal y 48 m que suben
      const sin = resolver({ ...f, panos: f.panos!.map((x) => ({ ...x, pp: 0 })) } as ModeloFisico);
      expect(sumaFz(casos[0]!) - sumaFz(sin.casos[0]!)).toBeCloseTo((144 * PP_PANO) / cos - 0.15 * PP_PANO * (48 + 48 / cos), 7);
      // Una vigueta interior, de un solo tramo: lo que entra en ella es su intereje por su luz, y la
      // diferencia de sus esfuerzos de extremo es esa carga, vertical
      const lejos = viguetas(r).filter((v) => {
        const [a, b] = r.modelo.barras![v.i]!.nudos.map((n) => r.modelo.nudos[n]!);
        const m = direccion === 0 ? (a!.y + b!.y) / 2 : (a!.x + b!.x) / 2;
        return Math.abs(m - 3) < 1e-9 && Math.hypot(b!.x - a!.x, b!.y - a!.y) > L - 1e-6;
      });
      expect(lejos.length).toBeGreaterThan(0);
      for (const v of lejos) {
        const W = (INTEREJE * L * PP_PANO) / cos;
        const e = casos[0]!.esfuerzosBarras.slice(12 * v.i, 12 * v.i + 12);
        // (esfuerzos internos: el del extremo j menos el del i es la carga de la barra)
        const dif = [0, 1, 2].map((j) => e[6 + j]! - e[j]!);
        const carga = Math.hypot(dif[0]!, dif[1]!, dif[2]!);
        expect(carga).toBeCloseTo(W, 6);
      }
    });

  // (Inclinada, el esperado de A3 no cuenta lo que crecen los pilares de la cumbrera ni las vigas que
  // suben, como con las losas inclinadas de LI1: del 1 al 2 %, dentro de su umbral del 10 %.)
  it("el peso propio esperado de la revisión (A3) es el calculado", () => {
    for (const q of [0, 0.3, 0.6]) {
      const f = cubiertaViguetas(q ? { p: q } : {});
      const esperado = pesoPropioEsperado(f, new Plantas(f)).reduce((s, x) => s + x.esperado, 0);
      const calculado = sumaFz(resolver(f).casos[0]!);
      expect(Math.abs(esperado - calculado) / calculado).toBeLessThan(q ? 0.05 : 1e-9);
    }
  });

  it("sin plano, o con el plano horizontal de la planta, el modelo de siempre", () => {
    const base = valido(compilar(cubiertaViguetas({})));
    const f = cubiertaViguetas({});
    const plano = valido(compilar({ ...f, panos: f.panos!.map((x) => ({ ...x, plano: [{ x: 0, y: 0 }, { x: 6, y: 0 }] })) } as ModeloFisico));
    expect(JSON.stringify(plano.modelo)).toBe(JSON.stringify(base.modelo));
  });

  it("girada 90° y trasladada, las mismas reacciones", () => {
    const a = resolver(cubiertaViguetas({ p }));
    const b = resolver(cubiertaViguetas({ p, giro: 90, mover: [20, -7] }));
    for (const k of [0, 1]) {
      const fz = (x: typeof a) => Object.entries(x.r.mapeo.nudosPilar).filter(([id]) => id.endsWith("@N0")).map(([id, n]) => [id, x.casos[k]!.reacciones[6 * n + 2]!] as const).sort((u, v) => (u[0] < v[0] ? -1 : 1));
      const [ra, rb] = [fz(a), fz(b)];
      expect(ra.length).toBe(9);
      ra.forEach(([id, v], i) => {
        expect(rb[i]![0]).toBe(id);
        expect(Math.abs(rb[i]![1] - v)).toBeLessThan(1e-6 * Math.abs(v));
      });
    }
  });

  it("un paño y una losa inclinados comparten la cumbrera", () => {
    const v = cubiertaViguetas({ p });
    const l = cubierta({ p, vigas: true });
    // A, de viguetas; B, la losa (que llega al eje de la viga de cumbrera por el otro lado)
    const f = { ...v, panos: v.panos!.filter((x) => x.id === "A"), losas: l.losas!.filter((x) => x.id === "B"), cargas: [...v.cargas!.filter((c) => (c as { pano?: string }).pano !== "B"), ...l.cargas!.filter((c) => (c as { losa?: string }).losa === "B")] } as ModeloFisico;
    const { r, casos } = resolver(f);
    for (const n of r.modelo.nudos) if (n.z > 3 - 1e-9 && n.x >= -1e-9 && n.x <= 2 * L + 1e-9) expect(n.z).toBeCloseTo(3 + p * (L - Math.abs(n.x - L)), 8);
    expect(casos[0]!.equilibrio.fuerzas).toBeLessThan(1e-9);
    expect(sumaFz(casos[0]!)).toBeGreaterThan(0);
  });
});

describe("LI5: los errores de un paño inclinado", () => {
  const codigos = (f: ModeloFisico) => compilar(f).diagnosticos.filter((d) => d.severidad === "error").map((d) => d.codigo);
  const f = cubiertaViguetas({ p: 0.3 });

  it("con desnivel", () => {
    expect(codigos({ ...f, panos: f.panos!.map((x) => ({ ...x, desnivel: -0.1 })) } as ModeloFisico)).toContain("fisico/valor-no-valido");
  });

  it("los planos que no casan en la cumbrera", () => {
    expect(codigos(cubiertaViguetas({ p: 0.3, escalon: 0.2 }))).toContain("losa/planos-no-casan");
  });

  it("un paño que baja hasta la planta de debajo no es una rampa", () => {
    const baja = { ...f, panos: [{ ...f.panos![0]!, plano: [{ x: 0, y: 0, planta: "N0" }, { x: 6, y: 0 }] }, f.panos![1]!] } as ModeloFisico;
    expect(codigos(baja)).toContain("losa/rampa-fuera-de-plantas");
  });

  it("más de 45°", () => {
    expect(codigos(cubiertaViguetas({ p: 1.2 }))).toContain("losa/pendiente-excesiva");
  });
});

describe("LI5: el viento y el sismo del programa con la cubierta de viguetas", () => {
  it("con un forjado debajo, compila y calcula con el aviso del sismo; la banda del viento sube con la cubierta", () => {
    const g0 = cubiertaConAcciones(0.3, true, 2);
    const v = cubiertaViguetas({ p: 0.3 });
    const con = (base: ModeloFisico, panos: ModeloFisico["panos"]) =>
      ({
        ...base,
        losas: base.losas!.filter((l) => l.id === "F1"),
        panos: panos!.map((x) => ({ ...x, planta: "N2" })),
        secciones: v.secciones,
        cargas: base.cargas!.map((c) => ("losa" in c && c.losa !== "F1" ? (({ losa, ...x }) => ({ ...x, pano: losa }))(c as typeof c & { losa: string }) : c)),
      }) as ModeloFisico;
    const r = valido(compilar(con(g0, v.panos)));
    expect(r.diagnosticos.some((d) => d.codigo === "sismo/cubierta-inclinada")).toBe(true);
    const res = calcular(r.modelo);
    expect(res.valido).toBe(true);
    // La misma con los paños horizontales lleva menos viento: la banda de la cubierta no sube
    const h = valido(compilar(con(g0, cubiertaViguetas({}).panos)));
    const viento = (x: Valido) => {
      const k = x.modelo.casos.findIndex((c) => c.id.startsWith("W+X"));
      const c = casosValidos(calcular(x.modelo))[k]!;
      let s = 0;
      for (let n = 0; n < c.reacciones.length / 6; n++) s += c.reacciones[6 * n]!;
      return Math.abs(s);
    };
    expect(viento(r)).toBeGreaterThan(viento(h) * 1.05);
  });
});
