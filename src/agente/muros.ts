/**
 * Fase MU2 (`docs/fem3d/muros.md` §4.2): la lectura de los resultados de un muro, para `fem consultar
 * muro <id>` y `fem consultar franja <muro>:T<i>:V<j>` (o `:H<j>`), y la pantalla Muros de la app.
 *
 * Todo número sale de las consultas (`Consultas.machones`, `dinteles`, `franjaMuro`, `armadoFranjaMuro`,
 * `perfilBaseMuro`) combinado con `Consultas.combinar`: nadie aplica factores a mano (VS3).
 */
import type { Consultas } from "../compilador/consultas.ts";
import { envolvente } from "../compilador/envolventes.ts";
import type { EsfuerzosCorte } from "../compilador/esfuerzosMuros.ts";
import type { PerfilBaseTramo } from "../compilador/franjasMuros.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import type { ConjuntoCombinaciones } from "./combinaciones.ts";

type Respuesta<T> = { valido: true; valor: T; diagnosticos: Diagnostico[] } | { valido: false; diagnosticos: Diagnostico[] };
const no = <T>(codigo: string, mensaje: string, ids?: string[]): Respuesta<T> => ({ valido: false, diagnosticos: [{ codigo, severidad: "error", mensaje, ...(ids ? { ids } : {}) }] });
const si = <T>(valor: T, diagnosticos: Diagnostico[] = []): Respuesta<T> => ({ valido: true, valor, diagnosticos });

/** Un valor con la combinación que lo da: [valor, nombre]. */
export type ValorComb = [number, string];

/** Longitud de la ventana de la base (MU-i), m. */
export const VENTANA_BASE = 1;
/** Paso de las ventanas de la base a lo largo del tramo, m. */
export const PASO_VENTANA = 0.25;

export interface EsfuerzosCorteMuro {
  /** N (> 0 tracción): máximo y mínimo; |Vy| y |Mz| (en el plano) y |My| y |Vz| (fuera), los mayores. kN y kN·m. */
  N: { max: ValorComb; min: ValorComb };
  Vy: ValorComb;
  Mz: ValorComb;
  My: ValorComb;
  Vz: ValorComb;
  valido?: false;
}

export interface MachonConsulta {
  id: string;
  /** El tramo del muro, desde 1 (el T de los ids). */
  tramo: number;
  planta: string;
  desde: number;
  hasta: number;
  z0: number;
  z1: number;
  base: EsfuerzosCorteMuro;
  cabeza: EsfuerzosCorteMuro;
}

export interface DintelConsulta {
  id: string;
  planta: string;
  desde: number;
  hasta: number;
  z0: number;
  z1: number;
  /** |Vz| y My (máximo y mínimo) en su plano, kN y kN·m, en sus extremos y en su centro. */
  inicio: { Vz: ValorComb; My: { max: ValorComb; min: ValorComb } };
  centro: { Vz: ValorComb; My: { max: ValorComb; min: ValorComb } };
  fin: { Vz: ValorComb; My: { max: ValorComb; min: ValorComb } };
}

/** Una ventana de la base con lo que el muro le da por metro en una combinación. */
export interface VentanaBase {
  desde: number;
  hasta: number;
  /** N (< 0, compresión), My y Vz por metro (kN/m, kN·m/m) en la combinación `comb`. */
  n: number;
  m: number;
  v: number;
  comb: string;
}

export interface BaseTramoConsulta {
  /** El tramo, desde 1. */
  tramo: number;
  largo: number;
  z: number;
  /** La ventana de 1 m con más compresión (MU-i) y la media del tramo en la misma combinación. */
  peor: VentanaBase | null;
  media: number;
  /** La de más tracción, si alguna tracciona. */
  traccion: VentanaBase | null;
  /** Todas las ventanas en la combinación de la peor (con `todos`). */
  ventanas?: VentanaBase[];
  valido?: false;
}

/** Lo que pide una franja de un muro: el mayor Wood–Armer de cada cara, el n mínimo y el mayor |v|, con dónde (l) y la combinación. */
export interface DemandaMuro {
  v: number;
  l: number;
  comb: string;
}

export interface FranjaMuroConsulta {
  id: string;
  /** El tramo, desde 1. */
  tramo: number;
  direccion: "vertical" | "horizontal";
  planta?: string;
  t: [number, number];
  izquierda: DemandaMuro | null;
  derecha: DemandaMuro | null;
  nMin: DemandaMuro | null;
  v: DemandaMuro | null;
}

export interface MuroConsulta {
  muro: string;
  combinaciones: string;
  espesor: number;
  tramos: { tramo: number; largo: number }[];
  machones: MachonConsulta[];
  dinteles: DintelConsulta[];
  base: BaseTramoConsulta[];
  franjas: FranjaMuroConsulta[];
}

function corte(q: Consultas, cj: ConjuntoCombinaciones, c: EsfuerzosCorte): EsfuerzosCorteMuro {
  const nombre = (i: number) => (i >= 0 ? cj.nombres[i]! : "");
  const e = envolvente(c.esfuerzos, 6, cj.factores, (p, n, f) => q.combinar(p, n, f));
  const abs = (k: number): ValorComb => (Math.abs(e.max[k]!) >= Math.abs(e.min[k]!) ? [Math.abs(e.max[k]!), nombre(e.combinacionMax[k]!)] : [Math.abs(e.min[k]!), nombre(e.combinacionMin[k]!)]);
  return {
    N: { max: [e.max[0]!, nombre(e.combinacionMax[0]!)], min: [e.min[0]!, nombre(e.combinacionMin[0]!)] },
    Vy: abs(1),
    Mz: abs(5),
    My: abs(4),
    Vz: abs(2),
    ...(c.valido ? {} : { valido: false as const }),
  };
}

function dintel(q: Consultas, cj: ConjuntoCombinaciones, c: EsfuerzosCorte): DintelConsulta["centro"] {
  const r = corte(q, cj, c);
  const nombre = (i: number) => (i >= 0 ? cj.nombres[i]! : "");
  const e = envolvente(c.esfuerzos, 6, cj.factores, (p, n, f) => q.combinar(p, n, f));
  return { Vz: r.Vz, My: { max: [e.max[4]!, nombre(e.combinacionMax[4]!)], min: [e.min[4]!, nombre(e.combinacionMin[4]!)] } };
}

/**
 * Las ventanas de VENTANA_BASE de la base de un tramo, cada PASO_VENTANA (y la última, en el extremo):
 * por caso, [N, My, Vz] por metro (la fuerza de cada nudo, repartida en su longitud tributaria).
 */
export function ventanasBase(p: PerfilBaseTramo, largo: number, s0: number, nc: number): { desde: number; hasta: number; porCaso: Float64Array }[] {
  const L = Math.min(VENTANA_BASE, largo);
  const inicios: number[] = [];
  for (let a = s0; a + L <= s0 + largo + 1e-9; a += PASO_VENTANA) inicios.push(a);
  if (!inicios.length || inicios.at(-1)! + L < s0 + largo - 1e-9) inicios.push(s0 + largo - L);
  // El intervalo de cada nudo: de la mitad hasta el de antes a la mitad hasta el de después
  const lo = p.intervalo.map((q) => q[0]);
  const hi = p.intervalo.map((q) => q[1]);
  return inicios.map((a) => {
    const b = a + L;
    const porCaso = new Float64Array(3 * nc);
    p.porMetro.forEach((v, j) => {
      const ov = Math.max(0, Math.min(b, hi[j]!) - Math.max(a, lo[j]!));
      if (!(ov > 0)) return;
      for (let k = 0; k < nc; k++) {
        porCaso[3 * k]! += (v[6 * k]! * ov) / L;
        porCaso[3 * k + 1]! += (v[6 * k + 4]! * ov) / L;
        porCaso[3 * k + 2]! += (v[6 * k + 2]! * ov) / L;
      }
    });
    return { desde: a, hasta: b, porCaso };
  });
}

/** La base de un tramo: la ventana con más compresión y la de más tracción en las combinaciones, y la media. */
function base(q: Consultas, cj: ConjuntoCombinaciones, p: PerfilBaseTramo, largo: number, s0: number, todos: boolean): BaseTramoConsulta {
  const nc = q.casos.length;
  if (!p.valido) return { tramo: p.tramo + 1, largo, z: p.z, peor: null, media: NaN, traccion: null, valido: false };
  const vs = ventanasBase(p, largo, s0, nc);
  let peor: { i: number; c: number; v: Float64Array } | null = null;
  let traccion: { i: number; c: number; v: Float64Array } | null = null;
  vs.forEach((w, i) =>
    cj.factores.forEach((f, c) => {
      const v = q.combinar(w.porCaso, 3, f);
      if (!peor || v[0]! < peor.v[0]!) peor = { i, c, v };
      if (v[0]! > 0 && (!traccion || v[0]! > traccion.v[0]!)) traccion = { i, c, v };
    }),
  );
  const ventana = (x: { i: number; c: number; v: Float64Array } | null): VentanaBase | null => (x ? { desde: vs[x.i]!.desde, hasta: vs[x.i]!.hasta, n: x.v[0]!, m: x.v[1]!, v: x.v[2]!, comb: cj.nombres[x.c]! } : null);
  const pp = peor as { i: number; c: number; v: Float64Array } | null;
  // La media del tramo en la combinación de la peor: la resultante entre la longitud
  let media = NaN;
  if (pp) {
    const total = new Float64Array(nc);
    p.porMetro.forEach((v, j) => {
      for (let k = 0; k < nc; k++) total[k]! += (v[6 * k]! * p.tributaria[j]!) / largo;
    });
    media = q.combinar(total, 1, cj.factores[pp.c]!)[0]!;
  }
  return {
    tramo: p.tramo + 1,
    largo,
    z: p.z,
    peor: ventana(pp),
    media,
    traccion: ventana(traccion),
    ...(todos && pp ? { ventanas: vs.map((w) => { const v = q.combinar(w.porCaso, 3, cj.factores[pp.c]!); return { desde: w.desde, hasta: w.hasta, n: v[0]!, m: v[1]!, v: v[2]!, comb: cj.nombres[pp.c]! }; }) } : {}),
  };
}

/** Las franjas de un muro con lo que pide cada una en las combinaciones del conjunto. */
export function franjasDeMuro(q: Consultas, cj: ConjuntoCombinaciones, muro: string): Respuesta<FranjaMuroConsulta[]> {
  const fs = q.franjasMuro(muro);
  if (!fs.valido) return fs;
  const diagnosticos: Diagnostico[] = [];
  const filas: FranjaMuroConsulta[] = [];
  for (const f of fs.valor) {
    const r = q.franjaMuro(f.id);
    const a = q.armadoFranjaMuro(f.id, cj.factores);
    if (!r.valido) return r;
    if (!a.valido) return a;
    diagnosticos.push(...r.diagnosticos);
    // A3-16: una franja sin estaciones no es una franja que no pide armado
    if (!r.valor.estaciones.length) diagnosticos.push({ codigo: "muro/franja-sin-estaciones", severidad: "aviso", mensaje: `La franja ${f.id} no tiene ninguna estación con valor (los cortes no encuentran la malla del muro): sus demandas no se conocen.`, ids: [muro] });
    let izquierda: DemandaMuro | null = null;
    let derecha: DemandaMuro | null = null;
    let nMin: DemandaMuro | null = null;
    let v: DemandaMuro | null = null;
    a.valor.forEach((e, i) => {
      const l = r.valor.estaciones[i]!.l;
      if (e.izquierda > (izquierda?.v ?? 0)) izquierda = { v: e.izquierda, l, comb: cj.nombres[e.combIzquierda]! };
      if (e.derecha > (derecha?.v ?? 0)) derecha = { v: e.derecha, l, comb: cj.nombres[e.combDerecha]! };
      if (e.combNMin >= 0 && e.nMin < (nMin?.v ?? Infinity)) nMin = { v: e.nMin, l, comb: cj.nombres[e.combNMin]! };
      if (e.v > (v?.v ?? 0)) v = { v: e.v, l, comb: cj.nombres[e.combV]! };
    });
    filas.push({ id: f.id, tramo: f.tramo + 1, direccion: f.direccion, ...(f.planta ? { planta: f.planta } : {}), t: [f.t0, f.t1], izquierda, derecha, nMin, v });
  }
  return si(filas, diagnosticos);
}

/** `fem consultar muro <id>`: machones, dinteles, la base por tramos y las franjas, en las combinaciones del conjunto. */
export function muro(q: Consultas, cj: ConjuntoCombinaciones, id: string | undefined, o: { todos?: boolean } = {}): Respuesta<MuroConsulta> {
  if (!id) return no("consulta/sin-id", "La consulta «muro» necesita el id del muro (fem consultar <proyecto> muro <id>).");
  const w = (q.fisico.muros ?? []).find((x) => x.id === id);
  if (!w) return no("consulta/no-existe", `El muro «${id}» no existe en el modelo.`, [id]);
  const ms = q.machones(id);
  const ds = q.dinteles(id);
  const pb = q.perfilBaseMuro(id);
  const fr = franjasDeMuro(q, cj, id);
  for (const r of [ms, ds, pb, fr]) if (!r.valido) return r as Respuesta<MuroConsulta>;
  if (!ms.valido || !ds.valido || !pb.valido || !fr.valido) throw new Error("inalcanzable");
  const tramos = w.puntos.slice(1).map((B, i) => ({ tramo: i + 1, largo: Math.hypot(B[0] - w.puntos[i]![0], B[1] - w.puntos[i]![1]) }));
  const s0 = tramos.map((_, i) => tramos.slice(0, i).reduce((a, t) => a + t.largo, 0));
  return si(
    {
      muro: id,
      combinaciones: cj.descripcion,
      espesor: w.espesor,
      tramos,
      machones: ms.valor.map((m) => ({ id: m.id, tramo: m.tramo + 1, planta: m.planta, desde: m.desde, hasta: m.hasta, z0: m.z0, z1: m.z1, base: corte(q, cj, m.base), cabeza: corte(q, cj, m.cabeza) })),
      dinteles: ds.valor.map((d) => ({ id: d.id, planta: d.planta, desde: d.desde, hasta: d.hasta, z0: d.z0, z1: d.z1, inicio: dintel(q, cj, d.inicio), centro: dintel(q, cj, d.centro), fin: dintel(q, cj, d.fin) })),
      base: pb.valor.map((p) => base(q, cj, p, tramos[p.tramo]!.largo, s0[p.tramo]!, !!o.todos)),
      franjas: fr.valor,
    },
    [
      ...ms.diagnosticos,
      ...ds.diagnosticos,
      ...pb.diagnosticos,
      ...pb.valor.filter((p) => !p.valido).map((p) => ({ codigo: "muro/base-sin-valor", severidad: "aviso" as const, mensaje: `La base del tramo ${p.tramo + 1} de ${id} no tiene valor (el corte no encuentra la malla del muro): su reacción por metro no se conoce.`, ids: [id] })),
      ...fr.diagnosticos,
    ],
  );
}

export interface EstacionMuroConsulta {
  /** Cota (vertical) o estación a lo largo del muro (horizontal), m. */
  l: number;
  tipo: string;
  lado?: -1 | 1;
  piezas?: string[];
  /** Ancho que es muro, m, si no es el de la franja (un hueco). */
  anchoEnMuro?: number;
  /** mx medio (kN·m/m; > 0 tracciona la cara izquierda, como el M22 o el M11 de los mapas): [máximo, comb] y [mínimo, comb]. */
  max: ValorComb;
  min: ValorComb;
  /** Wood–Armer de la armadura de la dirección de la franja, cara izquierda y derecha: [valor, combinación, su n]; null si esa cara no pide. */
  izquierda: [number, string, number] | null;
  derecha: [number, string, number] | null;
  /** n (kN/m, > 0 tracción): mínimo y máximo. */
  nMin: ValorComb;
  nMax: ValorComb;
  /** El mayor |v| (kN/m). */
  v: ValorComb;
  valido?: false;
}

/** `fem consultar franja <muro>:T<i>:V<j>`: las estaciones de una franja de un muro. */
export function franjaDeMuro(q: Consultas, cj: ConjuntoCombinaciones, id: string): Respuesta<{ franja: string; muro: string; tramo: number; direccion: "vertical" | "horizontal"; planta?: string; ancho: number; combinaciones: string; estaciones: EstacionMuroConsulta[] }> {
  const r = q.franjaMuro(id);
  if (!r.valido) return r;
  const a = q.armadoFranjaMuro(id, cj.factores);
  if (!a.valido) return a;
  const f = r.valor.franja;
  const nombre = (c: number) => (c >= 0 ? cj.nombres[c]! : "");
  const estaciones = r.valor.estaciones.map((e, i): EstacionMuroConsulta => {
    const w = a.valor[i]!;
    return {
      l: e.l,
      tipo: e.tipo,
      ...(e.lado ? { lado: e.lado } : {}),
      ...(e.piezas.length ? { piezas: e.piezas } : {}),
      ...(Math.abs(e.anchoEnMuro - f.ancho) > 1e-9 ? { anchoEnMuro: e.anchoEnMuro } : {}),
      max: [w.mxMax, nombre(w.combMax)],
      min: [w.mxMin, nombre(w.combMin)],
      izquierda: w.combIzquierda >= 0 ? [w.izquierda, nombre(w.combIzquierda), w.nIzquierda] : null,
      derecha: w.combDerecha >= 0 ? [w.derecha, nombre(w.combDerecha), w.nDerecha] : null,
      nMin: [w.nMin, nombre(w.combNMin)],
      nMax: [w.nMax, nombre(w.combNMax)],
      v: [w.v, nombre(w.combV)],
      ...(e.valido ? {} : { valido: false as const }),
    };
  });
  return si({ franja: id, muro: f.muro, tramo: f.tramo + 1, direccion: f.direccion, ...(f.planta ? { planta: f.planta } : {}), ancho: f.ancho, combinaciones: cj.descripcion, estaciones }, r.diagnosticos);
}

/** ¿Es el id el de una franja de un muro (`<muro>:T<i>:V<j>` o `:H<j>`)? */
export function esFranjaMuro(q: Consultas, id: string | undefined): boolean {
  if (!id) return false;
  const m = /^(.*):T\d+:[VH]\d+$/.exec(id);
  return !!m && (q.fisico.muros ?? []).some((w) => w.id === m[1]);
}

/**
 * MU2: la reacción vertical por metro de la base de cada tramo de un muro, por caso base: la media
 * (la resultante entre el largo) y la de cada ventana de 1 m (las de la zapata corrida, MU-i).
 * fz > 0, como Fz: el muro comprime su cimentación. null si el muro no existe; un tramo sin base
 * válida (arranca en un hueco o no apoya) no está.
 */
export interface BasePorMetroTramo {
  /** El tramo, desde 1. */
  tramo: number;
  largo: number;
  /** Por caso base (`q.casos`), kN/m. */
  media: Float64Array;
  ventanas: { desde: number; hasta: number; fz: Float64Array }[];
}

export function basePorMetro(q: Consultas, muro: string): BasePorMetroTramo[] | null {
  const w = (q.fisico.muros ?? []).find((x) => x.id === muro);
  if (!w) return null;
  const pb = q.perfilBaseMuro(muro);
  if (!pb.valido) return null;
  const nc = q.casos.length;
  const largos = w.puntos.slice(1).map((B, i) => Math.hypot(B[0] - w.puntos[i]![0], B[1] - w.puntos[i]![1]));
  const s0 = largos.map((_, i) => largos.slice(0, i).reduce((a, b) => a + b, 0));
  const r: BasePorMetroTramo[] = [];
  for (const p of pb.valor) {
    if (!p.valido) continue;
    const L = largos[p.tramo]!;
    const media = new Float64Array(nc);
    p.porMetro.forEach((v, j) => {
      for (let k = 0; k < nc; k++) media[k]! -= (v[6 * k]! * p.tributaria[j]!) / L;
    });
    const ventanas = ventanasBase(p, L, s0[p.tramo]!, nc).map((x) => {
      const fz = new Float64Array(nc);
      for (let k = 0; k < nc; k++) fz[k] = -x.porCaso[3 * k]!;
      return { desde: x.desde, hasta: x.hasta, fz };
    });
    r.push({ tramo: p.tramo + 1, largo: L, media, ventanas });
  }
  return r;
}

/** Por combinación, la media y la ventana de más compresión (fz mayor) de un tramo. */
export interface BasePorMetroComb {
  media: number;
  maximo: number;
  desde: number;
  hasta: number;
}

export function basePorMetroCombinada(q: Consultas, t: BasePorMetroTramo, factores: readonly ArrayLike<number>[]): BasePorMetroComb[] {
  return factores.map((f) => {
    const media = q.combinar(t.media, 1, f)[0]!;
    let mejor = { maximo: -Infinity, desde: 0, hasta: 0 };
    for (const x of t.ventanas) {
      const v = q.combinar(x.fz, 1, f)[0]!;
      if (v > mejor.maximo) mejor = { maximo: v, desde: x.desde, hasta: x.hasta };
    }
    return { media, ...mejor };
  });
}
