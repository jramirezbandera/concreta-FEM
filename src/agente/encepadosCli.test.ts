/** Fase EP1 (`docs/fem3d/encepados.md` §7): los encepados por la CLI: proponer, escribir, comprobar y el informe. */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ejecutar } from "../../cli/ordenes.ts";
import { edificioZapatas } from "../../validacion/co/modelosZapatas.ts";
import { OBRA_EP } from "../../validacion/ep/congelarEncepados.ts";
import type { ArmadoProyecto } from "./armaduraBase.ts";
import { VERSION_ESQUEMA } from "./proyecto.ts";

let ruta = "";
let dir = "";
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "fem-ep-"));
  ruta = join(dir, "proyecto.json");
  writeFileSync(ruta, JSON.stringify({ esquema: VERSION_ESQUEMA, obra: OBRA_EP, modelo: edificioZapatas() }));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

type Salida = { resumen: { encepados?: { encepados: number; cumplen: number }; zapatas?: { zapatas: number } }; encepados?: { pilar: string; filas?: unknown[] }[]; micropilote?: { origen: string; texto: string }; diagnosticos: { codigo: string }[]; escrito?: boolean };
const fem = async (...a: string[]) => {
  const r = await ejecutar(a);
  expect(r.codigo, JSON.stringify(r.json).slice(0, 500)).toBe(0);
  return r.json as unknown as Salida;
};
const armado = () => (JSON.parse(readFileSync(ruta, "utf8")) as { armado?: ArmadoProyecto }).armado;

describe("EP1 por la CLI", () => {
  it("propone, escribe, comprueba y va al informe", async () => {
    // Sin ningún encepado escrito, sólo salen si se piden
    expect((await fem("comprobar", ruta, "--tipo", "zapatas")).encepados).toBeUndefined();
    const p = await fem("armar", ruta, "--tipo", "encepados", "--escribir");
    expect(p).toMatchObject({ escrito: true, resumen: { encepados: { encepados: 9, cumplen: 9 } }, micropilote: { origen: "propuesto" } });
    expect(Object.keys(armado()!.encepados!)).toHaveLength(9);
    expect(armado()!.micropilote!.longitud).toBeGreaterThan(4);
    // Al comprobar todo, los encepados salen solos y ningún pilar lleva zapata
    const c = await fem("comprobar", ruta);
    expect(c.resumen).toMatchObject({ encepados: { encepados: 9, cumplen: 9 }, zapatas: { zapatas: 0 } });
    expect(c.diagnosticos.map((d) => d.codigo)).not.toContain("comprobacion/sin-zapata");
    const uno = await fem("comprobar", ruta, "P5", "--tipo", "encepados");
    expect(uno.encepados).toHaveLength(1);
    expect(uno.encepados![0]!.filas!.length).toBeGreaterThan(10);
    const r = await ejecutar(["revisar", ruta]);
    const t = readFileSync(join(dir, ".fem", (r.json as { huella: string }).huella, "informe.md"), "utf8");
    expect(t).toContain("Encepados de micropilotes");
    expect(t).not.toMatch(/CYPE/i);
  }, 60000);
});
