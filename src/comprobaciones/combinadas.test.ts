/**
 * Fase ZC (`docs/fem3d/comprobaciones.md` §8.38): la zapata combinada.
 *
 * - Frente al oráculo independiente (`validacion/co/oraculo_combinada.py`): la presión lineal, las
 *   leyes de M y V a lo largo (por Simpson) y su cierre en el extremo, las bandas a lo ancho, la flexión
 *   resistente (parábola-rectángulo, a ≤ 1,5 % del bloque rectangular), VRd,c, el punzonamiento (con el
 *   perímetro abierto en un lindero, por el contorno recortado) y la rigidez frente al terreno.
 * - Los ejes: pilares no alineados o fuera de la recta, rechazados.
 * - En el edificio: la propuesta cumple, es rígida y un canto menos no; girar el edificio 90° da lo
 *   mismo; con el sismo del programa, nunca menos que la parte estática.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { OBRA } from "../../validacion/co/medirCentradoras.ts";
import { edificioZapatas } from "../../validacion/co/modelosZapatas.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import type { ParrillaCombinada, BarrasZapata } from "./armado.ts";
import { areaPorMetro, cantosUtiles, comprobarCombinada, cortanteResistente, demandasCombinada, ejeCombinada, leyCombinada, momentoResistente, proponerCombinada, type CombinadaCompleta, type DemandasCombinada, type PilarCombinada } from "./combinadas.ts";
import { datosZapata } from "./comprobar/zapatas.ts";
import { comprobarArmado } from "../agente/armaduraBase.ts";
import { armadoPropuestoCombinadas, armadoPropuestoZapatas, comprobarZapatas } from "./zapatas.ts";
import { getConcrete, getFyd } from "./concreta/data/materials.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

interface PilarOraculo {
  pilar: string;
  s: number;
  t: number;
  ax: number;
  ay: number;
}
interface CasoOraculo {
  entrada: { nombre: string; pilares: PilarOraculo[]; cargas: number[][]; L: number; B: number; h: number; centro: number; inferior: ParrillaCombinada; superior?: BarrasZapata; fck: number; fyk: number; recubrimiento: number; k: number };
  salida: {
    resultante: number[];
    p: [number, number];
    secciones: { x: number; M: number; V: number }[];
    pilares: { pilar: string; sigma: number; lados: { signo: 1 | -1; vuelo: number; Mt: number; Td: number; Vt: number; q: number }[] }[];
    MRdInf: number;
    MRdSup: number | null;
    VRdX: number;
    punzonamiento: { pilar: string; u: number; abiertos: number }[];
    lambda: number;
    rigidez: number;
  };
}

const { casos } = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "validacion", "co", "oraculo-combinada.json"), "utf8")) as { casos: CasoOraculo[] };

/** Unas demandas sintéticas: un caso base por combinación, con una combinación de ELU (sin las del terreno). */
function sinteticas(e: CasoOraculo["entrada"]): DemandasCombinada {
  const ps: PilarCombinada[] = e.pilares.map((p) => ({ pilar: p.pilar, punto: [p.s, p.t, 0], giro: 0, cx: p.ax, cy: p.ay, circular: false }));
  const ej = ejeCombinada(ps);
  if (!ej.valido) throw new Error(ej.motivo);
  const cargas = new Float64Array(e.cargas.flat());
  const q = {
    sup: { esLineal: () => true },
    combinar: (v: Float64Array, n: number, f: Float64Array) => {
      const r = new Float64Array(n);
      for (let k = 0; k < f.length; k++) for (let j = 0; j < n; j++) r[j] += f[k]! * v[k * n + j]!;
      return r;
    },
  };
  return { id: "ZC", planta: "CIM", eje: ej.eje, nb: 1, cargas, geo: [], elu: [{ id: "ELU-1", situacion: "ELU-PT", factores: new Float64Array([1]) }], resultante: null, q: q as never };
}

describe("ZC: frente al oráculo", () => {
  for (const c of casos) {
    it(c.entrada.nombre, () => {
      const e = c.entrada;
      const D = sinteticas(e);
      const z: CombinadaCompleta = { pilares: e.pilares.map((p) => p.pilar), L: e.L, B: e.B, h: e.h, centro: e.centro, inferior: e.inferior, ...(e.superior ? { superior: e.superior } : {}) };
      const d = { fck: e.fck, fyk: e.fyk, recubrimiento: e.recubrimiento, pesoEspecifico: 18, rozamiento: 0.5, tierras: 0, balasto: e.k };
      const ley = leyCombinada(D, z, d, new Float64Array([1]));
      const escala = Math.max(...c.salida.secciones.map((s) => Math.abs(s.M)));
      expect(ley.resultante[2]).toBeCloseTo(c.salida.resultante[2]!, 9);
      expect(ley.p[0]).toBeCloseTo(c.salida.p[0], 7);
      expect(ley.p[1]).toBeCloseTo(c.salida.p[1], 7);
      // Las secciones del adaptador están todas en el oráculo (la rejilla y las caras)
      let comparadas = 0;
      for (const s of ley.secciones) {
        const o = c.salida.secciones.find((x) => Math.abs(x.x - s.x) < 1e-9);
        if (!o) continue;
        comparadas++;
        expect(Math.abs(s.M - o.M), `M en ${s.x}`).toBeLessThan(1e-9 * escala);
        expect(Math.abs(s.V - o.V), `V en ${s.x}`).toBeLessThan(1e-9 * escala);
      }
      expect(comparadas).toBe(ley.secciones.length);
      // El cierre: en el extremo derecho, M = 0 y V = 0 (la presión equilibra los pilares)
      const fin = ley.secciones.at(-1)!;
      expect(fin.x).toBeCloseTo(e.L / 2, 12);
      expect(Math.abs(fin.M)).toBeLessThan(1e-9 * escala);
      expect(Math.abs(fin.V)).toBeLessThan(1e-9 * c.salida.resultante[2]!);
      // A lo ancho
      for (const [i, P] of ley.pilares.entries()) {
        const O = c.salida.pilares[i]!;
        expect(P.sigma).toBeCloseTo(O.sigma, 7);
        for (const [k, l] of P.lados.entries()) {
          const ol = O.lados[k]!;
          for (const kk of ["vuelo", "Mt", "Td", "Vt", "q"] as const) expect(l[kk], `${P.pilar} ${l.signo} ${kk}`).toBeCloseTo(ol[kk], 6);
        }
      }
      // Resistencias
      const conc = getConcrete(e.fck);
      const { dx, dsup } = cantosUtiles(z, e.recubrimiento);
      const MRd = momentoResistente(areaPorMetro(e.inferior.x) * e.B, e.B * 1000, dx, conc.fcd, getFyd(e.fyk)).MRd;
      expect(Math.abs(MRd / c.salida.MRdInf - 1)).toBeLessThan(0.015);
      if (e.superior) expect(Math.abs(momentoResistente(areaPorMetro(e.superior) * e.B, e.B * 1000, dsup, conc.fcd, getFyd(e.fyk)).MRd / c.salida.MRdSup! - 1)).toBeLessThan(0.015);
      const rho = (areaPorMetro(e.inferior.x) * e.B) / (e.B * 1000 * dx);
      expect(cortanteResistente(e.B * 1000, dx, rho, e.fck)).toBeCloseTo(c.salida.VRdX, 9);
      // Las filas
      const r = comprobarCombinada(D, z, d);
      const fila = (id: string) => r.filas.find((f) => f.id === id);
      expect(fila("rigidez-terreno")!.aprovechamiento).toBeCloseTo(c.salida.rigidez, 9);
      for (const o of c.salida.punzonamiento) {
        const f = fila(`punzonamiento-${o.pilar}`)!;
        expect(Math.abs(f.aprovechamiento / o.u - 1), o.pilar).toBeLessThan(2e-3);
        expect(f.descripcion.includes("abierto")).toBe(o.abiertos > 0);
      }
    });
  }
});

describe("ZC: los ejes", () => {
  const pc = (pilar: string, x: number, y: number): PilarCombinada => ({ pilar, punto: [x, y, 0], giro: 0, cx: 0.4, cy: 0.4, circular: false });
  it("tres alineados valen; uno separado más de 15° o fuera de la recta, no", () => {
    expect(ejeCombinada([pc("A", 0, 0), pc("B", 3, 0.5), pc("C", 6, 0)]).valido).toBe(true);
    const r = ejeCombinada([pc("A", 0, 0), pc("B", 3, 1.2), pc("C", 6, 0)]);
    expect(r.valido ? "" : r.motivo).toMatch(/no está alineado/);
    const f = ejeCombinada([pc("A", 0, 0), pc("B", 7, 0), pc("C", 6, 0)]);
    expect(f.valido ? "" : f.motivo).toMatch(/no está entre/);
    expect(ejeCombinada([pc("A", 0, 0)]).valido).toBe(false);
  });
  it("girado: los ejes siguen a la recta y los lados del pilar se proyectan", () => {
    const r = ejeCombinada([{ ...pc("A", 0, 0), cx: 0.6, cy: 0.3 }, { ...pc("B", 0, 5), cx: 0.6, cy: 0.3 }]);
    if (!r.valido) throw new Error(r.motivo);
    expect(r.eje.angulo).toBeCloseTo(90, 12);
    expect(r.eje.pilares[1]!.s).toBeCloseTo(5, 12);
    // El canto (0,6, según X) queda a lo ancho de la zapata
    expect(r.eje.pilares[0]!.ax).toBeCloseTo(0.3, 12);
    expect(r.eje.pilares[0]!.ay).toBeCloseTo(0.6, 12);
  });
});

function consultas(f: ModeloFisico): Consultas {
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return new Consultas(f, c, r.casos, {}, r.modal);
}

describe("ZC: en el edificio", () => {
  const d = datosZapata(25, undefined, OBRA.terreno);
  it("la propuesta cumple y es rígida, y un canto menos no; girado 90°, lo mismo", () => {
    const q = consultas(edificioZapatas({ sinImperfeccion: true }));
    const D = demandasCombinada(q, "ZC1", { pilares: ["P1", "P2"] });
    if (!D.valido) throw new Error("demandas");
    // ZC-c: la resultante de G + Q, a mitad (los dos pilares cargan igual)
    expect(D.valor.resultante).toBeCloseTo(3, 6);
    const p = proponerCombinada(D.valor, { pilares: ["P1", "P2"] }, d);
    expect(p.motivo).toBeUndefined();
    const z = p.zapata!;
    expect(p.comprobacion.cumple).toBe(true);
    expect(p.comprobacion.rigida).toBe(true);
    const menos = comprobarCombinada(D.valor, { ...z, h: Math.round((z.h - 0.05) * 100) / 100 }, d);
    expect(!menos.cumple || !menos.rigida).toBe(true);
    // Girado: el edificio entero 90° (sin la imperfección global, que va según X e Y del proyecto); los mismos aprovechamientos
    const g = consultas(edificioZapatas({ giro: 90, sinImperfeccion: true }));
    const Dg = demandasCombinada(g, "ZC1", { pilares: ["P1", "P2"] });
    if (!Dg.valido) throw new Error("demandas");
    const cg = comprobarCombinada(Dg.valor, z, d);
    const c0 = comprobarCombinada(D.valor, z, d);
    expect(cg.filas.map((f) => f.id).sort()).toEqual(c0.filas.map((f) => f.id).sort());
    for (const f of cg.filas) {
      const a = c0.filas.find((x) => x.id === f.id)!.aprovechamiento;
      if (a > 1e6) continue; // un vuelco sin momento volcador: FS enorme y de redondeo
      expect(Math.abs(f.aprovechamiento - a), f.id).toBeLessThan(1e-7 * Math.max(1, a));
    }
  });

  it("con el sismo del programa: nunca menos que sin la amplitud", () => {
    const q = consultas(edificioZapatas({ sismo: true }));
    const D = demandasCombinada(q, "ZC1", { pilares: ["P1", "P2"] });
    if (!D.valido) throw new Error("demandas");
    const z: CombinadaCompleta = { pilares: ["P1", "P2"], L: 7.2, B: 2.4, h: 0.9, centro: 3, inferior: { x: { diametro: 16, separacion: 150 }, y: { diametro: 16, separacion: 150 } }, superior: { diametro: 20, separacion: 150 } };
    const c = comprobarCombinada(D.valor, z, d);
    expect(c.filas.some((f) => f.comb?.startsWith("ELU-SIS"))).toBe(true);
    // La parte estática sola (sin el sismo): las mismas combinaciones con su amplitud a cero
    const q0 = D.valor.q;
    const sinSismo = { combinar: (v: Float64Array, n: number, f: Float64Array) => q0.combinar(v, n, f), sup: { esLineal: (f: Float64Array) => q0.sup.esLineal(f), partir: (v: Float64Array, n: number, f: Float64Array) => ({ ...q0.sup.partir(v, n, f), sismo: new Float64Array(n) }) } };
    const sin: DemandasCombinada = { ...D.valor, q: sinSismo as never };
    const s = comprobarCombinada(sin, z, d);
    for (const f of s.filas) {
      const con = c.filas.find((x) => x.id === f.id);
      if (!con || !Number.isFinite(f.aprovechamiento) || f.id.startsWith("overturn")) continue;
      expect(con.aprovechamiento, f.id).toBeGreaterThanOrEqual(f.aprovechamiento - 1e-9);
    }
  });
});

/** Un pórtico de un vano corto (P1–P2, a `luz`) y un pilar lejano (P3), con mucha carga: las aisladas de P1 y P2 se pisan. */
function porticoCercano(luz = 1.8, P2y = 0): ModeloFisico {
  const pil = (id: string, x: number, y: number) => ({ id, x, y, desde: "CIM", hasta: "F1", seccion: "p" });
  const cargas = ["P1", "P2", "P3"].flatMap((id, i) => {
    const [x, y] = [[0, 0], [luz, P2y], [9, 0]][i]!;
    return [
      { tipo: "puntual" as const, id: `G-${id}`, caso: "G", planta: "F1", x: x!, y: y!, F: [0, 0, -600] as [number, number, number] },
      { tipo: "puntual" as const, id: `Q-${id}`, caso: "Q", planta: "F1", x: x!, y: y!, F: [0, 0, -300] as [number, number, number] },
    ];
  });
  return {
    plantas: [{ id: "F1", altura: null }, { id: "CIM", altura: 3 }],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }],
    secciones: [{ id: "p", material: "H", forma: "rectangular", b: 0.4, h: 0.4 }, { id: "v", material: "H", forma: "rectangular", b: 0.3, h: 0.5 }],
    pilares: [pil("P1", 0, 0), pil("P2", luz, P2y), pil("P3", 9, 0)],
    vigas: [{ id: "V1", planta: "F1", puntos: [[0, 0], [luz, P2y]], seccion: "v" }],
    casos: [{ id: "G", accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
    cargas,
    acciones: { imperfeccion: { aplicar: false }, segundoOrden: { amplificar: false } },
  };
}

describe("ZC-a: al proponer, las aisladas que se pisan", () => {
  it("dos alineadas se unen en una combinada que cumple; comprobada como del proyecto, lo mismo", () => {
    const f = porticoCercano();
    const q = consultas(f);
    const p = comprobarZapatas(q, undefined, OBRA, { proponer: true });
    if (!p.valido) throw new Error("zapatas");
    expect(p.valor.zapatas.map((z) => z.pilar)).toEqual(["P3"]);
    expect(p.valor.combinadas!.map((z) => [z.id, z.pilares, z.origen, z.une, z.cumple, z.rigida])).toEqual([["ZC1", ["P1", "P2"], "propuesto", true, true, true]]);
    expect(p.diagnosticos.map((d) => d.codigo)).not.toContain("comprobacion/zapatas-solapadas");
    const z = p.valor.combinadas![0]!.zapata!;
    // ZC-c: centrada en la resultante (las dos cargas iguales: a mitad)
    expect(z.centro).toBeCloseTo(0.9, 9);
    const zapatas = armadoPropuestoZapatas(p.valor, undefined);
    const combinadas = armadoPropuestoCombinadas(p.valor, undefined);
    expect(Object.keys(zapatas)).toEqual(["P3"]);
    expect(Object.keys(combinadas)).toEqual(["ZC1"]);
    expect(comprobarArmado({ zapatas, zapatasCombinadas: combinadas }, f)).toEqual([]);
    const c = comprobarZapatas(q, zapatas, OBRA, { combinadas });
    if (!c.valido) throw new Error("zapatas");
    expect(c.valor.combinadas!.map((x) => [x.id, x.origen, x.cumple, x.aprovechamiento, x.texto])).toEqual(p.valor.combinadas!.map((x) => [x.id, "proyecto", x.cumple, x.aprovechamiento, x.texto]));
    expect(c.valor.zapatas.map((x) => x.pilar)).toEqual(["P3"]);
  });

  it("si no están alineadas no se unen, y se dice", () => {
    // P2 fuera de la recta de P1 a P3 no cuenta: el grupo es P1–P2, alineados siempre (dos pilares); con P2 cerca de los dos, tres en L
    const b = porticoCercano(1.8, 0);
    const f: ModeloFisico = {
      ...b,
      pilares: [...b.pilares!, { id: "P4", x: 0, y: 1.8, desde: "CIM", hasta: "F1", seccion: "p" }],
      vigas: [...b.vigas!, { id: "V2", planta: "F1", puntos: [[0, 0], [0, 1.8]], seccion: "v" }],
      cargas: [...b.cargas!, { tipo: "puntual", id: "G-P4", caso: "G", planta: "F1", x: 0, y: 1.8, F: [0, 0, -600] }],
    };
    const q = consultas(f);
    const p = comprobarZapatas(q, undefined, OBRA, { proponer: true });
    if (!p.valido) throw new Error("zapatas");
    expect(p.valor.combinadas).toBeUndefined();
    expect(p.diagnosticos.map((d) => d.codigo)).toContain("comprobacion/zapatas-sin-unir");
    expect(p.diagnosticos.map((d) => d.codigo)).toContain("comprobacion/zapatas-solapadas");
  });
});
