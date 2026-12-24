/**
 * Partir un forjado en sus faldones (`docs/fem3d/losas-inclinadas.md` §21): una cubierta a dos aguas, o con
 * un faldón por cada alero (a cuatro aguas, a tres si un lado queda de hastial, o la de una planta en L).
 *
 * **La geometría** (`dosAguas`, `variasAguas`), en planta:
 * - a dos aguas, la cumbrera es paralela al alero elegido, a medio fondo o donde se diga;
 * - con todas las aguas, la misma pendiente en todas y los aleros a la misma altura: la cota de un punto
 *   es la pendiente por su distancia al alero que lo alcanza, así que las limas son bisectrices. En un
 *   contorno convexo, el faldón de un alero es lo que queda más cerca de su recta que de las demás, y los
 *   lados que no son aleros cortan los faldones (un hastial). En uno con entrantes, sólo con los lados a
 *   escuadra: el alero que alcanza a un punto es el de su menor distancia según los dos ejes (la del
 *   cuadrado), que da las limahoyas a 45° en los rincones;
 * - un hueco sobre una cumbrera o una lima recorta los faldones que toca: pasa a ser parte de su contorno.
 *
 * **Lo que cuelga del forjado** (`partirEnAguas`), en un paso de deshacer: el primer faldón conserva su id;
 * las cargas de superficie y de borde, los ábacos, los huecos y los datos fuera del modelo (armadura base,
 * incendio, madera) pasan a los faldones a los que tocan. Una viga por cada cumbrera y cada lima que no
 * tenga ya una viga o un muro debajo, salvo que se diga que no.
 *
 * Puro: sin IO.
 */
import { limpiarArmado, type ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { CargaFisica, Losa, ModeloFisico, PanoUnidireccional, Seccion, Vec2 } from "../compilador/fisico.ts";
import { seccionDePano } from "../compilador/vigueta.ts";
import { areaConSigno, defectoPoligono, distanciaASegmento, momentosInterseccion, puntoEnPoligono, recorteRegionConvexo } from "../compilador/poligonos.ts";
import type { Operacion } from "./operaciones.ts";
import { inclinar, leerPlanoForjado, type AlturaPlano } from "./pendiente.ts";
import { indiceIds, type Objeto } from "./referencias.ts";

/** Dos puntos o dos rectas a menos son la misma, m. */
const EPS = 1e-6;
/** El menor lado de un faldón, m (el ε_snap del compilador). */
const LADO_MINIMO = 0.05;
/** Más rectas que éstas en cada eje no se reparten (una planta con entrantes de verdad tiene menos). */
const RECTAS_MAXIMAS = 14;

export interface Agua {
  contorno: Vec2[];
  /** Dos puntos de su alero (el lado bajo). */
  a: Vec2;
  b: Vec2;
  /** Del alero a su punto más alto, en planta, m. */
  h: number;
}

export interface Aguas {
  aguas: Agua[];
  /** Las cumbreras y las limas: cada lado común a dos faldones. */
  lineas: [Vec2, Vec2][];
}

type Funcion = readonly [number, number, number];
const valor = (f: Funcion, q: Vec2) => f[0] * q[0] + f[1] * q[1] + f[2];
const r9 = (x: number) => Math.round(x * 1e9) / 1e9 + 0;
const clave = (q: Vec2) => `${Math.round(q[0] * 1e6)},${Math.round(q[1] * 1e6)}`;
const dist = (a: Vec2, b: Vec2) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** La distancia con signo a la recta ab, positiva a su izquierda. */
function desdeRecta(a: Vec2, b: Vec2): Funcion {
  const l = dist(a, b);
  const [nx, ny] = [-(b[1] - a[1]) / l + 0, (b[0] - a[0]) / l + 0];
  return [nx, ny, -(nx * a[0] + ny * a[1])];
}

/** Lo del polígono con f ≥ 0 (Sutherland–Hodgman). El corte de un lado no depende de su sentido. */
function mitad(p: readonly Vec2[], f: Funcion): Vec2[] {
  const r: Vec2[] = [];
  const d = p.map((q) => {
    const v = valor(f, q);
    return Math.abs(v) <= EPS ? 0 : v;
  });
  p.forEach((A, i) => {
    const j = (i + 1) % p.length;
    const B = p[j]!;
    const [da, db] = [d[i]!, d[j]!];
    if (da >= 0) r.push(A);
    if (da * db < 0) {
      const alReves = A[0] > B[0] || (A[0] === B[0] && A[1] > B[1]);
      const [P, Q, dp, dq] = alReves ? [B, A, db, da] : [A, B, da, db];
      const t = dp / (dp - dq);
      r.push([P[0] + t * (Q[0] - P[0]), P[1] + t * (Q[1] - P[1])]);
    }
  });
  return r;
}

/** Los anillos antihorarios que quedan al juntar polígonos: los lados repetidos en sentidos contrarios se van. */
function juntar(poligonos: readonly (readonly Vec2[])[]): Vec2[][] {
  const lados = new Map<string, [Vec2, Vec2]>();
  for (const p of poligonos)
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length]!;
      const [ka, kb] = [clave(a), clave(b)];
      if (ka === kb) return;
      if (!lados.delete(`${kb}|${ka}`)) lados.set(`${ka}|${kb}`, [a, b]);
    });
  return anillosDe([...lados.values()]);
}

/** Los anillos antihorarios que forman unos lados, cada uno con su interior a la izquierda. */
function anillosDe(lados: readonly [Vec2, Vec2][]): Vec2[][] {
  const salen = new Map<string, [Vec2, Vec2][]>();
  for (const l of lados) salen.set(clave(l[0]), [...(salen.get(clave(l[0])) ?? []), l]);
  const r: Vec2[][] = [];
  const vueltas = 2 * Math.PI;
  for (const inicio of lados) {
    if (!salen.get(clave(inicio[0]))?.includes(inicio)) continue;
    const anillo: Vec2[] = [];
    let l = inicio;
    for (;;) {
      const de = salen.get(clave(l[0]))!;
      de.splice(de.indexOf(l), 1);
      anillo.push(l[0]);
      const sigue = salen.get(clave(l[1])) ?? [];
      if (!sigue.length) break;
      // Donde se tocan dos trozos por un punto, el lado que cierra el mismo trozo
      const atras = Math.atan2(l[0][1] - l[1][1], l[0][0] - l[1][0]);
      const giro = (x: [Vec2, Vec2]) => (((atras - Math.atan2(x[1][1] - x[0][1], x[1][0] - x[0][0])) % vueltas) + vueltas) % vueltas;
      l = sigue.reduce((m, x) => (giro(x) < giro(m) ? x : m));
    }
    r.push(sinAlineados(anillo));
  }
  return r.filter((p) => p.length >= 3 && areaConSigno(p) > EPS);
}

/** Sin los vértices repetidos ni los que van por dentro de un lado. */
function sinAlineados(p: readonly Vec2[]): Vec2[] {
  let r = p.filter((q, i) => dist(q, p[(i + 1) % p.length]!) > EPS);
  for (let i = 0; i < r.length && r.length > 3; ) {
    const [a, b] = [r[(i + r.length - 1) % r.length]!, r[(i + 1) % r.length]!];
    if (distanciaASegmento(r[i]!, a, b) <= EPS) r = r.filter((_, k) => k !== i);
    else i++;
  }
  return r;
}

/** Los puntos nuevos, con los números del contorno donde coinciden con un vértice suyo, y a 1e-9 m. */
function ajustador(contorno: readonly Vec2[]): (q: Vec2) => Vec2 {
  const vistos: Vec2[] = [...contorno];
  return (q) => {
    const v = vistos.find((x) => Math.abs(x[0] - q[0]) <= 2 * EPS && Math.abs(x[1] - q[1]) <= 2 * EPS);
    if (v) return [v[0], v[1]];
    const n: Vec2 = [r9(q[0]), r9(q[1])];
    vistos.push(n);
    return n;
  };
}

/** Los tramos de recta que comparten dos faldones, los seguidos y alineados en uno. */
function lineasComunes(aguas: readonly Agua[]): [Vec2, Vec2][] {
  const r: [Vec2, Vec2][] = [];
  aguas.forEach((A, i) => {
    for (const B of aguas.slice(i + 1))
      A.contorno.forEach((a, k) => {
        const b = A.contorno[(k + 1) % A.contorno.length]!;
        const l = dist(a, b);
        const t = (q: Vec2) => ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / l;
        B.contorno.forEach((c, j) => {
          const d = B.contorno[(j + 1) % B.contorno.length]!;
          const f = desdeRecta(a, b);
          if (Math.abs(valor(f, c)) > 10 * EPS || Math.abs(valor(f, d)) > 10 * EPS) return;
          // En sentidos contrarios: el trozo que comparten
          const [t0, t1] = [Math.max(0, t(d)), Math.min(l, t(c))];
          if (t1 - t0 <= LADO_MINIMO) return;
          const en = (s: number): Vec2 => (Math.abs(s) <= 2 * EPS ? a : Math.abs(s - l) <= 2 * EPS ? b : Math.abs(s - t(c)) <= EPS ? c : d);
          r.push([en(t0), en(t1)]);
        });
      });
  });
  // Dos trozos de la misma cumbrera, seguidos: uno
  for (let i = 0; i < r.length; i++)
    for (let j = i + 1; j < r.length; j++) {
      const [[a, b], [c, d]] = [r[i]!, r[j]!];
      const f = desdeRecta(a, b);
      if (Math.abs(valor(f, c)) > 10 * EPS || Math.abs(valor(f, d)) > 10 * EPS) continue;
      const toca = [a, b].find((x) => dist(x, c) <= 2 * EPS || dist(x, d) <= 2 * EPS);
      if (!toca) continue;
      r[i] = [toca === a ? b : a, dist(toca, c) <= 2 * EPS ? d : c];
      r.splice(j, 1);
      [i, j] = [-1, r.length];
    }
  return r;
}

const PEQUENO = "Saldría un faldón con un lado de menos de 5 cm: quite antes ese retranqueo del contorno.";

/** Comprueba el reparto (lo cubre todo, sin astillas) y le pone sus líneas. */
function rematar(aguas: Agua[], area: number): Aguas | { error: string } {
  const suma = aguas.reduce((s, x) => s + Math.abs(areaConSigno(x.contorno)), 0);
  if (aguas.some((x) => defectoPoligono(x.contorno, LADO_MINIMO * 0.999) !== null)) return { error: PEQUENO };
  if (Math.abs(suma - area) > 1e-5 * area) return { error: "No se ha podido repartir este contorno en faldones." };
  return { aguas, lineas: lineasComunes(aguas) };
}

/** Los trozos de los lados de `p`, partidos donde los cortan los de `q`, con el punto medio dentro o fuera de `q`. */
function trozosLados(p: readonly Vec2[], q: readonly Vec2[], dentro: boolean): [Vec2, Vec2][] {
  return p.flatMap((a, i) => {
    const b = p[(i + 1) % p.length]!;
    const l = dist(a, b);
    const f = desdeRecta(a, b);
    const ts = [0, l];
    q.forEach((c, j) => {
      const d = q[(j + 1) % q.length]!;
      const [dc, dd] = [valor(f, c), valor(f, d)];
      const t = (x: Vec2) => ((x[0] - a[0]) * (b[0] - a[0]) + (x[1] - a[1]) * (b[1] - a[1])) / l;
      if (Math.abs(dc) <= EPS) ts.push(t(c));
      if (Math.abs(dd) > EPS && Math.abs(dc) > EPS && dc * dd < 0) ts.push(t(c) + ((t(d) - t(c)) * dc) / (dc - dd));
    });
    const orden = ts.filter((t) => t >= 0 && t <= l).sort((x, y) => x - y);
    const en = (t: number): Vec2 => (t <= EPS ? a : t >= l - EPS ? b : [a[0] + ((b[0] - a[0]) * t) / l, a[1] + ((b[1] - a[1]) * t) / l]);
    return orden.slice(1).flatMap((t1, k): [Vec2, Vec2][] => {
      const t0 = orden[k]!;
      return t1 - t0 > 2 * EPS && puntoEnPoligono(en((t0 + t1) / 2), q) === dentro ? [[en(t0), en(t1)]] : [];
    });
  });
}

/** Con un hueco sobre una cumbrera o una lima (una escalera, un patio), los faldones que toca, recortados por él. */
function conHuecos(contorno: readonly Vec2[], r: Aguas, huecos: readonly (readonly Vec2[])[]): Aguas | { error: string } {
  const cruzan = huecos.filter((h) => !r.aguas.some((q) => dentroDe(h, q.contorno)));
  if (!cruzan.length) return r;
  const ajusta = ajustador([...contorno, ...cruzan.flat(), ...r.aguas.flatMap((q) => q.contorno)]);
  let aguas = r.aguas;
  for (const h0 of cruzan) {
    const h = antihorario(h0);
    aguas = aguas.flatMap((q): Agua[] => {
      if (comun(q.contorno, h) <= EPS) return [q];
      const lados = [...trozosLados(q.contorno, h, false), ...trozosLados(h, q.contorno, true).map(([a, b]): [Vec2, Vec2] => [b, a])];
      return anillosDe(lados.map(([a, b]): [Vec2, Vec2] => [ajusta(a), ajusta(b)])).map((c) => ({ ...q, contorno: c }));
    });
  }
  return rematar(aguas, area(contorno) - cruzan.reduce((s, h) => s + area(h), 0));
}

const antihorario = (c: readonly Vec2[]): Vec2[] => (areaConSigno(c) < 0 ? [...c].reverse() : [...c]).map((q) => [q[0], q[1]]);

/** A dos aguas desde el lado `i`: la cumbrera, paralela a él a `cumbrera` m (por defecto, a medio fondo). */
export function dosAguas(contorno: readonly Vec2[], i: number, cumbrera?: number): Aguas | { error: string } {
  const [a0, b0] = [contorno[i]!, contorno[(i + 1) % contorno.length]!];
  let f = desdeRecta(a0, b0);
  if (areaConSigno(contorno) < 0) f = [-f[0], -f[1], -f[2]];
  const d = contorno.map((q) => valor(f, q));
  if (Math.min(...d) < -EPS) return { error: "Ese lado está en un entrante: elija como alero uno de los de fuera." };
  const D = Math.max(...d);
  const c = cumbrera ?? D / 2;
  if (!(c > LADO_MINIMO && c < D - LADO_MINIMO)) return { error: `La cumbrera tiene que quedar entre los dos aleros, a menos de ${String(Math.round(D * 100) / 100).replace(".", ",")} m de éste.` };
  const ajusta = ajustador(contorno);
  const p = antihorario(contorno);
  // El otro alero: el lado que haya en esa recta o, sin él (un contorno que no es paralelo), la recta misma
  const enfrente = contorno.findIndex((_, k) => Math.abs(d[k]! - D) <= EPS && Math.abs(d[(k + 1) % d.length]! - D) <= EPS);
  const lejos: [Vec2, Vec2] = enfrente >= 0 ? [contorno[enfrente]!, contorno[(enfrente + 1) % contorno.length]!] : [[r9(a0[0] + D * f[0]), r9(a0[1] + D * f[1])], [r9(b0[0] + D * f[0]), r9(b0[1] + D * f[1])]];
  const trozos = (g: Funcion) => juntar([mitad(p, g)]).map((x) => x.map(ajusta));
  return rematar([
    ...trozos([-f[0], -f[1], c - f[2]]).map((x): Agua => ({ contorno: x, a: a0, b: b0, h: c })),
    ...trozos([f[0], f[1], f[2] - c]).map((x): Agua => ({ contorno: x, a: lejos[0], b: lejos[1], h: D - c })),
  ], area(contorno));
}

/** Un faldón por cada alero, todos con la misma pendiente; `aleros`, los lados que lo son (por defecto, todos). */
export function variasAguas(contorno: readonly Vec2[], aleros?: readonly number[]): Aguas | { error: string } {
  const p = sinAlineados(antihorario(contorno));
  const n = p.length;
  if (n < 3) return { error: "El contorno no es un polígono." };
  const son = aleros ?? contorno.map((_, i) => i);
  // Un lado del contorno sin vértices intermedios es alero si lo es alguno de los que lo forman
  const esAlero = p.map((a, k) => {
    const b = p[(k + 1) % n]!;
    return son.some((i) => [contorno[i]!, contorno[(i + 1) % contorno.length]!].every((q) => distanciaASegmento(q, a, b) <= EPS));
  });
  const f = p.map((a, k) => desdeRecta(a, p[(k + 1) % n]!));
  const ajusta = ajustador(contorno);
  if (esAlero.filter(Boolean).length < 2) return { error: "Hacen falta dos aleros como mínimo: con uno, el forjado sube entero desde él." };
  if (f.every((g) => p.every((q) => valor(g, q) >= -EPS))) {
    const aguas = p.flatMap((a, k): Agua[] => {
      if (!esAlero[k]) return [];
      let x = p;
      f.forEach((g, j) => {
        // Dos aleros en la misma recta no los hay (son un solo lado): la diferencia no es nula
        if (j !== k && esAlero[j] && x.length) x = mitad(x, [g[0] - f[k]![0], g[1] - f[k]![1], g[2] - f[k]![2]]);
      });
      const c = sinAlineados(x.map(ajusta));
      return c.length >= 3 && areaConSigno(c) > EPS ? [{ contorno: c, a, b: p[(k + 1) % n]!, h: Math.max(...c.map((q) => valor(f[k]!, q))) }] : [];
    });
    return rematar(aguas, area(contorno));
  }
  if (esAlero.includes(false)) return { error: "En una planta con entrantes, todos los lados tienen que ser aleros." };
  return aEscuadra(contorno, p, ajusta);
}

/** Con entrantes y los lados a escuadra: se corta el plano por todas las posibles limas y cada celda es de su alero. */
function aEscuadra(contorno: readonly Vec2[], p: readonly Vec2[], ajusta: (q: Vec2) => Vec2): Aguas | { error: string } {
  const n = p.length;
  const k0 = p.reduce((m, _, k) => (dist(p[k]!, p[(k + 1) % n]!) > dist(p[m]!, p[(m + 1) % n]!) ? k : m), 0);
  const [a, b] = [p[k0]!, p[(k0 + 1) % n]!];
  // Los ejes de la planta; según X e Y, con sus mismos números
  const L = dist(a, b);
  const recto = a[0] === b[0] || a[1] === b[1];
  const e: Vec2 = recto ? [1, 0] : [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  const aqui = (q: Vec2): Vec2 => (recto ? [q[0], q[1]] : [q[0] * e[0] + q[1] * e[1], -q[0] * e[1] + q[1] * e[0]]);
  const alli = (q: Vec2): Vec2 => (recto ? q : [q[0] * e[0] - q[1] * e[1], q[0] * e[1] + q[1] * e[0]]);
  const w = p.map(aqui);
  type Lado = { eje: 0 | 1; en: number; s0: number; s1: number; dentro: 1 | -1 };
  const lados: Lado[] = [];
  for (let k = 0; k < n; k++) {
    const [P, Q] = [w[k]!, w[(k + 1) % n]!];
    const eje = Math.abs(P[0] - Q[0]) <= 1e-4 ? 0 : Math.abs(P[1] - Q[1]) <= 1e-4 ? 1 : null;
    if (eje === null) return { error: "En una planta con entrantes, los lados tienen que ir a escuadra. Si es casi recta, «Alinear» la cuadra; si no, divídala antes en forjados sin entrantes." };
    const o = eje === 0 ? 1 : 0;
    // Antihorario: el interior, a la izquierda
    const dentro = eje === 0 ? (Q[1] > P[1] ? -1 : 1) : Q[0] > P[0] ? 1 : -1;
    lados.push({ eje, en: (P[eje] + Q[eje]) / 2, s0: Math.min(P[o], Q[o]), s1: Math.max(P[o], Q[o]), dentro });
  }
  const distintos = (xs: number[]) => [...xs].sort((x, y) => x - y).filter((x, i, l) => i === 0 || x - l[i - 1]! > 1e-4);
  const [us, vs] = [distintos(lados.filter((l) => l.eje === 0).map((l) => l.en)), distintos(lados.filter((l) => l.eje === 1).map((l) => l.en))];
  if (us.length > RECTAS_MAXIMAS || vs.length > RECTAS_MAXIMAS) return { error: "La planta tiene demasiados entrantes para repartirla sola: divídala antes en forjados más sencillos." };
  const medias = (xs: number[]) => distintos(xs.flatMap((x, i) => xs.slice(i + 1).map((y) => (x + y) / 2)));
  const sumas = distintos(us.flatMap((u) => vs.map((v) => u + v)));
  const restas = distintos(us.flatMap((u) => vs.map((v) => u - v)));
  const cortar = (celdas: Vec2[][], g: Funcion) => celdas.flatMap((c) => [mitad(c, g), mitad(c, [-g[0], -g[1], -g[2]])].filter((x) => x.length >= 3 && areaConSigno(x) > EPS * EPS));
  const centro = (c: readonly Vec2[]): Vec2 => [c.reduce((s, q) => s + q[0], 0) / c.length, c.reduce((s, q) => s + q[1], 0) / c.length];
  let celdas: Vec2[][] = [[[us[0]!, vs[0]!], [us.at(-1)!, vs[0]!], [us.at(-1)!, vs.at(-1)!], [us[0]!, vs.at(-1)!]]];
  for (const u of us) celdas = cortar(celdas, [1, 0, -u]);
  for (const v of vs) celdas = cortar(celdas, [0, 1, -v]);
  celdas = celdas.filter((c) => puntoEnPoligono(centro(c), w));
  for (const u of medias(us)) celdas = cortar(celdas, [1, 0, -u]);
  for (const v of medias(vs)) celdas = cortar(celdas, [0, 1, -v]);
  // Las diagonales, sin los √2: `mitad` mide a EPS, y no hace falta más
  for (const s of sumas) celdas = cortar(celdas, [1, 1, -s]);
  for (const s of restas) celdas = cortar(celdas, [1, -1, -s]);
  const porPlano = new Map<string, { l: Lado; celdas: Vec2[][] }>();
  for (const c of celdas) {
    const q = centro(c);
    let mejor: { l: Lado; d: number } | null = null;
    for (const l of lados) {
      const d = (q[l.eje] - l.en) * l.dentro;
      const s = q[l.eje === 0 ? 1 : 0];
      const fuera = Math.max(l.s0 - s, s - l.s1, 0);
      if (d > 0 && d >= fuera && (!mejor || d < mejor.d - 1e-9)) mejor = { l, d };
    }
    if (!mejor) return { error: "No se ha podido repartir este contorno en faldones." };
    const en = mejor.l;
    const k = `${en.eje}|${en.dentro}|${(en.eje === 0 ? us : vs).findIndex((x) => Math.abs(x - en.en) <= 1e-4)}`;
    const x = porPlano.get(k);
    if (x) x.celdas.push(c);
    else porPlano.set(k, { l: en, celdas: [c] });
  }
  const aguas: Agua[] = [];
  for (const { l, celdas: cs } of porPlano.values())
    for (const anillo of juntar(cs)) {
      const c = sinAlineados(anillo.map((q) => ajusta(alli(q))));
      // Su alero: el lado más largo que tiene en la recta
      let alero: [Vec2, Vec2] | null = null;
      c.forEach((P, k) => {
        const Q = c[(k + 1) % c.length]!;
        if ([P, Q].every((x) => Math.abs(aqui(x)[l.eje] - l.en) <= 2e-4) && (!alero || dist(P, Q) > dist(...alero))) alero = [P, Q];
      });
      if (!alero) return { error: "No se ha podido repartir este contorno en faldones." };
      aguas.push({ contorno: c, a: alero[0], b: alero[1], h: Math.max(...c.map((q) => (aqui(q)[l.eje] - l.en) * l.dentro)) });
    }
  // En el orden de los lados del contorno: el primero conserva el id
  const orden = (x: Agua) => p.findIndex((P, k) => distanciaASegmento(x.a, P, p[(k + 1) % n]!) <= 1e-3 && distanciaASegmento(x.b, P, p[(k + 1) % n]!) <= 1e-3);
  aguas.sort((x, y) => orden(x) - orden(y));
  return rematar(aguas, area(contorno));
}

// ─── Partir un forjado del modelo ───────────────────────────────────────────────────────────────

export interface PedidoAguas {
  /** A dos aguas desde el lado `lado`, o un faldón por alero. */
  como: { tipo: "dos"; lado: number; cumbrera?: number } | { tipo: "varias"; aleros?: readonly number[] };
  /** La altura de los aleros, m sobre la cota de la planta (sin ella, la que tiene el forjado). */
  bajo?: number;
  /** En tanto por uno (a dos aguas, la del lado elegido), o la altura de la cumbrera, m sobre la cota de la planta. */
  sube: { pendiente: number } | { altura: number };
  /** false, sin vigas en las cumbreras y las limas. */
  vigas?: boolean;
}

export interface Faldon extends Agua {
  plano: NonNullable<Losa["plano"]>;
  pendiente: number;
  /** La dirección que le toca (la de su eje 1), si cambia. */
  direccion?: number;
}

export type PropuestaAguas = { ok: true; faldones: Faldon[]; lineas: [Vec2, Vec2][]; bajo: number; alto: number } | { ok: false; mensaje: string };

type Forjado = { coleccion: "losas"; f: Losa } | { coleccion: "panos"; f: PanoUnidireccional };

function forjadoDe(m: ModeloFisico, id: string): Forjado | null {
  const l = m.losas?.find((x) => x.id === id);
  if (l) return { coleccion: "losas", f: l };
  const p = m.panos?.find((x) => x.id === id);
  return p ? { coleccion: "panos", f: p } : null;
}

/** El último reparto: con el cursor encima se pide el mismo a cada movimiento. */
let ultimo: { clave: string; r: Aguas | { error: string } } | null = null;
function reparto({ contorno, huecos = [] }: Losa | PanoUnidireccional, como: PedidoAguas["como"]): Aguas | { error: string } {
  const k = JSON.stringify([contorno, huecos, como]);
  if (ultimo?.clave !== k) {
    const r = como.tipo === "dos" ? dosAguas(contorno, como.lado, como.cumbrera) : variasAguas(contorno, como.aleros);
    ultimo = { clave: k, r: "error" in r ? r : conHuecos(contorno, r, huecos) };
  }
  return ultimo.r;
}

/** Cómo quedaría el forjado partido en aguas (o por qué no se puede), sin tocar nada. */
export function propuestaAguas(m: ModeloFisico, id: string, t: PedidoAguas): PropuestaAguas {
  const mal = (mensaje: string): PropuestaAguas => ({ ok: false, mensaje });
  const x = forjadoDe(m, id);
  if (!x || (x.coleccion === "losas" && x.f.cimentacion)) return mal("Sólo se parte en aguas un forjado que no sea de cimentación.");
  const { f } = x;
  const r = reparto(f, t.como);
  if ("error" in r) return mal(r.error);
  const leido = leerPlanoForjado(m, f);
  if (leido && !("error" in leido) && leido.entrePlantas) return mal(`${id} es una rampa: no se parte en aguas.`);
  const bajo: AlturaPlano = { dz: t.bajo ?? (leido && !("error" in leido) ? leido.bajo.dz : (f.desnivel ?? 0)) };
  // La cota sube desde los aleros; a dos aguas, las dos llegan a la cumbrera
  const h0 = t.como.tipo === "dos" ? r.aguas[0]!.h : Math.max(...r.aguas.map((q) => q.h));
  const H = "pendiente" in t.sube ? t.sube.pendiente * h0 : t.sube.altura - bajo.dz;
  const faldones: Faldon[] = [];
  const direccion = x.coleccion === "losas" ? (x.f.eje1 ?? 0) : x.f.direccion;
  for (const q of r.aguas) {
    const pendiente = t.como.tipo === "dos" ? H / q.h : H / h0;
    const i = inclinar(m, { planta: f.planta, contorno: q.contorno, direccion, viguetas: x.coleccion === "panos" }, q.a, q.b, bajo, { pendiente });
    if (!i.ok) return mal(i.mensaje);
    faldones.push({ ...q, plano: i.plano, pendiente: i.pendiente, ...(i.cambios.direccion !== undefined ? { direccion: Number(i.cambios.direccion.replace(",", ".")) } : {}) });
  }
  return { ok: true, faldones, lineas: r.lineas, bajo: bajo.dz, alto: r9(bajo.dz + H) };
}

const area = (p: readonly Vec2[]) => Math.abs(areaConSigno(p));
const comun = (p: readonly Vec2[], q: readonly Vec2[]) => Math.abs(momentosInterseccion({ contorno: p, huecos: [] }, q).A);
/** ¿Está `h` entero en `c`? */
const dentroDe = (h: readonly Vec2[], c: readonly Vec2[]) => comun(h, c) >= area(h) * (1 - 1e-6);

/** Lo de cada ábaco que cae en el faldón, sin tocar los que caen enteros en él (o sólo se salen del forjado). */
function abacosDe(abacos: readonly (readonly Vec2[])[], k: number, faldones: readonly Faldon[]): (readonly Vec2[])[] {
  return abacos.flatMap((z) => {
    const partes = faldones.map((q) => comun(q.contorno, z));
    const total = partes.reduce((s, x) => s + x, 0);
    if (!(partes[k]! > 1e-4)) return [];
    if (partes[k]! >= total * (1 - 1e-6)) return [z];
    const r = recorteRegionConvexo({ contorno: faldones[k]!.contorno, huecos: [] }, z)?.[0];
    return r ? [sinAlineados(antihorario(r)).map((q): Vec2 => [r9(q[0]), r9(q[1])])] : [];
  });
}

/** Lo que del tramo ab no lleva ya debajo una viga de su planta o un muro que llega a ella, por su eje. */
function sinViga(m: ModeloFisico, planta: string, a: Vec2, b: Vec2): [Vec2, Vec2][] {
  const l = dist(a, b);
  const f = desdeRecta(a, b);
  const t = (q: Vec2) => ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / l;
  const k = m.plantas.findIndex((p) => p.id === planta);
  const enPlanta = (id: string) => m.plantas.findIndex((p) => p.id === id);
  const lineas = [...(m.vigas ?? []).filter((v) => v.planta === planta).map((v) => v.puntos), ...(m.muros ?? []).filter((w) => enPlanta(w.hasta) <= k && k <= enPlanta(w.desde)).map((w) => w.puntos)];
  const tapados: [number, number][] = lineas.flatMap((ps) =>
    ps.slice(1).flatMap((q, i): [number, number][] => {
      const p = ps[i]!;
      if (Math.abs(valor(f, p)) > 0.15 || Math.abs(valor(f, q)) > 0.15) return [];
      const [s0, s1] = [Math.max(0, Math.min(t(p), t(q))), Math.min(l, Math.max(t(p), t(q)))];
      return s1 > s0 ? [[s0, s1]] : [];
    }),
  );
  tapados.sort((x, y) => x[0] - y[0]);
  const en = (s: number): Vec2 => (s <= 0 ? a : s >= l ? b : [r9(a[0] + ((b[0] - a[0]) * s) / l), r9(a[1] + ((b[1] - a[1]) * s) / l)]);
  const r: [Vec2, Vec2][] = [];
  let desde = 0;
  for (const [s0, s1] of [...tapados, [l, l] as const]) {
    if (s0 - desde > 0.3) r.push([en(desde), en(Math.min(s0, l))]);
    desde = Math.max(desde, s1);
  }
  return r;
}

/** Ancho de las vigas de las cumbreras y las limas, m: el de los zunchos. */
const ANCHO_VIGA = 0.3;

export interface Partido {
  operacion: Operacion;
  etiqueta: string;
  /** Los faldones, por su id. */
  ids: string[];
  avisos: string[];
}

/** El forjado `id` partido en aguas: la operación entera, con todo lo que cuelga de él (o por qué no se puede). */
export function partirEnAguas(m: ModeloFisico, armado: ArmadoProyecto | undefined, id: string, t: PedidoAguas): Partido | { error: string } {
  const p = propuestaAguas(m, id, t);
  if (!p.ok) return { error: p.mensaje };
  const x = forjadoDe(m, id)!;
  const { faldones } = p;
  const usados = new Set(indiceIds(m).keys());
  const nuevo = (base: string, desde = 1) => {
    for (let i = desde; ; i++)
      if (!usados.has(`${base}${i}`)) {
        usados.add(`${base}${i}`);
        return `${base}${i}`;
      }
  };
  // F1 → F1, y los demás con el número siguiente de su serie
  const serie = /^(.*?)(\d+)$/.exec(id);
  const ids = faldones.map((_, i) => (i === 0 ? id : serie ? nuevo(serie[1]!, Number(serie[2]) + 1) : nuevo(`${id}-`, 2)));
  const avisos: string[] = [];
  const ops: Operacion[] = [];

  faldones.forEach((q, i) => {
    const { desnivel: _d, huecos: _h, ...resto } = x.f as Losa & PanoUnidireccional;
    const o: Record<string, unknown> = { ...resto, id: ids[i]!, contorno: q.contorno, plano: q.plano };
    const huecos = (x.f.huecos ?? []).filter((h) => dentroDe(h, q.contorno));
    if (huecos.length) o.huecos = huecos;
    if (q.direccion !== undefined) o[x.coleccion === "losas" ? "eje1" : "direccion"] = q.direccion;
    if (x.coleccion === "losas" && x.f.reticular?.abacos) o.reticular = { ...x.f.reticular, abacos: abacosDe(x.f.reticular.abacos, i, faldones) };
    const objeto = o as unknown as Objeto;
    ops.push(i === 0 ? { op: "cambiar", coleccion: x.coleccion, id, objeto } : { op: "crear", coleccion: x.coleccion, objeto });
  });

  // Las cargas que lo nombran: a cada faldón, la misma por m² (o por m de los bordes de fuera)
  const idCarga = (base: string) => {
    for (let i = 2; ; i++)
      if (!usados.has(`${base}-${i}`)) {
        usados.add(`${base}-${i}`);
        return `${base}-${i}`;
      }
  };
  for (const c of m.cargas ?? []) {
    if (c.tipo === "superficie" && (c.losa === id || c.pano === id)) {
      const tocan = faldones.map((q, i) => ({ q, id: ids[i]! })).filter(({ q }) => !c.zona || comun(q.contorno, c.zona) > 1e-6);
      tocan.forEach((y, i) => {
        const o = { ...c, id: i === 0 ? c.id : idCarga(c.id), ...(c.losa === id ? { losa: y.id } : { pano: y.id }) };
        ops.push(i === 0 ? { op: "cambiar", coleccion: "cargas", id: c.id, objeto: o as unknown as Objeto } : { op: "crear", coleccion: "cargas", objeto: o as unknown as Objeto });
      });
    } else if (c.tipo === "borde") {
      const todos = (l: typeof c.excepto): typeof c.excepto => l?.flatMap((y) => ("junto" in y && y.junto === id ? ids.map((junto) => ({ junto })) : [y]));
      if (c.losa === id)
        ids.forEach((losa, i) => {
          // Por las cumbreras y las limas no hay borde: el encuentro con cada uno de los demás
          const excepto = [...(todos(c.excepto) ?? []), ...ids.filter((y) => y !== losa).map((junto) => ({ junto }))];
          const o: CargaFisica = { ...c, id: i === 0 ? c.id : idCarga(c.id), losa, excepto };
          ops.push(i === 0 ? { op: "cambiar", coleccion: "cargas", id: c.id, objeto: o as unknown as Objeto } : { op: "crear", coleccion: "cargas", objeto: o as unknown as Objeto });
        });
      else if (c.excepto?.some((y) => "junto" in y && y.junto === id)) ops.push({ op: "cambiar", coleccion: "cargas", id: c.id, objeto: { ...c, excepto: todos(c.excepto) } as unknown as Objeto });
    }
  }

  const vigas = t.vigas === false ? [] : p.lineas.flatMap(([a, b]) => sinViga(m, x.f.planta, a, b));
  if (vigas.length) {
    const s = seccionViga(m, x);
    if (!s) avisos.push("Sin vigas en las cumbreras ni en las limas: el forjado no es de hormigón. Póngalas con la herramienta Viga o Barra.");
    else {
      if (s.nueva) ops.push({ op: "crear", coleccion: "secciones", objeto: s.seccion as unknown as Objeto });
      for (const puntos of vigas) ops.push({ op: "crear", coleccion: "vigas", objeto: { id: nuevo("V"), planta: x.f.planta, puntos, seccion: s.seccion.id } as unknown as Objeto });
    }
  } else if (t.vigas === false && x.coleccion === "panos" && p.lineas.some(([a, b]) => sinViga(m, x.f.planta, a, b).length))
    avisos.push("Las viguetas que llegan a la cumbrera o a una lima necesitan ahí una viga o un muro en que apoyar.");

  const a = armadoPartido(armado, id, ids, avisos);
  if (a) ops.push({ op: "armado", armado: a });
  const que = t.como.tipo === "dos" ? "a dos aguas" : `en ${faldones.length} aguas`;
  return { operacion: { op: "lote", operaciones: ops }, etiqueta: `${id}, ${que}${vigas.length && !avisos.length ? ` con ${vigas.length} ${vigas.length === 1 ? "viga" : "vigas"}` : ""}`, ids, avisos };
}

/** La sección de esas vigas: 30 cm por el canto del forjado, de su hormigón (una que ya haya, o nueva). */
function seccionViga(m: ModeloFisico, x: Forjado): { seccion: Seccion; nueva: boolean } | null {
  const vigueta = x.coleccion === "panos" ? seccionDePano(m, x.f) : undefined;
  const material = x.coleccion === "losas" ? x.f.material : vigueta?.material;
  const h = x.coleccion === "losas" ? x.f.espesor : vigueta && "h" in vigueta ? vigueta.h : undefined;
  if (!h || m.materiales.find((y) => y.id === material)?.tipo !== "hormigon") return null;
  const igual = m.secciones.find((s) => s.forma === "rectangular" && s.material === material && Math.abs(s.b - ANCHO_VIGA) < 1e-9 && Math.abs(s.h - h) < 1e-9 && !(m.pilares ?? []).some((q) => q.seccion === s.id));
  if (igual) return { seccion: igual, nueva: false };
  const base = `V${Math.round(ANCHO_VIGA * 100)}x${Math.round(h * 100)}`;
  let id = base;
  for (let i = 2; m.secciones.some((s) => s.id === id); i++) id = `${base}-${i}`;
  return { seccion: { id, material: material!, forma: "rectangular", b: ANCHO_VIGA, h }, nueva: true };
}

/** El armado, con lo de `id` en todos sus faldones; de lo armado en barras, sólo la base que escribió el usuario. */
function armadoPartido(a: ArmadoProyecto | undefined, id: string, ids: readonly string[], avisos: string[]): ArmadoProyecto | null {
  if (!a) return null;
  const repartir = <T,>(de: Record<string, T> | undefined): Record<string, T> | undefined => (de && id in de ? { ...de, ...Object.fromEntries(ids.map((y) => [y, de[id]!])) } : de);
  const [losas, madera, incendio] = [repartir(a.losas), repartir(a.madera), repartir(a.incendio)];
  let forjados = a.forjados;
  const f = forjados?.[id];
  if (f) {
    const { [id]: _, ...otros } = forjados!;
    forjados = f.baseFija ? { ...otros, ...Object.fromEntries(ids.map((y) => [y, { base: f.base, ...(f.abacos ? { abacos: f.abacos } : {}), baseFija: true }])) } : otros;
    avisos.push(`Los refuerzos de ${id} eran del forjado entero y se han quitado: proponga de nuevo el armado en Comprobación.`);
  }
  if (losas === a.losas && madera === a.madera && incendio === a.incendio && forjados === a.forjados) return null;
  return limpiarArmado({ ...a, losas, madera, incendio, forjados }) ?? {};
}

// ─── Varios faldones a la vez ───────────────────────────────────────────────────────────────────

export interface PlanosJuntos {
  /** La pendiente, en tanto por uno, si es la misma en todos. */
  pendiente: number | null;
  /** La altura de los lados bajos, si es la misma en todos, y la más alta de los altos; m sobre su planta. */
  bajo: number | null;
  alto: number;
}

/** Las alturas de unos forjados inclinados de la misma planta (null si alguno no lo es, o es una rampa). */
export function leerPlanos(m: ModeloFisico, ids: readonly string[]): PlanosJuntos | null {
  const fs = ids.map((id) => forjadoDe(m, id)?.f);
  if (!fs.length || fs.some((f) => !f?.plano || f.planta !== fs[0]!.planta)) return null;
  const ls = fs.map((f) => leerPlanoForjado(m, f!));
  const rs = ls.flatMap((l) => (l && !("error" in l) && !l.entrePlantas && l.bajo.planta === undefined ? [l] : []));
  if (rs.length < ls.length) return null;
  const misma = (xs: number[], tol: number) => (Math.max(...xs) - Math.min(...xs) <= tol ? xs[0]! : null);
  return { pendiente: misma(rs.map((r) => r.pendiente), 1e-6), bajo: misma(rs.map((r) => r.bajo.dz), 1e-6), alto: Math.max(...rs.map((r) => r.alto.dz)) };
}

/**
 * Cambia a la vez las alturas de unos faldones sin que dejen de casar: `bajo` los sube o baja enteros;
 * `alto` o `pendiente` los estira desde el lado más bajo de todos, con sus pendientes en proporción.
 */
export function cambiarPlanos(m: ModeloFisico, ids: readonly string[], c: { bajo: number } | { alto: number } | { pendiente: number }): { operacion: Operacion } | { error: string } {
  const j = leerPlanos(m, ids);
  if (!j) return { error: "Sólo con forjados inclinados de la misma planta." };
  const fs = ids.map((id) => forjadoDe(m, id)!);
  const leidos = fs.map((x) => leerPlanoForjado(m, x.f) as Exclude<ReturnType<typeof leerPlanoForjado>, null | { error: string }>);
  const z0 = Math.min(...leidos.map((l) => l.bajo.dz));
  let [k, sube] = [1, 0];
  if ("bajo" in c) sube = c.bajo - z0;
  else if ("alto" in c) k = (c.alto - z0) / (j.alto - z0);
  else if (j.pendiente === null) return { error: "No tienen la misma pendiente: cambie la altura de la cumbrera." };
  else k = c.pendiente / j.pendiente;
  if (!(k > 1e-6)) return { error: "La cumbrera quedaría a la altura de los aleros o por debajo." };
  const empinado = Math.max(...leidos.map((l) => l.pendiente)) * k;
  if (empinado > 1 + 1e-9) return { error: `Saldría al ${Math.round(100 * empinado)} %, más de 45°: de ahí en adelante es un muro.` };
  return {
    operacion: {
      op: "lote",
      operaciones: fs.map((x): Operacion => {
        const plano = x.f.plano!.map((q) => {
          const { dz: _, ...resto } = q;
          const dz = r9(z0 + ((q.dz ?? 0) - z0) * k + sube);
          return dz ? { ...resto, dz } : resto;
        });
        return { op: "cambiar", coleccion: x.coleccion, id: x.f.id, objeto: { ...x.f, plano } as unknown as Objeto };
      }),
    },
  };
}
