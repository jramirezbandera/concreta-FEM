/** Fase PL (`docs/fem3d/planos.md` §20): las cotas, las vistas y los cuadros movidos, y las vistas pasadas a otra lámina. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { consultasDePrueba } from "../pruebas/armadoDePrueba.ts";
import { bloquesLamina, destinosVista, moverCota, moverRotulo, pasarVista, rotulosLamina } from "./ajustes.ts";
import { DETALLES } from "./detalles/catalogo.ts";
import type { PlanosProyecto } from "./datos.ts";
import { enPapel, partesCota, mPorMm, type Lamina } from "./dibujo.ts";
import { dxfLaminas } from "./dxf.ts";
import { sitioLibre } from "./hojas.ts";
import { juegoPlanos, type ProyectoPlanos } from "./juego.ts";
import { svgLamina } from "./svg.ts";

const leer = (n: string) => JSON.parse(readFileSync(`validacion/ejemplos/app/${n}.json`, "utf8")) as ProyectoPlanos;
const P = leer("muestrario");
// Todos los detalles: varias láminas de la misma clase, sin calcular nada
const TODOS = { anadidos: DETALLES.map((d) => d.id) };
const con = (planos: PlanosProyecto) => juegoPlanos({ ...P, planos: { detalles: TODOS, ...planos } });
const base = con({});
const ver = (j: { laminas: Lamina[] }, id: string) => j.laminas.find((l) => l.id === id)!;
const textos = (l: Lamina) => enPapel(l).flatMap((g) => g.primitivas.flatMap((q) => (q.tipo === "texto" ? [q] : [])));

describe("mover una cota", () => {
  const l0 = ver(base, "replanteo-PB");
  const rs = rotulosLamina(l0).filter((r) => r.cota);
  const cotas = (l: Lamina) => new Map(l.ventanas[0]!.dibujo.primitivas.flatMap((c) => (c.tipo === "cota" ? [[c.rotulo!, partesCota(c, mPorMm(l.ventanas[0]!.dibujo.escala))] as const] : [])));
  const cadena = rs.find((r) => r.cota!.cadena.length >= 3 && Math.abs(r.cota!.u[0]) > 0.99)!;

  it("a través va toda su línea; a lo largo, sólo su cifra", () => {
    const m = moverCota(undefined, cadena, [0, 10]);
    expect(Object.keys(m).sort()).toEqual([...cadena.cota!.cadena].sort());
    const [a, b] = [cotas(l0), cotas(ver(con({ movidos: m }), l0.id))];
    const k = mPorMm(l0.ventanas[0]!.dibujo.escala);
    for (const [clave, x] of a) {
      const y = b.get(clave)!;
      const suya = cadena.cota!.cadena.includes(clave);
      // (hacia abajo en la pantalla, hacia abajo en el plano)
      expect(y.p[1] - x.p[1]).toBeCloseTo(suya ? -10 * k : 0, 9);
      expect(y.p[0]).toBeCloseTo(x.p[0], 9);
      expect(y.texto.texto).toBe(x.texto.texto);
      expect(y.texto.p[1] - x.texto.p[1]).toBeCloseTo(suya ? -10 * k : 0, 9);
    }
    const n = moverCota(undefined, cadena, [6, 0.4]);
    expect(Object.keys(n)).toEqual([cadena.clave]);
    const c = cotas(ver(con({ movidos: n }), l0.id)).get(cadena.clave)!;
    expect(c.p).toEqual(a.get(cadena.clave)!.p);
    expect(c.texto.p[0] - a.get(cadena.clave)!.texto.p[0]).toBeCloseTo(6 * k, 9);
  });
  it("vuelve entera a su sitio, y lo demás del plano no cambia", () => {
    const m = moverCota({ otra: [1, 1] }, cadena, [0, 10]);
    expect(moverCota(m, cadena, null)).toEqual({ otra: [1, 1] });
    expect(dxfLaminas(con({ movidos: { "replanteo-PB|cota|no está": [5, 5] } }).laminas)).toBe(dxfLaminas(base.laminas));
  });
});

describe("mover vistas y cuadros por su lámina", () => {
  it("cada una se nombra distinto, y dos iguales no comparten nombre", () => {
    const j = juegoPlanos({ ...P, planos: { detalles: TODOS } }, { consultas: consultasDePrueba(P.modelo) });
    const claves = j.laminas.flatMap((l) => bloquesLamina(l).map((b) => b.clave));
    expect(new Set(claves).size).toBe(claves.length);
    expect(new Set(j.laminas.map((l) => l.id)).size).toBe(j.laminas.length);
  });
  it("la vista y el cuadro van adonde se dejan, sin salirse de la hoja, y nada más se mueve", () => {
    const l0 = ver(base, "detalles-1");
    const bs = bloquesLamina(l0);
    const [v, c] = [bs.find((b) => b.tipo === "vista")!, bs.find((b) => b.tipo === "cuadro")!];
    const movidos = moverRotulo(moverRotulo(undefined, v.clave, [3, 4]), c.clave, [-9000, 5]);
    const l = ver(con({ movidos }), l0.id);
    const hechos = new Map(bloquesLamina(l).map((b) => [b.clave, b.caja]));
    expect(hechos.get(v.clave)!.map((x, i) => x - v.caja[i]!)).toEqual([3, 4, 3, 4].map((x) => expect.closeTo(x, 1)));
    expect(hechos.get(c.clave)![0]).toBeCloseTo(20, 1);
    for (const b of bs) if (b !== v && b !== c) expect(hechos.get(b.clave)).toEqual(b.caja);
    // El cuadro acaba encima de las vistas: se dice
    expect(l.avisos.join(" ")).toMatch(/pisa otra vista/);
    expect(textos(l).length).toBe(textos(l0).length);
  });
  it("una planta se mueve dentro de su hueco", () => {
    const l0 = ver(base, "replanteo-PB");
    const b = bloquesLamina(l0).find((x) => x.clave === "vista|replanteo-PB")!;
    const l = ver(con({ movidos: { [b.clave]: [500, 0] } }), l0.id);
    const c = bloquesLamina(l).find((x) => x.clave === b.clave)!.caja;
    expect(c[2]).toBeCloseTo(b.limite[2], 1);
    expect(c[2] - c[0]).toBeCloseTo(b.caja[2] - b.caja[0], 1);
    expect(l.ventanas[0]!.rect).toEqual(l0.ventanas[0]!.rect);
    expect(b.vista).toBeUndefined();
  });
});

describe("pasar una vista a otra lámina", () => {
  const de = (j: { laminas: Lamina[] }) => j.laminas.filter((l) => l.tipo === "detalles");
  const l0 = de(base)[0]!;
  const v = bloquesLamina(l0).find((b) => b.vista)!;
  const donde = (j: { laminas: Lamina[] }, dibujo: string) => j.laminas.find((l) => l.ventanas.some((x) => x.dibujo.id === dibujo))?.id;
  const dibujo = v.vista!.split("|")[1]!;

  it("a una nueva: la lleva, se numera y sale en el índice; y vuelve a la suya", () => {
    const d = destinosVista(base.laminas, l0)!;
    expect(d.nueva).toBe("detalles+1");
    expect(d.ids).toEqual(de(base).slice(1).map((l) => l.id));
    const p = pasarVista({ movidos: { [v.clave]: [5, 5], x: [1, 1] } }, v.vista!, d.nueva);
    expect(p).toEqual({ vistas: { [v.vista!]: "detalles+1" }, movidos: { x: [1, 1] } });
    const j = con(p);
    expect(donde(j, dibujo)).toBe("detalles+1");
    expect(j.laminas.length).toBe(base.laminas.length + 1);
    expect(j.laminas.map((l) => l.numero)).toEqual(j.laminas.map((_, i) => `E-${String(i + 1).padStart(2, "0")}`));
    const nueva = ver(j, "detalles+1");
    expect(textos(j.laminas[0]!).map((t) => t.texto)).toContain(nueva.numero);
    expect(svgLamina(nueva)).toContain("Detalles constructivos");
    // Cada detalle, una vez
    const todos = (x: { laminas: Lamina[] }) => de(x).flatMap((l) => l.ventanas.map((y) => y.dibujo.id)).sort();
    expect(todos(j)).toEqual(todos(base));
    expect(pasarVista(p, v.vista!, null)).toEqual({ vistas: {}, movidos: { x: [1, 1] } });
  });
  it("si no cabe en la elegida, se queda en la suya y se dice", () => {
    const llena = de(base).find((l) => l.id !== l0.id)!;
    // Todas las de la primera, a la segunda: alguna no cabe
    const vistas = Object.fromEntries(bloquesLamina(l0).filter((b) => b.vista).map((b) => [b.vista!, llena.id]));
    const j = con({ vistas });
    const quedan = de(j).find((l) => l.id === l0.id);
    expect(!!quedan).toBe(j.avisos.some((a) => /no cabe en la lámina a la que se ha pasado/.test(a)));
    for (const l of de(j)) for (const [i, a] of l.ventanas.entries()) for (const b of l.ventanas.slice(i + 1)) expect(a.rect[0] >= b.rect[0] + b.rect[2] || b.rect[0] >= a.rect[0] + a.rect[2] || a.rect[1] >= b.rect[1] + b.rect[3] || b.rect[1] >= a.rect[1] + a.rect[3]).toBe(true);
  });
  it("lo que apunta a una lámina que no existe no cambia nada", () => {
    expect(dxfLaminas(con({ vistas: { [v.vista!]: "detalles-99", "alzados|no": "alzados+1" } }).laminas)).toBe(dxfLaminas(base.laminas));
  });
  it("un pórtico se lleva sus secciones y sus vigas", () => {
    const consultas = consultasDePrueba(P.modelo);
    const armar = (planos: PlanosProyecto) => juegoPlanos({ ...ARMADO, planos }, { consultas, borrador: { "viga V1": ["No cumple."] } });
    const vigas = Object.fromEntries((P.modelo.vigas ?? []).map((x) => { const r = consultas.viga(x.id); return [x.id, r.valido ? r.valor.vanos.map(() => ({ inferior: { n: 2, diametro: 16 }, superior: { n: 2, diametro: 12 }, cercos: { diametro: 8, separacion: 150 } })) : []]; }));
    const ARMADO = { ...P, armado: { vigas } } as ProyectoPlanos;
    const a = armar({});
    const suya = a.laminas.find((l) => l.tipo === "porticos" && l.porticos!.some((x) => x.vanos.some((y) => y.viga === "V1")))!;
    const portico = suya.porticos!.find((x) => x.vanos.some((y) => y.viga === "V1"))!;
    const vista = `porticos|portico-${portico.id.replace("/", "-")}`;
    expect(bloquesLamina(suya).some((b) => b.vista === vista)).toBe(true);
    const b = armar({ vistas: { [vista]: "porticos+1" } });
    const nueva = b.laminas.find((l) => l.id === "porticos+1")!;
    expect(nueva.porticos!.map((x) => x.id)).toEqual([portico.id]);
    expect(nueva.ventanas.some((x) => /^secciones-/.test(x.dibujo.id))).toBe(true);
    // El borrador es de la lámina que lleva la viga que no cumple
    expect(nueva.borrador.join(" ")).toMatch(/V1/);
    expect(b.laminas.find((l) => l.id === suya.id)?.borrador.join(" ") ?? "").not.toMatch(/V1\b/);
    // Y el replanteo dice dónde está
    const papel = b.laminas.find((l) => l.id === `replanteo-${portico.id.split("/")[0]}`)!.papel.flatMap((x) => (x.tipo === "texto" ? [x.texto] : [])).join(" ");
    expect(papel).toContain(nueva.numero);
  });
});

it("el primer hueco libre: arriba y a la izquierda, sin pisar y sin salirse", () => {
  const a = { x: 0, y: 0, ancho: 40, alto: 20 };
  expect(sitioLibre([], 10, 10, 100, 50, 5)).toEqual({ x: 0, y: 0 });
  expect(sitioLibre([a], 50, 10, 100, 50, 5)).toEqual({ x: 45, y: 0 });
  expect(sitioLibre([a], 60, 10, 100, 50, 5)).toEqual({ x: 0, y: 25 });
  expect(sitioLibre([a], 60, 30, 100, 50, 5)).toBeNull();
});
