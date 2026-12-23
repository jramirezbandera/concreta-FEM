/**
 * El índice de un diálogo largo (interfaz v5, §3.6): a la izquierda, cada parte con lo que tiene puesto
 * y si le falta algo; a la derecha, la parte. Lo usan «Datos de la obra» (todas las partes seguidas: el
 * índice lleva a la suya) y la ficha de viento, nieve y sismo (una parte cada vez, como pestañas).
 */
import { Check, CircleAlert } from "lucide-react";
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { Grupo } from "../componentes/Grupo.tsx";

export interface ParteIndice {
  id: string;
  titulo: string;
  icono: ComponentType<{ size?: number }>;
  /** Lo que hay puesto, en pocas palabras. */
  estado: string;
  /** «ok», puesto; «falta», sin algo que hace falta; «no», no se usa. */
  tono: "ok" | "falta" | "no";
}

function Filas({ partes, activa, onElegir, pestanas }: { partes: readonly ParteIndice[]; activa: string; onElegir: (id: string) => void; pestanas?: boolean }) {
  return partes.map((p) => (
    <button
      key={p.id}
      type="button"
      className="v5-indice-fila"
      data-tono={p.tono}
      aria-label={p.titulo}
      title={`${p.titulo}: ${p.estado}`}
      onClick={() => onElegir(p.id)}
      {...(pestanas ? { role: "tab", "aria-selected": activa === p.id } : { "aria-current": activa === p.id || undefined })}
      data-on={activa === p.id}
    >
      <span className="v5-indice-icono" aria-hidden="true">
        <p.icono size={16} />
      </span>
      <span className="v5-indice-texto">
        <b>{p.titulo}</b>
        <small>{p.estado}</small>
      </span>
      {p.tono === "ok" && <Check size={14} className="v5-indice-ok" aria-hidden="true" />}
      {p.tono === "falta" && <CircleAlert size={14} className="v5-indice-falta" aria-hidden="true" />}
    </button>
  ));
}

/** Todas las partes seguidas: el índice sigue al desplazamiento, y un clic lleva a la suya. */
export function PaginaConIndice({ etiqueta, partes, inicial, children }: { /** La parte en la que se abre (por defecto, la primera). */ inicial?: string | undefined; etiqueta: string; partes: readonly ParteIndice[]; children: ReactNode }) {
  const [activa, setActiva] = useState(partes[0]!.id);
  const pagina = useRef<HTMLDivElement | null>(null);
  // Tras un clic manda lo elegido: la última parte puede no llegar arriba del todo
  const pulsada = useRef(0);
  const ir = (id: string) => {
    const s = pagina.current?.querySelector<HTMLElement>(`[data-parte="${id}"]`);
    if (!s || !pagina.current) return;
    pulsada.current = performance.now();
    setActiva(id);
    pagina.current.scrollTop = s.offsetTop - pagina.current.offsetTop;
  };
  useEffect(() => {
    const p = pagina.current;
    if (!p) return;
    const seguir = () => {
      if (performance.now() - pulsada.current < 200) return;
      const fin = p.scrollTop + p.clientHeight >= p.scrollHeight - 2;
      const ss = [...p.querySelectorAll<HTMLElement>("[data-parte]")];
      const s = fin && p.scrollTop > 0 ? ss.at(-1) : ss.filter((x) => x.offsetTop - p.offsetTop <= p.scrollTop + 48).at(-1);
      if (s) setActiva(s.dataset.parte!);
    };
    if (inicial) ir(inicial);
    p.addEventListener("scroll", seguir, { passive: true });
    return () => p.removeEventListener("scroll", seguir);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sólo al abrir
  }, []);
  return (
    <div className="v5-indice">
      <nav className="v5-indice-nav" aria-label={etiqueta}>
        <Filas partes={partes} activa={activa} onElegir={ir} />
      </nav>
      <div className="v5-indice-pagina" ref={pagina}>
        {children}
      </div>
    </div>
  );
}

/** Una parte cada vez. */
export function PestanasConIndice({ etiqueta, partes, activa, onElegir, children }: { etiqueta: string; partes: readonly ParteIndice[]; activa: string; onElegir: (id: string) => void; children: ReactNode }) {
  return (
    <div className="v5-indice">
      <Grupo rol="tablist" etiqueta={etiqueta} className="v5-indice-nav">
        <Filas partes={partes} activa={activa} onElegir={onElegir} pestanas />
      </Grupo>
      <div className="v5-indice-pagina" role="tabpanel" aria-label={partes.find((p) => p.id === activa)?.titulo}>
        {children}
      </div>
    </div>
  );
}

/** Una parte: su título y, en una línea, para qué es. */
export function Parte({ id, titulo, texto, children }: { id: string; titulo: string; texto?: ReactNode; children: ReactNode }) {
  return (
    <section className="v5-parte" data-parte={id} aria-label={titulo}>
      <header>
        <h3>{titulo}</h3>
        {texto && <p>{texto}</p>}
      </header>
      {children}
    </section>
  );
}
