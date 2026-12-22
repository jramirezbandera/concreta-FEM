/**
 * La herramienta Losa de cimentación (interfaz v5): junto a las zapatas, y no como un tipo de Forjado.
 * Crea la misma losa que Forjado con el tipo «cimentación» (y que la tabla), sin zunchos ni alero.
 */
import { describe, expect, it } from "vitest";
import type { Vec2 } from "../../compilador/fisico.ts";
import { aplicar } from "../operaciones.ts";
import { proyectoNuevo } from "../plantilla.ts";
import { indiceEnganches } from "./enganches.ts";
import { ayuda, ESTADO_INICIAL, faltaPlantilla, paso, type ContextoHerramienta, type NombreHerramienta, type Plantillas } from "./herramientas.ts";

const BASE: Plantillas = { pilar: {}, viga: {} };
const LOSA = { espesor: 0.6, material: "HA-30", balasto: 50000, tensionAdmisible: 200, pendiente: 20 };
const VERTICES: Vec2[] = [[0, 0], [10, 0], [10, 6], [0, 6]];
const proyecto = proyectoNuevo("losa");
const planta = proyecto.modelo.plantas.at(-1)!.id;

function dibujar(h: NombreHerramienta, plantillas: Plantillas) {
  const ctx: ContextoHerramienta = { modelo: proyecto.modelo, planta, indice: indiceEnganches(proyecto.modelo, planta), plantillas };
  let e = ESTADO_INICIAL;
  for (const p of VERTICES) e = paso(h, e, { tipo: "punto", p, enganche: null, cursor: p, radio: 0.1 }, ctx).estado;
  return paso(h, e, { tipo: "terminar" }, ctx);
}

describe("La herramienta Losa de cimentación", () => {
  it("crea la losa de Forjado · cimentación, por polígono y en un paso", () => {
    const r = dibujar("losaCimentacion", { ...BASE, losaCimentacion: LOSA });
    expect(r.error ?? null).toBeNull();
    expect(r.hecho!.etiqueta).toBe("Losa de cimentación L1");
    expect(r.hecho).toEqual(dibujar("forjado", { ...BASE, forjado: { ...LOSA, tipo: "cimentacion", modo: "poligono" } }).hecho);
    const a = aplicar(proyecto, r.hecho!.operacion);
    if (!a.ok) throw new Error("no se aplica");
    expect(a.proyecto.modelo.losas).toEqual([{ id: "L1", planta, contorno: VERTICES, espesor: 0.6, material: "HA-30", cimentacion: { balasto: 50000, tensionAdmisible: 200 } }]);
  });

  it("no toca la plantilla de Forjado, pide el balasto y se nombra a sí misma", () => {
    const t: Plantillas = { ...BASE, forjado: { tipo: "reticular" }, losaCimentacion: { ...LOSA, balasto: undefined } };
    expect(faltaPlantilla("losaCimentacion", proyecto.modelo, t)).toMatch(/balasto/);
    expect(faltaPlantilla("losaCimentacion", proyecto.modelo, { ...t, losaCimentacion: LOSA })).toBeNull();
    expect(ayuda("losaCimentacion", ESTADO_INICIAL, t)).toMatch(/^Losa de cimentación: el primer vértice/);
  });
});
