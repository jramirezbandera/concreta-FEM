import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { resumenObjeto, textoCoartados } from "./resumenObjeto.ts";
import { objetosTabla, type NombreTabla } from "./tablas.ts";

const m = (JSON.parse(readFileSync(new URL("../../ejemplos/muestrario/proyecto.json", import.meta.url), "utf8")) as { modelo: ModeloFisico }).modelo;
const de = (t: NombreTabla, id: string) => resumenObjeto(m, t, objetosTabla(m, t).find((o) => o.id === id)!)?.replace(/\u00a0/g, " ");

describe("la línea que define a un objeto en la cabecera de su ficha", () => {
  it("cada tipo dice su sección o canto, su material, su medida y dónde está", () => {
    expect(de("pilares", "P1")).toBe("P40x40 · HA-30 · de PB a CUB (6,20 m)");
    expect(de("vigas", "V1")).toBe("V30x40 · HA-30 · 3,00 m · en PB");
    expect(de("forjados", "L2")).toBe("canto 30 cm · HA-30 · 189 m² · en PL1");
    expect(de("forjados", "F1")).toBe("VT-70 · HA-30 · 189 m² · en CUB");
    expect(de("muros", "M1")).toBe("30 cm · HA-30 · 58,00 m en 4 tramos · de CIM a PB (3,50 m)");
    expect(de("apoyosLineales", "AL1")).toBe("Sólo vertical · 11,00 m · en PB");
    expect(de("plantas", "PB")).toBeUndefined();
  });

  it("lo que sujeta un apoyo, en palabras", () => {
    const c = (t: string) => textoCoartados([...t].map((x) => x === "1"));
    expect(c("111111")).toBe("empotrado");
    expect(c("111000")).toBe("articulado");
    expect(c("101010")).toBe("sujeta X, Z; no gira en Y");
    expect(c("000000")).toBe("no sujeta nada");
  });
});
