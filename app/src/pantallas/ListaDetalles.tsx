/**
 * El banco de detalles constructivos en Documentos (fase PL, `docs/fem3d/planos.md` §15): los que tocan en la
 * obra salen puestos, con las piezas por las que tocan; se quitan y se añaden con su casilla.
 */
import type { DetalleListado } from "../../../src/planos/detalles/catalogo.ts";

export type DetalleConLamina = DetalleListado & { /** La lámina en la que va. */ lamina?: { id: string; numero: string } };

export function ListaDetalles({ detalles, abierta, onCambio, onVer }: { detalles: readonly DetalleConLamina[]; /** Se está mirando una lámina de detalles. */ abierta: boolean; /** Sin él, no se cambian. */ onCambio?: (x: DetalleConLamina, poner: boolean) => void; onVer: (lamina: string) => void }) {
  const familias = [...new Set(detalles.map((x) => x.familia))];
  return (
    <div className="px-3.5 py-2">
      <p className="nota-detalles">Los que tocan en esta obra ya van puestos. Los demás se añaden con su casilla.</p>
      {familias.map((nombre) => {
        const suyos = detalles.filter((x) => x.familia === nombre);
        const n = suyos.filter((x) => x.puesto).length;
        return (
          <details key={`${nombre} ${abierta}`} open={abierta && n > 0} className="familia-detalles">
            <summary>
              <span>{nombre}</span>
              <span className="cuantos">{n ? `${n} de ${suyos.length}` : "ninguno"}</span>
            </summary>
            {suyos.map((x) => (
              <div key={x.id} className="fila-detalle">
                <label>
                  <input type="checkbox" checked={x.puesto} disabled={!onCambio} onChange={(ev) => onCambio?.(x, ev.target.checked)} />
                  <span className="min-w-0">
                    {x.nombre}
                    {x.motivo && <small>{x.motivo}</small>}
                  </span>
                </label>
                {x.lamina && (
                  <button type="button" className="btn denso" onClick={() => onVer(x.lamina!.id)} title={`Ver «${x.nombre}» en su lámina`}>
                    {x.lamina.numero}
                  </button>
                )}
              </div>
            ))}
          </details>
        );
      })}
    </div>
  );
}
