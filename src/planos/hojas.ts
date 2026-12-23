/** Fase PL, PL4: detalles sueltos repartidos en hojas, a la mayor escala que no pide más de unas pocas. Puro. */
import type { Dibujo, Ventana } from "./dibujo.ts";
import { enEstantes, type Puesto } from "./estantes.ts";
import { hoja, type Formato } from "./formato.ts";

/** Entre dos detalles, y del dibujo al marco, mm. */
const CALLE = 11;
const AIRE = 6;

type Caja = { dibujo: Dibujo; ancho: number; alto: number };

export function huecoDibujo(formato: Formato): { X: number; Y: number; W: number; H: number } {
  const h = hoja(formato, "columna").dibujo;
  return { X: h[0] + AIRE, Y: h[1] + AIRE, W: h[2] - 2 * AIRE, H: h[3] - 2 * AIRE };
}

/** Los detalles a la primera de las `escalas` con la que caben todos en `maximo` hojas; si no, a la última. */
export function colocarDetalles<T, D extends Caja>(xs: readonly T[], escalas: readonly number[], detalle: (x: T, escala: number) => D, formato: Formato, maximo: number): { escala: number; detalles: D[]; reparto: { hojas: Puesto[][]; fuera: number[] } } {
  const { W, H } = huecoDibujo(formato);
  let r: { escala: number; detalles: D[]; reparto: { hojas: Puesto[][]; fuera: number[] } } | null = null;
  for (const escala of escalas) {
    const detalles = xs.map((x) => detalle(x, escala));
    r = { escala, detalles, reparto: enEstantes(detalles, W, H, CALLE) };
    if (r.reparto.hojas.length <= maximo && !r.reparto.fuera.length) break;
  }
  return r!;
}

/** Las ventanas de una hoja. */
export function colocarEnHojas(h: readonly Puesto[], detalles: readonly Caja[], formato: Formato): Ventana[] {
  const { X, Y, H } = huecoDibujo(formato);
  return h.map(({ i, x, y }) => {
    const d = detalles[i]!;
    const [x0, y0, x1, y1] = d.dibujo.caja;
    // Un milímetro de aire alrededor: el grueso de las líneas del borde
    return { dibujo: d.dibujo, rect: [X + x - 1, Y + H - y - d.alto - 1, d.ancho + 2, d.alto + 2], centro: [(x0 + x1) / 2, (y0 + y1) / 2] };
  });
}
