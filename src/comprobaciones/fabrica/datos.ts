/**
 * Fase FA, FA2 (`docs/fem3d/fabrica.md` §12): los datos de los muros de fábrica que son sólo de su
 * comprobación: los de la obra (`obra.fabrica`) y los de cada muro (`armado.fabrica.<muro>`). Fuera de la
 * huella: cambiarlos no recalcula. Aparte de las comprobaciones para que quien sólo valida el proyecto no
 * las cargue. Puro: sin IO.
 */
import { CONTROLES_FABRICA, EJECUCIONES_FABRICA, type ControlFabrica, type EjecucionFabrica } from "../../normas/cteFabricaCalculo.ts";

/** Lo común a la fábrica de la obra (`obra.fabrica`). */
export interface FabricaObra {
  /** Categoría del control de fabricación de las piezas (DB SE-F 8.1.1): I, si el fabricante garantiza la resistencia, o II (por defecto). */
  control?: ControlFabrica;
  /** Categoría de la ejecución (DB SE-F 8.2.1): A, B (por defecto) o C. */
  ejecucion?: EjecucionFabrica;
}

/** Lo que la comprobación necesita saber de un muro de fábrica y no está en el modelo (por el id del muro). */
export interface DatosFabricaMuro {
  /**
   * Lo que entran en el muro los forjados y las vigas que apoyan en él, mm. Por defecto se supone que el
   * forjado cubre todo el espesor y que las vigas entran la mitad; con ella escrita, el forjado de hormigón
   * que entra al menos 2/3 del espesor y 85 mm baja la altura de pandeo a 0,75 veces la libre (5.2.4(5)).
   */
  entrega?: number;
  /** El muro da al interior del edificio aunque sólo le llegue forjado por un lado: no le da el viento y su espesor mínimo con sismo es el de un muro interior. */
  interior?: boolean;
}

export const FABRICA_DEFECTO: Readonly<Required<FabricaObra>> = { control: "II", ejecucion: "B" };

const CAMPOS = ["entrega", "interior"] as const;

/** Lo que no vale de los datos de un muro de fábrica (vacío si valen). `espesor`, el del muro, mm. */
export function erroresDatosFabrica(d: unknown, espesor?: number): string[] {
  if (!d || typeof d !== "object" || Array.isArray(d)) return [`tiene que ser un objeto con ${CAMPOS.join(", ")}`];
  const r: string[] = [];
  for (const [k, v] of Object.entries(d)) {
    if (!(CAMPOS as readonly string[]).includes(k)) r.push(`«${k}» no es un dato de un muro de fábrica (${CAMPOS.join(", ")})`);
    else if (k === "interior") {
      if (typeof v !== "boolean") r.push(`interior tiene que ser verdadero o falso, y es ${String(v)}`);
    } else if (typeof v !== "number" || !Number.isFinite(v) || !(v >= 20)) r.push(`la entrega tiene que ser de al menos 20 mm, y es ${String(v)}`);
    else if (espesor !== undefined && v > espesor + 1e-6) r.push(`la entrega (${v} mm) no puede pasar del espesor del muro (${Math.round(espesor)} mm)`);
  }
  return r;
}

/** Lo que no vale de los datos de la fábrica de la obra. */
export function erroresFabricaObra(d: FabricaObra | undefined): string[] {
  const r: string[] = [];
  if (d?.control !== undefined && !CONTROLES_FABRICA.includes(d.control)) r.push(`el control de fabricación de la fábrica tiene que ser ${CONTROLES_FABRICA.join(" o ")}, y es ${String(d.control)}`);
  if (d?.ejecucion !== undefined && !EJECUCIONES_FABRICA.includes(d.ejecucion)) r.push(`la categoría de ejecución de la fábrica tiene que ser A, B o C, y es ${String(d.ejecucion)}`);
  return r;
}

/** Lo de la fábrica de un proyecto (`obra.fabrica` y `armado.fabrica`), como opción de la comprobación de los muros. */
export interface ContextoFabrica {
  obra?: FabricaObra;
  muros?: Record<string, DatosFabricaMuro>;
}

export function contextoFabrica(obra: { fabrica?: FabricaObra } | undefined, armado: { fabrica?: Record<string, DatosFabricaMuro> } | undefined): { fabrica?: ContextoFabrica } {
  if (!obra?.fabrica && !armado?.fabrica) return {};
  return { fabrica: { ...(obra?.fabrica ? { obra: obra.fabrica } : {}), ...(armado?.fabrica ? { muros: armado.fabrica } : {}) } };
}
