/**
 * VS6 (`docs/fem3d/viento-sismo.md` §15): el sismo del programa con forjados sin diafragma rígido, del
 * modelo físico a las consultas.
 * - cuándo se queda la masa en los nudos, y cuándo no cambia nada;
 * - la planta semirrígida frente a la misma con diafragma;
 * - el graderío y la cubierta a dos aguas, frente a la acción repartida de verdad por la losa;
 * - las consultas, el segundo orden y los resultados guardados.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { modos as modosAgente, sismo as sismoAgente } from "../agente/consultas.ts";
import { desempaquetarResultados, empaquetarResultados } from "../agente/resultados.ts";
import { calcular } from "../motor/calcular.ts";
import { respuestasModales } from "../motor/espectral.ts";
import { GRAVEDAD, type CasoCarga } from "../motor/modelo.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { cubiertaConAcciones, L } from "../pruebas/cubiertas.ts";
import { compilar } from "./compilar.ts";
import { Consultas } from "./consultas.ts";
import type { ModeloFisico, Vec2 } from "./fisico.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

/** N2 con la mitad derecha horizontal y la izquierda inclinada, unida a ella en x = 6 (el graderío de A4-5). */
function graderio(): ModeloFisico {
  const f = cubiertaConAcciones(0, false, 2);
  const [a, b] = [-0.15, 2 * L + 0.15];
  const rect = (x0: number, x1: number): Vec2[] => [[x0, a], [x1, a], [x1, b], [x0, b]];
  return {
    ...f,
    losas: [
      { id: "GR", planta: "N2", material: "H", espesor: 0.25, contorno: rect(a, L), plano: [{ x: 0, y: 0, dz: -1.5 }, { x: L, y: 0 }] },
      { id: "HZ", planta: "N2", material: "H", espesor: 0.25, contorno: rect(L, b) },
      f.losas!.find((l) => l.id === "F1")!,
    ],
    cargas: f.cargas!.filter((c) => "losa" in c && c.losa === "F1"),
  } as ModeloFisico;
}

/** Sin diafragma en esas plantas, y sin el viento del programa, que lo pide. */
const sinDiafragma = (f: ModeloFisico, ...ids: string[]): ModeloFisico => ({ ...f, acciones: { ...f.acciones, viento: undefined } as ModeloFisico["acciones"], plantas: f.plantas.map((p) => (ids.includes(p.id) ? { ...p, diafragma: "ninguno" as const } : p)) });

function resolver(f: ModeloFisico) {
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return { c, r, q: new Consultas(f, c, r.casos, {}, r.modal) };
}

/** Los esfuerzos [N, Vy, Vz, T, My, Mz] de la base del tramo de arriba de un pilar en un caso del sismo. */
function arriba(q: Consultas, pilar: string, caso: string): Float64Array {
  const t = q.pilar(pilar);
  if (!t.valido) throw new Error("sin pilar");
  const f = new Float64Array(q.fisico.casos.length);
  const k = q.fisico.casos.findIndex((c) => c.id === caso);
  if (k < 0) throw new Error(`sin el caso ${caso}`);
  f[k] = 1;
  return q.combinar(t.valor.at(-1)!.base.esfuerzos, 6, f);
}

describe("VS6: cuándo se queda la masa en los nudos", () => {
  it("con diafragma en todas las plantas y sin forjados inclinados, los modos de siempre", () => {
    const c = compilar(cubiertaConAcciones(0, true, 2));
    expect(c.valido && c.modelo.modal!.nudos).toBeFalsy();
  });

  it("una planta sin diafragma, un forjado inclinado o ninguno: con su nivel por planta, TA y el motivo", () => {
    const casos: [ModeloFisico, RegExp][] = [
      [sinDiafragma(cubiertaConAcciones(0, true, 2), "N1"), /la planta N1 no tiene diafragma rígido/],
      [sinDiafragma(cubiertaConAcciones(0, true, 2), "N1", "N2"), /las plantas N2, N1 no tienen diafragma rígido/],
      [cubiertaConAcciones(0.3, false, 2), /los forjados inclinados A, B no son de ninguno/],
      [graderio(), /el forjado inclinado GR no es de ninguno/],
    ];
    for (const [f, motivo] of casos) {
      const c = compilar(f);
      if (!c.valido) throw new Error("no compila");
      const n = c.modelo.modal!.nudos!;
      expect(n.niveles.map((x) => x.id)).toEqual(["N2", "N1", "N0"]);
      expect(n.nivel.length).toBe(c.modelo.nudos.length);
      expect(n.periodoMinimo).toBeGreaterThan(0.05);
      expect(c.hipotesis.some((h) => motivo.test(h)), String(motivo)).toBe(true);
      expect(c.diagnosticos.filter((d) => d.codigo.startsWith("sismo/"))).toEqual([]);
    }
  });
});

describe("VS6: la planta semirrígida frente a la del diafragma", () => {
  it("losas macizas de 25: periodos a ≤ 2 % y cortantes de la base a ≤ 3 %", () => {
    const f = cubiertaConAcciones(0, false, 2);
    const [con, sin] = [resolver(f), resolver(sinDiafragma(f, "N1", "N2"))];
    const mayor = (x: typeof con, d: 0 | 1) => x.r.modal!.modos.reduce((a, m) => (m.masaEfectiva[d] > a.masaEfectiva[d] ? m : a));
    for (const d of [0, 1] as const) expect(Math.abs(mayor(sin, d).periodo / mayor(con, d).periodo - 1)).toBeLessThan(0.02);
    const [a, b] = [con.q.sismo(), sin.q.sismo()];
    if (!a.valido || !b.valido) throw new Error("sin sismo");
    for (const d of [0, 1] as const) {
      expect(Math.abs(b.valor.direcciones[d].basal / a.valor.direcciones[d].basal - 1)).toBeLessThan(0.03);
      expect(b.valor.direcciones[d].niveles.map((n) => n.plantas)).toEqual([["N2"], ["N1"]]);
      b.valor.direcciones[d].niveles.forEach((n, i) => expect(Math.abs(n.theta / a.valor.direcciones[d].niveles[i]!.theta - 1)).toBeLessThan(0.05));
    }
    // y los momentos de los pilares, también con la excentricidad de cada lado
    for (const p of ["P1", "P5", "P9"])
      for (const [caso, k] of [["EX+e", 4], ["EX-e", 4], ["EY+e", 5], ["EY-e", 5]] as const) {
        const [x, y] = [arriba(con.q, p, caso)[k]!, arriba(sin.q, p, caso)[k]!];
        expect(Math.abs(y / x - 1), `${p} ${caso}`).toBeLessThan(0.08);
      }
  });
});

describe("VS6 (A4-5): a los pilares de un forjado inclinado les llega su sismo", () => {
  /** El momento de la base del tramo de arriba con 0,1·g repartido por la masa (casos derivados: la verdad del reparto). */
  function repartida(f: ModeloFisico, pilares: readonly string[]) {
    const { c, r, q } = resolver(f);
    const extra: CasoCarga[] = [];
    for (const gdl of [0, 1] as const) for (const m of c.modelo.modal!.masas!) extra.push({ id: `d${gdl}-${m.caso}`, derivado: { de: m.caso, gdl, factor: m.fraccion } });
    const s = calcular({ ...c.modelo, modal: undefined, casos: [...c.modelo.casos, ...extra] });
    if (!s.valido) throw new Error("no calcula");
    const md = r.modal!;
    for (const p of pilares) {
      const b = c.mapeo.piezas[p]!.at(-1)!;
      for (const gdl of [0, 1] as const)
        for (const k of [1, 2, 4, 5]) {
          const real = c.modelo.modal!.masas!.reduce((t, m) => t + s.casos.find((x) => x.id === `d${gdl}-${m.caso}`)!.esfuerzosBarras[12 * b + k]!, 0);
          // Una aceleración g a todos los modos y a lo que los completa: Σ Γ·(respuesta a sus fuerzas)/ω²
          let modal = 0;
          for (const m of respuestasModales(md))
            modal += (m.participacion[gdl] / m.omega2) * m.esfuerzosBarras[12 * b + k]! * GRAVEDAD;
          expect(Math.abs(modal - real), `${p} ${gdl} ${k}`).toBeLessThan(1e-6 * (1 + Math.abs(real)));
        }
    }
    return q;
  }

  it("graderío: los modos y la masa residual suman la aceleración uniforme de la losa donde está", () => {
    repartida(graderio(), ["P1", "P4", "P7", "P5"]);
  });

  it("cubierta a dos aguas con vigas: lo mismo, y el tramo de arriba trabaja como con la cubierta horizontal", () => {
    const q = repartida(cubiertaConAcciones(0.05, true, 2), ["P1", "P5"]);
    const plana = resolver(cubiertaConAcciones(0, true, 2)).q;
    for (const p of ["P1", "P4", "P7"])
      for (const [caso, k] of [["EX+e", 4], ["EY+e", 5]] as const) {
        const [x, y] = [Math.abs(arriba(plana, p, caso)[k]!), Math.abs(arriba(q, p, caso)[k]!)];
        expect(y / x, `${p} ${caso}`).toBeGreaterThan(0.75);
        expect(y / x, `${p} ${caso}`).toBeLessThan(1.35);
      }
  });

  it("una sola planta, toda inclinada: también, sin ningún diafragma", () => {
    const { c, r, q } = resolver(cubiertaConAcciones(0.3, false, 1));
    expect(c.modelo.restricciones!.some((x) => x.tipo === "diafragma")).toBe(false);
    expect(r.modal!.diafragmas.map((d) => [d.id, d.restriccion])).toEqual([["N1", -1]]);
    const s = q.sismo();
    if (!s.valido) throw new Error("sin sismo");
    for (const d of s.valor.direcciones) {
      expect(d.coeficiente).toBeGreaterThan(0.05);
      expect(d.niveles[0]!.par).toBeGreaterThan(0);
    }
  });
});

describe("VS6: las consultas y los resultados guardados", () => {
  it("masas, modos, masa residual y deriva; y guardados, los mismos números", () => {
    const f = cubiertaConAcciones(0.3, true, 2);
    const { c, r, q } = resolver(f);
    const m = modosAgente(q, { todos: true });
    if (!m.valido) throw new Error("sin modos");
    expect(m.valor.masaEn).toBe("nudos");
    expect(m.valor.plantas.map((p) => p.planta).sort()).toEqual(["N1", "N2"]);
    expect(m.valor.plantas.reduce((s, p) => s + p.masa, 0)).toBeCloseTo(m.valor.masas.plantas, 9);
    const ultimo = m.valor.modos.at(-1)!.acumulada;
    for (const d of [0, 1] as const) expect(ultimo[d] + m.valor.masaResidual![d]).toBeCloseTo(1, 9);
    const s = sismoAgente(q);
    if (!s.valido) throw new Error("sin sismo");
    for (const d of s.valor.direcciones) expect(d.masaResidual!.fraccion).toBeLessThan(0.1);

    // El segundo orden de las hipótesis del sismo también sale
    const so = q.segundoOrden();
    if (!so.valido) throw new Error("sin segundo orden");
    expect(so.valor.hipotesis.some((h) => h.caso === "EX+e")).toBe(true);

    const g = empaquetarResultados("h", c.modelo, r.casos, r.estadisticas, [], r.modal);
    const v = desempaquetarResultados(JSON.parse(JSON.stringify(g.cabecera)), g.bytes, c.modelo);
    if (!("casos" in v)) throw new Error(v.motivo);
    expect(v.modal).toEqual(r.modal);
    const q2 = new Consultas(f, c, v.casos, {}, v.modal);
    for (const caso of ["EX+e", "EY-e"]) expect(arriba(q2, "P5", caso)).toEqual(arriba(q, "P5", caso));
  });
});
