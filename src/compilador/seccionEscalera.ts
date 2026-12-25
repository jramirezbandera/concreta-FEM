/**
 * La sección de una escalera a lo largo de la subida, desarrollada: un tramo detrás de otro, aunque en la planta
 * giren (ES3, `docs/fem3d/escaleras.md` §12). x, a lo largo; z, desde el forjado del que arranca; m. La dibujan
 * Propiedades, Comprobación y los planos.
 *
 * Puro.
 */
import type { Escalera, Vec2 } from "./fisico.ts";

export interface SeccionEscalera {
  /** El hormigón: por arriba los peldaños y por abajo la losa; antihorario. */
  hormigon: Vec2[];
  /** La línea de los rincones de los peldaños: el arranque, los dos bordes del rellano y la llegada. */
  arranque: Vec2;
  rellano: [Vec2, Vec2] | null;
  llegada: Vec2;
  /** Los quiebros de la cara de abajo de la losa: el pie, los dos del rellano y el final. */
  pie: Vec2;
  quiebros: [Vec2, Vec2] | null;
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
  const [n1, n2] = [e.tabicas[0]!, e.tabicas[1] ?? 0];
  const tabica = alto / (n1 + n2);
  const m = tabica / e.huella;
  const t = e.canto;
  const g = t * Math.hypot(1, m);
  const meseta = n2 ? (e.forma === "L" ? e.ancho : (e.meseta ?? e.ancho)) : 0;
  const x1 = (n1 - 1) * e.huella;
  const x2 = x1 + meseta;
  const z1 = n1 * tabica;
  const largo = n2 ? x2 + (n2 - 1) * e.huella : x1;
  const arriba: Vec2[] = [];
  const sube = (x: number, z: number, n: number) => {
    arriba.push([x, z]);
    for (let i = 1; i <= n; i++) arriba.push([x + (i - 1) * e.huella, z + i * tabica], ...(i < n ? [[x + i * e.huella, z + i * tabica] as Vec2] : []));
  };
  sube(0, 0, n1);
  if (n2) sube(x2, z1, n2);
  const pie: Vec2 = [g / m, 0];
  // Donde la cara de abajo de cada tramo llega a la del rellano
  const quiebros: [Vec2, Vec2] | null = n2 ? [[(z1 - t + g) / m, z1 - t], [x2 + (g - t) / m, z1 - t]] : null;
  const fin: Vec2 = [largo, (n2 ? z1 + (largo - x2) * m : largo * m) - g];
  return {
    hormigon: [pie, ...(quiebros ?? []), fin, ...[...arriba].reverse()],
    arranque: [0, 0],
    rellano: n2 ? [[x1, z1], [x2, z1]] : null,
    llegada: [largo, alto],
    pie, quiebros, fin, tabica, pendiente: m, canto: t, vertical: g, meseta, largo, alto,
  };
}
