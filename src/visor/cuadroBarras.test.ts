/**
 * Resultados · Barras: el cuadro de las barras entre dos niveles (pedido `barras`), sus diagramas en el 3D,
 * en la planta y en el alzado, y de dónde sale la tracción de una diagonal.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { pieza, reacciones, type Extremo } from "../agente/consultas.ts";
import { VERSION_ESQUEMA } from "../agente/proyecto.ts";
import { plantaAltaBarra, puntosBarra } from "../compilador/barras.ts";
import { inclinacionFisico, puntosBarraInclinada } from "../compilador/inclinacion.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { sha256 } from "../compilador/huella.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { cubiertaParYNudillo, porticoArriostrado } from "../pruebas/barras.ts";
import { datosBarras, datosViga } from "./datos.ts";
import { Sesion, type EleccionCombinaciones } from "./sesion.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const WASM = readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm"));
const MOTOR = sha256(new Uint8Array(WASM));
const D: EleccionCombinaciones = { tipo: "defecto" };
const valido = <T>(r: { valido: true; valor: T } | { valido: false; diagnosticos: unknown }): T => {
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
  return r.valor;
};
const abrir = async (texto: string): Promise<Sesion> => {
  const a = Sesion.abrir(texto, MOTOR);
  if (!a.valido) throw new Error("no abre");
  expect((await a.sesion.calcular()).ok).toBe(true);
  return a.sesion;
};
const deModelo = (modelo: ModeloFisico) => abrir(JSON.stringify({ esquema: VERSION_ESQUEMA, modelo }));
const casaDeMadera = () => abrir(readFileSync(join(RAIZ, "validacion", "ejemplos", "app", "madera.json"), "utf8"));

beforeAll(async () => {
  await iniciarNucleo(WASM);
});

describe.each([
  ["arriostrado", () => deModelo(porticoArriostrado())],
  ["par y nudillo", () => deModelo(cubiertaParYNudillo())],
  ["la casa de madera", casaDeMadera],
] as [string, () => Promise<Sesion>][])("cuadro de barras: %s", (_n, crear) => {
  let s: Sesion;
  beforeAll(async () => {
    s = await crear();
  }, 60_000);

  it("cada barra, una sola vez, en la planta de su extremo de arriba y con los extremos de la consulta y de Diagramas", () => {
    const f = s.proyecto.modelo;
    const conj = valido(s.conjunto(D, "esfuerzos"));
    const inc = inclinacionFisico(f);
    const vistas: string[] = [];
    for (const p of f.plantas)
      for (const x of valido(datosBarras(s, p.id, D)).filas) {
        vistas.push(x.barra);
        const b = f.barras!.find((y) => y.id === x.barra)!;
        expect(plantaAltaBarra(f.plantas, [b.inicio.planta, b.fin.planta])).toBe(p.id);
        const c = valido(pieza(s.q!, conj, x.barra)) as { longitud: number; extremos: Record<string, Extremo> };
        expect(x.extremos).toEqual(c.extremos);
        // Entera, también si otra barra acaba en ella y la parte; y hasta el faldón, si acaba en uno
        const [A, B] = puntosBarraInclinada(f.plantas, b, inc)!;
        expect(x.longitud).toBeCloseTo(Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]), 6);
        const v = valido(datosViga(s, x.barra, "N", D));
        expect(v.longitud).toBe(x.longitud);
        expect(Math.max(...v.envolvente.map((q) => q.max))).toBeCloseTo(x.extremos["N+"]!.v, 9);
        expect(Math.min(...v.envolvente.map((q) => q.min))).toBeCloseTo(x.extremos["N-"]!.v, 9);
      }
    expect(vistas.sort()).toEqual(f.barras!.map((b) => b.id).sort());
    expect(valido(datosBarras(s, null, D)).filas.map((x) => x.barra).sort()).toEqual(vistas);
  });

  it("el 3D, la planta y el alzado, sólo con las barras y con esos valores", () => {
    const f = s.proyecto.modelo;
    const barras = new Set(f.barras!.map((b) => b.id));
    const todas = valido(s.diagramas3D({ esfuerzo: "N", combinaciones: D, planta: null, piezas: "barras" }));
    expect(new Set(todas.piezas.map((x) => x.id))).toEqual(barras);
    // «Vigas» ya no lleva las barras
    expect(valido(s.diagramas3D({ esfuerzo: "My", combinaciones: D, planta: null, piezas: "vigas" })).piezas.every((x) => !barras.has(x.id))).toBe(true);
    for (const p of f.plantas) {
      const filas = valido(datosBarras(s, p.id, D)).filas;
      const d3 = valido(s.diagramas3D({ esfuerzo: "N", combinaciones: D, planta: p.id, piezas: "barras" }));
      expect(new Set(d3.piezas.map((x) => x.id))).toEqual(new Set(filas.map((x) => x.barra)));
      const e = valido(s.escenaA4(p.id, { vista: "vigas", esfuerzo: "N", combinaciones: D, de: "barras" }));
      for (const x of e.extremos) {
        const fila = filas.find((y) => y.barra === x.objeto)!;
        expect(x.valor).toBeCloseTo(fila.extremos[x.valor > 0 ? "N+" : "N-"]!.v, 9);
      }
    }
    for (const eje of s.estado().ejes) {
      const e = valido(s.alzadoA4({ eje: eje.id }, { esfuerzo: "N", combinaciones: D, de: "barras" }));
      for (const x of e.extremos) expect(barras.has(x.objeto!)).toBe(true);
    }
  });
});

it("las diagonales de la casa de madera se llevan el viento a la base, unas a tracción y otras a compresión", async () => {
  const s = await casaDeMadera();
  const q = s.q!;
  const f = s.proyecto.modelo;
  const conj = valido(s.conjunto({ tipo: "caso", caso: "W-Y2-e" }, "esfuerzos"));
  const Fy = valido(reacciones(q, conj, { todos: true })).totales[0]!.F[1]!;
  let suma = 0;
  const N: Record<string, number> = {};
  for (const id of ["D0-O1", "D0-O2", "D0-E1", "D0-E2"]) {
    N[id] = (valido(pieza(q, conj, id)) as { extremos: Record<string, Extremo> }).extremos["N+"]!.v;
    const [A, B] = puntosBarra(f.plantas, f.barras!.find((b) => b.id === id)!)!;
    suma += (Math.abs(N[id]) * Math.abs(B[1] - A[1])) / Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
  }
  expect(N["D0-O1"]! * N["D0-O2"]!).toBeLessThan(0);
  expect(N["D0-E1"]! * N["D0-E2"]!).toBeLessThan(0);
  // El resto, el cortante de los pilares
  expect(Math.abs(suma / Fy - 1)).toBeLessThan(0.01);
}, 60_000);
