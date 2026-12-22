/**
 * Auditoría 5, R2 (`docs/fem3d/auditoria-5.md` §9): los pilares con su torsor (F18), todas las demandas
 * del centro (F21), las estaciones interiores de un tramo con cargas a lo largo (F22) y los cercos de
 * cabeza y pie por encima de 0,6·s,máx (F25).
 */
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { seccionCatalogo } from "../../validacion/ae/modelos.ts";
import { edificioSO } from "../../validacion/so/modelos.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { areaDe, armadoPilar, type ArmadoPilar, type ArmadoTramoPilar } from "./armado.ts";
import { proponerTramo } from "./armar/pilares.ts";
import { comprobarBarras } from "./barras.ts";
import { comprobarTramo, type ComprobacionTramo } from "./comprobar/pilares.ts";
import { comprobarTramoAcero } from "./comprobar/pilaresAcero.ts";
import { filasTorsorPilar, torsionPilar } from "./comprobar/torsionPilar.ts";
import { calcRCColumn } from "./concreta/lib/calculations/rcColumns.ts";
import { demandasPilar, type Demanda, type DemandasTramo } from "./demandas/pilares.ts";
import { armadoPropuesto, comprobarPilares } from "./pilares.ts";

type V3 = [number, number, number];

beforeAll(async () => {
  await iniciarNucleo(readFileSync("src/nucleo/pkg/nucleo_bg.wasm"));
});

const G = { id: "G", accion: { tipo: "G" } } as const;
const Q = { id: "Q", accion: { tipo: "Q", psi: "uso-A" } } as const;

interface Extra {
  seccion?: Record<string, unknown>;
  acero?: boolean;
  cargas?: Record<string, unknown>[];
}
/** El pilar suelto de los informes: 3 m, 300 × 400, HA-25 sin peso, con fuerzas y momentos en la cabeza. */
function pilar(puntas: { caso: string; F: V3; M?: V3 }[], extra: Extra = {}): ModeloFisico {
  const seccion = extra.seccion ?? { id: "p", material: "HA", forma: "rectangular", b: 0.3, h: 0.4 };
  return {
    plantas: [{ id: "P1", altura: null, diafragma: "ninguno" }, { id: "C", tipo: "sotano", altura: 3 }],
    materiales: [extra.acero ? { id: "S275", tipo: "acero", peso: 0 } : { id: "HA", tipo: "hormigon", fck: 25, peso: 0 }],
    secciones: [seccion],
    pilares: [{ id: "A", x: 0, y: 0, desde: "C", hasta: "P1", seccion: seccion.id }],
    acciones: { imperfeccion: { aplicar: false } },
    casos: [G, Q],
    cargas: [...puntas.map((c, i) => ({ tipo: "puntual", id: `h${i}`, planta: "P1", x: 0, y: 0, ...c })), ...(extra.cargas ?? [])],
  } as unknown as ModeloFisico;
}
function consultas(f: ModeloFisico): Consultas {
  const c = compilar(f);
  if (!c.valido) throw new Error(JSON.stringify(c.diagnosticos));
  const m = calcular(c.modelo);
  if (!m.valido) throw new Error(JSON.stringify(m.diagnosticos));
  return new Consultas(f, c, m.casos, {}, m.modal);
}
function tramoDe(q: Consultas, id = "A"): DemandasTramo {
  const d = demandasPilar(q, id);
  if (!d.valido) throw new Error(JSON.stringify(d.diagnosticos));
  return d.valor.tramos[0]!;
}
const fila = (c: Pick<ComprobacionTramo, "filas">, id: string) => c.filas.find((f) => f.id === id);
const fallan = (c: Pick<ComprobacionTramo, "filas">) => c.filas.filter((f) => f.estado === "fail").map((f) => f.id);
/** El armado que se proponía antes para los cuatro casos de los informes. */
const HISTORICO: ArmadoTramoPilar = { esquinas: 12, caraB: { n: 0, diametro: 12 }, caraH: { n: 0, diametro: 12 }, cercos: { diametro: 6, separacion: 180 }, cercosPie: { diametro: 6, separacion: 100 }, cercosCabeza: { diametro: 6, separacion: 100 } };

describe("F18: el torsor del pilar", () => {
  const conPar = (T: number, N = -300) => tramoDe(consultas(pilar([{ caso: "G", F: [0, 0, N], M: [0, 0, T] }])));

  it("el armado de antes deja de valer con el par, con los dos signos; sin par, ni una fila de torsión", () => {
    const sin = comprobarTramo(conPar(0), armadoPilar(HISTORICO));
    expect(sin.cumple).toBe(true);
    expect(sin.filas.some((f) => f.id.startsWith("torsion"))).toBe(false);
    for (const T of [100, -100, 300]) {
      const c = comprobarTramo(conPar(T), armadoPilar(HISTORICO));
      expect(c.cumple, `T = ${T}`).toBe(false);
      expect(fallan(c)).toEqual(expect.arrayContaining(["torsion-biela", "torsion-cercos", "torsion-longitudinal"]));
      // La biela no la arregla ningún armado: no hay propuesta, y se dice por qué
      const p = proponerTramo(conPar(T));
      expect(p.armado).toBeNull();
      expect(p.motivo).toMatch(/torsión/i);
    }
    const [mas, menos] = [100, -100].map((T) => comprobarTramo(conPar(T), armadoPilar(HISTORICO)).filas.map((f) => [f.id, f.aprovechamiento, f.estado]));
    expect(menos).toEqual(mas);
  });

  it("las filas, con las fórmulas del CE escritas aparte", () => {
    // 300 × 400, HA-25, 4Ø20 + 2Ø20 en las caras h, cØ10/70, recubrimiento 30: c' = 30 + 10 + 10
    const a: ArmadoPilar = armadoPilar({ esquinas: 20, caraB: { n: 0, diametro: 20 }, caraH: { n: 1, diametro: 20 }, cercos: { diametro: 10, separacion: 70 } });
    const T = 15;
    const c = comprobarTramo(conPar(T), a);
    const TEd = 1.35 * T;
    const tef = Math.max((300 * 400) / 1400, 2 * 50);
    const Ak = (300 - tef) * (400 - tef);
    const [fcd, fyd] = [25 / 1.5, 500 / 1.15];
    const TRdMax = (2 * 0.6 * (1 - 25 / 250) * fcd * Ak * tef * 0.4) / 1e6;
    expect(fila(c, "torsion-biela")!.aprovechamiento).toBeCloseTo(TEd / TRdMax, 2);
    const TRdS = (2 * Ak * ((Math.PI * 100) / 4 / 70) * fyd * 2) / 1e6;
    expect(Math.abs(fila(c, "torsion-cercos")!.aprovechamiento / (TEd / TRdS) - 1)).toBeLessThan(0.01);
    expect(fila(c, "torsion-separacion")!.aprovechamiento).toBeCloseTo(70 / (1400 / 8), 12);
    expect(fila(c, "torsion-barras")!.aprovechamiento).toBeCloseTo(200 / 350, 12);
    // La longitudinal: la sección a N − F con el momento de la demanda (aquí, el mínimo). Con la sección exacta
    // (SM-1), entre lo del módulo en cada eje y su suma
    const F = (TEd * 1e6 * 2 * (700 - 2 * tef) * 2) / (2 * Ak) / 1000;
    expect(F).toBeGreaterThan(300);
    const entero = calcRCColumn({ title: "", b: 300, h: 400, cover: 30, cornerBarDiam: 20, nBarsX: 0, barDiamX: 20, nBarsY: 1, barDiamY: 20, stirrupDiam: 10, stirrupSpacing: 70, fck: 25, fyk: 500, Nd: 405, MEdy: 0, MEdz: 0, L: conPar(T).longitudLibre, beta: 1, sectionType: "rectangular", phiEf: 2 });
    const con = calcRCColumn({ title: "", b: 300, h: 400, cover: 30, cornerBarDiam: 20, nBarsX: 0, barDiamX: 20, nBarsY: 1, barDiamY: 20, stirrupDiam: 10, stirrupSpacing: 70, fck: 25, fyk: 500, Nd: 405 - F, MEdy: entero.MEd_tot_y, MEdz: entero.MEd_tot_z, L: 1e-6, beta: 1, sectionType: "rectangular", phiEf: 2 });
    const [uy, uz] = [con.MEd_tot_y / con.MRdy, con.MEd_tot_z / con.MRdz];
    expect(fila(c, "torsion-longitudinal")!.aprovechamiento).toBeGreaterThan(Math.max(uy, uz) * (1 - 2e-3));
    expect(fila(c, "torsion-longitudinal")!.aprovechamiento).toBeLessThan(uy + uz);
    expect(fila(c, "torsion-longitudinal")!.aprovechamiento).toBeGreaterThan(fila(c, "biaxial-check")!.aprovechamiento);
    expect(con.biaxialUtil).toBeGreaterThan(entero.biaxialUtil);
  });

  it("con más par, nunca menos; lo propuesto cumple y lleva más acero que sin par", () => {
    const a = armadoPilar({ esquinas: 25, caraB: { n: 1, diametro: 25 }, caraH: { n: 1, diametro: 25 }, cercos: { diametro: 10, separacion: 100 } });
    let antes = new Map<string, number>();
    for (const T of [2, 6, 10, 14, 18, 22, 26]) {
      const c = comprobarTramo(conPar(T), a);
      const ahora = new Map(c.filas.filter((f) => f.id.startsWith("torsion") && !f.informativa).map((f) => [f.id, f.aprovechamiento]));
      for (const [id, u] of antes) expect(ahora.get(id)!, `${id}, T = ${T}`).toBeGreaterThanOrEqual(u - 1e-9);
      antes = ahora;
    }
    // Con poca compresión: con 405 kN, la sección exacta (SM-1) aguanta la tracción del torsor con el armado mínimo
    const p = proponerTramo(conPar(18, -20));
    expect(p.comprobacion!.cumple).toBe(true);
    expect(fila(p.comprobacion!, "torsion-cercos")).toBeDefined();
    const s = proponerTramo(conPar(0, -20)).armado!;
    const cuantia = (x: ArmadoTramoPilar) => x.cercos.diametro ** 2 / x.cercos.separacion;
    expect(areaDe(p.armado!) > areaDe(s) || cuantia(p.armado!) > cuantia(s)).toBe(true);
  });

  it("con tracción, la longitudinal suma las dos tracciones", () => {
    const a = armadoPilar({ esquinas: 25, caraB: { n: 0, diametro: 25 }, caraH: { n: 0, diametro: 25 }, cercos: { diametro: 10, separacion: 70 } });
    const [N, T] = [100, 10];
    const c = comprobarTramo(conPar(T, N), a);
    const cp = 30 + 10 + 12.5;
    const Ak = (300 - 2 * cp) * (400 - 2 * cp);
    const F = (1.35 * T * 1e6 * 2 * (700 - 4 * cp) * 2) / (2 * Ak) / 1000;
    const NtRd = (4 * 490.87 * 500) / 1.15 / 1000;
    expect(Math.abs(fila(c, "torsion-longitudinal")!.aprovechamiento / ((1.35 * N + F) / NtRd) - 1)).toBeLessThan(0.02);
    // y el torsor de fisuración, rebajado por la tracción de la sección
    const geo = { sectionType: "rectangular", b: 300, h: 400, fck: 25 } as const;
    const valor = (Nk: number) => filasTorsorPilar(geo, a, 5, Nk, [])!.filas[0]!.valueNum!;
    expect(valor(-100)).toBe(valor(0));
    expect(valor(100)).toBeGreaterThan(valor(0));
    expect(valor(1000)).toBe(Infinity);
  });

  it("circular: pared delgada en el círculo, y la sección que no cabe queda pendiente", () => {
    const a = armadoPilar({ anillo: { n: 10, diametro: 20 }, cercos: { diametro: 10, separacion: 100 } });
    const geo = { sectionType: "circular", b: 500, h: 500, D: 500, fck: 25 } as const;
    const t = torsionPilar(geo, a)!;
    expect(t.tef).toBe(125);
    expect(t.Ak).toBeCloseTo((Math.PI * 375 * 375) / 4, 6);
    expect(t.uk).toBeCloseTo(Math.PI * 375, 9);
    const circular = { id: "p", material: "HA", forma: "circular", D: 0.5 };
    const c = comprobarTramo(tramoDe(consultas(pilar([{ caso: "G", F: [20, 0, -300], M: [0, 0, 40] }], { seccion: circular }))), a);
    const TRdS = (2 * t.Ak * ((Math.PI * 100) / 4 / 100) * (500 / 1.15) * 2) / 1e6;
    expect(fila(c, "torsion-cercos")!.aprovechamiento).toBeGreaterThan((54 / TRdS) * 0.99);
    expect(fila(c, "torsion-longitudinal")).toBeDefined();
    expect(c.pendientes).toEqual([]);
    const chico = comprobarTramo({ ...conPar(2), seccion: { id: "p", material: "HA", forma: "rectangular", b: 0.08, h: 0.4 } }, armadoPilar({ ...HISTORICO, esquinas: 12 }));
    expect(chico.cumple).toBe(false);
    expect(chico.pendientes.some((p) => p.motivo.includes("torsión"))).toBe(true);
  });
});

const lineal = (q: number, hasta = 3, desde = 0) => ({ id: "lin", caso: "Q", tipo: "pilar", pilar: "A", ejes: "global", q: [0, 0, q], qb: [0, 0, -q], desde, hasta });
function* permutaciones<T>(l: readonly T[]): Generator<T[]> {
  if (l.length < 2) return yield [...l];
  for (let i = 0; i < l.length; i++) for (const r of permutaciones([...l.slice(0, i), ...l.slice(i + 1)])) yield [l[i]!, ...r];
}

describe("F18: el torsor pequeño", () => {
  const geo = { sectionType: "rectangular", b: 400, h: 400, fck: 25 } as const;
  const a = armadoPilar({ esquinas: 20, cercos: { diametro: 8, separacion: 100 } });
  const { TRdC } = torsionPilar(geo, a)!;
  const V = { V: 99, VRdc: 100, VRds: 80, VRdMax: 400, VRd: 100 };
  const u = (T: number, id: string) => filasTorsorPilar(geo, a, T, -500, [V])!.filas.find((f) => f.id === id)?.utilization;

  it("se arma entero, pero no le quita el hormigón al cortante; por encima del 10 % de TRd,c, la celosía completa", () => {
    expect(u(0.005 * TRdC, "torsion-cercos")).toBeUndefined(); // (6.31) se cumple
    const TRdS = (2 * torsionPilar(geo, a)!.Ak * ((Math.PI * 64) / 4 / 100) * (500 / 1.15) * 2) / 1e6;
    expect(u(0.05 * TRdC, "torsion-cercos")!).toBeCloseTo(0.99 + (0.05 * TRdC) / TRdS, 2);
    expect(u(0.05 * TRdC, "torsion-separacion")).toBeUndefined();
    expect(u(0.11 * TRdC, "torsion-cercos")!).toBeGreaterThan(99 / 80);
    expect(u(0.11 * TRdC, "torsion-separacion")).toBeDefined();
    expect(filasTorsorPilar(geo, a, 0.05 * TRdC, -500, [V])!.traccion).toBeGreaterThan(0);
  });
});

describe("F21: el centro, con todas sus demandas", () => {
  it("las 24 permutaciones dan lo mismo, que es lo peor de las cuatro una a una", () => {
    const t = tramoDe(consultas(pilar([{ caso: "G", F: [0, 0, -300] }], { cargas: [lineal(1800)] })));
    expect(t.centro!.demandas.map((d) => Math.round(d.esfuerzos[0]!)).sort((a, b) => a - b)).toEqual([-2430, -2265, -405, -240]);
    const a = armadoPilar(HISTORICO);
    // Sin las interiores, para aislar el centro (F22 ya lo cubriría)
    const solo = (ds: Demanda[]): DemandasTramo => ({ ...t, interior: [], base: { ...t.base, demandas: [] }, cabeza: { ...t.cabeza, demandas: [] }, centro: { ...t.centro!, demandas: ds } });
    const peor = new Map<string, number>();
    for (const d of t.centro!.demandas) for (const f of comprobarTramo(solo([d]), a).filas) peor.set(f.id, Math.max(peor.get(f.id) ?? 0, f.aprovechamiento));
    let n = 0;
    for (const orden of permutaciones(t.centro!.demandas)) {
      n++;
      const c = comprobarTramo({ ...t, interior: [], centro: { ...t.centro!, demandas: orden } }, a);
      expect(c.cumple).toBe(false);
      expect(fallan(c)).toEqual(expect.arrayContaining(["nd-max", "as-min-mech"]));
      for (const f of comprobarTramo(solo(orden), a).filas) expect(f.aprovechamiento, f.id).toBe(peor.get(f.id));
    }
    expect(n).toBe(24);
    expect(proponerTramo(t).posicion).not.toBe(0);
  });

  it("en un edificio con sismo, ninguna demanda suelta da más que el tramo", () => {
    const q = consultas(edificioSO({ G: 600, Q: 300, sismo: true }));
    const t = tramoDe(q, "P1");
    const a = armadoPilar({ esquinas: 20, caraB: { n: 1, diametro: 20 }, caraH: { n: 1, diametro: 20 }, cercos: { diametro: 8, separacion: 150 } });
    const entero = comprobarTramo(t, a);
    for (const [k, ds] of [["base", t.base.demandas], ["centro", t.centro!.demandas], ["cabeza", t.cabeza.demandas]] as const)
      for (const d of ds) {
        const vacio = { base: { ...t.base, demandas: [] as Demanda[] }, centro: { ...t.centro!, demandas: [] as Demanda[] }, cabeza: { ...t.cabeza, demandas: [] as Demanda[] } };
        vacio[k].demandas = [d];
        for (const f of comprobarTramo({ ...t, ...vacio }, a).filas) if (!f.informativa) expect(f.aprovechamiento, `${f.id} ${k} ${d.comb}`).toBeLessThanOrEqual(fila(entero, f.id)!.aprovechamiento + 1e-12);
      }
  });
});

describe("F22: las estaciones interiores de un tramo con cargas a lo largo", () => {
  it("la compresión máxima a un cuarto de altura falla, y dice dónde; también en la mitad de arriba y fuera de los décimos", () => {
    for (const [desde, hasta, s] of [[0, 1.5, 0.75], [1.5, 3, 2.25], [0.37, 1.47, 0.92]] as const) {
      const largo = hasta - desde;
      const t = tramoDe(consultas(pilar([{ caso: "G", F: [0, 0, -300] }], { cargas: [lineal((1350 * 4) / largo, hasta, desde)] })));
      expect(Math.min(...[t.base, t.centro!, t.cabeza].flatMap((e) => e.demandas.map((d) => d.esfuerzos[0]!)))).toBeGreaterThan(-410);
      const c = comprobarTramo(t, armadoPilar(HISTORICO));
      expect(c.cumple).toBe(false);
      expect(fila(c, "nd-max")!.s!).toBeCloseTo(s, 6);
      expect(Math.min(...t.interior!.map((d) => d.esfuerzos[0]!))).toBeCloseTo(-2430, 6);
      // Con 2430 kN la sección no basta con ningún armado; con 1755 kN, el de antes no vale y hay propuesta
      expect(proponerTramo(t).armado).toBeNull();
      const menos = tramoDe(consultas(pilar([{ caso: "G", F: [0, 0, -300] }], { cargas: [lineal((900 * 4) / largo, hasta, desde)] })));
      expect(comprobarTramo(menos, armadoPilar(HISTORICO)).cumple).toBe(false);
      const p = proponerTramo(menos);
      expect(p.comprobacion!.cumple).toBe(true);
      expect(p.posicion).toBeGreaterThan(0);
    }
  });

  it("sin cargas a lo largo no hay estaciones interiores (el peso propio no las pide); con ellas, las filas llevan su s", () => {
    const f = edificioSO();
    const q = consultas(f);
    expect(f.materiales.every((m) => m.peso === undefined || m.peso > 0)).toBe(true);
    for (const p of f.pilares!) expect(tramoDe(q, p.id).interior).toBeUndefined();
    const q2 = consultas(pilar([{ caso: "G", F: [0, 0, -300] }], { cargas: [lineal(3600, 1.5)] }));
    const r = comprobarPilares(q2, { A: { P1: HISTORICO } }, undefined, { filas: true });
    if (!r.valido) throw new Error("no");
    const t = r.valor.pilares[0]!.tramos[0]!;
    expect(t.cumple).toBe(false);
    expect(t.filas!.find((x) => x.id === "nd-max")!.s).toBeCloseTo(0.75, 6);
    const q3 = consultas(pilar([{ caso: "G", F: [0, 0, -300] }], { cargas: [lineal(2400, 1.5)] }));
    const prop = comprobarPilares(q3, undefined, undefined, { proponer: true });
    if (!prop.valido) throw new Error("no");
    const otra = comprobarPilares(q3, armadoPropuesto(prop.valor, undefined), undefined, {});
    expect(otra.valido && otra.valor.resumen.cumplen).toBe(1);
  });

  it("el cortante en el cambio de zona, con los cercos del centro: a media altura es nulo", () => {
    // 120 kN/m de lado, biempotrado en giro no: ménsula con la cabeza sujeta por una fuerza; V cambia de signo en el centro
    const t = tramoDe(consultas(pilar([{ caso: "G", F: [0, 0, -300] }, { caso: "Q", F: [-180, 0, 0] }], { cargas: [{ id: "lat", caso: "Q", tipo: "pilar", pilar: "A", ejes: "global", q: [120, 0, 0] }] })));
    const V = (ds: Demanda[]) => Math.max(...ds.map((d) => Math.hypot(d.esfuerzos[1]!, d.esfuerzos[2]!)));
    expect(V(t.centro!.demandas)).toBeLessThan(1);
    expect(V(t.base.demandas)).toBeGreaterThan(250);
    const zonas = (centro: number): ArmadoPilar => armadoPilar({ esquinas: 25, caraB: { n: 2, diametro: 25 }, caraH: { n: 2, diametro: 25 }, cercos: { diametro: 6, separacion: centro }, cercosPie: { diametro: 10, separacion: 70 }, cercosCabeza: { diametro: 10, separacion: 70 } });
    const c = comprobarTramo(t, zonas(300));
    const cortante = c.filas.find((f) => /^cortante-[yz]$/.test(f.id) && f.estado === "fail");
    expect(cortante?.s).toBeDefined();
    const { interior: _i, ...sinInterior } = t;
    expect(fallan(comprobarTramo(sinInterior, zonas(300))).some((id) => id.startsWith("cortante"))).toBe(false);
  });

  it("acero: en un pilar y en una barra inclinada, lo mismo", () => {
    const S = seccionCatalogo("HEB200") as unknown as Record<string, unknown>;
    const t = tramoDe(consultas(pilar([{ caso: "G", F: [0, 0, -300] }], { seccion: S, acero: true, cargas: [lineal(3600, 1.5)] })));
    const c = comprobarTramoAcero(t, undefined, true);
    expect(fila(c, "NRd")!.s).toBeCloseTo(0.75, 6);
    const base = pilar([{ caso: "G", F: [0, 0, -10] }], { seccion: S, acero: true, cargas: [{ id: "b", caso: "Q", tipo: "barra", barra: "D", ejes: "global", q: [0, 0, -40], desde: 0, hasta: 1.5 }] });
    const f: ModeloFisico = { ...base, pilares: [...base.pilares!, { ...base.pilares![0]!, id: "B", x: 4 }], barras: [{ id: "D", inicio: { planta: "C", x: 0, y: 0 }, fin: { planta: "P1", x: 4, y: 0 }, seccion: S.id as string }] };
    const r = comprobarBarras(consultas(f), { filas: true });
    if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
    const D = r.valor.barras[0]!;
    expect(D.filas!.some((x) => x.s !== undefined)).toBe(true);
  });
});

describe("F25: los cercos de cabeza y pie por encima de 0,6·s,máx", () => {
  it("fallan desde el límite, en el extremo que sea; en el centro no", () => {
    const t = { ...tramoDe(consultas(edificioSO()), "P1") };
    // 400 × 400 con 4Ø16: s,máx = mín(15·16, 300, 400) = 240 y, junto a los nudos, 144 mm
    const a = (pie: number, cabeza: number, centro = 240) => armadoPilar({ esquinas: 16, caraB: { n: 1, diametro: 16 }, caraH: { n: 1, diametro: 16 }, cercos: { diametro: 8, separacion: centro }, cercosPie: { diametro: 8, separacion: pie }, cercosCabeza: { diametro: 8, separacion: cabeza } });
    for (const s of [100, 140, 144]) expect(comprobarTramo(t, a(s, s)).cumple, `${s}`).toBe(true);
    for (const s of [145, 150, 240])
      for (const [x, donde] of [[a(s, 100), "base"], [a(100, s), "cabeza"]] as const) {
        const c = comprobarTramo(t, x);
        expect(c.cumple).toBe(false);
        expect(fallan(c)).toEqual(["stirrup-densification"]);
        expect(fila(c, "stirrup-densification")!.extremo).toBe(donde);
      }
  });
});
