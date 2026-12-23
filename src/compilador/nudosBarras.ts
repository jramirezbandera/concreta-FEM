/**
 * Fase MD3 (`docs/fem3d/madera.md` §8): las barras que no acaban en una planta. Un extremo a media altura
 * (`dz`) y uno que descansa en otra barra; y las barras que descansan en lo que cruzan (`descansa`).
 *
 * Qué se une con qué, siempre a ≤ ε_snap y sin mover lo dibujado (el hueco es un brazo rígido):
 * 1. Lo de la planta va delante (`topologia.ts`, paso 7): un pilar, un nudo, una viga, una losa o un muro.
 *    Un extremo con `dz` que queda a ≤ ε_snap de la cota de otra planta es de esa planta.
 * 2. Un extremo a media altura en la huella de un pilar lo parte en un nudo en su eje. No sujeta su
 *    pandeo: el tramo se comprueba entero.
 * 3. Los demás (y los apoyos puntuales sin otro destino) se agrupan por su sitio. Si por él pasa otra
 *    barra, se parte ahí: descansan en ella. Si no, los que coinciden comparten un nudo (dos pares en su
 *    cumbre). Uno solo, en el aire, es un error.
 * 4. Dos barras que sólo se cruzan no se tocan (una cruz de arriostramiento), salvo que una `descansa`:
 *    entonces sigue continua y se une a lo que cruza por una articulación (`Restriccion`), que le pasa
 *    su peso y no su flexión. En una sólo a tracción no descansa. Con ella puede además volar más allá de su último apoyo (un alero).
 */
import type { Diagnosticos } from "../motor/diagnosticos.ts";
import type { Vec3 } from "../motor/modelo.ts";
import type { Vec2, Viga } from "./fisico.ts";
import { cortarTramos, cuerdaHuella, dist, distanciaAHuella, huellaPilar, proyectar, tramo } from "./geometria2d.ts";
import { ejeTramo, seccionTramo, type NudoT, type Topologia } from "./topologia.ts";
import type { Contexto, ExtremoC } from "./validar.ts";

/** El eje de una barra tal como se dibuja: de su inicio a su fin, con sus `dz`. */
export interface EjeBarraC {
  A: Vec3;
  B: Vec3;
  /** Unitario, de A a B. */
  u: Vec3;
  L: number;
}

export interface Articulacion {
  barra: string;
  /** Nudos de la topología: el de lo que sostiene y el de la barra que descansa, que gira libre salvo alrededor de su eje. */
  maestro: number;
  esclavo: number;
  eje: Vec3;
}

export interface NudosBarras {
  /** Los nudos que parten cada barra por dentro, por su distancia al inicio. */
  cadenas: Map<string, { nudo: number; sigma: number }[]>;
  articulaciones: Articulacion[];
}

/** Un punto sin sitio en su planta: el extremo de una barra o un apoyo puntual. */
export interface Pendiente {
  id: string;
  fisico: string;
  planta: string;
  P: Vec3;
  /** La barra, si es un extremo; sin ella, un apoyo. */
  extremo?: ExtremoC;
}

export const ejeBarraC = (A: Vec3, B: Vec3): EjeBarraC => {
  const d: Vec3 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
  const L = Math.hypot(d[0], d[1], d[2]);
  return { A, B, u: [d[0] / L, d[1] / L, d[2] / L], L };
};

export const enEje = (e: EjeBarraC, s: number): Vec3 => [e.A[0] + s * e.u[0], e.A[1] + s * e.u[1], e.A[2] + s * e.u[2]];
const dist3 = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const punto3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Desde qué hueco se avisa de una unión con una barra o en el aire, m. */
const HUECO_AVISO = 0.01;
const cm = (d: number) => `${(d * 100).toFixed(1)} cm`;

/** Proyección de P sobre el eje: su σ (sin recortar) y su distancia a la recta. */
function sobreEje(P: Vec3, e: EjeBarraC): { sigma: number; d: number } {
  const sigma = punto3([P[0] - e.A[0], P[1] - e.A[1], P[2] - e.A[2]], e.u);
  return { sigma, d: dist3(P, enEje(e, sigma)) };
}

/** Los puntos en que se acercan más dos ejes que no son paralelos, o null. */
export function cruceEjes(p: EjeBarraC, q: EjeBarraC): { sp: number; sq: number; d: number } | null {
  const c = punto3(p.u, q.u);
  const den = 1 - c * c;
  if (den < 1e-8) return null;
  const w: Vec3 = [p.A[0] - q.A[0], p.A[1] - q.A[1], p.A[2] - q.A[2]];
  const [a, b] = [punto3(p.u, w), punto3(q.u, w)];
  const [sp, sq] = [(c * b - a) / den, (b - c * a) / den];
  return { sp, sq, d: dist3(enEje(p, sp), enEje(q, sq)) };
}

/** «El inicio de la barra C3», «La barra C3, al pasar». */
export const nombreExtremo = (x: ExtremoC): string => (x.lado === "paso" ? `La barra ${x.barra}, al pasar,` : `El ${x.lado} de la barra ${x.barra}`);

/** Lo que hace falta para saber dónde cruza una barra lo de cada planta. */
interface DatosPasos {
  epsGeom: number;
  epsSnap: number;
  plantas: readonly { id: string }[];
  cotas: readonly number[];
  vigas: readonly Viga[];
  muros: readonly { muro: { puntos: readonly Vec2[] }; kb: number; kh: number }[];
  planta: ReadonlyMap<string, number>;
  /** Huella de cada pilar con nudo en la planta k. */
  huellas(k: number): ReturnType<typeof huellaPilar>[];
}

/**
 * Los puntos en que una barra que `descansa` pasa por una viga, un muro o la cabeza de un pilar de una
 * planta, como extremos «paso» (los coloca la topología, como los demás). Una barra inclinada corta cada
 * planta en un punto; una que va en el plano de una planta, todo lo que cruza en ella.
 */
export function pasosPlanta(id: string, e: EjeBarraC, d: DatosPasos): ExtremoC[] {
  const { epsSnap } = d;
  const r: { x: number; y: number; k: number; s: number; dz: number }[] = [];
  const poner = (k: number, s: number) => {
    if (!(s > epsSnap && s < e.L - epsSnap)) return;
    const P = enEje(e, s);
    const dz = P[2] - d.cotas[k]!;
    if (Math.abs(dz) > epsSnap || r.some((x) => x.k === k && Math.abs(x.s - s) <= epsSnap)) return;
    r.push({ x: P[0], y: P[1], k, s, dz: Math.abs(dz) <= d.epsGeom ? 0 : dz });
  };
  d.cotas.forEach((z, k) => {
    if (!Number.isFinite(z)) return;
    const vigas = d.vigas.filter((v) => d.planta.get(v.planta) === k);
    const muros = d.muros.filter((w) => k >= w.kh && k <= w.kb);
    const segmentos = [...vigas.map((v) => v.puntos), ...muros.map((w) => w.muro.puntos)].flatMap((p) => p.slice(1).map((q, i) => tramo(p[i]!, q)));
    if (Math.max(Math.abs(e.A[2] - z), Math.abs(e.B[2] - z)) <= epsSnap) {
      // En el plano de la planta: los cruces en planta con cada tramo, y los pilares por los que pasa
      const t = tramo([e.A[0], e.A[1]], [e.B[0], e.B[1]]);
      for (const h of d.huellas(k)) {
        const { sigma, d: dp } = proyectar(h.c, t);
        if (dp <= epsSnap || cuerdaHuella(t.A, t.u, h)) poner(k, (sigma / t.len) * e.L);
      }
      for (const q of segmentos) {
        const c = cortarTramos(t, q);
        if (c && c.sq >= -epsSnap && c.sq <= q.len + epsSnap) poner(k, (c.sp / t.len) * e.L);
      }
      return;
    }
    if (Math.abs(e.u[2]) < 1e-12) return;
    const s = (z - e.A[2]) / e.u[2];
    if (!(s > epsSnap && s < e.L - epsSnap)) return;
    const Q = enEje(e, s);
    const q: Vec2 = [Q[0], Q[1]];
    if (d.huellas(k).some((h) => distanciaAHuella(q, h) <= epsSnap)) return poner(k, s);
    // Sobre una viga o un muro: donde su eje pasa por encima (la barra, casi vertical o no, corta el plano aquí)
    if (segmentos.some((t) => {
      const p = proyectar(q, t);
      return p.d <= epsSnap && p.sigma >= -epsSnap && p.sigma <= t.len + epsSnap;
    }))
      poner(k, s);
  });
  return r.sort((a, b) => a.s - b.s).map((x, i) => ({ id: `${id}@paso${i + 1}`, barra: id, lado: "paso", planta: d.plantas[x.k]!.id, x: x.x, y: x.y, sigma: x.s, ...(x.dz ? { dz: x.dz } : {}) }));
}

/** Nudo de `barra` en la estación σ: uno suyo a ≤ ε, o null. */
function nudoEn(cadena: readonly { nudo: number; sigma: number }[] | undefined, s: number, eps: number): number | null {
  let r: number | null = null;
  let dmin = eps;
  for (const x of cadena ?? []) if (Math.abs(x.sigma - s) <= dmin) [r, dmin] = [x.nudo, Math.abs(x.sigma - s)];
  return r;
}

/**
 * Une el nudo propio de `barra` en σ (uno suyo, o uno nuevo sobre su eje) con `maestro` por una
 * articulación. Si el suyo ya cuelga de otra pieza (la barra pasa por el cruce de dos), cuelga `maestro`
 * de él. false si no se puede (los dos cuelgan ya de algo).
 */
export function articular(ctx: Contexto, nudos: NudoT[], nb: NudosBarras, barra: string, sigma: number, maestro: number): boolean {
  const e = ctx.ejesBarras.get(barra)!;
  let c = nb.cadenas.get(barra);
  if (!c) nb.cadenas.set(barra, (c = []));
  let propio = nudoEn(c, sigma, ctx.op.epsSnap);
  if (propio === null) {
    propio = nudoAire(ctx, nudos, enEje(e, sigma), [barra]);
    c.push({ nudo: propio, sigma });
  }
  if (propio === maestro) return true;
  const cuelga = (n: number) => nb.articulaciones.some((x) => x.esclavo === n);
  if (!cuelga(propio)) nb.articulaciones.push({ barra, maestro, esclavo: propio, eje: e.u });
  else if (!cuelga(maestro)) nb.articulaciones.push({ barra, maestro: propio, esclavo: maestro, eje: e.u });
  else return false;
  return true;
}

/** Un nudo fuera de las plantas: con la cota escrita y sin contar en los diafragmas ni en las mallas. */
function nudoAire(ctx: Contexto, nudos: NudoT[], P: Vec3, fisicos: readonly string[]): number {
  // La planta de encima, como los nudos intermedios de un muro (la más alta, si queda por encima de todas)
  let k = 0;
  while (k + 1 < ctx.cotas.length && ctx.cotas[k + 1]! >= P[2]) k++;
  nudos.push({ k, x: P[0], y: P[1], z: P[2], fisicos: new Set(fisicos), pilar: null, aire: true });
  return nudos.length - 1;
}

/** Pasos 2 a 4: coloca los pendientes en `topo.extremoEn` y `topo.apoyoEn`, y parte los pilares y las barras. */
export function colocarEnElAire(ctx: Contexto, topo: Omit<Topologia, "localizar" | "vigasEn" | "barras">, pendientes: readonly Pendiente[], diag: Diagnosticos): NudosBarras {
  const { epsGeom, epsSnap } = ctx.op;
  const { nudos } = topo;
  const nb: NudosBarras = { cadenas: new Map(), articulaciones: [] };
  const X = (n: number): Vec3 => [nudos[n]!.x, nudos[n]!.y, nudos[n]!.z ?? ctx.cotas[nudos[n]!.k]!];
  const en = (p: Pendiente, n: number) => {
    (p.extremo ? topo.extremoEn : topo.apoyoEn).set(p.id, n);
    nudos[n]!.fisicos.add(p.fisico);
    const d = dist3(p.P, X(n));
    // La cota de una pieza inclinada se escribe redondeada: por milímetros no se avisa
    if (d > HUECO_AVISO && !nudos[n]!.pilar) diag.aviso("topologia/fusion", `${p.extremo ? nombreExtremo(p.extremo) : `El apoyo ${p.id}`} queda a ${cm(d)} de la pieza en la que apoya: se une a ella con un brazo rígido.`, [p.fisico], { distancia: d });
  };

  // 2. A media altura, en un pilar
  const resto: Pendiente[] = [];
  for (const p of pendientes) {
    const n = p.extremo?.aire === undefined ? null : enPilar(ctx, topo, p, diag);
    if (n === null) resto.push(p);
    else if (n >= 0) en(p, n);
  }

  // 3. Los grupos de puntos a ≤ ε_snap, por el de menor (z, x, y)
  const orden = [...resto].sort((a, b) => a.P[2] - b.P[2] || a.P[0] - b.P[0] || a.P[1] - b.P[1] || (a.id < b.id ? -1 : 1));
  const libres = new Set(orden);
  const grupos: Pendiente[][] = [];
  for (const p of orden) {
    if (!libres.delete(p)) continue;
    const g = [p];
    for (const q of g) for (const o of libres) if (dist3(q.P, o.P) <= epsSnap * (1 + 1e-9)) g.push(o), libres.delete(o);
    grupos.push(g);
  }
  const partir = (barra: string, sigma: number, nudo: number) => {
    const c = nb.cadenas.get(barra);
    if (c) c.push({ nudo, sigma });
    else nb.cadenas.set(barra, [{ nudo, sigma }]);
    nudos[nudo]!.fisicos.add(barra);
  };
  const solos: Pendiente[] = [];
  for (const g of grupos) {
    const suyas = new Set(g.map((p) => p.fisico));
    const P = g[0]!.P;
    // Las barras que pasan por el punto, de la más cercana a la más lejana
    const pasan = ctx.barras
      .filter((b) => !suyas.has(b.id))
      .flatMap((b) => {
        const e = ctx.ejesBarras.get(b.id)!;
        const { sigma, d } = sobreEje(P, e);
        return d <= epsSnap * (1 + 1e-9) && sigma > epsSnap && sigma < e.L - epsSnap ? [{ id: b.id, e, sigma, d }] : [];
      })
      .sort((a, b) => (Math.abs(a.d - b.d) > epsGeom ? a.d - b.d : a.id < b.id ? -1 : 1));
    let n: number | null = null;
    for (const h of pasan) n ??= nudoEn(nb.cadenas.get(h.id), h.sigma, epsSnap);
    if (n === null && pasan.length) n = nudoAire(ctx, nudos, enEje(pasan[0]!.e, pasan[0]!.sigma), []);
    if (n !== null) {
      for (const h of pasan) if (nudoEn(nb.cadenas.get(h.id), h.sigma, epsSnap) !== n) partir(h.id, h.sigma, n);
    } else if (g.length > 1) n = nudoAire(ctx, nudos, P, []);
    else {
      // Al extremo de otra barra que ya tiene su nudo en una planta
      const vecina = ctx.extremos.find((x) => x.lado !== "paso" && x.barra !== g[0]!.fisico && topo.extremoEn.has(x.id) && dist3(P, puntoDe(ctx, x)) <= epsSnap);
      if (vecina) n = topo.extremoEn.get(vecina.id)!;
    }
    if (n === null) solos.push(g[0]!);
    else for (const p of g) en(p, n);
  }

  // 4. Las que descansan en otras barras que cruzan
  for (const b of ctx.barras) {
    if (!b.descansa) continue;
    const e = ctx.ejesBarras.get(b.id)!;
    for (const o of ctx.barras) {
      if (o.id === b.id || o.soloTraccion || (o.descansa && o.id < b.id)) continue;
      const f = ctx.ejesBarras.get(o.id)!;
      const c = cruceEjes(e, f);
      if (!c || c.d > epsSnap * (1 + 1e-9) || !(c.sp > epsSnap && c.sp < e.L - epsSnap && c.sq > epsSnap && c.sq < f.L - epsSnap)) continue;
      let suyo = nudoEn(nb.cadenas.get(o.id), c.sq, epsSnap);
      if (suyo === null) partir(o.id, c.sq, (suyo = nudoAire(ctx, nudos, enEje(f, c.sq), [])));
      if (!articular(ctx, nudos, nb, b.id, c.sp, suyo))
        diag.error("barra/cruce-multiple", `Las barras ${b.id} y ${o.id} se cruzan donde las dos descansan ya en otra pieza: separe los cruces más de ${cm(epsSnap)}.`, [b.id, o.id]);
      nudos[suyo]!.fisicos.add(o.id);
    }
  }

  // Los extremos en el aire: sólo el vuelo de una barra que descansa en algo
  for (const p of solos) {
    const b = p.extremo && ctx.barraDe.get(p.extremo.barra);
    const apoyada = b?.descansa && (nb.cadenas.get(b.id)?.length || ctx.extremos.some((x) => x.barra === b.id && x.lado === "paso"));
    if (apoyada) {
      en(p, nudoAire(ctx, nudos, p.P, []));
      continue;
    }
    if (p.extremo) {
      const donde = p.extremo.aire !== undefined ? `a ${p.extremo.aire.toFixed(3)} m sobre la planta ${p.planta}` : `de la planta ${p.planta}`;
      diag.error("barra/extremo-sin-apoyo", `${nombreExtremo(p.extremo)} no cae sobre ningún pilar${p.extremo.aire !== undefined ? "" : ", nudo, viga, losa ni muro"} ${donde}, ni sobre otra barra (tolerancia ${cm(epsSnap)}).`, [p.fisico]);
    } else diag.error("apoyo/sin-destino", `El apoyo ${p.id} no cae sobre ningún pilar, nudo, viga, losa ni barra de la planta ${p.planta} (tolerancia ${cm(epsSnap)}).`, [p.id]);
  }
  for (const c of nb.cadenas.values()) c.sort((a, b) => a.sigma - b.sigma);
  return nb;
}

/** El punto dibujado de un extremo. */
export function puntoDe(ctx: Pick<Contexto, "cotas" | "planta">, x: ExtremoC): Vec3 {
  return [x.x, x.y, ctx.cotas[ctx.planta.get(x.planta)!]! + (x.aire ?? x.dz ?? 0)];
}

/** Paso 2: el nudo del pilar en cuya huella cae el extremo, a su cota; null si en ninguno. */
function enPilar(ctx: Contexto, topo: Pick<Topologia, "nudos" | "partidos">, p: Pendiente, diag: Diagnosticos): number | null {
  const { epsSnap } = ctx.op;
  const z = p.P[2];
  const Q: Vec2 = [p.P[0], p.P[1]];
  let mejor: { id: string; k: number; c: Vec2; h: ReturnType<typeof huellaPilar>; d: number } | null = null;
  for (const pil of ctx.pilares) {
    for (let k = ctx.planta.get(pil.desde)! - 1; k >= ctx.planta.get(pil.hasta)!; k--) {
      if (!(z > ctx.cotas[k + 1]! && z < ctx.cotas[k]!)) continue;
      const c = ejeTramo(ctx, pil, k);
      const h = huellaPilar(c[0], c[1], pil.giro ?? 0, ctx.secciones.get(seccionTramo(ctx, pil, k))!.huella);
      const d = dist(Q, c);
      if (distanciaAHuella(Q, h) <= epsSnap && (!mejor || d < mejor.d)) mejor = { id: pil.id, k, c, h, d };
    }
  }
  if (!mejor) return null;
  const clave = `${mejor.id}@${mejor.k}`;
  const lista = topo.partidos.get(clave) ?? [];
  const ya = lista.find((x) => Math.abs(x.z - z) <= epsSnap);
  if (ya) return ya.nudo;
  if (lista.some((x) => !x.barra)) {
    diag.error("barra/pilar-en-rampa", `${nombreExtremo(p.extremo!)} llega a media altura al pilar ${mejor.id}, que una rampa cruza en ese tramo: todavía no se admite.`, [p.fisico, mejor.id]);
    return -1;
  }
  const n = topo.nudos.length;
  topo.nudos.push({ k: mejor.k, x: mejor.c[0], y: mejor.c[1], z, fisicos: new Set([mejor.id]), pilar: { nudo: n, huella: mejor.h, pilares: [mejor.id] }, aire: true });
  lista.push({ nudo: n, z, t: 0, barra: true });
  lista.sort((a, b) => a.z - b.z);
  topo.partidos.set(clave, lista);
  return n;
}

