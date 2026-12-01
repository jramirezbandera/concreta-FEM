/**
 * Las cargas en un alzado y en el 3D (Cargas): Puntual y Lineal en el nivel de una planta, con el punto
 * del modelo del enganche o de la línea de nivel; Por elemento en una viga, un pilar o una barra del
 * plano, entera o un tramo (también de un pilar, que en planta no se puede); en el 3D, el punto del
 * modelo o la pieza que da la vista. Lo creado es lo que daría su fila en la tabla, y compila.
 */
import { describe, expect, it } from "vitest";
import { planoDeEje } from "../../agente/render/alzado.ts";
import type { Proyecto } from "../../agente/proyecto.ts";
import { compilar } from "../../compilador/compilar.ts";
import type { CargaFisica, Vec2 } from "../../compilador/fisico.ts";
import { porticoArriostrado } from "../../pruebas/barras.ts";
import { aplicar } from "../operaciones.ts";
import { proyectoNuevo } from "../plantilla.ts";
import { indiceAlzado, piezaEnAlzado } from "./alzado.ts";
import type { PlantillaCargas } from "./cargas.ts";
import { apuntar, indiceEnganches, RADIO_ENGANCHE, type IndiceEnganches } from "./enganches.ts";
import { ayuda, ESTADO_INICIAL, paso, ultimoPunto, type EstadoHerramienta, type Evento, type NombreHerramienta, type Plantillas } from "./herramientas.ts";

/** El pórtico arriostrado de BN, sin cargas: alzado A en y = 0 (u = x + 2), cotas C 0, P1 3 y P2 6. */
const proyecto = (): Proyecto => ({ ...proyectoNuevo("cargas-alzado"), modelo: { ...porticoArriostrado(), cargas: [] } });
const RADIO = RADIO_ENGANCHE / 50;

const plantillas = (c: Omit<PlantillaCargas, "caso">): Plantillas => ({ pilar: {}, viga: {}, cargas: { caso: "Q", ...c } });
const PUNTUAL = plantillas({ puntual: { F: [0, 0, -10] } });
const LINEAL = plantillas({ lineal: { q: [0, 0, -4] } });
const ENTERA = plantillas({ barra: { q: [0, 0, -2] } });
const TRAMO = plantillas({ barra: { q: [0, 0, -2], modo: "tramo" } });

const alzado = (p: Proyecto): IndiceEnganches => indiceAlzado(p.modelo, planoDeEje(p.modelo, "eje-A")!, "alzado eje-A");

/** Clics en el alzado A (u, z), enganchados como los da el controlador; null, Intro. Devuelve lo creado y los errores. */
function dibujar(h: NombreHerramienta, t: Plantillas, clics: (Vec2 | null)[], ix?: IndiceEnganches) {
  let p = proyecto();
  const indice = ix ?? alzado(p);
  let e: EstadoHerramienta = ESTADO_INICIAL;
  const errores: string[] = [];
  const cargas: CargaFisica[] = [];
  for (const q of clics) {
    const a = q ? apuntar(indice, q, RADIO, { ultimo: ultimoPunto(e, indice) }) : null;
    const ev: Evento = q ? { tipo: "punto", p: a!.p, enganche: a!.enganche, cursor: q, radio: RADIO } : { tipo: "terminar" };
    const r = paso(h, e, ev, { modelo: p.modelo, planta: indice.planta, indice, plantillas: t });
    e = r.estado;
    if (r.error) errores.push(r.error);
    if (r.hecho) {
      const x = aplicar(p, r.hecho.operacion);
      if (!x.ok) throw new Error(x.errores.map((y) => y.mensaje).join(" "));
      p = x.proyecto;
      cargas.push(p.modelo.cargas!.at(-1)!);
    }
  }
  return { proyecto: p, estado: e, errores, cargas };
}

/** Lo que importa de una carga: sin su id. */
const sinId = ({ id: _id, ...c }: CargaFisica) => c;

describe("cargas en un alzado", () => {
  it("Puntual: en el nivel de una planta (un nudo o la línea de nivel); entre niveles, no", () => {
    expect(dibujar("puntual", PUNTUAL, [[2, 3]]).cargas.map(sinId)).toEqual([{ tipo: "puntual", caso: "Q", planta: "P1", x: 0, y: 0, F: [0, 0, -10] }]);
    expect(dibujar("puntual", PUNTUAL, [[4.5, 6]]).cargas.map(sinId)).toEqual([{ tipo: "puntual", caso: "Q", planta: "P2", x: 2.5, y: 0, F: [0, 0, -10] }]);
    const r = dibujar("puntual", PUNTUAL, [[2, 1.5]]);
    expect(r.cargas).toEqual([]);
    expect(r.errores[0]).toMatch(/plano de una planta/);
  });

  it("Lineal: punto a punto en una planta, Intro termina; no salta de planta", () => {
    expect(dibujar("lineal", LINEAL, [[2, 3], [7, 3], null]).cargas.map(sinId)).toEqual([{ tipo: "lineal", caso: "Q", planta: "P1", puntos: [[0, 0], [5, 0]], q: [0, 0, -4] }]);
    const r = dibujar("lineal", LINEAL, [[2, 3], [7, 6]]);
    expect(r.errores[0]).toMatch(/una sola planta: siga en el nivel de P1/);
    expect(r.estado.puntos).toHaveLength(1);
  });

  it("Por elemento, entera: el pilar, la viga o la barra del plano bajo el cursor", () => {
    const r = dibujar("barra", ENTERA, [[2.1, 1.5], [4.5, 2.8], [3.25, 0.75]]);
    expect(r.errores).toEqual([]);
    expect(r.cargas.map(sinId)).toEqual([
      { tipo: "pilar", caso: "Q", pilar: "A", ejes: "global", q: [0, 0, -2] },
      { tipo: "viga", caso: "Q", viga: "V-P1-0", ejes: "global", q: [0, 0, -2] },
      { tipo: "barra", caso: "Q", barra: "X1", ejes: "global", q: [0, 0, -2] },
    ]);
  });

  it("Por elemento, tramo: dos clics en la misma pieza dan sus estaciones (un pilar, desde su base)", () => {
    const r = dibujar("barra", TRAMO, [[2, 1], [2.05, 2.5], [3, 3], [5, 3.1], [2 + 1.25, 0.75], [2 + 2.5, 1.5]]);
    expect(r.errores).toEqual([]);
    const L = Math.hypot(5, 3);
    expect(r.cargas.map(sinId)).toEqual([
      { tipo: "pilar", caso: "Q", pilar: "A", ejes: "global", q: [0, 0, -2], desde: 1, hasta: 2.5 },
      { tipo: "viga", caso: "Q", viga: "V-P1-0", ejes: "global", q: [0, 0, -2], desde: 1, hasta: 3 },
      { tipo: "barra", caso: "Q", barra: "X1", ejes: "global", q: [0, 0, -2], desde: Math.round(0.25 * L * 1e9) / 1e9, hasta: Math.round(0.5 * L * 1e9) / 1e9 },
    ]);
  });

  it("lo dibujado compila y cuadra (la carga total, en las reacciones)", () => {
    const r = dibujar("barra", TRAMO, [[2, 1], [2.05, 2.5]]);
    const { proyecto: p } = dibujar("puntual", PUNTUAL, [[2, 3]]);
    const modelo = { ...p.modelo, cargas: [...p.modelo.cargas!, ...r.proyecto.modelo.cargas!.map((c) => ({ ...c, id: "Q-9" }))] };
    const c = compilar(modelo);
    expect(c.diagnosticos.filter((d) => d.severidad === "error")).toEqual([]);
  });

  it("piezaEnAlzado: un pilar a menos del radio gana a la viga que llega a él", () => {
    const p = proyecto();
    const a = alzado(p).alzado!;
    expect(piezaEnAlzado(p.modelo, a, [2.1, 2.9], RADIO)?.id).toBe("A");
    expect(piezaEnAlzado(p.modelo, a, [4.5, 2.9], RADIO)?.id).toBe("V-P1-0");
    expect(piezaEnAlzado(p.modelo, a, [4.5, 4.5], RADIO)).toBeNull();
  });

  it("la ayuda dice que va en el nivel de una planta", () => {
    expect(ayuda("puntual", ESTADO_INICIAL, PUNTUAL, true)).toMatch(/nivel de una planta/);
    expect(ayuda("barra", ESTADO_INICIAL, ENTERA, true)).toMatch(/Carga por elemento.*barra/);
  });
});

describe("cargas en el 3D", () => {
  /** El 3D da el punto del modelo (o la pieza) con el clic; el índice no engancha. */
  const ix3d: IndiceEnganches = { planta: "3d", puntos: [], rectas: [], caras: [], circulos: [], crucesEjes: [], direccion: 0, siluetas: [] };
  const evento3D = (h: NombreHerramienta, t: Plantillas, evs: Evento[]) => {
    let p = proyecto();
    let e: EstadoHerramienta = ESTADO_INICIAL;
    const errores: string[] = [];
    for (const ev of evs) {
      const r = paso(h, e, ev, { modelo: p.modelo, planta: "3d", indice: ix3d, plantillas: t });
      e = r.estado;
      if (r.error) errores.push(r.error);
      if (r.hecho) {
        const x = aplicar(p, r.hecho.operacion);
        if (!x.ok) throw new Error(x.errores.map((y) => y.mensaje).join(" "));
        p = x.proyecto;
      }
    }
    return { cargas: (p.modelo.cargas ?? []).map(sinId), errores };
  };
  const punto = (planta: string, q: Vec2): Evento => ({ tipo: "punto", p: q, modelo: { planta, p: q } });

  it("Puntual y Lineal: en el punto del modelo; una lineal, en una planta", () => {
    expect(evento3D("puntual", PUNTUAL, [punto("P2", [5, 4])]).cargas).toEqual([{ tipo: "puntual", caso: "Q", planta: "P2", x: 5, y: 4, F: [0, 0, -10] }]);
    expect(evento3D("lineal", LINEAL, [punto("P1", [0, 0]), punto("P1", [0, 4]), { tipo: "terminar" }]).cargas).toEqual([{ tipo: "lineal", caso: "Q", planta: "P1", puntos: [[0, 0], [0, 4]], q: [0, 0, -4] }]);
    expect(evento3D("lineal", LINEAL, [punto("P1", [0, 0]), punto("P2", [0, 4])]).errores[0]).toMatch(/una sola planta/);
  });

  it("Por elemento: la pieza entera; un tramo, en planta o en un alzado", () => {
    expect(evento3D("barra", ENTERA, [{ tipo: "punto", p: [0, 0], pieza: "T2" }]).cargas).toEqual([{ tipo: "barra", caso: "Q", barra: "T2", ejes: "global", q: [0, 0, -2] }]);
    expect(evento3D("barra", TRAMO, [{ tipo: "punto", p: [0, 0], pieza: "T2" }]).errores[0]).toMatch(/pieza entera/);
  });

  it("en planta, lo de siempre: la puntual en la planta de la vista", () => {
    const p = proyecto();
    const ix = indiceEnganches(p.modelo, "P1");
    expect(dibujar("puntual", PUNTUAL, [[1, 1]], ix).cargas.map(sinId)).toEqual([{ tipo: "puntual", caso: "Q", planta: "P1", x: 1, y: 1, F: [0, 0, -10] }]);
  });
});
