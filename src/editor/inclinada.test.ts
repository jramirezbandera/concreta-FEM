/**
 * Las losas inclinadas en el editor (fase LI, LI4):
 * - la columna «plano» de Forjados lee y escribe el campo (dos o tres puntos «x y [dz] [@planta]»),
 *   vacía no lo escribe y no vale en un unidireccional ni en una losa de cimentación;
 * - la columna «medida» de las cargas de superficie;
 * - Mover y Girar llevan los puntos del plano con la losa (el modelo movido compila con las mismas
 *   cotas), y renombrar una planta, la de sus puntos.
 */
import { describe, expect, it } from "vitest";
import { compilar } from "../compilador/compilar.ts";
import type { CargaFisica, Losa, ModeloFisico } from "../compilador/fisico.ts";
import { inclinacionFisico } from "../compilador/inclinacion.ts";
import { estirar } from "./estirar.ts";
import { cubierta, piramide, L } from "../pruebas/cubiertas.ts";
import { rampa } from "../pruebas/rampas.ts";
import { leerPlano, textoPlano } from "./celdas.ts";
import { referenciasDe } from "./referencias.ts";
import { contexto, DEF_TABLAS } from "./tablas.ts";
import { transformar } from "./transformar.ts";

const tabla = DEF_TABLAS.forjados;

describe("las losas inclinadas en el editor (LI4)", () => {
  it("el texto del plano, ida y vuelta", () => {
    expect(textoPlano([{ x: 0, y: 0 }, { x: 6, y: 0, dz: 1.8 }])).toBe("0 0; 6 0 1,8");
    expect(leerPlano("0 0; 6 0 1,8")).toEqual([{ x: 0, y: 0 }, { x: 6, y: 0, dz: 1.8 }]);
    expect(leerPlano("0 0 @N0; 6 0")).toEqual([{ x: 0, y: 0, planta: "N0" }, { x: 6, y: 0 }]);
    expect(textoPlano(leerPlano("12 3; 6 3 1,8; 12 9 0 @N1") as never)).toBe("12 3; 6 3 1,8; 12 9 @N1");
    expect(typeof leerPlano("0 0")).toBe("string");
    expect(typeof leerPlano("0 0; 6")).toBe("string");
    expect(typeof leerPlano("0 0; 6 0 a")).toBe("string");
    expect(typeof leerPlano("0 0; 6 0; 1 1; 2 2")).toBe("string");
  });

  it("la columna «plano» de Forjados", () => {
    const m = cubierta({ p: 0.25 });
    const ctx = contexto(m);
    const fA = tabla.fila(m.losas![0] as never, ctx);
    expect(fA.plano).toBe("0 0; 6 0 1,5");
    const leido = tabla.objeto(fA, ctx);
    expect(leido.ok && (leido.objeto as unknown as Losa).plano).toEqual(m.losas![0]!.plano);
    const vacio = tabla.objeto({ ...fA, plano: "" }, ctx);
    expect(vacio.ok && "plano" in vacio.objeto).toBe(false);
    const mal = tabla.objeto({ ...fA, plano: "0 0" }, ctx);
    expect(mal.ok).toBe(false);
    expect(!mal.ok && mal.errores[0]!.columna).toBe("plano");
    // aplica también a un unidireccional (LI5); no a una losa de cimentación
    expect(tabla.aplica!("plano", { ...fA, tipo: "unidireccional" })).toBe(true);
    expect(tabla.aplica!("plano", { ...fA, tipo: "cimentación" })).toBe(false);
    expect(tabla.aplica!("plano", fA)).toBe(true);
    expect(tabla.objeto({ ...fA, tipo: "cimentación", balasto: "30000" }, ctx).ok).toBe(false);
  });

  it("la columna «medida» de una carga de superficie", () => {
    const m = cubierta({ p: 0.3, medida: "proyeccion" });
    const ctx = contexto(m);
    const t = DEF_TABLAS.cargas;
    const c = m.cargas!.find((x) => x.tipo === "superficie")!;
    const f = t.fila(c as never, ctx);
    expect(f.medida).toBe("proyeccion");
    const o = t.objeto(f, ctx);
    expect(o.ok && (o.objeto as unknown as Extract<CargaFisica, { tipo: "superficie" }>).medida).toBe("proyeccion");
    const sin = t.objeto({ ...f, medida: "" }, ctx);
    expect(sin.ok && "medida" in sin.objeto).toBe(false);
    expect(t.objeto({ ...f, medida: "otra" }, ctx).ok).toBe(false);
    expect(t.aplica!("medida", { ...f, tipo: "lineal" })).toBe(false);
  });

  it("Mover y Girar llevan el plano con la losa", () => {
    const m = cubierta({ p: 0.3 });
    const ids = [...m.pilares!.map((p) => p.id), ...m.losas!.map((l) => l.id), ...m.cargas!.map((c) => c.id)];
    for (const t of [{ tipo: "mover" as const, de: [0, 0] as [number, number], a: [10, -4] as [number, number] }, { tipo: "girar" as const, centro: [0, 0] as [number, number], angulo: 90 }]) {
      const r = transformar(m, ids, t as never, {});
      if (!r.ok) throw new Error(r.mensaje);
      let n: ModeloFisico = structuredClone(m);
      const ops = r.operacion.op === "lote" ? r.operacion.operaciones : [r.operacion];
      for (const op of ops) {
        if (op.op !== "cambiar") continue;
        const lista = n[op.coleccion as "losas"] as unknown as { id: string }[];
        lista[lista.findIndex((x) => x.id === op.id)] = op.objeto as never;
      }
      n = JSON.parse(JSON.stringify(n)) as ModeloFisico;
      const inc = inclinacionFisico(n);
      expect(inc.plano("A")!.pendiente).toBeCloseTo(0.3, 9);
      const c = compilar(n);
      expect(c.valido, JSON.stringify(c.diagnosticos.filter((d) => d.severidad === "error"))).toBe(true);
      if (!c.valido) continue;
      const zmax = Math.max(...c.modelo.nudos.map((q) => q.z));
      expect(zmax).toBeCloseTo(3 + 0.3 * L, 6);
    }
  });

  it("la planta de un punto del plano es una referencia", () => {
    const r = rampa();
    const l = r.losas!.find((x) => x.plano)!;
    const refs = referenciasDe("losas", l as never).filter((x) => x.ruta[0] === "plano");
    expect(refs.length).toBe(l.plano!.filter((q) => q.planta !== undefined).length);
    expect(refs.length).toBeGreaterThan(0);
    expect(refs.every((x) => x.destino === "plantas")).toBe(true);
  });
});

it("A4-17 avisa del cambio de pendiente y rechaza los planos que dejan de casar", () => {
  const e = { n: [1, 0] as const, fijo: 0, movil: L };
  const m = cubierta({ p: 0.3 });
  const r = estirar(m, e, 7);
  expect(r.ok && r.avisos.join()).toContain("30,00 % a 25,71 %");
  const interior: ModeloFisico = { ...m, losas: [{ ...m.losas![0]!, plano: [{ x: 1, y: 3, dz: 0.3 }, { x: 2, y: 3, dz: 0.6 }] }, m.losas![1]!] };
  for (const f of [interior, piramide()]) {
    const x = estirar(f, e, 7);
    expect(!x.ok && x.mensaje).toContain("misma cota");
  }
});
