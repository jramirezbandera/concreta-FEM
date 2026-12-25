/**
 * Fase JU (`docs/fem3d/justificacion.md`): de qué sale cada fila que manda. Quien comprueba apunta aquí la entrada
 * con la que la ha sacado y la justificación la busca al volver a comprobar la pieza. No cambia ningún resultado, y
 * se borra solo con la fila.
 */
const ORIGEN = new WeakMap<object, unknown>();

/** Apunta de qué sale una fila. */
export function apuntar(fila: object, origen: unknown): void {
  ORIGEN.set(fila, origen);
}
export const origenDe = <T>(fila: object): T | undefined => ORIGEN.get(fila) as T | undefined;
