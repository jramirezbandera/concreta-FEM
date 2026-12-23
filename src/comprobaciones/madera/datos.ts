/**
 * Fase MD (`docs/fem3d/madera.md`): los datos de las piezas de madera que son sólo de su comprobación
 * (`armado.madera` del proyecto) y los de la obra (`obra.madera`). Fuera de la huella: cambiarlos no
 * recalcula. Aparte de las comprobaciones para que quien sólo valida el proyecto no cargue los módulos.
 *
 * Puro: sin IO.
 */

export type ClaseServicio = 1 | 2 | 3;

/** Lo que la comprobación necesita saber de una pieza de madera y no está en el modelo (por el id de la pieza). */
export interface DatosMadera {
  /**
   * Coeficientes de la longitud de pandeo en el plano del canto (eje fuerte, y) y en el perpendicular
   * (eje débil, z): Lk = β·L, con L la del tramo de pilar entre plantas, la de la barra o la del vano de
   * la viga. Por defecto, 1. En un par con nudillo, 1 entre nudos queda corto: la tabla G.1 del DB SE-M
   * da 0,8 veces el par entero en su plano (o el par entero, si el nudillo está alto).
   */
  betaY?: number;
  betaZ?: number;
  /**
   * Distancia entre los puntos que sujetan de lado el borde superior y el inferior frente al vuelco, m
   * (0: sujeto en continuo). Por defecto, el superior es 0 si la viga tiene un forjado encima y, si no, la
   * longitud de la pieza; el inferior, la longitud.
   */
  lcrSup?: number;
  lcrInf?: number;
  /** Clase de servicio de esta pieza (DB SE-M 2.2.2.2), si no es la de la obra: 1 interior, 2 a cubierto y abierta, 3 a la intemperie. */
  claseServicio?: ClaseServicio;
  /**
   * En las viguetas de un forjado: el tablero o la tarima que las une reparte la carga entre ellas, y sus
   * resistencias van por ksys = 1,1 (DB SE-M 2.2.1.2(4)). Por defecto, no. En incendio no se cuenta.
   */
  cargaCompartida?: boolean;
}

/** Los datos de las piezas de madera del proyecto: por el id de la pieza (pilar, viga o barra) o del paño, para todas sus viguetas. */
export type DatosMaderaProyecto = Record<string, DatosMadera>;

/** Lo común a la madera de la obra (`obra.madera`). */
export interface MaderaObra {
  /** Clase de servicio de las piezas que no llevan otra (por defecto, 1: ambiente interior). */
  claseServicio?: ClaseServicio;
}

export const CLASE_SERVICIO_DEFECTO: ClaseServicio = 1;
export const CLASES_SERVICIO: readonly ClaseServicio[] = [1, 2, 3];

const CAMPOS = ["betaY", "betaZ", "lcrSup", "lcrInf", "claseServicio", "cargaCompartida"] as const;

/** Lo que no vale de los datos de una pieza de madera (vacío si valen). */
export function erroresDatosMadera(d: unknown): string[] {
  if (!d || typeof d !== "object" || Array.isArray(d)) return [`tiene que ser un objeto con ${CAMPOS.join(", ")}`];
  const r: string[] = [];
  for (const [k, v] of Object.entries(d)) {
    if (!(CAMPOS as readonly string[]).includes(k)) r.push(`«${k}» no es un dato de una pieza de madera (${CAMPOS.join(", ")})`);
    else if (k === "claseServicio") {
      if (!CLASES_SERVICIO.includes(v as ClaseServicio)) r.push(`la clase de servicio tiene que ser 1, 2 o 3, y es ${String(v)}`);
    } else if (k === "cargaCompartida") {
      if (typeof v !== "boolean") r.push(`cargaCompartida tiene que ser verdadero o falso, y es ${String(v)}`);
    } else if (typeof v !== "number" || !Number.isFinite(v)) r.push(`${k} tiene que ser un número, y es ${String(v)}`);
    else if ((k === "betaY" || k === "betaZ") && !(v > 0 && v <= 10)) r.push(`${k} (el coeficiente de la longitud de pandeo) tiene que estar entre 0 y 10, y es ${v}`);
    else if ((k === "lcrSup" || k === "lcrInf") && !(v >= 0 && v <= 100)) r.push(`${k} (la distancia entre los puntos que sujetan ese borde, m; 0 si está sujeto en continuo) tiene que estar entre 0 y 100, y es ${v}`);
  }
  return r;
}

/** Lo que no vale de los datos de la madera de la obra. */
export function erroresMaderaObra(d: MaderaObra | undefined): string[] {
  return d?.claseServicio !== undefined && !CLASES_SERVICIO.includes(d.claseServicio) ? [`la clase de servicio de la madera de la obra tiene que ser 1, 2 o 3, y es ${String(d.claseServicio)}`] : [];
}
