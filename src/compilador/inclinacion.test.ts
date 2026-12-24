/**
 * Las losas inclinadas (fase LI, `docs/fem3d/losas-inclinadas.md`; tramo LI1):
 * - sin `plano`, o con el plano horizontal de su planta, el mismo modelo analítico;
 * - el mismo plano por dos puntos o por tres, el mismo modelo;
 * - oráculo analítico: un faldón a un agua en flexión cilíndrica frente a la viga inclinada (reacciones
 *   por estática, momento y axil de la sección);
 * - las cargas: el peso propio y las de superficie «real» crecen 1/cos θ, las de proyección no; el peso
 *   de las vigas y de los pilares, por su longitud real;
 * - el diafragma: los nudos de una losa inclinada quedan fuera; los que comparte con una horizontal,
 *   dentro, con su aviso;
 * - los diagnósticos: planos que no casan, pendiente excesiva, plano con desnivel, puntos alineados;
 * - metamórficas: el modelo girado y trasladado en planta, y con todas las cotas subidas;
 * - un muro bajo la cubierta sigue al plano;
 * - una barra vertical entre una losa inclinada y una planta pesa lo que mide, como un pilar;
 * - las cargas de una barra (fase BN) con un extremo en una losa inclinada, por su longitud, sus
 *   estaciones y sus ejes reales: reacciones (fuerzas y momentos) frente al cálculo a mano.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { calcular } from "../motor/calcular.ts";
import type { ModeloAnalitico, ResultadoCaso } from "../motor/modelo.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { casosValidos } from "../pruebas/comparar.ts";
import { valido } from "../pruebas/metamorficasFisicas.ts";
import { compilar, type ResultadoCompilacion } from "./compilar.ts";
import { pesoPropioCalculado, pesoPropioEsperado, Plantas } from "../agente/sensatez.ts";
import { cubierta, GAMMA, L, e, piramide, type OpcionesCubierta as Opciones } from "../pruebas/cubiertas.ts";
import type { Losa, ModeloFisico, OpcionesCompilacion } from "./fisico.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

type Valido = Extract<ResultadoCompilacion, { valido: true }>;
const OP: OpcionesCompilacion = { tamanoMalla: 0.75 };
const compilada = (o: Opciones, op = OP): Valido => valido(compilar(cubierta(o), op));
const resuelto = (r: Valido): ResultadoCaso[] => casosValidos(calcular(r.modelo));
/** ΣFz de las reacciones de un caso (kN, hacia arriba). */
const reaccion = (m: ModeloAnalitico, c: ResultadoCaso) => (m.apoyos ?? []).reduce((t, a) => t + c.reacciones[6 * a.nudo + 2]!, 0);
const codigos = (r: ResultadoCompilacion) => r.diagnosticos.map((d) => d.codigo);
const areaPlanta = (2 * L + 2 * e) ** 2;

describe("LI1: el plano de una losa", () => {
  it("con el plano horizontal en la cota de la planta, el mismo modelo analítico que sin él", () => {
    const sin = compilada({});
    const f = cubierta({});
    const con = valido(compilar({ ...f, losas: f.losas!.map((l) => ({ ...l, plano: [{ x: 0, y: 0 }, { x: 3, y: 1 }] as Losa["plano"] })) }, OP));
    expect(JSON.stringify(con.modelo)).toBe(JSON.stringify(sin.modelo));
    expect(con.hipotesis.some((h) => h.startsWith("Losas inclinadas"))).toBe(false);
  });

  it("los nudos del forjado van a la cota de su plano y los de la base de los pilares no se mueven", () => {
    const r = compilada({ p: 0.3 });
    for (const n of r.modelo.nudos) {
      if (n.z < 1e-9) continue;
      expect(Math.abs(n.z - (3 + 0.3 * (L - Math.abs(n.x - L))))).toBeLessThan(1e-12);
    }
    expect(Math.max(...r.modelo.nudos.map((n) => n.z))).toBeCloseTo(4.8, 12);
    expect(r.hipotesis.some((h) => h.startsWith("Losas inclinadas (LI): A (30 %), B (30 %)"))).toBe(true);
  });

  it("el mismo plano por dos puntos o por tres da el mismo modelo", () => {
    const f = cubierta({ p: 0.3 });
    const otro: ModeloFisico = {
      ...f,
      losas: [
        { ...f.losas![0]!, plano: [{ x: -1, y: 7, dz: -0.3 }, { x: 4, y: -2, dz: 1.2 }, { x: 2, y: 20, dz: 0.6 }] },
        { ...f.losas![1]!, plano: [{ x: 2 * L, y: -5 }, { x: 2 * L - 2, y: -5, planta: "N0", dz: 3.6 }] },
      ],
    };
    const [a, b] = [valido(compilar(f, OP)), valido(compilar(otro, OP))];
    expect(b.modelo.nudos.length).toBe(a.modelo.nudos.length);
    a.modelo.nudos.forEach((n, i) => expect(Math.abs(n.z - b.modelo.nudos[i]!.z)).toBeLessThan(1e-12));
    const [ra, rb] = [resuelto(a), resuelto(b)];
    for (let c = 0; c < 3; c++) {
      const esc = Math.max(...ra[c]!.u.map(Math.abs));
      ra[c]!.u.forEach((v, i) => expect(Math.abs(v - rb[c]!.u[i]!)).toBeLessThan(1e-8 * esc));
    }
  });

  it("las estaciones de un pilar bajo la cumbrera y de una viga inclinada, por su longitud real", () => {
    const r = compilada({ p: 0.3, vigas: true });
    const s = (pieza: string) => r.mapeo.piezas[pieza]!.map((i) => r.mapeo.barras[i]!.s);
    // P5, bajo la cumbrera: 3 + 0,3·6 = 4,80 m de nudo a nudo
    expect(s("P5").at(-1)![3]).toBeCloseTo(4.8, 12);
    // P4, en el alero, no cambia
    expect(s("P4").at(-1)![3]).toBeCloseTo(3, 12);
    // VX1, del alero a la cumbrera y al otro alero: 2·6·√(1 + 0,3²)
    expect(Math.max(...s("VX1").map((x) => x[3]))).toBeCloseTo(2 * L * Math.hypot(1, 0.3), 9);
    // VY1, la cumbrera, horizontal
    expect(Math.max(...s("VY1").map((x) => x[3]))).toBeCloseTo(2 * L, 9);
  });
});

describe("LI1: a cuatro aguas", () => {
  it("cuatro faldones que se cortan en las limatesas: compila, cada nudo en su plano y los cuatro aleros dan lo mismo", () => {
    for (const vigas of [false, true]) {
      const r = valido(compilar(piramide(0.3, vigas), OP));
      for (const n of r.modelo.nudos) {
        if (n.z < 1e-9) continue;
        const d = Math.max(Math.abs(n.x - L), Math.abs(n.y - L));
        // Dentro del contorno, la pirámide; el vuelo del alero sigue bajando
        expect(Math.abs(n.z - (3 + 0.3 * (L - d)))).toBeLessThan(1e-9);
      }
      const cs = resuelto(r);
      const N = (id: string) => cs[0]!.esfuerzosBarras[12 * r.modelo.barras!.findIndex((b) => b.id.startsWith(`${id}:`))]!;
      // La simetría de la planta (la malla no es simétrica, C2-3: a 5e-3): los cuatro pilares de esquina y los cuatro de centro de lado
      for (const id of ["P3", "P7", "P9"]) expect(Math.abs(N(id) / N("P1") - 1)).toBeLessThan(5e-3);
      for (const id of ["P4", "P6", "P8"]) expect(Math.abs(N(id) / N("P2") - 1)).toBeLessThan(5e-3);
    }
  });
});

describe("LI1: oráculo analítico, el faldón en flexión cilíndrica", () => {
  // Una losa de 6 × 2 m con el 40 % de pendiente según x, apoyada en sus dos lados cortos: el bajo
  // sujeta ux, uy y uz y el alto, sólo uz. Las reacciones son verticales, así que la sección a x del
  // apoyo bajo lleva la resultante vertical V = R − w·x: M = R·x − w·x²/2, N = −V·sen θ
  const p = 0.4;
  const [a, b, t] = [6, 2, 0.25];
  const q = 5;
  const f: ModeloFisico = {
    plantas: [{ id: "N1", altura: null, diafragma: "ninguno" }, { id: "N0", altura: 3 }],
    materiales: [{ id: "M", tipo: "general", E: 3e7, G: 1.5e7, peso: 20 }],
    secciones: [],
    pilares: [],
    losas: [{ id: "F", planta: "N1", material: "M", espesor: t, contorno: [[0, 0], [a, 0], [a, b], [0, b]], plano: [{ x: 0, y: 1 }, { x: a, y: 1, dz: p * a }] }],
    apoyosLineales: [
      { id: "bajo", planta: "N1", puntos: [[0, 0], [0, b]], coartados: [true, true, true, false, false, false] },
      { id: "alto", planta: "N1", puntos: [[a, 0], [a, b]], coartados: [false, false, true, false, false, false] },
    ],
    casos: [{ id: "G", pesoPropio: true }, { id: "S", accion: { tipo: "S", psi: "nieve-hasta-1000" } }, { id: "CM" }],
    cargas: [
      { tipo: "superficie", id: "nieve", caso: "S", planta: "N1", losa: "F", q: [0, 0, -q] },
      { tipo: "superficie", id: "solado", caso: "CM", planta: "N1", losa: "F", q: [0, 0, -q] },
    ],
  };
  const cos = 1 / Math.hypot(1, p);
  const sen = p * cos;
  // Carga por m² de planta de cada caso: peso propio y solado, por superficie real; la nieve, en proyección
  const w = [(20 * t) / cos, q, q / cos];

  it("las reacciones, por estática a 1e-9, y la mitad en cada apoyo", () => {
    const r = valido(compilar(f, { tamanoMalla: 0.25 }));
    const cs = resuelto(r);
    cs.forEach((c, k) => {
      const W = w[k]! * a * b;
      expect(Math.abs(reaccion(r.modelo, c) - W)).toBeLessThan(1e-9 * W);
      const bajo = (r.modelo.apoyos ?? []).filter((x) => r.modelo.nudos[x.nudo]!.x < 1e-9).reduce((s, x) => s + c.reacciones[6 * x.nudo + 2]!, 0);
      expect(Math.abs(bajo - W / 2)).toBeLessThan(1e-6 * W);
      // y ninguna horizontal
      const H = (r.modelo.apoyos ?? []).reduce((s, x) => s + c.reacciones[6 * x.nudo]!, 0);
      expect(Math.abs(H)).toBeLessThan(1e-9 * W);
    });
  });

  it("el momento y el axil de cada sección, los de la viga inclinada (≤ 1 % del máximo con h = 0,25)", () => {
    const r = valido(compilar(f, { tamanoMalla: 0.25 }));
    const cs = resuelto(r);
    cs.forEach((c, k) => {
      const [Mmax, Nmax] = [(w[k]! * a * a) / 8, (w[k]! * a * sen) / 2];
      // El axil, por columnas de láminas: la media en el ancho es la de la estática (junto a las esquinas
      // del apoyo bajo, que sujeta también uy, cada lámina se separa de ella)
      const columnas = new Map<string, { x: number; N: number; n: number }>();
      r.modelo.laminas!.forEach((l, i) => {
        const x = l.nudos.reduce((s, v) => s + r.modelo.nudos[v]!.x, 0) / 4;
        const M = (w[k]! * x * (a - x)) / 2;
        // M11: el de la sección normal a la pendiente; M22, nulo (ν = 0)
        expect(Math.abs(Math.abs(c.esfuerzosLaminas[8 * i + 3]!) - M)).toBeLessThan(0.01 * Mmax);
        expect(Math.abs(c.esfuerzosLaminas[8 * i + 4]!)).toBeLessThan(0.01 * Mmax);
        const col = columnas.get(x.toFixed(6)) ?? columnas.set(x.toFixed(6), { x, N: 0, n: 0 }).get(x.toFixed(6))!;
        col.N += c.esfuerzosLaminas[8 * i]!;
        col.n++;
      });
      expect(columnas.size).toBe(24);
      for (const col of columnas.values()) {
        const V = w[k]! * (a / 2 - col.x);
        expect(Math.abs(col.N / col.n - -V * sen)).toBeLessThan(0.01 * Nmax);
      }
    });
  });
});

describe("LI1: oráculo analítico, el pórtico a dos aguas", () => {
  // Dos faldones de 6 × 2 m al 40 % que se unen en la cumbrera, con los dos aleros sujetos en ux, uy y uz:
  // en flexión cilíndrica (ν = 0), el pórtico a dos aguas biarticulado de dos barras inclinadas. Por
  // simetría, medio pórtico: articulado en el alero y, en la cumbrera, sin giro ni ux. Una incógnita, el
  // empuje H, que sale de ∂U/∂H = 0 con la energía de flexión, de axil y de cortante (Timoshenko, 5/6):
  //   M(x) = w·a·x − w·x²/2 − H·p·x,  N(x) = H·cos θ + w·(a − x)·sen θ,  Q(x) = w·(a − x)·cos θ − H·sen θ
  const p = 0.4;
  const [a, b, t] = [6, 2, 0.25];
  const [E, G, q] = [3e7, 1.5e7, 5];
  const faldon = (id: string, x0: number, alero: number): Losa => ({
    id,
    planta: "N1",
    material: "M",
    espesor: t,
    contorno: [[x0, 0], [x0 + a, 0], [x0 + a, b], [x0, b]],
    plano: [{ x: alero, y: 1 }, { x: a, y: 1, dz: p * a }],
  });
  const f: ModeloFisico = {
    plantas: [{ id: "N1", altura: null, diafragma: "ninguno" }, { id: "N0", altura: 3 }],
    materiales: [{ id: "M", tipo: "general", E, G, peso: 20 }],
    secciones: [],
    pilares: [],
    losas: [faldon("F1", 0, 0), faldon("F2", a, 2 * a)],
    apoyosLineales: [0, 2 * a].map((x, i) => ({ id: `alero${i}`, planta: "N1", puntos: [[x, 0], [x, b]] as [number, number][], coartados: [true, true, true, false, false, false] })),
    casos: [{ id: "G", pesoPropio: true }, { id: "S", accion: { tipo: "S", psi: "nieve-hasta-1000" } }],
    cargas: ["F1", "F2"].map((l) => ({ tipo: "superficie" as const, id: `nieve-${l}`, caso: "S", planta: "N1", losa: l, q: [0, 0, -q] as [number, number, number] })),
  };
  const cos = 1 / Math.hypot(1, p);
  const sen = p * cos;
  const [EI, EA, GA] = [(E * t ** 3) / 12, E * t, (G * t * 5) / 6];
  /** El empuje por metro de ancho con la carga w por metro de planta: ∂U/∂H = c0 + c1·H = 0, por Simpson. */
  function empuje(w: number): number {
    const n = 2000;
    let [c0, c1] = [0, 0];
    for (let i = 0; i <= n; i++) {
      const x = (a * i) / n;
      const k = ((i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * a) / (3 * n) / cos;
      const [M0, N0, Q0] = [w * a * x - (w * x * x) / 2, w * (a - x) * sen, w * (a - x) * cos];
      const [dM, dN, dQ] = [-p * x, cos, -sen];
      c0 += k * ((M0 * dM) / EI + (N0 * dN) / EA + (Q0 * dQ) / GA);
      c1 += k * ((dM * dM) / EI + (dN * dN) / EA + (dQ * dQ) / GA);
    }
    return -c0 / c1;
  }
  // Peso propio, por superficie real; la nieve, en proyección
  const w = [(20 * t) / cos, q];

  it("el empuje de los aleros, el momento y el axil de cada sección, los del pórtico de barras (≤ 1 %)", () => {
    const r = valido(compilar(f, { tamanoMalla: 0.25 }));
    const cs = resuelto(r);
    cs.forEach((c, k) => {
      const H = empuje(w[k]!);
      // El empuje no es el del arco triarticulado (w·a/2p): la cumbrera lleva momento
      expect(H).toBeGreaterThan(0);
      expect(Math.abs(H / ((w[k]! * a) / (2 * p)) - 1)).toBeGreaterThan(0.02);
      const apoyos = r.modelo.apoyos ?? [];
      const Hx = (x0: number) => apoyos.filter((x) => Math.abs(r.modelo.nudos[x.nudo]!.x - x0) < 1e-9).reduce((s, x) => s + c.reacciones[6 * x.nudo]!, 0);
      expect(Math.abs(Hx(0) / (H * b) - 1)).toBeLessThan(0.01);
      expect(Math.abs(Hx(2 * a) / (-H * b) - 1)).toBeLessThan(0.01);
      expect(Math.abs(reaccion(r.modelo, c) - 2 * w[k]! * a * b)).toBeLessThan(1e-9 * w[k]! * a * b);
      const M = (x: number) => w[k]! * a * x - (w[k]! * x * x) / 2 - H * p * x;
      const Mmax = Math.max(...Array.from({ length: 101 }, (_, i) => Math.abs(M((a * i) / 100))));
      const Nmax = H * cos + w[k]! * a * sen;
      const columnas = new Map<string, { x: number; N: number; n: number }>();
      r.modelo.laminas!.forEach((l, i) => {
        const xg = l.nudos.reduce((s, v) => s + r.modelo.nudos[v]!.x, 0) / 4;
        // La distancia al alero de su faldón
        const x = xg < a ? xg : 2 * a - xg;
        expect(Math.abs(Math.abs(c.esfuerzosLaminas[8 * i + 3]!) - Math.abs(M(x)))).toBeLessThan(0.01 * Mmax);
        const col = columnas.get(xg.toFixed(6)) ?? columnas.set(xg.toFixed(6), { x, N: 0, n: 0 }).get(xg.toFixed(6))!;
        col.N += c.esfuerzosLaminas[8 * i]!;
        col.n++;
      });
      expect(columnas.size).toBe(48);
      for (const col of columnas.values()) expect(Math.abs(col.N / col.n - -(H * cos + w[k]! * (a - col.x) * sen))).toBeLessThan(0.01 * Nmax);
    });
  });
});

describe("LI1: las cargas", () => {
  const cos = 1 / Math.hypot(1, 0.3);
  const Rz = (o: Opciones) => {
    const r = compilada(o);
    return resuelto(r).map((c) => reaccion(r.modelo, c));
  };

  it("el peso propio de la losa crece 1/cos θ y el de los pilares, con su altura", () => {
    const [plana, inclinada] = [Rz({}), Rz({ p: 0.3 })];
    const losa = GAMMA * 0.25 * areaPlanta * (1 / cos - 1);
    const pilar = GAMMA * 0.09 * 3 * 0.3 * L; // los tres de la cumbrera, 1,80 m más altos
    expect(Math.abs(inclinada[0]! - plana[0]! - losa - pilar)).toBeLessThan(1e-9 * inclinada[0]!);
  });

  it("una carga de superficie va por superficie real o en proyección, según la acción de su caso o su medida", () => {
    const real = 1.5 * areaPlanta * (1 / cos);
    const proyeccion = 1.5 * areaPlanta;
    const casos: [Opciones, number][] = [
      [{ p: 0.3 }, real], // sin acción
      [{ p: 0.3, accionCM: "G" }, real],
      [{ p: 0.3, accionCM: "Q" }, proyeccion],
      [{ p: 0.3, accionCM: "Q", medida: "real" }, real],
      [{ p: 0.3, accionCM: "G", medida: "proyeccion" }, proyeccion],
      [{ p: 0.3, vigas: true }, real],
      [{ p: 0.3, vigas: true, accionCM: "Q" }, proyeccion],
    ];
    for (const [o, W] of casos) expect(Math.abs(Rz(o)[1]! - W)).toBeLessThan(1e-9 * W);
  });

  it("el peso de una viga inclinada, por su longitud real", () => {
    // Las vigas según la pendiente (VX) crecen 1/cos; las de alero y cumbrera (VY), no. Bajo la losa
    // sólo pesa su descuelgue (C2-g), así que se compara la diferencia con la cubierta plana
    const [plana, inclinada] = [Rz({ vigas: true }), Rz({ p: 0.3, vigas: true })];
    const sinVigas = Rz({ p: 0.3 })[0]! - Rz({})[0]!;
    const extra = inclinada[0]! - plana[0]! - sinVigas;
    // El descuelgue de 0,25 × 0,30 de las tres VX, de 12 m en planta (menos lo de dentro de los pilares)
    const tope = GAMMA * 0.3 * 0.25 * 3 * 2 * L * (1 / cos - 1);
    expect(extra).toBeGreaterThan(0.85 * tope);
    expect(extra).toBeLessThan(1.001 * tope);
  });

  it("el equilibrio del cálculo, en todos los casos y con vigas", () => {
    for (const o of [{ p: 0.3 }, { p: 0.58, vigas: true }, { p: 1, vigas: true }] as Opciones[]) {
      const res = calcular(compilada(o).modelo);
      expect(res.valido).toBe(true);
    }
  });
});

describe("LI1: el diafragma", () => {
  it("los nudos de una cubierta inclinada quedan fuera del diafragma rígido", () => {
    const r = compilada({ p: 0.3, vigas: true });
    expect(r.estadisticas.diafragmas).toBe(0);
    expect(r.modelo.restricciones!.some((x) => x.tipo === "diafragma")).toBe(false);
    // y da lo mismo que con `diafragma: "ninguno"`
    expect(JSON.stringify(compilada({ p: 0.3, vigas: true, diafragma: "ninguno" }).modelo)).toBe(JSON.stringify(r.modelo));
  });

  it("un faldón unido a un forjado horizontal: los nudos del forjado, en el diafragma; el aviso del empuje", () => {
    // A, horizontal; B, un faldón que sube desde la recta que comparten
    const f = cubierta({ p: 0.3 });
    const m: ModeloFisico = { ...f, losas: [{ ...f.losas![0]!, plano: undefined }, { ...f.losas![1]!, plano: [{ x: L, y: 0 }, { x: 2 * L, y: 0, dz: 1.8 }] }] };
    const r = valido(compilar(m, OP));
    expect(codigos(r)).toContain("losa/empuje-en-diafragma");
    const d = r.modelo.restricciones!.find((x) => x.tipo === "diafragma")!;
    for (const n of d.esclavos) {
      expect(r.modelo.nudos[n]!.z).toBe(3);
      expect(r.modelo.nudos[n]!.x).toBeLessThan(L + 1e-9);
    }
    // todos los nudos del forjado horizontal están en él o son esclavos de una huella
    expect(d.esclavos.some((n) => Math.abs(r.modelo.nudos[n]!.x - L) < 1e-9)).toBe(true);
    expect(calcular(r.modelo).valido).toBe(true);
  });
});

describe("LI1: los diagnósticos", () => {
  const con = (cambio: (f: ModeloFisico) => ModeloFisico) => compilar(cambio(cubierta({ p: 0.3 })), OP);

  it("dos faldones que no se cortan en el lado que comparten", () => {
    const r = compilar(cubierta({ p: 0.3, escalon: 0.2 }), OP);
    expect(r.valido).toBe(false);
    const d = r.diagnosticos.find((x) => x.codigo === "losa/planos-no-casan")!;
    expect(d.ids).toEqual(["A", "B"]);
    expect((d.detalles as { diferencia: number }).diferencia).toBeCloseTo(0.2, 9);
    expect(r.diagnosticos.filter((x) => x.codigo === "losa/planos-no-casan").length).toBe(1);
  });

  it("un faldón que no pasa por la cota donde toca a un forjado horizontal", () => {
    const r = con((f) => ({ ...f, losas: [{ ...f.losas![0]!, plano: undefined }, f.losas![1]!] }));
    expect(codigos(r)).toContain("losa/planos-no-casan");
  });

  it("más de 45°, un plano con desnivel, puntos alineados o repetidos y una medida que no existe", () => {
    const plano = (pl: unknown) => con((f) => ({ ...f, losas: [{ ...f.losas![0]!, plano: pl as Losa["plano"] }, f.losas![1]!] }));
    expect(codigos(plano([{ x: 0, y: 0 }, { x: 1, y: 0, dz: 1.2 }]))).toContain("losa/pendiente-excesiva");
    for (const pl of [
      [{ x: 0, y: 0 }, { x: 1, y: 0, dz: 1 }, { x: 2, y: 0, dz: 2 }],
      [{ x: 0, y: 0 }, { x: 0, y: 0, dz: 1 }],
      [{ x: 0, y: 0 }],
      [{ x: 0, y: 0 }, { x: 1, y: 0, planta: "NO" }],
      [{ x: 0, y: 0, dz: 0.5 }, { x: 1, y: 0, dz: 0.5 }],
    ])
      expect(codigos(plano(pl))).toContain(pl.length === 2 && (pl[1] as { planta?: string }).planta ? "fisico/referencia" : "fisico/valor-no-valido");
    expect(codigos(con((f) => ({ ...f, losas: [{ ...f.losas![0]!, desnivel: -0.1 }, f.losas![1]!] })))).toContain("fisico/valor-no-valido");
    expect(codigos(con((f) => ({ ...f, cargas: f.cargas!.map((c) => (c.tipo === "superficie" ? { ...c, medida: "plana" as "real" } : c)) })))).toContain("fisico/valor-no-valido");
  });

  it("un campo mal escrito en un punto del plano se rechaza", () => {
    const r = con((f) => ({ ...f, losas: [{ ...f.losas![0]!, plano: [{ x: 0, y: 0 }, { x: L, y: 0, dZ: 1.8 }] as unknown as Losa["plano"] }, f.losas![1]!] }));
    expect(r.valido).toBe(false);
  });
});

describe("LI1: metamórficas", () => {
  const medidas = (o: Opciones | ModeloFisico) => {
    const r = "plantas" in o ? valido(compilar(o, OP)) : compilada(o);
    const cs = resuelto(r);
    const pil = (id: string) => {
      const i = r.modelo.barras!.findIndex((b) => b.id.startsWith(`${id}:`));
      return cs[0]!.esfuerzosBarras[12 * i]!;
    };
    return {
      nudos: r.modelo.nudos.length,
      flecha: Math.min(...r.modelo.laminas!.flatMap((l) => l.nudos.map((n) => cs[0]!.u[6 * n + 2]!))),
      N: ["P1", "P4", "P5"].map(pil),
      deriva: Math.hypot(cs[2]!.u[6 * r.mapeo.nudosPilar["P5@N1"]!]!, cs[2]!.u[6 * r.mapeo.nudosPilar["P5@N1"]! + 1]!),
      Rz: reaccion(r.modelo, cs[0]!),
    };
  };
  const igual = (a: ReturnType<typeof medidas>, b: ReturnType<typeof medidas>, tol: number) => {
    expect(b.nudos).toBe(a.nudos);
    expect(Math.abs(b.flecha / a.flecha - 1)).toBeLessThan(tol);
    a.N.forEach((v, i) => expect(Math.abs(b.N[i]! / v - 1)).toBeLessThan(tol));
    expect(Math.abs(b.deriva / a.deriva - 1)).toBeLessThan(tol);
    expect(Math.abs(b.Rz / a.Rz - 1)).toBeLessThan(tol);
  };

  it("girada 90° y trasladada en planta", () => {
    const base = medidas({ p: 0.3, vigas: true });
    igual(base, medidas({ p: 0.3, vigas: true, giro: 90, mover: [40, -25] }), 1e-8);
  });

  it("con las listas del modelo en otro orden", () => {
    const f = cubierta({ p: 0.3, vigas: true });
    const alReves = <T,>(l: readonly T[] | undefined) => [...(l ?? [])].reverse();
    const g: ModeloFisico = { ...f, losas: alReves(f.losas), pilares: alReves(f.pilares), vigas: alReves(f.vigas), cargas: alReves(f.cargas), secciones: alReves(f.secciones) };
    igual(medidas(f), medidas(g), 1e-9);
  });
});

describe("LI1: un muro bajo la cubierta", () => {
  it("su cabeza sigue al plano, sus filas se reparten y pesa lo que mide", () => {
    const [plana, inclinada] = [compilada({ muro: true }), compilada({ p: 0.3, muro: true })];
    // Los nudos del muro (y = 3), entre la base y el faldón, sin cruzarse
    const delMuro = inclinada.modelo.nudos.filter((n) => Math.abs(n.y - 3) < 1e-9 && n.x > -1e-9 && n.x < 2 * L + 1e-9);
    for (const n of delMuro) expect(n.z).toBeLessThan(3 + 0.3 * (L - Math.abs(n.x - L)) + 1e-9);
    const porX = new Map<string, number[]>();
    for (const n of delMuro) (porX.get(n.x.toFixed(6)) ?? porX.set(n.x.toFixed(6), []).get(n.x.toFixed(6))!).push(n.z);
    for (const [x, zs] of porX) {
      const cabeza = 3 + 0.3 * (L - Math.abs(Number(x) - L));
      expect(Math.max(...zs)).toBeCloseTo(cabeza, 9);
    }
    const res = calcular(inclinada.modelo);
    expect(res.valido).toBe(true);
    // El peso que gana el muro: γ·t por el triángulo de 12 × 1,80 / 2 (menos lo que le quita el solape con la losa)
    const dG = reaccion(inclinada.modelo, casosValidos(res)[0]!) - reaccion(plana.modelo, resuelto(plana)[0]!);
    const sinMuro = (() => {
      const [a, b] = [compilada({}), compilada({ p: 0.3 })];
      return reaccion(b.modelo, resuelto(b)[0]!) - reaccion(a.modelo, resuelto(a)[0]!);
    })();
    const triangulo = GAMMA * 0.25 * ((2 * L * 0.3 * L) / 2);
    expect(dG - sinMuro).toBeGreaterThan(0.9 * triangulo);
    expect(dG - sinMuro).toBeLessThan(1.05 * triangulo);
  });

  it("un muro al que la losa inclinada le deja menos de un tercio de su última planta", () => {
    const f = cubierta({ p: 0.3, muro: true });
    // La cubierta baja 2,4 m en el alero de B: al muro le quedan 0,6 de 3 m
    const m: ModeloFisico = { ...f, losas: [f.losas![0]!, { ...f.losas![1]!, plano: [{ x: L, y: 0, dz: 1.8 }, { x: 2 * L, y: 0, dz: -2.4 }] }] };
    expect(codigos(compilar(m, OP))).toContain("muro/cabeza-inclinada");
  });
});

describe("LI1: una barra vertical en una losa inclinada", () => {
  // Una losa inclinada de 6 × 4 m al 20 % en N1 y otra horizontal en N2, sobre cuatro pilares de dos
  // plantas, y una barra de acero vertical (`barras`) con un extremo en el centro de la inclinada, que
  // sube 0,60 m: mide 2,40 m hasta N2 y 3,60 m hasta N0, no los 3 m de la planta
  const [w, gammaS] = [53.8e-4 * 78.5, 78.5];
  const modelo = (inicio: "N0" | "N1", fin: "N1" | "N2"): ModeloFisico => ({
    plantas: [{ id: "N2", altura: null }, { id: "N1", altura: 3 }, { id: "N0", altura: 3 }],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }, { id: "S", tipo: "acero", peso: gammaS }, { id: "H0", tipo: "hormigon", fck: 25, peso: 0 }],
    secciones: [
      { id: "v", material: "H0", forma: "rectangular", b: 0.3, h: 0.5 },
      { id: "p", material: "H", forma: "rectangular", b: 0.3, h: 0.3 },
      { id: "IPE300", material: "S", forma: "I", perfil: { A: 53.8, Iy: 8356, Iz: 603.8, It: 20.1, h: 300, b: 150, tf: 10.7, tw: 7.1 } },
    ],
    pilares: [[0, 0], [6, 0], [6, 4], [0, 4]].map(([x, y], i) => ({ id: `P${i}`, x: x!, y: y!, desde: "N0", hasta: "N2", seccion: "p" })),
    losas: [
      { id: "F", planta: "N1", material: "H", espesor: 0.25, contorno: [[0, 0], [6, 0], [6, 4], [0, 4]], plano: [{ x: 0, y: 0 }, { x: 6, y: 0, dz: 1.2 }] },
      { id: "T", planta: "N2", material: "H", espesor: 0.25, contorno: [[0, 0], [6, 0], [6, 4], [0, 4]] },
    ],
    // Abajo, la barra arranca en el centro de una viga sin peso de pilar a pilar
    ...(inicio === "N0" ? { vigas: [{ id: "V", planta: "N0", puntos: [[0, 0], [6, 4]], seccion: "v" }] } : {}),
    barras: [{ id: "B", inicio: { planta: inicio, x: 3, y: 2 }, fin: { planta: fin, x: 3, y: 2 }, seccion: "IPE300" }],
    casos: [{ id: "G", pesoPropio: true }, { id: "Q" }],
    cargas: [
      { tipo: "superficie", id: "q", caso: "Q", planta: "N1", losa: "F", q: [0, 0, -2], medida: "proyeccion" },
      { tipo: "barra", id: "b", caso: "Q", barra: "B", ejes: "global", q: [0, 0, -5] },
    ],
  });
  const forjados = GAMMA * (4 * 0.09 * 6 + 0.25 * 24 * (1 + Math.hypot(1, 0.2)));

  for (const [que, inicio, fin, largo] of [["de la losa inclinada a la planta de encima", "N1", "N2", 2.4], ["de la planta de debajo a la losa inclinada", "N0", "N1", 3.6]] as const)
    it(`${que}: sin cargas/perdidas, y las reacciones llevan γ·A y la carga de la barra por su longitud real`, () => {
      const r = compilar(modelo(inicio, fin), OP);
      expect(codigos(r)).not.toContain("cargas/perdidas");
      const v = valido(r);
      const cs = resuelto(v);
      const [G, Q] = [forjados + w * largo, 2 * 24 + 5 * largo];
      expect(Math.abs(reaccion(v.modelo, cs[0]!) - G)).toBeLessThan(1e-9 * G);
      expect(Math.abs(reaccion(v.modelo, cs[1]!) - Q)).toBeLessThan(1e-9 * Q);
      for (const c of cs) expect(Math.max(c.equilibrio.fuerzas, c.equilibrio.momentos)).toBeLessThan(1e-9);
      // El axil de la barra cambia entre sus extremos en su peso
      const b = v.modelo.barras!.findIndex((x) => x.id === "B");
      expect(Math.abs(cs[0]!.esfuerzosBarras[12 * b + 6]! - cs[0]!.esfuerzosBarras[12 * b]!)).toBeCloseTo(w * largo, 9);
    });
});

describe("LI1: las cargas de una barra con un extremo en una losa inclinada, por su longitud real", () => {
  type V = [number, number, number];
  type Extremo = ["N0" | "N1" | "N2", number, number];
  const gammaA = 53.8e-4 * 78.5;
  const PLANTAS = { N0: 0, N1: 3, N2: 6 };
  // La losa de N1 sube 0,20 m por metro en x sobre su planta
  const punto = ([planta, x, y]: Extremo): V => [x, y, PLANTAS[planta] + (planta === "N1" ? 0.2 * x : 0)];
  const barra = (inicio: Extremo, fin: Extremo, o: { giro?: number; desvio?: number; cargas?: object[] } = {}): ModeloFisico => ({
    plantas: [{ id: "N2", altura: null }, { id: "N1", altura: 3 }, { id: "N0", altura: 3 }],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }, { id: "S", tipo: "acero", peso: 78.5 }],
    secciones: [
      { id: "p", material: "H", forma: "rectangular", b: 0.4, h: 0.4 },
      { id: "IPE300", material: "S", forma: "I", perfil: { A: 53.8, Iy: 8356, Iz: 603.8, It: 20.1, h: 300, b: 150, tf: 10.7, tw: 7.1 } },
    ],
    pilares: [[0, 0], [6, 0], [6, 4], [0, 4]].map(([x, y], i) => ({ id: `P${i}`, x: x!, y: y!, desde: "N0", hasta: "N2", seccion: "p" })),
    losas: [
      { id: "F", planta: "N1", material: "H", espesor: 0.25, contorno: [[0, 0], [6, 0], [6, 4], [0, 4]], plano: [{ x: 0, y: 0 }, { x: 6, y: 0, dz: 1.2 }] },
      { id: "T", planta: "N2", material: "H", espesor: 0.25, contorno: [[0, 0], [6, 0], [6, 4], [0, 4]] },
    ],
    barras: [{ id: "B", inicio: { planta: inicio[0], x: inicio[1], y: inicio[2] }, fin: { planta: fin[0], x: fin[1], y: fin[2] }, seccion: "IPE300", ...(o.giro !== undefined ? { giro: o.giro } : {}) }],
    casos: [{ id: "G", pesoPropio: true }, { id: "Q" }],
    cargas: (o.cargas ?? []).map((c, i) => ({ tipo: "barra", id: `c${i}`, caso: "Q", barra: "B", ejes: "global", ...c })) as unknown as ModeloFisico["cargas"],
  });

  const mas = (a: V, b: V, k = 1): V => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
  const cruz = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norma = (a: V) => Math.hypot(...a);
  /** Fuerza y momento respecto al origen de todas las reacciones de un caso. */
  const reacciones = (m: ModeloAnalitico, c: ResultadoCaso): [V, V] => {
    let [F, M]: [V, V] = [[0, 0, 0], [0, 0, 0]];
    for (const a of m.apoyos ?? []) {
      const r = [0, 1, 2, 3, 4, 5].map((i) => c.reacciones[6 * a.nudo + i]!);
      const [f, mm] = [r.slice(0, 3) as V, r.slice(3) as V];
      const n = m.nudos[a.nudo]!;
      F = mas(F, f);
      M = mas(mas(M, cruz([n.x, n.y, n.z], f)), mm);
    }
    return [F, M];
  };
  /** A mano: la carga lineal de qa (a `a` m de A, hacia B) a qb (a `b` m), fuerza y momento respecto al origen. */
  const aMano = (A: V, B: V, a: number, b: number, qa: V, qb: V = qa): [V, V] => {
    const u = mas([0, 0, 0], mas(B, A, -1), 1 / norma(mas(B, A, -1)));
    const d = b - a;
    const F = mas([0, 0, 0], mas(qa, qb), d / 2);
    // Un rectángulo de qa en su mitad y un triángulo de qb − qa a 2/3
    const M1 = cruz(mas(A, u, a + d / 2), mas([0, 0, 0], qa, d));
    const M2 = cruz(mas(A, u, a + (2 * d) / 3), mas([0, 0, 0], mas(qb, qa, -1), d / 2));
    return [F, mas(M1, M2)];
  };
  const cuadra = (f: ModeloFisico, esperado: [V, V]) => {
    const r = compilar(f, OP);
    expect(codigos(r)).not.toContain("cargas/perdidas");
    const v = valido(r);
    const cs = resuelto(v);
    const [F, M] = reacciones(v.modelo, cs[1]!);
    expect(norma(mas(F, esperado[0]))).toBeLessThan(1e-9 * norma(esperado[0]));
    expect(norma(mas(M, esperado[1]))).toBeLessThan(1e-9 * Math.max(norma(esperado[0]), norma(esperado[1])));
    for (const c of cs) expect(Math.max(c.equilibrio.fuerzas, c.equilibrio.momentos)).toBeLessThan(1e-9);
    return { v, cs };
  };

  const VERTICALES: [string, Extremo, Extremo][] = [
    ["sube desde la losa inclinada", ["N1", 3, 2], ["N2", 3, 2]],
    ["baja hasta la losa inclinada", ["N2", 3, 2], ["N1", 3, 2]],
  ];
  // Con un extremo en la losa, los dos en ella, y la cara de un pilar de hormigón (CB-f) en la planta
  // horizontal y en la inclinada
  const OBLICUAS: [string, Extremo, Extremo][] = [
    ["de la losa inclinada a la planta de encima", ["N1", 3, 2], ["N2", 5, 3]],
    ["de la planta de encima a la losa inclinada", ["N2", 2, 1], ["N1", 4, 3]],
    ["con los dos extremos en la losa inclinada", ["N1", 1, 1], ["N1", 5, 2]],
    ["de la losa inclinada a la cabeza de un pilar", ["N1", 3, 2], ["N2", 6, 4]],
    ["de un pilar bajo la losa inclinada a la planta de encima", ["N1", 6, 0], ["N2", 3, 2]],
    ["de pilar a pilar", ["N0", 0, 0], ["N1", 6, 0]],
  ];

  for (const [que, i, j] of VERTICALES)
    it(`una carga parcial en una barra vertical que ${que} va de 1 a 2 m de su inicio`, () => {
      const [A, B] = [punto(i), punto(j)];
      expect(norma(mas(B, A, -1))).toBeCloseTo(2.4, 12);
      cuadra(barra(i, j, { cargas: [{ q: [4, 1, -5], desde: 1, hasta: 2 }] }), aMano(A, B, 1, 2, [4, 1, -5]));
      cuadra(barra(i, j, { cargas: [{ q: [4, 1, -5], qb: [1, -2, 0], desde: 0.2, hasta: 2.4 }] }), aMano(A, B, 0.2, 2.4, [4, 1, -5], [1, -2, 0]));
    });

  for (const [que, i, j] of OBLICUAS)
    it(`el peso y las cargas de una barra oblicua ${que}, por su longitud real`, () => {
      const [A, B] = [punto(i), punto(j)];
      const Lr = norma(mas(B, A, -1));
      // Entera, parcial (dentro y en la zona rígida de los extremos) y variable
      const { v, cs } = cuadra(barra(i, j, { cargas: [{ q: [3, 1, -5] }] }), aMano(A, B, 0, Lr, [3, 1, -5]));
      cuadra(barra(i, j, { cargas: [{ q: [3, 1, -5], qb: [0, 2, -1], desde: 0.05, hasta: 1.4 }] }), aMano(A, B, 0.05, 1.4, [3, 1, -5], [0, 2, -1]));
      cuadra(barra(i, j, { cargas: [{ q: [3, 1, -5], desde: Lr - 1, hasta: Lr }] }), aMano(A, B, Lr - 1, Lr, [3, 1, -5]));
      // El peso propio: γ·A por su longitud real, más los pilares y las losas
      const G = GAMMA * (4 * 0.16 * 6 + 0.25 * 24 * (1 + Math.hypot(1, 0.2))) + gammaA * Lr;
      expect(Math.abs(reaccion(v.modelo, cs[0]!) - G)).toBeLessThan(1e-9 * G);
      // Las estaciones de los resultados, las mismas que las de las cargas
      expect(v.mapeo.barras[v.mapeo.piezas.B![0]!]!.s[3]).toBeCloseTo(Lr, 9);
    });

  it("una carga en ejes locales va en los de la barra inclinada, los mismos que los del motor", () => {
    const [i, j]: [Extremo, Extremo] = [["N1", 3, 2], ["N2", 5, 3]];
    const [A, B] = [punto(i), punto(j)];
    const Lr = norma(mas(B, A, -1));
    const x = mas([0, 0, 0], mas(B, A, -1), 1 / Lr);
    const h = Math.hypot(x[0], x[1]);
    const z0: V = [(-x[2] * x[0]) / h, (-x[2] * x[1]) / h, h];
    for (const giro of [0, 30]) {
      const g = (giro * Math.PI) / 180;
      const z = mas(mas([0, 0, 0], z0, Math.cos(g)), cruz(x, z0), Math.sin(g));
      const y = cruz(z, x);
      const q = mas(mas(mas([0, 0, 0], x, 2), y, 3), z, -5);
      const { v, cs } = cuadra(barra(i, j, { giro, cargas: [{ ejes: "local", q: [2, 3, -5] }] }), aMano(A, B, 0, Lr, q));
      // En los esfuerzos del motor, cada componente crece con la carga de su eje
      const b = v.modelo.barras!.findIndex((k) => k.id === "B");
      const s = cs[1]!.esfuerzosBarras;
      [2, 3, 5].forEach((qk, k) => expect(Math.abs(Math.abs(s[12 * b + 6 + k]! - s[12 * b + k]!) - qk * Lr)).toBeLessThan(1e-9 * 5 * Lr));
    }
  });

  it("una carga que pasa del final real de la barra es un error, y una que no, aunque pase del de la planta, vale", () => {
    const con = (i: Extremo, j: Extremo, hasta: number) => codigos(compilar(barra(i, j, { cargas: [{ q: [0, 0, -5], desde: 1, hasta }] }), OP));
    // De N1 a N2 mide 2,40 m, no los 3 de la planta
    expect(con(["N1", 3, 2], ["N2", 3, 2], 2.8)).toContain("carga/fuera-de-pieza");
    // De un pilar en N0 al de N1, 7,32 m; sin inclinar, 6,71
    const [A, B] = [punto(["N0", 0, 0]), punto(["N1", 6, 0])];
    cuadra(barra(["N0", 0, 0], ["N1", 6, 0], { cargas: [{ q: [0, 0, -5], desde: 1, hasta: 7.2 }] }), aMano(A, B, 1, 7.2, [0, 0, -5]));
  });

  it("una barra que la losa inclinada deja sin longitud es un error", () => {
    const f = barra(["N1", 3, 2], ["N2", 3, 2]);
    // El plano llega a N2 en el centro de la losa, lejos de los pilares
    const losas = f.losas!.map((l) => (l.id === "F" ? { ...l, contorno: [[1, 1], [5, 1], [5, 3], [1, 3]] as unknown as Losa["contorno"], plano: [{ x: 1, y: 0, dz: 1.5 }, { x: 3, y: 0, dz: 3 }] as Losa["plano"] } : l));
    const apoyosLineales = [{ id: "a", planta: "N1", puntos: [[1, 1], [1, 3]] as [number, number][], coartados: [true, true, true, true, true, true] as [boolean, boolean, boolean, boolean, boolean, boolean] }];
    expect(codigos(compilar({ ...f, losas, apoyosLineales }, OP))).toContain("barra/longitud-nula");
  });

  it("el peso esperado de la revisión (A3) cuenta las barras por su longitud real", () => {
    for (const [, i, j] of [...VERTICALES, ...OBLICUAS]) {
      const f = barra(i, j);
      const Lr = norma(mas(punto(j), punto(i), -1));
      const esperado = pesoPropioEsperado(f, new Plantas(f), undefined, OP.tamanoMalla! / 2);
      const suma = esperado.reduce((t, x) => t + x.barras!, 0);
      expect(Math.abs(suma - gammaA * Lr)).toBeLessThan(1e-9 * gammaA * Lr);
      // Y por planta, lo mismo que el cálculo (la zona rígida del extremo bajo, a su planta)
      const calculado = pesoPropioCalculado(f, OP)!;
      for (const x of esperado) expect(Math.abs(x.esperado - (calculado.get(x.planta) ?? 0))).toBeLessThan(1e-6 * 500);
    }
  });
});

describe("una carga lineal que llega al borde de una losa inclinada", () => {
  // Un pórtico con viguetas horizontales hasta y = 5 y, desde ahí, un faldón al 30 % (de la prueba de uso «casa 1»)
  const PEND = 0.3;
  const modelo = (puntos: [number, number][]): ModeloFisico => {
    const viga = (id: string, a: [number, number], b: [number, number], seccion = "S30") => ({ id, planta: "N1", puntos: [a, b] as [[number, number], [number, number]], seccion });
    return {
      plantas: [{ id: "N1", altura: null }, { id: "Cim", altura: 3 }],
      materiales: [{ id: "HA-30", tipo: "hormigon", fck: 30 }],
      secciones: [
        { id: "S30", material: "HA-30", forma: "rectangular", b: 0.3, h: 0.3 },
        { id: "S12", material: "HA-30", forma: "rectangular", b: 0.12, h: 0.3 },
      ],
      pilares: ([[0, 0], [5, 0], [0, 5], [5, 5], [0, 10], [5, 10]] as const).map(([x, y], i) => ({ id: `P${i + 1}`, x, y, desde: "Cim", hasta: "N1", seccion: "S30" })),
      vigas: [viga("V1", [0, 0], [5, 0]), viga("V2", [0, 5], [5, 5]), viga("V3", [0, 10], [5, 10]), viga("V4", [0, 0], [0, 10]), viga("V5", [5, 0], [5, 10]), viga("V6", [1.05, 0], [1.05, 5], "S12"), viga("V7", [2.5, 0], [2.5, 5], "S12")],
      losas: [{ id: "L1", planta: "N1", contorno: [[0, 5], [5, 5], [5, 10], [0, 10]], espesor: 0.25, material: "HA-30", plano: [{ x: 0, y: 5 }, { x: 0, y: 10, dz: 5 * PEND }] }],
      casos: [{ id: "CM", nombre: "Cargas muertas" }],
      cargas: [{ tipo: "lineal", id: "q", caso: "CM", planta: "N1", puntos, q: [0, 0, -2] }],
    } as ModeloFisico;
  };
  const total = (puntos: [number, number][]) => {
    const r = valido(compilar(modelo(puntos), OP));
    return reaccion(r.modelo, resuelto(r)[0]!);
  };
  const real = Math.hypot(1, PEND);

  it.each([
    ["por una vigueta horizontal, hasta la viga del borde", [[1.05, 0], [1.05, 5]], 5],
    ["la misma, dibujada al revés", [[1.05, 5], [1.05, 0]], 5],
    ["sigue por el faldón", [[1.05, 0], [1.05, 8]], 5 + 3 * real],
    ["sigue por el faldón, con un quiebro en el borde", [[1.05, 0], [1.05, 5], [1.05, 8]], 5 + 3 * real],
    ["por la viga del borde, a través de la pendiente", [[0, 5], [5, 5]], 5],
    ["por la viga del lado, de la parte horizontal a la inclinada", [[0, 0], [0, 10]], 5 + 5 * real],
  ] as [string, [number, number][], number][])("%s: compila y pesa lo que mide", (_, puntos, metros) => {
    expect(Math.abs(total(puntos) / (2 * metros) - 1)).toBeLessThan(1e-9);
  });
});
