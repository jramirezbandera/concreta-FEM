/**
 * «Por plantas» (CP, `docs/fem3d/cargas-planta.md`): las cargas muertas y el uso de cada planta, de una
 * vez en todos sus forjados.
 *
 * A la izquierda, la sección del edificio: una fila por planta, con su forjado y las cargas dibujadas
 * encima a la misma escala, y las casillas donde se escriben. La fila «Todas» y las plantas elegidas
 * juntas (Ctrl o Mayús) escriben en varias a la vez. A la derecha, la planta elegida: lo que se le puede
 * sumar encima, qué es su uso y a qué caso va, y sus forjados uno a uno.
 *
 * Se trabaja sobre un borrador y al modelo va todo junto con «Aplicar», en un paso de deshacer (D-19).
 * Lo que se lee y lo que se escribe sale de `src/editor/cargasPlanta.ts`; aquí sólo se pinta.
 */
import { useMemo, useState, type KeyboardEvent, type MouseEvent } from "react";
import { Plus, Table2, Wand2 } from "lucide-react";
import { cotasPlantas } from "../../../src/compilador/cotas.ts";
import {
  aplicarPlantas,
  destinoUso,
  filasPlantas,
  hayCambio,
  plantasSinForjado,
  textoCasoUso,
  tipicoForjado,
  usoDe,
  usoEdificio,
  usoReconocido,
  type CambioForjado,
  type CasoUso,
  type FilaPlanta,
  type ForjadoCargas,
} from "../../../src/editor/cargasPlanta.ts";
import { cargasEnPesoPropio, casoPesoPropio, casoTipico, psiCaso, separarPesoPropio } from "../../../src/editor/casos.ts";
import { leerNumero, textoNumero } from "../../../src/editor/celdas.ts";
import { comoUna } from "../../../src/editor/gestores.ts";
import { PERMANENTES_PLANTA, USOS_PLANTA } from "../../../src/normas/cteCargasPlanta.ts";
import { CabeceraFicha } from "../componentes/ficha.tsx";
import { Vacio } from "../componentes/Vacio.tsx";
import { useVisor } from "../contexto.ts";
import { cota, fmt, plural } from "../fmt.ts";
import { LetraAccion } from "./AyudaCaso.tsx";
import { Dialogo } from "./Dialogos.tsx";
import { cerrarGestor } from "./referencia.tsx";
import "./gestores.css";
import "./cargasPlantas.css";

/** Un forjado con lo que lleva escrito en el borrador. */
type Actual = ForjadoCargas;
interface Fila extends Omit<FilaPlanta, "forjados"> {
  forjados: Actual[];
}
/** El valor común de varios, o que no lo hay. */
const VARIOS = Symbol("varios");
type Comun<T> = T | typeof VARIOS;
function comun<T>(vs: readonly T[]): Comun<T> | undefined {
  return vs.length ? (vs.every((v) => v === vs[0]) ? vs[0]! : VARIOS) : undefined;
}

/** «N2», «N2 y N3», «N2, N3 y N4». */
const lista = (ids: readonly string[]): string => (ids.length < 2 ? (ids[0] ?? "") : `${ids.slice(0, -1).join(", ")} y ${ids[ids.length - 1]}`);
const kn = (v: number) => fmt(v, 2);
const nombreFila = (f: Pick<FilaPlanta, "planta" | "faldones">) => (f.faldones ? `${f.planta}, faldones` : f.planta);

/** La media por m² de unos forjados. */
function media(xs: readonly Actual[], v: (x: Actual) => number): number {
  const A = xs.reduce((s, x) => s + x.area, 0);
  return A > 0 ? xs.reduce((s, x) => s + v(x) * x.area, 0) / A : 0;
}

/**
 * Una casilla de kN/m²: vacía, sin carga. Mientras se escribe enseña lo escrito; Intro y las flechas
 * pasan a la misma casilla de la fila de al lado, como en una hoja.
 */
function Casilla({ valor, columna, etiqueta, onCambio, onMal, mal, cambiada, zonas }: { valor: Comun<number | null> | undefined; columna: string; etiqueta: string; onCambio: (v: number | null) => void; onMal: (mal: boolean) => void; mal: boolean; cambiada?: boolean; zonas?: boolean }) {
  const [txt, setTxt] = useState<string | null>(null);
  const escrito = valor === VARIOS || valor === undefined || valor === null ? "" : textoNumero(valor);
  const mover = (e: KeyboardEvent<HTMLInputElement>) => {
    const d = e.key === "ArrowDown" || e.key === "Enter" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!d || e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault();
    const todas = [...(e.currentTarget.closest("[data-hoja]")?.querySelectorAll<HTMLInputElement>(`input[data-columna="${columna}"]`) ?? [])];
    todas[todas.indexOf(e.currentTarget) + d]?.focus();
  };
  return (
    <input
      className="sel denso cpl-casilla"
      value={txt ?? escrito}
      placeholder={valor === VARIOS ? "varios" : zonas ? "zonas" : "—"}
      inputMode="decimal"
      aria-label={etiqueta}
      aria-invalid={mal || undefined}
      data-error={mal || undefined}
      data-columna={columna}
      data-cambiada={cambiada || undefined}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={mover}
      onChange={(e) => {
        const t = e.target.value;
        setTxt(t);
        if (!t.trim()) return onMal(false), onCambio(null);
        const v = leerNumero(t);
        if (typeof v !== "number" || v < 0) return onMal(true);
        onMal(false);
        onCambio(v || null);
      }}
      // Lo que no vale se queda a la vista, en rojo, hasta corregirlo
      onBlur={() => !mal && setTxt(null)}
    />
  );
}

/** El desplegable del uso: los de la tabla 3.1, los demás casos de uso del modelo y el que lleva, si es otro valor. */
function ElegirUso({ clave, texto, etiqueta, otros, cambiada, zonas, onElegir }: { clave: string; zonas?: boolean; texto?: string; etiqueta: string; otros: readonly { id: string; texto: string }[]; cambiada?: boolean; onElegir: (clave: string) => void }) {
  const conocida = clave === "" || USOS_PLANTA.some((u) => u.clave === clave) || otros.some((o) => `caso:${o.id}` === clave);
  return (
    <select className="sel denso texto cpl-uso" aria-label={etiqueta} value={clave} data-cambiada={cambiada || undefined} data-vacio={clave === "" || undefined} onChange={(e) => onElegir(e.target.value)}>
      <option value="">{zonas ? "Por zonas" : "Sin sobrecarga"}</option>
      {!conocida && (
        <option value={clave} disabled>
          {texto ?? "varios"}
        </option>
      )}
      {USOS_PLANTA.map((u) => (
        <option key={u.clave} value={u.clave}>
          {u.nombre} · {u.codigo}
        </option>
      ))}
      {otros.map((o) => (
        <option key={o.id} value={`caso:${o.id}`}>
          {o.texto}
        </option>
      ))}
    </select>
  );
}

const W = 128;
const H = 44;
const Y_LOSA = 33;
/** El alto del dibujo para las cargas, px, y lo que lo llena como poco, kN/m². */
const ALTO_CARGA = 26;

/** Un forjado de la sección con sus cargas encima: lo muerto, una capa; el uso, sus flechas. */
function DibujoFila({ fila, cm, uso, escala, primera, ultima }: { fila: Fila; cm: number; uso: number; escala: number; primera: boolean; ultima: boolean }) {
  const [h1, h2] = [cm * escala, uso * escala];
  const inclinada = media(fila.forjados, (x) => x.inclinacion) >= 5;
  const y1 = Y_LOSA - (h1 > 0 ? Math.max(1.5, h1) : 0);
  const y2 = y1 - (h2 > 0 ? Math.max(5, h2) : 0);
  const flechas = [20, 38, 56, 74, 92, 110];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true" className="cpl-dibujo">
      {!fila.faldones && <path className="cpl-pilar" d={`M16 ${primera ? Y_LOSA : 0}V${H}M112 ${primera ? Y_LOSA : 0}V${H}${ultima ? `M8 ${H - 0.5}H24M104 ${H - 0.5}H120` : ""}`} />}
      <g transform={inclinada ? `translate(0 9) skewY(-8)` : undefined}>
        <rect className="cpl-losa" x={8} y={Y_LOSA} width={112} height={fila.faldones ? 2 : 5} />
        {h1 > 0 && <rect className="cpl-cm" x={8} y={y1} width={112} height={Y_LOSA - y1} />}
        {h2 > 0 && (
          <>
            <rect className="cpl-q-fondo" x={8} y={y2} width={112} height={y1 - y2} />
            <path className="cpl-q" d={`M8 ${y2}H120${flechas.map((x) => `M${x} ${y2}V${y1 - 1}M${x - 2} ${y1 - 3.5}L${x} ${y1 - 0.5}L${x + 2} ${y1 - 3.5}`).join("")}`} />
          </>
        )}
      </g>
    </svg>
  );
}

export function CargasPlantas() {
  const { proyecto, pedirTabla, planta } = useVisor();
  const ed = proyecto.edicion!;
  const m = ed.proyecto.modelo;
  const obra = ed.proyecto.obra?.uso;
  const base = useMemo(() => filasPlantas(m), [m]);
  const [borrador, setBorrador] = useState<ReadonlyMap<string, CambioForjado>>(new Map());
  const [mal, setMal] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [elegidas, setElegidas] = useState<readonly string[]>(() => {
    const f = base.find((x) => x.planta === planta) ?? base[0];
    return f ? [f.clave] : [];
  });

  const filas = useMemo<Fila[]>(
    () =>
      base.map((f) => ({
        ...f,
        forjados: f.forjados.map((x) => {
          const c = borrador.get(x.id);
          return c ? { ...x, ...(c.cm !== undefined ? { cm: c.cm || null } : {}), ...(c.uso !== undefined ? { uso: c.uso, variosUsos: [] } : {}) } : x;
        }),
      })),
    [base, borrador],
  );
  const cotas = useMemo(() => new Map(m.plantas.map((p, i) => [p.id, cotasPlantas(m.plantas)[i] ?? null])), [m]);
  const original = useMemo(() => new Map(base.flatMap((f) => f.forjados.map((x) => [x.id, x]))), [base]);
  const resultado = useMemo(() => aplicarPlantas(m, base, borrador), [m, base, borrador]);
  const hay = resultado.ok ? resultado.operaciones.length > 0 : true;

  // Los casos de uso que no son de la tabla (con los ψ en números), para poder elegirlos
  const otros = useMemo(() => (m.casos ?? []).filter((c) => c.accion?.tipo === "Q" && typeof c.accion.psi !== "string").map((c) => ({ id: c.id, texto: `Caso ${c.id}${c.nombre ? ` · ${c.nombre}` : ""}` })), [m]);

  const claveDe = (x: Actual): string => {
    if (!x.uso) return "";
    if (x.variosUsos.length) return `varios:${x.variosUsos.join("+")}`;
    const u = usoReconocido(m, x, x.uso, obra);
    if (u) return u.clave;
    const caso = x.uso.caso;
    return "id" in caso && otros.some((o) => o.id === caso.id) ? `caso:${caso.id}` : `otro:${textoCasoUso(m, caso)}`;
  };
  const textoClave = (clave: string): string => (clave.startsWith("otro:") ? `${clave.slice(5)} (otro valor)` : clave.startsWith("varios:") ? clave.slice(7) : "varios");
  /** El uso común: a un faldón de 40° o más no le toca el de conservación, y no por eso es otro. */
  const claveComun = (xs: readonly Actual[]): string => {
    const ks = [...new Set(xs.map(claveDe))];
    const sinEmpinados = [...new Set(xs.filter((x) => x.uso || x.inclinacion < 40).map(claveDe))];
    return ks.length === 1 ? ks[0]! : sinEmpinados.length === 1 && sinEmpinados[0] === "G" ? "G" : "varios";
  };

  /** Escribe en unos forjados del borrador; lo que queda como estaba deja de ser un cambio. */
  const escribir = (xs: readonly { x: Actual; fila: Fila }[], que: (x: Actual, fila: Fila) => CambioForjado | null) => {
    const b = new Map(borrador);
    for (const { x, fila } of xs) {
      const c = que(x, fila);
      if (!c) continue;
      const o = original.get(x.id)!;
      const n: CambioForjado = { ...b.get(x.id), ...c };
      if (n.cm !== undefined && !hayCambio(m, o, { cm: n.cm })) delete n.cm;
      if (n.uso !== undefined && !hayCambio(m, o, { uso: n.uso })) delete n.uso;
      if (n.cm === undefined && n.uso === undefined) b.delete(x.id);
      else b.set(x.id, n);
    }
    setBorrador(b);
    setError(null);
  };
  const deFilas = (fs: readonly Fila[]) => fs.flatMap((fila) => fila.forjados.map((x) => ({ x, fila })));
  /** Las filas en que escribe una: ella o, si está entre varias elegidas, todas. */
  const destino = (f: Fila): readonly Fila[] => (elegidas.length > 1 && elegidas.includes(f.clave) ? filas.filter((x) => elegidas.includes(x.clave)) : [f]);

  const ponerQ = (q: number | null) => (x: Actual, fila: Fila): CambioForjado => {
    // Con sólo el número: el uso que tenga o, si no, el del edificio (en una cubierta, el de conservación)
    const caso: CasoUso = x.uso?.caso ?? { categoria: fila.cubierta ? "G1" : usoEdificio(obra) };
    return { uso: q === null ? null : { q, caso } };
  };
  const ponerUso = (clave: string) => (x: Actual): CambioForjado | null => {
    if (clave === "") return { uso: null };
    if (clave.startsWith("caso:")) return { uso: { q: x.uso?.q ?? 2, caso: { id: clave.slice(5) } } };
    const u = USOS_PLANTA.find((y) => y.clave === clave);
    return u ? { uso: usoDe(u, x, obra) } : null;
  };
  const rellenar = (x: Actual, fila: Fila): CambioForjado | null => {
    const t = tipicoForjado(fila, x, obra);
    if (!t) return null;
    // Lo que ya va por zonas no está vacío: se sumaría encima
    return { ...(x.cm === null && !x.zonas.cm ? { cm: t.cm } : {}), ...(!x.uso && !x.zonas.uso && t.uso ? { uso: t.uso } : {}) };
  };
  const vacias = deFilas(filas).some(({ x, fila }) => {
    const c = rellenar(x, fila);
    return !!c && (c.cm !== undefined || c.uso !== undefined);
  });

  const marcarMal = (k: string) => (v: boolean) => {
    if (mal.has(k) === v) return;
    const s = new Set(mal);
    if (v) s.add(k);
    else s.delete(k);
    setMal(s);
  };
  const cambio = (xs: readonly Actual[], k: "cm" | "uso") => xs.some((x) => borrador.get(x.id)?.[k] !== undefined);

  const elegir = (f: Fila, e: MouseEvent | KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey) return setElegidas(elegidas.includes(f.clave) ? (elegidas.length > 1 ? elegidas.filter((x) => x !== f.clave) : elegidas) : [...elegidas, f.clave]);
    if (e.shiftKey && elegidas.length) {
      const [a, b] = [filas.findIndex((x) => x.clave === elegidas[0]), filas.indexOf(f)];
      const tramo = filas.slice(Math.min(a, b), Math.max(a, b) + 1).map((x) => x.clave);
      return setElegidas([elegidas[0]!, ...tramo.filter((x) => x !== elegidas[0])]);
    }
    setElegidas([f.clave]);
  };

  const aplicar = () => {
    if (!resultado.ok) return setError(resultado.mensaje);
    if (!resultado.operaciones.length || mal.size) return;
    const r = ed.editar(comoUna(resultado.operaciones), resultado.etiqueta);
    if (!r.ok) return setError(r.errores.map((x) => x.mensaje).join(" "));
    cerrarGestor();
  };

  const suma = (x: Actual) => (x.cm ?? 0) + (x.uso?.q ?? 0);
  const escala = ALTO_CARGA / Math.max(5, ...filas.map((f) => media(f.forjados, suma)));
  const enPP = cargasEnPesoPropio(m);
  const pp = casoPesoPropio(m);
  const sin = plantasSinForjado(m, base);
  const todos = deFilas(filas);
  const vistas = filas.filter((f) => elegidas.includes(f.clave));

  /** Las tres casillas de una fila (o de todas). */
  const casillas = (clave: string, nombre: string, xs: readonly Actual[], fs: () => readonly Fila[]) => {
    const u = claveComun(xs);
    return (
      <>
        <td>
          <Casilla columna="cm" etiqueta={`Cargas muertas de ${nombre}, kN/m²`} valor={comun(xs.map((x) => x.cm))} mal={mal.has(`${clave}:cm`)} onMal={marcarMal(`${clave}:cm`)} cambiada={cambio(xs, "cm")} zonas={xs.some((x) => x.zonas.cm)} onCambio={(v) => escribir(deFilas(fs()), () => ({ cm: v }))} />
        </td>
        <td>
          <ElegirUso clave={u} texto={textoClave(u)} etiqueta={`Uso de ${nombre}`} otros={otros} cambiada={cambio(xs, "uso")} zonas={xs.some((x) => x.zonas.uso)} onElegir={(k) => escribir(deFilas(fs()), ponerUso(k))} />
        </td>
        <td>
          <Casilla columna="q" etiqueta={`Sobrecarga de uso de ${nombre}, kN/m²`} valor={comun(xs.map((x) => x.uso?.q ?? null))} mal={mal.has(`${clave}:q`)} onMal={marcarMal(`${clave}:q`)} cambiada={cambio(xs, "uso")} zonas={xs.some((x) => x.zonas.uso)} onCambio={(v) => escribir(deFilas(fs()), ponerQ(v))} />
        </td>
      </>
    );
  };

  const resumen = resultado.ok ? resultado.resumen : null;
  const frase = !resumen || !hay ? "" : [resumen.nuevas && plural(resumen.nuevas, "carga nueva", "cargas nuevas"), resumen.cambian && (resumen.cambian === 1 ? "1 carga cambia" : `${resumen.cambian} cargas cambian`), resumen.quitan && (resumen.quitan === 1 ? "1 carga se quita" : `${resumen.quitan} cargas se quitan`), resumen.casos.length && `se ${resumen.casos.length === 1 ? "crea el caso" : "crean los casos"} ${lista(resumen.casos)}`].filter(Boolean).join(" · ");

  return (
    <Dialogo
      titulo="Cargas por plantas"
      clase="gestor gestor-cargas-plantas"
      onCerrar={cerrarGestor}
      pendiente={hay || mal.size ? "Hay cargas de las plantas sin aplicar." : null}
      fondoCierra={!hay && !mal.size}
      pie={
        <>
          <button type="button" className="btn btn-q" onClick={() => (cerrarGestor(), pedirTabla("cargas"))} disabled={hay || mal.size > 0} title="Abrir la tabla de cargas: todas, una a una">
            <Table2 size={14} />
            Abrir la tabla
          </button>
          <p className="cpl-resumen" role="status" aria-label="Lo que se va a hacer">
            {mal.size ? "Hay un valor que no es un número de kN/m²." : frase}
          </p>
          <button type="button" className="btn" onClick={cerrarGestor}>
            {hay ? "Cancelar" : "Cerrar"}
          </button>
          <button type="button" className="btn btn-p" disabled={!hay || mal.size > 0} onClick={aplicar}>
            Aplicar
          </button>
        </>
      }
    >
      {!filas.length ? (
        <div className="cpl-vacio">
          <Vacio titulo="Todavía no hay forjados">Las cargas de una planta van en sus forjados: dibújelos en Modelo, con «Forjado», y vuelva aquí.</Vacio>
        </div>
      ) : (
        <>
          <div className="cpl-hoja" data-hoja>
            <div className="cpl-arriba">
              <p>kN/m² en todos los forjados de cada planta. El peso propio lo pone el programa.</p>
              <button type="button" className="btn btn-sm" disabled={!vacias} onClick={() => escribir(todos, rellenar)} title={`Rellenar lo típico: en lo que está vacío, solado${usoEdificio(obra) === "A" ? " y tabiquería" : ""} con el uso de la obra y, en la cubierta, la suya`}>
                <Wand2 size={14} aria-hidden="true" />
                Rellenar lo típico
              </button>
            </div>
            <table className="cpl-tabla" aria-label="Cargas de cada planta">
              <thead>
                <tr>
                  <th scope="col">Planta</th>
                  <th aria-hidden="true" />
                  <th scope="col" title="Peso propio: el de los forjados, que calcula el programa (media por m²)">
                    P. propio
                  </th>
                  <th scope="col" title="Cargas muertas: solado, tabiquería, cubierta">
                    <span className="cpl-muestra" data-acc="G" />
                    Muertas
                  </th>
                  <th scope="col">Uso</th>
                  <th scope="col" title="Sobrecarga de uso, kN/m²">
                    <span className="cpl-muestra" data-acc="Q" />
                    Sobrec.
                  </th>
                  <th scope="col" title="La suma sin mayorar: peso propio, cargas muertas y uso (media por m²)">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {filas.length > 1 && (
                  <tr className="cpl-todas">
                    <th scope="row" colSpan={3}>
                      Todas a la vez
                    </th>
                    {casillas("todas", "todas las plantas", todos.map((t) => t.x), () => filas)}
                    <td />
                  </tr>
                )}
                {filas.map((f, i) => {
                  const suya = elegidas.includes(f.clave);
                  const pesos = f.forjados.every((x) => x.pp !== null);
                  const [cm, uso] = [media(f.forjados, (x) => x.cm ?? 0), media(f.forjados, (x) => x.uso?.q ?? 0)];
                  return (
                    <tr key={f.clave} data-elegida={suya || undefined} onFocus={(e) => !suya && !(e.target as HTMLElement).closest(".cpl-planta") && setElegidas([f.clave])}>
                      <th scope="row">
                        <button type="button" className="cpl-planta" aria-pressed={suya} title="Elegir la planta. Con Ctrl o Mayús, varias: lo que se escribe va a todas" onClick={(e) => elegir(f, e)}>
                          <b>{f.planta}</b>
                          <small>{f.faldones ? "faldones" : cota(cotas.get(f.planta))}</small>
                        </button>
                      </th>
                      <td className="cpl-celda-dibujo" onClick={(e) => elegir(f, e)}>
                        <DibujoFila fila={f} cm={cm} uso={uso} escala={escala} primera={i === 0} ultima={i === filas.length - 1} />
                      </td>
                      <td className="cpl-num">{pesos ? kn(media(f.forjados, (x) => x.pp!)) : "—"}</td>
                      {casillas(f.clave, nombreFila(f), f.forjados, () => destino(f))}
                      <td className="cpl-num cpl-total">{kn(cm + uso + (pesos ? media(f.forjados, (x) => x.pp!) : 0))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {sin.length > 0 && <p className="cpl-nota">Sin forjados: {lista(sin)}.</p>}
          </div>

          <div className="v5-ges cpl-ficha">
            {enPP.length > 0 && pp && (
              <div className="msj warn cpl-aviso" role="note">
                <span>
                  {enPP.length === 1 ? "Hay una carga" : `Hay ${enPP.length} cargas`} en {pp.id}, el caso del peso propio, que aquí no {enPP.length === 1 ? "se cuenta" : "se cuentan"}.
                </span>
                <button
                  type="button"
                  className="enlace"
                  onClick={() => {
                    const r = separarPesoPropio(m);
                    if (!r.ok) return setError(r.mensaje);
                    const e = ed.editar(r.operacion, r.etiqueta);
                    if (!e.ok) setError(e.errores.map((x) => x.mensaje).join(" "));
                  }}
                >
                  Pasar a cargas muertas
                </button>
              </div>
            )}
            {vistas.length > 0 && detalle(vistas)}
            {error && (
              <p className="msj fail ges-error" role="alert">
                {error}
              </p>
            )}
          </div>
        </>
      )}
    </Dialogo>
  );

  /** La ficha de la planta elegida, o de varias. Una función, no un componente: al escribir no se vuelve a montar. */
  function detalle(fs: readonly Fila[]) {
    const una = fs.length === 1 ? fs[0]! : null;
    const xs = deFilas(fs);
    const solo = xs.map((t) => t.x);
    const area = solo.reduce((s, x) => s + x.area, 0);
    const u = claveComun(solo);
    const uso = USOS_PLANTA.find((x) => x.clave === u);
    const cms = comun(solo.map((x) => x.cm));
    const cubierta = fs.every((f) => f.cubierta);
    const grupos = cubierta ? (["cubierta", "planta"] as const) : (["planta", "cubierta"] as const);
    const destinos = [...new Map(solo.filter((x) => x.uso).map((x) => destinoUso(m, x.uso!.caso)).map((d) => [d.id, d])).values()];
    const otras = [...new Set(solo.flatMap((x) => x.otras))];
    return (
      <>
        <CabeceraFicha
          simbolo={<LetraAccion texto={una ? String(una.forjados.length) : String(fs.length)} grande />}
          tipo={una ? (una.faldones ? "Faldones de" : una.cubierta ? "Cubierta" : "Planta") : "Plantas"}
          id={una ? una.planta : fs.length > 4 ? `${fs.length} plantas` : lista(fs.map((f) => f.planta))}
          linea={`${plural(solo.length, una?.faldones ? "faldón" : "forjado", una?.faldones ? "faldones" : "forjados")} · ${fmt(area, 0)} m²${una ? "" : " · lo que se escribe va a todas"}`}
        />
        <section className="cpl-bloque" aria-label="Lo que se suma a las cargas muertas">
          <h4>
            Qué hay encima <span>un clic lo suma a las cargas muertas</span>
            {solo.some((x) => x.cm !== null) && (
              <button type="button" className="enlace" onClick={() => escribir(xs, () => ({ cm: null }))}>
                Poner a cero
              </button>
            )}
          </h4>
          {grupos.map((g) => (
            <div key={g} className="cpl-sumar" role="group" aria-label={g === "planta" ? "En una planta" : "En una cubierta"}>
              {PERMANENTES_PLANTA.filter((x) => x.en === g).map((x) => (
                <button key={x.clave} type="button" title={`${x.nombre}: ${x.descripcion}`} disabled={cms === undefined} onClick={() => escribir(xs, (y) => ({ cm: Number(((y.cm ?? 0) + x.q).toPrecision(12)) }))}>
                  <Plus size={12} aria-hidden="true" />
                  <span>{x.nombre}</span>
                  <b>{fmt(x.q, 1)}</b>
                </button>
              ))}
            </div>
          ))}
        </section>
        <section className="cpl-bloque" aria-label="El uso">
          <h4>Uso</h4>
          <p className="cpl-que">{uso ? `${uso.codigo} · ${uso.descripcion}.` : u === "" ? (solo.some((x) => x.zonas.uso) ? "Por zonas: lo que se ponga aquí se suma en todo el forjado." : "Sin sobrecarga de uso.") : u.startsWith("otro:") ? `${u.slice(5)}, con un valor que no es de la tabla 3.1.` : u.startsWith("caso:") ? `Caso ${u.slice(5)}, con sus propios ψ.` : "Cada forjado, el suyo."}</p>
          {destinos.map((d) => {
            const k = solo.find((x) => x.uso && destinoUso(m, x.uso.caso).id === d.id)!.uso!.caso;
            const caso = d.nuevo && "categoria" in k ? casoTipico(`Q${k.categoria}`)?.caso : m.casos.find((c) => c.id === d.id);
            const psi = caso && psiCaso(caso);
            return (
              <p key={d.id} className="cpl-caso">
                <LetraAccion tipo="Q" texto={d.id} />
                <span>
                  {d.nuevo ? "Caso que se crea" : "Caso al que va"}
                  {psi && ` · ψ ${psi}`}
                </span>
              </p>
            );
          })}
        </section>
        {una && una.forjados.length > 1 && (
          <section className="cpl-bloque cpl-unoauno" aria-label={`Los forjados de ${nombreFila(una)}`}>
            <h4>
              Uno a uno <span>si alguno lleva otra cosa</span>
            </h4>
            <div className="cpl-forjados" data-hoja>
              <table aria-label={`Cargas de cada forjado de ${nombreFila(una)}`}>
                <tbody>
                  {una.forjados.map((x) => {
                    const k = claveDe(x);
                    const solo1 = [{ x, fila: una }];
                    return (
                      <tr key={x.id}>
                        <th scope="row" title={x.nombre}>
                          <b>{x.id}</b>
                          <small>{fmt(x.area, 0)} m²</small>
                        </th>
                        <td>
                          <Casilla columna="f-cm" etiqueta={`Cargas muertas de ${x.id}, kN/m²`} valor={x.cm} mal={mal.has(`${x.id}:cm`)} onMal={marcarMal(`${x.id}:cm`)} cambiada={cambio([x], "cm")} zonas={x.zonas.cm} onCambio={(v) => escribir(solo1, () => ({ cm: v }))} />
                        </td>
                        <td>
                          <ElegirUso clave={k} texto={textoClave(k)} etiqueta={`Uso de ${x.id}`} otros={otros} cambiada={cambio([x], "uso")} zonas={x.zonas.uso} onElegir={(c) => escribir(solo1, ponerUso(c))} />
                        </td>
                        <td>
                          <Casilla columna="f-q" etiqueta={`Sobrecarga de uso de ${x.id}, kN/m²`} valor={x.uso?.q ?? null} mal={mal.has(`${x.id}:q`)} onMal={marcarMal(`${x.id}:q`)} cambiada={cambio([x], "uso")} zonas={x.zonas.uso} onCambio={(v) => escribir(solo1, ponerQ(v))} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
        {otras.length > 0 && (
          <p className="cpl-nota">
            {otras.length === 1 ? "Además lleva otra carga de superficie, que no se toca y se suma" : `Además lleva otras ${otras.length} cargas de superficie, que no se tocan y se suman`}: {otras.slice(0, 5).map((id) => `${id} (caso ${m.cargas?.find((c) => c.id === id)?.caso})`).join(", ")}
            {otras.length > 5 ? "…" : ""}.
          </p>
        )}
      </>
    );
  }
}
