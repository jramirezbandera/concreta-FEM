// CE partial safety factors and material coefficients
export const GAMMA_C = 1.5;   // concrete
export const GAMMA_S = 1.15;  // steel reinforcement
export const GAMMA_M0 = 1.05; // steel sections
export const GAMMA_M1 = 1.05; // steel sections (stability)
export const ALPHA_CC = 1.0;  // long-term concrete strength coefficient (CE Anejo 19 §3.1.6)

/**
 * Inclinación de las bielas del cortante con armadura transversal: el CE
 * limita 0,5 ≤ cot θ ≤ 2 (Anejo 19 §6.2.3(2), expresión 6.7, BOE 10-08-2021
 * pág. 98362). El 2,5 es el valor recomendado del EC2, que el CE no adopta;
 * hasta la auditoría de 2026-11 se usaba aquí y sobrestimaba VRd,s un 25 %.
 * Única fuente para VRd,s, VRd,max, el decalaje a_l = z·cot θ/2 y el lienzo.
 */
export const COT_THETA_CORTANTE = 2.0;

/**
 * Factor de seguridad mínimo al vuelco de muros en situación extraordinaria
 * (sismo), CTE DB-SE-C tabla 2.1: γE = 1,2 en las acciones desestabilizadoras
 * y 0,9 en las estabilizadoras → 1,2/0,9 = 1,33. El 1,10 de la tabla es el
 * del deslizamiento; hasta la auditoría de 2026-11 se usaba también aquí.
 */
export const FS_VUELCO_EXTRAORDINARIA = 1.2 / 0.9;

/**
 * Aumento de la tensión admisible del terreno en situación extraordinaria
 * (sismo): en la tabla 2.1 del DB SE-C el γR de hundimiento baja de 3,0 a 2,0.
 */
export const SIGMA_ADM_EXTRAORDINARIA = 3.0 / 2.0;

/**
 * Presión mínima de tierras sobre un elemento de contención, en fracción de la
 * tensión efectiva vertical: CTE DB-SE-C §6.2.5(9)c, «en cualquier caso … no
 * será inferior a 0,25 veces la tensión efectiva vertical». Acota Ka por debajo:
 * con rellenos de φ ≳ 35° Coulomb da menos (φ = 40° → 0,20).
 */
export const KA_MINIMO = 0.25;

/**
 * Coeficiente de las acciones para la capacidad estructural de un muro, CTE
 * DB-SE-C tabla 2.1 y §6.3.3.3(4): los esfuerzos se calculan con valores
 * representativos y se mayoran con un único γE, sin separar permanentes y
 * variables (no con el 1,35/1,50 del DB SE). En situación persistente depende
 * del control de ejecución: 1,6 con intenso o normal y 1,8 con reducido (nota 5
 * de la tabla).
 */
export const GAMMA_E_MURO = { persistente: { normal: 1.6, reducido: 1.8 }, extraordinaria: 1.0 };
/** Cualquier valor que no sea 'reducido' (enlace o estado antiguos) es el normal. */
export const gammaEMuro = (control: 'normal' | 'reducido' | undefined): number =>
  control === 'reducido' ? GAMMA_E_MURO.persistente.reducido : GAMMA_E_MURO.persistente.normal;

// Derived design values helper
export const fcd = (fck: number) => (ALPHA_CC * fck) / GAMMA_C;
export const fyd = (fyk: number) => fyk / GAMMA_S;

// Límite de abertura de fisura wk por clase de exposición
// (CE tabla 27.2, hormigón armado, combinación cuasipermanente). El EC2 da 0,3 a
// todas las de cloruros; el Código baja a 0,2 y, en la zona de carrera de mareas
// (XS3), a 0,1.
export const wkMax: Record<string, number> = {
  XC1: 0.4,
  XC2: 0.3,
  XC3: 0.3,
  XC4: 0.3,
  XS1: 0.2,
  XS2: 0.2,
  XS3: 0.1,
  XD1: 0.2,
  XD2: 0.2,
  XD3: 0.2,
};
