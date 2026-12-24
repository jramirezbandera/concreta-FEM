/** Fase UN4: el forjado de chapa colaborante, del modelo a su armado (`docs/fem3d/unidireccionales.md` §6). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { consultasDe } from "../../validacion/ae/congelar.ts";
import { compilar } from "../compilador/compilar.ts";
import type { ChapaColaborante, FichaChapa, ModeloFisico, PanoUnidireccional, Vec2 } from "../compilador/fisico.ts";
import { desglosePano } from "../compilador/pesoForjado.ts";
import { materialDePano, seccionDePano } from "../compilador/vigueta.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { AVISO_FABRICANTE, fichaDeChapa } from "../secciones/chapas.ts";
import type { ArmadoChapa } from "./armado.ts";
import { armadoPropuestoChapas, comprobarViguetas } from "./viguetas.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

/** Un forjado de 6 m de ancho sobre muros perpendiculares a la chapa, con una viga en cada borde libre. `giro`, a 0° en vez de a 90°. */
function modelo(vanos: number[], chapa: Partial<ChapaColaborante>, o: { q?: number; continuas?: boolean; giro?: boolean } = {}): ModeloFisico {
  const ys = vanos.reduce<number[]>((a, l) => [...a, a.at(-1)! + l], [0]);
  const fin = ys.at(-1)!;
  const P = (x: number, y: number): Vec2 => (o.giro ? [y, 6 - x] : [x, y]);
  return {
    plantas: [{ id: "N1", altura: null }, { id: "N0", altura: 3 }],
    materiales: [{ id: "HA", tipo: "hormigon", fck: 25 }],
    secciones: [{ id: "Z", material: "HA", forma: "rectangular", b: 0.3, h: 0.3 }],
    muros: ys.map((y, i) => ({ id: `M${i + 1}`, desde: "N0", hasta: "N1", puntos: [P(0, y), P(6, y)], espesor: 0.2, material: "HA" })),
    vigas: [0, 6].map((x, i) => ({ id: `Z${i + 1}`, planta: "N1", puntos: ys.map((y) => P(x, y)), seccion: "Z" })),
    panos: [
      {
        id: "F1",
        planta: "N1",
        contorno: [P(0, 0), P(6, 0), P(6, fin), P(0, fin)],
        direccion: o.giro ? 0 : 90,
        intereje: 1,
        chapa: { perfil: "MT-60", espesor: 0.75, canto: 0.12, material: "HA", ...chapa },
        ...(o.continuas ? { continuas: true } : {}),
      } as PanoUnidireccional,
    ],
    casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
    cargas: (["CM", "Q"] as const).map((caso) => ({ tipo: "superficie" as const, id: `q-${caso}`, caso, planta: "N1", pano: "F1", q: [0, 0, -(o.q ?? 2)] as [number, number, number] })),
  } as ModeloFisico;
}

const ver = (m: ModeloFisico, o: Parameters<typeof comprobarViguetas>[1] = {}) => {
  const r = comprobarViguetas(consultasDe(m), { filas: true, ...o });
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
  return { todo: r.valor, p: r.valor.panos[0]! };
};
const fila = (p: ReturnType<typeof ver>["p"], id: string) => p.filas!.find((f) => f.id === id)!;

describe("el modelo", () => {
  it("pesa el hormigón de los nervios y la chapa", () => {
    const f = modelo([3], {});
    const p = f.panos![0]!;
    const d = desglosePano(p, seccionDePano(f, p), materialDePano(f, p))!;
    const x = fichaDeChapa(p.chapa!)!;
    expect(d.pp).toBeCloseTo(25 * (0.12 - x.hueco / 1000) + (x.peso * 9.80665) / 1000, 9);
    expect(d.chapa).toBeCloseTo((x.peso * 9.80665) / 1000, 9);
  });
  it("va vano a vano salvo que se diga: sin negativos en el apoyo de en medio", () => {
    expect(ver(modelo([3, 3], {}), { proponer: true }).p.filas!.some((f) => f.id === "negativos/bending" && (f.aprovechamiento ?? 0) > 0.01)).toBe(false);
    expect(fila(ver(modelo([3, 3], {}, { continuas: true }), { proponer: true }).p, "negativos/bending").aprovechamiento).toBeGreaterThan(0.1);
  });
  it.each<[string, Partial<ChapaColaborante>, RegExp]>([
    ["un perfil que no está", { perfil: "XX-1" }, /XX-1/],
    ["un espesor que no se hace", { espesor: 0.9 }, /0,9/],
    ["poco hormigón sobre la chapa", { canto: 0.09 }, /canto|40 mm/],
    ["un material que no es", { material: "NO" }, /NO/],
    ["una ficha sin inercia", { perfil: "Otra", ficha: { ...fichaDeChapa({ perfil: "MT-60", espesor: 0.75 })!, inercia: 0 } }, /inercia/],
    ["una ficha con m y sin k", { perfil: "Otra", ficha: (({ k: _k, ...x }) => x)(fichaDeChapa({ perfil: "MT-60", espesor: 0.75 })!) as FichaChapa }, /\bk\b/],
  ])("no compila con %s", (_n, c, dice) => {
    const r = compilar(modelo([3], c));
    expect(r.valido).toBe(false);
    if (!r.valido) expect(r.diagnosticos.map((d) => d.mensaje).join(" ")).toMatch(dice);
  });
});

describe("la comprobación", () => {
  it("de un vano, con las cuentas de la viga apoyada", () => {
    const { p } = ver(modelo([2.5], {}), { proponer: true });
    const pp = 25 * (0.12 - fichaDeChapa({ perfil: "MT-60", espesor: 0.75 })!.hueco / 1000) + (fichaDeChapa({ perfil: "MT-60", espesor: 0.75 })!.peso * 9.80665) / 1000;
    const x = fichaDeChapa({ perfil: "MT-60", espesor: 0.75 })!;
    // Al hormigonar: (1,35·pp + 1,5·1,5)·L²/8 frente a W·fyp/1,1, con la luz entre ejes o entre caras
    const u = (L: number) => ((1.35 * pp + 1.5 * 1.5) * L * L) / 8 / ((x.modulo * x.fyp) / 1.1 / 1e3);
    expect(fila(p, "obra/flexion").aprovechamiento!).toBeLessThanOrEqual(u(2.5) * 1.001);
    expect(fila(p, "obra/flexion").aprovechamiento!).toBeGreaterThanOrEqual(u(2.3) * 0.999);
    // En servicio, todo sobre la losa mixta: el momento del centro, el de la viga
    const Med = ((1.35 * (pp + 2) + 1.5 * 2) * 2.5 * 2.5) / 8;
    const dp = 120 - x.centro;
    const Np = (x.area * x.fyp) / 1.1;
    const z = dp - Np / (0.85 * (25 / 1.5) * 1000) / 2;
    expect(fila(p, "flexion").aprovechamiento!).toBeCloseTo(Med / ((Np * z) / 1e6), 1);
    expect(p.cumple).toBe(true);
  });
  it("sin m y k, el rasante queda sin comprobar y no cumple", () => {
    const { m: _m, k: _k, ...ficha } = fichaDeChapa({ perfil: "MT-60", espesor: 0.75 })!;
    const { p } = ver(modelo([2.5], { perfil: "Otra", ficha }), { proponer: true });
    expect(p.cumple).toBe(false);
    expect(p.pendientes.map((x) => x.motivo).join(" ")).toMatch(/m y k/);
  });
  it("una ficha propia con los datos del catálogo da lo mismo que el catálogo", () => {
    const [a, b] = [ver(modelo([2.5], {}), { proponer: true }).p, ver(modelo([2.5], { perfil: "Otra", ficha: fichaDeChapa({ perfil: "MT-60", espesor: 0.75 })! }), { proponer: true }).p];
    expect(b.filas!.map((f) => [f.id, f.aprovechamiento])).toEqual(a.filas!.map((f) => [f.id, f.aprovechamiento]));
  });
  it("avisa siempre de que manda la ficha del fabricante, en la comprobación y en las hipótesis del cálculo", () => {
    const m = modelo([2.5], {});
    const r = comprobarViguetas(consultasDe(m), { proponer: true });
    expect(r.diagnosticos).toMatchObject([{ codigo: "comprobacion/ficha-del-fabricante", severidad: "aviso", ids: ["F1"] }]);
    const c = compilar(m);
    expect(c.valido && c.hipotesis.some((h) => h.includes(AVISO_FABRICANTE))).toBe(true);
  });
  it("girada 90°, lo mismo", () => {
    const [a, b] = [ver(modelo([2.5], {}), { proponer: true }).p, ver(modelo([2.5], {}, { giro: true }), { proponer: true }).p];
    expect(b.texto).toBe(a.texto);
    for (const f of a.filas!) expect(fila(b, f.id).aprovechamiento ?? 0).toBeCloseTo(f.aprovechamiento ?? 0, 4);
  });
});

describe("la propuesta", () => {
  const propuesto = (m: ModeloFisico, o: Parameters<typeof comprobarViguetas>[1] = {}) => {
    const { todo, p } = ver(m, { proponer: true, ...o });
    return { p, a: armadoPropuestoChapas(todo, undefined).F1 as ArmadoChapa | undefined };
  };
  it("cumple comprobada aparte, y con un puntal menos no", () => {
    const m = modelo([3, 3], {}, { continuas: true });
    const { p, a } = propuesto(m);
    expect(p.cumple).toBe(true);
    expect(a!.puntales).toBe(1);
    expect(a!.negativos).toBeDefined();
    const solo = ver(m, { chapas: { F1: a! } }).p;
    expect(solo.cumple).toBe(true);
    expect(solo.filas!.map((f) => [f.id, f.aprovechamiento])).toEqual(p.filas!.map((f) => [f.id, f.aprovechamiento]));
    expect(ver(m, { chapas: { F1: { ...a!, puntales: 0 } } }).p.cumple).toBe(false);
    const { negativos: _n, ...sin } = a!;
    expect(ver(m, { chapas: { F1: sin } }).p.cumple).toBe(false);
  });
  it("si no llega la chapa, dice con qué espesor llegaría, y es verdad", () => {
    const { p } = propuesto(modelo([3], {}));
    expect(p.cumple).toBe(false);
    const dice = JSON.stringify(p);
    const esp = /Con la MT-60 de ([\d,]+) mm cumpliría/.exec(dice)?.[1];
    expect(esp).toBeDefined();
    const e = Number(esp!.replace(",", "."));
    expect(propuesto(modelo([3], { espesor: e })).p.cumple).toBe(true);
  });
  it("lo que ha fijado el usuario se queda", () => {
    const mia: ArmadoChapa = { puntales: 2, malla: { diametro: 8, separacion: 150 }, fijas: ["puntales", "malla"] };
    const { a } = propuesto(modelo([2.5], {}), { chapas: { F1: mia } });
    expect(a).toMatchObject({ puntales: 2, malla: { diametro: 8, separacion: 150 } });
  });
});
