/**
 * La pendiente de los forjados inclinados en la planta (`docs/fem3d/losas-inclinadas.md` §22): una flecha
 * hacia donde sube, dentro del forjado; la cota de su cara superior en los bordes de arriba y de abajo; y
 * la pendiente en su rótulo, también en las rampas y en los paños de viguetas.
 */
import { describe, expect, it } from "vitest";
import type { ModeloFisico, Vec2 } from "../../compilador/fisico.ts";
import { inclinacionFisico } from "../../compilador/inclinacion.ts";
import { cubierta, cubiertaViguetas, L } from "../../pruebas/cubiertas.ts";
import { rampa } from "../../pruebas/rampas.ts";
import { dentro, type Primitiva, type Texto } from "./escena.ts";
import { fondoModelo, PlantaFisica } from "./modelo.ts";

const dibujo = (f: ModeloFisico, planta: string, atenuado = false) => fondoModelo(new PlantaFisica(f, planta), { atenuado });
const lineas = (P: readonly Primitiva[], id: string, estilo: string) => P.flatMap((x) => (x.tipo === "linea" && x.estilo === estilo && x.objeto === id ? [x.puntos] : []));
const cotas = (P: readonly Primitiva[]) => P.filter((x): x is Texto => x.tipo === "texto" && x.clase === "cota" && /^[+−±]/.test(x.texto));
const rotulos = (P: readonly Primitiva[]) => P.flatMap((x) => (x.tipo === "texto" && x.clase === "id" ? [x.texto] : []));

/** El trazo de la flecha sube por la línea de máxima pendiente y cae entero en el forjado. */
function comprobarFlecha(f: ModeloFisico, P: readonly Primitiva[], id: string) {
  const [trazo, punta] = lineas(P, id, "forjado-pendiente");
  const [a, b] = [trazo![0]!, trazo![1]!];
  const pl = inclinacionFisico(f).plano(id)!;
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  expect(l).toBeGreaterThan(0.5);
  expect(((b[0] - a[0]) * pl.gx + (b[1] - a[1]) * pl.gy) / (l * pl.pendiente)).toBeCloseTo(1, 9);
  expect(punta![1]).toEqual(b);
  const x = [...(f.losas ?? []), ...(f.panos ?? [])].find((y) => y.id === id)!;
  for (const q of [a, b, ...punta!]) {
    expect(dentro(q, x.contorno as Vec2[])).toBe(true);
    for (const h of x.huecos ?? []) expect(dentro(q, h as Vec2[])).toBe(false);
  }
}

describe("la pendiente de un forjado inclinado en la planta", () => {
  it("a dos aguas: cada flecha hacia la cumbrera, y la cota de la cumbrera una sola vez", () => {
    for (const giro of [0, 30, 90, 200]) {
      const f = cubierta({ p: 0.3, vigas: true, giro });
      const { primitivas: P, leyenda } = dibujo(f, "N1");
      for (const id of ["A", "B"]) comprobarFlecha(f, P, id);
      expect(cotas(P).map((t) => t.texto).sort()).toEqual(["+2,955", "+2,955", "+4,80"]);
      expect(rotulos(P).filter((t) => t.endsWith("30 %"))).toHaveLength(2);
      expect(leyenda.some((x) => x.estilo === "forjado-pendiente")).toBe(true);
    }
  });

  it("la cota va por dentro del forjado y lejos de la viga que llega a su lado", () => {
    const f = cubierta({ p: 0.3, vigas: true });
    for (const t of cotas(dibujo(f, "N1").primitivas)) {
      // la viga según X que cruza los lados va por y = 6
      expect(Math.abs(t.p[1] - L)).toBeGreaterThan(0.7);
      expect(f.losas!.some((l) => dentro(t.p, l.contorno as Vec2[]))).toBe(true);
    }
  });

  it("una rampa lleva su pendiente y las cotas de sus dos plantas", () => {
    const f = rampa({});
    const { primitivas: P } = dibujo(f, "P1");
    comprobarFlecha(f, P, "R");
    expect(cotas(P).map((t) => t.texto).sort()).toEqual(["+3,00", "+6,00"]);
    expect(rotulos(P)).toContain("R · maciza 25 · 50 %");
  });

  it("un paño de viguetas, igual", () => {
    const f = cubiertaViguetas({ p: 0.3 });
    const { primitivas: P } = dibujo(f, "N1");
    for (const p of f.panos!) comprobarFlecha(f, P, p.id);
    expect(rotulos(P).filter((t) => t.endsWith("30 %"))).toHaveLength(f.panos!.length);
  });

  it("no pasa por un hueco, y sin un lado a nivel la cota va en el vértice", () => {
    const f = cubierta({ p: 0.3 });
    f.losas![0]!.huecos = [[[2, 2], [4, 2], [4, 10], [2, 10]]];
    comprobarFlecha(f, dibujo(f, "N1").primitivas, "A");
    // en diagonal: el más alto y el más bajo son dos esquinas
    const g = cubierta({ p: 0.3 });
    g.losas = [{ ...g.losas![0]!, plano: [{ x: 0, y: 0 }, { x: 6, y: 12, dz: 1.8 }] }];
    const { primitivas: P } = dibujo(g, "N1");
    comprobarFlecha(g, P, "A");
    expect(cotas(P)).toHaveLength(2);
    const inc = inclinacionFisico(g);
    const zs = (g.losas[0]!.contorno as Vec2[]).map((q) => inc.cotaLosa("A", q[0], q[1])!);
    const leido = cotas(P).map((t) => Number(t.texto.replace("+", "").replace(",", ".")));
    expect(Math.max(...leido)).toBeCloseTo(Math.max(...zs), 2);
    expect(Math.min(...leido)).toBeCloseTo(Math.min(...zs), 2);
  });

  it("de fondo de las cargas y los resultados, sólo la flecha, en gris; sin pendiente, nada", () => {
    const fondo = dibujo(cubierta({ p: 0.3 }), "N1", true).primitivas;
    expect(lineas(fondo, "A", "atenuado-linea")).toHaveLength(2);
    expect(cotas(fondo)).toHaveLength(0);
    const llana = dibujo(cubierta(), "N1").primitivas;
    expect(lineas(llana, "A", "forjado-pendiente")).toHaveLength(0);
    expect(cotas(llana)).toHaveLength(0);
  });
});
