/**
 * §8.59: probar otras secciones en una pieza de acero o de madera, en el banco de Comprobación. Cada
 * candidata se comprueba con los esfuerzos del último cálculo (el worker, `visor/probarSeccion.ts`); al
 * elegir una, el banco enseña sus comprobaciones. «Usar y recalcular» la escribe en el proyecto y
 * vuelve a calcular: en una estructura hiperestática los esfuerzos cambian con ella.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ModeloFisico } from "../../../src/compilador/fisico.ts";
import { comoUna, describirSeccion, materialesElegibles, type DatosSeccion } from "../../../src/editor/gestores.ts";
import { piezasConSuSeccion, ponerSeccion, seccionDePieza, type PiezaSeccion } from "../../../src/editor/seccionPiezas.ts";
import { entradaDeSeccion, entradasDeSerie, NOMBRE_SERIE, seccionDeEntrada, SERIES_ACERO, type SerieAcero } from "../../../src/secciones/catalogoAcero.ts";
import type { FichaComprobacion, ObraZapatas } from "../../../src/visor/comprobaciones.ts";
import type { DatosArmado } from "../../../src/comprobaciones/armado.ts";
import type { DatosProbar, SeccionProbada } from "../../../src/visor/probarSeccion.ts";
import type { ArmadoProyecto } from "../../../src/agente/armaduraBase.ts";
import { Grupo } from "../componentes/Grupo.tsx";
import { useVisor } from "../contexto.ts";
import { fmt, plural, textoApp } from "../fmt.ts";
import { usePedido } from "../sesion/usePedido.ts";
import { useAlCambiar } from "./useAlCambiar.ts";

/** Lo que el worker necesita además de la pieza: lo mismo que la ficha. */
export interface ConQueProbar {
  armado: ArmadoProyecto | undefined;
  datos: DatosArmado;
  obraZapatas: ObraZapatas;
}

interface Candidata {
  /** «IPE 400», «140 × 360». */
  nombre: string;
  datos: DatosSeccion;
}

const mismos = (a: DatosSeccion, b: DatosSeccion) => describirSeccion(a) === describirSeccion(b) && a.material === b.material;

/** Los cantos que se prueban en madera (mm): de 2 en 2 cm. */
const PASO_CANTO = 20;

function candidatasMadera(material: string, ancho: number | null, actual: { b: number; h: number }): Candidata[] {
  const [b0, h0] = [Math.round(actual.b * 1000), Math.round(actual.h * 1000)];
  const hasta = Math.max(400, Math.ceil((1.8 * h0) / PASO_CANTO) * PASO_CANTO);
  const cantos = new Set(Array.from({ length: Math.floor((hasta - 80) / PASO_CANTO) + 1 }, (_, i) => 80 + i * PASO_CANTO));
  cantos.add(h0);
  return [...cantos]
    .filter((h) => ancho === null || h >= ancho || h === h0)
    .sort((x, y) => x - y)
    .map((h) => {
      const b = ancho ?? h;
      // La que ya tiene, con sus números tal cual
      return { nombre: `${b} × ${h}`, datos: { material, forma: "rectangular", ...(b === b0 && h === h0 ? { b: actual.b, h: actual.h } : { b: b / 1000, h: h / 1000 }) } as DatosSeccion };
    });
}

const candidatasAcero = (serie: SerieAcero, material: string): Candidata[] =>
  entradasDeSerie(serie).map((e) => {
    const { id: _i, ...datos } = seccionDeEntrada(e, material);
    return { nombre: e.nombre, datos: datos as DatosSeccion };
  });

export interface Probando {
  abierto: boolean;
  abrir: (v: boolean) => void;
  actual: { id: string; nombre: string; datos: DatosSeccion } | null;
  candidatas: Candidata[];
  datos: DatosProbar | null;
  cargando: boolean;
  error: string | null;
  elegida: { i: number; nombre: string; datos: DatosSeccion; probada: SeccionProbada } | null;
  elegir: (nombre: string | null) => void;
  serie: SerieAcero;
  ponerSerie: (s: SerieAcero) => void;
  ancho: string;
  ponerAncho: (s: string) => void;
  material: string;
  ponerMaterial: (s: string) => void;
  materiales: string[];
  todas: boolean;
  ponerTodas: (v: boolean) => void;
  iguales: number;
  deMadera: boolean;
  usar: () => string | null;
}

/** Que siga abierto al pasar de una pieza a otra. */
let ultimoAbierto = false;
/** Se ha puesto una sección y se está recalculando: Comprobación se monta otra vez, pero no es entrar en ella. */
export const recalculando = { si: false };

/** El estado de «Probar otra sección» de una parte: lo comparten su panel, la banda y las comprobaciones del banco. */
export function useProbar(tipo: string, ficha: FichaComprobacion, con: ConQueProbar | undefined): Probando | null {
  const { proyecto } = useVisor();
  const ed = proyecto.edicion;
  const m: ModeloFisico | undefined = ed?.proyecto.modelo;
  const vale = !!con && !!m && (ficha.origen === "acero" || ficha.origen === "madera") && (tipo === "pilares" || tipo === "vigas");
  const pieza = useMemo<PiezaSeccion>(() => ({ pieza: ficha.pieza, ...(tipo === "pilares" && ficha.planta !== undefined ? { planta: ficha.planta } : {}) }), [ficha.pieza, ficha.planta, tipo]);
  const sec = vale ? m.secciones.find((s) => s.id === seccionDePieza(m, pieza)) : undefined;
  const deMadera = ficha.origen === "madera";
  const entrada = sec && (sec.forma === "I" || sec.forma === "perfil") ? entradaDeSeccion(sec) : undefined;
  const rect = sec?.forma === "rectangular" ? { b: sec.b, h: sec.h } : null;
  const anchoDe = () => (rect && Math.abs(rect.b - rect.h) > 1e-9 ? String(Math.round(rect.b * 1000)) : "");
  const [abierto, setAbierto] = useState(ultimoAbierto);
  const [serie, setSerie] = useState<SerieAcero>(entrada?.serie ?? "IPE");
  const [ancho, setAncho] = useState(anchoDe);
  const [material, setMaterial] = useState(sec?.material ?? "");
  const [todas, setTodas] = useState(false);
  const [nombre, setNombre] = useState<string | null>(null);
  // Otra pieza, o la misma con otra sección: desde la que tiene
  useAlCambiar([`${ficha.pieza}/${pieza.planta ?? ""}/${sec?.id ?? ""}`], () => {
    setSerie(entrada?.serie ?? "IPE");
    setAncho(anchoDe());
    setMaterial(sec?.material ?? "");
    setNombre(null);
  });
  const n = Number(ancho.replace(",", "."));
  const anchoVale = ancho.trim() === "" || (n >= 40 && n <= 1000);
  const claveSec = JSON.stringify(sec ?? null);
  const candidatas = useMemo(
    () => (!sec ? [] : deMadera ? (rect && anchoVale ? candidatasMadera(material, ancho.trim() === "" ? null : Math.round(n), rect) : []) : candidatasAcero(serie, material)),
    [claveSec, deMadera, serie, ancho, material], // eslint-disable-line react-hooks/exhaustive-deps -- la sección, por su contenido
  );
  const r = usePedido(proyecto.cliente, vale && abierto && sec && candidatas.length ? { tipo: "probar-secciones", de: tipo as "pilares" | "vigas", clave: ficha.clave, pieza, ...(todas ? { todas: true } : {}), secciones: candidatas.map((c) => c.datos), ...(con.armado ? { armado: con.armado } : {}), datos: con.datos, obraZapatas: con.obraZapatas } : null);
  if (!vale || !sec) return null;
  const { id: _i, ...datosSec } = sec;
  // (mientras llega lo de otra serie u otro ancho, lo que hay es de antes)
  const datos = r.datos && !r.cargando && r.datos.secciones.length === candidatas.length ? r.datos : null;
  const i = abierto ? candidatas.findIndex((c) => c.nombre === nombre) : -1;
  const probada = i >= 0 ? datos?.secciones[i] : null;
  const iguales = piezasConSuSeccion(m, pieza);
  return {
    abierto,
    abrir: (v) => {
      ultimoAbierto = v;
      setAbierto(v);
      if (!v) setNombre(null);
    },
    actual: { id: sec.id, nombre: ficha.texto?.split(" · ")[0] ?? sec.id, datos: datosSec as DatosSeccion },
    candidatas,
    datos,
    cargando: r.cargando,
    error: !anchoVale ? "El ancho va en milímetros, entre 40 y 1000." : r.diagnosticos ? r.diagnosticos.map((x) => textoApp(x.mensaje)).join(" ") : null,
    elegida: probada && !mismos(candidatas[i]!.datos, datosSec as DatosSeccion) ? { i, nombre: candidatas[i]!.nombre, datos: candidatas[i]!.datos, probada } : null,
    elegir: setNombre,
    serie,
    ponerSerie: (s) => {
      setSerie(s);
      setNombre(null);
    },
    ancho,
    ponerAncho: (s) => {
      setAncho(s);
      setNombre(null);
    },
    material,
    ponerMaterial: setMaterial,
    materiales: materialesElegibles(m).filter((x) => x.material.tipo === (deMadera ? "madera" : "acero")).map((x) => x.material.id),
    todas,
    ponerTodas: setTodas,
    iguales: iguales.length,
    deMadera,
    usar: () => {
      if (!ed || i < 0) return "El proyecto no se puede editar.";
      const c = ponerSeccion(ed.proyecto.modelo, todas ? iguales : [pieza], candidatas[i]!.datos);
      if (!c.ok) return textoApp(c.mensaje);
      const a = ed.editar(comoUna(c.operaciones), `${candidatas[i]!.nombre} en ${todas ? plural(iguales.length, "pieza", "piezas") : ficha.pieza}`, { calcular: true });
      if (a.ok) {
        setNombre(null);
        recalculando.si = true;
      }
      return a.ok ? null : a.errores.map((e) => textoApp(e.mensaje)).join(" ");
    },
  };
}

/** «los 12 tramos iguales», «las 24 iguales». */
const iguales = (tipo: string, n: number) => (tipo === "pilares" ? `los ${n} tramos iguales` : `las ${n} iguales`);

const tono = (s: SeccionProbada) => (!s.cumple && !s.sinComprobar ? "fail" : s.sinComprobar || (s.aprovechamiento ?? 0) > 0.9 ? "warn" : "ok");

/** La sección de la pieza en el banco: su nombre, su dibujo (el de la que se prueba) y las otras que se pueden probar. */
export function ProbarSeccion({ p, tipo, nombre, dibujo }: { p: Probando | null; tipo: string; /** El de la que se dibuja: la suya o la que se prueba. */ nombre: string; dibujo: ReactNode }) {
  return (
    <section className="probar-seccion" data-probar-seccion={p?.abierto ? "abierto" : "cerrado"}>
      <h4>Sección</h4>
      <div className="flex items-center justify-between gap-2">
        <span className="mono text-[13px] text-text-primary">{nombre}</span>
        {p && (
          <button type="button" className="btn" aria-expanded={p.abierto} onClick={() => p.abrir(!p.abierto)} title="Comprueba otras secciones con los esfuerzos del último cálculo, sin tocar el proyecto">
            {p.abierto ? "Cerrar" : "Probar otra"}
          </button>
        )}
      </div>
      {dibujo && (
        <div className="probar-dibujo" data-dibujo-seccion>
          {dibujo}
        </div>
      )}
      {p?.abierto && <Candidatas p={p} tipo={tipo} />}
    </section>
  );
}

/** Qué secciones se prueban y cómo queda cada una. */
function Candidatas({ p, tipo }: { p: Probando; tipo: string }) {
  const tabla = useRef<HTMLDivElement>(null);
  // La elegida, a la vista (la más ligera puede quedar lejos de la actual)
  const elegidaI = p.elegida?.i;
  useEffect(() => {
    const [caja, tr] = [tabla.current, tabla.current?.querySelector<HTMLElement>('tr[aria-selected="true"]')];
    if (elegidaI === undefined || !caja || !tr) return;
    if (tr.offsetTop < caja.scrollTop + 28 || tr.offsetTop + tr.offsetHeight > caja.scrollTop + caja.clientHeight) caja.scrollTop = tr.offsetTop - caja.clientHeight / 2;
  }, [elegidaI]);
  const valen = (p.datos?.secciones ?? []).map((s, i) => ({ s, i })).filter((x) => x.s?.cumple && x.s.incendio !== false);
  const ligera = valen.sort((a, b) => a.s!.peso - b.s!.peso)[0];
  return (
    <>
      <div className="probar-campos">
        {p.deMadera ? (
          <label title="En milímetros; vacío, secciones cuadradas">
            <span>Ancho</span>
            <input className="sel denso" inputMode="numeric" aria-label="Ancho de las secciones que se prueban, mm" placeholder="cuadrada" value={p.ancho} onChange={(e) => p.ponerAncho(e.target.value)} />
            <small>mm</small>
          </label>
        ) : (
          <label title={NOMBRE_SERIE[p.serie]}>
            <span>Serie</span>
            <select className="sel denso" value={p.serie} onChange={(e) => p.ponerSerie(e.target.value as SerieAcero)}>
              {SERIES_ACERO.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        )}
        {p.materiales.length > 1 && (
          <label>
            <span>{p.deMadera ? "Clase" : "Acero"}</span>
            <select className="sel denso" value={p.material} onChange={(e) => p.ponerMaterial(e.target.value)}>
              {p.materiales.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {p.iguales > 1 && (
        <Grupo rol="radiogroup" etiqueta="Dónde se prueba" className="seg dib-seg">
          {[false, true].map((v) => (
            <button key={String(v)} type="button" role="radio" aria-checked={p.todas === v} data-on={p.todas === v} onClick={() => p.ponerTodas(v)}>
              {v ? `En ${iguales(tipo, p.iguales)}` : tipo === "pilares" ? "Sólo este tramo" : "Sólo esta"}
            </button>
          ))}
        </Grupo>
      )}
      {p.error && <p className="msj fail">{p.error}</p>}
      {ligera && (
        <p className="probar-ligera">
          La más ligera que cumple:{" "}
          {p.actual && mismos(p.candidatas[ligera.i]!.datos, p.actual.datos) ? (
            "la actual"
          ) : (
            <button type="button" className="enlace mono" onClick={() => p.elegir(p.candidatas[ligera.i]!.nombre)}>
              {p.candidatas[ligera.i]!.nombre}
            </button>
          )}
        </p>
      )}
      {p.datos && !ligera && <p className="probar-ligera">Ninguna de éstas cumple.</p>}
      <div ref={tabla} className="probar-tabla" aria-busy={p.cargando || undefined}>
        <table>
          <thead>
            <tr>
              <th>Sección</th>
              <th>kg/m</th>
              <th>Aprov.</th>
            </tr>
          </thead>
          <tbody>
            {p.candidatas.map((c, i) => {
              const s = p.datos?.secciones[i];
              const suya = !!p.actual && mismos(c.datos, p.actual.datos);
              const elegida = p.elegida ? p.elegida.i === i : suya;
              return (
                <tr
                  key={c.nombre}
                  ref={suya ? centrar : undefined}
                  aria-selected={elegida}
                  data-suya={suya || undefined}
                  tabIndex={0}
                  onClick={() => p.elegir(suya ? null : c.nombre)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" && e.key !== " ") return;
                    e.preventDefault();
                    p.elegir(suya ? null : c.nombre);
                  }}
                  title={s ? `${s.manda ? textoApp(s.manda.descripcion) : ""}${s.incendio === false ? " · No llega a la resistencia al fuego pedida" : ""}` : undefined}
                >
                  <td className="mono">
                    {c.nombre}
                    {suya && <small> actual</small>}
                  </td>
                  <td className="mono">{s ? fmt(s.peso, 1) : ""}</td>
                  <td className={`mono probar-${s ? tono(s) : "nada"}`}>
                    {s ? (s.aprovechamiento === null ? "—" : fmt(s.aprovechamiento, 2)) : p.cargando ? "…" : "—"}
                    {s?.incendio === false && <small> fuego</small>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** La fila de la sección actual, a la vista al abrir la lista (sin mover el resto del banco). */
const centrar = (tr: HTMLTableRowElement | null) => {
  const caja = tr?.closest<HTMLElement>(".probar-tabla");
  if (tr && caja && !caja.dataset.centrada) {
    caja.dataset.centrada = "si";
    caja.scrollTop = tr.offsetTop - caja.clientHeight / 2;
  }
};

/** La banda del banco con una sección elegida: con qué esfuerzos se ha probado, y usarla o dejarlo. */
export function BandaProbar({ p, tipo, pieza, onError }: { p: Probando; tipo: string; pieza: string; onError: (e: string | null) => void }) {
  if (!p.elegida) return null;
  return (
    <div className="msj neu banda-probar" data-banda-probar>
      <span>
        <strong>
          Probando {p.elegida.nombre}
          {p.todas ? ` en ${iguales(tipo, p.iguales)}` : ""}
        </strong>
        , con los esfuerzos calculados con {p.actual!.nombre}. Al cambiarla varían el peso y la rigidez y, si la estructura es hiperestática, el reparto de esfuerzos: recalcule para confirmarla. La flecha ya va con la rigidez nueva.
      </span>
      <span className="flex shrink-0 gap-2">
        <button type="button" className="btn btn-p" onClick={() => onError(p.usar())}>
          Usar en {p.todas ? iguales(tipo, p.iguales) : pieza} y recalcular
        </button>
        <button type="button" className="btn" onClick={() => p.elegir(null)}>
          Volver a la actual
        </button>
      </span>
    </div>
  );
}
