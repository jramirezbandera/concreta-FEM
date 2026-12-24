/**
 * Fase FA, FA2 (`docs/fem3d/fabrica.md` §12): la resistencia de un muro de fábrica de una hoja a carga
 * vertical, del CTE DB SE-F (texto de 20 de diciembre de 2019), con sus artículos:
 *
 * - **4.6.7, tabla 4.8:** γM, por la categoría del control de fabricación (I o II) y la de la ejecución (A,
 *   B o C); en situación extraordinaria (sismo, incendio, impacto), sólo por la de la ejecución.
 * - **5.2.2:** NRd = Φ·t·fd por metro; con menos de 0,1 m² de sección, fd se reduce por 0,7 + 3·A.
 * - **5.2.3:** Φ = 1 − 2·e/t en la cabeza, 1 − 2·e/t − 2·a/t en la base y 1 − 2·em/t a media altura, con
 *   e = MSd/NSd + ea ≥ 0,05·t y em = e + ep. ea es de la ejecución; ep, del pandeo y de la fluencia.
 * - **5.2.4 a 5.2.6:** la altura de cálculo hd y la esbeltez hd/td ≤ 27.
 * - **5.2.7:** el factor ξ de las cargas concentradas.
 *
 * Longitudes en mm y resistencias en N/mm². `validacion/fa/oraculo_fabrica.py` las rehace aparte. Puro: sin IO.
 */
import type { PiezaFabrica } from "./cteFabrica.ts";

export const CONTROLES_FABRICA = ["I", "II"] as const;
/** Categoría del control de fabricación de las piezas (8.1.1). */
export type ControlFabrica = (typeof CONTROLES_FABRICA)[number];
export const EJECUCIONES_FABRICA = ["A", "B", "C"] as const;
/** Categoría de la ejecución (8.2.1). */
export type EjecucionFabrica = (typeof EJECUCIONES_FABRICA)[number];

/** Tabla 4.8, situaciones persistentes y transitorias. */
export const GAMMA_FABRICA: Readonly<Record<ControlFabrica, Readonly<Record<EjecucionFabrica, number>>>> = { I: { A: 1.7, B: 2.2, C: 2.7 }, II: { A: 2.0, B: 2.5, C: 3.0 } };
/** Tabla 4.8, nota (1): situación extraordinaria. */
export const GAMMA_FABRICA_EXTRAORDINARIA: Readonly<Record<EjecucionFabrica, number>> = { A: 1.2, B: 1.5, C: 1.8 };

export const gammaFabrica = (control: ControlFabrica, ejecucion: EjecucionFabrica, extraordinaria = false): number => (extraordinaria ? GAMMA_FABRICA_EXTRAORDINARIA[ejecucion] : GAMMA_FABRICA[control][ejecucion]);

/** 5.2.1(10). */
export const ESPESOR_MINIMO_FABRICA = 115;
/** 5.2.6(1). */
export const ESBELTEZ_MAXIMA_FABRICA = 27;
/** 5.2.3(5): hasta esta esbeltez la fluencia no cuenta. */
export const ESBELTEZ_FLUENCIA = 15;

/** Los bloques, que pueden ser de hormigón (tabla 4.7: fluencia 1,5 o 2); los ladrillos son cerámicos y su fluencia no cuenta (5.2.3(5)). */
export const esBloque = (p: PiezaFabrica): boolean => p === "bloque-hueco" || p === "bloque-aligerado";
/** El coeficiente final de fluencia que se toma: 0 en los ladrillos y, en los bloques, 2 (árido ligero, el mayor de la tabla 4.7). */
export const fluenciaFabrica = (p: PiezaFabrica): number => (esBloque(p) ? 2 : 0);

/** 5.2.3(3): el incremento de la excentricidad por la ejecución, mm. `libre`: el tramo no está sujeto arriba. */
export const excentricidadEjecucion = (ejecucion: EjecucionFabrica, hd: number, libre = false): number => (ejecucion === "A" ? hd / 500 : ejecucion === "B" ? hd / 450 : libre ? 50 : 20);

/** 5.2.1(8): por encima, en veces el espesor, el muro reacciona por capacidad y no con la excentricidad calculada. */
export const EXCENTRICIDAD_CAPACIDAD = 0.4;

/** (5.9): e = M/N + ea, con al menos 0,05·t. `m`: |MSd|/NSd, mm. */
export const excentricidadFabrica = (m: number, ea: number, t: number): number => Math.max(m + ea, 0.05 * t);

/**
 * (5.11) a (5.13): la excentricidad a media altura, mm, con lo que ponen el pandeo y la fluencia. El
 * incremento por fluencia depende de la propia em, que se resuelve exacta (del lado seguro frente a tomar la de antes).
 */
export function excentricidadMedia(e: number, t: number, hd: number, fluencia: number): number {
  const esbeltez = hd / t;
  const sin = e + 0.00035 * t * esbeltez * esbeltez;
  if (!(fluencia > 0) || esbeltez <= ESBELTEZ_FLUENCIA) return sin;
  const c = 0.002 * fluencia * esbeltez * Math.sqrt(t);
  const x = (c + Math.sqrt(c * c + 4 * sin)) / 2;
  return x * x;
}

/** (5.7), (5.8) y (5.10): el factor de reducción, entre 0 y 1. `a`: lo que se remete la tabica del forjado (sólo en la base). */
export const factorFabrica = (e: number, t: number, a = 0): number => Math.max(0, 1 - (2 * e) / t - (2 * a) / t);

/** 5.2.2(2): fd, N/mm², con la reducción de una sección de menos de 0,1 m². `area`: la del machón, m². */
export const fdFabrica = (fk: number, gamma: number, area = Infinity): number => (fk / gamma) * (area < 0.1 ? 0.7 + 3 * area : 1);

/** (5.6): la compresión que resiste, kN/m (con t en mm y fd en N/mm², Φ·t·fd). */
export const compresionFabrica = (factor: number, t: number, fd: number): number => factor * t * fd;

/**
 * (5.15): lo que sube la resistencia bajo una carga concentrada, sólo en ladrillo macizo. `a`: del borde del
 * área cargada al borde del muro más próximo; `h`: la altura del paño hasta la carga.
 */
export const factorConcentrada = (pieza: PiezaFabrica, a: number, h: number): number => (pieza === "macizo" || pieza === "macizo-junta-delgada" ? Math.min(1.4, 1.1 + Math.max(0, a) / h) : 1);
