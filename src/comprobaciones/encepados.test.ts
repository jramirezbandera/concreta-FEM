/**
 * Fase EP1 (`docs/fem3d/encepados.md` §7): los encepados de micropilotes de los pilares.
 *
 *  - las reacciones, los tirantes, la biela, el peso y el micropilote, frente a un oráculo aparte
 *    (`validacion/ep/oraculo_encepado.py`), y los tirantes de tres frente a la hoja de cálculo que usa el
 *    estudio (0,68·R/d·(0,58·s − 0,25·a));
 *  - en un edificio calculado: la suma de las reacciones es el axil del pilar y el peso; girar el edificio
 *    no cambia nada; lo propuesto cumple y un puesto menos no; con el tope escrito, el número de
 *    micropilotes que sale de dividir; dos sólo con vigas; lo del usuario se conserva;
 *  - el proyecto: validar, renombrar y borrar.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { comprobarArmado, limpiarArmado, seguirZapatas, type ArmadoProyecto } from "../agente/armaduraBase.ts";
import { comprobarObra, type ObraProyecto } from "../agente/obra.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { edificioZapatas } from "../../validacion/co/modelosZapatas.ts";
import { consultasCorrida } from "../../validacion/mu/modelosCorrida.ts";
import { encepadoCompleto, posicionesMicropilotes, type CapaTerreno, type EncepadoCompleto, type NumeroMicropilotes } from "./armadoEncepados.ts";
import { separacionMinima } from "./armar/encepados.ts";
import { comprobarEncepado, reaccionesEncepado } from "./comprobar/encepados.ts";
import type { DemandasZapata, EscalarCombinado } from "./demandas/zapatas.ts";
import { demandasZapata } from "./demandas/zapatas.ts";
import { armadoPropuestoEncepados, comprobarEncepados, type EncepadoComprobado } from "./encepados.ts";
import { TUBOS, capacidadMicropilote, horizontalMicropilote, obraMicropilotes } from "./micropilotes.ts";
import { comprobarZapatas } from "./zapatas.ts";
import { calcPileCap } from "./concreta/lib/calculations/pileCap.ts";
import { pileCapDefaults } from "./concreta/data/defaults.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const cerca = (a: number, b: number, tol: number, que: string) => expect(Math.abs(a - b), `${que}: ${a} frente a ${b}`).toBeLessThanOrEqual(tol * Math.max(1, Math.abs(b)));

const CAPAS: CapaTerreno[] = [
  { espesor: 2, tipo: "granular", rflim: 0, nspt: 12, E: 10000 },
  { espesor: 20, tipo: "cohesivo", rflim: 0.12, nspt: 20, su: 120, E: 25000 },
];
const OBRA: ObraProyecto = { terreno: { cota: 0, nivelFreatico: 4, capas: CAPAS }, micropilotes: { inyeccion: "IU" } };

interface Oraculo {
  datos: { perforacion: number; fck: number; fyk: number; recubrimiento: number; tierras: number; pesoEspecifico: number; phi: number; factores: { situacion: "ELU-PT" | "ELU-ACC"; f: number[] }[] };
  encepados: { nombre: string; n: NumeroMicropilotes; s: number; sx?: number; giro: 0 | 90; h: number; b: number; c: number; placa: number; cargas: number[][]; resultado: { peso: number; maxima: number[]; minima: number[]; axil: number; lado: number; sigma: number; limite: number; As: number[] } }[];
  capas: { espesor: number; rflim: number; nspt: number }[][];
  micropilotes: { capas: number; de: number; e: number; L: number; cabeza: number; nf: number; fe: number; resultado: { fuste: number; bruto: number; tubo: number; arranque: number } }[];
}
const O = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "validacion", "ep", "oraculo-encepado.json"), "utf8")) as Oraculo;

describe("EP1: frente al oráculo", () => {
  for (const k of O.encepados)
    it(`encepado ${k.nombre}`, () => {
      // Unas demandas con tres casos y las combinaciones del oráculo
      const D: DemandasZapata = {
        pilar: "P",
        planta: "C",
        punto: [0, 0, 0],
        giro: 0,
        seccion: { id: "s" } as DemandasZapata["seccion"],
        material: undefined,
        cx: k.b,
        cy: k.c,
        circular: false,
        combinaciones: { geo: 0, elu: O.datos.factores.length },
        cargas: () => ({ geo: [], elu: [] }),
        porCaso: (h) => Float64Array.from(k.cargas.flatMap(([N, Hx, Hy, Mx, My]) => [Hx!, Hy!, N!, Mx! - h * Hy!, My! + h * Hx!, 0])),
        combinarEscalar: (v): EscalarCombinado => ({ geo: [], cp: [], elu: O.datos.factores.map((c, i) => ({ comb: `C${i}`, situacion: c.situacion, valores: [c.f.reduce((s, f, j) => s + f * v[j]!, 0)] })) }),
      };
      const e: EncepadoCompleto = { n: k.n, separacion: k.s, ...(k.sx !== undefined ? { separacionX: k.sx } : {}), giro: k.giro, h: k.h, inferior: { diametro: O.datos.phi, nx: 6, ny: 6 }, superior: { diametro: 16, n: 3 }, cercos: { diametro: 12, separacion: 150 }, caras: { diametro: 12, separacion: 150 }, malla: { diametro: 12, separacion: 150 } };
      const c = comprobarEncepado(D, e, { O: obraMicropilotes({ micropilotes: { tope: { compresion: 800, traccion: 300, horizontal: 60 } } }), micropilote: { placa: k.placa } }, { fck: O.datos.fck, fyk: O.datos.fyk, recubrimiento: O.datos.recubrimiento, tierras: O.datos.tierras, pesoEspecifico: O.datos.pesoEspecifico });
      const r = k.resultado;
      cerca(c.peso, r.peso, 1e-6, "peso");
      c.micropilotes.forEach((m, i) => {
        cerca(m.max, r.maxima[i]!, 1e-9 + 1e-6, `máxima de ${i}`);
        cerca(m.min, r.minima[i]!, 1e-6, `mínima de ${i}`);
      });
      const m = c.resultado!;
      // Lo del módulo, con la mayor reacción y el mayor axil
      if (Math.max(...r.maxima) > (r.axil + 1.35 * m.W_cap) / k.n) {
        cerca(m.R_max, Math.max(...r.maxima), 1e-6, "R del módulo");
        cerca(m.sigma_strut, r.sigma, 1e-6, "biela");
        cerca(m.As_tie_x, r.As[0]!, 1e-6, "tirante x");
        if (r.As.length > 1) cerca(m.As_tie_y!, r.As[1]!, 1e-6, "tirante y");
      }
      cerca(m.sigma_Rd_max, r.limite, 1e-6, "límite de la biela");
      if (k.n === 2) cerca(Math.max(...c.transversal!.elu.map((x) => Math.max(Math.abs(x.max), Math.abs(x.min)))), r.lado, 1e-6, "momento de lado");
      expect(c.micropilotes.map((x) => [x.x, x.y])).toEqual(posicionesMicropilotes(e));
    });

  it("los tirantes de tres, frente a la hoja de cálculo del estudio", () => {
    // R = 141,67 kN, s = 0,60, pilar de 0,20, canto útil de 0,50: Td = 57,41 kN y As = 143,5 mm²
    const base = { ...pileCapDefaults, n: 3 as const, d_p: 200, s: 600, h_enc: 556, cover: 50, phi_tie: 12, b_col: 200, h_col: 200, fck: 30, fyk: 500, Mx_Ed: 0, My_Ed: 0 };
    const W = calcPileCap({ ...base, N_Ed: 100 }).W_cap;
    const r = calcPileCap({ ...base, N_Ed: 3 * 141.6667 - 1.35 * W });
    cerca(r.R_max, 141.6667, 1e-4, "R");
    cerca(r.Ft_x, 57.4147, 0.01, "Td");
    cerca(r.As_tie_x, 143.537, 0.01, "As");
  });

  for (const m of O.micropilotes)
    it(`micropilote Ø${m.de} × ${m.e} de ${m.L} m`, () => {
      const o = obraMicropilotes({ terreno: { capas: O.capas[m.capas]!.map((c) => ({ ...c, tipo: "granular" as const, cu: 5 })), nivelFreatico: m.nf }, micropilotes: { union: "sin-perdida" } });
      const c = capacidadMicropilote(o, { de: m.de, e: m.e }, m.L, -m.cabeza);
      if ("motivo" in c) throw new Error(c.motivo);
      const [d, r] = [c.detalle!, m.resultado];
      cerca(d.hundimiento, r.fuste, 1e-6, "hundimiento");
      cerca(d.estructural, (r.bruto * d.pandeo) / (1.2 * m.fe), 1e-6, "tope");
      // R = 1,07 − 0,027·CR, con el CR de un terreno firme (Guía, tabla 3.6: de 7 a 9)
      expect((1.07 - d.pandeo) / 0.027).toBeGreaterThanOrEqual(7 - 1e-6);
      expect((1.07 - d.pandeo) / 0.027).toBeLessThanOrEqual(9 + 1e-6);
      cerca(d.tuboTraccion, r.tubo, 1e-6, "tubo a tracción");
      // Sin decir la unión, a tope: a tracción, la mitad de la sección
      const aTope = capacidadMicropilote({ ...o, datos: { ...o.datos, union: "a-tope" } }, { de: m.de, e: m.e }, m.L, -m.cabeza);
      if ("motivo" in aTope) throw new Error(aTope.motivo);
      cerca(aTope.detalle!.tuboTraccion, r.tubo / 2, 1e-6, "tubo a tracción, unión a tope");
      cerca(d.arranque, r.arranque, 1e-6, "arranque");
      expect(c.compresion).toBe(Math.min(d.hundimiento, d.estructural));
      expect(c.traccion).toBe(Math.min(d.tuboTraccion, d.arranque));
    });
});

describe("EP1: el micropilote", () => {
  it("sin el terreno no se inventa nada", () => {
    expect(capacidadMicropilote(obraMicropilotes(undefined), TUBOS[0], 10, 0)).toHaveProperty("motivo");
    expect(comprobarObra({ terreno: { capas: [{ espesor: 3, tipo: "granular" } as CapaTerreno] } }, edificioZapatas()).map((d) => d.mensaje).join()).toMatch(/rflim/);
    expect(comprobarObra({ terreno: { capas: [{ espesor: 3, tipo: "cohesivo", rflim: 0.1 }] } }, edificioZapatas()).map((d) => d.mensaje).join()).toMatch(/NSPT/);
    // Lo del estudio en kPa, o en t/m²: fuera de lo que puede ser en MPa
    expect(comprobarObra({ terreno: { capas: [{ espesor: 3, tipo: "granular", nspt: 20, rflim: 100 }] } }, edificioZapatas())).toHaveLength(1);
    expect(comprobarObra(OBRA, edificioZapatas())).toEqual([]);
  });
  it("más longitud, más hundimiento; y no más allá de las capas", () => {
    const o = obraMicropilotes(OBRA);
    const c = [6, 9, 12].map((L) => capacidadMicropilote(o, TUBOS[3], L, -0.8));
    const h = c.map((x) => ("motivo" in x ? NaN : x.detalle!.hundimiento));
    cerca(h[1]! - h[0]!, h[2]! - h[1]!, 1e-9, "lineal en la capa");
    expect(capacidadMicropilote(o, TUBOS[3], 25, -0.8)).toHaveProperty("motivo");
  });
  it("la fuerza horizontal: crece con V y falta sin el módulo del terreno", () => {
    const o = obraMicropilotes(OBRA);
    const [a, b] = [horizontalMicropilote(o, TUBOS[3]!, 10, -0.8, 200, 10)!, horizontalMicropilote(o, TUBOS[3]!, 10, -0.8, 200, 20)!];
    cerca(b.M, 2 * a.M, 1e-9, "lineal en V");
    expect(horizontalMicropilote(obraMicropilotes({ terreno: { capas: CAPAS.map(({ E: _e, ...c }) => c) } }), TUBOS[3]!, 10, -0.8, 200, 10)).toBeNull();
  });
});

describe("EP1: en un edificio", () => {
  const consultas = (v: Parameters<typeof edificioZapatas>[0] = {}) => consultasCorrida(edificioZapatas(v));
  const proponer = (q: ReturnType<typeof consultas>, armado?: ArmadoProyecto, obra: ObraProyecto = OBRA, op = {}) => {
    const r = comprobarEncepados(q, armado, obra, { proponer: true, todos: true, filas: true, ...op });
    if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
    return { ...r.valor, diagnosticos: r.diagnosticos };
  };
  const de = (l: readonly EncepadoComprobado[], p: string) => l.find((e) => e.pilar === p)!;

  it("la suma de los micropilotes es el axil del pilar y el peso", () => {
    const q = consultas({ sinImperfeccion: true });
    const r = demandasZapata(q, "P5");
    if (!r.valido) throw new Error();
    const D = r.valor;
    for (const n of [2, 3, 4, 6] as const) {
      const e = { n, separacion: 0.9, separacionX: 1.2, giro: 90 as const, h: 0.8 };
      // Con un solo caso base: la reacción de cada micropilote en él suma su axil
      const una = { ...D, combinarEscalar: (v: Float64Array): EscalarCombinado => ({ geo: [], cp: [], elu: [{ comb: "0", situacion: "ELU-ACC", valores: [v[0]!] }] }) };
      const R = reaccionesEncepado(una, e, 40);
      cerca(R.micropilotes.reduce((s, m) => s + m.max, 0), D.porCaso!(0.8)[2]! + 40, 1e-9, `${n}`);
    }
  });

  for (const sismo of [false, true])
    it(`lo propuesto cumple y se vuelve a comprobar igual${sismo ? ", con sismo" : ""}`, () => {
      const q = consultas(sismo ? { sismo: true } : {});
      const p = proponer(q);
      expect(p.resumen.cumplen).toBe(9);
      const armado = armadoPropuestoEncepados(p, undefined);
      expect(comprobarArmado(armado, q.fisico)).toEqual([]);
      const c = comprobarEncepados(q, armado, OBRA, { filas: true });
      if (!c.valido) throw new Error();
      expect(c.valor.encepados.map((e) => [e.pilar, e.cumple, e.aprovechamiento])).toEqual(p.encepados.map((e) => [e.pilar, e.cumple, e.aprovechamiento]));
      // Un puesto menos no cumple: menos canto, un micropilote menos, una barra menos
      const e = de(p.encepados, "P5").encepado as EncepadoCompleto;
      const cumple = (x: EncepadoCompleto) => {
        const y = comprobarEncepados(q, { ...armado, encepados: { P5: x } }, OBRA, {});
        return y.valido && y.valor.encepados[0]!.cumple;
      };
      expect(cumple(e)).toBe(true);
      if (e.h > 0.5) expect(cumple({ ...e, h: Math.round((e.h - 0.05) * 100) / 100 })).toBe(false);
      if (e.n === 4) expect(cumple({ ...e, n: 3 })).toBe(false);
      expect(cumple({ ...e, inferior: { ...e.inferior, nx: e.inferior.nx - 1, ...(e.inferior.ny ? { ny: e.inferior.ny - 1 } : {}) } })).toBe(false);
    });

  it("girar el edificio no cambia los encepados", () => {
    const [a, b] = [0, 30].map((giro) => proponer(consultas({ giro, sinImperfeccion: true })));
    b!.encepados.forEach((e, i) => {
      const o = a!.encepados[i]!;
      expect(e.texto).toBe(o.texto);
      cerca(e.maxima!.valor, o.maxima!.valor, 1e-6, e.pilar);
    });
    // Y sus micropilotes giran con él
    const [p, q0] = [de(b!.encepados, "P1").micropilotes![0]!.punto, de(a!.encepados, "P1").micropilotes![0]!.punto];
    const t = Math.PI / 6;
    cerca(p[0], Math.cos(t) * q0[0] - Math.sin(t) * q0[1], 1e-9, "x");
    cerca(p[1], Math.sin(t) * q0[0] + Math.cos(t) * q0[1], 1e-9, "y");
  });

  it("con el tope escrito, el número sale de él, y sin longitud que decir", () => {
    const q = consultas();
    const con = (compresion: number) => proponer(q, undefined, { micropilotes: { tope: { compresion, traccion: 100, horizontal: 40 } } });
    const [a, b] = [con(180), con(400)];
    expect(a.resumen.micropilotes).toBeGreaterThan(b.resumen.micropilotes);
    expect(b.micropilote!.micropilote.longitud).toBeUndefined();
    expect(b.micropilote!.micropilote.placa).toBeGreaterThanOrEqual(200);
    expect(a.resumen.cumplen).toBe(9);
    for (const e of a.encepados) expect(e.maxima!.valor).toBeLessThanOrEqual(180);
    // Sin lo que resiste a tracción, si algún micropilote tira, no se da por bueno
    const s = proponer(consultas({ sismo: true }), undefined, { micropilotes: { tope: { compresion: 250, horizontal: 60 } } });
    for (const e of s.encepados) if (!e.cumple) expect(e.pendientes.map((x) => x.motivo).join()).toMatch(/tracción/);
  });

  it("sin el terreno, ninguno: lo dice", () => {
    const p = proponer(consultas(), { encepados: { P5: {} } }, {});
    expect(p.encepados[0]).toMatchObject({ pilar: "P5", origen: "sin-encepado", cumple: false });
    expect(p.diagnosticos.some((d) => d.codigo === "comprobacion/micropilotes-sin-terreno")).toBe(true);
  });

  it("dos micropilotes, sólo con una viga que se lleve el momento de lado", () => {
    const q = consultas();
    const obra: ObraProyecto = { micropilotes: { tope: { compresion: 600, traccion: 100, horizontal: 40 } } };
    const sin = proponer(q, { encepados: { P4: {}, P5: {}, P6: {} } }, obra);
    for (const e of sin.encepados) {
      expect(e.encepado!.n).toBe(3);
      expect(e.conVigas!.momento).toBeGreaterThan(20);
    }
    const f = q.fisico.pilares!;
    const [a, b] = [f.find((p) => p.id === "P5")!, f.find((p) => p.id === "P4")!];
    const con = proponer(q, { encepados: { P4: {}, P5: {}, P6: {} }, vigasCimentacion: { VC1: { de: "P4", a: "P5" } } }, obra);
    for (const id of ["P4", "P5"]) {
      const e = de(con.encepados, id);
      expect(e.encepado!.n).toBe(2);
      expect(e.deLado!.vigas).toEqual(["VC1"]);
      // La fila de dos, perpendicular a la viga
      const [p0, p1] = e.micropilotes!.map((m) => m.punto);
      expect(Math.abs((p1![0] - p0![0]) * (a.x - b.x) + (p1![1] - p0![1]) * (a.y - b.y))).toBeLessThan(1e-9);
    }
    expect(de(con.encepados, "P6").encepado!.n).toBe(3);
    const v = con.vigas![0]!;
    expect(v).toMatchObject({ id: "VC1", origen: "propuesto", cumple: true });
    cerca(v.momento!, Math.max(...["P4", "P5"].map((id) => de(con.encepados, id).deLado!.momento)), 1e-9, "el momento de la viga");
    // Sin la viga, o con una que no aguanta, los mismos encepados no cumplen
    const armado = armadoPropuestoEncepados(con, { vigasCimentacion: { VC1: { de: "P4", a: "P5" } } });
    const comprobar = (x: ArmadoProyecto) => {
      const r = comprobarEncepados(q, x, obra, { filas: true });
      if (!r.valido) throw new Error();
      return de(r.valor.encepados, "P5");
    };
    expect(comprobar(armado).cumple).toBe(true);
    expect(comprobar({ ...armado, vigasCimentacion: {} })).toMatchObject({ cumple: false, manda: { id: "momento-lado" } });
    const floja = { ...armado.vigasCimentacion!.VC1!, b: 0.3, h: 0.3, armado: { inferior: { n: 2, diametro: 12 }, superior: { n: 2, diametro: 12 }, cercos: { diametro: 8, separacion: 200 } } };
    expect(comprobar({ ...armado, vigasCimentacion: { VC1: floja as never } }).cumple).toBe(false);
  });

  it("lo del usuario se conserva", () => {
    const p = proponer(consultas(), { micropilote: { tubo: { de: 88.9, e: 9 }, longitud: 14, fijas: ["tubo", "longitud"] }, encepados: { P5: { n: 4, h: 0.9, fijas: ["n", "h"] }, P1: {} } });
    expect(p.micropilote!.micropilote).toMatchObject({ tubo: { de: 88.9, e: 9 }, longitud: 14, fijas: ["tubo", "longitud"] });
    expect(de(p.encepados, "P5").encepado).toMatchObject({ n: 4, h: 0.9, fijas: ["n", "h"] });
    expect(de(p.encepados, "P5").cumple).toBe(true);
    // Un solo pilar, con el micropilote de la obra que ya hay
    const armado = armadoPropuestoEncepados(p, undefined);
    const uno = proponer(consultas(), armado, OBRA, { ids: ["P1"] });
    expect(uno.micropilote!.origen).toBe("proyecto");
    expect(uno.encepados).toHaveLength(1);
  });

  it("no va con zapata: las zapatas lo saltan", () => {
    const q = consultas();
    const r = comprobarZapatas(q, undefined, { terreno: { tensionAdmisible: 200 } }, { enEncepado: ["P5"] });
    if (!r.valido) throw new Error();
    expect(r.valor.zapatas.map((z) => z.pilar)).not.toContain("P5");
    expect(r.valor.zapatas).toHaveLength(8);
  });

  it("la separación mínima", () => {
    expect(separacionMinima(180)).toBe(0.75);
    expect(separacionMinima(280)).toBe(0.85);
    expect(separacionMinima(180, 800)).toBe(0.85);
  });
});

describe("EP1: el proyecto", () => {
  const m = edificioZapatas();
  it("lo que no vale se dice", () => {
    const con = (a: ArmadoProyecto) => comprobarArmado(a, m).map((d) => d.codigo);
    expect(con({ encepados: { P5: {} } })).toEqual([]);
    expect(con({ encepados: { NADIE: {} } })).toEqual(["armado/pilar"]);
    expect(con({ encepados: { P5: { n: 5 as never } } })).toEqual(["armado/encepado"]);
    expect(con({ encepados: { P5: {} }, zapatas: { P5: {} } })).toEqual(["armado/encepado"]);
    expect(con({ encepados: { P5: { material: "NO" } } })).toEqual(["armado/encepado"]);
    expect(con({ micropilote: { longitud: 200 } })).toEqual(["armado/micropilote"]);
  });
  it("sigue a su pilar", () => {
    const a: ArmadoProyecto = { encepados: { P5: { n: 4 }, P1: {} } };
    const d = { ...m, pilares: m.pilares!.filter((p) => p.id !== "P1").map((p) => (p.id === "P5" ? { ...p, id: "PX" } : p)) };
    expect(seguirZapatas(a, new Map([["P5", "PX"]]), m, d)!.encepados).toEqual({ PX: { n: 4 } });
    expect(limpiarArmado(a)!.encepados).toEqual({ P1: {}, P5: { n: 4 } });
    expect(encepadoCompleto(a.encepados!.P5)).toBe(false);
  });
});
