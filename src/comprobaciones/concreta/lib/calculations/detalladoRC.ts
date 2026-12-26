// Reglas de detalle y notas de alcance comunes a vigas y pilares de hormigón.
//
// Son lo que el motor NO agota con una resistencia: separaciones que dependen
// del árido, un recubrimiento que no llega al del Código, materiales que éste ya
// no admite en obra nueva, y lo que la app no calcula y tiene que decir.

import { dec } from '../units/format.ts';
import { CMIN_CLORUROS_ARMADO, CMIN_XC123, CMIN_XC4, DELTA_CDEV, type ColumnaCloruros } from '../materiales/tablasCE.ts';
import { makeCheckNeutral, type CheckRow } from './types.ts';

/** Tamaño máximo del árido si no se declara otro, mm. */
export const DG_POR_DEFECTO = 20;

/**
 * Separación libre mínima entre barras, mm: el mayor de Ø, 20 mm y dg + 5 mm
 * (CE Anejo 19 §8.2(2)). Con un árido de 20 mm manda siempre el último, 25 mm.
 */
export function separacionLibreMinima(phi: number, dg: number = DG_POR_DEFECTO): number {
  const arido = Number.isFinite(dg) && dg > 0 ? dg : DG_POR_DEFECTO;
  return Math.max(phi, 20, arido + 5);
}

/** Nota sin aprovechamiento: dice qué queda fuera de la comprobación. */
export function notaAlcance(id: string, texto: string, articulo: string): CheckRow {
  return makeCheckNeutral(id, texto, 'ALCANCE', articulo);
}

/**
 * Hormigón por debajo de HA-25 o acero de más de 500 MPa: existen en obra
 * construida, pero el Código no los admite en un elemento nuevo.
 */
export function notaObraExistente(fck: number, fyk: number): CheckRow | null {
  const que = [
    fck < 25 ? `hormigón de ${dec(fck, 0)} MPa (mínimo 25 MPa)` : '',
    fyk > 500 ? `acero de ${dec(fyk, 0)} MPa (B400 y B500)` : '',
  ].filter(Boolean);
  if (que.length === 0) return null;
  return notaAlcance('scope-existente', `Sólo para obra existente: ${que.join(' y ')} fuera del Código Estructural`, 'CE art. 33.4 y 34');
}

/** Recubrimiento nominal a 50 años con control normal, mm: [cemento más favorable, menos favorable]. */
export function recubrimientoNominal(clase: string, fck: number): [number, number | null] | null {
  const margen = DELTA_CDEV.normal;
  if (/^XC[1-4]$/.test(clase)) {
    const tabla = clase === 'XC4' ? CMIN_XC4 : CMIN_XC123;
    const v = tabla.filter((f) => f.fckAlta === fck >= 40).map((f) => f.cmin[50]);
    return [Math.min(...v) + margen, Math.max(...v) + margen];
  }
  const col: ColumnaCloruros | null = /^XD[1-3]$/.test(clase) ? 'XD' : /^XS[1-3]$/.test(clase) ? (clase as ColumnaCloruros) : null;
  if (!col) return null;
  const peor = CMIN_CLORUROS_ARMADO.resto[50][col];
  return [(CMIN_CLORUROS_ARMADO.A[50][col] as number) + margen, peor === null ? null : peor + margen];
}

/**
 * Advertencia si el recubrimiento no llega al nominal del Código NI con el
 * cemento más favorable. El cemento no es un dato del módulo: el valor que toca
 * en la obra es el del cuadro de materiales, y por eso no pasa de advertencia.
 */
export function avisoRecubrimiento(cover: number, clase: string, fck: number): CheckRow | null {
  const nominal = recubrimientoNominal(clase, fck);
  if (!nominal) return null;
  const [min, max] = nominal;
  if (cover >= min - 1e-9) return null;
  const rango = max === null ? `${min} mm o más` : min === max ? `${min} mm` : `de ${min} a ${max} mm`;
  return {
    id: 'cover-min',
    description: `Recubrimiento escaso para ${clase} (50 años, control normal)`,
    value: `c = ${dec(cover, 0)} mm`,
    limit: `cnom ${rango} según el cemento`,
    utilization: cover > 0 ? min / cover : Infinity,
    status: 'warn',
    article: 'CE art. 43.4.1 y 44.2.1',
  };
}
