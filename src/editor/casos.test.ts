/**
 * GE2 y GE3 (`docs/fem3d/gestores.md` §3.4 y §3.5), la parte pura:
 * - Los casos típicos son lo que se escribiría en la tabla Casos (la misma fila da el mismo objeto).
 * - El juego de hipótesis reutiliza lo que ya está (el peso propio, una acción igual) y crea lo demás
 *   con ids libres; el resultado genera las combinaciones CTE (el viento, una familia de cuatro).
 * - Añadir plantas encima o debajo deja las alturas y las cotas que da CYPECAD, en un paso.
 */
import { describe, expect, it } from "vitest";
import type { Proyecto } from "../agente/proyecto.ts";
import { generarCombinaciones, type CasoCarga } from "../combinaciones/generador.ts";
import { psiDe } from "../combinaciones/psi.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import { CASOS_TIPICOS, cargasEnPesoPropio, casosDelJuego, casoTipico, crearCasos, describirCaso, JUEGO_DEFECTO, psiCaso, separarPesoPropio } from "./casos.ts";
import { comoUna } from "./gestores.ts";
import { aplicar, type Operacion } from "./operaciones.ts";
import { insertarPlantas, plantasEdificio } from "./plantas.ts";
import { proyectoNuevo } from "./plantilla.ts";
import { referenciasRotas } from "./referencias.ts";
import { contexto, DEF_TABLAS } from "./tablas.ts";

const aplicado = (p: Proyecto, o: Operacion | readonly Operacion[]): Proyecto => {
  const r = aplicar(p, Array.isArray(o) ? comoUna(o) : (o as Operacion));
  if (!r.ok) throw new Error(r.errores.map((e) => e.mensaje).join("\n"));
  return r.proyecto;
};

describe("GE2: casos típicos", () => {
  it("cada típico es lo que da su fila en la tabla Casos", () => {
    const def = DEF_TABLAS.casos;
    const ctx = contexto(proyectoNuevo().modelo);
    for (const t of CASOS_TIPICOS) {
      const l = def.objeto(def.fila(t.caso as never, ctx), ctx);
      expect(l.ok ? l.objeto : l.errores, t.clave).toEqual(t.caso);
    }
  });

  it("el juego por defecto reutiliza G, CM y Q de la plantilla y crea el viento en cuatro direcciones", () => {
    const p = proyectoNuevo();
    const c = crearCasos(p.modelo, casosDelJuego(JUEGO_DEFECTO).map((t) => t.caso));
    expect(c.ok).toBe(true);
    if (!c.ok) return;
    expect(c.reutilizados).toEqual(["G", "CM", "Q"]);
    expect(c.nuevos).toEqual(["W+X", "W-X", "W+Y", "W-Y"]);
    expect(c.ids).toEqual(["G", "CM", "Q", "W+X", "W-X", "W+Y", "W-Y"]);
    const q = aplicado(p, c.operaciones);
    expect(referenciasRotas(q.modelo)).toEqual([]);
    // Un segundo juego igual no crea nada
    const otra = crearCasos(q.modelo, casosDelJuego(JUEGO_DEFECTO).map((t) => t.caso));
    expect(otra.ok && otra.operaciones).toEqual([]);

    // Las combinaciones CTE: en ninguna van dos vientos a la vez
    const casos: CasoCarga[] = q.modelo.casos!.map((x) => {
      const { psi, ...a } = x.accion!;
      return { ...a, ...(psi !== undefined ? { psi: psiDe(psi) } : {}), id: x.id };
    });
    const elu = generarCombinaciones(casos, { situaciones: ["ELU-PT"] });
    expect(elu.length).toBeGreaterThan(0);
    for (const k of elu) expect([3, 4, 5, 6].filter((i) => k.factores[i] !== 0).length).toBeLessThanOrEqual(1);
    expect(elu.some((k) => k.factores[3] !== 0)).toBe(true);
  });

  it("con todo: cargas muertas (la de la plantilla), nieve de altura y sismo; ids libres si el propuesto está cogido", () => {
    let p = proyectoNuevo();
    // Un pilar «EX» ocupa el id del sismo X: los ids son únicos en todo el modelo
    p = aplicado(p, [
      { op: "crear", coleccion: "secciones", objeto: { id: "P30x30", forma: "rectangular", b: 0.3, h: 0.3, material: "HA-30" } },
      { op: "crear", coleccion: "pilares", objeto: { id: "EX", x: 0, y: 0, desde: "Cim", hasta: "N1", seccion: "P30x30" } },
    ]);
    const j = { ...JUEGO_DEFECTO, cargasMuertas: true, uso: "C" as const, nieve: "mas-de-1000" as const, viento: false, sismo: true };
    const c = crearCasos(p.modelo, casosDelJuego(j).map((t) => t.caso));
    if (!c.ok) throw new Error(c.mensaje);
    expect(c.nuevos).toEqual(["QC", "S", "EX-2", "EY"]);
    expect(c.reutilizados).toEqual(["G", "CM"]);
    const q = aplicado(p, c.operaciones);
    expect(q.modelo.casos!.find((x) => x.id === "S")!.accion).toEqual({ tipo: "S", psi: "nieve-mas-de-1000", duracion: "media" });
    expect(q.modelo.casos!.find((x) => x.id === "EX-2")!.accion).toEqual({ tipo: "E", direccion: "X" });
  });

  it("el peso propio va a un caso: el típico G reutiliza el que lo lleve, aunque se llame de otra forma", () => {
    const p = aplicado(proyectoNuevo(), { op: "cambiar", coleccion: "casos", id: "G", objeto: { id: "PP", nombre: "Peso propio", pesoPropio: true, accion: { tipo: "G" } } });
    const c = crearCasos(p.modelo, [casoTipico("G")!.caso]);
    expect(c.ok && c.ids).toEqual(["PP"]);
  });

  it("describe cada caso en pocas palabras, con sus ψ", () => {
    const d = (k: string) => describirCaso(casoTipico(k)!.caso);
    expect(d("G")).toBe("G · peso propio");
    expect(d("CM")).toBe("G · permanente");
    expect(d("QA")).toBe("Q · uso A");
    expect(d("S1000")).toBe("S · nieve > 1000 m");
    expect(d("W-Y")).toBe("W · viento -Y · familia W");
    expect(d("EX")).toBe("E · sismo X");
    expect(describirCaso({ id: "X" })).toBe("sin acción: fuera de las combinaciones");
    expect(psiCaso(casoTipico("QA")!.caso)).toBe("0,7 / 0,5 / 0,3");
    expect(psiCaso(casoTipico("G")!.caso)).toBeNull();
  });
});

describe("GE3: añadir plantas", () => {
  const cotas = (p: Proyecto) => Object.fromEntries(p.modelo.plantas.map((x, i) => [x.id, cotasPlantas(p.modelo.plantas)[i]]));

  it("un proyecto que empieza: n plantas sobre la cimentación, la primera con su altura", () => {
    const p = proyectoNuevo();
    const r = plantasEdificio(p.modelo, { n: 4, alturaBaja: 4, altura: 3 });
    if (!r.ok) throw new Error(r.mensaje);
    expect(r.ids).toEqual(["N2", "N3", "N4"]);
    const q = aplicado(p, r.operacion);
    expect(q.modelo.plantas).toEqual(r.plantas);
    expect(cotas(q)).toEqual({ N4: 13, N3: 10, N2: 7, N1: 4, Cim: 0 });
    // Una sola, con la altura que ya tiene: nada que hacer; con otra, sólo la cimentación
    expect(plantasEdificio(p.modelo, { n: 1, alturaBaja: 3, altura: 3 }).ok).toBe(false);
    const s = plantasEdificio(p.modelo, { n: 1, alturaBaja: 3.5, altura: 3 });
    if (!s.ok) throw new Error(s.mensaje);
    expect(cotas(aplicado(p, s.operacion))).toEqual({ N1: 3.5, Cim: 0 });
    // Con más de dos plantas, no
    expect(plantasEdificio(q.modelo, { n: 2, alturaBaja: 3, altura: 3 }).ok).toBe(false);
  });

  it("encima de la de arriba: las nuevas encima, con su altura", () => {
    const p = proyectoNuevo();
    const r = insertarPlantas(p.modelo, { n: 2, altura: 3, donde: "encima", de: "N1" });
    if (!r.ok) throw new Error(r.mensaje);
    expect(r.ids).toEqual(["N2", "N3"]);
    const q = aplicado(p, r.operacion);
    expect(q.modelo.plantas).toEqual(r.plantas);
    expect(q.modelo.plantas.map((x) => [x.id, x.altura])).toEqual([["N3", null], ["N2", 3], ["N1", 3], ["Cim", 3]]);
    expect(cotas(q)).toEqual({ N3: 9, N2: 6, N1: 3, Cim: 0 });
  });

  it("encima de una intermedia: lo de encima sube n·h y conserva su altura", () => {
    const p = proyectoNuevo();
    const r = insertarPlantas(p.modelo, { n: 1, altura: 4, donde: "encima", de: "Cim", tipo: "sotano" });
    if (!r.ok) throw new Error(r.mensaje);
    const q = aplicado(p, r.operacion);
    expect(q.modelo.plantas).toEqual([{ id: "N1", altura: null }, { id: "N2", tipo: "sotano", altura: 3 }, { id: "Cim", altura: 4 }]);
    expect(q.modelo.plantas).toEqual(r.plantas);
  });

  it("debajo: entre ella y la de debajo, o debajo del todo", () => {
    const p = proyectoNuevo();
    const r = insertarPlantas(p.modelo, { n: 1, altura: 2.5, donde: "debajo", de: "N1", prefijo: "E" });
    if (!r.ok) throw new Error(r.mensaje);
    const q = aplicado(p, r.operacion);
    expect(q.modelo.plantas.map((x) => [x.id, x.altura])).toEqual([["N1", null], ["E1", 2.5], ["Cim", 3]]);
    expect(cotas(q)).toEqual({ N1: 5.5, E1: 3, Cim: 0 });
    const s = insertarPlantas(p.modelo, { n: 2, altura: 1, donde: "debajo", de: "Cim" });
    if (!s.ok) throw new Error(s.mensaje);
    const t = aplicado(p, s.operacion);
    expect(t.modelo.plantas.map((x) => [x.id, x.altura])).toEqual([["N1", null], ["Cim", 3], ["N2", 1], ["N3", 1]]);
    expect(t.modelo.plantas).toEqual(s.plantas);
  });

  it("lo que no vale se dice", () => {
    const m = proyectoNuevo().modelo;
    expect(insertarPlantas(m, { n: 0, altura: 3, donde: "encima", de: "N1" }).ok).toBe(false);
    expect(insertarPlantas(m, { n: 1, altura: 0, donde: "encima", de: "N1" }).ok).toBe(false);
    expect(insertarPlantas(m, { n: 1, altura: 3, donde: "encima", de: "N9" }).ok).toBe(false);
  });
});

describe("la tabla Casos: lo que pide cada acción", () => {
  const def = DEF_TABLAS.casos;
  const pide = (tipo: string) => def.columnas.map((c) => c.clave).filter((k) => def.aplica!(k, { tipo }));
  it("cada acción, sólo sus columnas; sin acción, ninguna de las combinaciones", () => {
    expect(pide("")).toEqual(["id", "nombre", "pesoPropio"]);
    expect(pide("G")).toEqual(["id", "nombre", "pesoPropio", "tipo", "permanente", "duracion"]);
    expect(pide("Q")).toEqual(["id", "nombre", "pesoPropio", "tipo", "psi", "familia", "duracion"]);
    expect(pide("W")).toEqual(["id", "nombre", "pesoPropio", "tipo", "psi", "familia", "direccion", "signo", "duracion"]);
    expect(pide("E")).toEqual(["id", "nombre", "pesoPropio", "tipo", "familia", "direccion", "duracion"]);
    expect(pide("N")).toEqual(["id", "nombre", "pesoPropio", "tipo", "direccion", "signo", "derivadoDe", "duracion"]);
    // Una familia ya escrita donde no vale se sigue viendo, para quitarla
    expect(def.aplica!("familia", { tipo: "G", familia: "f" })).toBe(true);
  });
  it("los típicos no llevan nada que su acción no pida", () => {
    const ctx = contexto(proyectoNuevo().modelo);
    for (const t of CASOS_TIPICOS) {
      const f = def.fila(t.caso as never, ctx);
      for (const c of def.columnas) if (f[c.clave]) expect(def.aplica!(c.clave, f), `${t.clave}: ${c.clave}`).toBe(true);
    }
  });
});

describe("el caso del peso propio, sólo del programa (2026-11-05)", () => {
  const conCargas = (casos: Proyecto["modelo"]["casos"]): Proyecto => {
    const p = proyectoNuevo();
    return {
      ...p,
      modelo: {
        ...p.modelo,
        casos,
        losas: [{ id: "L1", planta: "N1", contorno: [[0, 0], [4, 0], [4, 4], [0, 4]], espesor: 0.25, material: "HA-30" }],
        cargas: [
          { tipo: "superficie", id: "G-1", caso: "G", planta: "N1", losa: "L1", q: [0, 0, -1.5] },
          { tipo: "superficie", id: "TAB", caso: "G", planta: "N1", losa: "L1", q: [0, 0, -1] },
          { tipo: "superficie", id: "Q-1", caso: "Q", planta: "N1", losa: "L1", q: [0, 0, -2] },
        ],
      },
    };
  };

  it("crea CM con la acción del peso propio, detrás de él, y le pasa las cargas (los ids del dibujo, renombrados)", () => {
    const p = conCargas([
      { id: "G", nombre: "Peso propio", pesoPropio: true, accion: { tipo: "G", duracion: "permanente" } },
      { id: "Q", accion: { tipo: "Q", psi: "uso-A" } },
    ]);
    expect(cargasEnPesoPropio(p.modelo)).toEqual(["G-1", "TAB"]);
    const r = separarPesoPropio(p.modelo);
    if (!r.ok) throw new Error(r.mensaje);
    expect(r).toMatchObject({ destino: "CM", nuevo: true, cargas: ["G-1", "TAB"] });
    const q = aplicado(p, r.operacion);
    expect(q.modelo.casos.map((c) => c.id)).toEqual(["G", "CM", "Q"]);
    expect(q.modelo.casos[1]).toEqual({ id: "CM", nombre: "Cargas muertas", accion: { tipo: "G", duracion: "permanente" } });
    expect(q.modelo.cargas!.map((c) => [c.id, c.caso])).toEqual([["CM-1", "CM"], ["TAB", "CM"], ["Q-1", "Q"]]);
    expect(cargasEnPesoPropio(q.modelo)).toEqual([]);
    expect(referenciasRotas(q.modelo)).toEqual([]);
    expect(separarPesoPropio(q.modelo).ok).toBe(false);
  });

  it("usa el caso de cargas muertas que ya está, aunque otro tenga la misma acción antes", () => {
    const p = conCargas([
      { id: "G", pesoPropio: true, accion: { tipo: "G" } },
      { id: "ET", nombre: "Empuje del terreno", accion: { tipo: "G" } },
      { id: "PERM", nombre: "Cargas muertas", accion: { tipo: "G" } },
      { id: "Q", accion: { tipo: "Q", psi: "uso-A" } },
    ]);
    const r = separarPesoPropio(p.modelo);
    if (!r.ok) throw new Error(r.mensaje);
    expect(r).toMatchObject({ destino: "PERM", nuevo: false });
    expect(aplicado(p, r.operacion).modelo.cargas!.filter((c) => c.caso === "PERM").map((c) => c.id)).toEqual(["PERM-1", "TAB"]);
  });

  it("sin acción en el del peso propio, CM tampoco la lleva; las combinaciones son las mismas por caso permanente", () => {
    const p = conCargas([
      { id: "G", pesoPropio: true },
      { id: "Q", accion: { tipo: "Q", psi: "uso-A" } },
    ]);
    const r = separarPesoPropio(p.modelo);
    if (!r.ok) throw new Error(r.mensaje);
    expect(aplicado(p, r.operacion).modelo.casos[1]).toEqual({ id: "CM", nombre: "Cargas muertas" });
    // Con acción: G y CM llevan siempre el mismo factor (el CTE toma las permanentes globalmente, 4.2.2)
    const casos: CasoCarga[] = [
      { id: "G", tipo: "G" },
      { id: "CM", tipo: "G" },
      { id: "Q", tipo: "Q", psi: psiDe("uso-A") },
    ];
    for (const c of generarCombinaciones(casos)) expect(c.factores[1], c.etiqueta).toBe(c.factores[0]);
  });

  it("el proyecto nuevo y las «Hipótesis típicas» separan el peso propio de las cargas muertas", () => {
    expect(proyectoNuevo().modelo.casos.map((c) => [c.id, !!c.pesoPropio])).toEqual([["G", true], ["CM", false], ["Q", false]]);
    expect(casosDelJuego(JUEGO_DEFECTO).map((t) => t.clave).slice(0, 2)).toEqual(["G", "CM"]);
  });
});
