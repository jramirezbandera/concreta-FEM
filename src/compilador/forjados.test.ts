/**
 * Criterio 3 de C4 y comportamiento de los forjados:
 * - batería de plantas al azar (`forjadosAleatorios.ts`) con paños unidireccionales (oblicuos, con
 *   huecos, contiguos y balcones) y reticulares con ábacos (también los de fachada, que se salen):
 *   todas compilan, «sin pérdidas» ≤ 1e-9, el cálculo es válido (sin mecanismos) y en equilibrio;
 * - unidireccional: viguetas, mapeo, torsión liberada, continuidad, diafragma, pesos, avisos,
 *   modificadores y esfuerzos por vigueta;
 * - viguetas en voladizo y torsión de equilibrio de la viga que las sujeta (C4-k);
 * - un muro paralelo a las viguetas como receptor de borde (C4-e);
 * - reticular: multiplicadores y ν de la zona aligerada, ábacos macizos, su peso y el casetón (C4-i);
 * - un reticular y un paño que comparten una viga de acero como borde: el diafragma y las caras de las
 *   vigas de hormigón que la reciben (fase LV) no se disputan ningún nudo;
 * - regresiones de la malla de C2 que encontró C4.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { casosValidos } from "../pruebas/comparar.ts";
import { fisicoAleatorio } from "../pruebas/fisicoAleatorio.ts";
import { conForjadosAleatorios } from "../pruebas/forjadosAleatorios.ts";
import { planos, transformar, valido } from "../pruebas/metamorficasFisicas.ts";
import { compilar } from "./compilar.ts";
import type { ModeloFisico, Vec2 } from "./fisico.ts";
import { momentosInterseccion } from "./poligonos.ts";
import { EsfuerzosPiezas } from "./resultados.ts";
import { multiplicadoresReticular, volumenReticular } from "./reticular.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

/** Un recuadro de 5 × 6 m sobre cuatro pilares con sus vigas y un paño de viguetas según X. */
function recuadro(o: { diafragma?: "ninguno"; pp?: number } = {}): ModeloFisico {
  return {
    plantas: [
      { id: "P1", altura: null, ...(o.diafragma ? { diafragma: o.diafragma } : {}) },
      { id: "P0", altura: 3 },
    ],
    materiales: [{ id: "HA", tipo: "hormigon", fck: 25 }],
    secciones: [
      { id: "p", material: "HA", forma: "rectangular", b: 0.3, h: 0.3 },
      { id: "v", material: "HA", forma: "rectangular", b: 0.3, h: 0.5 },
      { id: "T", material: "HA", forma: "T", bf: 0.75, hf: 0.05, bw: 0.12, h: 0.3 },
    ],
    pilares: (
      [
        [0, 0],
        [5, 0],
        [5, 6],
        [0, 6],
      ] as const
    ).map(([x, y], i) => ({ id: `C${i}`, x, y, desde: "P0", hasta: "P1", seccion: "p" })),
    vigas: [
      { id: "VA", planta: "P1", puntos: [[0, 0], [0, 6]], seccion: "v" },
      { id: "VB", planta: "P1", puntos: [[5, 0], [5, 6]], seccion: "v" },
      { id: "VC", planta: "P1", puntos: [[0, 0], [5, 0]], seccion: "v" },
      { id: "VD", planta: "P1", puntos: [[0, 6], [5, 6]], seccion: "v" },
    ],
    panos: [{ id: "F", planta: "P1", contorno: rect(0, 0, 5, 6), direccion: 0, intereje: 0.75, seccion: "T", pp: o.pp ?? 3 }],
    casos: [{ id: "G", pesoPropio: true }, { id: "Q" }],
    cargas: [{ tipo: "superficie", id: "S", caso: "Q", planta: "P1", pano: "F", q: [0, 0, -2] }],
  };
}

describe("criterio 3 de C4: batería de plantas al azar con forjados", () => {
  const tipos = [undefined, "unidireccional", "reticular"] as const;
  for (const tipo of tipos)
    it(`${tipo ?? "mixtas"}: todas compilan sin pérdidas y calculan en equilibrio, sin mecanismos`, () => {
      for (let s = 1; s <= 12; s++) {
        const r = valido(compilar(conForjadosAleatorios(fisicoAleatorio(s), s, tipo ? { tipo } : {})));
        expect(r.estadisticas.sinPerdidas.fuerzas, `semilla ${s}`).toBeLessThan(1e-9);
        expect(r.estadisticas.sinPerdidas.momentos, `semilla ${s}`).toBeLessThan(1e-9);
        const c = calcular(r.modelo);
        expect(c.valido, `semilla ${s}: ${c.diagnosticos.map((d) => d.codigo).join(", ")}`).toBe(true);
        if (!c.valido) continue;
        expect(c.diagnosticos.filter((d) => d.codigo.startsWith("solver/mecanismo")), `semilla ${s}`).toEqual([]);
        for (const k of c.casos) expect(Math.max(k.equilibrio.fuerzas, k.equilibrio.momentos), `semilla ${s}`).toBeLessThan(1e-9);
        if (tipo === "unidireccional") expect(r.estadisticas.forjados.viguetas, `semilla ${s}`).toBeGreaterThan(0);
        if (tipo === "reticular") expect(r.estadisticas.forjados.laminasAbaco, `semilla ${s}`).toBeGreaterThan(0);
      }
    });
});

describe("C4: unidireccional", () => {
  it("las viguetas: desde el primer vértice a un intereje y cada intereje (C4-a.1), piezas en el mapeo, nudos sobre las vigas y la torsión liberada en su primer extremo", () => {
    const r = valido(compilar(recuadro()));
    const ids = r.mapeo.panos!.F!;
    expect(ids.length).toBe(7);
    expect(r.estadisticas.forjados).toMatchObject({ panos: 1, viguetas: 7, nudosViguetas: 14, voladizos: 0 });
    ids.forEach((v, j) => {
      const [b] = r.mapeo.piezas[v]!;
      const barra = r.modelo.barras![b!]!;
      expect(r.mapeo.barras[b!]).toMatchObject({ pieza: v, tipo: "vigueta", pano: "F" });
      expect(barra.liberaciones).toEqual({ i: [false, false, false, true, false, false] });
      const [ni, nj] = barra.nudos.map((n) => r.modelo.nudos[n]!);
      expect([ni!.x, ni!.y, nj!.x, nj!.y]).toEqual([0, 0.75 * (j + 1), 5, 0.75 * (j + 1)]);
    });
    expect(r.hipotesis.some((h) => h.includes("viguetas-barra"))).toBe(true);
  });

  it("C4-a.1: el lado de arranque es el del primer vértice, y la última vigueta va si no toca la viga del otro lado", () => {
    const etas = (f: ModeloFisico) => {
      const r = valido(compilar(f));
      return r.mapeo.panos!.F!.map((v) => r.modelo.nudos[r.modelo.barras![r.mapeo.piezas[v]![0]!]!.nudos[0]]!.y);
    };
    const f = recuadro();
    const conContorno = (c: Vec2[]): ModeloFisico => ({ ...f, panos: [{ ...f.panos![0]!, contorno: c }] });
    // Desde y = 6 (primer vértice arriba): las mismas rectas, por simetría de un múltiplo exacto
    expect(etas(conContorno([[0, 6], [0, 0], [5, 0], [5, 6]]))).toEqual([0.75, 1.5, 2.25, 3, 3.75, 4.5, 5.25]);
    /** El recuadro con el lado de y = 6 en y = Y. */
    const ancho = (Y: number, c: Vec2[] = rect(0, 0, 5, Y)): ModeloFisico => ({
      ...f,
      pilares: f.pilares!.map((p) => (p.y === 6 ? { ...p, y: Y } : p)),
      vigas: f.vigas!.map((v) => ({ ...v, puntos: v.puntos.map(([x, y]) => [x, y === 6 ? Y : y] as Vec2) })),
      panos: [{ ...f.panos![0]!, contorno: c }],
    });
    // Viga de 30 y alma de 12: la vigueta toca la viga a menos de 0,15 + 0,06 = 0,21 de su eje.
    // Ancho 5,6: la de 5,25 queda a 0,35 y va; ancho 5,4: la de 5,25, a 0,15, no
    expect(etas(ancho(5.6))).toEqual([0.75, 1.5, 2.25, 3, 3.75, 4.5, 5.25]);
    expect(etas(ancho(5.4))).toEqual([0.75, 1.5, 2.25, 3, 3.75, 4.5]);
    // Desde y = 5,4: cada 0,75 hacia abajo, y la última, a 0,15 de y = 0, tampoco va
    const desdeArriba = etas(ancho(5.4, [[5, 5.4], [0, 5.4], [0, 0], [5, 0]]));
    expect(desdeArriba.length).toBe(6);
    desdeArriba.forEach((y, j) => expect(y).toBeCloseTo(5.4 - 0.75 * (6 - j), 12));
  });

  it("el diafragma rígido de la planta abarca los nudos de las viguetas; sin él, aviso (C4-g)", () => {
    const r = valido(compilar(recuadro()));
    const d = r.modelo.restricciones!.find((x) => x.tipo === "diafragma")!;
    const conVigueta = r.modelo.barras!.filter((_, i) => r.mapeo.barras[i]!.tipo === "vigueta").flatMap((b) => [...b.nudos]);
    for (const n of conVigueta) expect(d.esclavos).toContain(n);
    const s = valido(compilar(recuadro({ diafragma: "ninguno" })));
    expect(s.diagnosticos.map((x) => x.codigo)).toContain("pano/sin-diafragma");
    expect(s.modelo.restricciones?.some((x) => x.tipo === "diafragma") ?? false).toBe(false);
  });

  it("peso propio: el pp del paño y las vigas sin lo que su ancho pesa ya como paño (C2-g, AU-4)", () => {
    const r = valido(compilar(recuadro()));
    const [g] = casosValidos(calcular(r.modelo));
    let Rz = 0;
    for (let i = 2; i < g!.reacciones.length; i += 6) Rz += g!.reacciones[i]!;
    // Medio ancho de cada viga bajo el paño: pesa su pp (3), no γ·t (C2-g con el pp del paño, AU-4)
    const vigas = 2 * (5 + 6) * (25 * 0.3 * 0.5 - 0.15 * 3);
    const pilares = 4 * 3 * 25 * 0.09;
    expect(Rz).toBeCloseTo(3 * 30 + vigas + pilares, 9);
  });

  it("dos paños contiguos con la misma dirección comparten nudos (viguetas continuas); con otro intereje, no", () => {
    const dos = (s2: number): ModeloFisico => {
      const f = recuadro();
      return {
        ...f,
        pilares: [...f.pilares!, { id: "C4", x: 10, y: 0, desde: "P0", hasta: "P1", seccion: "p" }, { id: "C5", x: 10, y: 6, desde: "P0", hasta: "P1", seccion: "p" }],
        vigas: [...f.vigas!.filter((v) => v.id !== "VC" && v.id !== "VD"), { id: "VE", planta: "P1", puntos: [[10, 0], [10, 6]], seccion: "v" }, { id: "VC", planta: "P1", puntos: [[0, 0], [10, 0]], seccion: "v" }, { id: "VD", planta: "P1", puntos: [[0, 6], [10, 6]], seccion: "v" }],
        panos: [...f.panos!, { id: "F2", planta: "P1", contorno: rect(5, 0, 10, 6), direccion: 180, intereje: s2, seccion: "T", pp: 3 }],
      };
    };
    const nudosEn5 = (r: ReturnType<typeof valido>, p: string) => new Set(r.mapeo.panos![p]!.flatMap((v) => r.mapeo.piezas[v]!.flatMap((b) => [...r.modelo.barras![b]!.nudos])).filter((n) => r.modelo.nudos[n]!.x === 5));
    const a = valido(compilar(dos(0.75)));
    expect([...nudosEn5(a, "F2")].sort()).toEqual([...nudosEn5(a, "F")].sort());
    const b = valido(compilar(dos(0.6)));
    const comunes = [...nudosEn5(b, "F2")].filter((n) => nudosEn5(b, "F").has(n));
    expect(comunes.length).toBeLessThan(nudosEn5(b, "F").size);
  });

  it("un contorno a 3 cm del eje de las vigas se une a él con aviso, y las viguetas acaban en los ejes", () => {
    const f = recuadro();
    const g: ModeloFisico = { ...f, panos: [{ ...f.panos![0]!, contorno: [[0.03, 0], [5, 0], [5, 6], [0.03, 6]] }] };
    const r = valido(compilar(g));
    expect(r.diagnosticos.map((d) => d.codigo)).toContain("pano/ajuste");
    for (const v of r.mapeo.panos!.F!) {
      const barra = r.modelo.barras![r.mapeo.piezas[v]![0]!]!;
      expect(r.modelo.nudos[barra.nudos[0]]!.x).toBe(0);
      expect(barra.offsets).toBeUndefined();
    }
  });

  it("los modificadores de las viguetas van a sus barras y a las hipótesis", () => {
    const r = valido(compilar(recuadro(), { modificadores: { viguetas: { hormigon: { Iy: 0.5 } } } }));
    for (const v of r.mapeo.panos!.F!) expect(r.modelo.barras![r.mapeo.piezas[v]![0]!]!.modificadores).toEqual({ Iy: 0.5 });
    expect(r.hipotesis.some((h) => h.includes("viguetas de hormigón: Iy ×0,5"))).toBe(true);
  });

  it("esfuerzos por vigueta (EsfuerzosPiezas): la interior lleva q·s·L/2 de cortante en sus apoyos", () => {
    const r = valido(compilar(recuadro({ pp: 0 })));
    const ep = new EsfuerzosPiezas(r.modelo, r.mapeo, casosValidos(calcular(r.modelo)));
    const v = r.mapeo.panos!.F![3]!;
    const t = ep.tramos(v);
    expect(t[0]!.s0).toBe(0);
    expect(t[t.length - 1]!.s1).toBe(5);
    const qsL2 = (2 * 0.75 * 5) / 2;
    expect(ep.en(v, 1, 0)![2]!).toBeCloseTo(-qsL2, 9);
    expect(ep.en(v, 1, 5)![2]!).toBeCloseTo(qsL2, 9);
  });

  it("una viga dentro del paño y paralela a sus viguetas: aviso (no recibe su carga); una perpendicular es un apoyo más", () => {
    const f = recuadro();
    const par = valido(compilar({ ...f, vigas: [...f.vigas!, { id: "VP", planta: "P1", puntos: [[0, 3], [5, 3]], seccion: "v" }] }));
    const d = par.diagnosticos.find((x) => x.codigo === "pano/viga-paralela-dentro");
    expect(d?.ids).toEqual(["F", "VP"]);
    const per = valido(compilar({ ...f, vigas: [...f.vigas!, { id: "VQ", planta: "P1", puntos: [[2.5, 0], [2.5, 6]], seccion: "v" }] }));
    expect(per.diagnosticos.map((x) => x.codigo)).not.toContain("pano/viga-paralela-dentro");
    for (const v of per.mapeo.panos!.F!) expect(per.mapeo.piezas[v]!.length).toBe(2);
  });

  it("una carga lineal paralela a las viguetas entre dos de ellas se reparte por la palanca", () => {
    const f = recuadro({ pp: 0 });
    const g: ModeloFisico = { ...f, cargas: [{ tipo: "lineal", id: "L", caso: "Q", planta: "P1", puntos: [[1, 2], [4, 2]], q: [0, 0, -6] }] };
    const r = valido(compilar(g));
    const ep = new EsfuerzosPiezas(r.modelo, r.mapeo, casosValidos(calcular(r.modelo)));
    // Entre las viguetas de 1,5 (v2) y 2,25 (v3), a 2/3 de la primera
    const reaccion = (v: string) => ep.en(v, 1, 5)![2]! - ep.en(v, 1, 0)![2]!;
    expect(reaccion(r.mapeo.panos!.F![1]!)).toBeCloseTo(6 * 3 * (1 / 3), 9);
    expect(reaccion(r.mapeo.panos!.F![2]!)).toBeCloseTo(6 * 3 * (2 / 3), 9);
  });
});

describe("C4-k: viguetas en voladizo y torsión de equilibrio", () => {
  /**
   * Un vano de 5 × 6 (F1, entre VY0 y VY5 o entre VX0 y VX6) y un voladizo de 1,5 m (FV) que sale de
   * VY5 con las viguetas según X, de y = 0 a `hasta`.
   */
  const voladizo = (o: { vano: "continuo" | "girado" | "ninguno"; hasta?: number; vx3?: boolean; muro?: boolean }): ModeloFisico => ({
    plantas: [
      { id: "P1", altura: null },
      { id: "P0", altura: 3 },
    ],
    materiales: [{ id: "HA", tipo: "hormigon", fck: 25 }],
    secciones: [
      { id: "p", material: "HA", forma: "rectangular", b: 0.3, h: 0.3 },
      { id: "v", material: "HA", forma: "rectangular", b: 0.3, h: 0.5 },
      { id: "T", material: "HA", forma: "T", bf: 0.75, hf: 0.05, bw: 0.12, h: 0.3 },
    ],
    pilares: [0, 5].flatMap((x) => [0, 6].map((y) => ({ id: `C${x}-${y}`, x, y, desde: "P0", hasta: "P1", seccion: "p" }))),
    vigas: [
      { id: "VY0", planta: "P1", puntos: [[0, 0], [0, 6]], seccion: "v" },
      ...(o.muro ? [] : [{ id: "VY5", planta: "P1", puntos: [[5, 0], [5, 6]] as Vec2[], seccion: "v" }]),
      { id: "VX0", planta: "P1", puntos: [[0, 0], [5, 0]], seccion: "v" },
      { id: "VX6", planta: "P1", puntos: [[0, 6], [5, 6]], seccion: "v" },
      ...(o.vx3 ? [{ id: "VX3", planta: "P1", puntos: [[0, 3], [5, 3]] as Vec2[], seccion: "v" }] : []),
    ],
    ...(o.muro ? { muros: [{ id: "M", puntos: [[5, 0], [5, 6]] as Vec2[], desde: "P0", hasta: "P1", espesor: 0.25, material: "HA" }] } : {}),
    panos: [
      ...(o.vano === "ninguno" ? [] : [{ id: "F1", planta: "P1", contorno: rect(0, 0, 5, 6), direccion: o.vano === "girado" ? 90 : 0, intereje: 0.75, seccion: "T", pp: 3.5 }]),
      { id: "FV", planta: "P1", contorno: rect(5, 0, 6.5, o.hasta ?? 6), direccion: 0, intereje: 0.75, seccion: "T", pp: 3.5 },
      ...(o.vano === "ninguno" ? [{ id: "FW", planta: "P1", contorno: rect(3.5, 0, 5, 6), direccion: 0, intereje: 0.75, seccion: "T", pp: 3.5 }] : []),
    ],
    casos: [{ id: "G", pesoPropio: true }],
  });
  const tramosEq = (r: ReturnType<typeof valido>) => r.mapeo.barras.flatMap((b, i) => (b.torsionEquilibrio ? [i] : []));
  const sinJ = (r: ReturnType<typeof valido>, pieza: string) => r.mapeo.barras.every((b, i) => b.pieza !== pieza || r.modelo.barras![i]!.modificadores?.J === undefined);
  const conJ = (r: ReturnType<typeof valido>, pieza: string) => r.mapeo.barras.every((b, i) => b.pieza !== pieza || r.modelo.barras![i]!.modificadores?.J === 0.1);

  it("con el vano detrás en la misma recta, el voladizo se compensa: la viga conserva su J ×0,1", () => {
    const r = valido(compilar(voladizo({ vano: "continuo" })));
    expect(r.estadisticas.forjados.voladizos).toBe(0);
    expect(tramosEq(r)).toEqual([]);
    expect(conJ(r, "VY5")).toBe(true);
    expect(r.diagnosticos.map((d) => d.codigo)).not.toContain("pano/vigueta-en-voladizo");
  });

  it("sin vano detrás (las viguetas de atrás van en la otra dirección): torsión de equilibrio en VY5, de pilar a pilar", () => {
    const r = valido(compilar(voladizo({ vano: "girado" })));
    expect(r.estadisticas.forjados.voladizos).toBe(7);
    expect(r.diagnosticos.find((d) => d.codigo === "pano/vigueta-en-voladizo")?.mensaje).toContain("torsión de equilibrio");
    const eq = tramosEq(r);
    expect(eq.length).toBeGreaterThan(0);
    expect(eq.every((i) => r.mapeo.barras[i]!.pieza === "VY5")).toBe(true);
    expect(eq.length).toBe(r.mapeo.piezas.VY5!.length);
    expect(sinJ(r, "VY5")).toBe(true);
    for (const v of ["VY0", "VX0", "VX6"]) expect(conJ(r, v)).toBe(true);
    expect(r.hipotesis.find((h) => h.includes("C4-k"))).toContain("la viga VY5");
    // Equilibrio: la torsión es la misma que con J ×0,1 (sólo cambia el giro), y no es nula
    const T = (m: typeof r.modelo) => {
      const ep = new EsfuerzosPiezas(m, r.mapeo, casosValidos(calcular(m)));
      return Math.max(...r.mapeo.piezas.VY5!.map((b) => Math.abs(ep.diagrama(b, 0).esfuerzosEn(0, 1)[3]!)));
    };
    const t1 = T(r.modelo);
    const t01 = T({ ...r.modelo, barras: r.modelo.barras!.map((b, i) => (r.mapeo.barras[i]!.pieza === "VY5" ? { ...b, modificadores: { J: 0.1 } } : b)) });
    expect(t1).toBeGreaterThan(10);
    expect(t1).toBeCloseTo(t01, 6);
  });

  it("la torsión de equilibrio llega hasta la primera viga que coarta el giro: con el voladizo hasta y = 3 y VX3, sólo VY5 entre y = 0 y 3", () => {
    const r = valido(compilar(voladizo({ vano: "girado", hasta: 3, vx3: true })));
    const eq = tramosEq(r);
    expect(eq.length).toBeGreaterThan(0);
    for (const i of r.mapeo.piezas.VY5!) {
      const [a, b] = r.modelo.barras![i]!.nudos.map((n) => r.modelo.nudos[n]!.y);
      expect(eq.includes(i), `VY5 de y = ${a} a ${b}`).toBe(Math.max(a!, b!) <= 3 + 1e-9);
    }
  });

  it("un balancín (viguetas en voladizo a los dos lados de VY5, sin otro apoyo) también es torsión de equilibrio", () => {
    const f = voladizo({ vano: "ninguno" });
    const r = valido(compilar({ ...f, vigas: f.vigas!.filter((v) => v.id === "VY0" || v.id === "VY5") }));
    expect(r.estadisticas.forjados.voladizos).toBe(14);
    expect(tramosEq(r).length).toBe(r.mapeo.piezas.VY5!.length);
  });

  it("un voladizo que sale de un muro no hace trabajar ninguna viga a torsión", () => {
    const r = valido(compilar(voladizo({ vano: "girado", muro: true })));
    expect(r.estadisticas.forjados.voladizos).toBe(7);
    expect(tramosEq(r)).toEqual([]);
    expect(r.hipotesis.find((h) => h.includes("C4-k"))).toContain("Las sujetan pilares, muros o losas");
  });

  it("con la opción desactivada, la viga conserva su J ×0,1, y lo dice", () => {
    const r = valido(compilar(voladizo({ vano: "girado" }), { torsionEquilibrio: false }));
    expect(tramosEq(r)).toEqual([]);
    expect(conJ(r, "VY5")).toBe(true);
    expect(r.hipotesis.find((h) => h.includes("C4-k"))).toContain("desactivada");
    expect(compilar(voladizo({ vano: "girado" }), { torsionEquilibrio: "no" as never }).diagnosticos.map((d) => d.codigo)).toContain("opciones/no-validas");
  });
});

describe("C4-e: un muro paralelo a las viguetas en un lado del paño recibe su franja, como una viga", () => {
  /** El recuadro con el lado y = 0 sobre un muro: entero, o de x = 0 a 3 y una viga de 3 a 5. */
  const conMuro = (hasta: number): ModeloFisico => {
    const f = recuadro({ pp: 0 });
    return {
      ...f,
      vigas: [...f.vigas!.filter((v) => v.id !== "VC"), ...(hasta < 5 ? [{ id: "VC", planta: "P1", puntos: [[hasta, 0], [5, 0]] as Vec2[], seccion: "v" }] : [])],
      muros: [{ id: "M", puntos: [[0, 0], [hasta, 0]], desde: "P0", hasta: "P1", espesor: 0.25, material: "HA" }],
    };
  };
  // De 2 kN/m², la mitad de la franja de borde (0,375 de 0,75 m) en 5 m: 3,75 kN por lado. Lo que va a un
  // lado: las cargas nodales en sus nudos (el muro, y la viga dentro de las zonas rígidas de los
  // pilares) y las distribuidas en las barras que van por él
  const lado = (r: ReturnType<typeof valido>, y: number, pieza?: string) => {
    const enY = (n: number) => Math.abs(r.modelo.nudos[n]!.y - y) <= 1e-9;
    let F = 0;
    for (const cb of r.modelo.casos[1]!.barras ?? []) {
      const b = r.modelo.barras![cb.barra]!;
      if (enY(b.nudos[0]) && enY(b.nudos[1]) && (!pieza || r.mapeo.barras[cb.barra]!.pieza === pieza) && cb.tipo === "distribuida") F += ((cb.qa[2] + (cb.qb ?? cb.qa)[2]) / 2) * ((cb.b ?? 0) - (cb.a ?? 0));
    }
    if (!pieza) for (const c of r.modelo.casos[1]!.nodales ?? []) if (enY(c.nudo)) F += c.f[2];
    return F;
  };

  it("el muro entero: la misma carga que la viga del otro lado, sin pérdidas y en equilibrio", () => {
    const r = valido(compilar(conMuro(5)));
    expect(lado(r, 0)).toBeCloseTo(-3.75, 9);
    expect(lado(r, 6)).toBeCloseTo(-3.75, 9);
    // Al muro, en sus nudos de la cota (los de dentro, fuera de los pilares)
    const dentro = (r.modelo.casos[1]!.nodales ?? []).filter((c) => Math.abs(r.modelo.nudos[c.nudo]!.y) <= 1e-9 && r.modelo.nudos[c.nudo]!.x > 0.5 && r.modelo.nudos[c.nudo]!.x < 4.5);
    expect(dentro.length).toBeGreaterThan(3);
    expect(r.hipotesis.some((h) => h.includes("los muros paralelos"))).toBe(true);
    casosValidos(calcular(r.modelo));
  });

  it("un muro hasta x = 3 y una viga de 3 a 5: cada uno su parte (la viga, salvo su zona rígida en el pilar)", () => {
    const r = valido(compilar(conMuro(3)));
    expect(lado(r, 0)).toBeCloseTo(-3.75, 9);
    expect(lado(r, 0, "VC")).toBeCloseTo(-0.75 * (2 - 0.5 * 0.15), 9);
    casosValidos(calcular(r.modelo));
  });
});

describe("C4: reticular", () => {
  const reticular = (pp?: number, multiplicadores?: object, caseton: "perdido" | "recuperable" | undefined = pp === undefined ? "recuperable" : undefined): ModeloFisico => ({
    plantas: [{ id: "P0", altura: null }],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }],
    secciones: [],
    losas: [{ id: "L", planta: "P0", contorno: rect(0, 0, 6, 6), espesor: 0.35, material: "H", ...(pp !== undefined ? { pp } : {}), reticular: { intereje: 0.82, nervio: 0.12, capa: 0.05, abacos: [rect(2, 2, 4, 4), rect(5, 5, 7, 7)], ...(caseton ? { caseton } : {}), ...(multiplicadores ? { multiplicadores } : {}) } }],
    apoyosLineales: [{ id: "A", planta: "P0", puntos: [[0, 0], [6, 0], [6, 6], [0, 6], [0, 0]], coartados: [true, true, true, false, false, false] }],
    casos: [{ id: "G", pesoPropio: true }],
  });

  it("la zona aligerada lleva los multiplicadores del emparrillado con ν = 0; los ábacos, macizos con el ν del material", () => {
    const r = valido(compilar(reticular(), { rigidezReticular: "bruta" }));
    const m = multiplicadoresReticular({ h: 0.35, hf: 0.05, bw: 0.12, s: 0.82 }, 0.2);
    let areaAbaco = 0;
    r.modelo.laminas!.forEach((l, i) => {
      if (r.mapeo.laminas![i]!.abaco) {
        expect(l.multiplicadores).toBeUndefined();
        expect(l.material.nu).toBeCloseTo(0.2, 12);
        const X = l.nudos.map((n) => [r.modelo.nudos[n]!.x, r.modelo.nudos[n]!.y] as Vec2);
        let a = 0;
        for (let k = 0; k < 4; k++) a += X[k]![0] * X[(k + 1) % 4]![1] - X[(k + 1) % 4]![0] * X[k]![1];
        areaAbaco += a / 2;
      } else {
        expect(l.multiplicadores).toEqual(m);
        expect(l.material.nu).toBe(0);
      }
    });
    // El ábaco de la esquina se sale: cuenta su parte dentro (1 m²)
    expect(areaAbaco).toBeCloseTo(4 + 1, 9);
    expect(r.estadisticas.forjados.laminasAbaco).toBeGreaterThan(0);
    expect(r.hipotesis.some((h) => h.includes("Forjado reticular L"))).toBe(true);
  });

  it("peso propio: γ·volumen en la zona aligerada y γ·h en los ábacos; con pp, el pp en la zona aligerada y γ·h en los ábacos (MA3)", () => {
    const peso = (f: ModeloFisico) => {
      const r = valido(compilar(f));
      const [g] = casosValidos(calcular(r.modelo));
      let Rz = 0;
      for (let i = 2; i < g!.reacciones.length; i += 6) Rz += g!.reacciones[i]!;
      return Rz;
    };
    const v = 25 * volumenReticular({ h: 0.35, hf: 0.05, bw: 0.12, s: 0.82 });
    const abaco = momentosInterseccion({ contorno: rect(0, 0, 6, 6), huecos: [] }, rect(2, 2, 4, 4)).A + 1;
    expect(peso(reticular())).toBeCloseTo(v * (36 - abaco) + 25 * 0.35 * abaco, 8);
    expect(peso(reticular(4.5))).toBeCloseTo(4.5 * (36 - abaco) + 25 * 0.35 * abaco, 8);
    expect(peso(reticular(4.5, undefined, "recuperable"))).toBeCloseTo(4.5 * (36 - abaco) + 25 * 0.35 * abaco, 8);
  });

  it("con un casetón perdido de otro material el pp es obligatorio (C4-i); sin decirlo, el casetón es de hormigón", () => {
    const r = compilar(reticular(undefined, undefined, "perdido"));
    expect(r.valido).toBe(false);
    expect(r.diagnosticos.find((d) => d.codigo === "reticular/sin-pp")?.ids).toEqual(["L"]);
    expect(compilar(reticular(4.5, undefined, "perdido")).valido).toBe(true);
    const g = reticular(undefined, undefined, "perdido");
    delete (g.losas![0]!.reticular as { caseton?: string }).caseton;
    expect(compilar(g).valido).toBe(true);
    const f = reticular(undefined, undefined, "recuperable");
    (f.losas![0]!.reticular as unknown as Record<string, unknown>).caseton = "de corcho";
    expect(compilar(f).diagnosticos.map((d) => d.codigo)).toContain("fisico/valor-no-valido");
  });

  it("los multiplicadores dados se aplican sobre la maciza con el ν del material", () => {
    const r = valido(compilar(reticular(undefined, { m11: 0.3, m22: 0.3 })));
    const l = r.modelo.laminas!.find((_, i) => !r.mapeo.laminas![i]!.abaco)!;
    expect(l.multiplicadores).toEqual({ m11: 0.3, m22: 0.3 });
    expect(l.material.nu).toBeCloseTo(0.2, 12);
  });
});

describe("C4-g y LV: un reticular y un paño a los dos lados de una viga de acero", () => {
  // La IPE de x = 5 no tiene caras (LV es de las de hormigón): el reticular llega a su eje, que es también
  // el borde del paño. Acaba en las vigas de hormigón H0 y H1 sin pilar, así que los nudos del reticular en
  // las caras de H0 y H1 sobre x = 5 son esclavos de ellas y, a la vez, están en el borde del paño
  const mixto = (viga: "IPE300" | "v", diafragma?: "ninguno"): ModeloFisico => ({
    plantas: [{ id: "P1", altura: null, ...(diafragma ? { diafragma } : {}) }, { id: "P0", altura: 3 }],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }, { id: "S", tipo: "acero" }],
    secciones: [
      { id: "p", material: "H", forma: "rectangular", b: 0.3, h: 0.3 },
      { id: "v", material: "H", forma: "rectangular", b: 0.3, h: 0.3 },
      { id: "IPE300", material: "S", forma: "I", perfil: { A: 53.8, Iy: 8356, Iz: 603.8, It: 20.1, h: 300, b: 150, tf: 10.7, tw: 7.1 } },
      { id: "T", material: "H", forma: "T", bf: 0.75, hf: 0.05, bw: 0.12, h: 0.3 },
    ],
    pilares: [0, 11].flatMap((x, i) => [0, 6].map((y, j) => ({ id: `C${i}${j}`, x, y, desde: "P0", hasta: "P1", seccion: "p" }))),
    vigas: [
      { id: "V0", planta: "P1", puntos: [[0, 0], [0, 6]], seccion: "v" },
      { id: "V1", planta: "P1", puntos: [[5, 0], [5, 6]], seccion: viga },
      { id: "V2", planta: "P1", puntos: [[11, 0], [11, 6]], seccion: "v" },
      { id: "H0", planta: "P1", puntos: [[0, 0], [11, 0]], seccion: "v" },
      { id: "H1", planta: "P1", puntos: [[0, 6], [11, 6]], seccion: "v" },
    ],
    panos: [{ id: "U", planta: "P1", contorno: rect(0, 0, 5, 6), direccion: 0, intereje: 0.75, seccion: "T", pp: 3 }],
    losas: [{ id: "R", planta: "P1", contorno: rect(5, 0, 11, 6), espesor: 0.3, material: "H", reticular: { intereje: 0.8, nervio: 0.12, capa: 0.05, caseton: "recuperable", abacos: [rect(10, 0, 11, 1), rect(10, 5, 11, 6)] } }],
    casos: [{ id: "G", pesoPropio: true }, { id: "Q" }, { id: "VH" }],
    cargas: [
      { tipo: "superficie", id: "q1", caso: "Q", planta: "P1", pano: "U", q: [0, 0, -2] },
      { tipo: "superficie", id: "q2", caso: "Q", planta: "P1", losa: "R", q: [0, 0, -2] },
      { tipo: "puntual", id: "h", caso: "VH", planta: "P1", x: 0, y: 0, F: [10, 20, 0] },
    ],
  });
  const calculado = (f: ModeloFisico) => {
    const r = valido(compilar(f));
    const c = calcular(r.modelo);
    expect(c.diagnosticos.map((d) => d.codigo)).not.toContain("restriccion/esclavo-doble");
    const casos = casosValidos(c);
    const R = (k: number, gdl: number) => r.modelo.apoyos!.reduce((s, a) => s + casos[k]!.reacciones[6 * a.nudo + gdl]!, 0);
    return { r, casos, R };
  };

  it("ningún nudo es esclavo del diafragma y de una cara a la vez; calcula, en equilibrio y con toda la carga en las reacciones", () => {
    const { r, casos, R } = calculado(mixto("IPE300"));
    const restr = r.modelo.restricciones!;
    const dia = restr.find((x) => x.tipo === "diafragma")!;
    const caras = restr.filter((x) => x.tipo === "enlace-rigido" && /^H[01]@P1:cara/.test(x.id));
    const enBorde = caras.filter((x) => x.esclavos.some((n) => Math.abs(r.modelo.nudos[n]!.x - 5) < 1e-9));
    expect(enBorde.length).toBe(2);
    for (const x of caras) for (const n of x.esclavos) expect(dia.esclavos).not.toContain(n);
    // El nudo del eje que los lleva sí va en el diafragma: se mueven con él
    for (const x of enBorde) expect(dia.esclavos).toContain(x.maestro);
    const [ux, uy, rz] = [0, 1, 5].map((g) => casos[2]!.u[6 * dia.maestro + g]!);
    const M = r.modelo.nudos[dia.maestro]!;
    const esc = Math.hypot(ux!, uy!);
    for (const n of enBorde.flatMap((x) => [...x.esclavos])) {
      const X = r.modelo.nudos[n]!;
      expect(Math.abs(casos[2]!.u[6 * n]! - (ux! - rz! * (X.y - M.y)))).toBeLessThan(1e-9 * esc);
      expect(Math.abs(casos[2]!.u[6 * n + 1]! - (uy! + rz! * (X.x - M.x)))).toBeLessThan(1e-9 * esc);
    }
    for (const c of casos) expect(Math.max(c.equilibrio.fuerzas, c.equilibrio.momentos)).toBeLessThan(1e-9);
    // Q: 2 kN/m² en los 11 × 6 m. G: el mismo que sin diafragma. VH: los 10 y 20 kN
    expect(Math.abs(R(1, 2) - 132)).toBeLessThan(1e-9 * 132);
    const G = calculado(mixto("IPE300", "ninguno")).R(0, 2);
    expect(Math.abs(R(0, 2) - G)).toBeLessThan(1e-9 * G);
    expect(Math.abs(R(2, 0) + 10)).toBeLessThan(1e-7);
    expect(Math.abs(R(2, 1) + 20)).toBeLessThan(1e-7);
  });

  it("con la viga compartida de hormigón, como siempre", () => {
    const { R } = calculado(mixto("v"));
    expect(Math.abs(R(1, 2) - 132)).toBeLessThan(1e-9 * 132);
  });
});

describe("regresiones de la malla de C2 que encontró C4", () => {
  /**
   * Las plantas de un modelo al azar con losas macizas en lugar de reticulares, y sus ábacos (que
   * en las esquinas y en las fachadas se salen de la losa) como zonas de carga o como bandas.
   */
  const macizas = (s: number, como: "zonas" | "bandas", reticulares = false): ModeloFisico => {
    const f = conForjadosAleatorios(fisicoAleatorio(s), s, reticulares ? { tipo: "reticular" } : {});
    const ab = (f.losas ?? []).flatMap((l) => (l.reticular?.abacos ?? []).map((a, i) => ({ l, a, i })));
    return {
      ...f,
      losas: (f.losas ?? []).map((l) => ({ ...l, reticular: undefined })),
      cargas: [...f.cargas!, ...(como === "zonas" ? ab.map(({ l, a, i }) => ({ tipo: "superficie" as const, id: `Z${i}-${l.id}`, caso: "Q", planta: l.planta, zona: a, q: [0, 0, -1] as [number, number, number] })) : [])],
      ...(como === "bandas" ? { bandas: ab.map(({ l, a, i }) => ({ id: `B${i}-${l.id}`, planta: l.planta, desde: [a[0]![0], (a[0]![1] + a[2]![1]) / 2] as Vec2, hasta: [a[1]![0], (a[0]![1] + a[2]![1]) / 2] as Vec2, ancho: a[2]![1] - a[0]![1] })) } : {}),
    };
  };

  // Con la unión de la fase LV, las huellas de los pilares de este modelo quedan tapadas por el ancho
  // de sus vigas y no hay plantillas: la regresión se prueba con la de antes (por el eje)
  it("una zona o una banda que se sale de la losa junto a un pilar de esquina: la malla cubre la losa (arista de plantilla por el borde, obligatoria)", () => {
    for (const como of ["zonas", "bandas"] as const) {
      const r = valido(compilar(macizas(8, como, true), { unionLosaViga: "eje" }));
      expect(r.estadisticas.malla.plantillas, como).toBeGreaterThan(0);
      expect(r.estadisticas.sinPerdidas.fuerzas, como).toBeLessThan(1e-9);
      expect(valido(compilar(macizas(8, como, true))).estadisticas.sinPerdidas.fuerzas, `${como}, por las caras`).toBeLessThan(1e-9);
    }
  });

  it("zonas que se salen de la losa en plantas giradas 37°: la triangulación no falla (los lados enteros fuera de la losa no son obligatorios)", () => {
    const giro = planos()[2]!.t;
    for (const s of [5, 6]) {
      const r = valido(compilar(transformar(macizas(s, "zonas"), giro)));
      expect(r.estadisticas.sinPerdidas.fuerzas, `semilla ${s}`).toBeLessThan(1e-9);
    }
  });
});

describe("A2-33: un pp de 0 escrito", () => {
  it("avisa forjado/pp-nulo; sin pp, no", () => {
    expect(compilar(recuadro({ pp: 0 })).diagnosticos.map((d) => d.codigo)).toContain("forjado/pp-nulo");
    expect(compilar(recuadro({})).diagnosticos.map((d) => d.codigo)).not.toContain("forjado/pp-nulo");
  });
});
