/**
 * Lo que ha puesto el usuario en el armado de una pieza (`docs/fem3d/comprobaciones.md` §8.55).
 *
 * El armado de cada pieza puede llevar `fijas`: las rutas de las armaduras (y, en la cimentación, de
 * las medidas) que ha escrito el usuario («inferior», «cercosInicio», «inferior.x», «B»…). «Proponer»
 * las conserva tal cual y busca lo demás con ellas; si con ellas no se cumple, lo dice y no las toca.
 * No cuentan en la comprobación: sólo dicen de quién es cada cosa.
 */
export interface ConFijas {
  fijas?: string[];
}
type Leido = { fijas?: readonly string[] } | null | undefined;

export function leerRuta(o: unknown, ruta: string): unknown {
  return ruta.split(".").reduce<unknown>((x, k) => (x && typeof x === "object" ? (x as Record<string, unknown>)[k] : undefined), o);
}

/** Escribe un valor en su ruta (undefined: lo quita), creando los objetos que falten. */
export function escribirRuta(o: Record<string, unknown>, ruta: string, v: unknown): void {
  const claves = ruta.split(".");
  let x = o;
  for (const k of claves.slice(0, -1)) x = (x[k] && typeof x[k] === "object" ? x[k] : (x[k] = {})) as Record<string, unknown>;
  const k = claves[claves.length - 1]!;
  if (v === undefined) delete x[k];
  else x[k] = v;
}

/** ¿Es del usuario lo de esa ruta? */
export const esFija = (x: Leido, ruta: string): boolean => !!x?.fijas?.includes(ruta);
/** ¿Hay algo del usuario en la pieza? */
export const conFijas = (x: Leido): boolean => !!x?.fijas?.length;
/** Lo del usuario en esa ruta: su valor, si es suyo y está escrito. */
export const fijaDe = <T>(x: Leido, ruta: string): T | undefined => (esFija(x, ruta) ? (leerRuta(x, ruta) as T | undefined) : undefined);
/** Un armado propuesto, con las marcas de lo que era del usuario. */
export const conMarcas = <T extends ConFijas>(a: T, previo: Leido): T => (previo?.fijas?.length ? { ...a, fijas: [...previo.fijas] } : a);
/** El motivo de quedarse sin propuesta, diciendo que se ha buscado con lo del usuario. */
export const motivoConFijas = (motivo: string, previo: Leido): string => (conFijas(previo) ? `con lo que ha fijado usted no se llega: ${motivo}` : motivo);

/**
 * Las medidas que cambia el usuario en Modelo (`claves`: el lado, el canto, el vuelo…), apuntadas como
 * suyas; la que deja vacía deja de serlo (la propone el programa).
 */
export function marcarMedidas<T extends ConFijas>(previo: T, nuevo: T, claves: readonly (keyof T & string)[]): T {
  const fijas = new Set(nuevo.fijas ?? []);
  for (const k of claves) {
    if (previo[k] === nuevo[k]) continue;
    if (nuevo[k] === undefined) fijas.delete(k);
    else fijas.add(k);
  }
  const { fijas: _f, ...resto } = nuevo;
  return { ...resto, ...(fijas.size ? { fijas: [...fijas].sort() } : {}) } as T;
}

export const erroresFijas = (x: { fijas?: unknown }): string[] => (x.fijas === undefined || (Array.isArray(x.fijas) && x.fijas.every((k) => typeof k === "string" && k !== "")) ? [] : ["fijas es una lista de rutas del armado (textos)"]);
