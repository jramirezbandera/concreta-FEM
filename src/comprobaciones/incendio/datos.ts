/**
 * Fase IN (`docs/fem3d/incendio.md`): los datos del incendio, comunes a todos los materiales. Lo de la
 * obra va en `obra.incendio` (la resistencia exigida, la de cada planta, las zonas dibujadas y la
 * protección por tipo de pieza) y lo de cada pieza, en `armado.incendio`. Fuera de la huella: cambiarlos
 * no recalcula. Sin ninguna resistencia escrita, el incendio no se comprueba (IN-a).
 *
 * Puro: sin IO.
 */
import type { Vec2 } from "../../compilador/fisico.ts";

/** Las resistencias al fuego R que se exigen, minutos (DB SI 6, tablas 3.1 y 3.2); 0: no se le exige ninguna. */
export const RESISTENCIAS = [0, 30, 60, 90, 120, 180, 240] as const;
export type Resistencia = (typeof RESISTENCIAS)[number];

export const TIPOS_INCENDIO = ["pilares", "vigas", "barras", "viguetas", "losas", "muros"] as const;
export type TipoIncendio = (typeof TIPOS_INCENDIO)[number];

/** Las cuatro caras de una pieza: el canto va de la inferior a la superior y el ancho, de la izquierda (−y local) a la derecha. */
export const CARAS = ["superior", "inferior", "izquierda", "derecha"] as const;
export type CaraPieza = (typeof CARAS)[number];

/** El revestimiento de las caras expuestas de una pieza. */
export type Proteccion =
  /** Placa de yeso: el espesor es el de todas sus capas, mm. `fallo`: el tiempo que aguanta sin caerse, min (sólo la F, el del fabricante; sin él, se cae cuando la madera empieza a quemarse). */
  | { tipo: "yeso"; clase?: "A" | "H" | "F"; espesor: number; fallo?: number; juntasAbiertas?: boolean }
  /** Tablero de madera: el espesor es el de todas sus capas, mm; la densidad característica, kg/m³ (por defecto, 450). */
  | { tipo: "tablero"; clase?: "madera" | "contrachapado"; espesor: number; densidad?: number }
  /** Guarnecido de yeso o mortero de yeso, sólo en el hormigón: su espesor, mm, vale 1,8 veces como recubrimiento (DB SI C.2.4(2)). */
  | { tipo: "guarnecido"; espesor: number }
  /** Un producto con su coeficiente de aislamiento d/λp declarado, m²K/W, sólo en el acero (DB SI D.2.1): si sigue el contorno del perfil (por defecto: pintura, mortero proyectado) o va en cajón (placas). */
  | { tipo: "aislamiento"; dLambda: number; forma?: "contorno" | "cajon"; producto?: string }
  /** Un sistema ensayado: la R que da a esta pieza y de dónde sale. Vale en cualquier material. */
  | { tipo: "ensayo"; resistencia: Resistencia; referencia?: string };

/** Una zona con su propia resistencia, dibujada en una planta (IN-h). */
export interface ZonaIncendio {
  /** Su nombre («Garaje»). */
  id: string;
  planta: string;
  contorno: Vec2[];
  resistencia: Resistencia;
}

/** `obra.incendio`. */
export interface IncendioObra {
  /** La de toda la obra, minutos. */
  resistencia?: Resistencia;
  /** La de una planta: la de su forjado y la de los pilares que llegan a él. */
  plantas?: Record<string, Resistencia>;
  zonas?: ZonaIncendio[];
  /** Los áridos del hormigón: con calizos, el DB SI deja un 10 % menos de dimensiones y de recubrimiento en vigas, losas y forjados (C.2.1(3)). Por defecto, silíceos. */
  aridos?: "siliceos" | "calizos";
  /** El revestimiento de las piezas de cada tipo que no llevan otro. */
  proteccion?: Partial<Record<TipoIncendio, Proteccion>>;
  /** Cada sector de incendio ocupa una sola planta: hace falta para que un pilar de acero vaya por la tabla D.1 (DB SI D.2.2.1(2)). Sin escribirlo, sólo se da por bueno en un edificio de una planta. */
  sectorPorPlanta?: boolean;
}

/** `armado.incendio.<pieza>`: lo que esa pieza lleva distinto. */
export interface DatosIncendio {
  resistencia?: Resistencia;
  /** Las caras que da al fuego. Por defecto, las cuatro; en una viga con un forjado encima, todas menos la superior; en un muro, la izquierda y la derecha, salvo la que da al terreno. */
  caras?: CaraPieza[];
  /** Su revestimiento; null, ninguno (aunque su tipo lo lleve). */
  proteccion?: Proteccion | null;
  /** De una losa maciza que trabaja en dos direcciones: la luz mayor entre la menor (de 1 a 2). Sin ella, se comprueba como si trabajara en una (DB SI tabla C.4). */
  relacionLuces?: number;
}
export type DatosIncendioProyecto = Record<string, DatosIncendio>;

const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const esR = (x: unknown): x is Resistencia => (RESISTENCIAS as readonly unknown[]).includes(x);
const textoR = `una de ${RESISTENCIAS.join(", ")} (minutos)`;

export function erroresProteccion(p: unknown): string[] {
  if (!p || typeof p !== "object" || Array.isArray(p)) return ["la protección tiene que ser un objeto con su tipo (yeso, tablero, guarnecido, aislamiento o ensayo)"];
  const x = p as Record<string, unknown>;
  const r: string[] = [];
  const espesor = () => {
    if (!(num(x.espesor) && x.espesor > 0 && x.espesor <= 150)) r.push(`el espesor de la protección tiene que estar entre 0 y 150 mm, y es ${String(x.espesor)}`);
  };
  if (x.tipo === "yeso") {
    espesor();
    if (x.clase !== undefined && x.clase !== "A" && x.clase !== "H" && x.clase !== "F") r.push(`la placa de yeso tiene que ser A, H o F, y es ${String(x.clase)}`);
    if (x.fallo !== undefined && !(num(x.fallo) && x.fallo > 0 && x.fallo <= 240)) r.push(`el tiempo de fallo de la placa tiene que estar entre 0 y 240 min, y es ${String(x.fallo)}`);
    if (x.fallo !== undefined && x.clase !== "F") r.push("el tiempo de fallo del fabricante sólo cuenta en una placa F: las A y las H se caen cuando la madera empieza a quemarse (DB SI E.2.3.2.3)");
  } else if (x.tipo === "tablero") {
    espesor();
    if (x.clase !== undefined && x.clase !== "madera" && x.clase !== "contrachapado") r.push(`el tablero tiene que ser de madera o contrachapado, y es ${String(x.clase)}`);
    if (x.densidad !== undefined && !(num(x.densidad) && x.densidad >= 200 && x.densidad <= 1200)) r.push(`la densidad del tablero tiene que estar entre 200 y 1200 kg/m³, y es ${String(x.densidad)}`);
  } else if (x.tipo === "guarnecido") espesor();
  else if (x.tipo === "aislamiento") {
    if (!(num(x.dLambda) && x.dLambda > 0 && x.dLambda <= 2)) r.push(`el coeficiente de aislamiento d/λp tiene que estar entre 0 y 2 m²K/W (el espesor en metros entre la conductividad), y es ${String(x.dLambda)}`);
    if (x.forma !== undefined && x.forma !== "contorno" && x.forma !== "cajon") r.push(`el revestimiento tiene que ir por el contorno o en cajon, y va ${String(x.forma)}`);
  }
  else if (x.tipo === "ensayo") {
    if (!esR(x.resistencia) || !x.resistencia) r.push(`la resistencia ensayada tiene que ser ${textoR}, y es ${String(x.resistencia)}`);
  } else r.push(`la protección tiene que ser yeso, tablero, guarnecido, aislamiento o ensayo, y es ${String(x.tipo)}`);
  return r;
}

/** Lo que no vale de los datos de incendio de una pieza (vacío si valen). */
export function erroresDatosIncendio(d: unknown): string[] {
  if (!d || typeof d !== "object" || Array.isArray(d)) return ["tiene que ser un objeto con resistencia, caras o proteccion"];
  const x = d as DatosIncendio;
  const r: string[] = [];
  if (x.resistencia !== undefined && !esR(x.resistencia)) r.push(`la resistencia tiene que ser ${textoR}, y es ${String(x.resistencia)}`);
  if (x.caras !== undefined && !(Array.isArray(x.caras) && x.caras.every((c) => CARAS.includes(c)) && new Set(x.caras).size === x.caras.length)) r.push(`las caras expuestas tienen que ser ${CARAS.join(", ")}, sin repetir`);
  if (x.relacionLuces !== undefined && !(num(x.relacionLuces) && x.relacionLuces >= 1 && x.relacionLuces <= 2)) r.push(`la relación de luces tiene que estar entre 1 y 2 (con más, la losa trabaja en una dirección), y es ${String(x.relacionLuces)}`);
  if (x.proteccion !== undefined && x.proteccion !== null) r.push(...erroresProteccion(x.proteccion));
  return r;
}

/** Lo que no vale de los datos de incendio de la obra. `plantas`: las del modelo. */
export function erroresIncendioObra(o: IncendioObra | undefined, plantas: readonly string[]): { mensaje: string; ids?: string[] }[] {
  if (!o) return [];
  const r: { mensaje: string; ids?: string[] }[] = [];
  const hay = new Set(plantas);
  if (o.resistencia !== undefined && !esR(o.resistencia)) r.push({ mensaje: `La resistencia al fuego de la obra tiene que ser ${textoR}, y es ${String(o.resistencia)}.` });
  if (o.aridos !== undefined && o.aridos !== "siliceos" && o.aridos !== "calizos") r.push({ mensaje: `Los áridos del hormigón tienen que ser siliceos o calizos, y son ${String(o.aridos)}.` });
  for (const [p, x] of Object.entries(o.plantas ?? {})) {
    if (!hay.has(p)) r.push({ mensaje: `Hay una resistencia al fuego de la planta «${p}», que no es del modelo.`, ids: [p] });
    if (!esR(x)) r.push({ mensaje: `La resistencia al fuego de la planta ${p} tiene que ser ${textoR}, y es ${String(x)}.`, ids: [p] });
  }
  if (o.sectorPorPlanta !== undefined && typeof o.sectorPorPlanta !== "boolean") r.push({ mensaje: `Si cada sector de incendio ocupa una sola planta tiene que ser true o false, y es ${String(o.sectorPorPlanta)}.` });
  const vistas = new Set<string>();
  for (const z of o.zonas ?? []) {
    const n = `La zona de incendio «${String(z.id)}»`;
    if (typeof z.id !== "string" || !z.id.trim()) r.push({ mensaje: "Una zona de incendio no tiene nombre." });
    else if (vistas.has(z.id)) r.push({ mensaje: `${n} está dos veces.` });
    vistas.add(z.id);
    if (!hay.has(z.planta)) r.push({ mensaje: `${n} es de la planta «${String(z.planta)}», que no es del modelo.` });
    if (!esR(z.resistencia)) r.push({ mensaje: `${n} tiene que llevar ${textoR}, y lleva ${String(z.resistencia)}.` });
    if (!(Array.isArray(z.contorno) && z.contorno.length >= 3 && z.contorno.every((p) => Array.isArray(p) && p.length === 2 && p.every(num)))) r.push({ mensaje: `${n} necesita un contorno de al menos tres puntos.` });
  }
  for (const [t, p] of Object.entries(o.proteccion ?? {})) {
    if (!(TIPOS_INCENDIO as readonly string[]).includes(t)) r.push({ mensaje: `La protección contra el fuego va por tipo de pieza (${TIPOS_INCENDIO.join(", ")}), y hay una de «${t}».` });
    for (const e of erroresProteccion(p)) r.push({ mensaje: `La protección contra el fuego de ${t}: ${e}.` });
  }
  return r;
}

/** «placa de yeso F de 25 mm», «tablero de madera de 22 mm», «sistema ensayado, R 60 (informe 123)». */
export function textoProteccion(p: Proteccion): string {
  if (p.tipo === "aislamiento") return `${p.producto?.trim() || "revestimiento"} con d/λp = ${String(p.dLambda).replace(".", ",")} m²K/W${p.forma === "cajon" ? " en cajón" : ""}`;
  const mm = String(p.tipo === "ensayo" ? 0 : p.espesor).replace(".", ",");
  if (p.tipo === "yeso") return `placa de yeso ${p.clase ?? "A"} de ${mm} mm`;
  if (p.tipo === "tablero") return `tablero ${p.clase === "contrachapado" ? "contrachapado" : "de madera"} de ${mm} mm`;
  if (p.tipo === "guarnecido") return `mortero de yeso de ${mm} mm`;
  return `sistema ensayado, R ${p.resistencia}${p.referencia ? ` (${p.referencia})` : ""}`;
}
