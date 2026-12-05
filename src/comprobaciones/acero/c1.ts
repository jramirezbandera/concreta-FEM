/**
 * Fase AE (`docs/fem3d/acero.md`, AE-c): el coeficiente C1 del momento crítico de vuelco con la ley
 * real de momentos de un tramo entre arriostramientos.
 *
 * La expresión cerrada de Serna, López, Puente y Yong («Equivalent uniform moment factors for
 * lateral–torsional buckling of steel members», J. Constr. Steel Res. 62, 2006) para apoyos de
 * horquilla (k = 1):
 *
 *   C1 = √( 35·Mmáx² / (Mmáx² + 9·M2² + 16·M3² + 9·M4²) )
 *
 * con M2, M3 y M4 los momentos en los cuartos y en el centro del tramo y Mmáx el mayor, todos en valor
 * absoluto. Da 1 con momento uniforme, 1,14 con carga uniforme entre horquillas, 1,28 con una puntual
 * en el centro y 2,57 biempotrada con carga uniforme. Frente a las tablas (CTE DB SE-A, tabla 6.7;
 * ENV 1993-1-1, tablas F.1.1 y F.1.2), nunca más de un 0,5 % por encima y hasta un 8 % por debajo, del
 * lado seguro (`acero.test.ts`, con los valores de `validacion/ae/oraculo_acero.py`).
 *
 * Puro: sin IO.
 */

/** Tope de C1: el de los diagramas lineales con doble curvatura está entre 2,5 y 2,75. */
export const C1_MAXIMO = 2.5;

/**
 * C1 de un tramo con su mayor momento `mayor` y los de sus cuartos y su centro (cualquier signo y
 * unidad). Entre 1 y `C1_MAXIMO`; 1 sin momento.
 */
export function c1Ley(mayor: number, m2: number, m3: number, m4: number): number {
  const M = Math.abs(mayor);
  if (!(M > 0)) return 1;
  const c = Math.sqrt((35 * M * M) / (M * M + 9 * m2 * m2 + 16 * m3 * m3 + 9 * m4 * m4));
  return Math.min(C1_MAXIMO, Math.max(1, c));
}

/**
 * C1 del vuelco de UN ALA en un tramo, con los momentos de la ley en sus cinco puntos (extremos,
 * cuartos y centro), ya con el signo que comprime ese ala en positivo, y `pico`, el mayor momento que
 * la comprime en el tramo. Donde el ala está traccionada no vuelca: esos puntos cuentan como cero
 * (su efecto estabilizador no se cuenta), y el tope `C1_MAXIMO` acota lo que eso sube.
 *
 * Sólo vale si la otra ala está sujeta en continuo (el forjado): allí la zona en la que se comprime
 * la otra no puede volcar. Con las dos alas libres la pieza vuelca entera y se usa `c1Ley` con la ley
 * tal cual (los ceros darían hasta un 9 % de más en una biempotrada con el vano poco cargado).
 */
export function c1Ala(pico: number, cinco: readonly number[]): number {
  const comprime = (m: number) => Math.max(0, m);
  return c1Ley(pico, comprime(cinco[1]!), comprime(cinco[2]!), comprime(cinco[3]!));
}
