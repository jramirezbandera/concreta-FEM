/**
 * Auditoría 3 (`docs/fem3d/auditoria-3.md`), lo de la lectura de los muros. Cada prueba falla con el
 * código de antes.
 *
 * - A3-1 y A3-13: un vértice de muro que `ajustarMuros` mueve (de lado o a lo largo) no deja al muro
 *   sin franjas, sin base ni sin machones: da lo mismo que dibujado exacto.
 * - A3-2: dos muros que se cruzan sin un vértice en el cruce tienen estación de encuentro (por fuerzas
 *   nodales), como si el vértice estuviera.
 * - A3-12: el perfil de la base no reparte la fuerza de la jamba dentro de una puerta.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { ventanasBase } from "../agente/muros.ts";
import { calcular } from "../motor/calcular.ts";
import { Diagnosticos } from "../motor/diagnosticos.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { casosValidos } from "../pruebas/comparar.ts";
import { compilar } from "./compilar.ts";
import { EsfuerzosMuros } from "./esfuerzosMuros.ts";
import { resolverOpciones, type ModeloFisico, type OpcionesCompilacion } from "./fisico.ts";
import { EsfuerzosFranjasMuros } from "./franjasMuros.ts";
import { validar } from "./validar.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const E = 3e7;
const material = { id: "H", tipo: "general" as const, E, G: E / 2.4, peso: 0 };
const plantas = [
  { id: "P1", altura: null, diafragma: "ninguno" as const },
  { id: "P0", altura: 3, diafragma: "ninguno" as const },
];
const OP: OpcionesCompilacion = { tamanoMalla: 0.75, modificadores: {} };

function preparar(f: ModeloFisico, op = OP) {
  const c = compilar(f, op);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const casos = casosValidos(calcular(c.modelo));
  const ctx = validar(f, resolverOpciones(op), new Diagnosticos())!;
  return { c, casos, fm: new EsfuerzosFranjasMuros(ctx, c, casos), em: new EsfuerzosMuros(f, c, casos, op) };
}

/** Dos muros en L; B arranca en (x0, y0), junto al extremo de A, con un hueco y un empuje. */
function enL(x0: number, y0: number): ModeloFisico {
  return {
    plantas,
    materiales: [material],
    secciones: [],
    muros: [
      { id: "A", puntos: [[0, 0], [8, 0]], desde: "P0", hasta: "P1", espesor: 0.25, material: "H" },
      { id: "B", puntos: [[x0, y0], [8, 6]], desde: "P0", hasta: "P1", espesor: 0.25, material: "H", huecos: [{ desde: 2, hasta: 3, z0: 0, z1: 2.1 }] },
    ],
    casos: [{ id: "EMPUJE" }],
    cargas: [{ tipo: "empuje", id: "E", caso: "EMPUJE", muro: "B", lado: "derecho", z0: 0, z1: 3, p0: 30, p1: 30 }],
  } as unknown as ModeloFisico;
}

describe("A3-1: los cortes de un muro van por la recta de su malla, no por la dibujada", () => {
  const resumen = (x0: number, y0: number) => {
    const { fm, em } = preparar(enL(x0, y0));
    const fr = fm.franjas("B");
    const est = fr.map((f) => fm.estaciones(f.id)!.estaciones);
    const mayor = (k: number) => Math.max(...est.flat().map((e) => Math.abs(e.medios[k]!)));
    return {
      franjas: fr.length,
      vacias: est.filter((e) => !e.length).length,
      porCampos: est.flat().filter((e) => e.lado !== 0 && e.metodo === "campos").length,
      mx: mayor(0),
      base: fm.perfilBase("B")![0]!,
      machones: em.machones("B")!.map((m) => ({ valido: m.base.valido, N: m.base.esfuerzos[0]!, Vy: m.base.esfuerzos[1]! })),
    };
  };

  it("con el vértice a 2 mm o a 3 cm de lado, o 3 cm corto, da lo del vértice exacto", () => {
    const exacto = resumen(8, 0);
    expect(exacto.vacias).toBe(0);
    expect(exacto.base.valido).toBe(true);
    for (const [x0, y0] of [[8.002, 0], [8.03, 0], [8, 0.03]] as const) {
      const r = resumen(x0, y0);
      expect(r.vacias, `${x0}; ${y0}`).toBe(0);
      expect(r.porCampos, `${x0}; ${y0}`).toBe(exacto.porCampos);
      expect(r.base.valido).toBe(true);
      expect(Math.abs(r.mx / exacto.mx - 1), `mx ${x0}; ${y0}`).toBeLessThan(0.03);
      r.machones.forEach((m, i) => {
        expect(m.valido).toBe(true);
        expect(Math.abs(m.N - exacto.machones[i]!.N)).toBeLessThan(0.03 * Math.abs(exacto.machones[i]!.N) + 0.5);
        expect(Math.abs(m.Vy - exacto.machones[i]!.Vy)).toBeLessThan(0.03 * Math.abs(exacto.machones[i]!.Vy) + 0.5);
      });
      // La base cubre el largo real del tramo
      const [s] = [r.base.intervalo];
      expect(Math.abs(s.at(-1)![1] - s[0]![0] - Math.hypot(8 - x0, 6 - y0))).toBeLessThan(0.06);
    }
  });
});

describe("A3-2: el cruce de dos muros sin vértice es un encuentro", () => {
  const cruz = (B: [number, number][]): ModeloFisico =>
    ({
      plantas,
      materiales: [material],
      secciones: [],
      muros: [
        { id: "A", puntos: [[0, 0], [8, 0]], desde: "P0", hasta: "P1", espesor: 0.25, material: "H" },
        { id: "B", puntos: B, desde: "P0", hasta: "P1", espesor: 0.25, material: "H" },
      ],
      casos: [{ id: "EMPUJE" }],
      cargas: [{ tipo: "empuje", id: "E", caso: "EMPUJE", muro: "A", lado: "derecho", z0: 0, z1: 3, p0: 30, p1: 30 }],
    }) as unknown as ModeloFisico;
  const mayor = (B: [number, number][]) => {
    const e = preparar(cruz(B)).fm.estaciones("A:T1:H3")!.estaciones;
    return { mx: Math.max(...e.map((x) => Math.abs(x.medios[0]!))), encuentros: e.filter((x) => x.tipo === "encuentro" && x.metodo === "fuerzas-nodales").length };
  };

  it("B de un tramo da el momento de B con un vértice en el cruce", () => {
    const conVertice = mayor([[4, -3], [4, 0], [4, 3]]);
    const sinVertice = mayor([[4, -3], [4, 3]]);
    expect(conVertice.encuentros).toBe(2);
    expect(sinVertice.encuentros).toBe(2);
    expect(sinVertice.mx).toBeCloseTo(conVertice.mx, 6);
    // Fuera de la rejilla de estaciones de paso: también (antes, un 33 % bajo)
    const fuera = mayor([[4.1, -3], [4.1, 3]]);
    expect(fuera.encuentros).toBe(2);
    expect(Math.abs(fuera.mx / conVertice.mx - 1)).toBeLessThan(0.03);
  });
});

describe("A3-12: el perfil de la base junto a una puerta", () => {
  it("la ventana de 1 m junto a la jamba da las reacciones de sus nudos, y dentro de la puerta no hay carga", () => {
    const f = {
      plantas,
      materiales: [material],
      secciones: [],
      muros: [{ id: "M", puntos: [[0, 0], [6, 0]], desde: "P0", hasta: "P1", espesor: 0.3, material: "H", huecos: [{ desde: 2.5, hasta: 3.5, z0: 0, z1: 2.1 }] }],
      casos: [{ id: "Q" }],
      cargas: [{ tipo: "lineal", id: "q", caso: "Q", planta: "P1", puntos: [[0, 0], [6, 0]], q: [0, 0, -100] }],
    } as unknown as ModeloFisico;
    const { c, casos, fm } = preparar(f, { tamanoMalla: 0.25, modificadores: {} });
    const [p] = fm.perfilBase("M")!;
    // La suma se conserva: 300 kN por machón
    const suma = p!.s.reduce((a, _s, j) => a - p!.porMetro[j]![0]! * p!.tributaria[j]!, 0);
    expect(suma).toBeCloseTo(600, 6);
    // Ningún intervalo entra en la puerta
    for (const [a, b] of p!.intervalo) expect(b <= 2.5 + 1e-9 || a >= 3.5 - 1e-9).toBe(true);
    const vs = ventanasBase(p!, 6, 0, 1);
    const ventana = (a: number) => vs.find((w) => Math.abs(w.desde - a) < 1e-9)!.porCaso[0]!;
    expect(ventana(2.5)).toBeCloseTo(0, 9);
    // Las reacciones de los nudos de [1,5; 2,5], con medio nudo en 1,5
    let ref = 0;
    c.modelo.nudos.forEach((n, i) => {
      if (Math.abs(n.z) > 1e-9) return;
      const r = casos[0]!.reacciones[6 * i + 2]!;
      if (n.x > 1.5 + 1e-6 && n.x <= 2.5 + 1e-6) ref += r;
      else if (Math.abs(n.x - 1.5) < 1e-6) ref += r / 2;
    });
    expect(Math.abs(-ventana(1.5) / ref - 1)).toBeLessThan(0.01);
  });
});
