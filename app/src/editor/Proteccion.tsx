/**
 * Fase IN: un revestimiento contra el fuego, en un formulario: su tipo y, según él, el espesor, el tiempo
 * que aguanta (placa F), el d/λp del producto (acero) o la R del ensayo. Lo usan la ficha de una pieza y los datos de la obra.
 */
import { NOMBRE_REVESTIMIENTO, OPCIONES_R, type BorradorProteccion, type TipoRevestimiento } from "../../../src/editor/maderaDatos.ts";

export function CampoRevestimiento({ b, onCambio, vacio, conNinguno, etiqueta, id }: { b: BorradorProteccion; onCambio: (b: BorradorProteccion) => void; /** Lo que dice sin elegir nada. */ vacio: string; /** En una pieza: «Ninguno» aunque su tipo lo lleve. */ conNinguno?: boolean; etiqueta: string; id?: string }) {
  const poner = (c: Partial<BorradorProteccion>) => onCambio({ ...b, ...c });
  const conEspesor = b.tipo === "yeso" || b.tipo === "yesoF" || b.tipo === "tablero" || b.tipo === "contrachapado" || b.tipo === "guarnecido";
  return (
    <span className="flex flex-wrap items-center gap-2" data-revestimiento={b.tipo || "defecto"}>
      <select id={id} className="sel min-w-0" aria-label={etiqueta} value={b.tipo} onChange={(e) => poner({ tipo: e.target.value as TipoRevestimiento })}>
        <option value="">{vacio}</option>
        {conNinguno && <option value="ninguno">Ninguno</option>}
        {Object.entries(NOMBRE_REVESTIMIENTO).map(([k, n]) => (
          <option key={k} value={k}>
            {n}
          </option>
        ))}
      </select>
      {conEspesor && (
        <span className="flex items-center gap-1">
          <input className="sel w-16 text-right tabular-nums" inputMode="decimal" aria-label={`Espesor, ${etiqueta}`} placeholder="espesor" title="El de todas las capas" value={b.espesor} onChange={(e) => poner({ espesor: e.target.value })} />
          <small className="text-text-tertiary">mm</small>
        </span>
      )}
      {b.tipo === "yesoF" && (
        <span className="flex items-center gap-1">
          <input className="sel w-16 text-right tabular-nums" inputMode="decimal" aria-label={`Tiempo hasta que se cae, ${etiqueta}`} placeholder="aguanta" title="Tiempo hasta que la placa se cae, del fabricante. Vacío: en la madera, se cae cuando empieza a quemarse; en el acero, no se limita" value={b.fallo} onChange={(e) => poner({ fallo: e.target.value })} />
          <small className="text-text-tertiary">min</small>
        </span>
      )}
      {b.tipo === "aislamiento" && (
        <>
          <span className="flex items-center gap-1">
            <input className="sel w-16 text-right tabular-nums" inputMode="decimal" aria-label={`Coeficiente d/λp, ${etiqueta}`} placeholder="d/λp" title="El espesor (m) entre la conductividad en incendio (W/m·K) que declara el producto" value={b.dLambda} onChange={(e) => poner({ dLambda: e.target.value })} />
            <small className="text-text-tertiary">m²K/W</small>
          </span>
          <select className="sel" aria-label={`Cómo va, ${etiqueta}`} value={b.forma} onChange={(e) => poner({ forma: e.target.value as BorradorProteccion["forma"] })}>
            <option value="">Por el contorno</option>
            <option value="cajon">En cajón</option>
          </select>
          <input className="sel w-32 min-w-0" aria-label={`Producto, ${etiqueta}`} placeholder="producto" value={b.producto} onChange={(e) => poner({ producto: e.target.value })} />
        </>
      )}
      {b.tipo === "ensayo" && (
        <>
          <select className="sel" aria-label={`R del ensayo, ${etiqueta}`} value={b.resistencia} onChange={(e) => poner({ resistencia: e.target.value })}>
            <option value="">R…</option>
            {OPCIONES_R.filter(([r]) => r !== "0").map(([r, n]) => (
              <option key={r} value={r}>
                {n}
              </option>
            ))}
          </select>
          <input className="sel w-32 min-w-0" aria-label={`Ensayo, ${etiqueta}`} placeholder="n.º de ensayo" value={b.referencia} onChange={(e) => poner({ referencia: e.target.value })} />
        </>
      )}
    </span>
  );
}
