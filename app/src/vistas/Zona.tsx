/**
 * La zona de vistas (I2, `docs/fem3d/interfaz.md` §5 y §14): 1, 2 o 4 celdas sobre un solo lienzo
 * WebGL (`motor.ts`). Cada celda tiene su cabecera de desplegables (tipo, planta o eje, modo), su
 * barra (encuadrar, desplazar, orbitar, proyección; en planta y alzado, medir distancias y áreas) y una fuente que le da lo que
 * dibuja: cada espacio de trabajo dice qué fuente va en cada tipo de vista (`FuentesVistas`); sin
 * ella, la del modelo.
 *
 * Las fuentes son componentes que piden sus datos a la sesión y los pasan a su vista por efectos
 * (`Fuente2D`, `Fuente3D`); también pintan lo que va en el DOM de la celda (la leyenda, un aviso).
 */
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BookmarkPlus, Box, BoxSelect, ChevronDown, FileImage, Grid3x3, Hand, Maximize, Move3d, MousePointer2, Pentagon, Rotate3d, RulerDimensionLine, SlidersHorizontal, X } from "lucide-react";
import type { ArmadoProyecto } from "../../../src/agente/armaduraBase.ts";
import type { ModoMedir } from "../../../src/visor/medir.ts";
import type { EntradaLeyenda, Estilo, Vec2 } from "../../../src/agente/render/escena.ts";
import type { ModoAlzado } from "../../../src/agente/render/alzado.ts";
import type { Alambrico } from "../../../src/visor/alambrico.ts";
import type { Geometria3D } from "../../../src/visor/datos.ts";
import type { Armaduras3D } from "../../../src/visor/armaduras3d.ts";
import type { Diagramas3D } from "../../../src/visor/diagramas3d.ts";
import type { MallaIsovalores } from "../../../src/visor/isovalores3d.ts";
import type { Pilares3D } from "../../../src/visor/pilares3d.ts";
import type { Reacciones3D } from "../../../src/visor/reacciones3d.ts";
import type { Cargas3D } from "../../../src/visor/cargas3d.ts";
import type { Solido } from "../../../src/visor/solido.ts";
import type { EstadoSesion } from "../../../src/visor/sesion.ts";
import type { ExtremoDeformada } from "../../../src/visor/datos.ts";
import { filtrarObjetos, visibleConFiltro, sinEjes, type Eleccion, type EscenaPreparada } from "../../../src/visor/escena.ts";
import { IcEjes } from "../armazon/iconos.tsx";
import type { FuenteEscena, Objetivo2D, VistaPlanta, VistaResultadosPlanta } from "../../../src/visor/sesion.ts";
import { useSonda2D, type PuntoSonda } from "./sonda.ts";
import type { TipoElegible } from "../../../src/visor/protocolo.ts";
import { Chip, Desplegable, SelectorEje, SelectorPlanta, useEstrecha } from "../armazon/Disposicion.tsx";
import { Aviso, AvisoDesactualizado } from "../componentes/comunes.tsx";
import { useDesplegado } from "../componentes/desplegado.ts";
import { useVisor } from "../contexto.ts";
import { atributos, pintura, rellenoTema } from "../lienzo/pintura.ts";
import { sinObsoleto, usePedido } from "../sesion/usePedido.ts";
import { useTheme } from "../tema/useTheme.ts";
import type { VistaGuardada } from "../../../src/agente/proyecto.ts";
import type { MarcaUnion } from "../../../src/editor/uniones.ts";
import { aGuardada, useVistas, vistasDe, type EstadoVista, type TipoVista } from "./estado.ts";
import { encepadosDibujo, type EncepadosDibujo } from "../../../src/editor/encepados.ts";
import { Motor, type Herramienta, type Vista } from "./motor.ts";
import { Vista2D, type Dibujo2D, type Eventos2D, type Marca, type Margenes } from "./vista2d.ts";
import type { GeometriaPlantilla } from "../plantilla/plantillas.ts";
import { TIPOS_FILTRO, Vista3D, type CajaSeccion, type Color3D, type Dibujo3D, type Eventos3D, type FiltroVista, type Modo3D, type Objetivo3D, type Sonda, type TipoFiltro } from "./vista3d.ts";
import { textoApp } from "../fmt.ts";

// ─── La celda y su contexto ─────────────────────────────────────────────────────────────────────

interface Celda {
  i: number;
  /** Hay varias vistas: lo que flota (la leyenda) empieza plegado. */
  varias: boolean;
  v: EstadoVista;
  vista: Vista | null;
  /** Lo que se elige en esta celda (`FuentesVistas.elegibles`): lo toman las fuentes que no dicen otra cosa. */
  elegibles?: readonly TipoElegible[];
}

/**
 * «Está llegando lo que dibuja la vista»: en el mismo render que el pedido (los bancos esperan a
 * que todas las `.lienzo[data-cargando]` digan false).
 */
function Cargando({ si }: { si: boolean }) {
  return <span hidden className="lienzo" data-cargando={si} />;
}

const ContextoCelda = createContext<Celda | null>(null);
const useCelda = (): Celda => {
  const c = useContext(ContextoCelda);
  if (!c) throw new Error("useCelda fuera de una celda");
  return c;
};

/** El motor que se ve ahora (para los atajos de `App`: F encuadra la vista activa). */
let motorVisible: { motor: Motor; activa: () => number } | null = null;
export function encuadrarActiva(): void {
  if (!motorVisible) return;
  motorVisible.motor.vista(motorVisible.activa())?.encuadrar();
}

/** V2c: repinta las vistas que se ven (una tecla cambia lo que se dibuja sin un evento de la vista). */
export function repintarVistas(): void {
  motorVisible?.motor.pintar();
  motorVisible?.motor.refrescarCursor();
}

/** AB: lleva la vista activa, si es una planta, a una caja del modelo (m) con un margen. */
export function encuadrarCajaActiva(caja: readonly [number, number, number, number]): void {
  const v = motorVisible?.motor.vista(motorVisible.activa());
  if (!(v instanceof Vista2D)) return;
  const [x0, y0, x1, y1] = caja;
  const m = 0.25 * Math.max(x1 - x0, y1 - y0, 2);
  v.encuadrar([x0 - m, y0 - m, x1 + m, y1 + m]);
}

/** Los nudos: lleva la vista activa, en cuanto sea un 3D con el modelo puesto, a una caja del modelo (m), mirada desde la esquina de delante. */
export function mirarCaja3D(caja: CajaSeccion): void {
  const hasta = performance.now() + 4000;
  const intenta = (): void => {
    const v = motorVisible?.motor.vista(motorVisible.activa());
    if (v instanceof Vista3D && v.lista) return v.encuadrar([-0.55, -0.7, 0.62], caja);
    if (performance.now() < hasta) window.setTimeout(intenta, 60);
  };
  // (la vista pasa a 3D al pintar React)
  window.setTimeout(intenta, 0);
}

/** Para el banco de Chrome: el motor y sus vistas. */
declare global {
  interface Window {
    __motorVistas?: Motor | null;
  }
}

export interface FuentesVistas {
  /** Lo que dibuja una planta (por defecto, el modelo). */
  planta?: (v: EstadoVista, i: number) => ReactNode;
  /** Lo que dibuja un 3D (por defecto, el alámbrico o el analítico). */
  tresD?: (v: EstadoVista, i: number) => ReactNode;
  /** Lo que dibuja un alzado (por defecto, el modelo). */
  alzado?: (v: EstadoVista, i: number) => ReactNode;
  /** Lo que va en la cabecera de una planta, tras la planta (qué se dibuja). */
  cabeceraPlanta?: (v: EstadoVista, i: number) => ReactNode;
  /** El 3D lleva las barras del armado dentro del hormigón: el sólido, que las taparía, pasa a translúcido. */
  barras3D?: boolean;
  /** Lo mismo en un 3D y en un alzado (I4: qué resultado se ve). */
  cabecera3D?: (v: EstadoVista, i: number) => ReactNode;
  /** La cabecera de un 3D del modelo, sin resultados (Cargas): con ella, el sólido se puede seguir eligiendo. */
  cabecera3DModelo?: (v: EstadoVista, i: number) => ReactNode;
  cabeceraAlzado?: (v: EstadoVista, i: number) => ReactNode;
  /** MU2: el alzado no es el de un eje (el muro desarrollado de Resultados · Muros): sin el eje, la profundidad ni el modo. */
  alzadoPropio?: boolean;
  /** Un alzado sin ejes lo dice; con esto (Modelo, editable), ofrece dibujarlos en la planta. */
  dibujarEjes?: () => void;
  /** Las plantas de resultados ofrecen ver la malla encima (`EstadoVista.malla`); la fuente la pide con `conMalla`. */
  malla?: boolean;
  /** V2c-4: si la planta tiene una plantilla DXF (la barra de la vista ofrece ocultarla, `EstadoVista.plantilla`). */
  plantilla?: (planta: string) => boolean;
  /**
   * Una planta sin plantilla DXF, con alguna en otras plantas (la prueba de uso: se importó en una,
   * se cambió de planta para dibujar las vigas y «dejó de verse»): la cabecera lo dice y ofrece verla
   * también en ésta. Sólo con el editor.
   */
  plantillaEnOtras?: (planta: string) => { nombre: string; plantas: readonly string[] } | null;
  verPlantillaAqui?: (planta: string, nombre: string) => void;
  /** V2c: el ortogonal y los enganches al dibujar, en la barra de las plantas (Modelo y Cargas, con el editor). */
  enganches?: () => ReactNode;
  /**
   * VC1 (`docs/fem3d/coherencia-vistas.md`): lo que dibuja el modo, con artículo («La deformada»).
   * Con él, un tipo de vista para el que el modo no da fuente lo dice («… no se dibuja en planta») y
   * ofrece la que sí lo tiene, en vez de enseñar el modelo sin más.
   */
  dibuja?: string;
  /**
   * VC1: sólo se eligen objetos de estos tipos, en los tres tipos de vista (Comprobación: los de su
   * pestaña). Lo aplica la celda, también a lo que cae en el modelo por defecto.
   */
  elegibles?: readonly TipoElegible[];
  /** VC1: si la herramienta activa no va en este tipo de vista, lo que hay que decir (si no, null). */
  herramientaFuera?: (tipo: TipoVista) => string | null;
  /**
   * Las uniones de los extremos de vigas y barras (Modelo), sólo con la herramienta «Uniones»
   * (`activa`): se marcan todos los extremos en los tres tipos de vista y un clic en una marca va a `alClic`.
   */
  uniones?: { marcas: readonly MarcaUnion[]; activa: boolean; alClic?: (m: MarcaUnion) => void };
}

/** Lo que el plano de un alzado ve a cada lado de más para las marcas de las uniones (medio ancho de viga), m. */
const HOLGURA_UNIONES = 0.25;

const NOMBRE_EN: Record<TipoVista, string> = { planta: "planta", alzado: "alzado", "3d": "3D" };

/** VC1: el tipo de vista en el que el modo dibuja lo suyo, para ofrecerlo desde uno en el que no (el 3D, si lo tiene). */
export function tipoQueDibuja(fuentes: FuentesVistas, tipo: TipoVista): TipoVista | null {
  const tiene: Record<TipoVista, boolean> = { planta: !!fuentes.planta, alzado: !!fuentes.alzado, "3d": !!fuentes.tresD };
  if (!fuentes.dibuja || tiene[tipo]) return null;
  return (["3d", "planta", "alzado"] as const).find((t) => tiene[t]) ?? null;
}

/** VC1: el chip de un tipo de vista en el que el modo no dibuja lo suyo, con el botón a la que sí. */
function NoSeDibuja({ fuentes, tipo, onTipo }: { fuentes: FuentesVistas; tipo: TipoVista; onTipo: (t: TipoVista) => void }) {
  if (!fuentes.dibuja || (tipo === "planta" ? fuentes.planta : tipo === "alzado" ? fuentes.alzado : fuentes.tresD)) return null;
  const otra = tipoQueDibuja(fuentes, tipo);
  return (
    <span className="chip seg-chip" data-no-se-dibuja={tipo}>
      <span title={`Aquí, sólo el modelo${otra ? `: ${fuentes.dibuja.toLowerCase()} se ve en ${NOMBRE_EN[otra]}` : ""}`}>
        {fuentes.dibuja} no se dibuja en {NOMBRE_EN[tipo]}
      </span>
      {otra && (
        <button type="button" data-acento="" onClick={() => onTipo(otra)}>
          Ver en {NOMBRE_EN[otra]}
        </button>
      )}
    </span>
  );
}

/** La vista de resultados de una planta con la malla encima si la celda la pide. */
export const conMalla = <T extends VistaResultadosPlanta>(vista: T, v: EstadoVista): T => (v.malla ? { ...vista, malla: true } : vista);

/**
 * R-30: el eje de un alzado sin eje elegido, el `k`-ésimo alzado de las vistas: el primero, el
 * primer eje; el segundo, el primero cuya dirección cruza la del primero (si no hay, el segundo eje).
 */
export function ejePorDefecto(ejes: readonly { id: string; desde: Vec2; hasta: Vec2 }[], k: number): string | null {
  const a = ejes[0];
  if (!a || k === 0) return a?.id ?? null;
  const dir = (x: { desde: Vec2; hasta: Vec2 }) => {
    const [dx, dy] = [x.hasta[0] - x.desde[0], x.hasta[1] - x.desde[1]];
    const l = Math.hypot(dx, dy) || 1;
    return [dx / l, dy / l] as const;
  };
  const da = dir(a);
  const otra = ejes.find((x) => Math.abs(dir(x)[0] * da[0] + dir(x)[1] * da[1]) < 0.7);
  return (otra ?? ejes[Math.min(k, ejes.length - 1)]!).id;
}

/**
 * Los ejes del alzado de un eje de replanteo: si va según X o Y (a 1e-9), sus nombres («X» o «−X» si va
 * al revés, y «Z») y la coordenada global en su principio (u = 0, el de `vistaAlzado`) con su sentido;
 * si es oblicuo, null (u, z).
 */
export function ejesAlzado(eje: { desde: Vec2; hasta: Vec2 }): { nombres: [string, string]; coord: { base: number; signo: 1 | -1 } } | null {
  const [dx, dy] = [eje.hasta[0] - eje.desde[0], eje.hasta[1] - eje.desde[1]];
  const l = Math.hypot(dx, dy);
  if (!(l > 0)) return null;
  const tol = 1e-9 * l;
  const [n, d, base] = Math.abs(dy) <= tol ? ["X", dx, eje.desde[0]] : Math.abs(dx) <= tol ? ["Y", dy, eje.desde[1]] : [null, 0, 0];
  if (!n) return null;
  const signo = d > 0 ? 1 : -1;
  return { nombres: [`${signo < 0 ? "−" : ""}${n}`, "Z"], coord: { base, signo } };
}

// UI2-9: lo dibujado no queda debajo de lo que flota: los chips de la vista arriba (hasta 46 px) y,
// abajo, la barrita de herramientas y la pista de la herramienta activa (hasta 52 px).
const MARGENES_PLANTA: Margenes = { izq: 24, arriba: 60, der: 24, abajo: 62 };
const MARGENES_ALZADO: Margenes = { izq: 24, arriba: 60, der: 24, abajo: 62 };

export function ZonaVistas({ fuentes = {} }: { fuentes?: FuentesVistas }) {
  const vistas = useVistas();
  const { theme } = useTheme();
  const zona = useRef<HTMLDivElement>(null);
  const [motor, setMotor] = useState<Motor | null>(null);
  const activa = useRef(vistas.activa);
  activa.current = vistas.activa;

  useEffect(() => {
    const m = new Motor(zona.current!, theme);
    m.alCursor = (t) => {
      const el = document.querySelector<HTMLElement>("[data-cursor]");
      if (el) el.textContent = t ?? "";
    };
    setMotor(m);
    motorVisible = { motor: m, activa: () => activa.current };
    window.__motorVistas = m;
    return () => {
      if (motorVisible?.motor === m) motorVisible = null;
      if (window.__motorVistas === m) window.__motorVistas = null;
      m.liberar();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- el tema se cambia abajo sin rehacer el motor
  }, []);

  useEffect(() => motor?.ponerTema(theme), [motor, theme]);

  const n = vistasDe(vistas.disposicion);
  return (
    <div ref={zona} className="zona-vistas" data-disposicion={vistas.disposicion}>
      {vistas.vistas.slice(0, n).map((v, i) => (
        <CeldaVista key={i} i={i} v={v} motor={motor} fuentes={fuentes} activa={n > 1 && vistas.activa === i} varias={n > 1} />
      ))}
    </div>
  );
}

function CeldaVista({ i, v, motor, fuentes, activa, varias }: { i: number; v: EstadoVista; motor: Motor | null; fuentes: FuentesVistas; activa: boolean; varias: boolean }) {
  const vistas = useVistas();
  const { proyecto, elegidos } = useVisor();
  const e = proyecto.estado!;
  const superficie = useRef<HTMLDivElement>(null);
  const cabecera = useRef<HTMLDivElement>(null);
  const [vista, setVista] = useState<Vista | null>(null);
  const [herramienta, setHerramienta] = useState<Herramienta>("elegir");
  const [modoMedir, setModoMedir] = useState<ModoMedir>("distancia");
  const [opciones, setOpciones] = useState(false);
  const [guardar, setGuardar] = useState(false);
  const botonOpciones = useRef<HTMLButtonElement>(null);
  const botonGuardar = useRef<HTMLButtonElement>(null);
  const camaras = useRef(v.camaras);
  camaras.current = v.camaras;
  const { poner, activar } = vistas;

  const tipo = v.tipo;
  useEffect(() => {
    if (!motor?.disponible || !superficie.current) return;
    const cam = camaras.current?.[tipo];
    const x = tipo === "3d" ? new Vista3D(motor.entorno, cam as never) : new Vista2D(motor.entorno, cam as never);
    if (x instanceof Vista2D) {
      x.margenes = tipo === "planta" ? MARGENES_PLANTA : MARGENES_ALZADO;
    }
    x.alActivar = () => activar(i);
    x.alCambiarCamara = (c) => poner(i, { camaras: { ...camaras.current, [tipo]: c } });
    motor.poner(i, x, superficie.current);
    setVista(x);
    return () => {
      motor.quitar(i);
      setVista(null);
    };
    // Al abrir una vista guardada (`salto`), la vista se rehace con su cámara
  }, [motor, tipo, i, poner, activar, v.salto]);

  useEffect(() => {
    if (vista) vista.herramienta = herramienta;
    if (vista instanceof Vista2D || vista instanceof Vista3D) vista.ponerMedir(herramienta === "medir" ? modoMedir : null);
  }, [vista, herramienta, modoMedir]);

  // Medir: Intro termina, Retroceso quita el último punto, Esc borra lo medido o, sin nada, vuelve a
  // Elegir. Antes que los atajos de la página (la fase de captura), sólo en la vista activa
  const activaAqui = !varias || vistas.activa === i;
  useEffect(() => {
    if (herramienta !== "medir" || !activaAqui) return;
    const f = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" && ev.key !== "Enter" && ev.key !== "Backspace") return;
      const t = ev.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if ((vista instanceof Vista2D || vista instanceof Vista3D) && vista.teclaMedir(ev.key)) repintarVistas();
      else if (ev.key === "Escape") setHerramienta("elegir");
      else return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
    };
    window.addEventListener("keydown", f, true);
    return () => window.removeEventListener("keydown", f, true);
  }, [herramienta, activaAqui, vista]);

  const alternarMedir = (m: ModoMedir) => {
    if (herramienta === "medir" && modoMedir === m) return setHerramienta("elegir");
    setModoMedir(m);
    setHerramienta("medir");
  };

  // El fondo: en Resultados (las fuentes con una cabecera de resultados o la malla), más tenue
  const rejilla = v.rejilla !== false;
  const tenue = !!(fuentes.cabecera3D || fuentes.malla);
  useEffect(() => vista?.ponerFondo(rejilla, tenue), [vista, rejilla, tenue]);

  // El encuadre completo deja sitio a la leyenda (plegada con varias vistas). Un alzado propio (el muro
  // desarrollado) llena la vista: deja sitio también a la cabecera, que en una vista estrecha ocupa
  // varias líneas, y a las cotas que rotula a su izquierda
  const alzadoPropio = tipo === "alzado" && !!fuentes.alzadoPropio;
  useEffect(() => {
    if (!(vista instanceof Vista2D)) return;
    const base = tipo === "planta" ? MARGENES_PLANTA : MARGENES_ALZADO;
    const poner = () => {
      const c = alzadoPropio ? cabecera.current : null;
      const arriba = Math.max(base.arriba, c ? c.offsetTop + c.offsetHeight + 12 : 0);
      const m = { ...base, arriba, der: varias ? 132 : 220, ...(alzadoPropio ? { izq: 72 } : {}) };
      const cambia = m.arriba !== vista.margenes.arriba || m.izq !== vista.margenes.izq;
      vista.margenes = m;
      if (cambia && vista.ajustada && !vista.dibujando) vista.encuadrar();
    };
    poner();
    if (!alzadoPropio || !cabecera.current || typeof ResizeObserver === "undefined") return;
    const o = new ResizeObserver(poner);
    o.observe(cabecera.current);
    return () => o.disconnect();
  }, [vista, tipo, varias, alzadoPropio]);

  const ids = useMemo(() => new Set(elegidos), [elegidos]);
  useEffect(() => {
    if (vista instanceof Vista2D || vista instanceof Vista3D) vista.ponerElegidos(ids);
  }, [vista, ids]);

  // En 3D, la planta aislada es la suya (`planta3d`), y puede no ser ninguna (es lo de por defecto)
  const pv = tipo === "3d" ? (v.planta3d ?? null) : v.planta;
  const planta = e.plantas.some((p) => p.id === pv) ? pv! : tipo === "3d" ? null : (e.plantas[0]?.id ?? null);
  // R-30 (M-28): sin eje, el primer alzado va por el primer eje y el segundo por el primero de la otra
  // dirección (en 2×2 salían dos alzados iguales del eje A)
  const eje = e.ejes.some((x) => x.id === v.eje) ? v.eje! : ejePorDefecto(e.ejes, vistas.vistas.slice(0, i).filter((x) => x.tipo === "alzado").length);
  // El icono de los ejes y el cursor del alzado: X o Y si su eje va según una de ellas
  const geoEje = tipo === "alzado" ? e.ejes.find((x) => x.id === eje) : undefined;
  const claveEje = geoEje ? `${geoEje.desde.join(",")};${geoEje.hasta.join(",")}` : "";
  useEffect(() => {
    if (!(vista instanceof Vista2D) || tipo !== "alzado") return;
    const c = geoEje ? ejesAlzado(geoEje) : null;
    vista.nombresEjes = c ? c.nombres : ["u", "z"];
    vista.coordU = c ? c.coord : null;
    vista.repintar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vista, tipo, claveEje]);
  // Las uniones de los extremos, en las coordenadas de esta vista: las de su planta, las de su plano o todas
  const uni = fuentes.uniones;
  const profUniones = (v.profundidad ?? 0.5) + HOLGURA_UNIONES;
  useEffect(() => {
    if (!(vista instanceof Vista2D || vista instanceof Vista3D)) return;
    if (!uni) return vista.ponerUniones(null);
    const base = { activa: uni.activa, ...(uni.alClic ? { alClic: uni.alClic } : {}) };
    if (vista instanceof Vista3D) return vista.ponerUniones({ ...base, marcas: uni.marcas.map((m) => ({ p: m.p, hacia: m.hacia, marca: m })) });
    if (tipo === "planta") return vista.ponerUniones({ ...base, marcas: uni.marcas.filter((m) => planta !== null && m.plantas.includes(planta)).map((m) => ({ p: [m.p[0], m.p[1]] as Vec2, hacia: [m.hacia[0], m.hacia[1]] as Vec2, marca: m })) });
    if (!geoEje) return vista.ponerUniones(null);
    const [a, b] = [geoEje.desde, geoEje.hasta];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L] as const;
    const u = (q: readonly number[]) => (q[0]! - a[0]) * d[0] + (q[1]! - a[1]) * d[1];
    const w = (q: readonly number[]) => Math.abs(-(q[0]! - a[0]) * d[1] + (q[1]! - a[1]) * d[0]);
    vista.ponerUniones({ ...base, marcas: uni.marcas.filter((m) => w(m.p) <= profUniones && w(m.hacia) <= profUniones).map((m) => ({ p: [u(m.p), m.p[2]] as Vec2, hacia: [u(m.hacia), m.hacia[2]] as Vec2, marca: m })) });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- el eje, por su clave
  }, [vista, uni, tipo, planta, claveEje, profUniones]);
  const modoAlzado = modoAlzadoVisto(v.modoAlzado, !!fuentes.cabecera3D, e.compila);
  const vv = useMemo(() => ({ ...v, planta, eje, modoAlzado }), [v, planta, eje, modoAlzado]);
  const clavesElegibles = fuentes.elegibles?.join(",") ?? "";
  const celda = useMemo(() => ({ i, varias, v: vv, vista, ...(clavesElegibles ? { elegibles: clavesElegibles.split(",") as TipoElegible[] } : {}) }), [i, varias, vv, vista, clavesElegibles]);
  const fuera = fuentes.herramientaFuera?.(tipo) ?? null;
  const noSeDibuja = <NoSeDibuja fuentes={fuentes} tipo={tipo} onTipo={(t) => poner(i, { tipo: t })} />;

  const contenido = tipo === "planta" ? (fuentes.planta?.(vv, i) ?? <FuenteEscena fuente={planta ? { tipo: "planta", planta, vista: { vista: "modelo" } } : null} />) : tipo === "alzado" ? (fuentes.alzado?.(vv, i) ?? <FuenteEscena fuente={eje ? { tipo: "alzado", plano: planoAlzado(eje, vv) } : null} />) : (fuentes.tresD?.(vv, i) ?? <Fuente3DModelo />);

  return (
    <div className="celda" data-activa={activa} data-tipo={tipo} data-vista={i}>
      <div ref={superficie} className="celda-superficie" style={{ cursor: herramienta === "elegir" || herramienta === "medir" ? "crosshair" : "grab" }} aria-label={tipo === "planta" ? `Planta ${planta ?? ""}` : tipo === "alzado" ? `Alzado del eje ${eje ?? ""}` : "Edificio en 3D"} role="img" />
      <div ref={cabecera} className="vista-cab">
        <Desplegable
          etiqueta="Tipo de vista"
          valor={tipo}
          onCambio={(t) => poner(i, { tipo: t })}
          opciones={(["planta", "alzado", "3d"] as const).map((t) => ({ id: t, nombre: NOMBRE_TIPO[t], title: t === "alzado" && !e.ejes.length ? "El alzado va por un eje de replanteo, y aún no hay ninguno" : undefined }))}
        />
        {tipo === "planta" && (
          <>
            <SelectorPlanta estado={e} planta={planta} onPlanta={(p) => p && poner(i, { planta: p })} />
            {fuentes.planta || !fuentes.dibuja ? fuentes.cabeceraPlanta?.(vv, i) : noSeDibuja}
            {planta && !fuentes.plantilla?.(planta) && fuentes.verPlantillaAqui && (() => {
              const otra = fuentes.plantillaEnOtras?.(planta);
              return otra ? (
                <span className="chip seg-chip" data-plantilla-otras="">
                  <button type="button" title={`Ver aquí: la plantilla DXF «${otra.nombre}», también en ${planta}`} onClick={() => fuentes.verPlantillaAqui!(planta, otra.nombre)}>
                    DXF en {otra.plantas.length > 2 ? `${otra.plantas.length} plantas` : otra.plantas.join(", ")} · Ver aquí
                  </button>
                </span>
              ) : null;
            })()}
            {fuentes.malla && e.calculado && (
              <span className="chip seg-chip">
                <button type="button" data-on={!!v.malla} aria-pressed={!!v.malla} title="Dibujar la malla de la planta (las láminas y los nudos de las vigas) encima del resultado" onClick={() => poner(i, { malla: !v.malla })}>
                  Malla
                </button>
              </span>
            )}
          </>
        )}
        {tipo === "alzado" && eje && !fuentes.alzadoPropio && (
          <SelectorEje ejes={e.ejes} eje={eje} onEje={(x) => poner(i, { eje: x })} />
        )}
        {tipo === "alzado" && eje && !fuentes.alzadoPropio && (
          <Desplegable
            etiqueta="Profundidad del alzado"
            prefijo={<span className="text-text-secondary">±</span>}
            valor={String(v.profundidad ?? PROFUNDIDAD_POR_DEFECTO)}
            onCambio={(x) => poner(i, { profundidad: Number(x) })}
            opciones={PROFUNDIDADES.map((d) => ({ id: String(d), nombre: `${String(d).replace(".", ",")} m`, title: "Lo que se ve a cada lado del plano del alzado" }))}
          />
        )}
        {tipo === "alzado" && eje && !fuentes.alzadoPropio && (
          <Desplegable
            etiqueta="Modo del alzado"
            valor={modoAlzado}
            onCambio={(m) => poner(i, { modoAlzado: m })}
            opciones={MODOS_ALZADO.map((m) => ({ id: m.id, nombre: m.nombre, disabled: m.id === "analitico" && !e.compila, title: m.id === "analitico" && !e.compila ? (e.compilando ? "Compilando…" : "El modelo no compila") : m.title }))}
          />
        )}
        {tipo === "alzado" && (eje || fuentes.alzadoPropio) && fuentes.cabeceraAlzado?.(vv, i)}
        {/* R-30 y VC1: en un modo que no se dibuja en alzado, decirlo (se veía el modelo solo, sin explicación) */}
        {tipo === "alzado" && eje && noSeDibuja}
        {/* VC6: lo aislado y lo oculto también en planta y alzado (H, Ctrl+H, Mayús+H) */}
        {tipo !== "3d" && filtroObjetos(v) && <ChipsFiltro filtro={filtroObjetos(v)} onCambio={(f) => poner(i, { filtro: { ...v.filtro, aislados: f.aislados ?? null, ocultos: f.ocultos ?? [] } })} />}
        {tipo === "3d" && (
          <>
            <Desplegable
              etiqueta="Modo del 3D"
              valor={modo3dVisto(v.modo3d, !!fuentes.cabecera3D, fuentes.barras3D)}
              onCambio={(m) => poner(i, { modo3d: m })}
              opciones={MODOS_3D.map((m) => ({
                id: m.id,
                nombre: m.nombre,
                disabled: (m.id === "analitico" && !e.compila) || (m.id === "solido" && (!!fuentes.cabecera3D || !!fuentes.barras3D)),
                title: m.id === "analitico" && !e.compila ? (e.compilando ? "Compilando…" : "El modelo no compila") : m.id === "solido" && fuentes.barras3D ? "El sólido taparía las barras: el translúcido las deja ver" : m.id === "solido" && fuentes.cabecera3D ? "En Resultados, el sólido taparía los resultados: el translúcido lo deja ver detrás" : m.title,
              }))}
            />
            <SelectorPlanta estado={e} planta={planta} onPlanta={(p) => poner(i, { planta3d: p })} ninguna={fuentes.cabecera3D ? "Todas las plantas" : "Sin resaltar"} />
            {fuentes.tresD || !fuentes.dibuja ? (fuentes.cabecera3D?.(vv, i) ?? fuentes.cabecera3DModelo?.(vv, i)) : noSeDibuja}
            <ChipsFiltro filtro={v.filtro} onCambio={(f) => poner(i, { filtro: f })} />
          </>
        )}
        {fuera && (tipo !== "alzado" || eje) && (
          <Chip title="Las herramientas de dibujo van en la vista que las admite; en ésta, un clic elige">
            <span data-herramienta-fuera="">{fuera}</span>
          </Chip>
        )}
      </div>
      {/* UI2-33: la barra de la vista, por grupos: los enganches (planta); cómo se mueve el ratón y
          encuadrar; lo que se ve; medir; y las vistas guardadas */}
      <div className="vista-barra" role="toolbar" aria-label="Barra de la vista">
        {tipo === "planta" && fuentes.enganches && (
          <>
            {fuentes.enganches()}
            <span className="vista-barra-sep" aria-hidden="true" />
          </>
        )}
        <div className="vista-barra-grupo" role="group" aria-label="Ratón y encuadre">
          <button type="button" className="ib" data-on={herramienta === "elegir"} aria-pressed={herramienta === "elegir"} title="Elegir: clic y ventana (Esc suelta)" aria-label="Elegir" onClick={() => setHerramienta("elegir")}>
            <MousePointer2 size={15} />
          </button>
          <button type="button" className="ib" data-on={herramienta === "desplazar"} aria-pressed={herramienta === "desplazar"} title="Desplazar con el botón izquierdo (siempre: botón central o derecho)" aria-label="Desplazar" onClick={() => setHerramienta("desplazar")}>
            <Hand size={15} />
          </button>
          {tipo === "3d" && (
            <button type="button" className="ib" data-on={herramienta === "orbitar"} aria-pressed={herramienta === "orbitar"} title="Orbitar con el botón izquierdo (siempre: Mayús y botón central o derecho)" aria-label="Orbitar" onClick={() => setHerramienta("orbitar")}>
              <Rotate3d size={15} />
            </button>
          )}
          <button type="button" className="ib" title="Encuadrar (F)" aria-label="Encuadrar" onClick={() => vista?.encuadrar()}>
            <Maximize size={15} />
          </button>
        </div>
        <span className="vista-barra-sep" aria-hidden="true" />
        <div className="vista-barra-grupo" role="group" aria-label="Lo que se ve">
          <button type="button" className="ib" data-on={rejilla} aria-pressed={rejilla} title="Rejilla y ejes del origen (F7)" aria-label="Rejilla" onClick={() => poner(i, { rejilla: !rejilla })}>
            <Grid3x3 size={15} />
          </button>
          {tipo !== "3d" && (
            <button type="button" className="ib" data-on={v.ejes !== false} aria-pressed={v.ejes !== false} title="Ejes de replanteo y sus cotas" aria-label="Ver los ejes" onClick={() => poner(i, { ejes: v.ejes === false })}>
              <IcEjes size={15} />
            </button>
          )}
          {tipo === "planta" && planta && fuentes.plantilla?.(planta) && (
            <button type="button" className="ib" data-on={v.plantilla !== false} aria-pressed={v.plantilla !== false} title="Plantilla DXF: verla y enganchar a ella" aria-label="Ver la plantilla DXF" onClick={() => poner(i, { plantilla: v.plantilla === false })}>
              <FileImage size={15} />
            </button>
          )}
          {tipo === "3d" && (
            <>
              <button type="button" className="ib" data-on={v.proyeccion === "ortografica"} aria-pressed={v.proyeccion === "ortografica"} title={v.proyeccion === "perspectiva" ? "Pasar a ortográfica" : "Pasar a perspectiva"} aria-label="Ortográfica" onClick={() => poner(i, { proyeccion: v.proyeccion === "perspectiva" ? "ortografica" : "perspectiva" })}>
                {v.proyeccion === "perspectiva" ? <Move3d size={15} /> : <Box size={15} />}
              </button>
              <button
                type="button"
                className="ib"
                data-on={!!v.filtro?.caja}
                aria-pressed={!!v.filtro?.caja}
                title={v.filtro?.caja ? "Quitar la caja de sección" : "Caja de sección: empieza en lo elegido (o en todo) y se mueve arrastrando las asas de sus caras"}
                aria-label="Caja de sección"
                onClick={() => {
                  const caja = v.filtro?.caja ? null : vista instanceof Vista3D ? vista.cajaPropuesta(new Set(elegidos)) : null;
                  poner(i, { filtro: { ...v.filtro, caja } });
                }}
              >
                <BoxSelect size={15} />
              </button>
              <button ref={botonOpciones} type="button" className="ib" data-on={opciones} aria-expanded={opciones} title="Opciones de la vista: color, lo que se ve y las plantas" aria-label="Opciones de la vista" onClick={() => setOpciones((x) => !x)}>
                <SlidersHorizontal size={15} />
              </button>
            </>
          )}
        </div>
        <span className="vista-barra-sep" aria-hidden="true" />
        <div className="vista-barra-grupo" role="group" aria-label="Medir">
          <button type="button" className="ib" data-on={herramienta === "medir" && modoMedir === "distancia"} aria-pressed={herramienta === "medir" && modoMedir === "distancia"} title="Medir distancias: un clic en cada punto; Intro o doble clic termina. Esc borra" aria-label="Medir distancias" onClick={() => alternarMedir("distancia")}>
            <RulerDimensionLine size={15} />
          </button>
          <button type="button" className="ib" data-on={herramienta === "medir" && modoMedir === "area"} aria-pressed={herramienta === "medir" && modoMedir === "area"} title="Medir áreas: un clic en cada vértice; Intro o un clic en el primero lo cierra. Esc borra" aria-label="Medir áreas" onClick={() => alternarMedir("area")}>
            <Pentagon size={15} />
          </button>
        </div>
        <span className="vista-barra-sep" aria-hidden="true" />
        <button ref={botonGuardar} type="button" className="ib" data-on={guardar} aria-expanded={guardar} disabled={!proyecto.edicion && !proyecto.estado?.vistas?.length} title="Vistas guardadas: abrir una aquí o guardar esta con un nombre" aria-label="Guardar la vista" onClick={() => setGuardar((x) => !x)}>
          <BookmarkPlus size={15} />
        </button>
      </div>
      {tipo === "3d" && opciones && <OpcionesVista3D v={v} estado={e} onCambio={(c) => poner(i, c)} onCerrar={() => setOpciones(false)} boton={botonOpciones} />}
      {guardar && (
        <GuardarVista
          v={vv}
          camara={() => vista?.camara() ?? null}
          onAbrir={(g) => {
            activar(i);
            vistas.abrirGuardada(g);
            setGuardar(false);
          }}
          onCerrar={() => setGuardar(false)}
          boton={botonGuardar}
        />
      )}
      <ContextoCelda.Provider value={celda}>{contenido}</ContextoCelda.Provider>
      {tipo === "alzado" && !eje && (
        <div className="velo">
          <div style={{ pointerEvents: "auto" }}>
            <Aviso>
              El alzado se dibuja por un eje de replanteo, y el proyecto aún no tiene ninguno.
              {fuentes.dibujarEjes ? " Dibuja uno en la planta (dos clics por eje) o propónlos desde los pilares en Propiedades." : " Se dibujan en Modelo, con la herramienta Ejes."}
              {fuentes.dibujarEjes && (
                <div className="mt-2">
                  <button
                    type="button"
                    className="btn btn-p"
                    onClick={() => {
                      poner(i, { tipo: "planta" });
                      fuentes.dibujarEjes!();
                    }}
                  >
                    Dibujar ejes
                  </button>
                </div>
              )}
            </Aviso>
          </div>
        </div>
      )}
      {motor && !motor.disponible && (
        <div className="velo">
          <Aviso tono="warn">Este navegador no puede dibujar con WebGL: las vistas no se ven. Las tablas, los diagnósticos y los resultados por pieza siguen funcionando.</Aviso>
        </div>
      )}
    </div>
  );
}

/**
 * El modo con que se pinta un 3D: en Resultados (las vistas con cabecera de resultados), el sólido
 * pasa a alámbrico, como en SAP2000 y ETABS; el translúcido, si se pide, da el contexto detrás. Con las
 * barras del armado (`barras`), el sólido pasa a translúcido.
 */
export function modo3dVisto(modo: Modo3D, resultados: boolean, barras = false): Modo3D {
  return modo !== "solido" ? modo : barras ? "translucido" : resultados ? "alambrico" : modo;
}

const NOMBRE_TIPO: Record<TipoVista, string> = { planta: "Planta", alzado: "Alzado", "3d": "3D" };

const MODOS_3D: { id: Modo3D; nombre: string; title: string }[] = [
  { id: "solido", nombre: "Sólido", title: "Las secciones extruidas, con sus aristas" },
  { id: "translucido", nombre: "Translúcido", title: "El sólido al 35 %, con los ejes encima: para ver lo de dentro" },
  { id: "alambrico", nombre: "Alámbrico", title: "Los ejes de las barras y los contornos de las losas y los muros" },
  { id: "analitico", nombre: "Analítico", title: "El modelo que se calcula: barras y láminas" },
];

/**
 * El modo con que se pinta un alzado: el elegido o, sin elegir, el sólido (en Resultados, el
 * alámbrico, como el 3D). El analítico, sólo si compila; si no, el alámbrico.
 */
export function modoAlzadoVisto(modo: ModoAlzado | undefined, resultados: boolean, compila: boolean): ModoAlzado {
  const m = modo ?? (resultados ? "alambrico" : "solido");
  return m === "analitico" && !compila ? "alambrico" : m;
}

const MODOS_ALZADO: { id: ModoAlzado; nombre: string; title: string }[] = [
  { id: "solido", nombre: "Sólido", title: "Las piezas con su canto y su ancho" },
  { id: "alambrico", nombre: "Alámbrico", title: "Los ejes de las piezas: los pilares por el de su sección, las vigas y las losas en la cota de su planta" },
  { id: "analitico", nombre: "Analítico", title: "El modelo que se calcula: barras con sus zonas rígidas y articulaciones, nudos, láminas cortadas y enlaces rígidos" },
];

/** ±d de un alzado (I3). */
const PROFUNDIDADES = [0.25, 0.5, 1, 2, 5];
const PROFUNDIDAD_POR_DEFECTO = 0.5;

/** El plano del alzado de una vista: su eje y, si no es la de por defecto, su profundidad. */
export function planoAlzado(eje: string, v: EstadoVista): { eje: string; profundidad?: number; modo?: ModoAlzado } {
  return { eje, ...(v.profundidad !== undefined && v.profundidad !== PROFUNDIDAD_POR_DEFECTO ? { profundidad: v.profundidad } : {}), ...(v.modoAlzado && v.modoAlzado !== "solido" ? { modo: v.modoAlzado } : {}) };
}

const NOMBRE_FILTRO: Record<TipoFiltro, string> = { pilar: "Pilares", viga: "Vigas", barra: "Barras", losa: "Losas", pano: "Unidireccionales", muro: "Muros", escalera: "Escaleras", apoyo: "Apoyos", zapata: "Zapatas" };

/** VC6: lo que una planta o un alzado toman del filtro de la vista: lo aislado y lo oculto (lo demás es del 3D). */
export function filtroObjetos(v: EstadoVista | undefined): FiltroVista | undefined {
  const f = v?.filtro;
  if (!f || (!f.aislados && !f.ocultos?.length)) return undefined;
  return { ...(f.aislados ? { aislados: f.aislados } : {}), ...(f.ocultos?.length ? { ocultos: f.ocultos } : {}) };
}

/** Lo que filtra un 3D, en chips que lo quitan con un clic (I3). */
function ChipsFiltro({ filtro, onCambio }: { filtro: FiltroVista | undefined; onCambio: (f: FiltroVista) => void }) {
  if (!filtro) return null;
  const chips: { texto: string; title: string; sin: FiltroVista }[] = [];
  if (filtro.desde || filtro.hasta) chips.push({ texto: `Plantas ${filtro.desde ?? "abajo"} → ${filtro.hasta ?? "arriba"}`, title: "Sólo esas plantas (los tramos de pilares y muros, por la planta de su cabeza)", sin: { ...filtro, desde: null, hasta: null } });
  if (filtro.sinTipos?.length) chips.push({ texto: `Sin ${filtro.sinTipos.map((t) => NOMBRE_FILTRO[t].toLowerCase()).join(", ")}`, title: "Tipos de objeto que no se ven", sin: { ...filtro, sinTipos: [] } });
  if (filtro.aislados) chips.push({ texto: `Aislados: ${filtro.aislados.length}`, title: `Sólo se ven ${filtro.aislados.slice(0, 12).join(", ")}${filtro.aislados.length > 12 ? "…" : ""} (H)`, sin: { ...filtro, aislados: null } });
  if (filtro.ocultos?.length) chips.push({ texto: `Ocultos: ${filtro.ocultos.length}`, title: `No se ven ${filtro.ocultos.slice(0, 12).join(", ")}${filtro.ocultos.length > 12 ? "…" : ""} (Ctrl+H)`, sin: { ...filtro, ocultos: [] } });
  if (filtro.caja) chips.push({ texto: "Caja de sección", title: "Recorta lo que se ve; se mueve con las asas de sus caras", sin: { ...filtro, caja: null } });
  return (
    <>
      {chips.map((c) => (
        <span key={c.texto} className="chip chip-filtro" data-acento title={c.title}>
          <span>{c.texto}</span>
          <button type="button" className="ib-chip" aria-label={`Quitar: ${c.texto}`} onClick={() => onCambio(c.sin)}>
            <X size={13} />
          </button>
        </span>
      ))}
    </>
  );
}

/**
 * Las vistas guardadas desde la barra de la celda (I3): abrir una en esta celda (en cualquier
 * espacio; el navegador sólo las lista en Modelo y Cargas) o guardar esta con un nombre, una
 * operación del editor que se deshace.
 */
function GuardarVista({ v, camara, onAbrir, onCerrar, boton }: { v: EstadoVista; camara: () => unknown; onAbrir: (g: VistaGuardada) => void; onCerrar: () => void; boton: React.RefObject<HTMLButtonElement | null> }) {
  const { proyecto } = useVisor();
  const caja = useRef<HTMLDivElement>(null);
  useDesplegado(true, onCerrar, [caja], boton);
  const ed = proyecto.edicion;
  const actuales = ed?.proyecto.vistas ?? proyecto.estado?.vistas ?? [];
  const [nombre, setNombre] = useState(() => {
    let n = actuales.length + 1;
    while (actuales.some((x) => x.nombre === `Vista ${n}`)) n++;
    return `Vista ${n}`;
  });
  const limpio = nombre.trim();
  const existe = actuales.some((x) => x.nombre === limpio);
  const hacer = () => {
    if (!ed || !limpio) return;
    const g = aGuardada(v, limpio, camara());
    ed.editar({ op: "vistas", vistas: existe ? actuales.map((x) => (x.nombre === limpio ? g : x)) : [...actuales, g] }, `${existe ? "Sustituir" : "Guardar"} la vista «${limpio}»`);
    onCerrar();
  };
  return (
    <div ref={caja} className="opciones-vista" role="group" aria-label="Guardar la vista">
      <div className="flex items-center justify-between">
        <span className="font-semibold">Vistas guardadas</span>
        <button type="button" className="ib-chip" aria-label="Cerrar" onClick={onCerrar}>
          <X size={14} />
        </button>
      </div>
      {actuales.length > 0 && (
        <div className="mt-1 flex flex-col">
          {actuales.map((g) => (
            <button key={g.nombre} type="button" className="arbol-fila" title={`Abrir «${g.nombre}» en esta vista`} onClick={() => onAbrir(g)}>
              <span className="truncate">{g.nombre}</span>
              <span className="n">{NOMBRE_TIPO[g.tipo]}</span>
            </button>
          ))}
        </div>
      )}
      {ed && (
        <>
          <span className="mt-2 block font-semibold">Guardar esta</span>
          <label className="mt-1">
            <input className="sel w-full" aria-label="Nombre de la vista" value={nombre} autoFocus onChange={(x) => setNombre(x.target.value)} onKeyDown={(x) => x.key === "Enter" && hacer()} />
          </label>
          <p className="mt-1 text-[11px] leading-snug text-text-muted">Con su tipo, su planta o su eje, su modo, su cámara y sus filtros. Se guarda en el proyecto (no cambia la huella; al disco, al guardar el proyecto) y se abre desde aquí o desde el navegador.</p>
          <div className="mt-2 flex items-center gap-2">
            <button type="button" className="btn" disabled={!limpio} onClick={hacer}>
              {existe ? "Sustituir" : "Guardar"}
            </button>
            {existe && <span className="text-[11px] text-state-warn">Ya hay una con ese nombre</span>}
          </div>
        </>
      )}
    </div>
  );
}

/** Las opciones de un 3D (I3): el color del sólido, los tipos que se ven y el rango de plantas. */
function OpcionesVista3D({ v, estado, onCambio, onCerrar, boton }: { v: EstadoVista; estado: EstadoSesion; onCambio: (c: Partial<EstadoVista>) => void; onCerrar: () => void; boton: React.RefObject<HTMLButtonElement | null> }) {
  const caja = useRef<HTMLDivElement>(null);
  useDesplegado(true, onCerrar, [caja], boton);
  const f = v.filtro ?? {};
  const set = (c: Partial<FiltroVista>) => onCambio({ filtro: { ...f, ...c } });
  const sin = new Set(f.sinTipos ?? []);
  const color = v.color3d ?? "tipo";
  const plantas = estado.plantas;
  return (
    <div ref={caja} className="opciones-vista" role="group" aria-label="Opciones de la vista">
      <div className="flex items-center justify-between">
        <span className="font-semibold">Opciones de la vista</span>
        <button type="button" className="ib-chip" aria-label="Cerrar las opciones" onClick={onCerrar}>
          <X size={14} />
        </button>
      </div>
      <fieldset>
        <legend>Color del sólido</legend>
        {(
          [
            ["tipo", "Por tipo de pieza"],
            ["material", "Por material"],
            ["seccion", "Por sección"],
            ["planta", "Por planta"],
          ] as [Color3D, string][]
        ).map(([id, nombre]) => (
          <label key={id}>
            <input type="radio" name={`color-${v.tipo}`} checked={color === id} onChange={() => onCambio({ color3d: id })} />
            {nombre}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>Se ven</legend>
        <div className="grid grid-cols-[auto_auto] justify-between gap-x-3">
          {TIPOS_FILTRO.map((t) => (
            <label key={t}>
              <input
                type="checkbox"
                checked={!sin.has(t)}
                onChange={(x) => {
                  const n = new Set(sin);
                  if (x.target.checked) n.delete(t);
                  else n.add(t);
                  set({ sinTipos: TIPOS_FILTRO.filter((y) => n.has(y)) });
                }}
              />
              {NOMBRE_FILTRO[t]}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Plantas</legend>
        <label>
          <span className="w-8">De</span>
          <select className="sel flex-1" aria-label="Planta de abajo" value={f.desde ?? ""} onChange={(x) => set({ desde: x.target.value || null })}>
            <option value="">la de abajo</option>
            {plantas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="w-8">a</span>
          <select className="sel flex-1" aria-label="Planta de arriba" value={f.hasta ?? ""} onChange={(x) => set({ hasta: x.target.value || null })}>
            <option value="">la de arriba</option>
            {plantas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      <div className="mt-2 flex items-center gap-2">
        <button type="button" className="btn" onClick={() => onCambio({ filtro: { caja: f.caja ?? null } })}>
          Mostrar todo
        </button>
      </div>
      <p className="mt-2 text-[11px] leading-snug text-text-muted">H aísla lo elegido (otra vez, lo suelta); Ctrl+H lo oculta; Mayús+H lo muestra todo. La caja de sección no se quita con ellos.</p>
    </div>
  );
}

// ─── Fuentes ────────────────────────────────────────────────────────────────────────────────────

interface PropsFuente2D {
  escena: EscenaPreparada | null;
  resaltado?: Eleccion | null;
  marcas?: Marca[];
  eventos?: Eventos2D;
  /** Algo que encima de la vista dice por qué no hay dibujo o que está cambiando. */
  aviso?: ReactNode;
  /** No hay nada que dibujar (falta elegir algo, y `aviso` lo dice): no se está cargando. */
  sinDibujo?: boolean;
  cargando?: boolean;
  leyenda?: boolean;
  formatoCursor?: (q: Vec2) => string;
  /** V2c: lo que dibuja con el ratón en una planta editable. */
  dibujo?: Dibujo2D | null;
  /** Una herramienta de dibujo activa: la vista no se mueve sola entre dos colocaciones. */
  dibujando?: boolean;
  /** V2c-4: la plantilla DXF de la planta. */
  plantilla?: GeometriaPlantilla | null;
  /** VC5: las líneas de la sonda del punto bajo el cursor quieto (las del 3D del mismo modo). */
  sonda?: ((o: PuntoSonda) => Promise<string[] | null> | string[] | null) | null;
  /** Lo que, si cambia, deja vieja la sonda (lo que se ve). */
  claveSonda?: string;
}

/** Una escena 2D en la vista de la celda. */
export function Fuente2D({ escena: escenaEntera, resaltado = null, marcas, eventos, aviso, cargando = false, sinDibujo = false, leyenda = true, formatoCursor, dibujo = null, dibujando = false, plantilla = null, sonda: textoSonda = null, claveSonda = "" }: PropsFuente2D) {
  const { vista, varias, v: estado } = useCelda();
  const v = vista instanceof Vista2D ? vista : null;
  // El botón «Ejes» de la barra de la vista
  const conEjes = estado.ejes !== false;
  // VC6: sin lo aislado fuera ni lo oculto
  const claveFiltro = JSON.stringify(filtroObjetos(estado) ?? null);
  const ve = useMemo(() => visibleConFiltro(JSON.parse(claveFiltro) as FiltroVista | null), [claveFiltro]);
  const escena = useMemo(() => {
    const e = escenaEntera && !conEjes ? sinEjes(escenaEntera) : escenaEntera;
    return e && ve ? filtrarObjetos(e, ve) : e;
  }, [escenaEntera, conEjes, ve]);
  // Lo elegido que no se ve, tampoco se resalta (como en el 3D)
  const resaltadoVisto = resaltado && ve && !resaltado.objetos.some(ve) ? null : resaltado;
  // Antes que la escena: lo que se acaba de dibujar no mueve la vista
  useLayoutEffect(() => {
    if (v) v.dibujando = dibujando;
  }, [v, dibujando]);
  useEffect(() => v?.ponerEscena(escena), [v, escena]);
  useEffect(() => v?.ponerPlantilla(plantilla), [v, plantilla]);
  useEffect(() => v?.ponerResaltado(resaltadoVisto), [v, resaltadoVisto]);
  useEffect(() => v?.ponerMarcas(marcas), [v, marcas]);
  // VC5: el valor bajo el cursor, como en el 3D
  const { alPasar, sonda } = useSonda2D(textoSonda, claveSonda);
  useEffect(() => v?.ponerSonda(sonda), [v, sonda]);
  useEffect(() => {
    if (!v) return;
    v.eventos = { ...(eventos ?? {}), ...(textoSonda ? { pasar: (p: Vec2 | null, radio: number) => alPasar(p ? { p, radio } : null) } : {}) };
    v.dibujo = dibujo;
    if (formatoCursor) v.formatoCursor = formatoCursor;
  });
  return (
    <>
      <Cargando si={cargando || (!escena && !sinDibujo) || !v} />
      {escena && leyenda && escena.leyenda.length > 0 && <Leyenda key={String(varias)} contenido={escena} abierta={!varias} />}
      {aviso && <div className="velo" style={sinDibujo ? { background: "none" } : undefined}>{aviso}</div>}
    </>
  );
}

/**
 * Lo que una escena del modelo hace con el ratón (en Modelo, en Cargas y en los alzados): un clic
 * elige (Ctrl+clic añade o quita), una ventana elige lo que cae en ella y un doble clic en un eje
 * abre su alzado.
 */
export function useEleccionEscena(fuente: FuenteEscena | null, elegibles?: readonly TipoElegible[]): { eventos: Eventos2D; resaltado: Eleccion | null } {
  const { proyecto, elegidos, setElegidos } = useVisor();
  const { abrirAlzado } = useVistas();
  const ejes = proyecto.estado?.ejes;
  const ultimo = useRef(elegidos);
  ultimo.current = elegidos;
  const cliente = proyecto.cliente;
  const soloClave = elegibles?.join(",") ?? "";
  // VC6: lo que no se ve no se elige
  const celdaFiltro = useContext(ContextoCelda);
  const claveFiltro = JSON.stringify(filtroObjetos(celdaFiltro?.v) ?? null);
  const anadir = useCallback(
    (ids: string[], ctrl: boolean) => {
      const ya = ultimo.current;
      if (!ctrl) return setElegidos(ids);
      // Ctrl: los que estaban se quitan; los nuevos se añaden (el último, principal)
      const quitar = new Set(ids.filter((x) => ya.includes(x)));
      setElegidos([...ya.filter((x) => !quitar.has(x)), ...ids.filter((x) => !quitar.has(x))]);
    },
    [setElegidos],
  );
  const eventos = useMemo<Eventos2D>(
    () => ({
      clic: async (p, radio, ctrl, doble) => {
        if (!cliente || !fuente) return;
        // C-12: con el cliente cerrado por una edición, el clic no hace nada (sin rechazo en la consola)
        const r = await sinObsoleto(cliente.pedir({ tipo: "elegir", fuente, punto: p, radio, ...(!ctrl && !doble && ultimo.current.length === 1 ? { tras: ultimo.current[0]! } : {}), ...(soloClave ? { elegibles: soloClave.split(",") as TipoElegible[] } : {}), ...(claveFiltro !== "null" ? { filtro: JSON.parse(claveFiltro) as FiltroVista } : {}) }));
        if (!r) return;
        const o = r.ok && r.valor ? (r.valor as Eleccion).objeto : null;
        if (doble && o && ejes?.some((x) => x.id === o)) return abrirAlzado(o);
        if (o) anadir([o], ctrl);
        else if (!ctrl) setElegidos([]);
      },
      ventana: async (caja, modo, ctrl) => {
        if (!cliente || !fuente) return;
        const r = await sinObsoleto(cliente.pedir({ tipo: "ventana", fuente, caja, modo, ...(soloClave ? { elegibles: soloClave.split(",") as TipoElegible[] } : {}), ...(claveFiltro !== "null" ? { filtro: JSON.parse(claveFiltro) as FiltroVista } : {}) }));
        if (!r) return;
        if (!r.ok) return;
        let ids = r.valor as string[];
        // P-25: en Cargas, la ventana coge sólo cargas, como sus herramientas (cogía también ejes y
        // pilares, y Propiedades dejaba editar sus datos); un clic sigue eligiendo una pieza
        const cargasModelo = fuente.tipo === "planta" && fuente.vista.vista === "cargas" ? proyecto.edicion?.proyecto.modelo.cargas : undefined;
        if (cargasModelo) {
          const sonCargas = new Set(cargasModelo.map((c) => c.id));
          ids = ids.filter((id) => sonCargas.has(id));
        }
        anadir(ids, ctrl);
      },
    }),
    [cliente, fuente, ejes, abrirAlzado, anadir, setElegidos, proyecto.edicion, soloClave, claveFiltro],
  );
  const pedido = usePedido(cliente, fuente && elegidos.length ? { tipo: "elegir", fuente, punto: null, radio: 0, objetos: elegidos } : null);
  const resaltado = pedido.datos && elegidos.includes(pedido.datos.objeto) ? pedido.datos : null;
  return { eventos, resaltado };
}

/**
 * Una escena del modelo (una planta en una vista, o un alzado), con elegir. Con `dibujando` (V2c, una
 * herramienta de dibujo activa) no se vela la planta mientras compila lo dibujado: se sigue dibujando.
 */
export function FuenteEscena({ fuente, dibujo = null, dibujando = false, plantilla = null, elegibles, sonda }: { fuente: FuenteEscena | null; dibujo?: Dibujo2D | null; dibujando?: boolean; plantilla?: GeometriaPlantilla | null; /** Sólo se eligen objetos de estos tipos (Comprobación: los de su pestaña). */ elegibles?: readonly TipoElegible[]; /** VC5: las líneas de lo que hay bajo el cursor quieto (`objetivo` del worker), las del 3D del mismo modo. */ sonda?: SondaObjetivo }) {
  const { proyecto } = useVisor();
  const ed = proyecto.edicion;
  // VC1: sin elegibles propios, los de la celda (los del modo, en los tres tipos de vista)
  const celda = useContext(ContextoCelda);
  elegibles ??= celda?.elegibles;
  // La clave estable: el objeto cambia en cada render
  const clave = JSON.stringify(fuente);
  const fu = useMemo(() => (clave === "null" ? null : (JSON.parse(clave) as FuenteEscena)), [clave]);
  const escena = usePedido(proyecto.cliente, fu ? (fu.tipo === "planta" ? { tipo: "escena", planta: fu.planta, vista: fu.vista } : { tipo: "alzado", plano: fu.plano, ...(fu.diagramas ? { diagramas: fu.diagramas } : {}), ...(fu.cargas ? { cargas: fu.cargas } : {}), ...(fu.reacciones ? { reacciones: fu.reacciones } : {}), ...(fu.deformada ? { deformada: fu.deformada } : {}), ...(fu.comprobacion ? { comprobacion: fu.comprobacion } : {}), ...(fu.pilares ? { pilares: fu.pilares } : {}), ...(fu.muros ? { muros: fu.muros } : {}), ...(fu.zapatas ? { zapatas: fu.zapatas } : {}), ...(fu.vigasCimentacion ? { vigasCimentacion: fu.vigasCimentacion } : {}), ...(fu.zapatasCombinadas ? { zapatasCombinadas: fu.zapatasCombinadas } : {}), ...(fu.zapatasCorridas ? { zapatasCorridas: fu.zapatasCorridas } : {}), ...(fu.encepados ? { encepados: fu.encepados } : {}) }) : null);
  const { eventos, resaltado } = useEleccionEscena(fu, elegibles);
  // Con resultados (los diagramas de un alzado), lo de una versión anterior no se enseña
  const resultados = fu?.tipo === "alzado" && (!!fu.diagramas || !!fu.deformada || !!fu.comprobacion || !!fu.pilares || !!fu.muros);
  // M-25: la planta del modelo o de las cargas sólo necesita el modelo físico (AL-4): tras editar
  // con Elegir (estirar, un pinzamiento, Propiedades) no se vela, como al dibujar; sale la nueva en
  // cuanto el worker la abre. Antes se atenuaba con lo de antes hasta entonces.
  const fisica = fu?.tipo === "planta" && (fu.vista.vista === "modelo" || fu.vista.vista === "cargas");
  const aviso = resultados && proyecto.desactualizado ? (
    <AvisoDesactualizado />
  ) : proyecto.desactualizado && ed?.pendiente ? (
    dibujando || fisica ? null : <Aviso tono="warn">Compilando la versión editada…</Aviso>
  ) : proyecto.desactualizado ? (
    <AvisoDesactualizado abriendo />
  ) : escena.diagnosticos ? (
    <Aviso tono="fail">{escena.diagnosticos.map((d) => d.mensaje).join(" ")}</Aviso>
  ) : !escena.datos && escena.cargando ? (
    <Aviso>{fu?.tipo === "alzado" && fu.diagramas ? "Preparando los diagramas…" : "Preparando la vista…"}</Aviso>
  ) : null;
  const textoSonda = useSondaObjetivo(fu, sonda, escena.datos);
  return <Fuente2D escena={resultados && proyecto.desactualizado ? null : escena.datos} resaltado={resaltado} eventos={eventos} aviso={aviso} cargando={escena.cargando} dibujo={dibujo} dibujando={dibujando} plantilla={plantilla} sonda={textoSonda} claveSonda={clave} />;
}

/** VC5: las líneas de la sonda de lo que hay bajo el cursor de una escena plana (con su escena, para leer su mapa). */
export type SondaObjetivo = (o: Objetivo2D, escena: EscenaPreparada | null) => Promise<string[] | null> | string[] | null;

/** VC5: la sonda de una escena plana: el worker dice qué hay bajo el cursor (`objetivo`) y la pantalla, sus líneas. */
export function useSondaObjetivo(fu: FuenteEscena | null, sonda: SondaObjetivo | undefined, escena: EscenaPreparada | null): ((o: PuntoSonda) => Promise<string[] | null>) | null {
  const { proyecto } = useVisor();
  const cliente = proyecto.cliente;
  const filtro = filtroObjetos(useContext(ContextoCelda)?.v);
  return useMemo(
    () =>
      cliente && fu && sonda && !proyecto.desactualizado
        ? async (o: PuntoSonda) => {
            const r = await sinObsoleto(cliente.pedir({ tipo: "objetivo", fuente: fu, punto: o.p, radio: o.radio, ...(filtro ? { filtro } : {}) }));
            const x = r?.ok ? (r.valor as Objetivo2D | null) : null;
            return x ? sonda(x, escena) : null;
          }
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- el filtro, por su contenido
    [cliente, fu, sonda, escena, proyecto.desactualizado, JSON.stringify(filtro ?? null)],
  );
}

/** Las vistas de planta de Modelo: la planta con lo que se dibuja (modelo, diagnósticos o malla). */
export function plantaVista(v: EstadoVista, calculado: boolean): VistaPlanta {
  return { vista: v.dibujo === "malla" && !calculado ? "modelo" : v.dibujo };
}

/** Lo que añade un 3D con resultados (I4): diagramas, isovalores, pilares o reacciones, su leyenda, su estado y lo que hay bajo el cursor. */
export interface Resultados3D {
  /** Las barras del armado, dentro del hormigón translúcido. */
  armaduras?: Armaduras3D | null;
  diagramas?: Diagramas3D | null;
  isovalores?: MallaIsovalores | null;
  pilares?: Pilares3D | null;
  reacciones?: Reacciones3D | null;
  leyenda?: ContenidoLeyenda | null;
  aviso?: ReactNode;
  cargando?: boolean;
  /** Lo que hay bajo el cursor quieto: quien lo recibe pide su consulta y da la sonda. */
  alPasar?: (o: Objetivo3D | null) => void;
  sonda?: Sonda | null;
}

/** La deformada de un 3D: desplazamientos (m), escala, extremos rotulados y si se anima. */
export interface Deformada3D {
  u: Float32Array;
  escala: number;
  extremos?: ExtremoDeformada[];
  animada?: boolean;
  /** La estructura sin deformar debajo (por defecto, sí). */
  original?: boolean;
}

interface PropsFuente3D extends Resultados3D {
  alambrico: Alambrico | null;
  /** Lo que dibuja en la vista (las cargas, en Cargas). */
  dibujo?: Dibujo3D | null;
  /** Las cargas de un caso (Cargas): no son resultados, así que el sólido sigue. */
  cargas?: Cargas3D | null;
  /** I3: el sólido, en sólido y translúcido. */
  solido?: Solido | null;
  analitico?: Geometria3D | null;
  deformada?: Deformada3D | null;
  /** Fuerza un modo (la deformada, sobre el analítico). */
  modo?: Modo3D;
  eventos?: Eventos3D;
  /** Sólo se eligen las piezas de estos tipos (`Vista3D.tiposElegibles`). */
  elegibles?: readonly string[];
  /** VC3: el color de cada triángulo del sólido por su clase (`Vista3D.ponerClasesSolido`). */
  clases?: { clase: Uint8Array; colores: readonly string[] } | null;
}

/** Un 3D en la vista de la celda. */
export function Fuente3D({ dibujo = null, alambrico, solido = null, analitico = null, deformada = null, modo, eventos, cargando = false, aviso, armaduras = null, diagramas = null, isovalores = null, pilares = null, reacciones = null, cargas = null, leyenda = null, alPasar, sonda = null, elegibles, clases = null }: PropsFuente3D) {
  const { vista, v, varias, i } = useCelda();
  const { poner } = useVistas();
  const x = vista instanceof Vista3D ? vista : null;
  useEffect(() => x?.ponerAlambrico(alambrico), [x, alambrico]);
  useEffect(() => x?.ponerSolido(solido), [x, solido]);
  useEffect(() => x?.ponerClasesSolido(clases?.clase ?? null, clases?.colores ?? null), [x, clases]);
  useEffect(() => x?.ponerFiltro(v.filtro), [x, v.filtro]);
  useEffect(() => x?.ponerColor(v.color3d ?? "tipo"), [x, v.color3d]);
  const filtro = useRef(v.filtro);
  filtro.current = v.filtro;
  useEffect(() => x?.ponerArmaduras(armaduras), [x, armaduras]);
  useEffect(() => x?.ponerDiagramas(diagramas), [x, diagramas]);
  useEffect(() => x?.ponerIsovalores(isovalores), [x, isovalores]);
  useEffect(() => x?.ponerPilares(pilares), [x, pilares]);
  useEffect(() => x?.ponerReacciones(reacciones), [x, reacciones]);
  useEffect(() => x?.ponerCargas(cargas), [x, cargas]);
  useEffect(() => x?.ponerAnalitico(analitico), [x, analitico]);
  useEffect(() => x?.ponerDeformada(deformada?.u ?? null, deformada?.escala ?? 1, deformada?.extremos), [x, deformada]);
  useEffect(() => x?.ponerAnimacion(!!deformada?.animada), [x, deformada?.animada]);
  useEffect(() => x?.ponerOriginal(deformada?.original !== false), [x, deformada?.original]);
  useEffect(() => x?.ponerModo(modo ?? v.modo3d), [x, modo, v.modo3d]);
  useEffect(() => x?.ponerProyeccion(v.proyeccion), [x, v.proyeccion]);
  useEffect(() => x?.ponerPlantaActiva(v.planta), [x, v.planta]);
  useEffect(() => x?.ponerSonda(sonda), [x, sonda]);
  useEffect(() => {
    if (!x) return;
    x.dibujo = dibujo;
    return () => {
      x.dibujo = null;
    };
  }, [x, dibujo]);
  const celda = useCelda();
  const clavesElegibles = (elegibles ?? celda.elegibles)?.join(",") ?? "";
  useEffect(() => {
    if (x) x.tiposElegibles = clavesElegibles ? new Set(clavesElegibles.split(",")) : null;
    return () => {
      if (x) x.tiposElegibles = null;
    };
  }, [x, clavesElegibles]);
  useEffect(() => {
    if (x) x.eventos = { ...(eventos ?? {}), ...(alPasar ? { pasar: alPasar } : {}), caja: (c) => poner(i, { filtro: { ...filtro.current, caja: c } }) };
  });
  return (
    <>
      <Cargando si={cargando || (!alambrico && !analitico) || !x} />
      {leyenda && leyenda.leyenda.length > 0 && <Leyenda key={String(varias)} contenido={leyenda} abierta={!varias} />}
      {aviso && <div className="velo">{aviso}</div>}
    </>
  );
}

/** El 3D del modelo: el alámbrico (y el analítico si se pide), con elegir; con resultados (I4) o con las cargas de un caso, encima. */
export function Fuente3DModelo({ deformada, modo, resultados, cargas, casetones, elegibles, clases, zapatas: zapatasDadas, vigasCimentacion: vigasDadas, zapatasCombinadas: combinadasDadas, zapatasCorridas: corridasDadas, encepados: encepadosDados, dibujo = null }: { /** EP3: y los encepados de micropilotes, con lo que hace falta para dibujarlos. */ encepados?: EncepadosDibujo; /** CO5-j: y sus vigas de cimentación, igual. */ vigasCimentacion?: Readonly<Record<string, unknown>>; /** ZC: y sus zapatas combinadas, igual. */ zapatasCombinadas?: ArmadoProyecto["zapatasCombinadas"]; /** MU5: y las zapatas corridas de los muros, igual. */ zapatasCorridas?: ArmadoProyecto["zapatasCorridas"]; /** Lo que dibuja en la vista (las cargas, en Cargas). */ dibujo?: Dibujo3D | null; deformada?: Deformada3D | null; modo?: Modo3D; resultados?: Resultados3D; cargas?: { datos: Cargas3D | null; aviso?: ReactNode; cargando?: boolean }; /** false: el sólido de los reticulares, sin sus casetones. */ casetones?: boolean; /** Sólo se eligen las piezas de estos tipos (Comprobación: las de su pestaña); lo de los diagramas, siempre. */ elegibles?: readonly string[]; /** VC3: el sólido, con cada parte del color de su clase (la comprobación), y su leyenda; no lo pasa a alámbrico. */ clases?: { clase: Uint8Array; colores: readonly string[]; leyenda: ContenidoLeyenda; cargando?: boolean; /** D1: líneas encima del sólido (los cercos de borde y las horquillas de los muros). */ diagramas?: Diagramas3D | null } | null; /** Las zapatas del sólido, si no son las del proyecto (Comprobación: las de su pedido de clases, que tienen que ser las mismas). */ zapatas?: ArmadoProyecto["zapatas"] }) {
  const { proyecto, elegidos, setElegidos } = useVisor();
  const { v } = useCelda();
  const e = proyecto.estado!;
  const alamb = usePedido(proyecto.cliente, { tipo: "alambrico" });
  // Con resultados, el sólido taparía lo pintado: pasa a alámbrico (`modo3dVisto`)
  const modoEf: Modo3D = modo ?? modo3dVisto(v.modo3d, !!resultados, resultados?.armaduras !== undefined);
  const quiereSolido = modoEf === "solido" || modoEf === "translucido";
  // CO5: con las zapatas del proyecto (fuera del modelo, en el pedido como el armado). Con las clases de
  // Comprobación, las mismas que su pedido: van triángulo a triángulo con este sólido
  const zapatas = zapatasDadas ?? proyecto.edicion?.proyecto.armado?.zapatas;
  const vigasCim = (vigasDadas ?? proyecto.edicion?.proyecto.armado?.vigasCimentacion) as NonNullable<NonNullable<typeof proyecto.edicion>["proyecto"]["armado"]>["vigasCimentacion"];
  const combinadas = combinadasDadas ?? proyecto.edicion?.proyecto.armado?.zapatasCombinadas;
  const corridas = corridasDadas ?? proyecto.edicion?.proyecto.armado?.zapatasCorridas;
  const encepados = encepadosDados ?? encepadosDibujo(proyecto.edicion?.proyecto.armado, proyecto.edicion?.proyecto.obra);
  const sol = usePedido(proyecto.cliente, quiereSolido ? { tipo: "solido", ...(casetones === false ? { casetones: false as const } : {}), ...(zapatas ? { zapatas } : {}), ...(vigasCim && Object.keys(vigasCim).length ? { vigasCimentacion: vigasCim } : {}), ...(combinadas && Object.keys(combinadas).length ? { zapatasCombinadas: combinadas as Record<string, NonNullable<typeof combinadas>[string]> } : {}), ...(corridas && Object.keys(corridas).length ? { zapatasCorridas: corridas as Record<string, NonNullable<typeof corridas>[string]> } : {}), ...(encepados ? { encepados } : {}) } : null);
  const quiereAnalitico = modoEf === "analitico" && e.compila;
  const geo = usePedido(proyecto.cliente, quiereAnalitico ? { tipo: "geometria" } : null);
  const ultimo = useRef(elegidos);
  ultimo.current = elegidos;
  const eventos = useMemo<Eventos3D>(
    () => ({
      elegir: (ids, ctrl) => {
        const ya = ultimo.current;
        if (!ctrl) return setElegidos(ids);
        const quitar = new Set(ids.filter((x) => ya.includes(x)));
        setElegidos([...ya.filter((x) => !quitar.has(x)), ...ids.filter((x) => !quitar.has(x))]);
      },
    }),
    [setElegidos],
  );
  return (
    <Fuente3D
      dibujo={dibujo}
      alambrico={alamb.datos}
      solido={quiereSolido ? sol.datos : null}
      analitico={quiereAnalitico ? geo.datos : null}
      deformada={deformada}
      modo={modoEf}
      eventos={eventos}
      {...(elegibles ? { elegibles } : {})}
      {...(cargas ? { cargas: cargas.datos, leyenda: cargas.datos, aviso: cargas.aviso } : {})}
      {...(clases ? { clases, leyenda: clases.leyenda, diagramas: clases.diagramas ?? null } : {})}
      {...resultados}
      cargando={alamb.cargando || (quiereSolido && sol.cargando) || (quiereAnalitico && geo.cargando) || !!resultados?.cargando || !!cargas?.cargando || !!clases?.cargando}
    />
  );
}

// ─── Leyenda ────────────────────────────────────────────────────────────────────────────────────

/**
 * Los trazos que sólo se dibujan sobre las bandas de un mapa (las isolíneas, oscuras): su muestra va
 * sobre `--color-muestra-linea`, que en el tema claro no se ve y en el oscuro es un gris neutro, donde
 * no se verían. No el color de una banda (D-25: se leía como otra banda).
 */
const SOBRE_BANDAS: ReadonlySet<Estilo> = new Set<Estilo>(["isolinea", "isolinea-cero"]);

/** Lo que enseña una leyenda: sus entradas y sus notas (las de una escena o las de un 3D con resultados). */
export interface ContenidoLeyenda {
  leyenda: readonly EntradaLeyenda[];
  /** AB: lo que dibuja, con su unidad. */
  tituloLeyenda?: string;
  notas: readonly string[];
}

/**
 * Lo primero de una entrada de la leyenda («Losa maciza (id y espesor)» → «Losa maciza»; UI-46: era
 * un párrafo encima del dibujo). Lo demás va en su título y en «Detalles»; un rango de un mapa
 * («-0,5 a 0») se queda entero.
 */
export function textoCorto(t0: string): string {
  const t = textoApp(t0);
  if (/^[-−+]?\d/.test(t)) return t;
  // UI2-10: «(Fx, Fy) (kN), la reacción…» es «(Fx, Fy)», no «(Fx»: un paréntesis inicial va entero
  const desde = t.startsWith("(") ? t.indexOf(")") + 1 : 0;
  const k = t.slice(desde).search(/ \(|; |, |\. |: /);
  return k > 0 || (k === 0 && desde > 0) ? t.slice(0, desde + k) : t;
}

function Leyenda({ contenido: escena, abierta }: { contenido: ContenidoLeyenda; abierta: boolean }) {
  const { theme: tema } = useTheme();
  // En un portátil empieza plegada, como con varias vistas
  const estrecha = useEstrecha(1600);
  const [ver, setVer] = useState(abierta && !estrecha);
  const [detalles, setDetalles] = useState(false);
  const recortadas = escena.leyenda.some((l) => textoCorto(l.texto) !== textoApp(l.texto));
  return (
    <div className="leyenda-vista scroll-hide" data-abierta={ver} data-detalles={detalles}>
      <button type="button" className="leyenda-cab" onClick={() => setVer((x) => !x)} aria-expanded={ver}>
        Leyenda <ChevronDown size={13} aria-hidden="true" className="giro" />
      </button>
      {ver && (
        <div className="px-2.5 pb-2">
          {escena.tituloLeyenda && (
            <div className="mb-1 text-[11px] font-medium text-text-primary" data-titulo-leyenda>
              {escena.tituloLeyenda}
            </div>
          )}
          {escena.leyenda.map((l, i) => {
            const p = l.estilo ? pintura(l.estilo, tema) : {};
            return (
              <div key={i} className="flex items-start gap-2 py-[2px] text-text-secondary" title={detalles ? undefined : textoApp(l.texto)}>
                <svg width={18} height={12} className="mt-[1px] shrink-0" aria-hidden="true">
                  {l.relleno || p.fill ? (
                    <>
                      <rect x={0.5} y={0.5} width={17} height={11} {...atributos({ ...p, sw: Math.min(p.sw ?? 1, 1.5) }, l.relleno && rellenoTema(l.relleno, tema))} />
                      {/* R-28: las bandas con un borde, para que las más oscuras no se pierdan en el fondo del panel */}
                      {l.relleno && <rect x={0.5} y={0.5} width={17} height={11} fill="none" stroke="var(--color-text-muted)" strokeOpacity={0.45} />}
                    </>
                  ) : (
                    <>
                      {l.estilo && SOBRE_BANDAS.has(l.estilo) && <rect x={0} y={2} width={18} height={8} rx={4} style={{ fill: "var(--color-muestra-linea)" }} />}
                      <path d="M0 6h18" {...atributos(p)} />
                    </>
                  )}
                </svg>
                {/* Mono sólo para los rangos de un mapa («-0,5 a 0»), no para las descripciones */}
                <span className={l.relleno && /^[-−+]?\d/.test(l.texto) ? "mono" : undefined}>{detalles ? textoApp(l.texto) : textoCorto(l.texto)}</span>
              </div>
            );
          })}
          {(recortadas || escena.notas.length > 0) && (
            <button type="button" className="leyenda-mas" onClick={() => setDetalles((x) => !x)} aria-expanded={detalles}>
              {detalles ? "Menos" : escena.notas.length ? `Detalles y ${escena.notas.length === 1 ? "una nota" : `${escena.notas.length} notas`}` : "Detalles"}
            </button>
          )}
          {detalles && escena.notas.length > 0 && (
            <div className="mt-1 border-t border-border-sub pt-1.5 text-[11px] leading-snug text-text-tertiary">
              {escena.notas.map((n, i) => (
                <p key={i} className="mt-1">
                  {textoApp(n)}
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
