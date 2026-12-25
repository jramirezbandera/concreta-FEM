/**
 * El punzonamiento en el 3D con los forjados inclinados: cada punto, en el plano de su losa (con el
 * perímetro quebrado en la cumbrera), la pared en todo el canto y las ramas de los cercos dentro de él.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { Vec2 } from "../compilador/fisico.ts";
import { sha256 } from "../compilador/huella.ts";
import { inclinacionFisico } from "../compilador/inclinacion.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { cubierta } from "../pruebas/cubiertas.ts";
import { Atendedor } from "./atender.ts";
import type { DatosComprobaciones } from "./comprobaciones.ts";
import { CLASE_CERCOS, type Diagramas3D } from "./diagramas3d.ts";
import type { Pedido } from "./protocolo.ts";
import { repartidosEn } from "./punzonamiento3d.ts";

it("los puntos se reparten a lo largo de los trozos, con media separación en las puntas", () => {
  const r = repartidosEn([[[0, 0], [1, 0], [2, 0]], [[5, 0], [5, 2]]] as Vec2[][], 4);
  expect(r).toEqual([[0.5, 0], [1.5, 0], [5, 0.5], [5, 1.5]]);
  expect(repartidosEn([], 4)).toEqual([]);
});

it.each([0, 30])("a dos aguas, girada %d°: el perímetro y sus cercos van en el plano de cada faldón", async (giro) => {
  const wasm = readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm"));
  await iniciarNucleo(wasm);
  const at = new Atendedor(sha256(new Uint8Array(wasm)));
  const pedir = async <T>(p: object): Promise<T> => {
    const r = await at.atender(p as Pedido);
    if (!r.ok) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
    return r.valor as T;
  };
  const f = cubierta({ p: 0.3, giro, accionCM: "G" });
  f.casos = f.casos.filter((c) => c.id !== "Vx").map((c) => ({ ...c, accion: { tipo: "G" as const } }));
  f.cargas = f.cargas!.filter((c) => c.caso !== "Vx");
  await pedir({ tipo: "abrir", texto: JSON.stringify({ esquema: "concreta-fem/proyecto@1", modelo: f }) });
  await pedir({ tipo: "calcular" });
  const b = { diametro: 12, separacion: 150 };
  const base = { "x-inf": b, "x-sup": b, "y-inf": b, "y-sup": b };
  const armado: ArmadoProyecto = { forjados: { A: { base }, B: { base } }, punzonamiento: Object.fromEntries(f.pilares!.map((p) => [p.id, { N1: { diametro: 8, ramas: 3, separacion: 100 } }])) };
  const t = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "punzonamiento", armado });
  const d = await pedir<Diagramas3D>({ tipo: "punzonamiento-3d", armado });
  expect(d.objetos!.length).toBe(t.partes.length);
  const inc = inclinacionFisico(f);
  const k = Math.hypot(1, 0.3);
  /** Lo que un punto está bajo la cara de arriba, en perpendicular a ella. */
  const prof = (a: ArrayLike<number>, i: number) => {
    const [x, y, z] = [a[i]! + d.origen[0], a[i + 1]! + d.origen[1], a[i + 2]! + d.origen[2]];
    return (Math.min(...["A", "B"].map((l) => inc.cotaLosa(l, x, y)!)) - z) / k;
  };
  // (los dos planos de una cubierta a dos aguas: arriba manda el más bajo)
  const inclinadas = [];
  for (let i = 0; i < d.objetoLinea!.length; i++) {
    const cercos = d.claseLinea![i] === CLASE_CERCOS;
    for (const j of [0, 3]) {
      const h = prof(d.lineas, 6 * i + j);
      // Dentro de un paso de 5 cm la cumbrera puede quedar a mitad de un tramo
      const debe = cercos ? [0.03] : [0, 0.25];
      expect(Math.min(...debe.map((x) => Math.abs(h - x)))).toBeLessThan(0.016);
    }
    inclinadas.push(Math.abs(d.lineas[6 * i + 2]! - d.lineas[6 * i + 5]!));
  }
  expect(Math.max(...inclinadas)).toBeGreaterThan(0.01);
  expect(d.paredes!.triangulos.length).toBeGreaterThan(0);
  const a = d.armaduras!;
  expect(a.barras).toBeGreaterThan(0);
  // El pilar del centro lleva el perímetro entero: cuatro caras por tres ramas en cada uno
  const io = a.objetos.indexOf("P5/N1");
  expect([...a.objeto].filter((x) => x === io).length % 12).toBe(0);
  for (let i = 0; i < a.objeto.length; i++) {
    expect(prof(a.segmentos, 6 * i)).toBeCloseTo(0.03, 1);
    expect(prof(a.segmentos, 6 * i + 3)).toBeCloseTo(0.22, 1);
  }
}, 120_000);
