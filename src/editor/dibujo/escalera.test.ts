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
import { conHuecos, repartirTabicas, type PlantillaEscalera } from "../escaleras.ts";
import { aplicar } from "../operaciones.ts";
import { proyectoNuevo } from "../plantilla.ts";
import { serializar } from "../serializar.ts";
import { contexto, DEF_TABLAS, filaConValor } from "../tablas.ts";
import { asas, moverAsa, transformar } from "../transformar.ts";
import { apuntar, indiceEnganches } from "./enganches.ts";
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
    expect([3, 2.9, 2.7, 3.4].map((h) => repartirTabicas(h, "C"))).toEqual([[6, 6, 6], [6, 5, 6], [5, 6, 5], [7, 6, 7]]);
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

  it("los zunchos del hueco siguen hasta la viga que tienen cerca, y vuelven a su sitio con la escalera", () => {
    // El hueco, a 60 cm de la viga de y = 0: los dos zunchos según Y llegan a ella; los otros acaban en ellos
    const m = modelo();
    const p = hecho(m, dibujar(m, {}, [[1.5, 0.6], [3, 0.62], [2, 3]]));
    const z = p.modelo.vigas!.filter((v) => v.id.startsWith("Z-") && v.planta === "P1");
    const alLado = z.filter((v) => v.puntos[0]![0] === v.puntos[1]![0]);
    expect(z).toHaveLength(4);
    expect(alLado.map((v) => Math.min(v.puntos[0]![1], v.puntos[1]![1]))).toEqual([0, 0]);
    expect(z.filter((v) => !alLado.includes(v)).every((v) => v.puntos.every((q) => q[0] > 1 && q[0] < 5.5))).toBe(true);
    const c = compilar(p.modelo);
    expect(c.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.mensaje)).toEqual([]);
    // Se siguen reconociendo como suyos: la mueve lejos de la viga y se recogen; al volver, como estaba
    const mover = (q: Proyecto, a: Vec2) => {
      const e = q.modelo.escaleras![0]!;
      const r = aplicar(q, conHuecos(q.modelo, { op: "cambiar", coleccion: "escaleras", id: e.id, objeto: { ...e, inicio: [e.inicio[0] + a[0], e.inicio[1] + a[1]] } as never }).operacion);
      if (!r.ok) throw new Error(JSON.stringify(r));
      return r.proyecto;
    };
    const lejos = mover(p, [0, 1.5]);
    const zl = lejos.modelo.vigas!.filter((v) => v.id.startsWith("Z-") && v.planta === "P1");
    expect(zl.map((v) => v.id)).toEqual(z.map((v) => v.id));
    expect(Math.min(...zl.flatMap((v) => v.puntos.map((q) => q[1])))).toBeGreaterThan(1.5);
    expect(mover(lejos, [0, -1.5]).modelo.vigas).toEqual(p.modelo.vigas);
  });

  it("en C, con su hueco y dos muretes; con el tercer tramo más corto si una planta es más baja", () => {
    const m = modelo({ plantas: [{ id: "P2", altura: null }, { id: "P1", altura: 2.7 }, { id: "P0", altura: 3 }] as never });
    const p = dibujar(m, { forma: "C" }, [[1.5, 1.5], [3, 1.52], [2, 3]]);
    expect(p.hecho!.avisos ?? []).toEqual([]);
    const r = hecho(m, p).modelo;
    const e = r.escaleras![0]!;
    expect(e).toMatchObject({ forma: "C", tabicas: [6, 6, 6], pisos: [{ planta: "P2", tabicas: [6, 6, 4] }], rellano: { en: "fondo", apoyo: "murete" } });
    expect([e.ojo, e.meseta]).toEqual([undefined, undefined]);
    // 1,40 + 1,00 por 1,00 + 1,40 + 1,00
    expect(Math.abs(area(r.losas!.find((l) => l.planta === "P1")!.huecos![0]!))).toBeCloseTo(2.4 * 3.4, 9);
    const c = calcularEscalera(r, e);
    if (!c.ok) throw new Error(c.problemas.map((x) => x.mensaje).join());
    // Dos muretes por planta, de dos muros cada uno
    expect(c.valor.murete.length).toBeGreaterThan(3);
    const k = compilar(r);
    expect(k.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.mensaje)).toEqual([]);
  });

  it("una planta mucho más baja deja cortos los primeros tramos en todas, y se dice", () => {
    const m = modelo({ plantas: [{ id: "P2", altura: null }, { id: "P1", altura: 3 }, { id: "P0", altura: 1.5 }] as never });
    const clics: Vec2[] = [[1.5, 1.5], [3, 1.52], [2, 3]];
    const p = dibujar(m, { forma: "C", hueco: false }, clics);
    expect(p.hecho!.avisos!.join()).toMatch(/De P0 a P1 sólo sube 1,50 m, y los dos primeros tramos son iguales en todas las plantas: se quedan en 3 \+ 3 tabicas\. Si la escalera puede arrancar en P1/);
    expect(dibujar(m, { forma: "C", hueco: false, desde: "P1" }, clics).hecho!.avisos ?? []).not.toContainEqual(expect.stringMatching(/sólo sube/));
    expect(dibujar(m, { hueco: false }, clics).hecho!.avisos ?? []).not.toContainEqual(expect.stringMatching(/sólo sube/));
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
    for (const x of [{ forma: "U", tabicas: [9, 9], ojo: 0.1 }, { forma: "U", tabicas: [10, 7] }, { forma: "U", tabicas: [7, 10], ojo: 0.2 }, { forma: "C", tabicas: [6, 6, 6] }, { forma: "C", tabicas: [7, 4, 5] }, { forma: "C", tabicas: [5, 8, 6] }, { forma: "L", tabicas: [9, 8] }, { forma: "recta", tabicas: [9, 9], meseta: 1.4 }, { forma: "recta", tabicas: [12] }]) {
      const e = { ...base, ...x } as Escalera;
      const p = plantaEscalera(e);
      const partes = [...p.tramos, ...p.rellanos].reduce((s, a) => s + Math.abs(area(a)), 0);
      // El ojo, abierto a lo largo del primer tramo y, en una U, también del segundo
      const ojo = p.ojo * (e.forma === "U" ? Math.max(p.R[0]!, p.R[1]!) : p.R[0]!);
      expect(area(p.huella)).toBeCloseTo(partes + ojo, 9);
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
  it("los de una C: tres tramos, dos rellanos cuadrados y un murete por cada uno", () => {
    const e = { ...base, forma: "C", tabicas: [6, 6, 6], hasta: "P2", rellano: { en: "fondo", apoyo: "murete", espesor: 0.12, material: "x" } } as Escalera;
    const v = volumenesEscalera(modelo(), e);
    const de = (q: string) => v.filter((x) => x.que === q).reduce((s, x) => s + Math.abs(area(x.perfil)) * x.ancho, 0);
    const t = 3 / 18;
    expect(de("tramo")).toBeCloseTo(2 * 3 * 1.4 * (0.16 * Math.hypot(1, t / 0.28) + t / 2), 9);
    expect(de("rellano")).toBeCloseTo(2 * 2 * 0.16, 9);
    // Cada uno, por sus dos bordes de fuera, desde la cimentación hasta el rellano de la última planta
    const alto = 4 + 5 - 2 * 0.16;
    expect(de("murete") / (0.12 * 2 * alto)).toBeGreaterThan(0.9);
    expect(de("murete") / (0.12 * 2 * alto)).toBeLessThan(1.001);
    expect(lineasRellano(e)).toHaveLength(4);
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
    // De una forma a otra, las mismas tabicas repartidas en sus tramos
    const c = filaConValor(def, { ...f, pisos: "P2: 10 + 10" }, "forma", "C");
    expect(c).toMatchObject({ tabicas: "6 + 6 + 6", pisos: "P2: 7 + 6 + 7", ojo: "", apoyo: "murete", giro: "izquierda" });
    expect(def.objeto(c, contexto(m)).ok).toBe(true);
    expect(filaConValor(def, c, "forma", "U")).toMatchObject({ tabicas: "9 + 9", pisos: "P2: 10 + 10" });
    expect(def.objeto({ ...f, forma: "C" }, contexto(m)).ok).toBe(false);
    expect(filaConValor(def, f, "tabicas", "18")).toMatchObject({ apoyo: "", espesor: "", materialMurete: "" });
    expect(filaConValor(def, f, "apoyo", "viga")).toMatchObject({ espesor: "", b: "0,25", h: "0,35" });
    expect(def.objeto({ ...f, derecho: "2 kN" }, contexto(m)).ok).toBe(false);
    expect(serializar(hecho(m, dibujar(m, {}, [[1.5, 1.5], [3, 1.5], [2, 3]]))).includes("escaleras")).toBe(true);
  });
});

describe("cambiarla después de ponerla", () => {
  const puesta = (t: PlantillaEscalera = {}, mas: Partial<ModeloFisico> = {}) => {
    const m = modelo(mas);
    return hecho(m, dibujar(m, t, [[1.5, 1.5], [3, 1.5], [2, 3]]));
  };
  const con = (p: Proyecto, r: ReturnType<typeof transformar>): Proyecto => {
    if (!r.ok) throw new Error(r.mensaje);
    const a = aplicar(p, r.operacion);
    if (!a.ok) throw new Error(JSON.stringify(a.errores));
    return a.proyecto;
  };
  const caja = (h: readonly Vec2[]) => [Math.min(...h.map((q) => q[0])), Math.max(...h.map((q) => q[0])), Math.min(...h.map((q) => q[1])), Math.max(...h.map((q) => q[1]))];
  const hueco = (p: Proyecto, k = 0) => caja(p.modelo.losas![k]!.huecos![0]! as Vec2[]);
  const zunchos = (p: Proyecto) => p.modelo.vigas!.filter((v) => v.id.startsWith("Z-"));
  const huella = (p: Proyecto, k = 0) => caja(plantaEscalera(p.modelo.escaleras![k]!).huella);

  it("al moverla la siguen su hueco y sus zunchos en todas las plantas, y al volver queda byte a byte como estaba", () => {
    const p = puesta();
    const n = con(p, transformar(p.modelo, ["ES1"], { tipo: "mover", de: [0, 0], a: [0.7, 0.5] }));
    for (const k of [0, 1]) expect(hueco(n, k)).toEqual(huella(n));
    expect(zunchos(n).map((v) => v.id)).toEqual(zunchos(p).map((v) => v.id));
    expect(zunchos(n)[0]!.puntos[0]![0] - zunchos(p)[0]!.puntos[0]![0]).toBeCloseTo(0.7, 9);
    expect(compilar(n.modelo).valido).toBe(true);
    expect(serializar(con(n, transformar(n.modelo, ["ES1"], { tipo: "mover", de: [0, 0], a: [-0.7, -0.5] })))).toBe(serializar(p));
  });

  it("con el forjado y las vigas elegidos también, cada cosa se mueve una sola vez", () => {
    const p = puesta();
    const todo = [...p.modelo.pilares!, ...p.modelo.vigas!, ...p.modelo.losas!, ...p.modelo.escaleras!].map((x) => x.id);
    const n = con(p, transformar(p.modelo, todo, { tipo: "mover", de: [0, 0], a: [1, 2] }));
    for (const k of [0, 1]) expect(hueco(n, k)).toEqual(huella(n));
    expect(n.modelo.vigas!.length).toBe(p.modelo.vigas!.length);
  });

  it("si no cabe, el hueco se queda y se dice; el que no es suyo no se toca", () => {
    const p = puesta();
    const r = transformar(p.modelo, ["ES1"], { tipo: "mover", de: [0, 0], a: [-1.5, 0] });
    expect(r.ok && r.avisos.join()).toMatch(/no sigue a ES1/);
    expect(hueco(con(p, r))).toEqual(hueco(p));
    const a = puesta({}, { losas: modelo().losas!.map((l) => ({ ...l, huecos: [rect(1.5, 5.2, 1.5, 4)] })) });
    const s = transformar(a.modelo, ["ES1"], { tipo: "mover", de: [0, 0], a: [1, 0] });
    expect(s.ok && s.avisos.join()).toMatch(/se sale del hueco/);
    expect(hueco(con(a, s))).toEqual(hueco(a));
  });

  it("copiada, abre su hueco; girada, también la sigue", () => {
    const p = puesta({}, { losas: modelo().losas!.map((l) => ({ ...l, contorno: rect(0, 7, 0, 12) })) });
    const c = con(p, transformar(p.modelo, ["ES1"], { tipo: "mover", de: [0, 0], a: [0, 5] }, { copiar: true }));
    expect(c.modelo.escaleras!.length).toBe(2);
    expect(c.modelo.losas!.map((l) => l.huecos!.length)).toEqual([2, 2]);
    const g = con(p, transformar(p.modelo, ["ES1"], { tipo: "girar", centro: [3.5, 3.5], angulo: 90 }));
    hueco(g).forEach((x, i) => expect(x).toBeCloseTo(huella(g)[i]!, 9));
  });

  it("con sus puntos: una esquina la mueve entera; el fondo cambia el rellano y el costado, el ancho", () => {
    const p = puesta();
    const as = asas(p.modelo, ["ES1"], "P1");
    expect(as.map((a) => a.ruta[1])).toEqual(["esquina", "esquina", "esquina", "esquina", "fondo", "costado"]);
    const llevar = (k: number, d: Vec2) => con(p, moverAsa(p.modelo, as[k]!, [as[k]!.p[0] + d[0], as[k]!.p[1] + d[1]]));
    expect(huella(llevar(0, [0.2, 0.1])).map((x, i) => x - huella(p)[i]!).map((x) => Math.round(x * 1e9) / 1e9)).toEqual([0.2, 0.2, 0.1, 0.1]);
    const f = llevar(4, [0.3, 0.05]);
    expect(f.modelo.escaleras![0]!.meseta).toBeCloseTo(1.3, 9);
    const w = llevar(5, [0.5, 0.4]);
    expect(w.modelo.escaleras![0]!.ancho).toBeCloseTo(1.2, 9);
    for (const n of [f, w]) hueco(n).forEach((x, i) => expect(x).toBeCloseTo(huella(n)[i]!, 9));
    // El borde de fuera del primer tramo no se mueve
    expect(huella(w)[2]).toBeCloseTo(huella(p)[2]!, 9);
    const chica = moverAsa(p.modelo, as[4]!, [as[4]!.p[0] - 0.9, as[4]!.p[1]]);
    expect(!chica.ok && chica.mensaje).toMatch(/30 cm/);
  });

  it("en C, el costado cambia el ancho de todos sus tramos, y su hueco la sigue", () => {
    const p = puesta({ forma: "C" });
    const as = asas(p.modelo, ["ES1"], "P1");
    expect(as.map((a) => a.ruta[1])).toEqual(["esquina", "esquina", "esquina", "esquina", "costado"]);
    const w = con(p, moverAsa(p.modelo, as[4]!, [as[4]!.p[0] + 0.5, as[4]!.p[1] + 0.4]));
    expect(w.modelo.escaleras![0]!.ancho).toBeCloseTo(1.2, 9);
    hueco(w).forEach((x, i) => expect(x).toBeCloseTo(huella(w)[i]!, 9));
  });

  it("al cambiar una medida en su ficha, el hueco se ajusta", () => {
    const p = puesta();
    const r = conHuecos(p.modelo, { op: "cambiar", coleccion: "escaleras", id: "ES1", objeto: { ...p.modelo.escaleras![0]!, ancho: 1.1 } as never });
    const n = aplicar(p, r.operacion);
    if (!n.ok) throw new Error("no");
    hueco(n.proyecto).forEach((x, i) => expect(x).toBeCloseTo(huella(n.proyecto)[i]!, 9));
  });

  it("los enganches cogen sus esquinas y sus bordes en cada planta por la que pasa", () => {
    const p = puesta({ hueco: false });
    const s = plantaEscalera(p.modelo.escaleras![0]!);
    for (const planta of ["P0", "P1", "P2"]) {
      const ix = indiceEnganches(p.modelo, planta);
      for (const q of [...s.huella, ...s.rellanos[0]!]) {
        const a = apuntar(ix, [q[0] + 0.03, q[1] - 0.02], 0.08);
        expect(a.p).toEqual(q);
      }
      expect(ix.rectas.filter((x) => x.objeto === "ES1").length).toBeGreaterThan(6);
    }
  });
});

describe("en un núcleo de pantallas", () => {
  // Interior de 2,40 × 4,64 m, muros de 25 y puerta abajo; la escalera, tras la meseta de planta
  const muro = { id: "M1", puntos: [[2, 0.5], [4.65, 0.5], [4.65, 5.39], [2, 5.39], [2, 0.5]], desde: "P0", hasta: "P2", espesor: 0.25, material: "HA-30", base: "empotrado", huecos: [{ desde: 0.8, hasta: 1.8, z0: 0, z1: 2.1 }, { desde: 0.8, hasta: 1.8, z0: 3, z1: 5.1 }] };
  const nucleo = (losas = modelo().losas) => modelo({ muros: [muro] as never, losas });
  const clics: Vec2[] = [[4.525, 1.825], [4.525, 3], [3, 2.5]];
  const t: PlantillaEscalera = { ancho: 1.15, ojo: 0.1, meseta: 1.2 };

  it("sin elegir nada, apoya en las pantallas y su hueco va por sus ejes, con un zuncho sólo en el arranque", () => {
    const m = nucleo();
    const r = dibujar(m, t, clics);
    const p = hecho(m, r);
    expect(p.modelo.escaleras![0]!.rellano).toEqual({ en: "fondo", apoyo: "muro", muros: ["M1"] });
    expect(p.modelo.materiales.length).toBe(1);
    expect(r.hecho!.avisos!.join()).toMatch(/junto a M1 y apoya en él/);
    for (const l of p.modelo.losas!) expect(new Set(l.huecos![0]!.map((q) => q.join()))).toEqual(new Set(["2,1.825", "4.65,1.825", "4.65,5.39", "2,5.39"]));
    expect(p.modelo.vigas!.filter((v) => v.id.startsWith("Z-")).length).toBe(2);
    const k = compilar(p.modelo);
    expect(k.valido).toBe(true);
    expect(k.diagnosticos.filter((d) => /ajuste|borde-en-muro/.test(d.codigo))).toEqual([]);
  });
  it("en C alrededor de un ascensor: los rellanos en las pantallas, y las del ascensor no estorban", () => {
    // Interior de 2,40 × 3,40 tras una meseta de 1,20, y la caja del ascensor en el ojo
    const caja = { ...muro, puntos: [[2, 0.5], [5.65, 0.5], [5.65, 5.15], [2, 5.15], [2, 0.5]], huecos: undefined };
    const ascensor = { ...muro, id: "M2", puntos: [[3.3, 1.9], [4.35, 1.9], [4.35, 2.95], [3.3, 2.95], [3.3, 1.9]], espesor: 0.15, huecos: undefined };
    const m = modelo({ muros: [caja, ascensor] as never });
    const r = dibujar(m, { forma: "C", tabicas: [6, 6, 6] }, [[5.525, 2.625], [5.525, 3.5], [4, 3]]);
    const e = hecho(m, r).modelo;
    expect(e.escaleras![0]!.rellano).toEqual({ en: "fondo", apoyo: "muro", muros: ["M1"] });
    const k = compilar(e);
    expect(k.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.mensaje).join("\n")).toEqual("");
    // Todo lo que lleva, a los forjados y a las pantallas
    const c = calcularEscalera(e, e.escaleras![0]!);
    if (!c.ok) throw new Error(c.problemas.map((x) => x.mensaje).join());
    const F = c.valor.cargas.reduce((s, x) => s + (x.tipo === "lineal" && x.caso === c.valor.casos[2] ? -x.q[2] * Math.hypot(x.puntos[1]![0] - x.puntos[0]![0], x.puntos[1]![1] - x.puntos[0]![1]) : 0), 0);
    const suelo = c.valor.arranque ? c.valor.arranque.porMetro[2]! * e.escaleras![0]!.ancho : 0;
    expect((F + suelo) / c.valor.pisos.reduce((s, p) => s + p.total[2]!, 0)).toBeCloseTo(1, 9);
  });
  it("con el murete elegido, se respeta; con los muros sin marcar y lejos de ellos, se dice", () => {
    const m = nucleo();
    expect(hecho(m, dibujar(m, { ...t, apoyo: "murete" }, clics)).modelo.escaleras![0]!.rellano!.apoyo).toBe("murete");
    expect(dibujar(m, { ...t, apoyo: "muro" }, [[6, 1], [6, 2], [5, 1.5]]).error).toMatch(/no queda junto a un muro/);
  });
  it("arranca y llega a la cara de una pantalla: su carga va al eje", () => {
    const todo = rect(2, 4.65, 0.5, 5.39);
    const m = nucleo(modelo().losas!.map((l) => ({ ...l, huecos: [todo] })));
    const p = hecho(m, dibujar(m, { ...t, meseta: 2.4 }, [[4.525, 0.625], [4.525, 2], [3, 1.5]]));
    const c = calcularEscalera(p.modelo, p.modelo.escaleras![0]!);
    if (!c.ok) throw new Error(c.problemas.map((x) => x.mensaje).join());
    const llegada = c.valor.cargas.filter((x) => x.tipo === "lineal" && x.puntos.every((q) => q[1] === 0.5));
    expect(llegada.length).toBeGreaterThan(0);
    const k = compilar(p.modelo);
    expect(k.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.mensaje)).toEqual([]);
  });
});
