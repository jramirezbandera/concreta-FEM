import { describe, expect, it } from "vitest";
import { borradorAcero, camposAcero, leerAcero, ponerDatosAcero } from "./aceroDatos.ts";

describe("AE: los datos de una pieza de acero en un formulario", () => {
  it("los campos de cada clase de pieza", () => {
    expect(camposAcero("pilar").map((c) => c.clave)).toEqual(["betaY", "betaZ"]);
    expect(camposAcero("barra").map((c) => c.clave)).toEqual(["betaY", "betaZ"]);
    expect(camposAcero("viga").map((c) => c.clave)).toEqual(["lcrSup", "lcrInf", "betaY", "betaZ"]);
  });

  it("ida y vuelta, con coma decimal y sólo lo escrito", () => {
    expect(borradorAcero(undefined)).toEqual({ lcrSup: "", lcrInf: "", betaY: "", betaZ: "" });
    expect(borradorAcero({ betaY: 2, lcrSup: 0, lcrInf: 2.5 })).toEqual({ lcrSup: "0", lcrInf: "2,5", betaY: "2", betaZ: "" });
    expect(leerAcero({ lcrSup: "0", lcrInf: " 2,5 ", betaY: "2", betaZ: "" })).toEqual({ ok: true, datos: { lcrSup: 0, lcrInf: 2.5, betaY: 2 } });
    expect(leerAcero({})).toEqual({ ok: true, datos: null });
    expect(leerAcero({ betaY: "dos" }).ok).toBe(false);
    expect(leerAcero({ betaZ: "0" }).ok).toBe(false);
    expect(leerAcero({ lcrSup: "-1" }).ok).toBe(false);
  });

  it("poner y quitar los de una pieza no toca lo demás del armado", () => {
    const previo = { pilares: { P1: {} }, acero: { V1: { lcrSup: 2 } } } as never;
    const con = ponerDatosAcero(previo, "S1", { betaY: 2 });
    expect(con).toEqual({ pilares: { P1: {} }, acero: { V1: { lcrSup: 2 }, S1: { betaY: 2 } } });
    expect(ponerDatosAcero(con, "S1", null)).toEqual(previo);
    expect(ponerDatosAcero(ponerDatosAcero(undefined, "S1", { betaY: 2 }), "S1", null)).toEqual({});
  });
});
