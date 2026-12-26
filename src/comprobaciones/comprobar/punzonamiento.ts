/**
 * Fase CO4 (`docs/fem3d/comprobaciones.md` §8.7): comprobar el punzonamiento de una losa junto a un
 * pilar, con el armado de la losa y, si la lleva, su armadura de punzonamiento.
 *
 * El juez es el módulo de punzonamiento de Concreta (`calcPunching`, copiado sin tocar en
 * `../concreta/`): CE Anejo 19 §6.4, con el perímetro crítico a 2·d, vRd,c, vRd,max en la cara del
 * pilar y vRd,cs con cercos verticales (≤ 1,5·vRd,c). El módulo conoce tres posiciones (interior,
 * borde y esquina, con el pilar enrasado) y un β; lo que le falta va aquí:
 *
 *  - **La cara que tracciona.** Si la losa cuelga del pilar (Fz < 0 sobre el pilar), la superior
 *    (modo «pilar», con el tramo de debajo como área cargada); si el pilar carga sobre la losa (un
 *    pilar apeado, una losa de cimentación), la inferior (modo «carga puntual», con el tramo de
 *    encima). Cada combinación va a la suya, y cada cara con combinaciones se comprueba. Con el
 *    sismo del programa, una combinación va a las dos caras si su amplitud pasa de la parte
 *    estática: V = ±Fz + aFz (F09).
 *  - **La posición, de la geometría.** Una cara del área está libre si el borde del forjado queda a
 *    menos de c∥/2 + π·d de ella (c∥, la dimensión paralela al borde): entonces el perímetro que
 *    muere en el borde es más corto que el cerrado (CE A19 §6.4.2(4)). Ninguna libre, interior; una,
 *    borde; dos contiguas, esquina. Dos opuestas o tres y un pilar circular que no es interior no los
 *    conoce el módulo: pendiente. Con un borde que no es paralelo a la cara, la menor de sus
 *    distancias (el perímetro más corto).
 *  - **El pilar retranqueado** una distancia a del borde se le da como enrasado con el área cargada
 *    prolongada hasta el borde (c⊥ + a): es el perímetro de la figura A19.6.15 (y si la cara queda
 *    fuera de la losa, a < 0, sólo cuenta lo que hay dentro).
 *  - **Los huecos** a menos de 6·d del área quitan del perímetro lo que queda entre sus tangentes
 *    desde el centro del área (§6.4.2(3)); y lo que el perímetro tenga fuera del forjado (una esquina
 *    entrante del contorno, un borde oblicuo) tampoco cuenta, como si fuera un hueco; si es más de
 *    la mitad, pendiente. Como el módulo calcula su u1, la reducción entra por β (β·u1/u1,ef): vEd
 *    en u1 sale exacta, y en la cara del pilar (u0), del lado seguro.
 *  - **β, de la fórmula general** (§6.4.3) con los momentos que la losa y las vigas planas pasan al pilar en cada
 *    combinación, respecto al centro del área: interior, 1 + k·e·u1/W1 en cada dirección (sumadas);
 *    circular, 1 + 0,6·π·e/(D + 4d); borde, u1/u1* + k·e∥·u1/W1; esquina, u1/u1*. La excentricidad
 *    perpendicular a un borde hacia fuera (no la cubre u1/u1*) se suma como en un pilar interior. Con
 *    el sismo del programa, cada componente con su peor signo (VS-o). Manda el mayor β·VEd.
 *  - **La armadura de flexión:** la de la cara que tracciona, en las dos direcciones, media en el
 *    ancho del pilar más 3·d a cada lado (§6.4.4(1)): la base (o la parrilla de los ábacos de un
 *    reticular) y, de cada refuerzo que pasa por el pilar, la parte de esa banda que cubre (CO4-f).
 *    Como una malla igual de cuantía √(ρx·ρy) con el mayor de sus diámetros; d, la media de los dos
 *    cantos útiles (la Y, por dentro de la X, CO3-e).
 *  - **En un reticular,** el perímetro crítico tiene que caber en el ábaco (fila propia, `abaco-u1`)
 *    y, si hace falta armadura de punzonamiento, también el perímetro uout a partir del que ya no
 *    hace falta (`abaco-uout`). Los nervios a la salida del ábaco los comprueba CO3.
 *  - **La disposición de los cercos** (§9.4.3, que el módulo deja «a mano»): perímetros desde 0,5·d
 *    de la cara cada sr hasta 1,5·d dentro de uout, con las ramas repartidas a lo largo de cada uno;
 *    la separación tangencial (≤ 1,5·d dentro del perímetro crítico, ≤ 2·d fuera) y la sección
 *    mínima de una rama (9.11) son filas propias (`disposicionCercos`; F24 y A5-30).
 *  - **En una losa de cimentación** no se descuenta la reacción del terreno dentro del perímetro (del
 *    lado seguro).
 *
 *  - **Un pilar de acero** (fase PA): el área cargada es su placa, con dos filas propias (su espesor y
 *    su presión, `../placas.ts`). Sin placa, pendiente. Con una cruceta de UPN, el modo del módulo que
 *    comprueba la placa sola: si no basta, pendiente, con el perímetro que hace falta (su reparto no lo
 *    comprueba nadie).
 *
 *  - **La punta de un muro** (CO4-9): su área, su perímetro, su β y su demanda, en `puntaMuro.ts`.
 *
 * Los cercos y la armadura de las vigas planas que cruzan el perímetro no se cuentan (del lado seguro).
 *
 * Lo que no se comprueba no sale nunca como «cumple»: va a `pendientes`.
 */
import { punchingDefaults, type PunchingInputs, type PunchingPosition } from "../concreta/data/defaults.ts";
import { getBarArea } from "../concreta/data/rebar.ts";
import { calcPunching, sidesForPosition, type PunchingResult } from "../concreta/lib/calculations/punching.ts";
import { distanciaDePerimetro, filasDeCercos, perimetroADistancia, type AreaCargada as AreaModulo } from "../concreta/lib/calculations/punchingGeometria.ts";
import { toStatus, type CheckRow, type CheckStatus } from "../concreta/lib/calculations/types.ts";
import type { Vec2 } from "../../compilador/fisico.ts";
import { distanciaABorde, puntoEnPoligono } from "../../compilador/poligonos.ts";
import { areaBarrasForjado, DATOS_ARMADO, type ArmadoForjado, type ArmaduraForjado, type ArmaduraPunzonamiento, type DatosArmado, type PlacaPunzonamiento } from "../armado.ts";
import { areaConPlaca, type AreaCargada, type DemandaPunzonamiento } from "../demandas/punzonamiento.ts";
import { areaYDemandasPunta, geometriaPunta } from "./puntaMuro.ts";
import { espesorNecesario, placaApoyada, placaNoVale, presionPlaca, vueloPlaca } from "../placas.ts";

/** Por debajo de esto (kN), el forjado no carga al pilar: no hay punzonamiento que comprobar. */
export const V_MINIMO = 1;
/** Un hueco a más de estos cantos útiles del área cargada no cuenta (CE A19 §6.4.2(3)). */
export const CANTOS_HUECO = 6;
/** Parte del perímetro crítico que puede quedar fuera del forjado (no cuenta) sin dejar la comprobación pendiente. */
export const FUERA_ADMISIBLE = 0.5;
/** Parte del perímetro que tiene que quedar tras quitar los huecos. */
const EFICAZ_MINIMO = 0.25;

export type CaraPunzonamiento = "superior" | "inferior";

/** Lo que hay que cambiar si una fila falla: la armadura de punzonamiento, la sección (canto, pilar, ábaco), la armadura de flexión de la losa o la placa de un pilar de acero. */
export type GrupoPunzonamiento = "cercos" | "seccion" | "losa" | "placa";

export interface FilaPunzonamiento {
  /** `<cara>/<fila del módulo>` o `<cara>/abaco-…`. */
  id: string;
  cara: CaraPunzonamiento;
  descripcion: string;
  articulo: string;
  /** El del módulo; infinito si falla sin cociente. */
  aprovechamiento: number;
  estado: CheckStatus;
  /** La combinación de la demanda (las reglas de armado no tienen). */
  comb?: string;
  grupo: GrupoPunzonamiento;
  /** vEd ≤ vRd,c con armadura de punzonamiento: no decide (mandan vRd,cs y vRd,max). */
  informativa?: true;
  /** La fila del módulo, entera (las propias no la llevan). */
  fila?: CheckRow;
}

/** La comprobación de una cara: la geometría que se le da al módulo, la demanda que manda y lo que sale. */
export interface CasoPunzonamiento {
  cara: CaraPunzonamiento;
  tramo: "inferior" | "superior";
  posicion: PunchingPosition;
  circular: boolean;
  /** El área cargada que se le da al módulo (prolongada hasta el borde, si está retranqueada), mm. */
  cx: number;
  cy: number;
  /** Canto útil, mm. */
  d: number;
  /** Perímetro crítico del módulo y el eficaz (sin lo que quitan los huecos), mm. */
  u1: number;
  u1Eficaz: number;
  /** El β de la fórmula general (sin la reducción de los huecos) y el que se le da al módulo. */
  beta: number;
  betaModulo: number;
  /** La demanda que manda (la de mayor β·VEd): VEd, kN; y, como información, lo que de él le pasan las vigas planas. */
  VEd: number;
  vigasPlanas: number;
  comb: string;
  /** Cuantía de la cara que tracciona en cada dirección de armado, mm²/m. */
  as: [number, number];
  /** Lo del módulo. */
  resultado: PunchingResult;
  /** Con armadura de punzonamiento: los perímetros de cercos que pide uout y hasta dónde llegan desde la cara, mm. */
  perimetros?: number;
  alcance?: number;
  entrada: PunchingInputs;
  /** El área es la placa de un pilar de acero: su presión, MPa. */
  presionPlaca?: number;
}

export interface ComprobacionPunzonamiento {
  pilar: string;
  planta: string;
  losa: string;
  filas: FilaPunzonamiento[];
  casos: CasoPunzonamiento[];
  /** El mayor de las filas de agotamiento (0 sin ninguna; infinito si alguna falla sin cociente). */
  aprovechamiento: number;
  /** vEd/vRd,c, el mayor de sus caras: por encima de 1 hace falta armadura de punzonamiento. */
  sinArmadura: number;
  pendientes: { motivo: string }[];
  /** Ninguna fila falla y nada queda pendiente. */
  cumple: boolean;
  /** Un pilar de acero sin placa: es lo que falta para comprobarlo. */
  faltaPlaca?: true;
  /** Llamadas al módulo. */
  llamadas: number;
}

/** El armado de la losa con los datos de la obra: lo que se le da a la comprobación. */
export interface ArmadoPunzonamiento {
  /** El armado en barras de la losa. */
  losa: ArmadoForjado;
  /** La armadura de punzonamiento junto al pilar, si la lleva. */
  cercos?: ArmaduraPunzonamiento;
  /** La placa del pilar, si es de acero. */
  placa?: PlacaPunzonamiento;
  recubrimiento: number;
  fyk: number;
}

export function armadoPunzonamiento(losa: ArmadoForjado, cercos: ArmaduraPunzonamiento | undefined, d?: DatosArmado, placa?: PlacaPunzonamiento): ArmadoPunzonamiento {
  return { losa, ...(cercos ? { cercos } : {}), ...(placa ? { placa } : {}), recubrimiento: d?.recubrimiento ?? DATOS_ARMADO.recubrimiento, fyk: d?.fyk ?? DATOS_ARMADO.fyk };
}

const punto = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1];

/** k de la tabla A19.6.1 (c1/c2: 0,5 → 0,45; 1 → 0,6; 2 → 0,7; 3 → 0,8), interpolada. */
export function kExcentricidad(r: number): number {
  const t: [number, number][] = [[0.5, 0.45], [1, 0.6], [2, 0.7], [3, 0.8]];
  if (!(r > t[0]![0])) return t[0]![1];
  for (let i = 1; i < t.length; i++) if (r <= t[i]![0]) return t[i - 1]![1] + ((t[i]![1] - t[i - 1]![1]) * (r - t[i - 1]![0])) / (t[i]![0] - t[i - 1]![0]);
  return t[t.length - 1]![1];
}

/** W1 del perímetro crítico de un pilar interior rectangular (6.41): c1, la dimensión paralela a la excentricidad. mm². */
export const w1Interior = (c1: number, c2: number, d: number): number => (c1 * c1) / 2 + c1 * c2 + 4 * c2 * d + 16 * d * d + 2 * Math.PI * d * c1;
/** W1 de un pilar de borde con la excentricidad paralela al borde (6.45): c1, la dimensión perpendicular al borde. mm². */
export const w1Borde = (c1: number, c2: number, d: number): number => (c2 * c2) / 4 + c1 * c2 + 4 * c1 * d + 8 * d * d + Math.PI * d * c2;

/** La geometría de una cara: lo que se le da al módulo y lo que hace falta para β. */
export interface Geometria {
  posicion: PunchingPosition;
  circular: boolean;
  cx: number;
  cy: number;
  u1: number;
  u1Eficaz: number;
  /** Las normales hacia fuera de las caras libres, con su dimensión perpendicular (prolongada) y la paralela, mm. */
  libres: { n: Vec2; t: Vec2; c1: number; c2: number }[];
  /** Qué caras del área están libres, en su orden [+ez, −ez, +ey, −ey]. */
  libre: boolean[];
  /** Dimensiones del área según ez y ey, mm (interior). */
  h: number;
  b: number;
}

/** Los sectores (desde el centro del área) que tapan los huecos a menos de `alcance`: [desde, hasta] en radianes, hasta ≥ desde. */
export function sectoresHuecos(a: AreaCargada, h: number, b: number, circular: boolean, huecos: readonly (readonly Vec2[])[], alcance: number): [number, number][] | { motivo: string } {
  const local = (p: Vec2): Vec2 => [punto([p[0] - a.c[0], p[1] - a.c[1]], a.ez), punto([p[0] - a.c[0], p[1] - a.c[1]], a.ey)];
  const aRect = (p: Vec2) => Math.hypot(Math.max(0, Math.abs(p[0]) - h / 2), Math.max(0, Math.abs(p[1]) - b / 2));
  const aSegmento = (p: Vec2, s0: Vec2, s1: Vec2) => {
    const [ex, ey] = [s1[0] - s0[0], s1[1] - s0[1]];
    const L2 = ex * ex + ey * ey;
    const t = L2 > 0 ? Math.min(1, Math.max(0, ((p[0] - s0[0]) * ex + (p[1] - s0[1]) * ey) / L2)) : 0;
    return Math.hypot(p[0] - s0[0] - t * ex, p[1] - s0[1] - t * ey);
  };
  const esquinas: Vec2[] = [[h / 2, b / 2], [-h / 2, b / 2], [-h / 2, -b / 2], [h / 2, -b / 2]];
  const r: [number, number][] = [];
  for (const hueco of huecos) {
    // Con el centro justo en el borde del hueco, desde 2 mm más afuera: puntoEnPoligono da dentro o fuera según
    // el lado, y el ángulo que tapa (media vuelta) no se puede medir desde el propio borde
    let c = a.c;
    if (distanciaABorde(c, hueco) <= 1e-3) {
      const g = hueco.reduce((s, q) => [s[0] + q[0] / hueco.length, s[1] + q[1] / hueco.length] as Vec2, [0, 0] as Vec2);
      const L = Math.hypot(c[0] - g[0], c[1] - g[1]);
      if (L > 0) c = [c[0] + (0.002 * (c[0] - g[0])) / L, c[1] + (0.002 * (c[1] - g[1])) / L];
    }
    if (puntoEnPoligono(c, hueco)) return { motivo: "el centro del pilar cae en un hueco de la losa" };
    const ps = hueco.map((p) => local([p[0] + a.c[0] - c[0], p[1] + a.c[1] - c[1]]));
    let dist = Infinity;
    for (let i = 0; i < ps.length; i++) {
      const [p0, p1] = [ps[i]!, ps[(i + 1) % ps.length]!];
      // Un pilar circular, desde su borde: la distancia del centro al tramo menos el radio (F13; antes,
      // la de su cuadrado circunscrito, que cambiaba al girar el hueco)
      if (circular) {
        dist = Math.min(dist, Math.max(0, aSegmento([0, 0], p0, p1) - h / 2));
        continue;
      }
      // (el tramo, por puntos cada pocos centímetros: basta para saber si está a menos de 6·d)
      const n = Math.max(1, Math.ceil(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / 0.05));
      for (let k = 0; k <= n; k++) dist = Math.min(dist, aRect([p0[0] + ((p1[0] - p0[0]) * k) / n, p0[1] + ((p1[1] - p0[1]) * k) / n]));
      for (const e of esquinas) dist = Math.min(dist, aSegmento(e, p0, p1));
    }
    if (dist > alcance) continue;
    // El ángulo que abarca visto desde el centro: se acumula a lo largo del contorno (no contiene al centro)
    let ang = Math.atan2(ps[0]![1], ps[0]![0]);
    let [mn, mx] = [ang, ang];
    for (let i = 1; i <= ps.length; i++) {
      const [p0, p1] = [ps[i - 1]!, ps[i % ps.length]!];
      ang += Math.atan2(p0[0] * p1[1] - p0[1] * p1[0], p0[0] * p1[0] + p0[1] * p1[1]);
      mn = Math.min(mn, ang);
      mx = Math.max(mx, ang);
    }
    r.push([mn, mx]);
  }
  return r;
}

/**
 * La posición y el perímetro de un área cargada con el canto útil d (m): lo que se le da al módulo, o
 * por qué no se puede.
 */
export function geometria(D: Pick<DemandaPunzonamiento, "contornos" | "huecos">, a: AreaCargada, d: number): Geometria | { motivo: string } {
  if (!a.forma) return { motivo: `la sección ${a.seccion} del pilar no es rectangular ni circular` };
  if (!a.dentro) return { motivo: "el centro del pilar cae fuera de la losa" };
  const circular = a.forma.tipo === "circulo";
  const [h, b] = a.forma.tipo === "circulo" ? [a.forma.D, a.forma.D] : [a.forma.h, a.forma.b];
  // Las caras libres: el perímetro que muere en el borde es más corto que el cerrado
  const paralela = [b, b, h, h];
  const libre = a.caras.map((c, i) => c.distancia < paralela[i]! / 2 + Math.PI * d);
  const n = libre.filter(Boolean).length;
  if (n > 0 && circular) return { motivo: "un pilar circular junto a un borde: el módulo sólo conoce el circular interior" };
  if (n > 2 || (libre[0] && libre[1]) || (libre[2] && libre[3])) return { motivo: "el pilar tiene borde libre en dos caras opuestas o en más de dos: una posición que el módulo no conoce" };
  // El área prolongada hasta los bordes, en los ejes del área (u según ez, v según ey), m
  const dist = a.caras.map((c, i) => (libre[i] ? c.distancia : 0));
  const [u0, u1, v0, v1] = [-h / 2 - dist[1]!, h / 2 + dist[0]!, -b / 2 - dist[3]!, b / 2 + dist[2]!];
  if (!(u1 - u0 > 1e-6 && v1 - v0 > 1e-6)) return { motivo: "el pilar queda fuera de la losa" };
  const menos = (v: Vec2): Vec2 => [-v[0], -v[1]];
  const normales: Vec2[] = [a.ez, menos(a.ez), a.ey, menos(a.ey)];
  const libres = normales.flatMap((nn, i) => (libre[i] ? [{ n: nn, t: i < 2 ? a.ey : a.ez, c1: 1000 * (i < 2 ? u1 - u0 : v1 - v0), c2: 1000 * (i < 2 ? v1 - v0 : u1 - u0) }] : []));
  const posicion: PunchingPosition = n === 0 ? "interior" : n === 1 ? "borde" : "esquina";
  // Lo del módulo: en borde, cx es la dimensión paralela al borde; en esquina, da igual
  const [cx, cy] = posicion === "borde" ? [libres[0]!.c2, libres[0]!.c1] : [1000 * (v1 - v0), 1000 * (u1 - u0)];
  const modulo: AreaModulo = { cx, cy: circular ? cx : cy, circular, position: posicion };
  const pu1 = perimetroADistancia(modulo, 2000 * d);
  // El perímetro, por puntos: lo que cae fuera del contorno y lo que tapan los huecos
  const sectores = sectoresHuecos(a, h, b, circular, D.huecos, CANTOS_HUECO * d);
  if ("motivo" in sectores) return sectores;
  const r = 2 * d;
  const muestras: { u: number; v: number; ds: number }[] = [];
  const N = 48;
  if (circular) {
    const R = h / 2 + r;
    for (let i = 0; i < 4 * N; i++) {
      const th = ((i + 0.5) * 2 * Math.PI) / (4 * N);
      muestras.push({ u: R * Math.cos(th), v: R * Math.sin(th), ds: (R * 2 * Math.PI) / (4 * N) });
    }
  } else {
    const lado = (p: Vec2, q: Vec2) => {
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      for (let i = 0; i < N; i++) muestras.push({ u: p[0] + ((q[0] - p[0]) * (i + 0.5)) / N, v: p[1] + ((q[1] - p[1]) * (i + 0.5)) / N, ds: L / N });
    };
    const arco = (c: Vec2, desde: number) => {
      for (let i = 0; i < N; i++) {
        const th = desde + ((i + 0.5) * Math.PI) / (2 * N);
        muestras.push({ u: c[0] + r * Math.cos(th), v: c[1] + r * Math.sin(th), ds: (r * Math.PI) / (2 * N) });
      }
    };
    lado([u1 + r, v0], [u1 + r, v1]);
    arco([u1, v1], 0);
    lado([u1, v1 + r], [u0, v1 + r]);
    arco([u0, v1], Math.PI / 2);
    lado([u0 - r, v1], [u0 - r, v0]);
    arco([u0, v0], Math.PI);
    lado([u0, v0 - r], [u1, v0 - r]);
    arco([u1, v0], (3 * Math.PI) / 2);
  }
  // Lo que queda más allá de un borde libre no es perímetro
  const tol = 1e-9;
  const dentroBordes = (m: { u: number; v: number }) => !(libre[0] && m.u > u1 + tol) && !(libre[1] && m.u < u0 - tol) && !(libre[2] && m.v > v1 + tol) && !(libre[3] && m.v < v0 - tol);
  let [total, fuera, tapado] = [0, 0, 0];
  for (const m of muestras) {
    if (!dentroBordes(m)) continue;
    total += m.ds;
    const p: Vec2 = [a.c[0] + m.u * a.ez[0] + m.v * a.ey[0], a.c[1] + m.u * a.ez[1] + m.v * a.ey[1]];
    if (!D.contornos.some((c) => puntoEnPoligono(p, c))) {
      fuera += m.ds;
      continue;
    }
    const th = Math.atan2(m.v, m.u);
    if (sectores.some(([s0, s1]) => th - s0 - 2 * Math.PI * Math.floor((th - s0) / (2 * Math.PI)) <= s1 - s0)) tapado += m.ds;
  }
  if (fuera > FUERA_ADMISIBLE * total) return { motivo: `el ${Math.round((100 * fuera) / total)} % del perímetro crítico cae fuera del forjado (un borde que no es paralelo a las caras del pilar): una posición que el módulo no conoce` };
  const eficaz = 1 - (fuera + tapado) / total;
  if (eficaz < EFICAZ_MINIMO) return { motivo: "los huecos junto al pilar tapan casi todo el perímetro crítico" };
  return { posicion, circular, cx, cy: circular ? cx : cy, u1: pu1, u1Eficaz: pu1 * eficaz, libres, libre, h: 1000 * h, b: 1000 * b };
}

/** β·VEd (kN) de una combinación con una geometría: la fórmula general del CE A19 §6.4.3, con cada componente del sismo en su peor signo. */
export function cortanteEficaz(g: Geometria, d: number, V: number, E: Vec2, aE: Vec2, ez: Vec2, ey: Vec2): number {
  const comp = (u: Vec2) => ({ st: punto(E, u), amp: Math.abs(u[0]) * aE[0] + Math.abs(u[1]) * aE[1] });
  const abs = (u: Vec2) => {
    const c = comp(u);
    return Math.abs(c.st) + c.amp;
  };
  const fuera = (u: Vec2) => {
    const c = comp(u);
    return Math.max(0, c.st + c.amp);
  };
  // E en kN·m y las longitudes en mm: k·E·1000·u1/W1, kN
  const termino = (k: number, e: number, W1: number) => (k * e * 1000 * g.u1) / W1;
  if (g.posicion === "interior") {
    if (g.circular) return V + (0.6 * Math.PI * Math.hypot(abs([1, 0]), abs([0, 1])) * 1000) / (g.h + 4 * d);
    return V + termino(kExcentricidad(g.h / g.b), abs(ez), w1Interior(g.h, g.b, d)) + termino(kExcentricidad(g.b / g.h), abs(ey), w1Interior(g.b, g.h, d));
  }
  if (g.posicion === "borde") {
    const l = g.libres[0]!;
    const u1s = l.c2 + 2 * Math.min(1.5 * d, 0.5 * l.c1) + 2 * Math.PI * d;
    return (V * g.u1) / u1s + termino(kExcentricidad(l.c1 / (2 * l.c2)), abs(l.t), w1Borde(l.c1, l.c2, d)) + termino(kExcentricidad(l.c1 / l.c2), fuera(l.n), w1Interior(l.c1, l.c2, d));
  }
  const u1s = Math.min(1.5 * d, 0.5 * g.cx) + Math.min(1.5 * d, 0.5 * g.cy) + Math.PI * d;
  return (V * g.u1) / u1s + g.libres.reduce((s, l) => s + termino(kExcentricidad(l.c1 / l.c2), fuera(l.n), w1Interior(l.c1, l.c2, d)), 0);
}

const ARMADURAS: Record<CaraPunzonamiento, [ArmaduraForjado, ArmaduraForjado]> = { superior: ["x-sup", "y-sup"], inferior: ["x-inf", "y-inf"] };

/** Media extensión de un área cargada según una dirección en planta, m. */
function semiextension(area: Pick<AreaCargada, "forma" | "ez" | "ey">, u: Vec2): number {
  const f = area.forma;
  if (!f) return 0;
  if (f.tipo === "circulo") return f.D / 2;
  return (Math.abs(punto(area.ez, u)) * f.h + Math.abs(punto(area.ey, u)) * f.b) / 2;
}

/**
 * La armadura de flexión de una cara junto a un área cargada: mm²/m en cada dirección, media en el
 * ancho del área más 3·d a cada lado, transversal a las barras (CE A19 §6.4.4(1)); el mayor diámetro
 * de la base y el canto útil medio (mm); o por qué no. Un refuerzo cuenta si pasa por el centro del
 * área a lo largo de sus barras, con la parte de la banda que cubre en transversal.
 */
export function flexion(D: Pick<DemandaPunzonamiento, "espesor" | "reticular" | "ejes">, a: ArmadoPunzonamiento, cara: CaraPunzonamiento, area: Pick<AreaCargada, "c" | "forma" | "ez" | "ey">): { as: [number, number]; diametro: number; d: number; bandas: [number, number] } | { motivo: string } {
  const parrilla = D.reticular ? a.losa.abacos : a.losa.base;
  if (!parrilla) return { motivo: "el armado del reticular no tiene la parrilla de los ábacos" };
  const [kx, ky] = ARMADURAS[cara];
  const diam = [parrilla[kx]?.diametro ?? 0, parrilla[ky]?.diametro ?? 0];
  // La Y va por dentro de la X (CO3-e): dx = h − r − Øx/2, dy = h − r − Øx − Øy/2
  const h = 1000 * D.espesor;
  const dUtil = h - a.recubrimiento - diam[0]! - diam[1]! / 4 + diam[0]! / 4;
  const c = area.c;
  const as: number[] = [];
  const bandas: number[] = [];
  ARMADURAS[cara].forEach((k, i) => {
    const b = parrilla[k];
    const { d, n } = D.ejes[(i + 1) as 1 | 2];
    const [s, t] = [punto(c, d), punto(c, n)];
    // La banda, transversal a las barras: el área más 3·d a cada lado, m
    const semi = semiextension(area, n) + (3 * Math.max(0, dUtil)) / 1000;
    const [t0, t1] = [t - semi, t + semi];
    let A = b ? areaBarrasForjado(b) : 0;
    for (const r of a.losa.refuerzos ?? []) {
      if (r.armadura !== k || (D.reticular ? r.en !== "abacos" : r.en !== undefined)) continue;
      if (!(s >= r.s[0] - 1e-6 && s <= r.s[1] + 1e-6)) continue;
      const cubre = Math.max(0, Math.min(t1, r.t[1]) - Math.max(t0, r.t[0]));
      A += (areaBarrasForjado(r.barras) * cubre) / (t1 - t0);
    }
    as.push(A);
    bandas.push(2 * semi);
  });
  if (!(as[0]! > 0 && as[1]! > 0 && Number.isFinite(as[0]! + as[1]!))) return { motivo: `la losa no tiene armadura ${cara} en las dos direcciones junto ${"punta" in D && D.punta ? "a la punta del muro" : "al pilar"}` };
  return { as: [as[0]!, as[1]!], diametro: Math.max(diam[0]!, diam[1]!), d: dUtil, bandas: [bandas[0]!, bandas[1]!] };
}

/**
 * La disposición de los cercos en sus perímetros (CE A19 §9.4.3; F24 y A5-30 de la quinta auditoría):
 * lo que el módulo deja «a mano». Cada perímetro, de la forma de u1 a su distancia r de la cara
 * (`filasDeCercos`), lleva las ramas de todas las caras con losa (n = caras × ramas por cara),
 * repartidas a lo largo de él: la separación tangencial es u(r)/n (en un perímetro que muere en el
 * borde, con media separación junto a él). Tiene que ser ≤ 1,5·d dentro del perímetro crítico (r ≤ 2·d)
 * y ≤ 2·d fuera (§9.4.3(1)). Y el área de una rama, ≥ 0,08·√fck/fywk · sr·st/1,5 (9.11, α = 90°), con la
 * mayor st de los perímetros.
 */
export function disposicionCercos(modulo: AreaModulo, d: number, cercos: ArmaduraPunzonamiento, filas: readonly number[], fck: number, fywk: number): Pick<FilaPunzonamiento, "id" | "descripcion" | "articulo" | "aprovechamiento" | "estado">[] {
  const n = sidesForPosition(modulo.position) * cercos.ramas;
  let peor: { r: number; st: number; lim: number; u: number } | null = null;
  let stMax = 0;
  for (const r of filas) {
    const st = perimetroADistancia(modulo, r) / n;
    const lim = r <= 2 * d + 1e-9 ? 1.5 * d : 2 * d;
    stMax = Math.max(stMax, st);
    if (!peor || st / lim > peor.u) peor = { r, st, lim, u: st / lim };
  }
  if (!peor) return [];
  const regla = (u: number): CheckStatus => (u <= 1 + 1e-9 ? "ok" : "fail");
  const dentro = peor.r <= 2 * d + 1e-9;
  const aRama = getBarArea(cercos.diametro);
  const minimo = (0.08 * Math.sqrt(fck) * cercos.separacion * stMax) / (fywk * 1.5);
  return [
    {
      id: "punz-st-max",
      descripcion: `Separación tangencial de las ramas (radiales, repartidas a lo largo de cada perímetro): ${n} por perímetro; en el de r = ${peor.r.toFixed(0)} mm de la cara, st = ${peor.st.toFixed(0)} mm ≤ ${dentro ? "1,5·d" : "2·d"} = ${peor.lim.toFixed(0)} mm (${dentro ? "dentro" : "fuera"} del perímetro crítico)`,
      articulo: "CE Anejo 19 §9.4.3(1)",
      aprovechamiento: peor.u,
      estado: regla(peor.u),
    },
    {
      id: "punz-asw-min",
      descripcion: `Sección mínima de una rama: Ø${cercos.diametro} = ${aRama.toFixed(1)} mm² ≥ 0,08·√fck/fywk · sr·st/1,5 = ${minimo.toFixed(1)} mm² (st = ${stMax.toFixed(0)} mm)`,
      articulo: "CE Anejo 19 §9.4.3(2) (9.11)",
      aprovechamiento: minimo / aRama,
      estado: regla(minimo / aRama),
    },
  ];
}

/** Con cruceta, la distancia de la placa a cada borde libre que pide el módulo (mm). */
function huecosBorde(a: AreaCargada, g: Geometria): Partial<PunchingInputs> {
  const ds = a.caras.flatMap((c, i) => (g.libre[i] ? [1000 * c.distancia] : []));
  return { ...(ds[0] !== undefined ? { edgeY: ds[0] } : {}), ...(ds[1] !== undefined ? { edgeX: ds[1] } : {}) };
}

const FILAS_AGOTAMIENTO = new Set(["punz-ved-max", "punz-ved-vrdc", "punz-ved-vrdcs", "placa-espesor", "placa-presion"]);
const GRUPOS: Record<string, GrupoPunzonamiento> = { "punz-rho-min": "losa", "punz-sr-max": "cercos", "punz-ved-max": "seccion", "punz-ved-vrdc": "cercos", "punz-ved-vrdcs": "cercos", "cru-class": "placa", "cru-edge-fit": "placa", "cru-edge-fit-2": "placa" };

/**
 * Las del módulo que aquí van aparte: la disposición de los cercos (`disposicionCercos`, con las ramas de
 * cada perímetro) y el reparto de la cruceta, que queda pendiente.
 */
const FILAS_PROPIAS = new Set(["punz-st-max", "punz-asw-min", "cru-reparto"]);
/** El módulo cuenta de la placa lo que reparte su espesor; aquí, entera, porque su fila «placa-espesor» lo exige. */
const PLACA_ENTERA = { plateT: 1000, colType: "HEB" as const, colSize: 100 };

/** Lo que ha contado en la comprobación de una cara, para justificarla (`../justificar/punzonamiento.ts`). */
export interface DetallePunzonamiento {
  cara: CaraPunzonamiento;
  area: AreaCargada;
  g: Geometria;
  /** En la punta de un muro: su β fijo y el perímetro de su cara, mm. */
  punta?: { beta: number; u0: number };
  flexion: { as: [number, number]; diametro: number; d: number; bandas: [number, number] };
  /** La combinación que manda y, de ella, los momentos respecto al centro del área, V·e: lo estático y la amplitud del sismo, kN·m. */
  combo: DemandaPunzonamiento["combos"][number];
  E: Vec2;
  aE: Vec2;
}

/** Comprueba el punzonamiento de un pilar en una losa con un armado dado. `ver`, para justificarla: lo que cuenta en cada cara. */
export function comprobarPunzonamiento(D: DemandaPunzonamiento, a: ArmadoPunzonamiento, ver?: (x: DetallePunzonamiento) => void): ComprobacionPunzonamiento {
  const filas: FilaPunzonamiento[] = [];
  const casos: CasoPunzonamiento[] = [];
  const pendientes: { motivo: string }[] = [];
  const pendiente = (motivo: string) => void (pendientes.some((p) => p.motivo === motivo) || pendientes.push({ motivo }));
  let llamadas = 0;
  let faltaPlaca = false;
  const fin = (): ComprobacionPunzonamiento => {
    const agot = filas.filter((f) => FILAS_AGOTAMIENTO.has(f.id.split("/")[1]!) && !f.informativa);
    const aprovechamiento = agot.reduce((m, f) => Math.max(m, Number.isFinite(f.aprovechamiento) || f.estado === "fail" ? f.aprovechamiento : 0), 0);
    const sinArmadura = casos.reduce((m, c) => Math.max(m, c.resultado.vEd / c.resultado.vRdc), 0);
    return { pilar: D.pilar, planta: D.planta, losa: D.losa, filas, casos, aprovechamiento, sinArmadura, pendientes, cumple: !pendientes.length && !filas.some((f) => f.estado === "fail"), ...(faltaPlaca ? { faltaPlaca: true as const } : {}), llamadas };
  };
  if (D.material.tipo !== "hormigon") {
    pendiente(`el material ${D.material.id} de la losa no es hormigón`);
    return fin();
  }
  for (const cara of ["superior", "inferior"] as const) {
    // Las combinaciones de esta cara: el forjado cuelga del pilar (superior) o el pilar carga sobre él (inferior)
    // Con el sismo del programa, una combinación carga las dos caras si su amplitud pasa de la parte
    // estática (V = ±Fz + aFz, F09): cuenta en cada cara por su extremo de ese lado.
    const signo = cara === "superior" ? -1 : 1;
    let suya = cara === "superior" ? (D.areas.inferior ?? D.areas.superior) : (D.areas.superior ?? D.areas.inferior);
    if (!suya) continue;
    let combos = D.combos;
    if (D.punta) {
      // En la punta de un muro, el largo que cuenta depende del canto útil (si no lo hay, abajo se dice por qué)
      const f = flexion(D, a, cara, suya);
      if (!("motivo" in f) && f.d > 0) ({ area: suya, combos } = areaYDemandasPunta(D, f.d / 1000));
    }
    const suyas = combos.filter((c) => signo * c.Fz + c.aFz >= V_MINIMO);
    if (!suyas.length) continue;
    // Fase PA: un pilar de acero carga por su placa
    const perfil = suya.perfil;
    const placa = perfil ? a.placa : undefined;
    if (perfil) {
      if (!placa && !perfil.asimetrico && perfil.grado) {
        faltaPlaca = true;
        pendiente(`el pilar es de acero (${suya.seccion}) y no tiene placa: sin ella no hay área cargada que comprobar`);
        continue;
      }
      const no = placaNoVale(perfil, placa ?? { a: Infinity, b: Infinity, t: 1 }, suya.seccion);
      if (no) {
        pendiente(no);
        continue;
      }
    }
    const area = placa ? areaConPlaca(D, suya, placa.a / 1000, placa.b / 1000) : suya;
    const cruceta = cara === "superior" ? placa?.cruceta : undefined;
    if (cruceta !== undefined && a.cercos) {
      pendiente("la placa lleva cruceta y la losa, cercos: no se comprueban juntos (quite uno de los dos)");
      continue;
    }
    const f = flexion(D, a, cara, area);
    if ("motivo" in f) {
      pendiente(f.motivo);
      continue;
    }
    if (!(f.d > 0)) {
      pendiente("el canto útil de la losa no es positivo con ese recubrimiento y esas barras");
      continue;
    }
    if (D.reticular && !area.abaco) {
      pendiente(D.punta ? "va en la zona aligerada del reticular: hay que macizarla con un ábaco (en Modelo, la herramienta Ábaco, «Rectángulo»)" : "el pilar no está en un ábaco del reticular");
      continue;
    }
    const gp = D.punta ? geometriaPunta(D, area, f.d / 1000) : null;
    const g = gp ?? geometria(D, area, f.d / 1000);
    if ("motivo" in g) {
      pendiente(g.motivo);
      continue;
    }
    // La combinación de mayor β·VEd; los momentos, respecto al centro del área
    const [dx, dy] = [D.punto[0] - area.c[0], D.punto[1] - area.c[1]];
    let mejor: { Vef: number; V: number; planas: number; comb: string } | null = null;
    let visto: Pick<DetallePunzonamiento, "combo" | "E" | "aE"> | null = null;
    const apoyada = placa ? placaApoyada(placa, area.caras.map((x) => x.distancia)) : null;
    let presion: { p: number; comb: string } | null = null;
    for (const c of suyas) {
      const V = signo * c.Fz + c.aFz;
      const [Mx, My] = [c.Mx + dy * c.Fz, c.My - dx * c.Fz];
      // E = V·e, con e = (−My/Fz, Mx/Fz)
      const E: Vec2 = [-My * signo, Mx * signo];
      const aE: Vec2 = [c.aMy + Math.abs(dx) * c.aFz, c.aMx + Math.abs(dy) * c.aFz];
      const Vef = gp && "beta" in gp ? gp.beta * V : cortanteEficaz(g, f.d, V, E, aE, area.ez, area.ey);
      if (!mejor || Vef > mejor.Vef) {
        mejor = { Vef, V, planas: signo * c.FzVigasPlanas, comb: c.nombre };
        if (ver) visto = { combo: c, E, aE };
      }
      if (apoyada) {
        const segun = (u: Vec2): Vec2 => [punto(E, u), Math.abs(u[0]) * aE[0] + Math.abs(u[1]) * aE[1]];
        const p = presionPlaca(apoyada, V, [segun(area.ez), segun(area.ey)], kExcentricidad);
        if (!presion || p > presion.p) presion = { p, comb: c.nombre };
      }
    }
    if (!mejor) continue;
    if (ver && visto) ver({ cara, area, g, ...(gp && "beta" in gp ? { punta: { beta: gp.beta, u0: gp.u0 } } : {}), flexion: f, ...(visto as Pick<DetallePunzonamiento, "combo" | "E" | "aE">) });
    const beta = mejor.Vef / mejor.V;
    const betaModulo = (beta * g.u1) / g.u1Eficaz;
    // La malla equivalente: cuantía √(ρx·ρy) con el mayor diámetro
    const asEq = Math.sqrt(f.as[0] * f.as[1]) / 1000;
    const sEq = getBarArea(f.diametro) / asEq;
    const otra = flexion(D, a, cara === "superior" ? "inferior" : "superior", area);
    const [dOtra, sOtra] = "motivo" in otra ? [f.diametro, sEq] : [otra.diametro, getBarArea(otra.diametro) / (Math.sqrt(otra.as[0] * otra.as[1]) / 1000)];
    const entrada: PunchingInputs = {
      ...punchingDefaults,
      mode: cara === "superior" ? "pilar" : "carga-puntual",
      cx: g.cx,
      cy: g.cy,
      isCircular: g.circular,
      d: f.d,
      h: 1000 * D.espesor,
      fck: D.material.fck,
      fyk: a.fyk,
      barDiamSup: cara === "superior" ? f.diametro : dOtra,
      sSup: cara === "superior" ? sEq : sOtra,
      barDiamInf: cara === "inferior" ? f.diametro : dOtra,
      sInf: cara === "inferior" ? sEq : sOtra,
      VEd: mejor.V,
      position: g.posicion,
      betaMode: "custom",
      betaManual: betaModulo,
      hasShearReinf: a.cercos !== undefined,
      ...(a.cercos ? { swDiam: a.cercos.diametro, swLegs: a.cercos.ramas, swLayout: "radial" as const, sr: a.cercos.separacion } : {}),
      fywk: a.fyk,
      ...(cruceta !== undefined && perfil?.grado ? { mode: "pilar-cruceta" as const, plateA: g.cx, plateB: g.cy, ...PLACA_ENTERA, upnSize: cruceta, steelGrade: perfil.grado, ...huecosBorde(area, g) } : {}),
    };
    const r = calcPunching(entrada);
    llamadas++;
    if (r.error) {
      pendiente(`el módulo de punzonamiento rechaza la entrada: ${r.error}`);
      continue;
    }
    // En la punta de un muro, la tensión en su cara va con el perímetro que tiene losa delante
    if (gp && "u0" in gp) {
      const v0 = (mejor.Vef * 1000) / (gp.u0 * f.d);
      const x = r.checks.find((y) => y.id === "punz-ved-max")!;
      Object.assign(x, { utilization: v0 / r.vRdmax, status: toStatus(v0 / r.vRdmax), description: "vEd,0 ≤ vRd,max (en u0, cara del muro)" });
      r.vEd0 = v0;
    }
    const caso: CasoPunzonamiento = { cara, tramo: area.tramo, posicion: g.posicion, circular: g.circular, cx: g.cx, cy: g.cy, d: f.d, u1: g.u1, u1Eficaz: g.u1Eficaz, beta, betaModulo, VEd: mejor.V, vigasPlanas: mejor.planas, comb: mejor.comb, as: f.as, resultado: r, entrada, ...(presion ? { presionPlaca: presion.p } : {}) };
    for (const x of r.checks) {
      if (x.neutral || x.status === "neutral" || FILAS_PROPIAS.has(x.id)) continue;
      filas.push({ id: `${cara}/${x.id}`, cara, descripcion: x.description, articulo: x.article ?? "", aprovechamiento: Number.isFinite(x.utilization) ? x.utilization : Infinity, estado: x.status, ...(FILAS_AGOTAMIENTO.has(x.id) ? { comb: mejor.comb } : {}), grupo: GRUPOS[x.id] ?? "seccion", ...(x.id === "punz-ved-vrdc" && r.vRdcs !== undefined ? { informativa: true as const } : {}), fila: x });
    }
    if (cruceta !== undefined && r.vEd > r.vRdc)
      pendiente(`la placa sola no basta (vEd/vRd,c = ${(r.vEd / r.vRdc).toFixed(2).replace(".", ",")}): la cruceta UPN ${cruceta} tiene que llevar el perímetro crítico de ${g.u1Eficaz.toFixed(0)} a unos ${(g.u1Eficaz * (r.vEd / r.vRdc)).toFixed(0)} mm, y ese reparto no lo comprueba el programa: hay que justificarlo aparte`);
    if (placa && perfil?.grado && presion) {
      const p = presion.p;
      const mpa = (x: number) => x.toFixed(2).replace(".", ",");
      const propia = (id: string, descripcion: string, articulo: string, u: number) => void filas.push({ id: `${cara}/${id}`, cara, descripcion, articulo, aprovechamiento: Number.isFinite(u) ? u : Infinity, estado: u <= 1 + 1e-9 ? "ok" : "fail", comb: presion!.comb, grupo: "placa" });
      const vuelo = vueloPlaca(perfil, placa);
      const t = espesorNecesario(vuelo, p, perfil.grado, placa.t);
      propia("placa-espesor", `Espesor de la placa: ${placa.t} mm ≥ c·√(3·p/fyd) = ${t.toFixed(1)} mm, con c = ${vuelo.toFixed(0)} mm del perfil al punto más lejano y p = ${mpa(p)} MPa`, "CE Anejo 26 §6.2.5", t / placa.t);
      const lim = (2 / 3) * (D.material.fck / 1.5);
      propia("placa-presion", `Presión de la placa en el hormigón: ${mpa(p)} MPa ≤ 2/3·fcd = ${mpa(lim)} MPa`, "CE Anejo 26 §6.2.5(7)", p / lim);
    }
    // Con armadura: los perímetros de cercos que pide uout
    const modulo: AreaModulo = { cx: g.cx, cy: g.cy, circular: g.circular, position: g.posicion };
    const aOut = distanciaDePerimetro(modulo, r.uout);
    if (a.cercos) {
      const fs = filasDeCercos(f.d, a.cercos.separacion, aOut);
      caso.perimetros = fs.length;
      caso.alcance = fs[fs.length - 1] ?? 0;
      for (const x of disposicionCercos(modulo, f.d, a.cercos, fs, D.material.fck, a.fyk)) filas.push({ ...x, id: `${cara}/${x.id}`, cara, grupo: "cercos" });
    }
    // En un reticular, el perímetro crítico (y uout, si hay o hace falta armadura) dentro del ábaco
    if (D.reticular && area.abaco) {
      const hasta = 1000 * Math.min(...area.abaco.filter((_, i) => !g.libre[i]));
      const propia = (id: string, descripcion: string, necesita: number, grupo: GrupoPunzonamiento) => {
        const u = necesita / hasta;
        filas.push({ id: `${cara}/${id}`, cara, descripcion: `${descripcion}: ${necesita.toFixed(0)} mm ≤ ${hasta.toFixed(0)} mm (de la cara ${D.punta ? "del muro" : placa ? "de la placa" : "del pilar"} al borde del ábaco)`, articulo: "CE Anejo 19 §6.4.2", aprovechamiento: hasta > 0 ? u : Infinity, estado: hasta > 0 && u <= 1 ? "ok" : "fail", grupo });
      };
      propia("abaco-u1", "El perímetro crítico (a 2·d) cabe en el ábaco", 2 * f.d, "seccion");
      if (a.cercos || r.vEd > r.vRdc) propia("abaco-uout", "El perímetro uout, a partir del que no hace falta armadura de punzonamiento, cabe en el ábaco", aOut, "seccion");
    }
    casos.push(caso);
  }
  return fin();
}
