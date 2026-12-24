/**
 * El plano de un forjado dado por su lado bajo (`pendiente.ts`) y la herramienta «Inclinar»
 * (`dibujo/inclinar.ts`; `docs/fem3d/losas-inclinadas.md` §20): lo escrito es la fila de la tabla, se vuelve
 * a leer con las mismas alturas y compila con las cotas pedidas; dos aguas de distinto fondo, una rampa y
 * lo que no se puede.
 */
import { describe, expect, it } from "vitest";
import type { Proyecto } from "../agente/proyecto.ts";
import type { Losa, ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { inclinacionFisico } from "../compilador/inclinacion.ts";
import { compilar } from "../compilador/compilar.ts";
import { leerPlano } from "./celdas.ts";
import { indiceEnganches } from "./dibujo/enganches.ts";
import { ayuda, borrador, ESTADO_INICIAL, paso, type ContextoHerramienta } from "./dibujo/herramientas.ts";
import type { PlantillaInclinar } from "./dibujo/inclinar.ts";
import { aplicar } from "./operaciones.ts";
import { forjadoEn3D, inclinar, lado, ladoCercano, leerPlanoForjado, vecinosQueNoCasan, type PlanoLeido } from "./pendiente.ts";
import { proyectoNuevo } from "./plantilla.ts";

const p0 = proyectoNuevo("pendiente");
/** Dos plantas (N1 a 3 m sobre Cim) con dos losas que comparten x = 6: de 6 y de 5 m de fondo. */
const LOSAS: Losa[] = [
  { id: "A", planta: "N1", espesor: 0.25, material: "HA-30", contorno: [[0, 0], [6, 0], [6, 8], [0, 8]] },
  { id: "B", planta: "N1", espesor: 0.25, material: "HA-30", contorno: [[6, 0], [11, 0], [11, 8], [6, 8]] },
];
const modelo: ModeloFisico = {
  ...p0.modelo,
  secciones: [{ id: "P30", material: "HA-30", forma: "rectangular", b: 0.3, h: 0.3 }],
  pilares: ([[0, 0], [6, 0], [11, 0], [0, 8], [6, 8], [11, 8]] as Vec2[]).map(([x, y], i) => ({ id: `P${i + 1}`, x, y, desde: "Cim", hasta: "N1", seccion: "P30" })),
  losas: LOSAS,
};
const proyecto: Proyecto = { ...p0, modelo };
const cotaN1 = inclinacionFisico(modelo).cotaLosa("A", 0, 0)!;

const clic = (p: Proyecto, q: Vec2, t: PlantillaInclinar, pieza?: string) => {
  const ctx: ContextoHerramienta = { modelo: p.modelo, planta: "N1", indice: indiceEnganches(p.modelo, "N1"), plantillas: { pilar: {}, viga: {}, inclinar: t } };
  const r = paso("inclinar", ESTADO_INICIAL, { tipo: "punto", p: q, cursor: q, radio: 0.2, ...(pieza ? { pieza } : {}) }, ctx);
  if (!r.hecho) return { p, error: r.error, etiqueta: undefined };
  const a = aplicar(p, r.hecho.operacion);
  if (!a.ok) throw new Error(a.errores.map((e) => e.mensaje).join(" "));
  return { p: a.proyecto, error: undefined, etiqueta: r.hecho.etiqueta };
};
const losa = (p: Proyecto, id: string) => p.modelo.losas!.find((l) => l.id === id)!;
const errores = (m: ModeloFisico) => {
  const r = compilar(m);
  return r.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.codigo);
};

describe("el plano por su lado bajo", () => {
  it("ida y vuelta: cada lado de un contorno girado, con sus dos alturas", () => {
    const g = 0.4;
    const contorno = LOSAS[0]!.contorno.map(([x, y]): Vec2 => [x * Math.cos(g) - y * Math.sin(g), x * Math.sin(g) + y * Math.cos(g)]);
    for (const c of [LOSAS[0]!.contorno, contorno])
      for (let i = 0; i < 4; i++) {
        const [a, b] = lado(c, i);
        const r = inclinar(modelo, { planta: "N1", contorno: c, direccion: 0, viguetas: false }, a, b, { dz: -0.1 }, { dz: 1.7 });
        if (!r.ok) throw new Error(r.mensaje);
        const p = leerPlanoForjado(modelo, { planta: "N1", contorno: c, plano: leerPlano(r.cambios.plano!) as unknown as Losa["plano"] }) as PlanoLeido;
        expect(p.bajos).toEqual([i]);
        expect(p.bajo.dz).toBeCloseTo(-0.1, 8);
        expect(p.alto.dz).toBeCloseTo(1.7, 8);
        expect(p.largo).toBeCloseTo(i % 2 ? 6 : 8, 8);
        expect(p.pendiente).toBeCloseTo(1.8 / (i % 2 ? 6 : 8), 8);
      }
  });

  it("lo que no se puede se dice: el alto por debajo, a ras, más de 45° y unas viguetas en otra dirección", () => {
    const f = { planta: "N1", contorno: LOSAS[0]!.contorno, direccion: 0, viguetas: false };
    const [a, b] = lado(f.contorno, 0);
    const mensaje = (x: ReturnType<typeof inclinar>) => (x.ok ? "" : x.mensaje);
    expect(mensaje(inclinar(modelo, f, a, b, { dz: 1 }, { dz: 0 }))).toMatch(/por debajo/);
    expect(mensaje(inclinar(modelo, f, a, b, { dz: 1 }, { dz: 1 }))).toMatch(/horizontal/);
    expect(mensaje(inclinar(modelo, f, a, b, { dz: 0 }, { dz: 8.5 }))).toMatch(/muro/);
    expect(mensaje(inclinar(modelo, { ...f, direccion: 30, viguetas: true }, a, b, { dz: 0 }, { dz: 1 }))).toMatch(/viguetas/);
    // Una losa toma la dirección del lado bajo
    expect(inclinar(modelo, { ...f, direccion: 30 }, a, b, { dz: 0 }, { dz: 1 })).toMatchObject({ ok: true, cambios: { direccion: "0", desnivel: "" } });
  });

  it("un plano por tres puntos sin lado horizontal abajo se lee sin lado bajo, con sus alturas", () => {
    const p = leerPlanoForjado(modelo, { planta: "N1", contorno: LOSAS[0]!.contorno, plano: [{ x: 0, y: 0 }, { x: 6, y: 0, dz: 0.6 }, { x: 0, y: 8, dz: 0.4 }] }) as PlanoLeido;
    expect(p.bajos).toEqual([]);
    expect(p.bajo.dz).toBeCloseTo(0, 9);
    expect(p.alto.dz).toBeCloseTo(1, 9);
  });
});

describe("la herramienta «Inclinar»", () => {
  it("un clic junto al lado bajo escribe el plano; otro clic lo cambia de lado con su altura, y «Horizontal» lo quita", () => {
    const a = clic(proyecto, [0.5, 4], { pendiente: 30 });
    expect(a.etiqueta).toBe("A inclinado al 30 %");
    expect(losa(a.p, "A").plano).toEqual([{ x: 0, y: 8 }, { x: 6, y: 8, dz: 1.8 }]);
    const b = clic(a.p, [3, 0.4], { pendiente: 25, bajo: 0.5 });
    expect(losa(b.p, "A").plano).toEqual([{ x: 0, y: 0, dz: 0.5 }, { x: 0, y: 8, dz: 2.5 }]);
    // Sin altura del lado bajo, la que tenía
    expect(losa(clic(b.p, [0.4, 4], { pendiente: 10 }).p, "A").plano![0]).toMatchObject({ dz: 0.5 });
    const c = clic(b.p, [3, 4], { modo: "horizontal" });
    expect(losa(c.p, "A")).toEqual(LOSAS[0]);
    expect(clic(c.p, [3, 4], { modo: "horizontal" }).error).toMatch(/ya es horizontal/);
  });

  it("el desnivel del forjado pasa a ser la altura de su lado bajo", () => {
    const p: Proyecto = { ...proyecto, modelo: { ...modelo, losas: [{ ...LOSAS[0]!, desnivel: -0.2 }] } };
    const l = losa(clic(p, [0.5, 4], { pendiente: 30 }).p, "A");
    expect(l.desnivel).toBeUndefined();
    expect(l.plano!.map((q) => q.dz)).toEqual([-0.2, 1.6]);
  });

  it("dos aguas de distinto fondo: con «Altura» llegan a la misma cumbrera y compila; al mismo %, no casan y se ofrece igualar", () => {
    const t: PlantillaInclinar = { modo: "altura", altura: 1.8, bajo: 0 };
    const p = clic(clic(proyecto, [0.5, 4], t).p, [10.5, 4], t).p;
    expect(errores(p.modelo)).toEqual([]);
    const inc = inclinacionFisico(p.modelo);
    expect(inc.cotaLosa("A", 6, 3)! - cotaN1).toBeCloseTo(1.8, 9);
    expect(inc.cotaLosa("B", 6, 3)! - cotaN1).toBeCloseTo(1.8, 9);
    const mal = clic(clic(proyecto, [0.5, 4], {}).p, [10.5, 4], {}).p;
    expect(errores(mal.modelo)).toContain("losa/planos-no-casan");
    const z = inclinacionFisico(mal.modelo).cotaLosa("B", 6, 0)!;
    expect(vecinosQueNoCasan(mal.modelo, "B", "N1", [[6, 0], [6, 8]], z)).toEqual([{ id: "A", z: Math.round((cotaN1 + 1.8) * 1e9) / 1e9 }]);
    expect(vecinosQueNoCasan(p.modelo, "B", "N1", [[6, 0], [6, 8]], cotaN1 + 1.8)).toEqual([]);
  });

  it("una rampa baja de su planta a la de debajo", () => {
    const l = losa(clic(proyecto, [3, 0.3], { modo: "rampa" }).p, "A");
    expect(l.plano).toEqual([{ x: 0, y: 0, planta: "Cim" }, { x: 0, y: 8 }]);
    const p = leerPlanoForjado(modelo, l) as PlanoLeido;
    expect(p.entrePlantas).toBe(true);
    expect(p.pendiente).toBeCloseTo(3 / 8, 8);
  });

  it("fuera de los forjados se dice, el borrador marca el lado y la ayuda dice qué hará", () => {
    expect(clic(proyecto, [30, 30], {}).error).toMatch(/dentro de un forjado/);
    const ctx: ContextoHerramienta = { modelo, planta: "N1", indice: indiceEnganches(modelo, "N1"), plantillas: { pilar: {}, viga: {} } };
    const r = borrador("inclinar", ESTADO_INICIAL, null, ctx, [0.5, 4]);
    // El contorno y la banda del lado bajo
    expect(r.anillos).toHaveLength(2);
    expect(r.lineas[0]).toEqual([[0, 8], [0, 0]]);
    expect(ayuda("inclinar", ESTADO_INICIAL, ctx.plantillas)).toMatch(/al 30 %/);
  });

  it("en el 3D, el punto de una cara da su forjado, también inclinado y sobre la viga de su borde", () => {
    const p = clic(proyecto, [0.5, 4], { pendiente: 50 }).p;
    expect(forjadoEn3D(p.modelo, [3, 4, cotaN1 + 1.5])).toBe("A");
    expect(forjadoEn3D(p.modelo, [3, 4, cotaN1])).toBeNull();
    expect(forjadoEn3D(p.modelo, [11.15, 4, cotaN1 - 0.3])).toBe("B");
    expect(losa(clic(proyecto, [10.5, 4], {}, "B").p, "B").plano).toEqual([{ x: 11, y: 0 }, { x: 6, y: 0, dz: 1.5 }]);
    expect(ladoCercano(LOSAS[1]!.contorno, [10.5, 4])).toBe(1);
  });
});
