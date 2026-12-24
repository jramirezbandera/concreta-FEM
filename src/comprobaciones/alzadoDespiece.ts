/**
 * El alzado de un tramo de muro con sus barras numeradas (`docs/fem3d/muros.md` §17): qué posiciones del
 * despiece (`despieceMuros.ts`) se ven en él, cuántas barras de cada una son suyas y dónde va su número,
 * que siempre cae sobre una de ellas. Lo usan el banco de armado y las láminas.
 *
 * Puro: en metros del alzado del tramo (s, desde su principio; z, desde la base del muro).
 */
import type { ArmadoMuro, CaraMuro } from "./armadoMuros.ts";
import type { Despiece, PosicionDespiece, SitioBarra } from "./despieceMuros.ts";

/** Una barra en el alzado de un tramo: su sitio, con s desde el principio del tramo. */
export interface BarraAlzado extends SitioBarra {
  /** Se cuenta en este tramo (si no, sólo asoma: la pieza de la otra esquina). */
  propia: boolean;
}

export interface PosicionAlzado {
  p: PosicionDespiece;
  barras: BarraAlzado[];
  /** Las que se cuentan en este tramo; 0, se cuenta en el otro lado de la esquina. */
  n: number;
}

interface Muro {
  largo: number;
  cerrado?: boolean;
  /** De cada tramo, sus estaciones en el eje, m. */
  tramos: readonly (readonly [number, number])[];
}

const EPS = 1e-6;
/** Lo menos que entra en un tramo una barra de otro para dibujarse en él, m. */
const ASOMA = 0.3;

/** Donde se cuenta la pieza de una esquina: en el final del tramo que llega a ella (en el principio de un muro abierto, en el primero). */
function esquinaDe(x: SitioBarra, m: Muro): number {
  const medio = (x.desde + x.hasta) / 2;
  const bordes = [...m.tramos.map((t) => t[1]), ...(m.cerrado ? [0] : [m.tramos[0]![0]])];
  const s = bordes.reduce((y, q) => (Math.abs(q - medio) < Math.abs(y - medio) ? q : y), bordes[0]!);
  return s <= m.tramos[0]![0] + EPS && !m.cerrado ? s : s - 1e-3;
}

/** Las posiciones que se ven en el tramo i (desde 0). La pieza de una esquina se cuenta en el tramo que llega a ella. */
export function posicionesTramo(d: Despiece, m: Muro, i: number): PosicionAlzado[] {
  const [t0, t1] = m.tramos[i]!;
  const vueltas = m.cerrado ? [-m.largo, 0, m.largo] : [0];
  const r: PosicionAlzado[] = [];
  for (const p of d.posiciones) {
    const barras: BarraAlzado[] = [];
    // La barra de un refuerzo que cae justo en el final de su tramo es de ése, no la primera del siguiente
    const medio = p.papel === "refuerzo" && p.sitios?.length ? p.sitios.reduce((t, x) => t + (x.eje === "z" ? x.en : 0), 0) / p.sitios.length : null;
    for (const x of p.sitios ?? []) {
      // La estación por la que se cuenta: la suya; el medio de una horizontal; en una esquina, justo antes de ella
      const de = x.eje === "z" ? (medio === null ? x.en : x.en + Math.sign(medio - x.en) * 2 * EPS) : p.papel === "esquina" ? esquinaDe(x, m) : (x.desde + x.hasta) / 2;
      for (const v of vueltas) {
        const [a, b] = x.eje === "z" ? [x.en + v, x.en + v] : [x.desde + v, x.hasta + v];
        if (b < t0 - EPS || a > t1 + EPS) continue;
        const ultimo = !m.cerrado && i === m.tramos.length - 1;
        const dentro = (s: number) => s >= t0 - EPS && (s < t1 - EPS || (ultimo && s <= t1 + EPS));
        const propia = dentro(de + v);
        // De las que se cuentan en otro tramo sólo se ve lo que entra de verdad en éste (no la punta de la que se ancla en la esquina)
        if (!propia && (x.eje === "z" || Math.min(b, t1) - Math.max(a, t0) < ASOMA)) continue;
        barras.push({ ...x, propia, ...(x.eje === "z" ? { en: x.en + v - t0 } : { desde: Math.max(a, t0) - t0, hasta: Math.min(b, t1) - t0 }) });
      }
    }
    if (!barras.length) continue;
    r.push({ p, barras, n: barras.filter((x) => x.propia).length });
  }
  return r;
}

/** Si una posición abraza las dos caras: un dintel, sus cercos, los cercos de borde o las horquillas. */
export const deLasDos = (x: PosicionAlzado): boolean => x.barras.some((b) => b.cara === undefined);

/** Si una posición es de una cara (las que abrazan las dos se ven en las dos). */
export const deCara = (x: PosicionAlzado, cara: CaraMuro): boolean => x.barras.some((b) => b.cara === undefined || b.cara === cara);

export interface MarcaAlzado {
  marca: number;
  /** El centro de su número, [s, z]: sobre la barra que señala. */
  en: [number, number];
  barra: BarraAlzado;
}

/**
 * Dónde va el número de cada posición: sobre una de sus barras, sin pisar otro número ni un hueco, y mejor
 * lejos de los cruces con las barras que llevan otro. `radio`, el del círculo, en m. `ancho`, lo que ocupa
 * hacia cada lado si lleva texto detrás (en una de pie, hacia arriba y abajo).
 */
export function colocarMarcas(ps: readonly PosicionAlzado[], o: { radio: number; huecos: readonly { desde: number; hasta: number; z0: number; z1: number }[]; ocupado?: readonly (readonly [number, number, number, number])[] }): MarcaAlzado[] {
  const { radio: R } = o;
  const r: MarcaAlzado[] = [];
  // Primero las que tienen menos sitio donde elegir
  const sitio = (x: PosicionAlzado) => x.barras.reduce((t, b) => t + Math.max(0, b.hasta - b.desde - 2 * R), 0);
  const orden = [...ps].sort((a, b) => sitio(a) - sitio(b) || a.p.marca - b.p.marca);
  const cruza = (b: BarraAlzado, q: readonly [number, number]) => {
    const [a, t] = b.eje === "z" ? [q[0] - b.en, q[1]] : [q[1] - b.en, q[0]];
    return Math.abs(a) < R && t > b.desde - R && t < b.hasta + R;
  };
  for (const x of orden) {
    const n = x.barras.length;
    // Las del medio antes que las de las puntas; con muchas, una muestra
    const paso = Math.max(1, Math.floor(n / 24));
    const muestra = x.barras.map((_, i) => i).filter((i) => i % paso === 0).sort((a, b) => Math.abs(a - n / 2) - Math.abs(b - n / 2));
    let mejor: { m: MarcaAlzado; coste: number } | null = null;
    for (const i of muestra) {
      const b = x.barras[i]!;
      for (const f of [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9, 0.42, 0.58, 0.27, 0.73]) {
        const t = b.desde + f * (b.hasta - b.desde);
        const q: [number, number] = b.eje === "z" ? [b.en, t] : [t, b.en];
        const choca = r.filter((y) => Math.hypot(y.en[0] - q[0], y.en[1] - q[1]) < 2.3 * R).length;
        const hueco = o.huecos.some((h) => q[0] > h.desde - R && q[0] < h.hasta + R && q[1] > h.z0 - R && q[1] < h.z1 + R);
        const tapa = (o.ocupado ?? []).some(([a, c, z0, z1]) => q[0] > a - R && q[0] < c + R && q[1] > z0 - R && q[1] < z1 + R);
        const cruces = r.filter((y) => cruza(y.barra, q) || cruza(b, y.en)).length;
        // Una encima de otra en la misma recta parecen una sola barra
        const seguida = r.filter((y) => y.barra.eje === b.eje && Math.abs(y.barra.en - b.en) < R / 2 && y.barra.desde < b.hasta + R && y.barra.hasta > b.desde - R).length;
        const coste = 100 * choca + 30 * seguida + 40 * (hueco ? 1 : 0) + 40 * (tapa ? 1 : 0) + 8 * cruces + Math.abs(f - 0.5) + Math.abs(i / Math.max(1, n - 1) - 0.5);
        if (!mejor || coste < mejor.coste - 1e-9) mejor = { m: { marca: x.p.marca, en: q, barra: b }, coste };
      }
      if (mejor && mejor.coste < 1) break;
    }
    if (mejor) r.push(mejor.m);
  }
  return r.sort((a, b) => a.marca - b.marca);
}

/** Dónde va una posición en su tramo (de largo L), en palabras. */
export function dondeVa(x: PosicionAlzado, L: number): string {
  const suyas = x.barras.filter((y) => y.propia);
  if (!suyas.length) return "Contada en el tramo de al lado";
  const [a, c] = [Math.min(...suyas.map((y) => y.en)), Math.max(...suyas.map((y) => y.en))];
  const m = (v: number) => v.toFixed(2).replace(".", ",");
  if (suyas[0]!.eje === "z") return a < 0.35 && c > L - 0.35 ? "En todo el largo" : c - a < 1e-6 ? `A ${m(a)} m del principio` : `De ${m(a)} a ${m(c)} m`;
  return c - a < 1e-6 ? `A ${m(a)} m de altura` : `De ${m(a)} a ${m(c)} m de altura`;
}

/** Cada cuánto va una posición (mm), del armado del que sale; null, en las que se cuentan por barras. */
export function separacionDe(p: Pick<PosicionDespiece, "origen">, a: Partial<ArmadoMuro> | undefined): number | null {
  const [k, i, z] = p.origen.split(".");
  const b = k === "vertical" || k === "horizontal" ? a?.[k]?.[i as CaraMuro] : k === "refuerzos" ? a?.refuerzos?.[Number(i)]?.barras : k === "cercosBorde" ? a?.cercosBorde : k === "dinteles" && z === "cercos" ? a?.dinteles?.[i!]?.cercos : undefined;
  return b && b.separacion > 0 ? b.separacion : null;
}
