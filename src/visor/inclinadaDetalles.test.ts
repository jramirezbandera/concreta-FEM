/**
 * Lo que quedaba de LI4 (`docs/fem3d/losas-inclinadas.md` §11.5, hecho en §15):
 * - el sólido: la cabeza de un pilar bajo un faldón, en la cara inferior de la losa; las vigas, con la
 *   sección colgada de su eje y el canto en perpendicular a su pendiente (una de cumbrera, con la cara
 *   de abajo plana);
 * - el alámbrico: los apoyos bajo un faldón, en su cota;
 * - el alzado de Comprobación: los tramos de pilar, los vanos de viga y las losas en la cota real;
 * - copiar una losa inclinada a otra planta: su plano, con las plantas que nombra desplazadas;
 * - la bajada tributaria de A3 con rampas (LI2-4) y por la superficie real de los faldones.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { VERSION_ESQUEMA } from "../agente/proyecto.ts";
import type { Escena, Primitiva } from "../agente/render/escena.ts";
import { pesoPropioEsperado, Plantas } from "../agente/sensatez.ts";
import { bajadaTributaria } from "../agente/tributaria.ts";
import { compilar } from "../compilador/compilar.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import type { ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { cotaPlano, inclinacionFisico } from "../compilador/inclinacion.ts";
import { copiarAPlantas, planoCopiado } from "../editor/edicion.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { cubierta, L } from "../pruebas/cubiertas.ts";
import { rampa } from "../pruebas/rampas.ts";
import { alambrico } from "./alambrico.ts";
import { Atendedor } from "./atender.ts";
import { sha256 } from "../compilador/huella.ts";
import type { DatosArmar } from "./comprobaciones.ts";
import type { Pedido } from "./protocolo.ts";
import type { Sesion } from "./sesion.ts";
import { piezasSolido, volumen } from "./solido.ts";

const p = 0.3;
const cos = 1 / Math.sqrt(1 + p * p);
const zs = (caras: { p: readonly (readonly number[])[] }[]) => {
  const z = caras.flatMap((c) => c.p.map((q) => q[2]!));
  return [Math.min(...z), Math.max(...z)];
};

describe("el sólido de una cubierta inclinada", () => {
  const f = cubierta({ p, vigas: true });
  const cota = cotasPlantas(f.plantas)[0]!;
  const ps = piezasSolido(f).piezas;
  const de = (id: string) => ps.find((x) => x.id === id)!;

  /** Un pilar cerrado, sin nada por encima del plano `alto` y con todos los vértices de la cabeza en alguna de las caras de abajo dadas. */
  const cabeza = (caras: { p: [number, number, number][] }[], enBajo: ((x: number, y: number) => number)[], z0: number) => {
    expect(Math.abs(volumen(caras) - volumen(caras, [31, -17, 5]))).toBeLessThan(1e-9);
    const arriba = caras.flatMap((c) => c.p).filter((q) => q[2] > z0 + 0.5);
    expect(arriba.length).toBeGreaterThan(0);
    for (const q of arriba) {
      const zsB = enBajo.map((f) => f(q[0], q[1]));
      expect(Math.min(...zsB.map((z) => Math.abs(z - q[2])))).toBeLessThan(1e-9);
    }
  };

  it("sin vigas, la cabeza de un pilar llega a la cara de abajo de los faldones, también bajo la cumbrera, o al plano fuera de ellos", () => {
    const g = cubierta({ p });
    const qs = piezasSolido(g).piezas;
    const i2 = inclinacionFisico(g);
    const planos = ["A", "B"].map((l) => i2.plano(l)!);
    const bajos = planos.flatMap((pl) => [(x: number, y: number) => cotaPlano(pl, x, y) - 0.25 / cos, (x: number, y: number) => cotaPlano(pl, x, y)]);
    for (const id of ["P1", "P2", "P5"]) cabeza(qs.find((x) => x.id === id)!.caras, bajos, 0);
    // El del centro, entero bajo la cumbrera: a dos aguas
    const P5 = zs(qs.find((x) => x.id === "P5")!.caras)[1]!;
    expect(P5).toBeCloseTo(cota + p * L - 0.25 / cos, 9);
  });

  it("con vigas, la cabeza de un pilar llega a la cara de abajo de la que tiene encima: no asoma por la cubierta", () => {
    // La del alero (VY0) y la de cumbrera (VY1) cuelgan planas de su eje; las que siguen la pendiente, h/cos α en vertical
    const h = 0.5;
    const pend = (x: number) => p * (x <= L ? x : 2 * L - x);
    const bajos = [() => cota - h, () => cota + p * L - h, (x: number) => cota + pend(x) - h / cos, (x: number) => cota + p * x - h / cos, (x: number) => cota + p * (2 * L - x) - h / cos];
    for (const id of ["P1", "P2", "P5"]) {
      cabeza(de(id).caras, bajos, 0);
      for (const c of de(id).caras) for (const q of c.p) expect(q[2]).toBeLessThan(cota + pend(q[0]) - 0.4);
    }
  });

  it("una viga según la pendiente: el canto en perpendicular (el volumen, el de la horizontal entre cos θ)", () => {
    const sin = piezasSolido(cubierta({ vigas: true })).piezas;
    const h = (id: string) => volumen(sin.find((x) => x.id === id)!.caras);
    expect(volumen(de("VX0").caras)).toBeCloseTo(h("VX0") / cos, 8);
    expect(volumen(de("VX1").caras)).toBeCloseTo(h("VX1") / cos, 8);
  });

  it("la viga de cumbrera, con la cara de abajo plana bajo la cumbrera", () => {
    const V = de("VY1");
    const [lo, hi] = zs(V.caras);
    expect(lo).toBeCloseTo(cota + p * L - 0.5, 9);
    // La de arriba, a dos aguas con los faldones
    expect(hi).toBeCloseTo(cota + p * L, 9);
    const abajo = V.caras.flatMap((c) => c.p).filter((q) => q[2] < hi - 0.2);
    for (const q of abajo) expect(q[2]).toBeCloseTo(lo, 9);
  });
});

describe("el alámbrico: los apoyos bajo un faldón", () => {
  it("el puntual y el lineal, en la cota de la losa sobre ellos", () => {
    const base = cubierta({ p });
    const f: ModeloFisico = {
      ...base,
      apoyos: [{ id: "AP", planta: "N1", x: 3, y: 3, coartados: [false, false, true, false, false, false] }],
      apoyosLineales: [{ id: "AL", planta: "N1", puntos: [[3, 9], [9, 9]], coartados: [false, false, true, false, false, false] }],
    };
    const cota = cotasPlantas(f.plantas)[0]!;
    const a = alambrico(f);
    const z = (id: string) => {
      const k = a.objetos.findIndex((o) => o.id === id);
      const r: number[] = [];
      for (let i = 0; i < a.objeto.length; i++) if (a.objeto[i] === k) for (const j of [2, 5]) r.push(a.segmentos[6 * i + j]! + a.origen[2]);
      return [Math.min(...r), Math.max(...r)];
    };
    // El puntual, bajo la losa en (3, 3): sube 0,9
    expect(z("AP")[1]).toBeCloseTo(cota + p * 3 - 0.25, 4);
    // El lineal cruza la cumbrera (x = 6): arriba, 1,8 bajo la losa
    expect(z("AL")[1]).toBeCloseTo(cota + p * L - 0.25, 4);
    // Sin plano, en la cota de la planta
    const h = alambrico({ ...f, losas: cubierta().losas });
    const k = h.objetos.findIndex((o) => o.id === "AP");
    let mx = -Infinity;
    for (let i = 0; i < h.objeto.length; i++) if (h.objeto[i] === k) for (const j of [2, 5]) mx = Math.max(mx, h.segmentos[6 * i + j]! + h.origen[2]);
    expect(mx).toBeCloseTo(cota - 0.25, 4);
  });
});

describe("copiar una losa inclinada a otra planta", () => {
  it("planoCopiado: los puntos que nombran una planta, desplazados; sin ella, a la misma altura y con aviso", () => {
    const m = { plantas: [{ id: "N3", altura: null }, { id: "N2", altura: 3 }, { id: "N1", altura: 3 }, { id: "N0", altura: 3 }] } as unknown as ModeloFisico;
    const plano = [{ x: 0, y: 0, planta: "N1" }, { x: 6, y: 0 }];
    expect(planoCopiado(m, plano, "N2", "N3")).toEqual({ plano: [{ x: 0, y: 0, planta: "N2" }, { x: 6, y: 0 }] });
    // La propia planta pasa a ser la del destino (sin nombrarla)
    expect(planoCopiado(m, [{ x: 0, y: 0, dz: 1, planta: "N2" }], "N2", "N3").plano).toEqual([{ x: 0, y: 0, dz: 1 }]);
    // N2 → N1 nombraba N1; en N1, N0 existe; a N0 no hay debajo
    const r = planoCopiado(m, plano, "N2", "N0");
    expect(r.plano[0]).toEqual({ x: 0, y: 0, dz: -3 });
    expect(r.aviso).toMatch(/misma altura/);
  });

  it("copiarAPlantas: una rampa copiada una planta arriba sigue siendo una rampa y compila", () => {
    const f = rampa({ pilaresLado: true });
    const ids = f.plantas.map((x) => x.id);
    const id = f.losas!.find((l) => l.plano)!.id;
    const l = f.losas!.find((x) => x.id === id)!;
    // Un edificio de una planta más, la de arriba vacía, con los pilares hasta ella
    const nueva = { id: "NX", altura: null };
    const plantas = [nueva, { ...f.plantas[0]!, altura: f.plantas[1]!.altura ?? 3 }, ...f.plantas.slice(1)];
    const g: ModeloFisico = { ...f, plantas: plantas as ModeloFisico["plantas"], pilares: f.pilares!.map((q) => (q.hasta === ids[0] ? { ...q, hasta: "NX" } : q)) };
    const c = copiarAPlantas(g, [id], ["NX"]);
    expect(c.ok).toBe(true);
    if (!c.ok || c.operacion.op !== "lote") throw new Error("sin copia");
    const copia = (c.operacion.operaciones[0] as unknown as { objeto: { plano: { planta?: string }[] } }).objeto;
    const bajos = l.plano!.filter((q) => q.planta !== undefined).length;
    expect(bajos).toBeGreaterThan(0);
    expect(copia.plano.filter((q) => q.planta === ids[0]).length).toBe(bajos);
  });
});

describe("la bajada tributaria con losas inclinadas", () => {
  const casos = new Set(["G", "CM"]);
  const suma = (f: ModeloFisico) => bajadaTributaria(f, casos).filter((t) => t.planta === f.plantas[f.plantas.length - 2]!.id).reduce((s, t) => s + t.bajada, 0);

  it("el peso de un faldón, por su superficie real (como el esperado de A3)", () => {
    const f = cubierta({ p, accionCM: "G" });
    const g = cubierta({ accionCM: "G" });
    const P = new Plantas(f);
    const esp = pesoPropioEsperado(f, P)[0]!;
    const espH = pesoPropioEsperado(g, new Plantas(g))[0]!;
    // Lo que cuelga de los pilares, de su cabeza: el peso de las losas (+ la CM, real, también /cos)
    const T = bajadaTributaria(f, new Set(["G"])).reduce((s, t) => s + t.bajada, 0);
    const TH = bajadaTributaria(g, new Set(["G"])).reduce((s, t) => s + t.bajada, 0);
    expect(T - TH).toBeCloseTo(esp.losas - espH.losas, 6);
    const C = bajadaTributaria(f, new Set(["CM"])).reduce((s, t) => s + t.bajada, 0);
    const CH = bajadaTributaria(g, new Set(["CM"])).reduce((s, t) => s + t.bajada, 0);
    expect(C).toBeCloseTo(CH / cos, 6);
    // En proyección, igual que la horizontal
    const fp = cubierta({ p, accionCM: "G", medida: "proyeccion" });
    expect(bajadaTributaria(fp, new Set(["CM"])).reduce((s, t) => s + t.bajada, 0)).toBeCloseTo(CH, 6);
    void suma;
  });

  it("una rampa (LI2-4): su carga, partida entre sus dos plantas, sin perder nada", () => {
    const f = rampa({ pilaresLado: true });
    const ids = f.plantas.map((x) => x.id);
    const id = f.losas!.find((l) => l.plano)!.id;
    // Sin la rampa ni su carga
    const sin: ModeloFisico = { ...f, losas: f.losas!.filter((l) => l.id !== id), cargas: f.cargas!.filter((c) => !("losa" in c) || c.losa !== id) };
    // La bajada de la planta más baja (la base de todo) cuenta todo; la diferencia es lo de la rampa
    const base = (m: ModeloFisico) => bajadaTributaria(m, new Set(m.casos.map((c) => c.id))).filter((t) => t.planta === ids[ids.length - 2]).reduce((s, t) => s + t.bajada, 0);
    const arriba = (m: ModeloFisico) => bajadaTributaria(m, new Set(m.casos.map((c) => c.id))).filter((t) => t.planta === ids[0]).reduce((s, t) => s + t.bajada, 0);
    const P = new Plantas(f);
    const esp = pesoPropioEsperado(f, P);
    const espSin = pesoPropioEsperado(sin, new Plantas(sin));
    const pesoRampa = esp.reduce((s, x) => s + x.losas, 0) - espSin.reduce((s, x) => s + x.losas, 0);
    expect(pesoRampa).toBeGreaterThan(0);
    // Lo que de ella cae en los pilares de la planta de arriba es menos que todo: el resto, en la de abajo
    const dArriba = arriba(f) - arriba(sin);
    expect(dArriba).toBeGreaterThan(0);
    expect(dArriba).toBeLessThan(pesoRampa * 0.95);
    // Abajo llega todo lo de la rampa (no hay muros): su peso y su sobrecarga (4 kN/m² en proyección), sin perder nada
    const total = base(f) - base(sin);
    expect(total).toBeCloseTo(pesoRampa + 4 * (9 - 3) * (6 - 2), 6);
    // Y lo de arriba es lo que le toca por su cota: la mitad (el plano es lineal y la rampa, simétrica)
    expect(dArriba).toBeCloseTo(total / 2, 6);
  });
});

// ─── El alzado de Comprobación, en la cota real ──────────────────────────────────────────────────

let at: Atendedor;
let modelo: ModeloFisico;
let armado: DatosArmar["armado"];
const pedir = async <T>(q: Pedido): Promise<T> => {
  const r = await at.atender(q);
  if (!r.ok) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return r.valor as T;
};

describe("el alzado de Comprobación de una cubierta inclinada", () => {
  beforeAll(async () => {
    const wasm = readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm"));
    await iniciarNucleo(wasm);
    const f = cubierta({ p, vigas: true, accionCM: "G" });
    modelo = { ...f, casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }], cargas: f.cargas!.filter((c) => c.caso === "CM"), acciones: { imperfeccion: { aplicar: false } } } as ModeloFisico;
    expect(compilar(modelo).valido).toBe(true);
    at = new Atendedor(sha256(new Uint8Array(wasm)));
    await pedir({ tipo: "abrir", texto: JSON.stringify({ esquema: VERSION_ESQUEMA, modelo }) });
    await pedir({ tipo: "calcular" });
    armado = (await pedir<DatosArmar>({ tipo: "armar", tipos: ["pilares", "vigas", "losas"] })).armado;
  }, 600_000);

  const rellenos = (e: Escena, id: string) =>
    e.primitivas.filter((x): x is Extract<Primitiva, { tipo: "poligono" }> => x.tipo === "poligono" && !!x.relleno && x.estilo === "contorno" && x.objeto === id).flatMap((x) => x.anillos.flat() as Vec2[]);
  const escena = (de: "pilares" | "vigas" | "losas") => {
    const r = (at as unknown as { sesion: Sesion }).sesion.alzadoA4({ desde: [-1, 0], hasta: [14, 0] }, undefined, undefined, undefined, undefined, { de, armado });
    if (!r.valido) throw new Error("sin escena");
    return r.valor;
  };

  it("los pilares hasta la losa, la viga quebrada en la cumbrera y la losa cortada por su plano", () => {
    const cota = cotasPlantas(modelo.plantas)[0]!;
    const zmax = (q: Vec2[]) => Math.max(...q.map((x) => x[1]));
    const pil = escena("pilares");
    expect(zmax(rellenos(pil, "P2"))).toBeCloseTo(cota + p * L, 9);
    expect(zmax(rellenos(pil, "P1"))).toBeCloseTo(cota, 9);
    // Los vanos, con la cara de arriba en el plano de los faldones (u = x + 1) y hasta su cumbrera
    const vig = rellenos(escena("vigas"), "VX0");
    for (const q of vig) expect(q[1]).toBeLessThanOrEqual(cota + p * (L - Math.abs(q[0] - 1 - L)) + 1e-9);
    expect(zmax(vig)).toBeGreaterThan(cota + p * (L - 0.15) - 1e-9);
    const los = rellenos(escena("losas"), "A");
    expect(zmax(los)).toBeCloseTo(cota + p * L, 9);
    expect(Math.min(...los.map((x) => x[1]))).toBeLessThan(cota - 0.25);
  }, 600_000);
});
