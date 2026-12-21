/**
 * El enganche al origen y lo que le falta a una plantilla (de la auditoría de la interfaz en el
 * navegador, `docs/fem3d/auditoria-ui-navegador.md`, hallazgos 1 y 2): el primer pilar de una obra
 * vacía cae en (0; 0) exacto con un clic cerca, y una herramienta sin sección lo dice antes del clic.
 */
import { describe, expect, it } from "vitest";
import type { ModeloFisico } from "../../compilador/fisico.ts";
import { proyectoNuevo } from "../plantilla.ts";
import { apuntar, enganchar, indiceEnganches, RADIO_ENGANCHE, rotuloEnganche } from "./enganches.ts";
import { faltaPlantilla } from "./herramientas.ts";

const vacio = proyectoNuevo("origen").modelo;
const con = (m: Partial<ModeloFisico>): ModeloFisico => ({ ...vacio, ...m });
const PILAR = { id: "P30", material: "HA-30", forma: "rectangular", b: 0.3, h: 0.3 } as const;

describe("enganche al origen", () => {
  it("con el plano vacío, a dos escalas: dentro del radio, (0; 0) exacto; fuera, el punto libre", () => {
    const ix = indiceEnganches(vacio, "N1");
    // Metros por píxel: el encuadre de una obra vacía y uno cinco veces más cerca
    for (const mPorPx of [0.05, 0.01]) {
      const radio = RADIO_ENGANCHE * mPorPx;
      const cerca = enganchar(ix, [5 * mPorPx, -5 * mPorPx], radio);
      expect(cerca).toMatchObject({ tipo: "origen", p: [0, 0] });
      expect(rotuloEnganche(cerca!)).toBe("Origen (0,00; 0,00)");
      expect(enganchar(ix, [12 * mPorPx, 0], radio)).toBeNull();
    }
  });

  it("con los enganches apagados no coge nada, y el punto va al centímetro", () => {
    const ix = indiceEnganches(vacio, "N1");
    const a = apuntar(ix, [0.0512, -0.0349], 0.5, { activos: new Set() });
    expect(a.enganche).toBeNull();
    expect(a.p[0]).toBeCloseTo(0.05, 12);
    expect(a.p[1]).toBeCloseTo(-0.03, 12);
  });

  it("un pilar que ya está cerca gana al origen", () => {
    const ix = indiceEnganches(con({ secciones: [PILAR], pilares: [{ id: "P1", x: 0.2, y: 0, desde: "Cim", hasta: "N1", seccion: "P30" }] } as never), "N1");
    expect(enganchar(ix, [0.18, 0.01], 0.5)).toMatchObject({ objeto: "P1", p: [0.2, 0] });
  });
});

describe("lo que le falta a la plantilla", () => {
  it("el pilar y la viga, su sección; con ella, nada", () => {
    expect(faltaPlantilla("pilar", vacio, { pilar: {}, viga: {} })).toMatch(/sección/);
    expect(faltaPlantilla("viga", vacio, { pilar: {}, viga: {} })).toMatch(/sección/);
    const m = con({ secciones: [PILAR] });
    expect(faltaPlantilla("pilar", m, { pilar: { seccion: "P30" }, viga: {} })).toBeNull();
    // Una sección que ya no está en el proyecto es como no tenerla
    expect(faltaPlantilla("pilar", m, { pilar: { seccion: "P99" }, viga: {} })).toMatch(/sección/);
  });

  it("una carga sin valor lo dice, y elegir no pide nada", () => {
    expect(faltaPlantilla("superficie", vacio, { pilar: {}, viga: {}, cargas: { caso: "CM" } } as never)).toBeTruthy();
    expect(faltaPlantilla("elegir", vacio, { pilar: {}, viga: {} })).toBeNull();
  });
});
