/**
 * Si las barras caben en un nudo (`docs/fem3d/nudos.md`): las de las vigas que llegan a un pilar, entre las
 * verticales del pilar y unas sobre otras donde se cruzan. Busca si hay **alguna** colocación, moviendo cada
 * barra de lado dentro de los cercos de su viga; no dice que las barras vayan donde las pone el despiece.
 *
 * Reglas:
 *
 *  - **Con las verticales** (del pilar y las patillas de las otras vigas): una barra que cruza a otra la puede
 *    tocar (se atan), con `HOLGURA_CRUCE` por las corrugas.
 *  - **Entre barras paralelas** de la misma capa: la separación libre de las tablas de armado
 *    (`SEPARACION_LIBRE`, o su diámetro; CE Anejo 19 §8.2(2)). Dos que se solapan en el nudo, una de cada
 *    lado, pueden ir en contacto: una junto a otra o, si así no caben, una encima de otra.
 *  - **Dos vigas a la misma altura:** una pasa por debajo de la otra y su armadura baja lo que mide la de
 *    encima. Se prueban los dos órdenes, arriba y abajo por separado, y gana el que cabe y deja menos justa
 *    a la viga que pierde canto útil.
 *
 * No se miran los cercos del nudo ni la patilla con que acaban las barras del pilar en la cubierta: se pone
 * encima de las vigas o se gira.
 *
 * Puro, en mm, en unos ejes con el origen en el centro del pilar.
 */
import { ramasDe, type ArmadoVanoViga, type BarrasSeccion, type DatosArmado, DATOS_ARMADO } from "./armado.ts";
import { SEPARACION_LIBRE } from "./armar/vigas.ts";
import { armaduraZona } from "./comprobar/vigas.ts";
import { getConcrete } from "./concreta/data/materials.ts";
import { conComprimidaSujeta } from "./concreta/lib/calculations/rcBeams.ts";
import { solveAtULU } from "./concreta/lib/calculations/rcBeamsSection.ts";

/** Lo que se deja entre dos barras que se cruzan, por las corrugas, mm. */
export const HOLGURA_CRUCE = 3;
/** Apartar una barra menos que esto no se dice, mm. */
export const DESVIO_MINIMO = 5;

/** Dos barras que coinciden menos que esto a lo largo, mm, y cada una sigue por su lado, son un empalme: pueden tocarse. */
export const EMPALME_MAXIMO = 2500;

export type CaraNudo = "superior" | "inferior";
export type P2 = readonly [number, number];

/** Una barra de una viga en el nudo. */
export interface BarraNudo {
  id: number;
  d: number;
  /** Dónde va según el despiece: de lado (desde el centro del pilar, + a la izquierda de su dirección) y en altura. */
  v: number;
  z: number;
  /** De lado, entre dónde puede ir su eje: dentro de los cercos de su viga. */
  lo: number;
  hi: number;
  /** Entre dónde va a lo largo, desde el centro del pilar: para saber cuáles se empalman en él. */
  s: readonly [number, number];
  /** Su patilla dentro del nudo: el sitio en planta y entre qué alturas va. */
  pata?: { p: P2; z: readonly [number, number] };
}

/** Las barras de una dirección (las de las vigas que se siguen) en una cara. */
export interface CapaNudo {
  /** Su dirección en planta, unitaria. */
  u: P2;
  /** Las vigas de las que son. */
  vigas: readonly string[];
  /** Lo que sube o baja a lo largo, en valor absoluto (una viga inclinada); sin ella, 0. */
  pendiente?: number;
  barras: readonly BarraNudo[];
}

export interface EntradaNudo {
  superior: readonly CapaNudo[];
  inferior: readonly CapaNudo[];
  /** Las verticales del pilar a una altura. */
  verticales: (z: number) => readonly { p: P2; d: number }[];
  /** Lo que pasa con la flexión de una capa si su armadura entra `baja` mm: la viga más justa, antes y después; null si no se sabe. */
  perdida?: (capa: CapaNudo, cara: CaraNudo, baja: number) => PerdidaCanto | null;
}

export interface PerdidaCanto {
  /** El vano. */
  clave: string;
  antes: number;
  despues: number;
}

export interface CapaColocada {
  cara: CaraNudo;
  vigas: readonly string[];
  u: P2;
  /** 0, la más cercana a la cara de fuera. */
  orden: number;
  /** Lo que entra respecto a su sitio por pasar por dentro de otra, mm. */
  baja: number;
  /** Las vigas por dentro de las que pasa. */
  bajo: readonly string[];
  cabe: boolean;
  /** Las que se solapan van una encima de otra: las de un lado entran, además, su diámetro. */
  encima: boolean;
  /** Barras que hay y, si no caben, las que caben. */
  n: number;
  caben: number;
  /** Lo más que hay que apartar una barra de su sitio, mm. */
  desvio: number;
  /** Dónde va cada una: de lado, en altura y entre dónde a lo largo. Si no cabe, en su sitio. */
  barras: { id: number; d: number; v: number; z: number; s: readonly [number, number] }[];
  /** De lado, por dentro de los cercos de las vigas. */
  ancho: [number, number];
  perdida: PerdidaCanto | null;
  /** Si no caben: la flexión con las que sobran en una segunda capa, a una separación libre por dentro; null si no se sabe. */
  segundaCapa?: PerdidaCanto | null;
}

export type EstadoNudo = "cabe" | "justa" | "no-cabe";

export interface NudoRevisado {
  /** `justa`: cabe, pero la viga que pasa por dentro deja de cumplir a flexión. */
  estado: EstadoNudo;
  capas: CapaColocada[];
}

/**
 * Lo que se pierde de MRd en una zona de apoyo si la armadura de una cara entra `baja` mm: MRd(h) / MRd(h − baja),
 * con la sección y el módulo de la comprobación (el canto útil baja lo mismo y la cara comprimida no se mueve).
 */
export function perdidaMRd(g: { b: number; h: number; fck: number }, a: ArmadoVanoViga, zona: "inicio" | "fin", cara: CaraNudo, baja: number, d?: DatosArmado): number | null {
  const { inferior, superior, cercos } = armaduraZona(a, zona);
  const [t, c]: BarrasSeccion[] = cara === "superior" ? [superior, inferior] : [inferior, superior];
  if (!(t!.n > 0)) return null;
  const mat = getConcrete(g.fck);
  const MRd = (h: number) =>
    solveAtULU(
      conComprimidaSujeta({
        b: g.b, h, cover: d?.recubrimiento ?? DATOS_ARMADO.recubrimiento, stirrupDiam: cercos.diametro, stirrupLegs: ramasDe(cercos), stirrupSpacing: cercos.separacion,
        fck: g.fck, fyk: d?.fyk ?? DATOS_ARMADO.fyk, exposureClass: "XC2", bondClass: "good", Md: 0, VEd: 0, Ms: 0,
        nBars: t!.n, barDiam: t!.diametro, nBarsComp: c!.n, barDiamComp: c!.diametro || t!.diametro,
      }),
      mat,
    ).M_kNm;
  const [M0, M1] = [MRd(g.h), MRd(g.h - baja)];
  return M0 > 0 && M1 > 0 ? M0 / M1 : null;
}

// ─── De lado ────────────────────────────────────────────────────────────────────────────────

/** Lo que se coloca: una barra o dos en contacto. `de`: sus barras, con lo que se aparta cada una del centro. */
interface Pieza {
  w: number;
  v: number;
  lo: number;
  hi: number;
  d: number;
  de: { id: number; d: number; e: number; dentro?: true }[];
}

/** Las barras de una capa, con las que se solapan de dos en dos. */
function piezasDe(bs: readonly BarraNudo[], encima: boolean): Pieza[] {
  const una = (b: BarraNudo): Pieza => ({ w: b.d, v: b.v, lo: b.lo, hi: b.hi, d: b.d, de: [{ id: b.id, d: b.d, e: 0 }] });
  const r: Pieza[] = [];
  // Las que vienen de un lado y acaban en el empalme, con las que empiezan en él
  const empalma = (a: BarraNudo, b: BarraNudo) => b.s[0] > a.s[0] + 1 && b.s[1] > a.s[1] + 1 && a.s[1] - b.s[0] < EMPALME_MAXIMO;
  const antes = bs.filter((a) => bs.some((b) => empalma(a, b))).sort((a, b) => a.v - b.v || a.id - b.id);
  const libres = bs.filter((b) => !antes.includes(b)).sort((a, b) => a.v - b.v || a.id - b.id);
  for (const a of antes) {
    // La más cercana de las del otro lado
    let k = -1;
    libres.forEach((b, i) => {
      if (!empalma(a, b)) return;
      if (k < 0 || Math.abs(b.v - a.v) < Math.abs(libres[k]!.v - a.v) - 1e-9) k = i;
    });
    if (k < 0) {
      r.push(una(a));
      continue;
    }
    const b = libres.splice(k, 1)[0]!;
    const solapan = a.s[1] > b.s[0] + 1;
    if (!solapan || encima) {
      // En la misma línea: una acaba antes de que empiece la otra, o va encima
      const w = Math.max(a.d, b.d);
      r.push({ w, v: (a.v + b.v) / 2, lo: Math.max(a.lo, b.lo), hi: Math.min(a.hi, b.hi), d: w, de: [{ id: a.id, d: a.d, e: 0 }, { id: b.id, d: b.d, e: 0, ...(solapan ? { dentro: true as const } : {}) }] });
      continue;
    }
    const [i, j] = a.v <= b.v ? [a, b] : [b, a];
    const w = i.d + j.d;
    const [ei, ej] = [-(w - i.d) / 2, (w - j.d) / 2];
    r.push({ w, v: (a.v + b.v) / 2, lo: Math.max(i.lo - ei, j.lo - ej), hi: Math.min(i.hi - ei, j.hi - ej), d: Math.max(i.d, j.d), de: [{ id: i.id, d: i.d, e: ei }, { id: j.id, d: j.d, e: ej }] });
  }
  return [...r, ...libres.map(una)];
}

const libre = (a: Pieza, b: Pieza) => Math.max(SEPARACION_LIBRE, a.d, b.d) + (a.w + b.w) / 2;
const TOL = 1e-6;

type Obstaculo = { v: number; d: number };

/** El primer sitio desde `c` (hacia +) en que la pieza no toca ningún obstáculo. */
function saltar(c: number, w: number, os: readonly Obstaculo[]): number {
  for (let k = 0; k <= os.length; k++) {
    const o = os.find((x) => Math.abs(c - x.v) < (x.d + w) / 2 + HOLGURA_CRUCE - TOL);
    if (!o) break;
    c = o.v + (o.d + w) / 2 + HOLGURA_CRUCE;
  }
  return c;
}

/** Las piezas, en ese orden, lo más a un lado que pueden sin apartarse más de D; `hasta`, las que han cabido. */
function apretar(ps: readonly Pieza[], os: readonly Obstaculo[], D: number): { c: number[]; hasta: number } {
  const c: number[] = [];
  for (const [i, p] of ps.entries()) {
    let x = Math.max(p.lo, p.v - D);
    if (i > 0) x = Math.max(x, c[i - 1]! + libre(ps[i - 1]!, p));
    x = saltar(x, p.w, os);
    if (x > Math.min(p.hi, p.v + D) + TOL) return { c, hasta: i };
    c.push(x);
  }
  return { c, hasta: ps.length };
}

/** El sitio libre más cercano a `v` entre a y b (los dos extremos valen). */
function cercano(v: number, a: number, b: number, w: number, os: readonly Obstaculo[]): number {
  const x = Math.min(b, Math.max(a, v));
  const der = saltar(x, w, os);
  const izq = -saltar(-x, w, os.map((o) => ({ v: -o.v, d: o.d })));
  const vale = [der, izq].filter((y) => y >= a - TOL && y <= b + TOL);
  return vale.length ? vale.reduce((m, y) => (Math.abs(y - v) < Math.abs(m - v) - TOL ? y : m)) : a;
}

/**
 * Las barras de una capa entre los obstáculos, apartándolas lo menos posible; null si no caben en ningún
 * orden de los que se prueban (el del despiece, y de mayor a menor y de menor a mayor diámetro).
 */
export function colocarDeLado(bs: readonly BarraNudo[], os: readonly Obstaculo[], encima = false): { v: Map<number, number>; desvio: number; dentro: Set<number> } | null {
  const ps = piezasDe(bs, encima);
  const dentro = new Set(ps.flatMap((p) => p.de.filter((b) => b.dentro).map((b) => b.id)));
  const porSitio = [...ps].sort((a, b) => a.v - b.v || a.de[0]!.id - b.de[0]!.id);
  const ordenes = [porSitio, [...porSitio].sort((a, b) => b.d - a.d), [...porSitio].sort((a, b) => a.d - b.d)];
  let mejor: { v: Map<number, number>; desvio: number; dentro: Set<number> } | null = null;
  for (const o of ordenes) {
    const cabe = (D: number) => apretar(o, os, D).hasta === o.length;
    if (!cabe(Infinity)) continue;
    let D = 0;
    if (!cabe(0)) {
      let [a, b] = [0, Math.max(1, ...o.map((p) => Math.max(p.hi - p.v, p.v - p.lo) + 1))];
      while (b - a > 0.25) {
        const m = (a + b) / 2;
        if (cabe(m)) b = m;
        else a = m;
      }
      D = b;
    }
    if (mejor && D >= mejor.desvio - 0.5) continue;
    // Entre lo más a la izquierda y lo más a la derecha que puede ir cada una, lo más cerca de su sitio
    const izq = apretar(o, os, D).c;
    const espejo = apretar([...o].reverse().map((p) => ({ ...p, v: -p.v, lo: -p.hi, hi: -p.lo })), os.map((x) => ({ v: -x.v, d: x.d })), D);
    const der = espejo.hasta === o.length ? espejo.c.map((x) => -x).reverse() : izq;
    const v = new Map<number, number>();
    let antes: number | null = null;
    o.forEach((p, i) => {
      const a: number = antes === null ? izq[i]! : saltar(Math.max(izq[i]!, antes + libre(o[i - 1]!, p)), p.w, os);
      const x = cercano(p.v, a, Math.max(a, der[i]!), p.w, os);
      antes = x;
      for (const b of p.de) v.set(b.id, x + b.e);
    });
    const suyo = new Map(bs.map((b) => [b.id, b.v]));
    mejor = { v, dentro, desvio: Math.max(0, ...[...v].map(([id, x]) => Math.abs(x - suyo.get(id)!))) };
    if (D === 0) break;
  }
  return mejor;
}

/** Cuántas barras de una capa caben: en su orden, saltándose la que no. */
function cuantasCaben(bs: readonly BarraNudo[], os: readonly Obstaculo[]): number {
  const ps = [...piezasDe(bs, true)].sort((a, b) => a.v - b.v);
  const puestas: Pieza[] = [];
  for (const p of ps) if (apretar([...puestas, p], os, Infinity).hasta === puestas.length + 1) puestas.push(p);
  return puestas.reduce((t, p) => t + p.de.length, 0);
}

// ─── El nudo ────────────────────────────────────────────────────────────────────────────────

const permutaciones = (n: number): number[][] => (n <= 1 ? [Array.from({ length: n }, (_, i) => i)] : permutaciones(n - 1).flatMap((p) => Array.from({ length: n }, (_, i) => [...p.slice(0, i), n - 1, ...p.slice(i)])));
const deLado = (p: P2, u: P2) => -p[0] * u[1] + p[1] * u[0];

/** Lo que se apartan del centro sus barras: hasta donde cruzan a las de otra viga. */
const alcance = (c: CapaNudo) => Math.max(...c.barras.map((b) => Math.abs(b.v)));

/** Lo que se ha movido cada barra ya colocada: de lado y en altura (su patilla va con ella). */
type Movidas = ReadonlyMap<number, readonly [number, number]>;
const movidas = (cs: readonly CapaColocada[], capas: readonly CapaNudo[]): [number, readonly [number, number]][] => {
  const suyo = new Map(capas.flatMap((c) => c.barras.map((b) => [b.id, b] as const)));
  return cs.flatMap((c) => c.barras.map((b) => [b.id, [b.v - suyo.get(b.id)!.v, b.z - suyo.get(b.id)!.z]] as [number, readonly [number, number]]));
};

/** Una cara con las capas en un orden, de fuera adentro; `antes`, lo que se han movido las demás. */
function conOrden(e: EntradaNudo, cara: CaraNudo, orden: readonly number[], antes: Movidas): CapaColocada[] {
  const mueve = new Map(antes);
  const capas = e[cara];
  const dentro = cara === "superior" ? -1 : 1;
  const r: CapaColocada[] = [];
  // Entre qué alturas va cada una, medidas hacia dentro
  const nivel = new Map<number, [number, number]>();
  orden.forEach((k, j) => {
    const c = capas[k]!;
    const d = Math.max(...c.barras.map((b) => b.d));
    // En su sitio, o por dentro de las que ya están si se tocan
    const z0 = dentro < 0 ? Math.max(...c.barras.map((b) => b.z)) : Math.min(...c.barras.map((b) => b.z));
    const situar = (grueso: number): { z: number; bajo: string[] } => {
      let h = z0 * dentro - d / 2;
      const bajo: string[] = [];
      // (de fuera adentro: bajar por una puede llevarla a otra)
      for (const i of [...orden.slice(0, j)].sort((a, b) => nivel.get(a)![0] - nivel.get(b)![0])) {
        // Con pendiente, la distancia cambia de una barra a otra: tiene que bastar en la más apartada
        const o = capas[i]!;
        const sesgo = (o.pendiente ?? 0) * alcance(c) + (c.pendiente ?? 0) * alcance(o);
        const [a, b] = [nivel.get(i)![0] - sesgo, nivel.get(i)![1] + sesgo];
        // Por fuera de una más baja, o ya por dentro de ella, no la toca
        if (h + grueso <= a + TOL || h >= b - TOL) continue;
        h = b;
        bajo.push(...capas[i]!.vigas);
      }
      return { z: (h + d / 2) * dentro, bajo };
    };
    let { z, bajo } = situar(d);
    const patas = (z: number) =>
      (["superior", "inferior"] as const).flatMap((x) =>
        e[x].flatMap((o) =>
          o === c
            ? []
            : o.barras.flatMap((b) => {
                if (!b.pata) return [];
                const [dv, dz] = mueve.get(b.id) ?? [0, 0];
                if (b.pata.z[0] + dz >= z - TOL || b.pata.z[1] + dz <= z + TOL) return [];
                return [{ v: deLado([b.pata.p[0] - dv * o.u[1], b.pata.p[1] + dv * o.u[0]], c.u), d: b.d }];
              }),
        ),
      );
    // Una capa inclinada las cruza a distintas alturas: también cuentan las que acaban entre ellas
    const alto = (c.pendiente ?? 0) * Math.max(...[...e.superior, ...e.inferior].map(alcance), 100);
    const verticales = (z: number) => {
      const r = [...e.verticales(z)];
      for (const y of alto > 0 ? [z - alto, z + alto] : []) for (const o of e.verticales(y)) if (!r.some((x) => Math.hypot(x.p[0] - o.p[0], x.p[1] - o.p[1]) < 1)) r.push(o);
      return r;
    };
    const obstaculos = (z: number) => [...verticales(z).map((x) => ({ v: deLado(x.p, c.u), d: x.d })), ...patas(z)].sort((a, b) => a.v - b.v);
    let os = obstaculos(z);
    let p = colocarDeLado(c.barras, os);
    let encima = false;
    if (!p) {
      const y = situar(2 * d);
      const oy = obstaculos(y.z);
      const py = colocarDeLado(c.barras, oy, true);
      if (py?.dentro.size) [z, bajo, os, p, encima] = [y.z, y.bajo, oy, py, true];
    }
    const baja = Math.abs(z - z0);
    nivel.set(k, [z * dentro - d / 2, z * dentro + (encima ? 1.5 : 0.5) * d]);
    const caben = p ? c.barras.length : cuantasCaben(c.barras, os);
    r.push({
      cara,
      vigas: c.vigas,
      u: c.u,
      orden: j,
      baja,
      bajo,
      cabe: !!p,
      encima,
      n: c.barras.length,
      caben,
      // (lo que baja el centro de gravedad de todas)
      ...(p ? {} : { segundaCapa: e.perdida?.(c, cara, baja + (1 - caben / c.barras.length) * (d + Math.max(SEPARACION_LIBRE, d))) ?? null }),
      desvio: p?.desvio ?? 0,
      barras: c.barras.map((b) => ({ id: b.id, d: b.d, s: b.s, v: p?.v.get(b.id) ?? b.v, z: b.z + z - z0 + (p?.dentro.has(b.id) && encima ? dentro * d : 0) })),
      ancho: [Math.min(...c.barras.map((b) => b.lo - b.d / 2)), Math.max(...c.barras.map((b) => b.hi + b.d / 2))],
      perdida: baja > 0.5 || encima ? (e.perdida?.(c, cara, baja + (encima ? d : 0)) ?? null) : null,
    });
    for (const [id, m] of movidas(r.slice(-1), [c])) mueve.set(id, m);
  });
  return r;
}

/** ¿Deja de cumplir por pasar por dentro? Lo que ya no cumplía no es cosa del nudo. */
const falla = (c: CapaColocada) => !!c.perdida && c.perdida.antes <= 1 + 1e-9 && c.perdida.despues > 1 + 1e-9;

/** El mejor orden de una cara. */
function colocarCara(e: EntradaNudo, cara: CaraNudo, antes: Movidas): CapaColocada[] {
  let mejor: { n: number[]; r: CapaColocada[] } | null = null;
  for (const o of permutaciones(e[cara].length).sort((a, b) => a.join().localeCompare(b.join()))) {
    const r = conOrden(e, cara, o, antes);
    const n = [r.filter((c) => !c.cabe).length, r.filter(falla).length, Math.max(0, ...r.map((c) => c.perdida?.despues ?? 0)), r.reduce((t, c) => t + c.baja + (c.encima ? 1 : 0), 0), Math.max(0, ...r.map((c) => c.desvio))];
    const i = mejor ? n.findIndex((x, k) => Math.abs(x - mejor!.n[k]!) > 1e-6) : 0;
    if (!mejor || (i >= 0 && n[i]! < mejor.n[i]!)) mejor = { n, r };
  }
  return mejor?.r ?? [];
}

/** Las veces que se repasan las dos caras: mover una barra mueve su patilla, que cruza la otra cara. */
const REPASOS = 5;

export function revisarNudo(e: EntradaNudo): NudoRevisado {
  const todas = [...e.superior, ...e.inferior];
  let capas: CapaColocada[] = [];
  let mueve: Movidas = new Map();
  for (let k = 0; k < REPASOS; k++) {
    const sup = colocarCara(e, "superior", mueve);
    const inf = colocarCara(e, "inferior", new Map([...mueve, ...movidas(sup, todas)]));
    capas = [...sup, ...inf];
    const ahora = new Map(movidas(capas, todas));
    const quieto = [...ahora].every(([id, [v, z]]) => { const a = mueve.get(id) ?? [0, 0]; return Math.abs(a[0] - v) < 0.5 && Math.abs(a[1] - z) < 0.5; });
    mueve = ahora;
    if (quieto) break;
  }
  return { estado: capas.some((c) => !c.cabe) ? "no-cabe" : capas.some(falla) ? "justa" : "cabe", capas };
}
