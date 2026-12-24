/**
 * PL4-2 (`docs/fem3d/comprobaciones.md` §8.61): los cercos interiores de un pilar rectangular.
 *
 * «Toda barra o grupos de barras longitudinales colocadas en una esquina deben estar sujetas mediante
 * una armadura transversal. Ninguna barra de la zona de compresión debe estar a una distancia superior
 * a 150 mm de otra que se encuentre sujeta» (CE Anejo 19 §9.5.3(6)). El cerco de fuera sujeta las
 * cuatro esquinas; una intermedia que quede lejos de ellas pide un cerco o una horquilla más.
 *
 * Cada cerco interior une dos intermedias enfrentadas (la misma posición en las dos caras) y las sujeta
 * a las dos, así que lo que hay que decidir es qué intermedias de cada cara van sujetas:
 *  - **sin escribir nada** (`interiores`), las menos que cumplen, repartidas por la cara: lo pone el
 *    programa y no hay nada que comprobar;
 *  - **escrito por el usuario** (cuántas en cada cara), las que diga, repartidas: se comprueba.
 *
 * Van en todos los niveles de cercos del tramo, con su mismo Ø. Sus ramas no se cuentan en el cortante
 * ni en la torsión (del lado seguro). En un pilar circular, el cerco sujeta todas las barras.
 *
 * Distancias, entre ejes de barras a lo largo de la cara. Unidades: mm.
 */
import type { ArmadoTramoPilar } from "./armado.ts";

/** Lo más lejos que puede quedar una barra de otra sujeta. */
export const ALCANCE_SUJETA = 150;
const TOL = 1e-6;

/** Las intermedias sujetas de una cara: k de las n (numeradas desde 1), lo más repartidas que se puede. */
export function repartidas(n: number, k: number): number[] {
  if (k <= 0) return [];
  if (k >= n) return Array.from({ length: n }, (_, i) => i + 1);
  // k + 1 huecos que suman n + 1, los mayores en el medio
  const huecos = Array.from({ length: k + 1 }, () => Math.floor((n + 1) / (k + 1)));
  const orden = huecos.map((_, i) => i).sort((a, b) => Math.abs(a - k / 2) - Math.abs(b - k / 2) || a - b);
  let sobra = (n + 1) % (k + 1);
  // (de dos en dos, para que quede simétrico: con un número par de huecos no hay uno central)
  if ((k + 1) % 2 === 1 && sobra % 2 === 0) orden.push(orden.shift()!);
  for (const i of orden) if (sobra-- > 0) huecos[i]!++;
  const r: number[] = [];
  let x = 0;
  for (const h of huecos.slice(0, k)) r.push((x += h));
  return r;
}

/** La distancia de la peor de n intermedias (a `s` una de otra y de las esquinas) a la más cercana sujeta, mm. */
export function distanciaSujeta(n: number, s: number, sujetas: readonly number[]): number {
  const fijas = [0, ...sujetas, n + 1];
  let peor = 0;
  for (let i = 1; i <= n; i++) peor = Math.max(peor, s * Math.min(...fijas.map((f) => Math.abs(f - i))));
  return peor;
}

/**
 * Las menos intermedias que hay que sujetar para que ninguna quede a más de 150 mm de una sujeta, puestas
 * simétricas (con un número par de intermedias, de dos en dos: un cerco cerrado, no una horquilla a un lado).
 */
export function necesarias(n: number, s: number): number[] {
  for (let k = 0; k <= n; k++) {
    if (n % 2 === 0 && k % 2 === 1) continue;
    const r = repartidas(n, k);
    if (distanciaSujeta(n, s, r) <= ALCANCE_SUJETA + TOL) return r;
  }
  return repartidas(n, n);
}

export type CaraPilar = "caraB" | "caraH";
export const CARAS_PILAR: readonly CaraPilar[] = ["caraB", "caraH"];

/** Una pieza interior: un cerco cerrado que coge dos parejas de barras, o una horquilla que coge una. */
export interface PiezaInterior {
  cara: CaraPilar;
  tipo: "cerco" | "horquilla";
  /** Las posiciones de sus barras en la cara, mm desde el eje de la sección. */
  en: [number] | [number, number];
  /** El Ø de las barras que sujeta. */
  diametro: number;
}

export interface InterioresTramo {
  /** Por cara: las posiciones sujetas (desde 1), cuántas intermedias tiene y a cuánto queda la peor. */
  caras: Record<CaraPilar, { n: number; sujetas: number[]; distancia: number; escrita: boolean }>;
  piezas: PiezaInterior[];
}

/** Junta las sujetas: de dos en dos, un cerco; la del medio, si son impares, una horquilla. */
function enPiezas(en: readonly number[]): ([number] | [number, number])[] {
  const k = en.length;
  const r: ([number] | [number, number])[] = [];
  if (k % 2 === 1) r.push([en[(k - 1) / 2]!]);
  const m = Math.floor(k / 2);
  if (k % 2 === 0) for (let i = 0; i < k; i += 2) r.push([en[i]!, en[i + 1]!]);
  else if (m % 2 === 0)
    for (let i = 0; i < m; i += 2) r.push([en[i]!, en[i + 1]!], [en[k - 2 - i]!, en[k - 1 - i]!]);
  else for (let i = 0; i < m; i++) r.push([en[i]!, en[k - 1 - i]!]);
  return r;
}

/** Los cercos interiores de un tramo; null en un circular o sin barras de esquina. */
export function interioresPilar(s: { b: number; h: number } | { D: number }, a: Partial<ArmadoTramoPilar> | undefined, recubrimiento: number): InterioresTramo | null {
  if ("D" in s || !a || a.anillo || !(a.esquinas! > 0)) return null;
  const oc = a.cercos?.diametro ?? 0;
  const piezas: PiezaInterior[] = [];
  const caras = {} as InterioresTramo["caras"];
  for (const cara of CARAS_PILAR) {
    const c = a[cara];
    const n = c && Number.isInteger(c.n) && c.n > 0 && c.diametro > 0 ? c.n : 0;
    const hueco = (cara === "caraB" ? s.b : s.h) - 2 * (recubrimiento + oc) - a.esquinas!;
    const paso = hueco / (n + 1);
    const k = a.interiores?.[cara];
    const escrita = k !== undefined;
    const sujetas = n && paso > 0 ? (escrita ? repartidas(n, k) : necesarias(n, paso)) : [];
    caras[cara] = { n, sujetas, distancia: distanciaSujeta(n, Math.max(paso, 0), sujetas), escrita };
    for (const en of enPiezas(sujetas.map((i) => -hueco / 2 + i * paso))) piezas.push({ cara, tipo: en.length === 2 ? "cerco" : "horquilla", en, diametro: c!.diametro });
  }
  return { caras, piezas };
}

/** «2 cercos interiores y 1 horquilla»; vacío si no hay ninguno. */
export function textoInteriores(piezas: readonly Pick<PiezaInterior, "tipo">[]): string {
  const [c, h] = [piezas.filter((p) => p.tipo === "cerco").length, piezas.filter((p) => p.tipo === "horquilla").length];
  return [...(c ? [`${c} cerco${c > 1 ? "s" : ""} interior${c > 1 ? "es" : ""}`] : []), ...(h ? [`${h} horquilla${h > 1 ? "s" : ""}`] : [])].join(" y ");
}

/** El eje de una pieza en la sección (x según el canto h, y según el ancho b, desde su centro), mm. */
export function ejePieza(p: PiezaInterior, s: { b: number; h: number }, cercos: number, recubrimiento: number): { puntos: [number, number][]; cerrada: boolean } {
  // A lo largo de la pieza, hasta el eje del cerco de fuera; a través, por fuera de sus barras
  const L = (p.cara === "caraB" ? s.h : s.b) / 2 - recubrimiento - cercos / 2;
  const fuera = (p.diametro + cercos) / 2;
  const q = (u: number, v: number): [number, number] => (p.cara === "caraB" ? [u, v] : [v, u]);
  if (p.en.length === 2) {
    const [a, b] = [Math.min(...p.en) - fuera, Math.max(...p.en) + fuera];
    return { puntos: [q(-L, a), q(L, a), q(L, b), q(-L, b)], cerrada: true };
  }
  // La horquilla: pasa junto a sus dos barras y las abraza con un gancho en cada punta
  const [v, w, g] = [p.en[0] + fuera, p.en[0] - fuera, Math.min(p.diametro + 3 * cercos, L / 2)];
  return { puntos: [q(-L + g, w), q(-L, w), q(-L, v), q(L, v), q(L, w), q(L - g, w)], cerrada: false };
}

/** El desarrollo de una pieza con sus ganchos, m: como los cercos (`desarrolloCerco`). */
export function desarrolloPieza(p: PiezaInterior, s: { b: number; h: number }, cercos: number, recubrimiento: number): number {
  const largo = Math.max((p.cara === "caraB" ? s.h : s.b) - 2 * recubrimiento - cercos, 0);
  const ganchos = 2 * Math.max(10 * cercos, 70);
  return ((p.en.length === 2 ? 2 * (largo + Math.abs(p.en[1] - p.en[0]) + p.diametro + cercos) : largo) + ganchos) / 1000;
}
