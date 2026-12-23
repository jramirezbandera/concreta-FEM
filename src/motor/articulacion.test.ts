/**
 * Fase MD3: la restricción «articulacion» (el esclavo descansa en su maestro sin pasarle momento).
 * Frente a OpenSeesPy (equalDOF 1, 2, 3 y el giro de su eje), con brazo frente a la misma unión por un enlace rígido, las
 * fuerzas nodales con su equilibrio y los cortes.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { MODELOS_ARTICULACION } from "../../validacion/md3/articulacion.ts";
import { erroresFuerzasNodales } from "../../validacion/e5/fuerzasNodales.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { casosValidos, errorPorGrupos } from "../pruebas/comparar.ts";
import { carga, Constructor, seccionRectangular } from "../pruebas/constructor.ts";
import { calcular } from "./calcular.ts";
import { FuerzasNodales } from "./fuerzasNodales.ts";
import type { ModeloAnalitico, Vec3 } from "./modelo.ts";

const oraculo = JSON.parse(readFileSync(join(import.meta.dirname, "__fixtures__", "opensees-md3.json"), "utf8")) as Record<string, Record<string, { u: number[]; reacciones: number[] }>>;

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

describe("la articulación", () => {
  for (const [nombre, fabrica] of Object.entries(MODELOS_ARTICULACION))
    for (const solver of ["nucleo", "perfil"] as const)
      it(`${nombre} (${solver}): u y reacciones a ≤ 1e-10 de OpenSees`, () => {
        const m = fabrica();
        for (const c of casosValidos(calcular(m, { solver }))) {
          const ref = oraculo[nombre]![c.id]!;
          expect(errorPorGrupos(c.u, ref.u), `${c.id} u`).toBeLessThan(1e-10);
          expect(errorPorGrupos(c.reacciones, ref.reacciones, (m.apoyos ?? []).map((a) => a.nudo)), `${c.id} R`).toBeLessThan(1e-10);
          expect(c.equilibrio.fuerzas).toBeLessThan(1e-12);
          expect(c.equilibrio.momentos).toBeLessThan(1e-12);
        }
      });

  for (const [nombre, fabrica] of Object.entries(MODELOS_ARTICULACION))
    it(`${nombre}: Σg = P + R + C en cada nudo, y en la articulación, fuerza y el momento según su eje`, () => {
      const m = fabrica();
      const [elemento, nudo] = erroresFuerzasNodales(m);
      expect(elemento).toBeLessThan(1e-12);
      expect(nudo).toBeLessThan(1e-9);
      const casos = casosValidos(calcular(m));
      for (const f of new FuerzasNodales(m).restricciones(casos))
        m.restricciones!.forEach((r, i) => {
          if (r.tipo !== "articulacion") return;
          // El momento, sólo según el eje (nada sin él)
          const M = [...f.get(i)!.subarray(9, 12)];
          for (let k = 0; k < 3; k++) if (!r.eje?.[k]) expect(Math.abs(M[k]!)).toBeLessThan(1e-10);
        });
    });

  it("con un eje oblicuo: el modelo girado da los resultados girados", () => {
    const a = 0.6435011087932844;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const g = (v: ArrayLike<number>, i = 0): Vec3 => {
      const [x, y, z] = [v[i]!, v[i + 1]!, v[i + 2]!];
      // alrededor de z y luego de x
      const [x1, y1] = [c * x - s * y, s * x + c * y];
      return [x1, c * y1 - s * z, s * y1 + c * z];
    };
    const m = MODELOS_ARTICULACION.correa!();
    const e = [true, true, true, true, true, true] as const;
    const base = { ...m, apoyos: m.apoyos!.map((x) => ({ ...x, coartados: e })) };
    const girado: ModeloAnalitico = {
      ...base,
      nudos: base.nudos.map((n) => ((p) => ({ ...n, x: p[0], y: p[1], z: p[2] }))(g([n.x, n.y, n.z]))),
      barras: base.barras!.map((b) => ({ ...b, vz: g(b.vz!) })),
      restricciones: base.restricciones!.map((r) => ({ ...r, eje: g(r.eje!) })),
      casos: base.casos.map((k) => ({ ...k, nodales: k.nodales!.map((f) => ({ ...f, f: [...g(f.f), ...g(f.f, 3)] as unknown as typeof f.f })) })),
    };
    const [p, q] = [casosValidos(calcular(base)), casosValidos(calcular(girado))];
    p.forEach((k, i) => {
      const esperado = Array.from({ length: k.u.length / 3 }, (_, j) => g(k.u, 3 * j)).flat();
      expect(errorPorGrupos(q[i]!.u, esperado)).toBeLessThan(1e-11);
    });
  });

  it("un eje que no vale es un error", () => {
    const m = MODELOS_ARTICULACION.correa!();
    for (const eje of [[0, 0, 0], [1, 0], [Number.NaN, 0, 1]])
      expect(calcular({ ...m, restricciones: [{ ...m.restricciones![0]!, eje: eje as unknown as Vec3 }] }).diagnosticos.map((d) => d.codigo)).toContain("restriccion/eje-no-valido");
  });

  it("con brazo, lo mismo que por un enlace rígido y una articulación sin él", () => {
    const montar = (partida: boolean) => {
      const m = new Constructor();
      const s = seccionRectangular(0.3, 0.4);
      const [a, b] = [m.nudo(0, 0, 0), m.nudo(0, 0, 3)];
      m.apoyo(a);
      m.barra(a, b, s, [1, 0, 0]);
      const [x, y] = [m.nudo(0.3, -0.2, 3.4), m.nudo(4, 1, 3.4)];
      if (partida) {
        const e = m.nudo(0.3, -0.2, 3.4);
        m.enlace(b, [e]);
        m.articulacion(e, [x]);
      } else m.articulacion(b, [x]);
      m.barra(x, y, s, [0, 0, 1]);
      m.apoyo(y);
      m.caso("C", [carga(x, { fx: 3, fz: -10, my: 2 }), carga(b, { fy: 4 })]);
      return m.modelo();
    };
    const [u, v] = [casosValidos(calcular(montar(false)))[0]!.u, casosValidos(calcular(montar(true)))[0]!.u];
    for (let i = 0; i < 24; i++) expect(Math.abs(u[i]! - v[i]!)).toBeLessThan(1e-14);
    expect(erroresFuerzasNodales(montar(false))[1]).toBeLessThan(1e-9);
  });
});
