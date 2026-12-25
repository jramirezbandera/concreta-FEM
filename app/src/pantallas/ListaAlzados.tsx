/**
 * Los alzados por ejes en Documentos (fase PL, `docs/fem3d/planos.md` §18): los ejes con diagonales o con
 * pórticos de acero o de madera salen puestos; los demás se añaden con su casilla, y cualquier otro plano,
 * con una línea marcada en planta.
 */
import { X } from "lucide-react";
import type { DatosPlanos } from "../../../src/visor/planos.ts";

type Alzado = DatosPlanos["alzados"][number];

export function ListaAlzados({ alzados, trazando, onCambio, onVer, onTrazar }: { alzados: readonly Alzado[]; /** Se está marcando una línea. */ trazando: boolean; /** Sin él, no se cambian. */ onCambio?: (x: Alzado, poner: boolean) => void; onVer: (lamina: string) => void; /** Marcar una línea en planta; sin él, no se puede. */ onTrazar?: () => void }) {
  const tocan = alzados.filter((x) => !x.linea && (x.motivo || x.puesto));
  const otros = alzados.filter((x) => !x.linea && !x.motivo && !x.puesto);
  const lineas = alzados.filter((x) => x.linea);
  const lamina = (x: Alzado) =>
    x.lamina && (
      <button type="button" className="btn denso" onClick={() => onVer(x.lamina!.id)} title={`Ver el alzado: ${x.nombre}`}>
        {x.lamina.numero}
      </button>
    );
  const fila = (x: Alzado) => (
    <div key={x.id} className="fila-detalle">
      <label>
        <input type="checkbox" checked={x.puesto} disabled={!onCambio} onChange={(ev) => onCambio?.(x, ev.target.checked)} />
        <span className="min-w-0">
          {x.nombre}
          {x.motivo && <small>{x.motivo}</small>}
        </span>
      </label>
      {lamina(x)}
    </div>
  );
  return (
    <div className="lista-alzados px-3.5 py-2">
      <p className="nota-detalles">{tocan.some((x) => x.motivo) ? "Los ejes con diagonales o con pórticos de acero o de madera ya van puestos." : "Ningún eje tiene diagonales ni pórticos de acero o de madera. Añada los que quiera."}</p>
      {tocan.map(fila)}
      {lineas.map((x) => (
        <div key={`linea ${x.id}`} className="fila-detalle">
          <span className="fila-linea">
            {onCambio && (
              <button type="button" className="btn denso" onClick={() => onCambio(x, false)} aria-label={`Quitar la línea ${x.id}`} title={`Quitar la línea ${x.id}`}>
                <X size={12} aria-hidden />
              </button>
            )}
            {x.nombre}
          </span>
          {lamina(x)}
        </div>
      ))}
      {otros.length > 0 && (
        <details className="familia-detalles">
          <summary>
            <span>{tocan.length ? "Otros ejes" : "Ejes"}</span>
            <span className="cuantos">{otros.length}</span>
          </summary>
          {otros.map(fila)}
        </details>
      )}
      {onTrazar && (
        <button type="button" className="btn mt-2" aria-pressed={trazando} onClick={onTrazar} title="Marque dos puntos en una planta: el alzado corta la obra entera por esa línea">
          Por una línea en planta…
        </button>
      )}
    </div>
  );
}
