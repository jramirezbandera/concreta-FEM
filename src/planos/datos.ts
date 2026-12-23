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
  /** Como se quiere leer: «Diciembre 2026». */
  fecha?: string;
}

export interface PlanosProyecto extends DatosCajetin {
  /** El tamaño de la hoja de todas las láminas; sin él, el que elige el programa. */
  formato?: "A3" | "A2" | "A1" | "A0";
  /** La escala de las plantas (50 es 1:50); sin ella, la que elige el programa. */
  escala?: 50 | 100 | 200;
  /** La tabla de plumas (.ctb) de las presentaciones del DXF, por su nombre; sin ella, la de blanco y negro. */
  plumas?: string;
}

/** Los campos de texto, en su orden. */
export const CAMPOS_CAJETIN = ["promotor", "situacion", "tecnico", "colegiado", "expediente", "fecha"] as const satisfies readonly (keyof DatosCajetin)[];

/** `planos` sin los textos en blanco; undefined si no queda nada. */
export function limpiarPlanos(p: PlanosProyecto | null | undefined): PlanosProyecto | undefined {
  if (!p) return undefined;
  const r: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p)) {
    const x = typeof v === "string" ? v.trim() : v;
    if (x !== undefined && x !== null && x !== "") r[k] = x;
  }
  return Object.keys(r).length ? (r as PlanosProyecto) : undefined;
}

export function comprobarPlanos(p: PlanosProyecto | undefined): Diagnostico[] {
  // El nombre de la tabla va al DXF, línea a línea: ni rutas ni saltos
  if (p?.plumas !== undefined && !/^[^\\/:*?"<>|\r\n]+\.ctb$/i.test(p.plumas)) return [{ codigo: "planos/plumas", severidad: "error", mensaje: `La tabla de plumas de los planos tiene que ser el nombre de un fichero .ctb, sin su carpeta, y es «${p.plumas}».` }];
  return [];
}
