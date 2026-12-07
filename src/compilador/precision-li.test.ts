/**
 * Fase LI, criterio 8 (`docs/fem3d/losas-inclinadas.md` §6): la precisión de la malla proyectada. La malla
 * se hace en planta y cada nudo sube a su plano, así que con la pendiente las láminas se alargan según la
 * línea de máxima pendiente. Las cubiertas a dos aguas de `validacion/li/congelar-fina.ts` con la malla
 * por defecto (h = 0,75) frente a su referencia fina congelada (h = 0,125, `__fixtures__/precision-li.json`):
 * dentro de los umbrales medidos (`validacion/li/out_precision.txt`) y, las inclinadas, a lo sumo un punto
 * peor que la misma cubierta horizontal.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { CUBIERTAS_PRECISION, medir } from "../../validacion/li/congelar-fina.ts";
import { iniciarNucleo } from "../nucleo/index.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const fina = JSON.parse(readFileSync(join(import.meta.dirname, "__fixtures__", "precision-li.json"), "utf8")) as Record<string, Record<string, number>>;

/** Umbral de cada medida (medido: flecha ≤ 2,7 %, axiles ≤ 1,2 %, momentos de pilar ≤ 3,6 %, vigas ≤ 2,3 %, deriva ≤ 0,9 %). */
const umbral = (k: string) => (k === "flecha" ? 0.04 : k.endsWith(" N") ? 0.015 : k.endsWith(" M") ? 0.045 : k.endsWith(" My") ? 0.03 : 0.015);

describe("LI1: la precisión de la malla proyectada", () => {
  const errores: Record<string, Record<string, number>> = {};
  for (const nombre of Object.keys(CUBIERTAS_PRECISION)) {
    it(`${nombre}: h = 0,75 frente a la referencia fina`, () => {
      const m = medir(nombre);
      errores[nombre] = {};
      for (const [k, v] of Object.entries(fina[nombre]!)) {
        const e = Math.abs(m[k]! / v - 1);
        errores[nombre]![k] = e;
        expect.soft(e, k).toBeLessThan(umbral(k));
      }
    });
  }
  it("la pendiente no empeora la malla: a lo sumo un punto más que la misma cubierta horizontal", () => {
    for (const [nombre, e] of Object.entries(errores)) {
      const plana = errores[nombre.includes("vigas") ? "plana, vigas" : "plana"]!;
      for (const [k, v] of Object.entries(e)) expect.soft(v, `${nombre}: ${k}`).toBeLessThan(plana[k]! + 0.01);
    }
    expect(Object.keys(errores).length).toBe(6);
  });
});
