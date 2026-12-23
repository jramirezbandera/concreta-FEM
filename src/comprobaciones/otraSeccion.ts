/**
 * §8.59: unas consultas con otra sección en algunas piezas y los esfuerzos de siempre
 * (`visor/probarSeccion.ts`). Las demandas de una pieza de acero o de madera no dependen de su sección:
 * se toman de las consultas del cálculo y sólo cambian la sección y el material, y la flecha, por el
 * cociente de E·Iy. Así, probar veinte perfiles no rehace veinte veces las combinaciones.
 */
import type { Consultas } from "../compilador/consultas.ts";

export interface OrigenSeccion {
  /** Las consultas del cálculo, con la sección que tenía. */
  q: Consultas;
  /** E·Iy de antes entre E·Iy de la que se prueba. */
  flecha: number;
}

const ORIGENES = new WeakMap<Consultas, OrigenSeccion>();

export const probarSobre = (q: Consultas, origen: OrigenSeccion): void => void ORIGENES.set(q, origen);
/** De qué consultas salen unas en las que se prueba otra sección; undefined, las normales. */
export const origenSeccion = (q: Consultas): OrigenSeccion | undefined => ORIGENES.get(q);
