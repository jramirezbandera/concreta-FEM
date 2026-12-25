/** Fase PL, PL8: la planta de una cubierta de barras y la tabla de perfiles, en láminas. */
import { describe, expect, it } from "vitest";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { distanciaABorde, puntoEnPoligono } from "../compilador/poligonos.ts";
import { cuatroAguas, dosAguas } from "../pruebas/cubiertasViento.ts";
import { cubiertaParYNudillo } from "../pruebas/barras.ts";
import { cubiertas, dibujoCubierta } from "./cubierta.ts";
import { anchoTexto, enPapel, type Primitiva, type Vec2 } from "./dibujo.ts";
import { COLUMNA } from "./formato.ts";
import { juegoPlanos, type ProyectoPlanos } from "./juego.ts";

const proyecto = (modelo: ModeloFisico, planos?: ProyectoPlanos["planos"]): ProyectoPlanos => ({ modelo, ...(planos ? { planos } : {}) }) as ProyectoPlanos;
const lineas = (ps: readonly Primitiva[], id: string) => ps.filter((q): q is Extract<Primitiva, { tipo: "linea" }> => q.tipo === "linea" && q.de?.tipo === "pieza" && q.de.id === id);
const textos = (ps: readonly Primitiva[]) => ps.flatMap((q) => (q.tipo === "texto" || q.tipo === "cota" ? [q.texto] : []));

describe("PL8 · la planta de cubierta", () => {
  it("lleva pares, hilera, correas, durmientes y diagonales; los nudillos y los tirantes, no", () => {
    const [c, ...mas] = cubiertas(dosAguas());
    expect(mas).toEqual([]);
    const ids = c!.piezas.map((p) => p.id);
    for (const id of ["PI1", "PD4", "HI", "CO10", "CO50", "ARI1", "D1", "D6"]) expect(ids, id).toContain(id);
    expect(ids.filter((id) => /^(NU|TI)/.test(id))).toEqual([]);
  });

  it("sin faldones en el modelo, los mismos que propone el programa", () => {
    const [a, b] = [cubiertas(cubiertaParYNudillo()), cubiertas(dosAguas())];
    expect(a[0]!.piezas.map((p) => p.id)).toEqual(b[0]!.piezas.map((p) => p.id));
    expect(a[0]!.faldones.map((x) => x.nombre)).toEqual(["F1", "F2"]);
    expect(b[0]!.faldones.map((x) => x.nombre)).toEqual(["FA1", "FA2"]);
  });

  it("cada pieza va en su sitio, con su ancho, y la que pasa por encima tapa a la de debajo", () => {
    const f = dosAguas();
    const ps = dibujoCubierta(f, cubiertas(f)[0]!, 50).dibujo.primitivas;
    // La correa CO10, en x = 1, de 12 cm: entera
    const co = lineas(ps, "CO10").flatMap((l) => l.puntos);
    expect([Math.min(...co.map((q) => q[0])), Math.max(...co.map((q) => q[0]))]).toEqual([expect.closeTo(0.94, 9), expect.closeTo(1.06, 9)]);
    expect([Math.min(...co.map((q) => q[1])), Math.max(...co.map((q) => q[1]))]).toEqual([expect.closeTo(-0.5, 9), expect.closeTo(9.5, 9)]);
    // Ningún par asoma dentro de una correa
    for (const id of ["PI1", "PI2", "PD3"])
      for (const l of lineas(ps, id))
        for (let i = 1; i < l.puntos.length; i++) {
          const m: Vec2 = [(l.puntos[i]![0] + l.puntos[i - 1]![0]) / 2, (l.puntos[i]![1] + l.puntos[i - 1]![1]) / 2];
          for (const x of [1, 2.4, 3.6, 5]) {
            const correa: Vec2[] = [[x - 0.06, -0.5], [x + 0.06, -0.5], [x + 0.06, 9.5], [x - 0.06, 9.5]];
            expect(puntoEnPoligono(m, correa) && distanciaABorde(m, correa) > 1e-6, `${id} ${m}`).toBe(false);
          }
        }
  });

  it("la separación de las correas, por el faldón; las cotas, en planta; la pendiente y las alturas", () => {
    const f = dosAguas();
    const r = dibujoCubierta(f, cubiertas(f)[0]!, 50);
    const s = r.separaciones[0]!;
    expect(s.que).toBe("correas");
    // De CO10 a CO24, 1,4 m en planta; de CO24 a la hilera, 0,6
    const crece = Math.hypot(3, 2) / 3;
    expect(s.a).toBeCloseTo(1.4 * crece, 6);
    expect(s.de).toBeCloseTo(0.6 * crece, 6);
    const t = textos(r.dibujo.primitivas);
    expect(t).toContain("1,40");
    expect(t.filter((x) => x.startsWith("66,7 %")).length).toBe(2);
    expect(t).toContain("+5,00");
    expect(r.avisos).toEqual([]);
  });

  it("a cuatro aguas, los pares, a su separación en los dos sentidos", () => {
    const f = cuatroAguas();
    const c = cubiertas(f)[0]!;
    expect(c.faldones.length).toBe(4);
    expect(c.piezas.filter((p) => !p.viga).length).toBe(f.barras!.length);
    for (const s of dibujoCubierta(f, c, 50).separaciones) expect([s.que, s.de, s.a]).toEqual(["pares", expect.closeTo(1.5, 9), expect.closeTo(1.5, 9)]);
  });

  it("en el juego: sus piezas salen del replanteo, que dice en qué lámina están; si se quita, vuelven", () => {
    const f = dosAguas();
    const j = juegoPlanos(proyecto(f));
    const cub = j.laminas.find((l) => l.tipo === "cubiertas")!;
    const rep = j.laminas.find((l) => l.id === "replanteo-N1")!;
    const ps = (l: typeof rep) => l.ventanas.flatMap((v) => v.dibujo.primitivas);
    expect(lineas(ps(cub), "PI1").length).toBeGreaterThan(0);
    expect(lineas(ps(rep), "PI1")).toEqual([]);
    expect(lineas(ps(rep), "NU1").length).toBeGreaterThan(0);
    expect(textos(rep.papel)).toContain(cub.numero);
    const sin = juegoPlanos(proyecto(f, { quitadas: [cub.id] }));
    expect(sin.laminas.some((l) => l.tipo === "cubiertas")).toBe(false);
    expect(sin.quitadas.map((x) => x.id)).toEqual([cub.id]);
    expect(lineas(ps(sin.laminas.find((l) => l.id === "replanteo-N1")!), "PI1").length).toBeGreaterThan(0);
  });

  it("los cuadros caben en su columna", () => {
    for (const f of [dosAguas(), cuatroAguas()]) {
      const l = juegoPlanos(proyecto(f)).laminas.find((x) => x.tipo === "cubiertas")!;
      const x1 = Math.max(...enPapel(l).flatMap((g) => g.primitivas.flatMap((q) => (q.tipo === "linea" ? q.puntos.map((p) => p[0]) : []))));
      for (const q of l.papel) if (q.tipo === "texto" && q.p[0] > x1 - COLUMNA && !q.giro && (q.anclaH ?? "izquierda") === "izquierda") expect(q.p[0] + anchoTexto(q.texto, q.h, !!q.negrita), q.texto).toBeLessThan(x1);
    }
  });
});

describe("PL8 · la tabla de perfiles", () => {
  it("sólo sale con acero o madera, y es un borrador si alguna pieza no está comprobada", () => {
    const f = dosAguas();
    const de = (x: ModeloFisico, borrador = {}) => juegoPlanos(proyecto(x), { borrador }).laminas.find((l) => l.tipo === "perfiles");
    const t = de(f)!;
    expect(t.titulo).toBe("Tabla de escuadrías");
    expect(t.borrador).toEqual([]);
    expect(textos(t.papel).join(" ")).toContain("Barras: PD1 a PD4 y PI1 a PI4");
    expect(de(f, { "barra PI1": ["No cumple."] })!.borrador.join(" ")).toContain("PI1");
    const hormigon: ModeloFisico = { ...f, barras: [], faldones: [], fachadas: [], cargas: [], vigas: f.vigas!.map((v) => ({ ...v, seccion: "P25x25" })) };
    expect(de(hormigon)).toBeUndefined();
  });
});
