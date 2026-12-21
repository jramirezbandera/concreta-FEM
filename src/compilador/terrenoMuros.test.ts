/**
 * Fase ZT2 (`docs/fem3d/comprobaciones.md` §8.49): los muros sobre su zapata corrida
 * (`Muro.cimentacion`): la rigidez del terreno frente a las integrales exactas, la solución cerrada de un
 * muro largo con la zapata excéntrica, el equilibrio, las metamórficas y los errores.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { iniciarNucleo } from "../nucleo/index.ts";
import { calcular } from "../motor/calcular.ts";
import { compilar } from "./compilar.ts";
import { Consultas } from "./consultas.ts";
import type { CimentacionMuro, ModeloFisico, Muro, OpcionesCompilacion, Vec2 } from "./fisico.ts";
import { areaPieza, puntosTramo, rigidezRigida, rigidezTramo } from "./terrenoMuros.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const giro = (a: number) => (q: Vec2): Vec2 => [Math.cos(a) * q[0] - Math.sin(a) * q[1], Math.sin(a) * q[0] + Math.cos(a) * q[1]];

describe("la rigidez del terreno bajo un tramo", () => {
  // Una zapata a inglete por un extremo y con vuelos distintos, girada
  const g = giro(0.4);
  const pieza = ([[-0.4, 0.9], [5.7, 0.9], [4.6, -0.4], [-0.4, -0.4]] as Vec2[]).map(g);
  const nudos = [0, 0.7, 1.9, 3.1, 4.4, 5].map((s): Vec2 => g([s, 0]));
  const t = { A: g([0, 0]), B: g([5, 0]), nudos, piezas: [pieza] };
  const k = 20000;

  it("un asiento y un giro a través dan la fuerza y los momentos exactos; un giro a lo largo, a lo de repartirlo en los nudos", () => {
    const K = rigidezTramo(t, k);
    const O: Vec2 = [0.3, -1.1];
    const exacta = rigidezRigida([pieza], O, k);
    const u = g([1, 0]);
    const n = g([0, 1]);
    // El giro a lo largo del muro lo llevan los asientos de los nudos (la fila sumada: h²/6 en su inercia)
    for (const [m, tol] of [[[1, 0, 0], 1e-9], [[0, u[0], u[1]], 1e-9], [[0, n[0], n[1]], 0.03]] as [number[], number][]) {
      const F = [0, 0, 0];
      nudos.forEach((X, j) => {
        // El movimiento de sólido rígido de O en el nudo, y su fuerza reducida a O
        const [dx, dy] = [X[0] - O[0], X[1] - O[1]];
        const q = [m[0]! + m[1]! * dy - m[2]! * dx, m[1]!, m[2]!];
        const f = [0, 1, 2].map((r) => K[j]![3 * r]! * q[0]! + K[j]![3 * r + 1]! * q[1]! + K[j]![3 * r + 2]! * q[2]!);
        F[0]! += f[0]!;
        F[1]! += f[1]! + dy * f[0]!;
        F[2]! += f[2]! - dx * f[0]!;
      });
      const X = [0, 1, 2].map((r) => exacta[3 * r]! * m[0]! + exacta[3 * r + 1]! * m[1]! + exacta[3 * r + 2]! * m[2]!);
      for (let r = 0; r < 3; r++) expect(Math.abs(F[r]! - X[r]!) / Math.max(...X.map(Math.abs))).toBeLessThan(tol);
    }
    // El área, por el asiento de un sólido rígido
    expect(exacta[0]! / k).toBeCloseTo(areaPieza(pieza), 10);
  });

  it("no depende del sentido del tramo ni del orden de los nudos", () => {
    const K = rigidezTramo(t, k);
    const R = rigidezTramo({ A: t.B, B: t.A, nudos: [...nudos].reverse(), piezas: [[...pieza].reverse()] }, k).reverse();
    K.forEach((M, j) => M.forEach((v, i) => expect(Math.abs(v - R[j]![i]!)).toBeLessThan(1e-9 * k)));
  });

  it("articulada, no da momento a través y conserva la carga con la presión centrada en el muro", () => {
    const u = g([1, 0]);
    const K = rigidezTramo(t, k, true);
    for (const M of K) for (let c = 0; c < 3; c++) expect(Math.abs(u[0] * M[3 + c]! + u[1] * M[6 + c]!)).toBeLessThan(1e-9 * k);
    // La presión de cada punto con un asiento de 1 mm sale de puntosTramo: en la zapata, plana y de media K00·1/A
    const ps = puntosTramo(t, k, true);
    expect(ps.length).toBeGreaterThan(8);
    expect(K.reduce((s, M) => s + M[0]!, 0)).toBeLessThan(k * areaPieza(pieza));
  });
});

// ─── Un muro largo con la zapata excéntrica ─────────────────────────────────────────────────────

const E = 3e7;
const [L, H, T, B1, B2, BALASTO, Q] = [6, 3, 0.3, 0.1, 0.9, 30000, 200];

const rect = (x0: number, x1: number, y0: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

function muroLargo(o: { base?: Muro["base"]; sujeto?: boolean; cimentacion?: CimentacionMuro; horizontal?: number } = {}): ModeloFisico {
  return {
    plantas: [{ id: "P1", altura: null, diafragma: "ninguno" }, { id: "CIM", altura: H }],
    materiales: [{ id: "M", tipo: "general", E, G: E / 2, peso: 0 }],
    secciones: [],
    muros: [{ id: "M1", puntos: [[0, 0], [L, 0]], desde: "CIM", hasta: "P1", espesor: T, material: "M", ...(o.base ? { base: o.base } : {}), cimentacion: o.cimentacion ?? { balasto: BALASTO, piezas: [{ tramo: 1, poligono: rect(0, L, -B2, B1) }] } }],
    ...(o.sujeto ? { apoyosLineales: [{ id: "AL", planta: "P1", puntos: [[0, 0], [L, 0]], coartados: [false, true, false, false, false, false] }] } : {}),
    casos: [{ id: "N" }],
    cargas: [{ tipo: "lineal", id: "q", caso: "N", planta: "P1", puntos: [[0, 0], [L, 0]], q: [0, o.horizontal ?? 0, -Q] }],
  } as ModeloFisico;
}

function resolver(m: ModeloFisico, op: OpcionesCompilacion = {}) {
  const c = compilar(m, op);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  return { c, q: new Consultas(m, c, r.casos, op, r.modal) };
}

/** El mayor y el menor −uz·k de la zapata, y la fuerza y el momento por metro que recibe. */
function terreno(q: Consultas) {
  const t = q.terrenoMuro("M1");
  if (!t.valido) throw new Error("sin terreno");
  const x = t.valor;
  const p = [...x.uz].map((v) => -v * x.balasto);
  const f = x.tramos.map((y) => y.fuerzas);
  const suma = (a: number) => f.reduce((s, v) => s + v.filter((_, i) => i % 3 === a).reduce((r, z) => r + z, 0), 0);
  return { max: Math.max(...p), min: Math.min(...p), N: suma(0), M: suma(1), ML: suma(2) };
}

describe("un muro largo sobre una zapata corrida excéntrica", () => {
  // La derecha del muro (0,0)→(L,0) es −y: los momentos de área de la zapata, con y' = −y
  const B = B1 + B2;
  const S1 = (B2 * B2 - B1 * B1) / 2;
  const S2 = (B2 ** 3 + B1 ** 3) / 3;

  it("con la cabeza libre, la resultante del terreno va bajo el muro", () => {
    const { q } = resolver(muroLargo());
    const t = terreno(q);
    // k·[B, S1; S1, S2]·[w, θ] = [Q, 0]
    const det = BALASTO * (B * S2 - S1 * S1);
    const [w, th] = [(Q * S2) / det, (-Q * S1) / det];
    const p = [BALASTO * (w + th * B2), BALASTO * (w - th * B1)];
    expect(t.N).toBeCloseTo(Q * L, 5);
    expect(Math.abs(t.M)).toBeLessThan(1e-6 * Q * L);
    expect(t.max / Math.max(...p)).toBeCloseTo(1, 3);
    expect(t.min).toBeCloseTo(Math.min(...p), 0);
  });

  it("con la cabeza sujeta, el momento de la base es el de la viga apoyada arriba sobre el muelle del terreno", () => {
    const { q } = resolver(muroLargo({ sujeto: true }), { tamanoMalla: 0.4 });
    const t = terreno(q);
    // θ de la base = M·c, con c el de la viga de altura H articulada arriba (Timoshenko); del terreno, M = k·(S1·w + S2·θ)
    const D = (E * T ** 3) / 12;
    const c = H / (3 * D) + 1 / (((5 / 6) * E) / 2 * T * H);
    // w y θ (positivo hacia la derecha): k(B·w + S1·θ) = Q; k(S1·w + S2·θ) = M = −θ/c
    const a = [BALASTO * B, BALASTO * S1, BALASTO * S1, BALASTO * S2 + 1 / c];
    const det = a[0]! * a[3]! - a[1]! * a[2]!;
    const [w, th] = [(Q * a[3]!) / det, (-Q * a[2]!) / det];
    const M = -th / c;
    expect(t.N).toBeCloseTo(Q * L, 5);
    expect(t.M / (M * L)).toBeCloseTo(1, 2);
    expect(t.max / Math.max(BALASTO * (w + th * B2), BALASTO * (w - th * B1))).toBeCloseTo(1, 2);
    // El perfil de la base del muro da ese mismo momento
    const pb = q.perfilBaseMuro("M1");
    if (!pb.valido) throw new Error("perfil");
    const Mp = pb.valor[0]!.porMetro.reduce((s, v, j) => s + v[4]! * pb.valor[0]!.tributaria[j]!, 0);
    expect(Math.abs(Mp - t.M)).toBeLessThan(1e-6 * Q * L);
  });

  it("articulada, asienta sin momento en la base y la presión va centrada en el muro", () => {
    const { q } = resolver(muroLargo({ sujeto: true, base: "articulado" }));
    const t = terreno(q);
    const det = BALASTO * (B * S2 - S1 * S1);
    const [w, th] = [(Q * S2) / det, (-Q * S1) / det];
    expect(Math.abs(t.M)).toBeLessThan(1e-9 * Q * L);
    expect(t.max / Math.max(BALASTO * (w + th * B2), BALASTO * (w - th * B1))).toBeCloseTo(1, 3);
  });

  it("como sólido rígido (zapata común), la presión es la de N y M sobre el rectángulo", () => {
    const { q } = resolver(muroLargo({ cimentacion: { balasto: BALASTO, rigida: true, piezas: [{ tramo: 1, poligono: rect(-0.5, L + 0.5, -B2, B1) }] } }));
    const x = q.terrenoMuro("M1");
    if (!x.valido) throw new Error("");
    const p = [...x.valor.uz].map((v) => -v * BALASTO);
    const e = (B2 - B1) / 2;
    const m = (Q * L) / ((L + 1) * B);
    expect(Math.max(...p)).toBeCloseTo(m * (1 + (6 * e) / B), 6);
    expect(Math.min(...p)).toBeCloseTo(m * (1 - (6 * e) / B), 6);
    const r = q.reacciones("M1");
    if (!r.valido) throw new Error("");
    expect(r.valor.resultante[2]).toBeCloseTo(Q * L, 6);
  });
});

describe("metamórficas y equilibrio", () => {
  const medidas = (m: ModeloFisico, op: OpcionesCompilacion = {}) => {
    const { q } = resolver(m, op);
    const r = q.reacciones("M1");
    if (!r.valido) throw new Error("");
    return { ...terreno(q), Fz: r.valor.resultante[2]! };
  };
  const mover = (m: ModeloFisico, f: (q: Vec2) => Vec2): ModeloFisico => ({
    ...m,
    muros: m.muros!.map((w) => ({ ...w, puntos: w.puntos.map((p) => f(p)), cimentacion: { ...w.cimentacion!, piezas: w.cimentacion!.piezas.map((p) => ({ ...p, poligono: p.poligono.map((q) => f(q)) })) } })),
    cargas: m.cargas!.map((c) => ({ ...c, puntos: (c as unknown as { puntos: Vec2[] }).puntos.map((p) => f(p)) })) as unknown as ModeloFisico["cargas"],
  });
  const base = muroLargo();

  it("trasladar y girar no cambia nada", () => {
    const a = medidas(base);
    for (const f of [(q: Vec2): Vec2 => [q[0] + 31.7, q[1] - 12.3], giro(0.61)]) {
      const b = medidas(mover(base, f));
      for (const k of ["max", "min", "N", "Fz"] as const) expect(Math.abs(b[k] / a[k] - 1)).toBeLessThan(1e-7);
    }
  });

  it("al revés (del final al principio), lo mismo con la izquierda y la derecha cambiadas", () => {
    const a = medidas(base);
    const b = medidas({ ...base, muros: base.muros!.map((w) => ({ ...w, puntos: [...w.puntos].reverse() })) });
    expect(Math.abs(b.max / a.max - 1)).toBeLessThan(1e-7);
    expect(Math.abs(b.N / a.N - 1)).toBeLessThan(1e-9);
  });

  it("partida en piezas y en dos tramos, la misma presión", () => {
    const a = medidas(base);
    const dos: ModeloFisico = { ...base, muros: base.muros!.map((w) => ({ ...w, puntos: [[0, 0], [2.5, 0], [L, 0]], cimentacion: { balasto: BALASTO, piezas: [{ tramo: 1, poligono: rect(0, 2.5, -B2, B1) }, { tramo: 2, poligono: rect(2.5, L, -B2, 0) }, { tramo: 2, poligono: rect(2.5, L, 0, B1) }] } })) };
    const b = medidas(dos);
    expect(Math.abs(b.max / a.max - 1)).toBeLessThan(1e-3);
    expect(Math.abs(b.N / a.N - 1)).toBeLessThan(1e-9);
  });
});

describe("un pilar que nace en el muro", () => {
  it("se une a él por su huella y su carga llega a la zapata", () => {
    const m = muroLargo();
    const con: ModeloFisico = {
      ...m,
      materiales: [...m.materiales, { id: "HA", tipo: "hormigon", fck: 25 }],
      secciones: [{ id: "S", material: "HA", forma: "rectangular", b: 0.3, h: 0.3 }],
      pilares: [{ id: "PM", x: 4, y: 0, desde: "CIM", hasta: "P1", seccion: "S", base: "ninguno" }],
      cargas: [...m.cargas!, { tipo: "puntual", id: "p", caso: "N", planta: "P1", x: 4, y: 0, F: [0, 0, -500] }] as unknown as ModeloFisico["cargas"],
    };
    const { q } = resolver(con);
    const pe = q.pilaresEnBaseMuro("M1");
    if (!pe.valido) throw new Error("");
    expect(pe.valor).toHaveLength(1);
    const pb = q.perfilBaseMuro("M1");
    if (!pb.valido) throw new Error("");
    const N = pb.valor[0]!.porMetro.reduce((s, v, j) => s - v[0]! * pb.valor[0]!.tributaria[j]!, 0);
    const t = terreno(q);
    // Lo que da el muro y lo que da el pilar es lo que devuelve el terreno
    expect(Math.abs(N + pe.valor[0]!.porCaso[0]! - t.N) / t.N).toBeLessThan(1e-7);
    expect(q.reacciones("PM").valido).toBe(false);
  });
});

describe("lo que no vale", () => {
  const error = (cimentacion: unknown, extra: Partial<Muro> = {}) => {
    const m = muroLargo();
    const c = compilar({ ...m, muros: m.muros!.map((w) => ({ ...w, ...extra, cimentacion: cimentacion as CimentacionMuro })) });
    expect(c.valido).toBe(false);
    return c.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.mensaje).join(" ");
  };
  const piezas = [{ tramo: 1, poligono: rect(0, L, -B2, B1) }];

  it("da su error", () => {
    expect(error({ balasto: 0, piezas })).toMatch(/balasto/);
    expect(error({ balasto: 1, piezas: [] })).toMatch(/al menos una pieza/);
    expect(error({ balasto: 1, piezas: [{ tramo: 2, poligono: piezas[0]!.poligono }] })).toMatch(/sus tramos/);
    expect(error({ balasto: 1, piezas: [{ tramo: 1, poligono: [[0, 0], [2, 0], [1, 0.2], [0, 2]] }] })).toMatch(/convexa/);
    expect(error({ balasto: 1, piezas }, { base: "ninguno" })).toMatch(/ninguno/);
    expect(error({ balasto: 1, piezas, rigida: true }, { base: "articulado" })).toMatch(/articulada/);
  });

  it("con un diafragma rígido en su planta o en una losa de cimentación, también", () => {
    const m = muroLargo();
    const d = compilar({ ...m, plantas: [m.plantas[0]!, { id: "CIM", altura: H, diafragma: "rigido" }] });
    expect(d.diagnosticos.some((x) => x.codigo === "muro/cimentacion-diafragma")).toBe(true);
    const l = compilar({ ...m, losas: [{ id: "L", planta: "CIM", contorno: rect(-1, L + 1, -2, 2), espesor: 0.5, material: "M", pp: 0, cimentacion: { balasto: 1000 } }] });
    expect(l.diagnosticos.some((x) => x.codigo === "muro/apoyo-sobre-cimentacion")).toBe(true);
  });
});
