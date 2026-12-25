/**
 * Fase PL (`docs/fem3d/planos.md` §3.5): lo que el proyecto guarda de sus planos, en `planos`: los
 * datos del cajetín y, si no se dejan al programa, el formato, la escala y la tabla de plumas. Fuera de
 * la huella: no cambia el cálculo.
 */
import type { Diagnostico } from "../motor/diagnosticos.ts";

/** Los datos del cajetín; lo que falta sale en blanco. El nombre de la obra es el del proyecto. */
export interface DatosCajetin {
  promotor?: string;
  situacion?: string;
  tecnico?: string;
  colegiado?: string;
  expediente?: string;
  /** Qué es el documento («Proyecto de ejecución»): sólo lo llevan los cajetines propios con un atributo TIPO. */
  documento?: string;
  /** Como se quiere leer: «Diciembre 2026». */
  fecha?: string;
}

/** Una línea marcada en planta por la que se saca un alzado, m. */
export interface LineaAlzado {
  /** «S1». */
  id: string;
  desde: [number, number];
  hasta: [number, number];
}

/** Los alzados que se apartan de los que tocan según el modelo. */
export interface AlzadosProyecto {
  /** Los ejes que salen solos y no se quieren, y los que se añaden, por su id. */
  quitados?: string[];
  anadidos?: string[];
  lineas?: LineaAlzado[];
}

export interface PlanosProyecto extends DatosCajetin {
  /** El tamaño de la hoja de todas las láminas; sin él, el que elige el programa. */
  formato?: "A3" | "A2" | "A1" | "A0";
  /** La escala de las plantas (50 es 1:50); sin ella, la que elige el programa. */
  escala?: 50 | 100 | 200;
  /** La tabla de plumas (.ctb) de las presentaciones del DXF, por su nombre; sin ella, la de blanco y negro. */
  plumas?: string;
  /** Con el despiece barra a barra y los cuadros de acero, para el taller; sin él, los planos sólo llevan el armado. */
  despiece?: boolean;
  /** Las láminas que no se quieren, por su id. */
  quitadas?: string[];
  /** Lo movido a mano (rótulos, cotas, vistas y cuadros): cuánto, en mm de papel [derecha, arriba]. */
  movidos?: Record<string, [number, number]>;
  /** Las vistas (un pórtico, un alzado, un detalle…) pasadas a otra lámina de su clase: por su nombre, el id de la lámina. Con `+1` al final, una lámina nueva. */
  vistas?: Record<string, string>;
  /** Los detalles constructivos que se apartan de lo que toca según el modelo: los que no se quieren y los que se añaden, por su id. */
  detalles?: { quitados?: string[]; anadidos?: string[] };
  /** Los alzados por ejes: los que tocan (diagonales, pórticos de acero o de madera) salen solos. */
  alzados?: AlzadosProyecto;
}

/** Los campos de texto, en su orden. */
export const CAMPOS_CAJETIN = ["promotor", "situacion", "tecnico", "colegiado", "expediente", "documento", "fecha"] as const satisfies readonly (keyof DatosCajetin)[];

/** `planos` sin los textos en blanco; undefined si no queda nada. */
export function limpiarPlanos(p: PlanosProyecto | null | undefined): PlanosProyecto | undefined {
  if (!p) return undefined;
  const r: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p)) {
    let x: unknown = typeof v === "string" ? v.trim() : v;
    if ((k === "detalles" || k === "alzados") && x && typeof x === "object") x = Object.fromEntries(Object.entries(x).filter(([, y]) => Array.isArray(y) && y.length));
    const vacio = Array.isArray(x) ? !x.length : typeof x === "object" && x !== null && !Object.keys(x).length;
    if (x !== undefined && x !== null && x !== "" && x !== false && !vacio) r[k] = x;
  }
  return Object.keys(r).length ? (r as PlanosProyecto) : undefined;
}

export function comprobarPlanos(p: PlanosProyecto | undefined): Diagnostico[] {
  const vistas = new Set<string>();
  for (const l of p?.alzados?.lineas ?? []) {
    if (!(Math.hypot(l.hasta[0] - l.desde[0], l.hasta[1] - l.desde[1]) >= 0.1)) return [{ codigo: "planos/alzado", severidad: "error", mensaje: `La línea ${l.id} de los alzados necesita dos puntos separados al menos 10 cm.` }];
    if (vistas.has(l.id)) return [{ codigo: "planos/alzado", severidad: "error", mensaje: `Hay dos líneas de alzado con el nombre ${l.id}.` }];
    vistas.add(l.id);
  }
  // El nombre de la tabla va al DXF, línea a línea: ni rutas ni saltos
  if (p?.plumas !== undefined && !/^[^\\/:*?"<>|\r\n]+\.ctb$/i.test(p.plumas)) return [{ codigo: "planos/plumas", severidad: "error", mensaje: `La tabla de plumas de los planos tiene que ser el nombre de un fichero .ctb, sin su carpeta, y es «${p.plumas}».` }];
  return [];
}
