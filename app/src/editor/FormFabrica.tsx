/**
 * Fase FA, FA2: lo que la comprobación de un muro de fábrica necesita y no está en el modelo
 * (`armado.fabrica.<muro>`): lo que entran en él los forjados y las vigas, y si da al interior.
 * Vacío, lo que el programa toma solo.
 */
import { useState } from "react";
import type { DatosFabricaMuro } from "../../../src/comprobaciones/fabrica/datos.ts";
import { useVisor } from "../contexto.ts";
import { textoApp } from "../fmt.ts";
import { useAlCambiar } from "./useAlCambiar.ts";

const texto = (x: number | undefined) => (x === undefined ? "" : String(x).replace(".", ","));

export function FormFabrica({ muro }: { muro: string }) {
  const { proyecto } = useVisor();
  const ed = proyecto.edicion;
  const suyo = ed?.proyecto.armado?.fabrica?.[muro];
  const guardada = texto(suyo?.entrega);
  const [entrega, setEntrega] = useState(guardada);
  const [error, setError] = useState<string | null>(null);
  useAlCambiar([guardada, muro], () => {
    setEntrega(guardada);
    setError(null);
  });
  const escribir = (datos: DatosFabricaMuro, etiqueta: string) => {
    if (!ed) return setError("El proyecto no se puede editar.");
    const { [muro]: _m, ...resto } = ed.proyecto.armado?.fabrica ?? {};
    const fabrica = Object.keys(datos).length ? { ...resto, [muro]: datos } : resto;
    const { fabrica: _f, ...armado } = ed.proyecto.armado ?? {};
    const nuevo = { ...armado, ...(Object.keys(fabrica).length ? { fabrica } : {}) };
    const r = ed.editar({ op: "armado", armado: Object.keys(nuevo).length ? nuevo : null }, etiqueta);
    setError(r.ok ? null : r.errores.map((e) => textoApp(e.mensaje)).join(" "));
  };
  const ponerEntrega = () => {
    if (entrega.trim() === guardada) return;
    const { entrega: _e, ...resto } = suyo ?? {};
    if (!entrega.trim()) return escribir(resto, `Entrega en ${muro}, la de por defecto`);
    const v = Number(entrega.trim().replace(",", "."));
    if (!Number.isFinite(v)) return setError(`«${entrega}» no es un número (mm).`);
    escribir({ ...resto, entrega: v }, `Entrega en ${muro}`);
  };
  return (
    <div className="px-3.5 pb-1" data-form-fabrica>
      <h4>Apoyo y situación</h4>
      <label className="mt-1 flex items-center justify-between gap-2 text-[12px] text-text-secondary" title="Lo que entran en el muro los forjados y las vigas que apoyan en él">
        <span>Entrega de forjados y vigas</span>
        <span className="flex items-center gap-1">
          <input
            className="sel denso text-right"
            style={{ width: 112 }}
            inputMode="decimal"
            aria-label="Entrega de forjados y vigas"
            placeholder="sin dato"
            value={entrega}
            onChange={(e) => setEntrega(e.target.value)}
            onBlur={ponerEntrega}
            onKeyDown={(e) => {
              if (e.key === "Enter") ponerEntrega();
            }}
          />
          <small className="text-text-tertiary">mm</small>
        </span>
      </label>
      <label className="mt-1.5 flex items-center gap-2 text-[12px] text-text-secondary" title="El muro no da a la calle ni a un patio: el viento no le empuja de cara">
        <input
          type="checkbox"
          checked={!!suyo?.interior}
          onChange={(e) => {
            const { interior: _i, ...resto } = suyo ?? {};
            escribir(e.target.checked ? { ...resto, interior: true } : resto, e.target.checked ? `${muro} da al interior` : `${muro} puede dar al exterior`);
          }}
        />
        Da al interior del edificio
      </label>
      {error && <p className="msj fail mt-2">{error}</p>}
      <p className="nota" style={{ marginInline: 0 }}>
        Sin escribir la entrega, se supone que el forjado cubre todo el espesor y que las vigas entran la mitad. Con ella, un forjado de hormigón que entra al menos dos tercios del espesor y 85 mm reduce la altura de pandeo a 0,75 veces la libre.
      </p>
    </div>
  );
}
