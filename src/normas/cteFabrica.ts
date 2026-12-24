/**
 * Fase FA (`docs/fem3d/fabrica.md`): lo que el cálculo necesita de una fábrica, del CTE DB SE-F (texto de
 * 20 de diciembre de 2019, el del RD 732/2019).
 *
 * - **Tabla 4.4:** la resistencia característica a compresión fk (N/mm²) de las fábricas usuales, por la
 *   resistencia normalizada de sus piezas fb y la del mortero fm. Cada fb va con dos morteros (la de 25,
 *   con uno); las casillas vacías de la tabla no están.
 * - **4.6.5:** E = 1000·fk (secante, instantáneo) y G = 0,4·E.
 * - **El peso específico** no es del DB SE-F: es un valor corriente por tipo de pieza, para no obligar a
 *   escribirlo. El del material manda.
 *
 * `cteFabrica.test.ts` compara la tabla entera con la oficial. Puro: sin IO.
 */

export const PIEZAS_FABRICA = ["macizo-junta-delgada", "macizo", "perforado", "bloque-aligerado", "bloque-hueco"] as const;
export type PiezaFabrica = (typeof PIEZAS_FABRICA)[number];

export const esPiezaFabrica = (x: unknown): x is PiezaFabrica => typeof x === "string" && (PIEZAS_FABRICA as readonly string[]).includes(x);

/** Las columnas de la tabla 4.4: [fb, fm], N/mm². */
export const COLUMNAS_FK = [
  [5, 2.5],
  [5, 3.5],
  [10, 5],
  [10, 7.5],
  [15, 7.5],
  [15, 10],
  [20, 10],
  [20, 15],
  [25, 15],
] as const;

/** Tabla 4.4, una fila por tipo de pieza en el orden de `COLUMNAS_FK`; null donde la norma no da valor. */
export const TABLA_FK: Readonly<Record<PiezaFabrica, readonly (number | null)[]>> = {
  "macizo-junta-delgada": [null, null, 3, 3, 3, 3, 3, 3, 3],
  macizo: [2, 2, 4, 4, 6, 6, 8, 8, 10],
  perforado: [2, 2, 4, 4, 5, 6, 7, 8, 9],
  "bloque-aligerado": [2, 2, 3, 4, 5, 5, 6, 7, 8],
  "bloque-hueco": [1, 1, 2, 3, 4, 4, 5, 6, 6],
};

export const NOMBRE_PIEZA_FABRICA: Readonly<Record<PiezaFabrica, string>> = {
  "macizo-junta-delgada": "ladrillo macizo con junta delgada",
  macizo: "ladrillo macizo",
  perforado: "ladrillo perforado",
  "bloque-aligerado": "bloque aligerado",
  "bloque-hueco": "bloque hueco",
};

/** Peso específico corriente de la fábrica, kN/m³ (estimado, no de norma). */
export const PESO_FABRICA: Readonly<Record<PiezaFabrica, number>> = { "macizo-junta-delgada": 18, macizo: 18, perforado: 15, "bloque-aligerado": 14, "bloque-hueco": 12 };

/** fk de la tabla 4.4, N/mm², o null si no tiene esa casilla. */
export function fkTabla(pieza: PiezaFabrica, fb: number, fm: number): number | null {
  const i = COLUMNAS_FK.findIndex(([b, m]) => b === fb && m === fm);
  return i < 0 ? null : TABLA_FK[pieza][i]!;
}

/** Los pares [fb, fm] que la tabla da para una pieza. */
export const morterosDe = (pieza: PiezaFabrica): (readonly [number, number])[] => COLUMNAS_FK.filter((_, i) => TABLA_FK[pieza][i] !== null);

/** Lo que define la resistencia de una fábrica: su fk escrita o, sin ella, la casilla de la tabla. */
export interface DatosFabrica {
  pieza: PiezaFabrica;
  fb?: number;
  fm?: number;
  fk?: number;
}

/** fk, N/mm²: la escrita o la de la tabla; null si no sale de ninguna. */
export const fkFabrica = (m: DatosFabrica): number | null => m.fk ?? (m.fb !== undefined && m.fm !== undefined ? fkTabla(m.pieza, m.fb, m.fm) : null);

/** E y G, kN/m² (4.6.5), y el peso específico, kN/m³. Sólo de una fábrica con fk. */
export function fabricaElastica(m: DatosFabrica): { E: number; G: number; peso: number } {
  const E = fkFabrica(m)! * 1e6;
  return { E, G: 0.4 * E, peso: PESO_FABRICA[m.pieza] };
}

/** Por qué los datos de una fábrica no valen, o null. */
export function defectoFabrica(m: Readonly<Record<string, unknown>>): string | null {
  const positivo = (x: unknown) => typeof x === "number" && Number.isFinite(x) && x > 0;
  if (!esPiezaFabrica(m.pieza)) return `la pieza de la fábrica tiene que ser una de ${PIEZAS_FABRICA.join(", ")}`;
  for (const k of ["fb", "fm", "fk"] as const) if (m[k] !== undefined && !positivo(m[k])) return `${k} tiene que ser un número > 0 (N/mm²)`;
  if (m.fk !== undefined) return null;
  const pares = morterosDe(m.pieza)
    .map(([b, x]) => `${b} con ${String(x).replace(".", ",")}`)
    .join("; ");
  if (m.fb === undefined || m.fm === undefined) return `una fábrica necesita fk, o fb y fm de la tabla 4.4 del DB SE-F (${pares})`;
  if (fkTabla(m.pieza, m.fb as number, m.fm as number) === null)
    return `la tabla 4.4 del DB SE-F no da fk para ${NOMBRE_PIEZA_FABRICA[m.pieza]} con fb = ${String(m.fb).replace(".", ",")} y fm = ${String(m.fm).replace(".", ",")} N/mm² (da: ${pares}); con otros valores, escriba fk`;
  return null;
}
