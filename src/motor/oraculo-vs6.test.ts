/**
 * VS6 (`docs/fem3d/viento-sismo.md` §15): el sismo con la masa en los nudos frente a OpenSeesPy 3.8 y
 * LAPACK, que calculan todos los modos (sin Krylov, sin truncar y sin respuesta residual).
 *
 * - cada modo del motor que mueve más del 2 % de la masa está en el oráculo, con su periodo y su masa;
 * - el cortante en la base y los desplazamientos por espectros (CQC), lo que da el oráculo con todos:
 *   por debajo, casi nada; por encima, lo que añade tomar la mayor ordenada en la masa residual.
 *
 * Lo del oráculo, en `__fixtures__/opensees-vs6.json`, de `validacion/vs6/oraculo_nudos.py` (informe,
 * `validacion/vs6/out_opensees.txt`; lo que separa a los dos elementos de lámina, `out_malla.txt`).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { modalDe } from "../../validacion/vs2/modelos-oraculo.ts";
import { MODELOS, respuesta, variables } from "../../validacion/vs6/modelos-oraculo.ts";
import { iniciarNucleo } from "../nucleo/index.ts";

const ORACULO = JSON.parse(readFileSync(join(import.meta.dirname, "__fixtures__", "opensees-vs6.json"), "utf8")) as Record<string, { periodos: number[]; masa: [number[], number[]]; basal: [number, number]; u: [number[], number[]] }>;

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

describe("VS6: la masa en los nudos, frente a OpenSeesPy", () => {
  for (const [nombre, x] of Object.entries(MODELOS))
    it(nombre, () => {
      const o = ORACULO[nombre]!;
      const md = modalDe(x.modelo());
      let comparados = 0;
      for (const m of md.modos) {
        expect(Math.max(m.equilibrio.fuerzas, m.equilibrio.momentos)).toBeLessThan(1e-9);
        if (Math.max(m.masaEfectiva[0], m.masaEfectiva[1]) < 0.02) continue;
        comparados++;
        // El suyo: con el mismo periodo, el de masa más parecida
        const iguales = o.periodos.map((T, i) => ({ T, i })).filter((q) => Math.abs(m.periodo / q.T - 1) < x.periodo);
        const d = Math.min(...iguales.map(({ i }) => Math.max(...[0, 1].map((e) => Math.abs(m.masaEfectiva[e]! - o.masa[e as 0 | 1][i]!)))));
        expect(d, `T = ${m.periodo}`).toBeLessThan(0.02);
      }
      expect(comparados).toBeGreaterThanOrEqual(2);
      const r = respuesta(md, variables(md));
      for (const e of [0, 1] as const)
        [r.basal[e], ...r.u[e]].forEach((v, i) => {
          const q = v / [o.basal[e], ...o.u[e]][i]! - 1;
          expect(q, `${e} ${i}`).toBeGreaterThan(-x.respuesta[0]);
          expect(q, `${e} ${i}`).toBeLessThan(x.respuesta[1]);
        });
    });
});
