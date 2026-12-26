/** PL5 (`docs/fem3d/planos.md` §14.3): los rótulos movidos y las láminas quitadas. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MARCA_NUMERO, moverRotulo, rotulosLamina } from "./ajustes.ts";
import { limpiarPlanos, type PlanosProyecto } from "./datos.ts";
import { enPapel, type Lamina, type TextoPlano } from "./dibujo.ts";
import { dxfLaminas } from "./dxf.ts";
import { juegoPlanos, type ProyectoPlanos } from "./juego.ts";
import { consultasDePrueba } from "../pruebas/armadoDePrueba.ts";
import { svgLamina } from "./svg.ts";

const leer = (n: string) => JSON.parse(readFileSync(`validacion/ejemplos/app/${n}.json`, "utf8")) as ProyectoPlanos;
const P = leer("muestrario");
const con = (planos: PlanosProyecto, p = P) => juegoPlanos({ ...p, planos: { ...p.planos, ...planos } });
const textos = (l: Lamina): TextoPlano[] => enPapel(l).flatMap((g) => g.primitivas.flatMap((q) => (q.tipo === "texto" ? [q] : [])));
const clave = (l: string, id: string) => `${l}|${JSON.stringify({ tipo: "pieza", id })}`;

describe("mover un rótulo", () => {
  const base = con({});
  const l0 = base.laminas.find((l) => l.id === "replanteo-PB")!;
  const c = rotulosLamina(l0).find((r) => r.clave.startsWith(l0.id) && r.clave.includes('"P1"'))!;

  it("el nombre de un pilar y su sección van juntos, y se nombran por la pieza", () => {
    expect(c.clave).toBe(clave(l0.id, "P1"));
    expect(c.cajas.length).toBeGreaterThanOrEqual(2);
  });

  it("se mueve lo dicho y nada más, y lejos lleva una línea a su sitio", () => {
    const l = con({ movidos: { [c.clave]: [12, -5] } }).laminas.find((x) => x.id === l0.id)!;
    const [a, b] = [textos(l0), textos(l)];
    expect(b.length).toBe(a.length);
    a.forEach((t, i) => {
      const suyo = t.rotulo === c.clave;
      expect(b[i]!.texto).toBe(t.texto);
      expect(b[i]!.p[0] - t.p[0]).toBeCloseTo(suyo ? 12 : 0, 6);
      expect(b[i]!.p[1] - t.p[1]).toBeCloseTo(suyo ? -5 : 0, 6);
    });
    const lineas = (x: Lamina) => x.ventanas[0]!.dibujo.primitivas.filter((q) => q.tipo === "linea").length;
    expect(lineas(l) - lineas(l0)).toBe(1);
    // Cerca, sin línea
    expect(lineas(con({ movidos: { [c.clave]: [3, 0] } }).laminas.find((x) => x.id === l0.id)!)).toBe(lineas(l0));
  });

  it("el número de un pórtico va con el nombre de su viga, y con su recuadro", () => {
    const q = consultasDePrueba(P.modelo);
    const [a, b] = [{}, { movidos: { [clave(l0.id, "V1")]: [0, 9] as [number, number] } }].map((x) => juegoPlanos({ ...P, planos: x }, { consultas: q }).laminas.find((l) => l.id === l0.id)!);
    const suyos = textos(a!).filter((t) => t.rotulo === clave(l0.id, "V1"));
    expect(suyos.map((t) => /^\d+$/.test(t.texto)).sort()).toEqual([false, true]);
    // Se mueven los dos textos y el recuadro, y hay una línea más
    const de = (l: Lamina) => l.ventanas[0]!.dibujo.primitivas.filter((x) => x.de?.tipo === "pieza" && x.de.id === "V1");
    const quietas = new Set(de(a!).map((x) => JSON.stringify(x)));
    expect(de(b!).filter((x) => !quietas.has(JSON.stringify(x))).map((x) => x.tipo).sort()).toEqual(["linea", "linea", "texto", "texto"]);
  });

  it("sigue movido si la obra cambia, y sobra si la pieza se borra", () => {
    const movidos = { [c.clave]: [12, -5] as [number, number] };
    const otra = { ...P, modelo: { ...P.modelo, pilares: P.modelo.pilares!.filter((x) => x.id !== "P2") } };
    const sitio = (j: { laminas: Lamina[] }) => textos(j.laminas.find((x) => x.id === l0.id)!).find((t) => t.rotulo === c.clave)!.p;
    const [s0, s1] = [sitio(con({}, otra)), sitio(con({ movidos }, otra))];
    expect(s1[0] - s0[0]).toBeCloseTo(12, 6);
    const sin = { ...P, modelo: { ...P.modelo, pilares: P.modelo.pilares!.filter((x) => x.id !== "P1") } };
    expect(dxfLaminas(con({ movidos }, sin).laminas)).toBe(dxfLaminas(con({}, sin).laminas));
  });

  it("los movimientos se suman, y a menos de tres décimas vuelve a su sitio", () => {
    const uno = moverRotulo(undefined, "a", [5, 2]);
    expect(uno).toEqual({ a: [5, -2] });
    expect(moverRotulo(uno, "a", [1, 1])).toEqual({ a: [6, -3] });
    expect(moverRotulo(uno, "a", [-5, -2.1])).toEqual({});
    expect(moverRotulo({ ...uno, b: [1, 1] }, "a", null)).toEqual({ b: [1, 1] });
    expect(limpiarPlanos({ movidos: {}, quitadas: [] })).toBeUndefined();
  });
});

describe("quitar láminas", () => {
  const base = con({});

  it("las demás se numeran seguidas, y el índice es el suyo", () => {
    const id = base.laminas[2]!.id;
    const j = con({ quitadas: [id, "una-que-no-esta"] });
    expect(j.laminas.map((l) => l.id)).toEqual(base.laminas.filter((l) => l.id !== id).map((l) => l.id));
    expect(j.laminas.map((l) => l.numero)).toEqual(j.laminas.map((_, i) => `E-0${i + 1}`));
    expect(j.quitadas).toEqual([{ id, titulo: base.laminas[2]!.titulo }]);
    const t = textos(j.laminas[0]!).map((x) => x.texto);
    expect(t).not.toContain(base.laminas[2]!.titulo);
    expect(t.filter((x) => /^E-\d\d$/.test(x)).length).toBe(j.laminas.length + 1);
    for (const l of j.laminas) expect(svgLamina(l) + l.titulo + l.avisos.join() + j.avisos.join(), l.numero).not.toContain(MARCA_NUMERO);
    expect(dxfLaminas(j.laminas)).not.toContain(MARCA_NUMERO);
  });

  it("el plano guía de una planta en zonas no cita la que falta", () => {
    // En un A3 a 1:50 la planta va en zonas
    const planos: PlanosProyecto = { formato: "A3", escala: 50 };
    const z = con(planos).laminas.filter((l) => l.tipo === "replanteo" && /zona \d+ de/.test(l.titulo));
    expect(z.length).toBeGreaterThan(2);
    const j = con({ ...planos, quitadas: [z[1]!.id] });
    const l = j.laminas.find((x) => x.id === z[0]!.id)!;
    const t = textos(l).map((x) => x.texto);
    expect(t).toContain("—");
    expect(t).toContain(j.laminas.find((x) => x.id === z[2]!.id)!.numero);
  });

  it("sin nada que ajustar, el juego de siempre", () => {
    expect(dxfLaminas(con({ quitadas: [], movidos: {} }).laminas)).toBe(dxfLaminas(base.laminas));
  });
});
