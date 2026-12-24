/**
 * VS6 (`docs/fem3d/viento-sismo.md` §15): los modos con la masa en los nudos.
 * - Con diafragmas y toda la masa en ellos, los de la condensación de VS2.
 * - Sin diafragma, frente al problema denso entero (la flexibilidad, con una carga unidad por
 *   componente con masa, y Jacobi), los modos y la respuesta espectral de cada variable.
 * - Los modos y los complementos juntos mueven toda la masa: Σ Γᵢ·fᵢ = M·r, y su respuesta estática es la
 *   de una aceleración uniforme calculada aparte.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { iniciarNucleo } from "../nucleo/index.ts";
import { casosValidos } from "../pruebas/comparar.ts";
import { carga, Constructor, seccionRectangular } from "../pruebas/constructor.ts";
import { girarModelo, matrizGiro } from "../pruebas/transformar.ts";
import { calcular } from "./calcular.ts";
import { casosModales, combinarModos, reglaModal, respuestaEspectral, respuestasModales, valorEspectral, type CasoEspectral, type RespuestaEspectral } from "./espectral.ts";
import { jacobi } from "./modal.ts";
import { MASA_OBJETIVO } from "./modalNudos.ts";
import type { CargaNodal, ModeloAnalitico, ResultadoModal } from "./modelo.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

function modalDe(m: ModeloAnalitico): ResultadoModal {
  const r = calcular(m);
  casosValidos(r);
  if (!r.valido || !r.modal) throw new Error("sin modal");
  return r.modal;
}
const rel = (a: number, b: number) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b));

const PILAR = seccionRectangular(0.3, 0.4);
const VIGA = seccionRectangular(0.25, 0.4);
const [A, B, H] = [6, 5, 3];

/** Pórtico espacial de `plantas` × 2 × 2 vanos sin forjado; con `diafragma`, uno por planta. El peso, en los nudos, distinto en cada uno. */
function portico(plantas: number, diafragma: boolean, excentrico = true): ModeloAnalitico {
  const m = new Constructor();
  const v = Array.from({ length: plantas + 1 }, (_, k) => [0, 1, 2].map((j) => [0, 1, 2].map((i) => m.nudo(i * A + (j === 1 && i === 2 ? 1 : 0), j * B, k * H))));
  const nodales: CargaNodal[] = [];
  const nivel: number[] = m.modelo().nudos.map(() => -1);
  for (const n of v[0]!.flat()) m.apoyo(n);
  for (let k = 1; k <= plantas; k++) {
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 3; i++) {
        const n = v[k]![j]![i]!;
        m.barra(v[k - 1]![j]![i]!, n, PILAR, [1, 0, 0]);
        if (i) m.barra(v[k]![j]![i - 1]!, n, VIGA, [0, 0, 1]);
        if (j) m.barra(v[k]![j - 1]![i]!, n, VIGA, [0, 0, 1]);
        nodales.push(carga(n, { fz: -(60 + (excentrico ? 25 * i + 10 * j + 5 * k : 0)) }));
        nivel[n] = k - 1;
      }
  }
  if (diafragma)
    for (let k = 1; k <= plantas; k++) {
      m.diafragma(m.nudo(A - 1, B + 0.5, k * H, `M${k}`), v[k]!.flat(), `D${k}`);
      nivel.push(k - 1);
    }
  m.caso("G", nodales);
  return {
    ...m.modelo(),
    modal: { masas: [{ caso: "G", fraccion: 1 }], nudos: { nivel, niveles: Array.from({ length: plantas }, (_, k) => ({ id: `N${k + 1}`, z: (k + 1) * H, ...(diafragma ? { diafragma: k } : {}) })) } },
  };
}

/** Todos los modos por el problema denso: C = √m·F·√m con una carga unidad por componente con masa. */
function denso(m: ModeloAnalitico, md: ResultadoModal) {
  const comp = [...md.nudosMasa!].flatMap((v) => [6 * v, 6 * v + 1]);
  const { modal: _m, ...sin } = m;
  void _m;
  const masa = new Map<number, number>();
  for (const c of m.casos[0]!.nodales!) masa.set(c.nudo, -c.f[2]! / md.g);
  const raiz = comp.map((p) => Math.sqrt(masa.get(Math.floor(p / 6))!));
  const casos = casosValidos(calcular({ ...sin, casos: comp.map((p, i) => ({ id: `u${i}`, nodales: [carga(Math.floor(p / 6), p % 6 === 0 ? { fx: 1 } : { fy: 1 })] })) }));
  const N = comp.length;
  const C = new Float64Array(N * N);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) C[N * i + j] = raiz[i]! * casos[j]!.u[comp[i]!]! * raiz[j]!;
  for (let i = 0; i < N; i++) for (let j = 0; j < i; j++) C[N * i + j] = C[N * j + i] = (C[N * i + j]! + C[N * j + i]!) / 2;
  const { valores, vectores } = jacobi(C, N);
  return Array.from({ length: N }, (_, k) => k)
    .filter((k) => valores[k]! > 1e-13 * Math.max(...valores))
    .sort((a, b) => valores[b]! - valores[a]!)
    .map((k) => {
      const y = comp.map((_, i) => vectores[N * i + k]!);
      const gamma = [0, 1].map((d) => y.reduce((s, v, i) => s + (comp[i]! % 6 === d ? raiz[i]! * v : 0), 0));
      // El modo como la respuesta estática a ω²·M·φ, en los esfuerzos de las barras
      const esf = new Float64Array(casos[0]!.esfuerzosBarras.length);
      y.forEach((v, i) => casos[i]!.esfuerzosBarras.forEach((e, q) => (esf[q]! += (raiz[i]! * v * e) / valores[k]!)));
      return { lambda: valores[k]!, periodo: 2 * Math.PI * Math.sqrt(valores[k]!), gamma, esf };
    });
}

/** Un espectro con rama ascendente, meseta y caída. */
const espectro = (T: number) => (T < 0.1 ? 1 + 5 * T : T < 0.4 ? 1.5 : 0.6 / T);
const caso = (md: ResultadoModal, r: RespuestaEspectral): CasoEspectral => ({ modos: Int32Array.from(respuestasModales(md), (_, i) => i), coeficientes: r.coeficientes, regla: r.regla, dominante: r.dominante, lineal: null, ductilidad: 1 });

describe("VS6: la masa en los nudos con diafragmas en todas las plantas", () => {
  it("los modos, las formas y los esfuerzos de la condensación de VS2", () => {
    const m = portico(3, true);
    const { nudos: _n, ...condensado } = m.modal!;
    void _n;
    const [a, b] = [modalDe(m), modalDe({ ...m, modal: condensado })];
    expect(b.modos.length).toBe(9);
    for (const d of [0, 1]) expect(a.modos.reduce((s, x) => s + x.masaEfectiva[d]!, 0) + a.residual![d]!).toBeCloseTo(1, 10);
    a.diafragmas.forEach((df, k) => {
      expect(rel(df.masa, b.diafragmas[k]!.masa)).toBeLessThan(1e-12);
      expect(rel(df.J, b.diafragmas[k]!.J)).toBeLessThan(1e-12);
      expect(df.maestro).toBe(b.diafragmas[k]!.maestro);
    });
    let comparados = 0;
    a.modos.forEach((x) => {
      const y = b.modos.find((q) => rel(q.periodo, x.periodo) < 1e-9);
      expect(y, `T = ${x.periodo}`).toBeDefined();
      comparados++;
      for (const campo of ["forma", "fuerzas", "u", "reacciones", "esfuerzosBarras"] as const) {
        const e = Math.max(...y![campo].map(Math.abs));
        x[campo].forEach((v, q) => expect(Math.abs(v - y![campo][q]!)).toBeLessThan(1e-6 * e));
      }
    });
    expect(comparados).toBeGreaterThanOrEqual(3);
  });
});

describe("VS6: sin diafragma, frente al problema denso con todos los modos", () => {
  const m = () => portico(3, false);

  it("los periodos, las participaciones y los esfuerzos de cada modo", () => {
    const md = modalDe(m());
    const todos = denso(m(), md);
    expect(todos.length).toBe(54);
    expect(md.modos.length).toBeLessThan(todos.length);
    for (const x of md.modos) {
      const y = todos.find((q) => rel(q.periodo, x.periodo) < 1e-9)!;
      expect(y, `T = ${x.periodo}`).toBeDefined();
      const s = Math.sign(x.participacion[0]! * y.gamma[0]! + x.participacion[1]! * y.gamma[1]!);
      const e = Math.max(...y.esf.map(Math.abs));
      x.esfuerzosBarras.forEach((v, q) => expect(Math.abs(v - s * y.esf[q]!)).toBeLessThan(1e-6 * e));
    }
    // no falta ninguno de los que mueven masa y son más largos que el menor de los dados
    const corte = Math.min(...md.modos.map((x) => x.periodo));
    const total = todos.reduce((t, y) => [t[0]! + y.gamma[0]! ** 2, t[1]! + y.gamma[1]! ** 2], [0, 0]);
    for (const y of todos.filter((q) => q.periodo > corte * (1 + 1e-9) && Math.max(q.gamma[0]! ** 2 / total[0]!, q.gamma[1]! ** 2 / total[1]!) > 1.01e-3)) expect(md.modos.some((x) => rel(x.periodo, y.periodo) < 1e-8)).toBe(true);
  });

  it("con todos los periodos por encima de uno mínimo, cada esfuerzo combinado es el de todos los modos, sin quedar corto", () => {
    const base = m();
    const md = modalDe({ ...base, modal: { ...base.modal!, nudos: { ...base.modal!.nudos!, periodoMinimo: 0.1 } } });
    const todos = denso(base, md);
    for (const eje of [0, 1] as const) {
      const r = respuestaEspectral(md, { direccion: eje === 0 ? [1, 0] : [0, 1], aceleracion: espectro, aceleracionMaxima: 1.5, regla: { tipo: "cqc", zeta: 0.05 } });
      const c = caso(md, r);
      const { resultados } = casosModales(md);
      const x = new Float64Array(resultados.length);
      const regla = reglaModal(todos.map((q) => q.periodo), { tipo: "cqc", zeta: 0.05 });
      const nb = resultados[0]!.esfuerzosBarras.length;
      const exacto = Array.from({ length: nb }, (_, q) => combinarModos(todos.map((t) => t.gamma[eje]! * espectro(t.periodo) * t.lambda * t.esf[q]!), regla));
      for (let clase = 0; clase < 6; clase++) {
        const indices = Array.from({ length: nb }, (_, q) => q).filter((q) => q % 6 === clase);
        const e = Math.max(...indices.map((q) => exacto[q]!));
        for (const q of indices) {
          const v = Math.abs(valorEspectral(c, resultados.map((k) => k.esfuerzosBarras[q]!), x));
          expect((v - exacto[q]!) / e, `eje ${eje}, componente ${q}`).toBeGreaterThan(-0.005);
          expect((v - exacto[q]!) / e, `eje ${eje}, componente ${q}`).toBeLessThan(0.03);
        }
      }
    }
  });

  it("los modos y lo que los completa mueven toda la masa: su suma es la respuesta a una aceleración uniforme", () => {
    const base = m();
    const md = modalDe(base);
    const { modal: _m, ...sin } = base;
    void _m;
    for (const d of [0, 1] as const) {
      const [real] = casosValidos(calcular({ ...sin, casos: [{ id: "a", nodales: base.casos[0]!.nodales!.map((c) => carga(c.nudo, d === 0 ? { fx: -c.f[2]! / md.g } : { fy: -c.f[2]! / md.g })) }] }));
      const suma = new Float64Array(real!.esfuerzosBarras.length);
      for (const x of respuestasModales(md)) x.esfuerzosBarras.forEach((v, q) => (suma[q]! += (x.participacion[d] / x.omega2) * v));
      const e = Math.max(...real!.esfuerzosBarras.map(Math.abs));
      suma.forEach((v, q) => expect(Math.abs(v - real!.esfuerzosBarras[q]!)).toBeLessThan(1e-9 * e));
      expect(respuestasModales(md).reduce((s, x) => s + x.masaEfectiva[d]!, 0)).toBeCloseTo(1, 10);
      expect(1 - md.residual![d]!).toBeGreaterThanOrEqual(MASA_OBJETIVO);
    }
  });

  it("las fuerzas y los cortantes por nivel son los de las reacciones de cada modo", () => {
    const md = modalDe(m());
    const r = respuestaEspectral(md, { direccion: [1, 0], aceleracion: espectro });
    expect(r.niveles.map((n) => n.z)).toEqual([9, 6, 3]);
    respuestasModales(md).forEach((x, i) => {
      let R = 0;
      for (let v = 0; v < x.reacciones.length; v += 6) R += x.reacciones[v]!;
      expect(Math.abs(r.basalModos[i]! + r.coeficientes[i]! * R)).toBeLessThan(1e-8 * r.basal);
    });
  });

  it("girado en planta, los mismos periodos y masas", () => {
    // Las direcciones giran con el modelo: a 90°, la X de uno es la Y del otro
    const [a, b] = [modalDe(m()), modalDe(girarModelo(m(), matrizGiro([0, 0, 1], Math.PI / 2), [0, 0, 0]))];
    expect(b.modos.length).toBe(a.modos.length);
    a.modos.forEach((x, i) => {
      expect(rel(x.periodo, b.modos[i]!.periodo)).toBeLessThan(1e-9);
      expect(Math.abs(x.masaEfectiva[0] - b.modos[i]!.masaEfectiva[1])).toBeLessThan(1e-8);
    });
  });
});

describe("VS6: el par de la excentricidad accidental", () => {
  it.each([true, false])("con diafragma: %s, la respuesta es la de los pares calculados aparte", (diafragma) => {
    const base = portico(2, diafragma);
    const md = modalDe(base);
    const e = [0.6, 0.5];
    const r = respuestaEspectral(md, { direccion: [0, 1], aceleracion: espectro, excentricidades: e });
    expect(r.residuoTorsor).toBe(0);
    r.pares!.forEach((p, k) => expect(p).toBeCloseTo(r.fuerzas[k]! * e[k]!, 9));
    // Aparte: el par en el maestro, o repartido como m·(ẑ × r)·M/J
    const nodales: CargaNodal[] = [];
    md.diafragmas.forEach((nv, k) => {
      if (diafragma) nodales.push(carga(nv.maestro, { mz: r.pares![k]! }));
      else
        for (const c of base.casos[0]!.nodales!) {
          const n = base.nudos[c.nudo]!;
          if (Math.abs(n.z - nv.z) > 1e-9) continue;
          const w = (r.pares![k]! * -c.f[2]!) / md.g / nv.J;
          nodales.push(carga(c.nudo, { fx: -w * (n.y - nv.cm[1]), fy: w * (n.x - nv.cm[0]) }));
        }
    });
    const { modal: _m, ...sin } = base;
    void _m;
    const [real] = casosValidos(calcular({ ...sin, casos: [{ id: "T", nodales }] }));
    const { resultados } = casosModales(md);
    const escala = Math.max(...real!.esfuerzosBarras.map(Math.abs));
    real!.esfuerzosBarras.forEach((v, q) => expect(Math.abs(resultados.reduce((s, c, i) => s + r.torsor![i]! * c.esfuerzosBarras[q]!, 0) - v)).toBeLessThan(1e-9 * escala));
  });
});

describe("VS6: entradas", () => {
  const codigos = (m: ModeloAnalitico) => {
    const r = calcular(m);
    expect(r.valido).toBe(false);
    return r.diagnosticos.map((d) => d.codigo);
  };
  it("sin masa, con masa hacia arriba o con unos niveles que no casan, error", () => {
    const m = portico(1, false);
    expect(codigos({ ...m, modal: { ...m.modal!, masas: [] } })).toContain("modal/sin-masa");
    expect(codigos({ ...m, casos: [{ id: "G", nodales: m.casos[0]!.nodales!.map((c, i) => (i === 3 ? carga(c.nudo, { fz: 50 }) : c)) }] })).toContain("modal/masa-no-positiva");
    expect(codigos({ ...m, modal: { ...m.modal!, nudos: { ...m.modal!.nudos!, nivel: [0] } } })).toContain("modal/definicion-no-valida");
  });
  it("la masa de los apoyos va al terreno, y la de un nudo sin nivel, al más cercano", () => {
    const m = portico(2, false);
    const nivel = Array.from(m.modal!.nudos!.nivel);
    const uno = nivel.findIndex((k) => k === 1);
    nivel[uno] = -1;
    const conBase = { ...m, casos: [{ id: "G", nodales: [...m.casos[0]!.nodales!, carga(0, { fz: -98.0665 })] }], modal: { ...m.modal!, nudos: { ...m.modal!.nudos!, nivel } } };
    const [a, b] = [modalDe(m), modalDe(conBase)];
    expect(b.masas.terreno).toBeCloseTo(10, 10);
    expect(rel(a.diafragmas[1]!.masa, b.diafragmas[1]!.masa)).toBeLessThan(1e-12);
  });
});
