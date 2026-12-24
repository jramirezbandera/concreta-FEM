/**
 * LI3 (LI-f, `docs/fem3d/losas-inclinadas.md` §10): el viento y el sismo del programa con una cubierta
 * inclinada, cuyos nudos quedan fuera del diafragma rígido (LI-a).
 * - el viento: la banda de la planta cuenta las paredes que suben con la cubierta (los hastiales); la fuerza
 *   se reparte entre los nudos de los faldones con su resultante y su momento respecto a la vertical. La
 *   presión de los faldones, por zonas, en `vientoForjados.test.ts`;
 * - una puntual horizontal del usuario en un faldón lleva su punto a la malla;
 * - el sismo (VS6): la masa de la cubierta vibra en sus nudos (`masaEnNudos.test.ts`).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { cubierta, cubiertaConAcciones, L, e } from "../pruebas/cubiertas.ts";
import { valido } from "../pruebas/metamorficasFisicas.ts";
import { compilar } from "./compilar.ts";
import type { ModeloFisico } from "./fisico.ts";
import { calcularViento } from "./viento.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const OP = { tamanoMalla: 0.75 };
const sinSismo = (f: ModeloFisico): ModeloFisico => ({ ...f, acciones: { ...f.acciones, sismo: undefined } }) as ModeloFisico;

describe("LI3: el viento del programa con una cubierta inclinada", () => {
  it("la banda de la cubierta cuenta los hastiales; de frente, el faldón no, que lleva ya su presión", () => {
    const [h, i] = [calcularViento(cubiertaConAcciones(0, false, 2))!.viento!, calcularViento(cubiertaConAcciones(0.3, false, 2))!.viento!];
    const area = (v: typeof h, d: "x" | "y", id: string) => v[d].plantas.find((p) => p.planta === id)!.area;
    const ancho = 2 * L + 2 * e;
    // Horizontal: media planta bajo la cubierta
    expect(area(h, "x", "N2")).toBeCloseTo(1.5 * ancho, 9);
    // Según X, de frente a los faldones, sólo la fachada; según Y, los dos triángulos de los hastiales
    expect(area(i, "x", "N2")).toBeCloseTo(1.5 * ancho, 9);
    // (con el vuelo del alero, que baja 4,5 cm de la cota de la planta)
    expect(area(i, "y", "N2")).toBeCloseTo(1.5 * ancho + 0.3 * (L * L - e * e), 9);
    // La planta de debajo no cambia, y la altura del edificio es la de la cumbrera
    expect(area(i, "x", "N1")).toBe(area(h, "x", "N1"));
    expect(i.altura).toBeCloseTo(h.altura + 0.3 * L, 12);
  });

  it("se reparte entre los nudos de los faldones: la resultante y el momento respecto a la vertical, los de la puntual", () => {
    for (const plantas of [1, 2] as const) {
      const f = sinSismo(cubiertaConAcciones(0.3, false, plantas));
      const r = valido(compilar(f, OP));
      expect(r.diagnosticos.some((d) => d.codigo === "viento/cubierta-inclinada" && d.severidad === "info")).toBe(true);
      const v = calcularViento(f)!.viento!;
      const res = calcular(r.modelo);
      if (!res.valido) throw new Error("el cálculo no es válido");
      const cubre = plantas === 2 ? "N2" : "N1";
      for (const [id, dir, eje, sg, exc] of [["W+X1+e", "x", 0, 1, 1], ["W-Y-e", "y", 1, -1, -1]] as const) {
        const kc = r.modelo.casos.findIndex((c) => c.id === id);
        const caso = r.modelo.casos[kc]!;
        // Las cargas nodales del caso en los nudos de la cubierta (sobre la cota de su planta o en ella)
        const F = v[dir].plantas.find((p) => p.planta === cubre)!.F;
        const zc = plantas === 2 ? 6 : 3;
        let [fx, fy, mz, n] = [0, 0, 0, 0];
        for (const c of caso.nodales ?? []) {
          const nd = r.modelo.nudos[c.nudo]!;
          if (nd.z < zc - 0.2) continue;
          n++;
          fx += c.f[0]!;
          fy += c.f[1]!;
          mz += c.f[5]! + nd.x * c.f[1]! - nd.y * c.f[0]!;
        }
        expect(n).toBeGreaterThan(100);
        expect(Math.abs((eje === 0 ? fx : fy) - sg * F)).toBeLessThan(1e-9 * F);
        expect(Math.abs(eje === 0 ? fy : fx)).toBeLessThan(1e-9 * F);
        // La recta de acción: el centro de la banda ± e (el 5 % del ancho)
        const centro = v[dir].plantas.find((p) => p.planta === cubre)!.centro + exc * v[dir].e;
        const esperado = eje === 0 ? -centro * sg * F : centro * sg * F;
        expect(Math.abs(mz - esperado)).toBeLessThan(1e-8 * F * L);
        // y las reacciones del cálculo cierran con todo el viento, con lo que empuja la presión de los faldones
        const i = v.caras!.variantes.findIndex((x) => x.casos.includes(id));
        const faldones = v.caras!.caras.reduce((t, x) => t + x.casos[i]!.F[eje], 0);
        expect(eje === 0 ? faldones : 1).toBeGreaterThan(0);
        const R = (r.modelo.apoyos ?? []).reduce((t, a) => t + res.casos[kc]!.reacciones[6 * a.nudo + eje]!, 0);
        expect(Math.abs(R + sg * v[dir].F + faldones)).toBeLessThan(1e-8 * v[dir].F);
      }
    }
  });

  it("una puntual horizontal del usuario en un faldón lleva su punto a la malla", () => {
    const f = cubierta({ p: 0.3 });
    const P: [number, number] = [2.2, 3.7];
    const r = valido(compilar({ ...f, cargas: [...f.cargas!, { tipo: "puntual", id: "h", caso: "Vx", planta: "N1", x: P[0], y: P[1], F: [10, 0, 0] }] }, OP));
    const n = r.modelo.nudos.findIndex((q) => Math.abs(q.x - P[0]) < 1e-9 && Math.abs(q.y - P[1]) < 1e-9);
    expect(n).toBeGreaterThanOrEqual(0);
    expect(r.modelo.nudos[n]!.z).toBeCloseTo(3 + 0.3 * P[0], 12);
    const c = r.modelo.casos.find((x) => x.id === "Vx")!.nodales!.find((x) => x.nudo === n)!;
    expect(c.f[0]).toBe(10);
  });
});

describe("LI3 y VS6: el sismo del programa con una cubierta inclinada", () => {
  it("con un forjado horizontal debajo: la masa de la cubierta vibra en su sitio, sin avisos", () => {
    const r = valido(compilar(cubiertaConAcciones(0.3, true, 2), OP));
    expect(r.diagnosticos.filter((d) => d.codigo.startsWith("sismo/"))).toEqual([]);
    const res = calcular(r.modelo);
    if (!res.valido) throw new Error("el cálculo no es válido");
    const m = res.modal!;
    // Los dos niveles: la cubierta, sin diafragma y con su cota media, y el forjado
    expect(m.diafragmas.map((d) => d.id).sort()).toEqual(["N1", "N2"]);
    const cub = m.diafragmas.find((d) => d.id === "N2")!;
    expect(cub.z).toBeGreaterThan(6.3);
    expect(cub.masa).toBeGreaterThan(0.4 * m.masas.diafragmas);
    expect(m.masas.diafragmas).toBeGreaterThan(0.95 * m.masas.total);
    for (const x of m.modos) expect(Math.max(x.equilibrio.fuerzas, x.equilibrio.momentos)).toBeLessThan(1e-9);
  });
});
