/**
 * CO2-m (`docs/fem3d/comprobaciones.md` §8.57): corridas y refuerzo de diámetros distintos en una cara
 * de una viga.
 *
 * - La sección, frente a un oráculo aparte en Python que pone cada barra a su profundidad.
 * - Del mismo diámetro, el refuerzo son sólo más barras: la comprobación es la de la superior entera, bit a bit.
 * - Más refuerzo o más grueso nunca baja lo que resiste; el de abajo sólo cuenta en el centro.
 * - Lo del usuario se conserva al proponer; el despiece y el dibujo ponen las barras que se escriben.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { porticoVigas } from "../../validacion/co/modelosVigas.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { armadoViga, conRefuerzos, erroresArmadoViga, sumarBarras, textoArmadoViga, type ArmadoVanoViga, type BarrasCara } from "./armado.ts";
import { proponerVano } from "./armar/vigas.ts";
import { capacidadEn, capacidadPortico } from "./capacidadVigas.ts";
import { comprobarVano, entradaModuloViga, filasCara, type ComprobacionVano } from "./comprobar/vigas.ts";
import { calcRCBeam } from "./concreta/lib/calculations/rcBeams.ts";
import { demandasViga, type DemandasViga } from "./demandas/vigas.ts";
import { despiecePortico, type DatosDespiece } from "./despieceVigas.ts";
import { alzadoVano, seccionVigaArmada } from "./dibujoArmado.ts";
import type { Portico, VanoPortico } from "./porticos.ts";

type Grupos = [number, number][];
interface Caso {
  id: string;
  b: number;
  h: number;
  fck: number;
  fyk: number;
  recubrimiento: number;
  cercos: [number, number, number];
  inferior: Grupos;
  superior: Grupos;
  Ms: [number, number];
  MRdPositivo: number;
  MRdNegativo: number;
  VRdsPositivo: number;
  VRdsNegativo: number;
  wkPositivo: number;
  wkNegativo: number;
  separacionInferior: number;
  separacionSuperior: number;
}
const { casos } = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "validacion", "co", "oraculo-viga-mixta.json"), "utf8")) as { casos: Caso[] };
const cerca = (a: number, b: number, tol: number, que: string) => expect(Math.abs(a - b) / Math.abs(b), `${que}: ${a} frente a ${b}`).toBeLessThanOrEqual(tol);
const barras = (n: number, diametro: number): BarrasCara => ({ n, diametro });
const numero = (t: string | undefined) => Number(/([\d.,]+) mm/.exec(t ?? "")![1]!.replace(",", "."));

describe("CO2-m: la sección con diámetros mezclados, frente al oráculo", () => {
  for (const c of casos)
    it(c.id, () => {
      const [ci, ri] = c.inferior.map(([n, o]) => barras(n, o));
      const [cs, rs] = c.superior.map(([n, o]) => barras(n, o));
      // El módulo, con la sección de cada cara en la zona que lleva su refuerzo
      const de = (a: ArmadoVanoViga) => armadoViga(a, { fyk: c.fyk, recubrimiento: c.recubrimiento });
      const cercos = { diametro: c.cercos[0], separacion: c.cercos[1], ramas: c.cercos[2] };
      const g = { b: c.b, h: c.h, fck: c.fck };
      const e = { positivo: 1, negativo: 1, cortante: 1, cpPositivo: c.Ms[0], cpNegativo: c.Ms[1] };
      // (la inferior mezclada, como si fuera la corrida: aquí se mira la sección, no la zona)
      const entrada = { ...entradaModuloViga(g, de({ inferior: ci!, superior: cs!, ...(rs ? { refuerzoInicio: rs } : {}), cercos }), "inicio", e) };
      const inf = sumarBarras(ci!, ri);
      Object.assign(entrada, { vano_bot_nBars: inf.n, vano_bot_barDiam: inf.diametro, apoyo_bot_nBars: inf.n, apoyo_bot_barDiam: inf.diametro });
      const r = calcRCBeam(entrada);
      cerca(r.vano.MRd, c.MRdPositivo, 0.012, "MRd+");
      cerca(r.apoyo.MRd, c.MRdNegativo, 0.012, "MRd−");
      cerca(r.vano.VRds, c.VRdsPositivo, 0.003, "VRd,s abajo");
      cerca(r.apoyo.VRds, c.VRdsNegativo, 0.003, "VRd,s arriba");
      for (const [cara, sec, b, wk, s] of [["inf", r.vano, inf, c.wkPositivo, c.separacionInferior], ["sup", r.apoyo, sumarBarras(cs!, rs), c.wkNegativo, c.separacionSuperior]] as const) {
        const filas = filasCara(entrada, cara, sec, b);
        const f = filas.find((x) => x.id === "cracking")!;
        cerca(f.utilization * 0.3, wk, 0.015, `wk ${cara}`);
        cerca(numero(filas.find((x) => x.id === "bar-spacing")!.value), s, 0.02, `separación ${cara}`);
        // Lo demás es del módulo
        expect(filas.map((x) => x.id)).toEqual(sec.checks.map((x) => x.id));
      }
    });
});

let d: DemandasViga;
beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
  const f = porticoVigas({});
  const c = compilar(f);
  if (!c.valido) throw new Error("no compila");
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error("no calcula");
  const x = demandasViga(new Consultas(f, c, r.casos, {}, r.modal), "F1-X0");
  if (!x.valido) throw new Error("sin demandas");
  d = x.valor;
});

const BASE: ArmadoVanoViga = { inferior: barras(3, 16), superior: barras(2, 12), cercos: { diametro: 8, separacion: 150 } };
const comprobar = (a: ArmadoVanoViga) => comprobarVano(d, d.vanos[0]!, armadoViga(a));
const u = (c: ComprobacionVano, id: string) => c.filas.find((f) => f.id === id)!.aprovechamiento;

describe("CO2-m: comprobar un vano con refuerzos", () => {
  it("del mismo diámetro que las corridas, es la superior entera de antes, bit a bit", () => {
    const entera = { ...BASE, superiorInicio: barras(4, 12), superiorFin: barras(5, 12) };
    const suma = { ...BASE, refuerzoInicio: barras(2, 12), refuerzoFin: barras(3, 12) };
    expect(conRefuerzos(entera)).toEqual(suma);
    expect(comprobar(suma)).toEqual(comprobar(entera));
    expect(textoArmadoViga(suma)).toBe(textoArmadoViga(entera));
  });

  it("más grueso resiste más: 2Ø12 + 1Ø16 queda entre 3Ø12 y 3Ø16; y sólo cambia su zona", () => {
    const con = (r: BarrasCara) => comprobar({ ...BASE, refuerzoInicio: r });
    const [a, m, b] = [con(barras(1, 12)), con(barras(1, 16)), comprobar({ ...BASE, superiorInicio: barras(3, 16) })];
    for (const id of ["inicio/sup-bending", "inicio/sup-as-min"]) {
      expect(u(m, id)).toBeLessThan(u(a, id));
      expect(u(m, id)).toBeGreaterThan(u(b, id));
    }
    const deOtras = (c: ComprobacionVano) => c.filas.filter((f) => !f.id.startsWith("inicio/"));
    expect(deOtras(m)).toEqual(deOtras(a));
  });

  it("el refuerzo de abajo cuenta en el centro y en la flecha, no junto a los apoyos", () => {
    const [a, b] = [comprobar(BASE), comprobar({ ...BASE, refuerzoInferior: barras(1, 20) })];
    expect(u(b, "centro/inf-bending")).toBeLessThan(u(a, "centro/inf-bending"));
    expect(u(b, "flecha-total")).toBeLessThan(u(a, "flecha-total"));
    const deApoyos = (c: ComprobacionVano) => c.filas.filter((f) => /^(inicio|fin)\//.test(f.id));
    expect(deApoyos(b)).toEqual(deApoyos(a));
  });

  it("si las barras no caben, no cumple; y el dato se valida", () => {
    const c = comprobar({ ...BASE, refuerzoInicio: barras(8, 25) });
    expect(c.filas.find((f) => f.id === "inicio/sup-bar-spacing-impossible")?.estado).toBe("fail");
    expect(erroresArmadoViga({ ...BASE, refuerzoFin: barras(1, 16) })).toEqual([]);
    expect(erroresArmadoViga({ ...BASE, refuerzoFin: barras(0, 16) }).join()).toContain("el refuerzo superior del fin");
    expect(erroresArmadoViga({ ...BASE, superiorFin: barras(3, 16), refuerzoFin: barras(1, 16) }).join()).toContain("no de las dos maneras");
    expect(textoArmadoViga({ ...BASE, refuerzoFin: barras(1, 16), refuerzoInferior: barras(1, 20) })).toBe("inf 3Ø16 (centro 3Ø16 + 1Ø20) · sup 2Ø12 (fin 2Ø12 + 1Ø16) · cØ8/150");
  });

  it("al proponer, los refuerzos del usuario se conservan y lo demás se busca con ellos", () => {
    const usuario: ArmadoVanoViga = { ...BASE, refuerzoInicio: barras(2, 16), refuerzoInferior: barras(1, 20), fijas: ["refuerzoInferior", "refuerzoInicio"] };
    const p = proponerVano(d, d.vanos[0]!, undefined, { usuario });
    expect(p.armado).toMatchObject({ refuerzoInicio: barras(2, 16), refuerzoInferior: barras(1, 20), fijas: usuario.fijas });
    expect(p.armado!.superiorInicio).toBeUndefined();
    expect(p.comprobacion!.filas.every((f) => f.estado !== "fail")).toBe(true);
    expect(comprobar(p.armado!)).toEqual(p.comprobacion);
    // Un apoyo que ha dejado sin refuerzo lleva sólo las corridas
    const sin = proponerVano(d, d.vanos[0]!, undefined, { usuario: { ...BASE, fijas: ["refuerzoInicio"] } });
    expect(sin.armado!.refuerzoInicio ?? sin.armado!.superiorInicio).toBeUndefined();
    // Con las corridas también suyas y escasas, lo dice y no las toca
    const corta = proponerVano(d, d.vanos[0]!, undefined, { usuario: { ...BASE, superior: barras(2, 12), refuerzoInicio: barras(1, 12), refuerzoFin: barras(1, 12), fijas: ["superior", "refuerzoInicio", "refuerzoFin"] } });
    if (corta.aviso) expect(corta.aviso).toContain("con su refuerzo 1Ø12");
    expect(corta.armado?.superior ?? barras(2, 12)).toEqual(barras(2, 12));
  });
});

// ─── El despiece, el área capaz y el dibujo ────────────────────────────────────────────────────────

const G = { b: 300, h: 500, fck: 25 };
const vano = (clave: string, desde: number, hasta: number, apoyos: [number | null, number | null], invertida = false): VanoPortico => ({ clave, viga: "V", vano: Number(clave.split("/")[1]), invertida, desde, hasta, apoyos, seccion: "V30x50", geometria: G });
const PORTICO: Portico = {
  id: "V",
  planta: "N",
  nombre: "",
  vigas: [{ id: "V", invertida: false, x: [0, 12] }],
  apoyos: [0, 6, 9].map((x, i) => ({ objeto: `P${i + 1}`, tipo: "pilar" as const, eje: x, caras: [x - 0.2, x + 0.2] as [number, number] })),
  vanos: [vano("V/0", 0.2, 5.8, [0, 1]), vano("V/1", 6.2, 8.8, [1, 2]), vano("V/2", 9.2, 10.5, [2, null])],
  x: [-0.2, 10.5],
  quiebros: [],
};
const LB: Record<number, [number, number]> = { 12: [0.5, 0.7], 16: [0.65, 0.95], 20: [0.8, 1.15], 25: [1, 1.45] };
const DATOS: DatosDespiece = { recubrimiento: 30, cotTheta: 2, anclajes: { "V/0": LB, "V/1": LB, "V/2": LB } };

describe("CO2-m: el despiece, el área capaz y el dibujo", () => {
  it("las corridas pasan sobre el apoyo y cada refuerzo es su barra; el de abajo, en el centro del vano", () => {
    const a: ArmadoVanoViga = { ...BASE, refuerzoFin: barras(1, 16), refuerzoInferior: barras(1, 20) };
    const b: ArmadoVanoViga = { ...BASE, refuerzoInicio: barras(2, 20) };
    const x = despiecePortico(PORTICO, { "V/0": a, "V/1": b, "V/2": BASE }, DATOS);
    const de = (papel: string) => x.barras.filter((y) => y.papel === papel).map((y) => [y.n, y.diametro, y.origen.map((o) => `${o.clave}:${o.ruta}`).join(" ")]);
    expect(de("corrida")).toEqual([[2, 12, "V/0:superior V/1:superior V/2:superior"]]);
    expect(de("apoyo")).toEqual([[1, 16, "V/0:refuerzoFin"], [2, 20, "V/1:refuerzoInicio"]]);
    expect(de("centro")).toEqual([[1, 20, "V/0:refuerzoInferior"]]);
    const c = x.barras.find((y) => y.papel === "centro")!;
    // La zona central (de L/4 a 3L/4) más el decalaje y el anclaje a cada lado, sin llegar a los apoyos
    expect(c.x[0]).toBeLessThan(0.2 + 5.6 / 4 - 0.8);
    expect(c.x[0]).toBeGreaterThan(0.2);
    expect(c.x[0] - 0.2).toBeCloseTo(5.8 - c.x[1], 9);
    // En la sección del apoyo están las dos: el área capaz da el MRd de la mezcla del módulo
    const cap = capacidadPortico(PORTICO, x, DATOS);
    const entrada = entradaModuloViga(G, armadoViga(a), "centro", { positivo: 1, negativo: 1, cortante: 1, cpPositivo: 0, cpNegativo: 0 });
    const m = calcRCBeam(entrada).vano.MRd;
    expect(Math.abs(capacidadEn(cap.My, 3)!.max / m - 1)).toBeLessThan(1e-9);
  });

  it("en un vano corto, el refuerzo de abajo se ancla en los apoyos", () => {
    const x = despiecePortico(PORTICO, { "V/1": { ...BASE, refuerzoInferior: barras(1, 25) } }, DATOS);
    const c = x.barras.find((y) => y.papel === "centro")!;
    expect(c.x[0]).toBeLessThan(6.2);
    expect(c.x[1]).toBeGreaterThan(8.8);
  });

  it("la sección dibuja las corridas en las esquinas y el refuerzo entre ellas, con el mismo hueco entre todas", () => {
    const s = seccionVigaArmada(G, { ...BASE, refuerzoInicio: barras(2, 20) }, "inicio", 30);
    const sup = s.barras.filter((b) => b.grupo === "superior");
    expect(sup.map((b) => [b.diametro, b.ruta])).toEqual([[12, "superior"], [20, "refuerzoInicio"], [20, "refuerzoInicio"], [12, "superior"]]);
    const huecos = sup.slice(1).map((b, i) => b.x - b.diametro / 2 - (sup[i]!.x + sup[i]!.diametro / 2));
    for (const h of huecos) expect(h).toBeCloseTo((300 - 76 - 64) / 3, 9);
    // Todas apoyadas en el cerco
    for (const b of sup) expect(b.y + b.diametro / 2).toBeCloseTo(250 - 38, 9);
    const al = alzadoVano(6, { ...BASE, refuerzoInicio: barras(2, 20), refuerzoInferior: barras(1, 16) });
    expect(al.zonas.map((z) => z.superiorPropia)).toEqual([true, false, false]);
    expect(al.refuerzoInferior).toEqual(barras(1, 16));
  });

  it("con armados al azar: en cada zona están las corridas y su refuerzo, y nada sale del pórtico", () => {
    let semilla = 777;
    const azar = () => (semilla = (semilla * 1103515245 + 12345) % 2147483648) / 2147483648;
    const de = <T>(xs: readonly T[]): T => xs[Math.floor(azar() * xs.length)]!;
    const area = (b?: BarrasCara) => (b ? (b.n * Math.PI * b.diametro ** 2) / 4 : 0);
    const r = () => (azar() < 0.6 ? barras(de([1, 2, 3]), de([12, 16, 20])) : undefined);
    for (let caso = 0; caso < 300; caso++) {
      const p: Portico = { ...PORTICO, vanos: PORTICO.vanos.map((v) => ({ ...v, invertida: azar() < 0.3 })) };
      const armados: Record<string, ArmadoVanoViga> = {};
      for (const v of p.vanos) armados[v.clave] = JSON.parse(JSON.stringify({ inferior: barras(de([2, 3]), de([12, 16])), superior: barras(de([2, 3]), de([12, 16])), cercos: BASE.cercos, refuerzoInicio: r(), refuerzoFin: r(), refuerzoInferior: r() })) as ArmadoVanoViga;
      const x = despiecePortico(p, armados, DATOS);
      const en = (cara: string, s: number) => x.barras.filter((b) => b.cara === cara && b.x[0] <= s + 1e-9 && b.x[1] >= s - 1e-9).reduce((t, b) => t + area(b), 0);
      for (const v of p.vanos) {
        const a = armados[v.clave]!;
        const L = v.hasta - v.desde;
        const [izq, der] = v.invertida ? [a.refuerzoFin, a.refuerzoInicio] : [a.refuerzoInicio, a.refuerzoFin];
        for (const [s, sup, inf] of [[v.desde + L / 8, izq, undefined], [v.desde + L / 2, undefined, a.refuerzoInferior], [v.hasta - L / 8, der, undefined]] as const) {
          expect(en("superior", s), `caso ${caso} ${v.clave}`).toBeGreaterThanOrEqual(area(a.superior) + area(sup) - 1e-6);
          expect(en("inferior", s), `caso ${caso} ${v.clave}`).toBeGreaterThanOrEqual(area(a.inferior) + area(inf) - 1e-6);
        }
      }
      for (const b of x.barras) {
        expect(b.x[0]).toBeGreaterThanOrEqual(p.x[0] - 1e-9);
        expect(b.x[1]).toBeLessThanOrEqual(p.x[1] + 1e-9);
        expect(b.x[1]).toBeGreaterThan(b.x[0]);
      }
    }
  });
});
