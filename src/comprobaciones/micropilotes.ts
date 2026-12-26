/**
 * Fase EP (`docs/fem3d/encepados.md` §7): lo que resiste un micropilote de la obra.
 *
 * Con el terreno por capas, el módulo de micropilotes de Concreta (la Guía de Fomento de 2005, que el DB
 * SE-C 5.1.1(3)d deja fuera de su alcance): el hundimiento por el fuste con el método empírico (rflim/Fr),
 * el tope estructural con su pandeo y, a tracción, el tubo y el arranque. Con el tope dado, ése.
 *
 * Todo se compara con las cargas mayoradas (ELU). Es lo que hace el módulo, y lo del lado seguro si el
 * hundimiento fuera con las características.
 */
import type { ObraProyecto } from "../agente/obra.ts";
import type { MicropilesInputs, SoilLayer } from "./concreta/data/defaults.ts";
import { micropilesDefaults } from "./concreta/data/defaults.ts";
import type { ConnectionType, CorrosionEnv, EffortType, ExecutionType } from "./concreta/data/micropileLookups.ts";
import { CUSTOM_TUBE_SENTINEL, MICROPILE_TUBES } from "./concreta/data/micropileTubes.ts";
import { calcMicropiles, type MicropilesResult } from "./concreta/lib/calculations/micropiles.ts";
import { FH_BROMS } from "./concreta/lib/calculations/micropilesBroms.ts";
import { apuntar } from "./origenFila.ts";
import { DATOS_MICROPILOTES, type CapaTerreno, type MicropilotesObra, type TuboMicropilote } from "./armadoEncepados.ts";

/** Los tubos que se proponen: los del catálogo, del más ligero al más pesado. */
export const TUBOS: readonly TuboMicropilote[] = [...MICROPILE_TUBES].map((t) => ({ de: t.de, e: t.e })).sort((a, b) => a.e * (a.de - a.e) - b.e * (b.de - b.e));

/** Los datos de la obra con sus valores por defecto. */
export interface ObraMicropilotes {
  datos: MicropilotesObra & Required<Pick<MicropilotesObra, "perforacion" | "acero" | "lechada" | "ejecucion" | "corrosion" | "vida" | "union">>;
  capas: readonly CapaTerreno[] | undefined;
  /** Cota de la cara de arriba de la primera capa, m. */
  cota: number;
  /** Profundidad del nivel freático desde `cota`, m; null, no hay dato. */
  nivelFreatico: number | null;
}

export function obraMicropilotes(o: ObraProyecto | undefined): ObraMicropilotes {
  const m = o?.micropilotes;
  return {
    datos: { ...DATOS_MICROPILOTES, ...m },
    capas: o?.terreno?.capas,
    cota: o?.terreno?.cota ?? 0,
    nivelFreatico: o?.terreno?.nivelFreatico ?? null,
  };
}

/** Lo que falta para poder decir lo que resiste un micropilote; null, nada. */
export const faltaTerreno = (O: ObraMicropilotes): string | null => (O.datos.tope || O.capas?.length ? null : "falta el terreno: sus capas con la resistencia límite por fuste del estudio geotécnico (obra.terreno.capas) o lo que resiste un micropilote (obra.micropilotes.tope)");

export interface Capacidad {
  /** kN, de cálculo. */
  compresion: number;
  /** null: no se sabe (el tope dado no la lleva). */
  traccion: number | null;
  /** Lo que manda en cada una. */
  manda: { compresion: string; traccion: string };
  /** Con el terreno por capas: el hundimiento, el tope estructural, el coeficiente de pandeo, y a tracción, el tubo y el arranque. */
  detalle?: { hundimiento: number; estructural: number; pandeo: number; tuboTraccion: number; arranque: number };
  /** Lo que el módulo supone o avisa del pandeo. */
  notas: string[];
}

const EJECUCION: Record<string, ExecutionType> = { lodos: "with-mud", "revestimiento-recuperable": "casing-recoverable", "camisa-perdida": "casing-lost" };
const CORROSION: Record<string, CorrosionEnv> = { natural: "natural-undisturbed", contaminado: "natural-contaminated-industrial", agresivo: "natural-aggressive-peat", relleno: "fill-non-aggressive-loose", "relleno-agresivo": "fill-aggressive-loose" };

const UNION: Record<string, ConnectionType> = { "a-tope": "flush", "sin-perdida": "designed", otra: "other" };

const estratos = (capas: readonly CapaTerreno[]): SoilLayer[] =>
  capas.map((c, i) => ({ id: i + 1, type: c.tipo === "granular" ? ("granular" as const) : ("cohesive" as const), thickness: c.espesor, gamma: 18, c: 0, phi: c.fi ?? 0, Nspt: c.nspt ?? 0, su: c.su ?? 0, rflim: c.rflim, ...(c.cu !== undefined ? { Cu: c.cu } : {}) }));

/** La profundidad que alcanzan las capas, m. */
export const profundidadCapas = (capas: readonly CapaTerreno[]): number => capas.reduce((s, c) => s + c.espesor, 0);

function entradas(O: ObraMicropilotes, tubo: TuboMicropilote, longitud: number, zCabeza: number, esfuerzo: EffortType): MicropilesInputs {
  const cabeza = O.cota - zCabeza;
  const pie = cabeza + longitud;
  // Sin dato del nivel freático, por debajo de todo (se avisa)
  const nf = O.nivelFreatico ?? 1e3;
  return {
    ...micropilesDefaults,
    topDepth: cabeza,
    toeDepth: pie,
    drillDiameter: O.datos.perforacion,
    waterTableDepth: nf,
    injectionPressure: 0,
    designLoad: 1,
    effort: esfuerzo,
    method: "empirical",
    concreteGrade: O.datos.lechada,
    tube: CUSTOM_TUBE_SENTINEL,
    customTubeDe: tubo.de,
    customTubeE: tubo.e,
    steelGrade: O.datos.acero,
    execution: EJECUCION[O.datos.ejecucion] ?? (nf < pie ? "wt-above-no-casing-no-mud" : "wt-below-no-casing-no-mud"),
    corrosionEnv: CORROSION[O.datos.corrosion]!,
    designLifeYears: O.datos.vida,
    casingLength: O.datos.camisa ?? 0,
    connection: UNION[O.datos.union]!,
    application: "new",
    duration: "long",
    crManualOverride: false,
    coverManualOverride: false,
    baseMoment: 0,
    baseShear: 0,
  };
}

/** Fr de la Guía 3.6.1 (obra permanente), y la parte del fuste que cuenta a tracción si otras combinaciones comprimen (μ, 3.6.3). */
export const FR = 1.65;
export const MU_TRACCION = 0.6;

/** El hundimiento por el fuste, exacto capa a capa; `camisa`, los primeros metros desde la cabeza sin fuste (camisa perdida). */
export function hundimientoFuste(capas: readonly CapaTerreno[], perforacion: number, cabeza: number, longitud: number, camisa = 0): number {
  let [z, R] = [0, 0];
  for (const c of capas) {
    const dz = Math.min(z + c.espesor, cabeza + longitud) - Math.max(z, cabeza + camisa, 0);
    if (dz > 0) R += (Math.PI * perforacion * dz * c.rflim) / FR;
    z += c.espesor;
  }
  return R;
}

/** JU5: con qué se ha sacado la capacidad de un micropilote (`justificar/encepados.ts`). */
export interface OrigenCapacidad {
  capas: readonly CapaTerreno[];
  perforacion: number;
  /** Profundidad de su cabeza desde la primera capa, m. */
  cabeza: number;
  longitud: number;
  /** m desde la cabeza sin fuste, con camisa perdida. */
  camisa: number;
  tubo: TuboMicropilote;
  compresion: MicropilesResult;
  traccion?: MicropilesResult;
  arranque?: number;
}

/** Los metros con camisa perdida desde la cabeza; null si los lleva y no se han dado. */
export const camisaDe = (O: ObraMicropilotes): number | null => (O.datos.ejecucion === "camisa-perdida" ? (O.datos.camisa ?? null) : 0);

/** Lo que resiste un micropilote con su cabeza (la cara inferior del encepado) en la cota `zCabeza`, m. */
export function capacidadMicropilote(O: ObraMicropilotes, tubo: TuboMicropilote | undefined, longitud: number | undefined, zCabeza: number): Capacidad | { motivo: string } {
  const tope = O.datos.tope;
  if (tope) return { compresion: tope.compresion, traccion: tope.traccion ?? null, manda: { compresion: "el tope dado", traccion: "el tope dado" }, notas: [] };
  if (!O.capas?.length) return { motivo: faltaTerreno(O)! };
  if (!tubo || longitud === undefined) return { motivo: "el micropilote de la obra no tiene su tubo y su longitud (armado.micropilote)" };
  const camisa = camisaDe(O);
  if (camisa === null) return { motivo: "con camisa perdida hay que decir hasta dónde llega (obra.micropilotes.camisa, m desde la cabeza): en ese tramo el fuste no cuenta" };
  const capas = estratos(O.capas);
  const c = calcMicropiles(entradas(O, tubo, longitud, zCabeza, "compression"), capas);
  if (!c.valid) return { motivo: c.error ?? "el micropilote no vale" };
  const fuste = hundimientoFuste(O.capas, O.datos.perforacion, O.cota - zCabeza, longitud, camisa);
  const base = { compresion: Math.min(fuste, c.Nc_rd), notas: c.crHypotheses.filter((x) => x.level === "warn").map((x) => x.text.replace(/^E(\d+)/, "capa $1")) };
  const mandaC = fuste <= c.Nc_rd ? "el hundimiento por el fuste" : c.R < 1 ? "el tope estructural, con pandeo" : "el tope estructural";
  // A tracción (con compresión en otras combinaciones): el arranque lleva μ = 0,6 y el recubrimiento, 25 mm
  const t = calcMicropiles(entradas(O, tubo, longitud, zCabeza, "compression+tension"), capas);
  const arranqueDe = (x: MicropilesResult) => Math.max(0, (x.pulloutCapacity ?? 0) + MU_TRACCION * (fuste - x.RfcAdopted));
  const detalle = (x: MicropilesResult | null) => ({ hundimiento: fuste, estructural: c.Nc_rd, pandeo: c.R, tuboTraccion: x?.Tc_rd ?? 0, arranque: x ? arranqueDe(x) : 0 });
  const origen: OrigenCapacidad = { capas: O.capas, perforacion: O.datos.perforacion, cabeza: O.cota - zCabeza, longitud, camisa, tubo, compresion: c };
  if (!t.valid) {
    const cap: Capacidad = { ...base, traccion: 0, manda: { compresion: mandaC, traccion: t.error ?? "no vale a tracción" }, detalle: detalle(null) };
    apuntar(cap, origen);
    return cap;
  }
  const arranque = arranqueDe(t);
  const cap: Capacidad = { ...base, traccion: Math.min(t.Tc_rd, arranque), manda: { compresion: mandaC, traccion: arranque <= t.Tc_rd ? "el arranque" : "el tubo" }, detalle: detalle(t) };
  apuntar(cap, { ...origen, traccion: t, arranque });
  return cap;
}

/** El módulo de deformación del terreno a una profundidad desde la primera capa, kN/m²; undefined, sin dato. */
function moduloEn(capas: readonly CapaTerreno[], z: number): number | undefined {
  let base = 0;
  for (const c of capas) if (z < (base += c.espesor)) return c.E;
  return capas[capas.length - 1]?.E;
}

export interface Horizontal {
  /** Aprovechamiento: la mayor de la flexión y el cortante del tubo. */
  aprovechamiento: number;
  /** kN·m y kN. */
  M: number;
  MRd: number;
  V: number;
  VRd: number;
  /** m, la longitud hasta el empotramiento ficticio. */
  Lef: number;
  /** La rotura horizontal del terreno (Guía 3.5, Broms), con FH = 2, o la capa a la que le falta el dato. */
  terreno: { Rhd: number; capa: number } | { falta: string };
}

/**
 * La fuerza horizontal V en la cabeza de un micropilote que lleva N (kN): la ménsula de la Guía 3.7, con
 * los módulos del terreno en su cabeza y a la longitud elástica. null si no hay módulos (o el terreno
 * viene como un tope).
 */
export function horizontalMicropilote(O: ObraMicropilotes, tubo: TuboMicropilote, longitud: number, zCabeza: number, N: number, V: number): Horizontal | null {
  const m = HORIZONTAL.get(O) ?? new Map<string, Horizontal | null>();
  if (!m.size) HORIZONTAL.set(O, m);
  const k = `${tubo.de}|${tubo.e}|${longitud}|${zCabeza}|${N}|${V}`;
  let r = m.get(k);
  if (r === undefined) m.set(k, (r = calcularHorizontal(O, tubo, longitud, zCabeza, N, V)));
  return r;
}
/** Lo ya hecho de esta obra: al proponer se repite con cada armado. */
const HORIZONTAL = new WeakMap<ObraMicropilotes, Map<string, Horizontal | null>>();

/** Lo que da el terreno a la fuerza horizontal. Sin la su de una cohesiva o el φ de una granular de la zona de arriba no se puede decir. */
function roturaTerreno(capas: readonly CapaTerreno[], d: NonNullable<MicropilesResult["detalle"]>, z: number, Lef: number): Horizontal["terreno"] {
  let base = 0;
  for (const [i, c] of capas.entries()) {
    const techo = base;
    base += c.espesor;
    if (base <= z || techo >= z + Lef) continue;
    if (!((c.tipo === "cohesivo" && (c.su ?? 0) > 0) || (c.fi ?? 0) > 0)) return { falta: `${c.tipo === "cohesivo" ? "la resistencia al corte sin drenaje (su)" : "el ángulo de rozamiento (fi)"} de la capa ${c.nombre ?? i + 1}` };
  }
  return d.broms ? { Rhd: d.broms.HB / FH_BROMS, capa: d.broms.layerIndex } : { falta: "la fuerza horizontal" };
}

function calcularHorizontal(O: ObraMicropilotes, tubo: TuboMicropilote, longitud: number, zCabeza: number, N: number, V: number): Horizontal | null {
  if (O.datos.tope || !O.capas?.length) return null;
  const z = Math.max(0, O.cota - zCabeza);
  const E0 = moduloEn(O.capas, z);
  if (E0 === undefined) return null;
  const capas = estratos(O.capas);
  const e = entradas(O, tubo, longitud, zCabeza, "compression");
  let EL = E0;
  let r: MicropilesResult | null = null;
  for (let i = 0; i < 6; i++) {
    r = calcMicropiles({ ...e, designLoad: Math.max(0, N), baseShear: Math.abs(V), soilModulusTop: E0, soilModulusEmbed: EL }, capas);
    if (!r.valid) return null;
    const x = moduloEn(O.capas, z + r.Le);
    if (x === undefined) return null;
    if (x === EL) break;
    // Entre dos capas puede no asentarse: se queda la más blanda (más brazo)
    if (i > 2 && x > EL) break;
    EL = x;
  }
  const d = r!.detalle!;
  const h: Horizontal = { aprovechamiento: Math.max(r!.im, r!.iv), M: d.MEd, MRd: d.MNRd, V: Math.abs(V), VRd: r!.Vpl_rd, Lef: r!.Lef, terreno: roturaTerreno(O.capas, d, z, r!.Lef) };
  apuntar(h, r!);
  return h;
}
