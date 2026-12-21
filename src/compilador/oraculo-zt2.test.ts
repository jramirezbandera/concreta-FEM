/**
 * Fase ZT2 (`docs/fem3d/comprobaciones.md` §8.49): los muros sobre su zapata corrida de
 * `validacion/zt/oraculo.ts` frente a OpenSeesPy 3.8 (`validacion/zt/oraculo_corrida_terreno.py`: ASDShellQ4 en
 * lugar de la DKMQ24, y el terreno puesto allí punto a punto, no con las rigideces 6×6 del compilador).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { modeloOraculo, OPCIONES_ORACULO } from "../../validacion/zt/oraculo.ts";
import { modeloLosa, modeloMuelles, momentos, OPCIONES as OPCIONES_NUCLEO } from "../../validacion/zt/oraculo_nucleo.ts";
import { resolver } from "../../validacion/zt/comun.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { compilar } from "./compilar.ts";
import { Consultas } from "./consultas.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const oraculo = JSON.parse(readFileSync(join(import.meta.dirname, "__fixtures__", "opensees-zt2.json"), "utf8")) as Record<string, { muros: Record<string, number[][]>; presion: [number, number]; fz: number }>;

describe("los muros sobre su zapata corrida frente a OpenSeesPy", () => {
  it("el asiento y los giros de la base, la presión y la carga", () => {
    const f = modeloOraculo();
    const c = compilar(f, OPCIONES_ORACULO);
    if (!c.valido) throw new Error("no compila");
    const r = calcular(c.modelo);
    if (!r.valido) throw new Error("no calcula");
    const q = new Consultas(f, c, r.casos, OPCIONES_ORACULO, r.modal);
    f.casos.forEach((caso, k) => {
      const o = oraculo[caso.id]!;
      const u = r.casos[k]!.u;
      // El giro a traves del muro (el que lleva la excentricidad): rx en M2, que va por X, y ry en M1. El otro
      // es el de su plano, que en la ASDShellQ4 no tiene casi rigidez
      const traves = { M1: 2, M2: 1 } as Record<string, number>;
      const ns = Object.entries(o.muros);
      const escala = Math.max(...ns.flatMap(([, x]) => x.map((y) => Math.abs(y[0]!))));
      const giro = Math.max(...ns.flatMap(([id, x]) => x.map((y) => Math.abs(y[traves[id]!]!))));
      const peor = [0, 0];
      let [N, max, min] = [0, -Infinity, Infinity];
      for (const [id, x] of ns) {
        const d = traves[id]!;
        c.mapeo.terrenoMuros![id]!.tramos[0]!.nudos.forEach((n, i) => {
          peor[0] = Math.max(peor[0]!, Math.abs(u[6 * n + 2]! - x[i]![0]!) / escala);
          peor[1] = Math.max(peor[1]!, Math.abs(u[6 * n + 2 + d]! - x[i]![d]!) / giro);
        });
        const t = q.terrenoMuro(id);
        if (!t.valido) throw new Error("sin terreno");
        N += t.valor.N[k]!;
        const np = t.valor.puntos.length;
        for (let i = 0; i < np; i++) {
          const p = -t.valor.balasto * t.valor.uz[k * np + i]!;
          [max, min] = [Math.max(max, p), Math.min(min, p)];
        }
      }
      expect(peor[0]).toBeLessThan(0.01);
      expect(peor[1]).toBeLessThan(0.015);
      expect(Math.abs(N - o.fz)).toBeLessThan(1e-5 * 1000);
      // Los puntos del oráculo son de Gauss, dentro de la zapata: sus extremos no pasan de los del borde
      expect(max).toBeGreaterThan(o.presion[0] - 0.02 * Math.abs(o.presion[0]));
      expect(min).toBeLessThan(o.presion[1] + 0.02 * Math.abs(o.presion[0]));
    });
  });
});

describe("el momento de la base de un núcleo cerrado sobre su zapata corrida (ZT2-1)", () => {
  const o = JSON.parse(readFileSync(join(import.meta.dirname, "__fixtures__", "opensees-zt2-nucleo.json"), "utf8")) as Record<string, { M: number[] }>;
  // OpenSees da la fuerza sobre la lámina; el perfil de la base, la del muro: el signo contrario
  const externo = ["G", "W"].map((c) => o[c]!.M.map((x) => -x));

  it("la zapata mallada como losa: el motor, a ≤ 0,07 kN·m/m de OpenSeesPy", () => {
    momentos(resolver(modeloLosa(), OPCIONES_NUCLEO).q).forEach((ms, k) => ms.forEach((x, i) => expect(Math.abs(x - externo[k]![i]!), `caso ${k}, T${i + 1}`).toBeLessThan(0.07)));
  });

  it("como muelles y barra, la del modelo del cálculo: a ≤ 0,75 kN·m/m (alta con carga vertical, baja con viento)", () => {
    momentos(resolver(modeloMuelles(), OPCIONES_NUCLEO).q).forEach((ms, k) => ms.forEach((x, i) => expect(Math.abs(x - externo[k]![i]!), `caso ${k}, T${i + 1}`).toBeLessThan(0.75)));
  });
});
