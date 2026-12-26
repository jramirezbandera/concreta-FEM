/**
 * Fase VC (`docs/fem3d/viento-cubiertas.md` §8): el viento de los faldones y de las fachadas, por zonas, con las
 * tablas del Anejo D.3 del DB SE-AE (`normas/cteVientoCubiertas.ts`). `calcularViento` lo compone con el de los
 * forjados con diafragma rígido, que sigue con los coeficientes globales de la tabla 3.5.
 *
 * - **La cubierta:** los faldones de una planta que se tocan. Los coplanares son una sola agua. Con una, la tabla D.5;
 *   con dos de pendiente opuesta, la D.6 (si caen hacia dentro, con α < 0); con cuatro hacia fuera, la D.7; casi plana
 *   (menos de 5°), la D.4. Otra forma sólo se admite con todos sus coeficientes a mano (`cpe`).
 * - **Un porche** (VC3, §9; `abierta`): aparte de lo cerrado, con lo que suman las dos caras del tablero. A un agua, la
 *   D.10, y además la resultante de la estructura a un cuarto del borde de barlovento (nota de la D.10; su valor, el cf
 *   de la EN 1991-1-4, tabla 7.6). A dos aguas, la D.11, y además con el viento en uno solo de los faldones.
 * - **La dirección:** el viento sopla según ±X y ±Y; cada tabla vale a ±45° de su eje, así que una cubierta girada
 *   toma la de su eje más cercano, con las zonas en los ejes de la cubierta. La fuerza va siempre perpendicular a la cara.
 * - **Los signos:** donde la tabla da succión y presión, van los dos sin mezclarlos en una misma cara. En una cubierta
 *   a dos aguas, los de barlovento con los de sotavento, hasta cuatro casos por sentido; los iguales, una vez.
 * - **El área de influencia** (D.3-3) de una pieza es el ancho de tablero que recoge por su menor vano entre piezas
 *   que la cruzan: del lado de la seguridad.
 * - **La cara de abajo de un alero** lleva la presión de la fachada que tiene debajo (EN 1991-1-4, 7.2.1(3)): el DB no
 *   dice nada, y el D.3-6 la admite.
 * - **La presión interior** (VC3, §9; 3.3.5-3 y 4): con los m² de grandes huecos de las fachadas (`huecos`), un cpi por
 *   sentido que se resta a lo de fuera en todas las caras del recinto. Los casos, con ella y sin ella: el portón puede
 *   estar cerrado. Sin huecos, el edificio está cerrado.
 *
 * - **Los forjados inclinados** (§12, `vientoForjados.ts`): las losas y los paños de viguetas que hacen de cubierta llevan
 *   las mismas zonas, como cargas de superficie en vez de en unas barras. Sus paredes van en el viento de los forjados.
 *   Si la cubierta no es de una, dos ni cuatro aguas, cada agua va como si estuviera sola (la D.5).
 *
 * Presión positiva: contra la cara, hacia dentro. Puro: sin IO.
 */
import type { Vec3 } from "../motor/modelo.ts";
import { coeficienteExposicion, type GradoAspereza } from "../normas/cteViento.ts";
import { CF_UN_AGUA, coeficiente, coeficienteFachada, coeficienteMarquesina, cpeArea, D10_UN_AGUA, D11_DOS_AGUAS, D4_PLANA, D5_ALTO, D5_BAJO, D5_LATERAL, D6_PARALELA, D6_PERPENDICULAR, D7_CUATRO, presionInterior, type Extremos, type Signo, type TablaCpe, type ZonaParamento } from "../normas/cteVientoCubiertas.ts";
import { puntosBarra } from "./barras.ts";
import { cotasPlantas } from "./cotas.ts";
import { contornoCubierta, faldonesDe, geometriaFachada, juntos, PIE, plantaRigida, repartirFachada, sinFachada, type GeometriaFachada } from "./fachadas.ts";
import { cargasDeReparto, geometriaFaldon, repartirFaldon, type CampoFaldon, type GeometriaFaldon, type TramoFaldon } from "./faldones.ts";
import type { CargaFisica, CpeAMano, ModeloFisico, Vec2 } from "./fisico.ts";
import { decisionesCubierta, decisionesFachada, decisionesPorche, motivosCasos, partesCaso, type Decision, type FormaCubierta } from "./motivosViento.ts";
import { momentosInterseccion, puntoEnPoligono, recorteRegionConvexo } from "./poligonos.ts";
import { forjadosCubierta, type CargaZona, type ForjadoCubierta } from "./vientoForjados.ts";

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
  /** cpe con A ≥ 10 m² y con A ≤ 1 m²; en un forjado, los dos el suyo. */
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
  /** La presión interior que se le resta, en la misma presión qe; sin ella, no la hay en este caso. */
  cpi?: number;
  /** De dónde salen: la tabla y cómo le da el viento. */
  tabla: string;
  /** kN: lo que recogen sus piezas y su pie. */
  F: Vec3;
}

/** El coeficiente de una zona con 10 m² (o con 1 m²), menos la presión de dentro si entra. */
export const cpeNeto = (z: ZonaCara, k: Pick<CaraEnCaso, "cpi">, cual: "cpe10" | "cpe1" = "cpe10"): number => z[cual] - (k.cpi ?? 0);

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
  /** Un porche: los coeficientes suman las dos caras del tablero. */
  abierta?: true;
  /** Un forjado inclinado, losa o paño: no lleva coeficientes a mano. */
  forjado?: "losa" | "pano";
  /** El área de influencia con la que se toma el cpe de cada pieza, m². */
  influencia: Readonly<Record<string, number>>;
  /** Los faldones de su cubierta, con él; en una fachada, sólo ella. */
  conjunto: readonly string[];
  /** Lo que ha tomado el programa y por qué (VC4). */
  decisiones: readonly Decision[];
  /** Por el índice de su variante en `variantes`. */
  casos: readonly CaraEnCaso[];
}

/** Los sentidos con el coeficiente escrito a mano. */
const escritos = (cpe: CpeAMano | undefined): Sentido[] => SENTIDOS.filter((s) => amano(cpe, s.id) !== null).map((s) => s.id);

/** Un reparto de presiones: un caso (o dos, con ±e en los forjados). */
export interface VarianteViento {
  sentido: Sentido;
  eje: 0 | 1;
  signo: 1 | -1;
  /** 1, 2… entre los de su sentido; 0 si es el único. */
  n: number;
  nombre: string;
  /** Lo que lleva, con su motivo (VC4). */
  partes: readonly Decision[];
  /** Cargas en las piezas; su id y su caso, sin poner: `cargas(caso)`. */
  cargas(caso: string): CargaFisica[];
  /** Lo que las fachadas pasan a un forjado con diafragma por su pie: kN y su momento respecto al origen, kN·m. */
  pies: readonly { planta: string; F: Vec2; Mz: number }[];
}

export interface VientoCaras {
  variantes: VarianteViento[];
  /** Por qué hay esos casos (VC4); sin los forjados, que los pone `viento.ts`. */
  motivos: Omit<Parameters<typeof motivosCasos>[0], "forjados">;
  caras: CaraViento[];
  /** Las plantas sin diafragma rígido cuyo viento recogen las fachadas: no van en el viento de los forjados. */
  plantas: ReadonlySet<string>;
  /** Los forjados inclinados con su viento por zonas: en el de los forjados, de su cubierta sólo cuentan las paredes. */
  forjados: ReadonlySet<string>;
  /** La coronación más alta sobre la rasante, m. */
  coronacion: number;
  /** Las fachadas que pasan por delante de un forjado rígido (una entreplanta): su planta y la recta y la normal de la pared. */
  porDelante: readonly { planta: string; a: Vec2; b: Vec2; n: Vec2 }[];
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

/** El rectángulo que envuelve a un contorno, partido por unas rectas en celdas convexas. */
function celdasPorLineas(contorno: readonly Vec2[], lineas: readonly (readonly [Vec2, Vec2])[]): Vec2[][] {
  const [x, y] = [extension(contorno, [1, 0]), extension(contorno, [0, 1])];
  let r: Vec2[][] = [[[x[0] - 1, y[0] - 1], [x[1] + 1, y[0] - 1], [x[1] + 1, y[1] + 1], [x[0] - 1, y[1] + 1]]];
  for (const [p, q] of lineas) {
    const [kx, ky] = [-(q[1] - p[1]), q[0] - p[0]];
    const l = Math.hypot(kx, ky);
    if (!(l > 0)) continue;
    const c = (kx * p[0] + ky * p[1]) / l;
    r = r.flatMap((z) => [aEsteLado(z, [kx / l, ky / l, c]), aEsteLado(z, [-kx / l, -ky / l, -c])].filter((s) => s.length));
  }
  return r;
}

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

/**
 * Una zona en los ejes del viento de la cara: x, desde la arista de barlovento; y, de través. `hasta`, además, a este
 * lado de unas rectas: kx·x + ky·y ≤ c (las bandas junto a las limas).
 */
interface Rect {
  zona: string;
  x: readonly [number, number];
  y: readonly [number, number];
  hasta?: readonly (readonly [kx: number, ky: number, c: number])[];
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
const zonaEn = (rs: readonly Rect[], q: Vec2): Rect => rs.find((r) => q[0] >= r.x[0] && q[0] <= r.x[1] && q[1] >= r.y[0] && q[1] <= r.y[1] && (r.hasta ?? []).every(([a, b, c]) => a * q[0] + b * q[1] <= c)) ?? rs[rs.length - 1]!;
/** Las rectas que limitan una zona, como kx·x + ky·y ≤ c. */
const limites = (r: Rect): (readonly [number, number, number])[] => [
  ...(Number.isFinite(r.x[0]) ? [[-1, 0, -r.x[0]] as const] : []),
  ...(Number.isFinite(r.x[1]) ? [[1, 0, r.x[1]] as const] : []),
  ...(Number.isFinite(r.y[0]) ? [[0, -1, -r.y[0]] as const] : []),
  ...(Number.isFinite(r.y[1]) ? [[0, 1, r.y[1]] as const] : []),
  ...(r.hasta ?? []),
];
/** Esas rectas en planta, por dos puntos. */
const rectasZonas = (E: Ejes, rs: readonly Rect[]): [Vec2, Vec2][] =>
  rs.flatMap(limites).map(([a, b, c]) => {
    const n = a * a + b * b;
    const p: Vec2 = [(a * c) / n, (b * c) / n];
    return [deEjes(E, p), deEjes(E, [p[0] - b, p[1] + a])];
  });

/** Lo de un polígono convexo con kx·x + ky·y ≤ c. */
function aEsteLado(p: readonly Vec2[], [kx, ky, c]: readonly [number, number, number]): Vec2[] {
  const r: Vec2[] = [];
  const f = (q: Vec2) => c - kx * q[0] - ky * q[1];
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length]!;
    const [fa, fb] = [f(a), f(b)];
    if (fa >= 0) r.push(a);
    if ((fa > 0 && fb < 0) || (fa < 0 && fb > 0)) r.push([a[0] + ((b[0] - a[0]) * fa) / (fa - fb), a[1] + ((b[1] - a[1]) * fa) / (fa - fb)]);
  });
  return r.length >= 3 && area(r) > 1e-9 ? r : [];
}

/** Las zonas dibujadas en un contorno: cada una, sin lo que ya es de las de antes. */
function contornosZonas(contorno: readonly Vec2[], E: Ejes, rs: readonly Rect[]): Map<string, Vec2[][]> {
  const r = new Map<string, Vec2[][]>();
  for (const c of celdasZonas(contorno, E, rs)) r.set(c.zona, [...(r.get(c.zona) ?? []), ...c.contornos]);
  return r;
}

/** Lo mismo en celdas convexas, que pasan del contorno: lo de dentro, en `contornos`. */
function celdasZonas(contorno: readonly Vec2[], E: Ejes, rs: readonly Rect[]): { zona: string; celda: Vec2[]; contornos: Vec2[][] }[] {
  // Del rectángulo que lo envuelve se va quitando cada zona, que es convexa: lo que sobra, en trozos convexos
  const ps = contorno.map((q) => enEjes(E, q));
  const [x, y] = [extension(ps, [1, 0]), extension(ps, [0, 1])];
  let quedan: Vec2[][] = [[[x[0] - 1, y[0] - 1], [x[1] + 1, y[0] - 1], [x[1] + 1, y[1] + 1], [x[0] - 1, y[1] + 1]]];
  const r: { zona: string; celda: Vec2[]; contornos: Vec2[][] }[] = [];
  for (const z of rs) {
    const ls = limites(z);
    const siguen: Vec2[][] = [];
    for (const p of quedan) {
      const dentro = ls.reduce<Vec2[]>((q, l) => (q.length ? aEsteLado(q, l) : q), [...p]);
      if (!dentro.length) {
        siguen.push(p);
        continue;
      }
      const celda = dentro.map((q) => deEjes(E, q));
      const suyos = recortar(contorno, celda);
      if (suyos.length) r.push({ zona: z.zona, celda, contornos: suyos });
      let resto: Vec2[] = [...p];
      for (const l of ls) {
        const fuera = aEsteLado(resto, [-l[0], -l[1], -l[2]]);
        if (fuera.length) siguen.push(fuera);
        resto = aEsteLado(resto, l);
        if (!resto.length) break;
      }
    }
    quedan = siguen;
  }
  return r;
}

/** Las zonas de una cara para un sentido, con sus coeficientes por signo. */
interface ZonasFaldon {
  E: Ejes;
  rects: Rect[];
  /** Los dos coeficientes de una zona con el signo del caso. */
  de(zona: string, signo: Signo): Extremos;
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
  forma: FormaCubierta;
  puntos: Vec2[];
}
/** Menos que esto es una cubierta plana, grados. */
const PLANA = 5 - 1e-6;
const centroSegun = (a: Agua, d: Vec2) => ((e) => (e[0] + e[1]) / 2)(extension(a.faldones.flatMap((f) => [...f.faldon.contorno]), d));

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
      else {
        // Uno llano no baja hacia ningún lado: el de su primer lado
        const [p, q] = g.faldon.contorno;
        aguas.push({ faldones: [g], g: uni(g.pendiente > 0.1 ? [g.normal[0], g.normal[1]] : [q![0] - p![0], q![1] - p![1]]) });
      }
    }
    const puntos = suyos.flatMap((g) => [...g.faldon.contorno]);
    let forma: Cubierta["forma"] = "otra";
    if (suyos.every((g) => g.pendiente < PLANA)) forma = "plana";
    else if (aguas.length === 1) forma = "un-agua";
    else if (aguas.length === 2 && punto(aguas[0]!.g, aguas[1]!.g) < -COS_OPUESTA) {
      // La primera, más allá según su bajada: caen hacia fuera desde la cumbrera
      const d = centroSegun(aguas[0]!, aguas[0]!.g) - centroSegun(aguas[1]!, aguas[0]!.g);
      if (Math.abs(d) > 0.1) forma = d > 0 ? "dos-aguas" : "limahoya";
    } else if (
      aguas.length === 4 &&
      // Dos parejas opuestas y perpendiculares entre sí, cada una hacia fuera
      aguas.every((a) => {
        const cos = aguas.filter((b) => b !== a).map((b) => ({ b, c: punto(a.g, b.g) }));
        const frente = cos.filter((x) => x.c < -COS_OPUESTA);
        return frente.length === 1 && cos.every((x) => x === frente[0] || Math.abs(x.c) < Math.sin(Math.PI / 36)) && centroSegun(a, a.g) - centroSegun(frente[0]!.b, a.g) > 0.1;
      })
    )
      forma = "cuatro-aguas";
    r.push({ aguas, forma, puntos });
  }
  return r;
}

const TIPO_VIENTO = { frente: "de frente", bajo: "contra el alero bajo", alto: "contra el alero alto", largo: "a lo largo" } as const;

/** De una tabla, los dos coeficientes de una zona; si no tiene ese signo, los del único que da. */
const deTabla = (t: TablaCpe, alfa: number) => (zona: string, signo: Signo): Extremos => coeficiente(t, zona, alfa, signo) ?? coeficiente(t, zona, alfa, signo === "succion" ? "presion" : "succion")!;

/** Las zonas de un agua para un sentido (figuras D.4 a D.7). `h`, la coronación sobre la rasante. */
function zonasAgua(c: Cubierta, a: Agua, w: { eje: 0 | 1; signo: 1 | -1 }, h: number): ZonasFaldon {
  const alfa = (c.forma === "limahoya" ? -1 : 1) * a.faldones[0]!.pendiente;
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
  if (c.forma === "plana")
    return { E, rects: [...borde().slice(0, 3), { zona: "H", x: [-Infinity, e / 2], y: TODO }, { zona: "I", x: TODO, y: TODO }], de: deTabla(D4_PLANA, 5), nombre: "D.4, bordes con aristas", lado: "barlovento" };
  if (c.forma === "cuatro-aguas") return zonasCuatroAguas(c, a, E, e, borde());
  if (c.forma === "un-agua") {
    if (frontal) {
      const bajo = punto(a.g, E.W) < 0;
      return { E, rects: borde(), de: deTabla(bajo ? D5_BAJO : D5_ALTO, alfa), nombre: `D.5 ${bajo ? "a" : "b"}), ${bajo ? TIPO_VIENTO.bajo : TIPO_VIENTO.alto}`, lado: bajo ? "barlovento" : "unico" };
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
      de: deTabla(D5_LATERAL, alfa),
      nombre: `D.5 c), ${TIPO_VIENTO.largo}`,
      lado: "unico",
    };
  }
  const otra = c.aguas.find((x) => x !== a)!;
  const suOtra = ejesDe(otra.faldones.flatMap((f) => [...f.faldon.contorno]), E.W);
  if (frontal) {
    const barlovento = suyo.x0 + suyo.d / 2 < suOtra.x0 + suOtra.d / 2;
    if (barlovento) return { E, rects: borde(), de: deTabla(D6_PERPENDICULAR, alfa), nombre: `D.6 a), ${TIPO_VIENTO.frente}, a barlovento`, lado: "barlovento" };
    const cumbrera = suyo.x0 - E.x0;
    return {
      E,
      rects: [
        { zona: "J", x: [-Infinity, cumbrera + t10], y: TODO },
        { zona: "I", x: TODO, y: TODO },
      ],
      de: deTabla(D6_PERPENDICULAR, alfa),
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
    de: deTabla(D6_PARALELA, alfa),
    nombre: `D.6 b), ${TIPO_VIENTO.largo}`,
    lado: "unico",
  };
}

/** La cota de un agua en los ejes del viento: kx·x + ky·y + c. */
function planoEn(E: Ejes, a: Agua): [number, number, number] {
  const p = a.faldones[0]!.plano;
  const O = deEjes(E, [0, 0]);
  return [p[0] * E.W[0] + p[1] * E.W[1], p[0] * E.C[0] + p[1] * E.C[1], p[0] * O[0] + p[1] * O[1] + p[2]];
}

/**
 * Las zonas de un faldón de una cubierta a cuatro aguas (figura D.7). Las bandas junto a las limas van por el cruce de
 * los dos planos. La J, a e/10 de la limatesa medido a lo largo o de través, lo que más dé (la figura acota una cosa y
 * dibuja otra). Con la cumbrera de frente, la M llega hasta el final, como en la figura.
 */
function zonasCuatroAguas(c: Cubierta, a: Agua, E: Ejes, e: number, borde: Rect[]): ZonasFaldon {
  const baja = (x: Agua) => punto(x.g, E.W);
  const [frente, detras] = [c.aguas.find((x) => baja(x) < -0.5)!, c.aguas.find((x) => baja(x) > 0.5)!];
  const de = deTabla(D7_CUATRO, frente.faldones[0]!.pendiente);
  if (a === frente) return { E, rects: borde, de, nombre: "D.7, a barlovento", lado: "barlovento" };
  const mio = planoEn(E, a);
  // Cuánto sube el plano del vecino sobre el suyo: cero en la lima
  const sobre = (v: Agua): [number, number, number] => ((p) => [p[0] - mio[0], p[1] - mio[1], p[2] - mio[2]] as [number, number, number])(planoEn(E, v));
  const banda = (zona: string, v: Agua, ancho: (kx: number, ky: number) => number): Rect => {
    const [kx, ky, k] = sobre(v);
    return { zona, x: TODO, y: TODO, hasta: [[kx, ky, ancho(Math.abs(kx), Math.abs(ky)) * (e / 10) - k]] };
  };
  // La cumbrera, si va de través: lo que mide el borde de barlovento del faldón de detrás
  const ps = detras.faldones.flatMap((f) => f.faldon.contorno.map((q) => enEjes(E, q)));
  const x0 = Math.min(...ps.map((q) => q[0]));
  const suyos = extension(ps.filter((q) => q[0] < x0 + 0.1), [0, 1]);
  const deFrente = suyos[1] - suyos[0] > 0.3;
  if (a === detras)
    return {
      E,
      rects: [...(deFrente ? [banda("K", frente, (kx) => kx)] : []), ...c.aguas.filter((x) => x !== frente && x !== detras).map((v) => banda("J", v, Math.max)), { zona: "I", x: TODO, y: TODO }],
      de,
      nombre: "D.7, a sotavento",
      lado: "unico",
    };
  return { E, rects: [banda("L", frente, (kx) => kx), { zona: "M", x: deFrente ? TODO : [-Infinity, e / 2], y: TODO }, { zona: "N", x: TODO, y: TODO }], de, nombre: "D.7, de lado", lado: "unico" };
}

/**
 * Las zonas de un porche para un sentido (figuras D.10 y D.11). `forma` 0, las zonas de la tabla en todo el tablero; las
 * demás, las descentradas que pide la norma para la estructura: a un agua, la resultante a d/4 del borde de barlovento,
 * que es el doble del cf en la mitad de barlovento; a dos aguas, el viento sólo en un faldón (1, el de barlovento; 2, el otro).
 */
function zonasPorche(c: Cubierta, a: Agua, w: { eje: 0 | 1; signo: 1 | -1 }, forma: 0 | 1 | 2, phi: number | undefined): ZonasFaldon {
  const pendiente = Math.max(...c.aguas.flatMap((x) => x.faldones.map((f) => f.pendiente)));
  const eje = c.aguas[0]!.g;
  const sopla: Vec2 = w.eje === 0 ? [w.signo, 0] : [0, w.signo];
  const frontal = ejeCercano(eje) === w.eje;
  const base: Vec2 = frontal ? eje : [-eje[1] || 0, eje[0]];
  const E = ejesDe(c.puntos, punto(base, sopla) >= 0 ? base : menos(base));
  const doble = (x: number): Extremos => [x, x];
  const cero = (): Extremos => [0, 0];
  // Las bandas de la figura van con la pendiente; en uno llano, con el viento
  const F = pendiente < PLANA || frontal ? E : ejesDe(c.puntos, eje);
  const lados = (t: string): Rect[] => [
    { zona: t, x: TODO, y: [-Infinity, F.b / 10] },
    { zona: t, x: TODO, y: [F.b * 0.9, Infinity] },
  ];
  const extremos: Rect[] = [
    { zona: "C", x: [-Infinity, F.d / 10], y: TODO },
    { zona: "C", x: [F.d * 0.9, Infinity], y: TODO },
  ];
  const resto: Rect = { zona: "A", x: TODO, y: TODO };
  if (c.forma === "un-agua" || c.forma === "plana") {
    if (forma)
      return {
        E,
        rects: [{ zona: "barlovento", x: [-Infinity, E.d / 2], y: TODO }, { zona: "sotavento", x: TODO, y: TODO }],
        de: (z, s) => (z === "barlovento" ? doble(2 * coeficienteMarquesina(CF_UN_AGUA, "cf", pendiente, s, phi)) : cero()),
        nombre: "D.10, la resultante a d/4",
        lado: "barlovento",
      };
    return { E: F, rects: [...lados("B"), ...extremos, resto], de: (z, s) => doble(coeficienteMarquesina(D10_UN_AGUA, z, pendiente, s, phi)), nombre: "D.10", lado: "barlovento" };
  }
  const alfa = c.forma === "limahoya" ? -pendiente : pendiente;
  const otra = c.aguas.find((x) => x !== a)!;
  // En el sentido de la cumbrera, el primero de los dos
  const primero = frontal ? centroSegun(a, E.W) < centroSegun(otra, E.W) : a === c.aguas[0];
  const cumbrera = (extension(a.faldones.flatMap((f) => [...f.faldon.contorno]), F.W)[punto(menos(F.W), a.g) > 0 === (c.forma === "dos-aguas") ? 1 : 0] ?? 0) - F.x0;
  const da = forma === 0 || (forma === 1) === primero;
  return {
    E: F,
    rects: da ? [...lados("B"), ...extremos, { zona: "D", x: [cumbrera - F.d / 10, cumbrera + F.d / 10], y: TODO }, resto] : [{ zona: "sin viento", x: TODO, y: TODO }],
    de: (z, s) => (da ? doble(coeficienteMarquesina(D11_DOS_AGUAS, z, alfa, s, phi)) : cero()),
    nombre: forma ? "D.11, el viento en un solo faldón" : "D.11",
    lado: "barlovento",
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
  const forjados = forjadosCubierta(m, v.rasante);
  if (!fs.length && !fa.length && !forjados.length) return null;
  const conZonas = new Set<string>();
  const errores: ProblemaCara[] = [];
  const avisos: ProblemaCara[] = [];
  const ejes = ejesPiezas(m);
  const plantas = new Set<string>();
  for (const f of fs) for (const s of Object.keys(f.cpe ?? {})) if (amano(f.cpe, s as Sentido) === null || !SENTIDOS.some((x) => x.id === s)) errores.push({ codigo: "viento/cpe", mensaje: `El faldón ${f.id}: su coeficiente de viento «${s}» tiene que ser un número, en +X, -X, +Y o -Y.`, ids: [f.id] });
  for (const f of fa) for (const s of Object.keys(f.cpe ?? {})) if (amano(f.cpe, s as Sentido) === null || !SENTIDOS.some((x) => x.id === s)) errores.push({ codigo: "viento/cpe", mensaje: `La fachada ${f.id}: su coeficiente de viento «${s}» tiene que ser un número, en +X, -X, +Y o -Y.`, ids: [f.id] });

  /** `superficies`, en un forjado: `k`, el coeficiente de cada celda, y `area`, lo que tiene del forjado en planta. */
  type Parte = { tramos: TramoFaldon[]; F: Vec3; id: string; superficies?: { base: Pick<CargaZona, "planta" | "losa" | "pano">; celdas: { celda: Vec2[]; k: number; area: number }[] } };
  /** Lo que distingue a los casos de un sentido: los signos, si entra el viento en el edificio y el reparto en los porches. */
  interface RepartoViento {
    barlovento: Signo;
    sotavento: Signo;
    interior: boolean;
    porche: 0 | 1 | 2;
  }
  interface Cara {
    datos: Omit<CaraViento, "casos" | "decisiones">;
    /** Lo que ha tomado; `dosSignos`, si la tabla da los dos en algún sentido: se sabe al hacer los casos. */
    decide(dosSignos: boolean): Decision[];
    enCaso(w: (typeof SENTIDOS)[number], v: RepartoViento): { cara: Omit<CaraEnCaso, "F">; parte: Parte; pie?: { planta: string; F: Vec2; Mz: number } } | null;
  }
  const caras: Cara[] = [];
  let coronacion = 0;
  let conInterior = false;
  const geometrias = new Map<string, GeometriaFachada>();
  const porDelante: { planta: string; a: Vec2; b: Vec2; n: Vec2 }[] = [];
  for (const f of fa) {
    const g = geometriaFachada(m, f, v.rasante);
    if (!g.ok) errores.push(g.problema);
    else {
      geometrias.set(f.id, g.valor);
      for (const planta of g.valor.porDelante) porDelante.push({ planta, a: f.puntos[0], b: f.puntos[1], n: g.valor.n });
      const [k, kd] = [m.plantas.findIndex((p) => p.id === f.planta), m.plantas.findIndex((p) => p.id === f.desde)];
      for (let i = k; i < kd; i++) if (!plantaRigida(m, m.plantas[i]!.id)) plantas.add(m.plantas[i]!.id);
    }
  }
  for (const f of fs) {
    const g = geometriaFaldon(m, f);
    if (!g.ok) errores.push(g.problema);
    if (f.obstruccion !== undefined && !(f.obstruccion >= 0 && f.obstruccion <= 1)) errores.push({ codigo: "viento/obstruccion", mensaje: `El faldón ${f.id}: la obstrucción bajo un porche va de 0 (nada) a 1 (todo cerrado).`, ids: [f.id] });
  }
  for (const g of geometrias.values()) {
    const h = g.fachada.huecos;
    if (h !== undefined && !(h >= 0 && h <= g.pared.area * 1.02)) errores.push({ codigo: "viento/huecos", mensaje: `La fachada ${g.fachada.id} mide ${coma(g.pared.area, 1)} m²: sus grandes huecos no pueden sumar ${coma(h, 1)}.`, ids: [g.fachada.id] });
  }
  if (errores.length) return { variantes: [], motivos: { signos: false, interior: [], porches: false }, caras: [], plantas, forjados: conZonas, coronacion, porDelante, errores, avisos };

  for (const planta of new Set([...fs, ...fa, ...forjados.map((x) => x.g.faldon)].map((x) => x.planta))) {
    const k = m.plantas.findIndex((p) => p.id === planta);
    const todos = faldonesDe(m, planta);
    const [gs, porches] = [todos.filter((g) => !g.faldon.abierta), todos.filter((g) => g.faldon.abierta)];
    // Sólo con porches, nada recoge el viento por delante: sus pilares, como mucho
    const inclinados = forjados.filter((x) => x.g.faldon.planta === planta);
    if (porches.length && !gs.length && !inclinados.length && !plantaRigida(m, planta)) plantas.add(planta);
    const suyas = [...geometrias.values()].filter((g) => g.fachada.planta === planta);
    const altos = [...(gs.length || suyas.length || inclinados.length ? [...gs, ...inclinados.map((x) => x.g)] : porches).flatMap((g) => g.faldon.contorno.map((q) => g.plano[0] * q[0] + g.plano[1] * q[1] + g.plano[2])), ...suyas.flatMap((g) => g.pared.faldon.contorno.map((q) => q[1]))];
    const recinto = recintoDe(m, k, suyas, [...gs, ...inclinados.map((x) => x.g)].flatMap((g) => [...g.faldon.contorno]));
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
        /** Si debajo está el edificio; si no, un alero. */
        dentro: (P: Vec2): boolean => (cierra ? recinto.anillos.some((r) => puntoEnPoligono(P, r)) : !ls.some(({ l }) => ((q: Vec2) => punto(q, l.n) > 1e-6 && punto(q, l.t) >= 0 && punto(q, l.t) <= l.L)([P[0] - l.a[0], P[1] - l.a[1]]))),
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

    // Una pared bajo un porche no cierra nada: el viento le da por las dos caras
    const libre = (g: GeometriaFachada) => ((M: Vec2) => porches.length > 0 && !gs.some((x) => puntoEnPoligono(M, x.faldon.contorno)))([(g.fachada.puntos[0][0] + g.fachada.puntos[1][0]) / 2 - 0.05 * g.n[0], (g.fachada.puntos[0][1] + g.fachada.puntos[1][1]) / 2 - 0.05 * g.n[1]]);
    for (const g of suyas)
      if (libre(g) && SENTIDOS.some((s) => amano(g.fachada.cpe, s.id) === null))
        errores.push({ codigo: "viento/pared-en-porche", mensaje: `La fachada ${g.fachada.id} es una pared bajo un porche: el viento le da por las dos caras, como a una pared libre (DB SE-AE, 3.3.5-1), y el programa no pone sus coeficientes. Si ese lado está abierto, quítela; si no, escríbalos en los cuatro sentidos: de frente, por lo menos 1,3 (0,8 de una cara y 0,5 de la otra).`, ids: [g.fachada.id] });

    // La presión que entra por los grandes huecos, en cada sentido: la misma en todas las caras del recinto
    const conHuecos = suyas.filter((g) => (g.fachada.huecos ?? 0) > 0 && !libre(g));
    const cpiDe = new Map<Sentido, number>();
    conInterior ||= conHuecos.length > 0;
    if (conHuecos.length)
      for (const w of SENTIDOS) {
        let esbeltez = 1;
        const huecos = conHuecos.map((g) => {
          const lado: Lado = { a: g.fachada.puntos[0], t: g.t, n: g.n, L: g.L };
          const z = zonasLado(lado, recinto, w, hPlanta);
          esbeltez = z.esbeltez;
          // En una fachada de lado no se sabe en qué zona está el hueco: la que más tira de las suyas
          const cs = z.zonas.filter((x) => x.s[1] > 1e-6 && x.s[0] < g.L - 1e-6).map((x) => coeficienteFachada(x.zona, z.esbeltez, 10));
          return { area: g.fachada.huecos!, cpe: amano(g.fachada.cpe, w.id) ?? cs.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a)) };
        });
        cpiDe.set(w.id, presionInterior(huecos, esbeltez));
      }
    {
      // Por lados: las fachadas que miran a lo mismo, juntas
      const lados: { n: Vec2; huecos: number; area: number; ids: string[] }[] = [];
      for (const g of suyas) {
        const l = lados.find((x) => punto(x.n, g.n) > 0.99);
        const h = g.fachada.huecos ?? 0;
        if (l) [l.huecos, l.area] = [l.huecos + h, l.area + g.pared.area];
        else lados.push({ n: g.n, huecos: h, area: g.pared.area, ids: [] });
        (l ?? lados[lados.length - 1]!).ids.push(g.fachada.id);
      }
      const abiertos = lados.filter((l) => l.huecos > 0.3 * l.area);
      if (abiertos.length >= 2)
        avisos.push({ codigo: "viento/muy-abierto", mensaje: `Los huecos de ${abiertos.flatMap((l) => l.ids).join(", ")} pasan del 30 % en ${abiertos.length} lados: con dos o más, el viento va como en un porche (DB SE-AE, 3.3.5-1). Marque sus faldones como porche y quite esas fachadas, o revise los huecos.`, ids: abiertos.flatMap((l) => l.ids) });
    }

    for (const c of cubiertas(gs)) {
      const ids = c.aguas.flatMap((a) => a.faldones.map((f) => f.faldon.id));
      const h = Math.max(...c.aguas.flatMap((a) => a.faldones.flatMap((f) => f.faldon.contorno.map((q) => f.plano[0] * q[0] + f.plano[1] * q[1] + f.plano[2])))) - v.rasante;
      const ce = coeficienteExposicion(h, v.aspereza);
      const faltan = c.aguas.flatMap((a) => a.faldones).filter((f) => SENTIDOS.some((s) => amano(f.faldon.cpe, s.id) === null));
      if (c.forma === "otra" && faltan.length) {
        errores.push({
          codigo: "viento/cubierta-forma",
          mensaje: `El programa pone el viento en las cubiertas planas, a un agua, a dos y a cuatro aguas (tablas D.4 a D.7 del DB SE-AE). La de ${ids.join(", ")} tiene ${c.aguas.length} aguas: escriba el coeficiente de viento de ${faltan.map((f) => f.faldon.id).join(", ")} en los cuatro sentidos.`,
          ids,
        });
        continue;
      }
      const llano = c.forma === "plana" ? undefined : c.aguas.flatMap((a) => a.faldones).find((f) => f.pendiente < PLANA && SENTIDOS.some((s) => amano(f.faldon.cpe, s.id) === null));
      if (llano) {
        errores.push({ codigo: "viento/faldon-casi-plano", mensaje: `El faldón ${llano.faldon.id} tiene ${coma(llano.pendiente)}° de pendiente. y otros de su cubierta, más de 5°: ninguna tabla de la norma vale para los dos. Escriba su coeficiente de viento en los cuatro sentidos.`, ids: [llano.faldon.id] });
        continue;
      }
      for (const a of c.aguas) for (const g of a.faldones) ponerFaldon(g, ids, h, ce, c.forma === "limahoya" ? -g.pendiente : g.pendiente, (w) => zonasAgua(c, a, w, h), alerosDe, (b, dosSignos) => decisionesCubierta({ ...b, forma: c.forma, pendiente: g.pendiente, girada: giro(c), alero: tieneAlero(g), dosSignos, huecos: conHuecos.map((x) => ({ id: x.fachada.id, area: x.fachada.huecos! })) }));
    }

    // Los forjados inclinados: si la forma no está en las tablas, cada agua por su cuenta
    for (const c0 of cubiertas(inclinados.map((x) => x.g))) {
      const todosC = c0.aguas.flatMap((a) => a.faldones.map((f) => f.faldon.id));
      for (const c of c0.forma === "otra" ? c0.aguas.map((a): Cubierta => ({ aguas: [a], forma: "un-agua", puntos: a.faldones.flatMap((f) => [...f.faldon.contorno]) })) : [c0]) {
        const h = Math.max(...c.aguas.flatMap((a) => a.faldones.flatMap((f) => f.faldon.contorno.map((q) => f.plano[0] * q[0] + f.plano[1] * q[1] + f.plano[2])))) - v.rasante;
        if (!(h > 0)) continue;
        const ce = coeficienteExposicion(h, v.aspereza);
        for (const a of c.aguas)
          for (const g of a.faldones) {
            const f = inclinados.find((x) => x.g === g)!;
            conZonas.add(g.faldon.id);
            ponerFaldon(g, todosC, h, ce, c.forma === "limahoya" ? -g.pendiente : g.pendiente, (w) => zonasAgua(c, a, w, h), alerosDe, (b, dosSignos) => decisionesCubierta({ ...b, forma: c.forma, pendiente: g.pendiente, girada: giro(c), alero: tieneAlero(g), dosSignos, huecos: conHuecos.map((x) => ({ id: x.fachada.id, area: x.fachada.huecos! })), forjado: { tipo: f.tipo, area: f.influencia, sola: c0.forma === "otra" } }), f);
          }
      }
    }

    for (const c of cubiertas(porches)) {
      const suyos = c.aguas.flatMap((a) => a.faldones);
      const ids = suyos.map((f) => f.faldon.id);
      const h = Math.max(...suyos.flatMap((f) => f.faldon.contorno.map((q) => f.plano[0] * q[0] + f.plano[1] * q[1] + f.plano[2]))) - v.rasante;
      const ce = coeficienteExposicion(h, v.aspereza);
      const pendiente = Math.max(...suyos.map((f) => f.pendiente));
      const limite = c.forma === "limahoya" ? 20 : 30;
      const faltan = suyos.filter((f) => SENTIDOS.some((s) => amano(f.faldon.cpe, s.id) === null));
      const fuera = c.forma === "otra" || c.forma === "cuatro-aguas" ? `tiene ${c.aguas.length} aguas` : pendiente > limite + 1e-6 ? `tiene ${coma(pendiente, 1)}° de pendiente` : null;
      if (fuera && faltan.length) {
        errores.push({ codigo: "viento/porche-forma", mensaje: `La norma da el viento de los porches a un agua (hasta 30°) y a dos aguas (hasta 30°, o 20° si caen hacia dentro; tablas D.10 y D.11 del DB SE-AE). El de ${ids.join(", ")} ${fuera}: escriba el coeficiente de viento de ${faltan.map((f) => f.faldon.id).join(", ")} en los cuatro sentidos.`, ids });
        continue;
      }
      const phi = suyos.some((f) => f.faldon.obstruccion === undefined) ? undefined : Math.max(...suyos.map((f) => f.faldon.obstruccion!));
      for (const a of c.aguas) for (const g of a.faldones) ponerFaldon(g, ids, h, ce, c.forma === "limahoya" ? -g.pendiente : g.pendiente, (w, r) => zonasPorche(c, a, w, r.porche, phi), null, (b) => decisionesPorche({ ...b, forma: c.forma, pendiente: g.pendiente, obstruccion: phi }));
    }

    /** Lo que se separa una cubierta de X e Y, grados. */
    function giro(c: Cubierta): number {
      const a = Math.abs((Math.atan2(c.aguas[0]!.g[1], c.aguas[0]!.g[0]) * 180) / Math.PI) % 90;
      return Math.min(a, 90 - a);
    }
    /** Si un faldón pasa de las paredes que tiene debajo: una esquina suya, 5 cm hacia dentro, está fuera. */
    function tieneAlero(g: GeometriaFaldon): boolean {
      const ps = g.faldon.contorno;
      const c: Vec2 = [ps.reduce((s, p) => s + p[0], 0) / ps.length, ps.reduce((s, p) => s + p[1], 0) / ps.length];
      const { dentro } = alerosDe.get("+X")!;
      return ps.some((p) => ((l) => l > 0.05 && !dentro([p[0] + (0.05 * (c[0] - p[0])) / l, p[1] + (0.05 * (c[1] - p[1])) / l]))(Math.hypot(c[0] - p[0], c[1] - p[1])));
    }

    /** Una cara de cubierta con sus zonas. `aleros`, lo que le da por debajo; un porche no lo lleva: ya va en sus coeficientes. */
    function ponerFaldon(g: GeometriaFaldon, conjunto: readonly string[], h: number, ce: number, alfa: number, zonas: (w: (typeof SENTIDOS)[number], r: RepartoViento) => ZonasFaldon, aleros: typeof alerosDe | null, decide: (b: { con: string[]; aMano: Sentido[]; h: number; qb: number; ce: number; qe: number }, dosSignos: boolean) => Decision[], forjado?: ForjadoCubierta): void {
      // El viento también da en las claraboyas, que lo pasan a su marco
      const ciego = { ...g, region: { contorno: g.faldon.contorno, huecos: [] } };
      const u = forjado ? { ok: true as const, tramos: [] as TramoFaldon[] } : repartirFaldon(ciego);
      if (!u.ok) {
        errores.push(u.problema);
        return;
      }
      const influencia = forjado ? { [g.faldon.id]: forjado.influencia } : areasInfluencia(ejes, u.tramos, g.crece, false);
      const qe = v.qb * ce;
      const F: Vec3 = [-g.normal[0] * qe * g.crece, -g.normal[1] * qe * g.crece, -g.normal[2] * qe * g.crece];
      const total = area(g.faldon.contorno) * g.crece;
      caras.push({
        datos: { id: g.faldon.id, tipo: "faldon", planta, h, ce, qe, area: total, pendiente: alfa, ...(aleros ? {} : { abierta: true as const }), ...(forjado ? { forjado: forjado.tipo } : {}), conjunto, influencia },
        decide: (dosSignos) => decide({ con: conjunto.filter((x) => x !== g.faldon.id), aMano: escritos(g.faldon.cpe), h, qb: v.qb, ce, qe }, dosSignos),
        enCaso(w, r1) {
          const mano = amano(g.faldon.cpe, w.id);
          if (mano !== null) return { cara: { zonas: [{ zona: "a mano", cpe10: mano, cpe1: mano, area: total, contornos: [g.faldon.contorno] }], aMano: true, tabla: "a mano" }, parte: { id: g.faldon.id, F, tramos: u.tramos.map((t) => ({ ...t, qa: t.qa * mano, qb: t.qb * mano })) } };
          const z = zonas(w, r1);
          const de = (zona: string): Extremos => z.de(zona, z.lado === "sotavento" ? r1.sotavento : r1.barlovento);
          const alero = aleros?.get(w.id);
          // La de dentro va con la presión de la planta, que puede ser más alta que esta cubierta
          const cpi = aleros && r1.interior ? ((cpiDe.get(w.id) ?? 0) * ceF) / ce : 0;
          // En un forjado hay un área para todo él: su coeficiente, y no los dos de la tabla
          const extremos = (zona: string): Extremos => (forjado ? ((c) => [c, c] as const)(cpeArea(de(zona), forjado.influencia)) : de(zona));
          const cara = {
            zonas: [...contornosZonas(g.faldon.contorno, z.E, z.rects)].map(([zona, contornos]) => ({ zona, cpe10: extremos(zona)[0], cpe1: extremos(zona)[1], area: contornos.reduce((s, p) => s + area(p), 0) * g.crece, contornos })),
            aMano: false,
            ...(cpi ? { cpi } : {}),
            tabla: z.nombre,
          };
          if (forjado) {
            // Las zonas y, aparte, lo de debajo: el alero o la presión de dentro
            const A = influencia[g.faldon.id]!;
            const medio = (p: readonly Vec2[]): Vec2 => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
            const debajo = (alero && (cpi || tieneAlero(g)) ? celdasPorLineas(g.faldon.contorno, unicas(alero.lineas)) : []).map((celda) => ((P) => ({ celda, k: -alero!.valor(P, A) - (cpi && alero!.dentro(P) ? cpi : 0) }))(medio(celda)));
            const celdas = [...celdasZonas(g.faldon.contorno, z.E, z.rects).map((c) => ({ celda: c.celda, k: cpeArea(de(c.zona), A) })), ...debajo]
              .filter((c) => c.k !== 0)
              .map((c) => ({ ...c, area: momentosInterseccion(g.region, c.celda).A }))
              .filter((c) => c.area > 1e-6);
            return { cara, parte: { id: g.faldon.id, F, tramos: [], superficies: { base: { planta, ...(forjado.tipo === "losa" ? { losa: g.faldon.id } : { pano: g.faldon.id }) }, celdas } } };
          }
          const lineas: [Vec2, Vec2][] = [...rectasZonas(z.E, z.rects), ...(alero?.lineas ?? [])];
          const campo: CampoFaldon = {
            lineas: unicas(lineas),
            valor: () => 1,
            porPieza: (P, pieza) => {
              const A = influencia[pieza] ?? 0;
              return cpeArea(de(zonaEn(z.rects, enEjes(z.E, P)).zona), A) - (alero ? alero.valor(P, A) : 0) - (cpi && alero!.dentro(P) ? cpi : 0);
            },
          };
          const r = repartirFaldon(ciego, campo);
          if (!r.ok) return null;
          return { cara, parte: { id: g.faldon.id, F, tramos: r.tramos } };
        },
      });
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
        datos: { id: g.fachada.id, tipo: "fachada", planta, h: hPlanta, ce: ceF, qe, area: g.pared.area, conjunto: [g.fachada.id], influencia },
        decide: () =>
          decisionesFachada({
            con: [],
            aMano: escritos(g.fachada.cpe),
            h: hPlanta,
            qb: v.qb,
            ce: ceF,
            qe,
            huecos: conHuecos.map((x) => ({ id: x.fachada.id, area: x.fachada.huecos! })),
            pie: u.tramos.some((t) => t.tipo === "pie") ? (g.pie.a === "diafragma" ? "directo" : "suelo") : null,
            porDelante: g.porDelante,
          }),
        enCaso(w, r1) {
          const mano = amano(g.fachada.cpe, w.id);
          const cpi = r1.interior && mano === null ? cpiDe.get(w.id) ?? 0 : 0;
          const z = zonasLado(lado, recinto, w, hPlanta);
          const cs = z.zonas.flatMap((x) => [...x.s]).filter((s) => s > 1e-6 && s < g.L - 1e-6);
          const campo: CampoFaldon = mano !== null ? { lineas: [], valor: () => mano } : { lineas: unicas(cs.map((s) => [[s, 0], [s, 1]] as [Vec2, Vec2])), valor: () => 1, porPieza: (P, pieza) => coeficienteFachada(zonaLado(z, P[0]), z.esbeltez, influencia[pieza] ?? 10) - cpi };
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
          return { cara: { zonas, aMano: mano !== null, ...(cpi ? { cpi } : {}), tabla: mano !== null ? "a mano" : `D.3, ${z.tipo === "lateral" ? "lateral" : `a ${z.tipo}`}` }, parte: { id: g.fachada.id, F, tramos: r.tramos }, ...(pie ? { pie } : {}) };
        },
      });
    }
  }
  const faltan = fachadasQueFaltan(m, v.rasante, plantas);
  errores.push(...faltan.errores);
  avisos.push(...faltan.avisos);
  if (errores.length) return { variantes: [], motivos: { signos: false, interior: [], porches: false }, caras: [], plantas, forjados: conZonas, coronacion, porDelante, errores, avisos };

  // Los casos: los signos de barlovento y de sotavento, con el viento dentro o no, y los porches, en todo el tablero y
  // descentrados; sin los que dan lo mismo
  const variantes: VarianteViento[] = [];
  const dosSignos = caras.map(() => false);
  let porSigno = false;
  const huecos = fa.filter((f) => (f.huecos ?? 0) > 0).map((f) => f.id);
  const casosCara: CaraEnCaso[][] = caras.map(() => []);
  const SIGNO: Record<Signo, string> = { succion: "succión", presion: "presión" };
  const conPorche = caras.some((c) => c.datos.abierta);
  const conCerrada = caras.some((c) => c.datos.tipo === "faldon" && !c.datos.abierta);
  for (const w of SENTIDOS) {
    const vistos = new Set<string>();
    const lista: (RepartoViento & { partes: NonNullable<ReturnType<Cara["enCaso"]>>[] })[] = [];
    const signos = [["succion", "succion"], ["presion", "succion"], ["presion", "presion"], ["succion", "presion"]] as const;
    const repartos: RepartoViento[] = [
      ...(conInterior ? [false, true] : [false]).flatMap((interior) => signos.map(([barlovento, sotavento]) => ({ barlovento, sotavento, interior, porche: 0 as const }))),
      ...(conPorche ? ([1, 2] as const).flatMap((porche) => (["succion", "presion"] as const).map((s) => ({ barlovento: s, sotavento: s, interior: false, porche }))) : []),
    ];
    for (const r1 of repartos) {
      const partes = caras.map((c) => c.enCaso(w, r1));
      const malo = partes.findIndex((p) => p === null);
      if (malo >= 0) {
        errores.push({ codigo: "viento/reparto", mensaje: `El viento de ${caras[malo]!.datos.id} no se puede repartir en sus piezas.`, ids: [caras[malo]!.datos.id] });
        return { variantes: [], motivos: { signos: false, interior: [], porches: false }, caras: [], plantas, forjados: conZonas, coronacion, porDelante, errores, avisos };
      }
      const buenas = partes as NonNullable<(typeof partes)[number]>[];
      const huella = JSON.stringify(buenas.map((p) => [p.cara.cpi ?? 0, p.cara.zonas.map((z) => [z.zona, z.cpe10, z.cpe1])]));
      if (vistos.has(huella)) continue;
      vistos.add(huella);
      lista.push({ ...r1, partes: buenas });
    }
    // Los signos se nombran si cambian lo cerrado; los de los porches, aparte
    const enteros = lista.filter((x) => !x.porche);
    const cerrado = (x: (typeof lista)[number]) => JSON.stringify(x.partes.map((p, j) => (caras[j]!.datos.abierta ? 0 : p.cara.zonas.map((z) => [z.cpe10, z.cpe1]))));
    const variaS = new Set(enteros.map((x) => x.sotavento)).size > 1;
    const variaB = enteros.some((x) => enteros.some((y) => x.barlovento !== y.barlovento && x.sotavento === y.sotavento && cerrado(x) !== cerrado(y))) || (!variaS && new Set(enteros.map(cerrado)).size > 1);
    const nombre = (x: RepartoViento) =>
      [
        variaB && `barlovento con ${SIGNO[x.barlovento]}`,
        variaS && `sotavento con ${SIGNO[x.sotavento]}`,
        x.interior && "con el viento dentro",
        conPorche && `${conCerrada ? "porches " : ""}hacia ${x.barlovento === "succion" ? "arriba" : "abajo"}`,
        x.porche && `descentrado${x.porche === 2 ? " al otro lado" : ""}`,
      ]
        .filter(Boolean)
        .join(", ");
    porSigno ||= variaB || variaS;
    caras.forEach((c, j) => {
      if (!c.datos.abierta && c.datos.tipo === "faldon") dosSignos[j] ||= new Set(enteros.filter((x) => !x.interior).map((x) => JSON.stringify(x.partes[j]!.cara.zonas.map((z) => [z.cpe10, z.cpe1])))).size > 1;
    });
    // El cpi de la planta: el de una fachada, sin escalar
    const dentroDe = (x: (typeof lista)[number]) => x.partes.find((p, j) => caras[j]!.datos.tipo === "fachada" && p.cara.cpi)?.cara.cpi ?? x.partes.find((p) => p.cara.cpi)?.cara.cpi;
    lista.forEach((x, i) => {
      const cpi = x.interior ? dentroDe(x) : undefined;
      const pies = new Map<string, { planta: string; F: Vec2; Mz: number }>();
      for (const p of x.partes)
        if (p.pie) {
          const a = pies.get(p.pie.planta);
          pies.set(p.pie.planta, a ? { planta: a.planta, F: [a.F[0] + p.pie.F[0], a.F[1] + p.pie.F[1]], Mz: a.Mz + p.pie.Mz } : p.pie);
        }
      x.partes.forEach((p, j) => {
        const R = p.parte.superficies ? p.parte.superficies.celdas.reduce((s, c) => s + c.k * c.area, 0) : p.parte.tramos.reduce((s, t) => s + ((t.qa + t.qb) / 2) * (t.hasta - t.desde), 0);
        casosCara[j]!.push({ ...p.cara, F: [p.parte.F[0] * R || 0, p.parte.F[1] * R || 0, p.parte.F[2] * R || 0] });
      });
      variantes.push({
        sentido: w.id,
        eje: w.eje,
        signo: w.signo,
        n: lista.length > 1 ? i + 1 : 0,
        nombre: lista.length > 1 ? nombre(x) : "",
        partes: partesCaso({
          sentido: w.id,
          ...(variaB ? { barlovento: x.barlovento } : {}),
          ...(variaS ? { sotavento: x.sotavento } : {}),
          ...(cpi ? { interior: { huecos, cpi } } : conInterior ? { cerrado: huecos } : {}),
          ...(conPorche ? { porche: { signo: x.barlovento, forma: x.porche } } : {}),
        }),
        cargas: (caso) =>
          x.partes.flatMap(({ parte: p }): CargaFisica[] =>
            p.superficies
              ? p.superficies.celdas.map(({ celda, k }, j): CargaZona => ({ tipo: "superficie", id: `${caso}@${p.id}:${j + 1}`, caso, ...p.superficies!.base, q: [p.F[0] * k || 0, p.F[1] * k || 0, p.F[2] * k || 0], medida: "proyeccion", zona: celda, sinSembrar: true }))
              : cargasDeReparto(`${caso}@${p.id}`, caso, p.tramos, p.F),
          ),
        pies: [...pies.values()],
      });
    });
  }
  return { variantes, motivos: { signos: porSigno, interior: conInterior ? huecos : [], porches: conPorche }, caras: caras.map((c, i) => ({ ...c.datos, decisiones: c.decide(dosSignos[i]!), casos: casosCara[i]! })), plantas, forjados: conZonas, coronacion, porDelante, errores, avisos };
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
  for (const planta of new Set((m.faldones ?? []).filter((f) => !f.abierta).map((f) => f.planta))) {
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
        mensaje: `La cubierta de ${planta} no tiene fachada ${huecos.join(", ")}: el viento de ${huecos.length === 1 ? "ese lado" : "esos lados"} no estaría en el cálculo. Créela en Modelo, con «Cubierta ligera»; si ese lado está abierto, con sus m² en «Grandes huecos». Un porche, abierto por dos lados o más, se marca en su faldón y no lleva fachadas.`,
        ids: [planta],
      });
  }
  return r;
}
