/**
 * Lo que cuelga de una viga peraltada (`docs/fem3d/comprobaciones.md` §8.56): la carga vertical que el
 * forjado le deja junto a su cara inferior, por metro de viga y por caso base, para los cercos que la
 * suben hasta la superior (CE Anejo 19 §6.2.1(9) y §9.2.5).
 *
 * De dónde sale: en cada nudo del eje, entre las caras de los apoyos del vano, las fuerzas nodales
 * (g = k·u − f_eq, lo que el nudo hace sobre el elemento: hacia arriba si el elemento cuelga de él) de
 *  - las láminas que tocan el nudo o los que cuelgan de él por enlaces rígidos (las caras, LV), por el
 *    lado de la viga en que están;
 *  - las viguetas que llegan a él, por el suyo;
 *  - las vigas y barras que acometen (apoyo indirecto, §9.2.5(1)), aparte.
 * Lo que el compilador ha puesto directamente sobre la viga (su peso, un muro encima, lo que cae en su
 * ancho) va por arriba o por el alma y no cuelga. Salvo en el lado en que hay una tira de borde o un paño
 * de viguetas: lo suyo le llega a la viga como carga directa y no se distingue del resto, así que en ese
 * lado se cuenta toda la directa (del lado seguro).
 *
 * El reparto a lo largo: la fuerza de cada nudo, en la longitud que le toca (hasta la mitad de lo que hay
 * al siguiente nudo con la misma losa; en una vigueta, medio intereje como mucho), y el valor, el medio en
 * `VENTANA_SUSPENSION`: el de un nudo depende de la malla. En la cara de un apoyo, sólo la mitad del nudo
 * es del vano: la otra va directa al apoyo.
 *
 * Una viga que acomete sobre una losa no se puede leer sola: en los últimos centímetros la losa del rincón
 * le quita la carga y la viga empuja hacia arriba, una pareja que depende de la malla; vale la suma. Por
 * eso se dan dos cosas: su fuerza repartida en la misma ventana que la losa, para sumarla a ella, y la
 * zona de su apoyo (su ancho más un tercio del canto menor de las dos a cada lado, §9.2.5(2)) con todo lo
 * que cae en ella.
 *
 * Signo: positivo, hacia abajo (cuelga). Unidades: kN/m.
 */
import type { FuerzasNodales } from "../motor/fuerzasNodales.ts";
import type { ModeloAnalitico, ResultadoCaso } from "../motor/modelo.ts";
import type { Vec2 } from "./fisico.ts";
import type { Mapeo } from "./mapeo.ts";
import { puntoEnPoligono } from "./poligonos.ts";
import type { IndicePunzonamiento } from "./punzonamiento.ts";
import type { EsfuerzosPiezas } from "./resultados.ts";
import type { Contexto } from "./validar.ts";

/** Longitud en que se reparte la carga del forjado, m. */
export const VENTANA_SUSPENSION = 1;
/** Separación de las estaciones en que se da, m. */
export const PASO_SUSPENSION = 0.25;
/** Valores por estación: el forjado de la izquierda y el de la derecha, las vigas que acometen por cada lado y todo lo de la zona de apoyo de una de ellas. */
export const N_SUSPENSION = 5;

/**
 * La fuerza por metro que tiene que caber en todas las ramas de los cercos, de los `N_SUSPENSION`
 * valores de una estación (ya combinados). Lo de un lado cuelga de las ramas de su mitad, así que manda
 * el que más carga, contado dos veces. Una viga que acomete: si empuja hacia arriba, le quita a la losa
 * de su lado; si carga, su armadura pasa sobre la de la viga y va a todas las ramas. Y en su zona, todo
 * lo que cae en ella, entre todas las ramas.
 */
export function fuerzaCuelgue(v: ArrayLike<number>, o = 0): number {
  const [i, d, vi, vd, zona] = [v[o]!, v[o + 1]!, v[o + 2]!, v[o + 3]!, v[o + 4]!];
  const suman = Math.max(0, vi) + Math.max(0, vd);
  return Math.max(0, 2 * Math.max(i + Math.min(0, vi), d + Math.min(0, vd)) + suman, zona);
}

export interface SuspensionViga {
  /** Estaciones a lo largo de la viga, m, de cara a cara. */
  s: number[];
  /** Por caso base y estación, los `N_SUSPENSION` valores, kN/m (`N_SUSPENSION`·s.length por caso). */
  porBase: Float64Array;
  /** Por caso base, en todo el vano, kN: [izquierda, derecha, vigas que acometen, directa]. Los dos lados, sin la directa. */
  total: Float64Array;
  /** ¿Se cuenta la carga directa de la viga en cada lado? */
  directaEn: [boolean, boolean];
}

interface Trozo {
  a: number;
  b: number;
  /** Fuerza por caso base, kN. */
  F: Float64Array;
}

/** Lo que cuelga de la viga `id` entre las estaciones `desde` y `hasta` (las caras de los apoyos de un vano). */
export function suspensionViga(
  ctx: Contexto,
  compilado: { modelo: ModeloAnalitico; mapeo: Mapeo },
  fuerzas: FuerzasNodales,
  casos: readonly ResultadoCaso[],
  indice: IndicePunzonamiento,
  piezas: EsfuerzosPiezas,
  id: string,
  desde: number,
  hasta: number,
): SuspensionViga {
  const { modelo, mapeo } = compilado;
  const nb = casos.length;
  const viga = ctx.vigaDe.get(id)!;
  const sc = ctx.secciones.get(viga.seccion)!;
  const eps = ctx.op.epsGeom;
  const barras = mapeo.piezas[id] ?? [];

  // Los nudos del eje entre las caras, con la dirección de su barra
  const nudos: { n: number; s: number; u: readonly [number, number] }[] = [];
  const direccion = (b: number): readonly [number, number] => {
    const [i, j] = modelo.barras![b]!.nudos;
    const [A, B] = [modelo.nudos[i]!, modelo.nudos[j]!];
    const L = Math.hypot(B.x - A.x, B.y - A.y);
    return L > 0 ? [(B.x - A.x) / L, (B.y - A.y) / L] : [1, 0];
  };
  barras.forEach((b, k) => {
    const s = mapeo.barras[b]!.s;
    const u = direccion(b);
    if (k === 0) nudos.push({ n: modelo.barras![b]!.nudos[0], s: s[0], u });
    nudos.push({ n: modelo.barras![b]!.nudos[1], s: s[3], u });
  });
  const dentro = nudos.filter((x) => x.s >= desde - eps && x.s <= hasta + eps);
  const lado = (x: { n: number; u: readonly [number, number] }, px: number, py: number): 0 | 1 => {
    const N = modelo.nudos[x.n]!;
    return x.u[0] * (py - N.y) - x.u[1] * (px - N.x) >= 0 ? 0 : 1;
  };
  const cero = () => new Float64Array(nb);
  /** Suma la fuerza vertical de un elemento en los nudos de S, por caso. */
  const sumar = (F: Float64Array, S: ReadonlySet<number>, ns: readonly number[], g: readonly Float64Array[]) =>
    ns.forEach((v, a) => {
      if (S.has(v)) for (let k = 0; k < nb; k++) F[k]! += g[k]![6 * a + 2]!;
    });

  const porLado: [Trozo[], Trozo[]] = [[], []];
  const acometen: { s: number; ancho: number; F: [Float64Array, Float64Array] }[] = [];
  const losa: { s: number; F: [Float64Array, Float64Array]; ls: [Set<number>, Set<number>] }[] = [];
  const viguetas: { s: number; F: [Float64Array | null, Float64Array | null]; medio: number }[] = [];
  for (const x of dentro) {
    const S = new Set(indice.rigidos(x.n));
    const l = { s: x.s, F: [cero(), cero()] as [Float64Array, Float64Array], ls: [new Set<number>(), new Set<number>()] as [Set<number>, Set<number>] };
    for (const e of indice.laminas([...S])) {
      if (mapeo.laminas?.[e]?.losa === undefined) continue;
      const ns = modelo.laminas![e]!.nudos;
      const [cx, cy] = [0, 1].map((c) => ns.reduce((t, v) => t + (c ? modelo.nudos[v]!.y : modelo.nudos[v]!.x), 0) / ns.length) as [number, number];
      const q = lado(x, cx, cy);
      l.ls[q].add(e);
      sumar(l.F[q], S, ns, fuerzas.laminaCasos(e, casos));
    }
    losa.push(l);
    let vg: (typeof viguetas)[number] | null = null;
    const otras = new Map<string, [Float64Array, Float64Array]>();
    for (const b of indice.barras([...S])) {
      const m = mapeo.barras[b]!;
      if (m.pieza === id || m.auxiliar || m.tipo === "pilar") continue;
      const ns = modelo.barras![b]!.nudos;
      const g = fuerzas.barraCasos(b, casos);
      const lejos = modelo.nudos[S.has(ns[0]) ? ns[1] : ns[0]]!;
      const q = lado(x, lejos.x, lejos.y);
      if (m.tipo === "vigueta") {
        vg ??= { s: x.s, F: [null, null], medio: (ctx.panos.find((p) => p.pano.id === m.pano)?.pano.intereje ?? VENTANA_SUSPENSION) / 2 };
        sumar((vg.F[q] ??= cero()), S, ns, g);
      } else {
        if (!otras.has(m.pieza)) otras.set(m.pieza, [cero(), cero()]);
        sumar(otras.get(m.pieza)![q], S, ns, g);
      }
    }
    if (vg) viguetas.push(vg);
    for (const [pieza, F] of otras) {
      const v2 = ctx.vigaDe.get(pieza);
      const s2 = v2 && ctx.secciones.get(v2.seccion);
      acometen.push({ s: x.s, ancho: (s2?.alma ?? 0) + (2 * Math.min(sc.canto, s2?.canto ?? sc.canto)) / 3, F });
    }
  }
  // La losa: cada nudo, hasta la mitad de lo que hay al siguiente si comparten lámina por ese lado
  const comparten = (a: ReadonlySet<number>, b: ReadonlySet<number>) => {
    for (const e of a) if (b.has(e)) return true;
    return false;
  };
  for (const q of [0, 1] as const) {
    losa.forEach((x, i) => {
      if (!x.ls[q].size) return;
      const [p, n] = [losa[i - 1], losa[i + 1]];
      const antes = p && comparten(p.ls[q], x.ls[q]) ? (x.s - p.s) / 2 : null;
      const despues = n && comparten(n.ls[q], x.ls[q]) ? (n.s - x.s) / 2 : null;
      // El primero y el último, lo mismo hacia fuera: en la cara de un apoyo, la mitad queda fuera del vano
      const a = x.s - (antes ?? (p ? 0 : (despues ?? 0)));
      const b = x.s + (despues ?? (n ? 0 : (antes ?? 0)));
      porLado[q].push(b - a > eps ? { a, b, F: x.F[q] } : { a: x.s - PASO_SUSPENSION / 2, b: x.s + PASO_SUSPENSION / 2, F: x.F[q] });
    });
    const vs = viguetas.filter((x) => x.F[q]);
    vs.forEach((x, i) => {
      const a = x.s - Math.min(x.medio, i ? (x.s - vs[i - 1]!.s) / 2 : x.medio);
      const b = x.s + Math.min(x.medio, i + 1 < vs.length ? (vs[i + 1]!.s - x.s) / 2 : x.medio);
      porLado[q].push({ a, b, F: x.F[q]! });
    });
  }
  const total = new Float64Array(4 * nb);
  for (const q of [0, 1] as const) for (const t of porLado[q]) for (let k = 0; k < nb; k++) total[4 * k + q]! += t.F[k]!;
  for (const t of acometen) for (let k = 0; k < nb; k++) total[4 * k + 2]! += t.F[0][k]! + t.F[1][k]!;

  // La carga directa, por barra: lo que cambia su cortante entre los dos extremos de su tramo flexible
  const deViguetas = ctx.panos.filter((p) => p.pano.planta === viga.planta);
  // Por puntos del eje y no por nudos: con las viguetas paralelas, la viga puede no tener ninguno en medio
  const conPano = (q: 0 | 1): boolean => {
    const w = (sc.alma / 2 + 2 * ctx.op.epsSnap) * (q ? -1 : 1);
    for (let i = 1; i < nudos.length && deViguetas.length; i++) {
      const [A, B] = [nudos[i - 1]!, nudos[i]!];
      const [NA, u] = [modelo.nudos[A.n]!, B.u];
      for (let j = 0; j < 8; j++) {
        const x = A.s + ((j + 0.5) * (B.s - A.s)) / 8;
        if (x < desde || x > hasta) continue;
        const c: Vec2 = [NA.x + u[0] * (x - A.s) - u[1] * w, NA.y + u[1] * (x - A.s) + u[0] * w];
        if (deViguetas.some((p) => puntoEnPoligono(c, p.pano.contorno))) return true;
      }
    }
    return false;
  };
  const directaEn: [boolean, boolean] = [conPano(0), conPano(1)];
  for (const a of mapeo.anchos ?? []) {
    if (!a.tira || a.viga !== id) continue;
    const [cx, cy] = [0, 1].map((c) => a.poligono.reduce((t, p) => t + p[c]!, 0) / a.poligono.length) as [number, number];
    const x = nudos.reduce<(typeof nudos)[number] | null>((m, y) => {
      const d = (z: typeof y) => Math.hypot(modelo.nudos[z.n]!.x - cx, modelo.nudos[z.n]!.y - cy);
      return !m || d(y) < d(m) ? y : m;
    }, null);
    if (x) directaEn[lado(x, cx, cy)] = true;
  }
  const ext = new Float64Array(12);
  for (const t of piezas.tramos(id)) {
    const [a, b] = [Math.max(desde, t.s0), Math.min(hasta, t.s1)];
    if (!(b - a > eps)) continue;
    const F = cero();
    for (let k = 0; k < nb; k++) {
      piezas.extremos(t.barra, k, ext);
      // Vz' = −qz (`motor/modelo.ts`): con la carga hacia abajo, crece del inicio al fin
      F[k] = ((ext[8]! - ext[2]!) * (b - a)) / (t.s1 - t.s0);
      total[4 * k + 3]! += F[k]!;
    }
    for (const q of [0, 1] as const) if (directaEn[q]) porLado[q].push({ a, b, F });
  }

  // Las estaciones: de cara a cara y en cada viga que acomete
  const n = Math.max(1, Math.ceil((hasta - desde) / PASO_SUSPENSION - 1e-9));
  const s = [...Array.from({ length: n + 1 }, (_, i) => desde + ((hasta - desde) * i) / n), ...acometen.map((t) => t.s)].sort((a, b) => a - b).filter((x, i, l) => i === 0 || x - l[i - 1]! > 1e-9);
  const N = N_SUSPENSION * s.length;
  const porBase = new Float64Array(N * nb);
  const W = Math.min(VENTANA_SUSPENSION, hasta - desde);
  s.forEach((x, i) => {
    const w0 = Math.min(Math.max(desde, x - W / 2), hasta - W);
    /** Suma en el valor `c` de la estación la fuerza F repartida en [a, b], media en la ventana [v0, v0 + largo]. */
    const repartir = (c: number, F: Float64Array, a: number, b: number, v0: number, largo: number) => {
      const comun = Math.min(b, v0 + largo) - Math.max(a, v0);
      if (comun > 0) for (let k = 0; k < nb; k++) porBase[N * k + N_SUSPENSION * i + c]! += (F[k]! * comun) / ((b - a) * largo);
    };
    for (const q of [0, 1] as const) {
      for (const t of porLado[q]) repartir(q, t.F, t.a, t.b, w0, W);
      for (const t of acometen) repartir(2 + q, t.F[q], t.s - t.ancho / 2, t.s + t.ancho / 2, w0, W);
    }
    // La zona de apoyo de la que acomete en esta estación (la de mayor ancho si hay dos)
    const zona = acometen.filter((t) => Math.abs(t.s - x) <= 1e-9).sort((a, b) => b.ancho - a.ancho)[0];
    if (zona) {
      const v0 = zona.s - zona.ancho / 2;
      for (const q of [0, 1] as const) {
        for (const t of porLado[q]) repartir(4, t.F, t.a, t.b, v0, zona.ancho);
        for (const t of acometen) if (Math.abs(t.s - x) <= 1e-9) repartir(4, t.F[q], v0, v0 + zona.ancho, v0, zona.ancho);
      }
    }
  });
  return { s, porBase, total, directaEn };
}
