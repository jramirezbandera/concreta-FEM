/**
 * Zapata, Zapata corrida y Encepado en el 3D (de la prueba de uso «casa 1»): con el controlador de dibujo
 * y una vista falsa (jsdom no tiene WebGL). Un clic en el pilar o en el muro, o una ventana, pone la
 * cimentación en la planta donde arranca; en una medianera, el lindero es la cara del clic.
 */
import { describe, expect, it } from "vitest";
import { VERSION_ESQUEMA, type Proyecto } from "../../../src/agente/proyecto.ts";
import type { ModeloFisico, Vec2 } from "../../../src/compilador/fisico.ts";
import type { Plantillas } from "../../../src/editor/dibujo/herramientas.ts";
import { aplicar } from "../../../src/editor/operaciones.ts";
import { ControladorDibujo, vaEn3D } from "../dibujo/controlador.ts";
import type { Vista3D } from "../vistas/vista3d.ts";

const modelo: ModeloFisico = {
  plantas: [{ id: "N2", altura: null }, { id: "N1", altura: 3 }, { id: "Cim", altura: 3 }],
  materiales: [{ id: "HA-30", tipo: "hormigon", fck: 30 }],
  secciones: [{ id: "P30", material: "HA-30", forma: "rectangular", b: 0.3, h: 0.3 }],
  pilares: [
    { id: "P1", x: 0, y: 0, desde: "Cim", hasta: "N2", seccion: "P30" },
    { id: "P2", x: 5, y: 0, desde: "Cim", hasta: "N2", seccion: "P30" },
    { id: "P3", x: 5, y: 5, desde: "N1", hasta: "N2", seccion: "P30", base: "ninguno" },
  ],
  muros: [{ id: "M1", desde: "Cim", hasta: "N1", puntos: [[0, 8], [5, 8]], espesor: 0.3, material: "HA-30" }],
  casos: [],
};

function preparar(plantillas: Partial<Plantillas> = {}) {
  let p: Proyecto = { esquema: VERSION_ESQUEMA, modelo };
  const ctrl = new ControladorDibujo();
  const pasar = () => {
    ctrl.ponerModelo(p.modelo);
    ctrl.armado = p.armado;
  };
  ctrl.aplicar = (h) => {
    const a = aplicar(p, h.operacion);
    if (!a.ok) return a.errores.map((x) => x.mensaje).join(" ");
    p = a.proyecto;
    pasar();
    return null;
  };
  pasar();
  ctrl.ponerPlantillas({ pilar: {}, viga: {}, ...plantillas });
  // Lo que la vista tiene bajo el cursor
  const bajo: { id: string | null; cara: Vec2 | null } = { id: null, cara: null };
  const v = { objetoEn: () => bajo.id, puntoCaraEn: () => (bajo.cara ? [bajo.cara[0], bajo.cara[1], 4] : null) } as unknown as Vista3D;
  const d = ctrl.adaptador3D();
  const clic = (id: string | null, cara: Vec2 | null = null) => {
    [bajo.id, bajo.cara] = [id, cara];
    d.pasar(10, 10, v);
    return d.clic(10, 10, false, v);
  };
  return { ctrl, d, clic, armado: () => p.armado, error: () => ctrl.instantanea().error };
}

describe("la cimentación en el 3D", () => {
  it("van en el 3D; una herramienta que sólo va en planta, no", () => {
    expect((["zapata", "zapataCorrida", "encepado", "pilar"] as const).map(vaEn3D)).toEqual([true, true, true, false]);
  });

  it("Zapata: un clic en cada pilar, a cualquier altura y sin haber pasado por la planta", () => {
    const { ctrl, clic, armado, error } = preparar();
    ctrl.ponerHerramienta("zapata");
    expect(clic("P1", [0.15, 0.02])).toBe(true);
    expect(error()).toBeNull();
    clic("P2");
    expect(armado()).toEqual({ zapatas: { P1: {}, P2: {} } });
    // Lo que no se puede, dicho: ya la tiene (también con el clic en ella), un pilar apeado y otra pieza
    clic("P1/Z");
    expect(error()).toMatch(/P1 ya tiene zapata/);
    clic("P3");
    expect(error()).toMatch(/P3 nace sobre otra pieza/);
    clic("M1");
    expect(error()).toBe("Haga clic en un pilar.");
    clic(null);
    expect(error()).toBe("Haga clic en un pilar.");
    expect(armado()).toEqual({ zapatas: { P1: {}, P2: {} } });
  });

  it("Zapata de medianera: el lindero es la cara del clic; sin sólido no se sabe y se dice", () => {
    const { ctrl, clic, armado, error } = preparar({ zapata: { tipo: "medianera" } });
    ctrl.ponerHerramienta("zapata");
    clic("P1");
    expect(error()).toMatch(/3D en sólido/);
    clic("P1", [-0.15, 0.05]);
    clic("P2", [5.02, 0.15]);
    expect(armado()).toEqual({ zapatas: { P1: { linderos: ["-x"] }, P2: { linderos: ["+y"] } } });
  });

  it("una ventana pone las de todos sus pilares; con Pilar, la ventana elige", () => {
    const { ctrl, d, armado, error } = preparar();
    ctrl.ponerHerramienta("zapata");
    expect(d.ventana!(["P1", "P2", "P3", "M1"])).toBe(true);
    expect(armado()).toEqual({ zapatas: { P1: {}, P2: {} } });
    expect(d.ventana!(["M1"])).toBe(true);
    expect(error()).toMatch(/En la ventana no hay ningún pilar sin zapata/);
    ctrl.ponerHerramienta("inclinar");
    expect(d.ventana!(["P1"])).toBe(false);
  });

  it("Zapata corrida, en un muro; Encepado, en un pilar o en un muro", () => {
    const a = preparar();
    a.ctrl.ponerHerramienta("zapataCorrida");
    a.clic("P1");
    expect(a.error()).toBe("Haga clic en un muro.");
    a.clic("M1", [2, 7.85]);
    expect(a.armado()).toEqual({ zapatasCorridas: { M1: {} } });
    const b = preparar();
    b.ctrl.ponerHerramienta("encepado");
    b.d.ventana!(["P1", "M1"]);
    b.clic("P2");
    expect(Object.keys(b.armado()!.encepados!).sort()).toEqual(["P1", "P2"]);
    expect(Object.keys(b.armado()!.encepadosCorridos!)).toEqual(["M1"]);
  });
});
