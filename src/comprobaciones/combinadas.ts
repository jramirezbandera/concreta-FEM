/**
 * Fase ZC (`docs/fem3d/comprobaciones.md` §8.38): la zapata combinada de dos o más pilares alineados.
 *
 * No hay módulo de Concreta para ella (`isolatedFooting` es de un pilar): es código propio, con su
 * oráculo independiente en Python (`validacion/co/oraculo_combinada.py`). Como la aislada, está fuera
 * del modelo (CO-j): las bases de los pilares siguen empotradas y lo que llega a la zapata son sus
 * reacciones, cambiadas de signo. Decisiones ZC-a…ZC-e del usuario (2026-12-05):
 *
 *  - **Los ejes** (ZC-b): x a lo largo, del primer pilar de la lista al último; y a 90°. Los pilares de
 *    en medio, a menos de `ANGULO_ALINEADOS` de esa recta vistos desde el primero.
 *  - **La forma** (ZC-c): un rectángulo de largo L (según x) y ancho B, centrado a lo ancho en el eje
 *    y, a lo largo, en `centro` (desde el primer pilar) o, con un lindero, enrasado con la cara de fuera
 *    de su pilar extremo. Al proponerla sin centro, en la resultante de las cargas características
 *    permanentes y variables (todos los casos G y Q con factor 1, por `Consultas.combinar`).
 *  - **El terreno** (ZC-d), con el módulo de zapatas de Concreta, como en las aisladas: la resultante
 *    de todos los pilares en el centro de la cara inferior, en cada combinación GEO y GEO-SIS, como un
 *    pilar centrado en una zapata de L × B (presión sobre el área equivalente, vuelco, deslizamiento).
 *    Sólo se toman esas filas.
 *  - **El armado** (ZC-d), con la presión lineal del terreno bajo la zapata rígida, sin su peso (que no
 *    la flecta): a lo largo, una viga de ancho B cargada por los pilares (N y My en su eje) y por
 *    p(x) = R/L + 12·My·x/L³; a lo ancho, bajo cada pilar, una banda de ancho cx + h que vuela desde sus
 *    caras con q(y) = N/B + 12·(N·t − Mx)·y/B³. Todo es lineal en las cargas: cada esfuerzo se calcula
 *    caso a caso y se combina con `Consultas.sup` (con el sismo del programa, la parte estática ± la
 *    amplitud: VS-o, del lado seguro). Se comprueban la flexión a lo largo (inferior y superior, en
 *    todas las secciones fuera de los pilares), el cortante a un canto útil de las caras (entre pilares
 *    siempre; en los vuelos, si son flexibles), a lo ancho el tirante (EHE-08 58.4.1.1, vuelo ≤ 2h) o
 *    la flexión y el cortante (vuelo > 2h), el punzonamiento de cada pilar en los perímetros dentro de
 *    2d (CE A19 §6.4.4) y vRd,max en u0, los anclajes, las cuantías mínimas y las separaciones, con los
 *    criterios del módulo de zapatas.
 *  - **Que la presión sea lineal** exige dos cosas, y si no, la fila falla: que no despegue en ninguna
 *    combinación de ELU (`despegue-elu`) y que la zapata sea rígida frente al terreno
 *    (`rigidez-terreno`, ACI 336.2R: las luces entre pilares hasta 1,75/λ y los vuelos hasta 0,88/λ, con
 *    λ = (k·B/4EI)^¼; k, el balasto de la obra o, sin él, 120·σadm, la correlación de Bowles con un
 *    coeficiente de seguridad 3).
 *
 * Lo que no se comprueba va a `pendientes` y la zapata no cumple.
 */
import { conMarcas, motivoConFijas } from "./fijas.ts";
import { apuntar } from "./origenFila.ts";
import type { Consultas, Respuesta } from "../compilador/consultas.ts";
import type { Situacion } from "../combinaciones/generador.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import { isolatedFootingDefaults, type IsolatedFootingInputs } from "./concreta/data/defaults.ts";
import { getConcrete, getFyd } from "./concreta/data/materials.ts";
import { hormigon } from "../secciones/seccion3D.ts";
import { getBarArea } from "./concreta/data/rebar.ts";
import { calcIsolatedFooting } from "./concreta/lib/calculations/isolatedFooting.ts";
import { asMinRectangular } from "./concreta/lib/calculations/cuantiaMinima.ts";
import type { CheckRow } from "./concreta/lib/calculations/types.ts";
import type { BarrasZapata, ParrillaCombinada, ZapataCombinada } from "./armado.ts";
import { FILA_GIRO, limiteDe, MZ_MINIMO, valorDe, type DatosZapata, type FilaZapata, type GrupoZapata } from "./comprobar/zapatas.ts";
import { deslizamientoGiro, filaDeslizamiento, filasTerrenoSituacion } from "./terrenoSituacion.ts";
import { demandasZapata, reaccionBase } from "./demandas/zapatas.ts";
import { SITUACIONES_ELU } from "./demandas/pilares.ts";
import { SITUACIONES_GEO } from "./demandas/zapatas.ts";
import { CANTOS, deObra, LADOS, tablaBarrasZapata, tablaDe, VUELO_MINIMO } from "./armar/zapatas.ts";
import { alfaPatilla } from "./patilla.ts";

/** ZC-b: un pilar de en medio, a menos de esto (grados) de la recta del primero al último, vista desde el primero. */
export const ANGULO_ALINEADOS = 15;
/** ZC-d: el balasto sin el de la obra, kN/m³ por kPa de tensión admisible (Bowles: 40·FS con FS = 3). */
export const BALASTO_POR_TENSION = 120;
/** ACI 336.2R: zapata rígida si sus luces entre pilares no pasan de 1,75/λ y sus vuelos de 0,88/λ. */
export const LUZ_RIGIDA = 1.75;
export const VUELO_RIGIDO = 0.88;
/** m: un extremo que vuela menos que esto (el de un lindero) no ancla recto: patilla (Z3-6). */
const VUELO_ANCLAJE = 0.05;
/** Separación máxima de las barras, mm (como en el módulo de zapatas). */
const S_MAX = 300;
/** Secciones de la flexión a lo largo. */
const SECCIONES = 160;

// ─── Geometría ──────────────────────────────────────────────────────────────────────────────────

/** Lo que hace falta de cada pilar: su eje en la base, su giro y sus lados (los de `GeometriaZapata` o `DemandasZapata`). */
export interface PilarCombinada {
  pilar: string;
  punto: readonly number[];
  giro: number;
  cx: number;
  cy: number;
  circular: boolean;
}

/** Un pilar en los ejes de la zapata: s a lo largo desde el primero, t a lo ancho; ax, ay, sus lados según x e y. */
export interface PilarEnEje {
  pilar: string;
  s: number;
  t: number;
  ax: number;
  ay: number;
}

export interface EjeCombinada {
  origen: [number, number];
  /** El vector unitario a lo largo (del primer pilar al último) y su ángulo desde +X, grados. */
  u: [number, number];
  angulo: number;
  /** En el orden de la lista. */
  pilares: PilarEnEje[];
}

/** Los ejes de una combinada, o por qué sus pilares no valen (ZC-b). */
export function ejeCombinada(ps: readonly PilarCombinada[]): { valido: true; eje: EjeCombinada } | { valido: false; motivo: string } {
  if (ps.length < 2) return { valido: false, motivo: "una zapata combinada lleva al menos dos pilares" };
  const o = ps[0]!.punto;
  const f = ps[ps.length - 1]!.punto;
  const luz = Math.hypot(f[0]! - o[0]!, f[1]! - o[1]!);
  if (!(luz > 0.05)) return { valido: false, motivo: `${ps[0]!.pilar} y ${ps[ps.length - 1]!.pilar} están en el mismo sitio` };
  const u: [number, number] = [(f[0]! - o[0]!) / luz, (f[1]! - o[1]!) / luz];
  const angulo = (Math.atan2(u[1], u[0]) * 180) / Math.PI;
  const pilares: PilarEnEje[] = [];
  for (const p of ps) {
    const [dx, dy] = [p.punto[0]! - o[0]!, p.punto[1]! - o[1]!];
    const s = dx * u[0] + dy * u[1];
    const t = -dx * u[1] + dy * u[0];
    if (p !== ps[0] && p !== ps[ps.length - 1]) {
      if (!(s > 0 && s < luz)) return { valido: false, motivo: `${p.pilar} no está entre ${ps[0]!.pilar} y ${ps[ps.length - 1]!.pilar}` };
      // Z3-5: el desvío, desde los dos extremos (antes sólo desde el primero: el mismo dibujo en el
      // orden contrario se rechazaba, y un pilar junto al último podía quedar muy fuera del eje)
      const ang = (Math.atan2(Math.abs(t), Math.min(s, luz - s)) * 180) / Math.PI;
      if (!(ang <= ANGULO_ALINEADOS)) return { valido: false, motivo: `${p.pilar} no está alineado con ${ps[0]!.pilar} y ${ps[ps.length - 1]!.pilar} (se separa ${ang.toFixed(0)}°; como mucho ${ANGULO_ALINEADOS}°)` };
    }
    // Un pilar circular de diámetro D, como uno cuadrado de lado π·D/4 (el perímetro del círculo, como en la aislada)
    const [cx, cy] = p.circular ? [(Math.PI * p.cx) / 4, (Math.PI * p.cx) / 4] : [p.cx, p.cy];
    const d = ((p.giro - angulo) * Math.PI) / 180;
    const [c, sn] = [Math.abs(Math.cos(d)), Math.abs(Math.sin(d))];
    // A3-6: un pilar girado respecto a la zapata (a más de 1° de sus ejes) no entra por su caja
    // envolvente, que es mayor que él (más perímetro de punzonamiento y caras más lejos del eje: del
    // lado inseguro), sino como el cuadrado de su mismo perímetro, como el circular
    const girado = Math.min(c, sn) > Math.sin(Math.PI / 180);
    const medio = (cx + cy) / 2;
    pilares.push({ pilar: p.pilar, s, t, ax: girado ? medio : cx * c + cy * sn, ay: girado ? medio : cx * sn + cy * c });
  }
  return { valido: true, eje: { origen: [o[0]!, o[1]!], u, angulo, pilares } };
}

/** Las caras de fuera de los pilares extremos, a lo largo: [la menor, la mayor]. */
export function carasExtremas(e: EjeCombinada): [number, number] {
  return [Math.min(...e.pilares.map((p) => p.s - p.ax / 2)), Math.max(...e.pilares.map((p) => p.s + p.ax / 2))];
}

/** El centro de la zapata a lo largo (m desde el primer pilar): con lindero, del largo; si no, el suyo o, sin él, a mitad de las caras extremas. */
export function centroCombinada(e: EjeCombinada, z: Pick<ZapataCombinada, "centro" | "lindero">, L: number): number {
  const [a, b] = carasExtremas(e);
  if (z.lindero === "inicio") return a + L / 2;
  if (z.lindero === "fin") return b - L / 2;
  return z.centro ?? (a + b) / 2;
}

/** El contorno en planta (4 esquinas) de una combinada de largo L y ancho B con su centro a `centro` del primer pilar. */
export function contornoCombinada(e: EjeCombinada, centro: number, L: number, B: number): [number, number][] {
  const [ux, uy] = e.u;
  const [cx, cy] = [e.origen[0] + ux * centro, e.origen[1] + uy * centro];
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [cx + (ux * a! * L) / 2 - (uy * b! * B) / 2, cy + (uy * a! * L) / 2 + (ux * b! * B) / 2] as [number, number]);
}

/** El largo más pequeño que deja `VUELO_MINIMO` más allá de las caras extremas con el centro en `centro` (o con el lindero). */
export function largoMinimo(e: EjeCombinada, z: Pick<ZapataCombinada, "lindero">, centro: number): number {
  const [a, b] = carasExtremas(e);
  if (z.lindero === "inicio") return b - a + VUELO_MINIMO;
  if (z.lindero === "fin") return b - a + VUELO_MINIMO;
  return 2 * Math.max(centro - a, b - centro) + 2 * VUELO_MINIMO;
}

/** El ancho más pequeño: el de los pilares (con su desvío del eje) y `VUELO_MINIMO` a cada lado. */
export function anchoMinimo(e: EjeCombinada): number {
  return 2 * Math.max(...e.pilares.map((p) => Math.abs(p.t) + p.ay / 2)) + 2 * VUELO_MINIMO;
}

// ─── Demandas ───────────────────────────────────────────────────────────────────────────────────

interface CombinacionZC {
  id: string;
  situacion: Situacion;
  factores: Float64Array;
}

export interface DemandasCombinada {
  id: string;
  planta: string;
  eje: EjeCombinada;
  /** Casos base. */
  nb: number;
  /** Por caso base y pilar (en el orden de `eje.pilares`): [Hx, Hy, N, Mx, My] en la base del pilar, en los ejes de la zapata. */
  cargas: Float64Array;
  /** R5 (F19): por caso base, la suma de los pares alrededor de la vertical de sus pilares, kN·m. */
  mz?: Float64Array;
  geo: CombinacionZC[];
  elu: CombinacionZC[];
  /** ZC-c: el centro de la resultante de G + Q característica, a lo largo (m desde el primer pilar); null sin compresión. */
  resultante: number | null;
  q: Consultas;
  /**
   * A3-11: las mismas demandas con el axil de los pilares a los que llega una viga centradora de otra
   * zapata menos lo que les descarga, caso a caso (`conDescargasCombinada`): la combinada se comprueba
   * con las dos («con y sin», como la aislada, CO5-j).
   */
  descargada?: DemandasCombinada;
}

/**
 * A3-11: las demandas de una combinada con lo que descargan en sus pilares las vigas centradoras de
 * otras zapatas (kN por caso base, positivo lo levanta; `descargasPorCaso` de la zapata excéntrica):
 * el axil de cada caso base, menos la suma de las de ese pilar; se combina entero (con el sismo, con una
 * sola amplitud, como en `conDescargas`).
 */
export function conDescargasCombinada(D: DemandasCombinada, porPilar: ReadonlyMap<string, Float64Array>): DemandasCombinada {
  if (!porPilar.size) return D;
  const np = D.eje.pilares.length;
  const cargas = D.cargas.slice();
  D.eje.pilares.forEach((p, i) => {
    const dN = porPilar.get(p.pilar);
    if (dN) for (let k = 0; k < D.nb; k++) cargas[5 * (k * np + i) + 2]! -= dN[k] ?? 0;
  });
  const { descargada: _, ...sin } = D;
  return { ...D, descargada: { ...sin, cargas } };
}

/** Las demandas de una combinada: las reacciones de sus pilares, caso a caso, en sus ejes. */
export function demandasCombinada(q: Consultas, id: string, z: ZapataCombinada): Respuesta<DemandasCombinada> {
  const diagnosticos: Diagnostico[] = [];
  const ps: PilarCombinada[] = [];
  const reacciones: Float64Array[] = [];
  for (const p of z.pilares) {
    const D = demandasZapata(q, p);
    if (!D.valido) return D;
    ps.push(D.valor);
    const rr = reaccionBase(q, p);
    if (!rr.valido) return rr;
    reacciones.push(rr.valor.resultante);
  }
  const ej = ejeCombinada(ps);
  if (!ej.valido) return { valido: false, diagnosticos: [{ codigo: "comprobacion/zapata-combinada", severidad: "error", mensaje: `La zapata combinada ${id} no vale: ${ej.motivo}.`, ids: [id] }] };
  const e = ej.eje;
  const plantas = new Set(z.pilares.map((p) => q.fisico.pilares?.find((x) => x.id === p)?.desde));
  if (plantas.size > 1) return { valido: false, diagnosticos: [{ codigo: "comprobacion/zapata-combinada", severidad: "error", mensaje: `Los pilares de la zapata combinada ${id} no arrancan en la misma planta.`, ids: [id] }] };
  const combs = (situaciones: readonly Situacion[]): CombinacionZC[] | Respuesta<never> => {
    const r = q.combinaciones({ situaciones });
    if (!r.valido) return r;
    diagnosticos.push(...r.diagnosticos);
    return r.valor.map((c) => ({ id: c.id, situacion: c.situacion, factores: c.factores }));
  };
  const geo = combs(SITUACIONES_GEO);
  if (!Array.isArray(geo)) return geo as Respuesta<never>;
  const elu = combs(SITUACIONES_ELU);
  if (!Array.isArray(elu)) return elu as Respuesta<never>;
  const np = ps.length;
  const nb = reacciones[0]!.length / 6;
  const t = (e.angulo * Math.PI) / 180;
  const [c, s] = [Math.cos(t), Math.sin(t)];
  const cargas = new Float64Array(nb * np * 5);
  const mz = new Float64Array(nb);
  for (let k = 0; k < nb; k++)
    for (let i = 0; i < np; i++) {
      const R = reacciones[i]!;
      mz[k]! -= R[6 * k + 5]!;
      const [Fx, Fy, Fz, Mx, My] = [R[6 * k]!, R[6 * k + 1]!, R[6 * k + 2]!, R[6 * k + 3]!, R[6 * k + 4]!];
      // La carga es la reacción cambiada de signo; en los ejes de la zapata (como en `demandasZapata`)
      const o = 5 * (k * np + i);
      cargas[o] = -(c * Fx + s * Fy);
      cargas[o + 1] = -(-s * Fx + c * Fy);
      cargas[o + 2] = Fz;
      cargas[o + 3] = -(c * Mx + s * My);
      cargas[o + 4] = -(-s * Mx + c * My);
    }
  // ZC-c: la resultante de G + Q característica (todos sus casos con factor 1), en la base de los pilares
  const fGQ = new Float64Array(q.fisico.casos.length);
  q.fisico.casos.forEach((cs, k) => (fGQ[k] = cs.accion?.tipo === "G" || cs.accion?.tipo === "Q" ? 1 : 0));
  let resultante: number | null = null;
  if (fGQ.some((x) => x) && q.sup.esLineal(fGQ)) {
    const v = new Float64Array(nb * 2);
    for (let k = 0; k < nb; k++)
      for (let i = 0; i < np; i++) {
        const o = 5 * (k * np + i);
        v[2 * k] += cargas[o + 2]!;
        // El momento respecto al primer pilar, según y: My + N·s
        v[2 * k + 1] += cargas[o + 4]! + cargas[o + 2]! * e.pilares[i]!.s;
      }
    const x = q.combinar(v, 2, fGQ);
    if (x[0]! > 0) resultante = x[1]! / x[0]!;
  }
  return { valido: true, valor: { id, planta: [...plantas][0] ?? "", eje: e, nb, cargas, mz, geo, elu, resultante, q }, diagnosticos };
}

// ─── Comprobar ──────────────────────────────────────────────────────────────────────────────────

/** Una zapata combinada con todo lo que hace falta para comprobarla. */
export type CombinadaCompleta = ZapataCombinada & { L: number; B: number; h: number; inferior: ParrillaCombinada };
export const combinadaCompleta = (z: ZapataCombinada | undefined): z is CombinadaCompleta => !!z && z.L !== undefined && z.B !== undefined && z.h !== undefined && !!z.inferior;

export interface ComprobacionCombinada {
  id: string;
  cumple: boolean;
  filas: FilaZapata[];
  pendientes: { motivo: string; comb?: string; arranque?: true }[];
  /** La de mayor presión sobre el área equivalente (kPa). */
  presion?: { qb: number; sigmaMax: number; sigmaMin: number; tensionAdmisible: number; comb: string };
  /** Rígida: todos sus vuelos, a lo largo y a lo ancho, ≤ 2h. */
  rigida: boolean;
  /** El centro a lo largo que se ha usado (m desde el primer pilar). */
  centro: number;
  llamadas: number;
}

/** Los cantos útiles: la longitudinal inferior es la capa de abajo; la transversal, encima; la superior, arriba. */
export function cantosUtiles(z: Pick<CombinadaCompleta, "h" | "inferior" | "superior">, recubrimiento: number): { dx: number; dy: number; dsup: number } {
  const h = z.h * 1000;
  const [fx, fy] = [z.inferior.x.diametro, z.inferior.y.diametro];
  return { dx: h - recubrimiento - fx / 2, dy: h - recubrimiento - fx - fy / 2, dsup: h - recubrimiento - (z.superior?.diametro ?? 12) / 2 };
}

/**
 * Las variables lineales de la zapata, caso a caso: lo que se combina. `x`, las coordenadas a lo largo
 * desde el centro de la zapata.
 */
interface Variables {
  n: number;
  /** [Hx, Hy, N, Mx, My] de la resultante en el centro de la cara inferior (con H·h). */
  iRes: number;
  /** p(−L/2) y p(L/2), kN/m. */
  iPext: number;
  /** Las secciones a lo largo: x y la posición de M y de V. */
  secciones: { x: number; iM: number; iV: number; vuelo: boolean }[];
  /** El cortante a d de las caras: x, su variable, la de M en ese punto, y si está en un vuelo rígido (no se comprueba). */
  cortantes: { x: number; iV: number; iM: number; vuelo: boolean; lado: string }[];
  /** Por pilar: N, |Mx|, |My| en su base, σ bajo él (kPa) y, a cada lado (+, −), Mt, Td, Vt (a dy de la cara) y q(borde). */
  pilares: { iN: number; iMx: number; iMy: number; iSigma: number; lados: { signo: 1 | -1; vuelo: number; iMt: number; iTd: number; iVt: number; iQ: number }[] }[];
  /** Por caso base, todas las variables. */
  porBase: Float64Array;
}

const variablesGuardadas = new WeakMap<DemandasCombinada, Map<string, Variables>>();

function variables(D: DemandasCombinada, L: number, B: number, h: number, centro: number, dx: number, dy: number): Variables {
  let porD = variablesGuardadas.get(D);
  if (!porD) variablesGuardadas.set(D, (porD = new Map()));
  const clave = `${L}|${B}|${h}|${centro}|${dx}|${dy}`;
  const hit = porD.get(clave);
  if (hit) return hit;
  const ps = D.eje.pilares;
  const np = ps.length;
  // Las posiciones a lo largo desde el centro
  const xs = ps.map((p) => p.s - centro);
  let n = 0;
  const iRes = n;
  n += 5;
  const iPext = n;
  n += 2;
  // Las secciones: una rejilla y las caras de los pilares, fuera de su huella
  const dentro = (x: number) => ps.some((p, i) => x > xs[i]! - p.ax / 2 + 1e-9 && x < xs[i]! + p.ax / 2 - 1e-9);
  const xsSec = new Set<number>();
  for (let k = 0; k <= SECCIONES; k++) xsSec.add(-L / 2 + (L * k) / SECCIONES);
  ps.forEach((p, i) => [xs[i]! - p.ax / 2, xs[i]! + p.ax / 2].forEach((x) => x > -L / 2 && x < L / 2 && xsSec.add(x)));
  const [primero, ultimo] = [Math.min(...xs.map((x, i) => x - ps[i]!.ax / 2)), Math.max(...xs.map((x, i) => x + ps[i]!.ax / 2))];
  const secciones = [...xsSec]
    .filter((x) => !dentro(x))
    .sort((a, b) => a - b)
    .map((x) => ({ x, iM: n++, iV: n++, vuelo: x <= primero + 1e-9 || x >= ultimo - 1e-9 }));
  // El cortante a d de las caras (d según x), si cae en la zapata y fuera de los pilares
  const dm = dx / 1000;
  const vueloIzq = primero + L / 2;
  const vueloDer = L / 2 - ultimo;
  const cortantes: Variables["cortantes"] = [];
  ps.forEach((p, i) => {
    for (const [x, lado] of [[xs[i]! - p.ax / 2 - dm, `antes de ${p.pilar}`], [xs[i]! + p.ax / 2 + dm, `después de ${p.pilar}`]] as const) {
      if (!(x > -L / 2 && x < L / 2) || dentro(x)) continue;
      const enVuelo = x < primero ? vueloIzq : x > ultimo ? vueloDer : null;
      // En un vuelo rígido (≤ 2h), sin cortante (biela, como en el módulo de zapatas)
      cortantes.push({ x, iV: n++, iM: n++, vuelo: enVuelo !== null && enVuelo <= 2 * h, lado });
    }
  });
  const dym = dy / 1000;
  const pilares: Variables["pilares"] = ps.map((p) => ({
    iN: n++,
    iMx: n++,
    iMy: n++,
    iSigma: n++,
    lados: ([1, -1] as const).map((signo) => ({ signo, vuelo: B / 2 - signo * p.t - p.ay / 2, iMt: n++, iTd: n++, iVt: n++, iQ: n++ })),
  }));
  const porBase = new Float64Array(D.nb * n);
  for (let k = 0; k < D.nb; k++) {
    const v = porBase.subarray(k * n, (k + 1) * n);
    // La resultante en el centro de la cara inferior
    let [Hx, Hy, R, Mx, My] = [0, 0, 0, 0, 0];
    const c = (i: number, j: number) => D.cargas[5 * (k * np + i) + j]!;
    for (let i = 0; i < np; i++) {
      const [hx, hy, N, mx, my] = [c(i, 0), c(i, 1), c(i, 2), c(i, 3), c(i, 4)];
      Hx += hx;
      Hy += hy;
      R += N;
      // En la cara inferior (M + r × H, r = (0, 0, h)) y llevado al centro: la fuerza N hacia abajo en (x, t)
      Mx += mx - h * hy - N * ps[i]!.t;
      My += my + h * hx + N * xs[i]!;
    }
    v.set([Hx, Hy, R, Mx, My], iRes);
    // El armado: la presión lineal de los pilares (sin el peso de la zapata ni de las tierras)
    const a = (12 * My) / L ** 3;
    v[iPext] = R / L - (a * L) / 2;
    v[iPext + 1] = R / L + (a * L) / 2;
    /** M(x) (positivo: tracciona la cara inferior) y V(x) de la viga de ancho B, desde la izquierda. */
    const MV = (x: number): [number, number] => {
      const xi = x + L / 2;
      let M = ((R / L) * xi * xi) / 2 + a * (x ** 3 / 6 - (x * L * L) / 8 - L ** 3 / 24);
      let V = (R / L) * xi + a * (x * x / 2 - (L * L) / 8);
      for (let i = 0; i < np; i++)
        if (xs[i]! < x) {
          const my = c(i, 4) + h * c(i, 0);
          M += -c(i, 2) * (x - xs[i]!) + my;
          V -= c(i, 2);
        }
      return [M, V];
    };
    for (const sc of secciones) [v[sc.iM], v[sc.iV]] = MV(sc.x);
    for (const ct of cortantes) [v[ct.iM], v[ct.iV]] = MV(ct.x);
    ps.forEach((p, i) => {
      const P = pilares[i]!;
      const N = c(i, 2);
      const mx = c(i, 3) - h * c(i, 1);
      const my = c(i, 4) + h * c(i, 0);
      v[P.iN] = N;
      v[P.iMx] = c(i, 3);
      v[P.iMy] = c(i, 4);
      v[P.iSigma] = (R / L + a * xs[i]!) / B;
      // A lo ancho: q(y) = N/B + b·y, con ∫y·q = N·t − Mx (en la cara inferior)
      const b = (12 * (N * p.t - mx)) / B ** 3;
      void my;
      for (const l of P.lados) {
        const s = l.signo;
        // En la coordenada w = s·y (hacia ese borde): q(w) = N/B + s·b·w
        const qw = (w: number) => N / B + s * b * w;
        const w0 = s * p.t;
        const cara = w0 + p.ay / 2;
        const borde = B / 2;
        // ∫_{w1}^{w2} q y ∫ q·(w − wr)
        const intQ = (w1: number, w2: number) => (w2 > w1 ? (N / B) * (w2 - w1) + (s * b * (w2 * w2 - w1 * w1)) / 2 : 0);
        const intQw = (w1: number, w2: number, wr: number) => (w2 > w1 ? (N / B) * ((w2 - wr) ** 2 - (w1 - wr) ** 2) / 2 + s * b * ((w2 ** 3 - w1 ** 3) / 3 - (wr * (w2 * w2 - w1 * w1)) / 2) : 0);
        v[l.iMt] = intQw(cara, borde, cara);
        // El tirante (EHE-08 58.4.1.1): R1d·(x1 − 0,25·a)/(0,85·d), del eje del pilar al borde
        v[l.iTd] = (intQw(w0, borde, w0) - 0.25 * p.ay * intQ(w0, borde)) / (0.85 * dym);
        v[l.iVt] = intQ(cara + dym, borde);
        v[l.iQ] = qw(borde);
      }
    });
  }
  const r: Variables = { n, iRes, iPext, secciones, cortantes, pilares, porBase };
  porD.set(clave, r);
  return r;
}

/** Las leyes de una combinada en una combinación sin sismo (para contrastarlas con el oráculo y dibujarlas). */
export interface LeyCombinada {
  /** [Hx, Hy, N, Mx, My] de la resultante en el centro de la cara inferior. */
  resultante: number[];
  /** La presión lineal (sin el peso de la zapata) en x = −L/2 y en x = L/2, kN/m. */
  p: [number, number];
  /** x desde el centro de la zapata; M positivo tracciona la cara inferior. */
  secciones: { x: number; M: number; V: number }[];
  pilares: { pilar: string; sigma: number; lados: { signo: 1 | -1; vuelo: number; Mt: number; Td: number; Vt: number; q: number }[] }[];
}

export function leyCombinada(D: DemandasCombinada, z: CombinadaCompleta, d: Pick<DatosZapata, "recubrimiento">, factores: Float64Array): LeyCombinada {
  const centro = centroCombinada(D.eje, z, z.L);
  const { dx, dy } = cantosUtiles(z, d.recubrimiento);
  const V = variables(D, z.L, z.B, z.h, centro, dx, dy);
  if (!D.q.sup.esLineal(factores)) throw new Error("leyCombinada: sólo sin el sismo del programa");
  const x = D.q.combinar(V.porBase, V.n, factores);
  return {
    resultante: Array.from(x.subarray(V.iRes, V.iRes + 5)),
    p: [x[V.iPext]!, x[V.iPext + 1]!],
    secciones: V.secciones.map((sc) => ({ x: sc.x, M: x[sc.iM]!, V: x[sc.iV]! })),
    pilares: V.pilares.map((P, i) => ({ pilar: D.eje.pilares[i]!.pilar, sigma: x[P.iSigma]!, lados: P.lados.map((l) => ({ signo: l.signo, vuelo: l.vuelo, Mt: x[l.iMt]!, Td: x[l.iTd]!, Vt: x[l.iVt]!, q: x[l.iQ]! })) })),
  };
}

/** Los extremos de cada variable en una combinación: [mínimo, máximo] (con el sismo, la parte estática ∓ la amplitud). */
function extremos(D: DemandasCombinada, V: Variables, f: Float64Array): { lo: Float64Array; hi: Float64Array } {
  if (D.q.sup.esLineal(f)) {
    const x = D.q.combinar(V.porBase, V.n, f);
    return { lo: x, hi: x };
  }
  const { estatica: S, sismo: A } = D.q.sup.partir(V.porBase, V.n, f);
  const lo = new Float64Array(V.n);
  const hi = new Float64Array(V.n);
  for (let j = 0; j < V.n; j++) {
    lo[j] = S[j]! - A[j]!;
    hi[j] = S[j]! + A[j]!;
  }
  return { lo, hi };
}

/** El punzonamiento de un pilar de la combinada: qué lados están en el borde, hasta dónde llegan los perímetros, su largo y su área. */
export interface PunzonamientoPilar {
  /** Lados en el borde de la zapata: [−x, +x, −y, +y]. */
  borde: [boolean, boolean, boolean, boolean];
  abiertos: number;
  aMax: number;
  u: (a: number) => number;
  area: (a: number) => number;
  /** u0, m (CE A19 §6.4.5(3): en borde, mín(c∥ + 3d, c∥ + 2c⊥); en esquina, mín(3d, c1 + c2)). */
  u0: number;
  /** β con la fórmula general (6.4.3) y, en borde o esquina, su mínimo. */
  beta: (N: number, ex: number, ey: number, a: number) => number;
}

/** JU5: con qué se ha sacado una fila (`justificar/combinadas.ts`): sus demandas (con las descargas de las centradoras o sin ellas), su combinación y lo suyo. */
export type OrigenCombinada = { D: DemandasCombinada; cb?: CombinacionZC } & (
  | { que: "terreno"; entrada: IsolatedFootingInputs; t: { N: number; Mx: number; My: number; H: number; Mz: number }; H: boolean }
  | { que: "rigidez"; k: number; E: number; lambda: number; luces: number[]; vuelos: number[] }
  | { que: "despegue"; pmin: number; pm: number }
  | { que: "despegue-ancho"; pilar: number; qmin: number; N0: number }
  | { que: "flexion"; superior: boolean; M: number; x: number; j: number }
  | { que: "cortante"; V: number; inferior: boolean; x: number; j: number }
  | { que: "transversal"; pilar: number; lado: 0 | 1; w: number; cual: "tirante" | "flexion" | "cortante"; valor: number; j: number }
  | { que: "punzonamiento"; pilar: number; N: number; ex: number; ey: number; sigma: number; pz: PunzonamientoPilar; a: number | null; j: number }
  | { que: "cuantia"; superior: boolean; barras: BarrasZapata | null }
  | { que: "separacion"; barras: BarrasZapata }
  | { que: "anclaje"; barras: BarrasZapata; ratio: number; vuelo: number }
);
/** Las variables de una combinada, para desglosar una por hipótesis. */
export function variablesCombinada(D: DemandasCombinada, z: CombinadaCompleta, d: Pick<DatosZapata, "recubrimiento">): { n: number; porBase: Float64Array; iRes: number } {
  const { dx, dy } = cantosUtiles(z, d.recubrimiento);
  return variables(D, z.L, z.B, z.h, centroCombinada(D.eje, z, z.L), dx, dy);
}

/** Un lado del pilar a menos de esto (m) del borde de la zapata está en el borde. */
const EN_BORDE = 0.01;

export function punzonamientoPilar(ps: readonly PilarEnEje[], i: number, centro: number, L: number, B: number, d: number): PunzonamientoPilar {
  const p = ps[i]!;
  const x = p.s - centro;
  const libres = [x - p.ax / 2 + L / 2, L / 2 - x - p.ax / 2, B / 2 + p.t - p.ay / 2, B / 2 - p.t - p.ay / 2];
  const borde = libres.map((l) => l < EN_BORDE) as PunzonamientoPilar["borde"];
  const abiertos = borde.filter(Boolean).length;
  const limites = libres.filter((_, k) => !borde[k]);
  for (const q of ps) if (q !== p) limites.push((Math.abs(q.s - p.s) - (q.ax + p.ax) / 2) / 2);
  const aMax = Math.min(2 * d, ...limites);
  // Lados: −x y +x miden ay; −y y +y miden ax. Esquinas: (−x,−y), (−x,+y), (+x,−y), (+x,+y)
  const largos = [p.ay, p.ay, p.ax, p.ax];
  const esquinas = [[0, 2], [0, 3], [1, 2], [1, 3]].filter(([m, n]) => !borde[m!] && !borde[n!]).length;
  const lados = largos.reduce((t, l, k) => t + (borde[k] ? 0 : l), 0);
  let u0 = 2 * (p.ax + p.ay);
  if (abiertos === 1) {
    const k = borde.indexOf(true);
    const [par, perp] = k < 2 ? [p.ay, p.ax] : [p.ax, p.ay];
    u0 = Math.min(par + 3 * d, par + 2 * perp);
  } else if (abiertos >= 2) u0 = Math.min(3 * d, p.ax + p.ay);
  const minimo = abiertos === 0 ? 1 : abiertos === 1 ? 1.4 : 1.5;
  return {
    borde,
    abiertos,
    aMax,
    u: (a) => lados + (esquinas * Math.PI * a) / 2,
    area: (a) => p.ax * p.ay + a * lados + (esquinas * Math.PI * a * a) / 4,
    u0,
    beta: (_N, ex, ey, a) => Math.max(minimo, 1 + 1.8 * Math.hypot(ex / (p.ay + 2 * a), ey / (p.ax + 2 * a))),
  };
}

/**
 * A3-7: los perímetros abiertos hacia un borde cercano. Con un lado del pilar a menos de 2d del borde
 * de la zapata (sin estar en él), el perímetro crítico puede ser el que llega recto hasta ese borde
 * (CE A19 §6.4.2(4), fig. 6.15), más corto que el cerrado; antes sólo se abría con el lado a menos de
 * 1 cm, y con un vuelo de centímetros la fila salía muy baja o no salía. Hacia los extremos de la
 * zapata (a lo ancho lo cubre la banda transversal de cada pilar). Una variante por cada
 * combinación de lados cercanos (sin dos opuestos a la vez), con el β mínimo de borde o de esquina.
 */
export function punzonamientosAbiertos(ps: readonly PilarEnEje[], i: number, centro: number, L: number, B: number, d: number): PunzonamientoPilar[] {
  const p = ps[i]!;
  const x = p.s - centro;
  const libres = [x - p.ax / 2 + L / 2, L / 2 - x - p.ax / 2, B / 2 + p.t - p.ay / 2, B / 2 - p.t - p.ay / 2];
  const enBorde = libres.map((l) => l < EN_BORDE);
  const cerca = libres.map((l, k) => !enBorde[k] && l < 2 * d);
  const vecinos = ps.filter((q) => q !== p).map((q) => (Math.abs(q.s - p.s) - (q.ax + p.ax) / 2) / 2);
  const r: PunzonamientoPilar[] = [];
  for (const ox of [-1, 0, 1])
    // Sólo hacia los extremos (±x): a lo ancho, un pilar centrado con poco vuelo lo cubren las filas de la banda transversal
    for (const oy of [-1]) {
      const abre = [ox === 0 && cerca[0]!, ox === 1 && cerca[1]!, oy === 0 && cerca[2]!, oy === 1 && cerca[3]!];
      if ((ox >= 0 && !abre[ox]) || (oy >= 0 && !abre[2 + oy]) || !abre.some(Boolean)) continue;
      const borde = enBorde.map((b, k) => b || abre[k]!) as PunzonamientoPilar["borde"];
      if ((borde[0] && borde[1]) || (borde[2] && borde[3])) continue;
      const abiertos = borde.filter(Boolean).length;
      const aMax = Math.min(2 * d, ...libres.filter((_, k) => !borde[k]), ...vecinos);
      const largos = [p.ay, p.ay, p.ax, p.ax];
      const esquinas = [[0, 2], [0, 3], [1, 2], [1, 3]].filter(([m, n]) => !borde[m!] && !borde[n!]).length;
      // Cada lado abierto alarga hasta el borde los lados perpendiculares que no lo están
      const hasta = (k: number) => (abre[k] ? libres[k]! : 0);
      const lados = largos.reduce((t, l, k) => t + (borde[k] ? 0 : l), 0) + (hasta(0) + hasta(1)) * [2, 3].filter((k) => !borde[k]).length + (hasta(2) + hasta(3)) * [0, 1].filter((k) => !borde[k]).length;
      const ancho = (a: number, m: number, n: number, c: number) => c + (borde[m] ? hasta(m) : a) + (borde[n] ? hasta(n) : a);
      let u0 = 2 * (p.ax + p.ay);
      if (abiertos === 1) {
        const k = borde.indexOf(true);
        const [par, perp] = k < 2 ? [p.ay, p.ax] : [p.ax, p.ay];
        u0 = Math.min(par + 3 * d, par + 2 * perp);
      } else if (abiertos >= 2) u0 = Math.min(3 * d, p.ax + p.ay);
      const minimo = abiertos === 1 ? 1.4 : 1.5;
      r.push({
        borde,
        abiertos,
        aMax,
        u: (a) => lados + (esquinas * Math.PI * a) / 2,
        area: (a) => ancho(a, 0, 1, p.ax) * ancho(a, 2, 3, p.ay) - esquinas * (1 - Math.PI / 4) * a * a,
        u0,
        beta: (_N, ex, ey, a) => Math.max(minimo, 1 + 1.8 * Math.hypot(ex / (p.ay + 2 * a), ey / (p.ax + 2 * a))),
      });
    }
  return r;
}

/** El peor perímetro de punzonamiento entre a = aMax/80 … aMax; null si no cabe ninguno. */
function peorPunzonamiento(pz: PunzonamientoPilar, p: PilarEnEje, N: number, ex: number, ey: number, sigma: number, d: number, vRdc: number): { u: number; vEd: number; vRd: number; a: number } | null {
  void p;
  if (!(pz.aMax > 0.05 * d)) return null;
  let peor: { u: number; vEd: number; vRd: number; a: number } | null = null;
  for (let j = 1; j <= 80; j++) {
    const a = (pz.aMax * j) / 80;
    const red = Math.max(0, N - sigma * pz.area(a));
    const beta = pz.beta(N, ex, ey, a);
    // Interior: el momento no se reduce con el terreno, (β − 1)·N; en borde y esquina, β·VEd,red (como el módulo)
    const Vef = pz.abiertos === 0 ? red + (beta - 1) * N : beta * red;
    const vEd = Vef / (pz.u(a) * d) / 1000;
    const vRd = (vRdc * 2 * d) / a;
    if (!peor || vEd / vRd > peor.u) peor = { u: vEd / vRd, vEd, vRd, a };
  }
  return peor;
}

/** MRd (kN·m) de una sección rectangular de ancho b y canto útil d (mm) con As (mm²); Infinity en la demanda si está sobrearmada. */
/** N/mm²: el límite del acero de un tirante (EHE-08 58.4.1.1 y 40.2, como el módulo de zapatas y el de encepados): limita la fisuración sin comprobarla. */
export const fydTirante = (fyk: number): number => Math.min(getFyd(fyk), 400);

export function momentoResistente(As: number, b: number, d: number, fcd: number, fyd: number): { MRd: number; sobrearmada: boolean } {
  if (!(As > 0) || !(d > 0)) return { MRd: 0, sobrearmada: false };
  // Bloque rectangular (λ = 0,8, η = 1; CE A19 §3.1.7), y la deformación del acero en cedencia
  const x = (As * fyd) / (0.8 * b * fcd);
  const xlim = (0.0035 / (0.0035 + fyd / 200000)) * d;
  return { MRd: (As * fyd * (d - 0.4 * x)) / 1e6, sobrearmada: x > xlim };
}

/** VRd,c (kN) sin armadura de cortante, CE A19 §6.2.2 (6.2), de ancho b y canto útil d (mm) con la cuantía ρ. */
export function cortanteResistente(b: number, d: number, rho: number, fck: number): number {
  const k = Math.min(1 + Math.sqrt(200 / d), 2);
  const v = Math.max((0.18 / 1.5) * k * Math.pow(100 * Math.min(rho, 0.02) * fck, 1 / 3), 0.035 * Math.pow(k, 1.5) * Math.sqrt(fck));
  return (v * b * d) / 1000;
}

/** Área por metro de unas barras, mm²/m. */
export const areaPorMetro = (b: BarrasZapata): number => (getBarArea(b.diametro) / b.separacion) * 1000;

export interface OpcionesComprobarCombinada {
  /** Cortar en la primera fila que falla (al proponer). */
  parar?: boolean;
}

/**
 * Comprueba una zapata combinada en todas sus combinaciones: de cada fila, la peor, con su combinación.
 * A3-11: con `D.descargada`, también con las cargas descargadas por las centradoras que le llegan.
 */
export function comprobarCombinada(D: DemandasCombinada, z: CombinadaCompleta, d: DatosZapata, op: OpcionesComprobarCombinada = {}): ComprobacionCombinada {
  const r = comprobarUna(D, z, d, op);
  if (!D.descargada || (op.parar && !r.cumple && r.filas.some((f) => f.estado === "fail"))) return r;
  const x = comprobarUna(D.descargada, z, d, op);
  const filas = new Map(r.filas.map((f) => [f.id, f]));
  const peso = (y: FilaZapata) => (y.estado === "fail" ? 1 : 0);
  for (const f of x.filas) {
    const prev = filas.get(f.id);
    if (!prev || peso(f) > peso(prev) || (peso(f) === peso(prev) && f.aprovechamiento > prev.aprovechamiento)) filas.set(f.id, f);
  }
  const pendientes = [...r.pendientes];
  for (const p of x.pendientes) if (!pendientes.some((y) => y.motivo === p.motivo)) pendientes.push(p);
  const lista = [...filas.values()];
  const presion = !r.presion ? x.presion : !x.presion || r.presion.qb >= x.presion.qb ? r.presion : x.presion;
  return { ...r, cumple: r.cumple && x.cumple && !lista.some((f) => f.estado === "fail"), filas: lista, pendientes, ...(presion ? { presion } : {}), llamadas: r.llamadas + x.llamadas };
}

/** `Omit` que reparte entre las variantes. */
type Quitar<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

function comprobarUna(D: DemandasCombinada, z: CombinadaCompleta, d: DatosZapata, op: OpcionesComprobarCombinada): ComprobacionCombinada {
  const { L, B, h } = z;
  const ps = D.eje.pilares;
  const centro = centroCombinada(D.eje, z, L);
  const filas = new Map<string, FilaZapata>();
  const pendientes: ComprobacionCombinada["pendientes"] = [];
  const pendiente = (motivo: string, comb?: string, arranque?: true) => {
    if (!pendientes.some((p) => p.motivo === motivo)) pendientes.push({ motivo, ...(comb ? { comb } : {}), ...(arranque ? { arranque } : {}) });
  };
  let llamadas = 0;
  let parado = false;
  const fila = (f: Omit<FilaZapata, "estado"> & { estado?: FilaZapata["estado"] }, origen: () => Quitar<OrigenCombinada, "D">) => {
    const estado = f.estado ?? (f.aprovechamiento <= 1 + 1e-9 ? "ok" : "fail");
    const x: FilaZapata = { ...f, estado };
    const prev = filas.get(x.id);
    const peso = (y: FilaZapata) => (y.estado === "fail" ? 1 : 0);
    if (!prev || peso(x) > peso(prev) || (peso(x) === peso(prev) && x.aprovechamiento > prev.aprovechamiento)) {
      apuntar(x, { D, ...origen() });
      filas.set(x.id, x);
    }
    if (estado === "fail" && op.parar) parado = true;
  };
  // Lo que sale de la geometría: los vuelos
  const [primero, ultimo] = carasExtremas(D.eje);
  const vuelosX = [primero - (centro - L / 2), centro + L / 2 - ultimo];
  if (vuelosX.some((v) => v < -1e-6) || ps.some((p) => Math.abs(p.t) + p.ay / 2 > B / 2 + 1e-6)) {
    pendiente("algún pilar se sale de la zapata");
    return { id: D.id, cumple: false, filas: [], pendientes, rigida: false, centro, llamadas };
  }
  const vuelosY = ps.flatMap((p) => [B / 2 - p.t - p.ay / 2, B / 2 + p.t - p.ay / 2]);
  const rigida = Math.max(...vuelosX, ...vuelosY) <= 2 * h + 1e-9;
  const conc = getConcrete(d.fck);
  const fcd = conc.fcd;
  const fyd = getFyd(d.fyk);
  const fydT = fydTirante(d.fyk);
  const { dx, dy, dsup } = cantosUtiles(z, d.recubrimiento);
  if (dx <= 0 || dy <= 0 || dsup <= 0) {
    pendiente("el canto no da para el recubrimiento y las barras");
    return { id: D.id, cumple: false, filas: [], pendientes, rigida, centro, llamadas };
  }
  const V = variables(D, L, B, h, centro, dx, dy);
  // ── El terreno, con el módulo de zapatas: la resultante, como un pilar centrado en L × B ───────
  const Df = h + (z.tierras ?? d.tierras);
  const e0: IsolatedFootingInputs = {
    ...isolatedFootingDefaults,
    title: "",
    loadsAreFactored: false,
    loadFactor: 1,
    B: L,
    L: B,
    h,
    bc: Math.min(0.3, L / 2),
    hc: Math.min(0.3, B / 2),
    Df,
    cover: d.recubrimiento,
    fck: d.fck,
    fyk: d.fyk,
    phi_x: z.inferior.x.diametro,
    s_x: z.inferior.x.separacion,
    phi_y: z.inferior.y.diametro,
    s_y: z.inferior.y.separacion,
    gamma_soil_kN_m3: d.pesoEspecifico,
    mu_friction: d.rozamiento,
    tipo: "centrada",
    vigaX: false,
    vigaY: false,
    supLleva: false,
  };
  let presion: ComprobacionCombinada["presion"];
  const tomarModulo = (rs: readonly CheckRow[], comb: string, origen: () => Quitar<OrigenCombinada, "D">) => {
    for (const r of rs) {
      if (r.status === "neutral" || !FILAS_TERRENO_ZC.has(r.id)) continue;
      const u = Number.isFinite(r.utilization) ? r.utilization : Infinity;
      fila({ id: r.id, descripcion: r.description, articulo: r.article, aprovechamiento: u, estado: r.status, comb, grupo: "planta", ...(valorDe(r) ? { valor: valorDe(r) } : {}), ...(limiteDe(r) ? { limite: limiteDe(r) } : {}), ...(r.status === "warn" && u >= 1 ? { informativa: true as const } : {}) }, origen);
    }
  };
  /** Las ternas de la resultante en una combinación de terreno: con el sismo, los signos pésimos de N, Mx y My (y H aumentado). */
  const ternas = (f: Float64Array): { N: number; Mx: number; My: number; H: number; Mz: number }[] => {
    const lin = D.q.sup.esLineal(f);
    // R5 (F19): con el par alrededor de la vertical de los pilares, como sexta variable
    const r6 = new Float64Array(D.nb * 6);
    for (let k = 0; k < D.nb; k++) {
      for (let j = 0; j < 5; j++) r6[6 * k + j] = V.porBase[k * V.n + V.iRes + j]!;
      r6[6 * k + 5] = D.mz?.[k] ?? 0;
    }
    if (lin) {
      const x = D.q.combinar(r6, 6, f);
      return [{ N: x[2]!, Mx: x[3]!, My: x[4]!, H: Math.hypot(x[0]!, x[1]!), Mz: Math.abs(x[5]!) }];
    }
    const { estatica: S, sismo: A } = D.q.sup.partir(r6, 6, f);
    const aum = (i: number) => Math.abs(S[i]!) + A[i]!;
    const signos = (i: number) => (A[i] ? [S[i]! + A[i]!, S[i]! - A[i]!] : [S[i]!]);
    const r: { N: number; Mx: number; My: number; H: number; Mz: number }[] = [];
    for (const N of signos(2)) for (const Mx of signos(3)) for (const My of signos(4)) r.push({ N, Mx, My, H: Math.hypot(aum(0), aum(1)), Mz: aum(5) });
    return r;
  };
  for (const cb of D.geo) {
    if (parado) break;
    for (const t of ternas(cb.factores)) {
      if (!(t.N > 0)) {
        pendiente(`la resultante de los pilares tira de la zapata (N = ${t.N.toFixed(1).replace(".", ",")} kN): no se comprueba`, cb.id);
        continue;
      }
      if (d.tensionAdmisible === undefined) {
        pendiente("sin la tensión admisible del terreno (obra.terreno.tensionAdmisible), la presión, el vuelco y el deslizamiento no se comprueban");
        break;
      }
      const sigma = cb.situacion === "GEO-SIS" ? (d.tensionAdmisibleSismo ?? d.tensionAdmisible) : d.tensionAdmisible;
      // En el módulo: ex = My/N según su x (nuestro largo) y ey = −Mx/N (`cargaModulo` de una centrada)
      const inp: IsolatedFootingInputs = { ...e0, sigma_adm: sigma, N: t.N, Mx: -t.Mx, My: t.My, soloTerreno: true };
      const suyo = (H: boolean) => (): Quitar<OrigenCombinada, "D"> => ({ que: "terreno", cb, entrada: inp, t, H });
      llamadas++;
      const r = calcIsolatedFooting(inp);
      if (r.error) {
        pendiente(`el módulo de zapatas no admite el terreno de la combinada: ${r.error}`, cb.id);
        continue;
      }
      // R5 (F14): el vuelco y el deslizamiento con los coeficientes de su situación
      tomarModulo(filasTerrenoSituacion(r.checks.filter((x) => x.id !== "sliding"), cb.situacion), cb.id, suyo(false));
      // R5 (F19): el par alrededor de la vertical, con H, por el rozamiento de la base
      if (t.Mz > MZ_MINIMO) {
        const g = deslizamientoGiro(t.H, t.Mz, r.Rd_slide, r.B_eq, r.L_eq, cb.situacion);
        fila({ id: FILA_GIRO, descripcion: "Deslizamiento con el par alrededor de la vertical (rozamiento de la base)", articulo: "CTE DB-SE-C 4.2.2.1.2 (tabla 2.1)", aprovechamiento: g.aprovechamiento, comb: cb.id, grupo: "planta", valor: g.valor, limite: g.limite }, suyo(false));
      }
      if (!presion || r.qb > presion.qb) presion = { qb: r.qb, sigmaMax: r.sigma_max, sigmaMin: r.sigma_min, tensionAdmisible: sigma, comb: cb.id };
      if (t.H > 0) tomarModulo(filasTerrenoSituacion([filaDeslizamiento(t.H, r.Rd_slide)], cb.situacion), cb.id, suyo(true));
      if (parado) break;
    }
  }
  // ── Que la presión sea lineal: rígida frente al terreno (ACI 336.2R) ───────────────────────────
  const k = d.balasto ?? (d.tensionAdmisible !== undefined ? BALASTO_POR_TENSION * d.tensionAdmisible : undefined);
  if (k === undefined) pendiente("sin el balasto ni la tensión admisible del terreno no se sabe si la zapata es rígida frente a él (la presión lineal)");
  else {
    // El Ecm del Código Estructural (CY-a), kN/m²
    const E = hormigon(d.fck).E;
    const I = (B * h ** 3) / 12;
    const lambda = Math.pow((k * B) / (4 * E * I), 0.25);
    const ss = ps.map((p) => p.s).sort((a, b) => a - b);
    const luces = ss.slice(1).map((x, i) => x - ss[i]!);
    // Los vuelos desde el eje de los pilares extremos
    const vuelos = [ss[0]! - (centro - L / 2), centro + L / 2 - ss[ss.length - 1]!];
    const u = Math.max(...luces.map((l) => (l * lambda) / LUZ_RIGIDA), ...vuelos.map((v) => (v * lambda) / VUELO_RIGIDO));
    fila({ id: "rigidez-terreno", descripcion: "Rígida frente al terreno (la presión lineal): luces ≤ 1,75/λ y vuelos ≤ 0,88/λ", articulo: "ACI 336.2R §4.2 (Hetényi)", aprovechamiento: u, grupo: "canto", valor: `λ = ${lambda.toFixed(3).replace(".", ",")} 1/m`, limite: `k = ${(k / 1000).toFixed(0)} MN/m³${d.balasto === undefined ? " (120·σadm)" : ""}` }, () => ({ que: "rigidez", k, E, lambda, luces, vuelos }));
  }
  // ── El armado: cada combinación de ELU, con los extremos de cada variable ──────────────────────
  const AsX = areaPorMetro(z.inferior.x) * B;
  const AsY = areaPorMetro(z.inferior.y);
  const AsS = z.superior ? areaPorMetro(z.superior) * B : 0;
  const Bmm = B * 1000;
  const mrdInf = momentoResistente(AsX, Bmm, dx, fcd, fyd);
  const mrdSup = z.superior ? momentoResistente(AsS, Bmm, dsup, fcd, fyd) : null;
  const rhoInf = AsX / (Bmm * dx);
  const rhoSup = AsS / (Bmm * dsup);
  const rhoY = AsY / (1000 * dy);
  const dm = (dx + dy) / 2;
  const rhoP = Math.sqrt(rhoInf * rhoY);
  const vRdcP = cortanteResistente(1, dm, rhoP, d.fck) / dm * 1000; // MPa
  const nu = 0.6 * (1 - d.fck / 250);
  const vRdMax = 0.4 * nu * fcd;
  let maxSup = 0;
  /** El mayor momento positivo en cada vuelo, [inicio, fin] (en la cara de los pilares extremos): lo que anclan las barras inferiores a lo largo. */
  const maxInfVuelo = [0, 0];
  for (const cb of D.elu) {
    if (parado) break;
    const { lo, hi } = extremos(D, V, cb.factores);
    // Despegue: la presión lineal no puede tirar del terreno en ningún borde
    const pm = (hi[V.iPext]! + hi[V.iPext + 1]! + lo[V.iPext]! + lo[V.iPext + 1]!) / 4;
    const pmin = Math.min(lo[V.iPext]!, lo[V.iPext + 1]!);
    if (pm > 0) fila({ id: "despegue-elu", descripcion: "Presión lineal sin despegue a lo largo (e ≤ L/6)", articulo: "Hipótesis de la zapata rígida (CTE DB-SE-C 4.3)", aprovechamiento: 1 - pmin / pm, comb: cb.id, grupo: "planta", valor: `pmín = ${pmin.toFixed(1).replace(".", ",")} kN/m` }, () => ({ que: "despegue", cb, pmin, pm }));
    // Flexión a lo largo
    for (const s of V.secciones) {
      const Mp = hi[s.iM]!;
      const Mn = -lo[s.iM]!;
      if (s.vuelo) {
        const lado = s.x <= primero + 1e-9 ? 0 : 1;
        if (Mp > maxInfVuelo[lado]!) maxInfVuelo[lado] = Mp;
      }
      if (Mn > maxSup) maxSup = Mn;
      if (Mp > 0) fila({ id: "flexion-x-inf", descripcion: "Flexión a lo largo, armadura inferior", articulo: "CE Anejo 19 §6.1", aprovechamiento: mrdInf.sobrearmada ? Infinity : Mp / Math.max(mrdInf.MRd, 1e-9), comb: cb.id, grupo: mrdInf.sobrearmada ? "canto" : "inferior-x", valor: `MEd = ${Mp.toFixed(1).replace(".", ",")} kN·m`, limite: `MRd = ${mrdInf.MRd.toFixed(1).replace(".", ",")} kN·m` }, () => ({ que: "flexion", cb, superior: false, M: Mp, x: s.x, j: s.iM }));
      if (Mn > 0) {
        // Sin superior no hay fila de flexión: la de la cuantía (abajo) ya no cumple
        if (mrdSup) fila({ id: "flexion-x-sup", descripcion: "Flexión a lo largo, armadura superior", articulo: "CE Anejo 19 §6.1", aprovechamiento: mrdSup.sobrearmada ? Infinity : Mn / Math.max(mrdSup.MRd, 1e-9), comb: cb.id, grupo: mrdSup.sobrearmada ? "canto" : "superior-x", valor: `MEd = ${Mn.toFixed(1).replace(".", ",")} kN·m`, limite: `MRd = ${mrdSup.MRd.toFixed(1).replace(".", ",")} kN·m` }, () => ({ que: "flexion", cb, superior: true, M: Mn, x: s.x, j: s.iM }));
      }
    }
    // Cortante a lo largo, a d de las caras (con la cuantía de la cara traccionada)
    for (const c of V.cortantes) {
      if (c.vuelo) continue;
      const Vd = Math.max(Math.abs(lo[c.iV]!), Math.abs(hi[c.iV]!));
      const inferior = hi[c.iM]! >= -lo[c.iM]!;
      const VRd = cortanteResistente(Bmm, inferior ? dx : dsup, inferior ? rhoInf : rhoSup, d.fck);
      fila({ id: "cortante-x", descripcion: "Cortante a lo largo, a un canto útil de las caras", articulo: "CE Anejo 19 §6.2.2", aprovechamiento: Vd / VRd, comb: cb.id, grupo: "canto", valor: `VEd = ${Vd.toFixed(1).replace(".", ",")} kN (${c.lado})`, limite: `VRd,c = ${VRd.toFixed(1).replace(".", ",")} kN` }, () => ({ que: "cortante", cb, V: Vd, inferior, x: c.x, j: c.iV }));
    }
    // A lo ancho y el punzonamiento, pilar a pilar
    ps.forEach((p, i) => {
      const P = V.pilares[i]!;
      const Nmax = hi[P.iN]!;
      if (!(lo[P.iN]! > 0)) pendiente(`${p.pilar} tira de la zapata (N = ${lo[P.iN]!.toFixed(1).replace(".", ",")} kN): el arranque (su anclaje) no se comprueba`, cb.id, true);
      if (!(Nmax > 0)) return;
      // A3-4: la banda c + h, sólo donde hay zapata (en un pilar de lindero o de vuelo corto, parte de
      // ella caía fuera) y sin pasar de la mitad de lo que hay hasta el eje del pilar de al lado (dos
      // bandas que se pisan contaban dos veces el mismo acero)
      const xp = p.s - centro;
      const hacia = (sg: 1 | -1) => {
        let lim = Math.min((p.ax + h) / 2, L / 2 - sg * xp);
        for (const q of ps) if (q !== p && sg * (q.s - p.s) > 0) lim = Math.min(lim, Math.abs(q.s - p.s) / 2);
        return Math.max(lim, 0);
      };
      const w = Math.min(hacia(-1) + hacia(1), L);
      for (const [k, l] of P.lados.entries()) {
        const lado = k as 0 | 1;
        const qm = (hi[l.iQ]! + lo[l.iQ]!) / 2;
        const N0 = (hi[P.iN]! + lo[P.iN]!) / 2 / B;
        if (N0 > 0) fila({ id: "despegue-elu", descripcion: "Presión lineal sin despegue a lo ancho", articulo: "Hipótesis de la zapata rígida (CTE DB-SE-C 4.3)", aprovechamiento: Math.max(1 - lo[l.iQ]! / N0, 0), comb: cb.id, grupo: "planta", valor: `qmín = ${lo[l.iQ]!.toFixed(1).replace(".", ",")} kN/m (${p.pilar})` }, () => ({ que: "despegue-ancho", cb, pilar: i, qmin: lo[l.iQ]!, N0 }));
        void qm;
        if (l.vuelo <= 0) continue;
        if (l.vuelo <= 2 * h) {
          const Td = Math.max(hi[l.iTd]!, 0);
          fila({ id: `transversal-${p.pilar}`, descripcion: `Armadura a lo ancho bajo ${p.pilar} (biela y tirante, banda de ${w.toFixed(2).replace(".", ",")} m)`, articulo: "CE Anejo 19 §6.5 (EHE-08 58.4.1.1)", aprovechamiento: (Td * 1000) / (AsY * w * fydT), comb: cb.id, grupo: "inferior-y", valor: `Td = ${Td.toFixed(1).replace(".", ",")} kN`, limite: `As·fyd = ${((AsY * w * fydT) / 1000).toFixed(1).replace(".", ",")} kN` }, () => ({ que: "transversal", cb, pilar: i, lado, w, cual: "tirante", valor: Td, j: l.iTd }));
        } else {
          const Mt = Math.max(hi[l.iMt]!, 0);
          const r = momentoResistente(AsY * w, w * 1000, dy, fcd, fyd);
          fila({ id: `transversal-${p.pilar}`, descripcion: `Flexión a lo ancho bajo ${p.pilar} (banda de ${w.toFixed(2).replace(".", ",")} m)`, articulo: "CE Anejo 19 §6.1", aprovechamiento: r.sobrearmada ? Infinity : Mt / Math.max(r.MRd, 1e-9), comb: cb.id, grupo: r.sobrearmada ? "canto" : "inferior-y", valor: `MEd = ${Mt.toFixed(1).replace(".", ",")} kN·m`, limite: `MRd = ${r.MRd.toFixed(1).replace(".", ",")} kN·m` }, () => ({ que: "transversal", cb, pilar: i, lado, w, cual: "flexion", valor: Mt, j: l.iMt }));
          if (l.vuelo > dy / 1000) {
            const Vt = Math.max(hi[l.iVt]!, 0);
            const VRd = cortanteResistente(w * 1000, dy, rhoY, d.fck);
            fila({ id: `cortante-y-${p.pilar}`, descripcion: `Cortante a lo ancho bajo ${p.pilar}, a un canto útil de su cara`, articulo: "CE Anejo 19 §6.2.2", aprovechamiento: Vt / VRd, comb: cb.id, grupo: "canto", valor: `VEd = ${Vt.toFixed(1).replace(".", ",")} kN`, limite: `VRd,c = ${VRd.toFixed(1).replace(".", ",")} kN` }, () => ({ que: "transversal", cb, pilar: i, lado, w, cual: "cortante", valor: Vt, j: l.iVt }));
          }
        }
      }
      // Punzonamiento (CE A19 §6.4.4(2)), como el módulo de zapatas: los perímetros a a ≤ 2d, sin pasar
      // de los vuelos libres ni de la mitad de la distancia a los pilares vecinos; en un lado del pilar en
      // el borde de la zapata (un lindero) el perímetro queda abierto, y β tiene el mínimo de borde
      // (1,4) o de esquina (1,5) con el cortante neto
      const pz = punzonamientoPilar(D.eje.pilares, i, centro, L, B, dm / 1000);
      const ex = Math.max(Math.abs(lo[P.iMy]!), Math.abs(hi[P.iMy]!)) / Nmax;
      const ey = Math.max(Math.abs(lo[P.iMx]!), Math.abs(hi[P.iMx]!)) / Nmax;
      const sigma = Math.max(lo[P.iSigma]!, 0);
      let peor = peorPunzonamiento(pz, p, Nmax, ex, ey, sigma, dm / 1000, vRdcP);
      let [abierto, suyo] = [pz.abiertos > 0, pz];
      // A3-7: y los abiertos hacia los bordes a menos de 2d
      for (const v of punzonamientosAbiertos(D.eje.pilares, i, centro, L, B, dm / 1000)) {
        const o = peorPunzonamiento(v, p, Nmax, ex, ey, sigma, dm / 1000, vRdcP);
        if (o && (!peor || o.u > peor.u)) [peor, abierto, suyo] = [o, true, v];
      }
      if (!peor) pendiente(`No cabe ningún perímetro de punzonamiento alrededor de ${p.pilar}: su punzonamiento no se comprueba`, cb.id);
      if (peor) fila({ id: `punzonamiento-${p.pilar}`, descripcion: `Punzonamiento de ${p.pilar} (perímetro a ${(peor.a / (dm / 1000)).toFixed(2).replace(".", ",")}·d${abierto ? ", abierto en el borde" : ""})`, articulo: "CE Anejo 19 §6.4.4(2)", aprovechamiento: peor.u, comb: cb.id, grupo: "canto", valor: `vEd = ${peor.vEd.toFixed(3).replace(".", ",")} MPa`, limite: `vRd = ${peor.vRd.toFixed(3).replace(".", ",")} MPa` }, () => ({ que: "punzonamiento", cb, pilar: i, N: Nmax, ex, ey, sigma, pz: suyo, a: peor!.a, j: P.iN }));
      const vEd0 = (pz.beta(Nmax, ex, ey, 2 * (dm / 1000)) * Nmax * 1000) / (pz.u0 * 1000 * dm);
      fila({ id: `punzonamiento-max-${p.pilar}`, descripcion: `Punzonamiento de ${p.pilar}, vRd,max en el perímetro del pilar`, articulo: "CE Anejo 19 §6.4.5(3)", aprovechamiento: vEd0 / vRdMax, comb: cb.id, grupo: "canto", valor: `vEd = ${vEd0.toFixed(3).replace(".", ",")} MPa`, limite: `vRd,max = ${vRdMax.toFixed(3).replace(".", ",")} MPa` }, () => ({ que: "punzonamiento", cb, pilar: i, N: Nmax, ex, ey, sigma, pz, a: null, j: P.iN }));
    });
  }
  // ── Reglas de armado: cuantías mínimas, anclajes y separaciones (las del módulo de zapatas) ──────
  if (!parado) {
    const asMin = asMinRectangular(1000, h * 1000, conc.fctm, fyd);
    const minima = (id: string, que: string, b: BarrasZapata, grupo: GrupoZapata) => fila({ id, descripcion: `Cuantía mínima ${que}`, articulo: "CE Anejo 19 §9.2.1.1 (9.1)", aprovechamiento: asMin / Math.max(areaPorMetro(b), 1e-9), grupo, valor: `${asMin.toFixed(0)} mm²/m`, limite: `${areaPorMetro(b).toFixed(0)} mm²/m` }, () => ({ que: "cuantia", superior: grupo === "superior-x", barras: b }));
    minima("cuantia-min-x", "a lo largo (inferior)", z.inferior.x, "inferior-x");
    minima("cuantia-min-y", "a lo ancho (inferior)", z.inferior.y, "inferior-y");
    // La cara superior, siempre armada (decisión del usuario, auditoría 3): el momento entre pilares es
    // el principal de la combinada, y fiarlo a la tracción del hormigón en masa es frágil
    if (!z.superior) fila({ id: "cuantia-min-sup", descripcion: "Armadura superior a lo largo: una zapata combinada la lleva siempre", articulo: "CE Anejo 19 §9.2.1.1 (9.1)", aprovechamiento: Infinity, grupo: "superior-x", valor: `MEd = ${maxSup.toFixed(1).replace(".", ",")} kN·m (entre pilares)`, limite: "sin armadura superior" }, () => ({ que: "cuantia", superior: true, barras: null }));
    else minima("cuantia-min-sup", "a lo largo (superior)", z.superior, "superior-x");
    for (const [id, que, b, grupo] of [["separacion-x", "a lo largo (inferior)", z.inferior.x, "inferior-x"], ["separacion-y", "a lo ancho (inferior)", z.inferior.y, "inferior-y"], ...(z.superior ? [["separacion-sup", "a lo largo (superior)", z.superior, "superior-x"] as const] : [])] as const)
      fila({ id, descripcion: `Separación de las barras ${que}`, articulo: "CE Anejo 19 §9.3.1.1", aprovechamiento: b.separacion / S_MAX, grupo, valor: `${b.separacion} mm`, limite: `${S_MAX} mm` }, () => ({ que: "separacion", barras: b }));
    // Anclaje (CE A19 §8.4 y §9.8.2.1), como el módulo de zapatas; si la recta no cabe y la patilla sí, aviso
    const fbd = 2.25 * ((0.7 * conc.fctm) / 1.5);
    const anclaje = (id: string, que: string, barras: BarrasZapata, ratio: number, vuelo: number) => {
      const phi = barras.diametro;
      const sigma = fyd * Math.min(1, Math.max(ratio, 0));
      const lb = (phi / 4) * (fyd / fbd);
      const lbd = Math.max((phi / 4) * (sigma / fbd), 0.3 * lb, 10 * phi, 100);
      const disponible = Math.max(vuelo * 1000 - d.recubrimiento, 1);
      const u = lbd / disponible;
      const patilla = alfaPatilla((barras.separacion - phi) / 2, phi) * lbd <= disponible;
      // Lo arregla un vuelo mayor, no otra barra (como en las aisladas, que crecen con el terreno)
      fila({ id, descripcion: `Anclaje de la armadura ${que}${u > 1 && patilla ? " — recta no cabe: detallar con patilla" : ""}`, articulo: "CE Anejo 19 §8.4 y §9.8.2.1", aprovechamiento: u, estado: u <= 1 ? "ok" : patilla ? "warn" : "fail", grupo: "planta", valor: `lbd = ${lbd.toFixed(0)} mm`, limite: `disp. = ${disponible.toFixed(0)} mm`, ...(u > 1 && patilla ? { informativa: true as const } : {}) }, () => ({ que: "anclaje", barras, ratio, vuelo }));
    };
    // A lo largo, en cada vuelo con la tensión de la barra en su cara (lejos de los vuelos la barra sigue:
    // no se ancla ahí); la fila, la peor de los dos (Z3-6: antes, sólo el vuelo mayor). Un extremo que no
    // vuela (el de un lindero) se ancla con patilla
    vuelosX.forEach((v, lado) => {
      if (v >= VUELO_ANCLAJE) anclaje("anclaje-x", "a lo largo (en los vuelos)", z.inferior.x, mrdInf.MRd > 0 ? maxInfVuelo[lado]! / mrdInf.MRd : 1, v);
    });
    const uY = Math.max(...[...filas.values()].filter((f) => f.id.startsWith("transversal-") && Number.isFinite(f.aprovechamiento)).map((f) => f.aprovechamiento), asMin / areaPorMetro(z.inferior.y));
    anclaje("anclaje-y", "a lo ancho", z.inferior.y, uY, Math.max(...vuelosY, 0));
  }
  const lista = [...filas.values()];
  const cumple = !pendientes.some((p) => !p.arranque) && !pendientes.some((p) => p.arranque) && lista.length > 0 && !lista.some((f) => f.estado === "fail");
  return { id: D.id, cumple, filas: lista, pendientes, ...(presion ? { presion } : {}), rigida, centro, llamadas };
}

/** Las filas del módulo de zapatas que se toman en una combinada: las del terreno. */
const FILAS_TERRENO_ZC = new Set(["bearing", "excentricidad-x", "excentricidad-y", "overturn-x", "overturn-y", "sliding"]);

// ─── Proponer ───────────────────────────────────────────────────────────────────────────────────

/** A3-18: los largos desde los que se vuelve a buscar, cada tantos puestos de la tabla (20 cm). */
const PASO_LARGO = 4;
/** A3-18: cuántos largos mayores se prueban. */
const ARRANQUES_LARGO = 3;
/** Largos de la tabla, m: de 0,80 a 40 cada 5 cm. */
export const LARGOS: readonly number[] = Array.from({ length: Math.round((40 - 0.8) / 0.05) + 1 }, (_, k) => Math.round((0.8 + k * 0.05) * 100) / 100);

export interface PropuestaCombinada {
  zapata: CombinadaCompleta | null;
  comprobacion: ComprobacionCombinada;
  probados: number;
  motivo?: string;
  aviso?: string;
}

interface EstadoZC {
  iL: number;
  iB: number;
  ih: number;
  ix: number;
  iy: number;
  /** La superior: siempre (desde la auditoría 3). */
  is: number;
}

/**
 * Propone una combinada como las aisladas (`buscarZapata`): lo más pequeño de cada tabla y, mientras
 * falle una fila, sube un puesto lo que la arregla (el terreno, el largo o el ancho, el que más ayuda;
 * el canto; cada armadura); con `rigidas`, sube el canto hasta que sus vuelos sean ≤ 2h. Al final, se
 * intenta bajar cada cosa un puesto. El centro: el del proyecto, el del lindero o, sin ellos, el de la
 * resultante de G + Q (ZC-c).
 */
export function proponerCombinada(D: DemandasCombinada, previa: ZapataCombinada, d: DatosZapata): PropuestaCombinada {
  // Lo que ha puesto el usuario: una tabla de un solo puesto
  const todas = tablaBarrasZapata();
  const [largos, lados, cantos] = [tablaDe(previa, "L", LARGOS), tablaDe(previa, "B", LADOS), tablaDe(previa, "h", d.cantos ?? CANTOS)];
  const [bx, by, bs] = [tablaDe(previa, "inferior.x", todas), tablaDe(previa, "inferior.y", todas), tablaDe(previa, "superior", todas)];
  const fijo: ZapataCombinada = { pilares: previa.pilares };
  for (const k of ["lindero", "material", "tierras", "centro"] as const) if (previa[k] !== undefined) (fijo as unknown as Record<string, unknown>)[k] = previa[k];
  if (fijo.centro === undefined && fijo.lindero === undefined) {
    const [a, b] = carasExtremas(D.eje);
    // La resultante, dentro de las caras extremas (con ella fuera la zapata no la centra)
    fijo.centro = D.resultante !== null ? Math.min(Math.max(D.resultante, a), b) : (a + b) / 2;
    fijo.centro = Math.round(fijo.centro * 1000) / 1000;
  }
  const primeroDe = (tabla: readonly number[], x: number) => tabla.findIndex((l) => l >= x - 1e-9);
  const iL0 = largos.length === 1 ? 0 : primeroDe(LARGOS, largoMinimo(D.eje, fijo, fijo.centro ?? 0));
  const iB0 = lados.length === 1 ? 0 : primeroDe(LADOS, anchoMinimo(D.eje));
  if (iL0 < 0 || iB0 < 0) return { zapata: null, comprobacion: vacia(D.id), probados: 0, motivo: "los pilares no caben en la tabla de zapatas" };
  const minimo: EstadoZC = { iL: iL0, iB: iB0, ih: 0, ix: 0, iy: 0, is: 0 };
  const largo: Record<keyof EstadoZC, number> = { iL: largos.length, iB: lados.length, ih: cantos.length, ix: bx.length, iy: by.length, is: bs.length };
  const zapata = (e: EstadoZC): CombinadaCompleta => ({ ...fijo, L: largos[e.iL]!, B: lados[e.iB]!, h: cantos[e.ih]!, inferior: { x: bx[e.ix]!, y: by[e.iy]! }, ...(e.is >= 0 ? { superior: bs[e.is]! } : {}) });
  let probados = 0;
  const volumen = (e: EstadoZC) => largos[e.iL]! * lados[e.iB]! * cantos[e.ih]!;
  const probar = (e: EstadoZC) => {
    probados++;
    return comprobarCombinada(D, zapata(e), d, { parar: true });
  };
  const rigidas = d.rigidas ?? true;
  const flexible = (c: ComprobacionCombinada) => rigidas && !c.rigida;
  const impide = (c: ComprobacionCombinada) => c.pendientes.filter((p) => !p.arranque);
  const falla = (c: ComprobacionCombinada) => c.filas.some((f) => f.estado === "fail");
  /** La búsqueda desde unos mínimos: la zapata que cumple (y es rígida, si se piden) o lo que la impide. */
  const buscar = (desde: EstadoZC, recurre = true): { e: EstadoZC; c: ComprobacionCombinada } | PropuestaCombinada => {
    const e: EstadoZC = { ...desde };
    let c = probar(e);
    for (let vuelta = 0; ; vuelta++) {
      if (impide(c).length) return { zapata: null, comprobacion: c, probados, motivo: impide(c).map((p) => p.motivo).join("; ") };
      if (!falla(c)) {
        if (!c.filas.length) return { zapata: null, comprobacion: c, probados, motivo: "no hay combinaciones con las que comprobarla" };
        if (!flexible(c)) break;
        if (vuelta > 3000 || e.ih + 1 >= largo.ih) {
          if (!recurre) return { zapata: null, comprobacion: c, probados, motivo: "no queda rígida" };
          const f = proponerCombinada(D, previa, { ...d, rigidas: false });
          return { ...f, probados: probados + f.probados, ...(f.zapata ? { aviso: `${deObra(d) ? "ninguno de los cantos de la obra" : "ningún canto de la tabla"} la deja rígida (vuelo ≤ 2h): se propone flexible` } : {}) };
        }
        e.ih++;
        c = probar(e);
        continue;
      }
      const g = PRIORIDAD_ZC.find((x) => c.filas.some((f) => f.estado === "fail" && f.grupo === x))!;
      if (vuelta > 3000) return { zapata: null, comprobacion: c, probados, motivo: motivoConFijas(sinPropuesta(g), previa) };
      if (g === "planta") {
        // El largo o el ancho: el que deja cumplir el terreno con menos área o, si no, el que más baja su aprovechamiento
        const opciones = [{ ...e, iL: e.iL + 1 }, { ...e, iB: e.iB + 1 }].filter((o) => o.iL < largo.iL && o.iB < largo.iB);
        if (!opciones.length) return { zapata: null, comprobacion: c, probados, motivo: motivoConFijas(sinPropuesta(g), previa) };
        let mejor: { e: EstadoZC; c: ComprobacionCombinada; p: [number, number] } | null = null;
        for (const o of opciones) {
          const x = probar(o);
          const pl = x.filas.filter((f) => f.grupo === "planta");
          const fp = pl.some((f) => f.estado === "fail");
          const p: [number, number] = fp ? [1, Math.max(...pl.map((f) => (Number.isFinite(f.aprovechamiento) ? f.aprovechamiento : 1e9)))] : [0, largos[o.iL]! * lados[o.iB]!];
          if (!mejor || p[0] < mejor.p[0] || (p[0] === mejor.p[0] && p[1] < mejor.p[1] - 1e-12)) mejor = { e: o, c: x, p };
        }
        Object.assign(e, mejor!.e);
        c = mejor!.c;
        continue;
      }
      if (g === "canto") {
        // El canto o el ancho (la flexión y el cortante a lo largo crecen con los dos): el que lo arregla con
        // menos hormigón o, si ninguno, el que más baja lo que falla por cada m³ de más
        const opciones = [{ ...e, ih: e.ih + 1 }, { ...e, iB: e.iB + 1 }].filter((o) => o.ih < largo.ih && o.iB < largo.iB);
        if (!opciones.length) return { zapata: null, comprobacion: c, probados, motivo: motivoConFijas(sinPropuesta(g), previa) };
        const peor = (x: ComprobacionCombinada) => Math.max(0, ...x.filas.filter((f) => f.grupo === "canto" && f.estado === "fail").map((f) => (Number.isFinite(f.aprovechamiento) ? f.aprovechamiento : 1e9)));
        const v0 = volumen(e);
        const p0 = peor(c);
        let mejor: { e: EstadoZC; c: ComprobacionCombinada; p: [number, number] } | null = null;
        for (const o of opciones) {
          const x = probar(o);
          const px = peor(x);
          const p: [number, number] = px === 0 ? [0, volumen(o)] : [1, -(p0 - px) / Math.max(volumen(o) - v0, 1e-9)];
          if (!mejor || p[0] < mejor.p[0] || (p[0] === mejor.p[0] && p[1] < mejor.p[1] - 1e-12)) mejor = { e: o, c: x, p };
        }
        Object.assign(e, mejor!.e);
        c = mejor!.c;
        continue;
      }
      const k = CLAVES_ZC[g];
      if (e[k] + 1 >= largo[k]) return { zapata: null, comprobacion: c, probados, motivo: motivoConFijas(sinPropuesta(g), previa) };
      e[k]++;
      c = probar(e);
    }
    // Bajar lo que sobre, mientras siga cumpliendo (y rígida, si se piden rígidas)
    for (let cambia = true; cambia; ) {
      cambia = false;
      for (const k of ["iL", "iB", "ih", "ix", "iy", "is"] as const) {
        if (!(e[k] > desde[k])) continue;
        const f: EstadoZC = { ...e, [k]: e[k] - 1 };
        const x = probar(f);
        if (!impide(x).length && !falla(x) && x.filas.length && !flexible(x)) {
          Object.assign(e, f);
          c = x;
          cambia = true;
        }
      }
    }
    return { e, c };
  };
  const primera = buscar(minimo);
  if (!("e" in primera)) return primera;
  // A3-18: con cargas desiguales, la zapata más larga que la mínima puede pedir menos ancho y canto. Se
  // busca también desde tres largos mayores (cada 20 cm, hasta 60 cm más), mientras su volumen mínimo
  // posible (largo × el ancho y el canto mínimos) no pase del mejor, y se queda la de menos hormigón (a
  // igualdad, la más corta). Medido con 12 arranques (hasta 2,4 m más) en siete casos: lo que se gana
  // más allá del tercero no pasa del 0,2 %, a cuatro veces el coste. Las mejoras no siguen el largo:
  // parar en cuanto uno sale peor las perdía
  let mejor = primera;
  for (let iL = minimo.iL + PASO_LARGO; iL < largos.length && iL <= minimo.iL + ARRANQUES_LARGO * PASO_LARGO; iL += PASO_LARGO) {
    if (!(largos[iL]! * lados[minimo.iB]! * cantos[minimo.ih]! < volumen(mejor.e) - 1e-9)) break;
    const x = buscar({ ...minimo, iL }, false);
    if ("e" in x && volumen(x.e) < volumen(mejor.e) - 1e-9) mejor = x;
  }
  const e = mejor.e;
  return { zapata: conMarcas(zapata(e), previa), comprobacion: comprobarCombinada(D, zapata(e), d), probados };
}

const PRIORIDAD_ZC: readonly GrupoZapata[] = ["planta", "canto", "inferior-x", "inferior-y", "superior-x"];
const CLAVES_ZC: Record<Exclude<GrupoZapata, "planta">, keyof EstadoZC> = { canto: "ih", "inferior-x": "ix", "inferior-y": "iy", "superior-x": "is", "superior-y": "is" };

function sinPropuesta(g: GrupoZapata): string {
  if (g === "planta") return "ninguna combinada de la tabla basta para el terreno: hace falta una losa";
  if (g === "canto") return "ningún canto de la tabla basta (rigidez frente al terreno, cortante o punzonamiento)";
  return "ninguna armadura de la tabla basta";
}

const vacia = (id: string): ComprobacionCombinada => ({ id, cumple: false, filas: [], pendientes: [], rigida: false, centro: 0, llamadas: 0 });

// ─── Agrupar zapatas aisladas que se pisan (ZC-a) ───────────────────────────────────────────────

/** ZC-a: dos zapatas aisladas a menos de esto (m) se unen en una combinada al proponer. */
export const UNIR_A_MENOS_DE = 0.1;

/**
 * Los grupos de pilares cuyas zapatas (contornos en planta) se pisan o quedan a menos de
 * `UNIR_A_MENOS_DE`, por cercanía transitiva; cada grupo, en el orden a lo largo de su recta.
 * `separacion(a, b)` da la distancia entre dos contornos (0 si se pisan).
 */
export function gruposSolapados(contornos: readonly { pilar: string; c: readonly (readonly [number, number])[] }[], separacion: (a: readonly (readonly [number, number])[], b: readonly (readonly [number, number])[]) => number): string[][] {
  const padre = contornos.map((_, i) => i);
  const raiz = (i: number): number => (padre[i] === i ? i : (padre[i] = raiz(padre[i]!)));
  for (let i = 0; i < contornos.length; i++)
    for (let j = i + 1; j < contornos.length; j++) if (separacion(contornos[i]!.c, contornos[j]!.c) < UNIR_A_MENOS_DE) padre[raiz(i)] = raiz(j);
  const grupos = new Map<number, string[]>();
  contornos.forEach((x, i) => {
    const r = raiz(i);
    grupos.set(r, [...(grupos.get(r) ?? []), x.pilar]);
  });
  return [...grupos.values()].filter((g) => g.length > 1);
}

/** Los pilares de un grupo en el orden de su recta: por la dirección de los dos más alejados. */
export function ordenarAlineados(ps: readonly PilarCombinada[]): PilarCombinada[] {
  let [a, b, dmax] = [0, 0, -1];
  for (let i = 0; i < ps.length; i++)
    for (let j = i + 1; j < ps.length; j++) {
      const dd = Math.hypot(ps[i]!.punto[0]! - ps[j]!.punto[0]!, ps[i]!.punto[1]! - ps[j]!.punto[1]!);
      if (dd > dmax) [a, b, dmax] = [i, j, dd];
    }
  const o = ps[a]!.punto;
  const u = [(ps[b]!.punto[0]! - o[0]!) / dmax, (ps[b]!.punto[1]! - o[1]!) / dmax];
  // De izquierda a derecha o, en vertical, de abajo arriba
  const sgn = Math.abs(u[0]!) > 1e-9 ? Math.sign(u[0]!) : Math.sign(u[1]!);
  return [...ps].sort((p, q) => sgn * ((p.punto[0]! - q.punto[0]!) * u[0]! + (p.punto[1]! - q.punto[1]!) * u[1]!));
}
