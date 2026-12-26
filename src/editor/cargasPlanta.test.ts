/**
 * «Por plantas» (CP, `docs/fem3d/cargas-planta.md`): lo que se lee de las cargas que ya hay, lo que se
 * escribe (una carga por forjado y caso, sin tocar las demás), los casos que se reutilizan o se crean,
 * y el forjado nuevo, que lleva lo que ya llevan todos los de su planta.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Proyecto } from "../agente/proyecto.ts";
import { resumenCaso } from "./cargasPieza.ts";
import type { CargaFisica, ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { compilar } from "../compilador/compilar.ts";
import { sensatezPrevia } from "../agente/sensatez.ts";
import { USOS_PLANTA, sobrecargaCubierta } from "../normas/cteCargasPlanta.ts";
import { aplicarPlantas, cargasComunes, casoMuertas, destinoUso, filasPlantas, hayCambio, plantasSinForjado, tipicoForjado, usoDe, usoReconocido, type CambioForjado } from "./cargasPlanta.ts";
import { indiceEnganches } from "./dibujo/enganches.ts";
import { ESTADO_INICIAL, type ContextoHerramienta } from "./dibujo/herramientas.ts";
import { pasoPieza, type PlantillaForjado } from "./dibujo/piezas.ts";
import { comoUna } from "./gestores.ts";
import { aplicar, type Operacion } from "./operaciones.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const ejemplo = (n: string): ModeloFisico => (JSON.parse(readFileSync(join(RAIZ, "validacion", "ejemplos", "app", `${n}.json`), "utf8")) as Proyecto).modelo;
const hacer = (m: ModeloFisico, ops: readonly Operacion[]): ModeloFisico => {
  if (!ops.length) return m;
  const r = aplicar({ esquema: "concreta-fem/proyecto@1", modelo: m } as unknown as Proyecto, comoUna(ops));
  if (!r.ok) throw new Error(JSON.stringify(r.errores));
  return r.proyecto.modelo;
};
const poner = (m: ModeloFisico, cambios: Record<string, CambioForjado>) => {
  const r = aplicarPlantas(m, filasPlantas(m), new Map(Object.entries(cambios)));
  if (!r.ok) throw new Error(r.mensaje);
  return { ...r, modelo: hacer(m, r.operaciones) };
};
const cuadro = (x: number, y: number, l = 5): Vec2[] => [[x, y], [x + l, y], [x + l, y + l], [x, y + l]];

/** Dos plantas y la cubierta, con dos losas de 5 × 5 m en cada una, sin cargas. */
function edificio(): ModeloFisico {
  const pilares = [0, 5, 10].flatMap((x, i) => [0, 5].map((y, j) => ({ id: `P${2 * i + j + 1}`, x, y, desde: "C", hasta: "CUB", seccion: "P30" })));
  return {
    plantas: [{ id: "CUB", altura: null, tipo: "cubierta" }, { id: "N2", altura: 3 }, { id: "N1", altura: 3 }, { id: "C", altura: 3 }],
    materiales: [{ id: "HA", tipo: "hormigon", fck: 25 }],
    secciones: [{ id: "P30", forma: "rectangular", material: "HA", b: 0.3, h: 0.3 }],
    pilares,
    losas: ["CUB", "N2", "N1"].flatMap((p) => [0, 5].map((x, i) => ({ id: `L-${p}-${i + 1}`, planta: p, contorno: cuadro(x, 0), espesor: 0.2, material: "HA" }))),
    casos: [{ id: "G", nombre: "Peso propio", pesoPropio: true, accion: { tipo: "G" } }],
  } as unknown as ModeloFisico;
}
const A = (q: number): CambioForjado["uso"] => ({ q, caso: { categoria: "A" } });

describe("lo que se lee", () => {
  it("una fila por planta con forjados, de arriba abajo, con su área y su peso propio", () => {
    const m = edificio();
    const filas = filasPlantas(m);
    expect(filas.map((x) => [x.planta, x.forjados.length, x.cubierta])).toEqual([["CUB", 2, true], ["N2", 2, false], ["N1", 2, false]]);
    expect(filas[0]!.forjados[0]).toMatchObject({ id: "L-CUB-1", tipo: "losa", area: 25, inclinacion: 0, cm: null, uso: null });
    expect(filas[0]!.forjados[0]!.pp).toBeCloseTo(5, 10);
    expect(plantasSinForjado(m, filas)).toEqual(["C"]);
    expect(casoMuertas(m)).toBeUndefined();
  });

  it("los ejemplos: las cargas de cada planta, con su uso de la tabla", () => {
    const m = ejemplo("edificio");
    const n1 = filasPlantas(m).find((x) => x.planta === "N1")!;
    expect(n1.forjados[0]).toMatchObject({ cm: 2, uso: { q: 2, caso: { id: "Q" } }, cargasCm: ["G-sup-N1"], cargasUso: ["Q-sup-N1"] });
    expect(usoReconocido(m, n1.forjados[0]!, n1.forjados[0]!.uso, "A")?.clave).toBe("A1");
    const cub = filasPlantas(m)[0]!;
    expect(cub.cubierta).toBe(true);
    expect(usoReconocido(m, cub.forjados[0]!, cub.forjados[0]!.uso, "A")?.clave).toBe("G");
    // Las viguetas, igual que las losas
    expect(filasPlantas(ejemplo("madera")).flatMap((x) => x.forjados).find((x) => x.id === "F1")).toMatchObject({ tipo: "pano", cm: 1.5, uso: { q: 2 } });
  });

  it("lo que no es de la planta (una zona, una horizontal, otro caso permanente) se dice y no se toca", () => {
    const m0 = poner(edificio(), { "L-N1-1": { cm: 2, uso: A(2) } }).modelo;
    const otras: CargaFisica[] = [
      { id: "z", tipo: "superficie", caso: "CM", planta: "N1", losa: "L-N1-1", zona: cuadro(1, 1, 2), q: [0, 0, -3] },
      { id: "h", tipo: "superficie", caso: "CM", planta: "N1", losa: "L-N1-1", q: [1, 0, 0] },
      { id: "t", tipo: "superficie", caso: "ET", planta: "N1", losa: "L-N1-1", q: [0, 0, -4] },
    ];
    const m: ModeloFisico = { ...m0, casos: [...m0.casos, { id: "ET", nombre: "Terreno", accion: { tipo: "G", permanente: "empuje" } }] as ModeloFisico["casos"], cargas: [...m0.cargas!, ...otras] };
    const x = filasPlantas(m).find((f) => f.planta === "N1")!.forjados[0]!;
    expect(x).toMatchObject({ cm: 2, otras: ["z", "h", "t"], zonas: { cm: true, uso: false } });
    const r = poner(m, { "L-N1-1": { cm: 1, uso: null } });
    for (const o of otras) expect(r.modelo.cargas).toContainEqual(o);
    expect(r.modelo.cargas).toHaveLength(4);
  });
});

describe("lo que se escribe", () => {
  it("una carga por forjado y caso, creando los típicos una sola vez y detrás del peso propio", () => {
    const m = edificio();
    const cambios = Object.fromEntries(filasPlantas(m).flatMap((f) => f.forjados.map((x) => [x.id, f.cubierta ? { cm: 2.5, uso: usoDe(USOS_PLANTA.find((u) => u.clave === "G")!, x, "A") } : { cm: 2, uso: A(2) }])));
    const r = poner(m, cambios);
    expect(r.resumen).toEqual({ nuevas: 12, cambian: 0, quitan: 0, casos: ["CM", "QG1", "QA"] });
    expect(r.modelo.casos.map((c) => c.id)).toEqual(["G", "CM", "QG1", "QA"]);
    expect(r.modelo.cargas).toHaveLength(12);
    expect(r.modelo.cargas).toContainEqual({ id: "QA-1", tipo: "superficie", caso: "QA", planta: "N2", losa: "L-N2-1", q: [0, 0, -2] });
    expect(new Set(r.modelo.cargas!.map((c) => c.id)).size).toBe(12);
    // La resultante de cada planta y lo que recibe el modelo de cálculo: 50 m² × q
    expect(resumenCaso(r.modelo, "CM", "CUB")[0]!.F[2]).toBeCloseTo(-125, 9);
    expect(resumenCaso(r.modelo, "QA", "N1")[0]!.F[2]).toBeCloseTo(-100, 9);
    expect(compilar(r.modelo).diagnosticos.filter((d) => d.severidad === "error")).toEqual([]);
    // Leído otra vez, no queda nada que cambiar
    const otra = aplicarPlantas(r.modelo, filasPlantas(r.modelo), new Map(Object.entries(cambios)));
    expect(otra.ok && otra.operaciones).toEqual([]);
  });

  it("cambiar el valor deja la misma carga; cambiar el uso la lleva a su caso, con su id", () => {
    const m = poner(edificio(), { "L-N1-1": { cm: 2, uso: A(2) }, "L-N1-2": { cm: 2, uso: A(2) } }).modelo;
    const r = poner(m, { "L-N1-1": { cm: 2.5 }, "L-N1-2": { uso: { q: 5, caso: { categoria: "D" } } } });
    expect(r.resumen).toEqual({ nuevas: 0, cambian: 2, quitan: 0, casos: ["QD"] });
    expect(r.modelo.cargas!.map((c) => [c.id, c.caso, (c as unknown as { q: number[] }).q[2]])).toEqual([["CM-1", "CM", -2.5], ["QA-1", "QA", -2], ["CM-2", "CM", -2], ["QD-1", "QD", -5]]);
    expect(r.etiqueta).toBe("Cargas de N1");
  });

  it("vacío o cero quita la carga, y la medida escrita de una inclinada se conserva", () => {
    const m0 = poner(edificio(), { "L-N1-1": { cm: 2, uso: A(2) } }).modelo;
    const m = { ...m0, cargas: m0.cargas!.map((c) => (c.id === "CM-1" ? { ...c, medida: "proyeccion" } : c)) } as ModeloFisico;
    expect(poner(m, { "L-N1-1": { cm: 0, uso: null } }).modelo.cargas ?? []).toEqual([]);
    expect(poner(m, { "L-N1-1": { cm: 3 } }).modelo.cargas![0]).toMatchObject({ id: "CM-1", medida: "proyeccion", q: [0, 0, -3] });
  });

  it("varias cargas del mismo concepto se leen sumadas y, si se cambian, quedan en una", () => {
    const m0 = poner(edificio(), { "L-N1-1": { cm: 1, uso: A(2) } }).modelo;
    const m: ModeloFisico = {
      ...m0,
      casos: [...m0.casos, { id: "QC", accion: { tipo: "Q", psi: "uso-C" } }] as ModeloFisico["casos"],
      cargas: [...m0.cargas!, { id: "tab", tipo: "superficie", caso: "CM", planta: "N1", losa: "L-N1-1", q: [0, 0, -1] }, { id: "aula", tipo: "superficie", caso: "QC", planta: "N1", losa: "L-N1-1", q: [0, 0, -3] }],
    };
    const x = filasPlantas(m).find((f) => f.planta === "N1")!.forjados[0]!;
    expect(x).toMatchObject({ cm: 2, cargasCm: ["CM-1", "tab"], variosUsos: ["QA", "QC"], uso: { q: 5 } });
    expect(hayCambio(m, x, { cm: 2 })).toBe(false);
    const r = poner(m, { "L-N1-1": { cm: 3, uso: { q: 3, caso: { categoria: "C" } } } });
    expect(r.resumen).toMatchObject({ nuevas: 0, cambian: 2, quitan: 2 });
    expect(r.modelo.cargas!.map((c) => [c.id, (c as unknown as { q: number[] }).q[2]])).toEqual([["CM-1", -3], ["aula", -3]]);
  });

  it("reutiliza el caso de uso con los ψ de la categoría, se llame como se llame, y rechaza un valor que no vale", () => {
    const m = ejemplo("edificio");
    expect(destinoUso(m, { categoria: "A" })).toEqual({ id: "Q", nuevo: false });
    expect(destinoUso(m, { categoria: "B" })).toEqual({ id: "QB", nuevo: true });
    expect(aplicarPlantas(m, filasPlantas(m), new Map([["L-N1", { cm: Number.NaN }]])).ok).toBe(false);
    expect(aplicarPlantas(m, filasPlantas(m), new Map([["L-N1", { cm: -1 }]])).ok).toBe(false);
  });
});

describe("lo típico y la norma", () => {
  it("la cubierta de conservación, por su inclinación (tabla 3.1, nota 3)", () => {
    expect([0, 20, 25, 30, 40, 45].map(sobrecargaCubierta)).toEqual([1, 1, 0.75, 0.5, 0, 0]);
    expect(usoDe(USOS_PLANTA.find((u) => u.clave === "G")!, { inclinacion: 45 }, "A")).toBeNull();
  });

  it("viviendas, 2 + 2; la cubierta, por ser cubierta; sótanos y faldones, nada", () => {
    const f = { faldones: false, cubierta: false, sinTipico: false };
    expect(tipicoForjado(f, { inclinacion: 0 }, "A")).toEqual({ cm: 2, uso: { q: 2, caso: { categoria: "A" } } });
    expect(tipicoForjado(f, { inclinacion: 0 }, "B")).toEqual({ cm: 1, uso: { q: 2, caso: { categoria: "B" } } });
    expect(tipicoForjado({ ...f, cubierta: true }, { inclinacion: 0 }, "A")).toEqual({ cm: 2.5, uso: { q: 1, caso: { categoria: "G1" } } });
    expect(tipicoForjado({ ...f, cubierta: true }, { inclinacion: 30 }, "A")).toEqual({ cm: 2, uso: { q: 0.5, caso: { categoria: "G1" } } });
    expect(tipicoForjado({ ...f, sinTipico: true }, { inclinacion: 0 }, "A")).toBeNull();
    expect(tipicoForjado({ ...f, faldones: true, cubierta: true }, { inclinacion: 10 }, "A")).toBeNull();
  });

  it("cada uso de la tabla se reconoce al leerlo", () => {
    const m = edificio();
    for (const u of USOS_PLANTA) expect(usoReconocido(m, { inclinacion: 0 }, usoDe(u, { inclinacion: 0 }, "A"), "A")?.clave).toBe(u.clave);
  });
});

describe("un forjado que se dibuja después", () => {
  const dibujar = (m: ModeloFisico, planta: string, t: PlantillaForjado = {}): ModeloFisico => {
    const ctx: ContextoHerramienta = { modelo: m, planta, indice: indiceEnganches(m, planta), plantillas: { pilar: { seccion: "" }, viga: { seccion: "" }, forjado: { modo: "poligono", tipo: "maciza", espesor: 0.2, material: "HA", zunchos: false, ...t } } };
    let e = ESTADO_INICIAL;
    for (const p of [...cuadro(0, 5), [0, 5] as Vec2]) {
      const r = pasoPieza("forjado", e, { tipo: "punto", p }, ctx);
      if (r.error) throw new Error(r.error);
      if (r.hecho) return hacer(m, [r.hecho.operacion]);
      e = r.estado;
    }
    throw new Error("sin cerrar");
  };
  const sinCarga = (m: ModeloFisico) => sensatezPrevia(m).flatMap((c) => c.avisos).filter((a) => a.codigo === "sensatez/forjado-sin-carga");

  it("lleva lo que llevan todos los de su planta, y sin la casilla se avisa", () => {
    const m = poner(edificio(), { "L-N1-1": { cm: 2, uso: A(2) }, "L-N1-2": { cm: 2, uso: A(3) } }).modelo;
    // El uso no es el mismo en los dos: sólo las cargas muertas
    expect(cargasComunes(m, "N1")).toEqual({ cm: 2, uso: null });
    const igual = poner(m, { "L-N1-2": { uso: A(2) } }).modelo;
    const con = dibujar(igual, "N1");
    expect(con.cargas!.filter((c) => c.tipo === "superficie" && c.losa === "L1").map((c) => [c.caso, (c as unknown as { q: number[] }).q[2]])).toEqual([["CM", -2], ["QA", -2]]);
    expect(sinCarga(con)).toEqual([]);
    const sin = dibujar(igual, "N1", { cargasPlanta: false });
    expect(sin.cargas).toEqual(igual.cargas);
    expect(sinCarga(sin).map((a) => a.mensaje)).toEqual([expect.stringContaining("el forjado L1 no lleva cargas muertas"), expect.stringContaining("el forjado L1 no lleva sobrecarga de uso")]);
  });

  it("en una planta sin cargas, ninguna", () => {
    const m = edificio();
    expect(cargasComunes(m, "N1")).toBeNull();
    expect(dibujar(m, "N1").cargas ?? []).toEqual([]);
  });
});
