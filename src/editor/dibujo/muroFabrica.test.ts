/** La herramienta «Fábrica» y su tabla (`docs/fem3d/fabrica.md` §14). */
import { describe, expect, it } from "vitest";
import type { Proyecto } from "../../agente/proyecto.ts";
import type { ModeloFisico, Vec2 } from "../../compilador/fisico.ts";
import { compilar } from "../../compilador/compilar.ts";
import { escribirFila, filas } from "../edicion.ts";
import { aplicar } from "../operaciones.ts";
import { proyectoNuevo } from "../plantilla.ts";
import { renumerar } from "../renumerar.ts";
import { DEF_TABLAS, contexto, tablaDeObjeto } from "../tablas.ts";
import { transformar } from "../transformar.ts";
import { indiceEnganches } from "./enganches.ts";
import { ESTADO_INICIAL, faltaPlantilla, paso, type Evento, type NombreHerramienta, type Plantillas } from "./herramientas.ts";
import { espesoresFabrica, fabricaEfectiva, materialFabrica, parPara, type PlantillaMuroFabrica } from "./muroFabrica.ts";

const base = (): Proyecto => proyectoNuevo("fábrica");
const punto = (p: Vec2): Evento => ({ tipo: "punto", p });

function dibujar(p: Proyecto, t: PlantillaMuroFabrica, ps: Vec2[], planta = "N1", h: NombreHerramienta = "muroFabrica"): Proyecto {
  let q = p;
  let e = ESTADO_INICIAL;
  for (const ev of [...ps.map(punto), { tipo: "terminar" } as Evento]) {
    const plantillas: Plantillas = { pilar: {}, viga: {}, muro: { espesor: 0.25, material: p.modelo.materiales[0]!.id }, muroFabrica: fabricaEfectiva(q.modelo, t), cargas: { caso: "G" } };
    const r = paso(h, e, ev, { modelo: q.modelo, planta, indice: indiceEnganches(q.modelo, planta), plantillas, ...(q.armado ? { armado: q.armado } : {}) });
    if (r.error) throw new Error(r.error);
    e = r.estado;
    if (r.hecho) {
      const a = aplicar(q, r.hecho.operacion);
      if (!a.ok) throw new Error(a.errores.map((x) => x.mensaje).join(" "));
      q = a.proyecto;
    }
  }
  return q;
}
const muros = (p: Proyecto) => p.modelo.muros ?? [];

describe("dibujar un muro de fábrica", () => {
  it("el primero crea su material y sus datos en el mismo paso; el segundo lo reutiliza", () => {
    const a = dibujar(base(), { entrega: 160, interior: true }, [[0, 0], [5, 0]]);
    expect(muros(a)).toEqual([{ id: "MF1", puntos: [[0, 0], [5, 0]], desde: a.modelo.plantas.at(-1)!.id, hasta: "N1", espesor: 0.24, material: "LP-fk4" }]);
    expect(a.modelo.materiales.at(-1)).toEqual({ id: "LP-fk4", tipo: "fabrica", pieza: "perforado", fb: 10, fm: 5 });
    expect(a.armado?.fabrica).toEqual({ MF1: { entrega: 160, interior: true } });
    const b = dibujar(a, {}, [[0, 4], [5, 4]]);
    expect(muros(b).map((m) => [m.id, m.material])).toEqual([["MF1", "LP-fk4"], ["MF2", "LP-fk4"]]);
    expect(b.modelo.materiales).toEqual(a.modelo.materiales);
    // Sin datos, nada escrito
    expect(b.armado?.fabrica?.MF2).toBeUndefined();
  });

  it("no toma ni deja nada al muro de hormigón, que se sigue llamando M", () => {
    const a = dibujar(dibujar(base(), {}, [[0, 0], [5, 0]]), {}, [[0, 4], [5, 4]], "N1", "muro");
    expect(muros(a).map((m) => m.id)).toEqual(["MF1", "M1"]);
    expect(a.modelo.materiales.find((m) => m.id === muros(a)[1]!.material)!.tipo).toBe("hormigon");
  });

  it("si arranca de una planta que no es la más baja, nace sobre otra pieza", () => {
    const p = base();
    const [arriba, media] = [p.modelo.plantas.at(-3), p.modelo.plantas.at(-2)];
    if (!arriba || !media) return;
    expect(muros(dibujar(p, { desde: media.id }, [[0, 0], [5, 0]], arriba.id))[0]!.base).toBe("ninguno");
    expect(muros(dibujar(p, { desde: media.id, apeado: false }, [[0, 0], [5, 0]], arriba.id))[0]!.base).toBeUndefined();
  });

  it("dice qué le falta", () => {
    const m = base().modelo;
    const falta = (t: PlantillaMuroFabrica) => faltaPlantilla("muroFabrica", m, { pilar: {}, viga: {}, muroFabrica: fabricaEfectiva(m, t) });
    expect(falta({})).toBeNull();
    expect(falta({ espesor: 0 })).toMatch(/espesor/);
    expect(falta({ entrega: 900 })).toMatch(/Propiedades/);
  });

  it("los pares de la tabla y los espesores de cada pieza; una fk escrita igual a la de la tabla no hace otro material", () => {
    const m = base().modelo;
    for (const pieza of ["macizo-junta-delgada", "macizo", "perforado", "bloque-aligerado", "bloque-hueco"] as const) {
      const [fb, fm] = parPara(pieza, 10, 5);
      expect(materialFabrica(m, { pieza, fb, fm }), pieza).not.toBeNull();
      expect(espesoresFabrica(pieza).every(([e]) => e >= 0.115), pieza).toBe(true);
    }
    expect(materialFabrica(m, { pieza: "perforado", fb: 10, fm: 5, fk: 4 })!.material.fk).toBeUndefined();
    expect(materialFabrica(m, { pieza: "perforado", fb: 10, fm: 5, fk: 5.5 })!.material).toMatchObject({ id: "LP-fk5.5", fk: 5.5 });
  });
});

describe("su tabla, aparte de la de los de hormigón", () => {
  const p = dibujar(dibujar(base(), {}, [[0, 0], [5, 0]]), {}, [[0, 4], [5, 4]], "N1", "muro");

  it("cada muro sale en una y sólo en una, y sus materiales son los suyos", () => {
    expect(filas(p.modelo, "muros").map((f) => f.id)).toEqual(["M1"]);
    expect(filas(p.modelo, "murosFabrica").map((f) => f.id)).toEqual(["MF1"]);
    expect([tablaDeObjeto(p.modelo, "M1"), tablaDeObjeto(p.modelo, "MF1")]).toEqual(["muros", "murosFabrica"]);
    const de = (t: "muros" | "murosFabrica") => DEF_TABLAS[t].columnas.find((c) => c.clave === "material")!.opciones!(contexto(p.modelo)).map((o) => o.valor);
    expect(de("murosFabrica")).toEqual(["LP-fk4"]);
    expect(de("muros")).not.toContain("LP-fk4");
  });

  it("una fila nueva se llama MF y el siguiente de hormigón, M", () => {
    const a = escribirFila(p, "murosFabrica", null, { puntos: "0 8; 5 8", desde: p.modelo.plantas.at(-1)!.id, hasta: "N1", espesor: "0,24", material: "LP-fk4" });
    if (!a.ok) throw new Error(a.errores.map((x) => x.mensaje).join(" "));
    expect(muros(a.proyecto).at(-1)!.id).toBe("MF2");
  });

  it("copiar conserva su nombre y «Renumerar» lleva las dos cuentas", () => {
    const r = transformar(p.modelo, ["MF1", "M1"], { tipo: "mover", de: [0, 0], a: [0, 10] }, { copiar: true });
    if (!r.ok) throw new Error("no copia");
    const a = aplicar(p, r.operacion);
    if (!a.ok) throw new Error("no se aplica");
    expect(muros(a.proyecto).map((m) => m.id).sort()).toEqual(["M1", "M2", "MF1", "MF2"]);
    const b = renumerar(a.proyecto.modelo);
    expect(b.modelo.muros!.map((m) => m.id).sort()).toEqual(["M1", "M2", "MF1", "MF2"]);
    // Con los nombres de antes (todos M), los de fábrica pasan a los suyos
    const c = renumerar({ ...p.modelo, muros: muros(p).map((m, k) => ({ ...m, id: `M${k + 1}` })) });
    expect(c.modelo.muros!.map((m) => m.id).sort()).toEqual(["M1", "MF1"]);
  });

  it("es el mismo modelo que escrito a mano en la colección de los muros", () => {
    const a = compilar(p.modelo);
    const mano: ModeloFisico = JSON.parse(JSON.stringify({ ...p.modelo, muros: [...muros(p)] }));
    const b = compilar(mano);
    expect(a.huella).toBe(b.huella);
  });
});
