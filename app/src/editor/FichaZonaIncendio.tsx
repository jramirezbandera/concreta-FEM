/**
 * Propiedades de las zonas de incendio elegidas en Modelo (IN-h, `docs/fem3d/incendio.md` §10). Son un
 * dato de la obra (`obra.incendio.zonas`), fuera del modelo: cambiarlas no recalcula.
 *
 * - Una: su nombre, su resistencia y «Quitar»; sus vértices se arrastran en la planta.
 * - Varias: la resistencia de todas a la vez y «Quitar».
 *
 * Cada cambio es un paso de deshacer.
 */
import { Flame, Trash2 } from "lucide-react";
import { useState } from "react";
import type { Resistencia } from "../../../src/comprobaciones/incendio/datos.ts";
import { areaPoligono } from "../../../src/editor/ficha.ts";
import { OPCIONES_R } from "../../../src/editor/maderaDatos.ts";
import type { Operacion } from "../../../src/editor/operaciones.ts";
import { cambiarZonaIncendio, idZonaIncendio, leerIdZonaIncendio, quitarZonasIncendio } from "../../../src/editor/zonasIncendio.ts";
import { Cabecera, Seccion } from "../componentes/comunes.tsx";
import { useVisor } from "../contexto.ts";
import { fmt, textoApp } from "../fmt.ts";
import { useAlCambiar } from "./useAlCambiar.ts";

export function FichaZonasIncendio({ ids }: { ids: string[] }) {
  const { proyecto, setElegidos } = useVisor();
  const ed = proyecto.edicion;
  const obra = ed?.proyecto.obra;
  const zonas = ids.map((id) => leerIdZonaIncendio(obra, id)).filter((z) => z !== null);
  const una = zonas.length === 1 ? zonas[0]! : null;
  const [nombre, setNombre] = useState(una?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  useAlCambiar([ids.join("\n"), una?.id], () => {
    setNombre(una?.id ?? "");
    setError(null);
  });
  if (!ed || !zonas.length) return null;
  const hacer = (op: Operacion, etiqueta: string): boolean => {
    const a = ed.editar(op, etiqueta);
    setError(a.ok ? null : a.errores.map((e) => textoApp(e.mensaje)).join(" "));
    return a.ok;
  };
  const renombrar = () => {
    if (!una) return;
    const n = nombre.trim();
    if (n === una.id) return setNombre(una.id);
    if (!n) return setError("La zona necesita un nombre.");
    if (obra?.incendio?.zonas?.some((z) => z.id === n)) return setError(`Ya hay otra zona que se llama «${n}».`);
    if (hacer(cambiarZonaIncendio(obra, una.id, { id: n }), `Nombre de la zona de incendio «${una.id}»: «${n}»`)) setElegidos([idZonaIncendio(n)]);
  };
  const ponerR = (r: Resistencia) => {
    let op: Operacion | null = null;
    let o = obra;
    for (const z of zonas) {
      op = cambiarZonaIncendio(o, z.id, { resistencia: r });
      if (op.op === "obra") o = op.obra ?? undefined;
    }
    if (op) hacer(op, una ? `Zona de incendio «${una.id}»: R ${r}` : `${zonas.length} zonas de incendio: R ${r}`);
  };
  const comun = zonas.every((z) => z.resistencia === zonas[0]!.resistencia) ? String(zonas[0]!.resistencia) : "";
  return (
    <div role="region" aria-label={una ? `Zona de incendio ${una.id}` : "Zonas de incendio elegidas"}>
      <Cabecera
        icono={Flame}
        tipo={una ? "Zona de incendio" : "Zonas de incendio"}
        titulo={una ? una.id : `${zonas.length} zonas`}
        detalle={una ? `En ${una.planta}, ${fmt(Math.abs(areaPoligono(una.contorno)), 1)} m². No cambia el cálculo.` : zonas.map((z) => z.id).join(", ")}
      />
      <Seccion titulo="Datos">
        <div className="py-1">
          {una && (
            <label className="campo">
              <span>Nombre</span>
              <input
                className="sel texto"
                aria-label="Nombre de la zona"
                value={nombre}
                onChange={(x) => setNombre(x.target.value)}
                onBlur={renombrar}
                onKeyDown={(x) => {
                  if (x.key === "Enter") x.currentTarget.blur();
                  else if (x.key === "Escape") {
                    x.stopPropagation();
                    setNombre(una.id);
                    setError(null);
                  }
                }}
              />
            </label>
          )}
          <label className="campo">
            <span>Resistencia al fuego</span>
            <select className="sel" aria-label="Resistencia de la zona" value={comun} onChange={(x) => ponerR(Number(x.target.value) as Resistencia)}>
              {!comun && (
                <option value="" disabled>
                  Varias
                </option>
              )}
              {OPCIONES_R.map(([r, n]) => (
                <option key={r} value={r}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <p className="nota">Las piezas de dentro toman su resistencia; la que queda entre dos zonas, la mayor.{una ? " Para cambiar su contorno, arrastre sus vértices en la planta." : ""}</p>
        </div>
      </Seccion>
      {error && <p className="msj fail">{error}</p>}
      <div className="flex gap-2 px-3.5 py-2">
        <button
          type="button"
          className="btn"
          onClick={() => {
            const r = quitarZonasIncendio(obra, ids);
            if (hacer(r.operacion, r.etiqueta)) setElegidos([]);
          }}
          title="Quita la zona de la obra (Supr); sus piezas vuelven a la resistencia de la planta"
        >
          <Trash2 size={14} aria-hidden="true" /> {una ? "Quitar la zona" : `Quitar las ${zonas.length}`}
        </button>
      </div>
    </div>
  );
}
