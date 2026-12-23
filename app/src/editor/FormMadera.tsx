/**
 * Fases MD e IN: lo que la comprobación de una pieza necesita y no está en el modelo, en el banco de
 * Comprobación.
 *
 * - `FormMadera` (`armado.madera.<id>`): su clase de servicio, sus β y las sujeciones frente al vuelco.
 * - `FormIncendio` (`armado.incendio.<id>`), en una pieza de cualquier material: su R, las caras que dan
 *   al fuego y su revestimiento, si no son los de la obra.
 *
 * Vacío, lo que el programa toma solo; «Aplicar» lo guarda y vuelve a comprobar.
 */
import { useMemo, useState } from "react";
import { borradorIncendio, borradorMadera, camposMadera, leerIncendio, leerMadera, OPCIONES_R, ponerDatosPieza, TEXTO_SERVICIO, type CarasBorrador } from "../../../src/editor/maderaDatos.ts";
import { CLASE_SERVICIO_DEFECTO, CLASES_SERVICIO } from "../../../src/comprobaciones/madera/datos.ts";
import { useVisor } from "../contexto.ts";
import { textoApp } from "../fmt.ts";
import { CampoRevestimiento } from "./Proteccion.tsx";
import { useAlCambiar } from "./useAlCambiar.ts";

/** Lo escrito de una pieza, su borrador y cómo se guarda. */
function useDatosPieza<K extends "madera" | "incendio", B>(bloque: K, pieza: string, aBorrador: (d: never) => B, leer: (b: B, antes: never) => { ok: true; datos: object | null } | { ok: false; error: string }, nombre: string) {
  const { proyecto } = useVisor();
  const ed = proyecto.edicion;
  const suyo = ed?.proyecto.armado?.[bloque]?.[pieza];
  const clave = JSON.stringify(suyo ?? null);
  const delProyecto = useMemo(() => aBorrador(suyo as never), [clave]); // eslint-disable-line react-hooks/exhaustive-deps -- por su contenido
  const [borrador, setBorrador] = useState(delProyecto);
  const [error, setError] = useState<string | null>(null);
  useAlCambiar([delProyecto], () => {
    setBorrador(delProyecto);
    setError(null);
  });
  const escribir = (r: { ok: true; datos: object | null } | { ok: false; error: string }) => {
    if (!ed) return setError("El proyecto no se puede editar.");
    if (!r.ok) return setError(r.error);
    const x = ed.editar({ op: "armado", armado: ponerDatosPieza(ed.proyecto.armado, bloque, pieza, r.datos as never) }, r.datos ? `${nombre} de ${pieza}` : `Quitar lo escrito de ${pieza}`);
    setError(x.ok ? null : x.errores.map((e) => textoApp(e.mensaje)).join(" "));
  };
  return { ed, suyo, borrador, setBorrador, error, cambiado: JSON.stringify(borrador) !== JSON.stringify(delProyecto), aplicar: () => escribir(leer(borrador, suyo as never)), quitar: () => escribir({ ok: true, datos: null }) };
}

function Botones({ d }: { d: { ed: unknown; suyo: unknown; cambiado: boolean; error: string | null; aplicar: () => void; quitar: () => void } }) {
  return (
    <>
      {d.error && <p className="msj fail mt-2">{d.error}</p>}
      <div className="mt-2 flex items-center gap-2">
        <button type="button" className="btn btn-p" disabled={!d.cambiado || !d.ed} onClick={d.aplicar} title="Guarda en el proyecto lo escrito y vuelve a comprobar la pieza">
          Aplicar
        </button>
        <button type="button" className="btn" disabled={!d.suyo || !d.ed} onClick={d.quitar} title="Vuelve a lo que el programa toma solo">
          Quitar lo escrito
        </button>
        {d.cambiado && <small className="text-state-warn">Cambios sin aplicar</small>}
      </div>
    </>
  );
}

const FILA = "flex items-center justify-between gap-2 text-[12px] text-text-secondary";

export function FormMadera({ pieza }: { pieza: string }) {
  const d = useDatosPieza("madera", pieza, borradorMadera, leerMadera, "Pandeo y sujeciones");
  const p = d.ed?.proyecto;
  const m = p?.modelo;
  const clase = m?.vigas?.some((v) => v.id === pieza) ? "viga" : m?.barras?.some((b) => b.id === pieza) ? "barra" : m?.panos?.some((x) => x.id === pieza) ? "viguetas" : "pilar";
  const deObra = p?.obra?.madera?.claseServicio ?? CLASE_SERVICIO_DEFECTO;
  return (
    <div className="px-3.5 pb-1" data-form-madera>
      <h4>{clase === "pilar" ? "Pandeo y ambiente" : "Sujeciones, pandeo y ambiente"}</h4>
      <div className="mt-1 flex flex-col gap-1.5">
        {camposMadera(clase).map((c) => (
          <label key={c.clave} className={FILA} title={c.ayuda}>
            <span>{c.etiqueta}</span>
            <span className="flex items-center gap-1">
              <input className="sel denso text-right" style={{ width: 112 }} inputMode="decimal" aria-label={c.etiqueta} placeholder={c.defecto} value={d.borrador[c.clave]} onChange={(e) => d.setBorrador((b) => ({ ...b, [c.clave]: e.target.value }))} onKeyDown={(e) => e.key === "Enter" && d.aplicar()} />
              <small className="w-3 text-text-tertiary">{c.unidad ?? ""}</small>
            </span>
          </label>
        ))}
        <label className={FILA} title="El ambiente de la pieza: cambia su resistencia y su fluencia">
          <span>Clase de servicio</span>
          <select className="sel denso" aria-label="Clase de servicio" value={d.borrador.claseServicio} onChange={(e) => d.setBorrador((b) => ({ ...b, claseServicio: e.target.value }))}>
            <option value="">La de la obra ({deObra})</option>
            {CLASES_SERVICIO.map((c) => (
              <option key={c} value={c}>
                {TEXTO_SERVICIO[c]}
              </option>
            ))}
          </select>
        </label>
        {clase === "viguetas" && (
          <label className={FILA} title="El tablero o la tarima, continuos sobre dos vanos o más, reparten la carga entre las viguetas: sus resistencias, por 1,1 (DB SE-M 2.2.1.2). En incendio no se cuenta.">
            <span>El tablero reparte la carga (ksys = 1,1)</span>
            <input type="checkbox" checked={d.borrador.cargaCompartida === "si"} onChange={(e) => d.setBorrador((b) => ({ ...b, cargaCompartida: e.target.checked ? "si" : "" }))} />
          </label>
        )}
      </div>
      <Botones d={d} />
      <p className="nota" style={{ marginInline: 0 }}>{clase === "viguetas" ? "Vale para todas las viguetas del forjado. Vacío, el tablero sujeta su borde superior y lo demás va con la luz de cada vano." : clase === "pilar" ? "Vacío, la longitud entre nudos: los esfuerzos llevan ya el segundo orden global y la imperfección." : clase === "barra" ? "Vacío, el programa mira dónde la sujetan las piezas que llegan a ella en cada plano: las longitudes que ha tomado, en «Hipótesis de partida». Un β escrito multiplica la longitud entera." : "Vacío, el borde superior va sujeto si hay un forjado encima; lo demás, con la longitud entre nudos. Las piezas que acometen a media luz no se cuentan solas."}</p>
    </div>
  );
}

const CARAS: [CarasBorrador, string][] = [
  ["", "Automáticas"],
  ["4", "Las cuatro"],
  ["3", "Tres, la superior tapada"],
];

const CARAS_MURO: [CarasBorrador, string][] = [
  ["", "Automáticas"],
  ["2", "Las dos"],
  ["izquierda", "Sólo la izquierda"],
  ["derecha", "Sólo la derecha"],
];

export function FormIncendio({ pieza }: { pieza: string }) {
  const d = useDatosPieza("incendio", pieza, borradorIncendio, leerIncendio, "Incendio");
  const b = d.borrador;
  const m = d.ed?.proyecto.modelo;
  const losa = m?.losas?.find((l) => l.id === pieza);
  const muro = !!m?.muros?.some((w) => w.id === pieza);
  const caras = muro ? CARAS_MURO : CARAS;
  return (
    <div className="px-3.5 pb-1" data-form-incendio>
      <h4>Incendio</h4>
      <div className="mt-1 flex flex-col gap-1.5">
        <label className={FILA}>
          <span>Resistencia pedida</span>
          <select className="sel denso" aria-label="Resistencia al fuego de la pieza" value={b.resistencia} onChange={(e) => d.setBorrador((x) => ({ ...x, resistencia: e.target.value }))}>
            <option value="">La de su zona, planta u obra</option>
            {OPCIONES_R.map(([r, n]) => (
              <option key={r} value={r}>
                {n}
              </option>
            ))}
          </select>
        </label>
        {losa && !losa.reticular && (
          <label className={FILA} title="La luz mayor entre la menor, si la losa trabaja en dos direcciones (de 1 a 2): pide menos recubrimiento. Vacía, como si trabajara en una">
            <span>Relación de luces</span>
            <input className="sel denso text-right" style={{ width: 112 }} inputMode="decimal" aria-label="Relación de luces de la losa" placeholder="una dirección" value={b.relacionLuces} onChange={(e) => d.setBorrador((x) => ({ ...x, relacionLuces: e.target.value }))} onKeyDown={(e) => e.key === "Enter" && d.aplicar()} />
          </label>
        )}
        {!losa && (
        <label className={FILA} title={muro ? "Automáticas: las dos, salvo la que da al terreno. La izquierda y la derecha, según se recorre el muro" : "Automáticas: las cuatro; en una viga con un forjado encima y en las viguetas, todas menos la superior"}>
          <span>Caras al fuego</span>
          <select className="sel denso" aria-label="Caras expuestas al fuego" value={b.caras} onChange={(e) => d.setBorrador((x) => ({ ...x, caras: e.target.value as CarasBorrador }))}>
            {caras.map(([k, n]) => (
              <option key={k} value={k}>
                {n}
              </option>
            ))}
            {!!b.caras && !caras.some(([k]) => k === b.caras) && <option value={b.caras}>Las del fichero</option>}
          </select>
        </label>
        )}
        <div className={FILA}>
          <span>Revestimiento</span>
          <CampoRevestimiento b={b.proteccion} onCambio={(proteccion) => d.setBorrador((x) => ({ ...x, proteccion }))} vacio="El de la obra" conNinguno etiqueta="Revestimiento de la pieza" />
        </div>
      </div>
      <Botones d={d} />
    </div>
  );
}
