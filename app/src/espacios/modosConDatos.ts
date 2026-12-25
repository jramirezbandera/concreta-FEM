/**
 * Qué modos de Resultados tienen algo que enseñar en este modelo: con qué se abre Resultados la primera
 * vez (sin haber elegido un modo) y qué se ofrece en uno que no tiene nada (Losas en una obra de pilares).
 */
import type { EstadoSesion } from "../../../src/visor/sesion.ts";
import type { ModoResultados } from "../contexto.ts";

/** `conBarras`: la obra tiene barras entre dos niveles (el resumen no las cuenta). De más a menos: las losas primero (el mapa de siempre), y las reacciones, que hay siempre, al final. */
export function modosConDatos(e: Pick<EstadoSesion, "resumen" | "cimentacion"> | null | undefined, conBarras = false): ModoResultados[] {
  const plantas = e?.resumen?.plantas ?? [];
  // Una zapata metida en el cálculo es una losa del modelo que se calcula, no un forjado
  const zapatas = new Set((e?.cimentacion ?? []).filter((c) => c.zapata).map((c) => c.losa));
  const r: ModoResultados[] = [];
  if (plantas.some((p) => p.losas?.some((l) => !zapatas.has(l.id)))) r.push("losas");
  if (plantas.some((p) => p.vigas)) r.push("vigas");
  if (plantas.some((p) => p.pilares)) r.push("pilares");
  if (conBarras) r.push("barras");
  if (plantas.some((p) => p.muros)) r.push("muros");
  r.push("reacciones");
  return r;
}
