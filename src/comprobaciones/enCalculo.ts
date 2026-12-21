/**
 * Fase ZT (`docs/fem3d/comprobaciones.md` §8.43): lo que las comprobaciones necesitan saber de la
 * cimentación que va en el cálculo (`agente/cimentacionCalculo.ts`), por consultas: qué zapatas son
 * losas del modelo, qué vigas de cimentación son vigas del modelo y qué ids no son del fichero (no se
 * comprueban como losas, vigas ni punzonamientos: son la cimentación, que se comprueba como tal).
 */
import type { Consultas } from "../compilador/consultas.ts";

export interface CimentacionEnModelo {
  /** kN/m³. */
  balasto: number;
  /** Por pilar, la losa de su zapata. */
  zapatas: ReadonlyMap<string, string>;
  /** Por viga de cimentación (su id del armado), la viga del modelo. */
  vigas: ReadonlyMap<string, string>;
  /** ZT2: los muros sobre su zapata corrida, con las zapatas que se pisan con ella y toman el terreno común. */
  muros: ReadonlyMap<string, readonly string[]>;
  /** ZT2: los pilares que nacen en un muro sobre su zapata corrida (su carga va a ella), con el primero de sus muros. */
  pilaresEnMuro: ReadonlyMap<string, string>;
  /** ZT2: por zapata combinada, la losa del modelo; y por pilar suyo, esa losa. */
  combinadas: ReadonlyMap<string, string>;
  pilaresCombinada: ReadonlyMap<string, string>;
  /** ZT2: por viga centradora de una corrida (`<muro>/<pilar>`), la viga del modelo. */
  centradoras: ReadonlyMap<string, string>;
  /** Los ids del modelo que no son del fichero. */
  generados: ReadonlySet<string>;
}

const REGISTRO = new WeakMap<Consultas, CimentacionEnModelo>();

/** Anota en las consultas la cimentación que lleva su modelo (nada sin ella); devuelve las mismas consultas. */
export function conCimentacion(q: Consultas, c: CimentacionEnModelo | null | undefined): Consultas {
  if (c) REGISTRO.set(q, c);
  return q;
}

/** La cimentación que lleva el modelo de las consultas, o null. */
export const cimentacionDe = (q: Consultas): CimentacionEnModelo | null => REGISTRO.get(q) ?? null;

/** ¿Es un id que no es del fichero (lo ha metido la cimentación en el cálculo)? */
export const esGenerado = (q: Consultas, id: string): boolean => REGISTRO.get(q)?.generados.has(id) ?? false;
