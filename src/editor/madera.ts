/**
 * Fase MD (`docs/fem3d/madera.md`, MD-i): las uniones de la madera. Un herraje corriente no da un nudo rígido,
 * así que al dibujar una viga o una barra de madera sus extremos salen articulados (se cambia con «Uniones»),
 * y `sensatez/madera-empotrada` avisa de los que no lo están. Puro.
 */
import type { Liberacion, ModeloFisico, Viga } from "../compilador/fisico.ts";

/** ¿La sección es de un material de madera? */
export function seccionDeMadera(m: Pick<ModeloFisico, "secciones" | "materiales">, seccion: string | undefined): boolean {
  const s = m.secciones.find((x) => x.id === seccion);
  return !!s && m.materiales.find((x) => x.id === s.material)?.tipo === "madera";
}

const GIROS: Liberacion = [false, false, false, false, true, true];

/** Lo que se añade a una viga nueva de esa sección: los dos extremos articulados, si es de madera. */
export const unionesPorMadera = (m: ModeloFisico, seccion: string | undefined): Pick<Viga, "liberaciones"> => (seccionDeMadera(m, seccion) ? { liberaciones: { inicio: [...GIROS] as Liberacion, fin: [...GIROS] as Liberacion } } : {});
