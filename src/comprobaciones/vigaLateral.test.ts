/**
 * CO2-o (`docs/fem3d/comprobaciones.md` §8.64): la flexión lateral de las vigas de hormigón.
 * - la sección esviada con armadura distinta arriba y abajo, frente a una integración por fibras en Python
 *   (`validacion/co/oraculo_viga_esviada.py`), y con armadura simétrica, la de los pilares;
 * - las filas de un vano: aparecen con flexión lateral que cuenta, crecen con ella y no cambian las demás;
 * - una viga de borde a la que empuja un forjado inclinado se comprueba, y el armado propuesto cumple.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { AGOTAMIENTO, comprobarVigas } from "./vigas.ts";
import { momentoConSigno, momentoEsviado, superficieDosSignos, superficieEsviada, type SeccionEsviada } from "./comprobar/flexionEsviada.ts";
import { cortanteLateral, superficieViga, usoLateral } from "./comprobar/vigaLateral.ts";
import { demandasViga } from "./demandas/vigas.ts";
import { LATERAL_MINIMO, RecogerInteraccion } from "./demandas/interaccion.ts";
import { calcRcShear } from "./concreta/lib/calculations/rcBeams.ts";
import { armadoViga } from "./armado.ts";
import { comprobarVano } from "./comprobar/vigas.ts";
import { cercoTorsion, torsionRC } from "./comprobar/torsion.ts";
import type { DemandasVano, DemandasViga, DemandasZona } from "./demandas/vigas.ts";

type Grupos = [number, number][];
const ORACULO = JSON.parse(readFileSync(join(import.meta.dirname, "__fixtures__", "oraculo-viga-esviada.json"), "utf8")) as { seccion: { b: number; h: number; fck: number; c: number; cerco: number; inf: Grupos; sup: Grupos }; N: number; My: number; Mz: number; MRd: number }[];
const cara = (g: Grupos) => (g.length === 1 ? { n: g[0]![0], diametro: g[0]![1] } : { n: 0, diametro: 0, grupos: g.map(([n, diametro]) => ({ n, diametro })) });

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

describe("la sección a flexión esviada", () => {
  it.each(ORACULO.map((x, i) => [i, x] as const))("caso %i, como la integración por fibras", (_, x) => {
    const s = x.seccion;
    const sup = superficieViga(s, { recubrimiento: s.c, fyk: 500 }, { inferior: cara(s.inf), superior: cara(s.sup), cercos: { diametro: s.cerco, separacion: 150 } });
    const MRd = momentoConSigno(sup, x.N, x.My, x.Mz)!;
    // Lo interpolado queda por dentro de la superficie
    expect(MRd / x.MRd).toBeGreaterThan(0.985);
    expect(MRd / x.MRd).toBeLessThan(1.003);
  });

  it("con la armadura simétrica es la de los pilares, para los dos signos", () => {
    const barras = [-1, 1].flatMap((v) => [-1, 0, 1].map((w) => ({ v: 100 * v, w: 110 * w, area: 201 })));
    const s: SeccionEsviada = { b: 300, h: 300, barras, fcd: 20, fyd: 434.8, epsC2: 0.002, epsCu: 0.0035, nExp: 2 };
    const [a, b] = [superficieEsviada(s), superficieDosSignos(s)];
    for (const N of [-100, 0, 300])
      for (const [my, mz] of [[1, 0], [1, 0.3], [1, 1], [0.2, 1]] as const) {
        const m = momentoEsviado(a, N, my, mz)!;
        expect(momentoConSigno(b, N, my, mz)! / m).toBeCloseTo(1, 9);
        expect(momentoConSigno(b, N, -my, mz)! / m).toBeCloseTo(1, 9);
      }
  });

  it("de lado, el cortante de la sección girada", () => {
    const c = cortanteLateral({ b: 300, h: 500, fck: 25 }, { recubrimiento: 30, fyk: 500 }, { inferior: { n: 4, diametro: 20 }, superior: { n: 2, diametro: 12 }, cercos: { diametro: 8, separacion: 200, ramas: 4 } });
    // Dos ramas de Ø8 cada 200, z = 0,9·(300 − 30 − 8 − 10) y cot θ = 2
    expect(c.VRds).toBeCloseTo((((2 * Math.PI * 16) / 200) * 0.9 * 252 * (500 / 1.15) * 2) / 1000, 0);
    expect(c.resiste).toBe(Math.max(c.VRdc, Math.min(c.VRds, c.VRdmax)));
  });
});

/** Un porche: viguetas horizontales hasta y = 5 y un faldón al 30 % que empuja a la viga V2 (de la prueba de uso «casa 1»). */
function porche(): ModeloFisico {
  const viga = (id: string, a: [number, number], b: [number, number]) => ({ id, planta: "N1", puntos: [a, b] as [[number, number], [number, number]], seccion: "S" });
  return {
    plantas: [{ id: "N1", altura: null }, { id: "Cim", altura: 5 }],
    materiales: [{ id: "HA-30", tipo: "hormigon", fck: 30 }],
    secciones: [{ id: "S", material: "HA-30", forma: "rectangular", b: 0.3, h: 0.3 }],
    pilares: ([[0, 0], [7, 0], [0, 6], [7, 6]] as const).map(([x, y], i) => ({ id: `P${i + 1}`, x, y, desde: "Cim", hasta: "N1", seccion: "S" })),
    vigas: [viga("V1", [0, 0], [7, 0]), viga("V2", [0, 6], [7, 6]), viga("V3", [0, 0], [0, 6]), viga("V4", [7, 0], [7, 6])],
    losas: [{ id: "L1", planta: "N1", contorno: [[0, 0], [7, 0], [7, 6], [0, 6]], espesor: 0.2, material: "HA-30", plano: [{ x: 0, y: 0 }, { x: 0, y: 6, dz: 1.8 }] }],
    casos: [{ id: "G", nombre: "Peso propio", pesoPropio: true, accion: { tipo: "G" } }, { id: "Q", nombre: "Uso", accion: { tipo: "Q", psi: "uso-A" } }],
    cargas: [{ tipo: "superficie", id: "q", caso: "Q", planta: "N1", losa: "L1", q: [0, 0, -2] }],
  };
}

describe("una viga de borde a la que empuja un faldón", () => {
  it("se comprueba en las dos direcciones, y lo propuesto cumple", () => {
    const f = porche();
    const c = compilar(f);
    if (!c.valido) throw new Error(JSON.stringify(c.diagnosticos));
    const r = calcular(c.modelo);
    if (!r.valido) throw new Error("cálculo");
    const q = new Consultas(f, c, r.casos, {}, r.modal);
    const v = comprobarVigas(q, undefined, undefined, { proponer: true, filas: true });
    if (!v.valido) throw new Error(JSON.stringify(v.diagnosticos));
    const v1 = v.valor.vigas.find((x) => x.viga === "V1")!.vanos[0]!;
    expect(v.diagnosticos.find((x) => x.codigo === "comprobacion/viga-flexion-lateral")?.ids).toContain("V1");
    expect(v1.pendientes).toEqual([]);
    expect(v1.cumple).toBe(true);
    // Las filas de las dos direcciones pueden mandar, como cualquier otra que dependa de los esfuerzos
    const dos = v1.filas!.filter((x) => /-esviada$|\/cortante-esviado$|\/cortante-lateral-biela$/.test(x.id));
    expect(dos.length).toBeGreaterThan(0);
    for (const x of dos) expect(AGOTAMIENTO.test(x.id), x.id).toBe(true);
    expect(v1.aprovechamiento!).toBeGreaterThanOrEqual(Math.max(...dos.map((x) => x.aprovechamiento ?? Infinity)));
    expect(v1.filas!.some((x) => /-esviada$/.test(x.id))).toBe(true);
    expect(v1.filas!.some((x) => /cortante-esviado$/.test(x.id))).toBe(true);
    // Las demandas guardan lo que manda: ningún punto del vano gasta más que las filas
    const d = demandasViga(q, "V1");
    if (!d.valido) throw new Error("demandas");
    const a = v1.armado!;
    for (const z of d.valor.vanos[0]!.zonas) {
      if (!(z.interaccion!.mz!.valor > LATERAL_MINIMO)) continue;
      const sup = superficieViga({ b: 300, h: 300, fck: 30 }, { recubrimiento: 30, fyk: 500 }, { inferior: z.zona === "centro" && a.refuerzoInferior ? { n: 0, diametro: 0, grupos: [a.inferior, a.refuerzoInferior] } : a.inferior, superior: (z.zona === "inicio" ? a.superiorInicio : z.zona === "fin" ? a.superiorFin : undefined) ?? a.superior, cercos: a.cercos });
      const filas = v1.filas!.filter((x) => x.zona === z.zona && /-esviada$/.test(x.id));
      if (!filas.length || a.refuerzoInicio || a.refuerzoFin) continue;
      const [N, , , , My, Mz] = z.interaccion!.mz!.esfuerzos as number[];
      expect(Math.max(...filas.map((x) => x.aprovechamiento ?? Infinity))).toBeGreaterThanOrEqual(usoLateral(sup, N!, My!, Mz!).u - 1e-3);
    }
  });
});

/** Auditoría del 2026-12-25 (§8.64): lo que quedaba del lado inseguro en el cortante y la torsión. */
describe("el cortante lateral con tracción y con torsión", () => {
  const datos = { fyk: 500, recubrimiento: 30, phiEf: 2, exposicion: "XC2", flechaActiva: 400 };
  const ARMADO = armadoViga({ inferior: { n: 4, diametro: 16 }, superior: { n: 4, diametro: 16 }, cercos: { diametro: 6, separacion: 250 }, piel: { n: 4, diametro: 12 } } as Parameters<typeof armadoViga>[0], datos as Parameters<typeof armadoViga>[1]);

  /** Un vano con las tres zonas iguales y estas combinaciones en cada una, recogidas como en las demandas. */
  function vano(estados: Record<string, number[]>): DemandasVano {
    const de = (f: (e: number[]) => number) => {
      const [comb, e] = Object.entries(estados).reduce((m, x) => (f(x[1]) > f(m[1]) ? x : m));
      return { valor: f(e), s: 0, comb, esfuerzos: e };
    };
    const r = new RecogerInteraccion(false, false);
    for (const [comb, e] of Object.entries(estados)) r.punto(0, comb, e, null);
    const negativo = de((e) => -e[4]!);
    const cp = { valor: 0, s: 0, comb: "CP", esfuerzos: [0, 0, 0, 0, 0, 0] };
    const zona = (z: DemandasZona["zona"]): DemandasZona => ({ zona: z, desde: 0, hasta: 1, positivo: de((e) => e[4]!), negativo: { ...negativo, valor: -negativo.valor }, cortante: de((e) => Math.abs(e[2]!)), torsion: de((e) => Math.abs(e[3]!)), cpPositivo: cp, cpNegativo: cp, interaccion: r.valor() });
    return { indice: 0, desde: 0, hasta: 3, apoyos: ["A", "B"], zonas: [zona("inicio"), zona("centro"), zona("fin")], flecha: null, torsionEquilibrio: true } as unknown as DemandasVano;
  }
  const viga = (b: number, h: number) => ({ viga: "V", seccion: { id: "s", material: "H", forma: "rectangular", b: b / 1000, h: h / 1000 }, material: { id: "H", tipo: "hormigon", fck: 30 }, axilSinValor: false }) as unknown as DemandasViga;
  const comprobar = (b: number, h: number, estados: Record<string, number[]>) => comprobarVano(viga(b, h), vano(estados), ARMADO).filas.filter((x) => x.zona === "centro");
  const uso = (filas: ReturnType<typeof comprobar>, id: string) => filas.find((x) => x.id === `centro/${id}`)!.aprovechamiento;

  it("no descarta una combinación con tracción ni la que tracciona la otra cara", () => {
    const r = new RecogerInteraccion(false, false);
    r.punto(0, "A", [0, 10, 50, 0, 5, 3], null);
    r.punto(0, "B", [0, 9, 49, 0, -5, 3], null);
    r.punto(0, "C", [80, 8, 48, 0, 5, 3], null);
    expect(r.valor().cortantes.map((x) => x.comb).sort()).toEqual(["A", "B", "C"]);
  });

  it("la tracción baja lo que resiste el hormigón, y el conjunto no da menos que cada combinación suelta", () => {
    const g = { b: 300, h: 900, fck: 30 };
    const z = { inferior: { n: 4, diametro: 16 }, superior: { n: 4, diametro: 16 }, cercos: { diametro: 6, separacion: 250 } };
    const [sin, con] = [0, 100].map((N) => cortanteLateral(g, { recubrimiento: 30, fyk: 500 }, z, N));
    // 0,15·σcp·bw·d, con d = 300 − 30 − 6 − 8
    expect(sin!.VRdc - con!.VRdc).toBeCloseTo((0.15 * (100e3 / (300 * 900)) * 900 * 256) / 1000, 6);
    const estados = { A: [0, 60, 80, 0, 40, 5], B: [0, 58, 79, 0, -40, 5], C: [200, 59, 78, 0, 40, 5] };
    const u = (e: Record<string, number[]>) => uso(comprobar(300, 900, e), "cortante-esviado");
    const juntas = u(estados);
    for (const [k, e] of Object.entries(estados)) expect(juntas, k).toBeGreaterThanOrEqual(u({ [k]: e }) - 1e-9);
    expect(u({ C: estados.C })).toBeGreaterThan(u({ A: estados.A }));
  });

  it("con torsión, los cercos y la biela llevan el cortante de las dos direcciones", () => {
    for (const [b, h] of [[300, 300], [600, 300], [300, 900]] as const) {
      const [T, Vy, Vz] = [4, 30, 30];
      const filas = comprobar(b, h, { A: [0, Vy, Vz, T, 20, 5] });
      const z = { inferior: { n: 4, diametro: 16 }, superior: { n: 4, diametro: 16 }, cercos: { diametro: 6, separacion: 250 } };
      const y = cortanteLateral({ b, h, fck: 30 }, { recubrimiento: 30, fyk: 500 }, z);
      const A = (Math.PI * 9) / 250;
      const v = calcRcShear({ b, d: h - 44, fck: 30, fcd: 20, fyd: 500 / 1.15, As: 804, Asw: 2 * A, hasStirrups: true });
      const t = torsionRC({ b, h, fck: 30, fyk: 500, cPrima: 44 })!;
      expect(uso(filas, "torsion-biela")).toBeCloseTo(T / t.TRdMax + Math.hypot(Vz / v.VRdmax, Vy / y.VRdmax), 3);
      const cercos = uso(filas, "torsion-cercos");
      expect(cercos).toBeCloseTo(cercoTorsion(t, T) / A + Math.hypot(Vz / v.VRds, Vy / y.VRds), 2);
      // Nunca menos que lo que pide cada rama en su dirección
      expect(cercos).toBeGreaterThanOrEqual(cercoTorsion(t, T) / A + Vy / y.VRds - 1e-2);
    }
  });

  it("si la tracción agota la sección, falla sin quedarse en NaN", () => {
    const filas = comprobar(300, 300, { A: [2000, 30, 30, 10, 20, 5] });
    for (const f of filas) expect(Number.isNaN(f.aprovechamiento), f.id).toBe(false);
    expect(filas.find((x) => x.id === "centro/torsion-longitudinal")!.estado).toBe("fail");
    expect(filas.find((x) => x.id === "centro/inf-esviada")!.estado).toBe("fail");
  });
});
