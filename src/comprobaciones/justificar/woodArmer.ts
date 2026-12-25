/** JU5: de los momentos de una losa o de un muro en un punto al de la armadura de una cara (Wood y Armer), paso a paso. */
import { NoCuadra, type Desarrollo } from "./desarrollo.ts";

/**
 * Deja `m`, el momento de dimensionado (≥ 0, `valor` el de la comprobación). `S` y `Q`, la parte estática y la amplitud
 * del sismo de [mx, my, mxy]; `s`, 1 si la cara tracciona con mx positivo y −1 si con negativo.
 */
export function momentoWoodArmer(d: Desarrollo, S: readonly number[], Q: readonly number[], s: 1 | -1, valor: number, textos: { mx: string; mxy: string; cara: string; pieza: string }): void {
  const directa = (my: number, mxy: number) => s * my + Math.abs(mxy) >= 0;
  // Los signos del sismo que dan el momento de la comprobación
  let hallado: [number, number, number] | null = null;
  for (let k = 0; k < 8 && !hallado; k++) {
    const [mx, my, mxy] = [S[0]! + (k & 1 ? -1 : 1) * Q[0]!, S[1]! + (k & 2 ? -1 : 1) * Q[1]!, S[2]! + (k & 4 ? -1 : 1) * Q[2]!];
    const v = directa(my, mxy) ? s * mx + Math.abs(mxy) : s * mx + mxy ** 2 / Math.abs(my);
    if (Math.abs(Math.max(v, 0) - valor) <= 1e-9 * Math.max(1, Math.abs(valor))) hallado = [mx, my, mxy];
  }
  if (!hallado) throw new NoCuadra(`los momentos de la estación no dan el de dimensionado, ${valor} kN·m/m`);
  const [mx, my, mxy] = hallado;
  const regla = directa(my, mxy);
  d.dato("mx", "m_{x}", mx, "kN·m/m", { que: textos.mx });
  if (!regla) d.dato("my", "m_{y}", my, "kN·m/m", { que: "Flexión en la otra dirección" });
  d.dato("mxy", "m_{xy}", mxy, "kN·m/m", { que: textos.mxy });
  const suma = `${s < 0 ? "-" : ""}mx + ${regla ? "abs(mxy)" : "mxy^2/abs(my)"}`;
  d.paso("m", "m_{Ed}", valor > 0 ? suma : `max(${suma}, 0)`, "kN·m/m", { que: valor === 0 ? `La cara ${textos.cara} no tracciona` : regla ? `Para la armadura ${textos.pieza}` : `Para la armadura ${textos.pieza}: la otra dirección no tracciona esta cara y alivia la torsión`, modulo: valor, tolerancia: 1e-8 });
}
