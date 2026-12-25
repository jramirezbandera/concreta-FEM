/**
 * Espacio Documentos (fase PL, `docs/fem3d/planos.md` §3.4): los planos del proyecto, ya montados.
 *
 * - A la izquierda, las láminas; en medio, la elegida, que se acerca y se desplaza como un plano; a la
 *   derecha, por qué sale como borrador, la hoja y los datos del cajetín.
 * - El juego lo monta el worker, así que lo que se ve es lo que se descarga en DXF y en PDF.
 * - Una lámina con algo sin armar, sin comprobar o que no cumple lleva «BORRADOR». Hasta saberlo no se
 *   descarga nada: un plano sin ese sello diría que está bien.
 * - Un clic en una barra, un refuerzo o unos cercos los cambia ahí mismo, en la obra, y la lámina se
 *   rehace (§11, `EditorPlano`).
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FileDown, LayoutDashboard, Maximize, Move, Plus, ZoomIn, ZoomOut } from "lucide-react";
import { dentroDe, destinosVista, moverCota, moverRotulo, pasarVista, type BloqueLamina, type RotuloLamina } from "../../../src/planos/ajustes.ts";
import { anadirLinea, cambiarAlzado, enLamina, puntoTrazado, type PlantaTrazable } from "../../../src/planos/alzados.ts";
import { cambiarDetalle } from "../../../src/planos/detalles/catalogo.ts";
import { CAMPOS_CAJETIN, type PlanosProyecto } from "../../../src/planos/datos.ts";
import { ESCALAS, FORMATOS } from "../../../src/planos/formato.ts";
import { enCaja, zonaEn, type ZonaPlano } from "../../../src/planos/zonas.ts";
import type { LaminaListada, PedidoPlanos } from "../../../src/visor/planos.ts";
import { obraZapatasDeObra } from "../../../src/visor/comprobaciones.ts";
import { Disposicion, GrupoBarra, Herramienta } from "../armazon/Disposicion.tsx";
import { usePaneles } from "../armazon/paneles.ts";
import { Aviso, AvisoDesactualizado, Seccion } from "../componentes/comunes.tsx";
import { CabeceraFicha, Campo } from "../componentes/ficha.tsx";
import { Vacio } from "../componentes/Vacio.tsx";
import { useVisor } from "../contexto.ts";
import { EditorPlano, type SitioEditor } from "../editor/EditorPlano.tsx";
import { plural } from "../fmt.ts";
import { cargarCajetin, quitarCajetin, useCajetin } from "../sesion/cajetin.ts";
import { ListaAlzados } from "./ListaAlzados.tsx";
import { ListaDetalles } from "./ListaDetalles.tsx";
import { descargar } from "../sesion/origen.ts";
import { usePedido } from "../sesion/usePedido.ts";

/** Lo que se lee de cada campo del cajetín, y lo que se espera en él. */
const CAMPOS: Record<(typeof CAMPOS_CAJETIN)[number], { nombre: string; ayuda?: string }> = {
  promotor: { nombre: "Promotor" },
  situacion: { nombre: "Situación", ayuda: "La dirección de la obra." },
  tecnico: { nombre: "Técnico" },
  colegiado: { nombre: "Colegiado" },
  expediente: { nombre: "Expediente" },
  documento: { nombre: "Tipo de documento", ayuda: "«Proyecto de ejecución». Va en el atributo TIPO del cajetín propio." },
  fecha: { nombre: "Fecha", ayuda: "Como se quiera leer: «Diciembre 2026»." },
};

/** Un apartado de la lista de láminas: su nombre, y cada lámina con el suyo, sin lo que ya dice el apartado. */
export interface GrupoLaminas<T> {
  nombre: string;
  laminas: { l: T; texto: string }[];
}

const mayuscula = (t: string) => t.slice(0, 1).toUpperCase() + t.slice(1);

/** La lista por apartados: el replanteo, el forjado de cada planta y los pórticos. */
export function agruparLaminas<T extends Pick<LaminaListada, "tipo" | "titulo">>(laminas: readonly T[]): GrupoLaminas<T>[] {
  const r: GrupoLaminas<T>[] = [];
  const en = (nombre: string, l: T, texto: string) => {
    const g = r.find((x) => x.nombre === nombre);
    if (g) g.laminas.push({ l, texto });
    else r.push({ nombre, laminas: [{ l, texto }] });
  };
  for (const l of laminas) {
    if (l.tipo === "generales") en("Datos generales", l, l.titulo.replace(/^Datos generales \((\d+) de \d+\)$/, "Hoja $1").replace(/^Datos generales$/, "Materiales, cargas e índice"));
    else if (l.tipo === "replanteo") en("Replanteo", l, mayuscula(l.titulo.replace(/^Replanteo: /, "").replace(/^Replanteo de cimentación: /, "Cimentación: ").replace(/^Replanteo de /, "")));
    else if (l.tipo === "cubiertas") en("Cubierta", l, l.titulo.replace(/^Cubierta: /, ""));
    else if (l.tipo === "perfiles") en("Perfiles y escuadrías", l, l.titulo);
    else if (l.tipo === "cimentacion") en("Cimentación", l, mayuscula(l.titulo.replace(/^Cimentación: /, "")));
    else if (l.tipo === "muros") en("Muros", l, l.titulo.replace(/^Muros: /, ""));
    else if (l.tipo === "escaleras") en("Escaleras", l, l.titulo.replace(/^Escaleras: /, ""));
    else if (l.tipo === "alzados") en("Alzados", l, mayuscula(l.titulo.replace(/^Alzados: /, "")));
    else if (l.tipo === "detalles") en("Detalles constructivos", l, mayuscula(l.titulo.replace(/^Detalles constructivos: /, "")));
    else if (l.tipo === "pilares") en("Pilares", l, l.titulo);
    else if (l.tipo === "porticos") en("Pórticos", l, l.titulo.replace(/^Pórticos: /, ""));
    else {
      const m = /^(.*): ((?:refuerzos|cercos|punzonamiento|forjados de).*)$/.exec(l.titulo);
      en(m ? `Forjado de ${m[1]}` : "Forjados", l, m ? mayuscula(m[2]!.replace(/^refuerzos |^forjados de /, "")) : l.titulo);
    }
  }
  return r;
}

/** Lo elegido en una lámina, y dónde se abre su editor. */
interface Pinchado {
  zona: ZonaPlano;
  sitio: SitioEditor;
}

/** Hasta dónde se busca bajo el cursor, px, y cuánto se puede mover el ratón en un clic. */
const RADIO = 7;
const ARRASTRE = 4;

/** Un resalte sobre el dibujo: las líneas y los rótulos de un mismo origen. */
function Resalte({ zonas, clave, clase }: { zonas: readonly ZonaPlano[]; clave: string; clase: string }) {
  const d = (ls: readonly number[][], cerrada: boolean) => ls.map((l) => `M${l.map((v, i) => (i % 2 ? `${v}` : `${i ? "L" : ""}${v} `)).join("")}${cerrada ? "Z" : ""}`).join("");
  return (
    <>
      {zonas.filter((z) => z.clave === clave).map((z, i) => (
        <svg key={i} x={z.ventana[0]} y={z.ventana[1]} width={z.ventana[2] - z.ventana[0]} height={z.ventana[3] - z.ventana[1]} viewBox={`${z.ventana[0]} ${z.ventana[1]} ${z.ventana[2] - z.ventana[0]} ${z.ventana[3] - z.ventana[1]}`} className={clase}>
          <path className="linea" d={d(z.lineas, false)} />
          <path className="texto" d={d(z.cajas, true)} />
        </svg>
      ))}
    </>
  );
}

/**
 * La lámina, con la rueda para acercarla y arrastrando para moverla. Se encuadra sola al cambiar de
 * lámina. Lo que se puede cambiar se marca al pasar por encima, y un clic lo elige.
 */
function Hoja({ lamina, svg, mando, zonas, rotulos, elegido, onElegir, onMover, trazar, bloques }: { /** Se marca por dónde va un alzado: en qué plantas, y lo que se hace con sus dos puntos. */ trazar: { plantas: readonly PlantaTrazable[]; onFin: (linea: [[number, number], [number, number]] | null) => void } | null; lamina: LaminaListada; svg: string; mando: React.RefObject<{ encajar: () => void; acercar: (f: number) => void } | null>; zonas: readonly ZonaPlano[]; /** La clave de lo elegido. */ elegido: string | null; onElegir: (p: Pinchado | null) => void; /** Los que se pueden mover; null, si se está eligiendo. */ rotulos: readonly RotuloLamina[] | null; /** Cuánto, mm con la y hacia abajo; null, a su sitio. */ onMover: (r: RotuloLamina, d: [number, number] | null) => void; /** Las vistas y los cuadros, si se están moviendo; y el elegido. */ bloques: { todos: readonly BloqueLamina[]; elegido: string | null; elegir: (clave: string | null) => void } | null }) {
  const caja = useRef<HTMLDivElement>(null);
  const encima = useRef<SVGSVGElement>(null);
  const [sobre, setSobre] = useState<string | null>(null);
  /** Lo que se ha movido desde que se pulsó; null, sin pulsar. */
  const movido = useRef<number | null>(null);
  /** El rótulo que se arrastra, desde dónde y cuánto lleva (mm). */
  const [arrastrado, setArrastrado] = useState<{ r: RotuloLamina; x: number; y: number; d: [number, number] } | null>(null);
  /** El primer punto de la línea que se marca, y dónde está el puntero (del modelo). */
  const [traza, setTraza] = useState<{ desde: [number, number] | null; en: [number, number] | null }>({ desde: null, en: null });
  if (!trazar && (traza.desde || traza.en)) setTraza({ desde: null, en: null });
  const rotuloEn = (x: number, y: number): RotuloLamina | null => {
    // Un cuadro o una vista se cogen por cualquier punto; si uno está encima de otro, el más pequeño
    const b = bloques?.todos.filter((q) => x >= q.caja[0] && x <= q.caja[2] && y >= q.caja[1] && y <= q.caja[3]).sort((p, q) => area(p) - area(q))[0];
    return b ? deBloque(b) : (rotulos?.find((r) => r.cajas.some((c) => enCaja(c, x, y))) ?? null);
  };
  /** Lo que se puede mover, sin salirse de la hoja. */
  const cabe = (clave: string, d: [number, number]): [number, number] => {
    const b = bloques?.todos.find((q) => q.clave === clave);
    if (!b) return d;
    const [dx, dy] = dentroDe(b.limite, b.caja, d);
    return [dx, dy];
  };
  /** px por mm de papel, y el mm de papel que cae en la esquina de arriba a la izquierda. */
  const v = useRef({ e: 1, x: 0, y: 0, suya: false });
  const { ancho, alto } = lamina;

  const pintar = useCallback(() => {
    const c = caja.current;
    const s = c?.querySelector("svg");
    if (!c || !s) return;
    const { e, x, y } = v.current;
    for (const z of [s, encima.current]) z?.setAttribute("viewBox", `${x} ${y} ${c.clientWidth / e} ${c.clientHeight / e}`);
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
  /** Lo que hay bajo el puntero, y dónde está. */
  const bajo = (ev: { clientX: number; clientY: number; currentTarget: HTMLElement }) => {
    const r = ev.currentTarget.getBoundingClientRect();
    const [px, py] = [ev.clientX - r.left, ev.clientY - r.top];
    const a = v.current;
    const x = a.x + px / a.e;
    const y = a.y + py / a.e;
    return { px, py, x, y, r, punto: trazar ? puntoTrazado(trazar.plantas, x, y, RADIO / a.e, traza.desde ?? undefined) : null, zona: rotulos || bloques || trazar ? null : zonaEn(zonas, x, y, RADIO / a.e), rotulo: rotuloEn(x, y) };
  };
  return (
    <div
      ref={caja}
      className="hoja-plano"
      data-sobre={sobre !== null || undefined}
      data-trazar={trazar !== null || undefined}
      data-mover={rotulos !== null || bloques !== null || undefined}
      role="img"
      aria-label={`Lámina ${lamina.numero}, ${lamina.titulo}`}
      tabIndex={0}
      onKeyDown={(ev) => {
        if (ev.key === "+") acercar(1.25);
        else if (ev.key === "-") acercar(0.8);
        else if (ev.key === "0") encajar();
        else if (ev.key === "Escape") (setArrastrado(null), onElegir(null), bloques?.elegir(null), trazar?.onFin(null));
        else if (FLECHAS[ev.key] && bloques?.elegido) {
          const b = bloques.todos.find((q) => q.clave === bloques.elegido);
          const paso = ev.shiftKey ? 10 : 1;
          ev.preventDefault();
          if (b) onMover(deBloque(b), cabe(b.clave, [FLECHAS[ev.key]![0] * paso, FLECHAS[ev.key]![1] * paso]));
        }
      }}
      onDoubleClick={(ev) => {
        const { zona, rotulo } = bajo(ev);
        if (trazar) return;
        if (rotulo) onMover(rotulo, null);
        else if (!zona) encajar();
      }}
      onPointerDown={(ev) => {
        if (ev.button === 2) return;
        ev.currentTarget.setPointerCapture(ev.pointerId);
        movido.current = 0;
        const { x, y, rotulo } = bajo(ev);
        if (rotulo) setArrastrado({ r: rotulo, x, y, d: [0, 0] });
      }}
      onPointerCancel={() => (setArrastrado(null), (movido.current = null))}
      onPointerUp={(ev) => {
        const quieto = movido.current !== null && movido.current < ARRASTRE;
        movido.current = null;
        if (arrastrado) {
          setArrastrado(null);
          if (bloques) bloques.elegir(arrastrado.r.clave);
          if (Math.hypot(...arrastrado.d) * v.current.e >= ARRASTRE) onMover(arrastrado.r, arrastrado.d);
          return;
        }
        if (!quieto || ev.button !== 0) return;
        const { px, py, x, r, zona, punto } = bajo(ev);
        if (bloques) return bloques.elegir(null);
        if (trazar) {
          if (!punto) return;
          if (!traza.desde) return setTraza({ desde: punto, en: punto });
          if (Math.hypot(punto[0] - traza.desde[0], punto[1] - traza.desde[1]) >= 0.1) trazar.onFin([traza.desde, punto]);
          return;
        }
        onElegir(zona && { zona, sitio: { x: px, y: py + (py > r.height * 0.55 ? -14 : 14), arriba: py > r.height * 0.55, ancho: r.width, ...(zona.x ? { enPortico: zona.x[0] + zona.x[1] * x } : {}) } });
      }}
      onPointerLeave={() => setSobre(null)}
      onPointerMove={(ev) => {
        if (!ev.currentTarget.hasPointerCapture(ev.pointerId)) {
          const b = bajo(ev);
          if (trazar) return setTraza((t) => ({ ...t, en: b.punto }));
          return setSobre(b.zona?.clave ?? b.rotulo?.clave ?? null);
        }
        if (arrastrado) {
          const { x, y } = bajo(ev);
          return setArrastrado({ ...arrastrado, d: cabe(arrastrado.r.clave, [x - arrastrado.x, y - arrastrado.y]) });
        }
        movido.current = (movido.current ?? 0) + Math.abs(ev.movementX) + Math.abs(ev.movementY);
        // (el temblor de un clic no mueve la lámina)
        if (movido.current < ARRASTRE) return;
        const a = v.current;
        v.current = { ...a, x: a.x - ev.movementX / a.e, y: a.y - ev.movementY / a.e, suya: true };
        pintar();
      }}
    >
      {/* El SVG es de `svgLamina`, que escapa los textos del proyecto */}
      <div dangerouslySetInnerHTML={html} />
      <svg ref={encima} className="resaltes" aria-hidden>
        {sobre !== null && sobre !== elegido && <Resalte zonas={zonas} clave={sobre} clase="sobre" />}
        {rotulos && [rotulos.find((r) => r.clave === sobre && r.clave !== arrastrado?.r.clave), arrastrado?.r].map((r) => r && <path key={r.clave} className="rotulo" transform={r === arrastrado?.r ? `translate(${arrastrado.d[0]} ${arrastrado.d[1]})` : undefined} d={r.cajas.map((c) => `M${c[0]} ${c[1]}L${c[2]} ${c[3]}L${c[4]} ${c[5]}L${c[6]} ${c[7]}Z`).join("")} />)}
        {bloques?.todos.map((b) => <rect key={b.clave} className="bloque" data-estado={b.clave === bloques.elegido ? "elegido" : b.clave === sobre ? "sobre" : undefined} transform={arrastrado?.r.clave === b.clave ? `translate(${arrastrado.d[0]} ${arrastrado.d[1]})` : undefined} x={b.caja[0] - 1} y={b.caja[1] - 1} width={b.caja[2] - b.caja[0] + 2} height={b.caja[3] - b.caja[1] + 2} />)}
        {trazar && traza.en && <Trazo plantas={trazar.plantas} desde={traza.desde} en={traza.en} />}
        {elegido !== null && <Resalte zonas={zonas} clave={elegido} clase="elegido" />}
      </svg>
    </div>
  );
}

const FLECHAS: Readonly<Record<string, [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const area = (b: BloqueLamina) => (b.caja[2] - b.caja[0]) * (b.caja[3] - b.caja[1]);
const deBloque = (b: BloqueLamina): RotuloLamina => ({ clave: b.clave, cajas: [[b.caja[0], b.caja[1], b.caja[2], b.caja[1], b.caja[2], b.caja[3], b.caja[0], b.caja[3]]] });

/** La línea que se marca, en todas las plantas de la lámina, con una cruz en cada punto. */
function Trazo({ plantas, desde, en }: { plantas: readonly PlantaTrazable[]; desde: [number, number] | null; en: [number, number] }) {
  const cruz = ([x, y]: [number, number]) => `M${x - 2} ${y}h4M${x} ${y - 2}v4`;
  return plantas.map((p, i) => <path key={i} className="trazo" d={[...(desde ? [cruz(enLamina(p, desde)), `M${enLamina(p, desde).join(" ")}L${enLamina(p, en).join(" ")}`] : []), cruz(enLamina(p, en))].join("")} />);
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

/** Lo que se puede hacer con la vista elegida al moverlas. */
function PanelVistas({ laminas, lamina, bloque, pasada, noCabe, onPasar }: { laminas: readonly LaminaListada[]; lamina: LaminaListada; bloque: BloqueLamina | null; /** Está aquí porque se pasó de otra. */ pasada: boolean; /** La última lámina en la que no ha cabido. */ noCabe: string | null; onPasar: (vista: string, a: string | null) => void }) {
  const d = destinosVista(laminas, lamina);
  if (!bloque) return <p className="nota">Arrastre una vista o un cuadro. Con uno elegido, las flechas lo mueven 1 mm, y con Mayús, 10.</p>;
  if (bloque.tipo === "cuadro") return <p className="nota">Un cuadro se mueve por su lámina. Doble clic, a su sitio.</p>;
  if (!bloque.vista || !d) return <p className="nota">Esta vista se mueve sólo por su lámina. Doble clic, a su sitio.</p>;
  return (
    <>
      <div className="v5-campos px-3.5 py-2">
        <Campo nombre="Pasar la vista a" ayuda="Con ella cambian los cuadros y el título de las dos láminas.">
          <select className="sel" aria-label="Pasar la vista a otra lámina" value="" onChange={(ev) => ev.target.value && onPasar(bloque.vista!, ev.target.value === "suya" ? null : ev.target.value)}>
            <option value="">Elija una lámina</option>
            {pasada && <option value="suya">La que le toca</option>}
            {d.ids.map((id) => {
              const l = laminas.find((x) => x.id === id)!;
              return (
                <option key={id} value={id}>
                  {l.numero} · {l.titulo}
                </option>
              );
            })}
            <option value={d.nueva}>Una lámina nueva</option>
          </select>
        </Campo>
      </div>
      {noCabe && (
        <div className="msj warn" role="status">
          {`No cabe en ${noCabe}: sigue aquí. Elija otra o una lámina nueva.`}
        </div>
      )}
    </>
  );
}

/** La última lámina que se miró: al volver de Comprobación o de Modelo se sigue en ella. */
let ultimaLamina: string | null = null;
/** Para las pruebas: cada una, desde la primera. */
export const olvidarLamina = () => void (ultimaLamina = null);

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
  const propio = useCajetin();
  const ficheroCajetin = useRef<HTMLInputElement>(null);
  const [deCajetin, setDeCajetin] = useState<{ avisos: string[] } | { error: string } | null>(null);
  const datos: PedidoPlanos = {
    ...(propio ? { cajetin: propio.cajetin } : {}),
    ...(p?.nombre ? { nombre: p.nombre } : {}),
    ...(p?.armado ? { armado: p.armado } : {}),
    ...(p?.obra ? { obra: p.obra } : {}),
    ...(p?.planos ? { planos: p.planos } : {}),
    ...(rEstado.diagnosticos ? { borrador: { "*": ["No se ha podido comprobar el armado."] } } : rEstado.datos ? { borrador: rEstado.datos } : {}),
  };
  const [elegida, setElegida] = useState<string | null>(ultimaLamina);
  useEffect(() => void (ultimaLamina = elegida), [elegida]);
  const [pinchado, setPinchado] = useState<Pinchado | null>(null);
  const [moviendo, setMoviendo] = useState<"rotulos" | "vistas" | null>(null);
  const [bloque, setBloque] = useState<string | null>(null);
  const [noCabe, setNoCabe] = useState<{ vista: string; en: string } | null>(null);
  const [trazando, setTrazando] = useState(false);
  const r = usePedido(proyecto.cliente, { tipo: "planos", calculado: !!e?.calculado, ...(elegida ? { ver: elegida } : {}), ...datos });
  const laminas = r.datos?.laminas ?? [];
  const grupos = agruparLaminas(laminas);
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

  /** Una vista, a otra lámina (null, a la suya), si cabe en ella. */
  const pasar = async (vista1: string, a: string | null) => {
    if (!proyecto.cliente || !ed) return;
    const c = pasarVista(ed.proyecto.planos, vista1, a);
    setNoCabe(null);
    if (a) {
      try {
        const x = await proyecto.cliente.pedir({ tipo: "planos", calculado: !!e?.calculado, ver: a, ...datos, planos: { ...ed.proyecto.planos, ...c } });
        const suya = x.ok ? (x.valor as { vista: { bloques: BloqueLamina[] } | null }).vista : null;
        if (suya && !suya.bloques.some((b) => b.vista === vista1)) return setNoCabe({ vista: vista1, en: laminas.find((l) => l.id === a)?.numero ?? "esa lámina" });
      } catch {
        // El proyecto ha cambiado entretanto: la vista se queda donde estaba
        return;
      }
    }
    poner(c);
    // Se sigue mirando la vista: en la lámina a la que va
    if (a) setElegida(a);
  };

  const movidosAqui = [...(vista?.rotulos ?? []), ...(vista?.bloques ?? [])].map((x) => x.clave).filter((k) => p?.planos?.movidos?.[k]);
  const suBloque = moviendo === "vistas" ? (vista?.bloques.find((x) => x.clave === bloque) ?? null) : null;
  const mover = (que: "rotulos" | "vistas") => {
    setPinchado(null);
    setTrazando(false);
    setBloque(null);
    setMoviendo(moviendo === que ? null : que);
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
          <GrupoBarra nombre="Retocar">
            <Herramienta icono={Move} nombre="Mover rótulos" corto="Rótulos y cotas" activa={moviendo === "rotulos"} onClick={() => mover("rotulos")} disabled={!ed || !lamina} title="Mover rótulos y cotas: se arrastran y ahí se quedan al rehacer los planos. Doble clic, a su sitio" />
            <Herramienta icono={LayoutDashboard} nombre="Mover vistas y cuadros" corto="Vistas" activa={moviendo === "vistas"} onClick={() => mover("vistas")} disabled={!ed || !lamina} title="Mover vistas y cuadros: se arrastran por la hoja, y una vista se puede pasar a otra lámina. Doble clic, a su sitio" />
          </GrupoBarra>
        </>
      }
      nav={{
        titulo: "Láminas",
        ancho: 288,
        contenido: (
          <>
            {grupos.map(({ nombre, laminas: suyas }) => (
              <div key={nombre} className="grupo-laminas">
                <Seccion titulo={nombre} valor={String(suyas.length)}>
                  {suyas.map(({ l, texto }) => (
                    <button key={l.id} type="button" className="lista-fila fila-lamina" data-on={l.id === activa} aria-current={l.id === activa || undefined} onClick={() => (setPinchado(null), setElegida(l.id))}>
                      <span className="mono">{l.numero}</span>
                      <span className="min-w-0" title={l.titulo}>
                        {texto}
                      </span>
                      {l.borrador.length > 0 && <span className="punto-borrador" role="img" aria-label="Borrador" title={`Borrador: ${l.borrador.join(" ")}`} />}
                    </button>
                  ))}
                </Seccion>
              </div>
            ))}
            {!!r.datos?.quitadas.length && (
              <div className="grupo-laminas">
                <Seccion titulo="Quitadas" valor={String(r.datos.quitadas.length)}>
                  {r.datos.quitadas.map((l) => (
                    <button key={l.id} type="button" className="lista-fila fila-lamina quitada" title="Volver a ponerla en los planos" onClick={() => poner({ quitadas: (p?.planos?.quitadas ?? []).filter((x) => x !== l.id) })}>
                      <Plus size={13} aria-hidden />
                      <span className="min-w-0">{l.titulo}</span>
                    </button>
                  ))}
                </Seccion>
              </div>
            )}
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
            <Hoja
              trazar={ed && trazando ? { plantas: vista.plantas, onFin: (l) => (setTrazando(false), l && poner({ alzados: anadirLinea(p?.planos?.alzados, ...l) })) } : null}
              lamina={lamina} svg={vista.svg} mando={mando} zonas={ed ? vista.zonas : []} rotulos={ed && moviendo === "rotulos" ? vista.rotulos : null} bloques={ed && moviendo === "vistas" ? { todos: vista.bloques, elegido: bloque, elegir: setBloque } : null} onMover={(r, d) => poner({ movidos: r.cota ? moverCota(p?.planos?.movidos, r, d) : moverRotulo(p?.planos?.movidos, r.clave, d) })} elegido={pinchado?.zona.clave ?? null} onElegir={setPinchado} />
            {pinchado && <EditorPlano key={`${pinchado.zona.clave} ${pinchado.sitio.x} ${pinchado.sitio.y}`} de={pinchado.zona.de} porticos={vista.porticos} sitio={pinchado.sitio} planta={lamina.planta} conQue={armado} onCerrar={() => setPinchado(null)} />}
            {trazando && !r.cargando && (
              <p className="aviso-lamina" role="status">
                {vista.plantas.length ? "Marque dos puntos en la planta: el alzado corta la obra entera por esa línea. Esc, dejarlo." : "Elija una lámina de replanteo para marcar la línea."}
              </p>
            )}
            {pedida && r.cargando && (
              <p className="aviso-lamina" role="status">
                {pedida !== lamina ? `Preparando la ${pedida.numero}…` : "Rehaciendo la lámina…"}
              </p>
            )}
          </>
        ) : r.datos && !laminas.length ? (
          r.datos.quitadas.length ? <Vacio titulo="Ha quitado todas las láminas">Vuelva a poner las que quiera, en «Quitadas».</Vacio> : <Vacio titulo="No hay nada que dibujar" accion={{ texto: "Ir a Modelo", alPulsar: () => irA("modelo") }}>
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
            {ed && lamina && (
              <div className="cajetin-propio">
                <button type="button" className="btn" onClick={() => poner({ quitadas: [...(p?.planos?.quitadas ?? []), lamina.id] })} title="No sale en el PDF ni en el DXF, y las demás se numeran seguidas. Se vuelve a poner desde la lista">
                  Quitar esta lámina
                </button>
                {movidosAqui.length > 0 && (
                  <button type="button" className="btn" onClick={() => poner({ movidos: Object.fromEntries(Object.entries(p?.planos?.movidos ?? {}).filter(([k]) => !movidosAqui.includes(k))) })}>
                    Lo movido, a su sitio ({movidosAqui.length})
                  </button>
                )}
              </div>
            )}
            {error && (
              <p className="msj fail" role="alert">
                {error}
              </p>
            )}
            {ed && lamina && moviendo === "vistas" && (
              <PanelVistas
                laminas={laminas}
                lamina={lamina}
                bloque={suBloque}
                pasada={!!suBloque?.vista && p?.planos?.vistas?.[suBloque.vista] !== undefined}
                noCabe={noCabe && noCabe.vista === suBloque?.vista ? noCabe.en : null}
                onPasar={(x, a) => void pasar(x, a)}
              />
            )}
            {ed && lamina && !moviendo && lamina.tipo !== "replanteo" && lamina.tipo !== "generales" && lamina.tipo !== "detalles" && lamina.tipo !== "alzados" && lamina.tipo !== "cubiertas" && lamina.tipo !== "perfiles" && <p className="nota">Un clic en una barra o en unos cercos los cambia en la obra, y la lámina se rehace. Lo que cambie queda con candado: «Proponer» lo respeta.</p>}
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
            {!!r.datos?.laminas.length && (
              <Seccion titulo="Alzados" valor={`${r.datos.alzados.filter((x) => x.puesto).length} de ${r.datos.alzados.length}`}>
                <ListaAlzados
                  alzados={r.datos.alzados}
                  trazando={trazando}
                  onVer={(id) => (setPinchado(null), setTrazando(false), setElegida(id))}
                  {...(ed ? { onCambio: (x, poner1) => poner({ alzados: cambiarAlzado(p?.planos?.alzados, x, poner1) }) } : {})}
                  {...(ed && laminas.some((l) => l.tipo === "replanteo")
                    ? {
                        onTrazar: () => {
                          setPinchado(null);
                          setMoviendo(null);
                          setTrazando(!trazando);
                          // En una planta: la que se mira o, si es otra cosa, la primera
                          if (!trazando && lamina?.tipo !== "replanteo") setElegida(laminas.find((l) => l.tipo === "replanteo")!.id);
                        },
                      }
                    : {})}
                />
              </Seccion>
            )}
            {!!r.datos?.laminas.length && (
              <Seccion titulo="Detalles constructivos" valor={`${r.datos.detalles.filter((x) => x.puesto).length} de ${r.datos.detalles.length}`}>
                <ListaDetalles
                  detalles={r.datos.detalles}
                  abierta={lamina?.tipo === "detalles"}
                  onVer={(id) => (setPinchado(null), setElegida(id))}
                  {...(ed ? { onCambio: (x, poner1) => poner({ detalles: cambiarDetalle(p?.planos?.detalles, x, poner1) }) } : {})}
                />
              </Seccion>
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
                <Campo nombre="Despiece" ayuda="Las barras una a una, con su forma, y el acero por diámetros. En los muros, en láminas aparte.">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" aria-label="Con despiece" checked={!!p?.planos?.despiece} disabled={!ed} onChange={(ev) => poner({ despiece: ev.target.checked || undefined })} />
                    <span className="text-text-secondary">añadirlo a los planos</span>
                  </label>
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
                {CAMPOS_CAJETIN.filter((c) => c !== "documento" || propio?.cajetin.campos.some((x) => x.dato === c)).map((c) => (
                  <Campo key={c} nombre={CAMPOS[c].nombre} ayuda={CAMPOS[c].ayuda}>
                    <Texto valor={p?.planos?.[c] ?? ""} etiqueta={CAMPOS[c].nombre} onCambio={(v) => poner({ [c]: v })} />
                  </Campo>
                ))}
              </div>
              <p className="nota">El nombre de la obra es el del proyecto.{borradores ? ` ${plural(borradores, "lámina sale", "láminas salen")} como borrador.` : ""}</p>
              <div className="cajetin-propio">
                <span className="min-w-0">{propio ? `Con el suyo, de ${propio.fichero}` : "Con el del programa"}</span>
                <button type="button" className="btn" onClick={() => ficheroCajetin.current?.click()} title="El bloque con atributos (PROYECTO1, PLANO1, NUMERO, ESCALA…) de un DXF. Se queda en este navegador, para todas las obras">
                  {propio ? "Cambiar…" : "Usar el mío…"}
                </button>
                {propio && (
                  <button type="button" className="btn" onClick={() => (quitarCajetin(), setDeCajetin(null))}>
                    Quitar
                  </button>
                )}
                <input
                  ref={ficheroCajetin}
                  type="file"
                  accept=".dxf"
                  hidden
                  aria-label="Fichero del cajetín"
                  onChange={(ev) => {
                    const f = ev.target.files?.[0];
                    ev.target.value = "";
                    if (f) void cargarCajetin(f).then(setDeCajetin);
                  }}
                />
              </div>
              {deCajetin && "error" in deCajetin && (
                <p className="msj fail" role="alert">
                  {deCajetin.error}
                </p>
              )}
              {deCajetin && "avisos" in deCajetin && deCajetin.avisos.map((t) => <p key={t} className="nota">{t}</p>)}
            </Seccion>
          </>
        ),
      }}
    />
  );
}
