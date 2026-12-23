/**
 * Espacio Documentos (fase PL, `docs/fem3d/planos.md` §3.4): los planos del proyecto, ya montados.
 *
 * - A la izquierda, las láminas; en medio, la elegida, que se acerca y se desplaza como un plano; a la
 *   derecha, por qué sale como borrador, la hoja y los datos del cajetín.
 * - El juego lo monta el worker, así que lo que se ve es lo que se descarga en DXF y en PDF.
 * - Una lámina con algo sin armar, sin comprobar o que no cumple lleva «BORRADOR». Hasta saberlo no se
 *   descarga nada: un plano sin ese sello diría que está bien.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FileDown, Maximize, ZoomIn, ZoomOut } from "lucide-react";
import { CAMPOS_CAJETIN, type PlanosProyecto } from "../../../src/planos/datos.ts";
import { ESCALAS, FORMATOS } from "../../../src/planos/formato.ts";
import type { LaminaListada, PedidoPlanos } from "../../../src/visor/planos.ts";
import { obraZapatasDeObra } from "../../../src/visor/comprobaciones.ts";
import { Disposicion, GrupoBarra, Herramienta } from "../armazon/Disposicion.tsx";
import { usePaneles } from "../armazon/paneles.ts";
import { Aviso, AvisoDesactualizado, Seccion } from "../componentes/comunes.tsx";
import { CabeceraFicha, Campo } from "../componentes/ficha.tsx";
import { Vacio } from "../componentes/Vacio.tsx";
import { useVisor } from "../contexto.ts";
import { plural } from "../fmt.ts";
import { descargar } from "../sesion/origen.ts";
import { usePedido } from "../sesion/usePedido.ts";

/** Lo que se lee de cada campo del cajetín, y lo que se espera en él. */
const CAMPOS: Record<(typeof CAMPOS_CAJETIN)[number], { nombre: string; ayuda?: string }> = {
  promotor: { nombre: "Promotor" },
  situacion: { nombre: "Situación", ayuda: "La dirección de la obra." },
  tecnico: { nombre: "Técnico" },
  colegiado: { nombre: "Colegiado" },
  expediente: { nombre: "Expediente" },
  fecha: { nombre: "Fecha", ayuda: "Como se quiera leer: «Diciembre 2026»." },
};

/** «Planta 1: refuerzos superiores en X» → «Superiores X · Planta 1»: delante, lo que distingue a una lámina de la de al lado. */
export function nombreForjado(titulo: string): string {
  const m = /^(.*): (?:refuerzos )?((?:inferiores|superiores|cercos|punzonamiento)[^(]*?)( \(zona.*\)|: cuadros)?$/.exec(titulo);
  if (!m) return titulo;
  const que = m[2]!.replace(" en ", " ");
  return `${que[0]!.toUpperCase()}${que.slice(1)} · ${m[1]}${m[3] ?? ""}`;
}

/** Los apartados del juego, y el título de una lámina en su lista (sin lo que ya dice el apartado). */
const APARTADOS: { tipo: LaminaListada["tipo"]; nombre: string; quitar: (titulo: string) => string }[] = [
  { tipo: "replanteo", nombre: "Replanteo", quitar: (t) => t.replace(/^Replanteo: /, "").replace(/^Replanteo de cimentación: /, "Cimentación: ") },
  { tipo: "forjados", nombre: "Forjados", quitar: nombreForjado },
  { tipo: "porticos", nombre: "Pórticos", quitar: (t) => t.replace(/^Pórticos: /, "") },
];

/** La lámina, con la rueda para acercarla y arrastrando para moverla. Se encuadra sola al cambiar de lámina. */
function Hoja({ lamina, svg, mando }: { lamina: LaminaListada; svg: string; mando: React.RefObject<{ encajar: () => void; acercar: (f: number) => void } | null> }) {
  const caja = useRef<HTMLDivElement>(null);
  /** px por mm de papel, y el mm de papel que cae en la esquina de arriba a la izquierda. */
  const v = useRef({ e: 1, x: 0, y: 0, suya: false });
  const { ancho, alto } = lamina;

  const pintar = useCallback(() => {
    const c = caja.current;
    const s = c?.querySelector("svg");
    if (!c || !s) return;
    const { e, x, y } = v.current;
    s.setAttribute("viewBox", `${x} ${y} ${c.clientWidth / e} ${c.clientHeight / e}`);
  }, []);
  const encajar = useCallback(() => {
    const c = caja.current;
    if (!c?.clientWidth || !c.clientHeight) return;
    const e = Math.min((c.clientWidth - 32) / ancho, (c.clientHeight - 32) / alto);
    v.current = { e, x: ancho / 2 - c.clientWidth / 2 / e, y: alto / 2 - c.clientHeight / 2 / e, suya: false };
    pintar();
  }, [ancho, alto, pintar]);
  /** Acerca f veces sin mover el punto (px, py) de la caja; sin él, su centro. */
  const acercar = useCallback(
    (f: number, px?: number, py?: number) => {
      const c = caja.current;
      if (!c) return;
      const [qx, qy] = [px ?? c.clientWidth / 2, py ?? c.clientHeight / 2];
      const a = v.current;
      const e = Math.min(60, Math.max(0.15, a.e * f));
      v.current = { e, x: a.x + qx / a.e - qx / e, y: a.y + qy / a.e - qy / e, suya: true };
      pintar();
    },
    [pintar],
  );
  useLayoutEffect(() => {
    mando.current = { encajar, acercar };
    return () => void (mando.current = null);
  }, [mando, encajar, acercar]);
  // Otra lámina, encuadrada; la misma con otros datos, donde se estaba mirando
  useLayoutEffect(encajar, [lamina.id, encajar]);
  useLayoutEffect(pintar, [svg, pintar]);
  useEffect(() => {
    const c = caja.current;
    if (!c) return;
    const o = new ResizeObserver(() => (v.current.suya ? pintar() : encajar()));
    o.observe(c);
    // (no pasivo: la rueda no desplaza la página)
    const rueda = (ev: WheelEvent) => {
      ev.preventDefault();
      const r = c.getBoundingClientRect();
      acercar(Math.exp(-ev.deltaY * (ev.deltaMode ? 0.05 : 0.0015)), ev.clientX - r.left, ev.clientY - r.top);
    };
    c.addEventListener("wheel", rueda, { passive: false });
    return () => {
      o.disconnect();
      c.removeEventListener("wheel", rueda);
    };
  }, [acercar, encajar, pintar]);

  const html = useMemo(() => ({ __html: svg }), [svg]);
  return (
    <div
      ref={caja}
      className="hoja-plano"
      role="img"
      aria-label={`Lámina ${lamina.numero}, ${lamina.titulo}`}
      tabIndex={0}
      onKeyDown={(ev) => {
        if (ev.key === "+") acercar(1.25);
        else if (ev.key === "-") acercar(0.8);
        else if (ev.key === "0") encajar();
      }}
      onDoubleClick={encajar}
      onPointerDown={(ev) => {
        if (ev.button === 2) return;
        ev.currentTarget.setPointerCapture(ev.pointerId);
      }}
      onPointerMove={(ev) => {
        if (!ev.currentTarget.hasPointerCapture(ev.pointerId)) return;
        const a = v.current;
        v.current = { ...a, x: a.x - ev.movementX / a.e, y: a.y - ev.movementY / a.e, suya: true };
        pintar();
      }}
      // El SVG es de `svgLamina`, que escapa los textos del proyecto
      dangerouslySetInnerHTML={html}
    />
  );
}

/** Un texto del cajetín: se guarda al salir de él o con Intro. */
function Texto({ valor, etiqueta, placeholder, onCambio }: { valor: string; etiqueta: string; placeholder?: string; onCambio: (v: string) => void }) {
  const [t, setT] = useState(valor);
  const [de, setDe] = useState(valor);
  if (de !== valor) {
    setDe(valor);
    setT(valor);
  }
  return (
    <input
      className="sel"
      value={t}
      placeholder={placeholder}
      aria-label={etiqueta}
      onChange={(ev) => setT(ev.target.value)}
      onBlur={() => t.trim() !== valor && onCambio(t.trim())}
      onKeyDown={(ev) => {
        if (ev.key === "Enter") ev.currentTarget.blur();
        else if (ev.key === "Escape") setT(valor);
      }}
    />
  );
}

export function EspacioDocumentos() {
  const { proyecto, irA } = useVisor();
  // En una pantalla estrecha sólo cabe uno de los dos paneles: la lista de láminas
  const pan = usePaneles("documentos", { nav: true, props: window.innerWidth >= 1440 });
  const ed = proyecto.edicion ?? null;
  const p = ed?.proyecto;
  const e = proyecto.estado;

  // Por qué no es definitiva cada una: las comprobaciones del armado, por turnos (las que ya están hechas, al momento)
  const armado = useMemo(() => ({ ...(p?.armado ? { armado: p.armado } : {}), ...(p?.obra?.armado ? { datos: p.obra.armado } : {}), obraZapatas: obraZapatasDeObra(p?.obra) }), [p?.armado, p?.obra]);
  const rEstado = usePedido(proyecto.cliente, { tipo: "planos-estado", calculado: !!e?.calculado, ...armado });
  const comprobado = !rEstado.cargando && (!!rEstado.datos || !!rEstado.diagnosticos);
  const datos: PedidoPlanos = {
    ...(p?.nombre ? { nombre: p.nombre } : {}),
    ...(p?.armado ? { armado: p.armado } : {}),
    ...(p?.obra ? { obra: p.obra } : {}),
    ...(p?.planos ? { planos: p.planos } : {}),
    ...(rEstado.diagnosticos ? { borrador: { "*": ["No se ha podido comprobar el armado."] } } : rEstado.datos ? { borrador: rEstado.datos } : {}),
  };
  const [elegida, setElegida] = useState<string | null>(null);
  const r = usePedido(proyecto.cliente, { tipo: "planos", calculado: !!e?.calculado, ...(elegida ? { ver: elegida } : {}), ...datos });
  const laminas = r.datos?.laminas ?? [];
  // (la dibujada: al elegir otra, la de antes hasta que llega la nueva, así que el título y el dibujo son siempre de la misma)
  const vista = r.datos?.vista ?? null;
  const lamina = laminas.find((l) => l.id === vista?.id) ?? null;
  // La elegida en la lista, aunque su dibujo aún no haya llegado (el worker puede estar calculando)
  const pedida = laminas.find((l) => l.id === elegida) ?? lamina;
  const activa = pedida?.id;

  const mando = useRef<{ encajar: () => void; acercar: (f: number) => void } | null>(null);
  const [sacando, setSacando] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const listo = comprobado && !!lamina && !proyecto.desactualizado;
  const sacar = async (formato: "dxf" | "pdf", una: LaminaListada | null) => {
    if (!proyecto.cliente || !listo) return;
    setSacando(formato);
    setError(null);
    try {
      const x = await proyecto.cliente.pedir({ tipo: "planos-fichero", formato, ...(una ? { ids: [una.id] } : {}), ...datos });
      const nombre = (p?.nombre ?? "").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "proyecto";
      if (x.ok) descargar((x.valor as { bytes: Uint8Array<ArrayBuffer> }).bytes, `${nombre} - ${una ? una.numero : "planos"}.${formato}`, formato === "pdf" ? "application/pdf" : "application/dxf");
      else setError(x.diagnosticos.map((d) => d.mensaje).join(" "));
    } catch {
      setError("El proyecto ha cambiado mientras se preparaba el fichero: vuelva a descargarlo.");
    } finally {
      setSacando(null);
    }
  };
  const poner = (c: Partial<PlanosProyecto>) => {
    if (!ed) return;
    const x = ed.editar({ op: "planos", planos: { ...ed.proyecto.planos, ...c } }, "Datos de los planos");
    setError(x.ok ? null : x.errores.map((d) => d.mensaje).join(" "));
  };

  const borradores = laminas.filter((l) => l.borrador.length).length;
  const espera = !comprobado ? "Se está comprobando el armado, para saber qué láminas son un borrador" : undefined;
  const boton = (formato: "pdf" | "dxf", una: boolean) => (
    <Herramienta
      icono={FileDown}
      nombre={una ? `${formato.toUpperCase()} de esta lámina` : `${formato.toUpperCase()} de todas las láminas`}
      // (con la barra estrecha los nombres de los grupos no se ven: el botón dice de qué es)
      corto={sacando === formato ? "Un momento…" : `${formato.toUpperCase()} ${una ? "de ésta" : "de todas"}`}
      disabled={!listo || !!sacando}
      onClick={() => void sacar(formato, una ? lamina : null)}
      title={espera ?? (formato === "dxf" ? "DXF: a tamaño real en el espacio modelo, con una presentación a escala por lámina" : "PDF: una página por lámina, a su tamaño")}
    />
  );

  return (
    <Disposicion
      paneles={pan}
      etiquetaHerramientas="Herramientas de Documentos"
      herramientas={
        <>
          <GrupoBarra nombre="Todas las láminas">
            {boton("pdf", false)}
            {boton("dxf", false)}
          </GrupoBarra>
          <GrupoBarra nombre="Esta lámina">
            {boton("pdf", true)}
            {boton("dxf", true)}
          </GrupoBarra>
          <GrupoBarra nombre="Ver">
            <Herramienta icono={ZoomIn} nombre="Acercar" onClick={() => mando.current?.acercar(1.4)} disabled={!lamina} title="Acercar (rueda del ratón, +)" />
            <Herramienta icono={ZoomOut} nombre="Alejar" onClick={() => mando.current?.acercar(1 / 1.4)} disabled={!lamina} title="Alejar (rueda del ratón, -)" />
            <Herramienta icono={Maximize} nombre="Entera" onClick={() => mando.current?.encajar()} disabled={!lamina} title="La lámina entera (doble clic, 0)" />
          </GrupoBarra>
        </>
      }
      nav={{
        titulo: "Láminas",
        contenido: (
          <>
            {APARTADOS.map(({ tipo, nombre, quitar }) => {
              const suyas = laminas.filter((l) => l.tipo === tipo);
              if (!suyas.length) return null;
              return (
                <Seccion key={tipo} titulo={nombre} valor={String(suyas.length)}>
                  {suyas.map((l) => (
                    <button key={l.id} type="button" className="lista-fila fila-lamina" data-on={l.id === activa} aria-current={l.id === activa || undefined} onClick={() => setElegida(l.id)}>
                      <span className="mono">{l.numero}</span>
                      <span className="min-w-0 truncate" title={l.titulo}>
                        {quitar(l.titulo)}
                      </span>
                      {l.borrador.length > 0 && <span className="punto-borrador" role="img" aria-label="Borrador" title={`Borrador: ${l.borrador.join(" ")}`} />}
                    </button>
                  ))}
                </Seccion>
              );
            })}
            {!laminas.length && r.cargando && <p className="nota">Montando las láminas…</p>}
          </>
        ),
      }}
      vista={
        proyecto.desactualizado ? (
          <div className="mt-10 grid place-items-center">
            <AvisoDesactualizado que="estos planos" />
          </div>
        ) : r.diagnosticos ? (
          <div className="mt-10 grid place-items-center">
            <Aviso tono="fail">{r.diagnosticos.map((d) => d.mensaje).join(" ")}</Aviso>
          </div>
        ) : lamina && vista ? (
          <>
            <Hoja lamina={lamina} svg={vista.svg} mando={mando} />
            {pedida && pedida !== lamina && r.cargando && (
              <p className="aviso-lamina" role="status">
                Preparando la {pedida.numero}…
              </p>
            )}
          </>
        ) : r.datos && !laminas.length ? (
          <Vacio titulo="No hay nada que dibujar" accion={{ texto: "Ir a Modelo", alPulsar: () => irA("modelo") }}>
            Los planos salen de los pilares, las vigas, los muros y los forjados del modelo.
          </Vacio>
        ) : null
      }
      props={{
        titulo: "Lámina",
        contenido: (
          <>
            {lamina && (
              <div className="px-3.5 pb-1 pt-3">
                <CabeceraFicha tipo="Lámina" id={lamina.numero} linea={`${lamina.titulo} · ${lamina.formato} · ${lamina.escala}`} />
              </div>
            )}
            {error && (
              <p className="msj fail" role="alert">
                {error}
              </p>
            )}
            {!comprobado && <p className="nota">Comprobando el armado…</p>}
            {lamina && lamina.borrador.length > 0 && (
              <div className="msj warn">
                <strong>Sale con «BORRADOR».</strong>
                {lamina.borrador.map((t) => (
                  <p key={t} className="m-0">
                    {t}
                  </p>
                ))}
                {e && !e.calculado ? null : (
                  <button type="button" className="btn mt-1" onClick={() => irA("comprobacion")}>
                    Ir a Comprobación
                  </button>
                )}
              </div>
            )}
            {lamina && lamina.avisos.length > 0 && (
              <div className="msj neu">
                <strong>Para revisar en esta lámina</strong>
                {lamina.avisos.slice(0, 6).map((t, i) => (
                  <p key={i} className="m-0">
                    {t}
                  </p>
                ))}
                {lamina.avisos.length > 6 && <p className="m-0">Y {lamina.avisos.length - 6} más.</p>}
              </div>
            )}
            <Seccion titulo="Hoja">
              <div className="v5-campos px-3.5 py-2">
                <Campo nombre="Formato">
                  <select className="sel" aria-label="Formato" value={p?.planos?.formato ?? ""} disabled={!ed} onChange={(ev) => poner({ formato: (ev.target.value || undefined) as PlanosProyecto["formato"] })}>
                    <option value="">{r.datos && !p?.planos?.formato ? `Automático: ${r.datos.formato}` : "Automático"}</option>
                    {Object.keys(FORMATOS).map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </Campo>
                <Campo nombre="Escala">
                  <select className="sel" aria-label="Escala" value={p?.planos?.escala ?? ""} disabled={!ed} onChange={(ev) => poner({ escala: (Number(ev.target.value) || undefined) as PlanosProyecto["escala"] })}>
                    <option value="">{r.datos && !p?.planos?.escala ? `Automática: 1:${r.datos.escala}` : "Automática"}</option>
                    {ESCALAS.map((x) => (
                      <option key={x} value={x}>
                        1:{x}
                      </option>
                    ))}
                  </select>
                </Campo>
                <Campo nombre="Tabla de plumas" ayuda="El .ctb de las presentaciones del DXF. Sin él, blanco y negro con el grueso de cada capa.">
                  <Texto valor={p?.planos?.plumas ?? ""} etiqueta="Tabla de plumas" placeholder="monochrome.ctb" onCambio={(plumas) => poner({ plumas })} />
                </Campo>
              </div>
              {r.datos?.avisos.map((t) => (
                <p key={t} className="nota">
                  {t}
                </p>
              ))}
            </Seccion>
            <Seccion titulo="Cajetín">
              <div className="v5-campos px-3.5 py-2">
                {CAMPOS_CAJETIN.map((c) => (
                  <Campo key={c} nombre={CAMPOS[c].nombre} ayuda={CAMPOS[c].ayuda}>
                    <Texto valor={p?.planos?.[c] ?? ""} etiqueta={CAMPOS[c].nombre} onCambio={(v) => poner({ [c]: v })} />
                  </Campo>
                ))}
              </div>
              <p className="nota">El nombre de la obra es el del proyecto.{borradores ? ` ${plural(borradores, "lámina sale", "láminas salen")} como borrador.` : ""}</p>
            </Seccion>
          </>
        ),
      }}
    />
  );
}
