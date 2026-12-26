/**
 * Rotura horizontal del terreno junto a un micropilote aislado — Guía Fomento
 * §3.5, que remite a Broms para pilote flexible (el que rompe por plastificación
 * del tubo y del terreno a la vez). La Guía da la flexibilidad por cumplida «con
 * carácter general»; en uno muy corto sobre arcilla blanda el terreno cede antes de
 * que el tubo plastifique, así que se toma el menor de los dos mecanismos de Broms.
 *
 * La Guía da el resultado «únicamente» como «magnitud de referencia». Se toma la
 * cabeza libre, la misma ménsula con la que se comprueba la flexión; un encepado
 * que impida el giro da más resistencia (del orden de 1,6 veces).
 */

import type { SoilLayer } from '../../data/defaults.ts';

/** Coeficiente de seguridad frente a la rotura horizontal, Guía §3.5. */
export const FH_BROMS = 2;
const GAMMA_W = 10;

export interface Broms {
  /** Carga horizontal de rotura, kN. */
  HB: number;
  /** Altura de aplicación de Vd sobre el terreno, m: Lℓ + Md/Vd. */
  eB: number;
  /** Estrato que da el mínimo (posición en el perfil). */
  layerIndex: number;
}

interface Zona { D: number; MB: number; eB: number; L: number }

/** Mayor H con g(H) ≤ tope, siendo g creciente. */
function mayorH(g: (H: number) => number, tope: number): number {
  let lo = 0;
  let hi = 1;
  while (g(hi) < tope && hi < 1e7) hi *= 2;
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    if (g(m) < tope) lo = m; else hi = m;
  }
  return lo;
}

/** HB en un terreno y profundidad a la que se forma la rótula, medida desde el terreno. */
function enTerreno({ D, MB, eB, L }: Zona, layer: SoilLayer, sumergido: boolean): { HB: number; rotula: number } {
  const cohesivo = layer.type === 'cohesive' && layer.su > 0;
  const kp = Math.tan(((45 + layer.phi / 2) * Math.PI) / 180) ** 2;
  // La Guía toma el peso específico aparente; bajo el NF se usa el sumergido,
  // que da menos resistencia y es el que cuenta en el empuje pasivo.
  const gamma = sumergido ? Math.max(1, layer.gamma - GAMMA_W) : layer.gamma;
  // Cohesivo: MB = HB·(eB + 1,5·D + 0,5·HB/(9·su·D)).
  // Granular, y cohesivo sin su, con φ y sin contar c′: MB = HB·(eB + 0,547·√(HB/(γ·D·kp))).
  const brazo = (H: number) => (cohesivo
    ? eB + 1.5 * D + (0.5 * H) / (9 * layer.su * D)
    : eB + 0.547 * Math.sqrt(H / (gamma * D * kp)));
  const rotula = (H: number) => (cohesivo
    ? 1.5 * D + H / (9 * layer.su * D)
    : 0.82 * Math.sqrt(H / (gamma * D * kp)));
  const largo = mayorH((H) => H * brazo(H), MB);
  // Pilote corto: gira entero y el terreno se agota en toda la longitud enterrada.
  // Cohesivo: H·(eB + 1,5·D + f/2) = 2,25·D·g²·su, con f = H/(9·su·D) y g = L − 1,5·D − f.
  // Granular: H = 0,5·γ·D·L³·kp/(eB + L).
  const fMax = L - 1.5 * D;
  const corto = !cohesivo ? (0.5 * gamma * D * L ** 3 * kp) / (eB + L)
    : fMax <= 0 ? 0
      : mayorH((H) => {
        const f = H / (9 * layer.su * D);
        return f >= fMax ? Infinity : H * (eB + 1.5 * D + f / 2) - 2.25 * D * (fMax - f) ** 2 * layer.su;
      }, 0);
  return corto < largo ? { HB: corto, rotula: L } : { HB: largo, rotula: rotula(largo) };
}

/**
 * HB en el terreno más desfavorable de la zona superior: desde la cabeza (o la
 * rasante) hasta el empotramiento ficticio o la rótula de Broms, lo que esté más
 * abajo. null sin cortante: no hay empuje que comprobar.
 */
export function roturaHorizontalBroms(o: {
  soil: SoilLayer[]; topDepth: number; toeDepth: number; waterTableDepth: number; Lef: number;
  /** m, kNm, kNm, kN. */
  D: number; MB: number; Md: number; Vd: number;
}): Broms | null {
  if (!(o.Vd > 0) || !(o.MB > 0)) return null;
  const z0 = Math.max(0, o.topDepth);
  const eB = Math.max(0, -o.topDepth) + o.Md / o.Vd;
  let fondo = z0 + o.Lef;
  let peor: Broms | null = null;
  let techo = 0;
  for (let i = 0; i < o.soil.length && techo < fondo; i++) {
    const base = techo + o.soil[i].thickness;
    if (base > z0) {
      const sumergido = o.waterTableDepth < Math.min(base, fondo);
      const { HB, rotula } = enTerreno({ D: o.D, MB: o.MB, eB, L: o.toeDepth - z0 }, o.soil[i], sumergido);
      if (peor === null || HB < peor.HB) peor = { HB, eB, layerIndex: i };
      fondo = Math.max(fondo, z0 + rotula);
    }
    techo = base;
  }
  return peor;
}
