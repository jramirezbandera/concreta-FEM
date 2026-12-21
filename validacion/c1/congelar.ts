/**
 * Referencia congelada de C1 (regla de oro 1): para cada modelo físico, el modelo analítico que da
 * el compilador, su mapeo y los resultados completos de todos los casos:
 * - SAP2000 1-022 como modelo físico (`fisico-1022.json`), sin modificadores;
 * - el edificio objetivo reducido (2 plantas, 3 × 2 vanos) de `banco.ts`;
 * - tres modelos físicos aleatorios (semillas 6 y 13 con diafragma, 21 sin él) con pilares girados
 *   o que acaban una planta antes, vigas continuas y por vano, secundarias en T, voladizos, rótulas y cargas
 *   de todos los tipos.
 * Los demás, con las opciones por defecto (factor de zona rígida 0,5 y modificadores de D4). El test
 * (src/compilador/congelado-c1.test.ts) los recompila y recalcula con los dos solvers.
 *
 * LV-d (compilador LVD1): los modelos de antes llevan `zonaRigidaBase: false` (la zona rígida sólo en
 * la cabeza de los tramos de pilar: los mismos bits que antes de LV-d); los terminados en `-lvd`, la
 * de LVD1 (también en la base de los tramos sobre un forjado, como CYPECAD).
 *
 * RV-b (compilador RV1): todos los de antes llevan `planoForjado: "medio"` (los mismos bits); los
 * terminados en `-rvb`, el de por defecto (los nudos del forjado en su cara superior y la cabeza de los
 * pilares rígida en todo el canto, como CYPECAD).
 *
 * TP (2026-12-21): todos los de antes llevan el D4 de antes (`MODIFICADORES_D4_ANTES`, los pilares con la
 * J entera: los mismos bits; `conD4Antes`, también en las referencias que se montan sobre estos modelos); el
 * terminado en `-tp`, el D4 de por defecto (J ×0,1 también en los pilares de hormigón).
 *
 * Sólo se regenera a sabiendas (un cambio validado aparte, o un cambio del generador aleatorio):
 *   bun validacion/c1/congelar.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import { MODIFICADORES_D4, MODIFICADORES_D4_ANTES, type ModeloFisico, type OpcionesCompilacion } from "../../src/compilador/fisico.ts";
import type { Mapeo } from "../../src/compilador/mapeo.ts";
import { calcular, type OpcionesCalculo } from "../../src/motor/calcular.ts";
import type { ModeloAnalitico } from "../../src/motor/modelo.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { casosValidos } from "../../src/pruebas/comparar.ts";
import { fisicoAleatorio } from "../../src/pruebas/fisicoAleatorio.ts";
import { edificioObjetivo } from "./banco.ts";

export interface ModeloCongelado {
  fisico: ModeloFisico;
  /** Por defecto, las de `compilar`; 1-022, sin modificadores, como su modelo de SAP2000. */
  opciones?: OpcionesCompilacion;
}

/** TP: las opciones de una referencia de antes, con el D4 de antes si no dice otros modificadores. */
export const conD4Antes = (o: OpcionesCompilacion | undefined): OpcionesCompilacion => ({ modificadores: MODIFICADORES_D4_ANTES, ...o });

export const MODELOS_CONGELADOS_C1: Record<string, () => ModeloCongelado> = {
  "sap-1-022": () => ({ fisico: JSON.parse(readFileSync(join(import.meta.dirname, "fisico-1022.json"), "utf8")) as ModeloFisico, opciones: { modificadores: {}, zonaRigidaBase: false, planoForjado: "medio" } }),
  "edificio-2x3x2": () => ({ fisico: edificioObjetivo(2, 3, 2), opciones: { zonaRigidaBase: false, planoForjado: "medio" } }),
  "aleatorio-6": () => ({ fisico: fisicoAleatorio(6), opciones: { zonaRigidaBase: false, planoForjado: "medio" } }),
  "aleatorio-13": () => ({ fisico: fisicoAleatorio(13), opciones: { zonaRigidaBase: false, planoForjado: "medio" } }),
  "aleatorio-21-sin-diafragma": () => ({ fisico: fisicoAleatorio(21, { diafragma: false }), opciones: { zonaRigidaBase: false, planoForjado: "medio" } }),
  // LV-d (compilador LVD1, 2026-10-20): la zona rígida también en la base de los tramos sobre un forjado (la de LVD1)
  "edificio-2x3x2-lvd": () => ({ fisico: edificioObjetivo(2, 3, 2), opciones: { planoForjado: "medio" } }),
  "aleatorio-13-lvd": () => ({ fisico: fisicoAleatorio(13), opciones: { planoForjado: "medio" } }),
  // RV-b (compilador RV1, 2026-10-20): los nudos del forjado en su cara superior y la cabeza de los pilares rígida en todo el canto (por defecto)
  "edificio-2x3x2-rvb": () => ({ fisico: edificioObjetivo(2, 3, 2) }),
  "aleatorio-13-rvb": () => ({ fisico: fisicoAleatorio(13) }),
  // TP (2026-12-21): la torsión de los pilares de hormigón ×0,1 (el D4 de por defecto)
  "edificio-2x3x2-tp": () => ({ fisico: edificioObjetivo(2, 3, 2), opciones: { modificadores: MODIFICADORES_D4 } }),
};

export interface ReferenciaC1 {
  modelo: ModeloAnalitico;
  mapeo: Mapeo;
  casos: { u: number[]; reacciones: number[]; esfuerzosBarras: number[] }[];
}

export function referenciaC1(f: () => ModeloCongelado, solver: OpcionesCalculo["solver"] = "nucleo"): ReferenciaC1 {
  const { fisico, opciones: o } = f();
  const r = compilar(fisico, conD4Antes(o));
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  const casos = casosValidos(calcular(r.modelo, { solver })).map((c) => ({ u: [...c.u], reacciones: [...c.reacciones], esfuerzosBarras: [...c.esfuerzosBarras] }));
  return { modelo: r.modelo, mapeo: r.mapeo, casos };
}

if (import.meta.main) {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
  const salida = Object.fromEntries(Object.entries(MODELOS_CONGELADOS_C1).map(([k, f]) => [k, referenciaC1(f)]));
  const ruta = join(import.meta.dirname, "..", "..", "src", "compilador", "__fixtures__", "congelado-c1.json");
  writeFileSync(ruta, JSON.stringify(salida));
  console.log(`Escrito ${ruta}`);
}
