/**
 * Las piezas de las fichas de la interfaz v5 (`docs/fem3d/interfaz-v5.md` §3): la cabecera de lo
 * elegido, el campo con su línea de ayuda a la vista, la elección rápida de lo típico, el bloque de
 * lo que calcula el programa, la lista agrupada de un gestor y el aviso de a cuántos objetos afecta
 * un cambio. Son sólo presentación: quien las usa lee y escribe los datos como antes.
 */
import { createContext, useContext, useState, type ReactNode } from "react";
import { Plus, Search } from "lucide-react";
import "./ficha.css";

/** La cabecera de una ficha: el símbolo o dibujo, el tipo, el id y la línea que lo define. */
export function CabeceraFicha({
  simbolo,
  tipo,
  id,
  linea,
  children,
}: {
  simbolo?: ReactNode;
  tipo: string;
  id: ReactNode;
  linea?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="v5-cab">
      {simbolo && (
        <div className="v5-cab-simbolo" aria-hidden="true">
          {simbolo}
        </div>
      )}
      <div className="v5-cab-texto">
        <span className="v5-cab-tipo">{tipo}</span>
        <span className="v5-cab-id">{id}</span>
        {linea && <span className="v5-cab-linea">{linea}</span>}
      </div>
      {children && <div className="v5-cab-acciones">{children}</div>}
    </header>
  );
}

/**
 * Un campo: su nombre (con el símbolo en mono), el control y, debajo, una línea corta que dice qué es.
 * El error, en su lugar. La unidad va dentro de la caja, junto al número (`Entrada` la toma de aquí).
 */
const Unidad = createContext<string | undefined>(undefined);

export function Campo({
  nombre,
  simbolo,
  unidad,
  ayuda,
  error,
  obligatorio,
  children,
  ancho,
}: {
  nombre: string;
  simbolo?: string;
  unidad?: string;
  ayuda?: ReactNode;
  error?: string | null;
  obligatorio?: boolean;
  children: ReactNode;
  ancho?: "medio";
}) {
  return (
    <div
      className="v5-campo"
      data-ancho={ancho}
      data-error={!!error || undefined}
    >
      <div className="v5-campo-nombre">
        <span>
          {nombre}
          {simbolo && <span className="v5-simbolo"> {simbolo}</span>}
          {obligatorio && (
            <span className="v5-oblig" aria-hidden="true">
              {" "}
              *
            </span>
          )}
        </span>
      </div>
      <Unidad.Provider value={unidad}>{children}</Unidad.Provider>
      {error ? (
        <p className="v5-error" role="alert">
          {error}
        </p>
      ) : ayuda ? (
        <p className="v5-ayuda">{ayuda}</p>
      ) : null}
    </div>
  );
}

/** Una caja de texto con la unidad dentro, a la derecha. */
export function Entrada({
  valor,
  onCambio,
  unidad,
  etiqueta,
  placeholder,
  error,
  mono = true,
}: {
  valor: string;
  onCambio: (v: string) => void;
  unidad?: string;
  etiqueta: string;
  placeholder?: string;
  error?: boolean;
  mono?: boolean;
}) {
  const delCampo = useContext(Unidad);
  const u = unidad ?? delCampo;
  return (
    <span className="v5-entrada" data-error={error || undefined}>
      <input
        value={valor}
        placeholder={placeholder}
        inputMode={mono ? "decimal" : undefined}
        aria-label={etiqueta}
        aria-invalid={error || undefined}
        data-mono={mono || undefined}
        onChange={(e) => onCambio(e.target.value)}
      />
      {u && <span className="v5-entrada-unidad">{u}</span>}
    </span>
  );
}

/** El campo (`children`), que lleva el valor, y a su lado los típicos de un clic. */
export function ElegirRapido({
  opciones,
  valor,
  onElegir,
  etiqueta,
  children,
}: {
  opciones: readonly string[];
  valor: string;
  onElegir: (v: string) => void;
  etiqueta: string;
  children?: ReactNode;
}) {
  const igual = (a: string, b: string) =>
    a.replace(",", ".").trim() === b.replace(",", ".").trim();
  return (
    <div className="v5-rapido" role="group" aria-label={etiqueta}>
      {children}
      {opciones.map((o) => (
        <button
          key={o}
          type="button"
          aria-pressed={igual(o, valor)}
          onClick={() => onElegir(o)}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

/** Una fila de lo que calcula el programa: el símbolo, qué es (o de dónde sale) y su valor. */
export interface FilaCalculada {
  simbolo: string;
  que: string;
  valor: string;
  /** Lo largo, en la pista. */
  pista?: string;
}

/** El bloque de lo que calcula el programa: un dibujo opcional, las filas y una nota. */
export function BloqueCalculado({
  titulo = "Lo que calcula el programa",
  dibujo,
  filas,
  nota,
  vacio,
}: {
  titulo?: string;
  dibujo?: ReactNode;
  filas: readonly FilaCalculada[];
  nota?: ReactNode;
  vacio?: string;
}) {
  return (
    <section className="v5-calc" aria-label={titulo}>
      <h4>{titulo}</h4>
      {dibujo}
      {filas.length ? (
        <dl>
          {filas.map((f) => (
            <div key={f.simbolo} title={f.pista}>
              <dt>{f.simbolo}</dt>
              <dd className="v5-calc-que">{f.que}</dd>
              <dd className="v5-calc-valor">{f.valor}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="v5-calc-vacio">
          {vacio ?? "Complete los datos para verlo."}
        </p>
      )}
      {nota && <p className="v5-calc-nota">{nota}</p>}
    </section>
  );
}

/** Un elemento de la lista de un gestor. */
export interface ElementoLista {
  id: string;
  texto: string;
  /** Cuántos objetos lo usan. */
  n: number;
  mini?: ReactNode;
}

/**
 * La lista de un gestor, por grupos, con «Nuevo…» arriba, un buscador si hay muchos y, debajo,
 * lo que se añade de un clic (`pie`, fuera del `nav` «Lista de …»).
 */
export function ListaGrupos({
  titulo,
  nueva,
  grupos,
  elegida,
  onElegir,
  pie,
}: {
  titulo: string;
  nueva: { texto: string; activa: boolean; onClick: () => void };
  grupos: readonly { titulo: string; elementos: readonly ElementoLista[] }[];
  elegida: string | null;
  onElegir: (id: string) => void;
  pie?: ReactNode;
}) {
  const [buscar, setBuscar] = useState("");
  const total = grupos.reduce((t, g) => t + g.elementos.length, 0);
  const q = buscar.trim().toLowerCase();
  const filtrar = (x: ElementoLista) =>
    !q || x.id.toLowerCase().includes(q) || x.texto.toLowerCase().includes(q);
  return (
    <div className="v5-lista">
      <nav className="v5-lista-nav" aria-label={`Lista de ${titulo}`}>
        <div className="v5-lista-arriba">
          <button
            type="button"
            className="v5-lista-nueva"
            aria-current={nueva.activa || undefined}
            onClick={nueva.onClick}
          >
            <Plus size={14} aria-hidden="true" />
            {nueva.texto}
          </button>
          {total > 6 && (
            <label className="v5-buscar">
              <Search size={13} aria-hidden="true" />
              <input
                value={buscar}
                placeholder="Buscar…"
                aria-label={`Buscar en ${titulo}`}
                onChange={(e) => setBuscar(e.target.value)}
              />
            </label>
          )}
        </div>
        <div className="v5-lista-cuerpo">
          {grupos.map((g) => {
            const xs = g.elementos.filter(filtrar);
            if (!xs.length) return null;
            return (
              <div key={g.titulo} className="v5-lista-grupo">
                <span className="v5-lista-titulo">{g.titulo}</span>
                {xs.map((x) => (
                  <button
                    key={x.id}
                    type="button"
                    aria-current={x.id === elegida || undefined}
                    onClick={() => onElegir(x.id)}
                  >
                    {x.mini && (
                      <span className="v5-lista-mini" aria-hidden="true">
                        {x.mini}
                      </span>
                    )}
                    <span className="v5-lista-texto">
                      <span className="v5-lista-id">{x.id}</span>
                      <span className="v5-lista-detalle">{x.texto}</span>
                    </span>
                    <span
                      className="v5-lista-n"
                      data-cero={x.n === 0 || undefined}
                      title={x.n ? `Lo usan ${x.n}` : "Sin usar"}
                    >
                      {x.n}
                    </span>
                  </button>
                ))}
              </div>
            );
          })}
          {total === 0 && <p className="v5-lista-vacia">Ninguno todavía.</p>}
        </div>
      </nav>
      {pie && <div className="v5-lista-pie">{pie}</div>}
    </div>
  );
}

/** El aviso de a cuántos objetos afecta un cambio, con qué hacer para cambiar sólo algunos. */
export function AvisoUsos({
  cuantos,
  consejo,
}: {
  cuantos: string;
  consejo?: string;
}) {
  return (
    <p className="v5-usos" role="note">
      <b>Cambia {cuantos}.</b>
      {consejo && <span> {consejo}</span>}
    </p>
  );
}
