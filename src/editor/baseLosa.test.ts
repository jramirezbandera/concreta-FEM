/**
 * La armadura base de una losa desde Propiedades del forjado (2026-12-05): se guarda como del
 * usuario (`baseFija`), conserva los refuerzos y los cercos, y volver a la del programa la suelta.
 */
import { describe, expect, it } from "vitest";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ArmadoForjado, BarrasForjado } from "../comprobaciones/armado.ts";
import { barrasDeBorrador, baseDeLosa, borradorDe, DIAMETROS_BASE, ponerBaseLosa, soltarBaseLosa } from "./baseLosa.ts";

const cuatro = (b: BarrasForjado): ArmadoForjado["base"] => ({ "x-inf": b, "x-sup": b, "y-inf": b, "y-sup": b });
const D10 = cuatro({ diametro: 10, separacion: 200 });
const D12 = cuatro({ diametro: 12, separacion: 150 });
const refuerzo = { armadura: "x-sup" as const, s: [0, 2] as [number, number], t: [0, 1] as [number, number], barras: { diametro: 12, separacion: 200 } };

describe("La armadura base de una losa, desde el forjado", () => {
  it("los diámetros que se ofrecen empiezan en Ø10", () => {
    expect(DIAMETROS_BASE[0]).toBe(10);
    expect(DIAMETROS_BASE).not.toContain(8);
  });

  it("escrita, es del usuario y conserva los refuerzos y los cercos de la losa y lo de las demás", () => {
    const previo: ArmadoProyecto = { forjados: { L1: { base: D10, refuerzos: [refuerzo] }, L2: { base: D10 } }, pilares: {} };
    const r = ponerBaseLosa(previo, "L1", D12);
    expect(r.forjados!.L1).toEqual({ base: D12, refuerzos: [refuerzo], baseFija: true });
    expect(r.forjados!.L2).toBe(previo.forjados!.L2);
    expect(r.pilares).toBe(previo.pilares);
    expect(baseDeLosa(r, "L1")).toEqual({ base: D12, fija: true, refuerzos: 1, cercos: 0 });
    // Sin armado previo, sólo la base
    expect(ponerBaseLosa(undefined, "L3", D10)).toEqual({ forjados: { L3: { base: D10, baseFija: true } } });
    // La parrilla de los ábacos va si se da y se quita si no
    const conAbacos = ponerBaseLosa(undefined, "R", D10, D12);
    expect(conAbacos.forjados!.R!.abacos).toEqual(D12);
    expect(ponerBaseLosa(conAbacos, "R", D10).forjados!.R!.abacos).toBeUndefined();
  });

  it("que la proponga el programa: sin refuerzos ni cercos, el armado de la losa se quita; con ellos, sólo la marca", () => {
    const solo = ponerBaseLosa(undefined, "L", D10);
    expect(soltarBaseLosa(solo, "L")).toEqual({});
    const con = ponerBaseLosa({ forjados: { L: { base: D10, refuerzos: [refuerzo] } } }, "L", D12);
    expect(soltarBaseLosa(con, "L")).toEqual({ forjados: { L: { base: D12, refuerzos: [refuerzo] } } });
    expect(soltarBaseLosa(undefined, "L")).toBeUndefined();
  });

  it("el borrador: ida y vuelta, y lo que falta o no vale se dice", () => {
    expect(barrasDeBorrador(borradorDe(D12, false), false, "la base")).toEqual({ ok: true, barras: D12 });
    const nervios = cuatro({ diametro: 12, n: 2 });
    expect(barrasDeBorrador(borradorDe(nervios, true), true, "los nervios,")).toEqual({ ok: true, barras: nervios });
    expect(barrasDeBorrador(borradorDe(undefined, false), false, "la base")).toEqual({ ok: true, vacio: true });
    const b = borradorDe(D12, false);
    expect(barrasDeBorrador({ ...b, "y-sup": { diametro: "12", cuanto: "" } }, false, "la base")).toEqual({ ok: false, error: "Falta la separación de la base y superior." });
    expect(barrasDeBorrador({ ...b, "x-inf": { diametro: "", cuanto: "200" } }, false, "la base")).toEqual({ ok: false, error: "Falta el diámetro de la base x inferior." });
    const r = barrasDeBorrador({ ...borradorDe(nervios, true), "x-sup": { diametro: "12", cuanto: "1,5" } }, true, "los nervios,");
    expect(r.ok).toBe(false);
  });
});
