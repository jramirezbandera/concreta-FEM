/**
 * Cómo se llama cada cara de un muro (`docs/fem3d/muros.md` §17). El modelo las llama izquierda y derecha,
 * según el sentido en que se dibujó, y así no se sabe cuál es en obra. Aquí, por orden:
 *
 *  - la que recibe un empuje es la cara **de tierras**, si sólo es una; la otra, la interior;
 *  - en un muro cerrado (un núcleo, un sótano entero), la **interior** es la de dentro del recinto;
 *  - en uno abierto que gira siempre hacia el mismo lado y da media vuelta (un núcleo en U), la **interior** es la de dentro;
 *  - en un muro abierto con forjado a un solo lado en todos sus tramos, la **interior** es la del forjado;
 *  - si no, se quedan en izquierda y derecha: el plano y el alzado dicen cuál es cada una.
 *
 * Sólo son nombres: los datos (`armado.muros`) y las comprobaciones siguen con izquierda y derecha. Puro.
 */
import type { ModeloFisico, Muro, Vec2 } from "../compilador/fisico.ts";
import { areaConSigno, puntoEnPoligono, puntoEnRegion } from "../compilador/poligonos.ts";
import type { CaraMuro } from "./armadoMuros.ts";

export type NombresCaras = Readonly<Record<CaraMuro, string>>;
export const CARAS_POR_DEFECTO: NombresCaras = { izquierda: "izquierda", derecha: "derecha" };

/** Lo que se mira más allá de la cara del muro para saber si hay forjado, m. */
const FUERA = 0.4;
/** Lo que tiene que girar en total un muro abierto para encerrar un recinto, rad (170°). */
const MEDIA_VUELTA = (170 * Math.PI) / 180;

type Fisico = Pick<ModeloFisico, "plantas"> & Partial<Pick<ModeloFisico, "losas" | "panos" | "cargas">>;

export function carasMuro(f: Fisico, w: Pick<Muro, "id" | "puntos" | "espesor" | "desde" | "hasta">): NombresCaras {
  const nombres = (interior: CaraMuro, otra: string): NombresCaras => (interior === "izquierda" ? { izquierda: "interior", derecha: otra } : { izquierda: otra, derecha: "interior" });
  const lados = new Set((f.cargas ?? []).flatMap((c) => (c.tipo === "empuje" && c.muro === w.id ? [c.lado] : [])));
  if (lados.size === 1) return nombres(lados.has("izquierdo") ? "derecha" : "izquierda", "de tierras");
  const p = w.puntos;
  const [a, z] = [p[0], p[p.length - 1]];
  if (!a || !z) return CARAS_POR_DEFECTO;
  // Cerrado: dando la vuelta en el sentido contrario al reloj, dentro queda a la izquierda
  if (p.length > 3 && Math.hypot(a[0] - z[0], a[1] - z[1]) <= 1e-9) return nombres(areaConSigno(p.slice(0, -1)) > 0 ? "izquierda" : "derecha", "exterior");
  const giros: number[] = [];
  for (let k = 1; k + 1 < p.length; k++) {
    const [u, v] = [[p[k]![0] - p[k - 1]![0], p[k]![1] - p[k - 1]![1]] as const, [p[k + 1]![0] - p[k]![0], p[k + 1]![1] - p[k]![1]] as const];
    giros.push(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]));
  }
  const vuelta = giros.reduce((t, x) => t + x, 0);
  if (Math.abs(vuelta) > MEDIA_VUELTA && giros.every((x) => x * vuelta >= -1e-9)) return nombres(vuelta > 0 ? "izquierda" : "derecha", "exterior");
  const [i, j] = [f.plantas.findIndex((x) => x.id === w.desde), f.plantas.findIndex((x) => x.id === w.hasta)];
  if (i < 0 || j < 0) return CARAS_POR_DEFECTO;
  const plantas = new Set(f.plantas.slice(Math.min(i, j), Math.max(i, j) + 1).map((x) => x.id));
  const losas = (f.losas ?? []).filter((x) => plantas.has(x.planta));
  const panos = (f.panos ?? []).filter((x) => plantas.has(x.planta));
  const hay = (q: Vec2) => losas.some((l) => puntoEnRegion(q, { contorno: l.contorno, huecos: l.huecos ?? [] })) || panos.some((l) => puntoEnPoligono(q, l.contorno));
  // De cada cara: en todos los tramos hay forjado, en ninguno, o en unos sí y en otros no
  const cuenta = { izquierda: 0, derecha: 0 };
  let tramos = 0;
  for (let k = 0; k + 1 < p.length; k++) {
    const [A, B] = [p[k]!, p[k + 1]!];
    const largo = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (largo <= 1e-9) continue;
    tramos++;
    const d = w.espesor / 2 + FUERA;
    const n: Vec2 = [(-(B[1] - A[1]) / largo) * d, ((B[0] - A[0]) / largo) * d];
    const m: Vec2 = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
    if (hay([m[0] + n[0], m[1] + n[1]])) cuenta.izquierda++;
    if (hay([m[0] - n[0], m[1] - n[1]])) cuenta.derecha++;
  }
  if (tramos && cuenta.izquierda === tramos && !cuenta.derecha) return nombres("izquierda", "exterior");
  if (tramos && cuenta.derecha === tramos && !cuenta.izquierda) return nombres("derecha", "exterior");
  return CARAS_POR_DEFECTO;
}

/** «Int.», «Ext.», «Tierras», «Izq.», «Dcha.»: para un rótulo donde no cabe el nombre. */
export const caraCorta = (nombre: string): string => ({ interior: "Int.", exterior: "Ext.", "de tierras": "Tierras", izquierda: "Izq.", derecha: "Dcha." })[nombre] ?? nombre;

/** Un texto de las comprobaciones, con el nombre de cada cara en lugar de «cara izquierda» y «cara derecha». */
export const conNombresDeCaras = (texto: string, n: NombresCaras): string => (n.izquierda === "izquierda" ? texto : texto.replace(/\b([Cc]ara) (izquierda|derecha)\b/g, (_, cara: string, c: CaraMuro) => `${cara} ${n[c]}`));
