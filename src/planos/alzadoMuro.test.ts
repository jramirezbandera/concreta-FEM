/**
 * El alzado de armado de los muros (`docs/fem3d/planos.md` §16): cada cara con su parrilla y su reparto de
 * lado a lado, cada refuerzo con sus barras, su ancho y su sitio, y nada numerado.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Proyecto } from "../agente/proyecto.ts";
import { armadoDePrueba } from "../pruebas/armadoDePrueba.ts";
import { carasAlzado, detalleArmado } from "./alzadoMuro.ts";
import type { Primitiva } from "./dibujo.ts";
import { mPorMm } from "./dibujo.ts";
import { MARGEN_ALZADO, murosPlano, trozosMuro } from "./muros.ts";

const leer = (n: string) => JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "validacion", "ejemplos", "app", `${n}.json`), "utf8")) as Proyecto;
const b = (diametro: number, separacion: number) => ({ diametro, separacion });
const ruta = (p: Primitiva) => (p.de?.tipo === "armado" ? p.de.ruta : undefined);
const textosDe = (ps: readonly Primitiva[], r: string) => ps.flatMap((p) => (p.tipo === "texto" && ruta(p) === r ? [p.texto] : []));

/** El núcleo de los ejemplos con el armado que se diga, un alzado por tramo. */
function alzados(armado: object, nombre = "nucleo") {
  const p = leer(nombre);
  const base = armadoDePrueba(p.modelo);
  const id = p.modelo.muros![0]!.id;
  const m = murosPlano(p.modelo, { ...base, muros: { [id]: { vertical: { izquierda: b(10, 300), derecha: b(12, 200) }, horizontal: { izquierda: b(12, 250), derecha: b(10, 150) }, ...armado } } } as typeof base, p.obra).muros[0]!;
  const trozos = trozosMuro(m, 400, 50);
  return { m, trozos, de: (i: number) => carasAlzado(trozos[i]!).map((c) => detalleArmado(trozos[i]!, trozos, (x) => x, c).dibujo.primitivas) };
}

describe("PL · el alzado de armado de un muro", () => {
  it("de cada cara, una barra de pie y una tumbada, con su rótulo", () => {
    const { m, trozos, de } = alzados({});
    trozos.forEach((_, i) => {
      const [ps] = de(i) as [Primitiva[]];
      for (const [cara, v, h] of [["izquierda", "Ø10c/30", "Ø12c/25"], ["derecha", "Ø12c/20", "Ø10c/15"]] as const) {
        for (const [r, t] of [[`vertical.${cara}`, v], [`horizontal.${cara}`, h]] as const) {
          const ts = textosDe(ps, r);
          expect(ts, r).toHaveLength(1);
          expect(ts[0]).toContain(t);
          expect(ts[0]!.toLowerCase()).toContain(m.g.caras![cara].slice(0, 3));
          expect(ps.some((p) => p.tipo === "linea" && p.capa === "armadura" && ruta(p) === r), r).toBe(true);
        }
      }
    });
  });

  it("las flechas de reparto van de lado a lado y de abajo arriba", () => {
    const { m, trozos, de } = alzados({});
    const k = mPorMm(50);
    trozos.forEach((q, i) => {
      const largas = de(i)[0]!.flatMap((p) => (p.tipo === "linea" && p.capa === "reparto" && p.puntos.length === 2 ? [p.puntos] : []));
      expect(largas).toHaveLength(2);
      const [tumbada, pie] = largas.sort((x, y) => Math.abs(x[0]![1] - x[1]![1]) - Math.abs(y[0]![1] - y[1]![1])) as [typeof largas[0], typeof largas[0]];
      expect(tumbada[0]![0]).toBeCloseTo(MARGEN_ALZADO * k, 9);
      expect(tumbada[1]![0] - tumbada[0]![0]).toBeCloseTo(q.hasta - q.desde, 9);
      expect(Math.abs(pie[1]![1] - pie[0]![1])).toBeCloseTo(m.g.alto, 9);
    });
  });

  it("un refuerzo: su recuadro, una barra, el ancho en que va, su largo y dónde está", () => {
    const { m, de } = alzados({ refuerzos: [{ direccion: "vertical", cara: "izquierda", s: [2, 3.5], z: [2.2, 3], barras: b(16, 150) }] });
    const ps = de(0)[0]!;
    const suyas = ps.filter((p) => ruta(p) === "refuerzos.0.barras");
    const recuadro = suyas.find((p) => p.tipo === "linea" && p.capa === "armaduraOtra");
    expect(recuadro).toBeTruthy();
    expect(suyas.some((p) => p.tipo === "linea" && p.capa === "armadura")).toBe(true);
    const largo = m.despiece.posiciones.find((x) => x.origen === "refuerzos.0")!.largo;
    const escrito = suyas.flatMap((p) => (p.tipo === "texto" || p.tipo === "cota" ? [p.texto] : [])).join(" · ");
    expect(escrito).toContain(`Ø16c/15 L=${Math.round(largo * 100)}`);
    expect(escrito).toMatch(/1,50/);
    // No toca el extremo del tramo ni el hueco: lo que hay hasta el más cercano, acotado o escrito
    const h = m.g.huecos[0]!;
    if (h.desde > 2 && h.desde < 3.5) expect(escrito).toMatch(/2,00|0,\d\d/);
    expect(escrito.toLowerCase()).toMatch(/int/);
  });

  it("con muchos refuerzos en las dos caras, un alzado por cara con los suyos", () => {
    const refuerzos = [0, 1, 2].flatMap((i) => (["izquierda", "derecha"] as const).map((cara) => ({ direccion: "vertical", cara, s: [i * 2, i * 2 + 1], z: [2, 3], barras: b(10, 300) })));
    const { trozos, de } = alzados({ refuerzos });
    expect(carasAlzado(trozos[0]!)).toEqual(["derecha", "izquierda"]);
    const [d, i] = de(0) as [Primitiva[], Primitiva[]];
    expect(d.some((p) => ruta(p) === "vertical.izquierda")).toBe(false);
    expect(i.some((p) => ruta(p) === "vertical.derecha")).toBe(false);
    refuerzos.forEach((r, n) => expect((r.cara === "derecha" ? d : i).some((p) => ruta(p) === `refuerzos.${n}.barras`)).toBe(true));
  });

  it("sin números de despiece", () => {
    for (const p of alzados({}).de(0)[0]!) if (p.tipo === "texto") expect(p.texto).not.toMatch(/^\d+$/);
  });
});
