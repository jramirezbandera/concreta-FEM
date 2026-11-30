/**
 * Propiedades con la herramienta «Uniones» de Modelo: qué es cada marca de las vistas, cuántos
 * extremos hay de cada clase y, con vigas o barras elegidas, la unión de su inicio y de su fin
 * (empotrada o articulada), que se cambia aquí para todas a la vez en un paso de deshacer
 * (`src/editor/uniones.ts`). Un clic en la marca de un extremo, en cualquier vista, hace lo mismo.
 */
import { useMemo, useState } from "react";
import { marcasUniones, ponerUniones, textoLiberacion, unionesDe, type CambioUnion, type EstadoUnion, type Extremo } from "../../../src/editor/uniones.ts";
import { IcUniones } from "../armazon/iconos.tsx";
import { Cabecera, Fila, Seccion } from "../componentes/comunes.tsx";
import { useVisor } from "../contexto.ts";
import { Segmentado } from "../dibujo/Plantilla.tsx";
import { plural } from "../fmt.ts";

/** El símbolo de un estado, como el de las vistas. */
function Simbolo({ estado }: { estado: EstadoUnion }) {
  const clase = estado === "articulada" ? "text-state-ok" : estado === "otra" ? "text-state-warn" : "text-text-secondary";
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" className={`inline-block align-[-2px] ${clase}`} aria-hidden="true">
      {estado === "articulada" ? <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.8" /> : estado === "empotrada" ? <rect x="3" y="3" width="8" height="8" fill="currentColor" /> : <path d="M7 1.5L12.5 7L7 12.5L1.5 7z" fill="none" stroke="currentColor" strokeWidth="1.8" />}
    </svg>
  );
}

export function FichaUniones({ ids, onHecho }: { ids: readonly string[]; onHecho?: (texto: string) => void }) {
  const { proyecto } = useVisor();
  const ed = proyecto.edicion;
  const [error, setError] = useState<string | null>(null);
  const m = ed?.proyecto.modelo;
  const marcas = useMemo(() => (m ? marcasUniones(m) : []), [m]);
  if (!ed || !m) return null;
  const cuenta = (e: EstadoUnion) => marcas.filter((x) => x.estado === e).length;
  const piezas = unionesDe(m, ids);
  const comun = (x: Extremo): EstadoUnion | "varias" => (piezas.every((p) => p[x] === piezas[0]![x]) ? piezas[0]![x] : "varias");
  const poner = (c: Omit<CambioUnion, "id">, que: string) => {
    const o = ponerUniones(m, piezas.map((p) => ({ id: p.id, ...c })));
    if (!o) return setError(null);
    const nombre = piezas.length > 1 ? `${piezas.length} piezas` : piezas[0]!.id;
    const a = ed.editar(o, `Uniones de ${nombre}: ${que}`);
    if (!a.ok) return setError(a.errores.map((e) => e.mensaje).join(" "));
    setError(null);
    onHecho?.(`${nombre}: ${que}.`);
  };
  const opciones = [
    ["empotrada", "Empotrada"],
    ["articulada", "Articulada"],
  ] as const;
  const ayuda = (x: Extremo) => {
    const e = comun(x);
    if (e === "varias") return "Distinta en lo elegido: lo que se pulse va a todas.";
    if (e === "otra") return piezas.length === 1 ? `Libera ${textoLiberacion(piezas[0]!.liberaciones?.[x])}: ni empotrada ni articulada. Se cambia aquí o, liberación a liberación, en la tabla.` : "Con otras liberaciones (ni empotrada ni articulada).";
    return e === "articulada" ? "No pasa momento de flexión a lo que llega a este extremo (My y Mz libres)." : "Unida sin liberar nada.";
  };
  return (
    <div role="region" aria-label="Uniones de vigas y barras">
      <Cabecera icono={IcUniones} tipo="Herramienta" titulo="Uniones" detalle="Cómo se une cada extremo de las vigas y de las barras a lo que llega a él. Se ve en la planta, en el alzado y en el 3D." />
      <Seccion titulo="En las vistas" valor={plural(marcas.length, "extremo")}>
        <Fila k={<><Simbolo estado="articulada" /> Articulado</>} v={cuenta("articulada")} />
        <Fila k={<><Simbolo estado="empotrada" /> Empotrado</>} v={cuenta("empotrada")} />
        {cuenta("otra") > 0 && <Fila k={<><Simbolo estado="otra" /> Otras liberaciones</>} v={cuenta("otra")} />}
        <p className="nota">Un clic en la marca de un extremo lo cambia entre empotrado y articulado. Para varias piezas a la vez, elíjalas (clic, Ctrl+clic o ventana) y póngalo aquí.</p>
      </Seccion>
      {piezas.length > 0 ? (
        <Seccion titulo={piezas.length > 1 ? `${piezas.length} elegidas` : piezas[0]!.id} valor={piezas.length > 1 ? "vigas y barras" : piezas[0]!.tipo}>
          <div className="py-1">
            <Segmentado etiqueta="Inicio" valor={comun("inicio") as "empotrada"} opciones={opciones} onCambio={(v) => poner({ inicio: v }, `inicio ${v}`)} ayuda={ayuda("inicio")} />
            <Segmentado etiqueta="Fin" valor={comun("fin") as "empotrada"} opciones={opciones} onCambio={(v) => poner({ fin: v }, `fin ${v}`)} ayuda={ayuda("fin")} />
          </div>
          <div className="flex flex-wrap gap-2 px-3.5 py-2">
            <button type="button" className="btn" onClick={() => poner({ inicio: "articulada", fin: "articulada" }, "biarticulada")}>
              Articular los dos
            </button>
            <button type="button" className="btn" onClick={() => poner({ inicio: "empotrada", fin: "empotrada" }, "empotrada en los dos extremos")}>
              Empotrar los dos
            </button>
          </div>
          <p className="nota">El inicio es el primer punto dibujado de la pieza; elegida, sus dos marcas se resaltan.</p>
        </Seccion>
      ) : (
        <p className="nota">{ids.length ? "Lo elegido no es una viga ni una barra." : "Nada elegido."}</p>
      )}
      {error && <p className="msj fail">{error}</p>}
    </div>
  );
}
