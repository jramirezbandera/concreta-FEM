/**
 * El cajetín propio (PL5, `src/planos/cajetin.ts`): se carga de un DXF una vez y se queda en este navegador,
 * para todas las obras. No va en el proyecto.
 */
import { useSyncExternalStore } from "react";
import { esCajetin, leerCajetin, type CajetinPropio } from "../../../src/planos/cajetin.ts";

const CLAVE = "fem.cajetin";
export interface CajetinGuardado {
  fichero: string;
  cajetin: CajetinPropio;
}

let actual: CajetinGuardado | null | undefined;
const oyentes = new Set<() => void>();

export function cajetinGuardado(): CajetinGuardado | null {
  if (actual !== undefined) return actual;
  actual = null;
  try {
    const x = JSON.parse(localStorage.getItem(CLAVE) ?? "null") as CajetinGuardado | null;
    if (x && typeof x.fichero === "string" && esCajetin(x.cajetin)) actual = x;
  } catch {
    // (sin almacenamiento, o algo que no es un cajetín: el neutro)
  }
  return actual;
}

function poner(x: CajetinGuardado | null): void {
  actual = x;
  try {
    if (x) localStorage.setItem(CLAVE, JSON.stringify(x));
    else localStorage.removeItem(CLAVE);
  } catch {
    // (sin sitio: vale hasta cerrar la página)
  }
  for (const f of oyentes) f();
}

/** Carga un DXF; lo que conviene saber de él, o por qué no vale. */
export async function cargarCajetin(f: File): Promise<{ avisos: string[] } | { error: string }> {
  try {
    const { cajetin, avisos } = leerCajetin(new Uint8Array(await f.arrayBuffer()));
    poner({ fichero: f.name, cajetin });
    return { avisos };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
export const quitarCajetin = (): void => poner(null);
/** Para las pruebas: vuelve a leerlo del navegador. */
export const olvidarCajetin = (): void => void (actual = undefined);

export const useCajetin = (): CajetinGuardado | null =>
  useSyncExternalStore((f) => {
    oyentes.add(f);
    return () => oyentes.delete(f);
  }, cajetinGuardado);
