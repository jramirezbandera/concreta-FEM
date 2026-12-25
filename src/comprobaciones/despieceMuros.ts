/**
 * MU5 (`docs/fem3d/muros.md` §16): el despiece de un muro de hormigón y de su zapata corrida. Del armado
 * de cada uno (el dato del proyecto: las parrillas, los refuerzos, los dinteles y las horquillas del
 * muro; la parrilla de la zapata) salen las posiciones de barras: cada una con su forma, su largo y
 * cuántas hay, y la medición.
 *
 * Puro y sin números de cálculo: no cambia lo que se comprueba. Coloca lo que dice el armado con estas
 * reglas de obra (MU5-g, por confirmar por el usuario), que sólo alargan las barras más allá de donde la
 * comprobación cuenta con ellas:
 *
 * **El muro** (el alzado desarrollado: s a lo largo del eje desde su primer punto, z desde su base):
 *
 *  - **Verticales,** una posición por cara y por planta: de la cota de la planta a la de la de encima
 *    más su solape (α6·lb, `ALFA_SOLAPE`, como en los pilares); la última, hasta la cabeza menos el
 *    recubrimiento, con una patilla de 10 Ø hacia dentro. Repartidas a su separación de una punta a la
 *    otra del muro (menos el recubrimiento). Las que caen en un hueco se cortan en sus bordes, con una
 *    patilla de 10 Ø.
 *  - **Esperas,** con la zapata corrida debajo: de su parrilla (el canto menos su recubrimiento) a su
 *    solape por encima de la base, con una patilla sobre la parrilla: 0,7·lb menos lo recto en la
 *    zapata si no cabe recta, y al menos 10 Ø. Una por vertical de la base (no bajo una puerta). La
 *    patilla cruza por debajo del muro hacia la otra cara (decisión del usuario, 2026-12-24): `cruzaEspera`.
 *  - **Horizontales,** una fila a su separación de la base a la cabeza (menos el recubrimiento), **tramo a
 *    tramo** (decisión del usuario, 2026-12-24: `muros.md` §17), de una punta a la otra: en un extremo
 *    libre, hasta el recubrimiento; en una junta en te, hasta la cara de fuera del otro muro menos el
 *    recubrimiento; en un hueco, hasta su borde menos el recubrimiento. Esas puntas, con una patilla de
 *    10 Ø hacia dentro. Con más de 12 m, se empalman con el solape de la horizontal (α6·lb con la
 *    adherencia de la cara superior), en piezas iguales.
 *  - **Esquinas** (un quiebro de 30° o más, o dos muros que se juntan por sus extremos): la horizontal de
 *    la cara de fuera llega recta y se solapa con una **pieza de esquina** en L, con un solape en cada
 *    lado; la de la cara de dentro no se dobla en la esquina (al abrirse, empujaría el recubrimiento):
 *    cruza hasta la cara de fuera del otro tramo y se ancla en ella con patilla (0,7·lb menos lo recto,
 *    y al menos 10 Ø). La L se corta donde se acaba su lado (un hueco, un tramo corto). En un quiebro
 *    menor (un muro curvo dibujado por tramos), la barra se dobla y sigue, como antes.
 *  - **Refuerzos:** sus barras, a su separación en su rectángulo, cada una con su anclaje (lb) más allá
 *    de él, sin salir del muro (lo que llega a un borde se acaba como la horizontal o la vertical).
 *  - **Dinteles con armado propio:** sus barras de abajo y de arriba, del ancho del hueco más su anclaje
 *    en cada machón; sus cercos, a su separación desde 5 cm de cada borde.
 *  - **Cada barra lleva su sitio** (`sitios`): su cara, su estación o su altura y de dónde a dónde va. Con
 *    ellos, el alzado enseña a qué barra corresponde cada número, y el recuento sale tramo a tramo.
 *  - **Horquillas:** las del armado por los m² del muro sin sus huecos, de una cara a la otra con un
 *    gancho de 10 Ø en cada una.
 *
 * **La zapata corrida** (cada tramo con su ancho B = t + vi + vd):
 *
 *  - **Transversal** (la que trabaja): de un borde al otro menos el recubrimiento, repartida a lo largo
 *    de cada tramo (de punta a punta en un extremo libre; hasta el vértice en un quiebro o una junta).
 *    En cada punta, recta si su anclaje cabe desde la cara del muro (el vuelo más 0,35·t menos el
 *    recubrimiento, como en la comprobación); si no, una patilla hacia arriba de 0,7·lb menos eso, y al
 *    menos 10 Ø.
 *  - **Longitudinal** (de reparto): a su separación en el ancho, a lo largo de cada tramo. En un extremo
 *    libre, hasta el recubrimiento; en un quiebro o en una junta con otro muro, se cruza con la del otro
 *    lado hasta el borde de fuera de su zapata menos el recubrimiento. Con más de 12 m, se empalman.
 *  - **Común:** la parrilla inferior en las dos direcciones del rectángulo, con las patillas de la
 *    transversal, y la superior, con una patilla de 10 Ø hacia abajo en cada punta.
 *
 * Los largos de anclajes, patillas y solapes, al alza a 5 cm (`MODULO_BARRA`); el de cada barra, al cm.
 */
import { ANCLAJE_CON_PATILLA, BARRA_MAXIMA, MODULO_BARRA, PATILLA_MINIMA, pesoBarra, type FilaMedicion } from "./despieceVigas.ts";
import { desarrolloCerco } from "./despieceVigas.ts";
import { bordesPantalla, motivoHuecosBorde, type BordePantalla } from "./sismoArmado.ts";
import { ALFA_SOLAPE } from "./solapes.ts";
import type { ArmadoMuro, BarrasMuro, CaraMuro } from "./armadoMuros.ts";
import { vuelosDeTramo, type ZapataCorrida } from "./armadoCorridas.ts";
import type { BarrasZapata } from "./armado.ts";

/** La forma de una barra: sus tramos rectos (m) y el giro entre cada dos (rad, + a la izquierda). */
export interface FormaBarra {
  tramos: number[];
  giros: number[];
}

/**
 * Dónde va una barra de un muro, en su alzado desarrollado (s, a lo largo del eje; z, sobre la base), m.
 * Sólo lo recto, sin patillas. La pieza de una esquina va de un lado al otro de su estación: en un muro
 * cerrado puede salirse de [0, largo], y es la vuelta anterior o la siguiente.
 */
export interface SitioBarra {
  /** Sin ella, abraza las dos caras (un cerco) o es de un dintel. */
  cara?: CaraMuro;
  /** "z", de pie en la estación `en`; "s", tumbada a la altura `en`. */
  eje: "s" | "z";
  en: number;
  desde: number;
  hasta: number;
  /** Su patilla en cada punta, [desde, hasta], m (sin ellas, recta): para dibujarla en el espacio. */
  patillas?: [number, number];
}

export type PapelBarra = "espera" | "vertical" | "horizontal" | "esquina" | "refuerzo" | "dintel" | "cercos" | "horquillas" | "transversal" | "longitudinal" | "superior";

export interface PosicionDespiece {
  /** Desde 1, en el orden del despiece. */
  marca: number;
  papel: PapelBarra;
  /** Qué es, en palabras: «vertical, cara izquierda, N0 → N1». */
  que: string;
  n: number;
  diametro: number;
  forma: FormaBarra;
  /** El largo de una barra, m, al cm. */
  largo: number;
  /** De qué campo del armado sale («vertical.izquierda», «refuerzos.2», «inferior.transversal»…). */
  origen: string;
  /** Dónde va cada una de las n (en los muros; las horquillas, sin sitio: el dato es cuántas por m²). */
  sitios?: SitioBarra[];
}

export interface Despiece {
  posiciones: PosicionDespiece[];
  medicion: FilaMedicion[];
  /** kg por diámetro, de menor a mayor, y el total. */
  acero: { porDiametro: { diametro: number; kg: number }[]; total: number };
  avisos: string[];
}

/** Lo que el despiece del muro necesita de su geometría (el alzado desarrollado, `alzadoMuro`). */
export interface GeometriaDespieceMuro {
  muro: string;
  espesor: number;
  /** El largo de su eje, m. */
  largo: number;
  /** De su base a su cabeza, m. */
  alto: number;
  /** La cota de su base, m: los refuerzos van en cotas. Por defecto, 0. */
  zBase?: number;
  /** Las plantas que atraviesa, con su cota sobre la base (la primera, 0; la última, `alto`). */
  plantas: { id: string; z: number }[];
  /** Sus huecos, en el orden del modelo (el dintel del i-ésimo es `<muro>:H<i+1>`). */
  huecos: { desde: number; hasta: number; z0: number; z1: number }[];
  /** Sus quiebros: la estación y el giro (rad, + a la izquierda). */
  quiebros: { s: number; giro: number }[];
  /** El muro cierra sobre sí mismo (un núcleo): sus horizontales dan la vuelta. */
  cerrado?: boolean;
  /** En cada extremo, lo que hay más allá de él hasta la cara de fuera del muro con el que se junta, m (null: libre). */
  extremos: { inicio: number | null; fin: number | null };
  /**
   * En los extremos que hacen esquina con el de otro muro: el giro al pasar de uno a otro en el sentido
   * de éste (rad, + a la izquierda) y si la pieza de la esquina se cuenta aquí (la lleva uno de los dos).
   */
  esquinas?: { inicio?: { giro: number; pieza: boolean; otro: string }; fin?: { giro: number; pieza: boolean; otro: string } };
  /** Cómo se llama cada cara, detrás de «cara» («interior», «de tierras»…; `carasMuro.ts`). Por defecto, izquierda y derecha. */
  caras?: { izquierda: string; derecha: string };
  /** La zapata corrida bajo él, para las esperas: su canto y su recubrimiento, m. Sin ella, no hay esperas. */
  zapata?: { h: number; recubrimiento: number } | null;
}

export interface DatosDespieceMuro {
  /** Hasta la horizontal, mm (el de la obra). */
  recubrimiento: number;
  /** D3: la suma de los de las dos caras, mm, si la de tierras lleva otro. */
  recubrimientoCaras?: number;
  /** El anclaje básico por diámetro, m: [en buena adherencia (las verticales), en la de la cara superior (las horizontales)]. */
  anclajes: Readonly<Record<number, readonly [number, number]>>;
}

export const alModulo = (x: number) => Math.ceil(x / MODULO_BARRA - 1e-9) * MODULO_BARRA;
const cm = (x: number) => Math.round(x * 100) / 100;
export const patillaMinima = (diametro: number) => alModulo((PATILLA_MINIMA * diametro) / 1000);
const R = Math.PI / 2;
const f2 = (x: number) => x.toFixed(2).replace(".", ",");

/** Las barras repartidas a su separación entre a y b (con las dos puntas): sus posiciones. */
export function repartir(a: number, b: number, separacion: number): number[] {
  if (!(b - a > 1e-9)) return b - a > -1e-9 ? [(a + b) / 2] : [];
  const n = Math.ceil((b - a) / separacion - 1e-9) + 1;
  return Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
}

/**
 * D1: los bordes del muro que piden cercos (`bordesPantalla`) con la cota sobre la base de cada cerco, a
 * `separacion` mm: los del despiece, y los que dibuja el croquis. Los que caen en un hueco no van.
 */
export function cercosDeBorde(g: Pick<GeometriaDespieceMuro, "largo" | "alto" | "huecos"> & { quiebros: readonly { s: number }[] }, separacion: number): { bordes: (BordePantalla & { filas: number[] })[]; sinCubrir: number[] } {
  const cortes = [0, ...g.quiebros.map((q) => q.s), g.largo].sort((x, y) => x - y);
  const { bordes, sinCubrir } = bordesPantalla(cortes.slice(1).map((s, i) => [cortes[i]!, s] as const), g.huecos, g.alto);
  return { bordes: bordes.map((x) => ({ ...x, filas: separacion > 0 ? repartir(0, x.alto, separacion / 1000).filter((z) => !x.cortes.some(([z0, z1]) => z > z0 + 1e-9 && z < z1 - 1e-9)) : [] })), sinCubrir };
}

/** Si un punto del muro (la estación s y la z sobre su base, m) cae en un hueco. */
export const enHueco = (huecos: readonly { desde: number; hasta: number; z0: number; z1: number }[], s: number, z: number): boolean => huecos.some((h) => s > h.desde && s < h.hasta && z > h.z0 && z < h.z1);

/** Dónde se dibujan las horquillas de un muro: una cuadrícula a `paso` m, sin las que caen en un hueco (el dato es cuántas por m²). */
export function posicionesHorquillas(g: Pick<GeometriaDespieceMuro, "largo" | "alto" | "huecos">, paso: number): [number, number][] {
  const r: [number, number][] = [];
  for (let z = paso / 2; z < g.alto; z += paso) for (let s = paso / 2; s < g.largo; s += paso) if (!enHueco(g.huecos, s, z)) r.push([s, z]);
  return r;
}

/** Una forma recta con una patilla en cada punta que la lleva (la misma vuelta, hacia el mismo lado). */
export function conPatillas(recto: number, p0: number, p1: number): FormaBarra {
  const tramos: number[] = [];
  const giros: number[] = [];
  if (p0 > 0) tramos.push(p0), giros.push(-R);
  tramos.push(recto);
  if (p1 > 0) giros.push(-R), tramos.push(p1);
  return { tramos, giros };
}

/**
 * Si la patilla del pie de una espera cruza por debajo del muro hacia el lado de la otra cara, que es donde
 * su tracción se equilibra con la biela de la zapata. Si no cabe antes del borde (el vuelo de ese lado, muy
 * corto), va hacia el suyo. Todo en m: el recubrimiento, el del muro y el de la zapata.
 */
export const cruzaEspera = (patilla: number, espesor: number, vueloOtro: number, recubrimiento: { muro: number; zapata: number }): boolean => patilla <= espesor - recubrimiento.muro + vueloOtro - recubrimiento.zapata + 1e-9;

const largoForma = (f: FormaBarra) => cm(f.tramos.reduce((t, x) => t + x, 0));
const firma = (f: FormaBarra) => `${f.tramos.map((x) => x.toFixed(3)).join(",")}|${f.giros.map((x) => x.toFixed(4)).join(",")}`;

/**
 * Una barra y la misma recorrida al revés, o vista por el otro lado, son la misma posición: de las
 * cuatro, la de la firma menor (con el primer giro hacia la izquierda: las patillas, hacia arriba).
 */
function canonica(f: FormaBarra): FormaBarra {
  const espejo = (x: FormaBarra): FormaBarra => {
    const g = x.giros.find((y) => Math.abs(y) > 1e-9);
    return g !== undefined && g < 0 ? { tramos: x.tramos, giros: x.giros.map((y) => -y) } : x;
  };
  const [a, b] = [espejo(f), espejo({ tramos: [...f.tramos].reverse(), giros: [...f.giros].reverse().map((y) => -y) })];
  return firma(b) < firma(a) ? b : a;
}

/** Junta las posiciones iguales (mismo papel, qué, diámetro y forma) sumando cuántas, y les pone la marca. */
export class Posiciones {
  private lista: Omit<PosicionDespiece, "marca">[] = [];
  private indice = new Map<string, number>();
  /** Da el número de su posición (0 si no hay ninguna barra). */
  poner(p: Omit<PosicionDespiece, "marca" | "largo">): number {
    if (!(p.n > 0)) return 0;
    // Cada tramo, al centímetro: el largo de la barra es lo que suman los que se rotulan
    const f = canonica({ tramos: p.forma.tramos.map((x) => cm(Math.max(0, x))), giros: p.forma.giros });
    const k = `${p.papel}|${p.que}|${p.diametro}|${p.origen}|${firma(f)}`;
    const i = this.indice.get(k);
    if (i !== undefined) {
      const x = this.lista[i]!;
      x.n += p.n;
      if (p.sitios) x.sitios = [...(x.sitios ?? []), ...p.sitios];
      return i + 1;
    }
    this.indice.set(k, this.lista.length);
    return this.lista.push({ ...p, forma: f, largo: largoForma(f) });
  }
  fin(avisos: string[]): Despiece {
    const posiciones = this.lista.map((p, i) => ({ ...p, marca: i + 1 }));
    const medicion: FilaMedicion[] = posiciones.map((p) => ({ marca: String(p.marca), que: p.que, n: p.n, diametro: p.diametro, largo: p.largo, total: cm(p.n * p.largo), kg: p.n * p.largo * pesoBarra(p.diametro) }));
    const por = new Map<number, number>();
    for (const f of medicion) por.set(f.diametro, (por.get(f.diametro) ?? 0) + f.kg);
    const porDiametro = [...por].sort((a, b) => a[0] - b[0]).map(([diametro, kg]) => ({ diametro, kg }));
    return { posiciones, medicion, acero: { porDiametro, total: porDiametro.reduce((t, x) => t + x.kg, 0) }, avisos: [...new Set(avisos)] };
  }
}

/**
 * Una barra a lo largo del muro entre las estaciones a y b, por una cara a e del eje (+ a la izquierda):
 * su forma, doblada en los quiebros que hay entre a y b (en un muro cerrado, b puede pasar de L).
 */
function formaALoLargo(a: number, b: number, e: number, quiebros: readonly { s: number; giro: number }[], L: number, cerrado: boolean): FormaBarra {
  const qs: { s: number; giro: number }[] = [];
  for (const vuelta of cerrado ? [-L, 0, L] : [0]) for (const q of quiebros) if (q.s + vuelta > a + 1e-9 && q.s + vuelta < b - 1e-9) qs.push({ s: q.s + vuelta, giro: q.giro });
  qs.sort((x, y) => x.s - y.s);
  const cortes = [a, ...qs.map((q) => q.s), b];
  const tramos = cortes.slice(1).map((x, i) => x - cortes[i]!);
  // En cada quiebro, la barra de la cara de dentro (e del lado del giro) se acorta e·tan(φ/2) a cada lado
  qs.forEach((q, i) => {
    const d = -e * Math.tan(q.giro / 2);
    tramos[i]! += d;
    tramos[i + 1]! += d;
  });
  return { tramos, giros: qs.map((q) => q.giro) };
}

const suma = (xs: readonly number[]) => xs.reduce((t, x) => t + x, 0);

/** Desde este giro, un quiebro del muro es una esquina: sus horizontales no se doblan, se resuelve con piezas. */
export const GIRO_ESQUINA = Math.PI / 6;

/** Una punta de un lado del muro: dónde acaba la barra por esta cara, su patilla y, si es una esquina, cuál. */
interface PuntaLado {
  hasta: number;
  patilla: number;
  /** La esquina que esta barra tiene por fuera: ahí se solapa con su pieza. */
  esquina?: number;
}

export interface EsquinaMuro {
  /** Su estación (en un muro cerrado, la que lo cierra es 0). */
  s: number;
  giro: number;
  /** En un extremo, con el de otro muro: cuál, y si la pieza se cuenta en éste. */
  otro?: string;
  pieza: boolean;
}

/** Las esquinas de un muro, en su orden: los quiebros de `GIRO_ESQUINA` o más y los extremos que se juntan con el de otro muro. */
export function esquinasMuro(g: Pick<GeometriaDespieceMuro, "largo" | "quiebros" | "cerrado" | "esquinas">): EsquinaMuro[] {
  const es = (giro: number) => Math.abs(giro) >= GIRO_ESQUINA - 1e-6;
  const r: EsquinaMuro[] = g.quiebros.filter((q) => es(q.giro)).map((q) => ({ s: g.cerrado && q.s > g.largo - 1e-9 ? q.s - g.largo : q.s, giro: q.giro, pieza: true }));
  if (!g.cerrado) {
    const [i, f] = [g.esquinas?.inicio, g.esquinas?.fin];
    if (i && es(i.giro)) r.push({ s: 0, giro: i.giro, pieza: i.pieza, otro: i.otro });
    if (f && es(f.giro)) r.push({ s: g.largo, giro: f.giro, pieza: f.pieza, otro: f.otro });
  }
  return r.sort((a, b) => a.s - b.s);
}

/**
 * Parte en piezas de no más de 12 m una barra a lo largo de [a, b] con patillas p0 y p1, que se solapan
 * `solape` (en un muro cerrado, `cerrada`: una vuelta entera, con un solape más para cerrarla). Las
 * piezas, iguales a lo largo del eje.
 */
export function piezas(a: number, b: number, p0: number, p1: number, solape: number, largo: (x: number, y: number) => number, cerrada = false): { a: number; b: number; p0: number; p1: number }[] {
  for (let k = 1; k < 200; k++) {
    if (cerrada && k === 1) continue;
    const paso = cerrada ? (b - a + k * solape) / k : (b - a + (k - 1) * solape) / k;
    const r = Array.from({ length: k }, (_, i) => {
      const x = a + i * (paso - solape);
      return { a: x, b: x + paso, p0: !cerrada && i === 0 ? p0 : 0, p1: !cerrada && i === k - 1 ? p1 : 0 };
    });
    if (r.every((x) => largo(x.a, x.b) + x.p0 + x.p1 <= BARRA_MAXIMA + 1e-9) || paso <= solape + 0.5) return r;
  }
  return [{ a, b, p0, p1 }];
}

/** El despiece de un muro con su armado (el del proyecto o el que se está escribiendo). */
export function despieceMuro(g: GeometriaDespieceMuro, a: Partial<ArmadoMuro> | undefined, datos: DatosDespieceMuro): Despiece {
  const P = new Posiciones();
  const avisos: string[] = [];
  const rec = datos.recubrimiento / 1000;
  const { largo: L, alto: H, espesor: t } = g;
  if (!(L > 0 && H > 0) || !a) return P.fin(avisos);
  const lb = (o: number, k: 0 | 1) => datos.anclajes[o]?.[k] ?? ((k === 0 ? 40 : 60) * o) / 1000;
  const solape = (o: number, k: 0 | 1) => alModulo(ALFA_SOLAPE * lb(o, k));
  const valida = (b: BarrasMuro | undefined): b is BarrasMuro => !!b && b.diametro > 0 && b.separacion > 0;
  const nombre = (c: CaraMuro) => `cara ${g.caras?.[c] ?? c}`;
  // Los límites de una barra a lo largo: en un extremo libre, el recubrimiento; en una junta, la cara de fuera del otro muro
  const [s0, s1] = g.cerrado ? [0, L] : [g.extremos.inicio === null ? rec : -g.extremos.inicio + rec, g.extremos.fin === null ? L - rec : L + g.extremos.fin - rec];
  const plantas = g.plantas.length >= 2 ? g.plantas : [{ id: "base", z: 0 }, { id: "cabeza", z: H }];
  // Lo que un hueco quita a una barra vertical en s, o a una horizontal en z (con el recubrimiento)
  const huecosEnS = (s: number) => g.huecos.filter((h) => s > h.desde + 1e-9 && s < h.hasta - 1e-9);
  const huecosEnZ = (z: number) => g.huecos.filter((h) => z > h.z0 + 1e-9 && z < h.z1 - 1e-9);
  /** [desde, hasta] menos unos intervalos: los trozos que quedan, con si cada punta es de un corte. */
  const menos = (x0: number, x1: number, quita: readonly [number, number][]): { a: number; b: number; ca: boolean; cb: boolean }[] => {
    let r = [{ a: x0, b: x1, ca: false, cb: false }];
    for (const [q0, q1] of quita)
      r = r.flatMap((y) => {
        if (q1 <= y.a || q0 >= y.b) return [y];
        const o: typeof r = [];
        if (q0 > y.a) o.push({ a: y.a, b: q0, ca: y.ca, cb: true });
        if (q1 < y.b) o.push({ a: q1, b: y.b, ca: true, cb: y.cb });
        return o;
      });
    return r.filter((y) => y.b - y.a > 0.05);
  };

  // ── Verticales y esperas ──
  for (const cara of ["izquierda", "derecha"] as const) {
    const b = a.vertical?.[cara];
    if (!valida(b)) continue;
    const o = b.diametro;
    const sp = solape(o, 0);
    const pm = patillaMinima(o);
    const ss = g.cerrado ? Array.from({ length: Math.max(1, Math.ceil(L / (b.separacion / 1000) - 1e-9)) }, (_, i) => (L * i) / Math.max(1, Math.ceil(L / (b.separacion / 1000) - 1e-9))) : repartir(rec, L - rec, b.separacion / 1000);
    // Las esperas, en la zapata: de su parrilla al solape por encima de la base
    if (g.zapata) {
      const recto = g.zapata.h - g.zapata.recubrimiento;
      const lbo = lb(o, 0);
      const pata = lbo > recto ? Math.max(alModulo(ANCLAJE_CON_PATILLA * lbo - recto), pm) : pm;
      const van = ss.filter((s) => !huecosEnS(s).some((h) => h.z0 <= 0.01));
      P.poner({ papel: "espera", que: `espera, ${nombre(cara)}`, n: van.length, diametro: o, forma: conPatillas(recto + sp, pata, 0), origen: `vertical.${cara}`, sitios: van.map((s) => ({ cara, eje: "z", en: s, desde: -recto, hasta: sp, patillas: [pata, 0] })) });
    } else if (cara === "izquierda") avisos.push("Sin la zapata corrida (o sin su canto), las esperas del muro no se despiezan.");
    for (let k = 0; k + 1 < plantas.length; k++) {
      const [zA, zB] = [plantas[k]!.z, plantas[k + 1]!.z];
      const ultima = k + 2 === plantas.length;
      const zFin = ultima ? H - rec : zB + sp;
      const que = `vertical, ${nombre(cara)}, ${plantas[k]!.id} → ${plantas[k + 1]!.id}`;
      for (const s of ss) {
        const quita = huecosEnS(s).map((h) => [h.z0 - rec, h.z1 + rec] as [number, number]);
        for (const y of menos(zA, zFin, quita)) {
          const p0 = y.ca ? pm : 0;
          const p1 = y.cb || (ultima && y.b >= zFin - 1e-9) ? pm : 0;
          P.poner({ papel: "vertical", que, n: 1, diametro: o, forma: conPatillas(y.b - y.a, p0, p1), origen: `vertical.${cara}`, sitios: [{ cara, eje: "z", en: s, desde: y.a, hasta: y.b, patillas: [p0, p1] }] });
        }
      }
    }
  }

  // ── Horizontales y piezas de esquina ──
  // El muro, en lados: de esquina a esquina (en un muro cerrado, el último da la vuelta hasta la primera)
  const esquinas = esquinasMuro(g);
  const agudas = new Set(esquinas.map((q) => q.s));
  const suaves = g.quiebros.filter((q) => Math.abs(q.giro) < GIRO_ESQUINA - 1e-6);
  const cortes = g.cerrado ? esquinas.map((q) => q.s) : [...new Set([0, ...agudas, L])].sort((x, y) => x - y);
  const lados: [number, number][] = g.cerrado ? cortes.map((x, i) => [x, i + 1 < cortes.length ? cortes[i + 1]! : cortes[0]! + L]) : cortes.slice(1).map((x, i) => [cortes[i]!, x]);
  const esquinaEn = (s: number) => esquinas.findIndex((q) => Math.abs(q.s - s) < 1e-9 || (!!g.cerrado && Math.abs(q.s + L - s) < 1e-9));
  /** Hasta dónde llega una barra por esta cara en una esquina, m más allá (+) o más acá (−) de su estación, y su patilla. */
  const enEsquina = (q: EsquinaMuro, e: number, o: number): { mas: number; patilla: number; fuera: boolean } => {
    const [E, f] = [Math.abs(e), Math.abs(q.giro)];
    if (e * q.giro < 0) return { mas: E * Math.tan(f / 2), patilla: 0, fuera: true };
    // Por dentro: hasta la cara de fuera del otro lado, y ahí la patilla que le falta para anclarse
    const recto = (E + t / 2) / Math.sin(f);
    return { mas: E / Math.tan(f / 2), patilla: Math.max(alModulo(ANCLAJE_CON_PATILLA * lb(o, 1) - recto), patillaMinima(o)), fuera: false };
  };
  const cortos = new Set<number>();
  for (const cara of ["izquierda", "derecha"] as const) {
    const b = a.horizontal?.[cara];
    if (!valida(b)) continue;
    const o = b.diametro;
    const e = (cara === "izquierda" ? 1 : -1) * (t / 2 - rec - o / 2000);
    const sp = solape(o, 1);
    const pm = patillaMinima(o);
    const que = `horizontal, ${nombre(cara)}`;
    const barra = (x0: number, x1: number, p0: number, p1: number, z: number) => {
      const f = formaALoLargo(x0, x1, e, suaves, L, !!g.cerrado);
      if (p0 > 0) f.tramos.unshift(p0), f.giros.unshift(-R);
      if (p1 > 0) f.tramos.push(p1), f.giros.push(-R);
      P.poner({ papel: "horizontal", que, n: 1, diametro: o, forma: f, origen: `horizontal.${cara}`, sitios: [{ cara, eje: "s", en: z, desde: x0, hasta: x1, patillas: [p0, p1] }] });
    };
    const mide = (x0: number, x1: number) => suma(formaALoLargo(x0, x1, e, suaves, L, !!g.cerrado).tramos);
    const punta = (s: number, sentido: 1 | -1): PuntaLado => {
      const k = esquinaEn(s);
      if (k < 0) return { hasta: sentido > 0 ? s1 : s0, patilla: pm };
      const q = esquinas[k]!;
      const x = enEsquina(q, e, o);
      // En una esquina con otro muro, hasta su cara de fuera (su espesor puede ser otro)
      const hasta = q.otro !== undefined ? (sentido > 0 ? s1 : s0) : s + sentido * x.mas;
      return { hasta, patilla: x.patilla, ...(x.fuera ? { esquina: k } : {}) };
    };
    for (const z of repartir(rec, H - rec, b.separacion / 1000)) {
      const quita = huecosEnZ(z).map((h) => [h.desde - rec, h.hasta + rec] as [number, number]);
      const vueltas = g.cerrado ? [...quita, ...quita.map((q) => [q[0] + L, q[1] + L] as [number, number]), ...quita.map((q) => [q[0] - L, q[1] - L] as [number, number])] : quita;
      if (!lados.length) {
        // Un muro cerrado sin esquinas (una curva): la vuelta entera; con huecos, de uno al siguiente
        const base = quita.length ? Math.min(...quita.map((q) => q[1])) : 0;
        const trozos = quita.length ? menos(base, base + L, vueltas).map((y) => ({ ...y, cerrada: false })) : [{ a: 0, b: L, cerrada: true }];
        for (const y of trozos) for (const p of piezas(y.a, y.b, y.cerrada ? 0 : pm, y.cerrada ? 0 : pm, sp, mide, y.cerrada)) barra(p.a, p.b, p.p0, p.p1, z);
        continue;
      }
      // Lo que cada pieza de esquina de esta fila tiene a cada lado: [antes de ella, después]
      const brazos = new Map<number, { antes?: { largo: number; patilla: number }; despues?: { largo: number; patilla: number } }>();
      const rectas: { a: number; b: number; p0: number; p1: number; e0: number | undefined; e1: number | undefined; cubierta: boolean }[] = [];
      for (const [A, B] of lados) {
        const [u, v] = [punta(A, -1), punta(B, 1)];
        const trozos = menos(u.hasta, v.hasta, vueltas);
        for (const y of trozos) {
          const largo = y.b - y.a;
          const [e0, e1] = [y.ca ? undefined : u.esquina, y.cb ? undefined : v.esquina];
          const [p0, p1] = [y.ca ? pm : u.patilla, y.cb ? pm : v.patilla];
          // Un trozo más corto que un solape, contra una sola pieza: lo cubre ella, con la patilla de su punta
          const cubierto = largo <= sp + 1e-9 && (e0 === undefined) !== (e1 === undefined);
          if (e0 !== undefined) brazos.set(e0, { ...brazos.get(e0), despues: { largo: Math.min(sp, largo), patilla: cubierto ? p1 : 0 } });
          if (e1 !== undefined) brazos.set(e1, { ...brazos.get(e1), antes: { largo: Math.min(sp, largo), patilla: cubierto ? p0 : 0 } });
          if (largo < sp - 1e-9 && e0 !== undefined && e1 !== undefined) cortos.add(A);
          rectas.push({ a: y.a, b: y.b, p0, p1, e0, e1, cubierta: cubierto });
        }
      }
      // Las piezas: en L, con los dos brazos; en la esquina con otro muro, el suyo mide un solape
      const puestas = new Set<number>();
      esquinas.forEach((q, k) => {
        const w = brazos.get(k);
        if (!w) return;
        if (q.otro !== undefined) q.s < 1e-9 ? (w.antes ??= { largo: sp, patilla: 0 }) : (w.despues ??= { largo: sp, patilla: 0 });
        // Sin uno de los dos (un hueco en la esquina), no hay pieza: la barra acaba con su patilla
        if (!w.antes || !w.despues) return;
        puestas.add(k);
        if (!q.pieza) return;
        const giro = q.giro;
        const f: FormaBarra = { tramos: [w.antes.largo, w.despues.largo], giros: [giro] };
        const hacia = -Math.sign(e) * R;
        if (w.antes.patilla > 0) f.tramos.unshift(w.antes.patilla), f.giros.unshift(hacia);
        if (w.despues.patilla > 0) f.tramos.push(w.despues.patilla), f.giros.push(hacia);
        const mas = enEsquina(q, e, o).mas;
        P.poner({ papel: "esquina", que: `esquina, ${nombre(cara)}`, n: 1, diametro: o, forma: f, origen: `horizontal.${cara}`, sitios: [{ cara, eje: "s", en: z, desde: q.s + mas - w.antes.largo, hasta: q.s - mas + w.despues.largo, patillas: [w.antes.patilla, w.despues.patilla] }] });
      });
      for (const y of rectas) {
        if (y.cubierta && puestas.has((y.e0 ?? y.e1)!)) continue;
        const p0 = y.e0 !== undefined && !puestas.has(y.e0) ? pm : y.p0;
        const p1 = y.e1 !== undefined && !puestas.has(y.e1) ? pm : y.p1;
        for (const p of piezas(y.a, y.b, p0, p1, sp, mide)) barra(p.a, p.b, p.p0, p.p1, z);
      }
    }
  }
  if (cortos.size) avisos.push(`${cortos.size === 1 ? "Hay un tramo del muro" : `Hay ${cortos.size} tramos del muro`} de menos largo que un solape: las piezas de sus dos esquinas no se solapan enteras. Dóblelas de una pieza en obra.`);

  // ── Refuerzos ──
  (a.refuerzos ?? []).forEach((dado, i) => {
    // Sus z son cotas; aquí todo va desde la base del muro
    const r = { ...dado, z: [dado.z[0] - (g.zBase ?? 0), dado.z[1] - (g.zBase ?? 0)] as [number, number] };
    if (!valida(r.barras)) return;
    const o = r.barras.diametro;
    const pm = patillaMinima(o);
    const que = `refuerzo ${i + 1}, ${r.direccion}, ${nombre(r.cara)}`;
    if (r.direccion === "vertical") {
      const l = lb(o, 0);
      let base = false;
      const [z0, z1] = [Math.max(r.z[0] - l, 0), Math.min(r.z[1] + l, H - rec)];
      if (r.z[0] - l < 0) base = true;
      const van = repartir(Math.max(r.s[0], rec), Math.min(r.s[1], L - rec), r.barras.separacion / 1000);
      P.poner({ papel: "refuerzo", que, n: van.length, diametro: o, forma: conPatillas(z1 - z0, 0, z1 >= H - rec - 1e-9 ? pm : 0), origen: `refuerzos.${i}`, sitios: van.map((s) => ({ cara: r.cara, eje: "z", en: s, desde: z0, hasta: z1, patillas: [0, z1 >= H - rec - 1e-9 ? pm : 0] })) });
      if (base) avisos.push(`El refuerzo ${i + 1} llega a la base del muro: sus esperas en la zapata no se despiezan.`);
    } else {
      const l = lb(o, 1);
      const e = (r.cara === "izquierda" ? 1 : -1) * (t / 2 - rec - o / 2000);
      const van = repartir(Math.max(r.z[0], rec), Math.min(r.z[1], H - rec), r.barras.separacion / 1000);
      const [x0, x1] = g.cerrado ? [r.s[0] - l, r.s[1] + l] : [Math.max(r.s[0] - l, s0), Math.min(r.s[1] + l, s1)];
      // Por fuera de una esquina, dobla con ella; por dentro, se corta y se ancla en la cara de enfrente
      const vueltas = g.cerrado ? [-L, 0, L] : [0];
      const dentro = esquinas.filter((q) => q.otro === undefined && e * q.giro > 0).flatMap((q) => vueltas.map((v) => ({ q, s: q.s + v }))).filter((x) => x.s > x0 + 1e-9 && x.s < x1 - 1e-9).sort((x, y) => x.s - y.s);
      const dobla = g.quiebros.filter((q) => !(Math.abs(q.giro) >= GIRO_ESQUINA - 1e-6 && e * q.giro > 0));
      const limites = [x0, ...dentro.map((x) => x.s), x1];
      for (let k = 0; k + 1 < limites.length; k++) {
        // Lo que sólo es anclaje al otro lado de la esquina sobra: ya está anclada en ella
        if (dentro.length && Math.min(limites[k + 1]!, r.s[1]) - Math.max(limites[k]!, r.s[0]) <= 1e-6) continue;
        const [q0, q1] = [k > 0 ? enEsquina(dentro[k - 1]!.q, e, o) : null, k < dentro.length ? enEsquina(dentro[k]!.q, e, o) : null];
        const [y0, y1] = [limites[k]! - (q0?.mas ?? 0), limites[k + 1]! + (q1?.mas ?? 0)];
        const f = formaALoLargo(y0, y1, e, dobla, L, !!g.cerrado);
        const p0 = q0 ? q0.patilla : y0 <= s0 + 1e-9 && !g.cerrado ? pm : 0;
        const p1 = q1 ? q1.patilla : y1 >= s1 - 1e-9 && !g.cerrado ? pm : 0;
        if (p0 > 0) f.tramos.unshift(p0), f.giros.unshift(-R);
        if (p1 > 0) f.tramos.push(p1), f.giros.push(-R);
        P.poner({ papel: "refuerzo", que, n: van.length, diametro: o, forma: f, origen: `refuerzos.${i}`, sitios: van.map((z) => ({ cara: r.cara, eje: "s", en: z, desde: y0, hasta: y1, patillas: [p0, p1] })) });
      }
    }
    if (g.huecos.some((h) => Math.min(h.hasta, r.s[1]) > Math.max(h.desde, r.s[0]) && Math.min(h.z1, r.z[1]) > Math.max(h.z0, r.z[0]))) avisos.push(`El refuerzo ${i + 1} pisa un hueco: sus barras se despiezan como si no estuviera.`);
  });

  // ── Dinteles con armado propio ──
  g.huecos.forEach((h, i) => {
    const id = `${g.muro}:H${i + 1}`;
    const d = a.dinteles?.[id];
    if (!d) return;
    const zTecho = plantas.map((p) => p.z).find((z) => z > h.z1 + 1e-6);
    if (zTecho === undefined) return;
    const que = `dintel sobre el hueco ${i + 1}`;
    for (const [k, b] of [["inferior", d.inferior], ["superior", d.superior]] as const) {
      if (!(b && b.n > 0 && b.diametro > 0)) continue;
      const l = lb(b.diametro, 1);
      // Sin pasar de la esquina de su tramo: ahí, hasta la cara de fuera del otro
      const medio = (h.desde + h.hasta) / 2;
      const lado = lados.flatMap(([A, B]) => (g.cerrado ? [[A, B], [A - L, B - L]] : [[A, B]])).find(([A, B]) => medio > A! && medio < B!) ?? [0, L];
      const [t0, t1] = [esquinaEn(lado[0]!) >= 0 || (g.cerrado && lados.length) ? lado[0]! - t / 2 + rec : s0, esquinaEn(lado[1]!) >= 0 || (g.cerrado && lados.length) ? lado[1]! + t / 2 - rec : s1];
      const [x0, x1] = [Math.max(h.desde - l, t0), Math.min(h.hasta + l, t1)];
      P.poner({ papel: "dintel", que: `${que}, ${k}`, n: b.n, diametro: b.diametro, forma: conPatillas(x1 - x0, x0 <= t0 + 1e-9 ? patillaMinima(b.diametro) : 0, x1 >= t1 - 1e-9 ? patillaMinima(b.diametro) : 0), origen: `dinteles.${id}.${k}`, sitios: Array.from({ length: b.n }, () => ({ eje: "s", en: k === "inferior" ? h.z1 + rec : zTecho - rec, desde: x0, hasta: x1, patillas: [x0 <= t0 + 1e-9 ? patillaMinima(b.diametro) : 0, x1 >= t1 - 1e-9 ? patillaMinima(b.diametro) : 0] })) });
    }
    const c = d.cercos;
    if (c && c.diametro > 0 && c.separacion > 0) {
      const van = repartir(h.desde + 0.05, h.hasta - 0.05, c.separacion / 1000);
      const desarrollo = desarrolloCerco({ b: t * 1000, h: (zTecho - h.z1) * 1000 }, c, datos.recubrimiento);
      P.poner({ papel: "cercos", que: `${que}, cercos cada ${c.separacion} mm`, n: van.length, diametro: c.diametro, forma: { tramos: [desarrollo], giros: [] }, origen: `dinteles.${id}.cercos`, sitios: van.map((s) => ({ eje: "z", en: s, desde: h.z1 + rec, hasta: zTecho - rec })) });
    }
  });

  // ── Horquillas ──
  if (a.horquillas && a.horquillas.diametro > 0 && a.horquillas.porM2 > 0) {
    const area = L * H - g.huecos.reduce((x, h) => x + (h.hasta - h.desde) * (h.z1 - h.z0), 0);
    const n = Math.ceil(a.horquillas.porM2 * area - 1e-9);
    const gancho = patillaMinima(a.horquillas.diametro);
    P.poner({ papel: "horquillas", que: `horquillas, ${a.horquillas.porM2} por m²`, n, diametro: a.horquillas.diametro, forma: conPatillas(Math.max(t - (datos.recubrimientoCaras !== undefined ? datos.recubrimientoCaras / 1000 : 2 * rec), 0), gancho, gancho), origen: "horquillas" });
  }
  // ── D1: los cercos de borde de cada machón de la parte baja (NCSE-02, figura 4.21) ──
  const cb = a.cercosBorde;
  if (cb && cb.diametro > 0 && cb.separacion > 0) {
    const { bordes, sinCubrir } = cercosDeBorde(g, cb.separacion);
    if (sinCubrir.length) avisos.push(`${motivoHuecosBorde(sinCubrir)}.`);
    const grupos = new Map<number, { n: number; b: number; sitios: SitioBarra[] }>();
    for (const x of bordes) {
      const b = Math.max(x.hasta - x.desde, 2 * rec + 0.1);
      const y = grupos.get(cm(b));
      grupos.set(cm(b), { n: (y?.n ?? 0) + x.filas.length, b, sitios: [...(y?.sitios ?? []), ...x.filas.map((z): SitioBarra => ({ eje: "s", en: z, desde: x.desde, hasta: x.hasta }))] });
    }
    for (const { n, b, sitios } of grupos.values()) P.poner({ sitios, papel: "cercos", que: `cercos de borde de ${f2(b)} m, cada ${cb.separacion} mm`, n, diametro: cb.diametro, forma: { tramos: [desarrolloCerco({ b: t * 1000, h: b * 1000 }, cb, datos.recubrimiento)], giros: [] }, origen: "cercosBorde" });
  }
  return P.fin(avisos);
}

// ─── La zapata corrida ─────────────────────────────────────────────────────────────────────────

/** Lo que el despiece de la zapata corrida necesita de su geometría. */
export interface GeometriaDespieceCorrida {
  /** El espesor del muro, m. */
  espesor: number;
  /** Cada tramo del eje, con su largo y sus vuelos (los de la comprobación), m. */
  tramos: { largo: number; vi: number; vd: number }[];
  /** El giro de cada quiebro entre dos tramos (rad, + a la izquierda); en un muro cerrado, también el que lo cierra. */
  giros: number[];
  cerrado?: boolean;
  /** En cada extremo, lo que la zapata sigue más allá del eje (la junta con otro muro: hasta el borde de fuera de su zapata), m; null, libre. */
  extremos: { inicio: number | null; fin: number | null };
  /** La zapata común: su rectángulo y su vuelo, m. */
  comun?: { Lu: number; Ln: number; vuelo: number } | null;
}

/** Lo que la ficha da de la zapata corrida para su despiece, sin sus vuelos (salen del armado que se escribe). */
export interface BaseDespieceCorrida {
  espesor: number;
  /** El largo de cada tramo del eje, m. */
  largos: number[];
  giros: number[];
  cerrado?: boolean;
  extremos: GeometriaDespieceCorrida["extremos"];
  /** La zapata común sin su vuelo: lo que miden los muros por fuera en cada dirección, m. */
  comun?: { du: number; dn: number };
}

/** La geometría del despiece de una zapata corrida con su armado: los vuelos de cada tramo (`vuelosDeTramo`) o la común. */
export function geometriaCorrida(b: BaseDespieceCorrida, z: Partial<ZapataCorrida> | undefined): GeometriaDespieceCorrida {
  const base = { espesor: b.espesor, giros: b.giros, ...(b.cerrado ? { cerrado: b.cerrado } : {}), extremos: b.extremos };
  if (z?.comun) {
    const v = z.comun.vuelo;
    return { ...base, tramos: [], comun: b.comun && v !== undefined ? { Lu: b.comun.du + 2 * v, Ln: b.comun.dn + 2 * v, vuelo: v } : null };
  }
  return {
    ...base,
    tramos: b.largos.map((largo, i) => {
      const v = vuelosDeTramo(z ?? {}, i);
      return { largo, vi: v.izquierda ?? 0, vd: v.derecha ?? 0 };
    }),
  };
}

export interface DatosDespieceCorrida {
  /** Hasta la parrilla, mm (el de las zapatas de la obra). */
  recubrimiento: number;
  /** El anclaje básico por diámetro, m (en buena adherencia: la parrilla inferior). */
  anclajes: Readonly<Record<number, number>>;
}

/**
 * Lo que una barra a lo largo sigue más allá del vértice de cada punta de un tramo, m: en un quiebro,
 * hasta la cara de fuera de la zapata del tramo de al lado; en una junta con otro muro, lo que dé ésta;
 * null en un extremo libre.
 */
export function sigueCorrida(g: GeometriaDespieceCorrida, i: number): [number | null, number | null] {
  const m = g.tramos.length;
  const cerrado = !!g.cerrado && m > 2;
  // A la izquierda (giro > 0) la cara de fuera es la derecha
  const otro = (j: number, giro: number | undefined) => {
    const x = g.tramos[(j + m) % m]!;
    return g.espesor / 2 + (giro === undefined || Math.abs(giro) < 1e-9 ? Math.max(x.vi, x.vd) : giro > 0 ? x.vd : x.vi);
  };
  return [i > 0 || cerrado ? otro(i - 1, g.giros[(i - 1 + m) % m]) : g.extremos.inicio, i < m - 1 || cerrado ? otro(i + 1, g.giros[i]) : g.extremos.fin];
}

/** El despiece de una zapata corrida con su armado. */
export function despieceCorrida(g: GeometriaDespieceCorrida, z: Partial<ZapataCorrida> | undefined, datos: DatosDespieceCorrida): Despiece {
  const P = new Posiciones();
  const avisos: string[] = [];
  const rec = datos.recubrimiento / 1000;
  const t = g.espesor;
  const h = z?.h;
  if (!z || !(h !== undefined && h > 0)) return P.fin(avisos);
  const lb = (o: number) => datos.anclajes[o] ?? (40 * o) / 1000;
  const valida = (b: BarrasZapata | undefined): b is BarrasZapata => !!b && b.diametro > 0 && b.separacion > 0;
  /** La patilla de una punta de la transversal: recta si su anclaje cabe desde la cara del muro. */
  const patilla = (o: number, vuelo: number) => {
    const cabe = vuelo + 0.35 * t - rec;
    const l = lb(o);
    if (l <= cabe) return 0;
    const p = Math.max(alModulo(ANCLAJE_CON_PATILLA * l - cabe), patillaMinima(o));
    if (p > h - 2 * rec + 1e-9) avisos.push(`La patilla de la transversal (Ø${o}: ${f2(p)} m) no cabe en el canto de ${f2(h)} m.`);
    return p;
  };
  const tr = z.inferior?.transversal;
  const lg = z.inferior?.longitudinal;

  if (g.comun) {
    const { Lu, Ln, vuelo } = g.comun;
    for (const [k, b, luz, a_] of [["transversal", tr, Ln, Lu], ["longitudinal", lg, Lu, Ln]] as const) {
      if (!valida(b)) continue;
      const p = patilla(b.diametro, vuelo);
      const n = repartir(rec, a_ - rec, b.separacion / 1000).length;
      P.poner({ papel: k, que: `inferior ${k === "transversal" ? "a través" : "a lo largo"} (${f2(luz)} m)`, n, diametro: b.diametro, forma: conPatillas(luz - 2 * rec, p, p), origen: `inferior.${k}` });
    }
    const sup = z.superior;
    if (valida(sup)) {
      const pm = patillaMinima(sup.diametro);
      for (const [luz, a_] of [[Ln, Lu], [Lu, Ln]] as const) {
        const n = repartir(rec, a_ - rec, sup.separacion / 1000).length;
        P.poner({ papel: "superior", que: `superior (${f2(luz)} m)`, n, diametro: sup.diametro, forma: { tramos: [pm, luz - 2 * rec, pm], giros: [R, R] }, origen: "superior" });
      }
    }
    return P.fin(avisos);
  }

  const m = g.tramos.length;
  g.tramos.forEach((x, i) => {
    const B = t + x.vi + x.vd;
    const [antes, despues] = sigueCorrida(g, i);
    const [inicioLibre, finLibre] = [antes === null, despues === null];
    const [masInicio, masFin] = [antes ?? 0, despues ?? 0];
    const que = m > 1 ? `, tramo ${i + 1}` : "";
    if (valida(tr)) {
      const n = repartir(inicioLibre ? rec : 0, x.largo - (finLibre ? rec : 0), tr.separacion / 1000).length;
      P.poner({ papel: "transversal", que: `transversal${que} (B = ${f2(B)} m)`, n, diametro: tr.diametro, forma: conPatillas(B - 2 * rec, patilla(tr.diametro, x.vi), patilla(tr.diametro, x.vd)), origen: "inferior.transversal" });
    }
    if (valida(lg)) {
      const n = repartir(rec, B - rec, lg.separacion / 1000).length;
      const [a0, a1] = [inicioLibre ? rec : -(masInicio - rec), finLibre ? x.largo - rec : x.largo + masFin - rec];
      const sp = alModulo(ALFA_SOLAPE * lb(lg.diametro));
      for (const p of piezas(a0, a1, 0, 0, sp, (u, v) => v - u)) P.poner({ papel: "longitudinal", que: `longitudinal${que}`, n, diametro: lg.diametro, forma: { tramos: [p.b - p.a], giros: [] }, origen: "inferior.longitudinal" });
    }
    // ZT3: las de arriba, de punta a punta como las de abajo; su solape, con adherencia mala (CE A19 §8.4.2: η₁ = 0,7)
    const sup = z.superior;
    if (valida(sup)) {
      const n = repartir(rec, B - rec, sup.separacion / 1000).length;
      const [a0, a1] = [inicioLibre ? rec : -(masInicio - rec), finLibre ? x.largo - rec : x.largo + masFin - rec];
      const sp = alModulo((ALFA_SOLAPE * lb(sup.diametro)) / 0.7);
      for (const p of piezas(a0, a1, 0, 0, sp, (u, v) => v - u)) P.poner({ papel: "superior", que: `superior a lo largo${que}`, n, diametro: sup.diametro, forma: { tramos: [p.b - p.a], giros: [] }, origen: "superior" });
    }
  });
  if (valida(z.superior)) avisos.push("Las barras de arriba van sobre caballetes, que no se despiezan.");
  return P.fin(avisos);
}
