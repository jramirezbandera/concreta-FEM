/**
 * Los cantos de las zapatas de la obra (`src/comprobaciones/cantosZapatas.ts`, §8.70): cuántos distintos como
 * mucho, o cuáles. `CampoCantos` es el control (también en Datos de la obra) y `CantosZapatas`, la tira de
 * Comprobación · Zapatas: los que hay, cuántas zapatas tiene cada uno, y volver a dimensionarlas todas con otros.
 */
import { useEffect, useState } from "react";
import { cantosDe, CANTOS_OBRA, leerCantos, textoCantos, type CantosZapatas as Cantos } from "../../../src/comprobaciones/cantosZapatas.ts";
import type { ArmadoProyecto } from "../../../src/agente/armaduraBase.ts";

export interface EstadoCantos {
  /** «1», «2»…, «0» (cada una el suyo) o «lista». */
  modo: string;
  lista: string;
}
export const estadoCantos = (c: Cantos | undefined): EstadoCantos => (Array.isArray(c) ? { modo: "lista", lista: textoCantos(c) } : { modo: String(c ?? CANTOS_OBRA), lista: "" });

/** Lo que se escribe en la obra (sin valor: el de por defecto) o por qué no vale. */
export function leerEstadoCantos(e: EstadoCantos): { valor: Cantos | undefined } | { error: string } {
  if (e.modo !== "lista") return { valor: Number(e.modo) === CANTOS_OBRA ? undefined : Number(e.modo) };
  const l = leerCantos(e.lista);
  return Array.isArray(l) ? { valor: l } : l;
}

const OPCIONES: readonly [string, string][] = [
  ["1", "Uno para todas"],
  ["2", "Dos como mucho"],
  ["3", "Tres como mucho"],
  ["lista", "Los que yo diga"],
  ["0", "Cada una, el suyo"],
];

export function CampoCantos({ id, estado, onCambio }: { id: string; estado: EstadoCantos; onCambio: (e: EstadoCantos) => void }) {
  const opciones = OPCIONES.some(([v]) => v === estado.modo) ? OPCIONES : [...OPCIONES.slice(0, 3), [estado.modo, `${estado.modo} como mucho`] as [string, string], ...OPCIONES.slice(3)];
  return (
    <span className="flex items-center gap-2">
      <select id={id} className="sel" value={estado.modo} onChange={(x) => onCambio({ ...estado, modo: x.target.value })} aria-label="Cantos distintos de las zapatas">
        {opciones.map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
      {estado.modo === "lista" && (
        <>
          <input id={`${id}-lista`} className="sel w-28 tabular-nums" value={estado.lista} placeholder="0,60; 0,90" onChange={(x) => onCambio({ ...estado, lista: x.target.value })} aria-label="Cantos de las zapatas, en metros" title="Uno o varios, separados por punto y coma: cada zapata toma el primero que le basta" />
          <span className="text-text-secondary">m</span>
        </>
      )}
    </span>
  );
}

export function CantosZapatas({ armado, ids, valor, ocupado, onAplicar }: { armado: ArmadoProyecto | undefined; ids: ReadonlySet<string>; valor: Cantos | undefined; ocupado: boolean; onAplicar: (valor: Cantos | undefined, soltar: boolean) => void }) {
  const clave = JSON.stringify(valor ?? null);
  const [e, setE] = useState(() => estadoCantos(valor));
  const [soltar, setSoltar] = useState(false);
  // Lo que cambie por otro lado (deshacer, Datos de la obra)
  useEffect(() => setE(estadoCantos(JSON.parse(clave) ?? undefined)), [clave]);
  const { cantos, fijadas } = cantosDe(armado, ids);
  const l = leerEstadoCantos(e);
  const mal = "error" in l;
  return (
    <div role="group" aria-label="Cantos de las zapatas" className="barra-proponer" data-cantos-zapatas>
      <span className="text-[12px] text-text-secondary">Cantos:</span>
      {cantos.length ? (
        <span className="text-[12px] tabular-nums" data-cantos-hay>
          {cantos.map((c) => `${textoCantos([c.h])} m en ${c.n}`).join(" · ")}
        </span>
      ) : (
        <span className="text-[12px]">sin zapatas dimensionadas</span>
      )}
      <span className="text-[12px] text-text-secondary">Se quiere:</span>
      <CampoCantos id="cantos-zapatas" estado={e} onCambio={setE} />
      {fijadas.length > 0 && (
        <label className="flex items-center gap-1.5 text-[12px]" title={`Tienen el canto fijado por usted y se quedan con él: ${fijadas.slice(0, 12).join(", ")}${fijadas.length > 12 ? ` y ${fijadas.length - 12} más` : ""}`}>
          <input type="checkbox" checked={soltar} onChange={(x) => setSoltar(x.target.checked)} />
          también {fijadas.length === 1 ? "la que tiene" : `las ${fijadas.length} que tienen`} el canto fijado a mano
        </label>
      )}
      <button type="button" className="btn" style={{ height: 24 }} disabled={ocupado || mal} title="Vuelve a dimensionar todas las zapatas con esos cantos: cada una toma el primero que le basta, y su lado y sus parrillas salen de nuevo. Se deshace con Ctrl+Z" onClick={() => !("error" in l) && onAplicar(l.valor, soltar)}>
        Aplicar a todas
      </button>
      {mal && e.lista.trim() !== "" && <span className="text-[12px] text-state-fail">{l.error}</span>}
    </div>
  );
}
