/**
 * Los casos del modelo físico, como los pide el generador de combinaciones (`src/combinaciones/`): los
 * usan las consultas, al generarlas, y el compilador, para avisar antes de calcular si salen demasiadas.
 */
import { excesoCombinaciones, type CasoCarga, type ExcesoCombinaciones } from "../combinaciones/generador.ts";
import { psiDe } from "../combinaciones/psi.ts";
import type { CasoFisico, ModeloFisico } from "./fisico.ts";
import { casosSismo, casosSismoDobles, varianteSismo, tieneEspectro } from "./sismo.ts";

/** Los casos con su `accion` (todos tienen que llevarla). */
export function casosCombinacion(casos: readonly CasoFisico[]): CasoCarga[] {
  // A-2: ψ por su nombre, a sus valores
  // A2-6: los casos Q sin familia con el mismo ψ por su nombre son una misma acción (la sobrecarga de
  // uso de una categoría partida en varios casos): van juntos, con el mismo coeficiente
  // F03: la de una cubierta sólo para conservación (G1) va sola (nota 7 de la tabla 3.1 del DB SE-AE)
  // La nieve por encima de 1 000 m, de duración media (DB SE-M tabla 2.2); por debajo, corta (la de una S)
  // ES4: un sismo del programa calculado con las escaleras sólo va con los demás calculados con ellas
  const variante = varianteSismo(casos);
  return casos.map((c) => {
    const { psi, ...a } = c.accion!;
    const simultaneo = a.tipo === "Q" && a.familia === undefined && typeof psi === "string" ? psi : undefined;
    return { ...a, ...(psi !== undefined ? { psi: psiDe(psi) } : {}), ...(simultaneo !== undefined ? { simultaneo } : {}), ...(psi === "uso-G1" ? { solo: true } : {}), ...(psi === "nieve-mas-de-1000" && a.duracion === undefined ? { duracion: "media" as const } : {}), ...(variante.has(c.id) ? { variante: variante.get(c.id)! } : {}), id: c.id };
  });
}

/**
 * F01, F02 (auditoría 5): si las combinaciones de un modelo ya resuelto (y validado) pasan del máximo,
 * con los casos del sismo del programa, que sólo añaden las consultas (`conEscaleras`: los de con y sin ellas, ES4). Null si no pasan o si algún caso
 * no lleva su acción (entonces no hay combinaciones).
 */
export function excesoDelModelo(m: ModeloFisico, conEscaleras = false): ExcesoCombinaciones | null {
  if (!m.casos.length || m.casos.some((c) => !c.accion)) return null;
  return excesoCombinaciones(casosCombinacion(tieneEspectro(m) ? [...m.casos, ...(conEscaleras ? casosSismoDobles() : casosSismo())] : m.casos));
}
