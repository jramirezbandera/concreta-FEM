/** El aparejo de la fábrica en planta, alzado, 3D y planos (`docs/fem3d/fabrica.md` §14). */
import { describe, expect, it } from "vitest";
import type { ModeloFisico, Vec2 } from "../../compilador/fisico.ts";
import type { Proyecto } from "../proyecto.ts";
import { proyectoNuevo } from "../../editor/plantilla.ts";
import { juegoPlanos } from "../../planos/juego.ts";
import { enPapel } from "../../planos/dibujo.ts";
import { alambrico } from "../../visor/alambrico.ts";
import { solido } from "../../visor/solido.ts";
import { aparejo, juntasPlanta } from "./aparejo.ts";
import type { Primitiva } from "./escena.ts";
import { planoDeEje, vistaAlzado } from "./alzado.ts";
import { vistaModelo } from "./modelo.ts";

const largo = (xs: readonly (readonly [Vec2, Vec2])[]) => xs.reduce((s, [a, b]) => s + Math.hypot(b[0] - a[0], b[1] - a[1]), 0);

/** Tres plantas con un muro de hormigón y uno de ladrillo con una puerta, paralelos. */
function obra(): Proyecto {
  const p = proyectoNuevo("mixta");
  const modelo: ModeloFisico = {
    ...p.modelo,
    plantas: [{ id: "P2", altura: 3 }, { id: "P1", altura: 3 }, { id: "CIM", altura: 0 }],
    materiales: [{ id: "HA-25", tipo: "hormigon", fck: 25 }, { id: "LP", tipo: "fabrica", pieza: "perforado", fb: 10, fm: 5 }] as ModeloFisico["materiales"],
    secciones: [{ id: "P30", material: "HA-25", forma: "rectangular", b: 0.3, h: 0.3 }],
    pilares: ([[0, 0], [8, 0], [0, 6], [8, 6]] as Vec2[]).map(([x, y], i) => ({ id: `P${i + 1}`, x, y, desde: "CIM", hasta: "P2", seccion: "P30" })),
    muros: [
      { id: "M1", desde: "CIM", hasta: "P2", espesor: 0.25, material: "HA-25", puntos: [[2, 0], [6, 0]] },
      { id: "MF1", desde: "CIM", hasta: "P2", espesor: 0.24, material: "LP", puntos: [[2, 6], [6, 6]], huecos: [{ desde: 1, hasta: 2, z0: 0, z1: 2.1 }] },
    ],
    losas: ["P1", "P2"].map((planta) => ({ id: `L-${planta}`, planta, espesor: 0.25, material: "HA-25", contorno: [[0, 0], [8, 0], [8, 6], [0, 6]] as Vec2[] })),
  };
  return { ...p, modelo };
}

/** Los estilos con que se dibuja un objeto. */
const estilosDe = (e: { primitivas: readonly Primitiva[] }, id: string) =>
  new Set(e.primitivas.flatMap((q) => (q.tipo !== "texto" && "objeto" in q && q.objeto === id && "estilo" in q ? [q.estilo] : [])));

describe("el aparejo", () => {
  it("un paño de 2 × 1: tres hiladas y las juntas al tresbolillo, sin las de los bordes", () => {
    const j = aparejo([[[0, 0], [2, 0], [2, 1], [0, 1]]]);
    const h = j.filter(([a, b]) => a[1] === b[1]);
    expect(h.map(([a]) => a[1])).toEqual([0.25, 0.5, 0.75]);
    expect(h.every(([a, b]) => a[0] === 0 && b[0] === 2)).toBe(true);
    // 3 juntas en las hiladas pares y 4 en las impares
    expect(j.length - h.length).toBe(2 * 3 + 2 * 4);
  });

  it("no entra en los huecos ni se sale de un hastial", () => {
    const hueco: Vec2[] = [[1, 0], [2, 0], [2, 2.1], [1, 2.1]];
    for (const [a, b] of aparejo([[[0, 0], [4, 0], [4, 3], [0, 3]], hueco])) {
      const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      expect(m[0]! > 1 + 1e-6 && m[0]! < 2 - 1e-6 && m[1]! < 2.1 - 1e-6).toBe(false);
    }
    for (const [a, b] of aparejo([[[0, 0], [4, 0], [2, 3]]])) for (const q of [a, b]) expect(q[1]).toBeLessThanOrEqual(Math.min(1.5 * q[0], 1.5 * (4 - q[0])) + 1e-9);
  });

  it("en planta, a través del muro, también girado", () => {
    const j = juntasPlanta([[0, -0.12], [2, -0.12], [2, 0.12], [0, 0.12]], [0, 0], [2, 0]);
    expect(j.length).toBe(7);
    expect(largo(j)).toBeCloseTo(7 * 0.24, 9);
    const c = Math.SQRT1_2;
    const g = ([x, y]: Vec2): Vec2 => [c * (x - y), c * (x + y)];
    const k = juntasPlanta([g([0, -0.12]), g([2, -0.12]), g([2, 0.12]), g([0, 0.12])], [0, 0], g([2, 0]));
    expect(largo(k)).toBeCloseTo(largo(j), 9);
  });
});

describe("la fábrica no se confunde con el hormigón", () => {
  const p = obra();
  const f = p.modelo;
  const d = { huella: "" };

  it("en planta: su relleno, sus juntas y su nombre", () => {
    const e = vistaModelo(f, "P1", d);
    const de = (id: string) => estilosDe(e, id);
    expect(de("MF1")).toEqual(new Set(["fabrica-llega", "fabrica-junta"]));
    expect(de("M1")).toEqual(new Set(["muro-llega"]));
    const textos = e.primitivas.flatMap((q) => (q.tipo === "texto" ? [q.texto] : []));
    expect(textos).toContain("MF1 · ladrillo 24");
    expect(textos).toContain("M1 · hormigón 25");
  });

  it("en los dos alzados, de frente y cortado, y también en alámbrico", () => {
    const con: ModeloFisico = { ...f, ejes: [{ id: "A", desde: [-1, 0], hasta: [9, 0] }, { id: "B", desde: [-1, 6], hasta: [9, 6] }, { id: "T", desde: [4, -1], hasta: [4, 7] }] };
    const estilos = (id: string, modo: "solido" | "alambrico") => {
      const pl = planoDeEje(con, id === "MF1" ? "B" : "A")!;
      return estilosDe(vistaAlzado(con, pl, d, { modo }), id);
    };
    expect(estilos("MF1", "solido")).toEqual(new Set(["fabrica-alzado", "fabrica-junta-fina"]));
    expect(estilos("M1", "solido")).toEqual(new Set(["muro-alzado"]));
    expect(estilos("MF1", "alambrico")).toEqual(new Set(["fabrica-alambrico"]));
    expect(estilos("M1", "alambrico")).toEqual(new Set(["muro-alambrico"]));
    const cortados = vistaAlzado(con, planoDeEje(con, "T")!, d, { modo: "solido" }).primitivas.flatMap((q) => (q.tipo === "poligono" ? [[q.objeto, q.estilo]] : []));
    expect(cortados).toContainEqual(["MF1", "fabrica-cortada"]);
    expect(cortados).toContainEqual(["M1", "seccion-cortada"]);
  });

  it("en el 3D: las juntas, sobre sus dos caras y fuera de la puerta, y su color en alámbrico", () => {
    const s = solido(f, [0, 0, 0], null);
    const k = s.objetos.findIndex((o) => o.id === "MF1");
    expect(s.objetoJunta.length).toBeGreaterThan(100);
    expect([...s.objetoJunta].every((o) => o === k)).toBe(true);
    expect(s.juntas.length).toBe(6 * s.objetoJunta.length);
    for (let i = 0; i < s.objetoJunta.length; i++) {
      const [x, y, z] = [0, 1, 2].map((j) => (s.juntas[6 * i + j]! + s.juntas[6 * i + 3 + j]!) / 2) as [number, number, number];
      expect(Math.abs(y - 6)).toBeLessThanOrEqual(0.12 + 1e-5);
      // Dentro de la puerta no hay nada en las caras de fuera
      if (Math.abs(Math.abs(y - 6) - 0.12) < 1e-5) expect(x > 3 + 1e-5 && x < 4 - 1e-5 && z < 2.1 - 1e-5).toBe(false);
    }
    const a = alambrico(f);
    expect(a.objetos.filter((o) => o.fabrica).map((o) => o.id)).toEqual(["MF1"]);
  });

  it("en los planos: sus capas, su nombre, y los datos de una planta que atraviesa", () => {
    const j = juegoPlanos(p);
    const l = j.laminas.find((x) => x.tipo === "replanteo" && x.planta === "P1")!;
    const ps = enPapel(l).flatMap((g) => g.primitivas);
    const capas = new Set(ps.map((q) => q.capa));
    expect(["fabrica", "juntas", "muros"].every((c) => capas.has(c as never))).toBe(true);
    const textos = ps.flatMap((q) => (q.tipo === "texto" ? [q.texto] : []));
    expect(textos).toContain("MF1 ladrillo e=24");
    expect(textos).toContain("M1 e=25");
    // En los datos de la planta, cada clase en su línea (también las que sólo la atraviesan: antes no salían)
    expect(textos).toContain("Muros");
    expect(textos).toContain("Muros de fábrica");
    expect(textos.some((t) => t.includes("ladrillo perforado"))).toBe(true);
  });
});
