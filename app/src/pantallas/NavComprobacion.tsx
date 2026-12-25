/**
 * UI2-c (decisión del usuario, 2026-11-28): el navegador de Comprobación lleva la lista de las piezas
 * con su aprovechamiento, para ir de una a otra con la pestaña Armado abierta abajo. Con una pestaña,
 * las partes de su tabla (en su orden, también con «Los peores, primero»); un clic hace lo mismo que
 * en la tabla y el doble clic abre su armado. Sin pestaña, los cuatro tipos: sus tablas no se piden
 * hasta elegir uno (en un edificio grande, pedirlas todas cuesta minutos).
 */
import { Fragment, useEffect, useRef } from "react";
import { cuentasEstado, textoCuentas, type EstadoParte } from "./estadoParte.ts";
import type { ParteComprobada, TipoComprobacion } from "../../../src/visor/comprobaciones.ts";
import { mandaDe } from "../../../src/visor/incendioParte.ts";
import type { Icono } from "../armazon/iconos.tsx";
import { Seccion } from "../componentes/comunes.tsx";
import { fmt } from "../fmt.ts";

export function NavComprobacion({
  tipo,
  tipos,
  partes,
  nombres,
  clave,
  cargando,
  sinCalcular = false,
  estado,
  elegir,
  abrirArmado,
  ponerTipo,
}: {
  /** La pestaña; `null`, sin pestaña. */
  tipo: TipoComprobacion | null;
  tipos: readonly { id: TipoComprobacion; nombre: string; title: string; icono: Icono }[];
  partes: readonly ParteComprobada[];
  /** «tramo», «tramos». */
  nombres: [string, string];
  clave: string | null;
  cargando: boolean;
  /** El modelo ha cambiado desde el último cálculo: no hay partes hasta calcular. */
  sinCalcular?: boolean;
  estado: (p: ParteComprobada) => EstadoParte;
  elegir: (p: ParteComprobada) => void;
  abrirArmado: () => void;
  ponerTipo: (t: TipoComprobacion) => void;
}) {
  const lista = useRef<HTMLDivElement>(null);
  // La elegida en la planta o en la tabla, a la vista en la lista
  useEffect(() => {
    if (!clave) return;
    const el = lista.current?.querySelector<HTMLElement>(`[data-clave="${CSS.escape(clave)}"]`);
    el?.scrollIntoView?.({ block: "nearest" });
  }, [clave]);

  if (!tipo)
    return (
      <Seccion titulo="Qué comprobar">
        {tipos.map((t) => (
          <button key={t.id} type="button" className="lista-fila nav-comp-tipo" title={t.title} onClick={() => ponerTipo(t.id)}>
            <t.icono size={16} />
            <span>{t.nombre}</span>
          </button>
        ))}
      </Seccion>
    );

  // Con muros de hormigón y de ladrillo, los de hormigón primero y cada clase con su título
  const conFabrica = partes.some((p) => p.origen === "fabrica") && partes.some((p) => p.origen !== "fabrica");
  const enOrden = conFabrica ? [...partes.filter((p) => p.origen !== "fabrica"), ...partes.filter((p) => p.origen === "fabrica")] : partes;
  // Como el resumen de Propiedades: lo que no cumple y, aparte, lo que no se ha podido comprobar
  const pide = textoCuentas(cuentasEstado(partes));
  const valor = cargando && !partes.length ? "…" : pide ? `${partes.length} · ${pide}` : partes.length;
  return (
    <Seccion titulo={tipos.find((t) => t.id === tipo)?.nombre ?? ""} valor={valor}>
      <div ref={lista} role="listbox" aria-label={`Los ${nombres[1]}, con su aprovechamiento`}>
        {enOrden.map((p, i) => {
          const e = estado(p);
          const a = mandaDe(p).aprovechamiento;
          const titulo = conFabrica && (i === 0 || (p.origen === "fabrica") !== (enOrden[i - 1]!.origen === "fabrica"));
          return (
            <Fragment key={p.clave}>
              {titulo && <div className="campo-grupo" role="presentation">{p.origen === "fabrica" ? "De fábrica" : "De hormigón"}</div>}
              <button
                type="button"
                role="option"
                aria-selected={p.clave === clave}
                className="lista-fila nav-comp-fila"
                data-on={p.clave === clave}
                data-clave={p.clave}
                data-tono={e.tono}
                title={`${p.pieza} · ${p.parte}: ${e.texto}${a !== null ? `, ${fmt(a, 2)}` : ""}. Doble clic: su armado`}
                onClick={() => elegir(p)}
                onDoubleClick={() => {
                  elegir(p);
                  abrirArmado();
                }}
              >
                <span className="min-w-0 truncate">
                  <span className="mono">{p.pieza}</span> <span className="nav-comp-parte">{corta(p.parte)}</span>
                </span>
                <span className="nav-comp-barra" aria-hidden>
                  {a !== null && <i style={{ width: `${Math.min(1, Math.max(0, a)) * 100}%` }} />}
                </span>
                <span className="nav-comp-aprov">{a !== null ? fmt(a, 2) : "—"}</span>
              </button>
            </Fragment>
          );
        })}
      </div>
      {!partes.length && !cargando && <p className="nota">{sinCalcular ? "Salen al calcular: el modelo ha cambiado." : `No hay ${nombres[1]} que comprobar.`}</p>}
      {partes.length > 0 && <p className="nota">Doble clic: su armado, abajo.</p>}
    </Seccion>
  );
}

/** «vano 1 · P1 – P2» → «vano 1»: en el navegador no cabe más (lo entero, en la pista y en la tabla). */
export const corta = (parte: string) => (/^vano /.test(parte) ? parte.split(" · ")[0]! : parte);
