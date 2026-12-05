/**
 * Render de la capa de agente (A4, `docs/fem3d/agente.md` §10): las vistas de cada planta como
 * escenas (`escena.ts`) y su SVG (`svg.ts`). La CLI (`fem render`) las pasa a PNG.
 *
 * Puro: sin IO.
 */
import type { Consultas } from "../../compilador/consultas.ts";
import { conjuntoCombinaciones, seleccionPorDefecto, type ConjuntoCombinaciones } from "../combinaciones.ts";
import type { Resumen } from "../consultas.ts";
import { casosGravedad, FACTOR_GRAVEDAD_ELU, gravedad } from "../sensatezResultados.ts";
import { VISTAS_MODELO } from "./modelo.ts";
import { VISTAS_ARMADO } from "./armado.ts";
import { VISTAS_RESULTADOS } from "./resultados.ts";
import { MAGNITUDES_MURO } from "./muro.ts";

export * from "./escena.ts";
export { escenaASvg, LADO_MAXIMO } from "./svg.ts";
export { cantoSeccion, planoDeEje, PROFUNDIDAD_ALZADO, vistaAlzado, type ModoAlzado, type OpcionesAlzado, type PlanoAlzado } from "./alzado.ts";
export { ESFUERZOS_PLANO, vistaAlzadoDiagramas, type EsfuerzoPlano } from "./alzadoDiagramas.ts";
export { PlantaFisica, vistaCargas, vistaDiagnosticos, vistaModelo, type DatosVista } from "./modelo.ts";
export { CAMPOS, propositoCampo, capaMalla, envolventeCampo, ESFUERZOS_PLANTA, esfuerzoDeVista, ResultadosRender, vistaAxiles, vistaCampo, vistaDiagramas, vistaMalla, vistaVigas, type Campo, type Envolvente, type EsfuerzoPlanta } from "./resultados.ts";
export { escalaDeTexto, type EscalaMapa } from "./isovalores.ts";
export { ARMADURAS, escalaArmado, mapaArmado, NOMBRE_CORTO, tituloArmado, tramosArmado, UNIDAD_ARMADO, vistaArmado, VISTAS_ARMADO, type Armadura, type FiltroArmado, type MapaArmado, type OpcionesArmado, type TramoArmado } from "./armado.ts";
export { direccionBanda, envolventesBandas, gobierna, vistaBandas, type BandaEnvolvente, type DireccionBanda } from "./bandas.ts";
export { CLASE_CARGA, geometriaCargas, presionEn, textoCarga, vistaAlzadoCargas, type ClaseCarga, type GeometriaCarga } from "./cargas.ts";
export { COLOR_REACCION, reaccionesObjetos, vistaAlzadoReacciones, vistaReacciones, type ReaccionObjeto } from "./reacciones.ts";
export { celdasMuro, direccionMagnitud, MAGNITUDES_MURO, NOMBRES_MAGNITUD_MURO, UNIDAD_MAGNITUD_MURO, valorMagnitud, vistaMuro, vistaMurosPlanta, type CeldaMuro, type MagnitudMuro } from "./muro.ts";

/** MU2: los muros de cada planta coloreados por una magnitud de sus franjas. */
export const VISTAS_MUROS_PLANTA = MAGNITUDES_MURO.map((m) => `muros-${m}` as const);
/** MU2: cada muro desarrollado, con sus franjas coloreadas (una figura por muro, no por planta). */
export const VISTAS_MURO = MAGNITUDES_MURO.map((m) => `muro-${m}` as const);

export const VISTAS = [...VISTAS_MODELO, ...VISTAS_RESULTADOS, ...VISTAS_ARMADO, ...VISTAS_MUROS_PLANTA, ...VISTAS_MURO] as const;
export type Vista = (typeof VISTAS)[number];

/** Las vistas del modelo se dibujan sin calcular, también si no compila; las demás necesitan el cálculo. */
export const necesitaCalculo = (v: Vista): boolean => !(VISTAS_MODELO as readonly string[]).includes(v);

/** Qué combinaciones busca cada vista: los desplazamientos (uz), las reacciones (por defecto, la ELS característica, UI-11) o los esfuerzos. */
export const propositoDe = (v: Vista): "desplazamientos" | "esfuerzos" | "reacciones" => (v === "uz" ? "desplazamientos" : v === "reacciones" || v === "sigma" ? "reacciones" : "esfuerzos");

/**
 * Combinaciones por defecto de una vista con resultados: las de las consultas de A1 si todos los
 * casos llevan su acción; si no, la «gravedad» de A3 (factor 1 en uz y 1,4 en los esfuerzos) y, sin
 * casos gravitatorios, los casos sueltos.
 */
export function conjuntoPorDefecto(q: Consultas, res: Resumen, proposito: "desplazamientos" | "esfuerzos"): ConjuntoCombinaciones {
  const casos = q.fisico.casos;
  if (casos.length && casos.every((c) => c.accion)) {
    const r = conjuntoCombinaciones(q, seleccionPorDefecto(casos, proposito));
    if (r.valido) return r.valor;
  }
  const grav = casosGravedad(q.fisico, res);
  if (grav.length) return gravedad(q, grav, proposito === "desplazamientos" ? 1 : FACTOR_GRAVEDAD_ELU);
  const r = conjuntoCombinaciones(q, { tipo: "casos" });
  if (!r.valido) throw new Error("conjuntoPorDefecto: los casos sueltos no pueden fallar");
  return r.valor;
}

/** Nombre de fichero de una figura: planta, vista y caso, sin caracteres raros. */
export const nombreFigura = (planta: string, vista: string, caso?: string): string => [planta, vista, ...(caso ? [caso] : [])].map((x) => x.replace(/[^\w.-]+/g, "_")).join("-");
