/**
 * Fase MD (`docs/fem3d/madera.md`, MD-a): lo que el cálculo necesita de una clase resistente de madera,
 * los módulos medios de elasticidad y de cortante y la densidad media. Las coníferas (C) y las frondosas
 * (D) aserradas, de la UNE-EN 338:2016; la laminada encolada homogénea (GL…h), de la UNE-EN 14080:2013.
 *
 * Las resistencias son de las comprobaciones (`src/comprobaciones/madera/`), que las toman del catálogo
 * de la copia de Concreta; `madera.test.ts` comprueba que esta tabla es la misma.
 *
 * Puro: sin IO.
 */

/** Módulos medios, kN/mm² (GPa), y densidad media, kg/m³. */
export const CLASES_MADERA = {
  C14: { E: 7, G: 0.44, rho: 350 },
  C16: { E: 8, G: 0.5, rho: 370 },
  C18: { E: 9, G: 0.56, rho: 380 },
  C20: { E: 9.5, G: 0.59, rho: 400 },
  C22: { E: 10, G: 0.63, rho: 410 },
  C24: { E: 11, G: 0.69, rho: 420 },
  C27: { E: 11.5, G: 0.72, rho: 430 },
  C30: { E: 12, G: 0.75, rho: 460 },
  C35: { E: 13, G: 0.81, rho: 470 },
  C40: { E: 14, G: 0.88, rho: 480 },
  C45: { E: 15, G: 0.94, rho: 490 },
  C50: { E: 16, G: 1, rho: 520 },
  D18: { E: 9.5, G: 0.59, rho: 570 },
  D24: { E: 10, G: 0.63, rho: 580 },
  D27: { E: 10.5, G: 0.66, rho: 610 },
  D30: { E: 11, G: 0.69, rho: 640 },
  D35: { E: 12, G: 0.75, rho: 650 },
  D40: { E: 13, G: 0.81, rho: 660 },
  D45: { E: 13.5, G: 0.84, rho: 700 },
  D50: { E: 14, G: 0.88, rho: 740 },
  D55: { E: 15.5, G: 0.97, rho: 790 },
  D60: { E: 17, G: 1.06, rho: 840 },
  D65: { E: 18.5, G: 1.16, rho: 900 },
  D70: { E: 20, G: 1.25, rho: 960 },
  D75: { E: 22, G: 1.38, rho: 1020 },
  D80: { E: 24, G: 1.5, rho: 1080 },
  GL24h: { E: 11.5, G: 0.65, rho: 420 },
  GL28h: { E: 12.6, G: 0.65, rho: 460 },
  GL30h: { E: 13.6, G: 0.65, rho: 480 },
  GL32h: { E: 14.2, G: 0.65, rho: 490 },
} as const;

export type ClaseMadera = keyof typeof CLASES_MADERA;

export const esClaseMadera = (x: unknown): x is ClaseMadera => typeof x === "string" && Object.hasOwn(CLASES_MADERA, x);

const G_GRAVEDAD = 9.80665;

/** E y G medios, kN/m², y el peso específico, kN/m³, de una clase. */
export function maderaElastica(clase: ClaseMadera): { E: number; G: number; peso: number } {
  const c = CLASES_MADERA[clase];
  return { E: c.E * 1e6, G: c.G * 1e6, peso: (c.rho * G_GRAVEDAD) / 1000 };
}
