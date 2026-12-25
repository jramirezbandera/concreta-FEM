/**
 * Fase IN (`docs/fem3d/incendio.md`): el resultado del incendio de una pieza, el mismo en todos los
 * materiales: hasta qué R llega, frente a la que se le pide. Va aparte del «cumple» de la estructura
 * (IN-b).
 *
 * Puro: sin IO.
 */
import { conjuntoCombinaciones, type ConjuntoCombinaciones } from "../../agente/combinaciones.ts";
import type { Consultas, Respuesta } from "../../compilador/consultas.ts";
import type { Material } from "../../compilador/fisico.ts";
import { textoProteccion, type Proteccion, type Resistencia, type TipoIncendio } from "./datos.ts";
import type { ContextoIncendio, Exigencia } from "./exigencia.ts";
import { conFilas } from "./filas.ts";
import { apuntar } from "../origenFila.ts";

export interface FilaIncendio {
  id: string;
  descripcion: string;
  articulo: string;
  /** null si falla sin cociente (no queda sección). */
  aprovechamiento: number | null;
  comb: string;
  s?: number;
}

export interface ResultadoIncendio {
  /** La que se le pide, minutos, y de dónde sale. */
  exigida: Resistencia;
  origen: Exigencia["origen"];
  nombre?: string;
  /**
   * `cumple`: llega sola. `protegida`: llega con su revestimiento. `necesita-proteccion`: no llega con lo que
   * tiene. `sin-comprobar`: no se sabe (`motivo`).
   */
  estado: "cumple" | "protegida" | "necesita-proteccion" | "sin-comprobar";
  /** La mayor R a la que llega con lo que tiene, minutos (0: ni a R 15). */
  llega?: number;
  /** En palabras: «llega sola a R 60», «necesita protección: placa de yeso de 25 mm». */
  texto: string;
  /** El revestimiento con el que se ha comprobado. */
  proteccion?: string;
  /** La comprobación que manda con la R pedida. */
  manda?: FilaIncendio;
  /** Lo que queda de la sección con la R pedida, mm (madera). */
  residual?: { b: number; h: number };
  motivo?: string;
  /** Hormigón: la sección que manda en la tabla, su ancho o espesor, la distancia al eje con sus correcciones (mm) y su μfi (tabla C.1). */
  tabla?: { b: number; eje: number; mufi?: number };
  /** Acero: la masividad (m⁻¹) con el revestimiento por el contorno o en cajón, el μfi, y el d/λp (m²K/W) que pide la tabla D.1 (null si no da valor) y el que aporta el revestimiento. */
  acero?: { masividad: number; forma: "contorno" | "cajon"; mufi: number; dLambda: number | null; aporta: number };
  /** Lo que la norma pide además y no se comprueba, o lo que no se ha contado (hormigón y acero). */
  avisos?: string[];
}

/** Cuántas piezas llegan y cuáles no, con lo que se les pide (para la CLI). */
export function resumenIncendio(xs: readonly { pieza: string; r: ResultadoIncendio }[]): { piezas: number; lleganSolas: number; protegidas: number; necesitanProteccion: { pieza: string; exigida: Resistencia; texto: string }[]; sinComprobar: { pieza: string; exigida: Resistencia; texto: string }[] } {
  const de = (e: ResultadoIncendio["estado"]) => xs.filter((x) => x.r.estado === e);
  const lista = (e: ResultadoIncendio["estado"]) => de(e).map((x) => ({ pieza: x.pieza, exigida: x.r.exigida, texto: x.r.texto }));
  return { piezas: xs.length, lleganSolas: de("cumple").length, protegidas: de("protegida").length, necesitanProteccion: lista("necesita-proteccion"), sinComprobar: lista("sin-comprobar") };
}

/** Las R que se prueban para decir hasta dónde llega una pieza, minutos. */
export const ESCALONES_R = [15, 30, 45, 60, 90, 120, 180, 240] as const;

const INCENDIO = new WeakMap<Consultas, Respuesta<ConjuntoCombinaciones>>();

/** Las combinaciones de la situación de incendio (DB SE 4.4 sin acción accidental: G + ψ1·Q1 + Σψ2·Qi). */
export function combinacionesIncendio(q: Consultas): Respuesta<ConjuntoCombinaciones> {
  let r = INCENDIO.get(q);
  if (!r) INCENDIO.set(q, (r = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: ["ELU-ACC"], incendio: true })));
  return r;
}

/** El revestimiento de una pieza: el suyo (null, ninguno) o el de su tipo en la obra. */
export function proteccionDe(c: ContextoIncendio | undefined, pieza: string, tipo: TipoIncendio): Proteccion | null {
  const suya = c?.piezas?.[pieza]?.proteccion;
  return suya !== undefined ? suya : (c?.obra?.proteccion?.[tipo] ?? null);
}

/** Lo que se pide y de dónde sale, para empezar un resultado. */
export const deExigencia = (e: Exigencia): Pick<ResultadoIncendio, "exigida" | "origen" | "nombre"> => ({ exigida: e.resistencia, origen: e.origen, ...(e.nombre !== undefined ? { nombre: e.nombre } : {}) });

export const sinComprobar = (e: Exigencia, motivo: string): ResultadoIncendio => ({ ...deExigencia(e), estado: "sin-comprobar", texto: `sin comprobar a incendio: ${motivo}`, motivo });

/** De qué sale la fila de un sistema ensayado (`justificar/incendio.ts`). */
export interface OrigenEnsayo {
  que: "fuego-ensayo";
  sistema: string;
  pide: number;
  da: number;
}

/** Una pieza cuyo revestimiento está ensayado: no se calcula nada, manda el ensayo. */
export function porEnsayo(e: Exigencia, p: Extract<Proteccion, { tipo: "ensayo" }>): ResultadoIncendio {
  const llega = p.resistencia >= e.resistencia;
  const fila = { id: "incendio/ensayo", descripcion: `Incendio, R ${e.resistencia}: lo que da el sistema ensayado`, articulo: "CTE DB SI 6, 6.1", aprovechamiento: e.resistencia / p.resistencia, estado: llega ? ("ok" as const) : ("fail" as const), valor: `R ${p.resistencia}`, limite: `≥ R ${e.resistencia}`, regla: true as const };
  apuntar(fila, { que: "fuego-ensayo", sistema: textoProteccion(p), pide: e.resistencia, da: p.resistencia } satisfies OrigenEnsayo);
  return conFilas({ ...deExigencia(e), estado: llega ? "protegida" : "necesita-proteccion", llega: p.resistencia, proteccion: textoProteccion(p), texto: llega ? `protegida según ensayo: R ${p.resistencia}` : `su sistema ensayado sólo da R ${p.resistencia}` }, [fila]);
}

/**
 * El incendio de una pieza de un material que no se comprueba (un material general, una barra de hormigón): si
 * su revestimiento está ensayado, el ensayo; si no, sin comprobar. undefined si no se le pide nada.
 */
export function incendioPendiente(e: Exigencia | null, p: Proteccion | null, m: Material): ResultadoIncendio | undefined {
  if (!e?.resistencia) return undefined;
  if (p?.tipo === "ensayo") return porEnsayo(e, p);
  return sinComprobar(e, `la resistencia al fuego ${m.tipo === "hormigon" ? "del hormigón" : `del material ${m.id}`} no se comprueba en esta pieza`);
}
