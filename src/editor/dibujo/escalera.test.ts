/**
 * ES3 (`docs/fem3d/escaleras.md` §12): la herramienta «Escalera» y su tabla. Lo dibujado compila, abre su hueco con
 * zunchos y es, byte a byte, lo de su fila.
 */
import { describe, expect, it } from "vitest";
import type { Proyecto } from "../../agente/proyecto.ts";
import { compilar } from "../../compilador/compilar.ts";
import { calcularEscalera } from "../../compilador/escaleras.ts";
import type { Escalera, ModeloFisico, Vec2 } from "../../compilador/fisico.ts";
import { lineasRellano, plantaEscalera, volumenesEscalera } from "../../compilador/plantaEscalera.ts";
import { areaConSigno as area } from "../../compilador/poligonos.ts";
import { repartirTabicas, type PlantillaEscalera } from "../escaleras.ts";
import { aplicar } from "../operaciones.ts";
import { proyectoNuevo } from "../plantilla.ts";
import { serializar } from "../serializar.ts";
import { contexto, DEF_TABLAS, filaConValor } from "../tablas.ts";
import { indiceEnganches } from "./enganches.ts";
import { ESTADO_INICIAL, borrador, paso, type ContextoHerramienta, type EstadoHerramienta, type Paso } from "./herramientas.ts";

const rect = (x0: number, x1: number, y0: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
function modelo(mas: Partial<ModeloFisico> = {}): ModeloFisico {
  const pl = ["P2", "P1"];
  return {
    plantas: [{ id: "P2", altura: null }, { id: "P1", altura: 3 }, { id: "P0", altura: 3 }],
    materiales: [{ id: "HA-30", tipo: "hormigon", fck: 30 }],
    secciones: [{ id: "p", material: "HA-30", forma: "rectangular", b: 0.3, h: 0.3 }, { id: "v", material: "HA-30", forma: "rectangular", b: 0.3, h: 0.4 }],
    pilares: ([[0, 0], [7, 0], [0, 6], [7, 6]] as Vec2[]).map(([x, y], i) => ({ id: `C${i + 1}`, x, y, desde: "P0", hasta: "P2", seccion: "p" })),
    vigas: pl.flatMap((p) => ([[[0, 0], [7, 0]], [[0, 6], [7, 6]], [[0, 0], [0, 6]], [[7, 0], [7, 6]]] as Vec2[][]).map((puntos, i) => ({ id: `V${p}${i}`, planta: p, puntos, seccion: "v" }))),
    losas: pl.map((p) => ({ id: `L${p}`, planta: p, material: "HA-30", espesor: 0.2, contorno: rect(0, 7, 0, 6) })),
    casos: [{ id: "PP", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
    ...mas,
  } as ModeloFisico;
}
const ctx = (m: ModeloFisico, escalera: PlantillaEscalera, planta = "P2"): ContextoHerramienta => ({ modelo: m, planta, indice: indiceEnganches(m, planta), plantillas: { pilar: {}, viga: {}, escalera } });
function dibujar(m: ModeloFisico, t: PlantillaEscalera, puntos: Vec2[], planta = "P2"): Paso {
  const c = ctx(m, t, planta);
  let e: EstadoHerramienta = ESTADO_INICIAL;
  let p: Paso = { estado: e };
  for (const q of puntos) {
    p = paso("escalera", e, { tipo: "punto", p: q, cursor: q }, c);
    e = p.estado;
  }
  return p;
}
const proyecto = (m: ModeloFisico): Proyecto => ({ ...proyectoNuevo("escalera"), modelo: m });
function hecho(m: ModeloFisico, p: Paso): Proyecto {
  if (!p.hecho) throw new Error(p.error ?? "nada");
  const r = aplicar(proyecto(m), p.hecho.operacion);
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.proyecto;
}

describe("los peldaños", () => {
  it("los menos con tabicas de 17,5 cm; iguales en una U, y una recta se parte si sube más de 2,25 m", () => {
    expect(repartirTabicas(3, "U")).toEqual([9, 9]);
    expect(repartirTabicas(2.9, "U")).toEqual([9, 9]);
    expect(repartirTabicas(2.9, "L")).toEqual([9, 8]);
    expect(repartirTabicas(2.1, "recta")).toEqual([12]);
    expect(repartirTabicas(3, "recta")).toEqual([9, 9]);
    expect(repartirTabicas(3, "recta", { max: 0.2 })).toEqual([8, 7]);
  });
});

describe("con tres clics", () => {
  it("de ida y vuelta, de la cimentación a la cubierta, con su hueco y sus zunchos en cada forjado", () => {
    const m = modelo();
    const p = dibujar(m, {}, [[1.5, 1.5], [3, 1.52], [2, 3]]);
    expect(p.hecho!.avisos ?? []).toEqual([]);
    expect(p.hecho!.elegir).toEqual(["ES1"]);
    const r = hecho(m, p).modelo;
    const e = r.escaleras![0]!;
    expect(e).toMatchObject({ desde: "P0", hasta: "P2", forma: "U", inicio: [1.5, 2], direccion: 0, giro: "izquierda", tabicas: [9, 9], material: "HA-30", rellano: { en: "fondo", apoyo: "murete", material: "LP-fk4" } });
    for (const l of r.losas!) {
      expect(l.huecos).toHaveLength(1);
      expect(Math.abs(area(l.huecos![0]! as Vec2[]))).toBeCloseTo(3.24 * 2.1, 9);
    }
    expect(r.materiales.some((x) => x.id === "LP-fk4")).toBe(true);
    // Cuatro zunchos por planta, y la escalera apoya
    expect(r.vigas!.length - m.vigas!.length).toBe(8);
    expect(calcularEscalera(r, e).ok).toBe(true);
    const c = compilar(r);
    expect(c.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.mensaje)).toEqual([]);
  });

  it("a la derecha y hacia −Y, en L y recta", () => {
    const m = modelo();
    const l = hecho(m, dibujar(m, { forma: "L", hueco: true }, [[5.5, 5], [5.5, 4], [4, 4.5]])).modelo.escaleras![0]!;
    // Sube hacia −Y; el lado del clic queda a su derecha
    expect(l).toMatchObject({ direccion: 270, giro: "derecha", inicio: [5, 5] });
    const r = hecho(m, dibujar(m, { forma: "recta", hasta: "P1", ancho: 1.2, huella: 0.27 }, [[1, 1], [2, 1], [1, 2]])).modelo.escaleras![0]!;
    expect(r).toMatchObject({ forma: "recta", hasta: "P1", inicio: [1, 1.6], tabicas: [9, 9] });
    expect(r.giro).toBeUndefined();
  });

  it("el borrador es su contorno con los peldaños; lo que falta se dice y no se dibuja", () => {
    const c = ctx(modelo(), {});
    const b = borrador("escalera", { puntos: [{ p: [1.5, 1.5] }, { p: [3, 1.5] }] }, [2, 3], c, [2, 3]);
    expect(b.anillos).toHaveLength(3);
    expect(b.lineas).toHaveLength(18);
    expect(dibujar(modelo(), { apoyo: "viga" }, [[1, 1]]).error).toMatch(/dos pilares/);
    expect(dibujar(modelo(), { apoyo: "muro" }, [[1, 1]]).error).toMatch(/muro/);
    expect(dibujar(modelo(), { desde: "P2", hasta: "P0" }, [[1, 1]]).error).toMatch(/por encima/);
  });

  it("si el hueco no se puede abrir, la escalera se pone igual y lo dice; si ya está abierto, no se toca", () => {
    const m = modelo();
    const fuera = dibujar(m, {}, [[5, 1.5], [6, 1.5], [5, 3]]);
    expect(fuera.hecho!.avisos!.join()).toMatch(/no se ha abierto el hueco/);
    expect(hecho(m, fuera).modelo.losas!.every((l) => !l.huecos)).toBe(true);
    const abierto = modelo();
    abierto.losas = abierto.losas!.map((l) => ({ ...l, huecos: [rect(1.5, 4.74, 1.5, 3.6)] }));
    const r = hecho(abierto, dibujar(abierto, {}, [[1.5, 1.5], [3, 1.5], [2, 3]])).modelo;
    expect(r.losas).toEqual(abierto.losas);
    expect(r.vigas).toEqual(abierto.vigas);
  });
});

describe("la geometría", () => {
  const base = { id: "E", desde: "P0", hasta: "P1", inicio: [2, 3], direccion: 30, giro: "izquierda", ancho: 1, huella: 0.28, canto: 0.16, material: "HA-30", solado: 1, uso: 3 } as unknown as Escalera;
  it("la huella es la suma de sus partes, también con tramos distintos", () => {
    for (const x of [{ forma: "U", tabicas: [9, 9], ojo: 0.1 }, { forma: "U", tabicas: [10, 7] }, { forma: "U", tabicas: [7, 10], ojo: 0.2 }, { forma: "L", tabicas: [9, 8] }, { forma: "recta", tabicas: [9, 9], meseta: 1.4 }, { forma: "recta", tabicas: [12] }]) {
      const e = { ...base, ...x } as Escalera;
      const p = plantaEscalera(e);
      const partes = [...p.tramos, ...(p.rellano ? [p.rellano] : [])].reduce((s, a) => s + Math.abs(area(a)), 0);
      const ojo = p.ojo * (e.tabicas[0]! > e.tabicas[1]! ? p.R[1] : p.R[0]);
      const pasa = e.forma === "U" && p.R[1] > p.R[0] ? p.ojo * (p.R[1] - p.R[0]) : 0;
      expect(area(p.huella)).toBeCloseTo(partes + ojo + pasa, 9);
    }
  });
  it("los volúmenes: el hormigón de los tramos y del rellano, y el murete de rellano a rellano", () => {
    const e = { ...base, forma: "U", tabicas: [9, 9], hasta: "P2", rellano: { en: "fondo", apoyo: "murete", espesor: 0.12, material: "x" } } as Escalera;
    const m = modelo();
    const v = volumenesEscalera(m, e);
    const de = (q: string) => v.filter((x) => x.que === q).reduce((s, x) => s + Math.abs(area(x.perfil)) * x.ancho, 0);
    const t = 3 / 18;
    // Losa de 16 cm en perpendicular y peldaños de t·H/2
    expect(de("tramo")).toBeCloseTo(4 * 2.24 * (0.16 * Math.hypot(1, t / 0.28) + t / 2), 9);
    expect(de("rellano")).toBeCloseTo(2 * 2 * 0.16, 9);
    expect(de("murete")).toBeCloseTo(2 * 0.12 * (4.5 - 0.16), 9);
    expect(lineasRellano(e)).toHaveLength(1);
  });
});

describe("la tabla", () => {
  const def = DEF_TABLAS.escaleras;
  it("ida y vuelta, con cada apoyo", () => {
    const m = modelo();
    const e1 = hecho(m, dibujar(m, { izquierdo: { tipo: "barandilla", peso: 0.5 }, derecho: { tipo: "cerramiento", peso: 2, altura: 1.2 }, deslizante: true }, [[1.5, 1.5], [3, 1.5], [2, 3]])).modelo.escaleras![0]!;
    for (const e of [e1, { ...e1, rellano: { en: "lados", apoyo: "muro", muros: ["M1", "M2"] }, casos: { uso: "Q" } }, { ...e1, rellano: { en: "arranque", apoyo: "viga", pilares: ["C1", "C2"], b: 0.25, h: 0.35 }, meseta: 1.3 }]) {
      const l = def.objeto(def.fila(e as never, contexto(m)), contexto(m));
      expect(l.ok && l.objeto).toEqual(e);
    }
  });
  it("cambiar la forma o el apoyo no arrastra lo que ya no vale", () => {
    const m = modelo();
    const e = hecho(m, dibujar(m, {}, [[1.5, 1.5], [3, 1.5], [2, 3]])).modelo.escaleras![0]!;
    const f = def.fila(e as never, contexto(m));
    expect(filaConValor(def, f, "forma", "recta")).toMatchObject({ giro: "", ojo: "", apoyo: "murete" });
    expect(filaConValor(def, f, "tabicas", "18")).toMatchObject({ apoyo: "", espesor: "", materialMurete: "" });
    expect(filaConValor(def, f, "apoyo", "viga")).toMatchObject({ espesor: "", b: "0,25", h: "0,35" });
    expect(def.objeto({ ...f, derecho: "2 kN" }, contexto(m)).ok).toBe(false);
    expect(serializar(hecho(m, dibujar(m, {}, [[1.5, 1.5], [3, 1.5], [2, 3]]))).includes("escaleras")).toBe(true);
  });
});
