/**
 * Paso 2 del compilador: la topología de cada planta (H28, COM-05, COM-06). Decide qué se une con
 * qué y crea los nudos; las barras y los offsets salen después (`piezas.ts`).
 *
 * Regla general: la geometría dibujada no se mueve nunca. Las tolerancias deciden la conectividad
 * y el hueco entre lo dibujado y el nudo se convierte en un offset rígido de la barra. Así las
 * cargas quedan exactamente donde están y el control «sin pérdidas» es exacto.
 *
 * Por planta, en este orden:
 * 1. Pilares: un nudo en su eje. Dos ejes a ≤ ε_snap comparten nudo sólo si uno acaba donde el
 *    otro empieza; si no, es un error.
 * 2. Vértices de vigas dentro de la huella de un pilar (ampliada en ε_snap): al nudo del pilar.
 * 3. Los demás vértices se agrupan a ≤ ε_snap; el nudo es el vértice de menor (x, y) del grupo.
 * 4. Encuentro en T: un nudo de vértice a ≤ ε_snap del interior de otro tramo se lleva a su
 *    proyección sobre ese tramo y lo parte.
 * 5. Viga que pasa por un pilar (su recta a ≤ ε_snap de la huella, con la proyección del eje
 *    dentro del tramo): se parte en el nudo del pilar.
 * 6. Cruces de tramos: un nudo nuevo, o el que ya haya a ≤ ε_snap del cruce.
 * 7. Apoyos y extremos de barras (fase BN): al pilar, al nudo a ≤ ε_snap o partiendo el tramo más
 *    cercano. En una losa o en el eje de un muro los colocan su malla y sus estaciones (C2, C3).
 * 8. Cadenas: los nudos de cada tramo ordenados por su proyección σ sobre la recta del tramo.
 * 9. Comprobaciones: nudos distintos a ≤ ε_snap (error: encuentro ambiguo), uniones con hueco
 *    (aviso con la distancia) y extremos libres a ≤ 3·ε_snap de algo (aviso de casi encuentro).
 */
import { Diagnosticos } from "../motor/diagnosticos.ts";
import type { Pilar, Vec2, Viga } from "./fisico.ts";
import { conPuntoFijo, ejePilar, medidasForma } from "./puntoFijo.ts";
import { cortarTramos, cuerdaHuella, dist, distanciaAHuella, huellaPilar, proyectar, radioHuella, RejillaHash, tramo, type Huella, type Tramo2D } from "./geometria2d.ts";
import { distanciaABorde, distanciaASegmento, puntoEnRegion, type Region } from "./poligonos.ts";

/** A2-34: margen relativo de ε_snap al unir dos pilares apilados, para que a ε_snap justos se unan siempre. */
export const MARGEN_SNAP = 1 + 1e-9;

/** Distancia de un punto a una región (0 dentro). */
export function distanciaARegion(q: Vec2, r: Region): number {
  if (puntoEnRegion(q, r)) return 0;
  return Math.min(distanciaABorde(q, r.contorno), ...r.huecos.map((h) => distanciaABorde(q, h)));
}

/** Distancia de un punto a una polilínea abierta. */
export function distanciaAPolilinea(q: Vec2, p: readonly Vec2[]): number {
  let d = Infinity;
  for (let i = 1; i < p.length; i++) d = Math.min(d, distanciaASegmento(q, p[i - 1]!, p[i]!));
  return d;
}
import type { Contexto, ExtremoC } from "./validar.ts";
import { cotaPlano, TOL_PLANOS } from "./inclinacion.ts";
import { colocarEnElAire, nombreExtremo, puntoDe, type NudosBarras, type Pendiente } from "./nudosBarras.ts";
import { pilarEnRampa, rampaDeTramo } from "./vigasRampa.ts";

export interface PuntoPilar {
  nudo: number;
  /** Huella con la que se unen las vigas de la planta: la del pilar de debajo, o la del de encima. */
  huella: Huella;
  /** Pilares cuyo eje llega al nudo, por id. */
  pilares: string[];
}

export interface NudoT {
  /** Planta (índice de arriba abajo); en un nudo intermedio de un muro, la de la cabeza de su paño. */
  k: number;
  x: number;
  y: number;
  /** Cota de un nudo intermedio de un muro (C3), entre dos plantas; sin ella, la de su planta. */
  z?: number;
  fisicos: Set<string>;
  pilar: PuntoPilar | null;
  /**
   * Fase LI2: nudo de la capa de una rampa (su índice en `ctx.losas`). Los de su malla están en planta
   * en la cota de k, la planta de la rampa, y `inclinarModelo` los baja a su plano; el nudo en que la
   * rampa parte un pilar lleva además su cota (`z`).
   */
  rampa?: number;
  /** Fase MD3: nudo de una barra fuera de las plantas (`nudosBarras.ts`), siempre con su `z`: ni la malla ni el diafragma lo ven. */
  aire?: true;
}

/** Cota de un nudo de la topología. */
export const cotaNudo = (ctx: { cotas: readonly number[] }, nd: NudoT): number => nd.z ?? ctx.cotas[nd.k]!;

export interface TramoViga {
  /** Índice global del tramo (orden canónico: planta, viga por id, tramo). */
  id: number;
  viga: Viga;
  k: number;
  /** Tramo de la polilínea. */
  indice: number;
  t: Tramo2D;
  /** Estación del punto A del tramo a lo largo de la viga. */
  s0: number;
  ini: number;
  fin: number;
  /** Nudos interiores que lo parten. */
  partes: number[];
  /** Nudos del tramo ordenados por σ (proyección sobre la recta del tramo, desde A). */
  cadena: { nudo: number; sigma: number }[];
  /** Fase LI7: la rampa con la que va el tramo (su índice en `ctx.losas`); sin ella, es de la planta. */
  rampa?: number;
}

/**
 * Dónde cae un punto de una planta: en la huella de un pilar (su nudo); si no, sobre una viga a
 * ≤ ε_snap (exacto); si no, en un nudo a ≤ ε_snap.
 */
export type Destino = { tipo: "nudo"; nudo: number } | { tipo: "tramo"; tramo: TramoViga; sigma: number };

export interface Topologia {
  nudos: NudoT[];
  /** Nudo del eje de cada pilar en cada planta: clave `${pilar}@${k}`. */
  nudoPilar: Map<string, number>;
  /** Puntos de pilar de cada nudo. */
  tramosDe: Map<string, TramoViga[]>;
  tramos: TramoViga[];
  apoyoEn: Map<string, number>;
  /** Fase BN: nudo de cada extremo de barra que coloca la topología (`<barra>@inicio`, `<barra>@fin`). */
  extremoEn: Map<string, number>;
  /** Vigas que llegan a cada nudo. */
  vigasEn: Map<number, Set<string>>;
  /**
   * Fase LI2: los nudos en que las rampas parten el tramo de un pilar, por `${pilar}@${k}` (k, la
   * planta de la cabeza del tramo), de abajo arriba; `t`, el espesor de la rampa. MD3: con `barra`, el
   * nudo es de una barra que le llega a media altura, que no lo sujeta.
   */
  partidos: Map<string, { nudo: number; z: number; t: number; barra?: true }[]>;
  /** Fase LI7: el nudo de cada pilar en cada rampa que cruza (`pilarEnRampa`). */
  pilaresRampa: Map<string, number>;
  /** Fase MD3: los nudos que parten las barras y las que descansan en otra pieza. */
  barras: NudosBarras;
  localizar(k: number, P: Vec2): Destino | null;
}

/** Sección del tramo de un pilar con la cabeza en la planta k. */
export function seccionTramo(ctx: Contexto, p: Pilar, k: number): string {
  const id = ctx.plantas[k]!.id;
  return p.tramos?.find((t) => t.planta === id)?.seccion ?? p.seccion;
}

/** Eje en planta del tramo de un pilar con la cabeza en la planta k: el centro de su sección (PF). */
export function ejeTramo(ctx: Contexto, p: Pilar, k: number): Vec2 {
  return conPuntoFijo(p) ? ejePilar(p, medidasForma(ctx.secciones.get(seccionTramo(ctx, p, k))?.huella ?? null)) : [p.x, p.y];
}

/**
 * Eje de un pilar en la planta k, donde va su nudo: el del tramo que llega a ella desde abajo (el que
 * atraviesa el forjado, con su huella) o, en la planta de su base, el del tramo de encima (PF).
 */
export function ejeEnPlanta(ctx: Contexto, p: Pilar, k: number): Vec2 {
  return ejeTramo(ctx, p, k < ctx.planta.get(p.desde)! ? k : k - 1);
}

class UnionFind {
  private readonly padre: number[];
  constructor(n: number) {
    this.padre = Array.from({ length: n }, (_, i) => i);
  }
  raiz(i: number): number {
    while (this.padre[i] !== i) i = this.padre[i] = this.padre[this.padre[i]!]!;
    return i;
  }
  unir(a: number, b: number): void {
    const [ra, rb] = [this.raiz(a), this.raiz(b)];
    if (ra !== rb) this.padre[Math.max(ra, rb)] = Math.min(ra, rb);
  }
}

const cm = (d: number) => `${(d * 100).toFixed(1)} cm`;

export function construirTopologia(ctx: Contexto, diag: Diagnosticos): Topologia {
  const { epsGeom, epsSnap } = ctx.op;
  const lado = Math.max(1, 4 * epsSnap);
  const nudos: NudoT[] = [];
  const nudoPilar = new Map<string, number>();
  const tramos: TramoViga[] = [];
  const tramosDe = new Map<string, TramoViga[]>();
  const apoyoEn = new Map<string, number>();
  const extremoEn = new Map<string, number>();
  const porPlanta = new Map<number, { pilares: PuntoPilar[]; gPilares: RejillaHash; gTramos: RejillaHash; gNudos: RejillaHash; tramos: TramoViga[] }>();
  const hayRampas = ctx.losas.some((l) => l.rampa);
  const partidos: Topologia["partidos"] = new Map();
  const pendientes: Pendiente[] = [];
  const pilaresRampa = new Map<string, number>();

  const nuevoNudo = (k: number, x: number, y: number, pilar: PuntoPilar | null = null): number => {
    nudos.push({ k, x, y, fisicos: new Set(), pilar });
    return nudos.length - 1;
  };
  const P = (n: number): Vec2 => [nudos[n]!.x, nudos[n]!.y];

  // Plantas de abajo arriba (la numeración final la hace el compilador, por cota)
  const plantasUsadas = new Set<number>();
  for (const p of ctx.pilares) for (let k = ctx.planta.get(p.hasta)!; k <= ctx.planta.get(p.desde)!; k++) plantasUsadas.add(k);
  for (const v of ctx.vigas) plantasUsadas.add(ctx.planta.get(v.planta)!);
  for (const a of ctx.apoyos) plantasUsadas.add(ctx.planta.get(a.planta)!);
  for (const x of ctx.extremos) plantasUsadas.add(ctx.planta.get(x.planta)!);

  for (const k of [...plantasUsadas].sort((a, b) => b - a)) {
    const gPilares = new RejillaHash(lado);
    const gTramos = new RejillaHash(lado);
    const gNudos = new RejillaHash(lado);
    const insertarNudo = (n: number) => gNudos.insertar(n, nudos[n]!.x, nudos[n]!.y, nudos[n]!.x, nudos[n]!.y);
    const cerca = (g: RejillaHash, p: Vec2, r: number) => g.buscar(p[0] - r, p[1] - r, p[0] + r, p[1] + r);

    // 1. Pilares
    const puntos: PuntoPilar[] = [];
    const abajoDe = new Map<PuntoPilar, Pilar>();
    const arribaDe = new Map<PuntoPilar, Pilar>();
    const gEjes = new RejillaHash(lado);
    for (const p of ctx.pilares) {
      const kb = ctx.planta.get(p.desde)!;
      const kh = ctx.planta.get(p.hasta)!;
      if (k < kh || k > kb) continue;
      const abajo = k < kb;
      const arriba = k > kh;
      const [x, y] = ejeEnPlanta(ctx, p, k);
      let destino: PuntoPilar | null = null;
      let dmin = Infinity;
      // A2-34: a ε_snap justos (5 cm, una medida redonda), siempre unidos: con un margen relativo de
      // 1e-9, como en `piezas.ts`. Antes decidía el redondeo de la distancia
      const rUnion = epsSnap * MARGEN_SNAP;
      for (const i of cerca(gEjes, [x, y], rUnion)) {
        const pp = puntos[i]!;
        const d = dist([x, y], P(pp.nudo));
        if (d <= rUnion && d < dmin) [destino, dmin] = [pp, d];
      }
      if (destino) {
        if ((abajo && abajoDe.has(destino)) || (arriba && arribaDe.has(destino))) {
          diag.error(
            "topologia/pilares-solapados",
            `Los pilares ${[...destino.pilares, p.id].join(" y ")} coinciden en la planta ${ctx.plantas[k]!.id} y se solapan en altura.`,
            [...destino.pilares, p.id],
          );
          continue;
        }
        if (dmin > epsGeom)
          diag.aviso("topologia/fusion", `El pilar ${p.id} se une al ${destino.pilares[0]} en la planta ${ctx.plantas[k]!.id} con una excentricidad de ${cm(dmin)}.`, [p.id, ...destino.pilares], {
            distancia: dmin,
          });
        destino.pilares.push(p.id);
      } else {
        const pp: PuntoPilar = { nudo: -1, huella: huellaPilar(x, y, p.giro ?? 0, null), pilares: [p.id] };
        pp.nudo = nuevoNudo(k, x, y, pp);
        puntos.push(pp);
        gEjes.insertar(puntos.length - 1, x, y, x, y);
        destino = pp;
      }
      if (abajo) abajoDe.set(destino, p);
      if (arriba) arribaDe.set(destino, p);
      nudoPilar.set(`${p.id}@${k}`, destino.nudo);
      nudos[destino.nudo]!.fisicos.add(p.id);
    }
    // Huella: la del pilar de debajo (las vigas del forjado llegan a su cabeza) o la del de encima
    puntos.forEach((pp, i) => {
      const p = abajoDe.get(pp) ?? arribaDe.get(pp)!;
      const kSeccion = abajoDe.has(pp) ? k : k - 1;
      const [x, y] = ejeTramo(ctx, p, kSeccion);
      pp.huella = huellaPilar(x, y, p.giro ?? 0, ctx.secciones.get(seccionTramo(ctx, p, kSeccion))!.huella);
      const r = radioHuella(pp.huella) + epsSnap;
      gPilares.insertar(i, x - r, y - r, x + r, y + r);
      insertarNudo(pp.nudo);
    });
    const pilarCercano = (Q: Vec2): PuntoPilar | null => {
      let mejor: PuntoPilar | null = null;
      let dmin = Infinity;
      for (const i of cerca(gPilares, Q, 0)) {
        const pp = puntos[i]!;
        if (distanciaAHuella(Q, pp.huella) > epsSnap) continue;
        const d = dist(Q, pp.huella.c);
        if (d < dmin) [mejor, dmin] = [pp, d];
      }
      return mejor;
    };

    // 2 y 3. Vértices de las vigas
    const vigas = ctx.vigas.filter((v) => ctx.planta.get(v.planta) === k);
    const vertices: { viga: Viga; i: number; P: Vec2; nudo: number }[] = [];
    for (const v of vigas) v.puntos.forEach((Q, i) => vertices.push({ viga: v, i, P: Q, nudo: -1 }));
    const libres: number[] = [];
    vertices.forEach((vt, i) => {
      const pp = pilarCercano(vt.P);
      if (pp) vt.nudo = pp.nudo;
      else libres.push(i);
    });
    const uf = new UnionFind(vertices.length);
    const gVert = new RejillaHash(lado);
    for (const i of libres) gVert.insertar(i, vertices[i]!.P[0], vertices[i]!.P[1], vertices[i]!.P[0], vertices[i]!.P[1]);
    for (const i of libres) for (const j of cerca(gVert, vertices[i]!.P, epsSnap)) if (j > i && dist(vertices[i]!.P, vertices[j]!.P) <= epsSnap) uf.unir(i, j);
    const grupos = new Map<number, number[]>();
    for (const i of libres) {
      const r = uf.raiz(i);
      let g = grupos.get(r);
      if (!g) grupos.set(r, (g = []));
      g.push(i);
    }
    const nudosLibres: number[] = [];
    for (const g of [...grupos.values()].sort((a, b) => a[0]! - b[0]!)) {
      // El vértice de menor (x, y): no depende del orden de la entrada
      let rep = vertices[g[0]!]!.P;
      for (const i of g) {
        const Q = vertices[i]!.P;
        if (Q[0] < rep[0] || (Q[0] === rep[0] && Q[1] < rep[1])) rep = Q;
      }
      const n = nuevoNudo(k, rep[0], rep[1]);
      nudosLibres.push(n);
      for (const i of g) vertices[i]!.nudo = n;
    }

    // Tramos de las vigas
    const tramosK: TramoViga[] = [];
    let base = 0;
    for (const v of vigas) {
      let s0 = 0;
      const lista: TramoViga[] = [];
      for (let i = 0; i + 1 < v.puntos.length; i++) {
        const t = tramo(v.puntos[i]!, v.puntos[i + 1]!);
        const tv: TramoViga = { id: tramos.length, viga: v, k, indice: i, t, s0, ini: vertices[base + i]!.nudo, fin: vertices[base + i + 1]!.nudo, partes: [], cadena: [] };
        // LI7: ¿va con una rampa de la planta?
        if (hayRampas) {
          const li = rampaDeTramo(ctx, k, v, t.A, t.B, diag);
          if (li !== undefined) tv.rampa = li;
        }
        s0 += t.len;
        tramos.push(tv);
        tramosK.push(tv);
        lista.push(tv);
        const r = 3 * epsSnap;
        gTramos.insertar(tramosK.length - 1, Math.min(t.A[0], t.B[0]) - r, Math.min(t.A[1], t.B[1]) - r, Math.max(t.A[0], t.B[0]) + r, Math.max(t.A[1], t.B[1]) + r);
      }
      tramosDe.set(v.id, lista);
      base += v.puntos.length;
    }
    const incide = (tv: TramoViga, n: number) => tv.ini === n || tv.fin === n || tv.partes.includes(n);
    const tramosCerca = (Q: Vec2, r: number) => cerca(gTramos, Q, r).map((i) => tramosK[i]!);

    // 4. Encuentros en T
    for (const n of nudosLibres) {
      const Q = P(n);
      let mejor: { tv: TramoViga; sigma: number; d: number } | null = null;
      for (const tv of tramosCerca(Q, epsSnap)) {
        if (incide(tv, n)) continue;
        const { sigma, d } = proyectar(Q, tv.t);
        if (d <= epsSnap && sigma > epsSnap && sigma < tv.t.len - epsSnap && (!mejor || d < mejor.d)) mejor = { tv, sigma, d };
      }
      if (!mejor) continue;
      const A = mejor.tv.t.A;
      const u = mejor.tv.t.u;
      nudos[n]!.x = A[0] + mejor.sigma * u[0];
      nudos[n]!.y = A[1] + mejor.sigma * u[1];
      mejor.tv.partes.push(n);
    }
    for (const n of nudosLibres) insertarNudo(n);

    // 5. Vigas que pasan por un pilar
    for (const pp of puntos) {
      const c = pp.huella.c;
      for (const tv of tramosCerca(c, radioHuella(pp.huella) + 3 * epsSnap)) {
        if (incide(tv, pp.nudo)) continue;
        const { sigma, d } = proyectar(c, tv.t);
        if (!(sigma > epsGeom && sigma < tv.t.len - epsGeom)) continue;
        // Distancia de la recta a la huella: la del eje menos el semiancho de la huella en la normal
        const nrm: Vec2 = [-tv.t.u[1], tv.t.u[0]];
        const f = pp.huella.forma;
        const semi = !f ? 0 : f.tipo === "circulo" ? f.D / 2 : (f.h / 2) * Math.abs(nrm[0] * pp.huella.ez[0] + nrm[1] * pp.huella.ez[1]) + (f.b / 2) * Math.abs(nrm[0] * pp.huella.ey[0] + nrm[1] * pp.huella.ey[1]);
        if (d - semi <= epsSnap) {
          tv.partes.push(pp.nudo);
          // Sin tocar la huella, la unión es una fusión a ε_snap como las demás: se avisa (A2-8;
          // antes, un centímetro de dibujo decidía en silencio si el pilar apoyaba la viga)
          if (d - semi > epsGeom)
            diag.aviso("topologia/fusion", `La viga ${tv.viga.id} pasa a ${cm(d - semi)} del pilar ${pp.pilares[0]} sin tocarlo y se une a él, con un brazo rígido.`, [tv.viga.id, pp.pilares[0]!], { distancia: d - semi });
        } else if (d - semi <= 3 * epsSnap)
          diag.aviso("topologia/casi-encuentro", `La viga ${tv.viga.id} pasa a ${cm(d - semi)} del pilar ${pp.pilares[0]} sin unirse a él.`, [tv.viga.id, pp.pilares[0]!], {
            distancia: d - semi,
          });
      }
    }

    // 6. Cruces
    const huellas = puntos.map((pp) => pp.huella);
    for (let a = 0; a < tramosK.length; a++) {
      const p = tramosK[a]!;
      const { A, B } = p.t;
      const candidatos = gTramos.buscar(Math.min(A[0], B[0]), Math.min(A[1], B[1]), Math.max(A[0], B[0]), Math.max(A[1], B[1]));
      for (const b of candidatos) {
        if (b <= a) continue;
        const q = tramosK[b]!;
        // LI7: una viga de una rampa y una de la planta (o de otra rampa) no se tocan aunque coincidan en planta
        if (p.rampa !== q.rampa) continue;
        // Solape (aunque compartan nudos: una viga dibujada encima de otra se une a ella en T)
        const sol = Math.max(solape(p.t, q.t, epsSnap, huellas), solape(q.t, p.t, epsSnap, huellas));
        if (sol > epsSnap) {
          diag.error("topologia/vigas-solapadas", `Las vigas ${p.viga.id} y ${q.viga.id} se solapan a lo largo de ${sol.toPrecision(3)} m en la planta ${ctx.plantas[k]!.id}.`, [p.viga.id, q.viga.id]);
          continue;
        }
        const comunes = [p.ini, p.fin, ...p.partes].filter((n) => incide(q, n));
        if (comunes.length) continue;
        const c = cortarTramos(p.t, q.t);
        if (!c) continue;
        if (!(c.sp > epsGeom && c.sp < p.t.len - epsGeom && c.sq > epsGeom && c.sq < q.t.len - epsGeom)) continue;
        const X: Vec2 = [A[0] + c.sp * p.t.u[0], A[1] + c.sp * p.t.u[1]];
        if (pilarCercano(X)) continue;
        let n = -1;
        let dmin = Infinity;
        for (const m of cerca(gNudos, X, epsSnap)) {
          const d = dist(X, P(m));
          if (d <= epsSnap && d < dmin && !nudos[m]!.pilar) [n, dmin] = [m, d];
        }
        if (n < 0) {
          n = nuevoNudo(k, X[0], X[1]);
          insertarNudo(n);
        } else if (dmin > epsGeom) {
          diag.aviso("topologia/fusion", `El cruce de las vigas ${p.viga.id} y ${q.viga.id} se une a un nudo a ${cm(dmin)}, con brazos rígidos.`, [p.viga.id, q.viga.id], { distancia: dmin });
        }
        if (!incide(p, n)) p.partes.push(n);
        if (!incide(q, n)) q.partes.push(n);
      }
    }

    // 7. Apoyos y extremos de barras (fase BN)
    const unibles = [
      ...ctx.apoyos.map((ap) => ({ id: ap.id, fisico: ap.id, planta: ap.planta, x: ap.x, y: ap.y, en: apoyoEn, barra: false, extremo: undefined as ExtremoC | undefined })),
      ...ctx.extremos.flatMap((x) => (x.aire === undefined ? [{ id: x.id, fisico: x.barra, planta: x.planta, x: x.x, y: x.y, en: extremoEn, barra: true, extremo: x as ExtremoC | undefined }] : [])),
    ];
    for (const ap of unibles) {
      if (ctx.planta.get(ap.planta) !== k) continue;
      const Q: Vec2 = [ap.x, ap.y];
      let n = pilarCercano(Q)?.nudo ?? -1;
      if (n < 0) {
        let dmin = Infinity;
        for (const m of cerca(gNudos, Q, epsSnap)) {
          const d = dist(Q, P(m));
          if (d <= epsSnap && d < dmin) [n, dmin] = [m, d];
        }
      }
      if (n < 0) {
        let mejor: { tv: TramoViga; sigma: number; d: number } | null = null;
        for (const tv of tramosCerca(Q, epsSnap)) {
          const { sigma, d } = proyectar(Q, tv.t);
          if (d <= epsSnap && sigma > epsGeom && sigma < tv.t.len - epsGeom && (!mejor || d < mejor.d)) mejor = { tv, sigma, d };
        }
        if (mejor) {
          n = nuevoNudo(k, mejor.tv.t.A[0] + mejor.sigma * mejor.tv.t.u[0], mejor.tv.t.A[1] + mejor.sigma * mejor.tv.t.u[1]);
          insertarNudo(n);
          mejor.tv.partes.push(n);
        }
      }
      if (n < 0) {
        // En una losa lo coloca su malla (C2); en el eje de un muro, sus estaciones (C3)
        if (ctx.losas.some((l) => ctx.planta.get(l.losa.planta) === k && (puntoEnRegion(Q, l.region) || distanciaARegion(Q, l.region) <= epsSnap))) continue;
        if (ctx.muros.some((w) => k >= w.kh && k <= w.kb && distanciaAPolilinea(Q, w.muro.puntos) <= 2 * epsSnap)) continue;
        // MD3: si no hay nada en la planta, puede ser el sitio de otra barra (`colocarEnElAire`)
        const { extremo } = ap;
        pendientes.push({ id: ap.id, fisico: ap.fisico, planta: ap.planta, P: [ap.x, ap.y, ctx.cotas[k]! + (extremo?.dz ?? 0)], ...(extremo ? { extremo } : {}) });
        continue;
      }
      const d = dist(Q, P(n));
      if (d > epsGeom && !nudos[n]!.pilar) diag.aviso("topologia/fusion", `${ap.extremo ? nombreExtremo(ap.extremo) : `El apoyo ${ap.id}`} se lleva ${cm(d)} hasta el nudo más cercano.`, [ap.fisico], { distancia: d });
      ap.en.set(ap.id, n);
      nudos[n]!.fisicos.add(ap.fisico);
    }

    // 8. Cadenas
    for (const tv of tramosK) ordenarCadena(ctx, nudos, tv, diag);
    porPlanta.set(k, { pilares: puntos, gPilares, gTramos, gNudos, tramos: tramosK });

    // 9. Comprobaciones
    const nudosK = nudos.map((_, i) => i).filter((i) => nudos[i]!.k === k);
    for (const n of nudosK) {
      for (const m of cerca(gNudos, P(n), epsSnap)) {
        if (m <= n) continue;
        const d = dist(P(n), P(m));
        if (d <= epsSnap) {
          const ids = [...new Set([...nudos[n]!.fisicos, ...nudos[m]!.fisicos])];
          diag.error(
            "topologia/nudos-proximos",
            `En la planta ${ctx.plantas[k]!.id} quedan dos nudos a ${cm(d)} (de ${ids.join(", ")}): el encuentro es ambiguo; ajuste la geometría para que se toquen o se separen más de ${cm(epsSnap)}.`,
            ids,
            { distancia: d },
          );
        }
      }
    }
    // Uniones con hueco: vértice dibujado → nudo (en un pilar, la distancia a su huella)
    for (const vt of vertices) {
      const nd = nudos[vt.nudo]!;
      const d = nd.pilar ? distanciaAHuella(vt.P, nd.pilar.huella) : dist(vt.P, [nd.x, nd.y]);
      if (d > epsGeom) {
        const con = nd.pilar ? `el pilar ${nd.pilar.pilares[0]}` : `el nudo de ${[...nd.fisicos].filter((f) => f !== vt.viga.id).join(", ") || "otra viga"}`;
        diag.aviso("topologia/fusion", `El punto ${vt.i + 1} de la viga ${vt.viga.id} se une a ${con} a ${cm(d)}, con un brazo rígido.`, [vt.viga.id, ...nd.fisicos], { distancia: d });
      }
    }
    // Extremos libres (voladizos) cerca de algo: casi encuentro
    const usos = new Map<number, number>();
    for (const tv of tramosK) for (const { nudo } of tv.cadena) usos.set(nudo, (usos.get(nudo) ?? 0) + 1);
    for (const vt of vertices) {
      const n = vt.nudo;
      if (nudos[n]!.pilar || usos.get(n) !== 1 || [...apoyoEn.values()].includes(n) || [...extremoEn.values()].includes(n)) continue;
      const Q = vt.P;
      const r = 3 * epsSnap;
      // Un pilar al que la propia viga ya se une (pasa por él) no cuenta
      const propios = new Set((tramosDe.get(vt.viga.id) ?? []).flatMap((tv) => tv.cadena.map((c) => c.nudo)));
      const cerca1 = puntos.find((pp) => distanciaAHuella(Q, pp.huella) <= r && !propios.has(pp.nudo));
      const cerca2 = tramosCerca(Q, r).find((tv) => {
        if (incide(tv, n)) return false;
        const { sigma, d } = proyectar(Q, tv.t);
        return d <= r && sigma >= -r && sigma <= tv.t.len + r;
      });
      const otro = cerca1 ? `el pilar ${cerca1.pilares[0]}` : cerca2 ? `la viga ${cerca2.viga.id}` : null;
      if (otro) diag.aviso("topologia/casi-encuentro", `El extremo de la viga ${vt.viga.id} queda a menos de ${cm(r)} de ${otro} sin unirse.`, [vt.viga.id, cerca1?.pilares[0] ?? cerca2!.viga.id]);
    }
  }

  const localizar = (k: number, Q: Vec2): Destino | null => {
    const pk = porPlanta.get(k);
    if (!pk) return null;
    let mejorPilar: PuntoPilar | null = null;
    let dp = Infinity;
    for (const i of pk.gPilares.buscar(Q[0], Q[1], Q[0], Q[1])) {
      const pp = pk.pilares[i]!;
      if (distanciaAHuella(Q, pp.huella) > epsSnap) continue;
      const d = dist(Q, pp.huella.c);
      if (d < dp) [mejorPilar, dp] = [pp, d];
    }
    if (mejorPilar) return { tipo: "nudo", nudo: mejorPilar.nudo };
    // Sobre una viga antes que en un nudo cercano: así la carga queda donde está (exacta)
    let mejor: { tv: TramoViga; sigma: number; d: number } | null = null;
    for (const i of pk.gTramos.buscar(Q[0] - epsSnap, Q[1] - epsSnap, Q[0] + epsSnap, Q[1] + epsSnap)) {
      const tv = pk.tramos[i]!;
      const { sigma, d } = proyectar(Q, tv.t);
      if (d <= epsSnap && sigma >= 0 && sigma <= tv.t.len && (!mejor || d < mejor.d)) mejor = { tv, sigma, d };
    }
    if (mejor) return { tipo: "tramo", tramo: mejor.tv, sigma: mejor.sigma };
    let n = -1;
    let dn = Infinity;
    for (const m of pk.gNudos.buscar(Q[0] - epsSnap, Q[1] - epsSnap, Q[0] + epsSnap, Q[1] + epsSnap)) {
      const d = dist(Q, P(m));
      if (d <= epsSnap && d < dn) [n, dn] = [m, d];
    }
    return n >= 0 ? { tipo: "nudo", nudo: n } : null;
  };

  // LI9: el extremo de una barra dibujado en la planta de una rampa, sobre un pilar que la rampa cruza,
  // va al nudo del pilar en la rampa (la barra nace en la grada); `nivel: "planta"` lo deja en la cota.
  // Primero dejan todos el nudo de la planta (para decidir si la cabeza de un pilar queda sola, LI9)
  {
    const tr = { nudos, nudoPilar, tramos, partidos, pilaresRampa };
    const rampasDe = (k: number) => ctx.losas.flatMap((lc, li) => (lc.rampa && ctx.planta.get(lc.losa.planta) === k ? [li] : []));
    const cand = ctx.extremos.flatMap((x) => {
      const n = extremoEn.get(x.id);
      if (x.nivel === "planta" || n === undefined || !nudos[n]!.pilar) return [];
      const rs = rampasDe(ctx.planta.get(x.planta)!);
      return rs.length ? [{ x, n, rs }] : [];
    });
    const enNudo = (barra: string, n: number) => [...extremoEn].some(([id, m]) => m === n && ctx.extremos.find((y) => y.id === id)!.barra === barra);
    for (const { x, n } of cand) nudos[n]!.fisicos.delete(x.barra);
    for (const { x, n, rs } of cand) {
      let m = n;
      for (const li of rs)
        for (const id of nudos[n]!.pilar!.pilares) {
          const r = pilarEnRampa(ctx, tr, li, ctx.pilares.find((p) => p.id === id)!);
          if (r && r.toca && r.nudo >= 0 && m === n) m = r.nudo;
        }
      extremoEn.set(x.id, m);
    }
    // (después de moverlos todos: una barra con otro extremo que se queda en el nudo sigue siendo suya)
    for (const { x } of cand) nudos[extremoEn.get(x.id)!]!.fisicos.add(x.barra);
    for (const x of ctx.extremos) if (x.nivel === "planta" && extremoEn.has(x.id) && enNudo(x.barra, extremoEn.get(x.id)!)) nudos[extremoEn.get(x.id)!]!.fisicos.add(x.barra);
  }

  // LI7: las vigas que van con una rampa dejan los nudos de la planta
  const dejados = new Set<number>();
  if (tramos.some((tv) => tv.rampa !== undefined)) {
    for (const li of [...new Set(tramos.flatMap((tv) => (tv.rampa !== undefined ? [tv.rampa] : [])))].sort((a, b) => a - b)) {
      const lc = ctx.losas[li]!;
      const k = ctx.planta.get(lc.losa.planta)!;
      const [zk, zd] = [ctx.cotas[k]!, ctx.cotas[k + 1]!];
      const suyos = tramos.filter((tv) => tv.rampa === li);
      if (!suyos.length) continue;
      const otros = new Set<number>();
      for (const tv of tramos) if (tv.k === k && tv.rampa !== li) for (const n of [tv.ini, tv.fin, ...tv.partes]) otros.add(n);
      /** El nudo de la planta de debajo en el punto Q: el de un pilar, uno a ≤ ε_snap, uno nuevo que parte una viga, o uno suelto. */
      const enPlantaDeDebajo = (Q: Vec2): number => {
        const kp = k + 1;
        const pk = porPlanta.get(kp);
        if (!pk) return nuevoNudo(kp, Q[0], Q[1]);
        const d = localizar(kp, Q);
        if (d?.tipo === "nudo") return d.nudo;
        let n = -1;
        let dn = Infinity;
        for (const m of pk.gNudos.buscar(Q[0] - epsSnap, Q[1] - epsSnap, Q[0] + epsSnap, Q[1] + epsSnap)) {
          const dm = dist(Q, P(m));
          if (dm <= epsSnap && dm < dn) [n, dn] = [m, dm];
        }
        if (n >= 0) return n;
        if (d?.tipo === "tramo") {
          const { A, u } = d.tramo.t;
          n = nuevoNudo(kp, A[0] + d.sigma * u[0], A[1] + d.sigma * u[1]);
          d.tramo.partes.push(n);
          ordenarCadena(ctx, nudos, d.tramo, diag);
        } else n = nuevoNudo(kp, Q[0], Q[1]);
        pk.gNudos.insertar(n, nudos[n]!.x, nudos[n]!.y, nudos[n]!.x, nudos[n]!.y);
        return n;
      };
      const destino = new Map<number, number>();
      /** El nudo de la capa de la rampa que hace de n; -1 si n era de una viga de la planta que sólo la toca. */
      const mover = (n: number, extremo: boolean): number => {
        const ya = destino.get(n);
        if (ya !== undefined) return ya;
        const nd = nudos[n]!;
        let m = -2;
        if (nd.pilar) {
          // El pilar que la rampa cruza bajo el nudo: su nudo en ella (el intermedio, o el de una de las dos plantas)
          for (const id of nd.pilar.pilares) {
            const r = pilarEnRampa(ctx, { nudos, nudoPilar, tramos, partidos, pilaresRampa }, li, ctx.pilares.find((p) => p.id === id)!, true);
            if (r && r.nudo >= 0 && m < 0) m = r.nudo;
          }
        }
        if (m < 0) {
          const z = cotaPlano(lc.plano!, nd.x, nd.y);
          if (Math.abs(z - zk) <= TOL_PLANOS) m = n;
          else if (Math.abs(z - zd) <= TOL_PLANOS) m = enPlantaDeDebajo([nd.x, nd.y]);
          else if (otros.has(n)) {
            if (!extremo) m = -1;
            else {
              nudos.push({ k, x: nd.x, y: nd.y, fisicos: new Set(), pilar: null, rampa: li });
              m = nudos.length - 1;
            }
          } else {
            nd.rampa = li;
            m = n;
          }
        }
        if (m !== -1) destino.set(n, m);
        return m;
      };
      // Primero los extremos (un nudo compartido con la planta se desdobla); después, lo que los parte
      for (const tv of suyos) {
        tv.ini = mover(tv.ini, true);
        tv.fin = mover(tv.fin, true);
      }
      for (const tv of suyos) {
        tv.partes = tv.partes.map((n) => destino.get(n) ?? mover(n, false)).filter((n) => n >= 0);
        ordenarCadena(ctx, nudos, tv, diag);
      }
      // Los nudos que dejan ya no son de sus vigas
      for (const [n, m] of destino) {
        if (n === m) continue;
        dejados.add(n);
        for (const id of new Set(suyos.map((tv) => tv.viga.id))) {
          if (!tramos.some((tv) => tv.viga.id === id && (tv.ini === n || tv.fin === n || tv.partes.includes(n)))) nudos[n]!.fisicos.delete(id);
        }
      }
    }
  }

  // Los nudos que se han quedado sin nada (el punto de una viga en el lado bajo de la rampa, que ahora
  // es de la planta de debajo) se quitan, y los demás se renumeran
  if (dejados.size) {
    const vivos = new Set<number>([...nudoPilar.values(), ...apoyoEn.values(), ...extremoEn.values(), ...pilaresRampa.values()]);
    for (const l of partidos.values()) for (const x of l) vivos.add(x.nudo);
    for (const tv of tramos) for (const n of [tv.ini, tv.fin, ...tv.partes]) vivos.add(n);
    const fuera = [...dejados].filter((n) => !vivos.has(n) && !nudos[n]!.pilar && nudos[n]!.fisicos.size === 0);
    if (fuera.length) {
      const quita = new Set(fuera);
      const nuevo = new Int32Array(nudos.length).fill(-1);
      let c = 0;
      nudos.forEach((_, n) => !quita.has(n) && (nuevo[n] = c++));
      const f = (n: number) => nuevo[n]!;
      for (let n = nudos.length - 1; n >= 0; n--) if (quita.has(n)) nudos.splice(n, 1);
      for (const nd of nudos) if (nd.pilar) nd.pilar.nudo = f(nd.pilar.nudo);
      for (const m of [nudoPilar, apoyoEn, extremoEn, pilaresRampa]) for (const [id, n] of m) m.set(id, f(n));
      for (const l of partidos.values()) for (const x of l) x.nudo = f(x.nudo);
      for (const tv of tramos) {
        [tv.ini, tv.fin] = [f(tv.ini), f(tv.fin)];
        tv.partes = tv.partes.map(f);
        for (const x of tv.cadena) x.nudo = f(x.nudo);
      }
      for (const pk of porPlanta.values()) pk.gNudos.renumerar(f);
    }
  }

  // MD3: los extremos a media altura y los que descansan en otra barra
  for (const x of ctx.extremos) if (x.aire !== undefined) pendientes.push({ id: x.id, fisico: x.barra, planta: x.planta, P: puntoDe(ctx, x), extremo: x });
  const deBarras = diag.hayErrores ? { cadenas: new Map(), articulaciones: [] } : colocarEnElAire(ctx, { nudos, nudoPilar, tramosDe, tramos, apoyoEn, extremoEn, partidos, pilaresRampa }, pendientes, diag);

  const vigasEn = new Map<number, Set<string>>();
  for (const tv of tramos) {
    for (const { nudo } of tv.cadena) {
      let s = vigasEn.get(nudo);
      if (!s) vigasEn.set(nudo, (s = new Set()));
      s.add(tv.viga.id);
    }
  }

  return { nudos, nudoPilar, tramosDe, tramos, apoyoEn, extremoEn, vigasEn, partidos, pilaresRampa, barras: deBarras, localizar };
}

/**
 * Longitud que comparten dos tramos casi colineales fuera de las huellas de los pilares (dentro de
 * un pilar se solapan dos vigas dibujadas hasta su cara lejana, y no importa): si los dos extremos
 * de q están a ≤ ε de la recta de p, la de sus proyecciones dentro de p; si no, 0.
 */
function solape(p: Tramo2D, q: Tramo2D, eps: number, huellas: readonly Huella[]): number {
  const a = proyectar(q.A, p);
  const b = proyectar(q.B, p);
  if (a.d > eps || b.d > eps) return 0;
  const lo = Math.max(0, Math.min(a.sigma, b.sigma));
  const hi = Math.min(p.len, Math.max(a.sigma, b.sigma));
  if (!(hi - lo > eps)) return 0;
  let dentro = 0;
  for (const h of huellas) {
    const c = cuerdaHuella(p.A, p.u, h);
    if (c) dentro += Math.max(0, Math.min(hi, c[1]) - Math.max(lo, c[0]));
  }
  return hi - lo - dentro;
}

/**
 * Cadena de un tramo: sus nudos (extremos y los que lo parten) ordenados por su proyección σ sobre
 * la recta del tramo. Dos nudos en el mismo σ son un encuentro ambiguo (error). La usan la
 * topología (paso 8) y las losas, al añadir los nudos de la malla sobre el eje de la viga (C2).
 */
export function ordenarCadena(ctx: Contexto, nudos: NudoT[], tv: TramoViga, diag: Diagnosticos): void {
  const unicos = [...new Set([tv.ini, tv.fin, ...tv.partes])];
  tv.cadena = unicos.map((n) => ({ nudo: n, sigma: proyectar([nudos[n]!.x, nudos[n]!.y], tv.t).sigma })).sort((a, b) => a.sigma - b.sigma || a.nudo - b.nudo);
  for (let i = 1; i < tv.cadena.length; i++) {
    if (!(tv.cadena[i]!.sigma - tv.cadena[i - 1]!.sigma > ctx.op.epsGeom)) {
      diag.error(
        "topologia/tramo-degenerado",
        `La viga ${tv.viga.id} tiene dos nudos en el mismo punto de su tramo ${tv.indice + 1} (planta ${ctx.plantas[tv.k]!.id}): el encuentro es ambiguo.`,
        [tv.viga.id, ...nudos[tv.cadena[i]!.nudo]!.fisicos],
      );
      break;
    }
  }
  for (const { nudo } of tv.cadena) nudos[nudo]!.fisicos.add(tv.viga.id);
}

/**
 * Cuerda de la recta de un tramo dentro de la huella de un pilar, en σ del tramo. Con el eje por la cara
 * del pilar (a ≤ ε_geom), dentro (A2-51, decisión del usuario): antes, la zona rígida de ese extremo era
 * 0 o la de la cara según el redondeo (en un 40 × 40 con el punto fijo en la mitad de un lado, el
 * momento de la viga en el apoyo cambiaba un 3,9 % al trasladar la planta).
 */
export function cuerdaEnTramo(tv: TramoViga, pp: PuntoPilar, epsGeom: number): [number, number] | null {
  return cuerdaHuella(tv.t.A, tv.t.u, pp.huella, epsGeom, true);
}
