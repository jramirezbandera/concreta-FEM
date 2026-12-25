/**
 * Comprobación · Pilares · Cuadro (`docs/fem3d/comprobaciones.md` §8.60): los pilares en columnas y los
 * tramos de planta a planta en filas, cada uno con su sección armada a la misma escala, su armado y el
 * color de su aprovechamiento. Se ve en el sitio de las vistas.
 *
 * - **Se edita desde él:** se elige un tramo, varios (arrastrando, con Mayús o Ctrl), un pilar entero o
 *   una planta entera por su cabecera, y lo que se escribe en la tira de arriba va a todos los elegidos
 *   en un paso de deshacer. También se copia y se pega un armado, y se igualan los elegidos al último.
 * - **Los iguales, juntos** (por defecto): los pilares con la misma sección y el mismo armado en toda su
 *   altura van en una columna, y editarla los cambia a todos. Con «No», cada pilar en la suya.
 * - Con los resultados desactualizados (tras cambiar una sección), el cuadro sigue: sólo faltan los
 *   aprovechamientos, que salen al calcular.
 *
 * Qué va en cada casilla lo dice `src/comprobaciones/cuadroPilares.ts`; lo que cambia cada edición,
 * `src/editor/cuadroPilares.ts`. Sólo se pintan las columnas que se ven (un edificio puede tener cientos).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Lock } from "lucide-react";
import type { ArmadoProyecto } from "../../../src/agente/armaduraBase.ts";
import type { ModeloFisico, Seccion, Vec2 } from "../../../src/compilador/fisico.ts";
import { cercosEnPilar, textoBarrasPilar, type ArmadoTramoPilar, type DatosArmado } from "../../../src/comprobaciones/armado.ts";
import { cuadroPilares, type CasillaCuadro } from "../../../src/comprobaciones/cuadroPilares.ts";
import { seccionPilarArmada } from "../../../src/comprobaciones/dibujoArmado.ts";
import { conFijas } from "../../../src/comprobaciones/fijas.ts";
import type { GrupoArmado } from "../../../src/editor/armadoBarras.ts";
import { escribirCampo, fijarEnElegidos, fijoEnTodos, gruposElegidos, pegarArmado, quitarDeElegidos, seccionEnElegidos, valoresComunes, VARIOS, type TramoElegido } from "../../../src/editor/cuadroPilares.ts";
import { comoUna, describirSeccion } from "../../../src/editor/gestores.ts";
import type { Operacion } from "../../../src/editor/operaciones.ts";
import type { ParteComprobada } from "../../../src/visor/comprobaciones.ts";
import { Elegido, TextoOpcion } from "../componentes/Desplegable.tsx";
import { Candado, CampoBarras } from "../editor/FormArmado.tsx";
import { abrirGestor, esDelGestor, NUEVA, OpcionesGestor } from "../editor/referencia.tsx";
import { fmt, plural } from "../fmt.ts";
import { formaSeccion } from "../../../src/secciones/forma.ts";
import { mandaDe } from "../../../src/visor/incendioParte.ts";
import { estadoDe } from "./estadoParte.ts";
import "./cuadroPilares.css";

/** Las medidas de la rejilla, px. */
const ANCHO = 148;
const ALTO = 172;
const CABEZA = 44;
const LADO = 88;
/** La caja del dibujo de una sección, px. */
const DIBUJO = 66;

/** El título corto de cada grupo en la tira. */
const CORTO: Readonly<Record<string, string>> = { esquinas: "Esquinas", caraB: "Cada cara b", caraH: "Cada cara h", anillo: "Anillo", cercos: "Cercos", cercosPie: "Al pie", cercosCabeza: "En cabeza", interiores: "Sujetas" };
const rutaDe = (g: GrupoArmado) => g.ruta || g.campos[0]!.ruta;

interface Props {
  modelo: ModeloFisico;
  /** El armado con el que se comprueba y se dibuja: el del proyecto o, con una propuesta en marcha, lo propuesto hasta ahora. */
  armado: ArmadoProyecto | undefined;
  /** El del proyecto: sobre él se escribe. */
  delProyecto: ArmadoProyecto | undefined;
  datos: DatosArmado;
  /** Lo comprobado de cada tramo; null si los resultados no son de esta versión del modelo. */
  partes: readonly ParteComprobada[] | null;
  /** El modelo ha cambiado desde el último cálculo (una sección, por ejemplo). */
  desactualizado: boolean;
  /** Calcular la versión de ahora (null si no hace falta o no se puede). */
  calcular?: (() => void) | null;
  /** Se está comprobando lo último que se ha escrito. */
  cargando: boolean;
  /** El tramo elegido en la pantalla («P1/N2»). */
  clave: string | null;
  /** Lo que ha hecho la última propuesta. */
  nota: string | null;
  onElegir: (clave: string) => void;
  onArmado: () => void;
  /** Escriben en el proyecto (un paso de deshacer): el error, o null. */
  escribirArmado: (a: ArmadoProyecto, etiqueta: string) => string | null;
  escribirModelo: (o: Operacion, etiqueta: string) => string | null;
  /** El armado de las tablas en unos pilares enteros. */
  proponer: (pilares: string[]) => void;
  /** No se puede editar ahora (se está proponiendo, o el proyecto es de sólo lectura). */
  bloqueado: boolean;
}

/** Lo copiado: se puede pegar tras cambiar de pestaña. */
let copiado: { armado: ArmadoTramoPilar; de: string } | null = null;

const cm = (mm: number) => fmt(mm / 10, Math.abs(mm / 10 - Math.round(mm / 10)) > 0.01 ? 1 : 0);
const medidas = (c: CasillaCuadro) => (!c.medidas ? c.seccion : "D" in c.medidas ? `Ø ${cm(c.medidas.D)}` : `${cm(c.medidas.b)} × ${cm(c.medidas.h)}`);

/** Los cercos en dos líneas: los del centro y, si son otros, los de los extremos. */
function cercos(a: ArmadoTramoPilar): [string, string | null] {
  const [p, k, c] = [cercosEnPilar(a, "base"), cercosEnPilar(a, "cabeza"), a.cercos];
  const t = (x: { diametro: number; separacion: number }) => (x.diametro === c.diametro ? `/${x.separacion}` : `cØ${x.diametro}/${x.separacion}`);
  const igual = (x: typeof c, y: typeof c) => x.diametro === y.diametro && x.separacion === y.separacion;
  return [`cØ${c.diametro}/${c.separacion}`, igual(p, c) && igual(k, c) ? null : igual(p, k) ? `extremos ${t(p)}` : `pie ${t(p)} · cab. ${t(k)}`];
}

/** La sección armada, a la escala del cuadro (px por mm). */
function DibujoSeccion({ c, seccion, k, recubrimiento }: { c: CasillaCuadro; seccion: Seccion | undefined; k: number; recubrimiento: number }) {
  if (!c.medidas) {
    // Un perfil o una pieza de madera: su forma, sin barras, con el canto en horizontal como la de hormigón
    const forma = seccion && formaSeccion(seccion);
    const anillo = (p: readonly Vec2[]) => `M${p.map(([v, u]) => `${((ANCHO - 16) / 2 + u * 1000 * k).toFixed(2)} ${(DIBUJO / 2 - v * 1000 * k).toFixed(2)}`).join("L")}Z`;
    return <svg width={ANCHO - 16} height={DIBUJO} aria-hidden>{forma && <path d={anillo(forma.poligono) + (forma.hueco ? anillo(forma.hueco) : "")} fillRule="evenodd" className="cp-perfil" data-material={c.material} />}</svg>;
  }
  const s = seccionPilarArmada(c.medidas, c.armado, recubrimiento);
  const [cx, cy] = [(ANCHO - 16) / 2, DIBUJO / 2];
  const caja = (w: number, h: number, clase: string, rx = 0, grueso?: number) => <rect x={cx - (w * k) / 2} y={cy - (h * k) / 2} width={w * k} height={h * k} rx={rx} className={clase} {...(grueso ? { style: { strokeWidth: grueso } } : {})} />;
  const grueso = s.cerco ? Math.max(s.cerco.diametro * k, 1) : 0;
  return (
    <svg width={ANCHO - 16} height={DIBUJO} aria-hidden>
      {s.forma === "circular" ? <circle cx={cx} cy={cy} r={(s.ancho * k) / 2} className="cq-hormigon" /> : caja(s.ancho, s.alto, "cq-hormigon")}
      {s.cerco && (s.forma === "circular" ? <circle cx={cx} cy={cy} r={(s.cerco.ancho * k) / 2} className="ca-cerco" style={{ strokeWidth: grueso }} /> : caja(s.cerco.ancho, s.cerco.alto, "ca-cerco", 2, grueso))}
      {s.interiores?.map((x, i) => (
        <path key={`i${i}`} d={`M${x.puntos.map(([u, v]) => `${(cx + u * k).toFixed(2)} ${(cy - v * k).toFixed(2)}`).join("L")}${x.cerrada ? "Z" : ""}`} className="ca-cerco" style={{ strokeWidth: grueso }} />
      ))}
      {s.barras.map((b, i) => (
        <circle key={i} cx={cx + b.x * k} cy={cy - b.y * k} r={Math.max((b.diametro * k) / 2, 1.8)} className="ca-barra" data-grupo={b.grupo} />
      ))}
    </svg>
  );
}

const PESO = { fail: 3, warn: 2, neu: 1, ok: 0 } as const;
/** De los tramos de una casilla, el que está peor: el que dice su estado y su número. */
function peor(c: CasillaCuadro, de: ReadonlyMap<string, ParteComprobada>): ParteComprobada | null {
  let r: ParteComprobada | null = null;
  for (const t of c.tramos) {
    const p = de.get(t.clave);
    if (!p) continue;
    if (!r) r = p;
    else {
      const d = PESO[estadoDe(p).tono] - PESO[estadoDe(r).tono];
      if (d > 0 || (d === 0 && (mandaDe(p).aprovechamiento ?? -1) > (mandaDe(r).aprovechamiento ?? -1))) r = p;
    }
  }
  return r;
}

/** Una casilla de la rejilla. */
const enPosicion = (col: number) => ({ left: LADO + col * ANCHO, width: ANCHO });

/** Un número o un diámetro de la tira: lo escrito se guarda al salir del campo o con Intro. */
function CampoTira({ g, i, valor, onEscribir }: { g: GrupoArmado; i: number; valor: string; onEscribir: (ruta: string, v: string) => void }) {
  const c = g.campos[i]!;
  const varios = valor === VARIOS;
  const [borrador, setBorrador] = useState<string | null>(null);
  useEffect(() => setBorrador(null), [valor]);
  const guardar = () => {
    if (borrador !== null && borrador.trim() !== (varios ? "" : valor)) onEscribir(c.ruta, borrador);
    setBorrador(null);
  };
  const campo = c.ruta.split(".").at(-1)!;
  return (
    <label
      data-campo={campo}
      onBlur={guardar}
      onKeyDown={(e) => {
        if (e.key === "Enter") guardar();
        else if (e.key === "Escape") setBorrador(null);
        else return;
        e.stopPropagation();
      }}
    >
      {c.clase === "diametro" ? <i>Ø</i> : campo === "separacion" ? <i>/</i> : c.ruta.startsWith("interiores.") ? <i>{campo === "caraB" ? "b" : "h"}</i> : null}
      <CampoBarras c={c} nombre={`${g.titulo}: ${c.etiqueta}`} valor={borrador ?? (varios ? "" : valor)} vacio={varios ? "varios" : undefined} onCambio={(ruta, v, ya) => (ya ? onEscribir(ruta, v) : setBorrador(v))} />
    </label>
  );
}

export function CuadroPilares({ modelo, armado, delProyecto, datos, partes, desactualizado, calcular = null, cargando, clave, nota, onElegir, onArmado, escribirArmado, escribirModelo, proponer, bloqueado }: Props) {
  const [agrupar, setAgrupar] = useState(true);
  const [sel, setSel] = useState<ReadonlySet<string>>(() => new Set(clave ? [clave] : []));
  const [ancla, setAncla] = useState<[number, number] | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; tono: "fail" | "neu" } | null>(null);
  const pilares = armado?.pilares;
  const seccionDe = useMemo(() => new Map(modelo.secciones.map((s) => [s.id, s])), [modelo.secciones]);
  const cuadro = useMemo(() => cuadroPilares(modelo, pilares, datos, { agrupar }), [modelo, pilares, datos, agrupar]);
  const { filas, columnas } = cuadro;
  const de = useMemo(() => new Map((partes ?? []).map((p) => [p.clave, p])), [partes]);
  const recubrimiento = datos.recubrimiento ?? 30;
  // La mayor sección llena el dibujo; con una pantalla de 2 m entre pilares de 30, las demás no se quedan en un punto
  const k = Math.max(DIBUJO / cuadro.lado, DIBUJO / 1200);

  // Los tramos elegidos, en el orden del cuadro
  const elegidos = useMemo<TramoElegido[]>(
    () => columnas.flatMap((x) => x.casillas.flatMap((c) => (c ? c.tramos.filter((t) => sel.has(t.clave)).map((t) => ({ clave: t.clave, pilar: t.pilar, planta: c.cabeza, forma: !c.medidas ? null : "D" in c.medidas ? ("circular" as const) : ("rectangular" as const) })) : []))),
    [columnas, sel],
  );
  const casillaDe = (cl: string | null) => {
    for (const [i, x] of columnas.entries()) for (const [j, c] of x.casillas.entries()) if (c?.tramos.some((t) => t.clave === cl)) return { i, j, c };
    return null;
  };

  // ── Lo que se ve: sólo sus columnas ──
  const caja = useRef<HTMLDivElement>(null);
  const [ventana, setVentana] = useState({ x: 0, w: 1600 });
  useLayoutEffect(() => {
    const el = caja.current;
    if (!el) return;
    const medir = () => setVentana((v) => (v.x === el.scrollLeft && v.w === (el.clientWidth || 1600) ? v : { x: el.scrollLeft, w: el.clientWidth || 1600 }));
    medir();
    const o = new ResizeObserver(medir);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  const [c0, c1] = [Math.max(0, Math.floor((ventana.x - LADO) / ANCHO) - 1), Math.min(columnas.length, Math.ceil((ventana.x + ventana.w) / ANCHO) + 1)];
  const vistas = Array.from({ length: Math.max(0, c1 - c0) }, (_, n) => c0 + n);
  const aLaVista = (i: number, j: number) => {
    const el = caja.current;
    if (!el) return;
    const [x, y] = [i * ANCHO, j * ALTO];
    const [w, h] = [el.clientWidth - LADO, el.clientHeight - CABEZA];
    if (x < el.scrollLeft) el.scrollLeft = x;
    else if (x + ANCHO > el.scrollLeft + w) el.scrollLeft = x + ANCHO - w;
    if (y < el.scrollTop) el.scrollTop = y;
    else if (y + ALTO > el.scrollTop + h) el.scrollTop = y + ALTO - h;
  };

  // ── Elegir ──
  const clavesEn = (a: readonly [number, number], b: readonly [number, number]) => {
    const r: string[] = [];
    for (let i = Math.min(a[0], b[0]); i <= Math.max(a[0], b[0]); i++) for (let j = Math.min(a[1], b[1]); j <= Math.max(a[1], b[1]); j++) for (const t of columnas[i]?.casillas[j]?.tramos ?? []) r.push(t.clave);
    return r;
  };
  const dicho = useRef(clave);
  /** Elige unos tramos; `principal`, el que se comprueba abajo y al que se igualan los demás. */
  const elegir = (claves: Iterable<string>, principal: string | null) => {
    setSel(new Set(claves));
    setAviso(null);
    if (principal && principal !== clave) {
      dicho.current = principal;
      onElegir(principal);
    }
  };
  /** De una casilla, el tramo que manda (el peor), salvo que ya sea de ella el elegido. */
  const principalDe = (c: CasillaCuadro) => (c.tramos.some((t) => t.clave === clave) ? clave! : (peor(c, de)?.clave ?? c.tramos[0]!.clave));
  // Lo elegido fuera (el navegador, una ventana, la planta), aquí también y a la vista
  useEffect(() => {
    if (clave === dicho.current) return;
    dicho.current = clave;
    setSel(new Set(clave ? [clave] : []));
    const x = casillaDe(clave);
    if (!x) return;
    setAncla([x.i, x.j]);
    aLaVista(x.i, x.j);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- al cambiar lo elegido
  }, [clave]);
  // Al abrir, lo que ya estaba elegido, a la vista
  useEffect(() => {
    const x = casillaDe(clave);
    if (!x) return;
    setAncla([x.i, x.j]);
    aLaVista(x.i, x.j);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sólo al abrir
  }, []);
  // Al agrupar, o si lo que se cambia deja de ser igual que los demás, el elegido pasa a otra columna: se le sigue
  const suSitio = casillaDe(clave);
  const sitio = suSitio ? `${suSitio.i}/${suSitio.j}` : "";
  const antes = useRef(sitio);
  useEffect(() => {
    if (antes.current === sitio) return;
    antes.current = sitio;
    if (!suSitio || ancla?.[0] === suSitio.i) return;
    setAncla([suSitio.i, suSitio.j]);
    aLaVista(suSitio.i, suSitio.j);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- al cambiar de columna
  }, [sitio]);

  const pulsado = useRef<[number, number] | null>(null);
  const pulsar = (e: PointerEvent, i: number, j: number, c: CasillaCuadro) => {
    if (e.button !== 0) return;
    caja.current?.focus({ preventScroll: true });
    // (sin la selección de texto del navegador al arrastrar)
    e.preventDefault();
    const suyas = c.tramos.map((t) => t.clave);
    pulsado.current = [e.clientX, e.clientY];
    if (e.shiftKey && ancla) return elegir(clavesEn(ancla, [i, j]), principalDe(c));
    setAncla([i, j]);
    if (e.ctrlKey || e.metaKey) {
      const n = new Set(sel);
      const estaba = suyas.every((x) => n.has(x));
      for (const x of suyas) estaba ? n.delete(x) : n.add(x);
      return elegir(n, estaba ? null : principalDe(c));
    }
    elegir(suyas, principalDe(c));
  };
  const arrastrar = (e: PointerEvent, i: number, j: number) => {
    if (e.buttons !== 1 || !ancla || e.ctrlKey || e.metaKey) return;
    // Si lo que se mueve es la rejilla (la tira cambia de alto al elegir), no es un arrastre
    if (!pulsado.current || Math.hypot(e.clientX - pulsado.current[0], e.clientY - pulsado.current[1]) < 5) return;
    setSel(new Set(clavesEn(ancla, [i, j])));
  };
  const elegirTira = (claves: string[], sumar: boolean, a: [number, number]) => {
    const principal = claves.includes(clave ?? "") ? clave : (claves.reduce<ParteComprobada | null>((r, x) => (de.get(x) && (!r || (mandaDe(de.get(x)!).aprovechamiento ?? -1) > (mandaDe(r).aprovechamiento ?? -1)) ? de.get(x)! : r), null)?.clave ?? claves[0] ?? null);
    setAncla(a);
    elegir(sumar ? [...sel, ...claves] : claves, principal);
  };

  // ── Editar ──
  const enPalabras = (ts: readonly { clave: string }[]) => (ts.length === 1 ? ts[0]!.clave.replace("/", " · ") : plural(ts.length, "tramo"));
  const escribir = (a: ArmadoProyecto, cambiados: number, etiqueta: string, dicho?: string): void => {
    if (!cambiados) return setAviso({ texto: dicho ?? "Ya estaban así: no se ha cambiado nada.", tono: "neu" });
    const error = escribirArmado(a, etiqueta);
    setAviso(error ? { texto: error, tono: "fail" } : dicho ? { texto: dicho, tono: "neu" } : null);
  };
  const campo = (g: GrupoArmado, ruta: string, v: string) => {
    // «0» intermedias: sin ellas (vaciar el campo no se distingue de «varios»)
    const r = escribirCampo(delProyecto, elegidos, ruta, /^cara[BH]\.n$/.test(ruta) && Number(v) === 0 ? "" : v);
    if (!r.ok) return setAviso({ texto: r.error, tono: "fail" });
    escribir(r.armado, r.cambiados.length, `Armado de ${enPalabras(elegidos)}: ${g.titulo.toLowerCase()}`);
  };
  const armadoDe = (cl: string | null): ArmadoTramoPilar | undefined => {
    const [p, planta] = [cl?.slice(0, cl.lastIndexOf("/")), cl?.slice(cl.lastIndexOf("/") + 1)];
    return p !== undefined && planta !== undefined ? delProyecto?.pilares?.[p]?.[planta] : undefined;
  };
  const suyo = armadoDe(clave);
  const [, refrescar] = useState(0);
  const copiar = () => {
    if (!suyo || !clave) return;
    copiado = { armado: suyo, de: clave };
    refrescar((n) => n + 1);
    setAviso({ texto: `Copiado el armado de ${clave.replace("/", " · ")}: ${textoBarrasPilar(suyo)}, ${cercos(suyo)[0]}.`, tono: "neu" });
  };
  const ponerEn = (a: ArmadoTramoPilar, ts: readonly TramoElegido[], etiqueta: string) => {
    const r = pegarArmado(delProyecto, ts, a);
    escribir(r.armado, r.cambiados.length, etiqueta, r.saltados.length ? `${plural(r.cambiados.length, "tramo cambiado", "tramos cambiados")}. ${r.saltados.map((x) => x.replace("/", " · ")).join(", ")}: la sección no admite ese armado.` : undefined);
  };
  const pegar = () => copiado && !bloqueado && ponerEn(copiado.armado, elegidos, `Pegar el armado de ${copiado.de} en ${enPalabras(elegidos)}`);
  const quitar = () => !bloqueado && escribir(quitarDeElegidos(delProyecto, elegidos), elegidos.filter((t) => armadoDe(t.clave)).length, `Quitar el armado de ${enPalabras(elegidos)}`);
  const ponerSeccion = (id: string, crear: readonly Operacion[] = []): string | null => {
    const r = seccionEnElegidos(modelo, elegidos, id);
    if (!r.ok) return r.error;
    const ops = [...crear, ...(r.operacion ? [r.operacion] : [])];
    return ops.length ? escribirModelo(comoUna(ops), `Sección ${id} en ${enPalabras(elegidos)}`) : null;
  };

  const tecla = (e: KeyboardEvent) => {
    const ctrl = e.ctrlKey || e.metaKey;
    const mov = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key] as [number, number] | undefined;
    if (mov && !ctrl && !e.altKey) {
      const x = casillaDe(clave);
      let [i, j] = x ? [x.i, x.j] : [0, 0];
      // Salta los huecos: las plantas a las que un pilar no llega
      do [i, j] = [i + mov[0], j + mov[1]];
      while (columnas[i] && j >= 0 && j < filas.length && !columnas[i]!.casillas[j]);
      const c = columnas[i]?.casillas[j];
      if (c) {
        if (e.shiftKey && ancla) elegir(clavesEn(ancla, [i, j]), principalDe(c));
        else {
          setAncla([i, j]);
          elegir(c.tramos.map((t) => t.clave), principalDe(c));
        }
        aLaVista(i, j);
      }
    } else if (ctrl && e.key.toLowerCase() === "a") elegir(columnas.flatMap((x) => x.casillas.flatMap((c) => c?.tramos.map((t) => t.clave) ?? [])), clave);
    else if (ctrl && e.key.toLowerCase() === "c") copiar();
    else if (ctrl && e.key.toLowerCase() === "v") pegar();
    else if (!ctrl && (e.key === "Delete" || e.key === "Backspace")) quitar();
    else if (e.key === "Enter") onArmado();
    else if (e.key === "Escape" && elegidos.length > 1) elegir(clave ? [clave] : [], clave);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  // ── La tira de arriba ──
  const grupos = gruposElegidos(elegidos);
  const valores = valoresComunes(delProyecto, elegidos);
  const secciones = new Set(columnas.flatMap((x) => x.casillas.flatMap((c) => (c && c.tramos.some((t) => sel.has(t.clave)) ? [c.seccion] : []))));
  const deMaterial = (t: string) => modelo.secciones.filter((s) => modelo.materiales.find((m) => m.id === s.material)?.tipo === t);
  const unaSeccion = secciones.size === 1 ? [...secciones][0]! : "";
  const pilaresElegidos = [...new Set(elegidos.map((t) => t.pilar))];
  const hayFijas = elegidos.some((t) => conFijas(armadoDe(t.clave)));
  const hayArmado = elegidos.some((t) => armadoDe(t.clave));
  const tira = (
    <div className="cp-tira" data-tira-cuadro>
      <div className="cp-tira-fila cp-campos">
        <strong className="cp-elegidos" data-elegidos={elegidos.length} data-titulo={elegidos.length ? undefined : ""}>
          {!elegidos.length ? "Cuadro de pilares" : elegidos.length === 1 ? `${elegidos[0]!.pilar} · ${elegidos[0]!.planta}` : plural(elegidos.length, "tramo")}
          {elegidos.length > 1 && <small title={pilaresElegidos.join(", ")}>{pilaresElegidos.length <= 4 ? pilaresElegidos.join(", ") : `de ${pilaresElegidos.length} pilares`}</small>}
        </strong>
        {!elegidos.length ? (
          <span className="cp-ayuda">Un clic elige un tramo; arrastrando, con Mayús o con Ctrl, varios; una cabecera, el pilar o la planta entera. Lo que escriba aquí va a todos los elegidos.</span>
        ) : (
          <fieldset disabled={bloqueado} className="contents">
            <label className="cp-seccion">
              Sección
              <select
                className="sel denso"
                aria-label="Sección de los tramos elegidos"
                title="Cambia la sección de los tramos elegidos: hay que volver a calcular"
                value={unaSeccion}
                onChange={(e) => {
                  const v = e.target.value;
                  if (esDelGestor(v))
                    return abrirGestor({ coleccion: "secciones", ...(v === NUEVA ? { nueva: true } : { id: unaSeccion }), uso: "pilar", para: `la sección de ${enPalabras(elegidos)}`, alElegir: (id, crear) => ponerSeccion(id, crear) });
                  const error = ponerSeccion(v);
                  setAviso(error ? { texto: error, tono: "fail" } : null);
                }}
              >
                <Elegido />
                {!unaSeccion && <option value="">varias</option>}
                {(["hormigon", "acero", "madera"] as const).map((t) => {
                  const ss = deMaterial(t);
                  return ss.length ? (
                    <optgroup key={t} label={{ hormigon: "Hormigón", acero: "Acero", madera: "Madera" }[t]}>
                      {ss.map((s) => (
                        <option key={s.id} value={s.id}>
                          <TextoOpcion valor={s.id} texto={`${s.id} · ${describirSeccion(s)}`} />
                        </option>
                      ))}
                    </optgroup>
                  ) : null;
                })}
                <OpcionesGestor coleccion="secciones" valor={unaSeccion} />
              </select>
            </label>
            {grupos.map((g) => (
              <span key={`${g.ruta}${g.titulo}`} className="cp-grupo" data-grupo-tira={rutaDe(g)} title={g.titulo}>
                <span>{CORTO[rutaDe(g)] ?? g.titulo}</span>
                {g.campos.map((c, i) => (
                  // (otra selección empieza sin lo que se quedara a medio escribir)
                  <CampoTira key={`${c.ruta}|${elegidos[0]!.clave}|${elegidos.length}`} g={g} i={i} valor={valores[c.ruta] ?? ""} onEscribir={(ruta, v) => campo(g, ruta, v)} />
                ))}
                <Candado fijo={fijoEnTodos(delProyecto, elegidos, g)} que={g.titulo} onCambio={(si) => escribir(fijarEnElegidos(delProyecto, elegidos, si, g), 1, `${si ? "Fijar" : "Soltar"} ${g.titulo.toLowerCase()} de ${enPalabras(elegidos)}`)} />
              </span>
            ))}
          </fieldset>
        )}
      </div>
      <div className="cp-tira-fila">
        <button type="button" className="btn" disabled={bloqueado || elegidos.length < 2 || !suyo} title={clave ? `El armado de ${clave.replace("/", " · ")} (el último elegido, con el borde grueso) en todos los elegidos` : "Elija varios tramos: todos toman el armado del último"} onClick={() => ponerEn(suyo!, elegidos, `Igualar ${enPalabras(elegidos)} a ${clave}`)}>
          Igualar{clave && elegidos.length > 1 && suyo ? ` a ${clave.replace("/", " · ")}` : ""}
        </button>
        <button type="button" className="btn" disabled={!suyo} title="Copia el armado del último tramo elegido (Ctrl+C)" onClick={copiar}>
          Copiar
        </button>
        <button type="button" className="btn" disabled={bloqueado || !copiado || !elegidos.length} title={copiado ? `Pega el armado de ${copiado.de.replace("/", " · ")} en los elegidos (Ctrl+V)` : "Antes, copie un armado (Ctrl+C)"} onClick={pegar}>
          Pegar
        </button>
        <span className="cp-sep" />
        <button type="button" className="btn" disabled={bloqueado || !partes || !elegidos.length} title={`El armado de las tablas en ${pilaresElegidos.length === 1 ? `todo el pilar ${pilaresElegidos[0]}` : "los pilares elegidos, en toda su altura"}: respeta lo que ha fijado usted`} onClick={() => proponer(pilaresElegidos)}>
          Proponer
        </button>
        <button type="button" className="btn" disabled={bloqueado || !hayFijas} title="Lo que ha puesto usted en los elegidos deja de ser suyo: «Proponer» podrá cambiarlo" onClick={() => escribir(fijarEnElegidos(delProyecto, elegidos, false), 1, `Soltar lo fijado de ${enPalabras(elegidos)}`)}>
          Soltar
        </button>
        <button type="button" className="btn" disabled={bloqueado || !hayArmado} title="Deja los elegidos sin armado (Supr)" onClick={quitar}>
          Quitar
        </button>
        {aviso && (
          <span className="cp-aviso" data-tono={aviso.tono} data-aviso-cuadro role="status">
            {aviso.texto}
          </span>
        )}
        {!aviso && !desactualizado && nota && (
          <span className="cp-aviso" role="status">
            {nota}
          </span>
        )}
        {!aviso && desactualizado && (
          <span className="cp-aviso" data-tono="warn">
            Ha cambiado el modelo: los aprovechamientos salen al calcular.{" "}
            {calcular && (
              <button type="button" className="enlace" onClick={calcular}>
                Calcular
              </button>
            )}
          </span>
        )}
        <label className="cp-agrupar" title="Los pilares con las mismas secciones y el mismo armado en toda su altura, en una sola columna: lo que cambie en ella cambia en todos">
          <input type="checkbox" checked={agrupar} onChange={(e) => setAgrupar(e.target.checked)} /> Los iguales, juntos
        </label>
      </div>
    </div>
  );

  if (!columnas.length)
    return (
      <div className="cuadro-pilares" data-cuadro-pilares>
        <p className="nota">No hay pilares en el modelo.</p>
      </div>
    );

  return (
    <div className="cuadro-pilares" data-cuadro-pilares data-cargando={cargando || undefined}>
      {tira}
      <div
        ref={caja}
        className="cp-caja"
        tabIndex={0}
        role="grid"
        aria-label="Cuadro de pilares: un pilar por columna y un tramo por fila"
        aria-multiselectable
        aria-rowcount={filas.length + 1}
        aria-colcount={columnas.length + 1}
        onKeyDown={tecla}
        onScroll={(e) => {
          const el = e.currentTarget;
          setVentana({ x: el.scrollLeft, w: el.clientWidth || 1600 });
        }}
      >
        <div style={{ width: LADO + columnas.length * ANCHO, height: CABEZA + filas.length * ALTO }}>
          <div className="cp-cabeza" role="row" style={{ height: CABEZA }}>
            <div className="cp-esquina" style={{ width: LADO }}>
              {plural(columnas.reduce((n, x) => n + x.pilares.length, 0), "pilar", "pilares")}
              {agrupar && columnas.some((x) => x.pilares.length > 1) && <small>{plural(columnas.length, "tipo")}</small>}
            </div>
            {vistas.map((i) => {
              const x = columnas[i]!;
              const claves = x.casillas.flatMap((c) => c?.tramos.map((t) => t.clave) ?? []);
              return (
                <button key={x.pilares[0]} type="button" role="columnheader" aria-colindex={i + 2} className="cp-pilar" style={enPosicion(i)} data-on={claves.every((c) => sel.has(c)) || undefined} title={`${x.pilares.join(", ")}: elegir ${x.pilares.length > 1 ? "los pilares enteros" : "el pilar entero"} (con Ctrl, se suma)`} onClick={(e) => elegirTira(claves, e.ctrlKey || e.metaKey || e.shiftKey, [i, x.casillas.findIndex(Boolean)])}>
                  <span>{x.pilares.join(", ")}</span>
                  {x.pilares.length > 1 && <small>{x.pilares.length} iguales</small>}
                </button>
              );
            })}
          </div>
          {filas.map((f, j) => (
            <div key={f.cabeza} role="row" aria-rowindex={j + 2} className="cp-fila" style={{ height: ALTO }}>
              <button type="button" role="rowheader" className="cp-planta" style={{ width: LADO }} title={`De ${f.base} a ${f.cabeza}: elegir los tramos de todos los pilares (con Ctrl, se suman)`} onClick={(e) => elegirTira(columnas.flatMap((x) => x.casillas[j]?.tramos.map((t) => t.clave) ?? []), e.ctrlKey || e.metaKey || e.shiftKey, [Math.max(0, columnas.findIndex((x) => x.casillas[j])), j])}>
                <span>
                  {f.cabeza}
                  {f.zCabeza !== null && <small>{fmt(f.zCabeza, 2)}</small>}
                </span>
                {f.zCabeza !== null && f.zBase !== null && <em>{fmt(f.zCabeza - f.zBase, 2)} m</em>}
                {j === filas.length - 1 || filas[j + 1]!.cabeza !== f.base ? (
                  <span>
                    {f.base}
                    {f.zBase !== null && <small>{fmt(f.zBase, 2)}</small>}
                  </span>
                ) : (
                  <span />
                )}
              </button>
              {vistas.map((i) => {
                const c = columnas[i]!.casillas[j];
                if (!c) return null;
                const p = peor(c, de);
                const e = p ? estadoDe(p) : null;
                const n = c.tramos.filter((t) => sel.has(t.clave)).length;
                const a = c.armado;
                const [centro, extremos] = a ? cercos(a) : ["", null];
                return (
                  <div
                    key={columnas[i]!.pilares[0]}
                    role="gridcell"
                    aria-colindex={i + 2}
                    aria-selected={n > 0}
                    aria-label={`${c.tramos.map((t) => t.pilar).join(", ")}, de ${c.base} a ${c.cabeza}: ${c.seccion}${a ? `, ${textoBarrasPilar(a)}, ${centro}` : ""}${e ? `, ${e.texto}` : ""}`}
                    className="cp-casilla"
                    style={enPosicion(i)}
                    data-casilla={c.tramos[0]!.clave}
                    data-tono={e?.tono ?? "neu"}
                    data-sel={n === 0 ? undefined : n < c.tramos.length ? "parte" : "todo"}
                    data-principal={c.tramos.some((t) => t.clave === clave) || undefined}
                    title={p ? `${p.pieza} · ${p.parte}: ${e!.texto}${p.manda ? `. Manda: ${p.manda.descripcion}` : ""}` : undefined}
                    onPointerDown={(x) => pulsar(x, i, j, c)}
                    onPointerEnter={(x) => arrastrar(x, i, j)}
                    onDoubleClick={onArmado}
                  >
                    <div className="cp-estado">
                      {conFijas(a) && <Lock size={11} strokeWidth={2.2} aria-label="Con armadura fijada por usted" />}
                      <b>{p && mandaDe(p).aprovechamiento !== null ? fmt(mandaDe(p).aprovechamiento!, 2) : p && e!.tono !== "ok" ? "—" : ""}</b>
                    </div>
                    <DibujoSeccion c={c} seccion={seccionDe.get(c.seccion)} k={k} recubrimiento={recubrimiento} />
                    <span className="cp-medidas" data-cambia={c.cambia.seccion || undefined} title={c.cambia.seccion ? "Cambia de sección respecto al tramo de debajo" : undefined}>
                      {medidas(c)}
                    </span>
                    {a ? (
                      <>
                        <span className="cp-barras" data-cambia={c.cambia.barras || undefined}>{textoBarrasPilar(a)}</span>
                        <span>{centro}</span>
                        {extremos && <small>{extremos}</small>}
                        {c.solape !== undefined && <small>solape {fmt(c.solape, 2)} m</small>}
                      </>
                    ) : (
                      <small>{c.medidas ? "sin armado" : c.material === "acero" ? "perfil de acero" : c.material === "madera" ? "madera" : "no se arma"}</small>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
