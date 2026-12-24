/**
 * Fase AE: lo que la comprobación de una pieza de acero necesita y no está en el modelo
 * (`armado.acero.<id>`): los β de su pandeo y, en una viga, la distancia entre los arriostramientos
 * de cada ala. Vacío, lo que el programa toma solo; «Aplicar» lo guarda y vuelve a comprobar.
 */
import { useMemo, useState } from "react";
import { borradorAcero, camposAcero, leerAcero, ponerDatosAcero, type CampoAcero } from "../../../src/editor/aceroDatos.ts";
import { useVisor } from "../contexto.ts";
import { textoApp } from "../fmt.ts";
import { useAlCambiar } from "./useAlCambiar.ts";

export function FormAcero({ pieza }: { pieza: string }) {
  const { proyecto } = useVisor();
  const ed = proyecto.edicion;
  const m = ed?.proyecto.modelo;
  const clase = m?.vigas?.some((v) => v.id === pieza) ? "viga" : m?.barras?.some((b) => b.id === pieza) ? "barra" : m?.panos?.some((x) => x.id === pieza) ? "viguetas" : "pilar";
  const suyo = ed?.proyecto.armado?.acero?.[pieza];
  const clave = JSON.stringify(suyo ?? null);
  const delProyecto = useMemo(() => borradorAcero(suyo), [clave]); // eslint-disable-line react-hooks/exhaustive-deps -- por su contenido
  const [borrador, setBorrador] = useState(delProyecto);
  const [error, setError] = useState<string | null>(null);
  useAlCambiar([delProyecto], () => {
    setBorrador(delProyecto);
    setError(null);
  });
  const campos = camposAcero(clase === "viguetas" ? "viga" : clase);
  const cambiado = campos.some((c) => (borrador[c.clave] ?? "").trim() !== delProyecto[c.clave]);
  const escribir = (datos: ReturnType<typeof leerAcero>) => {
    if (!ed) return setError("El proyecto no se puede editar.");
    if (!datos.ok) return setError(datos.error);
    const r = ed.editar({ op: "armado", armado: ponerDatosAcero(ed.proyecto.armado, pieza, datos.datos) }, datos.datos ? `Pandeo y arriostramientos de ${pieza}` : `Quitar lo escrito de ${pieza}`);
    setError(r.ok ? null : r.errores.map((e) => textoApp(e.mensaje)).join(" "));
  };
  return (
    <div className="px-3.5 pb-1" data-form-acero>
      <h4>{clase === "viga" || clase === "viguetas" ? "Arriostramientos y pandeo" : "Pandeo"}</h4>
      <div className="mt-1 flex flex-col gap-1.5">
        {campos.map((c) => (
          <label key={c.clave} className="flex items-center justify-between gap-2 text-[12px] text-text-secondary" title={c.ayuda}>
            <span>{c.etiqueta}</span>
            <span className="flex items-center gap-1">
              <input
                className="sel denso text-right"
                style={{ width: 112 }}
                inputMode="decimal"
                aria-label={c.etiqueta}
                placeholder={c.defecto}
                value={borrador[c.clave] ?? ""}
                onChange={(e) => setBorrador((b) => ({ ...b, [c.clave as CampoAcero]: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") escribir(leerAcero(borrador));
                }}
              />
              <small className="w-3 text-text-tertiary">{c.unidad ?? ""}</small>
            </span>
          </label>
        ))}
      </div>
      {error && <p className="msj fail mt-2">{error}</p>}
      <div className="mt-2 flex items-center gap-2">
        <button type="button" className="btn btn-p" disabled={!cambiado || !ed} onClick={() => escribir(leerAcero(borrador))} title="Guarda en el proyecto lo escrito y vuelve a comprobar la pieza">
          Aplicar
        </button>
        <button type="button" className="btn" disabled={!suyo || !ed} onClick={() => escribir({ ok: true, datos: null })} title="Vuelve a lo que el programa toma solo">
          Quitar lo escrito
        </button>
        {cambiado && <small className="text-state-warn">Cambios sin aplicar</small>}
      </div>
      <p className="nota" style={{ marginInline: 0 }}>
        {clase === "viga"
          ? "Vacío, el programa decide: el ala superior va sujeta en continuo si el vano tiene un forjado encima y, si no, vuelca con la luz del vano; la inferior, con la luz. Las vigas que acometen a media luz no se cuentan solas: escriba la distancia entre ellas."
          : clase === "viguetas"
            ? "Vale para todas las viguetas del forjado. Vacío, con una capa de hormigón encima el ala superior va sujeta en continuo; sin ella, vuelca con la luz. La inferior, con la luz."
          : clase === "barra"
            ? "Vacío, el programa mira dónde la sujetan las piezas que llegan a ella en cada plano: las longitudes que ha tomado, en «Hipótesis de partida». Un β escrito multiplica la longitud entera."
            : "La pieza se comprueba con su longitud entre nudos (β = 1): los esfuerzos llevan ya el segundo orden global y la imperfección. Escriba otro β si la pieza no pandea así."}
      </p>
    </div>
  );
}
