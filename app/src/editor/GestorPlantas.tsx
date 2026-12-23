/**
 * El gestor de plantas (GE3, `docs/fem3d/gestores.md` §3.5), rehecho en la interfaz v5: a la izquierda,
 * el alzado del edificio (`AlzadoPlantas`), donde se escriben las alturas y las cotas y se dice con un
 * «+» dónde van las plantas nuevas; a la derecha, la ficha de la planta elegida o la de las nuevas.
 *
 * Se trabaja sobre un borrador del proyecto: cada cambio (escribir una altura, cambiar el tipo, añadir
 * o borrar una planta) se ve en el alzado al momento y al modelo va todo junto con «Aplicar», en un
 * paso de deshacer (`auditoria-ui.md`, D-19). «Deshacer» quita el último cambio del borrador.
 *
 * Con un proyecto que empieza (`pedido.inicio`, con su planta sobre la cimentación), lo primero es
 * cuántas plantas tiene, de qué altura y dónde va la ±0,00 (`plantasEdificio`).
 *
 * Las alturas y el orden salen de `src/editor/plantas.ts`, y los campos, de la tabla Plantas
 * (`escribirFila`); aquí sólo se pinta. La altura de una planta es la de su tramo de debajo (UI-15).
 */
import { useMemo, useState, type ReactNode } from "react";
import { Layers, Table2, Trash2, Undo2 } from "lucide-react";
import type { Proyecto } from "../../../src/agente/proyecto.ts";
import type { ModeloFisico, Planta, TipoPlanta } from "../../../src/compilador/fisico.ts";
import { cotasPlantas } from "../../../src/compilador/cotas.ts";
import { escribirFila, operacionFila } from "../../../src/editor/edicion.ts";
import { comoUna, textoUsos, usosDe } from "../../../src/editor/gestores.ts";
import { aplicar, type Operacion } from "../../../src/editor/operaciones.ts";
import { insertarPlantas, MAX_PLANTAS_NUEVAS, plantasEdificio, type InsercionPlantas } from "../../../src/editor/plantas.ts";
import { contexto, DEF_TABLAS } from "../../../src/editor/tablas.ts";
import { CabeceraFicha, Campo, ElegirRapido, Entrada } from "../componentes/ficha.tsx";
import { Grupo } from "../componentes/Grupo.tsx";
import { useVisor } from "../contexto.ts";
import { cota, fmt, plural } from "../fmt.ts";
import { AlzadoPlantas, MiniPlanta, useEscrito, type Hueco } from "./AlzadoPlantas.tsx";
import { Dialogo, DialogoBorrar } from "./Dialogos.tsx";
import { cerrarGestor, type PedidoGestor } from "./referencia.tsx";
import "./gestores.css";
import "./plantas.css";

const leer = (t: string): number => (t.trim() === "" ? NaN : Number(t.trim().replace(",", ".")));
const TIPOS: readonly { tipo: TipoPlanta | ""; nombre: string; que: string }[] = [
  { tipo: "", nombre: "Planta", que: "Un forjado normal" },
  { tipo: "cubierta", nombre: "Cubierta", que: "No avisa si le falta la sobrecarga de uso" },
  { tipo: "sotano", nombre: "Sótano", que: "Queda por debajo de la ±0,00" },
  { tipo: "escalon", nombre: "Escalón", que: "Muy cerca del de debajo, sin aviso de altura" },
];
const nombreTipo = (t: TipoPlanta | undefined) => (t === "planta" ? "Planta" : (TIPOS.find((x) => x.tipo === (t ?? ""))?.nombre ?? "Planta"));
const DIAFRAGMAS = [
  ["", "Automático"],
  ["rigido", "Rígido"],
  ["ninguno", "Ninguno"],
] as const;
const ALTURAS = ["2,70", "3,00", "3,50", "4,00"];

/** «N2», «N2 y N3», «N2, N3 y N4». */
function lista(ids: readonly string[]): string {
  return ids.length < 2 ? (ids[0] ?? "") : `${ids.slice(0, -1).join(", ")} y ${ids[ids.length - 1]}`;
}

/** Un cambio del borrador. Los que llevan `clave` y se repiten seguidos (escribir en un campo) son uno. */
interface Paso {
  clave?: string;
  etiqueta: string;
  op: Operacion;
  /** Las plantas que aún no están en el modelo, tras él. */
  nuevas: ReadonlySet<string>;
  proyecto: Proyecto;
}

interface Insercion extends Hueco {
  n: string;
  altura: string;
  tipo: TipoPlanta | "";
  prefijo: string;
}

export function GestorPlantas({ pedido }: { pedido: PedidoGestor }) {
  const { proyecto, pedirTabla, setPlanta } = useVisor();
  const ed = proyecto.edicion!;
  const base = ed.proyecto;

  const [pasos, setPasos] = useState<readonly Paso[]>([]);
  const ultimo = pasos[pasos.length - 1];
  const borrador = ultimo?.proyecto ?? base;
  const nuevas = ultimo?.nuevas ?? new Set<string>();
  const m = borrador.modelo;
  const plantas = m.plantas;

  const [inicio, setInicio] = useState(!!pedido.inicio && base.modelo.plantas.length === 2);
  const [elegida, setElegida] = useState<number>(Math.max(0, plantas.findIndex((p) => p.id === (pedido.id ?? pedido.planta))));
  const actual = plantas[Math.min(elegida, plantas.length - 1)];
  const enHueco = (h: Hueco): Insercion => ({ ...h, n: "1", altura: "3", tipo: h.donde === "debajo" ? "sotano" : "", prefijo: h.donde === "debajo" ? "S" : "N" });
  const [insercion, setInsercion] = useState<Insercion | null>(() => (!inicio && pedido.nueva && actual ? enHueco({ donde: "encima", de: actual.id }) : null));
  // El primer paso de una obra nueva
  const [edificio, setEdificio] = useState(() => ({ n: "3", alturaBaja: String(plantas[1]?.altura ?? 3).replace(".", ","), altura: "3", cero: plantas[1]?.tipo === "sotano" ? ("primera" as const) : ("cimentacion" as const) }));

  /** El campo que no vale, con su mensaje: «<id>:<columna>». */
  const [mal, setMal] = useState<{ clave: string; mensaje: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [borrar, setBorrar] = useState<string | null>(null);
  const limpiar = () => (setMal(null), setError(null), setAviso(null));

  const r: InsercionPlantas | null = inicio
    ? plantasEdificio(m, { n: leer(edificio.n), alturaBaja: leer(edificio.alturaBaja), altura: leer(edificio.altura), prefijo: "N", cero: edificio.cero })
    : insercion && insertarPlantas(m, { n: leer(insercion.n), altura: leer(insercion.altura), donde: insercion.donde, de: insercion.de, prefijo: insercion.prefijo, ...(insercion.tipo ? { tipo: insercion.tipo } : {}) });
  const vista = useMemo<ModeloFisico>(() => (r?.ok ? { ...m, plantas: r.plantas } : m), [m, r]);
  const vistaNuevas = r?.ok ? new Set([...nuevas, ...r.ids]) : nuevas;

  /** Los pasos con la operación de `insercion` (lo que se ve en el alzado es lo que se va a hacer). */
  const conInsercion = (): readonly Paso[] | null => {
    if (!insercion || !r) return pasos;
    if (!r.ok) return null;
    const a = aplicar(borrador, r.operacion);
    if (!a.ok) return setError(a.errores.map((e) => e.mensaje).join(" ")), null;
    return [...pasos, { etiqueta: `Añadir ${lista(r.ids)} ${insercion.donde} de ${insercion.de}`, op: r.operacion, nuevas: vistaNuevas, proyecto: a.proyecto }];
  };

  const elegir = (id: string) => {
    const i = vista.plantas.findIndex((p) => p.id === id);
    if (i < 0) return;
    const ps = conInsercion();
    // Unas plantas nuevas que no valen no se pierden sin decirlo
    if (!ps) return r && !r.ok ? setError(r.mensaje) : undefined;
    setPasos(ps);
    setInsercion(null);
    limpiar();
    setElegida(i);
  };

  /** Escribe unas celdas de la planta `id` (como en la tabla Plantas), desde antes de empezar a escribir en ese campo. */
  const escribir = (id: string, columna: string, valor: string) => {
    const i = plantas.findIndex((p) => p.id === id);
    const clave = `${i}:${columna}`;
    const antes = ultimo?.clave === clave ? pasos.slice(0, -1) : pasos;
    const previo = antes[antes.length - 1];
    const p = previo?.proyecto ?? base;
    const o = p.modelo.plantas[i];
    if (!o) return;
    setAviso(null);
    setError(null);
    const texto = columna === "cota" ? valor.replace("−", "-").replace(/^\s*[+±]/, "") : valor;
    const fila = { ...DEF_TABLAS.plantas.fila(o as never, contexto(p.modelo)), [columna]: texto };
    const t = operacionFila(p.modelo, "plantas", o.id, fila);
    const a = escribirFila(p, "plantas", o.id, fila);
    if (!t.ok || !a.ok) {
      const x = !t.ok ? t.errores[0]?.mensaje : !a.ok ? a.errores[0]?.mensaje : null;
      setMal({ clave: `${id}:${columna}`, mensaje: x ? `${x[0]!.toUpperCase()}${x.slice(1)}` : "No vale." });
      return;
    }
    setMal(null);
    if (JSON.stringify(a.proyecto.modelo.plantas) === JSON.stringify(p.modelo.plantas)) return setPasos(antes);
    const id2 = a.proyecto.modelo.plantas[i]!.id;
    const ns = previo?.nuevas ?? new Set<string>();
    setPasos([...antes, { clave, etiqueta: `Cambiar ${o.id}`, op: t.operacion, nuevas: ns.has(o.id) && id2 !== o.id ? new Set([...ns].map((x) => (x === o.id ? id2 : x))) : ns, proyecto: a.proyecto }]);
  };
  const enAlzado = (id: string, campo: "altura" | "cota", texto: string) => {
    // Escribir en el alzado con unas plantas nuevas a medias: primero, ellas
    if (!insercion) {
      setElegida(plantas.findIndex((p) => p.id === id));
      return escribir(id, campo, texto);
    }
  };

  const usos = actual ? usosDe(m, actual.id) : [];
  const quitar = () => {
    if (!actual) return;
    limpiar();
    if (usos.length) {
      if (pasos.length) return setError(`Hay piezas en ${actual.id}: aplique o deshaga antes los demás cambios y elija después qué hacer con ellas.`);
      return setBorrar(actual.id);
    }
    const op: Operacion = { op: "borrar", ids: [actual.id] };
    const a = aplicar(borrador, op);
    if (!a.ok) return setError(a.errores.map((e) => e.mensaje).join(" "));
    setPasos([...pasos, { etiqueta: `Borrar ${actual.id}`, op, nuevas: new Set([...nuevas].filter((x) => x !== actual.id)), proyecto: a.proyecto }]);
    setElegida(Math.max(0, Math.min(elegida, a.proyecto.modelo.plantas.length - 1)));
  };

  /** Lleva unas operaciones al modelo (o al campo que abrió el gestor, con `id`); devuelve si se hizo. */
  const alModelo = (id: string, ops: readonly Operacion[], etiqueta: string): boolean => {
    if (pedido.alElegir) {
      const e = pedido.alElegir(id, ops);
      if (e) return setError(e), false;
      cerrarGestor();
      return true;
    }
    const x = ed.editar(comoUna(ops.flatMap((o) => (o.op === "lote" ? o.operaciones : [o]))), etiqueta);
    if (!x.ok) return setError(x.errores.map((e) => e.mensaje).join(" ")), false;
    return true;
  };

  const crearEdificio = () => {
    if (!r?.ok) return;
    const sobre = r.plantas.length - 1;
    if (!alModelo(r.ids[0] ?? "", [r.operacion], `Crear ${plural(sobre, "planta")} sobre la cimentación`)) return;
    limpiar();
    setInicio(false);
    setAviso(`${plural(sobre, "planta creada", "plantas creadas")} sobre la cimentación.`);
    // Se empieza a dibujar por la primera sobre la cimentación, no por la de arriba
    const primera = Math.max(0, sobre - 1);
    setElegida(primera);
    if (r.plantas[primera]) setPlanta(r.plantas[primera]!.id);
  };

  const aplicarTodo = () => {
    const ps = conInsercion();
    if (!ps?.length || mal) return;
    const id = insercion && r?.ok ? r.ids[0]! : actual!.id;
    const fin = ps[ps.length - 1]!.proyecto.modelo.plantas;
    if (!alModelo(id, ps.map((p) => p.op), ps.length === 1 ? ps[0]!.etiqueta : "Cambiar las plantas")) return;
    limpiar();
    setAviso(insercion && r?.ok && !pasos.length ? `${lista(r.ids)} ${r.ids.length > 1 ? "añadidas" : "añadida"} ${insercion.donde} de ${insercion.de}.` : "Cambios aplicados.");
    if (insercion && r?.ok) {
      const ix = r.ids.map((x) => fin.findIndex((p) => p.id === x));
      setElegida(insercion.donde === "encima" ? Math.min(...ix) : Math.max(...ix));
    }
    setInsercion(null);
    setPasos([]);
  };

  const hayCambios = pasos.length > 0 || !!insercion || !!mal;
  const listo = !mal && (!insercion || !!r?.ok);
  const botonAplicar = pedido.alElegir ? (insercion ? "Añadir y usar" : `Aplicar y usar ${actual?.id ?? ""}`) : insercion && !pasos.length && r?.ok ? `Añadir ${r.ids.length === 1 ? "1 planta" : `${r.ids.length} plantas`}` : "Aplicar los cambios";

  return (
    <>
      <Dialogo
        titulo="Plantas"
        clase="gestor gestor-plantas"
        onCerrar={cerrarGestor}
        pendiente={pasos.length || mal ? "Hay cambios en las plantas sin aplicar." : null}
        // UI-39: el primer paso de una obra nueva no se cierra con un clic en el fondo; UI-30: ni lo escrito
        fondoCierra={!inicio && !hayCambios}
        alConfirmar={() => (inicio ? crearEdificio() : hayCambios && listo && aplicarTodo())}
        pie={
          <>
            <button type="button" className="btn btn-q mr-auto" disabled={hayCambios} onClick={() => (cerrarGestor(), pedirTabla("plantas"))} title="Abrir la tabla: para cambiar muchas a la vez o pegar de Excel">
              <Table2 size={14} />
              Abrir la tabla
            </button>
            {pasos.length > 0 && (
              <button
                type="button"
                className="btn"
                title={`Deshacer: ${ultimo!.etiqueta}`}
                onClick={() => {
                  limpiar();
                  setInsercion(null);
                  setPasos(pasos.slice(0, -1));
                }}
              >
                <Undo2 size={14} />
                Deshacer
              </button>
            )}
            {inicio ? (
              <button type="button" className="btn btn-p" disabled={!r?.ok} onClick={crearEdificio}>
                Crear las plantas
              </button>
            ) : hayCambios ? (
              <button type="button" className="btn btn-p" disabled={!listo} onClick={aplicarTodo}>
                {botonAplicar}
              </button>
            ) : pedido.alElegir && actual ? (
              <button type="button" className="btn btn-p" onClick={() => alModelo(actual.id, [], "")}>
                Usar {actual.id}
              </button>
            ) : (
              <button type="button" className="btn btn-p" onClick={cerrarGestor}>
                Hecho
              </button>
            )}
          </>
        }
      >
        <AlzadoPlantas
          modelo={vista}
          nuevas={vistaNuevas}
          elegida={inicio || insercion ? null : (actual?.id ?? null)}
          mal={mal?.clave ?? null}
          {...(!inicio && {
            onElegir: elegir,
            onHueco: (h: Hueco) => {
              limpiar();
              setInsercion(insercion ? { ...insercion, ...h, ...(h.donde !== insercion.donde ? { tipo: enHueco(h).tipo, prefijo: enHueco(h).prefijo } : {}) } : enHueco(h));
            },
          })}
          // Con unas nuevas a medias, sus medidas van en su ficha
          {...(!inicio && !insercion && { onEscribir: enAlzado })}
        />
        <div className="v5-ges pla-ficha">
          {pedido.para && <p className="ges-para">Para {pedido.para}</p>}
          {aviso && (
            <p className="msj ok ges-aviso" role="status">
              {aviso}
            </p>
          )}
          {inicio && (
            <FichaEdificio
              x={edificio}
              r={r!}
              onCambio={(c) => setEdificio({ ...edificio, ...c })}
              onUna={() => {
                setInicio(false);
                setElegida(0);
              }}
            />
          )}
          {!inicio && insercion && <FichaNuevas x={insercion} r={r!} plantas={plantas} onCambio={(c) => setInsercion({ ...insercion, ...c })} onQuitar={() => (limpiar(), setInsercion(null))} />}
          {!inicio && !insercion && actual && (
            <FichaPlanta key={elegida} m={m} p={actual} nueva={nuevas.has(actual.id)} usos={usos} mal={mal} escribir={(c, v) => escribir(actual.id, c, v)} onBorrar={plantas.length > 1 ? quitar : undefined} />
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
            setElegida(0);
          }}
        />
      )}
    </>
  );
}

// ─── La planta elegida ──────────────────────────────────────────────────────────────────────────

/** Un campo de la planta: el de la tabla, escribiendo en el borrador a cada tecla. */
function CampoPlanta({ nombre, unidad, ayuda, valor, mal, mono, onCambio }: { nombre: string; unidad?: string; ayuda: ReactNode; valor: string; mal: string | null; mono?: boolean; onCambio: (t: string) => void }) {
  const x = useEscrito(valor, !!mal, onCambio);
  return (
    <Campo nombre={nombre} ancho="medio" ayuda={ayuda} error={mal} {...(unidad ? { unidad } : {})}>
      <span className="v5-entrada" data-error={!!mal || undefined}>
        <input aria-label={unidad ? `${nombre}, ${unidad}` : nombre} aria-invalid={!!mal || undefined} data-mono={mono || undefined} {...(unidad ? { inputMode: "decimal" as const } : {})} {...x} />
        {unidad && <span className="v5-entrada-unidad">{unidad}</span>}
      </span>
    </Campo>
  );
}

function Tipos({ valor, etiqueta, onElegir }: { valor: TipoPlanta | ""; etiqueta: string; onElegir: (t: TipoPlanta | "") => void }) {
  return (
    <Grupo rol="radiogroup" etiqueta={etiqueta} className="pla-tipos">
      {TIPOS.map((t) => (
        <button key={t.tipo} type="button" role="radio" aria-checked={valor === t.tipo} onClick={() => onElegir(t.tipo)}>
          <MiniPlanta tipo={t.tipo} />
          <span>
            <b>{t.nombre}</b>
            <small>{t.que}</small>
          </span>
        </button>
      ))}
    </Grupo>
  );
}

function FichaPlanta({
  m,
  p,
  nueva,
  usos,
  mal,
  escribir,
  onBorrar,
}: {
  m: ModeloFisico;
  p: Planta;
  nueva: boolean;
  usos: ReturnType<typeof usosDe>;
  mal: { clave: string; mensaje: string } | null;
  escribir: (columna: string, valor: string) => void;
  onBorrar: (() => void) | undefined;
}) {
  const i = m.plantas.indexOf(p);
  const debajo = m.plantas[i + 1];
  const f = DEF_TABLAS.plantas.fila(p as never, contexto(m));
  const cotas = cotasPlantas(m.plantas);
  const esCero = p.id === cotaCero(m.plantas);
  const err = (c: string) => (mal?.clave === `${p.id}:${c}` ? mal.mensaje : null);
  const tipo = p.tipo === "planta" ? "" : (p.tipo ?? "");
  const d = p.diafragma ?? "";
  return (
    <>
      <CabeceraFicha
        simbolo={<MiniPlanta tipo={tipo} />}
        tipo={nueva ? `${nombreTipo(p.tipo)} nueva` : debajo ? nombreTipo(p.tipo) : "La más baja"}
        id={p.id}
        linea={`${esCero ? "Es la ±0,00" : `A ${cota(cotas[i] ?? null)}`}${debajo ? ` · ${fmt(debajo.altura, 2)} m sobre ${debajo.id}` : " · aquí arrancan los pilares"}`}
      >
        {onBorrar && (
          <button type="button" className="btn" onClick={onBorrar}>
            <Trash2 size={14} />
            Borrar {p.id}
          </button>
        )}
      </CabeceraFicha>
      <div className="v5-campos">
        <CampoPlanta nombre="Referencia" ayuda="Corta: la usan las piezas y los rótulos" valor={f.id ?? ""} mal={err("id")} mono onCambio={(t) => escribir("id", t)} />
        <CampoPlanta nombre="Nombre" ayuda="Opcional: «Planta baja», «Cubierta»…" valor={f.nombre ?? ""} mal={err("nombre")} onCambio={(t) => escribir("nombre", t)} />
        {debajo && <CampoPlanta nombre="Altura" unidad="m" mono ayuda={i > 0 ? `De ${debajo.id} a ${p.id}. Las de encima suben o bajan con ella` : `De la cara de arriba de ${debajo.id} a la de ${p.id}`} valor={f.altura ?? ""} mal={err("altura")} onCambio={(t) => escribir("altura", t)} />}
        <CampoPlanta nombre="Cota" unidad="m" mono ayuda={esCero ? "Las demás cotas se miden desde ésta" : "La cara de arriba del forjado. Mueve sólo éste"} valor={f.cota ?? ""} mal={err("cota")} onCambio={(t) => escribir("cota", t)} />
      </div>
      {!esCero && (
        <button type="button" className="enlace pla-cero" onClick={() => escribir("cota", "0")}>
          Hacer de {p.id} la ±0,00
        </button>
      )}
      <Campo nombre="Tipo de planta">
        <Tipos valor={tipo} etiqueta="Tipo de planta" onElegir={(t) => escribir("tipo", t)} />
      </Campo>
      <Campo
        nombre="Cómo trabaja el forjado en su plano"
        ayuda={
          d === "ninguno"
            ? "Lo atan sólo la losa o las vigas. Para plantas sin forjado continuo, con huecos grandes o muy alargadas."
            : d === "rigido" || debajo
              ? `${d ? "Rígido" : "Aquí, rígido"}: no se deforma en su plano y reparte el viento y el sismo entre los pilares. Lo normal en un forjado de hormigón.`
              : "Aquí, ninguno: es la más baja, donde arrancan los pilares."
        }
      >
        <Grupo rol="radiogroup" etiqueta="Diafragma" className="seg pla-seg">
          {DIAFRAGMAS.map(([v, t]) => (
            <button key={v} type="button" role="radio" aria-checked={d === v} data-on={d === v} onClick={() => escribir("diafragma", v)}>
              {t}
            </button>
          ))}
        </Grupo>
      </Campo>
      <p className="pla-usos">
        <b>En {p.id}</b> {usos.length ? textoUsos(usos) : "no hay nada todavía"}
      </p>
    </>
  );
}

/** La ±0,00: la planta más baja que no es sótano. */
function cotaCero(plantas: readonly Planta[]): string | undefined {
  let o = plantas.length - 1;
  while (o > 0 && plantas[o]!.tipo === "sotano") o--;
  return plantas[o]?.id;
}

// ─── Las plantas nuevas ─────────────────────────────────────────────────────────────────────────

function Altura({ valor, etiqueta, mal, onCambio }: { valor: string; etiqueta: string; mal: boolean; onCambio: (v: string) => void }) {
  return (
    <ElegirRapido opciones={ALTURAS} valor={Number.isFinite(leer(valor)) ? leer(valor).toFixed(2) : valor} onElegir={onCambio} etiqueta="Alturas de un clic">
      <Entrada valor={valor} etiqueta={etiqueta} unidad="m" error={mal} onCambio={onCambio} />
    </ElegirRapido>
  );
}

function FichaNuevas({ x, r, plantas, onCambio, onQuitar }: { x: Insercion; r: InsercionPlantas; plantas: readonly Planta[]; onCambio: (c: Partial<Insercion>) => void; onQuitar: () => void }) {
  const i = plantas.findIndex((p) => p.id === x.de);
  const otra = x.donde === "encima" ? plantas[i - 1] : plantas[i + 1];
  const cotas = cotasPlantas(plantas);
  return (
    <>
      <CabeceraFicha
        simbolo={<Layers size={20} />}
        tipo={r.ok && r.ids.length > 1 ? "Plantas nuevas" : "Planta nueva"}
        id={r.ok ? (r.ids.length > 3 ? `${r.ids[0]} … ${r.ids[r.ids.length - 1]}` : lista(r.ids)) : "—"}
        linea={otra ? `Entre ${x.donde === "encima" ? x.de : otra.id} y ${x.donde === "encima" ? otra.id : x.de}` : `${x.donde === "encima" ? "Encima" : "Debajo"} de ${x.de}`}
      >
        <button type="button" className="btn" onClick={onQuitar}>
          No añadir
        </button>
      </CabeceraFicha>
      <div className="v5-campos">
        <Campo nombre="Cuántas" ayuda={`Iguales, de 1 a ${MAX_PLANTAS_NUEVAS}`}>
          <ElegirRapido opciones={["1", "2", "3", "4", "5"]} valor={x.n} onElegir={(n) => onCambio({ n })} etiqueta="Cuántas, de un clic">
            <Entrada valor={x.n} etiqueta="Número de plantas nuevas" error={!r.ok && !(leer(x.n) >= 1)} onCambio={(n) => onCambio({ n })} />
          </ElegirRapido>
        </Campo>
        <Campo nombre="Altura de cada una" ayuda="De la cara de arriba de un forjado a la del siguiente">
          <Altura valor={x.altura} etiqueta="Altura de las plantas nuevas, m" mal={!r.ok && !(leer(x.altura) > 0)} onCambio={(altura) => onCambio({ altura })} />
        </Campo>
        <Campo nombre="Dónde" ancho="medio" ayuda="O con un «+» en el alzado">
          <span className="pla-donde">
            <Grupo rol="radiogroup" etiqueta="Encima o debajo" className="seg">
              {(["encima", "debajo"] as const).map((d) => (
                <button key={d} type="button" role="radio" aria-checked={x.donde === d} data-on={x.donde === d} onClick={() => onCambio({ donde: d })}>
                  {d === "encima" ? "Encima" : "Debajo"}
                </button>
              ))}
            </Grupo>
            <select className="sel" value={x.de} aria-label="Planta de referencia" onChange={(e) => onCambio({ de: e.target.value })}>
              {plantas.map((p, k) => (
                <option key={p.id} value={p.id}>
                  {`${p.id} · ${cota(cotas[k] ?? null)}`}
                </option>
              ))}
            </select>
          </span>
        </Campo>
        <Campo nombre="Empiezan por" ancho="medio" ayuda="Y detrás, el primer número libre">
          <Entrada valor={x.prefijo} etiqueta="Prefijo de los ids" error={!x.prefijo.trim()} onCambio={(prefijo) => onCambio({ prefijo })} />
        </Campo>
      </div>
      <Campo nombre="Tipo de planta">
        <Tipos valor={x.tipo} etiqueta="Tipo de las plantas nuevas" onElegir={(tipo) => onCambio({ tipo })} />
      </Campo>
      <Resumen r={r} antes={plantas} />
    </>
  );
}

/** Lo que va a pasar: las plantas que se crean con su cota y las que ya había y cambian de cota. O por qué no se puede. */
function Resumen({ r, antes }: { r: InsercionPlantas; antes: readonly Planta[] }) {
  if (!r.ok) return <p className="msj fail">{r.mensaje}</p>;
  const cs = cotasPlantas(r.plantas);
  const cs0 = cotasPlantas(antes);
  const cotaDe = (id: string) => cota(cs[r.plantas.findIndex((p) => p.id === id)] ?? null);
  const mueven = antes.flatMap((p, i) => {
    const [a, b] = [cs0[i], cs[r.plantas.findIndex((x) => x.id === p.id)]];
    return a == null || b == null || Math.abs(b - a) < 1e-9 ? [] : [{ id: p.id, d: b - a }];
  });
  const igual = mueven.every((x) => Math.abs(x.d - mueven[0]!.d) < 1e-9);
  const verbo = (d: number) => (d > 0 ? (mueven.length === 1 ? "Sube" : "Suben") : mueven.length === 1 ? "Baja" : "Bajan");
  const ids = [...r.ids].reverse();
  return (
    <p className="pla-resumen" aria-label="Plantas que se crean">
      {ids.length === 1 ? `Se crea ${ids[0]} a ${cotaDe(ids[0]!)}.` : ids.length > 6 ? `Se crean ${ids.length} plantas, de ${cotaDe(r.ids[0]!)} a ${cotaDe(ids[0]!)}.` : `Se crean ${lista(ids.map((id) => `${id} a ${cotaDe(id)}`))}.`}
      {mueven.length > 0 && (igual ? ` ${verbo(mueven[0]!.d)} ${fmt(Math.abs(mueven[0]!.d), 2)} m: ${lista(mueven.map((x) => x.id))}.` : ` Cambian de cota ${lista(mueven.map((x) => x.id))}.`)}
    </p>
  );
}

// ─── Una obra que empieza ───────────────────────────────────────────────────────────────────────

interface Edificio {
  n: string;
  alturaBaja: string;
  altura: string;
  cero: "cimentacion" | "primera";
}

function FichaEdificio({ x, r, onCambio, onUna }: { x: Edificio; r: InsercionPlantas; onCambio: (c: Partial<Edificio>) => void; onUna: () => void }) {
  const h = leer(x.alturaBaja);
  return (
    <>
      <header className="pla-cab">
        <h3>¿Cuántas plantas tiene el edificio?</h3>
        <p>Todo se dibuja en una planta. Después podrá añadir, quitar o cambiar cada una.</p>
      </header>
      <div className="v5-campos">
        <Campo nombre="Plantas sobre la cimentación" ayuda="Contando la cubierta">
          <ElegirRapido opciones={["1", "2", "3", "4", "5"]} valor={x.n} onElegir={(n) => onCambio({ n })} etiqueta="Plantas, de un clic">
            <Entrada valor={x.n} etiqueta="Número de plantas sobre la cimentación" error={!r.ok && !(leer(x.n) >= 1)} onCambio={(n) => onCambio({ n })} />
          </ElegirRapido>
        </Campo>
        <Campo nombre="Altura de la primera" ayuda="De la cimentación al primer forjado">
          <Altura valor={x.alturaBaja} etiqueta="Altura de la primera planta, m" mal={!r.ok && !(h > 0)} onCambio={(alturaBaja) => onCambio({ alturaBaja })} />
        </Campo>
        {!(leer(x.n) <= 1) && (
          <Campo nombre="Altura de las demás" ayuda="De la cara de arriba de un forjado a la del siguiente, todas iguales">
            <Altura valor={x.altura} etiqueta="Altura de las demás plantas, m" mal={!r.ok && !(leer(x.altura) > 0)} onCambio={(altura) => onCambio({ altura })} />
          </Campo>
        )}
      </div>
      <Campo nombre="Dónde está la cota ±0,00">
        <Grupo rol="radiogroup" etiqueta="Dónde va la cota ±0,00" className="pla-tipos">
          <button type="button" role="radio" aria-checked={x.cero === "cimentacion"} onClick={() => onCambio({ cero: "cimentacion" })}>
            <MiniPlanta tipo="" />
            <span>
              <b>En la cimentación</b>
              <small>Todas las cotas, positivas</small>
            </span>
          </button>
          <button type="button" role="radio" aria-checked={x.cero === "primera"} onClick={() => onCambio({ cero: "primera" })}>
            <MiniPlanta tipo="sotano" />
            <span>
              <b>En la primera planta</b>
              <small>{h > 0 ? `La cimentación queda a ${cota(-h)}` : "La cimentación queda por debajo"}</small>
            </span>
          </button>
        </Grupo>
      </Campo>
      {!r.ok && <p className="msj fail">{r.mensaje}</p>}
      <button type="button" className="enlace pla-cero" onClick={onUna}>
        Prefiero añadirlas de una en una
      </button>
    </>
  );
}
