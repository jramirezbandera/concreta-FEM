/**
 * El anclaje con patilla (CE Anejo 19, tabla 8.2): α₁ = 0,7 sólo si a la barra la rodea hormigón de sobra
 * (cd > 3·Ø); si no, la patilla no acorta nada.
 */
export const ALFA_PATILLA = 0.7;

/** α₁ de una barra doblada; `cd`, mm: medio hueco entre barras o, si es menos, lo que la separa de la cara de lado (figura A19.8.3 b). */
export const alfaPatilla = (cd: number, diametro: number): number => (cd > 3 * diametro ? ALFA_PATILLA : 1);
