/**
 * Fase MU4 (`docs/fem3d/muros.md` §6, criterios 4 y 5, y §11): la zapata corrida de los muros.
 *
 * - Frente al oráculo independiente `validacion/mu/oraculo_corrida.py` (Python sin dependencias; el
 *   JSON congelado lo escribe ese script): el terreno, la presión de cálculo, cada vuelo (rígido o
 *   flexible), el arranque del muro y su tirante con el reparto uniforme, y la descarga de una
 *   centradora.
 * - Las demandas, frente a la solución cerrada del muro suelto (por metro, N = q + γ·t·H; con el
 *   viento, H = w y M = w·H hacia la derecha) y a las reacciones: lo que recibe la zapata es todo lo
 *   que llega a los apoyos del muro, también con un pilar que arranca en él (que no lleva aislada).
 * - La medianera: el reparto uniforme pide el armado del muro y un forjado que lo sujete; con
 *   centradoras, la estática a mano, y lo que descargan llega a la zapata del pilar interior.
 * - Lo propuesto cumple y con 5 cm menos de vuelo no.
 * - El dato: sus errores, y que sigue al muro y al pilar renombrados.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { comprobarArmado, seguirMuros, seguirZapatas } from "../agente/armaduraBase.ts";
import type { Situacion } from "../combinaciones/generador.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { consultasCorrida, MEDIANERA, medianera, MURO_SUELTO, muroConPilar, muroSuelto, NUCLEO_U, nucleoU, OBRA_CORRIDA, PILAR_EN_MURO } from "../../validacion/mu/modelosCorrida.ts";
import { corridaCompleta, erroresZapataCorrida, vuelosDeTramo, type CorridaCompleta, type ZapataCorrida } from "./armadoCorridas.ts";
import type { ArmadoMuro } from "./armadoMuros.ts";
import { capacidadFranja } from "./comprobar/muros.ts";
import { datosZapata } from "./comprobar/zapatas.ts";
import { geometriaComun, resultanteComun } from "./corridaComun.ts";
import { arranqueDeMuro, comprobarCorrida, demandasCorrida, integralPresion, presionCorrida, seccionCorrida, type ComprobacionCorrida, type DemandasCorrida, type EntornoCorrida } from "./corridas.ts";
import { comprobarZapatas } from "./zapatas.ts";

const RAIZ = join(import.meta.dirname, "..", "..");

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));
});

interface CasoOraculo {
  id: string;
  t: number;
  vi: number;
  vd: number;
  h: number;
  N: number;
  M: number;
  H: number;
  modo: "lineal" | "uniforme" | "centradoras";
  fck: number;
  fyk: number;
  rec: number;
  phi: number;
  sep: number;
  tension: number;
  gamma: number;
  mu: number;
  tierras: [number, number];
  Hs?: number;
  vuelco?: number;
  qb: number;
  deslizamiento: number;
  despega: number;
  levantamiento?: number;
  cuelga?: number;
  arranque?: number;
  tirante?: number;
  luz?: number;
  Q?: number;
  [fila: string]: unknown;
}

interface SolidoOraculo {
  id: string;
  t: number;
  v: number;
  h: number;
  L: number;
  N: number;
  ML: number;
  MT: number;
  sismo: boolean;
  tension: number;
  gamma: number;
  tierras: number;
  levantamiento?: number;
  vuelco?: number;
  q?: number | null;
}

interface ComunOraculo {
  id: string;
  t: number;
  vuelo: number;
  h: number;
  tramos: [number, number, number, number, number, number, number, number, number, number][];
  sismo: boolean;
  tension: number;
  mu: number;
  phi: number;
  sep: number;
  phis: number | null;
  seps: number;
  Lu: number;
  Ln: number;
  luz: number;
  N: number;
  Qu: number;
  Qn: number;
  levantamiento?: number;
  vuelco_u?: number;
  vuelco_n?: number;
  qb?: number;
  deslizamiento?: number;
  q?: number;
  tirante?: number;
  flexion?: number;
  interior?: number;
  interior_masa?: number;
}

const { casos, solidos, comunes } = JSON.parse(readFileSync(join(RAIZ, "validacion", "mu", "oraculo-corrida.json"), "utf8")) as { casos: CasoOraculo[]; solidos: SolidoOraculo[]; comunes: ComunOraculo[] };

const ARMADO_MURO: ArmadoMuro = { vertical: { izquierda: { diametro: 16, separacion: 150 }, derecha: { diametro: 12, separacion: 200 } }, horizontal: { izquierda: { diametro: 10, separacion: 200 }, derecha: { diametro: 10, separacion: 200 } } };

/** Unas demandas de mentira: un tramo de 1 m con una ventana y una combinación de cada grupo, con las cargas del caso en la cara inferior. */
function sintetica(c: CasoOraculo): DemandasCorrida {
  const porCaso = Float64Array.of(c.N, c.M - c.h * c.H, c.H);
  const comb = (id: string, situacion: Situacion) => ({ id, situacion, factores: Float64Array.of(1) });
  return {
    muro: "W",
    planta: "P0",
    espesor: c.t,
    material: { id: "HA", tipo: "hormigon", fck: c.fck },
    z: 0,
    tramos: [{ tramo: 0, s0: 0, largo: 1, A: [0, 0], u: [1, 0], valido: true, ventanas: [{ desde: 0, hasta: 1, porCaso }], entre: () => porCaso, entero: Float64Array.of(porCaso[0]!, porCaso[1]!, porCaso[2]!, 0, 0), huecos: [], alturaSujeta: c.Hs ?? null }],
    pilares: [],
    geo: [comb("GEO-1", "GEO")],
    elu: [comb("ELU-1", "ELU-PT")],
    cp: [],
    cargas: (v, h, cs) => cs.map((x) => ({ comb: x.id, situacion: x.situacion, N: v[0]!, M: v[1]! + h * v[2]!, H: v[2]! })),
    enteras: (v, h, cs) => cs.map((x) => ({ comb: x.id, situacion: x.situacion, N: v[0]!, M: v[1]! + h * v[2]!, H: v[2]!, ML: v[3]! })),
    partes: (v, _n, cs) => cs.map((x) => ({ comb: x.id, situacion: x.situacion, estatica: Array.from(v), sismo: null })),
    escalar: (v, cs) => cs.map((x) => ({ comb: x.id, situacion: x.situacion, valores: [v[0]!] })),
    nb: 1,
  };
}

function comprobarCaso(c: CasoOraculo): ComprobacionCorrida {
  const z: CorridaCompleta = {
    ...(c.vi === 0 ? { lindero: "izquierda" as const } : c.vd === 0 ? { lindero: "derecha" as const } : {}),
    vueloIzquierda: c.vi,
    vueloDerecha: c.vd,
    h: c.h,
    ...(c.modo === "centradoras" ? { centradoras: { PI: { b: 0.4, h: 0.6, armado: { inferior: { n: 3, diametro: 16 }, superior: { n: 3, diametro: 16 }, cercos: { diametro: 8, separacion: 200 } } } } } : { reparto: c.modo }),
    tierras: { izquierda: c.tierras[0], derecha: c.tierras[1] },
    inferior: { transversal: { diametro: c.phi, separacion: c.sep }, longitudinal: { diametro: 12, separacion: 200 } },
  };
  const d = datosZapata(c.fck, { fyk: c.fyk, recubrimientoZapatas: c.rec }, { tensionAdmisible: c.tension, pesoEspecifico: c.gamma, rozamiento: c.mu }, 0);
  const E: EntornoCorrida = { punto: () => [0.5, -(c.luz ?? 0)], arranque: (_t, s) => arranqueDeMuro(ARMADO_MURO, { fyk: c.fyk }, c.fck, 0)(s) };
  return comprobarCorrida(sintetica(c), z, d, E);
}

describe("MU4: frente al oráculo independiente", () => {
  const fila = (r: ComprobacionCorrida, id: string) => r.filas.find((f) => f.id === id);
  it("el terreno: la presión, el vuelco y el deslizamiento", () => {
    for (const c of casos) {
      const r = comprobarCaso(c);
      const W = (25 * (c.t + c.vi + c.vd) * c.h + c.gamma * (c.tierras[0] * c.vi + c.tierras[1] * c.vd)) as number;
      // Si el muro tira, la ventana no se comprueba sola: el tramo entero, como sólido rígido
      if (c.N <= 0) {
        expect(fila(r, "T1:presion"), c.id).toBeUndefined();
        if (c.N + W > 0) expect(fila(r, "T1:solido-presion")!.aprovechamiento * c.tension, c.id).toBeCloseTo(c.qb, 6);
        else expect(fila(r, "T1:solido-presion"), c.id).toBeUndefined();
        continue;
      }
      // Con una centradora, la zapata recibe además su Q
      const qb = c.modo === "centradoras" ? (c.N + c.Q! + W) / (c.t + c.vi + c.vd) : c.qb;
      expect(fila(r, "T1:presion")!.aprovechamiento * c.tension, c.id).toBeCloseTo(qb, 6);
      if (c.vuelco !== undefined) expect(fila(r, "T1:vuelco")!.aprovechamiento, c.id).toBeCloseTo(c.vuelco, 9);
      else expect(fila(r, "T1:vuelco"), c.id).toBeUndefined();
      if (c.modo !== "centradoras") expect(fila(r, "T1:deslizamiento")!.aprovechamiento, c.id).toBeCloseTo(c.deslizamiento, 9);
    }
  });

  it("cada vuelo: tirante (rígido), o flexión y cortante (flexible), a ≤ 1 %", () => {
    let n = 0;
    for (const c of casos) {
      const r = comprobarCaso(c);
      const k = c.modo === "centradoras" ? (c.N + c.Q!) / c.N : 1;
      for (const lado of ["izquierda", "derecha"])
        for (const que of ["tirante", "flexion", "cortante"]) {
          const o = c[`${que}-${lado}`] as { u: number } | undefined;
          const f = fila(r, `T1:${que}-${lado}`);
          if (!o) {
            expect(f, `${c.id} ${que}-${lado}`).toBeUndefined();
            continue;
          }
          expect(Math.abs(f!.aprovechamiento - o.u * k), `${c.id} ${que}-${lado}`).toBeLessThan(0.01 * Math.max(o.u * k, 0.05));
          n++;
        }
    }
    expect(n).toBeGreaterThanOrEqual(14);
  });

  it("el muro que tira (MU4-g): vale la tracción que tapa el peso; la presión, con N + W; los vuelos cuelgan", () => {
    const tiran = casos.filter((x) => x.N <= 0);
    expect(tiran.length).toBe(2);
    for (const c of tiran) {
      const r = comprobarCaso(c);
      expect(fila(r, "T1:levantamiento")!.aprovechamiento, c.id).toBeCloseTo(c.levantamiento!, 9);
      expect(fila(r, "T1:traccion-superior")!.aprovechamiento / c.cuelga!, c.id).toBeCloseTo(1, 2); // fctm, el de la tabla del módulo
      // Lo que tira se dice, y el anclaje de las esperas no se da por comprobado
      expect(fila(r, "T1:arranque-traccion")!.estado).toBe("neutral");
      expect(fila(r, "T1:tirante-derecha"), c.id).toBeUndefined();
      expect(r.pendientes).toEqual([]);
      expect(r.filas.filter((f) => f.id.startsWith("T1:") && f.estado === "fail").map((f) => f.id), c.id).toEqual(c.levantamiento! <= 1 ? [] : ["T1:levantamiento"]);
    }
  });

  it("el tramo que tira en una ventana, entero como sólido rígido: levantamiento, vuelco a lo largo y presión sobre el área equivalente", () => {
    for (const o of solidos) {
      // Una ventana que tira (la que hace entrar al sólido) y el tramo entero con lo del oráculo
      const tira = Float64Array.of(-1, 0, 0);
      const comb = (id: string, situacion: Situacion) => ({ id, situacion, factores: Float64Array.of(1) });
      const D: DemandasCorrida = {
        muro: "W",
        planta: "P0",
        espesor: o.t,
        material: { id: "HA", tipo: "hormigon", fck: 25 },
        z: 0,
        tramos: [{ tramo: 0, s0: 0, largo: o.L, A: [0, 0], u: [1, 0], valido: true, ventanas: [{ desde: 0, hasta: 1, porCaso: tira }], entre: () => tira, entero: Float64Array.of(o.N, o.MT, 0, o.ML, 0), huecos: [], alturaSujeta: null }],
        pilares: [],
        geo: [comb("G", o.sismo ? "GEO-SIS" : "GEO")],
        elu: [comb("E", o.sismo ? "ELU-SIS" : "ELU-PT")],
        cp: [],
        cargas: (v, h, cs) => cs.map((x) => ({ comb: x.id, situacion: x.situacion, N: v[0]!, M: v[1]! + h * v[2]!, H: v[2]! })),
        enteras: (v, h, cs) => cs.map((x) => ({ comb: x.id, situacion: x.situacion, N: v[0]!, M: v[1]! + h * v[2]!, H: v[2]!, ML: v[3]! })),
        partes: (v, _n, cs) => cs.map((x) => ({ comb: x.id, situacion: x.situacion, estatica: Array.from(v), sismo: null })),
        escalar: (v, cs) => cs.map((x) => ({ comb: x.id, situacion: x.situacion, valores: [v[0]!] })),
        nb: 1,
      };
      const z: CorridaCompleta = { vueloIzquierda: o.v, vueloDerecha: o.v, h: o.h, tierras: o.tierras, inferior: { transversal: { diametro: 12, separacion: 200 }, longitudinal: { diametro: 12, separacion: 200 } } };
      const d = datosZapata(25, {}, { tensionAdmisible: o.tension, tensionAdmisibleSismo: o.tension, pesoEspecifico: o.gamma }, 0);
      const r = comprobarCorrida(D, z, d, { punto: () => [0, 0], arranque: () => null });
      if (o.levantamiento === undefined) expect(fila(r, "T1:levantamiento"), o.id).toBeUndefined();
      else expect(fila(r, "T1:levantamiento")!.aprovechamiento, o.id).toBeCloseTo(o.levantamiento, 9);
      if (o.vuelco === undefined) expect(fila(r, "T1:solido-vuelco"), o.id).toBeUndefined();
      else {
        expect(fila(r, "T1:solido-vuelco")!.aprovechamiento, o.id).toBeCloseTo(o.vuelco, 9);
        expect(fila(r, "T1:solido-presion")!.aprovechamiento * o.tension, o.id).toBeCloseTo(o.q!, 6);
      }
      // La ventana que tira no se comprueba sola
      expect(fila(r, "T1:presion"), o.id).toBeUndefined();
      expect(fila(r, "T1:arranque-traccion")!.estado).toBe("neutral");
    }
    // El vuelo que cuelga, con 1,35 en situación persistente y con 1,0 en sismo
    const cuelga = (id: string) => {
      const c = casos.find((x) => x.id === id)!;
      return (situacion: Situacion) => {
        const D = sintetica(c);
        D.elu = [{ id: "E", situacion, factores: Float64Array.of(1) }];
        const z: CorridaCompleta = { vueloIzquierda: c.vi, vueloDerecha: c.vd, h: c.h, tierras: { izquierda: c.tierras[0], derecha: c.tierras[1] }, inferior: { transversal: { diametro: 12, separacion: 200 }, longitudinal: { diametro: 12, separacion: 200 } } };
        return fila(comprobarCorrida(D, z, datosZapata(25, {}, { tensionAdmisible: 200 }, 0), { punto: () => [0, 0], arranque: () => null }), "T1:traccion-superior")!.aprovechamiento;
      };
    };
    const u = cuelga("tira-poco");
    expect(u("ELU-PT") / u("ELU-SIS")).toBeCloseTo(1.35, 9);
  });

  it("la zapata común de un núcleo: la geometría, la resultante en su centro, el terreno y el hormigón", () => {
    for (const o of comunes) {
      const comb = (id: string, situacion: Situacion) => ({ id, situacion, factores: Float64Array.of(1) });
      const D: DemandasCorrida = {
        muro: "N",
        planta: "P0",
        espesor: o.t,
        material: { id: "HA", tipo: "hormigon", fck: 25 },
        z: 0,
        tramos: o.tramos.map(([ax, ay, ux, uy, L, N, M, H, ML, HL], i) => ({ tramo: i, s0: 0, largo: L, A: [ax, ay] as [number, number], u: [ux, uy] as [number, number], valido: true, ventanas: [], entre: () => new Float64Array(3), entero: Float64Array.of(N, M, H, ML, HL), huecos: [], alturaSujeta: null })),
        pilares: [],
        geo: [comb("G", o.sismo ? "GEO-SIS" : "GEO")],
        elu: [comb("E", o.sismo ? "ELU-SIS" : "ELU-PT")],
        cp: [],
        cargas: () => [],
        enteras: () => [],
        partes: (v, _n, cs) => cs.map((x) => ({ comb: x.id, situacion: x.situacion, estatica: Array.from(v), sismo: null })),
        escalar: () => [],
        nb: 1,
      };
      const g = geometriaComun(D, o.vuelo)!;
      expect([g.Lu, g.Ln, g.luz].map((x) => +x.toFixed(9)), o.id).toEqual([o.Lu, o.Ln, o.luz].map((x) => +x.toFixed(9)));
      const R = resultanteComun(D, g);
      expect(R[0]!, o.id).toBeCloseTo(o.N, 9);
      // En el plano de la base del muro (sin el canto): el oráculo los da en la cara inferior
      expect(R[1]! + o.h * R[3]!, o.id).toBeCloseTo(o.Qu, 6);
      expect(R[2]! + o.h * R[4]!, o.id).toBeCloseTo(o.Qn, 6);
      const b = { diametro: o.phi, separacion: o.sep };
      const z: CorridaCompleta = { comun: { vuelo: o.vuelo }, h: o.h, inferior: { transversal: b, longitudinal: b }, ...(o.phis ? { superior: { diametro: o.phis, separacion: o.seps } } : {}) };
      const d = datosZapata(25, {}, { tensionAdmisible: o.tension, tensionAdmisibleSismo: o.tension, rozamiento: o.mu }, 0);
      const r = comprobarCorrida(D, z, d, { punto: () => [0, 0], arranque: () => null });
      const u = (id: string) => fila(r, `comun:${id}`)?.aprovechamiento;
      const cerca = (a: number | undefined, e: number | undefined, que: string, tol = 1e-6) => {
        if (e === undefined) expect(a, `${o.id}: ${que}`).toBeUndefined();
        else expect(Math.abs(a! - e), `${o.id}: ${que}`).toBeLessThan(tol * Math.max(1, Math.abs(e)));
      };
      cerca(u("levantamiento"), o.levantamiento, "levantamiento");
      cerca(u("vuelco-u"), o.vuelco_u, "vuelco u");
      cerca(u("vuelco-n"), o.vuelco_n, "vuelco n");
      cerca(u("presion") === undefined ? undefined : u("presion")! * o.tension, o.qb, "presión");
      cerca(u("deslizamiento"), o.deslizamiento, "deslizamiento");
      cerca(u("tirante-vuelo"), o.tirante, "tirante del vuelo", 0.01);
      cerca(u("flexion-vuelo"), o.flexion, "flexión del vuelo", 0.01);
      cerca(u("interior-superior"), o.interior ?? o.interior_masa, "entre los muros", 0.01);
      expect(r.pendientes, o.id).toEqual([]);
    }
    // No es para un muro que no encierra nada
    const recto = sintetica(casos[0]!);
    expect(geometriaComun(recto, 0.5)).toBeNull();
    expect(erroresZapataCorrida({ comun: { vuelo: 0.5 }, lindero: "izquierda" })).toHaveLength(1);
    expect(erroresZapataCorrida({ superior: { diametro: 12, separacion: 200 } })).toHaveLength(1);
    expect(erroresZapataCorrida({ comun: { vuelo: 0.5 }, h: 0.6, superior: { diametro: 12, separacion: 200 } })).toEqual([]);
  });

  it("la presión de cálculo equilibra N y M, y despega lo que dice el oráculo", () => {
    for (const c of casos.filter((x) => x.N > 0)) {
      const s = seccionCorrida(c.t, c.vi, c.vd, c.h);
      const p = presionCorrida(s, c.N, c.M, c.modo !== "lineal");
      const { F, S } = integralPresion(p, s.y0, s.y1);
      expect(F, c.id).toBeCloseTo(c.N, 8);
      if (c.modo === "lineal") expect(S, c.id).toBeCloseTo(c.M, 8);
      expect(p.despega, c.id).toBeCloseTo(c.despega, 9);
    }
  });

  it("reparto uniforme (MU-j): el arranque del muro con N·yc − H·h, del lado de la medianera, y el tirante del forjado", () => {
    for (const c of casos.filter((x) => x.modo === "uniforme")) {
      const r = comprobarCaso(c);
      const f = fila(r, "T1:arranque-muro")!;
      const a = arranqueDeMuro(ARMADO_MURO, { fyk: c.fyk }, c.fck, 0)(0.5)!;
      // El par tracciona la cara del lindero: la izquierda con la zapata hacia la derecha
      const [ten, com] = c.arranque! > 0 ? [a.izquierda, a.derecha] : [a.derecha, a.izquierda];
      expect(f.descripcion).toContain(c.arranque! > 0 ? "izquierda" : "derecha");
      const MRd = capacidadFranja({ b: 1000, h: c.t * 1000, fck: c.fck, fyk: c.fyk, yComp: com.c, AsComp: com.As, yTens: c.t * 1000 - ten.c, AsTens: ten.As }, c.N).MRd;
      expect(f.aprovechamiento).toBeCloseTo(Math.abs(c.arranque!) / MRd, 9);
      expect(r.tirante!.valor).toBeCloseTo(c.tirante!, 9);
      expect(r.pendientes).toEqual([]);
    }
  });

  it("una centradora: Q = (N·yc − M)/(ℓ − yc), a los dos lados", () => {
    for (const c of casos.filter((x) => x.modo === "centradoras")) {
      const r = comprobarCaso(c);
      expect(r.centradoras).toHaveLength(1);
      expect(r.centradoras[0]!.casos[0]).toBeCloseTo(c.Q!, 9);
      expect(r.centradoras[0]!.luz).toBeCloseTo(Math.abs(c.luz!), 12);
      // El cortante de la viga es Q y su momento en la cara de la zapata, Q·(ℓ − cara)
      const cara = c.t / 2 + Math.max(c.vi, c.vd);
      expect(r.centradoras[0]!.Vd).toBeCloseTo(c.Q!, 9);
      expect(r.centradoras[0]!.Md).toBeCloseTo(c.Q! * (Math.abs(c.luz!) - cara), 9);
      expect(r.filas.some((f) => f.id.startsWith("centradora-PI/"))).toBe(true);
    }
  });
});

describe("MU4: las demandas", () => {
  it("el muro suelto: la suma es la carga, y el viento da H y M hacia la derecha", () => {
    const { L, H, t, q, w, gamma } = MURO_SUELTO;
    const Q = consultasCorrida(muroSuelto());
    const D = demandasCorrida(Q, "M");
    expect(D.valido).toBe(true);
    if (!D.valido) return;
    const [T] = D.valor.tramos;
    const k = (id: string) => Q.fisico.casos.findIndex((c) => c.id === id);
    const tot = T!.entre(0, L);
    expect(tot[3 * k("G")]! / ((q + gamma * t * H) * L)).toBeCloseTo(1, 9);
    expect(tot[3 * k("W") + 2]! / (w * L)).toBeCloseTo(1, 9);
    expect(tot[3 * k("W") + 1]! / (w * H * L)).toBeCloseTo(1, 9);
    expect(Math.abs(tot[3 * k("G") + 1]!)).toBeLessThan(1e-6);
    // En el centro, la solución de la viga: a ≤ 6 % (los extremos libres cargan más la base)
    const v = T!.ventanas[Math.floor(T!.ventanas.length / 2)]!;
    expect(Math.abs(v.porCaso[3 * k("G")]! / (q + gamma * t * H) - 1)).toBeLessThan(0.06);
    expect(Math.abs(v.porCaso[3 * k("W") + 1]! / (w * H) - 1)).toBeLessThan(0.06);
    expect(T!.alturaSujeta).toBeNull();
    expect(T!.huecos).toEqual([]);
  });

  it("un pilar que arranca en el muro: su carga va a la zapata del muro (la suma, las reacciones) y no lleva aislada", () => {
    const Q = consultasCorrida(muroConPilar());
    const D = demandasCorrida(Q, "M");
    expect(D.valido).toBe(true);
    if (!D.valido) return;
    expect(D.valor.pilares).toEqual(["PM"]);
    const L = MURO_SUELTO.L;
    const tot = D.valor.tramos[0]!.entre(0, L);
    Q.fisico.casos.forEach((c, k) => {
      const r = Q.casos[k]!.reacciones;
      let Fz = 0;
      let Fy = 0;
      for (let n = 0; n < Q.modelo.nudos.length; n++) {
        Fz += r[6 * n + 2]!;
        Fy += r[6 * n + 1]!;
      }
      expect(Math.abs(tot[3 * k]! - Fz), c.id).toBeLessThan(1e-8 * Math.max(1, Math.abs(Fz)));
      // H hacia la derecha (−y): la reacción en y, tal cual. En los casos de la imperfección, la
      // fuerza θ·P de los propios nudos de la base va directa al apoyo sin pasar por el muro (< 1 %)
      expect(Math.abs(tot[3 * k + 2]! - Fy), c.id).toBeLessThan((c.id.startsWith("IMP") ? 1e-2 : 1e-8) * Math.max(1, Math.abs(Fy)));
    });
    // La ventana del pilar lleva más que la del muro suelto
    const sin = demandasCorrida(consultasCorrida(muroSuelto()), "M");
    if (!sin.valido) throw new Error();
    const i = D.valor.tramos[0]!.ventanas.findIndex((v) => v.desde <= PILAR_EN_MURO.x - 0.5 + 1e-9 && v.hasta >= PILAR_EN_MURO.x + 0.5 - 1e-9);
    expect(D.valor.tramos[0]!.ventanas[i]!.porCaso[0]!).toBeGreaterThan(sin.valor.tramos[0]!.ventanas[i]!.porCaso[0]! + 0.5 * PILAR_EN_MURO.P);
    const r = comprobarZapatas(Q, { PM: { B: 1, L: 1, h: 0.5 } }, OBRA_CORRIDA, { proponer: true });
    expect(r.valido).toBe(true);
    if (!r.valido) return;
    expect(r.valor.zapatas.map((z) => z.pilar)).toEqual([]);
    expect(r.valor.corridas!.map((z) => z.muro)).toEqual(["M"]);
    expect(r.valor.corridas![0]!.pilares).toEqual(["PM"]);
    expect(r.diagnosticos.map((d) => d.codigo)).toContain("comprobacion/zapata-de-pilar-en-muro");
    expect(r.diagnosticos.map((d) => d.codigo)).toContain("comprobacion/pilares-en-muro");
  });
});

describe("MU4: comprobar y proponer en un modelo", () => {
  const corrida = (c: { valido: boolean; valor?: { corridas?: { muro: string }[] } }, muro = "M") => (c as unknown as { valor: { corridas: import("./corridas.ts").CorridaComprobada[] } }).valor.corridas.find((z) => z.muro === muro)!;

  it("el muro suelto: lo propuesto cumple, con más vuelo hacia donde empuja el viento, y con 5 cm menos en cualquiera de los dos no cumple el terreno", () => {
    const Q = consultasCorrida(muroSuelto());
    const r = comprobarZapatas(Q, undefined, OBRA_CORRIDA, { proponer: true, filas: true });
    expect(r.valido).toBe(true);
    const z = corrida(r);
    expect(z.origen).toBe("propuesto");
    expect(z.cumple).toBe(true);
    expect(z.pendientes).toEqual([]);
    expect(z.tramos![0]!.modo).toBe("lineal");
    const p = z.zapata!;
    // El viento del modelo sólo empuja hacia la derecha: la puntera, mayor que el talón (MU4-f)
    expect(p.vueloDerecha!).toBeGreaterThan(p.vueloIzquierda!);
    expect(corridaCompleta(p, 1)).toBe(true);
    // Lo propuesto, como zapata del proyecto: las mismas filas
    const otra = corrida(comprobarZapatas(Q, undefined, OBRA_CORRIDA, { corridas: { M: p }, filas: true }));
    expect(otra.origen).toBe("proyecto");
    expect(otra.filas).toEqual(z.filas);
    // Con 5 cm menos en cualquiera de los dos lados, el terreno no cumple
    for (const menosDe of ["vueloIzquierda", "vueloDerecha"] as const) {
      const menos = corrida(comprobarZapatas(Q, undefined, OBRA_CORRIDA, { corridas: { M: { ...p, [menosDe]: Math.round((p[menosDe]! - 0.05) * 100) / 100 } }, filas: true }));
      expect(menos.cumple, menosDe).toBe(false);
      expect(menos.manda!.id, menosDe).toMatch(/presion|vuelco|deslizamiento/);
    }
    // Y con los dos iguales haría falta más hormigón: al menos un 5 % más
    const igual = Math.max(p.vueloIzquierda!, p.vueloDerecha!);
    expect(corrida(comprobarZapatas(Q, undefined, OBRA_CORRIDA, { corridas: { M: { ...p, vueloIzquierda: igual, vueloDerecha: igual } } })).cumple).toBe(true);
    expect((MURO_SUELTO.t + p.vueloIzquierda! + p.vueloDerecha!) / (MURO_SUELTO.t + 2 * igual)).toBeLessThanOrEqual(0.95 + 1e-9);
    // Sin zapata en el proyecto y sin proponer: no se da por comprobada
    const sin = comprobarZapatas(Q, undefined, OBRA_CORRIDA, {});
    expect(corrida(sin).origen).toBe("sin-zapata");
    expect(sin.diagnosticos.map((d) => d.codigo)).toContain("comprobacion/sin-zapata-corrida");
  });

  it("la medianera: sólo vuela hacia dentro; con reparto uniforme pide el armado del muro y lo comprueba con él", () => {
    const Q = consultasCorrida(medianera());
    const sinArmado = corrida(comprobarZapatas(Q, undefined, OBRA_CORRIDA, { proponer: true, corridas: { M: { lindero: "izquierda" } }, filas: true }));
    expect(sinArmado.zapata!.vueloIzquierda).toBe(0);
    expect(sinArmado.zapata!.vueloDerecha).toBeGreaterThan(0);
    expect(sinArmado.tramos![0]!.modo).toBe("uniforme");
    expect(sinArmado.cumple).toBe(false);
    expect(sinArmado.pendientes.map((p) => p.motivo).join()).toContain("el muro no tiene armado");
    const con = corrida(comprobarZapatas(Q, undefined, OBRA_CORRIDA, { proponer: true, corridas: { M: { lindero: "izquierda" } }, armadoMuros: { M: ARMADO_MURO }, filas: true }));
    expect(con.pendientes).toEqual([]);
    expect(con.filas!.some((f) => f.id === "T1:arranque-muro")).toBe(true);
    expect(con.tirante!.valor).toBeGreaterThan(0);
    expect(con.cumple).toBe(true);
    // El contorno de la zapata: del eje del muro menos medio espesor (el lindero) hacia dentro (+x)
    const xs = con.tramos![0]!.contorno.map((p) => p[0]);
    expect(Math.min(...xs)).toBeCloseTo(-0.15, 12);
    expect(Math.max(...xs)).toBeCloseTo(0.15 + con.zapata!.vueloDerecha!, 12);
  });

  it("la medianera con centradoras: la estática de cada trozo a mano, y lo que descargan llega a la zapata del pilar interior", () => {
    const Q = consultasCorrida(medianera());
    const r = comprobarZapatas(Q, undefined, OBRA_CORRIDA, { proponer: true, corridas: { M: { lindero: "izquierda", centradoras: { P1: {}, P2: {}, P3: {} } } }, filas: true });
    expect(r.valido).toBe(true);
    if (!r.valido) return;
    const z = corrida(r);
    expect(z.cumple).toBe(true);
    expect(z.tramos![0]!.modo).toBe("centradoras");
    expect(z.centradoras!.map((c) => c.pilar)).toEqual(["P1", "P2", "P3"]);
    // Los trozos: hasta la mitad de la distancia a la siguiente
    expect(z.centradoras!.map((c) => c.tributaria)).toEqual([[0, 2], [2, 6], [6, 8]]);
    for (const c of z.centradoras!) expect(c.origen).toBe("propuesto");
    expect(Object.keys(z.zapata!.centradoras!)).toEqual(["P1", "P2", "P3"]);
    expect(z.zapata!.centradoras!.P2!.armado).toBeDefined();
    // A mano, en la combinación de sólo el peso propio (el caso G): Q = (N·yc − M − h·H)/(ℓ − yc)
    const D = demandasCorrida(Q, "M");
    if (!D.valido) throw new Error();
    const v = vuelosDeTramo(z.zapata!, 0);
    const yc = (v.derecha! - v.izquierda!) / 2;
    const h = z.zapata!.h!;
    const c2 = z.centradoras![1]!;
    const tot = D.valor.tramos[0]!.entre(2, 6);
    const kG = Q.fisico.casos.findIndex((c) => c.id === "G");
    const Qg = (tot[3 * kG]! * yc - (tot[3 * kG + 1]! + h * tot[3 * kG + 2]!)) / (c2.luz - yc);
    expect(Qg).toBeGreaterThan(0);
    // La descarga característica de P2 está entre la del peso propio y la de todas las cargas
    const zp = r.valor.zapatas.find((x) => x.pilar === "P2")!;
    expect(zp.descargas).toHaveLength(1);
    expect(zp.descargas![0]!.de).toBe("M");
    expect(zp.descargas![0]!.minima).toBeGreaterThan(0.99 * Qg);
    expect(zp.descargas![0]!.maxima).toBeCloseTo(c2.descargaMaxima, 9);
    // Y comprobar lo propuesto da lo mismo
    const otra = corrida(comprobarZapatas(Q, undefined, OBRA_CORRIDA, { corridas: { M: z.zapata! }, filas: true }));
    expect(otra.cumple).toBe(true);
    expect(otra.filas).toEqual(z.filas);
  });

  it("un núcleo en U con viento: tramo a tramo es lastre, y se propone una zapata común a todo el muro, que cumple", () => {
    const Q = consultasCorrida(nucleoU());
    const r = comprobarZapatas(Q, undefined, OBRA_CORRIDA, { proponer: true, filas: true });
    expect(r.valido).toBe(true);
    const z = corrida(r, "U");
    expect(z.origen).toBe("propuesto");
    expect(z.zapata!.comun!.vuelo).toBeGreaterThan(0);
    expect(z.cumple).toBe(true);
    expect(z.comun!.Lu).toBeCloseTo(NUCLEO_U.L + NUCLEO_U.t + 2 * z.zapata!.comun!.vuelo!, 12);
    expect(z.tramos).toBeUndefined();
    expect(r.diagnosticos.map((d) => d.codigo)).toContain("comprobacion/zapata-comun-propuesta");
    // Lo que recibe la zapata común es todo lo que llega a los apoyos del muro: la fuerza y el momento
    const D = demandasCorrida(Q, "U");
    if (!D.valido) throw new Error();
    const g = geometriaComun(D.valor, z.zapata!.comun!.vuelo!)!;
    const R = resultanteComun(D.valor, g);
    Q.fisico.casos.forEach((c, k) => {
      const re = Q.casos[k]!.reacciones;
      let [Fz, Mu, Fy] = [0, 0, 0];
      Q.modelo.nudos.forEach((nu, i) => {
        Fz += re[6 * i + 2]!;
        Fy += re[6 * i + 1]!;
        // La fuerza del muro sobre la losa según n (= −y) es la reacción en y, tal cual; y el momento
      // de las reacciones verticales respecto al centro, según y
        Mu += re[6 * i + 2]! * (nu.y - g.centro[1]) + re[6 * i + 3]!;
      });
      // En la imperfección, la fuerza θ·P de los nudos de la base va directa al apoyo (MU4-3)
      const tol = c.id.startsWith("IMP") ? 5e-2 : 1e-6;
      expect(Math.abs(R[5 * k]! - Fz), c.id).toBeLessThan(tol * Math.max(1, Math.abs(Fz)));
      expect(Math.abs(R[5 * k + 4]! - Fy), c.id).toBeLessThan(tol * Math.max(1, Math.abs(Fy)));
      if (c.id === "W") expect(Math.abs(-R[5 * k + 2]! / Mu - 1), c.id).toBeLessThan(0.03);
    });
    // Tramo a tramo (sin la común), con medio metro de vuelo, el viento vuelca las alas a lo largo
    const sola = corrida(comprobarZapatas(Q, undefined, OBRA_CORRIDA, { corridas: { U: { vueloIzquierda: 0.5, vueloDerecha: 0.5, h: 0.5, inferior: z.zapata!.inferior! } }, filas: true }), "U");
    expect(sola.cumple).toBe(false);
    expect(sola.filas!.some((f) => /^T\d:solido-vuelco$/.test(f.id) && f.estado === "fail")).toBe(true);
    // Y escrita en el proyecto, la común se comprueba igual
    const otra = corrida(comprobarZapatas(Q, undefined, OBRA_CORRIDA, { corridas: { U: z.zapata! }, filas: true }), "U");
    expect(otra.filas).toEqual(z.filas);
    expect(comprobarArmado({ zapatasCorridas: { U: z.zapata! } }, nucleoU())).toEqual([]);
  });

  it("MU4-i: un muro de sótano con empuje y la base empotrada avisa de que puede articularse; articulada, la zapata sale más estrecha y no avisa", () => {
    const con = (base: "empotrado" | "articulado") => {
      const m = medianera();
      const f = { ...m, muros: [{ ...m.muros![0]!, base }], cargas: [...m.cargas!, { tipo: "empuje", id: "E", caso: "CM", muro: "M", lado: "izquierdo", z0: 0, z1: MEDIANERA.H, p0: 45, p1: 0 }] } as typeof m;
      const r = comprobarZapatas(consultasCorrida(f), undefined, OBRA_CORRIDA, { proponer: true, filas: true });
      const z = corrida(r, "M");
      expect(z.cumple, base).toBe(true);
      return { codigos: r.diagnosticos.map((d) => d.codigo), B: z.tramos![0]!.B, vuelco: z.filas!.find((x) => x.id === "T1:vuelco")!.aprovechamiento as number };
    };
    const [e, a] = [con("empotrado"), con("articulado")];
    expect(e.vuelco).toBeGreaterThanOrEqual(1);
    expect(e.codigos).toContain("comprobacion/zapata-corrida-base-empotrada");
    expect(a.codigos).not.toContain("comprobacion/zapata-corrida-base-empotrada");
    expect(a.vuelco).toBeLessThan(e.vuelco!);
    expect(a.B).toBeLessThan(e.B!);
  });

  it("la medianera con reparto lineal: vuela más que con el uniforme", () => {
    const Q = consultasCorrida(medianera());
    const uni = corrida(comprobarZapatas(Q, undefined, OBRA_CORRIDA, { proponer: true, corridas: { M: { lindero: "izquierda" } }, armadoMuros: { M: ARMADO_MURO } }));
    const lin = corrida(comprobarZapatas(Q, undefined, OBRA_CORRIDA, { proponer: true, corridas: { M: { lindero: "izquierda", reparto: "lineal" } } }));
    expect(lin.cumple).toBe(true);
    expect(lin.tramos![0]!.modo).toBe("lineal");
    expect(lin.zapata!.vueloDerecha!).toBeGreaterThan(uni.zapata!.vueloDerecha!);
  });
});

describe("MU4: el dato", () => {
  it("lo que no vale de una zapata corrida", () => {
    expect(erroresZapataCorrida({ vueloIzquierda: 0.4, vueloDerecha: 0.9, h: 0.5, inferior: { transversal: { diametro: 12, separacion: 200 }, longitudinal: { diametro: 12, separacion: 250 } } })).toEqual([]);
    expect(erroresZapataCorrida({ lindero: "izquierda", vueloIzquierda: 0.3 })).toHaveLength(1);
    expect(erroresZapataCorrida({ vueloDerecha: -1 })).toHaveLength(1);
    expect(erroresZapataCorrida({ reparto: "otro" as never })).toHaveLength(1);
    expect(erroresZapataCorrida({ tramos: { "0": {} } })).toHaveLength(1);
    expect(erroresZapataCorrida({ centradoras: { P1: { b: 0.4 } } })).toHaveLength(1);
    expect(erroresZapataCorrida({ tierras: { izquierda: 0, derecha: 3 } })).toEqual([]);
    // Los vuelos de un tramo, los suyos; el del lindero, siempre 0
    const z: ZapataCorrida = { lindero: "derecha", vueloIzquierda: 0.8, tramos: { "2": { vueloIzquierda: 1.2 } } };
    expect(vuelosDeTramo(z, 0)).toEqual({ izquierda: 0.8, derecha: 0 });
    expect(vuelosDeTramo(z, 1)).toEqual({ izquierda: 1.2, derecha: 0 });
  });

  it("en el proyecto: de un muro con base, con centradoras a pilares; y sigue al muro y al pilar renombrados", () => {
    const m = medianera();
    const z: ZapataCorrida = { lindero: "izquierda", vueloDerecha: 0.6, h: 0.5, centradoras: { P2: {} } };
    expect(comprobarArmado({ zapatasCorridas: { M: z } }, m)).toEqual([]);
    expect(comprobarArmado({ zapatasCorridas: { X: z } }, m).map((d) => d.codigo)).toEqual(["armado/zapata-corrida"]);
    expect(comprobarArmado({ zapatasCorridas: { M: { ...z, centradoras: { NO: {} } } } }, m)).toHaveLength(1);
    expect(comprobarArmado({ zapatasCorridas: { M: { ...z, tramos: { "3": { vueloDerecha: 1 } } } } }, m)).toHaveLength(1);
    const renombrado = { ...m, muros: m.muros!.map((w) => ({ ...w, id: "MM" })) };
    expect(seguirMuros({ zapatasCorridas: { M: z } }, new Map([["M", "MM"]]), m, renombrado)?.zapatasCorridas).toEqual({ MM: z });
    expect(seguirMuros({ zapatasCorridas: { M: z } }, new Map(), m, { ...m, muros: [] })).toBeUndefined();
    const otroPilar = { ...m, pilares: m.pilares!.map((p) => (p.id === "P2" ? { ...p, id: "PX" } : p)) };
    expect(seguirZapatas({ zapatasCorridas: { M: z } }, new Map([["P2", "PX"]]), m, otroPilar)?.zapatasCorridas?.M?.centradoras).toEqual({ PX: {} });
    const sinPilar = { ...m, pilares: m.pilares!.filter((p) => p.id !== "P2") };
    expect(seguirZapatas({ zapatasCorridas: { M: z } }, new Map(), m, sinPilar)?.zapatasCorridas?.M?.centradoras).toBeUndefined();
  });
});
