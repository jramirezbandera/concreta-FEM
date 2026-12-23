/**
 * Fase MD3 (`docs/fem3d/madera.md` §8): entre qué puntos pandea una barra (`barras`) y entre cuáles se
 * mide su flecha, cuando otras piezas le llegan o descansa en ellas.
 *
 * - **Qué sujeta a una barra:** sus dos extremos (salvo el que vuela), los puntos en que descansa en otra
 *   pieza y, donde le llega otra barra, los ejes en los que ésta la sujeta: los que forman con ella 60° o
 *   menos. Una correa sujeta al par de lado y no en su plano; un nudillo o una tornapunta, en su plano y
 *   no de lado. Se supone que lo que llega está a su vez arriostrado.
 * - **El par con nudillo** (DB SE-M, tabla G.1): el nudillo, horizontal y de par a par, se mueve con los
 *   pares y no los sujeta. En su plano, Lk = 0,8 veces el par si sus trozos son de menos de 0,7 veces él, y
 *   el par entero si no.
 * - Un vuelo pandea con el doble de su largo.
 *
 * Puro: sin IO.
 */
import type { Consultas } from "../compilador/consultas.ts";
import type { Vec3 } from "../motor/modelo.ts";

/** Coseno del ángulo hasta el que una pieza que llega sujeta en un eje (60°). */
const COS_SUJETA = 0.5;
/** Pendiente (seno) hasta la que una barra es un nudillo, y desde y hasta la que es un par. */
const NUDILLO = 0.1;
const PAR: readonly [number, number] = [0.2, 0.95];
/** Tabla G.1: el par con nudillo, y la parte de él desde la que un trozo cuenta entero. */
const BETA_NUDILLO = 0.8;
const TROZO_NUDILLO = 0.7;
/** Desde este seno una barra es un poste: no tiene flecha que comprobar (75°). */
const POSTE = Math.sin((75 * Math.PI) / 180);

/** Un trozo entre dos puntos que sujetan la barra, en estaciones desde su inicio, y su longitud de pandeo, m. */
export interface TrozoPandeo {
  desde: number;
  hasta: number;
  L: number;
  /** El factor de la tabla G.1, si dentro le llega un nudillo. */
  nudillo?: number;
  voladizo?: true;
}

export interface PandeoBarra {
  /** De extremo a extremo, m. */
  longitud: number;
  /** Los trozos en el plano del canto (se mueve según z) y en el del ancho (según y). */
  canto: TrozoPandeo[];
  ancho: TrozoPandeo[];
  /** Los tramos en los que se mide la flecha; vacío en un poste. */
  vanos: { desde: number; hasta: number; apoyoInicio: boolean; apoyoFin: boolean }[];
  /** La dirección de la flecha en la sección, (y, z): la vertical, llevada a la perpendicular de la barra. */
  vertical: [number, number];
  /** Las piezas que la sujetan, y los nudillos. */
  sujetan: string[];
  nudillos: string[];
}

const punto = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vectorial = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unitario = (v: Vec3): Vec3 => ((l) => [v[0] / l, v[1] / l, v[2] / l] as Vec3)(Math.hypot(v[0], v[1], v[2]));

/** Lo que llega a cada nudo del modelo: una vez por consultas. */
interface Nudos {
  barras: Map<number, number[]>;
  laminas: Set<number>;
  apoyos: Map<number, readonly boolean[]>;
  /** Por nudo, el de la otra pieza en una articulación, y si es él el que descansa. */
  articulado: Map<number, { otro: number; descansa: boolean }[]>;
}
const GUARDADOS = new WeakMap<Consultas, Nudos>();

function nudosDe(q: Consultas): Nudos {
  let r = GUARDADOS.get(q);
  if (r) return r;
  r = { barras: new Map(), laminas: new Set(), apoyos: new Map(), articulado: new Map() };
  const { modelo } = q;
  const sumar = <T>(m: Map<number, T[]>, n: number, x: T) => {
    const l = m.get(n);
    if (l) l.push(x);
    else m.set(n, [x]);
  };
  modelo.barras?.forEach((b, i) => b.nudos.forEach((n) => sumar(r!.barras, n, i)));
  for (const l of modelo.laminas ?? []) for (const n of l.nudos) r.laminas.add(n);
  for (const a of modelo.apoyos ?? []) r.apoyos.set(a.nudo, a.coartados);
  for (const x of modelo.restricciones ?? []) {
    if (x.tipo !== "articulacion") continue;
    for (const e of x.esclavos) {
      sumar(r.articulado, e, { otro: x.maestro, descansa: true });
      sumar(r.articulado, x.maestro, { otro: e, descansa: false });
    }
  }
  GUARDADOS.set(q, r);
  return r;
}

/** Lo que sujeta y entre qué puntos pandea la barra `id`; null si no existe. */
export function pandeoBarra(q: Consultas, id: string): PandeoBarra | null {
  const { modelo, mapeo } = q;
  const indices = mapeo.piezas[id];
  if (!indices?.length) return null;
  const N = nudosDe(q);
  const bs = indices.map((k) => ({ b: modelo.barras![k]!, s: mapeo.barras[k]!.s }));
  const X = (n: number): Vec3 => [modelo.nudos[n]!.x, modelo.nudos[n]!.y, modelo.nudos[n]!.z];
  const eje = (k: number): Vec3 => {
    const b = modelo.barras![k]!;
    const [A, B] = [X(b.nudos[0]), X(b.nudos[1])];
    const [i, j] = [b.offsets?.i ?? [0, 0, 0], b.offsets?.j ?? [0, 0, 0]];
    return unitario([B[0] + j[0]! - A[0] - i[0]!, B[1] + j[1]! - A[1] - i[1]!, B[2] + j[2]! - A[2] - i[2]!]);
  };
  const u = eje(indices[0]!);
  const vz = bs[0]!.b.vz;
  const y = unitario(vectorial(vz as Vec3, u));
  const z = vectorial(u, y);
  const cadena = [{ n: bs[0]!.b.nudos[0], s: bs[0]!.s[0] }, ...bs.map((x) => ({ n: x.b.nudos[1], s: x.s[3] }))];
  const longitud = cadena[cadena.length - 1]!.s - cadena[0]!.s;

  const sujetan = new Set<string>();
  const nudillos = new Set<string>();
  const pieza = (k: number) => mapeo.barras[k]!.pieza;
  /** ¿Es la barra `h` (que llega a esta por el nudo n) un nudillo entre dos pares? */
  const esNudillo = (h: string, n: number): boolean => {
    if (mapeo.barras[mapeo.piezas[h]![0]!]!.tipo !== "barra" || Math.abs(eje(mapeo.piezas[h]![0]!)[2]) > NUDILLO) return false;
    const inclinada = (v: Vec3) => Math.abs(v[2]) >= PAR[0] && Math.abs(v[2]) <= PAR[1];
    if (!inclinada(u)) return false;
    const suyas = mapeo.piezas[h]!.map((k) => modelo.barras![k]!);
    const [ni, nj] = [suyas[0]!.nudos[0], suyas[suyas.length - 1]!.nudos[1]];
    if (n !== ni && n !== nj) return false;
    const otro = n === ni ? nj : ni;
    // Al otro lado, por dentro de otra barra inclinada (dos de sus trozos llegan a ese nudo)
    const cuenta = new Map<string, number>();
    for (const k of N.barras.get(otro) ?? []) if (pieza(k) !== h && mapeo.barras[k]!.tipo === "barra" && inclinada(eje(k))) cuenta.set(pieza(k), (cuenta.get(pieza(k)) ?? 0) + 1);
    return [...cuenta.values()].some((c) => c > 1);
  };

  interface Punto {
    s: number;
    /** Sujeta según z (en el plano del canto) y según y. */
    z: boolean;
    y: boolean;
    nudillo: boolean;
    /** Descansa en él: es un apoyo. */
    apoyo: boolean;
    /** Sujeta en vertical. */
    v: boolean;
  }
  const g = 1 - Math.abs(u[2]) > 1e-9 ? unitario([-u[0] * u[2], -u[1] * u[2], 1 - u[2] * u[2]]) : z;
  const vertical: [number, number] = [punto(g, y), punto(g, z)];
  const puntos = cadena.map(({ n, s }, i): Punto => {
    const extremo = i === 0 || i === cadena.length - 1;
    const arts = N.articulado.get(n) ?? [];
    const juntos = [n, ...arts.map((a) => a.otro)];
    const llegan = [...new Set(juntos)].flatMap((m) => N.barras.get(m) ?? []).filter((k) => pieza(k) !== id);
    const coartados = juntos.map((m) => N.apoyos.get(m)).filter((c) => c !== undefined);
    const enLamina = juntos.some((m) => N.laminas.has(m));
    if (extremo) {
      const sujeto = llegan.length > 0 || coartados.length > 0 || enLamina || arts.length > 0 || (modelo.restricciones ?? []).some((r) => r.maestro === n || r.esclavos.includes(n));
      return { s, z: sujeto, y: sujeto, nudillo: false, apoyo: sujeto, v: sujeto };
    }
    const descansa = arts.some((a) => a.descansa);
    if (descansa || enLamina) {
      for (const k of llegan) sujetan.add(pieza(k));
      return { s, z: true, y: true, nudillo: false, apoyo: true, v: true };
    }
    const p: Punto = { s, z: false, y: false, nudillo: false, apoyo: false, v: false };
    const mirar = (d: Vec3, quien: string | null) => {
      const [dz, dy, dv] = [Math.abs(punto(d, z)) >= COS_SUJETA, Math.abs(punto(d, y)) >= COS_SUJETA, Math.abs(punto(d, g)) >= COS_SUJETA];
      p.z ||= dz;
      p.y ||= dy;
      p.v ||= dv;
      if (quien && (dz || dy)) sujetan.add(quien);
    };
    for (const c of coartados) {
      const ejes: Vec3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
      ejes.forEach((e, k) => c[k] && mirar(e, null));
      if (c[2]) p.apoyo = p.v = true;
    }
    for (const h of new Set(llegan.map(pieza))) {
      const kh = llegan.find((k) => pieza(k) === h)!;
      if (esNudillo(h, n)) {
        nudillos.add(h);
        p.nudillo = true;
      } else mirar(eje(kh), h);
    }
    return p;
  });

  const trozos = (que: "z" | "y"): TrozoPandeo[] => {
    const r: TrozoPandeo[] = [];
    let a = 0;
    for (let i = 1; i < puntos.length; i++) {
      if (!puntos[i]![que] && i < puntos.length - 1) continue;
      const [p, f] = [puntos[a]!, puntos[i]!];
      const L = f.s - p.s;
      const t: TrozoPandeo = { desde: p.s, hasta: f.s, L };
      if (!p[que] || !f[que]) Object.assign(t, { L: 2 * L, voladizo: true });
      else if (que === "z") {
        const dentro = puntos.slice(a + 1, i).filter((x) => x.nudillo).map((x) => x.s);
        if (dentro.length) {
          const cortes = [p.s, ...dentro, f.s];
          const mayor = Math.max(...cortes.slice(1).map((c, k) => c - cortes[k]!));
          t.nudillo = mayor < TROZO_NUDILLO * L ? BETA_NUDILLO : 1;
          t.L = t.nudillo * L;
        }
      }
      r.push(t);
      a = i;
    }
    return r;
  };

  // La flecha: entre sus apoyos, y también entre cada dos puntos sujetos en vertical
  const vanos = new Map<string, PandeoBarra["vanos"][number]>();
  if (Math.abs(u[2]) <= POSTE)
    for (const que of ["apoyo", "v"] as const) {
      const ps = puntos.filter((p, i) => p[que] || i === 0 || i === puntos.length - 1);
      for (let i = 1; i < ps.length; i++) vanos.set(`${ps[i - 1]!.s}|${ps[i]!.s}`, { desde: ps[i - 1]!.s, hasta: ps[i]!.s, apoyoInicio: ps[i - 1]!.v, apoyoFin: ps[i]!.v });
    }
  return { longitud, canto: trozos("z"), ancho: trozos("y"), vanos: [...vanos.values()].sort((a, b) => a.desde - b.desde || b.hasta - a.hasta), vertical, sujetan: [...sujetan].sort(), nudillos: [...nudillos].sort() };
}

/** El trozo en que cae la estación s; en la junta de dos, el más largo. */
export function trozoEn(ts: readonly TrozoPandeo[], s: number): TrozoPandeo {
  let r: TrozoPandeo | null = null;
  for (const t of ts) if (s >= t.desde - 1e-6 && s <= t.hasta + 1e-6 && (!r || t.L > r.L)) r = t;
  return r ?? ts[ts.length - 1]!;
}

/** Cómo pandea, en una frase, si no es de extremo a extremo en los dos planos. */
export function notaPandeo(p: PandeoBarra): string | null {
  if (p.canto.length === 1 && p.ancho.length === 1 && !p.nudillos.length && !p.canto[0]!.voladizo) return null;
  const m = (x: number) => x.toFixed(2).replace(".", ",");
  const lista = (ts: readonly TrozoPandeo[]) => [...new Set(ts.map((t) => m(t.L)))].join(", ");
  const partes = [`Longitudes de pandeo: en el plano del canto, ${lista(p.canto)} m, y en el del ancho, ${lista(p.ancho)} m`];
  if (p.sujetan.length) partes.push(`la sujetan ${p.sujetan.length > 6 ? `${p.sujetan.slice(0, 5).join(", ")} y ${p.sujetan.length - 5} más` : p.sujetan.join(", ")}, que se suponen arriostradas`);
  if (p.nudillos.length) partes.push(`el nudillo ${p.nudillos.join(", ")} se mueve con los pares y no la sujeta en su plano (DB SE-M, tabla G.1)`);
  return `${partes.join("; ")}. Un β escrito manda y va por la longitud de toda la barra.`;
}
