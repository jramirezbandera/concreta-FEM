/**
 * TP (`docs/fem3d/torsion-pilares.md`): la torsión de los pilares de hormigón va ×0,1 por defecto (D4), como
 * la de las vigas.
 * - **De equilibrio:** un pilar con una viga en voladizo y una fuerza horizontal en su punta sólo la puede
 *   equilibrar con torsión: T = F·L con cualquier J (la estática, a 1e-9), y el giro de su cabeza crece con 1/J.
 * - **De compatibilidad:** el mismo voladizo con un segundo pilar unido por una viga reparte el par entre la
 *   torsión de los pilares y la flexión lateral del pórtico: con J ×0,1, el torsor cae a menos de un 20 %.
 * - Un pilar de acero conserva su J; con `MODIFICADORES_D4_ANTES`, el modelo de antes bit a bit.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { casosValidos } from "../pruebas/comparar.ts";
import { valido } from "../pruebas/metamorficasFisicas.ts";
import { compilar } from "./compilar.ts";
import { Consultas } from "./consultas.ts";
import { MODIFICADORES_D4_ANTES, type ModeloFisico, type OpcionesCompilacion } from "./fisico.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const [F, L] = [10, 3];

/** Un pilar de 40 × 40 y 4 m con una viga de 30 × 50 en voladizo (L) y F horizontal en su punta; con `portico`, un segundo pilar a 6 m. */
function modelo(portico: boolean, material: "hormigon" | "acero" = "hormigon"): ModeloFisico {
  return {
    plantas: [
      { id: "N1", altura: null, diafragma: "ninguno" },
      { id: "C", altura: 4 },
    ],
    materiales: [{ id: "M", tipo: material, ...(material === "hormigon" ? { fck: 30 } : {}) } as ModeloFisico["materiales"][number], { id: "HA", tipo: "hormigon", fck: 30 }],
    secciones: [
      material === "hormigon"
        ? { id: "p", material: "M", forma: "rectangular", b: 0.4, h: 0.4 }
        : { id: "p", material: "M", forma: "I", perfil: { A: 149, Iy: 25170, Iz: 8563, It: 292.5, h: 300, b: 300, tf: 19, tw: 11 } },
      { id: "v", material: "HA", forma: "rectangular", b: 0.3, h: 0.5 },
    ],
    pilares: [{ id: "P1", x: 0, y: 0, desde: "C", hasta: "N1", seccion: "p" }, ...(portico ? [{ id: "P2", x: -6, y: 0, desde: "C", hasta: "N1", seccion: "p" }] : [])],
    vigas: [{ id: "V1", planta: "N1", puntos: portico ? [[-6, 0], [0, 0], [L, 0]] : [[0, 0], [L, 0]], seccion: "v" }],
    casos: [{ id: "W", accion: { tipo: "Q", psi: "viento" } }],
    cargas: [{ tipo: "puntual", id: "H", caso: "W", planta: "N1", x: L, y: 0, F: [0, F, 0] }],
  };
}

/** El torsor del caso en la base de P1 y el giro de su cabeza alrededor de z. */
function torsor(f: ModeloFisico, op: OpcionesCompilacion = {}): { T: number; giro: number; modelo: unknown } {
  const r = valido(compilar(f, op));
  const casos = casosValidos(calcular(r.modelo));
  const q = new Consultas(f, r, casos, op);
  const p = q.pilar("P1");
  if (!p.valido) throw new Error("no válido");
  const b = r.modelo.barras![r.mapeo.piezas["P1"]!.at(-1)!]!;
  return { T: Math.abs(p.valor[0]!.base.esfuerzos[3]!), giro: Math.abs(casos[0]!.u[6 * b.nudos[1] + 5]!), modelo: r.modelo };
}

describe("TP: la torsión de los pilares de hormigón, ×0,1 por defecto", () => {
  it("la de equilibrio no cambia con la J: T = F·L, y el giro crece con 1/J", () => {
    const nueva = torsor(modelo(false));
    const antes = torsor(modelo(false), { modificadores: MODIFICADORES_D4_ANTES });
    expect(nueva.T).toBeCloseTo(F * L, 9);
    expect(antes.T).toBeCloseTo(F * L, 9);
    // El giro es el del pilar a torsión (GJ/L) más lo que gira el nudo: con la J entre 10, casi 10 veces
    expect(nueva.giro / antes.giro).toBeGreaterThan(9);
    expect(nueva.giro / antes.giro).toBeLessThan(10 + 1e-9);
  });

  it("la de compatibilidad cae con la J", () => {
    const nueva = torsor(modelo(true));
    const antes = torsor(modelo(true), { modificadores: MODIFICADORES_D4_ANTES });
    expect(antes.T).toBeGreaterThan(0.5 * F * L);
    expect(nueva.T).toBeLessThan(0.2 * antes.T);
  });

  it("un pilar de acero conserva su J, y el D4 de antes da el modelo de antes", () => {
    const acero = torsor(modelo(true, "acero"));
    const aceroAntes = torsor(modelo(true, "acero"), { modificadores: MODIFICADORES_D4_ANTES });
    expect(acero.T).toBe(aceroAntes.T);
    const r = valido(compilar(modelo(true), { modificadores: MODIFICADORES_D4_ANTES }));
    expect(r.modelo.barras!.filter((b) => r.mapeo.barras[r.modelo.barras!.indexOf(b)]!.tipo === "pilar").every((b) => b.modificadores?.J === undefined)).toBe(true);
  });
});
