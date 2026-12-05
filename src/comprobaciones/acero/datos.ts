/**
 * Fase AE (`docs/fem3d/acero.md`): los datos de las piezas de acero que son sólo de su comprobación
 * (`armado.acero` del proyecto). Aparte de `perfil.ts` para que quien sólo valida el proyecto no
 * cargue los módulos.
 *
 * Puro: sin IO.
 */

/**
 * Lo que la comprobación necesita saber de una pieza de acero y no está en el modelo (`armado.acero`,
 * por el id de la pieza; fuera de la huella: cambiarlo no recalcula). Lo que falta sale solo
 * (`docs/fem3d/acero.md`, AE-a y AE-b).
 */
export interface DatosAcero {
  /**
   * Coeficientes de la longitud de pandeo por flexión en el plano del canto (el eje fuerte, y) y en el
   * perpendicular (el débil, z): Lk = β·L, con L la del tramo de pilar entre plantas, la de la barra o
   * la del vano de la viga. Por defecto, 1: los esfuerzos ya llevan el segundo orden global (SO).
   */
  betaY?: number;
  betaZ?: number;
  /**
   * Vigas: distancia entre arriostramientos del ala superior y del ala inferior frente al vuelco, m
   * (0: arriostrada en continuo). Por defecto, la superior es 0 si el vano tiene un forjado encima y,
   * si no, su luz; la inferior, la luz del vano.
   */
  lcrSup?: number;
  lcrInf?: number;
}

/** Los datos de las piezas de acero del proyecto: por el id de la pieza (pilar, viga o barra). */
export type DatosAceroProyecto = Record<string, DatosAcero>;


const CAMPOS = ["betaY", "betaZ", "lcrSup", "lcrInf"] as const;

/** Lo que no vale de los datos de una pieza de acero (vacío si valen). */
export function erroresDatosAcero(d: unknown): string[] {
  if (!d || typeof d !== "object" || Array.isArray(d)) return ["tiene que ser un objeto con betaY, betaZ, lcrSup o lcrInf"];
  const r: string[] = [];
  for (const [k, v] of Object.entries(d)) {
    if (!(CAMPOS as readonly string[]).includes(k)) r.push(`«${k}» no es un dato de una pieza de acero (betaY, betaZ, lcrSup, lcrInf)`);
    else if (typeof v !== "number" || !Number.isFinite(v)) r.push(`${k} tiene que ser un número, y es ${String(v)}`);
    else if ((k === "betaY" || k === "betaZ") && !(v > 0 && v <= 10)) r.push(`${k} (el coeficiente de la longitud de pandeo) tiene que estar entre 0 y 10, y es ${v}`);
    else if ((k === "lcrSup" || k === "lcrInf") && !(v >= 0 && v <= 100)) r.push(`${k} (la distancia entre arriostramientos, m; 0 si el ala está arriostrada en continuo) tiene que estar entre 0 y 100, y es ${v}`);
  }
  return r;
}
