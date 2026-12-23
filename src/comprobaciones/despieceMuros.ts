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
 *    zapata si no cabe recta, y al menos 10 Ø. Una por vertical de la base (no bajo una puerta).
 *  - **Horizontales,** una fila a su separación de la base a la cabeza (menos el recubrimiento), de una
 *    punta a la otra: en un extremo libre, hasta el recubrimiento; en una junta con otro muro, hasta su
 *    cara de fuera menos el recubrimiento; en un hueco, hasta su borde menos el recubrimiento. Cada
 *    punta, con una patilla de 10 Ø hacia dentro. En los quiebros del muro, dobladas: la de la cara de
 *    dentro del quiebro, más corta (Δ = e·tan(φ/2) a cada lado, con e lo que va de su eje al de la
 *    barra). Con más de 12 m, se empalman con el solape de la horizontal (α6·lb con la adherencia de
 *    la cara superior), en piezas iguales.
 *  - **Refuerzos:** sus barras, a su separación en su rectángulo, cada una con su anclaje (lb) más allá
 *    de él, sin salir del muro (lo que llega a un borde se acaba como la horizontal o la vertical).
 *  - **Dinteles con armado propio:** sus barras de abajo y de arriba, del ancho del hueco más su anclaje
 *    en cada machón; sus cercos, a su separación desde 5 cm de cada borde.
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

export type PapelBarra = "espera" | "vertical" | "horizontal" | "refuerzo" | "dintel" | "cercos" | "horquillas" | "transversal" | "longitudinal" | "superior";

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
  poner(p: Omit<PosicionDespiece, "marca" | "largo">): void {
    if (!(p.n > 0)) return;
    const f = canonica({ tramos: p.forma.tramos.map((x) => Math.max(0, x)), giros: p.forma.giros });
    const k = `${p.papel}|${p.que}|${p.diametro}|${p.origen}|${firma(f)}`;
    const i = this.indice.get(k);
    if (i !== undefined) this.lista[i]!.n += p.n;
    else {
      this.indice.set(k, this.lista.length);
      this.lista.push({ ...p, forma: f, largo: largoForma(f) });
    }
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
  for (const vuelta of cerrado ? [0, L] : [0]) for (const q of quiebros) if (q.s + vuelta > a + 1e-9 && q.s + vuelta < b - 1e-9) qs.push({ s: q.s + vuelta, giro: q.giro });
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

/** El largo a lo largo de la cara de una barra entre a y b (con lo que cambia en los quiebros). */
const largoALoLargo = (a: number, b: number, e: number, g: GeometriaDespieceMuro) => formaALoLargo(a, b, e, g.quiebros, g.largo, !!g.cerrado).tramos.reduce((t, x) => t + x, 0);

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
  const nombre = (c: CaraMuro) => (c === "izquierda" ? "cara izquierda" : "cara derecha");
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
      const n = ss.filter((s) => !huecosEnS(s).some((h) => h.z0 <= 0.01)).length;
      P.poner({ papel: "espera", que: `espera, ${nombre(cara)}`, n, diametro: o, forma: conPatillas(recto + sp, pata, 0), origen: `vertical.${cara}` });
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
          P.poner({ papel: "vertical", que, n: 1, diametro: o, forma: conPatillas(y.b - y.a, p0, p1), origen: `vertical.${cara}` });
        }
      }
    }
  }

  // ── Horizontales ──
  for (const cara of ["izquierda", "derecha"] as const) {
    const b = a.horizontal?.[cara];
    if (!valida(b)) continue;
    const o = b.diametro;
    const e = (cara === "izquierda" ? 1 : -1) * (t / 2 - rec - o / 2000);
    const sp = solape(o, 1);
    const pm = patillaMinima(o);
    for (const z of repartir(rec, H - rec, b.separacion / 1000)) {
      const quita = huecosEnZ(z).map((h) => [h.desde - rec, h.hasta + rec] as [number, number]);
      // En un muro cerrado, la vuelta entera; con huecos, de uno al siguiente dando la vuelta (desde el final del primero)
      const base = quita.length ? Math.min(...quita.map((q) => q[1])) : 0;
      const trozos = !g.cerrado
        ? menos(s0, s1, quita).map((y) => ({ ...y, cerrada: false }))
        : !quita.length
          ? [{ a: 0, b: L, ca: false, cb: false, cerrada: true }]
          : menos(base, base + L, [...quita, ...quita.map((q) => [q[0] + L, q[1] + L] as [number, number]), ...quita.map((q) => [q[0] - L, q[1] - L] as [number, number])]).map((y) => ({ ...y, ca: true, cb: true, cerrada: false }));
      for (const y of trozos) {
        const ps = piezas(y.a, y.b, y.cerrada ? 0 : pm, y.cerrada ? 0 : pm, sp, (x0, x1) => largoALoLargo(x0, x1, e, g), y.cerrada);
        for (const p of ps) {
          const f = formaALoLargo(p.a, p.b, e, g.quiebros, L, !!g.cerrado);
          if (p.p0 > 0) f.tramos.unshift(p.p0), f.giros.unshift(-R);
          if (p.p1 > 0) f.tramos.push(p.p1), f.giros.push(-R);
          P.poner({ papel: "horizontal", que: `horizontal, ${nombre(cara)}`, n: 1, diametro: o, forma: f, origen: `horizontal.${cara}` });
        }
      }
    }
  }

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
      const n = repartir(Math.max(r.s[0], rec), Math.min(r.s[1], L - rec), r.barras.separacion / 1000).length;
      P.poner({ papel: "refuerzo", que, n, diametro: o, forma: conPatillas(z1 - z0, 0, z1 >= H - rec - 1e-9 ? pm : 0), origen: `refuerzos.${i}` });
      if (base) avisos.push(`El refuerzo ${i + 1} llega a la base del muro: sus esperas en la zapata no se despiezan.`);
    } else {
      const l = lb(o, 1);
      const e = (r.cara === "izquierda" ? 1 : -1) * (t / 2 - rec - o / 2000);
      const [x0, x1] = [Math.max(r.s[0] - l, s0), Math.min(r.s[1] + l, s1)];
      const f = formaALoLargo(x0, x1, e, g.quiebros, L, !!g.cerrado);
      if (x0 <= s0 + 1e-9 && !g.cerrado) f.tramos.unshift(pm), f.giros.unshift(-R);
      if (x1 >= s1 - 1e-9 && !g.cerrado) f.tramos.push(pm), f.giros.push(-R);
      const n = repartir(Math.max(r.z[0], rec), Math.min(r.z[1], H - rec), r.barras.separacion / 1000).length;
      P.poner({ papel: "refuerzo", que, n, diametro: o, forma: f, origen: `refuerzos.${i}` });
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
      const [x0, x1] = [Math.max(h.desde - l, s0), Math.min(h.hasta + l, s1)];
      P.poner({ papel: "dintel", que: `${que}, ${k}`, n: b.n, diametro: b.diametro, forma: conPatillas(x1 - x0, x0 <= s0 + 1e-9 ? patillaMinima(b.diametro) : 0, x1 >= s1 - 1e-9 ? patillaMinima(b.diametro) : 0), origen: `dinteles.${id}.${k}` });
    }
    const c = d.cercos;
    if (c && c.diametro > 0 && c.separacion > 0) {
      const n = repartir(h.desde + 0.05, h.hasta - 0.05, c.separacion / 1000).length;
      const desarrollo = desarrolloCerco({ b: t * 1000, h: (zTecho - h.z1) * 1000 }, c, datos.recubrimiento);
      P.poner({ papel: "cercos", que: `${que}, cercos cada ${c.separacion} mm`, n, diametro: c.diametro, forma: { tramos: [desarrollo], giros: [] }, origen: `dinteles.${id}.cercos` });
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
    const grupos = new Map<number, { n: number; b: number }>();
    for (const x of bordes) {
      const b = Math.max(x.hasta - x.desde, 2 * rec + 0.1);
      grupos.set(cm(b), { n: (grupos.get(cm(b))?.n ?? 0) + x.filas.length, b });
    }
    for (const { n, b } of grupos.values()) P.poner({ papel: "cercos", que: `cercos de borde de ${f2(b)} m, cada ${cb.separacion} mm`, n, diametro: cb.diametro, forma: { tramos: [desarrolloCerco({ b: t * 1000, h: b * 1000 }, cb, datos.recubrimiento)], giros: [] }, origen: "cercosBorde" });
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
  const cerrado = !!g.cerrado && m > 2;
  // Lo que la zapata sigue más allá del vértice de cada tramo, a cada punta: en un quiebro, el ancho de
  // fuera del tramo de al lado (lo que la longitudinal cruza); en una junta, lo que dé; libre, nada
  const otro = (i: number) => {
    const x = g.tramos[(i + m) % m]!;
    return t / 2 + Math.max(x.vi, x.vd);
  };
  g.tramos.forEach((x, i) => {
    const B = t + x.vi + x.vd;
    const inicioLibre = !cerrado && i === 0 && g.extremos.inicio === null;
    const finLibre = !cerrado && i === m - 1 && g.extremos.fin === null;
    const masInicio = i > 0 || cerrado ? otro(i - 1) : (g.extremos.inicio ?? 0);
    const masFin = i < m - 1 || cerrado ? otro(i + 1) : (g.extremos.fin ?? 0);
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
