/**
 * Franjas de armado de los muros y el perfil de su base (fase MU, `docs/fem3d/muros.md` §4.2, MU-d).
 *
 * En cada tramo recto de un muro:
 * - **Franjas verticales** de ⌈L/1 m⌉ partes iguales del tramo (como las de las losas, `franjasLosa`),
 *   de la base a la cabeza del muro. Arman la armadura vertical.
 * - **Franjas horizontales** de ⌈H/1 m⌉ partes iguales de la altura de cada planta, de extremo a
 *   extremo del tramo. Arman la horizontal.
 *
 * Ejes de una franja (los de un corte del motor, `cortes.ts`): x a lo largo de la franja (hacia arriba
 * en una vertical; del primer punto del tramo al segundo en una horizontal), z la normal del muro hacia
 * su lado derecho (yendo del primer punto al segundo: el eje 3 de sus láminas, el de los mapas) e
 * y = z × x. Así:
 * - mx es el momento fuera del plano que flecta la franja, positivo con tracción en la cara izquierda
 *   (la de −z: como el My de un corte o de una viga, con «abajo» = izquierda), con el signo del M22 de
 *   los mapas en una vertical y del M11 en una horizontal; my y mxy, los de los campos en esos ejes;
 * - n, la fuerza de membrana a lo largo de la franja (> 0 tracción), y nxy, el cortante en el plano,
 *   por metro;
 * - v, el cortante fuera del plano por metro (el Vz del corte).
 * Wood–Armer (como en las losas, H34) da la armadura de la dirección de la franja en cada cara: la
 * «inferior» de una losa es aquí la cara izquierda y la «superior», la derecha. Las caras son las del
 * empuje (`lado` «izquierdo» o «derecho»).
 *
 * Estaciones (una recta del muro corta todas las franjas de su grupo a la vez, como en las losas):
 * - **Por fuerzas nodales** (exactas, MU-1), en las rectas de la malla que importan, del lado que se
 *   toma: en una vertical, la base (lo de encima), las cotas de los forjados (a los dos lados: el
 *   forjado entra por ellas), la cabeza (lo de debajo) y el alféizar y lo alto de los huecos; en una
 *   horizontal, los extremos del tramo (esquinas o bordes), los encuentros con otros muros y las jambas
 *   de los huecos. Lo de cada lámina se reparte entre las franjas por la parte de su lado sobre la recta
 *   que cae en cada una, así que la suma de las franjas es el corte del tramo.
 * - **Por campos**, cada PASO_ESTACIONES (0,25 m) desde el comienzo de la franja.
 * my y mxy salen siempre de los campos, en la recta de la estación (a DELTA_MUESTRAS del lado tomado en
 * una de fuerzas nodales). Una estación sin muro en su franja (un hueco entero) no existe; con parte,
 * sus medios son los del ancho que sí es muro (`anchoEnMuro`).
 *
 * Sólo cuenta el muro: ni las losas, ni las vigas, ni los pilares, ni lo que transmiten los enlaces o el
 * diafragma (cortes con `soloLaminas` y sólo las láminas del muro).
 *
 * **Perfil de la base:** el corte de la base de cada tramo por fuerzas nodales, nudo a nudo, entre su
 * longitud tributaria (kN/m y kN·m/m): lo que el muro da a lo que tiene debajo, con los ejes de una
 * franja vertical. Su suma es el corte de la base del tramo (MU-3: el axil por metro no es uniforme).
 *
 * Todo es lineal en los casos salvo Wood–Armer.
 */
import { woodArmer, woodArmerPesimo } from "../dimensionado/woodArmer.ts";
import { CamposLaminas } from "../motor/campos.ts";
import type { CasosEfimeros } from "../motor/casosEfimeros.ts";
import { Cortes, type Corte } from "../motor/cortes.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import type { ModeloAnalitico, ResultadoCaso, Vec3 } from "../motor/modelo.ts";
import { combinar, type Combinar, type CombinarEnDosPasos } from "./envolventes.ts";
import { tramosMalla, type TramoMalla } from "./esfuerzosMuros.ts";
import { ANCHO_FRANJA } from "./fisico.ts";
import { PASO_ESTACIONES } from "./franjas.ts";
import type { Mapeo } from "./mapeo.ts";
import type { Contexto, MuroCompilado } from "./validar.ts";

/** Distancia a la recta de una estación de fuerzas nodales de la recta de campos de sus my y mxy, m. */
export const DELTA_MUESTRAS_MURO = 1e-3;
/** Holgura de las comparaciones de coordenadas, m. */
const EPS = 1e-6;

export type DireccionFranjaMuro = "vertical" | "horizontal";

export interface FranjaMuro {
  /** `<muro>:T<tramo>:V<i>` o `<muro>:T<tramo>:H<i>` (las horizontales, de abajo arriba en todo el muro). */
  id: string;
  muro: string;
  /** Tramo (0, 1, …). */
  tramo: number;
  direccion: DireccionFranjaMuro;
  /** La planta de la cabeza de su tramo de muro (sólo las horizontales). */
  planta?: string;
  /** Extensión transversal: estaciones a lo largo del muro [s0, s1] en una vertical; cotas [z0, z1] en una horizontal, m. */
  t0: number;
  t1: number;
  ancho: number;
  /** Extensión a lo largo: cotas [zb, zc] en una vertical; estaciones [s0, s1] en una horizontal, m. */
  l0: number;
  l1: number;
}

export type TipoEstacionMuro = "base" | "cota" | "cabeza" | "hueco" | "extremo" | "encuentro" | "paso";

export interface EstacionFranjaMuro {
  /** Coordenada a lo largo de la franja: la cota en una vertical, la estación a lo largo del muro en una horizontal, m. */
  l: number;
  tipo: TipoEstacionMuro;
  /** Lado que se toma en una de fuerzas nodales: −1 (l menores) o +1; 0 en una de paso. */
  lado: -1 | 0 | 1;
  /** Centro de la franja en la estación (global). */
  punto: Vec3;
  /** Ancho de la franja que es muro en la estación, m (el de los medios). */
  anchoEnMuro: number;
  /** [mx, my, mxy] medios por caso (3·nc), kN·m/m, en los ejes de la franja. */
  medios: Float64Array;
  /** [n, nxy] medios por caso (2·nc), kN/m. */
  membrana: Float64Array;
  /** v medio por caso (nc), kN/m: el cortante fuera del plano. */
  cortantes: Float64Array;
  metodo: "fuerzas-nodales" | "campos";
  /** La planta de una cota, el hueco (`<muro>/H<n>`) o el muro de un encuentro. */
  piezas: string[];
  valido: boolean;
  diagnosticos: Diagnostico[];
}

export interface ResultadoFranjaMuro {
  franja: FranjaMuro;
  estaciones: EstacionFranjaMuro[];
}

/** Demanda de una estación: Wood–Armer de cada cara, mx, n y v extremos, con la combinación de cada uno (su índice; −1 si no hay). */
export interface EnvolventeEstacionMuro {
  /** Wood–Armer de la armadura de la dirección de la franja, cara izquierda y derecha, ≥ 0, kN·m/m. */
  izquierda: number;
  derecha: number;
  combIzquierda: number;
  combDerecha: number;
  /** n de la combinación de cada cara (kN/m), para la flexocompresión; con el sismo, el de más tracción (M1-6). */
  nIzquierda: number;
  nDerecha: number;
  mxMax: number;
  mxMin: number;
  combMax: number;
  combMin: number;
  /** n máximo (tracción) y mínimo (compresión), kN/m. */
  nMax: number;
  nMin: number;
  combNMax: number;
  combNMin: number;
  /** El mayor |v|, kN/m (con el sismo del programa, la parte estática más la amplitud). */
  v: number;
  combV: number;
}

/** Lo de una estación combinación a combinación (`porCombinacion`), con un valor por combinación en cada array. */
export interface DemandasEstacionMuro {
  /** Wood–Armer de la armadura de la dirección de la franja, cara izquierda y derecha, ≥ 0, kN·m/m. */
  izquierda: Float64Array;
  derecha: Float64Array;
  /** n de la combinación (> 0 tracción), kN/m; con el sismo del programa, el menor y el mayor de sus signos. */
  nMenos: Float64Array;
  nMas: Float64Array;
  /** |v|, kN/m (con el sismo, la parte estática más la amplitud). */
  v: Float64Array;
  valido: boolean;
}

export interface PerfilBaseTramo {
  tramo: number;
  /** Cota de la base, m. */
  z: number;
  /** Estación de cada nudo a lo largo del muro, m, y su longitud tributaria en el tramo. */
  s: number[];
  tributaria: number[];
  /** A3-12: el intervalo de cada nudo (su tributaria): sólo donde hay muro, sin entrar en un hueco que llega a la base. */
  intervalo: [number, number][];
  /**
   * Por nudo, por caso [N, Vy, Vz, T, My, Mz] (6·nc) entre su longitud tributaria (kN/m, kN·m/m), con
   * los ejes de una franja vertical: lo que el muro da a lo que tiene debajo (N < 0, compresión).
   */
  porMetro: Float64Array[];
  valido: boolean;
  diagnosticos: Diagnostico[];
}

/** Lo que una recta da a cada franja de un grupo. */
interface PorFranja {
  /** Σ peso·[mx, my, mxy] por caso. */
  m: Float64Array;
  /** Σ peso·[n, nxy] por caso. */
  n: Float64Array;
  /** Σ peso·v por caso. */
  v: Float64Array;
  w: number;
}

/** Una recta de estación de un grupo. */
interface Recta {
  l: number;
  tipo: TipoEstacionMuro;
  lado: -1 | 0 | 1;
  piezas: string[];
}

/** Un grupo de franjas: las de un tramo en una dirección (las horizontales, de una planta). */
interface Grupo {
  muro: MuroCompilado;
  tramo: TramoMalla;
  franjas: FranjaMuro[];
  /** Dirección a lo largo (global) y transversal (en el plano del muro). */
  d: Vec3;
  e: Vec3;
  /** Punto (global) de coordenadas l, t. */
  punto: (l: number, t: number) => Vec3;
  rectas: Recta[];
}

const cruz = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const punto3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export class EsfuerzosFranjasMuros {
  readonly ctx: Contexto;
  readonly modelo: ModeloAnalitico;
  readonly mapeo: Mapeo;
  readonly casos: readonly ResultadoCaso[];
  readonly ancho: number;
  private readonly cortes: Cortes;
  private readonly campos: CamposLaminas;
  private readonly combinar: Combinar;
  private readonly logicos: CombinarEnDosPasos | null;
  private readonly efimeros: CasosEfimeros | null;
  private readonly franjasDe = new Map<string, FranjaMuro[]>();
  private readonly hechas = new Map<string, ResultadoFranjaMuro>();
  private readonly perfiles = new Map<string, PerfilBaseTramo[]>();

  constructor(ctx: Contexto, compilado: { modelo: ModeloAnalitico; mapeo: Mapeo }, casos: readonly ResultadoCaso[], opciones: { campos?: CamposLaminas; cortes?: Cortes; ancho?: number; combinar?: Combinar; logicos?: CombinarEnDosPasos; efimeros?: CasosEfimeros } = {}) {
    this.ctx = ctx;
    this.modelo = compilado.modelo;
    this.mapeo = compilado.mapeo;
    this.casos = casos;
    this.ancho = opciones.ancho ?? ANCHO_FRANJA;
    this.cortes = opciones.cortes ?? new Cortes(this.modelo);
    this.campos = opciones.campos ?? new CamposLaminas(this.modelo);
    this.combinar = opciones.combinar ?? combinar;
    this.logicos = opciones.logicos ?? null;
    this.efimeros = opciones.efimeros ?? null;
  }

  // ─── Geometría ──────────────────────────────────────────────────────────────────────────────

  private tramos(m: MuroCompilado): TramoMalla[] {
    return tramosMalla(m, this.modelo, this.mapeo, this.ctx.op.epsSnap);
  }

  /** Partición ⌈W/b⌉ de [a, b] en partes iguales. */
  private bordes(a: number, b: number): number[] {
    const nf = Math.max(1, Math.ceil((b - a) / this.ancho - 1e-9));
    return Array.from({ length: nf + 1 }, (_, i) => (i === nf ? b : a + ((b - a) * i) / nf));
  }

  /** Las franjas de un muro (verticales y horizontales de todos sus tramos); [] si no existe. */
  franjas(muro: string): FranjaMuro[] {
    let r = this.franjasDe.get(muro);
    if (r) return r;
    r = [];
    const m = this.ctx.muroDe.get(muro);
    if (m) {
      const { cotas, plantas } = this.ctx;
      const [zb, zc] = [cotas[m.kb]!, cotas[m.kh]!];
      m.largo.forEach((L, i) => {
        const s0 = m.s0[i]!;
        const bs = this.bordes(s0, s0 + L);
        for (let j = 0; j + 1 < bs.length; j++) r!.push({ id: `${muro}:T${i + 1}:V${j + 1}`, muro, tramo: i, direccion: "vertical", t0: bs[j]!, t1: bs[j + 1]!, ancho: bs[j + 1]! - bs[j]!, l0: zb, l1: zc });
        let nh = 0;
        for (let k = m.kb - 1; k >= m.kh; k--) {
          const bz = this.bordes(cotas[k + 1]!, cotas[k]!);
          for (let j = 0; j + 1 < bz.length; j++) r!.push({ id: `${muro}:T${i + 1}:H${++nh}`, muro, tramo: i, direccion: "horizontal", planta: plantas[k]!.id, t0: bz[j]!, t1: bz[j + 1]!, ancho: bz[j + 1]! - bz[j]!, l0: s0, l1: s0 + L });
        }
      });
    }
    this.franjasDe.set(muro, r);
    return r;
  }

  /** La franja de un id, o null. */
  franja(id: string): FranjaMuro | null {
    const muro = id.split(":T")[0]!;
    return this.franjas(muro).find((f) => f.id === id) ?? null;
  }

  /** El valor de la malla más cercano a v (a ≤ ε_snap), o v. */
  private ajustar(valores: readonly number[], v: number): number {
    let mejor: number | null = null;
    for (const x of valores) if (Math.abs(x - v) <= this.ctx.op.epsSnap && (mejor === null || Math.abs(x - v) < Math.abs(mejor - v))) mejor = x;
    return mejor ?? v;
  }

  /** Los grupos de un muro: por tramo, el de las verticales y uno de horizontales por planta. */
  private grupos(m: MuroCompilado): Grupo[] {
    const { cotas, plantas, op } = this.ctx;
    const fr = this.franjas(m.muro.id);
    const [zb, zc] = [cotas[m.kb]!, cotas[m.kh]!];
    const r: Grupo[] = [];
    this.tramos(m).forEach((t, i) => {
      const zs = [...new Set(t.nudos.map((x) => x.z))];
      const ss = [...new Set(t.nudos.map((x) => x.s))];
      const u3: Vec3 = [t.u[0], t.u[1], 0];
      const huecos = m.huecos.map((h, nh) => ({ ...h, id: `${m.muro.id}/H${nh + 1}` })).filter((h) => h.tramo === i);
      const enPlanta = (s: number, z: number): Vec3 => [t.A[0] + (s - t.s0) * t.u[0], t.A[1] + (s - t.s0) * t.u[1], z];
      // Verticales: la base, las cotas, la cabeza, los bordes de los huecos y cada paso
      {
        const rectas: Recta[] = [{ l: zb, tipo: "base", lado: 1, piezas: [] }];
        for (let k = m.kh + 1; k < m.kb; k++) {
          const z = this.ajustar(zs, cotas[k]!);
          rectas.push({ l: z, tipo: "cota", lado: -1, piezas: [plantas[k]!.id] }, { l: z, tipo: "cota", lado: 1, piezas: [plantas[k]!.id] });
        }
        rectas.push({ l: zc, tipo: "cabeza", lado: -1, piezas: [] });
        for (const h of huecos)
          for (const z0 of [zb + h.z0, zb + h.z1]) {
            const z = this.ajustar(zs, z0);
            if (z > zb + op.epsGeom && z < zc - op.epsGeom && !rectas.some((x) => Math.abs(x.l - z) <= EPS)) rectas.push({ l: z, tipo: "hueco", lado: -1, piezas: [h.id] }, { l: z, tipo: "hueco", lado: 1, piezas: [h.id] });
          }
        this.pasos(rectas, zb, zc);
        r.push({ muro: m, tramo: t, franjas: fr.filter((f) => f.tramo === i && f.direccion === "vertical"), d: [0, 0, 1], e: u3, punto: (l, s) => enPlanta(s, l), rectas: ordenar(rectas) });
      }
      // Horizontales, por planta: los extremos, los encuentros con otros muros, las jambas y cada paso
      const [s0, s1] = [t.s0, t.s0 + t.largo];
      const encuentros: { s: number; muro: string }[] = [];
      for (const w of this.ctx.muroDe.values()) {
        // Otro muro que comparte altura con éste y tiene un punto en el interior del tramo
        if (w === m || !(this.ctx.cotas[w.kh]! > zb + EPS && this.ctx.cotas[w.kb]! < zc - EPS)) continue;
        for (const P of w.muro.puntos) {
          const [dx, dy] = [P[0] - t.A[0], P[1] - t.A[1]];
          const s = dx * t.u[0] + dy * t.u[1];
          if (Math.abs(-dx * t.u[1] + dy * t.u[0]) <= op.epsSnap && s > op.epsSnap && s < t.largo - op.epsSnap) encuentros.push({ s: this.ajustar(ss, t.s0 + s), muro: w.muro.id });
        }
        // A3-2: y el que lo cruza de lado a lado sin un vértice en el cruce (una cruz): sin estación en
        // el apoyo, el momento horizontal de encima se leía por campos, hasta un 33 % bajo
        for (let j = 0; j + 1 < w.muro.puntos.length; j++) {
          const [P, Q] = [w.muro.puntos[j]!, w.muro.puntos[j + 1]!];
          const lado = (X: readonly number[]) => -(X[0]! - t.A[0]) * t.u[1] + (X[1]! - t.A[1]) * t.u[0];
          const alo = (X: readonly number[]) => (X[0]! - t.A[0]) * t.u[0] + (X[1]! - t.A[1]) * t.u[1];
          const [lp, lq] = [lado(P), lado(Q)];
          if (!(Math.abs(lp) > op.epsSnap && Math.abs(lq) > op.epsSnap && lp * lq < 0)) continue;
          const s = alo(P) + ((alo(Q) - alo(P)) * lp) / (lp - lq);
          if (s > op.epsSnap && s < t.largo - op.epsSnap) encuentros.push({ s: this.ajustar(ss, t.s0 + s), muro: w.muro.id });
        }
      }
      for (let k = m.kb - 1; k >= m.kh; k--) {
        const [abajo, arriba] = [cotas[k + 1]!, cotas[k]!];
        const rectas: Recta[] = [{ l: s0, tipo: "extremo", lado: 1, piezas: [] }, { l: s1, tipo: "extremo", lado: -1, piezas: [] }];
        for (const x of encuentros) if (!rectas.some((y) => Math.abs(y.l - x.s) <= EPS)) rectas.push({ l: x.s, tipo: "encuentro", lado: -1, piezas: [x.muro] }, { l: x.s, tipo: "encuentro", lado: 1, piezas: [x.muro] });
        for (const h of huecos) {
          if (!(zb + h.z1 > abajo + op.epsGeom && zb + h.z0 < arriba - op.epsGeom)) continue;
          for (const sh of [Math.min(h.desde, h.hasta), Math.max(h.desde, h.hasta)]) {
            const s = this.ajustar(ss, sh);
            if (s > s0 + op.epsGeom && s < s1 - op.epsGeom && !rectas.some((y) => Math.abs(y.l - s) <= EPS)) rectas.push({ l: s, tipo: "hueco", lado: -1, piezas: [h.id] }, { l: s, tipo: "hueco", lado: 1, piezas: [h.id] });
          }
        }
        this.pasos(rectas, s0, s1);
        r.push({ muro: m, tramo: t, franjas: fr.filter((f) => f.tramo === i && f.direccion === "horizontal" && f.planta === plantas[k]!.id), d: u3, e: [0, 0, 1], punto: (l, z) => enPlanta(l, z), rectas: ordenar(rectas) });
      }
    });
    return r;
  }

  /** Las estaciones de paso, cada PASO_ESTACIONES desde a, sin las que caen en otra recta. */
  private pasos(rectas: Recta[], a: number, b: number): void {
    for (let k = 1; a + k * PASO_ESTACIONES < b - EPS; k++) {
      const l = a + k * PASO_ESTACIONES;
      if (!rectas.some((x) => Math.abs(x.l - l) <= EPS)) rectas.push({ l, tipo: "paso", lado: 0, piezas: [] });
    }
  }

  // ─── Estaciones ─────────────────────────────────────────────────────────────────────────────

  /** Estaciones de una franja con sus medios por caso; null si no existe. */
  estaciones(id: string): ResultadoFranjaMuro | null {
    const f = this.franja(id);
    if (!f) return null;
    if (!this.hechas.has(id)) this.calcularMuro(f.muro);
    return this.hechas.get(id)!;
  }

  private calcularMuro(muro: string): void {
    const m = this.ctx.muroDe.get(muro)!;
    this.efimeros?.trabajarEn(`muro ${muro}`);
    for (const g of this.grupos(m)) this.calcularGrupo(g);
  }

  private calcularGrupo(g: Grupo): void {
    const nc = this.casos.length;
    const fr = g.franjas;
    const T0 = fr[0]!.t0;
    const T1 = fr[fr.length - 1]!.t1;
    const bordes = [T0, ...fr.map((f) => f.t1)];
    const delMuro = new Set(this.mapeo.muros?.[g.muro.muro.id] ?? []);
    // z, la normal hacia la derecha del tramo (el eje 3 de sus láminas)
    const nl: Vec3 = [g.tramo.u[1], -g.tramo.u[0], 0];
    const franjaDe = (t: number) => {
      if (t < T0 - EPS || t > T1 + EPS) return -1;
      for (let i = fr.length - 1; i >= 0; i--) if (t >= bordes[i]! - EPS) return i;
      return 0;
    };
    const vacio = (): PorFranja => ({ m: new Float64Array(3 * nc), n: new Float64Array(2 * nc), v: new Float64Array(nc), w: 0 });

    /** El corte por la recta l, con x = sx·d, de t = T0 a T1. */
    const corte = (l: number, sx: 1 | -1, extra: Partial<Corte>): { corte: Corte; sigma: number } => {
      const x: Vec3 = [sx * g.d[0], sx * g.d[1], sx * g.d[2]];
      const y = cruz(nl, x);
      const sigma = Math.sign(punto3(y, g.e));
      const O = g.punto(l, T0);
      const yb = sigma * (T1 - T0);
      return { corte: { id: `${fr[0]!.id}@${l.toFixed(3)}`, origen: O, x, vz: nl, y: [Math.min(0, yb), Math.max(0, yb)], z: [0, 0], soloLaminas: true, ...extra }, sigma };
    };

    /** Campos por la recta l, repartidos entre las franjas, con x = +d. */
    const porCampos = (l: number): { r: PorFranja[]; diag: Diagnostico[]; valido: boolean } => {
      const { corte: c, sigma } = corte(l, 1, { metodo: "campos", cuadratura: 2 });
      c.quiebres = bordes.slice(1, -1).map((t) => sigma * (t - T0));
      const res = this.cortes.cortar(c, this.casos, this.campos);
      const r = fr.map(vacio);
      const ms = res.muestras;
      if (res.valido && ms)
        for (let j = 0; j < ms.pesos.length; j++) {
          if (!delMuro.has(ms.laminas[j]!)) continue;
          const i = franjaDe(T0 + sigma * ms.yz[2 * j]!);
          if (i < 0) continue;
          const q = r[i]!;
          const w = ms.pesos[j]!;
          q.w += w;
          for (let kc = 0; kc < nc; kc++) {
            const v = ms.valores[kc]!;
            for (let a = 0; a < 3; a++) q.m[3 * kc + a]! += w * v[8 * j + 3 + a]!;
            q.n[2 * kc]! += w * v[8 * j]!;
            q.n[2 * kc + 1]! += w * v[8 * j + 2]!;
            q.v[kc]! += w * v[8 * j + 6]!;
          }
        }
      return { r, diag: res.diagnosticos, valido: res.valido };
    };

    /**
     * Fuerzas nodales por la recta l del lado `lado` (−1: l menores), repartidas entre las franjas por
     * la parte del lado de cada lámina sobre la recta que cae en cada una, en el convenio de x = +d.
     * null si el corte no sigue la malla.
     */
    const porNodales = (l: number, lado: -1 | 1): { r: PorFranja[]; diag: Diagnostico[] } | null => {
      const sx = lado === -1 ? 1 : -1;
      const { corte: c, sigma } = corte(l, sx, { metodo: "fuerzas-nodales", porLamina: true });
      const res = this.cortes.cortar(c, this.casos);
      if (!res.valido || !res.porLamina) return null;
      // Con la normal al revés (lado +1), lo del lado A sobre el B: en el convenio de x = +d, Vz y Mz cambian de signo
      const sv = sx;
      const r = fr.map(vacio);
      for (const p of res.porLamina) {
        if (!delMuro.has(p.lamina)) continue;
        const [ya, yb] = [T0 + sigma * p.y[0], T0 + sigma * p.y[1]];
        const [a, b] = [Math.min(ya, yb), Math.max(ya, yb)];
        const largo = b - a;
        const mid = (a + b) / 2;
        const trozos = p.nudos.map((x) => {
          const t = T0 + sigma * x.y;
          return { lo: largo > EPS ? (t < mid ? a : mid) : t, hi: largo > EPS ? (t < mid ? mid : b) : t, e: x.esfuerzos };
        });
        const sumar = (q: PorFranja, lo: number, hi: number) => {
          const ov = largo > EPS ? Math.max(0, Math.min(b, hi) - Math.max(a, lo)) : 0;
          q.w += ov;
          for (const z of trozos) {
            const f = largo > EPS ? Math.max(0, Math.min(z.hi, hi) - Math.max(z.lo, lo)) / (z.hi - z.lo) : z.lo > lo - EPS && z.lo < hi + EPS ? 1 : 0;
            if (!(f > 0)) continue;
            for (let kc = 0; kc < nc; kc++) {
              q.m[3 * kc]! += f * z.e[6 * kc + 4]!;
              q.n[2 * kc]! += f * z.e[6 * kc]!;
              q.n[2 * kc + 1]! += f * z.e[6 * kc + 1]!;
              q.v[kc]! += f * sv * z.e[6 * kc + 2]!;
            }
          }
        };
        if (!(largo > EPS)) {
          const i = franjaDe(mid);
          if (i >= 0) sumar(r[i]!, mid - EPS, mid + EPS);
          continue;
        }
        for (let i = Math.max(0, franjaDe(a)); i < fr.length && bordes[i]! < b + EPS; i++) sumar(r[i]!, bordes[i]!, bordes[i + 1]!);
      }
      return { r, diag: res.diagnosticos.filter((x) => x.codigo !== "corte/borde-no-sigue-malla" && x.codigo !== "corte/vacio") };
    };

    const est: EstacionFranjaMuro[][] = fr.map(() => []);
    for (const recta of g.rectas) {
      let principal: { r: PorFranja[]; diag: Diagnostico[] } | null = null;
      let metodo: EstacionFranjaMuro["metodo"] = "campos";
      let muestras: ReturnType<typeof porCampos>;
      if (recta.lado !== 0) {
        principal = porNodales(recta.l, recta.lado);
        metodo = "fuerzas-nodales";
        muestras = porCampos(recta.l + recta.lado * DELTA_MUESTRAS_MURO);
        if (!principal) {
          // La recta no sigue la malla: por campos, con las muestras a δ del lado tomado
          principal = muestras;
          metodo = "campos";
        }
      } else {
        muestras = porCampos(recta.l);
        principal = muestras;
      }
      fr.forEach((f, i) => {
        const p = principal!.r[i]!;
        const q = muestras.r[i]!;
        if (!(p.w > EPS)) return;
        const medios = new Float64Array(3 * nc);
        const membrana = new Float64Array(2 * nc);
        const cortantes = new Float64Array(nc);
        let valido = q.w > EPS;
        let diag = [...principal!.diag, ...(principal === muestras ? [] : muestras.diag)];
        for (let kc = 0; kc < nc; kc++) {
          medios[3 * kc] = p.m[3 * kc]! / p.w;
          medios[3 * kc + 1] = valido ? q.m[3 * kc + 1]! / q.w : NaN;
          medios[3 * kc + 2] = valido ? q.m[3 * kc + 2]! / q.w : NaN;
          membrana[2 * kc] = p.n[2 * kc]! / p.w;
          membrana[2 * kc + 1] = p.n[2 * kc + 1]! / p.w;
          cortantes[kc] = p.v[kc]! / p.w;
        }
        // Regla de oro 2: una estación con un esfuerzo que no es un número no se presenta como válida
        if (valido && !(medios.every(Number.isFinite) && membrana.every(Number.isFinite) && cortantes.every(Number.isFinite))) {
          valido = false;
          diag = [...diag, { codigo: "franja/no-finito", severidad: "error", mensaje: `La estación ${recta.l.toFixed(3)} m de la franja ${f.id} da un esfuerzo que no es un número: no es válida. Es un fallo del programa.`, ids: [f.id] }];
        }
        if (!valido) {
          medios.fill(NaN);
          membrana.fill(NaN);
          cortantes.fill(NaN);
        }
        est[i]!.push({ l: recta.l, tipo: recta.tipo, lado: recta.lado, punto: g.punto(recta.l, (f.t0 + f.t1) / 2), anchoEnMuro: p.w, medios, membrana, cortantes, metodo, piezas: recta.piezas, valido, diagnosticos: diag });
      });
    }
    fr.forEach((f, i) => this.hechas.set(f.id, { franja: f, estaciones: est[i]! }));
  }

  // ─── Envolventes ────────────────────────────────────────────────────────────────────────────

  /**
   * Wood–Armer de cada cara, mx, n y v extremos en cada estación de la franja, por combinación (con
   * los medios), con la combinación que los da. Con el sismo del programa, Wood–Armer y v con los
   * signos pésimos de su parte (VS-o); mx y n, la variable sola (el signo del modo dominante), salvo el
   * n que acompaña al Wood–Armer de cada cara, que es el de más tracción (M1-6). null si la franja no
   * existe.
   */
  envolvente(id: string, combinaciones: readonly ArrayLike<number>[]): EnvolventeEstacionMuro[] | null {
    const r = this.estaciones(id);
    if (!r) return null;
    const conSismo = combinaciones.map((f) => !!this.logicos && !this.logicos.esLineal(f));
    const nulo = (): EnvolventeEstacionMuro => ({ izquierda: 0, derecha: 0, combIzquierda: -1, combDerecha: -1, nIzquierda: NaN, nDerecha: NaN, mxMax: -Infinity, mxMin: Infinity, combMax: -1, combMin: -1, nMax: -Infinity, nMin: Infinity, combNMax: -1, combNMin: -1, v: 0, combV: -1 });
    const malo = (): EnvolventeEstacionMuro => ({ ...nulo(), izquierda: NaN, derecha: NaN, mxMax: NaN, mxMin: NaN, nMax: NaN, nMin: NaN, v: NaN });
    return r.estaciones.map((e) => {
      if (!e.valido) return malo();
      const v = nulo();
      const pm = this.logicos?.porLogico(e.medios, 3);
      const pn = this.logicos?.porLogico(e.membrana, 2);
      const pv = this.logicos?.porLogico(e.cortantes, 1);
      let roto = false;
      combinaciones.forEach((f, c) => {
        const [mx, my, mxy] = pm ? this.logicos!.combinarLogico(pm, 3, f) : this.combinar(e.medios, 3, f);
        const [n] = pn ? this.logicos!.combinarLogico(pn, 2, f) : this.combinar(e.membrana, 2, f);
        let vv: number;
        let w;
        // El n que acompaña al Wood–Armer de cada cara (M1-6): con el sismo, el de más tracción (el de la
        // flexión con menos compresión, la pésima en un muro), no el del signo del modo dominante
        let nCara = n!;
        if (pn && conSismo[c]) {
          const q = this.logicos!.partirLogico(pn, 2, f);
          nCara = q.estatica[0]! + Math.abs(q.sismo[0]!);
        }
        if (pm && conSismo[c]) {
          const p = this.logicos!.partirLogico(pm, 3, f);
          w = woodArmerPesimo(p.estatica[0]!, p.estatica[1]!, p.estatica[2]!, p.sismo[0]!, p.sismo[1]!, p.sismo[2]!);
          const q = this.logicos!.partirLogico(pv!, 1, f);
          vv = Math.abs(q.estatica[0]!) + Math.abs(q.sismo[0]!);
        } else {
          w = woodArmer(mx!, my!, mxy!);
          vv = Math.abs((pv ? this.logicos!.combinarLogico(pv, 1, f) : this.combinar(e.cortantes, 1, f))[0]!);
        }
        // La «inferior» de Wood–Armer (tracción en −z) es la cara izquierda; la «superior», la derecha
        if (w.inferiorX > v.izquierda) [v.izquierda, v.combIzquierda, v.nIzquierda] = [w.inferiorX, c, nCara];
        if (w.superiorX > v.derecha) [v.derecha, v.combDerecha, v.nDerecha] = [w.superiorX, c, nCara];
        if (mx! > v.mxMax) [v.mxMax, v.combMax] = [mx!, c];
        if (mx! < v.mxMin) [v.mxMin, v.combMin] = [mx!, c];
        if (n! > v.nMax) [v.nMax, v.combNMax] = [n!, c];
        if (n! < v.nMin) [v.nMin, v.combNMin] = [n!, c];
        if (vv > v.v) [v.v, v.combV] = [vv, c];
        // Un NaN no gana ninguna comparación: sin esto, la estación saldría con demanda 0 (A2-1)
        if (![w.inferiorX, w.superiorX, mx!, n!, vv].every(Number.isFinite)) roto = true;
      });
      return roto ? malo() : v;
    });
  }

  /**
   * Lo de cada estación de la franja combinación a combinación (MU3: la flexocompresión necesita los
   * pares M–N, no la envolvente): Wood–Armer de cada cara, n y |v|, con las mismas cuentas que
   * `envolvente`. Con el sismo del programa (VS-o), Wood–Armer y |v| con sus signos pésimos y n con
   * los dos (la parte estática menos y más la amplitud del sismo: `nMenos` y `nMas`); sin él, `nMenos`
   * y `nMas` son el n de la combinación. Una estación que no vale, con NaN. null si la franja no existe.
   */
  porCombinacion(id: string, combinaciones: readonly ArrayLike<number>[]): DemandasEstacionMuro[] | null {
    const r = this.estaciones(id);
    if (!r) return null;
    const nf = combinaciones.length;
    const conSismo = combinaciones.map((f) => !!this.logicos && !this.logicos.esLineal(f));
    return r.estaciones.map((e) => {
      const d: DemandasEstacionMuro = { izquierda: new Float64Array(nf), derecha: new Float64Array(nf), nMenos: new Float64Array(nf), nMas: new Float64Array(nf), v: new Float64Array(nf), valido: e.valido };
      if (!e.valido) {
        for (const a of [d.izquierda, d.derecha, d.nMenos, d.nMas, d.v]) a.fill(NaN);
        return d;
      }
      const pm = this.logicos?.porLogico(e.medios, 3);
      const pn = this.logicos?.porLogico(e.membrana, 2);
      const pv = this.logicos?.porLogico(e.cortantes, 1);
      combinaciones.forEach((f, c) => {
        if (pm && conSismo[c]) {
          const p = this.logicos!.partirLogico(pm, 3, f);
          const w = woodArmerPesimo(p.estatica[0]!, p.estatica[1]!, p.estatica[2]!, p.sismo[0]!, p.sismo[1]!, p.sismo[2]!);
          const q = this.logicos!.partirLogico(pv!, 1, f);
          const s = this.logicos!.partirLogico(pn!, 2, f);
          d.izquierda[c] = w.inferiorX;
          d.derecha[c] = w.superiorX;
          d.nMenos[c] = s.estatica[0]! - Math.abs(s.sismo[0]!);
          d.nMas[c] = s.estatica[0]! + Math.abs(s.sismo[0]!);
          d.v[c] = Math.abs(q.estatica[0]!) + Math.abs(q.sismo[0]!);
        } else {
          const [mx, my, mxy] = pm ? this.logicos!.combinarLogico(pm, 3, f) : this.combinar(e.medios, 3, f);
          const [n] = pn ? this.logicos!.combinarLogico(pn, 2, f) : this.combinar(e.membrana, 2, f);
          const w = woodArmer(mx!, my!, mxy!);
          d.izquierda[c] = w.inferiorX;
          d.derecha[c] = w.superiorX;
          d.nMenos[c] = d.nMas[c] = n!;
          d.v[c] = Math.abs((pv ? this.logicos!.combinarLogico(pv, 1, f) : this.combinar(e.cortantes, 1, f))[0]!);
        }
      });
      // Regla de oro 2: un NaN no se presenta como una demanda
      if (![d.izquierda, d.derecha, d.nMenos, d.nMas, d.v].every((a) => a.every(Number.isFinite))) {
        d.valido = false;
        for (const a of [d.izquierda, d.derecha, d.nMenos, d.nMas, d.v]) a.fill(NaN);
      }
      return d;
    });
  }

  // ─── Perfil de la base ──────────────────────────────────────────────────────────────────────

  /** El perfil de la base de cada tramo del muro; null si el muro no existe. */
  perfilBase(muro: string): PerfilBaseTramo[] | null {
    const m = this.ctx.muroDe.get(muro);
    if (!m) return null;
    let r = this.perfiles.get(muro);
    if (r) return r;
    this.efimeros?.trabajarEn(`muro ${muro}`);
    const nc = this.casos.length;
    const zb = this.ctx.cotas[m.kb]!;
    const delMuro = new Set(this.mapeo.muros?.[muro] ?? []);
    r = this.tramos(m).map((t, i) => {
      const nl: Vec3 = [t.u[1], -t.u[0], 0];
      // La normal hacia abajo: el lado A es el muro; en el convenio de x hacia arriba, Vz y Mz cambian de signo
      const x: Vec3 = [0, 0, -1];
      const y = cruz(nl, x);
      const sigma = Math.sign(y[0] * t.u[0] + y[1] * t.u[1]);
      const res = this.cortes.cortar({ id: `${muro}:T${i + 1}:base`, origen: [t.A[0], t.A[1], zb], x, vz: nl, y: sigma > 0 ? [0, t.largo] : [-t.largo, 0], z: [0, 0], soloLaminas: true, metodo: "fuerzas-nodales", porLamina: true }, this.casos);
      const porS = new Map<number, Float64Array>();
      const trozos: [number, number][] = [];
      for (const p of res.porLamina ?? []) {
        if (!delMuro.has(p.lamina)) continue;
        trozos.push([t.s0 + sigma * p.y[0], t.s0 + sigma * p.y[1]].sort((x, y) => x - y) as [number, number]);
        for (const n of p.nudos) {
          const s = t.s0 + sigma * n.y;
          const k = Math.round(s * 1e9) / 1e9;
          const acc = porS.get(k) ?? new Float64Array(6 * nc);
          for (let q = 0; q < 6 * nc; q++) acc[q]! += n.esfuerzos[q]! * (q % 6 === 2 || q % 6 === 5 ? -1 : 1);
          porS.set(k, acc);
        }
      }
      const s = [...porS.keys()].sort((a, b) => a - b);
      const [a, b] = [t.s0, t.s0 + t.largo];
      // Hasta la mitad de lo que hay hasta el nudo de al lado; el primero y el último, hasta el extremo del
      // tramo. A3-12: y sólo si entre los dos hay muro (una lámina de la fila de la base): la fuerza de la
      // jamba de una puerta no se reparte dentro de la puerta
      const unidos = (x: number, y: number) => trozos.some((q) => q[0] <= x + 1e-6 && q[1] >= y - 1e-6);
      const intervalo = s.map((x, j): [number, number] => [j > 0 ? (unidos(s[j - 1]!, x) ? (s[j - 1]! + x) / 2 : x) : a, j < s.length - 1 ? (unidos(x, s[j + 1]!) ? (x + s[j + 1]!) / 2 : x) : b]);
      const tributaria = intervalo.map((q) => q[1] - q[0]);
      const porMetro = s.map((k, j) => porS.get(k)!.map((v) => v / tributaria[j]!));
      return { tramo: i, z: zb, s, tributaria, intervalo, porMetro, valido: res.valido && s.length > 0, diagnosticos: res.diagnosticos.filter((x) => x.codigo !== "corte/borde-no-sigue-malla" && x.codigo !== "corte/vacio") };
    });
    this.perfiles.set(muro, r);
    return r;
  }
}

/** Las rectas por l creciente; en la misma l, el lado −1 antes que el +1. */
function ordenar(rectas: Recta[]): Recta[] {
  return rectas.sort((a, b) => a.l - b.l || a.lado - b.lado);
}
