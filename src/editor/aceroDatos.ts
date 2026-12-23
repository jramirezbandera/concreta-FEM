/**
 * Fase AE (`docs/fem3d/acero.md`): los datos de una pieza de acero que no están en el modelo
 * (`armado.acero.<id>`: sus β de pandeo y la distancia entre arriostramientos de cada ala), como
 * campos de texto para un formulario y de vuelta.
 *
 * Puro: sin IO.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import { erroresDatosAcero, type DatosAcero } from "../comprobaciones/acero/datos.ts";

export const CAMPOS_ACERO = ["lcrSup", "lcrInf", "betaY", "betaZ"] as const;
export type CampoAcero = (typeof CAMPOS_ACERO)[number];

export interface DefCampoAcero {
  clave: CampoAcero;
  etiqueta: string;
  unidad?: string;
  /** Lo que vale vacío. */
  defecto: string;
  ayuda: string;
}

const BETAS: DefCampoAcero[] = [
  { clave: "betaY", etiqueta: "β en el plano del canto", defecto: "1", ayuda: "Coeficiente de la longitud de pandeo en el plano del canto (eje fuerte): Lk = β·L, con L la de la pieza entre nudos. Vacío, 1: los esfuerzos llevan ya el segundo orden global." },
  { clave: "betaZ", etiqueta: "β en el otro plano", defecto: "1", ayuda: "Coeficiente de la longitud de pandeo en el plano perpendicular al canto (eje débil). Vacío, 1." },
];
const ALAS: DefCampoAcero[] = [
  { clave: "lcrSup", etiqueta: "Ala superior, entre arriostramientos", unidad: "m", defecto: "automática", ayuda: "Distancia entre los puntos que sujetan el ala superior frente al vuelco. 0: sujeta en continuo. Vacía: 0 si el vano tiene forjado encima y, si no, la luz del vano." },
  { clave: "lcrInf", etiqueta: "Ala inferior, entre arriostramientos", unidad: "m", defecto: "la luz", ayuda: "Distancia entre los puntos que sujetan el ala inferior frente al vuelco. 0: sujeta en continuo. Vacía: la luz del vano." },
];

/** De las barras: las longitudes de pandeo salen de las piezas que llegan a ellas (MD3). */
const BETAS_BARRA: DefCampoAcero[] = BETAS.map((x) => ({ ...x, defecto: "automático", ayuda: "Lk = β·L, con L la longitud entera de la barra. Vacío, el programa mira dónde la sujetan las piezas que llegan a ella." }));

/** Los campos de una pieza de acero: en una viga, los arriostramientos de sus alas y los β (por si lleva axil); en un pilar o una barra, los β. */
export const camposAcero = (clase: "pilar" | "viga" | "barra"): DefCampoAcero[] => (clase === "viga" ? [...ALAS, ...BETAS] : clase === "barra" ? BETAS_BARRA : BETAS);

const coma = (v: number): string => String(v).replace(".", ",");

/** Lo escrito en el proyecto, como textos (vacío lo que no está). */
export function borradorAcero(d: DatosAcero | undefined): Record<CampoAcero, string> {
  return { lcrSup: d?.lcrSup !== undefined ? coma(d.lcrSup) : "", lcrInf: d?.lcrInf !== undefined ? coma(d.lcrInf) : "", betaY: d?.betaY !== undefined ? coma(d.betaY) : "", betaZ: d?.betaZ !== undefined ? coma(d.betaZ) : "" };
}

/** Los textos de un formulario, como datos (sólo lo escrito); o lo que está mal. */
export function leerAcero(campos: Readonly<Partial<Record<CampoAcero, string>>>): { ok: true; datos: DatosAcero | null } | { ok: false; error: string } {
  const d: DatosAcero = {};
  for (const k of CAMPOS_ACERO) {
    const t = (campos[k] ?? "").trim();
    if (!t) continue;
    const v = Number(t.replace(",", "."));
    if (!Number.isFinite(v)) return { ok: false, error: `«${t}» no es un número.` };
    d[k] = v;
  }
  const errores = erroresDatosAcero(d);
  if (errores.length) return { ok: false, error: errores.join(" ") };
  return { ok: true, datos: Object.keys(d).length ? d : null };
}

/** El armado del proyecto con los datos de acero de una pieza puestos (null: quitados). */
export function ponerDatosAcero(previo: ArmadoProyecto | undefined, id: string, datos: DatosAcero | null): ArmadoProyecto {
  const { acero, ...resto } = previo ?? {};
  const nuevo = { ...acero };
  if (datos && Object.keys(datos).length) nuevo[id] = datos;
  else delete nuevo[id];
  return { ...resto, ...(Object.keys(nuevo).length ? { acero: nuevo } : {}) };
}
