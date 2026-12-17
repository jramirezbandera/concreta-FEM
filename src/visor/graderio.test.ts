/**
 * Los pilares y las barras de un graderío en el dibujo (fases LI8 y LI9; `docs/fem3d/losas-inclinadas.md`
 * §18.6 y §19.4): el alámbrico, el sólido y el alzado ponen el cambio de sección de un pilar, su cabeza y
 * el arranque de una barra donde los deja el cálculo (con la compilación).
 * - el pilar que la rampa cruza y cambia de sección en ella: el hormigón, hasta la rampa; el perfil, desde ella;
 * - con cambioSeccion: "planta", o sin compilar, como siempre: en la cota de la planta;
 * - si la rampa llega al pilar en el nudo de la planta de debajo, el perfil arranca en ese nudo;
 * - el pilar que acaba en la rampa, hasta ella; la barra que nace en la rampa, desde ella;
 * - la caja y el origen no cambian; sin rampas, todo sale idéntico con la compilación o sin ella.
 */
import { describe, expect, it } from "vitest";
import { VERSION_ESQUEMA } from "../agente/proyecto.ts";
import { vistaAlzado } from "../agente/render/alzado.ts";
import { compilar } from "../compilador/compilar.ts";
import { dibujoRampa, hayRampas } from "../compilador/dibujoRampa.ts";
import type { ModeloFisico, Pilar, Vec2 } from "../compilador/fisico.ts";
import { cubierta } from "../pruebas/cubiertas.ts";
import { valido } from "../pruebas/metamorficasFisicas.ts";
import { alambrico } from "./alambrico.ts";
import { Sesion } from "./sesion.ts";
import { piezasSolido, solido } from "./solido.ts";

/** Un graderío de 6 × 4 m al 50 %, de P0 (+3) a P1 (+6), sobre cuatro pilares de 30 × 30 que siguen en HEB 160 hasta P2 (+7). */
const [A, B, Z0, Z1, Z2] = [6, 4, 3, 6, 7];
const HEB = { A: 54.3, Iy: 2492, Iz: 889.2, It: 31.2, h: 160, b: 160, tf: 13, tw: 8 };
const zPlano = (x: number) => Z0 + 0.5 * x;

interface Opciones {
  cambio?: Pilar["cambioSeccion"];
  /** Los pilares, en esta x (por parejas: x y x + 2). */
  x?: number;
  /** Los pilares acaban en P1, todo de hormigón (LI9). */
  cortos?: boolean;
  /** Una barra vertical de P1 a P2 sobre G1 (LI9). */
  cajon?: boolean;
}

function graderio(o: Opciones = {}): ModeloFisico {
  const x0 = o.x ?? 2;
  const ps: Vec2[] = [[x0, 1], [x0, 3], [x0 + 2, 1], [x0 + 2, 3]];
  return {
    plantas: [
      { id: "P2", altura: null, diafragma: "ninguno" },
      { id: "P1", altura: Z2 - Z1, diafragma: "ninguno" },
      { id: "P0", altura: Z1 - Z0, diafragma: "ninguno" },
      { id: "C", altura: Z0 },
    ],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }, { id: "S275", tipo: "acero" }],
    secciones: [
      { id: "p", material: "H", forma: "rectangular", b: 0.3, h: 0.3 },
      { id: "heb", material: "S275", forma: "I", perfil: HEB },
    ],
    pilares: ps.map(([x, y], i) => ({ id: `G${i + 1}`, x, y, desde: "C", hasta: o.cortos ? "P1" : "P2", seccion: "p", ...(o.cortos ? {} : { tramos: [{ planta: "P2", seccion: "heb" }] }), ...(o.cambio ? { cambioSeccion: o.cambio } : {}) })),
    vigas: o.cortos
      ? []
      : [
          { id: "A1", planta: "P2", puntos: [ps[0]!, ps[2]!], seccion: "heb" },
          { id: "A2", planta: "P2", puntos: [ps[1]!, ps[3]!], seccion: "heb" },
          { id: "A3", planta: "P2", puntos: [ps[0]!, ps[1]!], seccion: "heb" },
          { id: "A4", planta: "P2", puntos: [ps[2]!, ps[3]!], seccion: "heb" },
        ],
    ...(o.cajon ? { barras: [{ id: "CJ", inicio: { planta: "P1", x: ps[0]![0], y: ps[0]![1] }, fin: { planta: "P2", x: ps[0]![0], y: ps[0]![1] }, seccion: "heb" }] } : {}),
    losas: [{ id: "F", planta: "P1", material: "H", espesor: 0.25, contorno: [[0, 0], [A, 0], [A, B], [0, B]], plano: [{ x: A, y: 2 }, { x: 0, y: 2, planta: "P0" }] }],
    apoyosLineales: [
      { id: "bajo", planta: "P0", puntos: [[0, 0], [0, B]], coartados: [true, true, true, false, false, false] },
      { id: "alto", planta: "P1", puntos: [[A, 0], [A, B]], coartados: [true, true, true, false, false, false] },
    ],
    casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }],
    cargas: [],
  };
}

const OP = { tamanoMalla: 0.5 };
const comp = (f: ModeloFisico) => valido(compilar(f, OP));
/** De cada sección de una pieza en el sólido, de qué cota a qué cota va. */
const enSolido = (f: ModeloFisico, id: string, c?: ReturnType<typeof comp>) => {
  const r = new Map<string, [number, number]>();
  for (const pz of piezasSolido(f, c).piezas.filter((x) => x.id === id)) {
    const z = pz.caras.flatMap((ca) => ca.p.map((q) => q[2]!));
    const a = r.get(pz.seccion!);
    r.set(pz.seccion!, [Math.min(a?.[0] ?? Infinity, ...z), Math.max(a?.[1] ?? -Infinity, ...z)]);
  }
  return Object.fromEntries(r);
};
/** Los segmentos de un objeto en el alámbrico: [z0, z1] de cada uno, en cotas del modelo. */
const enAlambrico = (f: ModeloFisico, id: string, c?: ReturnType<typeof comp>) => {
  const a = alambrico(f, c);
  const k = a.objetos.findIndex((o) => o.id === id);
  const r: [number, number][] = [];
  a.objeto.forEach((o, i) => {
    if (o === k) r.push([a.segmentos[6 * i + 2]! + a.origen[2], a.segmentos[6 * i + 5]! + a.origen[2]]);
  });
  return r.sort((x, y) => x[0] - y[0]);
};
/** Las piezas de un objeto en el alzado por el eje de G1: [z0, z1] de cada polígono o línea. */
const enAlzado = (f: ModeloFisico, id: string, c?: ReturnType<typeof comp>) => {
  const x = f.pilares![0]!.x;
  const e = vistaAlzado(f, { desde: [x, -1], hasta: [x, 5], profundidad: 0.2 }, { huella: "x" }, c ? { calculo: c } : {});
  const r: [number, number][] = [];
  for (const p of e.primitivas) {
    if (!("objeto" in p) || p.objeto !== id) continue;
    const zs = p.tipo === "poligono" ? p.anillos.flat().map((q) => q[1]) : p.tipo === "linea" ? p.puntos.map((q) => q[1]) : [];
    if (zs.length > 1 && Math.max(...zs) - Math.min(...zs) > 0.2) r.push([Math.min(...zs), Math.max(...zs)]);
  }
  return r.sort((a, b) => a[0] - b[0]);
};

describe("LI8 en el dibujo: el cambio de sección de un pilar que la rampa cruza", () => {
  const f = graderio();
  const c = comp(f);

  it("con la compilación, el hormigón llega a la rampa y el perfil arranca en ella", () => {
    const z = zPlano(2);
    expect(dibujoRampa(f, c).pilar(f.pilares![0]!)!.map((t) => [t.z0, t.z1, t.seccion])).toEqual([[0, Z0, "p"], [Z0, z, "p"], [z, Z2, "heb"]]);
    expect(enAlambrico(f, "G1", c)).toEqual([[0, Z0], [Z0, z], [z, Z2]]);
    const s = enSolido(f, "G1", c);
    expect(s["p"]![0]).toBe(0);
    expect(s["p"]![1]).toBeCloseTo(z, 12);
    expect(s["heb"]![0]).toBeCloseTo(z, 12);
    expect(s["heb"]![1]).toBeCloseTo(Z2, 12);
    const al = enAlzado(f, "G1", c);
    expect(al[al.length - 1]).toEqual([z, Z2]);
    expect(al.some(([a, b]) => a < Z1 && b > z + 1e-9 && a < z)).toBe(false);
  });

  it("sin compilar, como siempre: en la cota de la planta", () => {
    expect(enAlambrico(f, "G1")).toEqual([[0, Z0], [Z0, Z1], [Z1, Z2]]);
    expect(enSolido(f, "G1")["p"]![1]).toBeCloseTo(Z1, 12);
    expect(enAlzado(f, "G1").pop()).toEqual([Z1, Z2]);
  });

  it('con cambioSeccion: "planta", el cálculo lo deja en la cota de la planta y el dibujo también', () => {
    const g = graderio({ cambio: "planta" });
    const cg = comp(g);
    const s = enSolido(g, "G1", cg);
    expect(s["p"]![1]).toBeCloseTo(Z1, 12);
    expect(s["heb"]![0]).toBeCloseTo(Z1, 12);
    expect(enAlzado(g, "G1", cg).pop()).toEqual([Z1, Z2]);
  });

  it("si la rampa llega al pilar en el nudo de la planta de debajo, el perfil arranca en ese nudo", () => {
    const g = graderio({ x: 0.6 });
    const cg = comp(g);
    const s = enSolido(g, "G1", cg);
    expect(s["p"]![1]).toBeCloseTo(Z0, 12);
    expect(s["heb"]![0]).toBeCloseTo(Z0, 12);
    expect(enAlambrico(g, "G1", cg)).toEqual([[0, Z0], [Z0, Z2]]);
    // El otro par (x = 2,6) se parte en la rampa
    expect(enSolido(g, "G3", cg)["p"]![1]).toBeCloseTo(zPlano(2.6), 12);
  });

  it("la caja y el origen del 3D no cambian con la compilación", () => {
    const [a, b] = [alambrico(f), alambrico(f, c)];
    expect(b.caja).toEqual(a.caja);
    expect(b.origen).toEqual(a.origen);
    expect(b.objetos).toEqual(a.objetos);
  });

  it("la sesión dibuja con el cálculo: el alámbrico, el sólido y el alzado", () => {
    const s = Sesion.abrir(JSON.stringify({ esquema: VERSION_ESQUEMA, modelo: f, opciones: OP }), "motor", { diferir: true });
    if (!s.valido) throw new Error(JSON.stringify(s));
    expect(s.sesion.conRampas).toBe(true);
    expect(Array.from(s.sesion.alambrico().segmentos)).toEqual(Array.from(alambrico(f, c).segmentos));
    expect(Array.from(s.sesion.solido().triangulos)).toEqual(Array.from(solido(f, alambrico(f).origen, c).triangulos));
    expect(Array.from(s.sesion.solido().triangulos)).not.toEqual(Array.from(solido(f, alambrico(f).origen).triangulos));
    const e = s.sesion.alzadoA4({ desde: [2, -1], hasta: [2, 5], profundidad: 0.2 });
    if (!e.valido) throw new Error(JSON.stringify(e));
    const zs = e.valor.primitivas.flatMap((p) => (p.tipo === "poligono" && p.objeto === "G1" ? [p.anillos.flat().map((q) => q[1])] : [])).map((z) => [Math.min(...z), Math.max(...z)]);
    expect(zs).toContainEqual([zPlano(2), Z2]);
  });
});

describe("LI9 en el dibujo: lo que nace o acaba en la grada", () => {
  it("el pilar que acaba en la rampa se dibuja hasta ella", () => {
    const f = graderio({ cortos: true });
    const c = comp(f);
    expect(enAlambrico(f, "G1", c)).toEqual([[0, Z0], [Z0, zPlano(2)]]);
    expect(enSolido(f, "G1", c)["p"]![1]).toBeCloseTo(zPlano(2), 12);
    expect(enAlzado(f, "G3", c)).toEqual([]);
    expect(enAlzado(f, "G1", c).pop()).toEqual([Z0, zPlano(2)]);
    expect(enSolido(f, "G1")["p"]![1]).toBeCloseTo(Z1, 12);
  });

  it("la barra que nace en la rampa se dibuja desde ella", () => {
    const f = graderio({ cajon: true });
    const c = comp(f);
    expect(dibujoRampa(f, c).barra(f.barras![0]!)).toEqual([zPlano(2), Z2]);
    expect(enAlambrico(f, "CJ", c)).toEqual([[zPlano(2), Z2]]);
    const s = enSolido(f, "CJ", c)["heb"]!;
    expect(s[0]).toBeCloseTo(zPlano(2), 12);
    expect(s[1]).toBeCloseTo(Z2, 12);
    expect(enAlambrico(f, "CJ")).toEqual([[Z1, Z2]]);
  });

  it("con la rampa en el nudo de la planta de debajo, la barra arranca en el plano", () => {
    const f = graderio({ x: 0.6, cajon: true });
    const z = dibujoRampa(f, comp(f)).barra(f.barras![0]!)!;
    expect(z[0]).toBeCloseTo(zPlano(0.6), 12);
    expect(z[1]).toBe(Z2);
  });
});

describe("sin rampas, el dibujo no cambia con la compilación", () => {
  it("una cubierta inclinada (faldones): idéntico", () => {
    const f = cubierta({ p: 0.3 });
    const c = comp(f);
    expect(hayRampas(f)).toBe(false);
    expect(alambrico(f, c)).toEqual(alambrico(f));
    expect(piezasSolido(f, c)).toEqual(piezasSolido(f, { modelo: c.modelo, mapeo: { piezas: c.mapeo.piezas } }));
    expect(dibujoRampa(f, c).pilar(f.pilares![0]!)).toBeNull();
  });
});
