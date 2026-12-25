/**
 * La herramienta «Zona de incendio» (IN-h, `docs/fem3d/incendio.md`): un polígono en la planta con su
 * nombre y su resistencia al fuego («Garaje», R 120). Las piezas de dentro toman su R; la que queda entre
 * dos, la mayor. Va a `obra.incendio.zonas` (fuera del modelo y de la huella: no recalcula). Se cambia y
 * se quita en Propiedades al elegirla (`src/editor/zonasIncendio.ts`) o en Datos de la obra, Incendio.
 *
 * Puro: sin IO.
 */
import { RESISTENCIAS, type Resistencia } from "../../comprobaciones/incendio/datos.ts";
import { ESTADO_INICIAL, type Borrador, type ContextoHerramienta, type EstadoHerramienta, type Evento, type Paso } from "./herramientas.ts";
import { borradorPolilinea, pasoPolilinea } from "./piezas.ts";
import type { Vec2 } from "../../compilador/fisico.ts";

export interface PlantillaZonaIncendio {
  /** Sin él, «Zona 1», «Zona 2»… */
  nombre?: string;
  /** Minutos; por defecto, R 120. */
  resistencia?: Resistencia;
}

export const R_ZONA_DEFECTO: Resistencia = 120;

/** El nombre de la zona nueva: el de la plantilla si está libre (si no, con un número) o «Zona n». */
export function nombreZona(ocupados: readonly string[], nombre: string | undefined): string {
  const base = nombre?.trim();
  if (base && !ocupados.includes(base)) return base;
  for (let i = base ? 2 : 1; ; i++) {
    const n = `${base || "Zona"} ${i}`;
    if (!ocupados.includes(n)) return n;
  }
}

export function pasoZonaIncendio(e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  const t = ctx.plantillas.zonaIncendio ?? {};
  return pasoPolilinea(e, ev, {
    min: 3,
    cerrable: true,
    que: "Una zona",
    terminar: (contorno) => {
      const inc = ctx.obra?.incendio;
      const zonas = inc?.zonas ?? [];
      const id = nombreZona(zonas.map((z) => z.id), t.nombre);
      const resistencia = RESISTENCIAS.includes(t.resistencia!) ? t.resistencia! : R_ZONA_DEFECTO;
      return {
        estado: ESTADO_INICIAL,
        hecho: { operacion: { op: "obra", obra: { ...ctx.obra, incendio: { ...inc, zonas: [...zonas, { id, planta: ctx.planta, contorno: contorno.map((p): Vec2 => [p[0], p[1]]), resistencia }] } } }, etiqueta: `Zona de incendio «${id}»` },
      };
    },
  });
}

export const borradorZonaIncendio = (e: EstadoHerramienta, cursor: Vec2 | null, r: Borrador): void => void borradorPolilinea(e, cursor, r, true);

export function ayudaZonaIncendio(e: EstadoHerramienta): string {
  const n = e.puntos.length;
  return n ? `Zona de incendio: el vértice siguiente (${n} puesto${n > 1 ? "s" : ""}); Intro o un clic en el primero la cierra. Esc anula.` : "Zona de incendio: el primer vértice de su contorno en la planta. Esc vuelve a Elegir.";
}
