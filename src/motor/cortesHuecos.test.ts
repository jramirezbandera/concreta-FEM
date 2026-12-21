/**
 * Hueco 5 de `auditoria.md` §5: la batería de cortes, con lo que no tenía. Un corte que separa el
 * modelo cierra el equilibrio con el lado A (−(cargas + reacciones), por otro camino:
 * `validacion/e5/cortes.ts`) a ≤ 1e-9, y las metamórficas (giro, renumeración, barras y láminas
 * invertidas) no lo cambian:
 * - con desplazamientos impuestos (un asiento y un giro impuestos en los apoyos);
 * - con empotramiento parcial (CY-b, α < 1 en los dos extremos de una barra que cruza el corte);
 * - con la normal de todas las láminas invertida (en el equilibrio, no sólo en las metamórficas).
 * Con impuestos, las metamórficas van sin giro: un uz impuesto girado ya no es un uz.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { cortesCompletos, erroresCortesCompletos, erroresMetamorficosCorte, GIRO_CORTES } from "../../validacion/e5/cortes.ts";
import { BASE_E5 } from "../../validacion/e5/fuerzasNodales.ts";
import { laminaPlegada } from "../../validacion/e3/metamorficas.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { ARTICULADO, carga, Constructor, seccionRectangularTimoshenko } from "../pruebas/constructor.ts";
import { edificio } from "../pruebas/edificio.ts";
import { invertirLaminas } from "../pruebas/transformar.ts";
import type { Corte } from "./cortes.ts";
import type { ModeloAnalitico } from "./modelo.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const grande = [-100, 100] as const;
const vertical = (x: number, id: string): Corte => ({ id, origen: [x, 0.37, 1.1], x: [1, 0, 0], vz: [0, 0, 1], y: grande, z: grande });
const horizontal = (z: number, id: string): Corte => ({ id, origen: [2.5, 0, z], x: [0, 0, 1], vz: [1, 0, 0], y: grande, z: grande });

/** El pórtico de E5 (offsets, liberación y cargas de barra), con lo que se pida. */
function portico(o: { alfa?: [number, number]; impuestos?: boolean }): ModeloAnalitico {
  const m = new Constructor();
  const s = seccionRectangularTimoshenko(0.3, 0.5);
  const a = m.nudo(0, 0, 0);
  const b = m.nudo(0, 0, 3);
  const c = m.nudo(5, 0, 3);
  const d = m.nudo(5, 0, 0);
  m.barra(a, b, s, [1, 0, 0], o.alfa ? { empotramiento: { j: o.alfa[1] } } : {});
  m.barra(b, c, s, [0, 0, 1], { offsets: { i: [0.2, 0, -0.1], j: [-0.2, 0, -0.1] }, ...(o.alfa ? { empotramiento: { i: o.alfa[0], j: o.alfa[1] } } : { liberaciones: { j: [false, false, false, false, true, false] } }) });
  m.barra(d, c, s, [1, 0, 0], o.alfa ? { empotramiento: { i: o.alfa[0] } } : {});
  m.apoyo(a);
  m.apoyo(d, ARTICULADO);
  const barras = [
    { tipo: "distribuida" as const, barra: 1, ejes: "global" as const, qa: [0, 0, -12] as [number, number, number], qb: [0, -1, -6] as [number, number, number], a: 0.4, b: 4.1 },
    { tipo: "puntual" as const, barra: 1, ejes: "local" as const, x: 1.7, F: [1, 2, -9] as [number, number, number], M: [0.5, 3, -1] as [number, number, number] },
    { tipo: "distribuida" as const, barra: 0, ejes: "local" as const, qa: [0, 1, 2] as [number, number, number] },
  ];
  m.caso("G", [carga(b, { fx: 4 })], [], barras);
  // Un asiento de 1 cm en el apoyo articulado y un giro de 2 mrad en el empotrado, con las cargas
  if (o.impuestos)
    m.caso(
      "asiento",
      [carga(c, { fz: -15 })],
      [
        { nudo: d, gdl: 2, valor: -0.01 },
        { nudo: a, gdl: 4, valor: 0.002 },
      ],
      barras,
    );
  return m.modelo();
}

const cortesPortico = [vertical(1.3, "x = 1,3 (la viga)"), vertical(4, "x = 4 (la viga)"), horizontal(1.5, "z = 1,5 (los pilares)"), horizontal(2.7, "z = 2,7 (junto a la cabeza)")];

describe("hueco 5: cortes con impuestos, empotramiento parcial y la normal invertida", () => {
  const casos: [string, () => ModeloAnalitico, Corte[]][] = [
    ["pórtico con desplazamientos impuestos", () => portico({ impuestos: true }), cortesPortico],
    ["pórtico con empotramiento parcial (α = 0,3 y 0,6)", () => portico({ alfa: [0.3, 0.6] }), cortesPortico],
    ["pórtico con empotramiento parcial e impuestos", () => portico({ alfa: [0.05, 0.9], impuestos: true }), cortesPortico],
    ["lámina plegada con la normal invertida", () => invertirLaminas(laminaPlegada()).modelo, cortesCompletos().find(([n]) => n === "lámina plegada")![2]],
    ["edificio E3 con diafragma y la normal invertida", () => invertirLaminas(edificio({ ...BASE_E5, diafragma: true }).modelo).modelo, cortesCompletos().find(([n]) => n === "edificio E3 con diafragma y huellas")![2]],
  ];
  for (const [nombre, fabrica, cortes] of casos) {
    it(`${nombre}: el equilibrio con el lado A`, () => {
      expect(erroresCortesCompletos(fabrica, cortes).error).toBeLessThan(1e-9);
    });
  }
  // Con desplazamientos impuestos, el giro cambiaría lo que se impone (un uz girado ya no es un
  // uz): sólo la traslación, la renumeración y las barras y láminas invertidas (`girarModelo`).
  const IDENTIDAD = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (const [nombre, fabrica, cortes] of casos.slice(0, 3)) {
    it(`${nombre}: las metamórficas`, () => {
      expect(erroresMetamorficosCorte(fabrica, cortes, nombre.includes("impuestos") ? IDENTIDAD : GIRO_CORTES)).toBeLessThan(1e-9);
    });
  }
});
