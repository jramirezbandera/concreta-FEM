/**
 * Referencia congelada de LI5 (regla de oro 1): la comprobación de las losas inclinadas con su tracción
 * de membrana (el armado propuesto, las filas y el axil de cada estación) y los paños de viguetas
 * inclinados (nudos, reacciones y esfuerzos de las viguetas) de validacion/li/congelar-li5.ts.
 * El fixture se genera con Bun y la prueba corre en Node: en el reticular una demanda de franja difiere
 * ~1e-5 entre los dos (CO3-6), así que las filas se comparan por su id a 1e-4, sin la franja que manda.
 * Si falla tras un cambio, o el cambio es un error o es una mejora que hay que validar aparte antes de
 * regenerar el fixture.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { LOSAS_LI5, losaCongelada, PANOS_LI5, panoCongelado, type LosaCongelada, type PanoCongelado } from "../../validacion/li/congelar-li5.ts";
import { iniciarNucleo } from "../nucleo/index.ts";

const congelado = JSON.parse(readFileSync(join(import.meta.dirname, "__fixtures__", "congelado-li5.json"), "utf8")) as { losas: Record<string, LosaCongelada>; panos: Record<string, PanoCongelado> };

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

describe("LI5: referencia congelada de la comprobación de las losas inclinadas", () => {
  for (const nombre of Object.keys(LOSAS_LI5))
    it(nombre, () => {
      const ref = congelado.losas[nombre]!;
      const r = losaCongelada(nombre);
      expect(r.armado).toEqual(ref.armado);
      expect(r.cumple).toBe(ref.cumple);
      expect(r.pendientes).toEqual(ref.pendientes);
      expect(r.filas.map((f) => f.id)).toEqual(ref.filas.map((f) => f.id));
      r.filas.forEach((f, i) => {
        const g = ref.filas[i]!;
        if (f.aprovechamiento === null || g.aprovechamiento === null) expect(f.aprovechamiento, f.id).toBe(g.aprovechamiento);
        else expect(Math.abs(f.aprovechamiento - g.aprovechamiento), f.id).toBeLessThan(1e-4 * Math.max(1, Math.abs(g.aprovechamiento)));
      });
      expect(r.estaciones.length).toBe(ref.estaciones.length);
      const mayor = Math.max(1, ...ref.estaciones.map((e) => Math.max(e.traccion, e.compresion)));
      r.estaciones.forEach((e, i) => {
        const g = ref.estaciones[i]!;
        expect([e.franja, e.pares], `${g.franja} s = ${g.s}`).toEqual([g.franja, g.pares]);
        expect(Math.abs(e.s - g.s)).toBeLessThan(1e-9);
        for (const k of ["traccion", "compresion", "cp"] as const) expect(Math.abs(e[k] - g[k]), `${g.franja} s = ${g.s} ${k}`).toBeLessThan(1e-4 * mayor);
      });
    }, 120_000);
});

describe("LI5: referencia congelada de los paños de viguetas inclinados", () => {
  for (const nombre of Object.keys(PANOS_LI5))
    it(nombre, () => {
      const ref = congelado.panos[nombre]!;
      const r = panoCongelado(nombre);
      expect([r.nudos, r.barras]).toEqual([ref.nudos, ref.barras]);
      expect(r.sumaZ).toBeCloseTo(ref.sumaZ, 8);
      expect(r.casos.length).toBe(ref.casos.length);
      r.casos.forEach((c, i) => {
        const g = ref.casos[i]!;
        for (const k of ["fz", "n", "vz", "my"] as const) expect(Math.abs(c[k] - g[k]), `caso ${i} ${k}`).toBeLessThan(1e-8 * Math.max(1, Math.abs(g[k])));
      });
    });
});
