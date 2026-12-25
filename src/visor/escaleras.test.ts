/**
 * Las escaleras entre plantas de distinta altura y con forjados a otra cota, sus cargas dibujadas y sus resultados
 * (`docs/fem3d/escaleras.md` §13).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { cargasEscaleras, textoCargaEscalera } from "../agente/render/cargasEscalera.ts";
import { vistaCargas } from "../agente/render/modelo.ts";
import { conjuntoCombinaciones } from "../agente/combinaciones.ts";
import { escaleras as consulta } from "../agente/escaleras.ts";
import { compilar } from "../compilador/compilar.ts";
import { sha256 } from "../compilador/huella.ts";
import { calcularEscalera, resolverEscaleras } from "../compilador/escaleras.ts";
import type { Escalera, ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { pisosEscalera, plantaEscalera, volumenesEscalera } from "../compilador/plantaEscalera.ts";
import { areaConSigno as area } from "../compilador/poligonos.ts";
import { conPeldanos } from "../editor/escaleras.ts";
import { aplicar } from "../editor/operaciones.ts";
import { ESTADO_INICIAL, paso, type EstadoHerramienta, type Paso } from "../editor/dibujo/herramientas.ts";
import { indiceEnganches } from "../editor/dibujo/enganches.ts";
import { proyectoNuevo } from "../editor/plantilla.ts";
import { contexto, DEF_TABLAS } from "../editor/tablas.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { cargas3D } from "./cargas3d.ts";
import { datosEscaleras } from "./escaleras.ts";
import { Sesion } from "./sesion.ts";

const WASM = readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm"));
beforeAll(async () => {
  await iniciarNucleo(WASM);
});

const rect = (x0: number, x1: number, y0: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/** Dos plantas, la baja de `h1` y la alta de `h2`. */
function modelo(h1: number, h2: number, losa: Record<string, object> = {}): ModeloFisico {
  const pl = ["P2", "P1"];
  return {
    plantas: [{ id: "P2", altura: null }, { id: "P1", altura: h2 }, { id: "P0", altura: h1 }],
    materiales: [{ id: "HA-30", tipo: "hormigon", fck: 30 }],
    secciones: [{ id: "p", material: "HA-30", forma: "rectangular", b: 0.3, h: 0.3 }, { id: "v", material: "HA-30", forma: "rectangular", b: 0.3, h: 0.4 }],
    pilares: ([[0, 0], [8, 0], [0, 6], [8, 6]] as Vec2[]).map(([x, y], i) => ({ id: `C${i + 1}`, x, y, desde: "P0", hasta: "P2", seccion: "p" })),
    vigas: pl.flatMap((p) => ([[[0, 0], [8, 0]], [[0, 6], [8, 6]], [[0, 0], [0, 6]], [[8, 0], [8, 6]]] as Vec2[][]).map((puntos, i) => ({ id: `V${p}${i}`, planta: p, puntos, seccion: "v" }))),
    losas: pl.map((p) => ({ id: `L${p}`, planta: p, material: "HA-30", espesor: 0.2, contorno: rect(0, 8, 0, 6), ...losa[p] })),
    casos: [{ id: "PP", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
  } as ModeloFisico;
}
function dibujar(m: ModeloFisico, escalera: object, puntos: Vec2[]): { m: ModeloFisico; e: Escalera; avisos: readonly string[] } {
  let e: EstadoHerramienta = ESTADO_INICIAL;
  let p: Paso = { estado: e };
  for (const q of puntos) e = (p = paso("escalera", e, { tipo: "punto", p: q, cursor: q }, { modelo: m, planta: "P2", indice: indiceEnganches(m, "P2"), plantillas: { pilar: {}, viga: {}, escalera } })).estado;
  if (!p.hecho) throw new Error(p.error ?? "nada");
  const r = aplicar({ ...proyectoNuevo("x"), modelo: m }, p.hecho.operacion);
  if (!r.ok) throw new Error(JSON.stringify(r));
  return { m: r.proyecto.modelo, e: r.proyecto.modelo.escaleras![0]!, avisos: p.hecho.avisos ?? [] };
}
const clics: Vec2[] = [[1.5, 1.5], [3, 1.52], [2, 3]];

describe("plantas de distinta altura", () => {
  it("de ida y vuelta: cada planta con sus peldaños, y el mismo hueco y el mismo murete", () => {
    const { m, e, avisos } = dibujar(modelo(4, 3), {}, clics);
    expect(avisos).toEqual([]);
    expect(e.tabicas).toEqual([12, 12]);
    expect(e.pisos).toEqual([{ planta: "P2", tabicas: [9, 9] }]);
    const ps = pisosEscalera(m, e);
    expect(ps.map((x) => (x.z1 - x.z0) / x.e.tabicas.reduce((a, b) => a + b))).toEqual([4 / 24, 3 / 18]);
    // Lo que ocupa no cambia: el rellano de la baja en altura es más largo
    const [a, b] = ps.map((x) => plantaEscalera(x.e));
    expect(b!.meseta).toBeCloseTo(a!.meseta + 3 * 0.28, 12);
    a!.huella.forEach((p, i) => p.forEach((x, k) => expect(b!.huella[i]![k]).toBeCloseTo(x, 9)));
    expect(m.losas!.map((l) => l.huecos?.length)).toEqual([1, 1]);
    const r = calcularEscalera(m, e);
    if (!r.ok) throw new Error(JSON.stringify(r.problemas));
    expect(r.valor.murete).toHaveLength(2);
    expect(r.valor.murete[0]!.porRellano).toHaveLength(2);
    expect(compilar(m).valido).toBe(true);
    // Los peldaños de arriba acaban en su forjado
    const tramos = volumenesEscalera(m, e).filter((v) => v.que === "tramo");
    expect(Math.max(...tramos.flatMap((v) => v.perfil.map((q) => q[1])))).toBeCloseTo(7 - 3 / 18, 9);
  });

  it("lo que pasa al edificio es lo que lleva, planta a planta", () => {
    const { m, e } = dibujar(modelo(4, 3), {}, clics);
    const r = calcularEscalera(m, e);
    if (!r.ok) throw new Error("no");
    r.valor.pisos.forEach((p) => {
      const g = plantaEscalera(p.escalera);
      const qA = g.tramos.reduce((s, t) => s + Math.abs(area(t)), 0) * p.porM2.tramo[2]! + Math.abs(area(g.rellanos[0]!)) * p.porM2.rellano[2]!;
      expect(p.total[2]).toBeCloseTo(qA, 9);
      const R = p.franjas.reduce((s, f) => s + f.reacciones[2]!.reduce((a, b) => a + b, 0) * f.ancho, 0);
      expect(R).toBeCloseTo(qA, 9);
    });
  });

  it("en L y con el rellano en el quiebro, el primer tramo es igual en todas; con otro, el murete no cae sobre el de abajo", () => {
    const { m, e, avisos } = dibujar(modelo(4, 3), { forma: "L" }, [[1.5, 1.5], [3, 1.52], [2, 3]]);
    expect([avisos, e.tabicas[0], e.pisos?.[0]!.tabicas[0]]).toEqual([[], 12, 12]);
    const mal = calcularEscalera(m, { ...e, pisos: [{ planta: "P2", tabicas: [9, 9] }] });
    expect(mal.ok ? [] : mal.problemas.map((p) => p.codigo)).toContain("escalera/murete-desalineado");
  });

  it("con las tabicas escritas, son las de la planta más alta; iguales, sin nada de más", () => {
    expect(dibujar(modelo(4, 3), { tabicas: [13, 13] }, clics).e).toMatchObject({ tabicas: [13, 13], pisos: [{ planta: "P2", tabicas: [10, 10] }] });
    expect(dibujar(modelo(3, 3), {}, clics).e.pisos).toBeUndefined();
  });

  it("la tabla las escribe y las lee, y las que no valen se dicen", () => {
    const { m, e } = dibujar(modelo(4, 3), {}, clics);
    const ctx = contexto(m);
    const f = DEF_TABLAS.escaleras.fila(e as never, ctx);
    expect(f.pisos).toBe("P2: 9 + 9");
    const r = DEF_TABLAS.escaleras.objeto(f, ctx);
    expect("objeto" in r && r.objeto).toEqual(e);
    for (const pisos of [[{ planta: "P0", tabicas: [9, 9] }], [{ planta: "P2", tabicas: [9] }], [{ planta: "P2", tabicas: [9, 9] }, { planta: "P2", tabicas: [8, 8] }]]) expect(calcularEscalera(m, { ...e, pisos }).ok).toBe(false);
    // Borrar la planta quita sus peldaños; repartir de nuevo los devuelve
    const { pisos: _, ...sin } = e;
    expect(conPeldanos(m, sin as Escalera)).toEqual(e);
  });
});

describe("forjados a otra cota", () => {
  it("con desnivel, sube hasta la cara de arriba del forjado", () => {
    const m = modelo(3, 3, { LP1: {} });
    const bajado = { ...m, losas: m.losas!.map((l) => (l.id === "LP1" ? { ...l, desnivel: -0.3 } : l)) };
    const { e } = dibujar(bajado, {}, clics);
    const ps = pisosEscalera(bajado, e);
    expect(ps.map((p) => [p.z0, p.z1])).toEqual([[0, 2.7], [2.7, 6]]);
    expect(e.pisos).toBeDefined();
  });

  const inclinada = (plano: object[]) => {
    const m = modelo(3, 3);
    return { ...m, losas: m.losas!.map((l) => (l.id === "LP2" ? { ...l, plano } : l)) } as ModeloFisico;
  };
  it("a lo largo de una horizontal del faldón, llega a la cota que tiene ahí y lo avisa", () => {
    // Sube según X: el borde de llegada, según Y, queda a nivel
    const m = inclinada([{ x: 0, y: 0 }, { x: 8, y: 0, dz: 1.6 }]);
    const { m: r, e, avisos } = dibujar(m, {}, clics);
    expect(pisosEscalera(r, e)[1]!.z1).toBeCloseTo(6 + 1.5 * 0.2, 9);
    expect(avisos.join(" ")).toMatch(/forjado inclinado, en P2: a la cota \+6,30 m/);
    const c = compilar(r);
    expect(c.valido ? [] : c.diagnosticos.filter((d) => d.severidad === "error")).toEqual([]);
  });
  it("a través de la pendiente no puede apoyar: es un error que dice las dos cotas y dónde se cambia", () => {
    const { m, avisos } = dibujar(inclinada([{ x: 0, y: 0 }, { x: 0, y: 6, dz: 1.8 }]), {}, clics);
    expect(avisos.join(" ")).toMatch(/no queda a nivel: va de \+6,\d\d a \+\d,\d\d m.*Si la escalera acaba en P1, cámbielo en «Hasta»/);
    const c = compilar(m);
    expect(c.valido ? [] : c.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.codigo)).toContain("escalera/forjado-inclinado");
  });
});

describe("las cargas, a la vista", () => {
  it("cada tramo y cada rellano, en su sitio y en su caso, en planta y en 3D", () => {
    const { m, e } = dibujar(modelo(4, 3), { izquierdo: { tipo: "barandilla", peso: 0.5 } }, clics);
    const c = resolverEscaleras(m).calculadas[0]!;
    ["PP", "CM", "Q"].forEach((caso, i) => {
      const xs = cargasEscaleras(m, caso);
      expect(xs.map((x) => [x.desde, x.planta])).toEqual([["P0", "P1"], [null, "P2"]]);
      xs.forEach((x, k) => expect(x.trozos.reduce((s, t) => s + t.q * Math.abs(area(t.contorno)), 0)).toBeCloseTo(c.pisos[k]!.total[i]!, 9));
    });
    expect(textoCargaEscalera(cargasEscaleras(m, "Q")[0]!.trozos)).toBe("↓ 3 kN/m²");
    const datos = { nombre: "x", huella: "0".repeat(64) } as never;
    for (const p of ["P2", "P1", "P0"]) {
      const v = vistaCargas(m, p, "Q", datos);
      expect(v.primitivas.filter((x) => x.tipo === "poligono" && x.estilo === "carga-superficie" && x.objeto === e.id)).toHaveLength(3);
      expect(v.primitivas.some((x) => x.tipo === "texto" && x.texto === "↓ 3 kN/m²" && x.objeto === e.id)).toBe(true);
    }
    const d = cargas3D(m, [0, 0, 0], "Q");
    expect(d.objetos).toMatchObject([{ id: "ES1", tipoPieza: "escalera", plantas: ["P1", "P2"], texto: "ES1: ↓ 3 kN/m²" }]);
    expect(d.triangulos.length).toBeGreaterThan(0);
  });
});

describe("Resultados · Escaleras", () => {
  it("los extremos y las reacciones de la consulta, y la flecha de una losa biapoyada", async () => {
    const { m } = dibujar(modelo(4, 3), {}, clics);
    const a = Sesion.abrir(JSON.stringify({ ...proyectoNuevo("x"), modelo: m }), sha256(new Uint8Array(WASM)));
    if (!a.valido) throw new Error(JSON.stringify(a));
    const s = a.sesion;
    const calc = await s.calcular();
    expect(calc.ok).toBe(true);
    const r = datosEscaleras(s, { tipo: "defecto" });
    if (!r.valido) throw new Error(JSON.stringify(r));
    const x = r.valor.escaleras[0]!;
    const conj = conjuntoCombinaciones(s.q!, { tipo: "situaciones", situaciones: ["ELU-PT"] } as never);
    if (!conj.valido) throw new Error("no");
    const c = consulta(s.q!, conj.valor);
    if (!c.valido) throw new Error("no");
    x.pisos.forEach((p, i) =>
      p.tramos.forEach((t, j) => {
        const f = c.valor[0]!.pisos[i]!.franjas[j]!;
        expect(t.Mpos.v).toBeCloseTo(f.Mpos.v, 9);
        // La envolvente dibujada llega al extremo
        expect(Math.max(...t.M.map((q) => q.max))).toBeCloseTo(f.Mpos.v, 1);
        expect(t.M.map((q) => q.x)).toEqual([...t.M.map((q) => q.x)].sort((u, v) => u - v));
        expect(t.flecha!.mm).toBeGreaterThan(0.3);
        expect(t.flecha!.luz / (t.flecha!.mm / 1000)).toBeGreaterThan(250);
      }),
    );
  });
});
