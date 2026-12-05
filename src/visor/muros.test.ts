/**
 * MU2 (`docs/fem3d/muros.md` §4.2): Resultados · Muros del visor, con el muestrario.
 * - La consulta de un muro y la de una franja son las de `fem consultar muro` y `fem consultar franja`,
 *   bit a bit.
 * - El máximo de cada fila de la planta es el mayor de las franjas de esa dirección y esa cara de la
 *   consulta del muro.
 * - Las franjas desarrolladas casan con las de la consulta.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { consultar } from "../agente/consultas.ts";
import { franjaDeMuro, muro } from "../agente/muros.ts";
import { sha256 } from "../compilador/huella.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { reaccionesPorCaso } from "./datos.ts";
import { datosFranjaMuro, datosMuro, datosMuros } from "./muros.ts";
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

describe("MU2: Resultados · Muros", () => {
  let s: Sesion;
  beforeAll(async () => {
    const a = Sesion.abrir(readFileSync(join(RAIZ, "ejemplos/muestrario/proyecto.json"), "utf8"), MOTOR);
    if (!a.valido) throw new Error("no abre");
    s = a.sesion;
    expect((await s.calcular()).ok).toBe(true);
  }, 180_000);

  it("la consulta del muro y la de una franja, las de fem consultar", () => {
    const cj = valido(s.conjunto(D, "esfuerzos"));
    const d = valido(datosMuro(s, "M1", "vertical-derecha", D));
    expect(JSON.stringify(d.consulta)).toBe(JSON.stringify(valido(muro(s.q!, cj, "M1", { todos: true }))));
    expect(d.escena).toBeTruthy();
    const id = d.franjas.find((f) => f.direccion === "vertical")!.id;
    expect(JSON.stringify(valido(datosFranjaMuro(s, id, D)))).toBe(JSON.stringify(valido(franjaDeMuro(s.q!, cj, id))));
    // Por la orden: también por `consultar` («franja» con el id de una franja de un muro)
    const c = consultar(s.q!, "franja", { id, combinaciones: () => ({ valido: true, valor: cj }) } as never);
    expect(c.valido).toBe(true);
  }, 120_000);

  it("las franjas desarrolladas son las de la consulta, con su dirección", () => {
    const d = valido(datosMuro(s, "M2", "horizontal-izquierda", D));
    expect(d.franjas.map((f) => f.id)).toEqual(d.consulta.franjas.map((f) => f.id));
    for (const f of d.franjas) {
      const [s0, z0, s1, z1] = f.caja;
      expect(s1).toBeGreaterThan(s0);
      expect(z1).toBeGreaterThan(z0);
      expect(f.id.includes(f.direccion === "vertical" ? ":V" : ":H")).toBe(true);
    }
  }, 120_000);

  it("el máximo de cada fila de la planta, el mayor de las franjas de la consulta en esa cara", () => {
    const r = valido(datosMuros(s, "PB", "vertical-derecha", D));
    expect(r.plantas).toContain("PB");
    expect(r.filas.map((f) => f.id).sort()).toEqual(["M1", "M2"]);
    for (const f of r.filas) {
      const c = valido(datosMuro(s, f.id, "vertical-derecha", D)).consulta;
      const mayor = Math.max(0, ...c.franjas.filter((x) => x.direccion === "vertical" && x.derecha).map((x) => x.derecha!.v));
      expect(f.maximo).not.toBeNull();
      expect(f.maximo!.v).toBeCloseTo(mayor, 9);
    }
  }, 120_000);

  it("la reacción por metro de la base: Σ media·largo es el Fz del muro, y la ventana de 1 m nunca da menos que la media", () => {
    const r = valido(reaccionesPorCaso(s));
    const muros = r.objetos.filter((o) => o.tipo === "muro");
    expect(muros.length).toBeGreaterThan(0);
    for (const o of muros) {
      expect(o.porMetro?.length).toBeGreaterThan(0);
      r.casos.forEach((_, k) => {
        const suma = o.porMetro!.reduce((a, t) => a + t.R[k]!.media * t.largo, 0);
        const Fz = o.R[k]![2]!;
        expect(Math.abs(suma - Fz)).toBeLessThan(1e-6 * Math.max(1, Math.abs(Fz)));
        for (const t of o.porMetro!) expect(t.R[k]!.maximo).toBeGreaterThanOrEqual(t.R[k]!.media - 1e-9);
      });
    }
  }, 120_000);

  it("un muro que no existe, un error", () => {
    expect(datosMuro(s, "no-existe", "compresion", D).valido).toBe(false);
    expect(datosMuros(s, "no-existe", "compresion", D).valido).toBe(false);
  });
});
