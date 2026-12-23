/**
 * Fases MD e IN (`docs/fem3d/madera.md`, `docs/fem3d/incendio.md`): los datos de una pieza de madera
 * (`armado.madera.<id>`), los de su incendio (`armado.incendio.<id>`) y un revestimiento contra el fuego,
 * como campos de texto para un formulario y de vuelta. Fuera del modelo: cambiarlos no recalcula.
 *
 * Puro: sin IO.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import { erroresDatosIncendio, erroresProteccion, RESISTENCIAS, type CaraPieza, type DatosIncendio, type Proteccion, type Resistencia } from "../comprobaciones/incendio/datos.ts";
import { CLASES_SERVICIO, erroresDatosMadera, type ClaseServicio, type DatosMadera } from "../comprobaciones/madera/datos.ts";

const coma = (v: number | undefined): string => (v === undefined ? "" : String(v).replace(".", ","));
const numero = (t: string | undefined): number | undefined => (!t?.trim() ? undefined : Number(t.trim().replace(",", ".")));

export const TEXTO_SERVICIO: Record<ClaseServicio, string> = { 1: "1 · interior", 2: "2 · a cubierto, abierta", 3: "3 · a la intemperie" };

// ─── La pieza de madera ─────────────────────────────────────────────────────────────────────────

export const CAMPOS_MADERA = ["lcrSup", "lcrInf", "betaY", "betaZ"] as const;
export type CampoMadera = (typeof CAMPOS_MADERA)[number];

export interface DefCampoMadera {
  clave: CampoMadera;
  etiqueta: string;
  unidad?: string;
  /** Lo que vale vacío. */
  defecto: string;
  ayuda: string;
}

const BETAS: DefCampoMadera[] = [
  { clave: "betaY", etiqueta: "β en el plano del canto", defecto: "1", ayuda: "Lk = β·L, con L la de la pieza entre nudos. Vacío, 1." },
  { clave: "betaZ", etiqueta: "β en el otro plano", defecto: "1", ayuda: "En el plano perpendicular al canto. Vacío, 1." },
];
const BORDES: DefCampoMadera[] = [
  { clave: "lcrSup", etiqueta: "Borde superior, entre sujeciones", unidad: "m", defecto: "automática", ayuda: "0: sujeto en continuo. Vacía: 0 si tiene un forjado encima y, si no, la longitud." },
  { clave: "lcrInf", etiqueta: "Borde inferior, entre sujeciones", unidad: "m", defecto: "la longitud", ayuda: "0: sujeto en continuo. Vacía: la longitud de la pieza." },
];
/** De las barras: las longitudes de pandeo salen de las piezas que llegan a ellas (MD3). */
const BETAS_BARRA: DefCampoMadera[] = BETAS.map((x) => ({ ...x, defecto: "automático", ayuda: "Lk = β·L, con L la longitud entera de la barra. Vacío, el programa mira dónde la sujetan las piezas que llegan a ella." }));
/** De las viguetas: lo mismo, con lo que toma solo un forjado con su tablero encima. */
const DE_VIGUETAS: DefCampoMadera[] = [{ ...BORDES[0]!, defecto: "sujeto", ayuda: "0: sujeto en continuo por el tablero. Vacía, así. Si el tablero no las sujeta, la distancia entre sujeciones." }, { ...BORDES[1]!, defecto: "la luz", ayuda: "0: sujeto en continuo. Vacía: la luz del vano. Cuenta donde el momento es negativo." }, ...BETAS];
export const camposMadera = (clase: "pilar" | "viga" | "barra" | "viguetas"): DefCampoMadera[] => (clase === "pilar" ? BETAS : clase === "viguetas" ? DE_VIGUETAS : clase === "barra" ? [...BORDES, ...BETAS_BARRA] : [...BORDES, ...BETAS]);

/** `cargaCompartida`: «si» o vacío (sólo en las viguetas). */
export type BorradorMadera = Record<CampoMadera | "claseServicio" | "cargaCompartida", string>;
export const borradorMadera = (d: DatosMadera | undefined): BorradorMadera => ({ lcrSup: coma(d?.lcrSup), lcrInf: coma(d?.lcrInf), betaY: coma(d?.betaY), betaZ: coma(d?.betaZ), claseServicio: coma(d?.claseServicio), cargaCompartida: d?.cargaCompartida ? "si" : "" });

type Leido<T> = { ok: true; datos: T | null } | { ok: false; error: string };

export function leerMadera(b: Readonly<Partial<BorradorMadera>>): Leido<DatosMadera> {
  const d: DatosMadera = {};
  for (const k of CAMPOS_MADERA) {
    const v = numero(b[k]);
    if (v === undefined) continue;
    if (!Number.isFinite(v)) return { ok: false, error: `«${b[k]!.trim()}» no es un número.` };
    d[k] = v;
  }
  const s = numero(b.claseServicio);
  if (s !== undefined && CLASES_SERVICIO.includes(s as ClaseServicio)) d.claseServicio = s as ClaseServicio;
  if (b.cargaCompartida) d.cargaCompartida = true;
  const e = erroresDatosMadera(d);
  if (e.length) return { ok: false, error: `${e.join("; ")}.` };
  return { ok: true, datos: Object.keys(d).length ? d : null };
}

// ─── Un revestimiento ───────────────────────────────────────────────────────────────────────────

/** `""`, el de su tipo en la obra (o ninguno, en la obra); `ninguno`, ninguno aunque su tipo lo lleve. */
export type TipoRevestimiento = "" | "ninguno" | "yeso" | "yesoF" | "tablero" | "contrachapado" | "guarnecido" | "aislamiento" | "ensayo";
export interface BorradorProteccion {
  tipo: TipoRevestimiento;
  espesor: string;
  /** Placa F: el tiempo que aguanta sin caerse, min, del fabricante. */
  fallo: string;
  /** Sistema ensayado: su R y el ensayo. */
  resistencia: string;
  referencia: string;
  /** Acero: el d/λp del producto, m²K/W, cómo va («», por el contorno) y su nombre. */
  dLambda: string;
  forma: "" | "cajon";
  producto: string;
}

export const NOMBRE_REVESTIMIENTO: Record<Exclude<TipoRevestimiento, "" | "ninguno">, string> = { yeso: "Placa de yeso A o H", yesoF: "Placa de yeso F", tablero: "Tablero de madera", contrachapado: "Tablero contrachapado", guarnecido: "Mortero de yeso (sólo hormigón)", aislamiento: "Producto con su d/λp (sólo acero)", ensayo: "Sistema ensayado" };

export function borradorProteccion(p: Proteccion | null | undefined): BorradorProteccion {
  const v: BorradorProteccion = { tipo: p === null ? "ninguno" : "", espesor: "", fallo: "", resistencia: "", referencia: "", dLambda: "", forma: "", producto: "" };
  if (!p) return v;
  if (p.tipo === "ensayo") return { ...v, tipo: "ensayo", resistencia: String(p.resistencia), referencia: p.referencia ?? "" };
  if (p.tipo === "tablero") return { ...v, tipo: p.clase === "contrachapado" ? "contrachapado" : "tablero", espesor: coma(p.espesor) };
  if (p.tipo === "aislamiento") return { ...v, tipo: "aislamiento", dLambda: coma(p.dLambda), forma: p.forma === "cajon" ? "cajon" : "", producto: p.producto ?? "" };
  if (p.tipo === "guarnecido") return { ...v, tipo: "guarnecido", espesor: coma(p.espesor) };
  return { ...v, tipo: p.clase === "F" ? "yesoF" : "yeso", espesor: coma(p.espesor), fallo: coma(p.fallo) };
}

/** El revestimiento escrito: null, ninguno; undefined, el de su tipo. `antes`, el que había: lo que el formulario no enseña (la clase H, las juntas, la densidad) se conserva. */
export function leerProteccion(b: BorradorProteccion, antes?: Proteccion | null): { ok: true; proteccion: Proteccion | null | undefined } | { ok: false; error: string } {
  if (b.tipo === "") return { ok: true, proteccion: undefined };
  if (b.tipo === "ninguno") return { ok: true, proteccion: null };
  let p: Proteccion;
  if (b.tipo === "ensayo") p = { tipo: "ensayo", resistencia: (numero(b.resistencia) ?? NaN) as Resistencia, ...(b.referencia.trim() ? { referencia: b.referencia.trim() } : {}) };
  else if (b.tipo === "aislamiento") {
    const dLambda = numero(b.dLambda);
    if (dLambda === undefined) return { ok: false, error: "Falta el coeficiente de aislamiento d/λp del producto (m²K/W)." };
    p = { tipo: "aislamiento", dLambda, ...(b.forma ? { forma: b.forma } : {}), ...(b.producto.trim() ? { producto: b.producto.trim() } : {}) };
  } else {
    const espesor = numero(b.espesor);
    if (espesor === undefined) return { ok: false, error: "Falta el espesor del revestimiento (mm)." };
    if (b.tipo === "guarnecido") p = { tipo: "guarnecido", espesor };
    else if (b.tipo === "tablero" || b.tipo === "contrachapado") p = { tipo: "tablero", ...(b.tipo === "contrachapado" ? { clase: "contrachapado" as const } : {}), espesor, ...(antes?.tipo === "tablero" && antes.densidad !== undefined ? { densidad: antes.densidad } : {}) };
    else {
      const fallo = b.tipo === "yesoF" ? numero(b.fallo) : undefined;
      const clase = b.tipo === "yesoF" ? ("F" as const) : antes?.tipo === "yeso" && antes.clase === "H" ? ("H" as const) : undefined;
      p = { tipo: "yeso", ...(clase ? { clase } : {}), espesor, ...(fallo !== undefined ? { fallo } : {}), ...(antes?.tipo === "yeso" && antes.juntasAbiertas ? { juntasAbiertas: true } : {}) };
    }
  }
  const e = erroresProteccion(p);
  return e.length ? { ok: false, error: `${e[0]![0]!.toUpperCase()}${e[0]!.slice(1)}.` } : { ok: true, proteccion: p };
}

// ─── El incendio de una pieza ───────────────────────────────────────────────────────────────────

/** Cuántas caras dan al fuego: las de por defecto, las cuatro, tres (la superior, tapada) u otras escritas en el fichero. */
export type CarasBorrador = "" | "4" | "3" | "2" | "izquierda" | "derecha" | "otras";
export interface BorradorIncendio {
  resistencia: string;
  caras: CarasBorrador;
  /** De una losa maciza: la luz mayor entre la menor. */
  relacionLuces: string;
  proteccion: BorradorProteccion;
}
const TRES: CaraPieza[] = ["inferior", "izquierda", "derecha"];
const CUATRO: CaraPieza[] = ["superior", ...TRES];
const DOS: CaraPieza[] = ["izquierda", "derecha"];
const mismas = (a: readonly CaraPieza[], b: readonly CaraPieza[]) => a.length === b.length && b.every((x) => a.includes(x));

export const borradorIncendio = (d: DatosIncendio | undefined): BorradorIncendio => ({
  resistencia: d?.resistencia === undefined ? "" : String(d.resistencia),
  caras: !d?.caras ? "" : mismas(d.caras, CUATRO) ? "4" : mismas(d.caras, TRES) ? "3" : mismas(d.caras, DOS) ? "2" : d.caras.length === 1 && (d.caras[0] === "izquierda" || d.caras[0] === "derecha") ? d.caras[0] : "otras",
  relacionLuces: coma(d?.relacionLuces),
  proteccion: borradorProteccion(d?.proteccion),
});

export function leerIncendio(b: BorradorIncendio, antes?: DatosIncendio): Leido<DatosIncendio> {
  const d: DatosIncendio = {};
  const r = numero(b.resistencia);
  if (r !== undefined) d.resistencia = r as Resistencia;
  if (b.caras === "4") d.caras = [...CUATRO];
  else if (b.caras === "3") d.caras = [...TRES];
  else if (b.caras === "2") d.caras = [...DOS];
  else if (b.caras === "izquierda" || b.caras === "derecha") d.caras = [b.caras];
  else if (b.caras === "otras" && antes?.caras) d.caras = [...antes.caras];
  if (b.relacionLuces.trim()) d.relacionLuces = numero(b.relacionLuces) ?? NaN;
  const p = leerProteccion(b.proteccion, antes?.proteccion);
  if (!p.ok) return p;
  if (p.proteccion !== undefined) d.proteccion = p.proteccion;
  const e = erroresDatosIncendio(d);
  if (e.length) return { ok: false, error: `${e.join("; ")}.` };
  return { ok: true, datos: Object.keys(d).length ? d : null };
}

// ─── En el proyecto ─────────────────────────────────────────────────────────────────────────────

/** El armado del proyecto con los datos de una pieza puestos (null: quitados). */
export function ponerDatosPieza<K extends "madera" | "incendio">(previo: ArmadoProyecto | undefined, bloque: K, id: string, datos: NonNullable<ArmadoProyecto[K]>[string] | null): ArmadoProyecto {
  const { [bloque]: suyo, ...resto } = previo ?? {};
  const nuevo: Record<string, unknown> = { ...suyo };
  if (datos && Object.keys(datos).length) nuevo[id] = datos;
  else delete nuevo[id];
  return { ...resto, ...(Object.keys(nuevo).length ? { [bloque]: nuevo } : {}) } as ArmadoProyecto;
}

/** Las R del desplegable: «No se pide», R 30… */
export const OPCIONES_R: readonly [string, string][] = RESISTENCIAS.map((r) => [String(r), r ? `R ${r}` : "Ninguna"]);
