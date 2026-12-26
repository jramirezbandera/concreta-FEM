/**
 * Fase EP (`docs/fem3d/encepados.md` §7): comprobar el encepado de micropilotes de un pilar.
 *
 * - **Lo que lleva cada micropilote, aquí:** de la reacción de la base del pilar, caso base a caso base,
 *   R = N/n + My·x/Σx² − Mx·y/Σy² en la cara inferior del encepado (con H·h), y combinada después: con el
 *   sismo del programa, una sola amplitud por micropilote (VS-o). Más su parte del peso del encepado y de
 *   sus tierras (1,35 en las persistentes y 1 en las demás; 0,8 y 1 si alivian una tracción).
 * - **El hormigón,** con el módulo de encepados de Concreta (`calcPileCap`): bielas y tirantes, nudos,
 *   mínimos, separaciones y anclaje. Sus filas sólo dependen de la mayor reacción (la biela y los
 *   tirantes) y del axil del pilar (el nudo de debajo y los cercos), así que se le da de una vez la mayor
 *   de cada uno, con su combinación.
 * - **Propio:** el micropilote frente a su reacción, a compresión y a tracción; la fuerza horizontal en su
 *   cabeza; la armadura de arriba y los cercos con la tracción; el espesor de la placa, como información; y
 *   con dos micropilotes, el momento de lado, que no lo aguantan (`Transversal`): lo lleva una viga.
 *
 * Lo que no se comprueba no sale nunca como «cumple»: va a `pendientes`.
 */
import { apuntar } from "../origenFila.ts";
import { pileCapDefaults, type PileCapInputs } from "../concreta/data/defaults.ts";
import { calcPileCap, type PileCapResult } from "../concreta/lib/calculations/pileCap.ts";
import { getBarArea } from "../concreta/data/rebar.ts";
import { GAMMA_S } from "../concreta/data/factors.ts";
import { toStatus, type CheckRow, type CheckStatus } from "../concreta/lib/calculations/types.ts";
import type { EncepadoCompleto, MicropiloteProyecto, NumeroMicropilotes } from "../armadoEncepados.ts";
import { posicionesMicropilotes } from "../armadoEncepados.ts";
import type { DemandasZapata, ValoresCombinacion } from "../demandas/zapatas.ts";
import { capacidadMicropilote, horizontalMicropilote, type Capacidad, type ObraMicropilotes } from "../micropilotes.ts";
import { espesorNecesario } from "../placas.ts";
import { limiteDe, valorDe } from "./zapatas.ts";

/** Lo que hay que cambiar si una fila falla. */
export type GrupoEncepado = "planta" | "canto" | "placa" | "micropilote" | "hormigon" | "muro" | "transversal" | "inferior" | "superior" | "cercos" | "caras" | "malla" | "viga";

export interface FilaEncepado {
  id: string;
  descripcion: string;
  articulo: string;
  aprovechamiento: number;
  estado: CheckStatus;
  comb?: string;
  valor?: string;
  limite?: string;
  informativa?: true;
  grupo: GrupoEncepado;
}

/** Lo que no es del encepado: el hormigón, el acero, el recubrimiento y sus tierras. */
export interface DatosEncepado {
  fck: number;
  fyk: number;
  /** mm. */
  recubrimiento: number;
  /** m y kN/m³. */
  tierras: number;
  pesoEspecifico: number;
}

/** El momento de lado de un encepado de dos, kN·m: positivo, el que levanta su lado `hacia`. */
export interface Transversal {
  /** Perpendicular a la fila, en los ejes de la sección del pilar. */
  hacia: [number, number];
  /** m: lo que se puede desviar la fila en obra (DB SE-C 5.4.3), con el axil: va en los dos sentidos. */
  tolerancia: number;
  elu: { comb: string; situacion: string; max: number; min: number }[];
  cp: { comb: string; situacion: string; max: number; min: number }[];
}

export interface Reaccion {
  valor: number;
  comb: string;
  micropilote: number;
}

export interface ComprobacionEncepado {
  cumple: boolean;
  filas: FilaEncepado[];
  pendientes: { motivo: string }[];
  /** kN de cálculo, con el peso: la mayor (comprime) y la menor (negativa, tira) de cada micropilote, y las de todos. */
  micropilotes: { x: number; y: number; max: number; min: number }[];
  maxima?: Reaccion;
  minima?: Reaccion;
  capacidad?: Capacidad;
  transversal?: Transversal;
  /** Del módulo, m: la planta del encepado respecto al eje del pilar (ejes de su sección) y sus lados. */
  contorno: [number, number][];
  lados: [number, number];
  /** kN. */
  peso: number;
  resultado?: PileCapResult;
}

/** DB SE-C 5.4.3(1): la desviación en planta de un pilote, la mayor del 15 % de su diámetro y 5 cm. */
export const tolerancia = (perforacion: number): number => Math.max(0.05, (0.15 * perforacion) / 1000);
/** DB SE-C 5.3.1(4): por debajo de esta parte de la vertical, la horizontal no se comprueba. */
export const PARTE_HORIZONTAL = 0.1;

/** Tamaño máximo del árido, mm. */
const ARIDO = 20;

const persistente = (s: string) => s === "ELU-PT";
/** Lo del peso propio en la situación: si carga y si alivia (DB SE tabla 4.1). */
export const pesoCarga = (s: string) => (persistente(s) ? 1.35 : 1);
export const pesoAlivia = (s: string) => (persistente(s) ? 0.8 : 1);

const dec = (x: number, n = 1) => x.toFixed(n).replace(".", ",");

/** Los micropilotes con sus coeficientes: R = N/n + kx·My − ky·Mx + kh·(…). */
function reparto(e: { n: NumeroMicropilotes; separacion: number; separacionX?: number; giro?: 0 | 90 }) {
  const p = posicionesMicropilotes(e);
  const [sx, sy] = [p.reduce((s, q) => s + q[0] * q[0], 0), p.reduce((s, q) => s + q[1] * q[1], 0)];
  return { p, kx: p.map((q) => (sx > 1e-9 ? q[0] / sx : 0)), ky: p.map((q) => (sy > 1e-9 ? q[1] / sy : 0)), rmax: Math.max(...p.map((q) => Math.hypot(q[0], q[1]))), sr: sx + sy };
}

/** La entrada del módulo con la geometría, los materiales y el armado (sin esfuerzos). */
export function entradaEncepado(D: Pick<DemandasZapata, "circular" | "cx" | "cy">, e: EncepadoCompleto, placa: number | undefined, perforacion: number, d: DatosEncepado): PileCapInputs {
  // El pilar circular, como el cuadrado de su perímetro (el de las zapatas): menos área y más brazo
  const [cx, cy] = D.circular ? [(Math.PI * D.cx) / 4, (Math.PI * D.cx) / 4] : [D.cx, D.cy];
  const [bc, hc] = e.giro === 90 ? [cy, cx] : [cx, cy];
  return {
    ...pileCapDefaults,
    title: "",
    n: e.n,
    d_p: perforacion,
    plate_on: placa !== undefined,
    plate_shape: "cuad",
    d_plate: placa ?? 0,
    s: 1000 * e.separacion,
    s_x: 1000 * (e.separacionX ?? e.separacion),
    h_enc: 1000 * e.h,
    dims_auto: true,
    b_col: 1000 * bc,
    h_col: 1000 * hc,
    fck: d.fck,
    fyk: d.fyk,
    cover: d.recubrimiento,
    phi_tie: e.inferior.diametro,
    bars_auto: false,
    n_bar_x: e.inferior.nx,
    n_bar_y: e.inferior.ny ?? e.inferior.nx,
    phi_top: e.superior.diametro,
    n_top: e.superior.n,
    phi_cv: e.cercos.diametro,
    s_cv: e.cercos.separacion,
    n_cv: e.cercos.ramas ?? 2,
    phi_ch: e.caras.diametro,
    s_ch: e.caras.separacion,
    phi_g: e.malla.diametro,
    s_g: e.malla.separacion,
    N_Ed: 1,
    Mx_Ed: 0,
    My_Ed: 0,
    R_adm: 1,
  };
}

/** La planta de un encepado respecto al eje del pilar (en los ejes de su sección), m, sin su armado; null si no cabe. */
export function plantaEncepado(D: Pick<DemandasZapata, "circular" | "cx" | "cy">, e: Pick<EncepadoCompleto, "n" | "separacion" | "separacionX" | "giro" | "h">, placa: number | undefined, perforacion: number): [number, number][] | null {
  const b = { diametro: 12, separacion: 200 };
  const r = calcPileCap(entradaEncepado(D, { ...e, inferior: { diametro: 12, nx: 5, ny: 5 }, superior: { diametro: 12, n: 2 }, cercos: b, caras: b, malla: b }, placa, perforacion, { fck: 25, fyk: 500, recubrimiento: 50, tierras: 0, pesoEspecifico: 18 }));
  return r.outline.length ? r.outline.map((p) => (e.giro === 90 ? [-p.y / 1000, p.x / 1000] : [p.x / 1000, p.y / 1000])) : null;
}

/** El momento My (kN·m) con el que la mayor reacción del módulo es `R` con el axil N; 0 si ya la pasa. */
function momentoPara(r: PileCapResult, N: number, R: number, n: number): number {
  const x = Math.max(...r.pilePos.map((p) => p.x));
  const s = r.pilePos.reduce((t, p) => t + p.x * p.x, 0);
  return Math.max(0, ((R - (N + 1.35 * r.W_cap) / n) * s) / (1000 * x));
}

export const GRUPO_FILA: Record<string, GrupoEncepado> = {
  spacing: "planta",
  "edge-distance": "planta",
  "cap-depth": "canto",
  rigidity: "canto",
  "strut-angle": "canto",
  "strut-capacity": "placa",
  "node-column": "hormigon",
  anchorage: "canto",
  "top-steel": "superior",
  "stirrups-v": "cercos",
  "face-steel-h": "caras",
  "grid-h": "malla",
  "min-ratio": "malla",
  "face-spacing": "malla",
};
/** Las que no se toman: las del micropilote, con el tirante de arriba si tira, son de aquí, y las informativas del módulo, también. */
const FUERA = new Set(["pile-react-max", "pile-react-tension", "plate-info", "secondary-info", "scope-cargas", "top-tie"]);
/** Lo que depende del axil del pilar; lo demás, de la mayor reacción. */
const DEL_AXIL = new Set(["node-column"]);

export interface Contexto {
  O: ObraMicropilotes;
  micropilote: MicropiloteProyecto | undefined;
  /** Lo que resiste con su cabeza en una cota; si se da, no se calcula. */
  capacidad?: (z: number) => Capacidad | { motivo: string };
}

/** Lo ya combinado de cada pilar, por geometría: al proponer, el mismo encepado se prueba con muchos armados y placas. */
const REACCIONES = new WeakMap<DemandasZapata, Map<string, ReturnType<typeof calcularReacciones>>>();

/** Las reacciones de cálculo, el axil y lo horizontal, sin el armado: lo que decide cuántos micropilotes van. */
export function reaccionesEncepado(D: DemandasZapata, e: { n: NumeroMicropilotes; separacion: number; separacionX?: number; giro?: 0 | 90; h: number }, peso: number): ReturnType<typeof calcularReacciones> {
  const m = REACCIONES.get(D) ?? new Map<string, ReturnType<typeof calcularReacciones>>();
  if (!m.size) REACCIONES.set(D, m);
  const k = `${e.n}|${e.separacion}|${e.separacionX ?? ""}|${e.giro ?? 0}|${e.h}|${peso}`;
  let v = m.get(k);
  if (!v) m.set(k, (v = calcularReacciones(D, e, peso)));
  return v;
}

function calcularReacciones(D: DemandasZapata, e: { n: NumeroMicropilotes; separacion: number; separacionX?: number; giro?: 0 | 90; h: number }, peso: number) {
  const { p, kx, ky, rmax, sr } = reparto(e);
  const v = D.porCaso!(e.h);
  const nb = v.length / 6;
  const esc = (f: (k: number) => number): ValoresCombinacion[] => D.combinarEscalar!(Float64Array.from({ length: nb }, (_, k) => f(k))).elu;
  let maxima: Reaccion = { valor: -Infinity, comb: "", micropilote: 0 };
  let minima: Reaccion = { valor: Infinity, comb: "", micropilote: 0 };
  /** La mayor de cada combinación (sin peso las tracciones no cuentan aquí): con ella se mira la horizontal. */
  const porComb = new Map<string, number>();
  const micropilotes = p.map(([x, y], i) => {
    let [mx, mn] = [-Infinity, Infinity];
    for (const c of esc((k) => v[6 * k + 2]! / e.n + kx[i]! * v[6 * k + 4]! - ky[i]! * v[6 * k + 3]!)) {
      const M = Math.max(...c.valores) + (pesoCarga(c.situacion) * peso) / e.n;
      const m = Math.min(...c.valores) + (pesoAlivia(c.situacion) * peso) / e.n;
      if (M > mx) mx = M;
      if (m < mn) mn = m;
      if (M > maxima.valor) maxima = { valor: M, comb: c.comb, micropilote: i };
      if (m < minima.valor) minima = { valor: m, comb: c.comb, micropilote: i };
      porComb.set(c.comb, Math.max(porComb.get(c.comb) ?? -Infinity, M));
    }
    return { x, y, max: mx, min: mn };
  });
  const N = esc((k) => v[6 * k + 2]!);
  const [Hx, Hy, Mz] = [0, 1, 5].map((j) => esc((k) => v[6 * k + j]!));
  const abs = (c: ValoresCombinacion) => Math.max(...c.valores.map(Math.abs));
  /** En la cabeza de un micropilote: H/n y el par alrededor de la vertical. */
  const horizontales = N.map((c, j) => ({ comb: c.comb, V: Math.hypot(abs(Hx![j]!), abs(Hy![j]!)) / e.n + (abs(Mz![j]!) * rmax) / sr, Nmin: Math.min(...c.valores) / e.n, Nmax: porComb.get(c.comb) ?? 0 }));
  let axil = { valor: -Infinity, comb: "" };
  for (const c of N) for (const x of c.valores) if (x > axil.valor) axil = { valor: x, comb: c.comb };
  return { micropilotes, maxima, minima, axil, horizontales };
}

/** El momento de lado de un encepado de dos, con la desviación admitida de la fila. */
export function transversalDe(D: DemandasZapata, e: { giro?: 0 | 90; h: number }, perforacion: number): Transversal {
  const m = LADO.get(D) ?? new Map<string, Transversal>();
  if (!m.size) LADO.set(D, m);
  const k = `${e.giro ?? 0}|${e.h}|${perforacion}`;
  let r = m.get(k);
  if (!r) m.set(k, (r = calcularTransversal(D, e, perforacion)));
  return r;
}
const LADO = new WeakMap<DemandasZapata, Map<string, Transversal>>();

function calcularTransversal(D: DemandasZapata, e: { giro?: 0 | 90; h: number }, perforacion: number): Transversal {
  const v = D.porCaso!(e.h);
  const nb = v.length / 6;
  const [j, signo] = e.giro === 90 ? [4, -1] : [3, 1];
  const t = tolerancia(perforacion);
  const con = (s: 1 | -1) => D.combinarEscalar!(Float64Array.from({ length: nb }, (_, k) => signo * v[6 * k + j]! + s * t * v[6 * k + 2]!));
  const [a, b] = [con(1), con(-1)];
  const lista = (g: "elu" | "cp") => a[g].map((c, i) => ({ comb: c.comb, situacion: c.situacion, max: Math.max(...c.valores, ...b[g][i]!.valores), min: Math.min(...c.valores, ...b[g][i]!.valores) }));
  return { hacia: e.giro === 90 ? [1, 0] : [0, 1], tolerancia: t, elu: lista("elu"), cp: lista("cp") };
}

const vacia = (motivo: string): ComprobacionEncepado => ({ cumple: false, filas: [], pendientes: [{ motivo }], micropilotes: [], contorno: [], lados: [0, 0], peso: 0 });

/** Lo que llega a los micropilotes de un encepado: la mayor y la menor reacción, y lo horizontal en una cabeza por combinación. */
export interface ReaccionesMicropilotes {
  maxima: Reaccion;
  minima: Reaccion;
  horizontales: readonly { comb: string; V: number; Nmin: number; Nmax: number }[];
}

export type PonerFila = (f: Omit<FilaEncepado, "estado" | "aprovechamiento"> & { u: number; estado?: CheckStatus }, origen?: OrigenMicropilote) => void;
/** JU5: con qué se ha sacado una fila de los micropilotes (`justificar/encepados.ts`). */
export type OrigenMicropilote =
  | { que: "compresion"; R: Reaccion; cap: Capacidad }
  | { que: "traccion"; R: Reaccion; cap: Capacidad }
  | { que: "horizontal"; V: number; tope: number }
  | { que: "horizontal-tubo"; h: NonNullable<ReturnType<typeof horizontalMicropilote>> }
  | { que: "horizontal-terreno"; h: NonNullable<ReturnType<typeof horizontalMicropilote>> }
  | { que: "horizontal-poca"; V: number };

/** El micropilote frente a su reacción (a compresión y a tracción) y la fuerza horizontal en su cabeza, que va en la cota z: también la de los encepados corridos. */
export function comprobarMicropilotes(R: ReaccionesMicropilotes, z: number, cx: Contexto, poner: PonerFila, pendientes: { motivo: string }[]): Capacidad | { motivo: string } {
  const { O } = cx;
  // ─── El micropilote ───────────────────────────────────────────────────────────────────────────
  const cap = cx.capacidad ? cx.capacidad(z) : capacidadMicropilote(O, cx.micropilote?.tubo, cx.micropilote?.longitud, z);
  const conTope = !!O.datos.tope;
  const art = conTope ? "—" : "Guía de Fomento 2005, micropilotes";
  if ("motivo" in cap) pendientes.push({ motivo: cap.motivo });
  else {
    poner({ id: "micropilote-compresion", descripcion: `Micropilote más cargado, a compresión (manda ${cap.manda.compresion})`, articulo: art, valor: `${dec(R.maxima.valor)} kN`, limite: `${dec(cap.compresion)} kN`, u: cap.compresion > 0 ? Math.max(0, R.maxima.valor) / cap.compresion : Infinity, comb: R.maxima.comb, grupo: "micropilote" }, { que: "compresion", R: R.maxima, cap });
    if (R.minima.valor < 0) {
      if (cap.traccion === null) pendientes.push({ motivo: `un micropilote tira ${dec(-R.minima.valor)} kN (${R.minima.comb}) y no se sabe lo que resiste a tracción (obra.micropilotes.tope.traccion)` });
      else poner({ id: "micropilote-traccion", descripcion: `Micropilote que más tira (manda ${cap.manda.traccion})`, articulo: art, valor: `${dec(-R.minima.valor)} kN`, limite: `${dec(cap.traccion)} kN`, u: cap.traccion > 0 ? -R.minima.valor / cap.traccion : Infinity, comb: R.minima.comb, grupo: "micropilote" }, { que: "traccion", R: R.minima, cap });
    }
  }

  // ─── La fuerza horizontal en su cabeza ────────────────────────────────────────────────────────
  const peorH = R.horizontales.reduce((m, h) => (h.V > m.V ? h : m), { comb: "", V: 0, Nmin: 0, Nmax: 0 });
  const arriba = R.horizontales.filter((h) => h.V > PARTE_HORIZONTAL * Math.max(0, h.Nmin) + 1e-9);
  if (peorH.V > 0) {
    const tope = O.datos.tope?.horizontal;
    if (conTope && tope !== undefined) poner({ id: "horizontal", descripcion: "Fuerza horizontal en la cabeza de un micropilote", articulo: "DB SE-C 5.3.6", valor: `${dec(peorH.V)} kN`, limite: `${dec(tope)} kN`, u: tope > 0 ? peorH.V / tope : Infinity, comb: peorH.comb, grupo: "micropilote" }, { que: "horizontal", V: peorH.V, tope });
    else {
      let peor: { r: NonNullable<ReturnType<typeof horizontalMicropilote>>; comb: string } | null = null;
      let sin = conTope || !cx.micropilote?.tubo || cx.micropilote.longitud === undefined;
      if (!sin)
        // Sólo las que otra no cubre (más V y más N a la vez)
        for (const h of R.horizontales.filter((h, i, l) => h.V > 0 && !l.some((o, j) => j !== i && o.V >= h.V && o.Nmax >= h.Nmax && (o.V > h.V || o.Nmax > h.Nmax || j < i)))) {
          const r = horizontalMicropilote(O, cx.micropilote!.tubo!, cx.micropilote!.longitud!, z, h.Nmax, h.V);
          if (!r) {
            sin = true;
            break;
          }
          if (!peor || r.aprovechamiento > peor.r.aprovechamiento) peor = { r, comb: h.comb };
        }
      if (!sin && peor) poner({ id: "horizontal", descripcion: `Fuerza horizontal en la cabeza de un micropilote: flexión del tubo (${dec(peor.r.V)} kN con ${dec(peor.r.Lef, 2)} m hasta el empotramiento ficticio)`, articulo: "Guía de Fomento 2005, 3.7", valor: `${dec(peor.r.M)} kN·m`, limite: `${dec(peor.r.MRd)} kN·m`, u: peor.r.aprovechamiento, comb: peor.comb, grupo: "micropilote" }, { que: "horizontal-tubo", h: peor.r });
      else if (arriba.length) {
        const a = arriba.reduce((m, h) => (h.V > m.V ? h : m));
        pendientes.push({ motivo: `la fuerza horizontal en la cabeza de un micropilote (${dec(a.V)} kN, ${a.comb}) pasa del 10 % de su vertical y no se puede comprobar: falta ${conTope ? "lo que resiste a fuerza horizontal (obra.micropilotes.tope.horizontal)" : "el módulo de deformación de las capas (E en obra.terreno.capas)"}` });
      } else poner({ id: "horizontal", descripcion: "Fuerza horizontal en la cabeza de un micropilote: no pasa del 10 % de su vertical, no hay que comprobarla", articulo: "DB SE-C 5.3.1(4)", valor: `${dec(peorH.V)} kN`, u: 0, estado: "neutral", comb: peorH.comb, informativa: true, grupo: "micropilote" }, { que: "horizontal-poca", V: peorH.V });
      // Y el terreno junto a la cabeza (Broms): no depende del axil, manda la mayor de las que hay que comprobar
      if (!sin && arriba.length) {
        const a = arriba.reduce((m, h) => (h.V > m.V ? h : m));
        const h = horizontalMicropilote(O, cx.micropilote!.tubo!, cx.micropilote!.longitud!, z, a.Nmax, a.V)!;
        const t = h.terreno;
        if ("Rhd" in t) poner({ id: "horizontal-terreno", descripcion: `Rotura horizontal del terreno junto a la cabeza (${O.capas![t.capa]!.nombre ?? `capa ${t.capa + 1}`}, con la cabeza libre)`, articulo: "Guía de Fomento 2005, 3.5 (Broms, FH = 2)", valor: `${dec(a.V)} kN`, limite: `${dec(t.Rhd)} kN`, u: t.Rhd > 0 ? a.V / t.Rhd : Infinity, comb: a.comb, grupo: "micropilote" }, { que: "horizontal-terreno", h });
        else poner({ id: "horizontal-terreno", descripcion: `Rotura horizontal del terreno junto a la cabeza: sin comprobar, falta ${t.falta}`, articulo: "Guía de Fomento 2005, 3.5", valor: `${dec(a.V)} kN`, u: 0, estado: "neutral", comb: a.comb, informativa: true, grupo: "micropilote" });
      }
    }
  }
  return cap;
}

/** Comprueba el encepado de un pilar con su armado y el micropilote de la obra. */
export function comprobarEncepado(D: DemandasZapata, e: EncepadoCompleto, cx: Contexto, d: DatosEncepado): ComprobacionEncepado {
  if (!D.porCaso || !D.combinarEscalar) return vacia("no hay esfuerzos por caso");
  if (!(D.cx > 0 && D.cy > 0)) return vacia(`la sección del pilar (${D.seccion.id}) no es rectangular, circular ni un perfil: su encepado no se comprueba`);
  const { O } = cx;
  const perforacion = O.datos.perforacion;
  const placa = cx.micropilote?.placa;
  const entrada = entradaEncepado(D, e, placa, perforacion, d);
  const base = calcPileCap(entrada);
  if (!base.valid) return vacia(`el encepado no vale: ${base.error ?? "geometría imposible"}`);
  const giro = (x: number, y: number): [number, number] => (e.giro === 90 ? [-y / 1000, x / 1000] : [x / 1000, y / 1000]);
  const contorno = base.outline.map((p) => giro(p.x, p.y));
  const lados: [number, number] = e.giro === 90 ? [base.L_y / 1000, base.L_x / 1000] : [base.L_x / 1000, base.L_y / 1000];
  const peso = base.W_cap + (base.A_cap / 1e6) * d.tierras * d.pesoEspecifico;
  const R = reaccionesEncepado(D, e, peso);
  const pendientes: { motivo: string }[] = [];
  const filas: FilaEncepado[] = [];
  const comun = { micropilotes: R.micropilotes, maxima: R.maxima, minima: R.minima, contorno, lados, peso };
  if (!R.micropilotes.length || !Number.isFinite(R.maxima.valor)) return { ...vacia("no hay combinaciones de ELU"), ...comun };
  const poner: PonerFila = (f, origen) => {
    const { u, estado, ...resto } = f;
    const x: FilaEncepado = { ...resto, aprovechamiento: u, estado: estado ?? toStatus(u) };
    if (origen) apuntar(x, origen);
    filas.push(x);
  };

  // ─── El micropilote y la fuerza horizontal en su cabeza ───────────────────────────────────────
  const cap = comprobarMicropilotes(R, D.punto[2]! - e.h, cx, poner, pendientes);

  // ─── El hormigón, con el módulo ───────────────────────────────────────────────────────────────
  let resultado = base;
  if (!(R.axil.valor > 0) || !(R.maxima.valor > 0)) pendientes.push({ motivo: "el pilar tira del encepado en todas las combinaciones: sus bielas y tirantes no se comprueban" });
  else {
    const N = R.axil.valor;
    resultado = calcPileCap({ ...entrada, N_Ed: N, My_Ed: momentoPara(base, N, R.maxima.valor, e.n) });
    if (!resultado.valid) return { ...vacia(`el encepado no vale: ${resultado.error ?? ""}`), ...comun };
    for (const c of resultado.checks) {
      if (FUERA.has(c.id)) continue;
      const delTirante = /^(tie-|bar-s(pacing|ingle))/.test(c.id);
      const grupo = delTirante ? "inferior" : c.id === "face-spacing" ? grupoHueco(e) : (GRUPO_FILA[c.id] ?? "canto");
      const comb = DEL_AXIL.has(c.id) || (c.id === "stirrups-v" && e.n > 2) ? R.axil.comb : /^(strut-|tie-steel(-3p|-x|-y)?$|anchorage)/.test(c.id) ? R.maxima.comb : undefined;
      filas.push(filaDe(c, grupo, comb));
    }
    // El módulo mide la separación mínima entre ejes; el CE, entre barras
    const juntas = Math.min(resultado.s_bar_x, resultado.s_bar_y ?? Infinity) - e.inferior.diametro;
    const libre = Math.max(20, e.inferior.diametro, ARIDO + 5);
    if (juntas < 900) poner({ id: "bar-spacing-libre", descripcion: "Distancia libre entre las barras de los tirantes (árido de 20 mm)", articulo: "CE Anejo 19 §8.2", valor: `${dec(juntas, 0)} mm`, limite: `${dec(libre, 0)} mm`, u: juntas > 0 ? libre / juntas : Infinity, estado: juntas + 1e-9 >= libre ? "ok" : "fail", grupo: "inferior" });
    // Lo que tira de un micropilote: la cara de arriba y los cercos que lo cuelgan
    const T = Math.max(0, -R.minima.valor);
    if (T > 0) {
      const fyd = Math.min(d.fyk / GAMMA_S, 400);
      const [xm, ym] = [Math.max(...base.pilePos.map((p) => Math.abs(p.x))), Math.max(...base.pilePos.map((p) => Math.abs(p.y)))];
      // El mismo reparto que abajo, sin descontar el cuarto del pilar: una banda por fila, y con tres, los lados
      const brazo = e.n === 2 ? xm : e.n === 3 ? Math.hypot(...([base.pilePos[0]!.x, base.pilePos[0]!.y] as const)) / Math.sqrt(3) : Math.max(xm, ym);
      const F = (T * brazo) / resultado.z_eff;
      const As = e.superior.n * getBarArea(e.superior.diametro);
      poner({ id: "traccion-superior", descripcion: `Tirante de la cara superior con un micropilote que tira (${e.superior.n}Ø${e.superior.diametro}${e.n === 2 ? "" : " por banda"})`, articulo: "CE Anejo 19 §6.5.3", valor: `${dec((F * 1000) / fyd, 0)} mm²`, limite: `${dec(As, 0)} mm²`, u: As > 0 ? (F * 1000) / fyd / As : Infinity, comb: R.minima.comb, grupo: "superior" });
      // Los cercos a menos de h/2 del micropilote, en las bandas que llegan a él
      const largo = 500 * e.h + Math.min(500 * e.h, Math.max(0, base.e_borde - d.recubrimiento));
      const bandas = e.n === 2 ? 1 : 2;
      const Ac = (bandas * largo * (e.cercos.ramas ?? 2) * getBarArea(e.cercos.diametro)) / e.cercos.separacion;
      poner({ id: "traccion-cercos", descripcion: "Cercos que cuelgan el micropilote que tira (los que quedan a menos de h/2 de él)", articulo: "CE Anejo 19 §6.5.3", valor: `${dec((T * 1000) / fyd, 0)} mm²`, limite: `${dec(Ac, 0)} mm²`, u: (T * 1000) / fyd / Ac, comb: R.minima.comb, grupo: "cercos" });
    }
    if (placa !== undefined && cx.micropilote?.tubo) {
      // El vuelo hasta 0,8 veces el tubo, como la placa de base de un pilar tubular
      const p = (1000 * R.maxima.valor) / (placa * placa);
      let t = 10;
      for (let i = 0; i < 4; i++) t = espesorNecesario(Math.max(0, (placa - 0.8 * cx.micropilote.tubo.de) / 2), p, "S355", t);
      poner({ id: "placa-espesor", descripcion: `Espesor de la placa de cabeza de ${dec(placa, 0)} × ${dec(placa, 0)} mm si trabaja sola (S355, sobre el tubo); con cartelas, menos. Ni ellas ni la soldadura se comprueban`, articulo: "CE Anejo 26", valor: `${dec(Math.ceil(t), 0)} mm`, u: 0, estado: "neutral", comb: R.maxima.comb, informativa: true, grupo: "placa" });
    }
  }
  const transversal = e.n === 2 ? transversalDe(D, e, perforacion) : undefined;
  return { cumple: !pendientes.length && filas.every((f) => f.estado !== "fail"), filas, pendientes, ...comun, ...("motivo" in cap ? {} : { capacidad: cap }), ...(transversal ? { transversal } : {}), resultado };
}

/** El mayor hueco sin armar de las caras es de la malla, de las horizontales o de los cercos. */
const grupoHueco = (e: EncepadoCompleto): GrupoEncepado => (e.malla.separacion >= Math.max(e.caras.separacion, e.cercos.separacion) ? "malla" : e.caras.separacion >= e.cercos.separacion ? "caras" : "cercos");

function filaDe(c: CheckRow, grupo: GrupoEncepado, comb: string | undefined): FilaEncepado {
  const u = c.status === "neutral" ? 0 : Number.isFinite(c.utilization) ? c.utilization : c.status === "fail" ? Infinity : 0;
  const [valor, limite] = [valorDe(c), limiteDe(c)];
  return { id: c.id, descripcion: c.description, articulo: c.article, aprovechamiento: u, estado: c.status, ...(comb ? { comb } : {}), ...(valor ? { valor } : {}), ...(limite ? { limite } : {}), ...(c.neutral ? { informativa: true as const } : {}), grupo };
}
