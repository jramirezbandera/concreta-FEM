/**
 * Fase EP4 (`docs/fem3d/encepados.md` §9): comprobar el encepado corrido de un muro.
 *
 * - **Lo que lleva cada micropilote:** el trozo de muro de su módulo (`armadoEncepadoCorrido.ts`), de la
 *   reacción de la base del muro y de los pilares que nacen en él (`demandasCorrida`), caso base a caso
 *   base y combinado después. En una fila, el axil del trozo. En dos (o al tresbolillo), por estática: el
 *   axil y el momento en la cara inferior, entre las dos filas. Más el peso del encepado y sus tierras. La
 *   suma de los micropilotes es la carga del muro.
 * - **Lo horizontal:** el empuje del trozo (si no se lo lleva la solera) y el cortante en el plano del muro,
 *   éste por igual en todo su tramo: el encepado lo ata, y ese tirante va a las barras de abajo.
 * - **Una fila no da momento:** la base del muro va articulada en el modelo. El par de H·h, de la fila que
 *   no cae bajo el eje (la medianera) y de los 5 cm que se puede desviar en obra (DB SE-C 5.4.3) vuelve al
 *   muro, con un forjado que lo sujete: se comprueba su arranque.
 * - **A lo largo, el encepado solo, como viga** entre micropilotes con la carga del muro encima; el muro no
 *   se cuenta. Cada vano, biapoyado: ese momento arma las dos caras, y el cortante va con 1,25.
 * - **A través,** cada micropilote que no va bajo el eje: biela y tirante, con las reglas del encepado de un
 *   pilar (`pileCap.ts`).
 *
 * Lo que no se comprueba no sale como «cumple»: va a `pendientes`.
 */
import { getBarArea } from "../concreta/data/rebar.ts";
import { getConcrete, getFyd } from "../concreta/data/materials.ts";
import { asMinRectangular } from "../concreta/lib/calculations/cuantiaMinima.ts";
import { calcRcShear } from "../concreta/lib/calculations/rcBeams.ts";
import { toStatus, type CheckStatus } from "../concreta/lib/calculations/types.ts";
import { masProximos, type EncepadoCorridoCompleto, type PlantaEncepadoCorrido } from "../armadoEncepadoCorrido.ts";
import type { Situacion } from "../../combinaciones/generador.ts";
import { momentoResistente } from "../combinadas.ts";
import type { ArranqueMuro, DemandasCorrida } from "../corridas.ts";
import type { Capacidad } from "../micropilotes.ts";
import { comprobarMicropilotes, pesoAlivia, pesoCarga, tolerancia, type Contexto, type DatosEncepado, type FilaEncepado, type OrigenMicropilote, type Reaccion } from "./encepados.ts";
import { capacidadFranja } from "./muros.ts";
import { apuntar } from "../origenFila.ts";
import { cercoTorsion, torsionRC, traccionTorsion, type TorsionRC } from "./torsion.ts";
import { alfaPatilla } from "../patilla.ts";

const PESO_HORMIGON = 25;
/** Tamaño máximo del árido, mm. */
const ARIDO = 20;
/** Los trozos en que se parte cada vano para su momento. */
const PARTES = 8;

/** Lo que otro muro descarga en un micropilote de éste (una esquina o un encuentro), por caso base: [N, Fx, Fy]. */
export interface AporteCorrido {
  s: number;
  de: string;
  casos: Float64Array;
  /** El peso de su trozo de encepado, kN. */
  peso: number;
}

export interface EntornoCorrido {
  /** La base del muro va articulada en el modelo. */
  articulado: boolean;
  arranque(tramo: number, s: number): ArranqueMuro | null;
  aportes?: readonly AporteCorrido[];
}

export interface ComprobacionCorrido {
  cumple: boolean;
  filas: FilaEncepado[];
  pendientes: { motivo: string }[];
  /** De cálculo, con el peso, kN. */
  micropilotes: { max: number; min: number }[];
  maxima?: Reaccion;
  minima?: Reaccion;
  capacidad?: Capacidad;
  /** kN/m: el mayor empuje que se lleva la solera, si se lo lleva. */
  solera?: { valor: number; comb: string };
  /** kN/m: lo más que tira el forjado que sujeta el muro, por el par de una fila. */
  tirante?: { valor: number; comb: string };
}

/** JU5: con qué se ha sacado una fila (`justificar/encepados.ts`). Longitudes en m. */
export type OrigenCorrido =
  | { que: "separacion-micropilotes"; cerca: number; perforacion: number }
  | { que: "texto" }
  | { que: "arranque"; N: number; m: number; t: number; a: ArranqueMuro; MRd: number | null; desviacion: number }
  | { que: "canto"; perforacion: number }
  | { que: "rigidez"; vuelo: number }
  | { que: "angulo"; y: number; t: number }
  | { que: "biela"; y: number; t: number; R: number; nodo: number; placa?: number; perforacion?: number }
  | { que: "tirante"; y: number; t: number; R: number; n: number; arriba?: true }
  | { que: "cuelgue"; T: number }
  | { que: "libre"; banda: number; n: number; diametro: number }
  | { que: "largo"; cual: "inferior" | "superior" | "cercos" | "biela"; M: number; V: number; g: number; w: number; l: number; vuelo: boolean; tira: number; T: number; tor: TorsionRC | null; b: number }
  | { que: "minima"; barras: { n: number; diametro: number }; b: number }
  | { que: "cuatro"; cercos: boolean; b: number }
  | { que: "barras"; barras: { n: number; diametro: number }; util: number; libre?: true }
  | { que: "cercos"; s: number; tope: number; d: number }
  | { que: "caras" }
  | { que: "anclaje"; phi: number; usado: number; borde: number; hueco: number };

type Partes = ReturnType<DemandasCorrida["partes"]>;
const dec = (x: number, n = 1) => x.toFixed(n).replace(".", ",");
const m2 = (x: number) => dec(x, 2);

/** El peso por metro de un encepado corrido con sus tierras, kN/m. */
export const pesoCorrido = (b: number, h: number, espesor: number, tierras: number, pesoEspecifico: number): number => PESO_HORMIGON * b * h + tierras * pesoEspecifico * Math.max(0, b - espesor);

/** Lo que el muro da en unos trozos de su eje, por caso base: [N, M, H, Fx, Fy] (kN y kN·m; M respecto a su eje, en su base; H, a través; Fx y Fy, en planta, con el cortante de su plano repartido en todo el tramo). */
export function cargaTrozos(D: DemandasCorrida, trozos: readonly (readonly [number, number])[], sinEmpuje: boolean): Float64Array {
  const r = new Float64Array(5 * D.nb);
  for (const [a, b] of trozos)
    for (const t of D.tramos) {
      const [x, y] = [Math.max(a, t.s0), Math.min(b, t.s0 + t.largo)];
      if (!(y > x + 1e-12)) continue;
      const v = t.entre(x, y);
      const n = [t.u[1], -t.u[0]] as const;
      for (let k = 0; k < D.nb; k++) {
        const H = v[3 * k + 2]!;
        const HL = (t.entero[5 * k + 4]! * (y - x)) / t.largo;
        r[5 * k]! += v[3 * k]!;
        r[5 * k + 1]! += v[3 * k + 1]!;
        r[5 * k + 2]! += H;
        r[5 * k + 3]! += (sinEmpuje ? 0 : H * n[0]) + HL * t.u[0];
        r[5 * k + 4]! += (sinEmpuje ? 0 : H * n[1]) + HL * t.u[1];
      }
    }
  return r;
}

// ─── Lo que llega a los micropilotes ────────────────────────────────────────────────────────────

interface ReaccionesCorrido {
  micropilotes: { max: number; min: number }[];
  maxima: Reaccion;
  minima: Reaccion;
  horizontales: { comb: string; V: number; Nmin: number; Nmax: number }[];
  /** kN·m: el mayor torsor del encepado, y dónde. */
  torsor: { valor: number; comb: string };
  /** Con una fila: el momento que vuelve al arranque del muro, por metro, con su axil (los dos sentidos de la desviación). */
  arranques: { tramo: number; s: number; pares: { N: number; m: number; comb: string }[] }[];
  tirante?: { valor: number; comb: string };
  solera?: { valor: number; comb: string };
}

const REACCIONES = new WeakMap<PlantaEncepadoCorrido, Map<string, ReaccionesCorrido>>();

/** Las reacciones de los micropilotes de una planta con un canto y un peso por metro: lo que decide cuántos van. */
export function reaccionesCorrido(D: DemandasCorrida, p: PlantaEncepadoCorrido, h: number, peso: number, solera: boolean, perforacion: number, aportes: readonly AporteCorrido[] = []): ReaccionesCorrido {
  let m = REACCIONES.get(p);
  if (!m) REACCIONES.set(p, (m = new Map()));
  const k = `${h}|${peso}|${solera}|${aportes.map((a) => `${a.de}:${a.s}:${a.peso}`).join(",")}`;
  let r = m.get(k);
  if (!r) m.set(k, (r = calcularReacciones(D, p, h, peso, solera, perforacion, aportes)));
  return r;
}

const abs = (c: Partes[number], i: number) => Math.abs(c.estatica[i]!) + (c.sismo?.[i] ?? 0);
const mayor = (c: Partes[number], i: number) => c.estatica[i]! + (c.sismo?.[i] ?? 0);
const menor = (c: Partes[number], i: number) => c.estatica[i]! - (c.sismo?.[i] ?? 0);

function calcularReacciones(D: DemandasCorrida, p: PlantaEncepadoCorrido, h: number, peso: number, solera: boolean, perforacion: number, aportes: readonly AporteCorrido[]): ReaccionesCorrido {
  const nb = D.nb;
  const L = D.tramos.reduce((x, t) => x + t.largo, 0);
  const tol = tolerancia(perforacion);
  const micropilotes = p.micropilotes.map(() => ({ max: -Infinity, min: Infinity }));
  let maxima: Reaccion = { valor: -Infinity, comb: "", micropilote: 0 };
  let minima: Reaccion = { valor: Infinity, comb: "", micropilote: 0 };
  let torsor = { valor: 0, comb: "" };
  let tirante = { valor: 0, comb: "" };
  let empuje = { valor: 0, comb: "" };
  const horizontales: ReaccionesCorrido["horizontales"] = [];
  const arranques: ReaccionesCorrido["arranques"] = [];
  const yc = (p.y0 + p.y1) / 2;
  for (const mod of p.modulos) {
    const n = mod.micropilotes.length;
    if (!n) continue;
    const v = cargaTrozos(D, mod.trozos, solera);
    const suyos = aportes.filter((a) => Math.abs(a.s - mod.s) < 1e-6);
    const largo = mod.trozos.reduce((x, [a, b]) => x + b - a, 0) + (mod.trozos.some(([a]) => a <= 1e-9) ? p.sale[0] : 0) + (mod.trozos.some(([, b]) => b >= L - 1e-9) ? p.sale[1] : 0);
    // Lo que hay de muro en su trozo (sin las puertas): su arranque
    const conMuro = mod.trozos.reduce((x, [a, b]) => x + b - a - D.tramos.reduce((y, t) => y + t.huecos.reduce((z, [c, d]) => z + Math.max(0, Math.min(b, d) - Math.max(a, c)), 0), 0), 0);
    const W = peso * largo + suyos.reduce((x, a) => x + a.peso, 0);
    const Hs = n === 1 ? (D.tramos[mod.tramo]?.alturaSujeta ?? null) : null;
    const y = p.micropilotes[mod.micropilotes[0]!]!.y;
    // [reacción de cada uno…, Fx, Fy, momento en la cara inferior o par de la fila (dos sentidos), H]
    const nv = n + 5;
    const x = new Float64Array(nv * nb);
    for (let k = 0; k < nb; k++) {
      const [N0, M0, H] = [v[5 * k]!, v[5 * k + 1]!, v[5 * k + 2]!];
      let [N, Fx, Fy] = [N0, v[5 * k + 3]!, v[5 * k + 4]!];
      for (const a of suyos) {
        N += a.casos[3 * k]!;
        Fx += a.casos[3 * k + 1]!;
        Fy += a.casos[3 * k + 2]!;
      }
      const Mh = solera ? 0 : h * H;
      const o = nv * k;
      if (n === 1) {
        x[o] = N;
        // Lo que falta para que la fila equilibre a su trozo: vuelve al muro
        x[o + n + 2] = N0 * (y + tol) - Mh;
        x[o + n + 3] = N0 * (y - tol) - Mh;
      } else {
        const [y1, y2] = [p.micropilotes[mod.micropilotes[0]!]!.y, p.micropilotes[mod.micropilotes[1]!]!.y];
        const M = M0 + Mh;
        x[o] = (N * y2 - M) / (y2 - y1);
        x[o + 1] = (M - N * y1) / (y2 - y1);
        x[o + n + 2] = M;
      }
      x[o + n] = Fx;
      x[o + n + 1] = Fy;
      x[o + n + 4] = H;
    }
    const nudo = D.partes(x, nv, D.elu);
    // El peso, entre las filas
    const parte = (i: number) => {
      if (n === 1) return 1;
      const [y1, y2] = [p.micropilotes[mod.micropilotes[0]!]!.y, p.micropilotes[mod.micropilotes[1]!]!.y];
      return i ? (yc - y1) / (y2 - y1) : (y2 - yc) / (y2 - y1);
    };
    const alternos = n === 2 && Math.abs(p.micropilotes[mod.micropilotes[0]!]!.s - p.micropilotes[mod.micropilotes[1]!]!.s) > 1e-6;
    const pares: { N: number; m: number; comb: string }[] = [];
    nudo.forEach((c) => {
      let Nmax = -Infinity;
      let Nmin = Infinity;
      mod.micropilotes.forEach((q, i) => {
        const M = mayor(c, i) + pesoCarga(c.situacion) * W * parte(i);
        const m = menor(c, i) + pesoAlivia(c.situacion) * W * parte(i);
        const z = micropilotes[q]!;
        if (M > z.max) z.max = M;
        if (m < z.min) z.min = m;
        if (M > maxima.valor) maxima = { valor: M, comb: c.comb, micropilote: q };
        if (m < minima.valor) minima = { valor: m, comb: c.comb, micropilote: q };
        Nmax = Math.max(Nmax, M);
        Nmin = Math.min(Nmin, menor(c, i));
        if (alternos) {
          const T = (Math.max(Math.abs(M), Math.abs(m)) * Math.abs(p.micropilotes[q]!.y)) / 2;
          if (T > torsor.valor) torsor = { valor: T, comb: c.comb };
        }
      });
      if (n === 2 && !alternos && abs(c, n + 2) / 2 > torsor.valor) torsor = { valor: abs(c, n + 2) / 2, comb: c.comb };
      let V = Math.hypot(abs(c, n), abs(c, n + 1)) / n;
      if (n === 1 && Hs !== null) {
        const T = Math.max(abs(c, n + 2), abs(c, n + 3)) / (Hs + h);
        if (!solera) V += T;
        const Tm = T / Math.max(conMuro, 1e-9);
        if (Tm > tirante.valor) tirante = { valor: Tm, comb: c.comb };
      }
      horizontales.push({ comb: c.comb, V, Nmin, Nmax });
      if (solera) {
        const q = abs(c, n + 4) / Math.max(conMuro, 1e-9);
        if (q > empuje.valor) empuje = { valor: q, comb: c.comb };
      }
      if (n === 1 && conMuro > 0.05) for (const j of [n + 2, n + 3]) for (const m of c.sismo ? [mayor(c, j), menor(c, j)] : [c.estatica[j]!]) for (const N of c.sismo ? [mayor(c, 0), menor(c, 0)] : [c.estatica[0]!]) pares.push({ N: N / conMuro, m: m / conMuro, comb: c.comb });
    });
    if (n === 1 && pares.length) arranques.push({ tramo: mod.tramo, s: mod.s, pares });
  }
  return { micropilotes, maxima, minima, horizontales, torsor, arranques, ...(tirante.valor > 0 ? { tirante } : {}), ...(solera ? { solera: empuje } : {}) };
}

// ─── A lo largo ─────────────────────────────────────────────────────────────────────────────────

/** Un vano del encepado entre dos micropilotes (o el vuelo de un extremo o de una esquina), con lo del muro en cada combinación. */
interface VanoCorrido {
  tramo: number;
  desde: number;
  hasta: number;
  vuelo: boolean;
  /** [momentos en las secciones…, reacción de un lado, del otro, tirante de la base]. */
  partes: Partes;
}

const VANOS = new WeakMap<PlantaEncepadoCorrido, VanoCorrido[]>();

function vanosCorrido(D: DemandasCorrida, p: PlantaEncepadoCorrido): VanoCorrido[] {
  const hechos = VANOS.get(p);
  if (hechos) return hechos;
  const r: VanoCorrido[] = [];
  const nb = D.nb;
  const L = D.tramos.reduce((x, t) => x + t.largo, 0);
  const estaciones = p.modulos.flatMap((m) => (m.micropilotes.length ? m.micropilotes.map((i) => p.micropilotes[i]!.s) : [m.s]));
  for (const t of D.tramos) {
    if (!t.valido || !(t.largo > 1e-9)) continue;
    const [s0, s1] = [t.s0, t.s0 + t.largo];
    // Los apoyos de este tramo; el del cierre de un muro cerrado está en sus dos puntas
    const cierre = estaciones.some((s) => s < 1e-9) && D.tramos.length > 2 && !p.sale[0] && !p.sale[1] && Math.hypot(D.tramos[0]!.A[0] - (D.tramos[D.tramos.length - 1]!.A[0] + D.tramos[D.tramos.length - 1]!.u[0] * D.tramos[D.tramos.length - 1]!.largo), D.tramos[0]!.A[1] - (D.tramos[D.tramos.length - 1]!.A[1] + D.tramos[D.tramos.length - 1]!.u[1] * D.tramos[D.tramos.length - 1]!.largo)) < 1e-6;
    const ss = [...new Set([...estaciones, ...(cierre ? [L] : [])].filter((s) => s >= s0 - 1e-9 && s <= s1 + 1e-9).map((s) => Math.round(s * 1e6) / 1e6))].sort((a, b) => a - b);
    if (!ss.length) continue;
    const total = t.entreConPlano(s0, s1);
    const tirante = (s: number): Float64Array => {
      const v = t.entreConPlano(s0, s);
      return Float64Array.from({ length: nb }, (_, k) => -(v[4 * k + 3]! - (total[4 * k + 3]! * (s - s0)) / t.largo));
    };
    const n = PARTES + 2;
    const vano = (a: number, b: number, vuelo: false | "inicio" | "fin") => {
      const l = b - a;
      if (!(l > 1e-3)) return;
      const x = new Float64Array(n * nb);
      const T = tirante((a + b) / 2);
      const q = Array.from({ length: PARTES }, (_, i) => t.entre(a + (i * l) / PARTES, a + ((i + 1) * l) / PARTES));
      for (let k = 0; k < nb; k++) {
        const Q = q.map((v) => v[3 * k]!);
        const c = (i: number) => (i + 0.5) / PARTES;
        const o = n * k;
        if (vuelo) {
          // El momento en su apoyo, y el cortante
          x[o] = Q.reduce((s, v, i) => s + v * l * (vuelo === "inicio" ? 1 - c(i) : c(i)), 0);
          x[o + PARTES - 1] = Q.reduce((s, v) => s + v, 0);
        } else {
          const Rb = Q.reduce((s, v, i) => s + v * c(i), 0);
          const Ra = Q.reduce((s, v) => s + v, 0) - Rb;
          for (let j = 1; j < PARTES; j++) {
            let M = (Ra * l * j) / PARTES;
            for (let i = 0; i < j; i++) M -= Q[i]! * l * (j / PARTES - c(i));
            x[o + j - 1] = M;
          }
          x[o + PARTES - 1] = Ra;
          x[o + PARTES] = Rb;
        }
        x[o + PARTES + 1] = T[k]!;
      }
      r.push({ tramo: t.tramo, desde: a, hasta: b, vuelo: !!vuelo, partes: D.partes(x, n, D.elu) });
    };
    vano(s0, ss[0]!, "inicio");
    for (let i = 1; i < ss.length; i++) vano(ss[i - 1]!, ss[i]!, false);
    vano(ss[ss.length - 1]!, s1, "fin");
  }
  VANOS.set(p, r);
  return r;
}

// ─── Comprobar ──────────────────────────────────────────────────────────────────────────────────

/** Los límites del ángulo de la biela, grados (los del encepado de un pilar). */
const BIELA_MINIMA = 26.5;

export interface OpcionesCorrido {
  /** Sólo los micropilotes (al buscar cuántos van). */
  soloMicropilotes?: boolean;
}

/** Comprueba el encepado corrido de un muro con el micropilote de la obra. */
export function comprobarCorrido(D: DemandasCorrida, e: EncepadoCorridoCompleto, p: PlantaEncepadoCorrido, cx: Contexto, d: DatosEncepado, E: EntornoCorrido, op: OpcionesCorrido = {}): ComprobacionCorrido {
  const pendientes: { motivo: string }[] = [];
  const filas = new Map<string, FilaEncepado>();
  const pesoFila = (f: FilaEncepado) => (f.estado === "fail" ? 1 : 0);
  const poner = (f: Omit<FilaEncepado, "estado" | "aprovechamiento"> & { u: number; estado?: CheckStatus }, origen?: OrigenMicropilote | OrigenCorrido) => {
    const { u, estado, ...resto } = f;
    const x: FilaEncepado = { ...resto, aprovechamiento: u, estado: estado ?? toStatus(u) };
    const y = filas.get(x.id);
    if (!y || pesoFila(x) > pesoFila(y) || (pesoFila(x) === pesoFila(y) && u > y.aprovechamiento)) {
      if (origen) apuntar(x, origen);
      filas.set(x.id, x);
    }
  };
  const gana = (id: string, u: number) => {
    const y = filas.get(id);
    return !y || u > y.aprovechamiento;
  };
  const perforacion = cx.O.datos.perforacion;
  const placa = cx.micropilote?.placa;
  const { h } = e;
  const { b } = p;
  const solera = !!e.solera;
  for (const t of D.tramos) if (!t.valido) pendientes.push({ motivo: `el tramo ${t.tramo + 1} no tiene perfil de la base (los cortes no encuentran la malla del muro)` });
  if (pendientes.length) return { cumple: false, filas: [], pendientes, micropilotes: [] };
  const R = reaccionesCorrido(D, p, h, pesoCorrido(b, h, D.espesor, d.tierras, d.pesoEspecifico), solera, perforacion, E.aportes);
  if (!Number.isFinite(R.maxima.valor)) return { cumple: false, filas: [], pendientes: [{ motivo: "no hay combinaciones de ELU o el muro no lleva ningún micropilote" }], micropilotes: [] };

  // ─── Los micropilotes ─────────────────────────────────────────────────────────────────────────
  const cap = comprobarMicropilotes(R, D.z - h, cx, poner, pendientes);
  const minima = Math.max(3 * perforacion, 750);
  const cerca = masProximos(p.micropilotes);
  if (Number.isFinite(cerca)) poner({ id: "separacion-micropilotes", descripcion: "Separación entre los dos micropilotes más próximos", articulo: "CTE DB SE-C 5.1.4", valor: `${dec(1000 * cerca, 0)} mm`, limite: `${dec(minima, 0)} mm`, u: minima / (1000 * cerca), estado: 1000 * cerca + 0.5 >= minima ? "ok" : "fail", grupo: "planta" }, { que: "separacion-micropilotes", cerca, perforacion });
  if (e.filas === 1) {
    if (!E.articulado) poner({ id: "base", descripcion: "El muro se calcula empotrado en su base, y una fila de micropilotes no le da ese momento: o la base va articulada en el modelo, o dos filas (o al tresbolillo)", articulo: "—", u: Infinity, estado: "fail", grupo: "planta" }, { que: "texto" });
    const suelto = D.tramos.find((t) => t.alturaSujeta === null);
    if (suelto) poner({ id: "equilibrio", descripcion: `Ningún forjado sujeta el muro (tramo ${suelto.tramo + 1}): con una fila de micropilotes no se tiene`, articulo: "—", u: Infinity, estado: "fail", grupo: "planta" }, { que: "texto" });
  }
  const fin = (): ComprobacionCorrido => {
    const l = [...filas.values()];
    return { cumple: !pendientes.length && l.every((f) => f.estado !== "fail"), filas: l, pendientes, micropilotes: R.micropilotes, maxima: R.maxima, minima: R.minima, ...("motivo" in cap ? {} : { capacidad: cap }), ...(R.solera ? { solera: R.solera } : {}), ...(R.tirante ? { tirante: R.tirante } : {}) };
  };
  if (op.soloMicropilotes) return fin();

  // ─── El arranque del muro, con una fila ───────────────────────────────────────────────────────
  if (e.filas === 1 && E.articulado) {
    const t = D.espesor;
    for (const x of R.arranques) {
      const a = E.arranque(x.tramo, x.s);
      if (!a) {
        pendientes.push({ motivo: D.fabrica ? "el muro es de fábrica y no puede tomar en su arranque el par de una fila de micropilotes: hacen falta dos filas (al tresbolillo)" : `el muro no tiene armado (armado.muros.${D.muro}): no se comprueba su arranque con el par de una fila de micropilotes (su desviación en obra${p.filas[0] ? ", la excentricidad de la medianera" : ""} y el empuje)` });
        break;
      }
      // Con poco axil la sección resiste menos: basta con los pares que otro no cubre
      const poco = Math.max(...x.pares.map((y) => y.N)) < 0.3 * getConcrete(a.fck).fcd * 1000 * t;
      const lista = poco ? x.pares.filter((y, i, l) => !l.some((z, j) => j !== i && Math.sign(z.m) === Math.sign(y.m) && Math.abs(z.m) >= Math.abs(y.m) && z.N <= y.N && (Math.abs(z.m) > Math.abs(y.m) || z.N < y.N || j < i))) : x.pares;
      for (const { N, m, comb } of lista) {
        if (Math.abs(m) < 1e-9) continue;
        const [ten, com] = m > 0 ? [a.izquierda, a.derecha] : [a.derecha, a.izquierda];
        const c = capacidadFranja({ b: 1000, h: t * 1000, fck: a.fck, fyk: a.fyk, yComp: com.c, AsComp: com.As, yTens: t * 1000 - ten.c, AsTens: ten.As }, N);
        const u = c.mode === "ok" ? Math.abs(m) / Math.max(c.MRd, 1e-9) : Infinity;
        if (gana("arranque-muro", u)) poner({ id: "arranque-muro", descripcion: `Arranque del muro con el par que una fila no equilibra (${dec(100 * tolerancia(perforacion), 0)} cm de desviación en obra${p.filas[0] ? ", la excentricidad" : ""}${solera ? "" : " y el empuje"}; a ${m2(x.s)} m de su inicio)`, articulo: "CE Anejo 19 §6.1 · DB SE-C 5.4.3", valor: `${dec(Math.abs(m))} kN·m/m con ${dec(N)} kN/m`, limite: `${dec(c.MRd)} kN·m/m`, u, comb, grupo: "muro" }, { que: "arranque", N, m, t, a, MRd: c.mode === "ok" ? c.MRd : null, desviacion: tolerancia(perforacion) });
      }
    }
  }

  // ─── El encepado a través: cada micropilote que no va bajo el eje ─────────────────────────────
  const conc = getConcrete(d.fck);
  const fyd = getFyd(d.fyk);
  // Los tirantes de un encepado, con el tope de la EHE-08 (como `pileCap.ts`)
  const fyt = Math.min(fyd, 400);
  const [bmm, hmm] = [1000 * b, 1000 * h];
  const { inferior: inf, superior: sup, cercos, caras } = e;
  const ramas = cercos.ramas ?? 2;
  const tr = e.transversal;
  const dt = hmm - d.recubrimiento - cercos.diametro - (tr?.diametro ?? 12) / 2;
  const di = hmm - d.recubrimiento - cercos.diametro - inf.diametro / 2;
  const ds = hmm - d.recubrimiento - cercos.diametro - sup.diametro / 2;
  if (dt <= 0 || di <= 0 || ds <= 0) return { ...fin(), cumple: false, pendientes: [...pendientes, { motivo: "el canto no da para el recubrimiento y las barras" }] };
  const hMin = Math.max(400, 2 * perforacion + d.recubrimiento + inf.diametro);
  poner({ id: "cap-depth", descripcion: "Canto mínimo del encepado", articulo: "CTE DB SE-C 5.1", valor: `${dec(hmm, 0)} mm`, limite: `${dec(hMin, 0)} mm`, u: hMin / hmm, estado: hmm + 1e-6 >= hMin ? "ok" : "fail", grupo: "canto" }, { que: "canto", perforacion });
  const vuelo = Math.max(0, ...p.filas.map((y) => Math.abs(y) - D.espesor / 2));
  if (vuelo > 0) poner({ id: "rigidity", descripcion: "Encepado rígido: de la cara del muro al eje del micropilote, no más de 2h", articulo: "EHE-08 58.2.1", valor: `${dec(1000 * vuelo, 0)} mm`, limite: `${dec(2 * hmm, 0)} mm`, u: vuelo / (2 * h), grupo: "canto" }, { que: "rigidez", vuelo });
  const zt = 0.85 * dt;
  const nodo = placa !== undefined ? placa * placa : (Math.PI * perforacion * perforacion) / 4;
  const sRd = 0.6 * (1 - d.fck / 250) * conc.fcd;
  const banda = perforacion + 2 * d.recubrimiento;
  const nT = tr?.n ?? 0;
  const [AT, AS] = tr ? [nT * getBarArea(tr.diametro), (tr.superior ?? 0) * getBarArea(tr.diametro)] : [0, 0];
  let hacen = false;
  p.micropilotes.forEach((q, i) => {
    const r = R.micropilotes[i]!;
    const brazo = Math.max(0, 1000 * Math.abs(q.y) - 250 * D.espesor);
    const theta = Math.atan2(zt, Math.max(brazo, brazo > 0 ? 50 : 0));
    const donde = `a ${m2(q.s)} m del inicio del muro`;
    if (brazo > 0) {
      const g = (theta * 180) / Math.PI;
      if (gana("strut-angle", BIELA_MINIMA / g)) poner({ id: "strut-angle", descripcion: "Ángulo de la biela del muro al micropilote", articulo: "CE Anejo 19 §6.5", valor: `${dec(g)}°`, limite: `${dec(BIELA_MINIMA)}°`, u: BIELA_MINIMA / g, grupo: "canto" }, { que: "angulo", y: Math.abs(q.y), t: D.espesor });
    }
    if (r.max > 0) {
      const s = (1000 * r.max) / Math.sin(theta) ** 2 / nodo;
      // En su comb.: la de la mayor reacción de la fila; la de cada uno no se guarda
      if (gana("strut-capacity", s / sRd)) poner({ id: "strut-capacity", descripcion: `Biela en la cabeza del micropilote (${donde}; ${placa !== undefined ? `placa de ${dec(placa, 0)} mm` : "sin placa"})`, articulo: "CE Anejo 19 §6.5.2", valor: `${dec(s)} MPa`, limite: `${dec(sRd)} MPa`, u: s / sRd, ...(i === R.maxima.micropilote ? { comb: R.maxima.comb } : {}), grupo: "placa" }, { que: "biela", y: Math.abs(q.y), t: D.espesor, R: r.max, nodo, ...(placa !== undefined ? { placa } : { perforacion }) });
      if (brazo > 0) {
        hacen = true;
        const F = (r.max * brazo) / zt;
        const u = AT > 0 ? (F * 1000) / fyt / AT : Infinity;
        if (gana("tie-steel", u)) poner({ id: "tie-steel", descripcion: `Tirante transversal de abajo, sobre el micropilote (${donde})${tr ? `: ${nT}Ø${tr.diametro}` : ": sin barras transversales"}`, articulo: "CE Anejo 19 §6.5.3", valor: `${dec((F * 1000) / fyt, 0)} mm²`, limite: `${dec(AT, 0)} mm²`, u, ...(i === R.maxima.micropilote ? { comb: R.maxima.comb } : {}), grupo: "transversal" }, { que: "tirante", y: Math.abs(q.y), t: D.espesor, R: r.max, n: nT });
      }
    }
    if (r.min < 0) {
      const T = -r.min;
      const deEl = i === R.minima.micropilote ? { comb: R.minima.comb } : {};
      if (brazo > 0) {
        const F = (T * brazo) / zt;
        const u = AS > 0 ? (F * 1000) / fyt / AS : Infinity;
        if (gana("traccion-superior", u)) poner({ id: "traccion-superior", descripcion: `Transversales de arriba, con el micropilote que tira (${donde})`, articulo: "CE Anejo 19 §6.5.3", valor: `${dec((F * 1000) / fyt, 0)} mm²`, limite: `${dec(AS, 0)} mm²`, u, ...deEl, grupo: "transversal" }, { que: "tirante", y: Math.abs(q.y), t: D.espesor, R: T, n: tr?.superior ?? 0, arriba: true });
      }
      // Los cercos a menos de h/2 a cada lado
      const Ac = (hmm * ramas * getBarArea(cercos.diametro)) / cercos.separacion;
      const u = (T * 1000) / fyt / Ac;
      if (gana("traccion-cercos", u)) poner({ id: "traccion-cercos", descripcion: `Cercos que cuelgan el micropilote que tira (los que quedan a menos de h/2 de él; ${donde})`, articulo: "CE Anejo 19 §6.5.3", valor: `${dec((T * 1000) / fyt, 0)} mm²`, limite: `${dec(Ac, 0)} mm²`, u, ...deEl, grupo: "cercos" }, { que: "cuelgue", T });
    }
  });
  if (hacen && tr) {
    const libre = (banda - nT * tr.diametro) / Math.max(1, nT - 1);
    const pide = Math.max(20, tr.diametro, ARIDO + 5);
    if (nT > 1) poner({ id: "transversal-libre", descripcion: "Distancia libre entre las barras transversales, en la banda del micropilote", articulo: "CE Anejo 19 §8.2", valor: `${dec(libre, 0)} mm`, limite: `${dec(pide, 0)} mm`, u: libre > 0 ? pide / libre : Infinity, estado: libre + 1e-6 >= pide ? "ok" : "fail", grupo: "transversal" }, { que: "libre", banda, n: nT, diametro: tr.diametro });
  }

  // ─── A lo largo: el encepado como viga ────────────────────────────────────────────────────────
  const [AI, ASu] = [inf.n * getBarArea(inf.diametro), sup.n * getBarArea(sup.diametro)];
  const tor = torsionRC({ b: bmm, h: hmm, fck: d.fck, fyk: d.fyk, cPrima: d.recubrimiento + cercos.diametro + Math.max(inf.diametro, sup.diametro) / 2 });
  const T = R.torsor;
  const FT = tor && T.valor > 0 ? traccionTorsion(tor, T.valor) / 2000 : 0;
  const w = pesoCorrido(b, h, D.espesor, d.tierras, d.pesoEspecifico);
  const cap2 = (As: number, dd: number) => momentoResistente(As, bmm, dd, conc.fcd, fyd);
  const [mi, ms] = [cap2(AI, di), cap2(ASu, ds)];
  // La capacidad como fuerza: así el tirante y la torsión se suman
  const [FI, FS] = [(AI * fyd) / 1000, (ASu * fyd) / 1000];
  const [zi, zs] = [mi.MRd > 0 ? mi.MRd / FI : 0.9e-3 * di, ms.MRd > 0 ? ms.MRd / FS : 0.9e-3 * ds];
  const Asw = (ramas * getBarArea(cercos.diametro)) / cercos.separacion;
  const V0 = calcRcShear({ b: bmm, d: Math.min(di, ds), As: Math.min(AI, ASu), fck: d.fck, fcd: conc.fcd, fyd, Asw, hasStirrups: true });
  if (mi.sobrearmada || ms.sobrearmada) poner({ id: "sobrearmada", descripcion: "La sección a lo largo está sobrearmada: hace falta más canto", articulo: "CE Anejo 19 §6.1", u: Infinity, estado: "fail", grupo: "canto" }, { que: "texto" });
  for (const v of vanosCorrido(D, p)) {
    const l = v.hasta - v.desde;
    const donde = v.vuelo ? `vuelo de ${m2(l)} m, a ${m2(v.desde)} m del inicio del muro` : `vano de ${m2(l)} m, a ${m2(v.desde)} m del inicio del muro`;
    for (const c of v.partes) {
      const g = pesoCarga(c.situacion);
      let M = 0;
      for (let i = 0; i < (v.vuelo ? 1 : PARTES - 1); i++) M = Math.max(M, abs(c, i));
      const M0 = M;
      M += (g * w * l * l) / (v.vuelo ? 2 : 8);
      const tira = Math.max(0, mayor(c, PARTES + 1));
      // Un vuelo sólo tracciona una cara, pero el muro puede empujar o tirar: arma las dos
      const ui = (M / zi + tira + FT) / FI;
      const us = (M / zs + FT) / FS;
      const Vm = v.vuelo ? abs(c, PARTES - 1) : Math.max(abs(c, PARTES - 1), abs(c, PARTES));
      const largo = (cual: "inferior" | "superior" | "cercos" | "biela"): OrigenCorrido => ({ que: "largo", cual, M: M0, V: Vm, g, w, l, vuelo: v.vuelo, tira, T: T.valor, tor, b });
      const texto = (F: number, t: number) => `M/z${t > 0 ? " + T" : ""}${FT ? " + torsión" : ""} = ${dec(F, 0)} kN (M = ${dec(M)} kN·m)`;
      if (gana("largo-inferior", ui)) poner({ id: "largo-inferior", descripcion: `Barras de abajo a lo largo: el encepado como viga entre micropilotes (${donde})${tira > 0.5 ? ", con el tirante de la base" : ""}`, articulo: "CE Anejo 19 §6.1", valor: texto(ui * FI, tira), limite: `As·fyd = ${dec(FI, 0)} kN`, u: ui, comb: c.comb, grupo: "inferior" }, largo("inferior"));
      if (gana("largo-superior", us)) poner({ id: "largo-superior", descripcion: `Barras de arriba a lo largo: el encepado como viga, sobre los micropilotes (${donde})`, articulo: "CE Anejo 19 §6.1", valor: texto(us * FS, 0), limite: `As·fyd = ${dec(FS, 0)} kN`, u: us, comb: c.comb, grupo: "superior" }, largo("superior"));
      const V = v.vuelo ? Vm + g * w * l : 1.25 * (Vm + (g * w * l) / 2);
      const pide = (V * 1000) / (0.9 * Math.min(di, ds) * fyd * 2) / ramas + (tor && T.valor > 0 ? cercoTorsion(tor, T.valor) : 0);
      const uc = pide / (Asw / ramas);
      if (gana("largo-cercos", uc)) poner({ id: "largo-cercos", descripcion: `Cercos: el cortante a lo largo${T.valor > 0 ? " y la torsión" : ""} (${donde})`, articulo: "CE Anejo 19 §6.2.3 y §6.3", valor: `V = ${dec(V)} kN${T.valor > 0 ? `, T = ${dec(T.valor)} kN·m` : ""}`, limite: `${dec(1000 * pide, 0)} de ${dec((1000 * Asw) / ramas, 0)} mm²/m por rama`, u: uc, comb: c.comb, grupo: "cercos" }, largo("cercos"));
      const ub = V / V0.VRdmax + (T.valor > 0 ? (tor ? T.valor / tor.TRdMax : Infinity) : 0);
      if (gana("largo-biela", ub)) poner({ id: "largo-biela", descripcion: `Biela de hormigón del cortante a lo largo${T.valor > 0 ? " y de la torsión" : ""} (${donde})`, articulo: "CE Anejo 19 §6.2.3 y §6.3.2(4)", valor: `V = ${dec(V)} kN${T.valor > 0 ? `, T = ${dec(T.valor)} kN·m` : ""}`, limite: `VRd,máx = ${dec(V0.VRdmax, 0)} kN${tor && T.valor > 0 ? `, TRd,máx = ${dec(tor.TRdMax, 0)} kN·m` : ""}`, u: ub, comb: c.comb, grupo: "canto" }, largo("biela"));
    }
  }

  // ─── Las reglas de armado ─────────────────────────────────────────────────────────────────────
  const regla = (id: string, descripcion: string, articulo: string, hay: number, pide: number, unidad: string, grupo: FilaEncepado["grupo"], mayorEs: boolean, origen: OrigenCorrido) => {
    const u = mayorEs ? (hay > 0 ? pide / hay : Infinity) : hay / pide;
    poner({ id, descripcion, articulo, valor: `${dec(hay, 0)} ${unidad}`, limite: `${dec(pide, 0)} ${unidad}`, u, estado: u <= 1 + 1e-9 ? "ok" : "fail", grupo }, origen);
  };
  const asMin = asMinRectangular(bmm, hmm, conc.fctm, fyd);
  regla("minima-inferior", "Cuantía mínima de las barras de abajo", "CE Anejo 19 §9.2.1.1 (9.1)", AI, asMin, "mm²", "inferior", true, { que: "minima", barras: inf, b });
  regla("minima-superior", "Cuantía mínima de las barras de arriba", "CE Anejo 19 §9.2.1.1 (9.1)", ASu, asMin, "mm²", "superior", true, { que: "minima", barras: sup, b });
  // EHE-08 58.4.1.2.1.2: el 4 ‰ en cercos y en las caras, con h/2 de ancho como mucho (el encepado de una fila)
  const bRef = Math.min(bmm, hmm / 2);
  regla("stirrups-v", `Cercos verticales: 0,4 % de un ancho de ${dec(bRef, 0)} mm`, "EHE-08 58.4.1.2.1.2", 1000 * Asw, 4 * bRef, "mm²/m", "cercos", true, { que: "cuatro", cercos: true, b });
  regla("face-steel-h", `Horizontales de las dos caras: 0,4 % de un ancho de ${dec(bRef, 0)} mm`, "EHE-08 58.4.1.2.1.2", (2000 * getBarArea(caras.diametro)) / caras.separacion, 4 * bRef, "mm²/m", "caras", true, { que: "cuatro", cercos: false, b });
  const util = bmm - 2 * (d.recubrimiento + cercos.diametro);
  for (const [k, que, x] of [["inferior", "abajo", inf], ["superior", "arriba", sup]] as const) {
    const eje = (util - x.diametro) / (x.n - 1);
    regla(`separacion-${k}`, `Separación de las barras de ${que}`, "CE Anejo 19 §9.3.1.1", eje, 300, "mm", k, false, { que: "barras", barras: x, util });
    regla(`libre-${k}`, `Distancia libre entre las barras de ${que}`, "CE Anejo 19 §8.2", eje - x.diametro, Math.max(20, x.diametro, ARIDO + 5), "mm", k, true, { que: "barras", barras: x, util, libre: true });
  }
  regla("separacion-cercos", "Separación de los cercos", "CE Anejo 19 §9.2.2(6)", cercos.separacion, Math.min(300, 0.75 * Math.min(di, ds)), "mm", "cercos", false, { que: "cercos", s: cercos.separacion, tope: 300, d: Math.min(di, ds) });
  regla("separacion-ramas", "Separación entre las ramas de los cercos", "CE Anejo 19 §9.2.2(8)", util / (ramas - 1), Math.min(600, 0.75 * Math.min(di, ds)), "mm", "cercos", false, { que: "cercos", s: util / (ramas - 1), tope: 600, d: Math.min(di, ds) });
  regla("separacion-caras", "Separación de las horizontales de las caras", "CE Anejo 19 §9.3.1.1", caras.separacion, 300, "mm", "caras", false, { que: "caras" });
  // Los anclajes, con patilla (rama horizontal y vertical), como `pileCap.ts`
  const fbd = 2.25 * ((0.7 * conc.fctm) / 1.5);
  const ancla = (id: string, que: string, phi: number, hueco: number, usado: number, grupo: FilaEncepado["grupo"]) => {
    const lb = (phi / 4) * (fyd / fbd);
    const pide = Math.max(alfaPatilla(hueco / 2, phi) * lb * Math.min(1, usado), 0.3 * lb, 10 * phi, 100);
    regla(id, `Anclaje con patilla de ${que}`, "CE Anejo 19 §8.4", 1000 * p.borde - d.recubrimiento + hmm - 2 * d.recubrimiento, pide, "mm", grupo, true, { que: "anclaje", phi, usado: Math.min(1, usado), borde: p.borde, hueco });
  };
  if (tr && hacen) ancla("anclaje-transversal", "las transversales", tr.diametro, nT > 1 ? (banda - nT * tr.diametro) / (nT - 1) : 2 * d.recubrimiento, filas.get("tie-steel")?.aprovechamiento ?? 1, "canto");
  // (la peor de las dos caras; la barra de la esquina, a su recubrimiento de lado; lo arregla una barra más fina)
  if (p.sale[0] || p.sale[1]) {
    const hueco = (x: { n: number; diametro: number }) => Math.min((util - x.n * x.diametro) / (x.n - 1), 2 * (d.recubrimiento + cercos.diametro));
    const lb = (x: { n: number; diametro: number }) => alfaPatilla(hueco(x) / 2, x.diametro) * x.diametro;
    const x = lb(inf) >= lb(sup) ? inf : sup;
    ancla("anclaje-largo", "las barras a lo largo en el extremo del muro", x.diametro, hueco(x), 1, x === inf ? "inferior" : "superior");
  }
  if (R.solera && R.solera.valor > 0.05) poner({ id: "solera", descripcion: "El empuje en la base del muro, que se lleva la solera: no se comprueba aquí", articulo: "—", valor: `${dec(R.solera.valor)} kN/m`, u: 0, estado: "neutral", comb: R.solera.comb, informativa: true, grupo: "planta" }, { que: "texto" });
  if (R.tirante && R.tirante.valor > 0.05) poner({ id: "tirante-forjado", descripcion: "El forjado que sujeta el muro, como tirante del par que una fila no equilibra: no se comprueba aquí", articulo: "—", valor: `${dec(R.tirante.valor)} kN/m`, u: 0, estado: "neutral", comb: R.tirante.comb, informativa: true, grupo: "muro" }, { que: "texto" });
  return fin();
}

export type { Situacion };
