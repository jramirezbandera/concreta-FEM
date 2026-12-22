/**
 * La acción de un caso como tarjetas (interfaz v5, `docs/fem3d/interfaz-v5.md` §3.4): cada una con su
 * letra de color, su nombre y lo que es, en vez de un desplegable con «G · permanente…». Escribe la
 * columna `tipo` de la tabla Casos, como el desplegable que sustituye.
 */
import type { Fila } from "../../../src/editor/celdas.ts";
import { ACCIONES, type TipoAccion } from "./explicaciones.ts";

const ORDEN: readonly TipoAccion[] = ["G", "Q", "S", "W", "E", "T", "A", "N"];

export function ElegirAccion({ fila, escribir, activo }: { fila: Fila; escribir: (clave: string, valor: string) => void; activo?: string | null }) {
  const actual = (fila.tipo ?? "").trim().toUpperCase();
  return (
    <div className="v5-acciones" role="radiogroup" aria-label="acción" data-activo={activo === "tipo" || undefined}>
      {ORDEN.map((t) => (
        <button key={t} type="button" role="radio" aria-checked={actual === t} title={ACCIONES[t].que} data-clave={actual === t ? "tipo" : undefined} onClick={() => escribir("tipo", t)}>
          <span className="acc-letra" data-acc={t}>
            {t}
          </span>
          <span className="v5-accion-texto">
            <b>{ACCIONES[t].nombre}</b>
            <small>{ACCIONES[t].breve}</small>
          </span>
        </button>
      ))}
      <button type="button" role="radio" aria-checked={!actual} className="v5-accion-sin" title="Se calcula, pero no entra en las combinaciones del CTE" onClick={() => escribir("tipo", "")}>
        Sin acción: fuera de las combinaciones
      </button>
    </div>
  );
}
