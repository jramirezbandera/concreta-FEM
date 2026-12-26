/** Fase PL, PL8 (`docs/fem3d/planos.md` §18): los alzados por ejes. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Proyecto } from "../agente/proyecto.ts";
import { aplicar } from "../editor/operaciones.ts";
import { anadirLinea, cambiarAlzado, cantoVisto, dibujoAlzado, enLamina, listaAlzados, puntoTrazado, type AlzadoListado } from "./alzados.ts";
import { limpiarPlanos } from "./datos.ts";
import { cajaDe, type Primitiva } from "./dibujo.ts";
import { motivosBorrador } from "./estado.ts";
import { juegoPlanos } from "./juego.ts";

const leer = (n: string) => JSON.parse(readFileSync(new URL(`../../validacion/ejemplos/app/${n}.json`, import.meta.url), "utf8")) as Proyecto;
const madera = leer("madera");
const acero = leer("1022");
const eje = (p: Proyecto, id: string): AlzadoListado => listaAlzados(p.modelo, p.planos?.alzados).find((x) => x.id === id)!;
type Linea = Extract<Primitiva, { tipo: "linea" }>;
const lineas = (ps: readonly Primitiva[], id: string) => ps.filter((q): q is Linea => q.tipo === "linea" && q.capa !== "simbolos" && q.de?.tipo === "pieza" && q.de.id === id);
const textos = (ps: readonly Primitiva[]) => ps.flatMap((q) => (q.tipo === "texto" ? [q.texto] : []));

describe("cuáles salen", () => {
  it("los ejes con diagonales y los pórticos de acero o de madera, con su motivo; los demás se añaden", () => {
    const l = listaAlzados(madera.modelo, undefined);
    expect(l.filter((x) => x.puesto).map((x) => x.id)).toEqual(["1", "4", "A", "B", "C"]);
    expect(l.find((x) => x.id === "1")!.motivo).toMatch(/^Diagonales D0-O1/);
    expect(l.find((x) => x.id === "B")!.motivo).toMatch(/^Pórtico de VX2-1/);
    expect(l.find((x) => x.id === "2")).toMatchObject({ motivo: null, puesto: false });
    // Un edificio de hormigón, ninguno
    expect(listaAlzados(leer("vivienda").modelo, undefined).filter((x) => x.puesto)).toEqual([]);
  });

  it("dos ejes casi juntos con las mismas piezas no salen los dos", () => {
    const m = structuredClone(madera.modelo);
    m.ejes = [
      { id: "A", desde: [-1, 0], hasta: [13, 0] },
      { id: "A2", desde: [-1, 0.1], hasta: [13, 0.1] },
    ];
    expect(listaAlzados(m, undefined).map((x) => x.puesto)).toEqual([true, false]);
  });

  it("se guarda sólo lo que se aparta de lo que toca, y la ida y vuelta no deja nada", () => {
    const l = listaAlzados(madera.modelo, undefined);
    const [toca, no] = [l.find((x) => x.id === "1")!, l.find((x) => x.id === "2")!];
    let a = cambiarAlzado(cambiarAlzado(undefined, toca, false), no, true);
    expect(limpiarPlanos({ alzados: a })).toEqual({ alzados: { quitados: ["1"], anadidos: ["2"] } });
    expect(listaAlzados(madera.modelo, a).filter((x) => x.puesto).map((x) => x.id)).toEqual(["2", "4", "A", "B", "C"]);
    a = cambiarAlzado(cambiarAlzado(a, toca, true), no, false);
    expect(limpiarPlanos({ alzados: a })).toBeUndefined();
    a = anadirLinea(anadirLinea(a, [2, -1], [2, 8]), [0, 0], [4, 4]);
    expect(a.lineas!.map((x) => x.id)).toEqual(["S1", "S2"]);
    a = cambiarAlzado(a, listaAlzados(madera.modelo, a).find((x) => x.id === "S1")!, false);
    expect(anadirLinea(a, [1, 0], [1, 5]).lineas!.map((x) => x.id)).toEqual(["S2", "S1"]);
  });

  it("el proyecto rechaza una línea sin largo o repetida", () => {
    const con = (lineas: { id: string; desde: [number, number]; hasta: [number, number] }[]) => aplicar(madera, { op: "planos", planos: { alzados: { lineas } } }).ok;
    expect(con([{ id: "S1", desde: [0, 0], hasta: [0, 5] }])).toBe(true);
    expect(con([{ id: "S1", desde: [0, 0], hasta: [0, 0.01] }])).toBe(false);
    expect(con([{ id: "S1", desde: [0, 0], hasta: [0, 5] }, { id: "S1", desde: [1, 0], hasta: [1, 5] }])).toBe(false);
  });
});

describe("el dibujo", () => {
  const d = dibujoAlzado(madera.modelo, eje(madera, "1"), 50)!;
  const ps = d.dibujo.primitivas;

  it("cada pilar en su sitio, con su ancho y de su arranque a su cabeza", () => {
    // El eje 1 va de P1 (A) a P9 (C), a 3,50 y 7,00 m
    const caja = (id: string): number[] => cajaDe(lineas(ps, id).flatMap((q) => q.puntos));
    const cajas = [caja("P1"), caja("P5"), caja("P9")] as const;
    const [c1, c5, c9] = cajas;
    for (const c of cajas) expect(c[2]! - c[0]!).toBeCloseTo(0.18, 9);
    expect(c5[0]! - c1[0]!).toBeCloseTo(3.5, 9);
    expect(c9[0]! - c1[0]!).toBeCloseTo(7, 9);
    expect([c1[1], c1[3], c5[3]!].map((z) => Math.round(z! * 1e3) / 1e3)).toEqual([0, 5.6, 6.825]);
  });

  it("nada asoma de la pieza en que acaba: ni por encima de la cumbrera, ni bajo el arranque, ni sobre las vigas", () => {
    const z = [...d.piezas.vigas, ...d.piezas.barras].flatMap((id) => lineas(ps, id).flatMap((q) => q.puntos.map((v) => v[1])));
    expect(Math.max(...z)).toBeLessThanOrEqual(6.825 + 1e-9);
    expect(Math.min(...z)).toBeGreaterThanOrEqual(-1e-9);
    // Las de la planta baja acaban bajo la viga de la planta primera
    for (const id of ["D0-O1", "D0-O2"]) expect(cajaDe(lineas(ps, id).flatMap((q) => q.puntos))[3]).toBeCloseTo(3 - 0.24, 9);
  });

  it("cada pieza lleva su nombre y su sección, y las cotas dicen lo que miden", () => {
    for (const t of ["D1-O1 14×14", "VY1-1 12×24", "P5 18×18", "+3,00", "±0,00", "Punto más alto", "Alzado por el eje 1"]) expect(textos(ps)).toContain(t);
    const cotas = ps.filter((q) => q.tipo === "cota");
    expect(cotas.length).toBeGreaterThanOrEqual(6);
    for (const c of cotas) if (c.tipo === "cota") expect(Number(c.texto.replace(",", "."))).toBeCloseTo(Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]), 3);
  });

  it("un pilar que cambia de sección lleva un rótulo por cada una", () => {
    const t = textos(dibujoAlzado(acero.modelo, eje(acero, "1"), 100)!.dibujo.primitivas);
    for (const s of ["HEB500", "HEB450", "HEB400"]) expect(t.filter((x) => x === `izquierda-A ${s}`)).toHaveLength(1);
  });

  it("dibujado al revés, el mismo alzado", () => {
    const m = structuredClone(madera.modelo);
    const l = (desde: [number, number], hasta: [number, number]) => dibujoAlzado(m, { id: "S1", nombre: "Línea S1", motivo: null, puesto: true, linea: { id: "S1", desde, hasta } }, 50)!.ancho;
    expect(l([0, 0], [12, 0])).toBeCloseTo(l([12, 0], [0, 0]), 9);
  });

  it("una línea que sólo cruza vigas las da cortadas, con los ejes que lleva", () => {
    const x: AlzadoListado = { id: "S1", nombre: "Línea S1", motivo: null, puesto: true, linea: { id: "S1", desde: [2, -1], hasta: [2, 8] } };
    const s = dibujoAlzado(madera.modelo, x, 50)!;
    expect(s.simbolos.has("cortada")).toBe(true);
    expect(s.piezas.pilares.size).toBe(0);
    const t = textos(s.dibujo.primitivas);
    for (const v of ["VX2-1 18×40", "A", "B", "C", "Alzado por la línea S1"]) expect(t).toContain(v);
    expect(dibujoAlzado(madera.modelo, { ...x, linea: { id: "S1", desde: [200, 0], hasta: [200, 5] } }, 50)).toBeNull();
  });

  it("el canto visto de una sección girada", () => {
    const s = { id: "s", material: "m", forma: "rectangular", b: 0.1, h: 0.3 } as const;
    expect(cantoVisto(s, 0)).toBeCloseTo(0.3, 12);
    expect(cantoVisto(s, 90)).toBeCloseTo(0.1, 12);
  });
});

describe("las láminas", () => {
  for (const n of ["madera", "1022"]) {
    it(`${n}: los alzados en sus láminas, sin rótulos que se pisen, y se quitan y se ponen`, () => {
      const p = leer(n);
      const j = juegoPlanos(p);
      const suyas = j.laminas.filter((l) => l.tipo === "alzados");
      expect(suyas.length).toBeGreaterThan(0);
      expect(suyas.flatMap((l) => l.avisos)).toEqual([]);
      const puestos = j.alzados.filter((x) => x.puesto);
      expect(suyas.reduce((s, l) => s + l.ventanas.length, 0)).toBe(puestos.length);
      for (const x of puestos) expect(suyas.map((l) => l.id)).toContain(x.lamina!.id);
      const quitados = puestos.map((x) => x.id);
      expect(juegoPlanos({ ...p, planos: { alzados: { quitados } } }).laminas.filter((l) => l.tipo === "alzados")).toEqual([]);
    });
  }

  it("una diagonal que no cumple deja en borrador su lámina, y sólo la suya", () => {
    const parte = { pieza: "D0-O1", parte: "D0-O1", origen: "madera", cumple: false, pendientes: [] };
    const borrador = motivosBorrador(madera.modelo, madera.armado, { tipos: [{ tipo: "vigas", partes: [parte] }] } as unknown as Parameters<typeof motivosBorrador>[2]);
    const suyas = juegoPlanos(madera, { borrador }).laminas.filter((l) => l.tipo === "alzados");
    expect(suyas.map((l) => l.borrador)).toEqual([["No cumplen: D0-O1."], []]);
  });

  it("una línea sale marcada en todas las plantas y avisa de un eje que no existe", () => {
    const j = juegoPlanos({ ...madera, planos: { alzados: { anadidos: ["Z9"], lineas: [{ id: "S1", desde: [2, 1], hasta: [2, 3] }] } } });
    const plantas = j.laminas.filter((l) => l.tipo === "replanteo");
    for (const l of plantas) expect(textos(l.ventanas[0]!.dibujo.primitivas).filter((t) => t === "S1")).toHaveLength(2);
    expect(plantas.flatMap((l) => l.avisos)).toEqual([]);
    expect(j.avisos.some((a) => a.includes("Z9"))).toBe(true);
    expect(j.laminas.some((l) => l.titulo.includes("línea S1"))).toBe(true);
  });
});

describe("marcar la línea en la planta", () => {
  const v = { ventana: [20, 10, 220, 110] as [number, number, number, number], centro: [5, 4] as [number, number], k: 0.05, pilares: [[5, 4], [8, 4]] as [number, number][] };
  it("el punto del modelo, el pilar que está cerca y lo casi recto, recto", () => {
    expect(puntoTrazado([v], 160, 40, 2)).toEqual([7, 5]);
    expect(enLamina(v, [7, 5])).toEqual([160, 40]);
    expect(puntoTrazado([v], 121, 61, 2)).toEqual([5, 4]);
    expect(puntoTrazado([v], 150, 61, 2, [5, 4])![1]).toBe(4);
    expect(puntoTrazado([v], 5, 5, 2)).toBeNull();
  });
});
