/**
 * Fase VC (`docs/fem3d/viento-cubiertas.md` §8): el viento de los faldones y de las fachadas, por zonas, con las
 * tablas del Anejo D.3 del DB SE-AE (`normas/cteVientoCubiertas.ts`). `calcularViento` lo compone con el de los
 * forjados con diafragma rígido, que sigue con los coeficientes globales de la tabla 3.5.
 *
 * - **La cubierta:** los faldones de una planta que se tocan. Los coplanares son una sola agua. Con una, la tabla D.5;
 *   con dos de pendiente opuesta, la D.6 (si caen hacia dentro, con α < 0). Otra forma sólo se admite con todos sus
 *   coeficientes a mano (`cpe`).
 * - **La dirección:** el viento sopla según ±X y ±Y; cada tabla vale a ±45° de su eje, así que una cubierta girada
 *   toma la de su eje más cercano, con las zonas en los ejes de la cubierta. La fuerza va siempre perpendicular a la cara.
 * - **Los signos:** donde la tabla da succión y presión, van los dos sin mezclarlos en una misma cara. En una cubierta
 *   a dos aguas, los de barlovento con los de sotavento, hasta cuatro casos por sentido; los iguales, una vez.
 * - **El área de influencia** (D.3-3) de una pieza es el ancho de tablero que recoge por su menor vano entre piezas
 *   que la cruzan: del lado de la seguridad.
 * - **La cara de abajo de un alero** lleva la presión de la fachada que tiene debajo (EN 1991-1-4, 7.2.1(3)): el DB no
 *   dice nada, y el D.3-6 la admite.
 * - **Sin presión interior** (VC-c): el edificio, cerrado.
 *
 * Presión positiva: contra la cara, hacia dentro. Puro: sin IO.
 */
import type { Vec3 } from "../motor/modelo.ts";
import { coeficienteExposicion, type GradoAspereza } from "../normas/cteViento.ts";
import { coeficiente, coeficienteFachada, cpeArea, D5_ALTO, D5_BAJO, D5_LATERAL, D6_PARALELA, D6_PERPENDICULAR, type Extremos, type Signo, type TablaCpe, type ZonaParamento } from "../normas/cteVientoCubiertas.ts";
import { puntosBarra } from "./barras.ts";
import { cotasPlantas } from "./cotas.ts";
import { contornoCubierta, faldonesDe, geometriaFachada, juntos, PIE, plantaRigida, repartirFachada, sinFachada, type GeometriaFachada } from "./fachadas.ts";
import { cargasDeReparto, geometriaFaldon, repartirFaldon, type CampoFaldon, type CargaPieza, type GeometriaFaldon, type TramoFaldon } from "./faldones.ts";
import type { CpeAMano, ModeloFisico, Vec2 } from "./fisico.ts";
import { puntoEnPoligono, recorteRegionConvexo } from "./poligonos.ts";

export interface ProblemaCara {
  codigo: string;
  mensaje: string;
  ids: string[];
}

export type Sentido = "+X" | "-X" | "+Y" | "-Y";
export const SENTIDOS: readonly { id: Sentido; eje: 0 | 1; signo: 1 | -1 }[] = [
  { id: "+X", eje: 0, signo: 1 },
  { id: "-X", eje: 0, signo: -1 },
  { id: "+Y", eje: 1, signo: 1 },
  { id: "-Y", eje: 1, signo: -1 },
];

/** Una zona de una cara en un caso. */
export interface ZonaCara {
  zona: string;
  /** cpe con A ≥ 10 m² y con A ≤ 1 m². */
  cpe10: number;
  cpe1: number;
  /** m² reales. */
  area: number;
  /** En planta en un faldón; en (s, z) en una fachada. */
  contornos: readonly (readonly Vec2[])[];
}

/** Una cara en un caso de viento. */
export interface CaraEnCaso {
  zonas: readonly ZonaCara[];
  aMano: boolean;
  /** De dónde salen: la tabla y cómo le da el viento. */
  tabla: string;
  /** kN: lo que recogen sus piezas y su pie. */
  F: Vec3;
}

export interface CaraViento {
  id: string;
  tipo: "faldon" | "fachada";
  planta: string;
  /** Coronación sobre la rasante, m, su ce y qb·ce, kN/m². */
  h: number;
  ce: number;
  qe: number;
  /** m² reales. */
  area: number;
  /** Grados; en un faldón que cae hacia el centro, negativa. */
  pendiente?: number;
  /** El área de influencia con la que se toma el cpe de cada pieza, m². */
  influencia: Readonly<Record<string, number>>;
  /** Por el índice de su variante en `variantes`. */
  casos: readonly CaraEnCaso[];
}

/** Un reparto de presiones: un caso (o dos, con ±e en los forjados). */
export interface VarianteViento {
  sentido: Sentido;
  eje: 0 | 1;
  signo: 1 | -1;
  /** 1, 2… entre los de su sentido; 0 si es el único. */
  n: number;
  nombre: string;
  /** Cargas en las piezas; su id y su caso, sin poner: `cargas(caso)`. */
  cargas(caso: string): CargaPieza[];
  /** Lo que las fachadas pasan a un forjado con diafragma por su pie: kN y su momento respecto al origen, kN·m. */
  pies: readonly { planta: string; F: Vec2; Mz: number }[];
}

export interface VientoCaras {
  variantes: VarianteViento[];
  caras: CaraViento[];
  /** Las plantas sin diafragma rígido cuyo viento recogen las fachadas: no van en el viento de los forjados. */
  plantas: ReadonlySet<string>;
  /** La coronación más alta sobre la rasante, m. */
  coronacion: number;
  errores: ProblemaCara[];
  avisos: ProblemaCara[];
}

/** Lo que puede volar un alero para llevar por debajo la presión de su fachada, m. */
const ALERO = 3;
/** Un vano menor que esto no es un vano (dos piezas juntas), m. */
const VANO_MINIMO = 0.3;
/** Dos caras de pendiente opuesta, con esta holgura en su dirección. */
const COS_OPUESTA = Math.cos(Math.PI / 36);

const punto = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1];
const menos = (a: Vec2): Vec2 => [-a[0] || 0, -a[1] || 0];
const coma = (x: number, d = 2) => String(Number(x.toFixed(d))).replace(".", ",").replace("-", "−");
const uni = (a: Vec2): Vec2 => {
  const l = Math.hypot(a[0], a[1]);
  return Math.abs(a[0]) < 1e-9 * l ? [0, Math.sign(a[1])] : Math.abs(a[1]) < 1e-9 * l ? [Math.sign(a[0]), 0] : [a[0] / l, a[1] / l];
};

/** El eje, X o Y, del que está más cerca una dirección. A 45° justos, uno para cada una de dos perpendiculares. */
function ejeCercano(v: Vec2): 0 | 1 {
  let a = (Math.atan2(v[1], v[0]) * 180) / Math.PI;
  if (a > 90 + 1e-6) a -= 180;
  if (a <= -90 + 1e-6) a += 180;
  return a >= -45 - 1e-6 && a < 45 - 1e-6 ? 0 : 1;
}

/** Lo que mide una nube de puntos en una dirección. */
function extension(ps: readonly Vec2[], d: Vec2): [number, number] {
  let [a, b] = [Infinity, -Infinity];
  for (const p of ps) [a, b] = [Math.min(a, punto(p, d)), Math.max(b, punto(p, d))];
  return [a, b];
}

/** Una zona en los ejes del viento de la cara: x, desde la arista de barlovento; y, de través. */
interface Rect {
  zona: string;
  x: readonly [number, number];
  y: readonly [number, number];
}
const TODO = [-Infinity, Infinity] as const;

/** Unos ejes de viento: `W`, hacia donde sopla, y `C`, de través, con el origen en la esquina de barlovento. */
interface Ejes {
  W: Vec2;
  C: Vec2;
  x0: number;
  y0: number;
  /** Fondo y ancho, m. */
  d: number;
  b: number;
}
function ejesDe(ps: readonly Vec2[], W: Vec2): Ejes {
  const C: Vec2 = [-W[1] || 0, W[0]];
  const [x, y] = [extension(ps, W), extension(ps, C)];
  return { W, C, x0: x[0], y0: y[0], d: x[1] - x[0], b: y[1] - y[0] };
}
const enEjes = (E: Ejes, P: Vec2): Vec2 => [punto(P, E.W) - E.x0, punto(P, E.C) - E.y0];
const deEjes = (E: Ejes, q: Vec2): Vec2 => [(q[0] + E.x0) * E.W[0] + (q[1] + E.y0) * E.C[0], (q[0] + E.x0) * E.W[1] + (q[1] + E.y0) * E.C[1]];
const zonaEn = (rs: readonly Rect[], q: Vec2): Rect => rs.find((r) => q[0] >= r.x[0] && q[0] <= r.x[1] && q[1] >= r.y[0] && q[1] <= r.y[1]) ?? rs[rs.length - 1]!;

/** Las zonas de una cara para un sentido, con sus coeficientes por signo. */
interface ZonasFaldon {
  E: Ejes;
  rects: Rect[];
  tabla: TablaCpe;
  nombre: string;
  /** A qué lado está: lo que decide qué signo le toca en cada caso. */
  lado: "barlovento" | "sotavento" | "unico";
}

/** Un faldón (o varios coplanares) de una cubierta. */
interface Agua {
  faldones: GeometriaFaldon[];
  /** Hacia donde baja, unitaria en planta. */
  g: Vec2;
}
interface Cubierta {
  aguas: Agua[];
  forma: "un-agua" | "dos-aguas" | "limahoya" | "otra";
  puntos: Vec2[];
}

/** Las cubiertas de una planta: los faldones que se tocan, por aguas. */
function cubiertas(gs: readonly GeometriaFaldon[]): Cubierta[] {
  const grupo = gs.map((_, i) => i);
  const raiz = (i: number): number => (grupo[i] === i ? i : raiz(grupo[i]!));
  for (let i = 0; i < gs.length; i++) for (let j = i + 1; j < gs.length; j++) if (raiz(i) !== raiz(j) && juntos(gs[i]!.faldon.contorno, gs[j]!.faldon.contorno)) grupo[raiz(j)] = raiz(i);
  const r: Cubierta[] = [];
  for (const k of new Set(gs.map((_, i) => raiz(i)))) {
    const suyos = gs.filter((_, i) => raiz(i) === k);
    const aguas: Agua[] = [];
    for (const g of suyos) {
      const a = aguas.find((x) => {
        const p = x.faldones[0]!;
        const Q = g.faldon.contorno[0]!;
        return p.normal[0] * g.normal[0] + p.normal[1] * g.normal[1] + p.normal[2] * g.normal[2] > Math.cos(Math.PI / 90) && Math.abs(p.plano[0] * Q[0] + p.plano[1] * Q[1] + p.plano[2] - (g.plano[0] * Q[0] + g.plano[1] * Q[1] + g.plano[2])) < 0.3;
      });
      if (a) a.faldones.push(g);
      else aguas.push({ faldones: [g], g: uni([g.normal[0], g.normal[1]]) });
    }
    const puntos = suyos.flatMap((g) => [...g.faldon.contorno]);
    let forma: Cubierta["forma"] = "otra";
    if (aguas.length === 1) forma = "un-agua";
    else if (aguas.length === 2 && punto(aguas[0]!.g, aguas[1]!.g) < -COS_OPUESTA) {
      const medio = (a: Agua) => ((e) => (e[0] + e[1]) / 2)(extension(a.faldones.flatMap((f) => [...f.faldon.contorno]), aguas[0]!.g));
      // La primera, más allá según su bajada: caen hacia fuera desde la cumbrera
      const d = medio(aguas[0]!) - medio(aguas[1]!);
      if (Math.abs(d) > 0.1) forma = d > 0 ? "dos-aguas" : "limahoya";
    }
    r.push({ aguas, forma, puntos });
  }
  return r;
}

const TIPO_VIENTO = { frente: "de frente", bajo: "contra el alero bajo", alto: "contra el alero alto", largo: "a lo largo" } as const;

/** Las zonas de un agua para un sentido (figuras D.5 y D.6). `h`, la coronación sobre la rasante. */
function zonasAgua(c: Cubierta, a: Agua, w: { eje: 0 | 1; signo: 1 | -1 }, h: number): ZonasFaldon {
  const eje = c.aguas[0]!.g;
  const sopla: Vec2 = w.eje === 0 ? [w.signo, 0] : [0, w.signo];
  const frontal = ejeCercano(eje) === w.eje;
  const base: Vec2 = frontal ? eje : [-eje[1] || 0, eje[0]];
  const E = ejesDe(c.puntos, punto(base, sopla) >= 0 ? base : menos(base));
  const e = Math.min(E.b, 2 * h);
  const suyo = ejesDe(a.faldones.flatMap((f) => [...f.faldon.contorno]), E.W);
  const [t10, t4] = [e / 10, e / 4];
  const borde = (): Rect[] => [
    { zona: "F", x: [-Infinity, t10], y: [-Infinity, t4] },
    { zona: "F", x: [-Infinity, t10], y: [E.b - t4, Infinity] },
    { zona: "G", x: [-Infinity, t10], y: TODO },
    { zona: "H", x: TODO, y: TODO },
  ];
  if (c.forma === "un-agua") {
    if (frontal) {
      const bajo = punto(a.g, E.W) < 0;
      return { E, rects: borde(), tabla: bajo ? D5_BAJO : D5_ALTO, nombre: `D.5 ${bajo ? "a" : "b"}), ${bajo ? TIPO_VIENTO.bajo : TIPO_VIENTO.alto}`, lado: bajo ? "barlovento" : "unico" };
    }
    const bajoEn0 = punto(a.g, E.C) < 0;
    const [zonaA, zonaB] = bajoEn0 ? ["Finf", "Fsup"] : ["Fsup", "Finf"];
    return {
      E,
      rects: [
        { zona: zonaA!, x: [-Infinity, t10], y: [-Infinity, t4] },
        { zona: zonaB!, x: [-Infinity, t10], y: [E.b - t4, Infinity] },
        { zona: "G", x: [-Infinity, t10], y: TODO },
        { zona: "H", x: [-Infinity, e / 2], y: TODO },
        { zona: "I", x: TODO, y: TODO },
      ],
      tabla: D5_LATERAL,
      nombre: `D.5 c), ${TIPO_VIENTO.largo}`,
      lado: "unico",
    };
  }
  const otra = c.aguas.find((x) => x !== a)!;
  const suOtra = ejesDe(otra.faldones.flatMap((f) => [...f.faldon.contorno]), E.W);
  if (frontal) {
    const barlovento = suyo.x0 + suyo.d / 2 < suOtra.x0 + suOtra.d / 2;
    if (barlovento) return { E, rects: borde(), tabla: D6_PERPENDICULAR, nombre: `D.6 a), ${TIPO_VIENTO.frente}, a barlovento`, lado: "barlovento" };
    const cumbrera = suyo.x0 - E.x0;
    return {
      E,
      rects: [
        { zona: "J", x: [-Infinity, cumbrera + t10], y: TODO },
        { zona: "I", x: TODO, y: TODO },
      ],
      tabla: D6_PERPENDICULAR,
      nombre: `D.6 a), ${TIPO_VIENTO.frente}, a sotavento`,
      lado: "sotavento",
    };
  }
  const fueraEn0 = suyo.y0 + suyo.b / 2 < suOtra.y0 + suOtra.b / 2;
  return {
    E,
    rects: [
      { zona: "F", x: [-Infinity, t10], y: fueraEn0 ? [-Infinity, t4] : [E.b - t4, Infinity] },
      { zona: "G", x: [-Infinity, t10], y: TODO },
      { zona: "H", x: [-Infinity, e / 2], y: TODO },
      { zona: "I", x: TODO, y: TODO },
    ],
    tabla: D6_PARALELA,
    nombre: `D.6 b), ${TIPO_VIENTO.largo}`,
    lado: "unico",
  };
}

/** Un lado del recinto cerrado: una fachada o el borde del forjado de debajo. */
interface Lado {
  a: Vec2;
  t: Vec2;
  n: Vec2;
  L: number;
}
interface Recinto {
  lados: Lado[];
  /** Los contornos que cierran, para saber qué está dentro. */
  anillos: (readonly Vec2[])[];
  puntos: Vec2[];
}

/** Las zonas de la tabla D.3 en un lado, por la estación `s` desde su primer extremo. */
interface ZonasLado {
  zonas: { zona: ZonaParamento; s: readonly [number, number] }[];
  esbeltez: number;
  tipo: "barlovento" | "sotavento" | "lateral";
}
function zonasLado(l: Lado, r: Recinto, w: { eje: 0 | 1; signo: 1 | -1 }, h: number): ZonasLado {
  const sopla: Vec2 = w.eje === 0 ? [w.signo, 0] : [0, w.signo];
  const frontal = ejeCercano(l.n) === w.eje;
  const base = frontal ? l.n : l.t;
  const E = ejesDe(r.puntos, punto(base, sopla) >= 0 ? base : menos(base));
  const esbeltez = E.d > 1e-6 ? h / E.d : 5;
  if (frontal) return punto(l.n, sopla) < 0 ? { zonas: [{ zona: "D", s: TODO }], esbeltez, tipo: "barlovento" } : { zonas: [{ zona: "E", s: TODO }], esbeltez, tipo: "sotavento" };
  const e = Math.min(E.b, 2 * h);
  const x = enEjes(E, l.a)[0];
  const directo = punto(l.t, E.W) > 0;
  // s crece con el viento (x = xa + s) o contra él (x = xa − s)
  const s = (q: number) => (directo ? q - x : x - q);
  const tramo = (zona: ZonaParamento, x0: number, x1: number) => ({ zona, s: directo ? ([s(x0), s(x1)] as const) : ([s(x1), s(x0)] as const) });
  return { zonas: [tramo("A", -Infinity, e / 10), tramo("B", e / 10, e), tramo("C", e, Infinity)], esbeltez, tipo: "lateral" };
}
const zonaLado = (z: ZonasLado, s: number): ZonaParamento => (z.zonas.find((x) => s >= x.s[0] && s <= x.s[1]) ?? z.zonas[z.zonas.length - 1]!).zona;

/** El recinto de una planta: sus fachadas y, si no cierran, los forjados que tiene debajo o en ella. */
function recintoDe(m: ModeloFisico, k: number, fachadas: readonly GeometriaFachada[], cubierta: readonly Vec2[]): Recinto {
  const lados: Lado[] = fachadas.map((f) => ({ a: f.fachada.puntos[0], t: f.t, n: f.n, L: f.L }));
  const anillos: (readonly Vec2[])[] = [];
  // Los que se siguen por sus extremos hasta cerrar
  const libres = new Set(lados);
  const fin = (l: Lado): Vec2 => [l.a[0] + l.L * l.t[0], l.a[1] + l.L * l.t[1]];
  for (const l0 of lados) {
    if (!libres.has(l0)) continue;
    const cadena = [l0];
    for (;;) {
      const q = fin(cadena[cadena.length - 1]!);
      if (cadena.length > 2 && Math.hypot(q[0] - l0.a[0], q[1] - l0.a[1]) < 0.3) {
        anillos.push(cadena.map((l) => l.a));
        for (const l of cadena) libres.delete(l);
        break;
      }
      const sig = [...libres].find((l) => !cadena.includes(l) && Math.hypot(q[0] - l.a[0], q[1] - l.a[1]) < 0.3);
      if (!sig) break;
      cadena.push(sig);
    }
  }
  if (!anillos.length)
    for (let i = k; i < m.plantas.length && !anillos.length; i++) {
      const id = m.plantas[i]!.id;
      if (i > k && !plantaRigida(m, id)) continue;
      for (const c of [...(m.losas ?? []), ...(m.panos ?? [])].filter((x) => x.planta === id && x.plano === undefined).map((x) => x.contorno)) {
        const p = areaPositiva(c);
        anillos.push(p);
        p.forEach((a, j) => {
          const b = p[(j + 1) % p.length]!;
          const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (!(L > 0.05)) return;
          const t = uni([b[0] - a[0], b[1] - a[1]]);
          const n: Vec2 = [t[1], -t[0] || 0];
          // Una fachada que ya va por ahí manda; y un lado contra otro forjado no es del perímetro
          const M: Vec2 = [(a[0] + b[0]) / 2 + 0.05 * n[0], (a[1] + b[1]) / 2 + 0.05 * n[1]];
          if (lados.some((l) => punto(l.n, n) > 0.99 && Math.abs(punto([M[0] - l.a[0], M[1] - l.a[1]], l.n)) < 0.4)) return;
          lados.push({ a, t, n, L });
        });
      }
    }
  const deLados = lados.flatMap((l) => [l.a, fin(l)]);
  const mide = (ps: readonly Vec2[]) => ps.length > 0 && ([[1, 0], [0, 1]] as Vec2[]).every((d) => ((x) => x[1] - x[0] > 0.5)(extension(ps, d)));
  return { lados, anillos, puntos: mide(deLados) ? deLados : [...deLados, ...cubierta] };
}
function areaPositiva(p: readonly Vec2[]): readonly Vec2[] {
  let A = 0;
  p.forEach((a, i) => ((b) => (A += a[0] * b[1] - a[1] * b[0]))(p[(i + 1) % p.length]!));
  return A < 0 ? [...p].reverse() : p;
}

type Segmento = { pieza: string; tipo: "barra" | "viga" | "pilar" | "muro"; A: Vec3; B: Vec3; s0: number };

/** Los ejes de todas las piezas, en el espacio. */
function ejesPiezas(m: ModeloFisico): Segmento[] {
  const cotas = cotasPlantas(m.plantas);
  const z = (id: string) => cotas[m.plantas.findIndex((p) => p.id === id)] ?? NaN;
  const r: Segmento[] = [];
  for (const b of m.barras ?? []) {
    const AB = puntosBarra(m.plantas, b);
    if (AB) r.push({ pieza: b.id, tipo: "barra", A: AB[0], B: AB[1], s0: 0 });
  }
  for (const v of m.vigas ?? []) {
    let s = 0;
    for (let i = 0; i + 1 < v.puntos.length; i++) {
      const [p, q] = [v.puntos[i]!, v.puntos[i + 1]!];
      r.push({ pieza: v.id, tipo: "viga", A: [p[0], p[1], z(v.planta)], B: [q[0], q[1], z(v.planta)], s0: s });
      s += Math.hypot(q[0] - p[0], q[1] - p[1]);
    }
  }
  for (const p of m.pilares ?? []) r.push({ pieza: p.id, tipo: "pilar", A: [p.x, p.y, z(p.desde)], B: [p.x, p.y, z(p.hasta)], s0: 0 });
  // Un muro, su línea de coronación: lo que sujeta a una viga o a un durmiente es él entero
  for (const w of m.muros ?? []) for (let i = 0; i + 1 < w.puntos.length; i++) r.push({ pieza: w.id, tipo: "muro", A: [...w.puntos[i]!, z(w.hasta)] as unknown as Vec3, B: [...w.puntos[i + 1]!, z(w.hasta)] as unknown as Vec3, s0: 0 });
  return r.filter((x) => [...x.A, ...x.B].every(Number.isFinite));
}

/** La menor distancia entre dos segmentos y dónde cae en el primero (0…1). */
function cercania(p: Segmento, q: Segmento): { d: number; t: number } {
  const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const pe = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const [u, v, w] = [sub(p.B, p.A), sub(q.B, q.A), sub(p.A, q.A)];
  const [a, b, c, d, e] = [pe(u, u), pe(u, v), pe(v, v), pe(u, w), pe(v, w)];
  const D = a * c - b * b;
  const lim = (x: number) => Math.min(1, Math.max(0, x));
  let s = D > 1e-9 * a * c ? lim((b * e - c * d) / D) : 0;
  const t = c > 0 ? lim((b * s + e) / c) : 0;
  s = a > 0 ? lim((b * t - d) / a) : 0;
  const r = sub([p.A[0] + s * u[0], p.A[1] + s * u[1], p.A[2] + s * u[2]], [q.A[0] + t * v[0], q.A[1] + t * v[1], q.A[2] + t * v[2]]);
  return { d: Math.hypot(...r), t: s };
}

/** El menor vano de una pieza entre las que la cruzan, m. En una fachada, a una viga no la sujetan las barras. */
function menorVano(ejes: readonly Segmento[], pieza: string, deFachada: boolean): number {
  const suyos = ejes.filter((x) => x.pieza === pieza);
  const largo = (x: Segmento) => Math.hypot(x.B[0] - x.A[0], x.B[1] - x.A[1], x.B[2] - x.A[2]);
  const total = suyos.reduce((s, x) => s + largo(x), 0);
  const est: number[] = [];
  for (const x of suyos) {
    const L = largo(x);
    if (!(L > 0)) continue;
    for (const y of ejes) {
      if (y.pieza === pieza || (deFachada && x.tipo !== "barra" && y.tipo === "barra")) continue;
      const M = largo(y);
      if (!(M > 0)) continue;
      const cos = Math.abs(((x.B[0] - x.A[0]) * (y.B[0] - y.A[0]) + (x.B[1] - x.A[1]) * (y.B[1] - y.A[1]) + (x.B[2] - x.A[2]) * (y.B[2] - y.A[2])) / (L * M));
      if (cos > Math.cos(Math.PI / 36)) continue;
      const r = cercania(x, y);
      if (r.d <= 0.35) est.push(x.s0 + r.t * L);
    }
  }
  est.sort((a, b) => a - b);
  let menor = Infinity;
  for (let i = 1; i < est.length; i++) if (est[i]! - est[i - 1]! >= VANO_MINIMO) menor = Math.min(menor, est[i]! - est[i - 1]!);
  return Number.isFinite(menor) ? menor : total;
}

/** El área que recoge cada pieza por metro suyo, por su menor vano. `crece`, de la medida del reparto a la real. */
function areasInfluencia(ejes: readonly Segmento[], tramos: readonly TramoFaldon[], crece: number, deFachada: boolean): Record<string, number> {
  const r: Record<string, number> = {};
  for (const id of new Set(tramos.map((t) => t.pieza))) {
    if (id === PIE) continue;
    const suyos = tramos.filter((t) => t.pieza === id);
    const L = suyos.reduce((s, t) => s + (t.hasta - t.desde), 0);
    const A = suyos.reduce((s, t) => s + ((t.qa + t.qb) / 2) * (t.hasta - t.desde), 0);
    r[id] = L > 0 ? ((A * crece) / L) * menorVano(ejes, id, deFachada) : 0;
  }
  return r;
}

const amano = (c: CpeAMano | undefined, s: Sentido): number | null => (typeof c?.[s] === "number" && Number.isFinite(c[s]) ? c[s]! : null);
const area = (p: readonly Vec2[]) => {
  let A = 0;
  p.forEach((a, i) => ((b) => (A += (a[0] - p[0]![0]) * (b[1] - p[0]![1]) - (a[1] - p[0]![1]) * (b[0] - p[0]![0])))(p[(i + 1) % p.length]!));
  return Math.abs(A) / 2;
};

/** Los contornos de una zona en una cara: el recorte de su contorno con el rectángulo. */
function recortar(contorno: readonly Vec2[], esquinas: readonly Vec2[]): Vec2[][] {
  return (recorteRegionConvexo({ contorno, huecos: [] }, areaPositiva(esquinas)) ?? []).filter((p) => p.length >= 3 && area(p) > 1e-6);
}

/** Lo ya hecho de cada modelo (no se cambian: cada edición hace otro): lo piden el validador, el compilador y las fichas. */
const HECHOS = new WeakMap<ModeloFisico, { clave: string; valor: VientoCaras | null }>();

/** El viento de los faldones y de las fachadas del modelo; null si no tiene ni lo uno ni lo otro. No se cambia: se comparte. */
export function calcularVientoCaras(m: ModeloFisico, v: { qb: number; aspereza: GradoAspereza; rasante: number }): VientoCaras | null {
  const clave = `${v.qb}|${v.aspereza}|${v.rasante}`;
  const ya = HECHOS.get(m);
  if (ya?.clave === clave) return ya.valor;
  const valor = calcular(m, v);
  HECHOS.set(m, { clave, valor });
  return valor;
}

function calcular(m: ModeloFisico, v: { qb: number; aspereza: GradoAspereza; rasante: number }): VientoCaras | null {
  const fs = m.faldones ?? [];
  const fa = m.fachadas ?? [];
  if (!fs.length && !fa.length) return null;
  const errores: ProblemaCara[] = [];
  const avisos: ProblemaCara[] = [];
  const ejes = ejesPiezas(m);
  const plantas = new Set<string>();
  for (const f of fs) for (const s of Object.keys(f.cpe ?? {})) if (amano(f.cpe, s as Sentido) === null || !SENTIDOS.some((x) => x.id === s)) errores.push({ codigo: "viento/cpe", mensaje: `El faldón ${f.id}: su coeficiente de viento «${s}» tiene que ser un número, en +X, -X, +Y o -Y.`, ids: [f.id] });
  for (const f of fa) for (const s of Object.keys(f.cpe ?? {})) if (amano(f.cpe, s as Sentido) === null || !SENTIDOS.some((x) => x.id === s)) errores.push({ codigo: "viento/cpe", mensaje: `La fachada ${f.id}: su coeficiente de viento «${s}» tiene que ser un número, en +X, -X, +Y o -Y.`, ids: [f.id] });

  type Parte = { tramos: TramoFaldon[]; F: Vec3; id: string };
  interface Cara {
    datos: Omit<CaraViento, "casos">;
    /** Con los signos de barlovento y de sotavento de la variante. */
    enCaso(w: (typeof SENTIDOS)[number], barlovento: Signo, sotavento: Signo): { cara: Omit<CaraEnCaso, "F">; parte: Parte; pie?: { planta: string; F: Vec2; Mz: number } } | null;
  }
  const caras: Cara[] = [];
  let coronacion = 0;
  const geometrias = new Map<string, GeometriaFachada>();
  for (const f of fa) {
    const g = geometriaFachada(m, f, v.rasante);
    if (!g.ok) errores.push(g.problema);
    else {
      geometrias.set(f.id, g.valor);
      const [k, kd] = [m.plantas.findIndex((p) => p.id === f.planta), m.plantas.findIndex((p) => p.id === f.desde)];
      for (let i = k; i < kd; i++) if (!plantaRigida(m, m.plantas[i]!.id)) plantas.add(m.plantas[i]!.id);
    }
  }
  for (const f of fs) {
    const g = geometriaFaldon(m, f);
    if (!g.ok) errores.push(g.problema);
  }
  if (errores.length) return { variantes: [], caras: [], plantas, coronacion, errores, avisos };

  for (const planta of new Set([...fs, ...fa].map((x) => x.planta))) {
    const k = m.plantas.findIndex((p) => p.id === planta);
    const gs = faldonesDe(m, planta);
    const suyas = [...geometrias.values()].filter((g) => g.fachada.planta === planta);
    const altos = [...gs.flatMap((g) => g.faldon.contorno.map((q) => g.plano[0] * q[0] + g.plano[1] * q[1] + g.plano[2])), ...suyas.flatMap((g) => g.pared.faldon.contorno.map((q) => q[1]))];
    const recinto = recintoDe(m, k, suyas, gs.flatMap((g) => [...g.faldon.contorno]));
    const hPlanta = Math.max(...altos) - v.rasante;
    if (!(hPlanta > 0)) {
      errores.push({ codigo: "viento/bajo-rasante", mensaje: `La cubierta y las fachadas de ${planta} están por debajo de la rasante: no reciben viento.`, ids: [planta] });
      continue;
    }
    coronacion = Math.max(coronacion, hPlanta);
    const ceF = coeficienteExposicion(hPlanta, v.aspereza);

    /** Lo que presiona por debajo a un alero, por el lado de recinto que tiene al lado. */
    const debajo = (w: (typeof SENTIDOS)[number]) => {
      const ls = recinto.lados.map((l) => ({ l, z: zonasLado(l, recinto, w, hPlanta) }));
      const cierra = recinto.anillos.length > 0;
      const lineas: [Vec2, Vec2][] = ls.flatMap(({ l, z }) => {
        const de = (s: number, d: number): Vec2 => [l.a[0] + s * l.t[0] + d * l.n[0], l.a[1] + s * l.t[1] + d * l.n[1]];
        const cortes = [...z.zonas.flatMap((x) => [...x.s]).filter((s) => s > 0 && s < l.L), ...(cierra ? [] : [0, l.L])];
        return [[de(0, 0), de(l.L, 0)] as [Vec2, Vec2], ...cortes.map((s) => [de(s, 0), de(s, 1)] as [Vec2, Vec2])];
      });
      return {
        lineas,
        valor: (P: Vec2, A: number): number => {
          if (recinto.anillos.some((r) => puntoEnPoligono(P, r))) return 0;
          let mejor: number | null = null;
          for (const { l, z } of ls) {
            const q: Vec2 = [P[0] - l.a[0], P[1] - l.a[1]];
            const [s, d] = [punto(q, l.t), punto(q, l.n)];
            const margen = cierra ? ALERO : 0;
            if (!(d > 1e-6 && d <= ALERO && s >= -margen && s <= l.L + margen)) continue;
            const c = coeficienteFachada(zonaLado(z, s), z.esbeltez, A);
            if (mejor === null || c > mejor) mejor = c;
          }
          return mejor ?? 0;
        },
      };
    };
    const alerosDe = new Map(SENTIDOS.map((w) => [w.id, debajo(w)] as const));

    for (const c of cubiertas(gs)) {
      const ids = c.aguas.flatMap((a) => a.faldones.map((f) => f.faldon.id));
      const h = Math.max(...c.aguas.flatMap((a) => a.faldones.flatMap((f) => f.faldon.contorno.map((q) => f.plano[0] * q[0] + f.plano[1] * q[1] + f.plano[2])))) - v.rasante;
      const ce = coeficienteExposicion(h, v.aspereza);
      const faltan = c.aguas.flatMap((a) => a.faldones).filter((f) => SENTIDOS.some((s) => amano(f.faldon.cpe, s.id) === null));
      if (c.forma === "otra" && faltan.length) {
        errores.push({
          codigo: "viento/cubierta-forma",
          mensaje: `El programa pone el viento en las cubiertas a un agua y a dos aguas (tablas D.5 y D.6 del DB SE-AE). La de ${ids.join(", ")} tiene ${c.aguas.length} aguas: escriba el coeficiente de viento de ${faltan.map((f) => f.faldon.id).join(", ")} en los cuatro sentidos.`,
          ids,
        });
        continue;
      }
      const llano = c.aguas.flatMap((a) => a.faldones).find((f) => f.pendiente < 5 - 1e-6 && SENTIDOS.some((s) => amano(f.faldon.cpe, s.id) === null));
      if (llano) {
        errores.push({ codigo: "viento/faldon-casi-plano", mensaje: `El faldón ${llano.faldon.id} tiene ${coma(llano.pendiente)}° de pendiente. Con menos de 5° es una cubierta plana (tabla D.4), que el programa todavía no pone: escriba su coeficiente de viento en los cuatro sentidos.`, ids: [llano.faldon.id] });
        continue;
      }
      for (const a of c.aguas)
        for (const g of a.faldones) {
          const alfa = c.forma === "limahoya" ? -g.pendiente : g.pendiente;
          // El viento también da en las claraboyas, que lo pasan a su marco
          const ciego = { ...g, region: { contorno: g.faldon.contorno, huecos: [] } };
          const u = repartirFaldon(ciego);
          if (!u.ok) {
            errores.push(u.problema);
            continue;
          }
          const influencia = areasInfluencia(ejes, u.tramos, g.crece, false);
          const qe = v.qb * ce;
          const F: Vec3 = [-g.normal[0] * qe * g.crece, -g.normal[1] * qe * g.crece, -g.normal[2] * qe * g.crece];
          const total = area(g.faldon.contorno) * g.crece;
          caras.push({
            datos: { id: g.faldon.id, tipo: "faldon", planta, h, ce, qe, area: total, pendiente: alfa, influencia },
            enCaso(w, barlovento, sotavento) {
              const mano = amano(g.faldon.cpe, w.id);
              if (mano !== null) return { cara: { zonas: [{ zona: "a mano", cpe10: mano, cpe1: mano, area: total, contornos: [g.faldon.contorno] }], aMano: true, tabla: "a mano" }, parte: { id: g.faldon.id, F, tramos: u.tramos.map((t) => ({ ...t, qa: t.qa * mano, qb: t.qb * mano })) } };
              const z = zonasAgua(c, a, w, h);
              const signo: Signo = z.lado === "sotavento" ? sotavento : barlovento;
              const otro: Signo = signo === "succion" ? "presion" : "succion";
              // La zona que no tiene ese signo lleva el único que da la tabla
              const de = (zona: string): Extremos => coeficiente(z.tabla, zona, alfa, signo) ?? coeficiente(z.tabla, zona, alfa, otro)!;
              const alero = alerosDe.get(w.id)!;
              const lineas: [Vec2, Vec2][] = [
                ...z.rects.flatMap((r) => [
                  ...r.x.filter(Number.isFinite).map((x) => [deEjes(z.E, [x, 0]), deEjes(z.E, [x, 1])] as [Vec2, Vec2]),
                  ...r.y.filter(Number.isFinite).map((y) => [deEjes(z.E, [0, y]), deEjes(z.E, [1, y])] as [Vec2, Vec2]),
                ]),
                ...alero.lineas,
              ];
              const campo: CampoFaldon = {
                lineas: unicas(lineas),
                valor: () => 1,
                porPieza: (P, pieza) => {
                  const A = influencia[pieza] ?? 0;
                  return cpeArea(de(zonaEn(z.rects, enEjes(z.E, P)).zona), A) - alero.valor(P, A);
                },
              };
              const r = repartirFaldon(ciego, campo);
              if (!r.ok) return null;
              const [lx, ly] = [z.E.d + 1, z.E.b + 1];
              const cerca = (q: readonly [number, number], L: number): [number, number] => [Math.max(q[0], -1), Math.min(q[1], L)];
              // Los rectángulos se prueban en su orden: cada uno, sin lo que ya es de los de antes
              const zonas = new Map<string, Vec2[][]>();
              const xs = cortes(z.rects.flatMap((q) => cerca(q.x, lx)));
              const ys = cortes(z.rects.flatMap((q) => cerca(q.y, ly)));
              for (let i = 0; i + 1 < xs.length; i++) {
                // A lo ancho, seguidas las de la misma zona
                let j0 = 0;
                for (let j = 0; j + 1 < ys.length; j++) {
                  const zona = zonaEn(z.rects, [(xs[i]! + xs[i + 1]!) / 2, (ys[j]! + ys[j + 1]!) / 2]).zona;
                  const sig = j + 2 < ys.length ? zonaEn(z.rects, [(xs[i]! + xs[i + 1]!) / 2, (ys[j + 1]! + ys[j + 2]!) / 2]).zona : null;
                  if (sig === zona) continue;
                  const ps = recortar(g.faldon.contorno, ([[xs[i]!, ys[j0]!], [xs[i + 1]!, ys[j0]!], [xs[i + 1]!, ys[j + 1]!], [xs[i]!, ys[j + 1]!]] as Vec2[]).map((q) => deEjes(z.E, q)));
                  if (ps.length) zonas.set(zona, [...(zonas.get(zona) ?? []), ...ps]);
                  j0 = j + 1;
                }
              }
              return {
                cara: {
                  zonas: [...zonas].map(([zona, contornos]) => ({ zona, cpe10: de(zona)[0], cpe1: de(zona)[1], area: contornos.reduce((s, p) => s + area(p), 0) * g.crece, contornos })),
                  aMano: false,
                  tabla: z.nombre,
                },
                parte: { id: g.faldon.id, F, tramos: r.tramos },
              };
            },
          });
        }
    }

    for (const g of suyas) {
      const u = repartirFachada(g);
      if (!u.ok) {
        errores.push(u.problema);
        continue;
      }
      const influencia = areasInfluencia(ejes, u.tramos, 1, true);
      const qe = v.qb * ceF;
      const F: Vec3 = [-g.n[0] * qe || 0, -g.n[1] * qe || 0, 0];
      const lado: Lado = { a: g.fachada.puntos[0], t: g.t, n: g.n, L: g.L };
      caras.push({
        datos: { id: g.fachada.id, tipo: "fachada", planta, h: hPlanta, ce: ceF, qe, area: g.pared.area, influencia },
        enCaso(w) {
          const mano = amano(g.fachada.cpe, w.id);
          const z = zonasLado(lado, recinto, w, hPlanta);
          const cs = z.zonas.flatMap((x) => [...x.s]).filter((s) => s > 1e-6 && s < g.L - 1e-6);
          const campo: CampoFaldon = mano !== null ? { lineas: [], valor: () => mano } : { lineas: unicas(cs.map((s) => [[s, 0], [s, 1]] as [Vec2, Vec2])), valor: () => 1, porPieza: (P, pieza) => coeficienteFachada(zonaLado(z, P[0]), z.esbeltez, influencia[pieza] ?? 10) };
          const r = repartirFachada(g, campo);
          if (!r.ok) return null;
          let pie: { planta: string; F: Vec2; Mz: number } | undefined;
          if (g.pie.a === "diafragma") {
            // La estación del pie empieza en s = −1
            let [R, Ms] = [0, 0];
            for (const t of r.tramos)
              if (t.tipo === "pie") {
                const D = t.hasta - t.desde;
                R += ((t.qa + t.qb) / 2) * D;
                Ms += (((t.qa + t.qb) / 2) * (t.desde + t.hasta - 2)) / 2 * D + ((t.qb - t.qa) * D * D) / 12;
              }
            const f: Vec2 = [F[0] * R, F[1] * R];
            // Mz = Σ (x·Fy − y·Fx), con el punto a + s·t
            const [ax, ay] = lado.a;
            pie = { planta: g.fachada.desde, F: f, Mz: (ax * R + Ms * g.t[0]) * F[1] - (ay * R + Ms * g.t[1]) * F[0] };
          }
          const zonas: ZonaCara[] =
            mano !== null
              ? [{ zona: "a mano", cpe10: mano, cpe1: mano, area: g.pared.area, contornos: [g.pared.faldon.contorno] }]
              : z.zonas.flatMap((x) => {
                  const [s0, s1] = [Math.max(x.s[0], -1), Math.min(x.s[1], g.L + 1)];
                  if (s1 <= s0) return [];
                  const zs = extension(g.pared.faldon.contorno, [0, 1]);
                  const contornos = recortar(g.pared.faldon.contorno, [[s0, zs[0] - 1], [s1, zs[0] - 1], [s1, zs[1] + 1], [s0, zs[1] + 1]]);
                  return contornos.length ? [{ zona: x.zona, cpe10: coeficienteFachada(x.zona, z.esbeltez, 10), cpe1: coeficienteFachada(x.zona, z.esbeltez, 1), area: contornos.reduce((s, p) => s + area(p), 0), contornos }] : [];
                });
          return { cara: { zonas, aMano: mano !== null, tabla: mano !== null ? "a mano" : `D.3, ${z.tipo === "lateral" ? "lateral" : `a ${z.tipo}`}` }, parte: { id: g.fachada.id, F, tramos: r.tramos }, ...(pie ? { pie } : {}) };
        },
      });
    }
  }
  const faltan = fachadasQueFaltan(m, v.rasante, plantas);
  errores.push(...faltan.errores);
  avisos.push(...faltan.avisos);
  if (errores.length) return { variantes: [], caras: [], plantas, coronacion, errores, avisos };

  // Los casos: los signos de barlovento y de sotavento, sin los que dan lo mismo
  const variantes: VarianteViento[] = [];
  const casosCara: CaraEnCaso[][] = caras.map(() => []);
  const SIGNO: Record<Signo, string> = { succion: "succión", presion: "presión" };
  for (const w of SENTIDOS) {
    const vistos = new Set<string>();
    const lista: { barlovento: Signo; sotavento: Signo; partes: NonNullable<ReturnType<Cara["enCaso"]>>[] }[] = [];
    for (const [barlovento, sotavento] of [["succion", "succion"], ["presion", "succion"], ["presion", "presion"], ["succion", "presion"]] as const) {
      const partes = caras.map((c) => c.enCaso(w, barlovento, sotavento));
      const malo = partes.findIndex((p) => p === null);
      if (malo >= 0) {
        errores.push({ codigo: "viento/reparto", mensaje: `El viento de ${caras[malo]!.datos.id} no se puede repartir en sus piezas.`, ids: [caras[malo]!.datos.id] });
        return { variantes: [], caras: [], plantas, coronacion, errores, avisos };
      }
      const buenas = partes as NonNullable<(typeof partes)[number]>[];
      const huella = JSON.stringify(buenas.map((p) => p.cara.zonas.map((z) => [z.zona, z.cpe10, z.cpe1])));
      if (vistos.has(huella)) continue;
      vistos.add(huella);
      lista.push({ barlovento, sotavento, partes: buenas });
    }
    const variaS = new Set(lista.map((x) => x.sotavento)).size > 1;
    lista.forEach((x, i) => {
      const pies = new Map<string, { planta: string; F: Vec2; Mz: number }>();
      for (const p of x.partes)
        if (p.pie) {
          const a = pies.get(p.pie.planta);
          pies.set(p.pie.planta, a ? { planta: a.planta, F: [a.F[0] + p.pie.F[0], a.F[1] + p.pie.F[1]], Mz: a.Mz + p.pie.Mz } : p.pie);
        }
      x.partes.forEach((p, j) => {
        const R = p.parte.tramos.reduce((s, t) => s + ((t.qa + t.qb) / 2) * (t.hasta - t.desde), 0);
        casosCara[j]!.push({ ...p.cara, F: [p.parte.F[0] * R || 0, p.parte.F[1] * R || 0, p.parte.F[2] * R || 0] });
      });
      variantes.push({
        sentido: w.id,
        eje: w.eje,
        signo: w.signo,
        n: lista.length > 1 ? i + 1 : 0,
        nombre: lista.length > 1 ? `barlovento con ${SIGNO[x.barlovento]}${variaS ? `, sotavento con ${SIGNO[x.sotavento]}` : ""}` : "",
        cargas: (caso) => x.partes.flatMap((p) => cargasDeReparto(`${caso}@${p.parte.id}`, caso, p.parte.tramos, p.parte.F)),
        pies: [...pies.values()],
      });
    });
  }
  return { variantes, caras: caras.map((c, i) => ({ ...c.datos, casos: casosCara[i]! })), plantas, coronacion, errores, avisos };
}

/** Los valores distintos, en orden. */
function cortes(xs: readonly number[]): number[] {
  return [...xs].sort((a, b) => a - b).filter((x, i, o) => i === 0 || x - o[i - 1]! > 1e-9);
}

/** Sin las rectas repetidas. */
function unicas(ls: readonly [Vec2, Vec2][]): [Vec2, Vec2][] {
  const r: [Vec2, Vec2][] = [];
  const v = new Set<string>();
  for (const [p, q] of ls) {
    const d = uni([q[0] - p[0], q[1] - p[1]]);
    const s = d[0] < -1e-9 || (Math.abs(d[0]) < 1e-9 && d[1] < 0) ? -1 : 1;
    const k = [d[0] * s, d[1] * s, (p[0] * d[1] - p[1] * d[0]) * s].map((x) => Math.round(x * 1e7)).join();
    if (!v.has(k)) r.push([p, q]);
    v.add(k);
  }
  return r;
}

/**
 * Los lados del perímetro de cada cubierta donde haría falta una fachada y no la hay: su viento no estaría en el
 * cálculo, así que es un error. En una planta que aún no tiene ninguna, el error es el de la planta sin diafragma. El de
 * un muro, un aviso.
 */
function fachadasQueFaltan(m: ModeloFisico, rasante: number, conFachadas: ReadonlySet<string>): { errores: ProblemaCara[]; avisos: ProblemaCara[] } {
  const r = { errores: [] as ProblemaCara[], avisos: [] as ProblemaCara[] };
  for (const planta of new Set((m.faldones ?? []).map((f) => f.planta))) {
    const huecos: string[] = [];
    const muros: string[] = [];
    for (const { muro, ...f } of contornoCubierta(m, planta)) {
      // Sólo donde la pared tendría altura: bajo un alero que nace en el forjado no hace falta
      const g = geometriaFachada(m, { ...f, id: "-", apoya: [] }, rasante);
      const libre = g.ok ? sinFachada(f, m.fachadas ?? []) : 0;
      if (g.ok && libre > 0.1 * g.valor.L && libre > 0.5) (muro ? muros : huecos).push(muro ?? `de (${coma(f.puntos[0][0])}; ${coma(f.puntos[0][1])}) a (${coma(f.puntos[1][0])}; ${coma(f.puntos[1][1])})`);
    }
    if (muros.length) r.avisos.push({ codigo: "viento/muro-sin-viento", mensaje: `El viento sobre ${[...new Set(muros)].join(", ")}, que cierra la cubierta de ${planta}, no está en el cálculo: el programa no lo pone en los muros. Póngalo como una carga del muro en un caso de viento.`, ids: [planta, ...new Set(muros)] });
    if (huecos.length && (conFachadas.has(planta) || plantaRigida(m, planta)))
      r.errores.push({
        codigo: "viento/fachadas-abiertas",
        mensaje: `La cubierta de ${planta} no tiene fachada ${huecos.join(", ")}: el viento de ${huecos.length === 1 ? "ese lado" : "esos lados"} no estaría en el cálculo. Créela en Modelo, con «Fachada». Un lado abierto (un porche) lleva otros coeficientes, que el programa todavía no pone.`,
        ids: [planta],
      });
  }
  return r;
}
