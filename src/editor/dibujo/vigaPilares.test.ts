/**
 * Una viga por tramo se corta en todo pilar que atraviesa, pase o no por su punto fijo (de la prueba de
 * uso: el perímetro dibujado con cuatro clics en los centros de los pilares de esquina, con los de
 * fachada fijos en su cara de fuera, daba vigas de varios vanos, y la fila de en medio, una por vano).
 */
import { describe, expect, it } from "vitest";
import { compilar } from "../../compilador/compilar.ts";
import type { ModeloFisico, PuntoFijo, Vec2 } from "../../compilador/fisico.ts";
import { aplicar } from "../operaciones.ts";
import { proyectoNuevo } from "../plantilla.ts";
import { apuntar, indiceEnganches } from "./enganches.ts";
import { borrador, ESTADO_INICIAL, paso, type Alinear, type ContextoHerramienta, type EstadoHerramienta } from "./herramientas.ts";

const XS = [0, 5, 13, 18];
const YS = [0, 5, 11];

/** 4 × 3 pilares de 30 × 30: los de fachada, fijos en su cara o su esquina de fuera. */
function proyecto(pilares?: ModeloFisico["pilares"]) {
  const p = proyectoNuevo("perimetro");
  const todos = YS.flatMap((y, j) =>
    XS.map((x, i) => {
      const h = i === 0 ? "izquierda" : i === 3 ? "derecha" : "";
      const v = j === 0 ? "inferior" : j === 2 ? "superior" : "";
      const fijo = (h && v ? `esquina-${v}-${h}` : h || v ? `mitad-${h || v}` : "centro") as PuntoFijo;
      return { id: `P${j * 4 + i + 1}`, x, y, desde: "Cim", hasta: "N1", seccion: "S", fijo };
    }),
  );
  return { ...p, modelo: { ...p.modelo, secciones: [{ id: "S", material: "HA-30", forma: "rectangular", b: 0.3, h: 0.3 }], pilares: pilares ?? todos } as ModeloFisico };
}

function dibujar(p: ReturnType<typeof proyecto>, clics: Vec2[], alinear: Alinear = "eje", porVanos?: boolean) {
  const ctx = { modelo: p.modelo, planta: "N1", indice: indiceEnganches(p.modelo, "N1"), plantillas: { pilar: {}, viga: { seccion: "S", alinear, porVanos } } } as ContextoHerramienta;
  let e: EstadoHerramienta = ESTADO_INICIAL;
  for (const q of clics) {
    const a = apuntar(ctx.indice, q, 0.1, { ultimo: null });
    e = paso("viga", e, { tipo: "punto", p: a.p, enganche: a.enganche }, ctx).estado;
  }
  const marcas = borrador("viga", e, null, ctx).puntos;
  const a = aplicar(p, paso("viga", e, { tipo: "terminar" }, ctx).hecho!.operacion);
  if (!a.ok) throw new Error(a.errores.map((x) => x.mensaje).join(" "));
  return { proyecto: a.proyecto, vigas: a.proyecto.modelo.vigas!.map((v) => v.puntos), marcas };
}

const CENTROS: Vec2[] = [[0.15, 0.15], [17.85, 0.15], [17.85, 10.85], [0.15, 10.85], [0.15, 0.15]];
const DIEZ: Vec2[][] = [
  [[0.15, 0.15], [5, 0.15]], [[5, 0.15], [13, 0.15]], [[13, 0.15], [17.85, 0.15]],
  [[17.85, 0.15], [17.85, 5]], [[17.85, 5], [17.85, 10.85]],
  [[17.85, 10.85], [13, 10.85]], [[13, 10.85], [5, 10.85]], [[5, 10.85], [0.15, 10.85]],
  [[0.15, 10.85], [0.15, 5]], [[0.15, 5], [0.15, 0.15]],
];

describe("Viga: se corta en todo pilar que atraviesa", () => {
  it("el perímetro por los centros de las esquinas: una viga por vano, sin mover el eje", () => {
    const r = dibujar(proyecto(), CENTROS);
    expect(r.vigas).toEqual(DIEZ);
    // El borrador enseña los cortes antes de terminar
    expect(r.marcas).toEqual([DIEZ[0]![0], ...DIEZ.map((v) => v[1])]);
  });

  it("alineada a una cara, los mismos vanos", () => {
    for (const lado of ["izquierda", "derecha"] as const) {
      const v = dibujar(proyecto(), CENTROS, lado).vigas;
      expect(v.length).toBe(10);
      v.flat().forEach((q, k) => q.forEach((c, i) => expect(c).toBeCloseTo(DIEZ.flat()[k]![i]!, 12)));
    }
  });

  it("con «una viga por tramo» sin marcar, una sola con lo pinchado", () => {
    expect(dibujar(proyecto(), CENTROS, "eje", false).vigas).toEqual([CENTROS]);
  });

  it("no corta en un pilar que no toca, ni deja un trozo suelto donde acaba", () => {
    const pilar = (id: string, x: number, y: number) => ({ id, x, y, desde: "Cim", hasta: "N1", seccion: "S" });
    // B, a 16 cm del eje: su cara queda a 1 cm. C, a 14 cm: el eje lo atraviesa
    const p = proyecto([pilar("A", 0, 0), pilar("B", 3, 0.16), pilar("C", 6, 0.14), pilar("D", 9, 0)]);
    expect(dibujar(p, [[0, 0], [9, 0]]).vigas).toEqual([[[0, 0], [6, 0]], [[6, 0], [9, 0]]]);
    // Hasta la cara de fuera del último: sin un trozo dentro de él
    const q = proyecto([pilar("A", 0, 0), pilar("D", 9, 0.1)]);
    expect(dibujar(q, [[0, 0], [9.15, 0]]).vigas.length).toBe(1);
  });

  it("en una línea oblicua corta en el pie de la perpendicular desde el centro", () => {
    const pilar = (id: string, x: number, y: number) => ({ id, x, y, desde: "Cim", hasta: "N1", seccion: "S" });
    const v = dibujar(proyecto([pilar("A", 0, 0), pilar("B", 4.05, 2.95), pilar("C", 8, 6)]), [[0, 0], [8, 6]]).vigas;
    expect(v.length).toBe(2);
    const [x, y] = v[0]![1]!;
    expect(Math.abs(x * 0.6 - y * 0.8)).toBeLessThan(1e-12);
    expect((4.05 - x) * 0.8 + (2.95 - y) * 0.6).toBeCloseTo(0, 12);
  });

  it("para el cálculo es lo mismo: compila sin errores y con los mismos nudos y barras que sin cortar", () => {
    const cuenta = (porVanos?: boolean) => {
      const r = compilar(dibujar(proyecto(), CENTROS, "eje", porVanos).proyecto.modelo);
      if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
      return [r.modelo.nudos.length, r.modelo.barras!.length];
    };
    expect(cuenta()).toEqual(cuenta(false));
  });
});
