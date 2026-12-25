/**
 * JU5 (`docs/fem3d/justificacion.md` §10): lo mismo que `justificacion.test.ts` con lo demás, también por el worker:
 * el acero, la madera, los muros con sus zapatas corridas y los encepados (con la ficha del micropilote de la obra).
 * Las escaleras, las viguetas, las chapas y la fábrica, en `src/comprobaciones/justificar/`.
 */
import { describe, expect, it } from "vitest";
import { edificioZapatas } from "../../validacion/co/modelosZapatas.ts";
import { OBRA_EP } from "../../validacion/ep/congelarEncepados.ts";
import { medianeraDosMuros } from "../../validacion/mu/modelosCorrida.ts";
import { abrirArmado, justificarTodas, type TipoJustificado } from "../pruebas/justificaciones.ts";

const EJEMPLOS: [string, TipoJustificado[], string[]][] = [
  ["1022", ["vigas", "pilares"], ["vigas:acero", "pilares:acero"]],
  ["madera", ["vigas", "pilares"], ["vigas:madera", "pilares:madera"]],
  ["nucleo", ["muros", "zapatas"], ["muros", "zapatas", "zapatas:zapataCorrida"]],
];
describe.each(EJEMPLOS)("la justificación de %s", (nombre, tipos, clases) => {
  it("llega al número de cada comprobación", async () => {
    const { malas, cuenta } = await justificarTodas(await abrirArmado(nombre, tipos), tipos, { desglose: () => false });
    expect(malas).toEqual([]);
    for (const c of clases) expect(cuenta[c] ?? 0, `${c} · ${JSON.stringify(cuenta)}`).toBeGreaterThan(20);
  }, 240_000);
});

describe("los encepados", () => {
  it("los de los pilares, sus vigas y el micropilote de la obra", async () => {
    const modelo = edificioZapatas();
    const x = await abrirArmado({ modelo, obra: OBRA_EP, armado: { encepados: Object.fromEntries(modelo.pilares!.map((p) => [p.id, {}])), vigasCimentacion: { VC1: { de: "P1", a: "P2" } } } }, ["encepados"]);
    const { malas, cuenta } = await justificarTodas(x, ["encepados"], { desglose: () => false });
    expect(malas).toEqual([]);
    for (const c of ["encepados:encepado", "encepados:micropilote", "encepados:vigasCimentacion"]) expect(cuenta[c] ?? 0, `${c} · ${JSON.stringify(cuenta)}`).toBeGreaterThan(0);
  }, 120_000);

  it("los corridos de los muros", async () => {
    const modelo = medianeraDosMuros();
    const x = await abrirArmado({ modelo, obra: OBRA_EP, armado: { encepadosCorridos: Object.fromEntries(modelo.muros!.map((w) => [w.id, {}])) } }, ["muros", "encepados"]);
    const { malas, cuenta } = await justificarTodas(x, ["encepados"], { desglose: () => false });
    expect(malas).toEqual([]);
    expect(cuenta["encepados:encepadoCorrido"] ?? 0, JSON.stringify(cuenta)).toBeGreaterThan(20);
  }, 120_000);
});
