/**
 * Referencia congelada de LI3 (regla de oro 1): las franjas de armado de las losas inclinadas de
 * validacion/li/congelar-franjas.ts tienen que dar las mismas estaciones (posición, tipo, lado y
 * piezas idénticos; ancho real, momentos medios, cortantes y axiles a 1e-7 del mayor de la franja).
 * Si falla tras un cambio, o el cambio es un error o es una mejora que hay que validar aparte antes de
 * regenerar el fixture.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { franjasCongeladas, MODELOS_FRANJAS_LI, type FranjaCongelada } from "../../validacion/li/congelar-franjas.ts";
import { iniciarNucleo } from "../nucleo/index.ts";

const congelado = JSON.parse(readFileSync(join(import.meta.dirname, "__fixtures__", "congelado-li3.json"), "utf8")) as Record<string, FranjaCongelada[]>;

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

describe("LI3: referencia congelada de las franjas de las losas inclinadas", () => {
  for (const nombre of MODELOS_FRANJAS_LI) {
    it(nombre, () => {
      const ref = congelado[nombre]!;
      const r = franjasCongeladas(nombre);
      expect(r.map((f) => f.id)).toEqual(ref.map((f) => f.id));
      let n = 0;
      r.forEach((f, i) => {
        const g = ref[i]!;
        expect(f.diagnosticos, f.id).toEqual(g.diagnosticos);
        expect(f.escala[0]).toBeCloseTo(g.escala[0], 12);
        expect(f.escala[1]).toBeCloseTo(g.escala[1], 12);
        expect(f.estaciones.length, f.id).toBe(g.estaciones.length);
        const mayor = (de: (e: FranjaCongelada["estaciones"][number]) => (number | null)[]) => Math.max(1e-3, ...g.estaciones.flatMap((e) => de(e).map((v) => Math.abs(v ?? 0))));
        const esc = { medios: mayor((e) => e.medios), cortantes: mayor((e) => e.cortantes), axiles: mayor((e) => e.axiles) };
        f.estaciones.forEach((e, j) => {
          const h = g.estaciones[j]!;
          const donde = `${f.id} s = ${h.s}`;
          expect(Math.abs(e.s - h.s), donde).toBeLessThan(1e-9);
          expect([e.tipo, e.lado, e.valido, e.piezas], donde).toEqual([h.tipo, h.lado, h.valido, h.piezas]);
          expect(Math.abs(e.ancho - h.ancho), donde).toBeLessThan(1e-9);
          for (const k of ["medios", "cortantes", "axiles"] as const)
            e[k].forEach((v, c) => {
              const w = h[k][c]!;
              if (v === null || w === null) expect(v, donde).toBe(w);
              else expect(Math.abs(v - w), `${donde} ${k}[${c}]`).toBeLessThan(1e-7 * esc[k]);
              n++;
            });
        });
      });
      expect(n).toBeGreaterThan(1000);
    }, 60_000);
  }
});
