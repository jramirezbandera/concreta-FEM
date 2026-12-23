/**
 * Fase VC (`docs/fem3d/viento-cubiertas.md` §4): el faldón de una cubierta de barras. Recoge las cargas
 * por m² y las pasa a las barras y vigas que lo sostienen (`apoya`). Es sólo una superficie de carga: no
 * da rigidez, ni arriostra, ni reparte lo que le llega como un diafragma.
 *
 * **El reparto es estático.** El tablero trabaja en la dirección perpendicular a sus apoyos: a los que van
 * paralelos (las correas o los pares), sin que las limatesas la tuerzan; sin dos paralelos, a la media de todos. En cada franja va de apoyo en apoyo, biapoyado: la regla de la palanca, como un paño de
 * viguetas (C4-e). El vuelo más allá del último apoyo lo equilibra con otro de dentro, que se descarga: el más
 * cercano que esté al menos a lo que mide el vuelo o, si no hay ninguno, el más lejano. Los apoyos de una
 * franja son los de todo su ancho, también a través de un hueco (el brochal de una claraboya).
 *
 * En una franja con menos de dos apoyos el tablero no se sostiene: es un error, no se reparte de otra forma. La
 * única excepción es la punta de un alero junto a una limatesa: si la franja mide menos de `PUNTA` y entre todas
 * no pasan del 5 % del faldón, su carga va entera al único apoyo que tiene (sin su momento, como mucho a 1 m).
 *
 * **La carga de cada pieza** es lineal por trozos y tiene, en cada trozo, la fuerza y el momento exactos de lo
 * que le llega: la suma es la carga del faldón, en fuerza y en momento. Va en el eje de la pieza, sin contar
 * lo que éste se separa del plano del tablero.
 *
 * **El plano** es el de los ejes de sus apoyos (por mínimos cuadrados), así que sigue a las barras cuando se
 * mueven; ninguno puede separarse de él más de `SEPARACION_PLANO`.
 *
 * `resolverFaldones` cambia las cargas de superficie sobre un faldón por las de sus barras y vigas antes de
 * validar, como las de borde (`bordes.ts`), y lo usa quien reparte las cargas sin compilar.
 *
 * Puro: sin IO.
 */
import type { Vec3 } from "../motor/modelo.ts";
import { puntosBarra } from "./barras.ts";
import { cotasPlantas } from "./cotas.ts";
import type { CargaFisica, Faldon, ModeloFisico, Vec2 } from "./fisico.ts";
import { defectoPoligono, momentosRegion, type Region } from "./poligonos.ts";

export type CargaSuperficie = Extract<CargaFisica, { tipo: "superficie" }>;
export type CargaPieza = Extract<CargaFisica, { tipo: "barra" | "viga" | "pilar" }>;
/** `pie`: el pie de una fachada (el suelo o un forjado con diafragma), que no es una pieza. */
export type TipoApoyo = "barra" | "viga" | "pilar" | "pie";

/** Lo que puede separarse un apoyo del plano del faldón, m: una correa por encima del par, un durmiente por debajo. */
export const SEPARACION_PLANO = 0.3;
/** Un apoyo a esta distancia del borde del faldón, por fuera, cuenta como en él (el durmiente en el alero), m. */
const EN_BORDE = 0.05;
/** Un apoyo a menos de este ángulo de la dirección en que trabaja el tablero no recoge su carga. */
const SENO_PARALELO = Math.sin(Math.PI / 36);
/** Lo que puede medir una franja con un solo apoyo, m, y la parte del faldón que pueden ser entre todas. */
const PUNTA = 1;
const PUNTAS = 0.05;
/** Un trozo más estrecho que esto no es una franja, m. */
const ESTRECHO = 1e-9;
/** Pendiente máxima de un faldón (la de la tabla D.6 del DB SE-AE): 75°. */
const PENDIENTE_MAXIMA = 75;

/** Cuadratura de Gauss de cinco puntos en [−1, 1]. */
const GAUSS: readonly (readonly [number, number])[] = [
  [0, 128 / 225],
  ...[
    [Math.sqrt(5 - 2 * Math.sqrt(10 / 7)) / 3, (322 + 13 * Math.sqrt(70)) / 900],
    [Math.sqrt(5 + 2 * Math.sqrt(10 / 7)) / 3, (322 - 13 * Math.sqrt(70)) / 900],
  ].flatMap(([x, w]): [number, number][] => [[-x!, w!], [x!, w!]]),
];

/** Un apoyo recto del faldón: una barra o un tramo de una viga. */
export interface Apoyo {
  pieza: string;
  tipo: TipoApoyo;
  A: Vec3;
  B: Vec3;
  /** La estación de A en la pieza y su longitud real, m. */
  s0: number;
  L: number;
}

export interface GeometriaFaldon {
  faldon: Faldon;
  region: Region;
  /** z = a·x + b·y + c. */
  plano: readonly [number, number, number];
  /** Grados. */
  pendiente: number;
  /** Lo que crece la superficie real sobre la de planta: 1/cos θ. */
  crece: number;
  /** Unitario perpendicular al faldón, hacia arriba. */
  normal: Vec3;
  /** m²: en planta y reales. */
  area: number;
  areaReal: number;
  /** La dirección de los apoyos y la del tablero, unitarias en planta. */
  u: Vec2;
  v: Vec2;
  apoyos: readonly Apoyo[];
  /** Los que van en la dirección del tablero: no recogen carga. */
  sinCarga: readonly string[];
}

export interface ProblemaFaldon {
  codigo: string;
  mensaje: string;
  ids: string[];
}

type Geometria = { ok: true; valor: GeometriaFaldon } | { ok: false; problema: ProblemaFaldon };

const m2 = (x: number) => x.toFixed(2).replace(".", ",");
const esPunto = (q: unknown): q is Vec2 => Array.isArray(q) && q.length === 2 && q.every((x) => typeof x === "number" && Number.isFinite(x));
const esAnillo = (p: unknown): p is Vec2[] => Array.isArray(p) && p.length >= 3 && p.every(esPunto);

/** El plano, los apoyos y la dirección de un faldón, o por qué no se puede. */
export function geometriaFaldon(m: ModeloFisico, f: Faldon): Geometria {
  const mal = (codigo: string, mensaje: string, ids: string[] = []): Geometria => ({ ok: false, problema: { codigo, mensaje: `El faldón ${f.id}: ${mensaje}`, ids: [f.id, ...ids] } });
  if (!m.plantas.some((p) => p.id === f.planta)) return mal("fisico/referencia", `la planta «${String(f.planta)}» no existe.`);
  if (!esAnillo(f.contorno)) return mal("fisico/valor-no-valido", "el contorno tiene que ser un polígono de al menos tres puntos [x, y].");
  const huecos = f.huecos ?? [];
  if (!Array.isArray(huecos) || !huecos.every(esAnillo)) return mal("fisico/valor-no-valido", "los huecos tienen que ser polígonos de al menos tres puntos [x, y].");
  for (const p of [f.contorno, ...huecos]) {
    const d = defectoPoligono(p, 1e-6);
    if (d) return mal("fisico/valor-no-valido", `su contorno o un hueco ${d}.`);
  }
  if (!Array.isArray(f.apoya) || f.apoya.length < 2) return mal("faldon/sin-apoyo", "necesita al menos dos piezas en las que apoyar (apoya).");
  if (new Set(f.apoya).size !== f.apoya.length) return mal("fisico/valor-no-valido", "hay una pieza repetida en apoya.");
  const cotas = cotasPlantas(m.plantas);
  const apoyos: Apoyo[] = [];
  for (const id of f.apoya) {
    const b = (m.barras ?? []).find((x) => x.id === id);
    const v = (m.vigas ?? []).find((x) => x.id === id);
    if (!b && !v) return mal("fisico/referencia", `apoya en «${String(id)}», que no es ninguna barra ni viga.`);
    if (b) {
      const AB = puntosBarra(m.plantas, b);
      if (!AB) return mal("faldon/sin-cota", `no se sabe la cota de la barra ${id}.`, [id]);
      const [A, B] = AB;
      apoyos.push({ pieza: id, tipo: "barra", A, B, s0: 0, L: Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]) });
    } else {
      const z = cotas[m.plantas.findIndex((p) => p.id === v!.planta)];
      if (z === null || z === undefined) return mal("faldon/sin-cota", `no se sabe la cota de la viga ${id}.`, [id]);
      let s = 0;
      for (let i = 0; i + 1 < v!.puntos.length; i++) {
        const [p, q] = [v!.puntos[i]!, v!.puntos[i + 1]!];
        const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (L > 0) apoyos.push({ pieza: id, tipo: "viga", A: [p[0], p[1], z], B: [q[0], q[1], z], s0: s, L });
        s += L;
      }
    }
  }
  const enPlanta = (a: Apoyo) => Math.hypot(a.B[0] - a.A[0], a.B[1] - a.A[1]);
  const vertical = apoyos.find((a) => enPlanta(a) < 1e-3 * Math.max(a.L, 1e-9) || !(a.L > 0));
  if (vertical) return mal("faldon/apoyo-vertical", `la pieza ${vertical.pieza} es vertical y no puede sostenerlo.`, [vertical.pieza]);

  // La dirección de los apoyos: la de la familia de paralelos con más largo en planta (una limatesa va sola)
  const paralelos = (a: Apoyo, b: Apoyo) => Math.abs((a.B[0] - a.A[0]) * (b.B[1] - b.A[1]) - (a.B[1] - a.A[1]) * (b.B[0] - b.A[0])) < SENO_PARALELO * enPlanta(a) * enPlanta(b);
  const familias = apoyos.map((a) => apoyos.filter((b) => paralelos(a, b))).filter((x) => new Set(x.map((b) => b.pieza)).size >= 2);
  const suma = (x: readonly Apoyo[]) => x.reduce((s, a) => s + enPlanta(a), 0);
  const familia = familias.length ? familias.reduce((a, b) => (suma(b) > suma(a) + 1e-9 ? b : a)) : apoyos;
  // Dos familias que se cruzan (las correas y los pares) no dicen en cuál trabaja
  const cruzada = familias.some((x) => !x.some((b) => familia.includes(b)) && !familia.some((b) => paralelos(b, x[0]!)));
  // Su media, módulo 180°, por el ángulo doble
  const mide = cruzada ? apoyos : familia;
  let [c2, s2] = [0, 0];
  for (const a of mide) {
    const [dx, dy, l] = [a.B[0] - a.A[0], a.B[1] - a.A[1], enPlanta(a)];
    c2 += (dx * dx - dy * dy) / l;
    s2 += (2 * dx * dy) / l;
  }
  if (Math.hypot(c2, s2) < 0.2 * suma(mide)) return mal("faldon/direccion", "sus apoyos van en direcciones cruzadas y no se sabe en cuál trabaja el tablero. Deje sólo los que lo reciben: las correas o, si no las hay, los pares.");
  const fi = Math.atan2(s2, c2) / 2;
  // Exacta si va según X o según Y
  const u: Vec2 = Math.abs(Math.sin(fi)) < 1e-9 ? [1, 0] : Math.abs(Math.cos(fi)) < 1e-9 ? [0, 1] : [Math.cos(fi), Math.sin(fi)];
  const v: Vec2 = [-u[1], u[0]];
  const recogen = apoyos.filter((a) => Math.abs((a.B[0] - a.A[0]) * u[0] + (a.B[1] - a.A[1]) * u[1]) >= SENO_PARALELO * enPlanta(a));
  const sinCarga = [...new Set(apoyos.filter((a) => !recogen.includes(a)).map((a) => a.pieza))];

  if (new Set(recogen.map((a) => a.pieza)).size < 2) return mal("faldon/direccion", `de sus apoyos sólo ${recogen[0]!.pieza} recoge la carga: ${sinCarga.join(", ")} va${sinCarga.length > 1 ? "n" : ""} en la dirección del tablero. Hacen falta al menos dos en la misma dirección.`, sinCarga);

  // El plano de los ejes, con las coordenadas respecto a su centro
  const P = recogen.flatMap((a) => [a.A, a.B]);
  const G = [0, 1, 2].map((k) => P.reduce((s, p) => s + p[k]!, 0) / P.length);
  let [xx, xy, yy, xz, yz] = [0, 0, 0, 0, 0];
  for (const p of P) {
    const [x, y, z] = [p[0] - G[0]!, p[1] - G[1]!, p[2] - G[2]!];
    xx += x * x;
    xy += x * y;
    yy += y * y;
    xz += x * z;
    yz += y * z;
  }
  const det = xx * yy - xy * xy;
  if (!(det > 1e-6 * (xx + yy) ** 2)) return mal("faldon/plano", "sus apoyos están en una misma línea en planta y no definen su plano.");
  const a = (xz * yy - yz * xy) / det;
  const b = (yz * xx - xz * xy) / det;
  const c = G[2]! - a * G[0]! - b * G[1]!;
  let peor: { d: number; id: string } = { d: 0, id: "" };
  const crece = Math.hypot(a, b, 1);
  for (const x of recogen)
    for (const p of [x.A, x.B]) {
      const d = Math.abs(p[2] - (a * p[0] + b * p[1] + c)) / crece;
      if (d > peor.d) peor = { d, id: x.pieza };
    }
  if (peor.d > SEPARACION_PLANO) return mal("faldon/plano", `la pieza ${peor.id} se separa ${m2(peor.d)} m del plano de las demás. Un faldón es plano: haga uno por cada pendiente.`, [peor.id]);
  const pendiente = (Math.atan(Math.hypot(a, b)) * 180) / Math.PI;
  if (pendiente > PENDIENTE_MAXIMA) return mal("faldon/pendiente", `tiene ${m2(pendiente)}° de pendiente y el máximo es ${PENDIENTE_MAXIMA}°: más que un faldón, es una fachada.`);
  const region: Region = { contorno: f.contorno, huecos };
  const area = momentosRegion(region).A;
  return {
    ok: true,
    valor: { faldon: f, region, plano: [a, b, c], pendiente, crece, normal: [-a / crece, -b / crece, 1 / crece], area, areaReal: area * crece, u, v, apoyos: recogen, sinCarga },
  };
}

/** Un valor por m² de planta que cambia en unas rectas (las zonas del viento): `lineas`, infinitas, y su valor en un punto. */
export interface CampoFaldon {
  lineas: readonly (readonly [Vec2, Vec2])[];
  valor(p: Vec2): number;
  /** Lo que multiplica al valor en lo que va a cada pieza: el coeficiente del viento depende del área que recoge. */
  porPieza?(p: Vec2, pieza: string): number;
}

/** La carga de un trozo de una pieza, por metro real de su eje y por unidad del campo. */
export interface TramoFaldon {
  pieza: string;
  tipo: TipoApoyo;
  desde: number;
  hasta: number;
  qa: number;
  qb: number;
}

export type Reparto = { ok: true; tramos: TramoFaldon[]; avisos: ProblemaFaldon[] } | { ok: false; problema: ProblemaFaldon };

/** El valor constante 1. */
export const UNIFORME: CampoFaldon = { lineas: [], valor: () => 1 };

/** Lo que recibe cada apoyo del faldón de una carga por m² de planta. */
export function repartirFaldon(g: Pick<GeometriaFaldon, "u" | "v" | "region" | "apoyos" | "area" | "sinCarga"> & { faldon: Pick<Faldon, "id" | "contorno"> }, campo: CampoFaldon = UNIFORME): Reparto {
  const { u, v, faldon: f } = g;
  // Coordenadas del tablero, respecto a un punto suyo: las del modelo pueden estar lejos del origen
  const O = f.contorno[0]!;
  const local = (p: readonly number[]): Vec2 => ((x, y) => [x * u[0] + y * u[1], x * v[0] + y * v[1]] as Vec2)(p[0]! - O[0], p[1]! - O[1]);
  const global = (p: Vec2): Vec2 => [O[0] + p[0] * u[0] + p[1] * v[0], O[1] + p[0] * u[1] + p[1] * v[1]];
  const anillos = [g.region.contorno, ...g.region.huecos].map((r) => r.map(local));
  const lados = anillos.flatMap((r, k) => r.map((p, i) => ({ a: p, b: r[(i + 1) % r.length]!, contorno: k === 0 })));
  const apoyos = g.apoyos.map((x) => ({ x, a: local(x.A), b: local(x.B) }));
  const lineas = campo.lineas.map(([p, q]) => [local(p), local(q)] as const);

  // Donde puede cambiar algo a lo largo de los apoyos: vértices, extremos, cruces y las rectas del campo
  const us: number[] = [...lados.map((l) => l.a[0]), ...apoyos.flatMap((x) => [x.a[0], x.b[0]])];
  const segmentos = [...lados.map((l) => [l.a, l.b] as const), ...apoyos.map((x) => [x.a, x.b] as const)];
  const cruce = (p: readonly [Vec2, Vec2], q: readonly [Vec2, Vec2]): number | null => {
    const [r, s] = [[p[1][0] - p[0][0], p[1][1] - p[0][1]], [q[1][0] - q[0][0], q[1][1] - q[0][1]]] as [Vec2, Vec2];
    const den = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(den) <= 1e-12 * Math.hypot(...r) * Math.hypot(...s)) return null;
    return p[0][0] + (((q[0][0] - p[0][0]) * s[1] - (q[0][1] - p[0][1]) * s[0]) / den) * r[0];
  };
  for (let i = 0; i < segmentos.length; i++) for (let j = i + 1; j < segmentos.length; j++) us.push(cruce(segmentos[i]!, segmentos[j]!) ?? NaN);
  for (const l of lineas) {
    for (const s of segmentos) us.push(cruce(l, s) ?? NaN);
    if (Math.abs(l[1][0] - l[0][0]) <= 1e-12 * Math.hypot(l[1][0] - l[0][0], l[1][1] - l[0][1])) us.push(l[0][0]);
    for (const k of lineas) if (k !== l) us.push(cruce(l, k) ?? NaN);
  }
  const [umin, umax] = [Math.min(...anillos[0]!.map((p) => p[0])), Math.max(...anillos[0]!.map((p) => p[0]))];
  const orden = [umin, umax, ...us.filter((x) => x > umin && x < umax)].sort((x, y) => x - y);
  // A menos de una micra, el mismo punto
  const cortes = orden.filter((x, i) => i === 0 || x - orden[i - 1]! > 1e-6);
  cortes[cortes.length - 1] = umax;

  const enU = (a: Vec2, b: Vec2, x: number) => a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
  const cubre = (a: Vec2, b: Vec2, x: number) => (a[0] < x && x < b[0]) || (b[0] < x && x < a[0]);
  const tramos: TramoFaldon[] = [];
  let sinApoyo: { P: Vec2; n: number; ancho: number } | null = null;
  let puntas = 0;
  let vuelo: { P: Vec2; a: number; L: number } | null = null;
  for (let i = 0; i + 1 < cortes.length; i++) {
    const [u0, u1] = [cortes[i]!, cortes[i + 1]!];
    const [um, D] = [(u0 + u1) / 2, u1 - u0];
    if (D <= ESTRECHO) continue;
    const [M0, M1] = [apoyos.map(() => 0), apoyos.map(() => 0)];
    for (const [xi, w] of GAUSS) {
      const x = um + (xi * D) / 2;
      const peso = (w * D) / 2;
      const bordes = lados.filter((l) => cubre(l.a, l.b, x)).map((l) => ({ y: enU(l.a, l.b, x), contorno: l.contorno }));
      const exterior = bordes.filter((b) => b.contorno).map((b) => b.y).sort((p, q) => p - q);
      const dentro = bordes.map((b) => b.y).sort((p, q) => p - q);
      const enFranja = apoyos.flatMap((a, k) => (cubre(a.a, a.b, x) ? [{ k, y: enU(a.a, a.b, x) }] : [])).sort((p, q) => p.y - q.y || p.k - q.k);
      const rectas = lineas.filter((l) => l[0][0] !== l[1][0]).map((l) => enU(l[0], l[1], x));
      for (let j = 0; j + 1 < exterior.length; j += 2) {
        const [y0, y1] = [exterior[j]!, exterior[j + 1]!];
        if (y1 - y0 <= ESTRECHO) continue;
        const ap = enFranja.filter((p) => p.y >= y0 - EN_BORDE && p.y <= y1 + EN_BORDE);
        const suelta = ap.length === 1 && y1 - y0 <= PUNTA;
        if (suelta) puntas += (y1 - y0) * peso;
        if (ap.length < 2 && (!suelta || puntas > PUNTAS * g.area)) {
          if (!sinApoyo || D > sinApoyo.ancho) sinApoyo = { P: global([x, (y0 + y1) / 2]), n: ap.length, ancho: D };
          continue;
        }
        const ys = [y0, y1, ...dentro, ...rectas, ...ap.map((p) => p.y)].filter((y) => y >= y0 && y <= y1).sort((p, q) => p - q);
        for (let n = 0; n + 1 < ys.length; n++) {
          const [a, b] = [ys[n]!, ys[n + 1]!];
          const y = (a + b) / 2;
          // Dentro del faldón y no en un hueco: un número impar de bordes por debajo
          if (b - a <= 0 || dentro.filter((q) => q < y).length % 2 === 0) continue;
          const P = global([x, y]);
          const q = campo.valor(P) * (b - a) * peso;
          const de = (k: number, r: number) => (campo.porPieza ? r * campo.porPieza(P, apoyos[k]!.x.pieza) : r);
          if (suelta) {
            M0[ap[0]!.k]! += de(ap[0]!.k, q);
            M1[ap[0]!.k]! += de(ap[0]!.k, q) * (x - um);
            continue;
          }
          let [p1, p2] = [ap[0]!, ap[1]!];
          const s = ap.findIndex((p) => p.y > y);
          if (s > 0) [p1, p2] = [ap[s - 1]!, ap[s]!];
          else {
            // Un vuelo: con otro apoyo de dentro
            const lado = s === 0 ? ap : [...ap].reverse();
            const largo = s === 0 ? lado[0]!.y - y0 : y1 - lado[0]!.y;
            p1 = lado[0]!;
            p2 = lado.find((p) => Math.abs(p.y - p1.y) >= Math.max(largo, ESTRECHO)) ?? lado[lado.length - 1]!;
            const L = Math.abs(p2.y - p1.y);
            if (xi === 0 && largo > L + 1e-6 && largo > 0.3 && (!vuelo || largo / L > vuelo.a / vuelo.L)) vuelo = { P: global([x, y]), a: largo, L };
            if (!(L > ESTRECHO)) {
              if (!sinApoyo || D > sinApoyo.ancho) sinApoyo = { P: global([x, y]), n: 1, ancho: D };
              continue;
            }
          }
          const t = (y - p1.y) / (p2.y - p1.y);
          for (const [p, r] of [[p1, de(p1.k, q * (1 - t))], [p2, de(p2.k, q * t)]] as const) {
            M0[p.k]! += r;
            M1[p.k]! += r * (x - um);
          }
        }
      }
    }
    apoyos.forEach((a, k) => {
      if (M0[k] === 0 && M1[k] === 0) return;
      // De la franja a la pieza: por metro real de su eje
      const du = a.b[0] - a.a[0];
      const s = (x: number) => a.x.s0 + ((x - a.a[0]) / du) * a.x.L;
      const escala = Math.abs(du) / a.x.L;
      const [media, pend] = [(M0[k]! / D) * escala, ((12 * M1[k]!) / D ** 3) * escala];
      const [q0, q1] = [media - (pend * D) / 2, media + (pend * D) / 2];
      const [s0, s1] = [s(u0), s(u1)];
      tramos.push({ pieza: a.x.pieza, tipo: a.x.tipo, ...(s0 < s1 ? { desde: s0, hasta: s1, qa: q0, qb: q1 } : { desde: s1, hasta: s0, qa: q1, qb: q0 }) });
    });
  }
  if (sinApoyo) {
    const { P, n, ancho } = sinApoyo as { P: Vec2; n: number; ancho: number };
    return {
      ok: false,
      problema: {
        codigo: "faldon/sin-apoyo",
        mensaje: `El faldón ${f.id}: en una franja de ${m2(ancho)} m junto a (${m2(P[0])}; ${m2(P[1])}) el tablero ${n === 0 ? "no tiene ningún apoyo" : "sólo tiene un apoyo"} y no se sostiene. Alargue sus piezas, añada la que falta en apoya o recorte el contorno.`,
        ids: [f.id],
      },
    };
  }
  const avisos: ProblemaFaldon[] = [];
  if (g.sinCarga.length)
    avisos.push({ codigo: "faldon/apoyo-sin-carga", mensaje: `El faldón ${f.id}: ${g.sinCarga.join(", ")} va${g.sinCarga.length > 1 ? "n" : ""} en la dirección en que trabaja el tablero y no recibe${g.sinCarga.length > 1 ? "n" : ""} su carga.`, ids: [f.id, ...g.sinCarga] });
  if (vuelo) {
    const { P, a, L } = vuelo as { P: Vec2; a: number; L: number };
    avisos.push({ codigo: "faldon/vuelo", mensaje: `El faldón ${f.id}: junto a (${m2(P[0])}; ${m2(P[1])}) el tablero vuela ${m2(a)} m, más que los ${m2(L)} m que tiene por dentro para sujetarse. Compruebe que el tablero y su clavado lo aguantan.`, ids: [f.id] });
  }
  return { ok: true, tramos: fundir(tramos), avisos };
}

/** Los trozos seguidos de una pieza que forman una misma recta, en uno. */
function fundir(tramos: readonly TramoFaldon[]): TramoFaldon[] {
  const r: TramoFaldon[] = [];
  const de = new Map<string, TramoFaldon[]>();
  for (const t of tramos) de.set(t.pieza, [...(de.get(t.pieza) ?? []), t]);
  for (const lista of de.values()) {
    lista.sort((a, b) => a.desde - b.desde);
    const mayor = Math.max(...lista.flatMap((t) => [Math.abs(t.qa), Math.abs(t.qb)]));
    let actual: TramoFaldon | null = null;
    for (const t of lista) {
      if (actual && Math.abs(t.desde - actual.hasta) < 1e-6) {
        const L: number = t.hasta - actual.desde;
        const q = (s: number) => actual!.qa + ((t.qb - actual!.qa) * (s - actual!.desde)) / L;
        if (Math.max(Math.abs(actual.qb - q(actual.hasta)), Math.abs(t.qa - q(t.desde))) <= 1e-9 * mayor) {
          actual.hasta = t.hasta;
          actual.qb = t.qb;
          continue;
        }
      }
      actual = { ...t };
      r.push(actual);
    }
  }
  return r;
}

/** Las cargas en sus piezas de `F` (un vector global por m² de planta y unidad del campo), con el id `<id>:<pieza>` (y `:n`). */
export function cargasDeReparto(id: string, caso: string, tramos: readonly TramoFaldon[], F: Vec3): CargaPieza[] {
  const mayor = Math.max(0, ...tramos.flatMap((t) => [Math.abs(t.qa), Math.abs(t.qb)]));
  const veces = new Map<string, number>();
  for (const t of tramos) veces.set(t.pieza, (veces.get(t.pieza) ?? 0) + 1);
  const n = new Map<string, number>();
  const por = (k: number): Vec3 => [F[0] * k, F[1] * k, F[2] * k];
  return tramos.flatMap((t): CargaPieza[] => {
    if (t.tipo === "pie" || Math.max(Math.abs(t.qa), Math.abs(t.qb)) <= 1e-12 * mayor) return [];
    n.set(t.pieza, (n.get(t.pieza) ?? 0) + 1);
    const resto = {
      id: `${id}:${t.pieza}${veces.get(t.pieza)! > 1 ? `:${n.get(t.pieza)}` : ""}`,
      caso,
      ejes: "global" as const,
      q: por(t.qa),
      ...(Math.abs(t.qa - t.qb) > 1e-12 * mayor ? { qb: por(t.qb) } : {}),
      desde: Math.max(0, t.desde),
      hasta: t.hasta,
    };
    return [t.tipo === "barra" ? { tipo: "barra", barra: t.pieza, ...resto } : t.tipo === "pilar" ? { tipo: "pilar", pilar: t.pieza, ...resto } : { tipo: "viga", viga: t.pieza, ...resto }];
  });
}

/** Una carga por superficie real o en proyección (LI-c): la que dice y, si no, Q y S en proyección y las demás, real. */
export function esReal(m: Pick<ModeloFisico, "casos">, c: Pick<CargaSuperficie, "medida" | "caso">): boolean {
  if (c.medida) return c.medida === "real";
  const t = m.casos.find((x) => x.id === c.caso)?.accion?.tipo;
  return t !== "Q" && t !== "S";
}

/** Lo que una carga de superficie sobre un faldón pone en sus piezas, o por qué no se puede. */
export function cargasFaldon(m: ModeloFisico, c: CargaSuperficie): { ok: true; cargas: CargaPieza[] } | { ok: false; problema: ProblemaFaldon } {
  const f = (m.faldones ?? []).find((x) => x.id === c.faldon);
  const mal = (codigo: string, mensaje: string) => ({ ok: false as const, problema: { codigo, mensaje: `${c.id}: ${mensaje}`, ids: [c.id] } });
  if (!f) return mal("fisico/referencia", `el faldón «${String(c.faldon)}» no existe.`);
  if (c.losa !== undefined || c.pano !== undefined || c.zona !== undefined) return mal("fisico/valor-no-valido", "una carga sobre un faldón va en todo él, sin losa, paño ni zona.");
  if (c.planta !== f.planta) return mal("fisico/valor-no-valido", `el faldón ${f.id} no está en la planta ${String(c.planta)}.`);
  if (!Array.isArray(c.q) || c.q.length !== 3 || !c.q.every((x) => Number.isFinite(x))) return mal("fisico/valor-no-valido", "q tiene que ser un vector de 3 números (kN/m²).");
  const g = geometriaFaldon(m, f);
  if (!g.ok) return g;
  const r = repartirFaldon(g.valor);
  if (!r.ok) return r;
  const k = esReal(m, c) ? g.valor.crece : 1;
  return { ok: true, cargas: cargasDeReparto(c.id, c.caso, r.tramos, [c.q[0] * k, c.q[1] * k, c.q[2] * k]) };
}

/**
 * El modelo con las cargas de superficie de los faldones en sus barras y vigas, y de qué carga sale cada id.
 * Las que no se pueden repartir se quedan para el validador, que dice por qué. Sin ellas, el mismo objeto.
 */
export function resolverFaldones(m: ModeloFisico): { modelo: ModeloFisico; origen: Map<string, string> } {
  const origen = new Map<string, string>();
  const deFaldon = (c: CargaFisica) => typeof c === "object" && c !== null && c.tipo === "superficie" && c.faldon !== undefined;
  if (typeof m !== "object" || m === null || !Array.isArray(m.cargas) || !m.cargas.some(deFaldon)) return { modelo: m, origen };
  try {
    const cargas = m.cargas.flatMap((c): CargaFisica[] => {
      if (!deFaldon(c)) return [c];
      const r = cargasFaldon(m, c as CargaSuperficie);
      if (!r.ok) return [c];
      for (const x of r.cargas) origen.set(x.id, c.id);
      return r.cargas;
    });
    return { modelo: { ...m, cargas }, origen };
  } catch {
    // Un modelo mal formado lo rechaza el validador
    return { modelo: m, origen: new Map() };
  }
}

/** La hipótesis del cálculo: qué faldones reparten sus cargas y cómo; null si ninguna carga va en uno. `m`, sin resolver. */
export function hipotesisFaldones(m: ModeloFisico): string | null {
  const usados = (m.faldones ?? []).filter((f) => (m.cargas ?? []).some((c) => c.tipo === "superficie" && c.faldon === f.id));
  if (!usados.length) return null;
  const datos = usados.map((f) => {
    const g = geometriaFaldon(m, f);
    return g.ok ? `${f.id} (${m2(g.valor.pendiente)}°, ${m2(g.valor.areaReal)} m² reales, ${m2(g.valor.area)} en planta)` : f.id;
  });
  return `Las cargas por m² ${usados.length === 1 ? "del faldón" : "de los faldones"} ${datos.join(", ")} van a las piezas en que apoya su tablero, como un tablero sin continuidad de una a otra (la regla de la palanca), en voladizo en los aleros. El tablero no rigidiza la cubierta en su plano ni sujeta a los pares. Las permanentes van por la superficie real; el uso y la nieve, en planta.`;
}
