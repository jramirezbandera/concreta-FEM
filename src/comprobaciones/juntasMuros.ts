/**
 * Las juntas entre las zapatas corridas de dos muros (`docs/fem3d/muros.md` §15).
 *
 * Cada muro lleva su zapata corrida. Donde dos muros se tocan, sus zapatas se hormigonan de una pieza:
 *
 * - **esquina:** un extremo de cada muro, en el mismo sitio (una L o un ángulo entre dos muros): se unen
 *   a inglete, como en un quiebro del mismo muro (`plantaCorrida`). La recta del inglete pasa por los dos
 *   cortes de los bordes de cada lado, y las dos zapatas acaban en ella;
 * - **te:** el extremo de un muro llega al eje de otro, que sigue (una T): su zapata acaba en el borde de
 *   la del otro, del lado por el que llega;
 * - **otro:** lo que no se une así (dos muros que se cruzan, uno que llega a un quiebro del otro, dos que
 *   se doblan más de 120°): no se comprueba como una pieza, y se dice.
 *
 * Aquí, la geometría: qué juntas hay entre unos muros (por sus ejes, a la mitad del espesor del mayor) y
 * cómo se corta en ellas la zapata de cada uno. La comprobación del bloque de la junta, en `corridas.ts`.
 *
 * Puro: sin IO.
 */
import type { Vec2 } from "../compilador/fisico.ts";
import { areaMomento, convexo, recortarSemiplano, type Poligono, type TramoEsquina } from "./esquinasCorrida.ts";
import { plantaCorridaDetalle, type CortesCorrida, type CorteExtremo } from "./plantaCorrida.ts";

export type ExtremoMuro = "inicio" | "fin";

/** Un muro, por su eje y su espesor. */
export interface MuroEje {
  id: string;
  puntos: readonly Vec2[];
  espesor: number;
}

/** Un muro con su zapata corrida: los vuelos de cada tramo del eje ([izquierda, derecha], por su índice entre los de largo no nulo). */
export interface MuroCorrida extends MuroEje {
  vuelos: readonly (readonly [number, number])[];
}

export type ContactoMuros =
  | { tipo: "esquina"; V: Vec2; a: { muro: string; extremo: ExtremoMuro }; b: { muro: string; extremo: ExtremoMuro } }
  | { tipo: "te"; V: Vec2; pasa: { muro: string; tramo: number; s: number }; llega: { muro: string; extremo: ExtremoMuro } }
  | { tipo: "otro"; V: Vec2; muros: [string, string]; motivo: string };

/** Por debajo de este seno, dos muros que acaban en el mismo sitio van en línea: sus zapatas acaban a escuadra y se tocan sin solaparse. */
const EN_LINEA = Math.sin((1 * Math.PI) / 180);

const resta = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
const punto = (a: Vec2, b: Vec2): number => a[0] * b[0] + a[1] * b[1];
const cruz = (a: Vec2, b: Vec2): number => a[0] * b[1] - a[1] * b[0];
const dist = (a: Vec2, b: Vec2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** La derecha de una dirección, como en las zapatas corridas: n = (u_y, −u_x). */
const derecha = (u: Vec2): Vec2 => [u[1], -u[0]];

interface Tramo {
  /** Su índice entre los tramos de largo no nulo del eje (el de los vuelos y el de las comprobaciones). */
  i: number;
  A: Vec2;
  u: Vec2;
  largo: number;
}

function tramos(w: MuroEje): Tramo[] {
  const r: Tramo[] = [];
  for (let i = 0; i + 1 < w.puntos.length; i++) {
    const [A, B] = [w.puntos[i]!, w.puntos[i + 1]!];
    const largo = dist(A, B);
    if (largo > 1e-9) r.push({ i: r.length, A: [A[0], A[1]], u: [(B[0] - A[0]) / largo, (B[1] - A[1]) / largo], largo });
  }
  return r;
}

const cerrado = (w: MuroEje, ts: readonly Tramo[]) => ts.length > 2 && dist(w.puntos[0]!, w.puntos[w.puntos.length - 1]!) <= 1e-9;

/** Un extremo del eje: su punto, la dirección con la que el eje sale por él y su tramo. */
interface Extremo {
  e: ExtremoMuro;
  F: Vec2;
  fuera: Vec2;
  tramo: Tramo;
}

function extremos(w: MuroEje): Extremo[] {
  const ts = tramos(w);
  if (!ts.length || cerrado(w, ts)) return [];
  const [t0, tz] = [ts[0]!, ts[ts.length - 1]!];
  return [
    { e: "inicio", F: t0.A, fuera: [-t0.u[0], -t0.u[1]], tramo: t0 },
    { e: "fin", F: [tz.A[0] + tz.u[0] * tz.largo, tz.A[1] + tz.u[1] * tz.largo], fuera: tz.u, tramo: tz },
  ];
}

/** El corte de dos rectas p + t·u y q + r·v; null si van paralelas. */
function corte(p: Vec2, u: Vec2, q: Vec2, v: Vec2): Vec2 | null {
  const cr = cruz(u, v);
  if (Math.abs(cr) < 1e-12) return null;
  const t = cruz(resta(q, p), v) / cr;
  return [p[0] + t * u[0], p[1] + t * u[1]];
}

/**
 * Las juntas entre unos muros (los de una misma planta con zapata corrida): por sus ejes, con una holgura
 * de la mitad del espesor del mayor de los dos. Cada par, una vez.
 */
export function contactosMuros(muros: readonly MuroEje[]): ContactoMuros[] {
  const r: ContactoMuros[] = [];
  for (let i = 0; i < muros.length; i++)
    for (let j = i + 1; j < muros.length; j++) {
      const [A, B] = [muros[i]!, muros[j]!];
      const tol = Math.max(A.espesor, B.espesor) / 2 + 1e-3;
      const usados = new Set<string>();
      // Esquina: un extremo de cada uno en el mismo sitio
      for (const ea of extremos(A))
        for (const eb of extremos(B)) {
          if (dist(ea.F, eb.F) > tol) continue;
          usados.add(`${A.id}:${ea.e}`).add(`${B.id}:${eb.e}`);
          // De A hacia la junta y de la junta hacia B
          const [uin, uout]: [Vec2, Vec2] = [ea.fuera, [-eb.fuera[0], -eb.fuera[1]]];
          const cr = cruz(uin, uout);
          if (Math.abs(cr) < EN_LINEA) continue;
          if (punto(uin, uout) < -0.5) {
            r.push({ tipo: "otro", V: ea.F, muros: [A.id, B.id], motivo: `${A.id} y ${B.id} se doblan más de 120° en su junta` });
            continue;
          }
          const V = corte(ea.F, uin, eb.F, uout) ?? ea.F;
          r.push({ tipo: "esquina", V: dist(V, ea.F) <= 2 * tol && dist(V, eb.F) <= 2 * tol ? V : ea.F, a: { muro: A.id, extremo: ea.e }, b: { muro: B.id, extremo: eb.e } });
        }
      // Te: el extremo de uno, en el eje del otro
      for (const [P, Q] of [[A, B], [B, A]] as const) {
        const tsP = tramos(P);
        const cerradoP = cerrado(P, tsP);
        for (const eq of extremos(Q)) {
          if (usados.has(`${Q.id}:${eq.e}`)) continue;
          for (const [k, t] of tsP.entries()) {
            const s = punto(resta(eq.F, t.A), t.u);
            const d = Math.abs(cruz(t.u, resta(eq.F, t.A)));
            if (d > P.espesor / 2 + 1e-3 || s < -tol || s > t.largo + tol) continue;
            const holgura = Q.espesor / 2 + 1e-3;
            // Cerca de un quiebro de P (no de uno de sus extremos): no se une así
            const quiebro = (s < holgura && (k > 0 || cerradoP)) || (s > t.largo - holgura && (k < tsP.length - 1 || cerradoP));
            const V: Vec2 = [t.A[0] + Math.max(0, Math.min(t.largo, s)) * t.u[0], t.A[1] + Math.max(0, Math.min(t.largo, s)) * t.u[1]];
            if (quiebro) r.push({ tipo: "otro", V, muros: [P.id, Q.id], motivo: `${Q.id} llega a un quiebro de ${P.id}` });
            else if (Math.abs(cruz(t.u, eq.fuera)) < EN_LINEA) continue;
            else r.push({ tipo: "te", V, pasa: { muro: P.id, tramo: t.i, s: Math.max(0, Math.min(t.largo, s)) }, llega: { muro: Q.id, extremo: eq.e } });
            usados.add(`${Q.id}:${eq.e}`);
            break;
          }
        }
      }
      // Dos ejes que se cruzan lejos de sus extremos
      for (const ta of tramos(A))
        for (const tb of tramos(B)) {
          const X = corte(ta.A, ta.u, tb.A, tb.u);
          if (!X) continue;
          const [sa, sb] = [punto(resta(X, ta.A), ta.u), punto(resta(X, tb.A), tb.u)];
          if (sa < tol || sa > ta.largo - tol || sb < tol || sb > tb.largo - tol) continue;
          r.push({ tipo: "otro", V: X, muros: [A.id, B.id], motivo: `${A.id} y ${B.id} se cruzan` });
        }
    }
  return r;
}

/** Lo que sale de un extremo de un muro con zapata: su punto, su dirección hacia fuera y sus distancias del eje a cada borde, mirando hacia fuera. */
function bordesExtremo(w: MuroCorrida, e: ExtremoMuro): { F: Vec2; fuera: Vec2; izquierda: number; derecha: number; tramo: number } | null {
  const x = extremos(w).find((y) => y.e === e);
  if (!x) return null;
  const v = w.vuelos[x.tramo.i] ?? [0, 0];
  // Mirando hacia fuera por el inicio, la izquierda es la derecha del muro
  const [vi, vd] = e === "fin" ? [v[0], v[1]] : [v[1], v[0]];
  return { F: x.F, fuera: x.fuera, izquierda: w.espesor / 2 + vi, derecha: w.espesor / 2 + vd, tramo: x.tramo.i };
}

/**
 * Cómo se cortan en una junta las zapatas de sus dos muros: en una esquina, las dos por la recta del
 * inglete; en una te, la del muro que llega, por el borde de la del otro. Por id de muro y extremo.
 */
export function cortesJunta(c: ContactoMuros, muros: ReadonlyMap<string, MuroCorrida>): Map<string, CortesCorrida> {
  const r = new Map<string, CortesCorrida>();
  if (c.tipo === "esquina") {
    const [A, B] = [muros.get(c.a.muro), muros.get(c.b.muro)];
    if (!A || !B) return r;
    const [ba, bb] = [bordesExtremo(A, c.a.extremo), bordesExtremo(B, c.b.extremo)];
    if (!ba || !bb) return r;
    // De A hacia la junta y de la junta hacia B; mirando así, la izquierda de A es la derecha de B mirando hacia fuera
    const uin = ba.fuera;
    const uout: Vec2 = [-bb.fuera[0], -bb.fuera[1]];
    const [na, nb] = [derecha(uin), derecha(uout)];
    const lado = (s: number): Vec2 | null => {
      const [da, db] = s < 0 ? [ba.izquierda, bb.derecha] : [ba.derecha, bb.izquierda];
      return corte([ba.F[0] + s * da * na[0], ba.F[1] + s * da * na[1]], uin, [bb.F[0] + s * db * nb[0], bb.F[1] + s * db * nb[1]], uout);
    };
    const [Xi, Xd] = [lado(-1), lado(1)];
    if (!Xi || !Xd) return r;
    const recta: CorteExtremo = [Xi, Xd];
    r.set(A.id, { [c.a.extremo]: recta });
    r.set(B.id, { ...(r.get(B.id) ?? {}), [c.b.extremo]: recta });
    return r;
  }
  if (c.tipo === "te") {
    const [P, Q] = [muros.get(c.pasa.muro), muros.get(c.llega.muro)];
    if (!P || !Q) return r;
    const t = tramos(P).find((x) => x.i === c.pasa.tramo);
    const bq = bordesExtremo(Q, c.llega.extremo);
    if (!t || !bq) return r;
    // El lado de P por el que llega Q (Q entra en su eje desde ahí)
    const n = derecha(t.u);
    const lado = Math.sign(punto([-bq.fuera[0], -bq.fuera[1]], n));
    if (!lado) return r;
    const v = P.vuelos[t.i] ?? [0, 0];
    const d = P.espesor / 2 + (lado < 0 ? v[0] : v[1]);
    const P0: Vec2 = [c.V[0] + lado * d * n[0], c.V[1] + lado * d * n[1]];
    r.set(Q.id, { [c.llega.extremo]: [P0, [P0[0] + t.u[0], P0[1] + t.u[1]]] });
  }
  return r;
}

/** Los cortes de las zapatas de unos muros en todas sus juntas (para dibujarlas de una pieza). */
export function cortesMuros(muros: readonly MuroCorrida[]): Map<string, CortesCorrida> {
  const porId = new Map(muros.map((w) => [w.id, w]));
  const r = new Map<string, CortesCorrida>();
  for (const c of contactosMuros(muros))
    for (const [id, x] of cortesJunta(c, porId)) {
      const y = r.get(id) ?? {};
      r.set(id, { ...(x.inicio && !y.inicio ? { inicio: x.inicio } : y.inicio ? { inicio: y.inicio } : {}), ...(x.fin && !y.fin ? { fin: x.fin } : y.fin ? { fin: y.fin } : {}) });
    }
  return r;
}

// ─── El bloque de una junta ─────────────────────────────────────────────────────────────────────

/** Un muro de la junta, con lo que hace falta de su zapata y de sus ventanas (`TramoCorrida`). */
export interface MuroJunta {
  muro: MuroCorrida;
  tramos: readonly TramoEsquina[];
}

/** Lo que pone cada muro en el bloque de una junta. */
export interface LadoJunta {
  muro: string;
  tramo: number;
  /** El trozo de su eje que va en el bloque, en estaciones del muro, m. */
  brazo: [number, number];
  /** Sus ventanas que la junta alcanza: su presión es la del bloque (las del muro que pasa en una te, ninguna: su zapata es la suya). */
  ventanas: number[];
  /** Sus piezas convexas en el bloque, y el área y el primer momento de lo suyo, y de lo que vuela a cada lado. */
  piezas: Poligono[];
  total: { A: number; S: Vec2 };
  izquierda: { A: number; S: Vec2 };
  derecha: { A: number; S: Vec2 };
}

export interface BloqueJunta {
  contacto: ContactoMuros;
  V: Vec2;
  lados: LadoJunta[];
  A: number;
  G: Vec2;
  valido: boolean;
}

const suma = (ps: readonly Poligono[]) =>
  ps.reduce(
    (x, y) => {
      const z = areaMomento(y);
      return { A: x.A + z.A, S: [x.S[0] + z.S[0], x.S[1] + z.S[1]] as Vec2 };
    },
    { A: 0, S: [0, 0] as Vec2 },
  );

/**
 * El bloque de la zapata en una junta de dos muros (`contactosMuros`): de cada uno, el trozo de su zapata
 * (cortada en la junta como se dibuja, `cortesJunta`) que cubren sus ventanas que la junta alcanza; del
 * muro que pasa en una te, el trozo que cubren sus ventanas frente a la zapata del que llega. null si la
 * junta no es de las que se unen (`otro`) o falta alguno de los dos muros.
 */
export function bloqueJunta(c: ContactoMuros, muros: readonly MuroJunta[]): BloqueJunta | null {
  if (c.tipo === "otro") return null;
  const porId = new Map(muros.map((m) => [m.muro.id, m]));
  const cortes = cortesJunta(c, new Map(muros.map((m) => [m.muro.id, m.muro])));
  const papeles: { m: MuroJunta; extremo?: ExtremoMuro; pasa?: { tramo: number; s: number } }[] = [];
  if (c.tipo === "esquina") {
    for (const x of [c.a, c.b]) {
      const m = porId.get(x.muro);
      if (!m) return null;
      papeles.push({ m, extremo: x.extremo });
    }
  } else {
    const [mp, mq] = [porId.get(c.pasa.muro), porId.get(c.llega.muro)];
    if (!mp || !mq) return null;
    papeles.push({ m: mq, extremo: c.llega.extremo }, { m: mp, pasa: { tramo: c.pasa.tramo, s: c.pasa.s } });
  }
  // Los cortes de los bordes del que llega (o de los dos, en una esquina) con la recta de la junta
  const cortados = (m: MuroJunta, e: ExtremoMuro): Vec2[] => {
    const b = bordesExtremo(m.muro, e);
    const r = cortes.get(m.muro.id)?.[e];
    if (!b || !r) return [];
    const n = derecha(b.fuera);
    const d: Vec2 = [r[1][0] - r[0][0], r[1][1] - r[0][1]];
    return [-1, 1].flatMap((s) => {
      const X = corte([b.F[0] + s * (s < 0 ? b.izquierda : b.derecha) * n[0], b.F[1] + s * (s < 0 ? b.izquierda : b.derecha) * n[1]], b.fuera, r[0], d);
      return X ? [X] : [];
    });
  };
  const lados: LadoJunta[] = [];
  for (const p of papeles) {
    const w = p.m.muro;
    const plantas = [w.vuelos, w.vuelos.map((v) => [0, v[1]] as const), w.vuelos.map((v) => [v[0], 0] as const)].map((vs) => plantaCorridaDetalle(w.puntos, w.espesor, vs, cortes.get(w.id) ?? {}));
    let k: number;
    let brazo: [number, number];
    let ventanas: number[] = [];
    if (p.extremo) {
      const ex = extremos(w).find((x) => x.e === p.extremo);
      const t = ex ? p.m.tramos.find((x) => x.tramo === ex.tramo.i) : undefined;
      if (!ex || !t) return null;
      k = t.tramo;
      const j = Math.max(0, ...cortados(p.m, p.extremo).map((X) => Math.abs(punto(resta(X, ex.F), ex.fuera))));
      if (p.extremo === "fin") {
        const fin = t.s0 + t.largo;
        ventanas = t.ventanas.flatMap((v, i) => (v.hasta > fin - j + 1e-9 ? [i] : []));
        brazo = [Math.max(t.s0, ventanas.length ? Math.min(...ventanas.map((i) => t.ventanas[i]!.desde)) : fin - j), fin];
      } else {
        ventanas = t.ventanas.flatMap((v, i) => (v.desde < t.s0 + j - 1e-9 ? [i] : []));
        brazo = [t.s0, Math.min(t.s0 + t.largo, ventanas.length ? Math.max(...ventanas.map((i) => t.ventanas[i]!.hasta)) : t.s0 + j)];
      }
    } else {
      const t = p.m.tramos.find((x) => x.tramo === p.pasa!.tramo);
      if (!t || c.tipo !== "te") return null;
      k = t.tramo;
      // Frente a la zapata del que llega: lo que ocupa a lo largo del eje del que pasa
      const otro = porId.get(c.llega.muro)!;
      const ss = cortados(otro, c.llega.extremo).map((X) => punto(resta(X, [t.A[0], t.A[1]]), [t.u[0], t.u[1]]));
      const [a, b] = ss.length ? [Math.min(...ss), Math.max(...ss)] : [p.pasa!.s, p.pasa!.s];
      const frente = t.ventanas.filter((v) => v.desde < t.s0 + b - 1e-9 && v.hasta > t.s0 + a + 1e-9);
      brazo = frente.length ? [Math.min(...frente.map((v) => v.desde)), Math.max(...frente.map((v) => v.hasta))] : [t.s0 + Math.max(0, a), t.s0 + Math.min(t.largo, b)];
    }
    const t = p.m.tramos.find((x) => x.tramo === k)!;
    const recortar = (pl: { trozos: Vec2[][] }): Poligono[] => {
      // El trozo del tramo en la planta: por su orden entre los tramos de largo no nulo
      const orden = tramos(w).findIndex((x) => x.i === k);
      let q: Poligono = pl.trozos[orden] ?? [];
      if (brazo[0] > t.s0 + 1e-9) q = recortarSemiplano(q, [t.A[0] + (brazo[0] - t.s0) * t.u[0], t.A[1] + (brazo[0] - t.s0) * t.u[1]], [t.u[0], t.u[1]]);
      if (brazo[1] < t.s0 + t.largo - 1e-9) q = recortarSemiplano(q, [t.A[0] + (brazo[1] - t.s0) * t.u[0], t.A[1] + (brazo[1] - t.s0) * t.u[1]], [-t.u[0], -t.u[1]]);
      return q.length >= 3 && areaMomento(q).A > 1e-12 ? [q] : [];
    };
    const [llena, sinIzq, sinDer] = plantas.map((pl) => recortar(pl));
    const total = suma(llena!);
    const menos = (x: { A: number; S: Vec2 }) => (total.A - x.A > 1e-12 ? { A: total.A - x.A, S: [total.S[0] - x.S[0], total.S[1] - x.S[1]] as Vec2 } : { A: 0, S: [0, 0] as Vec2 });
    lados.push({ muro: w.id, tramo: k, brazo, ventanas, piezas: llena!, total, izquierda: menos(suma(sinIzq!)), derecha: menos(suma(sinDer!)) });
  }
  const A = lados.reduce((x, l) => x + l.total.A, 0);
  const S = lados.reduce<Vec2>((x, l) => [x[0] + l.total.S[0], x[1] + l.total.S[1]], [0, 0]);
  return { contacto: c, V: c.V, lados, A, G: A > 0 ? [S[0] / A, S[1] / A] : c.V, valido: A > 0 && lados.every((l) => l.piezas.length > 0 && l.piezas.every(convexo)) };
}
