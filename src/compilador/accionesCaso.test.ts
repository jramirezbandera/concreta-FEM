/**
 * Auditoría 5, fase R0 (`docs/fem3d/auditoria-5.md`): las acciones de los casos en el modelo físico. F01 y
 * F02 (el aviso antes de calcular), F10 (el sentido de una inclinación escrita) y F12 (las familias).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { compilar } from "./compilar.ts";
import { Consultas } from "./consultas.ts";
import type { CasoFisico, ModeloFisico } from "./fisico.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const G: CasoFisico = { id: "G", accion: { tipo: "G" } };
/** Un pilar de 3 m sin peso, con 1 000 kN de G en la cabeza y lo que se le añada. */
const pilar = (casos: CasoFisico[], cargas: ModeloFisico["cargas"] = [], acciones: ModeloFisico["acciones"] = { imperfeccion: { aplicar: false } }): ModeloFisico => ({
  plantas: [{ id: "P1", altura: null, diafragma: "ninguno" }, { id: "C", tipo: "sotano", altura: 3 }],
  materiales: [{ id: "HA", tipo: "hormigon", fck: 25, peso: 0 }],
  secciones: [{ id: "p", material: "HA", forma: "rectangular", b: 0.3, h: 0.4 }],
  pilares: [{ id: "A", x: 0, y: 0, desde: "C", hasta: "P1", seccion: "p" }],
  acciones,
  casos,
  cargas: [{ tipo: "puntual", id: "g", caso: "G", planta: "P1", x: 0, y: 0, F: [0, 0, -1000] }, ...cargas],
});
function resolver(f: ModeloFisico) {
  const c = compilar(f);
  if (!c.valido) throw new Error(JSON.stringify(c.diagnosticos));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
  return { c, r, q: new Consultas(f, c, r.casos) };
}

describe("F10: el sentido de una imperfección escrita con su signo", () => {
  const THETA = 0.005;
  // Momento en el pie de la combinación 1,35·G + 1,5·W + N, con el viento de 10 kN en el mismo sentido
  const momento = (eje: "X" | "Y", s: 1 | -1, signo: 1 | -1 | undefined) => {
    const W: CasoFisico = { id: "W", accion: { tipo: "W", psi: "viento", direccion: eje, signo: s } };
    const N: CasoFisico = { id: "N", accion: { tipo: "N", direccion: eje, derivadoDe: "G", inclinacion: THETA, ...(signo ? { signo } : {}) } };
    const { r, q } = resolver(pilar([G, W, N], [{ tipo: "puntual", id: "w", caso: "W", planta: "P1", x: 0, y: 0, F: eje === "X" ? [10 * s, 0, 0] : [0, 10 * s, 0] }]));
    const fN = r.casos[2]!.cargas.F[eje === "X" ? 0 : 1];
    const g = q.combinacionesGeneradas({ situaciones: ["ELU-PT"] });
    if (!g.valido) throw new Error("sin combinaciones");
    const c = g.valor.find((x) => x.factores[0] === 1.35 && x.factores[1] === 1.5)!;
    const t = q.pilar("A");
    if (!t.valido) throw new Error("sin pilar");
    const e = t.valor[0]!.base.esfuerzos;
    const i = eje === "X" ? 4 : 5;
    return { fN, M: Math.abs(c.factores.reduce((a, k, j) => a + k * e[6 * j + i]!, 0)) };
  };
  it.each([["X", 1], ["X", -1], ["Y", 1], ["Y", -1]] as const)("según %s, sentido %i: se suma al viento, con signo o sin él", (eje, s) => {
    const con = momento(eje, s, s);
    const sin = momento(eje, s, undefined);
    expect(con.fN).toBeCloseTo(s * THETA * 1000, 9);
    expect(sin.fN).toBeCloseTo(THETA * 1000, 9);
    // 3 m × (1,5·10 + 1,35·5)
    expect(con.M).toBeCloseTo(65.25, 6);
    expect(sin.M).toBeCloseTo(65.25, 6);
  });
  it("una nocional con sus cargas escritas no se invierte", () => {
    const f = pilar([G, { id: "N", accion: { tipo: "N", direccion: "X", signo: -1, derivadoDe: "G" } }], [{ tipo: "puntual", id: "n", caso: "N", planta: "P1", x: 0, y: 0, F: [-5, 0, 0] }]);
    expect(resolver(f).r.casos[1]!.cargas.F[0]).toBeCloseTo(-5, 12);
  });
  it("una escrita para un solo sentido avisa de que falta el otro", () => {
    const n = (id: string, signo?: 1 | -1): CasoFisico => ({ id, accion: { tipo: "N", direccion: "X", derivadoDe: "G", inclinacion: THETA, ...(signo ? { signo } : {}) } });
    const codigos = (...casos: CasoFisico[]) => compilar(pilar([G, ...casos], [], {})).diagnosticos.map((d) => d.codigo);
    expect(codigos(n("N1", -1))).toContain("imperfeccion/un-solo-sentido");
    expect(codigos(n("N1"))).not.toContain("imperfeccion/un-solo-sentido");
    expect(codigos(n("N1", -1), n("N2", 1))).not.toContain("imperfeccion/un-solo-sentido");
  });
});

describe("F01, F02: demasiados casos de una misma sobrecarga", () => {
  const usos = (n: number): CasoFisico[] => Array.from({ length: n }, (_, i) => ({ id: `Q${i}`, accion: { tipo: "Q", psi: "uso-A" } }));
  it.each([30, 31, 32, 33])("con %i, un aviso al compilar y un error al pedir las combinaciones", (n) => {
    const { c, q } = resolver(pilar([G, ...usos(n)]));
    expect(c.diagnosticos.find((d) => d.codigo === "combinaciones/demasiadas")).toMatchObject({ severidad: "aviso", mensaje: expect.stringMatching(/uso-A: Q0, Q1/) });
    const r = q.combinaciones({ situaciones: ["ELU-PT"] });
    expect(r).toMatchObject({ valido: false, diagnosticos: [{ codigo: "consulta/combinaciones", mensaje: expect.stringMatching(/el máximo es 10\.000/) }] });
  });
  it("con pocos, ni aviso ni error", () => {
    const { c, q } = resolver(pilar([G, ...usos(4)]));
    expect(c.diagnosticos.some((d) => d.codigo === "combinaciones/demasiadas")).toBe(false);
    expect(q.combinaciones().valido).toBe(true);
  });
  it("cuenta también los casos del sismo del programa, que sólo añaden las consultas", () => {
    const f = pilar([G, ...usos(9)]);
    const acciones = (sismo: object): ModeloFisico["acciones"] => ({ imperfeccion: { aplicar: false }, sismo: sismo as never });
    const codigos = (m: ModeloFisico) => compilar(m).diagnosticos.map((d) => d.codigo);
    const conDiafragma: ModeloFisico = { ...f, plantas: [{ id: "P1", altura: null, diafragma: "rigido" }, f.plantas[1]!] };
    expect(codigos(f)).not.toContain("combinaciones/demasiadas");
    expect(codigos({ ...conDiafragma, acciones: acciones({ ab: 0.1, K: 1, terreno: "II", mu: 2 }) })).toContain("combinaciones/demasiadas");
  });
});

describe("F12: una familia donde no excluye nada", () => {
  const error = (casos: CasoFisico[]) => compilar(pilar(casos)).diagnosticos.filter((d) => d.severidad === "error").map((d) => d.mensaje).join(" | ");
  it("en las permanentes, en una nocional y en sismos de las dos direcciones: error antes de calcular", () => {
    expect(error([{ id: "G", accion: { tipo: "G", familia: "alt" } }, { id: "G2", accion: { tipo: "G", familia: "alt" } }])).toMatch(/permanentes/);
    expect(error([G, { id: "N", accion: { tipo: "N", direccion: "X", derivadoDe: "G", familia: "n" } }])).toMatch(/nocional/);
    expect(error([G, { id: "EX", accion: { tipo: "E", direccion: "X", familia: "s" } }, { id: "EY", accion: { tipo: "E", direccion: "Y", familia: "s" } }])).toMatch(/según X y según Y/);
    expect(error([G, { id: "Q", accion: { tipo: "Q", psi: "uso-A", familia: "" } }])).toMatch(/vacía/);
  });
  it("en variables y en sismos de una dirección, vale", () => {
    expect(error([G, { id: "Q1", accion: { tipo: "Q", psi: "uso-A", familia: "q" } }, { id: "Q2", accion: { tipo: "Q", psi: "uso-A", familia: "q" } }])).toBe("");
    expect(error([G, { id: "E1", accion: { tipo: "E", direccion: "X", familia: "EX" } }, { id: "E2", accion: { tipo: "E", direccion: "X", familia: "EX" } }])).toBe("");
  });
});
