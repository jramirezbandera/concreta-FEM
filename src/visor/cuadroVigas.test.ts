/**
 * Resultados · Vigas: el cuadro de las vigas de una planta (pedido `vigas`) da, viga a viga, los vanos
 * de `fem consultar pieza` (los de Diagramas, `datosViga`) bit a bit, sólo de las vigas de esa planta.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { sha256 } from "../compilador/huella.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { datosViga, datosVigas } from "./datos.ts";
import { Sesion, type EleccionCombinaciones } from "./sesion.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const WASM = readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm"));
const MOTOR = sha256(new Uint8Array(WASM));
const D: EleccionCombinaciones = { tipo: "defecto" };
const valido = <T>(r: { valido: true; valor: T } | { valido: false; diagnosticos: unknown }): T => {
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
  return r.valor;
};

beforeAll(async () => {
  await iniciarNucleo(WASM);
});

describe.each([
  ["nucleo", "validacion/a2/agente/nucleo/proyecto.json"],
  ["1022", "validacion/a2/agente/1022/proyecto.json"],
])("cuadro de vigas con %s", (_n, ruta) => {
  let s: Sesion;
  beforeAll(async () => {
    const a = Sesion.abrir(readFileSync(join(RAIZ, ruta), "utf8"), MOTOR);
    if (!a.valido) throw new Error("no abre");
    s = a.sesion;
    expect((await s.calcular()).ok).toBe(true);
  }, 120_000);

  it("cada viga de cada planta, con los vanos de Diagramas", () => {
    const f = s.proyecto.modelo;
    let n = 0;
    for (const p of f.plantas) {
      const d = valido(datosVigas(s, p.id, D));
      expect(d.filas.map((x) => x.viga).sort()).toEqual((f.vigas ?? []).filter((v) => v.planta === p.id).map((v) => v.id).sort());
      for (const fila of d.filas) {
        const v = valido(datosViga(s, fila.viga, "My", D));
        expect(fila.vanos).toEqual(v.vanos);
        expect(fila.longitud).toBe(v.longitud);
        n++;
      }
    }
    expect(n).toBeGreaterThan(0);
  }, 120_000);
});
