/**
 * Las franjas de armado de las losas inclinadas (fase LI, tramo LI3: `docs/fem3d/losas-inclinadas.md` §10):
 * - a lo largo de la pendiente: el faldón en flexión cilíndrica sobre tres apoyos, con el momento, el
 *   cortante y el axil de las estaciones de apoyo por estática (exactos) y los de paso frente a la viga
 *   inclinada;
 * - a través de la pendiente: el faldón que salva la luz en horizontal, con el ancho real de las franjas
 *   y el axil de la flexión en su plano;
 * - una cubierta a dos aguas sobre pilares: las caras, girada 90° lo mismo, y la horizontal sin axiles;
 * - una rampa: las estaciones de sus dos costuras;
 * - LI-d: el eje 1 que no va según la pendiente ni según la horizontal, error.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { calcular } from "../motor/calcular.ts";
import { Diagnosticos } from "../motor/diagnosticos.ts";
import type { ResultadoCaso } from "../motor/modelo.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { casosValidos } from "../pruebas/comparar.ts";
import { cubierta, L } from "../pruebas/cubiertas.ts";
import { valido } from "../pruebas/metamorficasFisicas.ts";
import { GAMMA, H, rampa, T_LOSA, X0, X1, Y0, Y1 } from "../pruebas/rampas.ts";
import { compilar, type ResultadoCompilacion } from "./compilar.ts";
import { EsfuerzosFranjas } from "./esfuerzosFranjas.ts";
import { resolverOpciones, type ModeloFisico, type OpcionesCompilacion } from "./fisico.ts";
import { validar } from "./validar.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

type Valido = Extract<ResultadoCompilacion, { valido: true }>;

function resolver(f: ModeloFisico, op: OpcionesCompilacion): { r: Valido; casos: ResultadoCaso[]; ef: EsfuerzosFranjas } {
  const r = valido(compilar(f, op));
  const casos = casosValidos(calcular(r.modelo));
  const diag = new Diagnosticos();
  const ctx = validar(f, resolverOpciones(op), diag)!;
  return { r, casos, ef: new EsfuerzosFranjas(ctx, r, casos) };
}

const [t, GAMMA_M, q] = [0.25, 20, 5];
const material = { id: "M", tipo: "general" as const, E: 3e7, G: 1.5e7, peso: GAMMA_M };
const casosF: ModeloFisico["casos"] = [{ id: "G", pesoPropio: true }, { id: "S", accion: { tipo: "S", psi: "nieve-hasta-1000" } }, { id: "CM" }];

describe("LI3: franjas a lo largo de la pendiente, el faldón sobre tres apoyos", () => {
  // La losa de 6 × 2 m del oráculo de LI1 (40 % según x, ν = 0), con un apoyo más a media luz que sólo
  // sujeta uz. Las reacciones son verticales: con la del apoyo bajo, R, la sección a x de él lleva la
  // resultante vertical V = R − w·b·x y el momento R·x − w·b·x²/2, exactos por estática
  const p = 0.4;
  const [a, b] = [6, 2];
  const f: ModeloFisico = {
    plantas: [{ id: "N1", altura: null, diafragma: "ninguno" }, { id: "N0", altura: 3 }],
    materiales: [material],
    secciones: [],
    pilares: [],
    losas: [{ id: "F", planta: "N1", material: "M", espesor: t, contorno: [[0, 0], [a, 0], [a, b], [0, b]], plano: [{ x: 0, y: 1 }, { x: a, y: 1, dz: p * a }] }],
    apoyosLineales: [
      { id: "bajo", planta: "N1", puntos: [[0, 0], [0, b]], coartados: [true, true, true, false, false, false] },
      { id: "medio", planta: "N1", puntos: [[a / 2, 0], [a / 2, b]], coartados: [false, false, true, false, false, false] },
      { id: "alto", planta: "N1", puntos: [[a, 0], [a, b]], coartados: [false, false, true, false, false, false] },
    ],
    casos: casosF,
    cargas: [
      { tipo: "superficie", id: "nieve", caso: "S", planta: "N1", losa: "F", q: [0, 0, -q] },
      { tipo: "superficie", id: "solado", caso: "CM", planta: "N1", losa: "F", q: [0, 0, -q] },
    ],
  };
  const cos = 1 / Math.hypot(1, p);
  const sen = p * cos;
  // Carga por m² de planta de cada caso
  const w = [(GAMMA_M * t) / cos, q, q / cos];

  it("las franjas, en planta, con su escala; las transversales, con el ancho real", () => {
    const { ef } = resolver(f, { tamanoMalla: 0.25 });
    const fr = ef.franjas("F");
    expect(fr.filter((x) => x.direccion === 1).length).toBe(2);
    expect(fr.filter((x) => x.direccion === 2).length).toBe(6);
    for (const x of fr) {
      expect(x.escala!.d).toBeCloseTo(x.direccion === 1 ? 1 / cos : 1, 12);
      expect(x.escala!.n).toBeCloseTo(x.direccion === 1 ? 1 : 1 / cos, 12);
    }
    const e2 = ef.estaciones("F:Y3")!.estaciones.filter((e) => e.valido);
    expect(e2.length).toBeGreaterThan(4);
    for (const e of e2) expect(e.anchoEnLosa).toBeCloseTo(1 / cos, 6);
  });

  it("en el apoyo intermedio, el momento, el cortante y el axil de la sección, por estática (1e-8)", () => {
    const { r, casos, ef } = resolver(f, { tamanoMalla: 0.25 });
    const est = ["F:X1", "F:X2"].map((id) => ef.estaciones(id)!);
    for (const lado of [-1, 1] as const) {
      const es = est.map((x) => x.estaciones.find((e) => e.tipo === "apoyo" && Math.abs(e.s - a / 2) < 1e-9 && e.lado === lado)!);
      for (const e of es) {
        expect(e.valido).toBe(true);
        expect(e.metodo).toBe("fuerzas-nodales");
      }
      casos.forEach((c, k) => {
        const reac = (x: number) => (r.modelo.apoyos ?? []).filter((ap) => Math.abs(r.modelo.nudos[ap.nudo]!.x - x) < 1e-9).reduce((s, ap) => s + c.reacciones[6 * ap.nudo + 2]!, 0);
        // El cuerpo libre del lado tomado: el de x < 3 (lado −1) o el de x > 3 (lado +1)
        const [R, brazo] = lado === -1 ? [reac(0), a / 2] : [reac(a), a / 2];
        const W = w[k]! * b * (a / 2);
        const M = R * brazo - (W * brazo) / 2;
        // La resultante vertical que el otro lado da al tomado: −(R − W); en los ejes de la sección
        // (x, hacia el otro lado, sube con lado −1 y baja con +1; z, la normal), N = Fz·x_z y V = Fz·cos θ
        const Fz = -(R - W);
        const [N, V] = [Fz * (lado === -1 ? sen : -sen), Fz * cos];
        const suma = (de: (e: (typeof es)[number]) => number) => es.reduce((s, e) => s + de(e) * e.anchoEnLosa, 0);
        const esc = Math.abs(w[k]! * b * a);
        expect(Math.abs(suma((e) => e.medios[3 * k]!) - M)).toBeLessThan(1e-8 * esc * a);
        expect(Math.abs(suma((e) => e.axiles![k]!) - N)).toBeLessThan(1e-8 * esc);
        expect(Math.abs(suma((e) => e.cortantes[k]!) - V)).toBeLessThan(1e-8 * esc);
        // y las dos franjas, casi lo mismo (flexión cilíndrica)
        expect(Math.abs(es[0]!.medios[3 * k]! - es[1]!.medios[3 * k]!)).toBeLessThan(0.02 * Math.abs(M));
      });
    }
  });

  it("las estaciones de paso, el momento y el axil de la viga inclinada (≤ 1,5 % del máximo)", () => {
    const { r, casos, ef } = resolver(f, { tamanoMalla: 0.25 });
    const es = ["F:X1", "F:X2"].map((id) => ef.estaciones(id)!.estaciones.filter((e) => e.tipo === "paso" && e.valido));
    expect(es[0]!.length).toBeGreaterThan(15);
    casos.forEach((c, k) => {
      const R = (r.modelo.apoyos ?? []).filter((ap) => r.modelo.nudos[ap.nudo]!.x < 1e-9).reduce((s, ap) => s + c.reacciones[6 * ap.nudo + 2]!, 0) / b;
      const Rm = (r.modelo.apoyos ?? []).filter((ap) => Math.abs(r.modelo.nudos[ap.nudo]!.x - a / 2) < 1e-9).reduce((s, ap) => s + c.reacciones[6 * ap.nudo + 2]!, 0) / b;
      const [Mmax, Nmax] = [(w[k]! * a * a) / 32, w[k]! * (a / 2) * sen];
      for (const i of [0, 1])
        for (const e of es[i]!) {
          const x = e.s;
          const V = R - w[k]! * x + (x > a / 2 ? Rm : 0);
          const M = R * x - (w[k]! * x * x) / 2 + (x > a / 2 ? Rm * (x - a / 2) : 0);
          expect(Math.abs(e.medios[3 * k]! - M)).toBeLessThan(0.015 * Mmax);
          // lejos de los apoyos, donde el axil de cada lámina se separa de la media
          if (x > 0.5 && x < a - 0.5 && Math.abs(x - a / 2) > 0.5) expect(Math.abs(e.axiles![k]! - -V * sen)).toBeLessThan(0.03 * Nmax);
        }
    });
  });

  it("el axil de las combinaciones: máximo y mínimo con su combinación", () => {
    const { ef } = resolver(f, { tamanoMalla: 0.25 });
    const env = ef.envolventeAxil("F:X1", [[1, 0, 0], [1.35, 1.5, 1.35]])!;
    const es = ef.estaciones("F:X1")!.estaciones;
    env.forEach((x, i) => {
      const e = es[i]!;
      if (!e.valido) return;
      const [n0, n1] = [e.axiles![0]!, 1.35 * e.axiles![0]! + 1.5 * e.axiles![1]! + 1.35 * e.axiles![2]!];
      expect(x.max).toBeCloseTo(Math.max(n0, n1), 9);
      expect(x.min).toBeCloseTo(Math.min(n0, n1), 9);
      expect(x.combMax).toBe(n0 >= n1 ? 0 : 1);
    });
  });
});

describe("LI3: franjas a través de la pendiente, el faldón que salva la luz en horizontal", () => {
  // Una losa de 2 m (en planta, según x, con el 50 %) × 8 m, apoyada en sus dos lados inclinados (y = 0
  // e y = 8): salva la luz en horizontal. Es una viga de sección inclinada con carga vertical y apoyos
  // verticales: la componente normal a la losa, p·cos θ, la flecta (mx = p·cos θ·y·(b − y)/2 por metro
  // real de ancho) y la de su plano, p·sen θ, la flecta en su plano, con un axil lineal en el ancho
  const p = 0.5;
  const [a, b] = [2, 8];
  const f: ModeloFisico = {
    plantas: [{ id: "N1", altura: null, diafragma: "ninguno" }, { id: "N0", altura: 3 }],
    materiales: [material],
    secciones: [],
    pilares: [],
    losas: [{ id: "F", planta: "N1", material: "M", espesor: t, contorno: [[0, 0], [a, 0], [a, b], [0, b]], plano: [{ x: 0, y: 1 }, { x: a, y: 1, dz: p * a }] }],
    apoyosLineales: [
      { id: "uno", planta: "N1", puntos: [[0, 0], [a, 0]], coartados: [true, true, true, false, false, false] },
      { id: "otro", planta: "N1", puntos: [[0, b], [a, b]], coartados: [false, false, true, false, false, false] },
    ],
    casos: casosF,
    cargas: [
      { tipo: "superficie", id: "nieve", caso: "S", planta: "N1", losa: "F", q: [0, 0, -q] },
      { tipo: "superficie", id: "solado", caso: "CM", planta: "N1", losa: "F", q: [0, 0, -q] },
    ],
  };
  const cos = 1 / Math.hypot(1, p);
  const sen = p * cos;
  // Carga vertical por m² real de cada caso
  const pr = [GAMMA_M * t, q * cos, q];
  const ar = a / cos;

  it("el momento por metro real de ancho, el de la componente normal (≤ 2 %), y el axil medio, nulo", () => {
    const { casos, ef } = resolver(f, { tamanoMalla: 0.25 });
    const fr = ef.franjas("F").filter((x) => x.direccion === 2);
    expect(fr.length).toBe(2);
    const es = fr.map((x) => ef.estaciones(x.id)!.estaciones.filter((e) => e.valido && e.s > 1 && e.s < b - 1));
    expect(es[0]!.length).toBeGreaterThan(15);
    casos.forEach((_, k) => {
      const Mmax = (pr[k]! * cos * b * b) / 8;
      // El axil de la flexión en el plano de la losa: σ·t = M_p·ζ·12/ar³, con ζ desde el centro del ancho
      const Mp = (y: number) => (pr[k]! * sen * ar * y * (b - y)) / 2;
      es[0]!.forEach((e, j) => {
        const o = es[1]![j]!;
        expect(o.s).toBe(e.s);
        const M = (pr[k]! * cos * e.s * (b - e.s)) / 2;
        // La media de las dos franjas (cada una lleva algo más o algo menos, por la flexión en su plano con ν = 0)
        expect(Math.abs((e.medios[3 * k]! + o.medios[3 * k]!) / 2 - M)).toBeLessThan(0.02 * Mmax);
        expect(e.anchoEnLosa).toBeCloseTo(ar / 2, 6);
        // El axil: medio nulo, y en cada mitad del ancho, ∓ el de la viga (la de abajo, x menores, traccionada)
        const n = (Mp(e.s) * 12 * (ar / 4)) / ar ** 3;
        expect(Math.abs(e.axiles![k]! + o.axiles![k]!)).toBeLessThan(0.02 * n);
        expect(Math.abs(e.axiles![k]! - n)).toBeLessThan(0.08 * n);
      });
    });
  });

  it("LI5: el rasante de membrana, el cortante de la flexión en su plano (≤ 3 %), y los pares M–N por combinación", () => {
    const { casos, ef } = resolver(f, { tamanoMalla: 0.25 });
    const fr = ef.franjas("F").filter((x) => x.direccion === 2);
    const es = fr.map((x) => ef.estaciones(x.id)!.estaciones.filter((e) => e.valido && e.s > 1 && e.s < b - 1));
    casos.forEach((_, k) => {
      // La componente de la carga en el plano de la losa, p·sen θ por m² real, baja a los apoyos como un
      // cortante en su plano: V = p·sen θ·ar·(b/2 − y). Por metro de ancho, V/ar (el mismo en las dos
      // mitades: la ley parabólica es simétrica)
      const max = (pr[k]! * sen * b) / 2;
      for (const ee of es)
        for (const e of ee) {
          const v = pr[k]! * sen * (b / 2 - e.s);
          expect(Math.abs(Math.abs(e.rasantes![k]!) - Math.abs(v))).toBeLessThan(0.03 * max);
        }
    });
    // Combinación a combinación: Wood–Armer con los medios y n + |nxy|, a mano
    const combos = [[1, 0, 0], [1.35, 1.5, 1.35], [1, 0, -0.2]];
    const d = ef.porCombinacion(fr[0]!.id, combos)!;
    const todas = ef.estaciones(fr[0]!.id)!.estaciones;
    expect(d.length).toBe(todas.length);
    todas.forEach((e, i) => {
      if (!e.valido) return expect(d[i]!.valido).toBe(false);
      combos.forEach((c, j) => {
        const suma = (v: Float64Array, n: number, a: number) => c.reduce((x, fk, k) => x + fk * v[n * k + a]!, 0);
        const [mx, my, mxy] = [suma(e.medios, 3, 0), suma(e.medios, 3, 1), suma(e.medios, 3, 2)];
        const n = suma(e.axiles!, 1, 0);
        expect(d[i]!.n[j]).toBeCloseTo(n, 9);
        expect(d[i]!.nMin[j]).toBeCloseTo(n, 9);
        expect(d[i]!.traccion[j]).toBeCloseTo(n + Math.abs(suma(e.rasantes!, 1, 0)), 9);
        // Wood–Armer de la armadura de la franja (m*x): con |mxy| ≤ |my| del signo contrario, mx ± |mxy|
        expect(d[i]!.inferior[j]!).toBeGreaterThanOrEqual(Math.max(0, mx) - 1e-9);
        expect(d[i]!.superior[j]!).toBeGreaterThanOrEqual(Math.max(0, -mx) - 1e-9);
        expect(d[i]!.inferior[j]! + d[i]!.superior[j]!).toBeLessThanOrEqual(Math.abs(mx) + 2 * Math.abs(mxy) + (mxy * mxy) / Math.max(Math.abs(my), 1e-12) + 1e-9);
      });
    });
    // La horizontal no tiene pares
    expect(resolver(cubierta({}), { tamanoMalla: 0.75 }).ef.porCombinacion("A:X7", combos)).toBeNull();
  });
});

describe("LI3: una cubierta a dos aguas sobre pilares", () => {
  const OP: OpcionesCompilacion = { tamanoMalla: 0.75 };

  it("la horizontal no tiene axiles ni escala; la inclinada, caras con su metro y el axil del empuje", () => {
    const h = resolver(cubierta({}), OP);
    for (const x of h.ef.franjas("A")) expect(x.escala).toBeUndefined();
    expect(h.ef.estaciones("A:X7")!.estaciones.every((e) => e.axiles === undefined)).toBe(true);

    const { ef } = resolver(cubierta({ p: 0.3 }), OP);
    const fr = ef.franjas("A");
    expect(fr.length).toBeGreaterThan(10);
    let caras = 0;
    for (const x of fr) {
      const r = ef.estaciones(x.id)!;
      expect(r.diagnosticos.filter((d) => d.severidad === "error")).toEqual([]);
      for (const e of r.estaciones) {
        if (!e.valido) continue;
        expect(e.axiles!.every(Number.isFinite)).toBe(true);
        if (e.tipo === "cara") caras++;
      }
    }
    expect(caras).toBeGreaterThan(10);
    // La franja del pilar central de la línea de cumbrera (P5), a lo largo de la pendiente: el momento
    // de su cara es negativo y mayor que el de vano, y lleva axil
    const centro = fr.find((x) => x.direccion === 1 && x.t0 < L && x.t1 > L)!;
    const es = ef.estaciones(centro.id)!.estaciones.filter((e) => e.valido);
    const cara = es.filter((e) => e.tipo === "cara" && e.piezas.includes("P5"));
    expect(cara.length).toBe(1);
    expect(cara[0]!.medios[0]!).toBeLessThan(0);
    expect(Math.abs(cara[0]!.medios[0]!)).toBeGreaterThan(Math.max(...es.filter((e) => e.tipo === "paso").map((e) => e.medios[0]!)));
    const medio = es.filter((e) => e.tipo === "paso" && e.s > 2 && e.s < 4);
    expect(medio.length).toBeGreaterThan(3);
    for (const e of medio) expect(Math.abs(e.axiles![0]!)).toBeGreaterThan(0.1);
  });

  it("girada 90° y trasladada, las mismas estaciones (1e-6)", () => {
    const a = resolver(cubierta({ p: 0.3 }), OP);
    const b = resolver(cubierta({ p: 0.3, giro: 90, mover: [20, -7] }), OP);
    const fa = a.ef.franjas("A").filter((x) => x.direccion === 1);
    const fb = b.ef.franjas("A").filter((x) => x.direccion === 1);
    expect(fb.length).toBe(fa.length);
    let n = 0;
    fa.forEach((x, i) => {
      const [ea, eb] = [a.ef.estaciones(x.id)!.estaciones, b.ef.estaciones(fb[i]!.id)!.estaciones];
      expect(eb.length).toBe(ea.length);
      ea.forEach((e, j) => {
        const o = eb[j]!;
        expect(o.valido).toBe(e.valido);
        if (!e.valido) return;
        n++;
        const esc = Math.max(1, Math.abs(e.medios[0]!));
        for (let c = 0; c < 3; c++) expect(Math.abs(o.medios[c]! - e.medios[c]!)).toBeLessThan(1e-6 * esc);
        expect(Math.abs(o.axiles![0]! - e.axiles![0]!)).toBeLessThan(1e-6 * Math.max(1, Math.abs(e.axiles![0]!)));
      });
    });
    expect(n).toBeGreaterThan(100);
  });
});

describe("LI3: una rampa", () => {
  it("sus franjas, con una estación en cada costura, del lado de la rampa; entre las dos sujetan su peso (1e-8)", () => {
    const { ef } = resolver(rampa({}), { tamanoMalla: 0.5 });
    const fr = ef.franjas("R").filter((x) => x.direccion === 1);
    expect(fr.length).toBe(4);
    // La rampa, de 6 × 4 m en planta y al 50 %: sin pilares, su peso (caso 0) y su sobrecarga (caso 1, en
    // proyección) pasan a las dos plantas por sus costuras. La resultante vertical de cada sección, con
    // x hacia fuera de la rampa: Fz = N·x_z + V·cos θ
    const [cos, sen] = [1 / Math.hypot(1, H / (X1 - X0)), H / (X1 - X0) / Math.hypot(1, H / (X1 - X0))];
    const W = [(GAMMA * T_LOSA * (X1 - X0) * (Y1 - Y0)) / cos, 4 * (X1 - X0) * (Y1 - Y0)];
    const Fz = [0, 0];
    for (const x of fr) {
      const es = ef.estaciones(x.id)!.estaciones;
      const [abajo, arriba] = [es.find((e) => e.tipo === "apoyo" && Math.abs(e.s - X0) < 1e-9)!, es.find((e) => e.tipo === "apoyo" && Math.abs(e.s - X1) < 1e-9)!];
      expect(abajo.valido && arriba.valido).toBe(true);
      expect([abajo.lado, arriba.lado]).toEqual([1, -1]);
      expect([abajo.piezas, arriba.piezas]).toEqual([["P0"], ["P1"]]);
      for (const k of [0, 1]) {
        // abajo, x baja (lado +1); arriba, x sube
        Fz[k]! += abajo.anchoEnLosa * (-abajo.axiles![k]! * sen + abajo.cortantes[k]! * cos);
        Fz[k]! += arriba.anchoEnLosa * (arriba.axiles![k]! * sen + arriba.cortantes[k]! * cos);
      }
      for (const e of es) if (e.valido) expect(e.axiles!.every(Number.isFinite)).toBe(true);
    }
    for (const k of [0, 1]) expect(Math.abs(Math.abs(Fz[k]!) - W[k]!)).toBeLessThan(1e-8 * W[k]!);
  });
});

describe("LI3: el eje 1 de una losa inclinada (LI-d)", () => {
  it("ni según la pendiente ni según la horizontal: error", () => {
    const f = cubierta({ p: 0.3 });
    const r = compilar({ ...f, losas: f.losas!.map((l) => ({ ...l, eje1: 30 })) }, { tamanoMalla: 0.75 });
    expect(r.valido).toBe(false);
    expect(r.diagnosticos.some((d) => d.codigo === "losa/eje1-inclinada")).toBe(true);
    // a 90°, vale
    expect(compilar({ ...f, losas: f.losas!.map((l) => ({ ...l, eje1: 90 })) }, { tamanoMalla: 0.75 }).valido).toBe(true);
  });
});
