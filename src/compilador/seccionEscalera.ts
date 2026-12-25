/**
 * La sección de una escalera a lo largo de la subida, desarrollada: un tramo detrás de otro, aunque en la planta
 * giren (ES3, `docs/fem3d/escaleras.md` §12). x, a lo largo; z, desde el forjado del que arranca; m. La dibujan
 * Propiedades, Comprobación y los planos.
 *
 * Puro.
 */
import type { Escalera, Vec2 } from "./fisico.ts";
import { largoRellano } from "./plantaEscalera.ts";

export interface SeccionEscalera {
  /** El hormigón: por arriba los peldaños y por abajo la losa; antihorario. */
  hormigon: Vec2[];
  /** La línea de los rincones de los peldaños: el arranque, los dos bordes de cada rellano y la llegada. */
  arranque: Vec2;
  rellanos: [Vec2, Vec2][];
  llegada: Vec2;
  /** Los quiebros de la cara de abajo de la losa: el pie, los dos de cada rellano y el final. */
  pie: Vec2;
  quiebros: [Vec2, Vec2][];
  fin: Vec2;
  /** Tabica, m, y pendiente (tabica / huella). */
  tabica: number;
  pendiente: number;
  /** El canto de la losa y el que tiene en vertical en los tramos, m. */
  canto: number;
  vertical: number;
  meseta: number;
  largo: number;
  alto: number;
}

export function seccionEscalera(e: Pick<Escalera, "tabicas" | "huella" | "canto" | "forma" | "ancho" | "meseta">, alto: number): SeccionEscalera {
  const tabica = alto / e.tabicas.reduce((a, b) => a + b, 0);
  const m = tabica / e.huella;
  const t = e.canto;
  const g = t * Math.hypot(1, m);
  const meseta = largoRellano(e);
  const arriba: Vec2[] = [];
  const sube = (x: number, z: number, n: number) => {
    arriba.push([x, z]);
    for (let i = 1; i <= n; i++) arriba.push([x + (i - 1) * e.huella, z + i * tabica], ...(i < n ? [[x + i * e.huella, z + i * tabica] as Vec2] : []));
  };
  const pie: Vec2 = [g / m, 0];
  const rellanos: [Vec2, Vec2][] = [];
  const quiebros: [Vec2, Vec2][] = [];
  let [xo, zo, largo] = [0, 0, 0];
  let fin: Vec2 = pie;
  e.tabicas.forEach((n, i) => {
    sube(xo, zo, n);
    largo = xo + (n - 1) * e.huella;
    fin = [largo, zo + (largo - xo) * m - g];
    if (i === e.tabicas.length - 1) return;
    // Donde la cara de abajo de cada tramo llega a la del rellano
    const [x1, x2, z1] = [largo, largo + meseta, zo + n * tabica];
    rellanos.push([[x1, z1], [x2, z1]]);
    quiebros.push([[xo + (z1 - zo - t + g) / m, z1 - t], [x2 + (g - t) / m, z1 - t]]);
    [xo, zo] = [x2, z1];
  });
  return {
    hormigon: [pie, ...quiebros.flat(), fin, ...[...arriba].reverse()],
    arranque: [0, 0],
    rellanos,
    llegada: [largo, alto],
    pie, quiebros, fin, tabica, pendiente: m, canto: t, vertical: g, meseta, largo, alto,
  };
}
