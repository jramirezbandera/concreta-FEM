/**
 * Auditoría 5, R4 (`docs/fem3d/auditoria-5.md` §12): la tracción de membrana de una losa horizontal
 * sin diafragma rígido (F23) y que quepan las cuatro capas de la parrilla de losas y muros (F26).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { CargaFisica, ModeloFisico, OpcionesCompilacion } from "../compilador/fisico.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { losaEnDosApoyos, losaPlana } from "../../validacion/co/modelosLosas.ts";
import { muroSuelto } from "../../validacion/mu/modelosCorrida.ts";
import { proponerLosa } from "./armar/losas.ts";
import { proponerMuro } from "./armar/muros.ts";
import { cantoCapas, separacionCapa, type Capa } from "./capas.ts";
import { armadoLosa, comprobarLosa, TRACCION_NULA } from "./comprobar/losas.ts";
import { armadoMuroObra, comprobarMuro } from "./comprobar/muros.ts";
import { demandasLosa, type DemandasLosa } from "./demandas/losas.ts";
import { demandasMuro } from "./demandas/muros.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

function consultas(f: ModeloFisico, op: OpcionesCompilacion = {}): Consultas {
  const c = compilar(f, op);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return new Consultas(f, c, r.casos, op, r.modal);
}
function demandas(q: Consultas, id = "L"): DemandasLosa {
  const d = demandasLosa(q, id);
  if (!d.valido) throw new Error(d.diagnosticos.map((x) => x.mensaje).join("\n"));
  return d.valor;
}
/** La losa de 3 × 3 m y 200 mm sobre dos apoyos lineales con un tirante horizontal H (kN/m) en su borde libre en X (el bloque E de F23). */
function conTirante(H: number, girada = false): ModeloFisico {
  const f = losaEnDosApoyos({ L: 3, B: 3, h: 0.2, cm: 1, q: 1 });
  f.plantas[0]!.diafragma = "ninguno";
  f.cargas = [...(f.cargas ?? []), { tipo: "lineal", id: "tirante", caso: "CM", planta: "P0", puntos: [[3, 0], [3, 3]], q: [H, 0, 0] }];
  if (!girada) return f;
  const g = (p: readonly number[]): [number, number] => [-p[1]!, p[0]!];
  return {
    ...f,
    losas: f.losas!.map((l) => ({ ...l, contorno: l.contorno.map(g), eje1: (l.eje1 ?? 0) + 90 })),
    apoyosLineales: f.apoyosLineales!.map((a) => ({ ...a, puntos: a.puntos.map(g) })),
    cargas: (f.cargas ?? []).map((c): CargaFisica => (c.tipo === "lineal" ? { ...c, puntos: c.puntos.map(g), q: [-c.q[1], c.q[0], c.q[2]] as [number, number, number] } : c)),
  };
}
const OP = { tamanoMalla: 0.25 };
const traccionMax = (d: DemandasLosa, k: 1 | 2) => Math.max(0, ...d.direcciones[k - 1]!.estaciones.map((e) => e.axil?.traccion ?? 0));

describe("F23: la tracción de membrana de una losa horizontal sin diafragma rígido", () => {
  it("con el tirante, sus franjas llevan el axil; sin él, no hay tracción", () => {
    const sin = demandas(consultas(conTirante(0), OP));
    expect(sin.inclinada).toBe(true);
    expect(traccionMax(sin, 1)).toBeLessThanOrEqual(TRACCION_NULA);
    const con = demandas(consultas(conTirante(500), OP));
    // 500 kN/m del tirante, por 1,35 (G desfavorable), en el borde cargado
    expect(traccionMax(con, 1)).toBeGreaterThan(1.35 * 500 * 0.95);
  });

  it("la base mínima, que cumplía, ya no cumple con la tracción; lo propuesto, sí", () => {
    const d = demandas(consultas(conTirante(500), OP));
    const ø = (diametro: number) => ({ diametro, separacion: 300 });
    const base = armadoLosa({ base: { "x-inf": ø(12), "x-sup": ø(10), "y-inf": ø(10), "y-sup": ø(10) } });
    const r = comprobarLosa(d, base);
    expect(r.cumple).toBe(false);
    const f = r.filas.find((x) => x.id === "x-inf/bending")!;
    expect(f.descripcion).toMatch(/tracción de membrana/);
    expect(f.aprovechamiento).toBeGreaterThan(1);
    const p = proponerLosa(d);
    expect(p.comprobacion?.cumple).toBe(true);
  });

  it("girada 90°, lo mismo", () => {
    const [a, b] = [demandas(consultas(conTirante(1500), OP)), demandas(consultas(conTirante(1500, true), OP))];
    expect(traccionMax(b, 1)).toBeCloseTo(traccionMax(a, 1), 6);
    const [pa, pb] = [proponerLosa(a), proponerLosa(b)];
    expect(pb.armado).toEqual(pa.armado);
    expect(pb.comprobacion!.aprovechamiento).toBeCloseTo(pa.comprobacion!.aprovechamiento, 9);
  });

  it("sin tracción, la flexión es la del módulo, como en una losa cualquiera (los mismos números)", () => {
    const f = conTirante(0);
    const d = demandas(consultas(f, OP));
    // La misma losa tratada como sin membrana: sus demandas sin el axil
    const sinAxil: DemandasLosa = { ...d, inclinada: undefined, direcciones: d.direcciones.map((x) => ({ ...x, estaciones: x.estaciones.map(({ axil: _, ...e }) => e) })) as DemandasLosa["direcciones"] };
    const p = proponerLosa(d);
    const a = armadoLosa(p.armado!);
    const flexion = (x: DemandasLosa) => comprobarLosa(x, a).filas.filter((y) => y.id.endsWith("/bending")).map((y) => [y.id, y.aprovechamiento, y.descripcion]);
    expect(flexion(d)).toEqual(flexion(sinAxil));
    expect(proponerLosa(sinAxil).armado).toEqual(p.armado);
  });

  /** La losa plana sobre pilares (diafragma rígido en su planta) con un tirante horizontal del caso dado. */
  const planaConTirante = (caso: string) => {
    const f = losaPlana({});
    if (caso === "W") f.casos = [...f.casos, { id: "W", accion: { tipo: "W", psi: "viento" } }];
    f.cargas = [...(f.cargas ?? []), { tipo: "lineal", id: "tirante", caso, planta: "F1", puntos: [[0, 0], [0, 5]], q: [50, 0, 0] }];
    return f;
  };

  it("con diafragma rígido y una carga horizontal de un caso G, la tracción no se calcula: pendiente", () => {
    const q = consultas(planaConTirante("CM"));
    expect(q.empujeLosa("L")).toEqual({ modo: "diafragma", motivo: expect.stringMatching(/tirante/) });
    const d = demandas(q);
    const p = proponerLosa(d);
    const r = comprobarLosa(d, armadoLosa(p.armado!));
    expect(r.cumple).toBe(false);
    expect(r.pendientes.some((x) => /cargas horizontales en su plano \(tirante\)/.test(x.motivo))).toBe(true);
  });

  it("con diafragma rígido, la del viento la recoge el diafragma: no queda pendiente", () => {
    const q = consultas(planaConTirante("W"));
    expect(q.empujeLosa("L")).toBeNull();
  });
});

describe("F26: caben las cuatro capas de la parrilla", () => {
  const capa = (diametro: number, separacion = 300, refuerzos: Capa["refuerzos"] = []): Capa => ({ base: { diametro, separacion }, refuerzos });

  it("el canto, a mano: 2·r + Σ Ø + máx(Ø, 20) ≤ h", () => {
    const c = cantoCapas(120, 55, [
      [capa(10), capa(10)],
      [capa(10), capa(10)],
    ]);
    expect(c.necesario).toBe(2 * 55 + 40 + 20);
    expect(c.aprovechamiento).toBeCloseTo(170 / 120, 12);
    expect(c.libre).toBe(120 - 110 - 40);
    // El mayor diámetro de cada capa, con sus refuerzos; la libre, con el mayor de las interiores
    const r = cantoCapas(300, 30, [
      [capa(12, 300, [{ indice: 0, barras: { diametro: 25, separacion: 150 } }]), capa(10)],
      [capa(10), capa(12, 300, [{ indice: 1, barras: { diametro: 16, separacion: 200 } }])],
    ]);
    expect(r.diametros).toEqual([25, 10, 10, 16]);
    expect(r.necesario).toBe(60 + 61 + 20);
  });

  it("la separación libre de una capa, con su refuerzo intercalado", () => {
    expect(separacionCapa(capa(12)).libre).toBe(288);
    // Ø25/100 + Ø25/75: 10 + 13,3 barras por metro, 42,9 mm entre ejes, 17,9 libres < 25
    const s = separacionCapa(capa(25, 100, [{ indice: 3, barras: { diametro: 25, separacion: 75 } }]));
    expect(s.refuerzo).toBe(3);
    expect(s.libre).toBeCloseTo(1000 / (10 + 1000 / 75) - 25, 9);
    expect(s.aprovechamiento).toBeGreaterThan(1);
    // justo: Ø25/100 + Ø25/100, 50 mm entre ejes, 25 libres
    expect(separacionCapa(capa(25, 100, [{ indice: 0, barras: { diametro: 25, separacion: 100 } }])).aprovechamiento).toBeCloseTo(1, 12);
  });

  /** La losa de 1,5 × 3 m y 120 mm del bloque I de F26. */
  const losaFina = () => {
    const f = losaEnDosApoyos({ L: 1.5, B: 3, h: 0.12, cm: 0.1, q: 0.1 });
    f.plantas[0]!.diafragma = "ninguno";
    return demandas(consultas(f, OP));
  };

  it("losa de 120 mm: con 55 mm de recubrimiento no hay propuesta y se dice por qué; con 30, la justa cabe", () => {
    const d = losaFina();
    const p55 = proponerLosa(d, { recubrimiento: 55 });
    expect(p55.armado).toBeNull();
    expect(p55.motivo).toMatch(/no caben las cuatro capas/);
    // Ø10/300 en las cuatro, con 55: no cumple, por las capas
    const ø10 = { diametro: 10, separacion: 300 };
    const r = comprobarLosa(d, armadoLosa({ base: { "x-inf": ø10, "x-sup": ø10, "y-inf": ø10, "y-sup": ø10 } }, { recubrimiento: 55 }));
    expect(r.cumple).toBe(false);
    expect(r.filas.filter((f) => f.id.endsWith("/capas")).every((f) => f.estado === "fail")).toBe(true);
    const p30 = proponerLosa(d, { recubrimiento: 30 });
    expect(p30.comprobacion?.cumple).toBe(true);
    expect(p30.comprobacion!.filas.find((f) => f.id === "x-inf/capas")!.aprovechamiento).toBeCloseTo(1, 12);
  });

  it("muro de 120 mm: lo mismo", () => {
    const f = muroSuelto();
    f.muros![0]!.espesor = 0.12;
    f.plantas[1]!.altura = 1.5;
    const c0 = f.cargas![0]!;
    const c1 = f.cargas![1]!;
    if (c0.tipo !== "viga" && "q" in c0) c0.q = [0, 0, -1];
    if ("q" in c1) c1.q = [0, -0.05, 0];
    f.acciones = { imperfeccion: { aplicar: false } };
    const d = demandasMuro(consultas(f), "M");
    if (!d.valido) throw new Error("sin demandas");
    for (const [rec, cabe] of [
      [30, true],
      [55, false],
    ] as const) {
      const datos = { recubrimiento: rec, fyk: 500 };
      const p = proponerMuro(d.valor, datos);
      const v = comprobarMuro(d.valor, armadoMuroObra(p.armado, datos));
      expect(v.filas.filter((x) => x.id.endsWith("/capas")).every((x) => x.estado === (cabe ? "ok" : "fail"))).toBe(true);
      if (cabe) expect(p.motivo).toBeUndefined();
      else expect(p.motivo).toMatch(/No caben las cuatro capas/);
    }
  });
});
