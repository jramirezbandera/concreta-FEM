/**
 * Fase LI, criterio 4 (`docs/fem3d/losas-inclinadas.md` §6): la cubierta a dos aguas al 30 % de
 * `validacion/li/oraculo.ts`, sin vigas y con ellas, frente a OpenSeesPy 3.8
 * (`validacion/li/oraculo_cubierta.py`: los mismos nudos, ya en su plano, con ASDShellQ4 en vez de la
 * DKMQ24 del motor). Los desplazamientos de todos los nudos y las reacciones de los apoyos, en fuerza y
 * en momento, frente al mayor de cada caso: a ≤ 0,5 % con las cargas horizontales y a ≤ 1,5 % bajo las
 * puntuales verticales, que es lo que se separan los dos elementos en la misma cubierta horizontal (el
 * control, en el mismo fichero): la pendiente no añade diferencia.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { MODELOS_ORACULO, OPCIONES_ORACULO } from "../../validacion/li/oraculo.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { casosValidos } from "../pruebas/comparar.ts";
import { valido } from "../pruebas/metamorficasFisicas.ts";
import { compilar } from "./compilar.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const oraculo = JSON.parse(readFileSync(join(import.meta.dirname, "__fixtures__", "opensees-li.json"), "utf8")) as Record<string, Record<string, { u: number[]; reacciones: number[] }>>;

/** La mayor diferencia de las componentes `comp` (de cada 6), entre el mayor valor de esas componentes. */
function error(a: ArrayLike<number>, b: readonly number[], comp: readonly number[]): number {
  let [dif, escala] = [0, 0];
  for (let i = 0; i < b.length; i++) {
    if (!comp.includes(i % 6)) continue;
    dif = Math.max(dif, Math.abs(a[i]! - b[i]!));
    escala = Math.max(escala, Math.abs(b[i]!));
  }
  return dif / escala;
}

/** Por caso, el error de los desplazamientos, de las fuerzas de reacción y de sus momentos. */
function errores(nombre: string): Record<string, number[]> {
  const r = valido(compilar(MODELOS_ORACULO[nombre]!(), OPCIONES_ORACULO));
  const casos = casosValidos(calcular(r.modelo));
  return Object.fromEntries(
    r.modelo.casos.map((caso, k) => {
      const o = oraculo[nombre]![caso.id]!;
      expect(o.u.length).toBe(6 * r.modelo.nudos.length);
      const reacciones = r.modelo.apoyos!.flatMap((a) => Array.from(casos[k]!.reacciones.subarray(6 * a.nudo, 6 * a.nudo + 6)));
      const e = [error(casos[k]!.u, o.u, [0, 1, 2]), error(reacciones, o.reacciones, [0, 1, 2]), error(reacciones, o.reacciones, [3, 4, 5])];
      if (process.env.MEDIR) console.log(nombre, caso.id, e.map((x) => (100 * x).toFixed(3) + " %").join("  "));
      return [caso.id, e];
    }),
  );
}

describe("LI1: la cubierta a dos aguas frente a OpenSeesPy", () => {
  for (const vigas of ["sin-vigas", "con-vigas"]) {
    it(`${vigas}: como la misma cubierta horizontal, que es lo que separa a los dos elementos`, () => {
      const [inclinada, plana] = [errores(vigas), errores(`plana-${vigas}`)];
      for (const [caso, e] of Object.entries(inclinada)) {
        // Con las cargas horizontales, todo a ≤ 0,5 %. Con las puntuales verticales, las fuerzas de reacción a
        // ≤ 0,5 %, y la flecha bajo la carga y los momentos de los pilares, a ≤ 1,5 %: lo mismo que en horizontal
        // (medido: 0,86 y 1,23 % la inclinada; 1,04 y 1,19 % la horizontal)
        const tope = caso === "V" ? [15e-3, 5e-3, 15e-3] : [5e-3, 5e-3, 5e-3];
        e.forEach((x, i) => {
          expect.soft(x, `${caso} ${i}`).toBeLessThan(tope[i]!);
          // La pendiente no añade nada: a lo sumo 0,2 puntos más que en horizontal
          expect.soft(x, `${caso} ${i} frente a la horizontal`).toBeLessThan(plana[caso]![i]! + 2e-3);
        });
      }
    });
  }
});

describe("LI2: la rampa entre dos plantas frente a OpenSeesPy", () => {
  for (const nombre of ["rampa", "rampa-pilares", "rampa-vigas"]) {
    it(`${nombre}: desplazamientos y reacciones`, () => {
      for (const [caso, e] of Object.entries(errores(nombre))) {
        // Bajo las puntuales verticales, como en la cubierta: las fuerzas de reacción a ≤ 0,5 %, y la flecha
        // bajo la carga y los momentos, a ≤ 1,5 % (medido: ≤ 1,02 y 1,09 %). Con las horizontales, todo a ≤ 1 %
        // (medido: ≤ 0,52 % en desplazamientos y ≤ 0,83 % en reacciones, con los pilares partidos)
        const tope = caso === "V" ? [15e-3, 5e-3, 15e-3] : [1e-2, 1e-2, 1e-2];
        e.forEach((x, i) => expect.soft(x, `${caso} ${i}`).toBeLessThan(tope[i]!));
      }
    });
  }
});
