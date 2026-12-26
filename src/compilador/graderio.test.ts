/**
 * Las vigas que van con una rampa (fase LI, tramo LI7: `docs/fem3d/losas-inclinadas.md` §17): un graderío
 * con vigas y pilares.
 * - una viga de la planta de la rampa dibujada dentro de ella sigue su plano y se une a su losa;
 * - en un pilar que la rampa cruza, llega al nudo en que lo parte, y el pilar es rígido en su canto;
 * - en el lado bajo y en el alto, comparte nudo con lo de la planta;
 * - su peso, por su longitud real; girado y trasladado, lo mismo;
 * - contraste: el mismo forjado como faldón de LI1 (validado con OpenSeesPy), con sus vigas y pilares;
 * - `nivel` lleva la contraria a la regla; un tramo que cruza el borde sin un punto en él es un error;
 * - un pilar cerca del lado alto con una viga de la planta de más canto que la rampa no se parte.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { calcular } from "../motor/calcular.ts";
import type { ModeloAnalitico, ResultadoCaso } from "../motor/modelo.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { casosValidos } from "../pruebas/comparar.ts";
import { valido } from "../pruebas/metamorficasFisicas.ts";
import { H, rampa, X1, Y0 } from "../pruebas/rampas.ts";
import { vistaAlzado } from "../agente/render/alzado.ts";
import { compilar, type ResultadoCompilacion } from "./compilar.ts";
import type { ModeloFisico, OpcionesCompilacion, Vec2, Viga } from "./fisico.ts";
import { inclinacionFisico } from "./inclinacion.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

type Valido = Extract<ResultadoCompilacion, { valido: true }>;
const OP: OpcionesCompilacion = { tamanoMalla: 0.5 };
const resuelto = (r: Valido): ResultadoCaso[] => casosValidos(calcular(r.modelo));
const codigos = (r: ResultadoCompilacion) => r.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.codigo);
const reaccion = (m: ModeloAnalitico, c: ResultadoCaso, gdl = 2) => (m.apoyos ?? []).reduce((t, a) => t + c.reacciones[6 * a.nudo + gdl]!, 0);

/** El graderío de prueba: 6 × 4 m al 50 %, de P0 (+3) a P1 (+6). */
const [A, B, T, P, Z0] = [6, 4, 0.25, 0.5, 3];
const GAMMA = 25;
const [BV, HV] = [0.3, 0.5];
const zPlano = (x: number) => Z0 + P * x;
const PILARES: Vec2[] = [[2, 1], [2, 3], [4, 1], [4, 3]];

interface Opciones {
  /** Sin vigas (sólo los pilares). */
  sinVigas?: boolean;
  /** Como faldón de una sola planta (LI1), con sus dos apoyos en ella. */
  faldon?: boolean;
  giro?: number;
  mover?: Vec2;
  nivel?: Viga["nivel"];
  /** Vigas de más. */
  mas?: Viga[];
  /** LI9: los pilares, hasta la cota de la planta (`nivelCabeza: "planta"`). */
  cabezaPlanta?: boolean;
}

function graderio(o: Opciones = {}): ModeloFisico {
  const a = ((o.giro ?? 0) * Math.PI) / 180;
  const [c, s] = [Math.round(Math.cos(a) * 1e12) / 1e12, Math.round(Math.sin(a) * 1e12) / 1e12];
  const [tx, ty] = o.mover ?? [0, 0];
  const G = ([x, y]: Vec2): Vec2 => [c * x - s * y + tx, s * x + c * y + ty];
  const xy = (q: Vec2) => ({ x: G(q)[0], y: G(q)[1] });
  const v = (id: string, pts: Vec2[]): Viga => ({ id, planta: "P1", puntos: pts.map(G), seccion: "v", ...(o.nivel ? { nivel: o.nivel } : {}) });
  return {
    plantas: o.faldon
      ? [{ id: "P1", altura: null, diafragma: "ninguno" }, { id: "C", altura: Z0 + P * A }]
      : [{ id: "P1", altura: null, diafragma: "ninguno" }, { id: "P0", altura: P * A, diafragma: "ninguno" }, { id: "C", altura: Z0 }],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }],
    secciones: [
      { id: "p", material: "H", forma: "rectangular", b: 0.3, h: 0.3 },
      { id: "v", material: "H", forma: "rectangular", b: BV, h: HV },
    ],
    pilares: PILARES.map((q, i) => ({ id: `G${i + 1}`, ...xy(q), giro: o.giro ?? 0, desde: "C", hasta: "P1", seccion: "p", ...(o.cabezaPlanta ? { nivelCabeza: "planta" as const } : {}) })),
    vigas: [
      ...(o.sinVigas
        ? []
        : [
            v("VL1", [[0, 1], [2, 1], [4, 1], [A, 1]]),
            v("VL2", [[0, 3], [2, 3], [4, 3], [A, 3]]),
            v("VT1", [[2, 1], [2, 3]]),
            v("VT2", [[4, 1], [4, 3]]),
          ]),
      ...(o.mas ?? []),
    ],
    losas: [
      {
        id: "F",
        planta: "P1",
        material: "H",
        espesor: T,
        eje1: o.giro ?? 0,
        contorno: ([[0, 0], [A, 0], [A, B], [0, B]] as Vec2[]).map(G),
        plano: [xy([A, 2]), o.faldon ? { ...xy([0, 2]), dz: -P * A } : { ...xy([0, 2]), planta: "P0" }],
      },
    ],
    apoyosLineales: [
      { id: "bajo", planta: o.faldon ? "P1" : "P0", puntos: [G([0, 0]), G([0, B])], coartados: [true, true, true, false, false, false] },
      { id: "alto", planta: "P1", puntos: [G([A, 0]), G([A, B])], coartados: [true, true, true, false, false, false] },
    ],
    casos: [{ id: "G", pesoPropio: true }, { id: "Q", accion: { tipo: "Q", psi: "uso-C" } }],
    cargas: [{ tipo: "superficie", id: "q", caso: "Q", planta: "P1", losa: "F", q: [0, 0, -5] }],
  };
}

const barrasDe = (r: Valido, pieza: string) => (r.mapeo.piezas[pieza] ?? []).map((i) => r.modelo.barras![i]!);
/** Los dos extremos del tramo flexible de una barra. */
const extremos = (m: ModeloAnalitico, b: NonNullable<ModeloAnalitico["barras"]>[number]) =>
  ([0, 1] as const).map((e) => {
    const n = m.nudos[b.nudos[e]]!;
    const d = (e === 0 ? b.offsets?.i : b.offsets?.j) ?? [0, 0, 0];
    return [n.x + d[0], n.y + d[1], n.z + d[2]] as const;
  });

describe("LI7: las vigas de un graderío siguen su plano", () => {
  it("cada viga dibujada dentro de la rampa va en su plano, de la cota de P0 a la de P1", () => {
    const r = valido(compilar(graderio(), OP));
    const m = r.modelo;
    for (const id of ["VL1", "VL2", "VT1", "VT2"]) {
      const bs = barrasDe(r, id);
      expect(bs.length).toBeGreaterThan(1);
      for (const b of bs) for (const [x, , z] of extremos(m, b)) expect(Math.abs(z - zPlano(x))).toBeLessThan(1e-9);
    }
    // Las longitudinales, de punta a punta; las transversales, horizontales a su cota
    const zs = barrasDe(r, "VL1").flatMap((b) => b.nudos.map((n) => m.nudos[n]!.z));
    expect(Math.min(...zs)).toBeCloseTo(Z0, 12);
    expect(Math.max(...zs)).toBeCloseTo(Z0 + P * A, 12);
    for (const b of barrasDe(r, "VT1")) for (const n of b.nudos) expect(m.nudos[n]!.z).toBeCloseTo(zPlano(2), 12);
    for (const b of barrasDe(r, "VT2")) for (const n of b.nudos) expect(m.nudos[n]!.z).toBeCloseTo(zPlano(4), 12);
  });

  it("comparten los nudos de la losa de la rampa a lo largo de su eje", () => {
    const r = valido(compilar(graderio(), OP));
    const deLosa = new Set(r.modelo.laminas!.flatMap((l) => [...l.nudos]));
    // Todos, salvo los de los pilares (su huella es rígida: la losa llega a ellos por su enlace)
    const dePilar = new Set(PILARES.flatMap((_, i) => barrasDe(r, `G${i + 1}`).flatMap((b) => [...b.nudos])));
    for (const [id, minimo] of [["VL1", 8], ["VL2", 8], ["VT1", 1], ["VT2", 1]] as const) {
      const ns = [...new Set(barrasDe(r, id).flatMap((b) => [...b.nudos]))].filter((n) => !dePilar.has(n));
      expect(ns.length).toBeGreaterThanOrEqual(minimo);
      for (const n of ns) expect(deLosa.has(n)).toBe(true);
    }
  });

  it("LI9: cada pilar acaba en la rampa (nada le llega a la cota de la planta), con las vigas en su cabeza y rígido en su canto", () => {
    const r = valido(compilar(graderio(), OP));
    const m = r.modelo;
    PILARES.forEach(([x, y], i) => {
      const id = `G${i + 1}`;
      const bs = barrasDe(r, id);
      expect(bs.map((b) => b.id)).toEqual([`${id}:P0`, `${id}:P1`]);
      const cabeza = bs[1]!.nudos[1];
      expect(m.nudos[cabeza]!.z).toBeCloseTo(zPlano(x), 12);
      expect(bs[1]!.offsets?.j?.[2]).toBeCloseTo(-HV, 12);
      for (const v of [y === 1 ? "VL1" : "VL2", x === 2 ? "VT1" : "VT2"]) expect(barrasDe(r, v).some((b) => b.nudos.includes(cabeza))).toBe(true);
      const h = m.restricciones!.find((x) => x.id === `${id}@F:huella`);
      expect(h && h.tipo === "enlace-rigido" && h.maestro).toBe(cabeza);
    });
    // Ningún nudo suelto: todos son de una barra o de una lámina
    const usados = new Set([...m.barras!.flatMap((b) => [...b.nudos]), ...m.laminas!.flatMap((l) => [...l.nudos])]);
    expect(m.nudos.filter((_, n) => !usados.has(n))).toEqual([]);
  });

  it('con nivelCabeza: "planta", cada pilar se parte a la cota del plano, las vigas llegan a ese nudo y el pilar es rígido en su canto', () => {
    const r = valido(compilar(graderio({ cabezaPlanta: true }), OP));
    const m = r.modelo;
    PILARES.forEach(([x, y], i) => {
      const id = `G${i + 1}`;
      const bs = barrasDe(r, id);
      expect(bs.map((b) => b.id)).toEqual([`${id}:P0`, `${id}:P1`, `${id}:P1/2`]);
      const medio = bs[1]!.nudos[1];
      expect(bs[2]!.nudos[0]).toBe(medio);
      expect(m.nudos[medio]!.z).toBeCloseTo(zPlano(x), 12);
      // Bajo el nudo, rígido en el canto de la viga (más que el espesor de la rampa)
      expect(bs[1]!.offsets?.j?.[2]).toBeCloseTo(-HV, 12);
      // Las dos vigas que pasan por él
      for (const v of [y === 1 ? "VL1" : "VL2", x === 2 ? "VT1" : "VT2"]) expect(barrasDe(r, v).some((b) => b.nudos.includes(medio))).toBe(true);
      // Y la huella del pilar en la rampa, con ese maestro
      const h = m.restricciones!.find((x) => x.id === `${id}@F:huella`);
      expect(h && h.tipo === "enlace-rigido" && h.maestro).toBe(medio);
    });
  });

  it("el peso de las vigas, por su longitud real; el equilibrio; y la rampa flecta menos", () => {
    const [con, sin] = [valido(compilar(graderio(), OP)), valido(compilar(graderio({ sinVigas: true }), OP))];
    const [cc, cs] = [resuelto(con), resuelto(sin)];
    // LI8: bajo la losa de la rampa, sólo su descuelgue (C2-g), como las vigas de una planta
    const pesoVigas = GAMMA * BV * (HV - T) * (2 * A * Math.hypot(1, P) + 2 * 2);
    const dif = reaccion(con.modelo, cc[0]!) - reaccion(sin.modelo, cs[0]!);
    expect(Math.abs(dif - pesoVigas)).toBeLessThan(1e-9 * pesoVigas);
    // La sobrecarga, la misma con y sin vigas (en proyección)
    expect(Math.abs(reaccion(con.modelo, cc[1]!) - 5 * A * B)).toBeLessThan(1e-9 * 5 * A * B);
    const flecha = (r: Valido, c: ResultadoCaso) => Math.min(...r.modelo.nudos.map((_, n) => c.u[6 * n + 2]!));
    expect(Math.abs(flecha(con, cc[1]!))).toBeLessThan(0.95 * Math.abs(flecha(sin, cs[1]!)));
  });

  it("no deja nudos sueltos: el punto de la viga en el lado bajo es el nudo de la planta de debajo", () => {
    const r = valido(compilar(graderio(), OP));
    const m = r.modelo;
    const usados = new Set<number>([...m.barras!.flatMap((b) => [...b.nudos]), ...m.laminas!.flatMap((l) => [...l.nudos]), ...(m.apoyos ?? []).map((a) => a.nudo)]);
    for (const x of m.restricciones ?? []) if (x.tipo === "enlace-rigido") [x.maestro, ...x.esclavos].forEach((n) => usados.add(n));
    expect(m.nudos.map((_, n) => n).filter((n) => !usados.has(n))).toEqual([]);
    expect(calcular(m).diagnosticos.map((d) => d.codigo)).not.toContain("modelo/nudo-aislado");
  });

  it("girado 30° y trasladado, los mismos resultados", () => {
    const [a, b] = [valido(compilar(graderio(), OP)), valido(compilar(graderio({ giro: 30, mover: [17, -4] }), OP))];
    expect(b.modelo.nudos.length).toBe(a.modelo.nudos.length);
    expect(b.modelo.barras!.length).toBe(a.modelo.barras!.length);
    const [ca, cb] = [resuelto(a), resuelto(b)];
    for (const k of [0, 1]) {
      const Ra = reaccion(a.modelo, ca[k]!);
      expect(Math.abs(reaccion(b.modelo, cb[k]!) - Ra)).toBeLessThan(1e-8 * Math.abs(Ra));
      // La base de cada pilar, la misma reacción vertical
      PILARES.forEach((_, i) => {
        const base = (r: Valido, c: ResultadoCaso) => c.reacciones[6 * r.mapeo.nudosPilar[`G${i + 1}@C`]! + 2]!;
        expect(Math.abs(base(b, cb[k]!) - base(a, ca[k]!))).toBeLessThan(1e-6 * Math.abs(Ra));
      });
    }
  });
});

describe("LI7: contraste con el faldón de LI1", () => {
  it("el mismo forjado como faldón de una planta, con las vigas unidas por su eje: reacciones y flecha a ≤ 3 %", () => {
    const op: OpcionesCompilacion = { tamanoMalla: 0.25, unionLosaViga: "eje" };
    const [g, f] = [valido(compilar(graderio(), op)), valido(compilar(graderio({ faldon: true }), op))];
    // En el faldón, las vigas también en el plano
    for (const b of barrasDe(f, "VL1")) for (const [x, , z] of extremos(f.modelo, b)) expect(Math.abs(z - zPlano(x))).toBeLessThan(1e-9);
    const [cg, cf] = [resuelto(g)[1]!, resuelto(f)[1]!];
    const W = 5 * A * B;
    expect(Math.abs(reaccion(g.modelo, cg) - W)).toBeLessThan(1e-9 * W);
    expect(Math.abs(reaccion(f.modelo, cf) - W)).toBeLessThan(1e-9 * W);
    let enPilares = 0;
    PILARES.forEach((_, i) => {
      const base = (r: Valido, c: ResultadoCaso) => c.reacciones[6 * r.mapeo.nudosPilar[`G${i + 1}@C`]! + 2]!;
      const [Rg, Rf] = [base(g, cg), base(f, cf)];
      enPilares += Rg;
      expect(Math.abs(Rg - Rf)).toBeLessThan(0.03 * Math.abs(Rf));
    });
    // Los pilares se llevan la mayor parte de la carga
    expect(enPilares).toBeGreaterThan(0.5 * W);
    const flecha = (r: Valido, c: ResultadoCaso) => Math.min(...r.modelo.nudos.map((_, n) => c.u[6 * n + 2]!));
    expect(Math.abs(flecha(g, cg) - flecha(f, cf))).toBeLessThan(0.03 * Math.abs(flecha(f, cf)));
  });
});

describe("LI7: el campo nivel y los bordes", () => {
  it('con nivel: "planta", las vigas se quedan a nivel de la planta', () => {
    // Las transversales, entre los pilares (las longitudinales acabarían en el apoyo del lado alto, a su nivel)
    const f = graderio({ nivel: "planta" });
    const r = valido(compilar({ ...f, vigas: f.vigas!.filter((v) => v.id.startsWith("VT")) }, OP));
    for (const id of ["VT1", "VT2"]) for (const b of barrasDe(r, id)) for (const n of b.nudos) expect(r.modelo.nudos[n]!.z).toBeCloseTo(Z0 + P * A, 12);
    // Y los pilares no llevan su canto en el nudo de la rampa
    expect(barrasDe(r, "G1")[1]!.offsets?.j?.[2]).toBeCloseTo(-T, 12);
  });

  it("una viga por un lateral sin forjado al otro lado va con la rampa; un tramo que cruza el borde sin un punto en él es un error", () => {
    const lateral: Viga = { id: "VB", planta: "P1", puntos: [[0, 0], [A, 0]], seccion: "v" };
    const r = valido(compilar(graderio({ mas: [lateral] }), OP));
    for (const b of barrasDe(r, "VB")) for (const [x, , z] of extremos(r.modelo, b)) expect(Math.abs(z - zPlano(x))).toBeLessThan(1e-9);
    const cruza: Viga = { id: "VC", planta: "P1", puntos: [[5, 2], [8, 2]], seccion: "v" };
    expect(codigos(compilar(graderio({ mas: [cruza] }), OP))).toContain("viga/cruza-borde-rampa");
    const fuera: Viga = { id: "VF", planta: "P1", puntos: [[8, 0], [8, 4]], seccion: "v", nivel: "rampa" };
    expect(codigos(compilar(graderio({ mas: [fuera] }), OP))).toContain("viga/nivel-sin-rampa");
  });

  it('en el lateral de un hueco, la viga es de la planta (el zuncho), y con nivel: "rampa", de la rampa', () => {
    // La rampa de LI2, en el hueco de la losa de P1: su lado y = Y0 tiene forjado al otro lado
    const con = (nivel?: Viga["nivel"]): ModeloFisico => {
      const f = rampa();
      return { ...f, vigas: [{ id: "VZ", planta: "P1", puntos: [[3, Y0], [X1, Y0]], seccion: "v", ...(nivel ? { nivel } : {}) }] };
    };
    const a = valido(compilar(con(), OP));
    for (const b of barrasDe(a, "VZ")) for (const n of b.nudos) expect(a.modelo.nudos[n]!.z).toBeCloseTo(2 * H, 12);
    const b = valido(compilar(con("rampa"), OP));
    const zs = barrasDe(b, "VZ").flatMap((x) => x.nudos.map((n) => b.modelo.nudos[n]!.z));
    expect(Math.min(...zs)).toBeCloseTo(H, 9);
    expect(Math.max(...zs)).toBeCloseTo(2 * H, 9);
  });
});

describe("LI9: el pilar que acaba en la planta de la rampa", () => {
  it("pesa hasta la rampa; con nivelCabeza: \"planta\", hasta la cota de la planta", () => {
    const [a, b] = [valido(compilar(graderio({ sinVigas: true }), OP)), valido(compilar(graderio({ sinVigas: true, cabezaPlanta: true }), OP))];
    const [Ra, Rb] = [reaccion(a.modelo, resuelto(a)[0]!), reaccion(b.modelo, resuelto(b)[0]!)];
    const wp = GAMMA * 0.3 * 0.3;
    const losa = GAMMA * T * A * B * Math.hypot(1, P);
    const hasta = (z: (x: number) => number) => PILARES.reduce((t, [x]) => t + wp * z(x), 0);
    expect(Math.abs(Ra - losa - hasta(zPlano))).toBeLessThan(1e-9 * Ra);
    expect(Math.abs(Rb - losa - hasta(() => Z0 + P * A))).toBeLessThan(1e-9 * Rb);
  });

  it("si una viga a nivel de la planta le llega a la cabeza, sigue hasta ella (y se parte en la rampa)", () => {
    const arriba: Viga = { id: "VN", planta: "P1", puntos: [[2, 1], [2, 3]], seccion: "v", nivel: "planta" };
    const r = valido(compilar(graderio({ sinVigas: true, mas: [arriba] }), OP));
    expect(barrasDe(r, "G1").map((b) => b.id)).toEqual(["G1:P0", "G1:P1", "G1:P1/2"]);
    expect(barrasDe(r, "G2").map((b) => b.id)).toEqual(["G2:P0", "G2:P1", "G2:P1/2"]);
    // Los otros dos, a los que no les llega, acaban en la rampa
    expect(barrasDe(r, "G3").map((b) => b.id)).toEqual(["G3:P0", "G3:P1"]);
  });

  it('nivelCabeza: "rampa" sin rampa en su planta es un error', () => {
    const f = graderio({ faldon: true });
    const g: ModeloFisico = { ...f, pilares: f.pilares!.map((p) => ({ ...p, nivelCabeza: "rampa" as const })) };
    expect(codigos(compilar(g, OP))).toContain("pilar/cabeza-sin-rampa");
    expect(codigos(compilar({ ...f, pilares: f.pilares!.map((p) => ({ ...p, nivelCabeza: "arriba" as never })) }, OP))).toContain("fisico/valor-no-valido");
  });
});

describe("LI7: un pilar cerca del lado alto de la rampa", () => {
  // El plano queda 0,40 m bajo P1 en el pilar: más que el espesor de la rampa y que el de la losa de P1 (0,25) con su margen
  const d = 0.8;
  it("con una viga de la planta de más canto que lo que baja la rampa, no se parte: va al nudo de la planta", () => {
    const r = valido(compilar(rampa({ pilarAlto: { d, canto: 0.8 } }), OP));
    const bs = barrasDe(r, "PA");
    expect(bs.map((b) => b.id)).toEqual(["PA:P0", "PA:P1"]);
    // Rígido en el canto de la viga
    expect(bs[1]!.offsets?.j?.[2]).toBeCloseTo(-0.8, 12);
    // La rampa se une al pilar en su nudo de P1
    const h = r.modelo.restricciones!.find((x) => x.id === "PA@P1:huella");
    const deRampa = new Set(r.modelo.laminas!.filter((l) => l.id.startsWith("R:")).flatMap((l) => [...l.nudos]));
    expect(h && h.tipo === "enlace-rigido" && h.esclavos.some((n) => deRampa.has(n))).toBe(true);
    const c = resuelto(r)[0]!;
    expect(Number.isFinite(reaccion(r.modelo, c))).toBe(true);
  });

  it("sin esa viga, se parte como antes, con el trozo corto entre la rampa y la losa de la planta", () => {
    const r = valido(compilar(rampa({ pilarAlto: { d } }), OP));
    expect(barrasDe(r, "PA").map((b) => b.id)).toEqual(["PA:P0", "PA:P1", "PA:P1/2"]);
    // LI8: a 0,30 m, el trozo entre la rampa y la losa de P1 (0,25) quedaría con 5 cm libres: tampoco se parte
    const s = valido(compilar(rampa({ pilarAlto: { d: 0.6 } }), OP));
    expect(barrasDe(s, "PA").map((b) => b.id)).toEqual(["PA:P0", "PA:P1"]);
  });
});

describe("LI7: el dibujo del modelo físico", () => {
  it("cada tramo de viga se dibuja donde se calcula: en el plano los de la rampa, a nivel los de la planta", () => {
    const zuncho: Viga = { id: "VZ", planta: "P1", puntos: [[A, 0], [A, B]], seccion: "v" };
    const f = graderio({ mas: [zuncho] });
    const inc = inclinacionFisico(f);
    const zk = Z0 + P * A;
    for (const v of f.vigas!)
      for (let i = 1; i < v.puntos.length; i++) {
        const ps = inc.partirViga(v, v.puntos[i - 1]!, v.puntos[i]!);
        for (const q of ps) expect(zk + q.dz).toBeCloseTo(v.id === "VZ" ? zk : zPlano(q.p[0]), 12);
      }
    expect(inc.subidaViga(f.vigas![0]!, 3, 1.1)).toBeCloseTo(zPlano(3) - zk, 12);
    // Con nivel: "planta", a nivel
    const g = graderio({ nivel: "planta" });
    expect(inclinacionFisico(g).partirViga(g.vigas![0]!, [0, 1], [2, 1]).every((q) => q.dz === 0)).toBe(true);
  });

  it("en el alzado, las vigas de la rampa bajan con ella y las que cruza el plano, en su cota", () => {
    const f = graderio();
    const caras = (id: string, desde: Vec2, hasta: Vec2) =>
      vistaAlzado(f, { desde, hasta }, { huella: "x" }).primitivas.flatMap((x) => (x.tipo === "poligono" && x.objeto === id ? [x.anillos[0]!] : []));
    // A lo largo de VL1: la cara de arriba, en el plano, del lado bajo al alto
    const largo = caras("VL1", [-1, 1], [A + 1, 1]).flat();
    for (const x of [0, A]) {
      const zs = largo.filter((q) => Math.abs(q[0] - (x + 1)) < 1e-9 || Math.abs(q[0] - x) < 1e-9).map((q) => q[1]);
      expect(Math.max(...zs)).toBeCloseTo(zPlano(x), 9);
    }
    // VT1, en x = 2, cortada por el plano y = 2
    const corte = caras("VT1", [-1, 2], [A + 1, 2])[0]!;
    expect(Math.max(...corte.map((q) => q[1]))).toBeCloseTo(zPlano(2), 9);
  });
});
