/**
 * Fase MD3 (`docs/fem3d/madera.md` §8): barras que apoyan en otras, extremos a media altura y barras que
 * descansan en lo que cruzan.
 * - Oráculo a mano: el par y nudillo, con sus barras escritas una a una en el modelo analítico.
 * - Estática: un nudillo en una cercha isostática, una correa sobre tres pares, un alero.
 * - Lo que no se une: dos barras que se cruzan. Lo que sí: el extremo que acaba en la otra.
 * - Un pilar al que una barra llega a media altura; `dz` hasta la cota de otra planta.
 * - Metamórficas: girar, trasladar, invertir y reordenar. Los errores.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { calcular } from "../motor/calcular.ts";
import type { Seis, Vec3 } from "../motor/modelo.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { casosValidos } from "../pruebas/comparar.ts";
import { cubiertaParYNudillo } from "../pruebas/barras.ts";
import { compararModelos } from "../pruebas/compilador.ts";
import { Constructor, EMPOTRADO } from "../pruebas/constructor.ts";
import { azar } from "../pruebas/fisicoAleatorio.ts";
import { barajar, emparejar, errorNudos, planos, relacionPlano } from "../pruebas/metamorficasFisicas.ts";
import { compilar, type ResultadoCompilacion } from "./compilar.ts";
import { girosLibres } from "./girosLibres.ts";
import type { Barra, CargaFisica, ModeloFisico } from "./fisico.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

type Valido = Extract<ResultadoCompilacion, { valido: true }>;
const valido = (r: ResultadoCompilacion): Valido => {
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  return r;
};
const codigos = (f: ModeloFisico) => compilar(f).diagnosticos.filter((d) => d.severidad === "error").map((d) => d.codigo);

/** Giros My y Mz libres; el torsor queda cogido. */
const ARTICULADA: Seis<boolean> = [false, false, false, false, true, true];
const DOS = { inicio: ARTICULADA, fin: ARTICULADA };
const UVW: Seis<boolean> = [true, true, true, false, false, false];

const x = (px: number, py: number, dz = 0) => ({ planta: "D", x: px, y: py, ...(dz ? { dz } : {}) });
const base = (barras: Barra[], cargas: CargaFisica[], mas: Partial<ModeloFisico> = {}): ModeloFisico => ({
  plantas: [{ id: "D", altura: null, diafragma: "ninguno" }],
  materiales: [{ id: "M", tipo: "general", E: 11e6, G: 0.69e6, peso: 5 }],
  secciones: [
    { id: "par", material: "M", forma: "rectangular", b: 0.1, h: 0.2 },
    { id: "nud", material: "M", forma: "rectangular", b: 0.08, h: 0.15 },
  ],
  barras,
  casos: [{ id: "Q" }],
  cargas,
  ...mas,
});
const enBarra = (id: string, barra: string, q: Vec3, desde?: number, hasta?: number): CargaFisica => ({ tipo: "barra", id, caso: "Q", barra, ejes: "global", q, ...(desde === undefined ? {} : { desde }), ...(hasta === undefined ? {} : { hasta }) });

/** Par y nudillo de 6 m de luz y 3 de altura (45°), con el nudillo a 2 m. */
const PAR_Y_NUDILLO = base(
  [
    { id: "PI", inicio: x(0, 0), fin: x(3, 0, 3), seccion: "par", liberaciones: { fin: ARTICULADA } },
    { id: "PD", inicio: x(6, 0), fin: x(3, 0, 3), seccion: "par" },
    { id: "N", inicio: x(2, 0, 2), fin: x(4, 0, 2), seccion: "nud", liberaciones: DOS },
  ],
  [enBarra("qi", "PI", [0, 0, -2]), enBarra("qd", "PD", [0.7, 0, -1], 0.5, 3.5), enBarra("qn", "N", [0, 0.2, -0.5])],
  { apoyos: [{ id: "A1", planta: "D", x: 0, y: 0, coartados: EMPOTRADO }, { id: "A2", planta: "D", x: 6, y: 0, coartados: EMPOTRADO }] },
);

describe("MD3: el par y nudillo", () => {
  const r = valido(compilar(PAR_Y_NUDILLO));

  it("es el modelo escrito a mano: cada par, en dos barras; el nudillo, entre sus nudos", () => {
    const m = new Constructor();
    const [a, b, c, d, e] = [m.nudo(0, 0, 0), m.nudo(6, 0, 0), m.nudo(3, 0, 3), m.nudo(2, 0, 2), m.nudo(4, 0, 2)];
    const [sp, sn] = r.modelo.barras!.reduce<[never, never]>((s, y) => (r.mapeo.barras[r.modelo.barras!.indexOf(y)]!.pieza === "N" ? [s[0], y.seccion as never] : [y.seccion as never, s[1]]), [undefined as never, undefined as never]);
    const lib = { i: undefined, j: [...ARTICULADA] as unknown as Seis<boolean> };
    const z: Vec3 = [0, 0, 1];
    const b1 = m.barra(a, d, sp, z);
    const b2 = m.barra(d, c, sp, z, { liberaciones: { j: lib.j } });
    const b3 = m.barra(b, e, sp, z);
    const b4 = m.barra(e, c, sp, z);
    const b5 = m.barra(d, e, sn, z, { liberaciones: { i: lib.j, j: lib.j } });
    m.apoyo(a, EMPOTRADO);
    m.apoyo(b, EMPOTRADO);
    const L = 2 * Math.SQRT2;
    m.caso("Q", [], [], [
      { tipo: "distribuida", barra: b1, ejes: "global", qa: [0, 0, -2] },
      { tipo: "distribuida", barra: b2, ejes: "global", qa: [0, 0, -2] },
      { tipo: "distribuida", barra: b3, ejes: "global", qa: [0.7, 0, -1], a: 0.5, b: L },
      { tipo: "distribuida", barra: b4, ejes: "global", qa: [0.7, 0, -1], a: 0, b: 3.5 - L },
      { tipo: "distribuida", barra: b5, ejes: "global", qa: [0, 0.2, -0.5] },
    ]);
    const t = compararModelos(r.modelo, m.modelo());
    expect(t.nBarras).toBe(5);
    expect(t.u, t.porCaso.join("; ")).toBeLessThan(1e-10);
    expect(t.reacciones, t.porCaso.join("; ")).toBeLessThan(1e-10);
    expect(t.barras, t.porCaso.join("; ")).toBeLessThan(1e-10);
  });

  it("el mapeo: las dos barras de un par, seguidas y con sus estaciones desde el inicio", () => {
    const s = r.mapeo.piezas.PI!.map((k) => r.mapeo.barras[k]!);
    expect(s.map((y) => y.tramo)).toEqual([0, 1]);
    const corte = 2 * Math.SQRT2;
    expect(s[0]!.s).toEqual([0, 0, expect.closeTo(corte, 12), expect.closeTo(corte, 12)]);
    expect(s[1]!.s[3]).toBeCloseTo(3 * Math.SQRT2, 12);
    // La unión de la cumbre es de la última barra, y la de dentro sigue empotrada
    const [b1, b2] = r.mapeo.piezas.PI!.map((k) => r.modelo.barras![k]!);
    expect(b1!.liberaciones).toBeUndefined();
    expect(b2!.liberaciones?.i).toBeUndefined();
    expect(b2!.liberaciones?.j).toEqual(ARTICULADA);
  });

  it("no depende de cómo se dibuje: girar, trasladar, invertir y reordenar", () => {
    for (const { nombre, t } of planos()) {
      const e = relacionPlano(PAR_Y_NUDILLO, t);
      expect(Math.max(e.u, e.reacciones, e.barras), nombre).toBeLessThan(1e-11);
    }
    const inv = (b: Barra): Barra => ({ ...b, inicio: b.fin, fin: b.inicio, ...(b.liberaciones ? { liberaciones: { ...(b.liberaciones.fin ? { inicio: b.liberaciones.fin } : {}), ...(b.liberaciones.inicio ? { fin: b.liberaciones.inicio } : {}) } } : {}) });
    const L = 3 * Math.SQRT2;
    const f: ModeloFisico = { ...PAR_Y_NUDILLO, barras: PAR_Y_NUDILLO.barras!.map(inv), cargas: [enBarra("qi", "PI", [0, 0, -2]), enBarra("qd", "PD", [0.7, 0, -1], L - 3.5, L - 0.5), enBarra("qn", "N", [0, 0.2, -0.5])] };
    const g = valido(compilar(f));
    const pares = emparejar(r.modelo, g.modelo, (q) => q, 1e-9);
    const [ra, rb] = [casosValidos(calcular(r.modelo)), casosValidos(calcular(g.modelo))];
    const id = (q: readonly number[]): Vec3 => [q[0]!, q[1]!, q[2]!];
    for (const campo of ["u", "reacciones"] as const) expect(errorNudos(ra, rb, pares, id, campo), campo).toBeLessThan(1e-11);
    for (let s = 1; s <= 3; s++) {
      const a = azar(s);
      const y = valido(compilar({ ...PAR_Y_NUDILLO, barras: barajar(PAR_Y_NUDILLO.barras!, a), apoyos: barajar(PAR_Y_NUDILLO.apoyos!, a), cargas: barajar(PAR_Y_NUDILLO.cargas!, a) }));
      expect(JSON.stringify(y.modelo)).toBe(JSON.stringify(r.modelo));
      expect(JSON.stringify(y.mapeo)).toBe(JSON.stringify(r.mapeo));
    }
  });
});

/** Tres pares paralelos según X, cada uno entre dos apoyos, a y = 0, 2 y 4, con pendiente. */
const pares = (extra: Partial<Barra> = {}): Barra[] => [0, 2, 4].map((y, i) => ({ id: `P${i + 1}`, inicio: x(0, y), fin: x(4, y, 2), seccion: "par", ...extra }));
const apoyosPares = (coartados: Seis<boolean> = [true, true, true, true, false, true]) => [0, 2, 4].map((y, i) => ({ id: `A${i + 1}`, planta: "D", x: 0, y, coartados }));
/** El otro extremo de los pares descansa en una cumbrera con sus apoyos: aquí, dos pilares altos. */
const PILARES: Partial<ModeloFisico> = {
  plantas: [
    { id: "T", altura: null, diafragma: "ninguno" },
    { id: "D", altura: 2, diafragma: "ninguno" },
  ],
  secciones: [
    { id: "par", material: "M", forma: "rectangular", b: 0.1, h: 0.2 },
    { id: "nud", material: "M", forma: "rectangular", b: 0.08, h: 0.15 },
    { id: "pil", material: "M", forma: "rectangular", b: 0.2, h: 0.2 },
  ],
  pilares: [0, 2, 4].map((y, i) => ({ id: `S${i + 1}`, x: 4, y, desde: "D", hasta: "T", seccion: "pil" })),
};

describe("MD3: la correa que descansa en los pares", () => {
  // La correa, a media agua, con un alero de 0,5 m a cada lado de los pares de fuera
  const correa: Barra = { id: "C", inicio: x(2, -0.5, 1), fin: x(2, 4.5, 1), seccion: "nud", descansa: true };
  const f = base([...pares(), correa], [enBarra("q", "C", [0, 0, -3])], { ...PILARES, apoyos: apoyosPares() });
  const r = valido(compilar(f));
  let c: ReturnType<typeof casosValidos>[number];
  beforeAll(() => {
    c = casosValidos(calcular(r.modelo))[0]!;
  });

  it("sigue entera y se une a cada par por una articulación que gira salvo alrededor de su eje", () => {
    const art = r.modelo.restricciones!.filter((y) => y.tipo === "articulacion");
    expect(art).toHaveLength(3);
    for (const a of art) {
      expect(a.eje).toEqual([0, 1, 0]);
      const [m, e] = [r.modelo.nudos[a.maestro]!, r.modelo.nudos[a.esclavos[0]!]!];
      expect(Math.hypot(m.x - e.x, m.y - e.y, m.z - e.z)).toBeLessThan(1e-12);
    }
    expect(r.mapeo.piezas.C).toHaveLength(4);
    expect(r.mapeo.piezas.P2).toHaveLength(2);
  });

  it("los pares no reciben el momento de la correa, y sí su carga", () => {
    // El vuelo: 3·0,5²/2 en el apoyo de fuera, hogging
    const [b1, b2] = r.mapeo.piezas.C!;
    expect(Math.abs(c.esfuerzosBarras![12 * b1! + 6 + 4]!)).toBeCloseTo((3 * 0.25) / 2, 10);
    expect(Math.abs(c.esfuerzosBarras![12 * b2! + 4]!)).toBeCloseTo((3 * 0.25) / 2, 10);
    // Ningún par se tuerce
    for (const p of ["P1", "P2", "P3"]) for (const k of r.mapeo.piezas[p]!) expect(Math.abs(c.esfuerzosBarras![12 * k + 3]!), p).toBeLessThan(1e-9);
    // La carga entera, a los apoyos
    let Rz = 0;
    for (let n = 0; n < r.modelo.nudos.length; n++) Rz += c.reacciones[6 * n + 2]!;
    expect(Rz).toBeCloseTo(15, 9);
  });

  it("sin `descansa`, dos barras que se cruzan no se tocan", () => {
    const cruz = base([{ id: "D1", inicio: x(0, 0), fin: x(4, 0, 2), seccion: "nud", liberaciones: DOS }, { id: "D2", inicio: { planta: "T", x: 0, y: 0 }, fin: x(4, 0), seccion: "nud", liberaciones: DOS }], [], {
      ...PILARES,
      pilares: [0, 4].map((px, i) => ({ id: `S${i + 1}`, x: px, y: 0, desde: "D", hasta: "T", seccion: "pil" })),
    });
    const y = valido(compilar(cruz));
    expect([y.mapeo.piezas.D1!.length, y.mapeo.piezas.D2!.length]).toEqual([1, 1]);
    expect(y.modelo.nudos).toHaveLength(4);
    // El fin de D1, con `dz` hasta la cota de la otra planta, es el nudo de ella (en el pilar)
    expect(y.mapeo.nudos[y.modelo.barras![y.mapeo.piezas.D1![0]!]!.nudos[1]]!.fisicos).toContain("S2");
  });

  it("descansa también en la viga y el muro de una planta que cruza, y en la cabeza de un pilar", () => {
    const g = base([{ id: "C", inicio: { planta: "T", x: -0.4, y: 1 }, fin: { planta: "T", x: 4, y: 1 }, seccion: "nud", descansa: true }], [enBarra("q", "C", [0, 0, -3])], {
      ...PILARES,
      materiales: [{ id: "M", tipo: "general", E: 11e6, G: 0.69e6, peso: 5 }, { id: "HA", tipo: "hormigon", fck: 25 }],
      pilares: [[0, 0], [0, 2], [2, 1]].map(([px, py], i) => ({ id: `S${i + 1}`, x: px!, y: py!, desde: "D", hasta: "T", seccion: "pil" })),
      vigas: [{ id: "V", planta: "T", puntos: [[0, 0], [0, 2]], seccion: "par" }],
      muros: [{ id: "W", puntos: [[4, 0], [4, 2]], desde: "D", hasta: "T", espesor: 0.2, material: "HA" }],
    });
    const y = valido(compilar(g));
    const art = y.modelo.restricciones!.filter((z) => z.tipo === "articulacion");
    expect(art).toHaveLength(2); // la viga y el pilar; en el muro acaba, con su unión
    const k = casosValidos(calcular(y.modelo))[0]!;
    expect(k.esfuerzosBarras![12 * y.mapeo.piezas.C![0]! + 6 + 4]!).toBeCloseTo(-(3 * 0.16) / 2, 10);
    // La viga no se tuerce con el vuelo
    for (const b of y.mapeo.piezas.V!) expect(Math.abs(k.esfuerzosBarras![12 * b + 3]!)).toBeLessThan(1e-9);
  });
});

describe("MD3: a media altura en un pilar", () => {
  const f = (dz: number): ModeloFisico =>
    base([{ id: "TP", inicio: { planta: "D", x: 0, y: 0, ...(dz ? { dz } : {}) }, fin: { planta: "T", x: 1, y: 0 }, seccion: "nud", liberaciones: DOS }], [{ tipo: "puntual", id: "F", caso: "Q", planta: "T", x: 1, y: 0, F: [0, 0, -10] }], {
      ...PILARES,
      plantas: [{ id: "T", altura: null, diafragma: "ninguno" }, { id: "D", altura: 3, diafragma: "ninguno" }],
      pilares: [{ id: "S", x: 0, y: 0, desde: "D", hasta: "T", seccion: "pil" }],
      vigas: [{ id: "V", planta: "T", puntos: [[0, 0], [2, 0]], seccion: "par" }],
    });
  it("lo parte en dos barras, que se leen como un solo tramo", () => {
    const y = valido(compilar(f(2)));
    expect(y.mapeo.piezas.S).toHaveLength(2);
    const s = y.mapeo.piezas.S!.map((k) => y.mapeo.barras[k]!);
    expect(new Set(s.map((b) => b.tramo)).size).toBe(1);
    expect(s[0]!.s[3]).toBeCloseTo(2, 12);
    const c = casosValidos(calcular(y.modelo))[0]!;
    // La base recibe la carga y su momento
    const n = y.modelo.nudos.findIndex((q) => q.z === 0);
    expect(c.reacciones[6 * n + 2]!).toBeCloseTo(10, 9);
    expect(Math.abs(c.reacciones[6 * n + 4]!)).toBeCloseTo(10, 9);
  });
  it("con la tornapunta a 45°, su axil es el de la articulación con el cuerpo libre", () => {
    // La viga vuela 2 m y la tornapunta la sujeta a 1 m: junto al pilar la viga está empotrada, así que
    // basta el equilibrio del nudo del pilar: los esfuerzos de las dos barras y el de la tornapunta
    const y = valido(compilar(f(2)));
    const c = casosValidos(calcular(y.modelo))[0]!;
    const t = y.mapeo.piezas.TP![0]!;
    const N = c.esfuerzosBarras![12 * t]!;
    const [abajo, arriba] = y.mapeo.piezas.S!;
    expect(c.esfuerzosBarras![12 * arriba!]! - c.esfuerzosBarras![12 * abajo! + 6]!).toBeCloseTo(-N * Math.SQRT1_2, 9);
    expect(N).toBeLessThan(-1);
  });
});

describe("MD3: los giros que nadie sujeta", () => {
  const TODA: Seis<boolean> = [false, false, false, true, true, true];
  const APOYOS = { apoyos: [{ id: "A1", planta: "D", x: 0, y: 0, coartados: [true, true, true, true, false, true] as unknown as Seis<boolean> }, { id: "A2", planta: "D", x: 6, y: 0, coartados: [true, true, true, true, false, true] as unknown as Seis<boolean> }] };
  /** Dos pares articulados en todo, con la cumbre sujeta en y por dos tornapuntas al suelo. */
  const cumbre = (giro: number, cargas: CargaFisica[] = [enBarra("q", "PI", [0, 0, -2])]): ModeloFisico => {
    const g = (giro * Math.PI) / 180;
    const p = (a: number, b: number, dz = 0) => x(a * Math.cos(g) - b * Math.sin(g), a * Math.sin(g) + b * Math.cos(g), dz);
    const par = (id: string, a: number, b: number): Barra => ({ id, inicio: p(a, b), fin: p(3, 0, 3), seccion: "par", liberaciones: { inicio: ARTICULADA, fin: TODA } });
    const pies: [number, number][] = [[0, 0], [6, 0], [3, 3], [3, -3]];
    return base(pies.map(([a, b], i) => par(["PI", "PD", "TA", "TB"][i]!, a, b)), cargas, { apoyos: pies.map(([a, b], i) => ({ id: `A${i}`, planta: "D", x: p(a, b).x, y: p(a, b).y, coartados: EMPOTRADO })) });
  };
  it("una cumbre con todo articulado se calcula, también girada, y sus muelles no trabajan", () => {
    for (const giro of [0, 33]) {
      const r = valido(compilar(cumbre(giro)));
      expect(r.modelo.muelles!.map((m) => m.nudos[0]), `${giro}`).toHaveLength(3);
      expect(r.hipotesis.some((h) => h.startsWith("Giros sin coacción"))).toBe(true);
      const [c] = casosValidos(calcular(r.modelo));
      for (const m of r.modelo.muelles!)
        for (let a = 0; a < 3; a++) {
          let s = 0;
          for (let b = 0; b < 3; b++) s += m.k[6 * (3 + a) + 3 + b]! * c!.u[6 * m.nudos[0] + 3 + b]!;
          expect(Math.abs(s)).toBeLessThan(1e-9);
        }
      // La mitad de la carga del par llega a la cumbre: el axil de su apoyo, por equilibrio, no cambia al girar
      const k = r.mapeo.piezas.PI![0]!;
      expect(c!.esfuerzosBarras![12 * k + 4]!).toBeCloseTo(0, 9);
    }
  });
  it("una hilera a la que le llegan los pares articulados no rueda, y su muelle no trabaja: otra rigidez da lo mismo", () => {
    const r = valido(compilar(cubiertaParYNudillo()));
    expect(r.modelo.muelles).toHaveLength(1);
    const otro = { ...r.modelo, muelles: r.modelo.muelles!.map((m) => ({ ...m, k: m.k.map((v) => v * 7) })) };
    const [a, b] = [casosValidos(calcular(r.modelo)), casosValidos(calcular(otro))];
    a.forEach((c, i) => {
      const m = Math.max(...c.u.map(Math.abs));
      c.u.forEach((v, j) => expect(Math.abs(v - b[i]!.u[j]!)).toBeLessThan(1e-9 * m));
    });
  });
  it("con un momento en el nudo, el mecanismo es de verdad: no se tapa", () => {
    const r = valido(compilar(cumbre(0)));
    const sin = { ...r.modelo, muelles: undefined };
    const n = r.modelo.muelles![0]!.nudos[0];
    const con = { ...sin, casos: [{ ...sin.casos[0]!, nodales: [{ nudo: n, f: [0, 0, 0, 0, 1, 0] as const }] }] };
    const todas = r.modelo.barras!.map((_, i) => i);
    expect(girosLibres(sin, todas)).toHaveLength(3);
    expect(girosLibres(con, todas)).toHaveLength(2);
    expect(calcular(con).valido).toBe(false);
  });
  it("sin giros libres no hay muelles: el par y nudillo y una cubierta sin arriostrar, que sigue siendo un mecanismo", () => {
    expect(valido(compilar(PAR_Y_NUDILLO)).modelo.muelles).toBeUndefined();
    const f = cubiertaParYNudillo();
    expect(calcular(valido(compilar({ ...f, barras: f.barras!.filter((b) => !b.id.startsWith("AR")) })).modelo).valido).toBe(false);
    expect(calcular(valido(compilar(base([{ id: "PI", inicio: x(0, 0), fin: x(3, 0, 3), seccion: "par", liberaciones: DOS }, { id: "PD", inicio: x(6, 0), fin: x(3, 0, 3), seccion: "par", liberaciones: DOS }], [enBarra("q", "PI", [0, 1, -1])], APOYOS))).modelo).valido).toBe(false);
  });
  it("una correa no descansa en una barra sólo a tracción", () => {
    const r = valido(compilar(cubiertaParYNudillo()));
    for (const [pieza, bs] of Object.entries(r.mapeo.piezas)) if (pieza.startsWith("AR")) expect(bs).toHaveLength(1);
    expect(r.modelo.restricciones!.filter((y) => y.tipo === "articulacion")).toHaveLength(16);
  });
});

describe("MD3: los errores", () => {
  const apo = [{ id: "A1", planta: "D", x: 0, y: 0, coartados: UVW }];
  it("un extremo en el aire, un apoyo sin nada y una barra que no descansa en nada", () => {
    expect(codigos(base([{ id: "B", inicio: x(0, 0), fin: x(3, 0, 1), seccion: "par" }], [], { apoyos: apo }))).toContain("barra/extremo-sin-apoyo");
    expect(codigos(base([{ id: "B", inicio: x(0, 0), fin: x(3, 0, 1), seccion: "par", descansa: true }], [], { apoyos: apo }))).toContain("barra/extremo-sin-apoyo");
    expect(codigos({ ...PAR_Y_NUDILLO, apoyos: [...PAR_Y_NUDILLO.apoyos!, { id: "Z", planta: "D", x: 3, y: 3, coartados: UVW }] })).toContain("apoyo/sin-destino");
  });
  it("dos barras paralelas que se pisan no son un cruce", () => {
    const g = base([{ id: "B1", inicio: x(0, 0), fin: x(4, 0), seccion: "par" }, { id: "B2", inicio: x(0, 0), fin: x(4, 0), seccion: "par", descansa: true }], [], { apoyos: [...apo, { id: "A2", planta: "D", x: 4, y: 0, coartados: UVW }] });
    expect(compilar(g).diagnosticos.filter((d) => d.codigo === "barra/cruce-multiple")).toEqual([]);
  });
  it("en una losa inclinada, todavía no", () => {
    const g: ModeloFisico = {
      plantas: [{ id: "T", altura: null }, { id: "D", altura: 3 }],
      materiales: [{ id: "HA", tipo: "hormigon", fck: 25 }, { id: "M", tipo: "general", E: 11e6, G: 0.69e6, peso: 5 }],
      secciones: [{ id: "p", material: "HA", forma: "rectangular", b: 0.3, h: 0.3 }, { id: "nud", material: "M", forma: "rectangular", b: 0.1, h: 0.1 }],
      pilares: [[0, 0], [4, 0], [4, 4], [0, 4]].map(([px, py], i) => ({ id: `S${i + 1}`, x: px!, y: py!, desde: "D", hasta: "T", seccion: "p" })),
      losas: [{ id: "L", planta: "T", contorno: [[0, 0], [4, 0], [4, 4], [0, 4]], espesor: 0.2, material: "HA", plano: [{ x: 0, y: 0 }, { x: 4, y: 0, dz: 1 }] }],
      barras: [{ id: "B", inicio: { planta: "D", x: 0, y: 0, dz: 1.5 }, fin: { planta: "T", x: 2, y: 2 }, seccion: "nud" }],
      casos: [{ id: "Q" }],
    };
    expect(codigos(g)).toEqual(["barra/apoyo-en-inclinada"]);
  });
});
