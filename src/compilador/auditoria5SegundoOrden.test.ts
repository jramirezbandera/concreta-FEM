/**
 * Quinta auditoría, R6 · F11 (`docs/fem3d/auditoria-5.md` §14): una fuerza en un GDL coartado va
 * directa a la reacción y no mueve la estructura, así que no cambia el segundo orden. Antes, la que
 * anulaba la resultante horizontal de la hipótesis la dejaba sin amplificar (γz = 1).
 *
 * Sobre el edificio de la fase SO: se añade al viento W+ una fuerza en X en la base de un pilar
 * (empotrada) y se comparan M_H, C y los factores de las combinaciones con los de sin ella.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { edificioSO } from "../../validacion/so/modelos.ts";
import { calcular } from "../motor/calcular.ts";
import type { ModeloAnalitico } from "../motor/modelo.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { valido } from "../pruebas/metamorficasFisicas.ts";
import { compilar } from "./compilar.ts";
import { Consultas } from "./consultas.ts";
import type { ModeloFisico } from "./fisico.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

function fisico(): ModeloFisico {
  const f = edificioSO({});
  return { ...f, acciones: { ...f.acciones, imperfeccion: { aplicar: false } } };
}

/** El modelo analítico con `fx` (kN) añadida a W+ en el primer apoyo empotrado, y sus consultas. */
function conFuerzaEnApoyo(fx: number, soloEnApoyo = false) {
  const f = fisico();
  const c = valido(compilar(f));
  const modelo: ModeloAnalitico = structuredClone(c.modelo);
  const apoyo = modelo.apoyos!.find((a) => a.coartados.every(Boolean))!;
  const w = modelo.casos.find((k) => k.id === "W+")!;
  if (soloEnApoyo) w.nodales = [];
  if (fx !== 0) w.nodales = [...(w.nodales ?? []), { nudo: apoyo.nudo, f: [fx, 0, 0, 0, 0, 0] }];
  const r = calcular(modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join(" "));
  return new Consultas(f, { ...c, modelo }, r.casos, {}, r.modal);
}

describe("F11: lo que cae en un apoyo no cambia el segundo orden", () => {
  it("M_H, C y los factores de las combinaciones, iguales con cualquier fuerza en la base", () => {
    const base = conFuerzaEnApoyo(0);
    const so0 = base.segundoOrden();
    if (!so0.valido) throw new Error("sin segundo orden");
    const h0 = so0.valor.hipotesis.find((h) => h.caso === "W+")!;
    const comb0 = base.combinaciones();
    if (!comb0.valido) throw new Error("sin combinaciones");
    // −V anula la resultante (antes: sin carga, γz = 1); −V·(1 ± 1e-7) y −2V la cambian de sentido o casi
    for (const k of [-1, -1 - 1e-7, -1 + 1e-7, -2, 3]) {
      const q = conFuerzaEnApoyo(k * h0.V);
      const so = q.segundoOrden();
      if (!so.valido) throw new Error("sin segundo orden");
      expect(so.valor.sinCarga, `k = ${k}`).toEqual([]);
      const h = so.valor.hipotesis.find((x) => x.caso === "W+")!;
      expect(h.direccion).toEqual(h0.direccion);
      expect(Math.abs(h.V - h0.V)).toBeLessThan(1e-9 * h0.V);
      expect(Math.abs(h.MH - h0.MH)).toBeLessThan(1e-9 * h0.MH);
      for (const g of Object.keys(h0.C)) expect(Math.abs(h.C[g]! - h0.C[g]!)).toBeLessThan(1e-9 * Math.abs(h0.C[g]!) + 1e-15);
      const comb = q.combinaciones();
      if (!comb.valido) throw new Error("sin combinaciones");
      comb.valor.forEach((c, i) => {
        const a = comb0.valor[i]!;
        expect(c.id).toBe(a.id);
        c.factores.forEach((x, j) => expect(Math.abs(x - a.factores[j]!), `${c.id}`).toBeLessThan(1e-9));
      });
    }
  });

  it("una hipótesis cuyas fuerzas caen todas en los apoyos no tiene carga (no mueve nada)", () => {
    const q = conFuerzaEnApoyo(10, true);
    const so = q.segundoOrden();
    if (!so.valido) throw new Error("sin segundo orden");
    expect(so.valor.sinCarga).toContain("W+");
    expect(so.valor.sinMomento).toEqual([]);
    expect(so.diagnosticos.map((d) => d.codigo)).not.toContain("segundo-orden/sin-momento");
  });
});

/** F05: un pilar con G y dos Q del mismo uso, la segunda con su ψ por su nombre o con números. */
function pilarF05(psi2: unknown): ModeloFisico {
  return {
    plantas: [
      { id: "P1", altura: null },
      { id: "CIM", altura: 3 },
    ],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }],
    secciones: [{ id: "S", material: "H", forma: "rectangular", b: 0.3, h: 0.4 }],
    pilares: [{ id: "P", x: 0, y: 0, seccion: "S", desde: "CIM", hasta: "P1" }],
    casos: [
      { id: "G", accion: { tipo: "G" } },
      { id: "Q1", accion: { tipo: "Q", psi: "uso-A" } },
      { id: "Q2", accion: { tipo: "Q", psi: psi2 } },
    ],
    cargas: ["G", "Q1", "Q2"].map((c) => ({ tipo: "puntual", id: `F-${c}`, caso: c, planta: "P1", x: 0, y: 0, F: [0, 0, -100] })),
    acciones: { imperfeccion: { aplicar: false } },
  } as unknown as ModeloFisico;
}

describe("F05: el mismo ψ con números va aparte, y se avisa", () => {
  const maxN = (psi2: unknown) => {
    const f = pilarF05(psi2);
    const c = valido(compilar(f));
    const r = calcular(c.modelo);
    if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join(" "));
    const q = new Consultas(f, c, r.casos, {}, r.modal);
    const cb = q.combinaciones({ situaciones: ["ELU-PT"] });
    if (!cb.valido) throw new Error("sin combinaciones");
    // Los casos son lineales: el axil del pilar es −Σ f·100
    return { max: Math.max(...cb.valor.map((x) => x.factores.reduce((s, v) => s + v * 100, 0))), diag: c.diagnosticos };
  };
  it("por su nombre: juntas (435 kN) y sin aviso", () => {
    const { max, diag } = maxN("uso-A");
    expect(max).toBeCloseTo(435, 9);
    expect(diag.map((d) => d.codigo)).not.toContain("caso/psi-con-numeros");
  });
  it("con los mismos números: aparte (390 kN), con el aviso que nombra los dos casos", () => {
    const { max, diag } = maxN({ psi0: 0.7, psi1: 0.5, psi2: 0.3 });
    expect(max).toBeCloseTo(390, 9);
    const a = diag.find((d) => d.codigo === "caso/psi-con-numeros");
    expect(a?.severidad).toBe("aviso");
    expect(a?.ids).toEqual(["Q2", "Q1"]);
  });
  it("con otros números: aparte y sin aviso", () => {
    const { diag } = maxN({ psi0: 0.7, psi1: 0.7, psi2: 0.6 });
    expect(diag.map((d) => d.codigo)).not.toContain("caso/psi-con-numeros");
  });
});
