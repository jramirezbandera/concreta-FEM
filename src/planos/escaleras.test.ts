/**
 * ES3 (`docs/fem3d/escaleras.md` §12): el plano de las escaleras. Se lee, cada cota dice lo que mide, el acero es el
 * de su despiece, pinchar una barra da su armadura, y los detalles constructivos de escalera salen solos.
 */
import { describe, expect, it } from "vitest";
import type { ArmadoEscalera, BarrasCada } from "../comprobaciones/armado.ts";
import type { Escalera, ModeloFisico } from "../compilador/fisico.ts";
import { seLee } from "../pruebas/laminas.ts";
import { enPapel, mPorMm, partesCota, type Lamina } from "./dibujo.ts";
import { juegoPlanos, type ProyectoPlanos } from "./juego.ts";
import { zonasLamina } from "./zonas.ts";

const b = (diametro: number, separacion: number): BarrasCada => ({ diametro, separacion });
const ARMADO: ArmadoEscalera = { inferior: b(10, 200), superior: b(8, 150), reparto: b(8, 200) };
const U = {
  id: "ES1", desde: "C", hasta: "N2", forma: "U", inicio: [1, 1.5], direccion: 0, giro: "izquierda", ancho: 1, ojo: 0.1, huella: 0.28, tabicas: [9, 9],
  canto: 0.16, material: "HA", rellano: { en: "fondo", apoyo: "murete", espesor: 0.12, material: "LP" }, solado: 1, uso: 3,
} as Escalera;
const { giro: _g, ojo: _o, rellano: _r, ...sinGiro } = U;
const RECTA = { ...sinGiro, forma: "recta" };
const VIGA = { en: "fondo", apoyo: "viga", pilares: ["P1", "P2"], b: 0.3, h: 0.4, material: "HA" } as NonNullable<Escalera["rellano"]>;

const proyecto = (es: Escalera[], armados: Record<string, ArmadoEscalera>, h1 = 3): ProyectoPlanos => ({
  nombre: "Escaleras",
  modelo: {
    plantas: [{ id: "N2", altura: null }, { id: "N1", altura: 3 }, { id: "C", altura: h1 }],
    materiales: [{ id: "HA", tipo: "hormigon", fck: 25 }, { id: "LP", tipo: "fabrica", pieza: "macizo", fk: 4 }],
    secciones: [{ id: "p", material: "HA", forma: "rectangular", b: 0.3, h: 0.3 }],
    pilares: [[0, 0], [7, 0]].map(([x, y], i) => ({ id: `P${i + 1}`, x, y, desde: "C", hasta: "N2", seccion: "p" })),
    casos: [{ id: "G", pesoPropio: true }],
    escaleras: es,
  } as unknown as ModeloFisico,
  armado: { escaleras: armados },
});
/** Con el despiece, que es opcional: aquí se comprueba también que casa con el dibujo. */
const laminas = (p: ProyectoPlanos, despiece = true): Lamina[] => juegoPlanos({ ...p, planos: { despiece } }).laminas.filter((l) => l.tipo === "escaleras");
const textos = (l: Lamina) => enPapel(l).flatMap((g) => g.primitivas.flatMap((q) => (q.tipo === "texto" ? [q.texto] : [])));

/** Los números que mide una cota: «8 × 28 = 2,24», «1,00» (m) o «16» (cm). */
const medida = (t: string) => {
  const x = t.split("= ").pop()!;
  return Number(x.replace(",", ".")) * (x.includes(",") ? 1 : 0.01);
};

const CASOS: [string, Escalera, ArmadoEscalera][] = [
  ["de ida y vuelta, con murete", U, ARMADO],
  ["en L", { ...U, forma: "L", ojo: undefined, rellano: { en: "arranque", apoyo: "murete", espesor: 0.12, material: "LP" } } as Escalera, ARMADO],
  ["en C", { ...U, forma: "C", ojo: undefined, tabicas: [6, 6, 6] } as Escalera, ARMADO],
  ["con el rellano de lado a lado", { ...U, rellano: { en: "lados", apoyo: "muro", muros: ["M1"] } } as Escalera, { ...ARMADO, rellano: b(12, 150) }],
  ["recta de un tramo", { ...RECTA, tabicas: [18] } as Escalera, ARMADO],
  ["recta con el rellano en una viga", { ...RECTA, rellano: VIGA } as Escalera, { ...ARMADO, viga: { inferior: { n: 3, diametro: 12 }, superior: { n: 2, diametro: 12 }, cercos: { diametro: 6, separacion: 200, ramas: 2 } } }],
];

describe.each(CASOS)("ES3 · el plano de una escalera %s", (_nombre, e, armado) => {
  const E = JSON.parse(JSON.stringify(e)) as Escalera;
  const [l, ...mas] = laminas(proyecto([E], { ES1: armado }));

  it("sin pedir el despiece, las barras se rotulan sin número", () => {
    const [x] = laminas(proyecto([E], { ES1: armado }), false);
    seLee(x!);
    const ts = textos(x!);
    expect(ts).not.toContain("Despiece");
    expect(ts.filter((y) => /^\d+Ø\d+ L=/.test(y))).toEqual([]);
    expect(ts.some((y) => /^\d+Ø\d+c\//.test(y))).toBe(true);
  });

  it("se lee, a 1:25 y en una lámina, y cada cota dice lo que mide", () => {
    expect(mas).toEqual([]);
    expect(l!.escala).toBe("1:25");
    seLee(l!);
    let n = 0;
    for (const v of l!.ventanas)
      for (const c of v.dibujo.primitivas) {
        if (c.tipo !== "cota") continue;
        const { p, q } = partesCota(c, mPorMm(v.dibujo.escala));
        expect(Math.abs(medida(c.texto) - Math.hypot(q[0] - p[0], q[1] - p[1])), c.texto).toBeLessThanOrEqual(0.0051);
        n++;
      }
    expect(n).toBeGreaterThanOrEqual(5);
  });

  it("el acero del cuadro es el de su despiece, y cada barra de la sección lleva un número que está en él", () => {
    const ts = textos(l!);
    const kg = new Map<string, number>();
    const barras = new Set<string>();
    ts.forEach((t) => {
      const m = /^(\d+)Ø(\d+) L=(\d+)$/.exec(t);
      if (m) kg.set(m[2]!, (kg.get(m[2]!) ?? 0) + (Number(m[1]) * Number(m[3])) / 100);
      const c = /^(\d+)Ø(\d+)c\/([\d.]+)$/.exec(t);
      if (c) barras.add(c[2]!);
    });
    for (const [o, m] of kg) {
      const i = ts.indexOf(`Ø${o}`);
      expect(Math.abs(Number(ts[i + 1]!.replace(",", ".")) - m), `Ø${o}`).toBeLessThanOrEqual(0.51);
    }
    expect([...barras].every((o) => kg.has(o))).toBe(true);
    // Los números de las secciones, seguidos y todos en el despiece
    const n = ts.filter((t) => /^\d+Ø\d+ L=/.test(t)).length;
    const marcas = zonasLamina(l!).flatMap((z) => (z.de.tipo === "armado" && z.de.ruta ? [z.de.ruta] : []));
    expect(n).toBeGreaterThanOrEqual(5);
    expect(new Set(marcas)).toEqual(new Set(["inferior", "superior", "reparto", ...(armado.rellano ? ["rellano"] : [])]));
    expect(ts.some((t) => t.startsWith("Viga del rellano"))).toBe(!!armado.viga);
  });
});

describe("ES3 · las escaleras en el juego de planos", () => {
  it("dos plantas de distinta altura, cada una en su dibujo y con los números de sus barras", () => {
    const ls = laminas(proyecto([U], { ES1: ARMADO }, 3.6));
    expect(ls.map((l) => [l.titulo, l.escala])).toEqual([["Escaleras: ES1 (C a N1)", "1:25"], ["Escaleras: ES1 (N1 a N2)", "1:25"]]);
    // Doce posiciones cada una; las longitudinales, en su sección y en su despiece
    const de = ls.map((l) => {
      seLee(l);
      const ts = enPapel(l).flatMap((g) => g.primitivas.flatMap((q) => (q.tipo === "texto" && q.negrita && /^\d+$/.test(q.texto) ? [Number(q.texto)] : [])));
      return (n: number) => ts.filter((x) => x === n).length;
    });
    expect([de[0]!(3), de[0]!(15), de[1]!(3), de[1]!(15)]).toEqual([2, 0, 0, 2]);
  });

  it("con el hueco delante, la planta de en medio va aparte: sus esperas entran en el forjado", () => {
    const p = proyecto([U], { ES1: ARMADO });
    const losa = { id: "L1", planta: "N1", espesor: 0.25, material: "HA", contorno: [[-1, -1], [8, -1], [8, 6], [-1, 6]], huecos: [[[1, 1], [4.24, 1], [4.24, 3.1], [1, 3.1]]] };
    p.modelo = { ...p.modelo, losas: [losa] } as unknown as ModeloFisico;
    const ls = laminas(p);
    expect(ls.map((l) => l.titulo)).toEqual(["Escaleras: ES1 (C a N1)", "Escaleras: ES1 (N1 a N2)"]);
    ls.forEach(seLee);
  });

  it("sin armado no se dibuja, y se dice; los detalles que tocan, solos", () => {
    const j = juegoPlanos(proyecto([U, { ...U, id: "ES2", deslizante: true }], { ES1: ARMADO }));
    expect(j.avisos).toContain("Escaleras sin armado, sin dibujar: ES2.");
    const d = new Set(j.detalles.filter((x) => x.puesto).map((x) => x.id));
    for (const id of ["escalera-arranque", "escalera-entrega", "escalera-rellano", "escalera-seccion"]) expect(d.has(id), id).toBe(true);
    // La que desliza no lleva barras en su llegada
    const s = juegoPlanos(proyecto([{ ...U, deslizante: true }], { ES1: ARMADO }));
    expect(s.detalles.find((x) => x.id === "escalera-entrega")!.puesto).toBe(false);
  });
});
