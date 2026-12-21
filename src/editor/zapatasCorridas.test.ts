/**
 * MU5 en el editor (`zapatasCorridas.ts`, `dibujo/zapataCorrida.ts`, la planta, el alzado y el sólido de
 * Modelo): las zapatas corridas que se ponen en Modelo son las que comprueba Comprobación.
 *
 * - El contorno que el editor saca del muro dibujado es el de las comprobaciones (`seccionCorrida`):
 *   el mismo ancho a cada lado, con el lindero sin vuelo.
 * - La herramienta pone `armado.zapatasCorridas` en un paso; con medianera, el lindero es la cara del
 *   clic; no repite una zapata ni la pone donde no arranca el muro, ni bajo un muro apeado; con una
 *   ventana, las centradas.
 * - La planta, el alzado y el sólido dibujan la zapata bajo su muro, con su id de selección.
 */
import { describe, expect, it } from "vitest";
import { medianera, medianeraDosMuros, medianeraL, muroSuelto } from "../../validacion/mu/modelosCorrida.ts";
import { comprobarArmado } from "../agente/armaduraBase.ts";
import { VERSION_ESQUEMA, type Proyecto } from "../agente/proyecto.ts";
import { vistaAlzado } from "../agente/render/alzado.ts";
import { vistaModelo } from "../agente/render/modelo.ts";
import type { ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { piezasZapatas, volumen } from "../visor/solido.ts";
import { indiceEnganches } from "./dibujo/enganches.ts";
import { ESTADO_INICIAL, type ContextoHerramienta } from "./dibujo/herramientas.ts";
import { corridaNueva, pasoZapataCorrida } from "./dibujo/zapataCorrida.ts";
import { aplicar } from "./operaciones.ts";
import { caraDeClic, contornoCorrida, cortesCorridas, corridaCambiada, idZapataCorrida, leerIdZapataCorrida, motivoSinCorrida, operacionCorridas, plantaCorrida } from "./zapatasCorridas.ts";

const proyecto = (f: ModeloFisico): Proyecto => ({ esquema: VERSION_ESQUEMA, modelo: f });
const ctx = (f: ModeloFisico, planta: string, tipo?: "centrada" | "medianera", armado?: Proyecto["armado"]): ContextoHerramienta => ({
  modelo: f,
  planta,
  indice: indiceEnganches(f, planta),
  plantillas: { pilar: {}, viga: {}, zapataCorrida: { ...(tipo ? { tipo } : {}) } },
  ...(armado ? { armado } : {}),
});
const area = (a: readonly (readonly number[])[]) => Math.abs(a.reduce((s, p, i) => s + p[0]! * a[(i + 1) % a.length]![1]! - a[(i + 1) % a.length]![0]! * p[1]!, 0)) / 2;

describe("MU5: la zapata corrida en el editor", () => {
  // El muro de la medianera va de (0, 0) a (0, 8): su derecha es +x
  const f = medianera();
  const w = f.muros![0]!;

  it("el contorno: el ancho de cada lado, con el lindero sin vuelo; sin medidas, provisional", () => {
    const c = contornoCorrida(w, { lindero: "izquierda", vueloDerecha: 0.8, h: 0.6, inferior: { transversal: { diametro: 12, separacion: 200 }, longitudinal: { diametro: 12, separacion: 200 } } });
    expect(c.provisional).toBe(false);
    expect([c.anillos.length, c.trozos.length, c.cunas.length]).toEqual([1, 1, 0]);
    const xs = c.anillos[0]!.map((q) => q[0]);
    expect(Math.min(...xs)).toBeCloseTo(-w.espesor / 2, 12);
    expect(Math.max(...xs)).toBeCloseTo(w.espesor / 2 + 0.8, 12);
    expect(area(c.anillos[0]!)).toBeCloseTo(8 * (w.espesor + 0.8), 9);
    expect(contornoCorrida(w, {}).provisional).toBe(true);
  });

  describe("de una pieza: los tramos se unen en los quiebros del muro, sin muescas ni solapes", () => {
    const B = (vi: number, vd: number, t: number) => vi + t + vd;
    const sumaTrozos = (p: { trozos: Vec2[][]; cunas: Vec2[][] }) => [...p.trozos, ...p.cunas].reduce((s, a) => s + area(a), 0);
    it("en L a 90°: un solo contorno de seis lados, con la esquina de fuera en escuadra y el área de los ejes por el ancho", () => {
      const p = plantaCorrida([[0, 0], [6, 0], [6, 4]], 0.3, [[0.4, 0.4], [0.4, 0.4]]);
      const d = 0.15 + 0.4;
      expect(p.anillos.length).toBe(1);
      expect(p.anillos[0]!.length).toBe(6);
      // La esquina de fuera (a la derecha del eje, que gira a la izquierda) y la de dentro
      expect(p.anillos[0]!.some((q) => Math.abs(q[0] - (6 + d)) < 1e-12 && Math.abs(q[1] + d) < 1e-12)).toBe(true);
      expect(p.anillos[0]!.some((q) => Math.abs(q[0] - (6 - d)) < 1e-12 && Math.abs(q[1] - d) < 1e-12)).toBe(true);
      expect(area(p.anillos[0]!)).toBeCloseTo((6 + 4) * B(0.4, 0.4, 0.3), 12);
      // Los trozos, a inglete: cubren el contorno sin solaparse
      expect(sumaTrozos(p)).toBeCloseTo(area(p.anillos[0]!), 12);
    });
    it("de medianera (sin vuelo a un lado) y con vuelos distintos en cada tramo, también unida", () => {
      const p = plantaCorrida([[0, 0], [6, 0], [6, 4], [0, 4]], 0.25, [[0, 0.9], [0, 0.6], [0, 0.9]]);
      expect(p.anillos.length).toBe(1);
      expect(sumaTrozos(p)).toBeCloseTo(area(p.anillos[0]!), 12);
      // Los bordes interiores de cada tramo, paralelos al eje hasta cortarse
      const xs = p.anillos[0]!.map((q) => q[0]);
      expect(Math.max(...xs)).toBeCloseTo(6 + 0.125 + 0.6, 12);
    });
    it("un muro cerrado: el contorno de fuera y el de dentro, y el área es el perímetro del eje por el ancho", () => {
      const p = plantaCorrida([[0, 0], [5, 0], [5, 3], [0, 3], [0, 0]], 0.3, [0, 1, 2, 3].map(() => [0.5, 0.5] as [number, number]));
      expect(p.anillos.length).toBe(2);
      expect(area(p.anillos[0]!) - area(p.anillos[1]!)).toBeCloseTo(16 * 1.3, 12);
      expect(sumaTrozos(p)).toBeCloseTo(16 * 1.3, 12);
    });
    it("en un quiebro de más de 120°, achaflanado por fuera con su cuña; en línea, con un escalón si cambia el ancho", () => {
      const s = Math.SQRT1_2;
      const p = plantaCorrida([[0, 0], [6, 0], [6 - 4 * s, 4 * s]], 0.3, [[0.4, 0.4], [0.4, 0.4]]);
      expect(p.cunas.length).toBe(1);
      expect(sumaTrozos(p)).toBeCloseTo(area(p.anillos[0]!), 12);
      const r = plantaCorrida([[0, 0], [3, 0], [6, 0]], 0.3, [[0.4, 0.4], [0.8, 0.4]]);
      expect(r.anillos[0]!.length).toBe(6);
      expect(area(r.anillos[0]!)).toBeCloseTo(3 * 1.1 + 3 * 1.5, 12);
      expect(sumaTrozos(r)).toBeCloseTo(area(r.anillos[0]!), 12);
    });
  });

  it("caraDeClic: la cara del muro más cercana al punto", () => {
    expect(caraDeClic(w, [0.3, 4])).toBe("derecha");
    expect(caraDeClic(w, [-0.3, 4])).toBe("izquierda");
  });

  it("un clic en el muro pone su zapata en armado.zapatasCorridas, que valida; con medianera, el lindero del clic", () => {
    const r = pasoZapataCorrida(ESTADO_INICIAL, { tipo: "punto", p: [0, 4], cursor: [-0.1, 4], radio: 0.05 }, ctx(f, w.desde, "medianera"));
    expect(r.error).toBeUndefined();
    const op = r.hecho!.operacion;
    expect(op).toEqual({ op: "armado", armado: { zapatasCorridas: { M: { lindero: "izquierda" } } } });
    const a = aplicar(proyecto(f), op);
    expect(a.ok).toBe(true);
    if (a.ok) {
      expect(comprobarArmado(a.proyecto.armado, f)).toEqual([]);
      expect(leerIdZapataCorrida(f, a.proyecto.armado, idZapataCorrida("M"))).toBe("M");
    }
    // Centrada, con las medidas de la plantilla
    expect(corridaNueva({ medidas: { vuelo: 0.5, h: 0.6 } }, null)).toEqual({ vueloIzquierda: 0.5, vueloDerecha: 0.5, h: 0.6 });
    expect(corridaNueva({ medidas: { vuelo: 0.5, h: 0.6 } }, "derecha")).toEqual({ lindero: "derecha", vueloIzquierda: 0.5, h: 0.6 });
  });

  it("no repite una zapata, no la pone donde no arranca el muro ni bajo un muro apeado", () => {
    const armado = { zapatasCorridas: { M: {} } };
    expect(pasoZapataCorrida(ESTADO_INICIAL, { tipo: "punto", p: [0, 4], radio: 0.05 }, ctx(f, w.desde, undefined, armado)).error).toMatch(/ya tiene zapata corrida/);
    expect(pasoZapataCorrida(ESTADO_INICIAL, { tipo: "punto", p: [0, 4], radio: 0.05 }, ctx(f, w.hasta)).error).toMatch(/no arranca ningún muro/);
    const g = { ...f, muros: [{ ...w, base: "ninguno" as const }] };
    expect(motivoSinCorrida(g, g.muros[0]!)).toMatch(/ninguno/);
    expect(pasoZapataCorrida(ESTADO_INICIAL, { tipo: "punto", p: [0, 4], radio: 0.05 }, ctx(g, w.desde)).error).toMatch(/ninguno/);
  });

  it("una ventana pone una centrada en cada muro sin zapata; con medianera, pide de una en una", () => {
    const caja = [-1e3, -1e3, 1e3, 1e3] as const;
    const r = pasoZapataCorrida(ESTADO_INICIAL, { tipo: "ventana", caja }, ctx(f, w.desde));
    expect(r.hecho!.operacion).toEqual({ op: "armado", armado: { zapatasCorridas: { M: {} } } });
    expect(pasoZapataCorrida(ESTADO_INICIAL, { tipo: "ventana", caja }, ctx(f, w.desde, "medianera")).error).toMatch(/de una en una/);
  });

  it("cambiar y quitar: lo que no vale no se escribe; quitar la última deja el armado sin el bloque", () => {
    expect(corridaCambiada({}, { h: -1 }).ok).toBe(false);
    expect(corridaCambiada({ lindero: "izquierda" }, { lindero: undefined })).toEqual({ ok: true, zapata: {} });
    expect(operacionCorridas({ zapatasCorridas: { M: {} } }, { M: null })).toEqual({ op: "armado", armado: null });
    expect(operacionCorridas({ zapatas: { P1: {} }, zapatasCorridas: { M: {} } }, { M: null })).toEqual({ op: "armado", armado: { zapatas: { P1: {} } } });
  });

  it("la planta, el alzado y el sólido de Modelo la dibujan bajo su muro, con su id de selección", () => {
    const g = muroSuelto();
    const m = g.muros![0]!;
    const z = { vueloIzquierda: 0.5, vueloDerecha: 0.5, h: 0.6, inferior: { transversal: { diametro: 12, separacion: 200 }, longitudinal: { diametro: 12, separacion: 200 } } };
    const d = { huella: "x".repeat(64) };
    const pl = vistaModelo(g, m.desde, d, { zapatasCorridas: { [m.id]: z } });
    const en = pl.primitivas.filter((p) => p.tipo === "poligono" && p.objeto === idZapataCorrida(m.id));
    expect(en.length).toBe(1);
    // Sólo en la planta de su base
    expect(vistaModelo(g, m.hasta, d, { zapatasCorridas: { [m.id]: z } }).primitivas.some((p) => "objeto" in p && p.objeto === idZapataCorrida(m.id))).toBe(false);
    // En el alzado del eje del muro, a lo largo de todo él y con su canto
    const [a, b] = [m.puntos[0]!, m.puntos[m.puntos.length - 1]!];
    const al = vistaAlzado(g, { desde: a as [number, number], hasta: b as [number, number] }, d, { zapatasCorridas: { [m.id]: z } });
    const pa = al.primitivas.find((p) => p.tipo === "poligono" && p.objeto === idZapataCorrida(m.id));
    if (!pa || pa.tipo !== "poligono") throw new Error("sin zapata en el alzado");
    const zs = pa.anillos[0]!.map((q) => q[1]);
    expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(0.6, 12);
    // El sólido: un prisma con el volumen de su contorno por su canto
    const pz = piezasZapatas(g, {}, undefined, undefined, { [m.id]: z });
    expect(pz.map((p) => p.id)).toEqual([idZapataCorrida(m.id)]);
    const c = contornoCorrida(m, z);
    expect(volumen(pz[0]!.caras)).toBeCloseTo((area(c.anillos[0]!) - c.anillos.slice(1).reduce((s, t) => s + area(t), 0)) * 0.6, 9);
  });
  it("§15: dos muros en L se dibujan cortados por el inglete: lo mismo que el muro en L, en la planta y en el sólido", () => {
    const z = { vueloIzquierda: 0.5, vueloDerecha: 0.3, h: 0.6, inferior: { transversal: { diametro: 12, separacion: 200 }, longitudinal: { diametro: 12, separacion: 200 } } };
    const uno = medianeraL();
    const dos = medianeraDosMuros();
    const d = { huella: "x".repeat(64) };
    const zsUno = { M: z };
    const zsDos = { M1: z, M2: z };
    // El sólido: el volumen de las dos, el del muro en L
    const v1 = piezasZapatas(uno, {}, undefined, undefined, zsUno).reduce((s, p) => s + volumen(p.caras), 0);
    const v2 = piezasZapatas(dos, {}, undefined, undefined, zsDos).reduce((s, p) => s + volumen(p.caras), 0);
    expect(v2).toBeCloseTo(v1, 9);
    // Los cortes, en las dos; y en la planta, el área de las dos es la del muro en L
    const cortes = cortesCorridas(dos, zsDos);
    expect([...cortes.keys()].sort()).toEqual(["M1", "M2"]);
    const areaPlanta = (f: typeof uno, zs: Record<string, typeof z>) =>
      vistaModelo(f, "N0", d, { zapatasCorridas: zs })
        .primitivas.filter((p) => p.tipo === "poligono" && typeof p.objeto === "string" && p.objeto.endsWith("/ZK"))
        .reduce((s, p) => s + (p.tipo === "poligono" ? area(p.anillos[0]!) : 0), 0);
    expect(areaPlanta(dos, zsDos)).toBeCloseTo(areaPlanta(uno, zsUno), 9);
    // Sin la zapata del otro, no se corta
    expect(cortesCorridas(dos, { M1: z }).size).toBe(0);
  });
});
