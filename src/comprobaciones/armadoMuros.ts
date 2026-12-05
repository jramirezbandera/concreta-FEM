/**
 * Fase MU3 (`docs/fem3d/muros.md` §4.3 y §10): el armado de un muro de hormigón, como dato del
 * proyecto (`armado.muros.<id>`, fuera de la huella, como el de las losas).
 *
 * - **La parrilla base,** en todo el muro: la armadura vertical y la horizontal de cada cara (Ø y
 *   separación, mm). Las caras son las de las franjas (`compilador/franjasMuros.ts`): la izquierda y la
 *   derecha yendo del primer punto del muro al último.
 * - **La horizontal va por fuera** (MU3-a): en cada cara, la barra horizontal está junto a la cara y la
 *   vertical, por dentro de ella. El recubrimiento de la obra es el de la horizontal; la vertical tiene
 *   uno más el diámetro de la horizontal de su cara.
 * - **Refuerzos:** barras que se suman a la base de una dirección y una cara en un rectángulo del muro
 *   desarrollado (s, la estación a lo largo del eje del muro desde su primer punto; z, la cota; m). Un
 *   refuerzo cubre las estaciones de las franjas de su dirección con el punto (s, z) del centro de la
 *   franja en la estación dentro del rectángulo.
 * - **β** de la longitud de pandeo de las franjas verticales entre plantas (MU-f); por defecto, 1.
 *
 * Puro: sin IO.
 */
import { DIAMETROS } from "./armado.ts";

export const CARAS_MURO = ["izquierda", "derecha"] as const;
export type CaraMuro = (typeof CARAS_MURO)[number];
export const DIRECCIONES_MURO = ["vertical", "horizontal"] as const;
export type DireccionMuro = (typeof DIRECCIONES_MURO)[number];

/** Un diámetro a una separación, mm. */
export interface BarrasMuro {
  diametro: number;
  separacion: number;
}

/** Las barras de una dirección en las dos caras. */
export type ParrillaMuro = Record<CaraMuro, BarrasMuro>;

/** Barras que se suman a la base en un rectángulo del muro desarrollado. */
export interface RefuerzoMuro {
  direccion: DireccionMuro;
  cara: CaraMuro;
  /** Estaciones a lo largo del eje del muro, desde su primer punto, m. */
  s: [number, number];
  /** Cotas, m. */
  z: [number, number];
  barras: BarrasMuro;
}

export interface ArmadoMuro {
  vertical: ParrillaMuro;
  horizontal: ParrillaMuro;
  refuerzos?: RefuerzoMuro[];
  /** β de la longitud de pandeo de las franjas verticales entre plantas (MU-f). Por defecto, 1. */
  beta?: number;
}

const AREA = (d: number) => (Math.PI * d * d) / 4;

/** mm² por metro. */
export const areaBarrasMuro = (b: BarrasMuro): number => (AREA(b.diametro) * 1000) / b.separacion;

/** «Ø12/200». */
export const textoBarrasMuro = (b: BarrasMuro): string => `Ø${b.diametro}/${b.separacion}`;

/** «v Ø12/200 · Ø12/200 | h Ø10/200 · Ø10/200 · 3 refuerzos». */
export function textoArmadoMuro(a: ArmadoMuro): string {
  const par = (p: ParrillaMuro) => `${textoBarrasMuro(p.izquierda)} · ${textoBarrasMuro(p.derecha)}`;
  const n = a.refuerzos?.length ?? 0;
  return [`v ${par(a.vertical)}`, `h ${par(a.horizontal)}`, ...(n ? [`${n} refuerzo${n > 1 ? "s" : ""}`] : []), ...(a.beta !== undefined ? [`β ${a.beta}`] : [])].join(" | ");
}

/** El refuerzo cubre el punto (s, z) del muro desarrollado (con una holgura de 1 mm). */
export const cubre = (r: Pick<RefuerzoMuro, "s" | "z">, s: number, z: number): boolean => s >= r.s[0] - 1e-3 && s <= r.s[1] + 1e-3 && z >= r.z[0] - 1e-3 && z <= r.z[1] + 1e-3;

/** Lo que no vale del armado de un muro, en palabras; vacío si es un dato admisible. */
export function erroresArmadoMuro(a: ArmadoMuro): string[] {
  if (!a || typeof a !== "object") return ["no es un armado de muro"];
  const r: string[] = [];
  const barras = (b: BarrasMuro | undefined, que: string) => {
    if (!b || typeof b !== "object") return void r.push(`falta ${que}`);
    if (!DIAMETROS.includes(b.diametro)) r.push(`${que}: Ø${String(b.diametro)} no es un diámetro de barra (${DIAMETROS.join(", ")})`);
    if (!(Number.isFinite(b.separacion) && b.separacion > 0)) r.push(`${que}: la separación ${String(b.separacion)} no vale (mm, > 0)`);
  };
  for (const d of DIRECCIONES_MURO) {
    const p = a[d];
    if (!p || typeof p !== "object") {
      r.push(`falta la armadura ${d}`);
      continue;
    }
    for (const c of CARAS_MURO) barras(p[c], `la ${d} de la cara ${c}`);
  }
  (a.refuerzos ?? []).forEach((x, i) => {
    const que = `el refuerzo ${i + 1}`;
    if (!x || typeof x !== "object") return void r.push(`${que} no vale`);
    if (!DIRECCIONES_MURO.includes(x.direccion)) r.push(`${que}: la dirección tiene que ser vertical u horizontal`);
    if (!CARAS_MURO.includes(x.cara)) r.push(`${que}: la cara tiene que ser izquierda o derecha`);
    for (const [k, v] of [["s", x.s], ["z", x.z]] as const) if (!(Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) && v[1] > v[0])) r.push(`${que}: ${k} tiene que ser [desde, hasta] en m, con hasta > desde`);
    barras(x.barras, que);
  });
  if (a.beta !== undefined && !(Number.isFinite(a.beta) && a.beta > 0 && a.beta <= 3)) r.push(`β = ${String(a.beta)} no vale (entre 0 y 3)`);
  return r;
}
