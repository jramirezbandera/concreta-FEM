/**
 * El gestor de casos de carga (GE2, `docs/fem3d/gestores.md` §3.4): la lista con quién usa cada
 * uno y, en «Nuevo», los típicos del CTE con un clic y los «Casos típicos» de una vez. La ficha
 * de un caso es su formulario (el del inspector, con las columnas de la tabla Casos).
 *
 * Lo que decide (los típicos, reutilizar uno con la misma acción, los ids libres) sale de
 * `src/editor/casos.ts`; aquí sólo se pinta.
 *
 * Como Secciones y Materiales (`auditoria-ui.md`, D-19), lo escrito en la ficha va al modelo con
 * «Aplicar», en un paso de deshacer, y no se tira sin preguntar.
 */
import { Fragment, useCallback, useRef, useState } from "react";
import { Table2 } from "lucide-react";
import type { CategoriaUso } from "../../../src/combinaciones/psi.ts";
import { CASOS_TIPICOS, casoIgual, casosDelJuego, crearCasos, describirCaso, JUEGO_DEFECTO, psiCaso, type JuegoCasos } from "../../../src/editor/casos.ts";
import { comoUna, textoUsos, usosDe } from "../../../src/editor/gestores.ts";
import { nieveObra } from "../../../src/compilador/nieve.ts";
import type { Operacion } from "../../../src/editor/operaciones.ts";
import { useVisor } from "../contexto.ts";
import { AyudaCaso, LetraAccion, useCampoActivo } from "./AyudaCaso.tsx";
import { Dialogo, DialogoBorrar } from "./Dialogos.tsx";
import { FormularioObjeto, type ControlFicha } from "./Formulario.tsx";
import { PreguntaCambios } from "./Gestores.tsx";
import { CabeceraFicha, Campo, ListaGrupos } from "../componentes/ficha.tsx";
import { ACCIONES } from "./explicaciones.ts";
import { cerrarGestor, type PedidoGestor } from "./referencia.tsx";

/** Los grupos de típicos, con la acción de cada uno. */
const GRUPOS = [
  ["Permanentes", "G"],
  ["Uso", "Q"],
  ["Nieve", "S"],
  ["Viento", "W"],
  ["Sismo", "E"],
] as const;
/** Los grupos de la lista, por la acción de cada caso. */
const GRUPOS_LISTA: readonly (readonly [string, readonly string[]])[] = [
  ["Permanentes", ["G"]],
  ["Uso", ["Q"]],
  ["Nieve", ["S"]],
  ["Viento", ["W"]],
  ["Sismo", ["E"]],
  ["Otras acciones", ["T", "A", "N"]],
  ["Sin acción", [""]],
];
const USOS: readonly CategoriaUso[] = ["A", "B", "C", "D", "E", "G1", "G2"];

export function GestorCasos({ pedido }: { pedido: PedidoGestor }) {
  const { proyecto, pedirTabla } = useVisor();
  const ed = proyecto.edicion!;
  const m = ed.proyecto.modelo;
  const casos = m.casos ?? [];
  // Por su posición: renombrarlo en la ficha no lo suelta
  const inicial = pedido.nueva ? -1 : Math.max(0, casos.findIndex((c) => c.id === pedido.id));
  const [elegido, setElegido] = useState<number>(casos.length ? inicial : -1);
  // La nieve de la obra, por la altitud del emplazamiento: el juego la marca y la propone
  const psiObra = nieveObra(m).nieve?.psi ?? null;
  const nieveObraJuego: JuegoCasos["nieve"] = psiObra === "nieve-mas-de-1000" ? "mas-de-1000" : psiObra === "nieve-hasta-1000" ? "hasta-1000" : null;
  // DO-b: la Q de uso, la del uso de la obra si lo tiene
  const [juego, setJuego] = useState<JuegoCasos>(() => ({ ...JUEGO_DEFECTO, nieve: nieveObraJuego, uso: ed.proyecto.obra?.uso ?? JUEGO_DEFECTO.uso }));
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [borrar, setBorrar] = useState<string | null>(null);
  const actual = elegido >= 0 ? casos[elegido] : undefined;
  const ir = (i: number) => {
    setElegido(i);
    setError(null);
  };
  // La ficha con «Aplicar»: lo escrito, y lo que se perdería al ir a otro caso o cerrar (UI-30)
  const ficha = useRef<ControlFicha | null>(null);
  const [cambiado, setCambiado] = useState(false);
  const alCambiar = useCallback((c: boolean) => setCambiado(c), []);
  const pendiente = actual && cambiado ? `${actual.id} tiene cambios sin aplicar.` : null;
  const [irA, setIrA] = useState<(() => void) | null>(null);
  const antes = (f: () => void) => (pendiente ? setIrA(() => f) : f());
  const aplicar = () => {
    if (!actual) return;
    const id = actual.id;
    setError(null);
    if (ficha.current?.aplicar()) setAviso(`${id}: cambiado${usos.length ? ` (lo usan ${textoUsos(usos)})` : ""}.`);
    else setError("No se ha aplicado: falta o no vale lo marcado.");
  };

  /** Aplica unas operaciones (si hay) y, desde un campo, elige `id`; devuelve si se hizo. */
  const terminar = (id: string, ops: readonly Operacion[], etiqueta: string): boolean => {
    if (pedido.alElegir) {
      const e = pedido.alElegir(id, ops);
      if (e) {
        setError(e);
        return false;
      }
      cerrarGestor();
      return true;
    }
    if (ops.length) {
      const r = ed.editar(comoUna(ops), etiqueta);
      if (!r.ok) {
        setError(r.errores.map((x) => x.mensaje).join(" "));
        return false;
      }
    }
    return true;
  };

  /** Un típico: lo crea (o elige el que ya es él) y lo deja elegido. */
  const tipico = (clave: string) => {
    const t = CASOS_TIPICOS.find((x) => x.clave === clave)!;
    const c = crearCasos(m, [t.caso]);
    if (!c.ok) return setError(c.mensaje);
    const id = c.ids[0]!;
    if (!terminar(id, c.operaciones, `Nuevo caso ${id}`)) return;
    setAviso(c.nuevos.length ? `Creado ${id}.` : `Ya estaba: ${id}.`);
    ir(c.nuevos.length ? casos.length : casos.findIndex((x) => x.id === id));
  };

  const delJuego = crearCasos(m, casosDelJuego(juego).map((t) => t.caso));
  const crearJuego = () => {
    if (!delJuego.ok) return setError(delJuego.mensaje);
    if (!delJuego.nuevos.length) return setAviso(`Ya están todos: ${delJuego.reutilizados.join(", ")}.`);
    if (!terminar(delJuego.nuevos[0]!, delJuego.operaciones, `Casos típicos: ${delJuego.nuevos.join(", ")}`)) return;
    setAviso(`Creados ${delJuego.nuevos.join(", ")}${delJuego.reutilizados.length ? `; ya estaban ${delJuego.reutilizados.join(", ")}` : ""}.`);
  };

  const usos = actual ? usosDe(m, actual.id) : [];
  const ya = new Map(CASOS_TIPICOS.map((t) => [t.clave, casoIgual(m, t.caso)?.id]));
  const poner = (c: Partial<JuegoCasos>) => setJuego({ ...juego, ...c });
  const { activo, manejadores } = useCampoActivo();

  return (
    <>
      <Dialogo
        titulo="Casos de carga"
        clase="gestor"
        onCerrar={cerrarGestor}
        pendiente={pendiente}
        fondoCierra={false}
        pie={
          <>
            <button type="button" className="btn btn-q" onClick={() => (cerrarGestor(), pedirTabla("casos"))} title="Para cambiar muchos a la vez o pegar de Excel">
              <Table2 size={14} />
              Abrir la tabla
            </button>
            {actual && (
              <button type="button" className="btn" onClick={() => setBorrar(actual.id)}>
                Borrar
              </button>
            )}
            {/* UI2-19: el mismo pie en todos los diálogos: lo de la pieza a la izquierda y «Cancelar» junto al principal */}
            <span className="mr-auto" />
            <button type="button" className="btn" onClick={cerrarGestor}>
              Cancelar
            </button>
            {actual &&
              (pedido.alElegir && !cambiado ? (
                <button type="button" className="btn btn-p" onClick={() => terminar(actual.id, [], "")}>
                  Usar {actual.id}
                </button>
              ) : (
                <button type="button" className="btn btn-p" disabled={!cambiado} onClick={aplicar}>
                  {usos.length ? `Aplicar a ${textoUsos(usos)}` : "Aplicar"}
                </button>
              ))}
          </>
        }
      >
        <ListaGrupos
          titulo="casos"
          nueva={{ texto: "Nuevo caso", activa: !actual, onClick: () => antes(() => (setAviso(null), ir(-1))) }}
          grupos={GRUPOS_LISTA.map(([titulo, tipos]) => ({
            titulo,
            elementos: casos
              .filter((c) => tipos.includes(c.accion?.tipo ?? ""))
              .map((c) => ({
                id: c.id,
                texto: c.nombre ? `${c.nombre} · ${describirCaso(c)}` : describirCaso(c),
                n: usosDe(m, c.id).reduce((t, u) => t + u.n, 0),
                mini: <LetraAccion tipo={c.accion?.tipo} texto={c.accion?.tipo ?? "—"} />,
              })),
          }))}
          elegida={actual?.id ?? null}
          onElegir={(id) => antes(() => (setAviso(null), ir(casos.findIndex((c) => c.id === id))))}
        />
        <div className="v5-ges">
          {pedido.para && <p className="ges-para">Para {pedido.para}</p>}
          {irA && <PreguntaCambios texto={pendiente} onDescartar={() => (setIrA(null), ficha.current?.descartar(), irA())} onSeguir={() => setIrA(null)} />}
          {aviso && (
            <p className="msj ok ges-aviso" role="status">
              {aviso}
            </p>
          )}
          {!actual ? (
            <>
              <CabeceraFicha simbolo={<LetraAccion texto="+" />} tipo="Casos de carga" id="Nuevo caso" linea="Los típicos del CTE, con su acción y sus ψ. Los que ya están se reutilizan." />
              {!pedido.alElegir && (
                <section className="v5-bloque" aria-label="Casos típicos: el juego de una vez">
                  <h4>El juego de una vez</h4>
                  <p className="v5-ges-nota">Los casos que pide casi cualquier edificio, en un paso de deshacer.</p>
                  <div className="v5-interruptores">
                    {(
                      [
                        ["permanentes", "Peso propio (G)"],
                        ["cargasMuertas", "Cargas muertas aparte (CM)"],
                        ["viento", "Viento ±X ±Y"],
                        ["sismo", "Sismo X e Y"],
                      ] as const
                    ).map(([k, t]) => (
                      <label key={k} data-on={juego[k] || undefined}>
                        <input type="checkbox" checked={juego[k]} onChange={(e) => poner({ [k]: e.target.checked })} />
                        {t}
                      </label>
                    ))}
                  </div>
                  <div className="v5-campos">
                    <Campo nombre="Sobrecarga de uso" ayuda={ed.proyecto.obra?.uso ? "La del uso de la obra, salvo que elija otra." : "La categoría de la tabla 3.1 del DB SE-AE."}>
                      <select className="sel" aria-label="Uso de los casos típicos" value={juego.uso ?? ""} onChange={(e) => poner({ uso: (e.target.value || null) as CategoriaUso | null })}>
                        <option value="">(sin sobrecarga de uso)</option>
                        {USOS.map((u) => (
                          <option key={u} value={u}>
                            {CASOS_TIPICOS.find((t) => t.clave === `Q${u}`)!.caso.nombre}
                          </option>
                        ))}
                      </select>
                    </Campo>
                    <Campo nombre="Nieve" ancho="medio" ayuda={nieveObraJuego ? "La de la altitud de la obra." : "Por la altitud: cambia su ψ."}>
                      <select className="sel" aria-label="Nieve de los casos típicos" value={juego.nieve ?? ""} onChange={(e) => poner({ nieve: (e.target.value || null) as JuegoCasos["nieve"] })}>
                        <option value="">(sin nieve)</option>
                        <option value="hasta-1000">hasta 1000 m de altitud{nieveObraJuego === "hasta-1000" ? " · la de la obra" : ""}</option>
                        <option value="mas-de-1000">más de 1000 m de altitud{nieveObraJuego === "mas-de-1000" ? " · la de la obra" : ""}</option>
                      </select>
                    </Campo>
                  </div>
                  <div className="v5-bloque-pie">
                    <p aria-label="Lo que se va a hacer">
                      {!delJuego.ok
                        ? delJuego.mensaje
                        : `${delJuego.nuevos.length ? `Se crean ${delJuego.nuevos.join(", ")}.` : "No se crea ninguno."}${delJuego.reutilizados.length ? ` Ya están: ${delJuego.reutilizados.join(", ")}.` : ""}`}
                    </p>
                    <button type="button" className="btn btn-p" disabled={!delJuego.ok || !delJuego.nuevos.length} onClick={crearJuego}>
                      Crear los casos
                    </button>
                  </div>
                </section>
              )}
              <section className="v5-bloque" aria-label="Casos típicos uno a uno">
                <h4>{pedido.alElegir ? "Típicos del CTE: un clic lo crea y lo elige" : "O uno a uno: un clic"}</h4>
                <div className="v5-tipicos-casos">
                  {GRUPOS.map(([g, tipo]) => (
                    <Fragment key={g}>
                      <span className="v5-tipicos-grupo">
                        <LetraAccion tipo={tipo} />
                        <span>
                          <b>{g}</b>
                          <small>{ACCIONES[tipo].breve}</small>
                        </span>
                      </span>
                      <div className="ges-tipicos" role="group" aria-label={`Casos típicos: ${g.toLowerCase()}`}>
                        {CASOS_TIPICOS.filter((t) => t.grupo === g).map((t) => {
                          const hay = ya.get(t.clave);
                          return (
                            <button key={t.clave} type="button" className="ges-tipico" data-hay={!!hay || undefined} style={{ textAlign: "left" }} title={`${t.caso.nombre} · ${describirCaso(t.caso)}${psiCaso(t.caso) ? ` · ψ ${psiCaso(t.caso)}` : ""}${hay ? ` (ya está: ${hay})` : ""}`} onClick={() => tipico(t.clave)}>
                              <span>{t.clave === "S1000" ? "S >1000" : t.caso.id}</span>
                              <small>{hay ? `ya está: ${hay}` : (t.caso.nombre ?? "").replace(/^Uso . · /, "").replace(/^Nieve \(más de 1000 m\)$/, "nieve de altura")}</small>
                            </button>
                          );
                        })}
                      </div>
                    </Fragment>
                  ))}
                </div>
              </section>
            </>
          ) : (
            <>
              <CabeceraFicha
                simbolo={<LetraAccion tipo={actual.accion?.tipo} grande />}
                tipo="Caso de carga"
                id={actual.id}
                linea={`${actual.nombre ? `${actual.nombre} · ` : ""}${describirCaso(actual)} · ${usos.length ? `${usos.reduce((t, u) => t + u.n, 0) === 1 ? "lo usa" : "lo usan"} ${textoUsos(usos)}` : actual.pesoPropio ? "lo llena el programa con el peso de las piezas" : "no lo usa ninguna carga"}`}
              />
              <div className="v5-ges-cuerpo">
                <div className="v5-ges-escrito" {...manejadores}>
                  <FormularioObjeto id={actual.id} tabla="casos" sinTitulo estilo="ficha" diferido={{ control: ficha, alCambiar }} />
                </div>
                <div className="v5-ges-lado">
                  <AyudaCaso caso={actual} m={m} campo={activo} />
                </div>
              </div>
            </>
          )}
          {error && (
            <p className="msj fail ges-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </Dialogo>
      {borrar && (
        <DialogoBorrar
          ids={[borrar]}
          onCerrar={(hecho) => {
            setBorrar(null);
            if (!hecho) return;
            setAviso(hecho);
            ir(casos.length > 1 ? 0 : -1);
          }}
        />
      )}
    </>
  );
}
