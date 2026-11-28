/**
 * Una tabla larga y estrecha en varias columnas, como un listado: si el sitio da para más de una al
 * ancho natural de la tabla, sus filas se reparten de arriba abajo y de izquierda a derecha en
 * columnas iguales, cada una con su cabecera, que llenan el ancho. En el panel inferior a 1920 px la
 * tabla de las franjas de una planta ocupaba 640 px de 1 890 y dejaba vacío el resto; las tablas no
 * se estiran a todo el ancho (D-15: los valores de una fila quedaban a 380 px), se reparten.
 *
 * Se envuelve el `<table>` tal cual: se parte su `<tbody>` por sus hijos de primer nivel (un
 * `Fragment` con las filas de un pilar va entero a una columna). Con poco sitio, o pocas filas, la
 * tabla de siempre.
 *
 * Con `virtual` (el cuadro de pilares: 640 filas en el edificio de 7 plantas), sólo se pintan los
 * grupos de filas que caben en lo que se ve del panel que la desplaza, más unos de margen, y el resto
 * es una fila vacía de su altura encima y otra debajo: maquetar la tabla entera costaba 35–40 ms, dos
 * veces al entrar (una tarea larga en los bancos i1 y v1). Los grupos tienen que ser de la misma
 * altura (lo son los de un pilar) y de un número par de filas, para que el cebreado no salte. Sin
 * layout (las pruebas en jsdom), la tabla entera.
 */
import { Children, cloneElement, isValidElement, useEffect, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from "react";

/** Separación entre columnas, px (la del CSS de `.tb-columnas`). */
const HUECO = 28;

/** Con `virtual`: los grupos que se pintan antes de medir, y los de margen a cada lado de lo que se ve. */
const INICIALES = 12;
const MARGEN = 4;

/** La celda de una fila vacía que ocupa el sitio de los grupos sin pintar. */
const espaciador = (alto: number, columnas: number, clave: string) => (
  <tr key={clave} aria-hidden="true" data-espaciador="" style={{ height: alto }}>
    <td colSpan={columnas} style={{ padding: 0, border: 0, height: alto }} />
  </tr>
);

/** El primer antecesor que se desplaza en vertical. */
function desplazable(el: HTMLElement): HTMLElement | null {
  for (let x = el.parentElement; x; x = x.parentElement) {
    const o = getComputedStyle(x).overflowY;
    if (o === "auto" || o === "scroll") return x;
  }
  return null;
}

type PropsTabla = { children?: ReactNode; "aria-label"?: string; className?: string };

export function TablaEnColumnas({ children, filasMinimas = 6, maxColumnas = 4, virtual = false }: { children: ReactElement<PropsTabla>; filasMinimas?: number; maxColumnas?: number; /** Pintar sólo los grupos que se ven (véase la cabecera). */ virtual?: boolean }) {
  const caja = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(1);
  // Con `virtual`: la altura de un grupo (0, sin medir) y los grupos que se pintan de cada columna
  const [ventana, setVentana] = useState<{ alto: number; i0: number; i1: number }>({ alto: 0, i0: 0, i1: INICIALES });

  const partes = Children.toArray(children.props.children);
  const tbody = partes.find((p): p is ReactElement<{ children?: ReactNode }> => isValidElement(p) && p.type === "tbody");
  const filas = tbody ? Children.toArray(tbody.props.children) : [];
  const limite = Math.max(1, Math.min(maxColumnas, Math.floor(filas.length / filasMinimas)));

  useLayoutEffect(() => {
    const el = caja.current;
    if (!el) return;
    // Medir el ancho natural obliga a maquetar la tabla entera dentro de este script (en el cuadro de
    // pilares del edificio de 7 plantas, tareas de 100–170 ms): se mide una vez por contenido, y el
    // observador sólo vuelve a repartir cuando cambia el ancho, no el alto (que cambia al partirla)
    let natural = 0;
    let anchoVisto = -1;
    const calcular = () => {
      const W = el.clientWidth;
      if (W === anchoVisto) return;
      const tablas = [...el.querySelectorAll<HTMLTableElement>(":scope > table")];
      if (!W || !tablas.length) return;
      anchoVisto = W;
      if (!natural) natural = medirNatural(tablas);
      const cabe = Math.floor((W + HUECO) / (Math.max(natural, 320) + HUECO));
      setK(Math.max(1, Math.min(limite, cabe)));
    };
    calcular();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(calcular);
    ro.observe(el);
    return () => ro.disconnect();
  }, [limite, filas.length]);

  const n = Math.min(k, limite);
  const porColumna = Math.ceil(filas.length / Math.max(1, n));
  const enVentana = virtual && !!tbody && porColumna > INICIALES + 2 * MARGEN;

  // Con `virtual`: la altura de un grupo, medida en lo pintado, y los que caen en lo que se ve del
  // panel que la desplaza (al desplazar o cambiar de tamaño; con el layout ya hecho)
  useEffect(() => {
    const el = caja.current;
    if (!enVentana || !el) return;
    const panel = desplazable(el);
    let alto = 0;
    const calcular = () => {
      const tb = el.querySelector<HTMLTableSectionElement>(":scope > table > tbody");
      if (!tb) return;
      const datos = [...tb.rows].filter((r) => !r.hasAttribute("data-espaciador"));
      if (!alto && datos.length) {
        const pintados = Math.max(1, Math.min(ventana.i1, porColumna) - ventana.i0);
        alto = (datos[datos.length - 1]!.getBoundingClientRect().bottom - datos[0]!.getBoundingClientRect().top) / pintados;
      }
      // Sin layout (jsdom), la tabla entera
      if (!(alto > 0)) return setVentana((v) => (v.i1 >= porColumna && v.i0 === 0 ? v : { alto: 0, i0: 0, i1: porColumna }));
      const r = panel?.getBoundingClientRect() ?? { top: 0, bottom: innerHeight };
      const arriba = tb.getBoundingClientRect().top;
      const i0 = Math.max(0, Math.floor((r.top - arriba) / alto) - MARGEN);
      const i1 = Math.min(porColumna, Math.ceil((r.bottom - arriba) / alto) + MARGEN);
      setVentana((v) => (v.alto === alto && v.i0 === i0 && v.i1 === i1 ? v : { alto, i0, i1: Math.max(i1, i0 + 1) }));
    };
    calcular();
    const desplazar = () => requestAnimationFrame(calcular);
    panel?.addEventListener("scroll", desplazar, { passive: true });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(desplazar);
    if (panel) ro?.observe(panel);
    return () => {
      panel?.removeEventListener("scroll", desplazar);
      ro?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- la ventana se lee al medir la altura la primera vez
  }, [enVentana, porColumna, n]);

  /** Los grupos de una columna que se pintan, con las filas vacías del resto (dos encima, para no mover el cebreado). */
  const columnasCabecera = (() => {
    const thead = partes.find((p): p is ReactElement<{ children?: ReactNode }> => isValidElement(p) && p.type === "thead");
    const tr = thead ? Children.toArray(thead.props.children)[0] : undefined;
    return isValidElement<{ children?: ReactNode }>(tr) ? Math.max(1, Children.toArray(tr.props.children).length) : 1;
  })();
  const pintar = (trozo: ReactNode[]): ReactNode[] => {
    if (!enVentana) return trozo;
    const { alto, i0, i1 } = ventana;
    const a = Math.min(i0, trozo.length);
    const b = Math.min(Math.max(i1, a), trozo.length);
    return [espaciador(a * alto, columnasCabecera, "arriba"), espaciador(0, columnasCabecera, "arriba2"), ...trozo.slice(a, b), espaciador((trozo.length - b) * alto, columnasCabecera, "abajo")];
  };

  if (!tbody || n <= 1)
    return (
      <div ref={caja} className="tb-columnas" data-columnas={1}>
        {enVentana ? cloneElement(children, {}, ...partes.map((p) => (p === tbody ? cloneElement(tbody, { key: "tbody" }, pintar(filas)) : p))) : children}
      </div>
    );
  const etiqueta = children.props["aria-label"];
  return (
    <div ref={caja} className="tb-columnas" data-columnas={n}>
      {Array.from({ length: n }, (_, c) => {
        const trozo = filas.slice(c * porColumna, (c + 1) * porColumna);
        if (!trozo.length) return null;
        return cloneElement(
          children,
          { key: c, ...(etiqueta ? { "aria-label": c === 0 ? etiqueta : `${etiqueta} (sigue, ${c + 1} de ${n})` } : {}) },
          ...partes.map((p) => (p === tbody ? cloneElement(tbody, { key: "tbody" }, pintar(trozo)) : p)),
        );
      })}
    </div>
  );
}

/** El ancho natural (su contenido sin partir líneas): el mayor de las tablas que haya ahora. */
function medirNatural(tablas: readonly HTMLTableElement[]): number {
  let natural = 0;
  for (const t of tablas) {
    const [w, mw, fx] = [t.style.width, t.style.minWidth, t.style.flex];
    t.style.width = "max-content";
    t.style.minWidth = "0";
    t.style.flex = "none";
    natural = Math.max(natural, t.getBoundingClientRect().width);
    t.style.width = w;
    t.style.minWidth = mw;
    t.style.flex = fx;
  }
  return natural;
}
