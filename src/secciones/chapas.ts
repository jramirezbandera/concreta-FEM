/**
 * Chapas nervadas para forjado colaborante (fase UN4, `docs/fem3d/unidireccionales.md` §6): los datos de la
 * ficha del fabricante, por perfil y espesor. Son datos de producto, en las unidades de las fichas.
 *
 * **De dónde salen.** Hiansa, «Forjados colaborantes», REV. 01 de enero de 2020: la geometría, el peso, la
 * inercia, el módulo resistente, el área y el volumen de hormigón son los publicados. La ficha **no publica
 * los coeficientes m y k** del rasante ni el centro de gravedad de la chapa, aunque sus tablas de sobrecarga
 * salen de ellos. Los tres se han despejado de esas tablas: con un solo k y un solo centro por perfil, y un
 * m por espesor, la expresión (9.7) del CE Anejo 30 reproduce las tablas de un vano al 0,5 % donde manda el
 * rasante, y el centro despejado coincide con el que da su inercia entre su módulo
 * (`src/comprobaciones/oraculo-chapas.test.ts`). `deducidos` lo dice, para que se vea en la app.
 *
 * Puro.
 */
import type { ChapaColaborante, FichaChapa } from "../compilador/fisico.ts";

export interface PerfilChapa {
  id: string;
  fabricante: string;
  /** Por espesor de chapa (mm). */
  espesores: Readonly<Record<string, FichaChapa>>;
  /** El menor canto de forjado de sus tablas, m. */
  cantoMinimo: number;
}

const FUENTE = "Hiansa, Forjados colaborantes, REV. 01 (enero 2020)";

type PorEspesor = { peso: number; inercia: number; modulo: number; area: number; m: number };
type Comun = Pick<FichaChapa, "alto" | "paso" | "nervio" | "hueco" | "centro" | "k">;

function perfil(id: string, cantoMinimo: number, comun: Comun, por: Record<string, PorEspesor>): PerfilChapa {
  return {
    id,
    fabricante: "Hiansa",
    cantoMinimo,
    espesores: Object.fromEntries(Object.entries(por).map(([e, d]) => [e, { fuente: FUENTE, fyp: 220, ...comun, ...d, deducidos: true }])),
  };
}

export const CHAPAS: readonly PerfilChapa[] = [
  perfil("MT-60", 0.1, { alto: 58.8, paso: 205, nervio: 58, hueco: 34, centro: 33, k: 0.036 }, {
    "0.75": { peso: 8.97, inercia: 58.75, modulo: 17.79, area: 1043, m: 86.5 },
    "0.8": { peso: 9.57, inercia: 60.38, modulo: 18.56, area: 1081.85, m: 87.7 },
    "1": { peso: 11.97, inercia: 75.47, modulo: 23.14, area: 1352.15, m: 85.4 },
    "1.2": { peso: 14.36, inercia: 90.56, modulo: 27.68, area: 1622.45, m: 85.4 },
  }),
  perfil("MT-76", 0.12, { alto: 75.8, paso: 293.33, nervio: 129, hueco: 28, centro: 31.9, k: 0.0604 }, {
    "0.75": { peso: 8.36, inercia: 75.58, modulo: 24.01, area: 998, m: 154.5 },
    "0.8": { peso: 8.92, inercia: 89, modulo: 27.3, area: 1135.3, m: 144.8 },
    "1": { peso: 11.15, inercia: 111.1, modulo: 33.8, area: 1411.8, m: 145.3 },
    "1.2": { peso: 13.38, inercia: 133, modulo: 40.5, area: 1694.1, m: 145.4 },
  }),
  perfil("MT-100", 0.14, { alto: 100, paso: 225, nervio: 65, hueco: 65, centro: 56.8, k: 0.0443 }, {
    "0.75": { peso: 10.9, inercia: 182.64, modulo: 31.95, area: 1297, m: 108.8 },
    "0.8": { peso: 11.63, inercia: 195.78, modulo: 34.5, area: 1385, m: 108.8 },
    "1": { peso: 14.54, inercia: 244.81, modulo: 43.09, area: 1732, m: 108.8 },
    "1.2": { peso: 17.44, inercia: 294.72, modulo: 52.06, area: 2078, m: 108.8 },
  }),
];

export const perfilChapa = (id: string): PerfilChapa | undefined => CHAPAS.find((c) => c.id === id);

/** Los espesores (mm) de un perfil del catálogo, de menor a mayor. */
export const espesoresChapa = (id: string): number[] => Object.keys(perfilChapa(id)?.espesores ?? {}).map(Number).sort((a, b) => a - b);

/** El aviso que acompaña siempre a una chapa colaborante, sea o no del catálogo: en el informe, en Comprobación y en los planos. */
export const AVISO_FABRICANTE = "Manda siempre la ficha técnica y las instrucciones de montaje del fabricante de la chapa: sus luces y cargas admisibles, los apoyos mínimos, las fijaciones, los puntales y el hormigonado. Este cálculo no las sustituye";

/** Los datos de la chapa de un forjado: los de su ficha, si la lleva escrita; si no, los del catálogo. */
export function fichaDeChapa(c: Pick<ChapaColaborante, "perfil" | "espesor" | "ficha">): FichaChapa | undefined {
  return c.ficha ?? perfilChapa(c.perfil)?.espesores[String(c.espesor)];
}

/**
 * La chapa vista de frente, para dibujarla: su línea a lo largo de `ancho` mm, en [x, y] con y hacia arriba desde su
 * cara de abajo. Un trapecio por nervio, con el ancho del valle de la ficha y la cresta que deja el hueco de la
 * ficha: no lleva los rigidizadores ni los resaltes. El primer valle, centrado en x = paso/2.
 */
export function lineaChapa(f: Pick<FichaChapa, "alto" | "paso" | "nervio" | "hueco">, ancho: number): [number, number][] {
  const cresta = Math.max(4, (2 * f.paso * f.hueco) / f.alto - (f.paso - f.nervio));
  const r: [number, number][] = [[0, f.alto]];
  for (let x0 = 0; x0 < ancho - 1e-6; x0 += f.paso) {
    const c = x0 + f.paso / 2;
    r.push([x0 + cresta / 2, f.alto], [c - f.nervio / 2, 0], [c + f.nervio / 2, 0], [x0 + f.paso - cresta / 2, f.alto]);
  }
  // Cortada donde acaba el ancho
  const i = r.findIndex(([x]) => x > ancho);
  if (i > 0) {
    const [[xa, ya], [xb, yb]] = [r[i - 1]!, r[i]!];
    r.length = i;
    r.push([ancho, ya + ((yb - ya) * (ancho - xa)) / (xb - xa)]);
  } else r.push([ancho, f.alto]);
  return r;
}
