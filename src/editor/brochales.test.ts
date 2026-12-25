/**
 * Los brochales de un hueco en un forjado de viguetas (`docs/fem3d/escaleras.md` §16): de dónde a dónde van, de qué son,
 * que siguen a la escalera y que lo que carga ella llega a las vigas.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { Proyecto } from "../agente/proyecto.ts";
import { compilar } from "../compilador/compilar.ts";
import { calcularEscalera } from "../compilador/escaleras.ts";
import type { Escalera, ModeloFisico, PanoUnidireccional, Vec2 } from "../compilador/fisico.ts";
import { areaConSigno } from "../compilador/poligonos.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { conHuecos, type PlantillaEscalera } from "./escaleras.ts";
import { ESTADO_INICIAL, paso, type EstadoHerramienta, type Paso } from "./dibujo/herramientas.ts";
import { indiceEnganches } from "./dibujo/enganches.ts";
import { aplicar } from "./operaciones.ts";
import { proyectoNuevo } from "./plantilla.ts";
import { transformar } from "./transformar.ts";
import { PERFILES } from "../secciones/perfiles.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const ipe = (n: number) => PERFILES.find((p) => p.id === `IPE${n}`)!.perfil;
const rect = (x0: number, x1: number, y0: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
type Tipo = "madera" | "acero" | "hormigon" | "chapa";
const PANO: Record<Tipo, Partial<PanoUnidireccional>> = {
  madera: { seccion: "VG", pp: 0.5, intereje: 0.6 },
  acero: { seccion: "IPE140", capa: 0.05, intereje: 0.8, continuas: false },
  hormigon: { vigueta: { ancho: 0.12, bovedilla: 0.25, capa: 0.05, material: "HA-30" }, intereje: 0.7 },
  chapa: { chapa: { perfil: "MT-60", espesor: 1, canto: 0.12, material: "HA-30" }, intereje: 1 },
};
/** Una planta de 9 × 6 con viguetas según Y y una viga por el medio de los lados cortos. */
function modelo(tipo: Tipo, mas: Partial<ModeloFisico> = {}, plantas = 1): ModeloFisico {
  const v = { madera: "VM", acero: "IPE300", hormigon: "VH", chapa: "IPE300" }[tipo];
  const ids = Array.from({ length: plantas }, (_, i) => `P${plantas - i}`);
  const lib = tipo === "hormigon" ? {} : { liberaciones: { inicio: [false, false, false, false, true, true], fin: [false, false, false, true, true, true] } };
  return {
    plantas: [...ids.map((id, i) => ({ id, altura: i ? 3 : null })), { id: "P0", altura: 3 }],
    materiales: [{ id: "HA-30", tipo: "hormigon", fck: 30 }, { id: "S275", tipo: "acero" }, { id: "C24", tipo: "madera", clase: "C24" }],
    secciones: [
      { id: "p", material: "HA-30", forma: "rectangular", b: 0.3, h: 0.3 }, { id: "VG", material: "C24", forma: "rectangular", b: 0.1, h: 0.24 }, { id: "VM", material: "C24", forma: "rectangular", b: 0.2, h: 0.4 },
      { id: "IPE140", material: "S275", forma: "I", perfil: ipe(140) }, { id: "IPE300", material: "S275", forma: "I", perfil: ipe(300) }, { id: "VH", material: "HA-30", forma: "rectangular", b: 0.3, h: 0.5 },
    ],
    pilares: ([[0, 0], [9, 0], [0, 6], [9, 6]] as Vec2[]).map(([x, y], i) => ({ id: `C${i + 1}`, x, y, desde: "P0", hasta: ids[0]!, seccion: "p" })),
    vigas: ids.flatMap((pl) => ([[[0, 0], [9, 0]], [[0, 6], [9, 6]], [[0, 0], [0, 6]], [[9, 0], [9, 6]]] as Vec2[][]).map((puntos, i) => ({ id: `V${pl}${i}`, planta: pl, puntos, seccion: v, ...lib }))),
    panos: ids.map((pl) => ({ id: `F${pl}`, planta: pl, contorno: rect(0, 9, 0, 6), direccion: 90, ...PANO[tipo] })),
    casos: [{ id: "PP", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
    ...mas,
  } as unknown as ModeloFisico;
}
const proyecto = (m: ModeloFisico): Proyecto => ({ ...proyectoNuevo("escalera"), modelo: m });
function dibujar(m: ModeloFisico, puntos: Vec2[], t: PlantillaEscalera = {}, planta = m.plantas[0]!.id): Paso {
  const c = { modelo: m, planta, indice: indiceEnganches(m, planta), plantillas: { pilar: {}, viga: {}, escalera: { material: "HA-30", ...t } } };
  let e: EstadoHerramienta = ESTADO_INICIAL;
  let p: Paso = { estado: e };
  for (const q of puntos) {
    p = paso("escalera", e, { tipo: "punto", p: q, cursor: q }, c);
    e = p.estado;
  }
  return p;
}
function con(m: ModeloFisico, p: Paso): ModeloFisico {
  if (!p.hecho) throw new Error(p.error ?? "nada");
  const r = aplicar(proyecto(m), p.hecho.operacion);
  if (!r.ok) throw new Error(JSON.stringify(r.errores));
  return r.proyecto.modelo;
}
const brochales = (m: ModeloFisico) => (m.vigas ?? []).filter((v) => v.id.startsWith("BR"));
/** Compila sin errores ni viguetas en el aire; con la carga de la escalera entera en el edificio. */
function sano(m: ModeloFisico) {
  const c = compilar(m);
  if (!c.valido) throw new Error(c.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.mensaje).join("\n"));
  expect(c.diagnosticos.map((d) => d.codigo).filter((x) => x !== "pano/sin-diafragma" && /^(pano\/|escalera\/(sin|llegada)|carga\/)/.test(x))).toEqual([]);
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join());
  return r.casos;
}
const totalZ = (m: ModeloFisico) => sano(m).map((x) => x.reacciones.reduce((s, y, i) => (i % 6 === 2 ? s + y : s), 0));

/** Centrada: llega a un cabecero. */
const DENTRO: Vec2[] = [[3, 5], [3, 4], [5, 4.5]];

describe("dentro del forjado", () => {
  it.each<[Tipo, string]>([["madera", "V20x24"], ["acero", "IPE200"], ["hormigon", "V30x30"], ["chapa", "IPE300"]])("en %s: dos largueros hasta las vigas y dos cabeceros, de %s", (tipo, seccion) => {
    const m = modelo(tipo);
    const p = dibujar(m, DENTRO, { ojo: 0 });
    expect(p.hecho!.avisos ?? []).toEqual([]);
    const r = con(m, p);
    const br = brochales(r);
    expect(br).toHaveLength(4);
    expect(new Set(br.map((v) => v.seccion)).size).toBe(1);
    const s = r.secciones.find((x) => x.id === br[0]!.seccion)!;
    expect(s.id).toBe(seccion);
    const b = s.forma === "rectangular" ? s.b : s.forma === "I" ? s.perfil.b / 1000 : 0;
    // Los cuatro, con su cara en la escalera: 2 × 3,24 m entre x = 3 y 5 e y = 1,76 y 5
    const xs = br.map((v) => v.puntos.map((q) => q.map((x) => Math.round(x * 1e6) / 1e6)));
    const [x0, x1, y0, y1] = [3 - b / 2, 5 + b / 2, 1.76 - b / 2, 5 + b / 2].map((x) => Math.round(x * 1e6) / 1e6) as [number, number, number, number];
    const lineas = xs.map((v) => [...v].sort((a, c) => a[0]! - c[0]! || a[1]! - c[1]!));
    for (const l of [[[x0, 0], [x0, 6]], [[x1, 0], [x1, 6]], [[x0, y0], [x1, y0]], [[x0, y1], [x1, y1]]]) expect(lineas).toContainEqual(l);
    expect(Math.abs(areaConSigno(r.panos![0]!.huecos![0]! as Vec2[]))).toBeCloseTo((x1 - x0) * (y1 - y0), 6);
    expect(br.every((v) => (tipo === "hormigon") === (v.liberaciones === undefined))).toBe(true);
    // La llegada carga su cabecero, y todo baja al terreno
    const e = calcularEscalera(r, r.escaleras![0]!);
    if (!e.ok) throw new Error("no se calcula");
    const cab = br.find((v) => v.puntos.every((q) => Math.abs(q[1] - y1) < 1e-6))!;
    expect(new Set(e.valor.cargas.map((c) => (c.tipo === "viga" ? c.viga : c.tipo)))).toEqual(new Set([cab.id]));
    const suma = (x: ModeloFisico) => totalZ(x);
    const [a, sin] = [suma(r), suma({ ...r, escaleras: [] })];
    const llega = ["PP", "CM", "Q"].map((k) => e.valor.cargas.filter((c) => c.caso === k).reduce((t, c) => t + (c.tipo === "viga" ? -c.q[2] * (c.hasta! - c.desde!) : 0), 0));
    llega.forEach((x, i) => expect(Math.abs(a[i]! - sin[i]!)).toBeCloseTo(x, 6));
  });

  it("con las viguetas a través, los largueros van según ellas", () => {
    const m = modelo("madera", { panos: [{ id: "FP1", planta: "P1", contorno: rect(0, 9, 0, 6), direccion: 0, ...PANO.madera }] as never });
    const r = con(m, dibujar(m, DENTRO, { ojo: 0 }));
    expect(brochales(r).filter((v) => Math.abs(v.puntos[1]![0] - v.puntos[0]![0]) > 8.99)).toHaveLength(2);
    sano(r);
  });

  it("sin zunchos, el hueco justo, sin vigas, y lo dice; y la escalera, que la llegada no apoya", () => {
    const m = modelo("madera");
    const p = dibujar(m, DENTRO, { ojo: 0, zunchos: false });
    expect(p.hecho!.avisos!.join()).toMatch(/dibuje las vigas que las recogen.*Ponga un brochal en ese borde/s);
    expect(brochales(con(m, p))).toEqual([]);
  });

  it("una L deja una esquina sin sujetar en madera, y no en hormigón", () => {
    const clics: Vec2[] = [[2, 1.5], [3, 1.5], [3, 4]];
    const m = modelo("madera");
    const p = dibujar(m, clics, { forma: "L" });
    expect(p.hecho!.avisos!.join()).toMatch(/una esquina hacia dentro/);
    const h = modelo("hormigon");
    const q = dibujar(h, clics, { forma: "L" });
    expect(q.hecho!.avisos ?? []).toEqual([]);
    const r = con(h, q);
    expect(brochales(r)).toHaveLength(6);
    sano(r);
  });
});

describe("junto a lo que ya hay", () => {
  it("de viga a viga: el hueco llega a sus ejes, y sólo quedan los largueros", () => {
    // La casa del usuario: 3,24 m de escalera en 3,5 m entre ejes
    const m = modelo("madera", {
      vigas: [...modelo("madera").vigas!, { id: "VC", planta: "P1", puntos: [[0, 2.5], [9, 2.5]], seccion: "VM" }] as never,
      panos: [{ id: "A", planta: "P1", contorno: rect(0, 9, 0, 2.5), direccion: 90, ...PANO.madera }, { id: "B", planta: "P1", contorno: rect(0, 9, 2.5, 6), direccion: 90, ...PANO.madera }] as never,
    });
    const p = dibujar(m, [[3, 2.6], [3, 4], [5, 3]], { ojo: 0 });
    expect(p.hecho!.avisos ?? []).toEqual([]);
    const r = con(m, p);
    expect(brochales(r).map((v) => v.puntos.map((q) => q[1]).sort())).toEqual([[2.5, 6], [2.5, 6]]);
    expect(r.panos!.find((x) => x.id === "B")!.huecos![0]!.map((q) => q[1]).sort()).toEqual([2.5, 2.5, 6, 6]);
    const e = calcularEscalera(r, r.escaleras![0]!);
    expect(e.ok && new Set(e.valor.cargas.map((c) => c.tipo === "viga" && c.viga))).toEqual(new Set(["VC"]));
    sano(r);
    // Al revés da a la fachada: se avisa
    const q = dibujar(m, [[3, 5.9], [3, 4], [5, 5]], { ojo: 0 });
    expect(q.hecho!.avisos!.join()).toMatch(/el último peldaño da al vacío/);
    // Y a 13 cm de la viga, donde no cabe un brochal
    const lejos = dibujar(m, [[3, 2.73], [3, 4], [5, 3]], { ojo: 0, ancho: 0.9 });
    expect(lejos.hecho!.avisos!.join()).toMatch(/queda a 13 cm de VC, donde no cabe un brochal/);
  });

  it("junto a un muro, a su eje", () => {
    const m = modelo("hormigon", { muros: [{ id: "M", puntos: [[3, 0], [3, 6]], desde: "P0", hasta: "P1", material: "HA-30", espesor: 0.2 }] as never });
    const r = con(m, dibujar(m, [[3.1, 5], [3.1, 4], [5, 4.5]], { ojo: 0, apoyo: "murete" }));
    expect(Math.min(...r.panos![0]!.huecos![0]!.map((q) => q[0]))).toBe(3);
    expect(brochales(r)).toHaveLength(3);
  });
});

describe("siguen a la escalera", () => {
  const m0 = modelo("madera", {}, 2);
  const r0 = con(m0, dibujar(m0, DENTRO, { ojo: 0 }));
  const cambiar = (m: ModeloFisico, e: Escalera) => {
    const { operacion, avisos } = conHuecos(m, { op: "cambiar", coleccion: "escaleras", id: e.id, objeto: e as never });
    const r = aplicar(proyecto(m), operacion);
    if (!r.ok) throw new Error(JSON.stringify(r.errores));
    return { m: r.proyecto.modelo, avisos };
  };
  it("en las dos plantas, y volver deja lo mismo", () => {
    expect(brochales(r0)).toHaveLength(8);
    const e = r0.escaleras![0]!;
    const { m, avisos } = cambiar(r0, { ...e, inicio: [e.inicio[0] + 1, e.inicio[1]] });
    expect(avisos).toEqual([]);
    expect(brochales(m).map((v) => v.puntos.map((q) => Math.round((q[0] - 1) * 1e6) / 1e6))).toEqual(brochales(r0).map((v) => v.puntos.map((q) => Math.round(q[0] * 1e6) / 1e6)));
    sano(m);
    expect(cambiar(m, e).m).toEqual(r0);
  });
  it("conservan la sección que se les haya puesto; y si pasa a tocar una viga, sobra un cabecero", () => {
    const con30 = { ...r0, vigas: r0.vigas!.map((v) => (v.id.startsWith("BR") ? { ...v, seccion: "VM" } : v)) };
    const e = r0.escaleras![0]!;
    const { m } = cambiar(con30, { ...e, inicio: [e.inicio[0], 5.9] });
    expect(brochales(m)).toHaveLength(6);
    expect(new Set(brochales(m).map((v) => v.seccion))).toEqual(new Set(["VM"]));
  });
  it("al moverla con el ratón y al copiarla, también", () => {
    const t = transformar(r0, ["ES1"], { tipo: "mover", de: [0, 0], a: [2, 0] });
    if (!t.ok) throw new Error(t.mensaje);
    const r = aplicar(proyecto(r0), t.operacion);
    if (!r.ok) throw new Error("no");
    expect(brochales(r.proyecto.modelo)).toHaveLength(8);
    expect(Math.min(...r.proyecto.modelo.panos![0]!.huecos![0]!.map((q) => q[0]))).toBeCloseTo(4.9, 9);
    const una = { ...m0, ...con(m0, dibujar(m0, [[1, 5], [1, 4], [3, 4.5]], { ojo: 0 })) };
    const k = transformar(una, ["ES1"], { tipo: "mover", de: [0, 0], a: [4, 0] }, { copiar: true });
    if (!k.ok) throw new Error(k.mensaje);
    const c = aplicar(proyecto(una), k.operacion);
    if (!c.ok) throw new Error(JSON.stringify(c.errores));
    expect(c.proyecto.modelo.panos!.map((p) => p.huecos!.length)).toEqual([2, 2]);
    expect(brochales(c.proyecto.modelo)).toHaveLength(16);
    sano(c.proyecto.modelo);
  });
});

describe("la herramienta Hueco", () => {
  const hueco = (m: ModeloFisico, a: Vec2, b: Vec2, t = {}) => {
    const c = { modelo: m, planta: "P1", indice: indiceEnganches(m, "P1"), plantillas: { pilar: {}, viga: {}, hueco: t } };
    const p = paso("hueco", ESTADO_INICIAL, { tipo: "punto", p: a, cursor: a }, c);
    return paso("hueco", p.estado, { tipo: "punto", p: b, cursor: b }, c);
  };
  it.each<Tipo>(["madera", "acero", "hormigon", "chapa"])("en %s pone los brochales, y llega hasta la viga del borde", (tipo) => {
    const m = modelo(tipo);
    const r = con(m, hueco(m, [3, 2], [5, 4]));
    expect(brochales(r)).toHaveLength(4);
    sano(r);
    const borde = con(m, hueco(m, [3, 4], [5, 6]));
    expect(brochales(borde)).toHaveLength(3);
    expect(Math.max(...borde.panos![0]!.huecos![0]!.map((q) => q[1]))).toBe(6);
    sano(borde);
  });
  it("sin ellos, el hueco dibujado, sin tocar el borde", () => {
    const m = modelo("madera");
    const r = con(m, hueco(m, [3, 2], [5, 4], { zunchos: false }));
    expect(brochales(r)).toEqual([]);
    expect(Math.abs(areaConSigno(r.panos![0]!.huecos![0]! as Vec2[]))).toBeCloseTo(4, 9);
    expect(hueco(m, [3, 4], [5, 6], { zunchos: false }).error).toMatch(/sin tocar su borde/);
  });
});

describe("lo que se avisa", () => {
  it("un forjado que atraviesa la escalera, sea del tipo que sea", () => {
    const m = modelo("madera");
    const r = con(m, dibujar(m, DENTRO, { ojo: 0, hueco: false }));
    expect(compilar(r).diagnosticos.find((d) => d.codigo === "escalera/sin-hueco")).toMatchObject({ severidad: "aviso", ids: ["ES1", "P1", "FP1"] });
  });
});
