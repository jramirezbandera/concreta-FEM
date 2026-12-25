/**
 * JU4 (`docs/fem3d/justificacion.md` §2 y §4): lo mismo que `justificacion.test.ts` con las losas y las zapatas de dos
 * ejemplos: cada fila se justifica por el worker y llega a su número, con lo que pone cada hipótesis. Con entradas al
 * azar, `src/comprobaciones/justificar/losasZapatas.test.ts`.
 */
import { describe, expect, it } from "vitest";
import { abrirArmado, justificarTodas } from "../pruebas/justificaciones.ts";

describe.each(["muestrario", "vivienda"])("la justificación de las losas y las zapatas de %s", (nombre) => {
  it("llega al número de cada comprobación, con sus hipótesis", async () => {
    const { malas, cuenta } = await justificarTodas(await abrirArmado(nombre, ["losas", "zapatas"]), ["losas", "zapatas"]);
    expect(malas).toEqual([]);
    expect(cuenta.losas).toBeGreaterThan(100);
    expect(cuenta.zapatas).toBeGreaterThan(25);
  }, 240_000);
});
