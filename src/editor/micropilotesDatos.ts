/**
 * Fase EP3 (`docs/fem3d/encepados.md` §8): los micropilotes y el terreno por capas de la obra, como se
 * escriben en «Datos de la obra» (textos), y de vuelta a `obra.terreno` y `obra.micropilotes`.
 *
 * El módulo de deformación se escribe en MPa (en el fichero, kN/m²). Puro: sin IO.
 */
import { CORROSIONES, erroresCapas, erroresMicropilotesObra, INYECCIONES, PERFORACIONES, UNIONES, VIDAS, type CapaTerreno, type MicropilotesObra } from "../comprobaciones/armadoEncepados.ts";
import type { DatosTerreno, ObraProyecto } from "../agente/obra.ts";

export interface BorradorCapa {
  nombre: string;
  tipo: "granular" | "cohesivo";
  espesor: string;
  rflim: string;
  nspt: string;
  /** La resistencia sin drenaje (cohesiva, kPa) o el coeficiente de uniformidad (granular): cada uno, el suyo. */
  su: string;
  cu: string;
  /** Ángulo de rozamiento de una granular, grados. */
  fi: string;
  /** MPa. */
  E: string;
}

export interface BorradorMicropilotes {
  /** De dónde sale lo que resiste cada uno: del terreno por capas o dado. */
  modo: "capas" | "tope";
  capas: BorradorCapa[];
  cota: string;
  nivelFreatico: string;
  tope: { compresion: string; traccion: string; horizontal: string };
  perforacion: string;
  /** «88.9x9» o vacío (el que proponga el programa). */
  tubo: string;
  acero: string;
  lechada: string;
  inyeccion: string;
  ejecucion: string;
  /** m con camisa perdida desde la cabeza. */
  camisa: string;
  corrosion: string;
  vida: string;
  union: string;
}

const texto = (v: number | undefined): string => (v === undefined ? "" : String(Math.round(v * 1e9) / 1e9).replace(".", ","));
const leer = (t: string): number | undefined => (t.trim() === "" ? undefined : Number(t.trim().replace(",", ".")));

export const claveTubo = (t: { de: number; e: number }): string => `${t.de}x${t.e}`;
export const CAPA_NUEVA: BorradorCapa = { nombre: "", tipo: "granular", espesor: "", rflim: "", nspt: "", su: "", cu: "", fi: "", E: "" };

export const NOMBRES_MICROPILOTES = {
  inyeccion: { IU: "Única (IU)", IR: "Repetitiva (IR)", IRS: "Repetitiva y selectiva (IRS)" } satisfies Record<(typeof INYECCIONES)[number], string>,
  ejecucion: { "sin-revestir": "Sin revestir", lodos: "Con lodos", "revestimiento-recuperable": "Con revestimiento recuperable", "camisa-perdida": "Con camisa perdida" } satisfies Record<(typeof PERFORACIONES)[number], string>,
  corrosion: { natural: "Natural, sin agresividad", contaminado: "Contaminado o industrial", agresivo: "Natural agresivo", relleno: "Relleno, sin agresividad", "relleno-agresivo": "Relleno agresivo" } satisfies Record<(typeof CORROSIONES)[number], string>,
  union: { "a-tope": "Machihembradas a tope", "sin-perdida": "Con manguito o ensanche, sin pérdida", otra: "Otras" } satisfies Record<(typeof UNIONES)[number], string>,
} as const;

export function borradorMicropilotes(o: ObraProyecto | undefined): BorradorMicropilotes {
  const m = o?.micropilotes;
  const t = o?.terreno;
  return {
    modo: m?.tope ? "tope" : "capas",
    capas: (t?.capas ?? []).map((c) => ({ nombre: c.nombre ?? "", tipo: c.tipo, espesor: texto(c.espesor), rflim: texto(c.rflim), nspt: texto(c.nspt), su: texto(c.su), cu: texto(c.cu), fi: texto(c.fi), E: texto(c.E === undefined ? undefined : c.E / 1000) })),
    cota: texto(t?.cota),
    nivelFreatico: texto(t?.nivelFreatico),
    tope: { compresion: texto(m?.tope?.compresion), traccion: texto(m?.tope?.traccion), horizontal: texto(m?.tope?.horizontal) },
    perforacion: texto(m?.perforacion),
    tubo: m?.tubo ? claveTubo(m.tubo) : "",
    acero: texto(m?.acero),
    lechada: texto(m?.lechada),
    inyeccion: m?.inyeccion ?? "",
    ejecucion: m?.ejecucion ?? "",
    camisa: texto(m?.camisa),
    corrosion: m?.corrosion ?? "",
    vida: m?.vida === undefined ? "" : String(m.vida),
    union: m?.union ?? "",
  };
}

/** Una capa sin nada escrito no cuenta (la que se acaba de añadir). */
const vacia = (c: BorradorCapa) => [c.nombre, c.espesor, c.rflim, c.nspt, c.su, c.cu, c.fi, c.E].every((x) => x.trim() === "");

/** Lo que se dibuja mientras se escribe: las capas con lo que ya valga. */
export const capasDibujadas = (b: BorradorMicropilotes): Partial<CapaTerreno>[] =>
  b.capas.filter((c) => !vacia(c)).map((c) => {
    const n = (t: string) => {
      const v = leer(t);
      return v !== undefined && Number.isFinite(v) ? v : undefined;
    };
    const r: Partial<CapaTerreno> = { tipo: c.tipo };
    const [espesor, rflim, nspt, su] = [n(c.espesor), n(c.rflim), n(c.nspt), n(c.su)];
    if (espesor !== undefined) r.espesor = espesor;
    if (rflim !== undefined) r.rflim = rflim;
    if (nspt !== undefined) r.nspt = nspt;
    if (su !== undefined) r.su = su;
    if (c.nombre.trim()) r.nombre = c.nombre.trim();
    return r;
  });

const CAMPOS_CAPA = { espesor: "el espesor", rflim: "el fuste límite", nspt: "el NSPT", su: "la resistencia sin drenaje", cu: "el coeficiente de uniformidad", fi: "el ángulo de rozamiento", E: "el módulo de deformación" } as const;
/** Los mensajes del dato, sin el nombre de sus campos en el fichero. */
const enPalabras = (s: string) => {
  const t = s.replace(/ \((rflim|su|cu|fi|de|e)\)/g, "").replace(/ \((de|e), entre/g, " (entre");
  return `${t[0]!.toUpperCase()}${t.slice(1)}.`;
};

/**
 * Lo escrito, a los datos de la obra: `terreno` con sus capas, su cota y su nivel freático cambiados (lo
 * demás, como estaba) y `micropilotes`; `undefined` donde no queda nada. O por qué no vale.
 */
export function leerMicropilotes(b: BorradorMicropilotes, terreno: DatosTerreno | undefined): { ok: true; terreno: DatosTerreno | undefined; micropilotes: MicropilotesObra | undefined } | { ok: false; error: string } {
  const no = (error: string) => ({ ok: false as const, error });
  const capas: CapaTerreno[] = [];
  const escritas = b.capas.filter((c) => !vacia(c));
  for (const [i, c] of escritas.entries()) {
    const r: Partial<CapaTerreno> = { tipo: c.tipo };
    for (const k of Object.keys(CAMPOS_CAPA) as (keyof typeof CAMPOS_CAPA)[]) {
      if ((k === "su" && c.tipo !== "cohesivo") || ((k === "cu" || k === "fi") && c.tipo !== "granular")) continue;
      const v = leer(c[k]);
      if (v === undefined) continue;
      if (!Number.isFinite(v)) return no(`Capa ${i + 1}: ${CAMPOS_CAPA[k]}, «${c[k]}», no es un número.`);
      r[k] = k === "E" ? v * 1000 : v;
    }
    if (r.espesor === undefined) return no(`Capa ${i + 1}: falta su espesor.`);
    if (r.rflim === undefined) return no(`Capa ${i + 1}: falta su fuste límite (0, si no se cuenta con ella).`);
    if (c.nombre.trim()) r.nombre = c.nombre.trim();
    capas.push(r as CapaTerreno);
  }
  const x = capas.length ? erroresCapas(capas) : [];
  if (x.length) return no(enPalabras(x[0]!));
  const t: DatosTerreno = { ...terreno };
  if (capas.length) t.capas = capas;
  else delete t.capas;
  for (const [k, que] of [["cota", "La cota de la primera capa"], ["nivelFreatico", "La profundidad del nivel freático"]] as const) {
    const v = leer(b[k]);
    if (v !== undefined && !Number.isFinite(v)) return no(`${que}: «${b[k]}» no es un número.`);
    if (k === "nivelFreatico" && v !== undefined && v < 0) return no("La profundidad del nivel freático se mide hacia abajo: no puede ser negativa.");
    if (v !== undefined) t[k] = v;
    else delete t[k];
  }
  const m: MicropilotesObra = {};
  for (const [k, que] of [["perforacion", "El diámetro de perforación"], ["acero", "El límite elástico del tubo"], ["lechada", "La resistencia de la lechada"], ["camisa", "La longitud de la camisa"]] as const) {
    if (k === "camisa" && b.ejecucion !== "camisa-perdida") continue;
    const v = leer(b[k]);
    if (v !== undefined && !Number.isFinite(v)) return no(`${que}: «${b[k]}» no es un número.`);
    if (v !== undefined) m[k] = v;
  }
  if (b.tubo) {
    const [de, e] = b.tubo.split("x").map(Number);
    m.tubo = { de: de!, e: e! };
  }
  if (b.inyeccion) m.inyeccion = b.inyeccion as NonNullable<MicropilotesObra["inyeccion"]>;
  if (b.ejecucion) m.ejecucion = b.ejecucion as NonNullable<MicropilotesObra["ejecucion"]>;
  if (b.corrosion) m.corrosion = b.corrosion as NonNullable<MicropilotesObra["corrosion"]>;
  if (b.vida) m.vida = Number(b.vida) as NonNullable<MicropilotesObra["vida"]>;
  if (b.union) m.union = b.union as NonNullable<MicropilotesObra["union"]>;
  if (b.modo === "tope") {
    const v = { compresion: leer(b.tope.compresion), traccion: leer(b.tope.traccion), horizontal: leer(b.tope.horizontal) };
    const mal = Object.entries(v).find(([, y]) => y !== undefined && !Number.isFinite(y));
    if (mal) return no(`Lo que resiste un micropilote a ${{ compresion: "compresión", traccion: "tracción", horizontal: "fuerza horizontal" }[mal[0]]} no es un número.`);
    // Sin la compresión no hay tope: con algo más escrito, falta; con nada, no se escribe
    if (v.compresion === undefined && (v.traccion !== undefined || v.horizontal !== undefined)) return no("Falta lo que resiste un micropilote a compresión.");
    if (v.compresion !== undefined) m.tope = { compresion: v.compresion, ...(v.traccion !== undefined ? { traccion: v.traccion } : {}), ...(v.horizontal !== undefined ? { horizontal: v.horizontal } : {}) };
  }
  const y = erroresMicropilotesObra(m);
  if (y.length) return no(enPalabras(y[0]!));
  return { ok: true, terreno: Object.keys(t).length ? t : undefined, micropilotes: Object.keys(m).length ? m : undefined };
}

export const OPCIONES_VIDA = VIDAS;
