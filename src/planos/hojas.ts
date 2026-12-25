/**
 * Fase PL, PL4: detalles sueltos repartidos en hojas, a la mayor escala que no pide más de unas pocas; y las
 * vistas que el usuario pasa a otra (`recolocar`). Puro.
 */
import type { Dibujo, Ventana } from "./dibujo.ts";
import { enEstantes, type Puesto } from "./estantes.ts";
import { hoja, type Papel } from "./formato.ts";

/** Entre dos detalles, y del dibujo al marco, mm. */
const CALLE = 11;
const AIRE = 6;

type Caja = { dibujo: Dibujo; ancho: number; alto: number };

export function huecoDibujo(formato: Papel): { X: number; Y: number; W: number; H: number } {
  const h = hoja(formato, "columna").dibujo;
  return { X: h[0] + AIRE, Y: h[1] + AIRE, W: h[2] - 2 * AIRE, H: h[3] - 2 * AIRE };
}

/** Los detalles a la primera de las `escalas` con la que caben todos en `maximo` hojas; si no, a la última. */
export function colocarDetalles<T, D extends Caja>(xs: readonly T[], escalas: readonly number[], detalle: (x: T, escala: number) => D, formato: Papel, maximo: number): { escala: number; detalles: D[]; reparto: { hojas: Puesto[][]; fuera: number[] } } {
  const { W, H } = huecoDibujo(formato);
  let r: { escala: number; detalles: D[]; reparto: { hojas: Puesto[][]; fuera: number[] } } | null = null;
  for (const escala of escalas) {
    const detalles = xs.map((x) => detalle(x, escala));
    r = { escala, detalles, reparto: enEstantes(detalles, W, H, CALLE) };
    if (r.reparto.hojas.length <= maximo && !r.reparto.fuera.length) break;
  }
  return r!;
}

/** El nombre de una vista en `planos.vistas` y `planos.movidos`. */
export const claveVista = (grupo: string, dibujo: string) => `${grupo}|${dibujo}`;

export type Vistas = Readonly<Record<string, string>> | undefined;

/** Un sitio de `ancho` × `alto` sin pisar a las demás: el más alto y, a igual altura, el más a la izquierda. null si no lo hay. */
export function sitioLibre(puestas: readonly { x: number; y: number; ancho: number; alto: number }[], ancho: number, alto: number, W: number, H: number, calle: number): { x: number; y: number } | null {
  const xs = [0, ...puestas.map((p) => p.x + p.ancho + calle)];
  const ys = [0, ...puestas.map((p) => p.y + p.alto + calle)].sort((a, b) => a - b);
  for (const y of ys)
    for (const x of [...xs].sort((a, b) => a - b)) {
      if (x + ancho > W + 1e-9 || y + alto > H + 1e-9) continue;
      if (puestas.every((p) => x >= p.x + p.ancho + calle - 1e-9 || p.x >= x + ancho + calle - 1e-9 || y >= p.y + p.alto + calle - 1e-9 || p.y >= y + alto + calle - 1e-9)) return { x, y };
    }
  return null;
}

/** Los destinos de las vistas de un grupo: qué hoja es cada id, y las nuevas (`<grupo>+1`) que se piden. */
export function destinos<T>(grupo: string, vistas: Vistas, hojas: { id: string; h: T }[], nueva: () => T): (clave: string) => { id: string; h: T } | null {
  return (clave) => {
    const id = vistas?.[clave];
    if (id === undefined) return null;
    const ya = hojas.find((x) => x.id === id);
    if (ya) return ya;
    if (!id.startsWith(`${grupo}+`) || !/^\d+$/.test(id.slice(grupo.length + 1))) return null;
    const x = { id, h: nueva() };
    hojas.push(x);
    return x;
  };
}

/**
 * Las hojas de un reparto con las vistas que el usuario ha pasado a otra. Cada hoja conserva el nombre que
 * tenía sin ellas (`<grupo>-<n>`), y la que se queda vacía no sale. La que no cabe en la elegida se queda
 * en la suya, y se dice.
 */
export function recolocar(hojas: readonly Puesto[][], cajas: readonly Caja[], grupo: string, vistas: Vistas, formato: Papel, avisos: string[], nombre: (i: number) => string, calle = CALLE): { id: string; h: Puesto[] }[] {
  const r = hojas.map((h, i) => ({ id: `${grupo}-${i + 1}`, h: [...h] }));
  if (!vistas) return r;
  const { W, H } = huecoDibujo(formato);
  const a = destinos(grupo, vistas, r, (): Puesto[] => []);
  for (const { id, h } of [...r])
    for (const p of [...h]) {
      const d = a(claveVista(grupo, cajas[p.i]!.dibujo.id));
      if (!d || d.id === id) continue;
      const { ancho, alto } = cajas[p.i]!;
      const s = sitioLibre(d.h.map((q) => ({ ...q, ancho: cajas[q.i]!.ancho, alto: cajas[q.i]!.alto })), ancho, alto, W, H, calle);
      if (!s) {
        avisos.push(`${nombre(p.i)} no cabe en la lámina a la que se ha pasado, y se queda en la suya.`);
        continue;
      }
      h.splice(h.indexOf(p), 1);
      d.h.push({ i: p.i, ...s });
    }
  return r.filter((x) => x.h.length);
}

/** Las ventanas de una hoja. */
export function colocarEnHojas(h: readonly Puesto[], detalles: readonly Caja[], formato: Papel): Ventana[] {
  const { X, Y, H } = huecoDibujo(formato);
  return h.map(({ i, x, y }) => {
    const d = detalles[i]!;
    const [x0, y0, x1, y1] = d.dibujo.caja;
    // Un milímetro de aire alrededor: el grueso de las líneas del borde
    return { dibujo: d.dibujo, rect: [X + x - 1, Y + H - y - d.alto - 1, d.ancho + 2, d.alto + 2], centro: [(x0 + x1) / 2, (y0 + y1) / 2] };
  });
}
