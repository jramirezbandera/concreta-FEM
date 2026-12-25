/**
 * Las zonas de incendio ya dibujadas (IN-h, `docs/fem3d/incendio.md` §10): elegirlas, cambiarlas y
 * quitarlas. Van en `obra.incendio.zonas`, fuera del modelo, así que no son de ninguna tabla:
 *
 * - su id de selección, `<zona>/ZI`;
 * - cambiar una (nombre, resistencia, contorno) o quitarlas, como una operación `obra`;
 * - sus vértices, para arrastrarlos con Elegir como los de un forjado.
 *
 * Puro: sin IO.
 */
import type { ObraProyecto } from "../agente/obra.ts";
import type { Vec2 } from "../compilador/fisico.ts";
import type { ZonaIncendio } from "../comprobaciones/incendio/datos.ts";
import type { Operacion } from "./operaciones.ts";
import type { Asa } from "./transformar.ts";

const SUFIJO = "/ZI";

/** El id de selección de una zona. */
export const idZonaIncendio = (id: string): string => `${id}${SUFIJO}`;

/** La zona de un id de selección (si está en la obra), o null. */
export function leerIdZonaIncendio(obra: ObraProyecto | undefined, id: string): ZonaIncendio | null {
  if (!id.endsWith(SUFIJO)) return null;
  const n = id.slice(0, -SUFIJO.length);
  return obra?.incendio?.zonas?.find((z) => z.id === n) ?? null;
}

/** El nombre de la zona de un id de selección, o null si no es el de una zona. */
export const nombreZonaElegida = (obra: ObraProyecto | undefined, id: string): string | null => leerIdZonaIncendio(obra, id)?.id ?? null;

/** Las zonas de una planta, en su orden. */
export const zonasDePlanta = (obra: ObraProyecto | undefined, planta: string | null): ZonaIncendio[] => (obra?.incendio?.zonas ?? []).filter((z) => z.planta === planta);

/** La obra con otras zonas; sin ninguna, el campo desaparece (y `incendio`, si no lleva nada más). */
function conZonas(obra: ObraProyecto | undefined, zonas: ZonaIncendio[]): Operacion {
  const { zonas: _z, ...inc } = obra?.incendio ?? {};
  const { incendio: _i, ...resto } = obra ?? {};
  const nuevo = zonas.length ? { ...inc, zonas } : inc;
  return { op: "obra", obra: Object.keys(nuevo).length ? { ...resto, incendio: nuevo } : resto };
}

/** La zona `id` (su nombre) con otro nombre, otra resistencia u otro contorno. El editor rechaza un nombre vacío o repetido. */
export function cambiarZonaIncendio(obra: ObraProyecto | undefined, id: string, c: Partial<Pick<ZonaIncendio, "id" | "resistencia" | "contorno">>): Operacion {
  return conZonas(
    obra,
    (obra?.incendio?.zonas ?? []).map((z) => (z.id === id ? { ...z, ...c } : z)),
  );
}

/** Quita las zonas de unos ids de selección. */
export function quitarZonasIncendio(obra: ObraProyecto | undefined, ids: readonly string[]): { operacion: Operacion; etiqueta: string } {
  const fuera = new Set(ids);
  const zonas = obra?.incendio?.zonas ?? [];
  const quitadas = zonas.filter((z) => fuera.has(idZonaIncendio(z.id)));
  return {
    operacion: conZonas(
      obra,
      zonas.filter((z) => !fuera.has(idZonaIncendio(z.id))),
    ),
    etiqueta: quitadas.length === 1 ? `Quitar la zona de incendio «${quitadas[0]!.id}»` : `Quitar ${quitadas.length} zonas de incendio`,
  };
}

/** Los vértices de las zonas elegidas de la planta, para arrastrarlos. */
export function asasZonaIncendio(obra: ObraProyecto | undefined, ids: readonly string[], planta: string): Asa[] {
  return ids.flatMap((id) => {
    const z = leerIdZonaIncendio(obra, id);
    // La colección no se usa: la zona no es del modelo (la mueve `moverAsaZona`)
    return z?.planta === planta ? z.contorno.map((p, i): Asa => ({ id, coleccion: "losas", ruta: ["contorno", i], p: [p[0], p[1]] })) : [];
  });
}

/** El vértice `a` de una zona llevado a q. */
export function moverAsaZona(obra: ObraProyecto | undefined, a: Asa, q: Vec2): { ok: true; operacion: Operacion; avisos: string[]; elegidos?: string[] } | { ok: false; mensaje: string } {
  const z = leerIdZonaIncendio(obra, a.id);
  if (!z) return { ok: false, mensaje: "La zona de incendio ya no está." };
  if (z.contorno.some((p, i) => i !== a.ruta[1] && p[0] === q[0] && p[1] === q[1])) return { ok: false, mensaje: "Ahí ya hay otro vértice de la zona." };
  return { ok: true, operacion: cambiarZonaIncendio(obra, z.id, { contorno: z.contorno.map((p, i): Vec2 => (i === a.ruta[1] ? [q[0], q[1]] : [p[0], p[1]])) }), avisos: [] };
}
