/**
 * Las uniones de los extremos de vigas y barras, dibujadas encima de una vista (planta, alzado o 3D)
 * en el lienzo 2D: un círculo hueco verde en un extremo articulado, un cuadrado lleno en uno
 * empotrado y un rombo ámbar en uno con otras liberaciones (`src/editor/uniones.ts`). La marca va
 * unos píxeles hacia dentro de la pieza, para que en un nudo se vea de cuál es.
 *
 * Con la herramienta «Uniones» (`activa`) se ven todos los extremos, más grandes, y un clic en una
 * marca es de la herramienta (`alClic`). Modelo sólo da las marcas con la herramienta: sin ella no
 * se dibuja ninguna.
 */
import type { EstadoUnion, MarcaUnion } from "../../../src/editor/uniones.ts";
import type { Colores } from "./motor.ts";

export interface Uniones<P> {
  marcas: readonly { p: P; hacia: P; marca: MarcaUnion }[];
  /** La herramienta está en uso: todos los extremos, y el clic es suyo. */
  activa: boolean;
  alClic?: (m: MarcaUnion) => void;
}

/** A menos de esto de una marca, el clic es suyo (px). */
export const RADIO_UNION = 9;
/** Lo que la marca entra en la pieza desde su extremo, px (sin pasar de un tercio de lo que se ve de ella). */
const DENTRO = 13;

/** Dónde va la marca: desde el extremo `a`, hacia `b` (px). */
export function sitioUnion(a: readonly [number, number], b: readonly [number, number]): [number, number] {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!(d > 1e-6)) return [a[0], a[1]];
  const t = Math.min(DENTRO, d / 3) / d;
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
}

const COLOR: Record<"light" | "dark", Record<EstadoUnion, string>> = {
  light: { articulada: "#15803d", empotrada: "#52525b", otra: "#b45309" },
  dark: { articulada: "#4ade80", empotrada: "#a1a1aa", otra: "#fbbf24" },
};

/** El color de cada estado, para la leyenda de la herramienta. */
export const colorUnion = (estado: EstadoUnion, tema: "light" | "dark"): string => COLOR[tema][estado];

export function pintarUnion(ctx: CanvasRenderingContext2D, x: number, y: number, estado: EstadoUnion, o: { activa: boolean; elegida: boolean; tema: "light" | "dark"; col: Colores }): void {
  const c = o.elegida ? o.col.seleccion : COLOR[o.tema][estado];
  const r = (o.activa ? 5 : 4) + (o.elegida ? 1 : 0);
  ctx.beginPath();
  if (estado === "articulada") ctx.arc(x, y, r, 0, 2 * Math.PI);
  else if (estado === "empotrada") ctx.rect(x - r + 1, y - r + 1, 2 * r - 2, 2 * r - 2);
  else {
    ctx.moveTo(x, y - r - 1);
    ctx.lineTo(x + r + 1, y);
    ctx.lineTo(x, y + r + 1);
    ctx.lineTo(x - r - 1, y);
    ctx.closePath();
  }
  // El halo del fondo, para que se lea sobre la pieza
  ctx.lineWidth = 4;
  ctx.strokeStyle = o.col.fondo;
  ctx.stroke();
  ctx.fillStyle = estado === "empotrada" ? c : o.col.fondo;
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = c;
  ctx.stroke();
}

/** Las marcas que se pintan (px) con su marca del modelo; `aPx` da null si el punto no se ve. */
export function sitiosUniones<P>(u: Uniones<P>, aPx: (p: P) => readonly [number, number] | null, w: number, h: number): { x: number; y: number; marca: MarcaUnion }[] {
  const r: { x: number; y: number; marca: MarcaUnion }[] = [];
  for (const m of u.marcas) {
    if (!u.activa && m.marca.estado === "empotrada") continue;
    const a = aPx(m.p);
    if (!a || a[0] < -20 || a[1] < -20 || a[0] > w + 20 || a[1] > h + 20) continue;
    const b = aPx(m.hacia);
    const [x, y] = b ? sitioUnion(a, b) : a;
    r.push({ x, y, marca: m.marca });
  }
  return r;
}

/** La marca bajo el cursor (la más cercana a menos de `RADIO_UNION`), o null. */
export function unionEn(sitios: readonly { x: number; y: number; marca: MarcaUnion }[], x: number, y: number): MarcaUnion | null {
  let mejor: MarcaUnion | null = null;
  let d = RADIO_UNION;
  for (const s of sitios) {
    const q = Math.hypot(s.x - x, s.y - y);
    if (q <= d) [mejor, d] = [s.marca, q];
  }
  return mejor;
}
