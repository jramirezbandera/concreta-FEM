/** Los esfuerzos de una barra en Resultados: cómo se llaman, su unidad y hacia dónde se dibujan. */
import type { EsfuerzoPlano } from "../../../src/agente/render/index.ts";
import type { Esfuerzo } from "../../../src/visor/datos.ts";

/**
 * `nombre`: con su letra, para las cabeceras y los paneles; `boton`, en la barra. La T sola se leía como
 * «tracción» (de la prueba de uso): el torsor y el axil llevan siempre su palabra.
 */
export const ESFUERZOS: { id: Esfuerzo; nombre: string; boton: string; unidad: string; abajo: boolean; plano: EsfuerzoPlano; title: string }[] = [
  { id: "My", nombre: "Flector My", boton: "My", unidad: "kN·m", abajo: true, plano: "M", title: "My: flexión en el plano x-z de la barra (la vertical de las vigas)" },
  { id: "Mz", nombre: "Flector Mz", boton: "Mz", unidad: "kN·m", abajo: true, plano: "M", title: "Mz: flexión en el plano x-y de la barra (la otra de los pilares)" },
  { id: "Vz", nombre: "Cortante Vz", boton: "Vz", unidad: "kN", abajo: false, plano: "V", title: "Vz: cortante según z (el vertical de las vigas)" },
  { id: "Vy", nombre: "Cortante Vy", boton: "Vy", unidad: "kN", abajo: false, plano: "V", title: "Vy: cortante según y" },
  { id: "T", nombre: "Torsor T", boton: "T torsor", unidad: "kN·m", abajo: false, plano: "T", title: "T: torsor, el momento que retuerce la barra (la tracción es N)" },
  { id: "N", nombre: "Axil N", boton: "N axil", unidad: "kN", abajo: false, plano: "N", title: "N: axil; positivo, tracción; negativo, compresión" },
];

/** «Axil N», «Torsor T»… */
export const nombreEsfuerzo = (e: Esfuerzo): string => ESFUERZOS.find((x) => x.id === e)!.nombre;
