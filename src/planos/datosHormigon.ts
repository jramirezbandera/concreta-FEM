/**
 * Fase PL, PL5 (`docs/fem3d/planos.md` §14): lo que hay que decir del hormigón de una obra para pedirlo y
 * colocarlo, y que el cálculo no necesita (`obra.hormigon`): su consistencia, su árido, su cemento, el
 * control y la vida útil. Sale en el cuadro de materiales de los planos; fuera de la huella. Puro.
 */
import type { ClaseExposicion, Consistencia, TipoCemento } from "../comprobaciones/concreta/lib/materiales/types.ts";

/** Los hormigones que se distinguen en el cuadro. */
export const ELEMENTOS_HORMIGON = ["cimentacion", "muros", "pilares", "forjados"] as const;
export type ElementoHormigon = (typeof ELEMENTOS_HORMIGON)[number];
export const NOMBRE_ELEMENTO: Readonly<Record<ElementoHormigon, string>> = { cimentacion: "Cimentación", muros: "Muros", pilares: "Pilares", forjados: "Vigas y forjados" };

export interface HormigonObra {
  /** La consistencia de cada uno. Por defecto, fluida en pilares, vigas y forjados (CE 33.5) y blanda en lo demás. */
  consistencia?: Partial<Record<ElementoHormigon, Consistencia>>;
  /** Las clases de exposición de cada uno. Por defecto, la de las armaduras de la obra. */
  exposicion?: Partial<Record<ElementoHormigon, ClaseExposicion[]>>;
  /** Tamaño máximo del árido, mm. Por defecto, 20. */
  arido?: number;
  /** El tipo de cemento. Sin él, el cuadro no lo dice. */
  cemento?: TipoCemento;
  /** El control de la ejecución (CE tabla 43.4.1): con el intenso, el margen del recubrimiento es de 5 mm en vez de 10. Por defecto, normal. */
  control?: "normal" | "intenso";
  /** La vida útil de proyecto, años. Por defecto, 50. */
  vidaUtil?: 50 | 100;
}

export const CONSISTENCIAS_OBRA: readonly Consistencia[] = ["seca", "plastica", "blanda", "fluida", "liquida"];
export const ARIDOS_OBRA = [12, 16, 20, 25, 32, 40] as const;
export const CLASES_EXPOSICION: readonly ClaseExposicion[] = ["X0", "XC1", "XC2", "XC3", "XC4", "XS1", "XS2", "XS3", "XD1", "XD2", "XD3", "XF1", "XF2", "XF3", "XF4", "XA1", "XA2", "XA3", "XM1", "XM2", "XM3"];
export const CEMENTOS: readonly TipoCemento[] = ["CEM I", "CEM II/A-D", "CEM II/A-P", "CEM II/A-S", "CEM II/A-V", "CEM II/B-S", "CEM II/B-P", "CEM II/B-V", "CEM III/A", "CEM III/B", "CEM IV", "CEM V"];

export const DATOS_HORMIGON = {
  consistencia: { cimentacion: "blanda", muros: "blanda", pilares: "fluida", forjados: "fluida" } as Record<ElementoHormigon, Consistencia>,
  arido: 20,
  control: "normal" as const,
  vidaUtil: 50 as const,
};

/** Lo que no vale de `obra.hormigon`, en frases sin el punto. */
export function erroresHormigonObra(h: HormigonObra | undefined): string[] {
  if (h === undefined) return [];
  const r: string[] = [];
  const una = (v: unknown, de: readonly unknown[], que: string) => {
    if (v !== undefined && !de.includes(v)) r.push(`${que} es ${de.join(", ")}, no ${JSON.stringify(v)}`);
  };
  for (const [k, v] of Object.entries(h.consistencia ?? {})) {
    una(k, ELEMENTOS_HORMIGON, "un elemento de hormigón");
    una(v, CONSISTENCIAS_OBRA, `la consistencia de ${k}`);
  }
  for (const [k, v] of Object.entries(h.exposicion ?? {})) {
    una(k, ELEMENTOS_HORMIGON, "un elemento de hormigón");
    if (!Array.isArray(v) || !v.length) r.push(`la exposición de ${k} es una lista de clases`);
    else for (const c of v) una(c, CLASES_EXPOSICION, `la clase de exposición de ${k}`);
  }
  if (h.arido !== undefined && !(Number.isFinite(h.arido) && h.arido >= 4 && h.arido <= 80)) r.push(`el tamaño máximo del árido va de 4 a 80 mm, y es ${String(h.arido)}`);
  una(h.cemento, CEMENTOS, "el cemento");
  una(h.control, ["normal", "intenso"], "el control de la ejecución");
  una(h.vidaUtil, [50, 100], "la vida útil");
  return r;
}
