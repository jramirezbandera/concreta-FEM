/**
 * Los cercos de los que cuelga el forjado en una viga peraltada (`docs/fem3d/comprobaciones.md` §8.56):
 * - la carga: lo que cuelga más lo directo es lo que crece el cortante de la viga de cara a cara (que
 *   sale de sus barras, no de las láminas), con losa, viguetas en las dos direcciones, una viga que
 *   acomete, un borde y una tira; en una losa que trabaja en una dirección, q·L/2 por lado;
 * - la fila, contra la cuenta a mano, con el cortante sólo cuando pide cercos y con la torsión;
 * - al proponer, cumple, y con menos cercos en una zona no; girar la planta 90° no la cambia.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import { fuerzaCuelgue, N_SUSPENSION } from "../compilador/suspension.ts";
import type { CargaFisica as Carga, ModeloFisico, PanoUnidireccional, Vec2, Viga } from "../compilador/fisico.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { armadoViga, type ArmadoVanoViga } from "./armado.ts";
import { proponerVano, SEPARACIONES_CERCO } from "./armar/vigas.ts";
import { filaSuspension } from "./comprobar/suspension.ts";
import { torsionRC } from "./comprobar/torsion.ts";
import { comprobarVano } from "./comprobar/vigas.ts";
import { demandasViga, type DemandasViga } from "./demandas/vigas.ts";
import { AGOTAMIENTO } from "./vigas.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const L = 5;
const B = 8;
const Q = 4;

interface Opciones {
  viga?: Partial<Viga>;
  h?: number;
  /** Losa hasta el eje de las vigas de fuera o, con `tira`, 25 cm más allá. */
  tira?: boolean;
  pano?: 0 | 90;
  secundaria?: boolean;
  q?: number;
  cargas?: Carga[];
  giro?: boolean;
}

/** Un forjado de 2 × L de luz según X sobre tres vigas según Y de B de largo: VA (borde), V (en medio) y VB. */
function modelo(o: Opciones = {}): ModeloFisico {
  const g = (p: Vec2): Vec2 => (o.giro ? [-p[1], p[0]] : [p[0], p[1]]);
  const v = { posicion: "peraltada" as const, ...o.viga };
  const e = o.tira ? 0.4 : 0.15;
  const pano = (id: string, x0: number, x1: number): PanoUnidireccional => ({ id, planta: "N1", contorno: rect(x0, 0, x1, B).map(g), direccion: o.pano! + (o.giro ? 90 : 0), intereje: 0.7, seccion: "t" });
  return {
    plantas: [{ id: "N1", altura: null }, { id: "N0", altura: 3 }],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }],
    secciones: [
      { id: "p", material: "H", forma: "rectangular", b: 0.3, h: 0.3 },
      { id: "v", material: "H", forma: "rectangular", b: 0.3, h: o.h ?? 0.7 },
      { id: "s", material: "H", forma: "rectangular", b: 0.3, h: 0.4 },
      { id: "t", material: "H", forma: "T", bf: 0.7, hf: 0.05, bw: 0.12, h: 0.25 },
    ],
    pilares: [0, L, 2 * L].flatMap((x, i) => [0, B].map((y, j) => { const c = g([x, y]); return { id: `P${i}${j}`, x: c[0], y: c[1], desde: "N0", hasta: "N1", seccion: "p" }; })),
    vigas: [
      ...([[0, "VA"], [L, "V"], [2 * L, "VB"]] as const).map(([x, id]): Viga => ({ id, planta: "N1", puntos: [g([x, 0]), g([x, B])], seccion: "v", ...v })),
      ...(o.pano === 90 ? [0, B].flatMap((y, j) => [0, L].map((x, i): Viga => ({ id: `W${i}${j}`, planta: "N1", puntos: [g([x, y]), g([x + L, y])], seccion: "s" }))) : []),
      ...(o.secundaria ? [{ id: "S", planta: "N1", puntos: [g([0, 3]), g([L, 3])], seccion: "s" } satisfies Viga] : []),
    ],
    ...(o.pano !== undefined ? { panos: [pano("F1", 0, L), pano("F2", L, 2 * L)] } : { losas: [{ id: "A", planta: "N1", material: "H", espesor: 0.2, contorno: rect(-e, -0.15, 2 * L + e, B + 0.15).map(g) }] }),
    casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
    cargas: [...(o.pano !== undefined ? [{ pano: "F1" }, { pano: "F2" }] : [{ losa: "A" }]).map((x, i) => ({ id: `q${i}`, caso: "Q", tipo: "superficie", planta: "N1", q: [0, 0, -(o.q ?? Q)], ...x })), ...(o.cargas ?? [])],
    acciones: { imperfeccion: { aplicar: false } },
  } as ModeloFisico;
}

const consultas = (f: ModeloFisico): Consultas => {
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return new Consultas(f, c, r.casos, {}, r.modal);
};
const demandas = (q: Consultas, id: string): DemandasViga => {
  const d = demandasViga(q, id);
  if (!d.valido) throw new Error(d.diagnosticos.map((x) => x.mensaje).join("\n"));
  return d.valor;
};

/** La carga que cuelga del único vano de una viga y lo que crece su cortante de cara a cara, por caso (sin los nudos de las dos caras, que no pasan por él). */
function balance(q: Consultas, id: string) {
  const v = q.viga(id);
  if (!v.valido) throw new Error("sin viga");
  const { desde, hasta } = v.valor.vanos[0]!;
  const s = q.suspensionViga(id, desde, hasta);
  if (!s.valido) throw new Error("sin suspensión");
  const dentro = q.suspensionViga(id, desde + 1e-3, hasta - 1e-3);
  if (!dentro.valido) throw new Error("sin suspensión");
  const n = s.valor.s.length;
  return [0, 1].map((k) => {
    const f = [0, 1].map((j) => (j === k ? 1 : 0));
    const z = q.vanoZonas(id, 0, f, []);
    if (!z.valido) throw new Error("sin vano");
    const [i, d, w] = dentro.valor.total.slice(4 * k, 4 * k + 3) as unknown as [number, number, number];
    const directa = s.valor.total[4 * k + 3]!;
    const medio = s.valor.s.reduce((m, x, j) => (Math.abs(x - (desde + hasta) / 2) < Math.abs(s.valor.s[m]! - (desde + hasta) / 2) ? j : m), 0);
    return { izquierda: i, derecha: d, vigas: w, directa, crece: z.valor[0]!.fin.esfuerzos[2]! - z.valor[0]!.inicio.esfuerzos[2]!, centro: Array.from(s.valor.porBase.slice(N_SUSPENSION * (n * k + medio), N_SUSPENSION * (n * k + medio + 1))), directaEn: s.valor.directaEn, largo: hasta - desde };
  });
}

const ARMADO: ArmadoVanoViga = { inferior: { n: 4, diametro: 20 }, superior: { n: 2, diametro: 16 }, cercos: { diametro: 8, separacion: 200 } };

describe("lo que cuelga de una viga peraltada", () => {
  const casos: [string, Opciones, string[]][] = [
    ["una losa", {}, ["V", "VA", "VB"]],
    ["una losa con tiras de borde", { tira: true }, ["V", "VA"]],
    ["viguetas perpendiculares", { pano: 0 }, ["V", "VA"]],
    ["viguetas paralelas", { pano: 90 }, ["V", "VA"]],
    ["una viga que acomete", { secundaria: true }, ["V", "VA"]],
  ];
  it.each(casos)("con %s, lo que cuelga más lo directo es lo que crece el cortante", (_, o, ids) => {
    const q = consultas(modelo(o));
    for (const id of ids) for (const b of balance(q, id)) expect(Math.abs(b.izquierda + b.derecha + b.vigas + b.directa - b.crece), id).toBeLessThan(1e-6 * Math.max(1, Math.abs(b.crece)));
  });

  it("una losa en una dirección: 5·q·L/8 por cada lado de la viga de en medio y 3·q·L/8 en las de borde", () => {
    const q = consultas(modelo({ h: 2.5 }));
    const [, V] = balance(q, "V");
    // (algo menos: la losa lleva también carga directa a los pilares)
    expect(V!.centro[0]! / ((5 / 8) * Q * L)).toBeGreaterThan(0.88);
    expect(V!.centro[0]! / ((5 / 8) * Q * L)).toBeLessThan(1.02);
    expect(V!.centro[1]!).toBeCloseTo(V!.centro[0]!, 2);
    const [, VA] = balance(q, "VA");
    // VA va según +Y con el forjado a su derecha: por la izquierda no cuelga nada
    expect(VA!.izquierda).toBe(0);
    expect(VA!.centro[1]! / ((3 / 8) * Q * L)).toBeGreaterThan(0.85);
    expect(VA!.centro[1]! / ((3 / 8) * Q * L)).toBeLessThan(1.15);
    expect(VA!.directaEn).toEqual([false, false]);
  });

  it("la directa cuenta sólo en el lado de una tira o de un paño; un muro encima de una viga con losa, no", () => {
    const muro: Carga = { id: "m", caso: "Q", tipo: "viga", viga: "V", ejes: "global", q: [0, 0, -10] };
    const sin = balance(consultas(modelo()), "V")[1]!;
    const con = balance(consultas(modelo({ cargas: [muro] })), "V")[1]!;
    expect(con.directa - sin.directa).toBeCloseTo(10 * con.largo, 6);
    // Con el muro la viga baja más y la losa la descarga: cuelga menos, nunca más
    expect(con.directaEn).toEqual([false, false]);
    expect(con.centro[0]!).toBeLessThan(sin.centro[0]!);
    expect(balance(consultas(modelo({ tira: true })), "VA")[1]!.directaEn).toEqual([true, false]);
    expect(balance(consultas(modelo({ pano: 90 })), "VA")[1]!.directaEn).toEqual([false, true]);
  });

  it("viguetas perpendiculares: cada una, en su intereje", () => {
    const V = balance(consultas(modelo({ pano: 0 })), "V")[1]!;
    // Entre q·L/2 (apoyadas) y 5·q·L/8 (continuas), más lo directo por lado
    expect(V.centro[0]!).toBeGreaterThan(0.5 * Q * L * 0.97);
    expect(V.centro[0]!).toBeLessThan((0.625 * Q * L + V.directa / V.largo) * 1.05);
  });

  it("la viga que acomete: con losa, junto con ella; con viguetas, en su ancho y un tercio de su canto a cada lado", () => {
    const de = (o: Opciones) => {
      const q = consultas(modelo({ secundaria: true, ...o }));
      const v = q.viga("V");
      if (!v.valido) throw new Error();
      const s = q.suspensionViga("V", v.valor.vanos[0]!.desde, v.valor.vanos[0]!.hasta);
      if (!s.valido) throw new Error();
      const i = s.valor.s.findIndex((x) => Math.abs(x - 3) < 1e-9);
      const o1 = N_SUSPENSION * (s.valor.s.length + i);
      return { v: s.valor.porBase.slice(o1, o1 + N_SUSPENSION), F: s.valor.total[4 + 2]! };
    };
    // La losa del rincón se lleva la carga y la viga empuja hacia arriba: se le quita a la losa de su lado
    const losa = de({});
    expect(losa.F).toBeLessThan(0);
    expect(losa.v[2]!).toBeCloseTo(losa.F, 9);
    expect(fuerzaCuelgue(losa.v)).toBeCloseTo(2 * Math.max(losa.v[0]! + losa.v[2]!, losa.v[1]!), 9);
    const viguetas = de({ pano: 90 });
    expect(viguetas.F).toBeGreaterThan(5);
    expect(viguetas.v[4]!).toBeGreaterThan(viguetas.F / (0.3 + (2 * 0.4) / 3) - 1e-9);
    expect(fuerzaCuelgue([10, 4, 0, 6, 0])).toBe(26);
    expect(fuerzaCuelgue([10, 4, -8, 6, 0])).toBe(14);
    expect(fuerzaCuelgue([10, 4, 0, 6, 50])).toBe(50);
    expect(fuerzaCuelgue([-3, -4, 0, 0, 0])).toBe(0);
  });
});

describe("la comprobación", () => {
  it("la fila, a mano: colgar, más el cortante si pide cercos, más la torsión si se arma", () => {
    const s = { d: 650, VRdC: 80, fyd: 500 / 1.15, torsion: null };
    const c = { diametro: 8, separacion: 200, ramas: 2 };
    const hay = (2 * Math.PI * 64) / 4 / 200;
    // El área del Ø8 es la de la tabla de Concreta (50,3 mm²)
    const cerca = (a: number, b: number) => expect(a / b).toBeCloseTo(1, 2);
    cerca(filaSuspension({ fuerza: 60, V: 79, T: 0 }, s, c).utilization, 60 / (500 / 1.15) / hay);
    const V = (150 * 1000) / (0.9 * 650 * (500 / 1.15) * 2);
    cerca(filaSuspension({ fuerza: 60, V: 150, T: 5 }, s, c).utilization, (60 / (500 / 1.15) + V) / hay);
    const t = torsionRC({ b: 300, h: 700, fck: 25, fyk: 500, cPrima: 48 })!;
    const T = (2 * 5e6) / (2 * t.Ak * (500 / 1.15) * 2);
    cerca(filaSuspension({ fuerza: 60, V: 150, T: 5 }, { ...s, torsion: t }, c).utilization, (60 / (500 / 1.15) + V + T) / hay);
    expect(filaSuspension({ fuerza: 60, V: 0, T: 0 }, s, { ...c, separacion: 0 }).status).toBe("fail");
  });

  it("una peraltada se comprueba entera; plana o descolgada, sin la fila", () => {
    const d = demandas(consultas(modelo()), "V");
    expect(d.peraltada).toBe(true);
    const c = comprobarVano(d, d.vanos[0]!, armadoViga(ARMADO));
    expect(c.pendientes).toEqual([]);
    for (const zona of ["inicio", "centro", "fin"]) {
      const f = c.filas.find((x) => x.id === `${zona}/suspension`)!;
      const z = d.vanos[0]!.zonas.find((x) => x.zona === zona)!;
      expect(f.comb).toMatch(/^ELU/);
      // Es de esfuerzos: puede ser la que manda, y la app da su combinación
      expect(AGOTAMIENTO.test(f.id)).toBe(true);
      expect(f.grupo).toBe(zona === "centro" ? "cercos" : zona === "inicio" ? "cercosInicio" : "cercosFin");
      const mayor = Math.max(...z.suspension!.map((x) => x.fuerza));
      expect(mayor).toBeGreaterThan(10);
      // Nunca menos que colgar sólo
      expect(f.aprovechamiento).toBeGreaterThanOrEqual(mayor / (500 / 1.15) / (100.6 / 200) - 1e-3);
    }
    for (const o of [{ viga: { posicion: undefined } }, { h: 0.2 }] as Opciones[]) {
      const x = demandas(consultas(modelo(o)), "V");
      expect(x.peraltada).toBeUndefined();
      expect(comprobarVano(x, x.vanos[0]!, armadoViga(ARMADO)).filas.some((y) => y.id.endsWith("suspension"))).toBe(false);
    }
  });

  it("las combinaciones que se dejan son las que mandan: ninguna otra pide más", () => {
    const d = demandas(consultas(modelo()), "VA");
    for (const z of d.vanos[0]!.zonas) {
      const l = z.suspension!;
      expect(l.length).toBeGreaterThan(0);
      for (const a of l) for (const b of l) if (a !== b) expect(a.fuerza >= b.fuerza && a.V >= b.V && a.T >= b.T).toBe(false);
      expect(Math.max(...l.map((x) => x.V))).toBeCloseTo(z.cortante.valor, 9);
    }
  });

  it("lo propuesto cumple y, donde manda colgar, con los cercos un puesto más abiertos no", () => {
    const d = demandas(consultas(modelo()), "V");
    const v = d.vanos[0]!;
    const p = proponerVano(d, v);
    expect(p.motivo).toBeUndefined();
    expect(p.comprobacion!.cumple).toBe(true);
    const cumple = (a: ArmadoVanoViga) => comprobarVano(d, v, armadoViga(a)).filas.filter((f) => f.estado === "fail");
    const i = SEPARACIONES_CERCO.indexOf(p.armado!.cercos.separacion as (typeof SEPARACIONES_CERCO)[number]);
    expect(i).toBeGreaterThan(0);
    const falla = cumple({ ...p.armado!, cercos: { ...p.armado!.cercos, separacion: SEPARACIONES_CERCO[i - 1]! } });
    expect(falla.map((f) => f.id)).toContain("centro/suspension");
  });

  it("girar la planta 90° no la cambia", () => {
    const a = demandas(consultas(modelo()), "VA").vanos[0]!;
    const b = demandas(consultas(modelo({ giro: true })), "VA").vanos[0]!;
    a.zonas.forEach((z, k) => {
      const [x, y] = [z, b.zonas[k]!].map((w) => Math.max(...w.suspension!.map((x) => x.fuerza)));
      expect(y! / x!).toBeCloseTo(1, 4);
    });
  });
});
