/**
 * Fase EP (`docs/fem3d/encepados.md`): los micropilotes y los encepados, como dato.
 *
 * Van fuera del modelo, como las zapatas: no entran en la huella ni en el cálculo, que sigue con la base
 * del pilar empotrada (EP-h).
 *
 * - `obra.micropilotes` y `obra.terreno.capas`: lo que da el ingeniero (la perforación, el acero, el
 *   terreno por capas o el tope de un micropilote). Lo del terreno no tiene valor por defecto.
 * - `armado.micropilote`: el de toda la obra (EP-c), con su tubo, su longitud y su placa de cabeza.
 * - `armado.encepados.<pilar>`: cuántos lleva, cómo y con qué canto y armado.
 *
 * Sólo tipos y cuentas de barras, para que lo use también el proyecto. Unidades: m en la geometría del
 * encepado y en las longitudes; mm en diámetros, espesores, placas y barras; MPa.
 */
import { DIAMETROS } from "./armado.ts";
import { erroresFijas } from "./fijas.ts";

// ─── Lo que da el ingeniero ─────────────────────────────────────────────────────────────────────

/** Una capa del terreno, de arriba abajo desde `terreno.cota`. */
export interface CapaTerreno {
  /** m. */
  espesor: number;
  tipo: "granular" | "cohesivo";
  /**
   * La resistencia unitaria **límite** por fuste, MPa, del estudio geotécnico y para el sistema de
   * inyección de la obra (0 si no se cuenta con la capa). No la ya reducida: aquí se divide por Fr = 1,65.
   */
  rflim: number;
  /** El NSPT de la capa. Con él se mira el pandeo del micropilote (o con `su`, si es cohesiva). */
  nspt?: number;
  /** Resistencia al corte sin drenaje de una capa cohesiva, kPa. */
  su?: number;
  /** Coeficiente de uniformidad D60/D10 de una capa granular (sin él, menor que 2: inestable bajo el nivel freático). */
  cu?: number;
  /** Ángulo de rozamiento, grados: en una granular, para la rotura horizontal del terreno. */
  fi?: number;
  /** Módulo de deformación del terreno, kN/m²: con él se comprueba la fuerza horizontal en la cabeza. */
  E?: number;
  nombre?: string;
}

/** El tubo de la armadura de un micropilote, mm. */
export interface TuboMicropilote {
  /** Ø exterior. */
  de: number;
  /** Espesor. */
  e: number;
}

export const INYECCIONES = ["IU", "IR", "IRS"] as const;
export const PERFORACIONES = ["sin-revestir", "lodos", "revestimiento-recuperable", "camisa-perdida"] as const;
export const CORROSIONES = ["natural", "contaminado", "agresivo", "relleno", "relleno-agresivo"] as const;
export const UNIONES = ["a-tope", "sin-perdida", "otra"] as const;
export const VIDAS = [5, 25, 50, 75, 100] as const;

/** Lo que resiste un micropilote, dado por el estudio geotécnico o la empresa: valores de cálculo, kN. */
export interface TopeMicropilote {
  compresion: number;
  traccion?: number;
  /** Fuerza horizontal en su cabeza. */
  horizontal?: number;
}

/** Los micropilotes de la obra (`obra.micropilotes`). */
export interface MicropilotesObra {
  /** Ø de perforación, mm. */
  perforacion?: number;
  /** El tubo, si está decidido; sin él, lo propone el programa. */
  tubo?: TuboMicropilote;
  /** Límite elástico del acero del tubo, MPa. */
  acero?: number;
  /** fck de la lechada, MPa. */
  lechada?: number;
  /** El sistema de inyección al que corresponden las rflim: única (IU), repetitiva (IR) o repetitiva y selectiva (IRS). */
  inyeccion?: (typeof INYECCIONES)[number];
  /** Cómo se perfora (el factor de ejecución Fe de la Guía, tabla 3.5). */
  ejecucion?: (typeof PERFORACIONES)[number];
  /** La agresividad del terreno al acero, y la vida útil en años (la pérdida por corrosión, tabla 2.4). */
  corrosion?: (typeof CORROSIONES)[number];
  vida?: (typeof VIDAS)[number];
  /** m desde la cabeza con camisa perdida (sólo con esa ejecución): en ella el fuste no cuenta (Guía 3.3.2.1). */
  camisa?: number;
  /**
   * Las uniones entre tramos del tubo (tablas 3.4 y 3.7 de la Guía): `sin-perdida`, con manguito exterior,
   * con los extremos ensanchados o diseñada para no perder nada; `a-tope`, machihembrada sin ensanchar
   * (toda la compresión y media tracción); `otra`, la mitad en las dos.
   */
  union?: (typeof UNIONES)[number];
  /** En lugar del terreno por capas: lo que resiste cada uno. Manda sobre las capas. */
  tope?: TopeMicropilote;
}

/** Lo que tiene valor por defecto (nada del terreno). */
export const DATOS_MICROPILOTES = { perforacion: 180, acero: 551, lechada: 30, ejecucion: "sin-revestir", corrosion: "natural", vida: 50, union: "a-tope" } as const;

const num = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

const erroresTubo = (t: TuboMicropilote | undefined): string[] => {
  if (t === undefined) return [];
  if (!t || typeof t !== "object" || !num(t.de, 30, 400) || !num(t.e, 3, 40)) return ["el tubo lleva su Ø exterior (de, entre 30 y 400 mm) y su espesor (e, entre 3 y 40 mm)"];
  return 2 * t.e >= t.de ? ["el tubo no tiene hueco: su espesor pasa de la mitad del diámetro"] : [];
};

/** Lo que no vale de los micropilotes de la obra. */
export function erroresMicropilotesObra(m: MicropilotesObra | undefined): string[] {
  if (m === undefined) return [];
  if (!m || typeof m !== "object") return ["los micropilotes de la obra no valen"];
  const r = erroresTubo(m.tubo);
  if (m.perforacion !== undefined && !num(m.perforacion, 80, 300)) r.push(`la perforación, ${String(m.perforacion)}, no vale (mm, entre 80 y 300: con más diámetro es un pilote)`);
  if (m.acero !== undefined && !num(m.acero, 235, 900)) r.push(`el límite elástico del tubo, ${String(m.acero)}, no vale (MPa, entre 235 y 900)`);
  if (m.lechada !== undefined && !num(m.lechada, 25, 50)) r.push(`la resistencia de la lechada, ${String(m.lechada)}, no vale (MPa, entre 25 y 50)`);
  const de = (v: unknown, lista: readonly unknown[], que: string) => {
    if (v !== undefined && !lista.includes(v)) r.push(`${que} «${String(v)}» no vale (${lista.join(", ")})`);
  };
  de(m.inyeccion, INYECCIONES, "la inyección");
  de(m.ejecucion, PERFORACIONES, "la ejecución");
  de(m.corrosion, CORROSIONES, "la agresividad del terreno");
  de(m.vida, VIDAS, "la vida útil");
  de(m.union, UNIONES, "la unión de los tubos");
  if (m.camisa !== undefined && !num(m.camisa, 0.1, 100)) r.push(`la longitud con camisa perdida, ${String(m.camisa)}, no vale (m desde la cabeza)`);
  if (m.tope !== undefined) {
    if (!m.tope || typeof m.tope !== "object" || !num(m.tope.compresion, 1, 5000)) r.push("el tope de un micropilote lleva al menos su resistencia a compresión (kN, de cálculo)");
    else for (const k of ["traccion", "horizontal"] as const) if (m.tope[k] !== undefined && !num(m.tope[k], 0, 5000)) r.push(`el tope de un micropilote a ${k === "traccion" ? "tracción" : "fuerza horizontal"}, ${String(m.tope[k])}, no vale (kN)`);
  }
  return r;
}

/** Lo que no vale del terreno por capas. */
export function erroresCapas(capas: readonly CapaTerreno[] | undefined): string[] {
  if (capas === undefined) return [];
  if (!Array.isArray(capas) || !capas.length) return ["las capas del terreno van en una lista, de arriba abajo"];
  const r: string[] = [];
  capas.forEach((c, i) => {
    const q = `la capa ${i + 1}${c?.nombre ? ` (${c.nombre})` : ""}`;
    if (!c || typeof c !== "object") return void r.push(`${q} no vale`);
    if (!num(c.espesor, 0.01, 200)) r.push(`${q} no tiene un espesor que valga (m, entre 0,01 y 200)`);
    if (c.tipo !== "granular" && c.tipo !== "cohesivo") r.push(`${q} es «${String(c.tipo)}»: tiene que ser granular o cohesivo`);
    if (!num(c.rflim, 0, 1.5)) r.push(`${q}: la resistencia límite por fuste (rflim) es ${String(c.rflim)}, y tiene que estar entre 0 y 1,5 MPa (0,1 MPa son 1 kp/cm² o 10 t/m²)`);
    if (c.nspt !== undefined && !num(c.nspt, 0, 200)) r.push(`${q}: el NSPT ${String(c.nspt)} no vale`);
    if (c.su !== undefined && !num(c.su, 0, 5000)) r.push(`${q}: la resistencia sin drenaje ${String(c.su)} no vale (kPa)`);
    if (c.nspt === undefined && !(c.tipo === "cohesivo" && c.su !== undefined)) r.push(`${q} no tiene NSPT${c.tipo === "cohesivo" ? " ni resistencia sin drenaje (su)" : ""}: sin él no se sabe si el micropilote pandea en ella`);
    if (c.cu !== undefined && !num(c.cu, 1, 1000)) r.push(`${q}: el coeficiente de uniformidad ${String(c.cu)} no vale`);
    if (c.fi !== undefined && !num(c.fi, 15, 50)) r.push(`${q}: el ángulo de rozamiento (fi) ${String(c.fi)} no vale (grados, entre 15 y 50)`);
    if (c.E !== undefined && !num(c.E, 100, 1e8)) r.push(`${q}: el módulo de deformación ${String(c.E)} no vale (kN/m²)`);
  });
  return r;
}

// ─── Lo que se proyecta ─────────────────────────────────────────────────────────────────────────

/** El micropilote de toda la obra (`armado.micropilote`). */
export interface MicropiloteProyecto {
  tubo?: TuboMicropilote;
  /** m, bajo el encepado. No la hay con el tope dado: la fija quien lo da. */
  longitud?: number;
  /** El lado de la placa cuadrada de su cabeza, mm. */
  placa?: number;
  fijas?: string[];
}

export const NUMEROS_MICROPILOTES = [2, 3, 4, 6] as const;
export type NumeroMicropilotes = (typeof NUMEROS_MICROPILOTES)[number];

/** Barras a una separación, mm. */
export interface BarrasEncepado {
  diametro: number;
  separacion: number;
}

/** El encepado de un pilar (`armado.encepados.<pilar>`), centrado con él. */
export interface Encepado {
  n?: NumeroMicropilotes;
  /** Cómo va respecto a la sección del pilar: 0 (por defecto) o 90 grados. Con dos, a 0 van según el canto h del pilar. */
  giro?: 0 | 90;
  /** m, entre ejes de micropilotes (con seis, entre filas). */
  separacion?: number;
  /** m: con seis, entre las dos columnas; sin ella, la de las filas. */
  separacionX?: number;
  /** Canto, m. */
  h?: number;
  /** Su hormigón; sin él, el de `obra.materiales.zapatas`. */
  material?: string;
  /** Tierras sobre el encepado, m; sin ellas, las de `obra.terreno.tierras`. */
  tierras?: number;
  /** Los tirantes de abajo: las barras de cada banda (con dos, las de todo el ancho), en las dos direcciones si las hay. */
  inferior?: { diametro: number; nx: number; ny?: number };
  /** Las de arriba, por banda. */
  superior?: { diametro: number; n: number };
  /** Los cercos de cada banda. */
  cercos?: { diametro: number; separacion: number; ramas?: number };
  /** Las horizontales de las caras laterales. */
  caras?: BarrasEncepado;
  /** La malla de las caras de arriba y de abajo. */
  malla?: BarrasEncepado;
  /** Las rutas de lo que ha puesto el usuario (`fijas.ts`). */
  fijas?: string[];
}

export type EncepadoCompleto = Encepado & Required<Pick<Encepado, "n" | "separacion" | "h" | "inferior" | "superior" | "cercos" | "caras" | "malla">>;
export const encepadoCompleto = (e: Encepado | undefined): e is EncepadoCompleto =>
  !!e && e.n !== undefined && e.separacion !== undefined && e.h !== undefined && !!e.inferior && !!e.superior && !!e.cercos && !!e.caras && !!e.malla;

const metros = (x: number) => x.toFixed(2).replace(".", ",");
const mm = (x: number) => String(Math.round(x * 10) / 10).replace(".", ",");

/** «Ø88,9 × 9 mm · 14 m · placa de 250». */
export function textoMicropilote(m: MicropiloteProyecto | undefined, perforacion?: number): string {
  if (!m) return "";
  return [...(perforacion ? [`perforación Ø${mm(perforacion)}`] : []), ...(m.tubo ? [`tubo Ø${mm(m.tubo.de)} × ${mm(m.tubo.e)}`] : []), ...(m.longitud !== undefined ? [`${mm(m.longitud)} m`] : []), ...(m.placa !== undefined ? [`placa de ${mm(m.placa)}`] : [])].join(" · ");
}

/** «4 a 0,75 × 0,95 · inf. 5Ø16 por banda · cØ12/200». */
export function textoEncepado(e: Encepado): string {
  const p: string[] = [];
  if (e.n !== undefined) p.push(`${e.n} micropilotes${e.separacion !== undefined ? ` a ${metros(e.separacion)}${e.n === 6 && e.separacionX !== undefined && e.separacionX !== e.separacion ? ` × ${metros(e.separacionX)}` : ""} m` : ""}`);
  if (e.h !== undefined) p.push(`canto ${metros(e.h)}`);
  if (e.inferior) p.push(`inf. ${e.inferior.nx}Ø${e.inferior.diametro}${e.inferior.ny !== undefined && e.inferior.ny !== e.inferior.nx ? ` y ${e.inferior.ny}Ø${e.inferior.diametro}` : ""}${e.n === 2 ? "" : " por banda"}`);
  if (e.superior) p.push(`sup. ${e.superior.n}Ø${e.superior.diametro}`);
  if (e.cercos) p.push(`cØ${e.cercos.diametro}/${e.cercos.separacion}${e.cercos.ramas && e.cercos.ramas !== 2 ? ` de ${e.cercos.ramas} ramas` : ""}`);
  if (e.caras) p.push(`caras Ø${e.caras.diametro}/${e.caras.separacion}`);
  if (e.malla) p.push(`malla Ø${e.malla.diametro}/${e.malla.separacion}`);
  return p.join(" · ");
}

export function erroresMicropilote(m: MicropiloteProyecto): string[] {
  if (!m || typeof m !== "object") return ["no es un micropilote"];
  const r = [...erroresFijas(m), ...erroresTubo(m.tubo)];
  if (m.longitud !== undefined && !num(m.longitud, 1, 80)) r.push(`la longitud ${String(m.longitud)} no vale (m, entre 1 y 80)`);
  if (m.placa !== undefined && !num(m.placa, 80, 1000)) r.push(`la placa ${String(m.placa)} no vale (mm, entre 80 y 1000)`);
  return r;
}

/** Lo que no vale de un encepado, en palabras (sin mirar el modelo). */
export function erroresEncepado(e: Encepado): string[] {
  if (!e || typeof e !== "object") return ["no es un encepado"];
  const r = erroresFijas(e);
  if (e.n !== undefined && !NUMEROS_MICROPILOTES.includes(e.n)) r.push(`${String(e.n)} micropilotes no es una disposición que haya (2, 3, 4 o 6)`);
  if (e.giro !== undefined && e.giro !== 0 && e.giro !== 90) r.push(`el giro ${String(e.giro)} no vale (0 o 90)`);
  for (const [k, v, min, max] of [["la separación", e.separacion, 0.3, 5], ["la separación entre columnas", e.separacionX, 0.3, 5], ["el canto h", e.h, 0.3, 4], ["las tierras", e.tierras, 0, 10]] as const) if (v !== undefined && !num(v, min, max)) r.push(`${k} ${String(v)} no vale (m, entre ${min} y ${max})`);
  if (e.separacionX !== undefined && e.n !== undefined && e.n !== 6) r.push("la separación entre columnas (separacionX) sólo es de seis micropilotes");
  const diam = (d: unknown, que: string) => {
    if (!DIAMETROS.includes(d as number)) r.push(`${que}: Ø${String(d)} no es un diámetro de barra (${DIAMETROS.join(", ")})`);
  };
  const entero = (n: unknown, que: string, min: number) => {
    if (!(Number.isInteger(n) && (n as number) >= min && (n as number) <= 60)) r.push(`${que}: ${String(n)} barras no vale (un entero entre ${min} y 60)`);
  };
  const sep = (s: unknown, que: string) => {
    if (!num(s, 20, 1000)) r.push(`${que}: la separación ${String(s)} no vale (mm, entre 20 y 1000)`);
  };
  if (e.inferior) {
    diam(e.inferior.diametro, "los tirantes");
    entero(e.inferior.nx, "los tirantes", 1);
    if (e.inferior.ny !== undefined) entero(e.inferior.ny, "los tirantes de la otra dirección", 1);
  }
  if (e.superior) {
    diam(e.superior.diametro, "la armadura superior");
    entero(e.superior.n, "la armadura superior", 0);
  }
  for (const [b, que] of [[e.cercos, "los cercos"], [e.caras, "la armadura de las caras"], [e.malla, "la malla"]] as const)
    if (b) {
      diam(b.diametro, que);
      sep(b.separacion, que);
    }
  if (e.cercos?.ramas !== undefined && !(Number.isInteger(e.cercos.ramas) && e.cercos.ramas >= 2 && e.cercos.ramas <= 12)) r.push(`los cercos: ${String(e.cercos.ramas)} ramas no vale (un entero entre 2 y 12)`);
  return r;
}

// ─── Dónde van ──────────────────────────────────────────────────────────────────────────────────

/** Los micropilotes respecto al eje del pilar, en los ejes de la sección (x, el canto h), m; en el orden del módulo de encepados. */
export function posicionesMicropilotes(e: { n: NumeroMicropilotes; separacion: number; separacionX?: number; giro?: 0 | 90 }): [number, number][] {
  const s = e.separacion;
  const sx = e.separacionX ?? s;
  const p: [number, number][] =
    e.n === 2
      ? [[-s / 2, 0], [s / 2, 0]]
      : e.n === 3
        ? [[0, s / Math.sqrt(3)], [-s / 2, -s / (2 * Math.sqrt(3))], [s / 2, -s / (2 * Math.sqrt(3))]]
        : e.n === 4
          ? [[-s / 2, -s / 2], [s / 2, -s / 2], [-s / 2, s / 2], [s / 2, s / 2]]
          : [[-sx / 2, -s], [sx / 2, -s], [-sx / 2, 0], [sx / 2, 0], [-sx / 2, s], [sx / 2, s]];
  return e.giro === 90 ? p.map(([x, y]) => [-y, x]) : p;
}

/** De los ejes de la sección del pilar a la planta. */
export function aPlanta(D: { punto: readonly number[]; giro: number }, p: readonly [number, number]): [number, number] {
  const t = (D.giro * Math.PI) / 180;
  const [c, s] = [Math.cos(t), Math.sin(t)];
  return [D.punto[0]! + c * p[0] - s * p[1], D.punto[1]! + s * p[0] + c * p[1]];
}
