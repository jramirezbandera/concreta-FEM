/**
 * Las vistas abiertas (I2, `docs/fem3d/interfaz.md` §5.4 y §14): la disposición (1, 1|1, 1/1 o 2×2)
 * y, de cada una de las cuatro, su tipo, su planta o su eje, su modo y su cámara. No cambian con el
 * espacio de trabajo. Se recuerdan en el navegador, por proyecto: es una comodidad de quien mira,
 * así que sin almacenamiento todo sigue funcionando.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { FiltroGuardado, VistaGuardada } from "../../../src/agente/proyecto.ts";
import type { ModoAlzado } from "../../../src/agente/render/alzado.ts";
import type { Camara2D } from "./vista2d.ts";
import type { CajaSeccion, Camara3D, Color3D, FiltroVista, Modo3D, Proyeccion } from "./vista3d.ts";

export type TipoVista = "planta" | "alzado" | "3d";
export type Disposicion = "1" | "1|1" | "1/1" | "2x2";
export type DibujoPlanta = "modelo" | "diagnosticos" | "malla";

export const DISPOSICIONES: { id: Disposicion; nombre: string; vistas: number; atajo: string }[] = [
  { id: "1", nombre: "Una vista", vistas: 1, atajo: "Ctrl+1" },
  { id: "1|1", nombre: "Dos, lado a lado", vistas: 2, atajo: "Ctrl+2" },
  { id: "1/1", nombre: "Dos, una encima de otra", vistas: 2, atajo: "Ctrl+3" },
  { id: "2x2", nombre: "Cuatro", vistas: 4, atajo: "Ctrl+4" },
];

export const vistasDe = (d: Disposicion): number => DISPOSICIONES.find((x) => x.id === d)!.vistas;

export interface EstadoVista {
  tipo: TipoVista;
  /** La planta que se ve en planta (y la del modo: el cuadro de la planta, etc.). */
  planta: string | null;
  /**
   * La planta que aísla o resalta el 3D; por defecto, ninguna (todas). Es aparte de la de la planta:
   * al pasar a 3D no se aísla la que se miraba en planta, y al volver a la planta se vuelve a ella.
   * Se quita al entrar en otro espacio o modo (`sinPlantas3D`).
   */
  planta3d?: string | null;
  /** El eje del alzado. */
  eje: string | null;
  /** Qué dibuja una planta en Modelo. */
  dibujo: DibujoPlanta;
  /** En Resultados, la malla de la planta encima del resultado. */
  malla?: boolean;
  /** La rejilla y los ejes del origen (`fondo.ts`); por defecto, sí. F7 la quita y la pone. */
  rejilla?: boolean;
  /** Los ejes de replanteo y sus cotas en planta y en alzado; por defecto, sí. */
  ejes?: boolean;
  /** V2c-4: la plantilla DXF de la planta (y sus enganches); por defecto, sí. */
  plantilla?: boolean;
  modo3d: Modo3D;
  proyeccion: Proyeccion;
  /** I3: el color del sólido. */
  color3d?: Color3D;
  /** I3: los filtros de un 3D (rango de plantas, tipos, aislados, ocultos y caja de sección). */
  filtro?: FiltroVista;
  /** I3: ±d de un alzado, m (por defecto, 0,5). */
  profundidad?: number;
  /** Cómo se dibuja un alzado; sin él, sólido (en Resultados, alámbrico: `modoAlzadoVisto`). */
  modoAlzado?: ModoAlzado;
  /** I3: sube al abrir una vista guardada, para que la celda rehaga su vista con la cámara guardada. */
  salto?: number;
  /** La cámara de cada tipo (al cambiar de tipo y volver, se recupera). */
  camaras?: { planta?: Camara2D; alzado?: Camara2D; "3d"?: Camara3D };
}

export interface EstadoVistas {
  disposicion: Disposicion;
  vistas: EstadoVista[];
  activa: number;
}

const base = (tipo: TipoVista): EstadoVista => ({ tipo, planta: null, eje: null, dibujo: "modelo", modo3d: "solido", proyeccion: "perspectiva" });

/** Por defecto: una planta; con cuatro, la planta, el 3D y dos alzados. */
export const POR_DEFECTO: EstadoVistas = { disposicion: "1", vistas: [base("planta"), base("3d"), base("alzado"), base("alzado")], activa: 0 };

const CLAVE = "fem-vistas";

function leer(proyecto: string): EstadoVistas | null {
  try {
    const t = localStorage.getItem(`${CLAVE}:${proyecto}`);
    const v = t ? (JSON.parse(t) as EstadoVistas) : null;
    if (!v || !Array.isArray(v.vistas) || v.vistas.length !== 4 || !DISPOSICIONES.some((d) => d.id === v.disposicion)) return null;
    return { ...v, activa: Math.max(0, Math.min(vistasDe(v.disposicion) - 1, v.activa | 0)), vistas: v.vistas.map((x) => ({ ...base(x.tipo), ...x })) };
  } catch {
    return null;
  }
}

function escribir(proyecto: string, v: EstadoVistas) {
  try {
    localStorage.setItem(`${CLAVE}:${proyecto}`, JSON.stringify(v));
  } catch {
    // sin almacenamiento: sólo se pierde el recuerdo
  }
}

export interface Vistas extends EstadoVistas {
  poner: (i: number, cambio: Partial<EstadoVista>) => void;
  setDisposicion: (d: Disposicion) => void;
  activar: (i: number) => void;
  /** Lleva la vista activa a un tipo (o, si hay otra de ese tipo, la activa). */
  irATipo: (t: TipoVista) => void;
  /** Abre el alzado de un eje: en la vista de alzado que haya o, si no, en una segunda vista. */
  abrirAlzado: (eje: string) => void;
  /** I3: deja la vista activa como una vista guardada (con su cámara). */
  abrirGuardada: (g: VistaGuardada) => void;
  /** Quita la planta aislada de los 3D (al entrar en otro espacio o modo). */
  sinPlantas3D: () => void;
}

/** Los filtros de una vista, sin lo vacío, para guardarlos (I3). */
function filtroAGuardar(f: FiltroVista | undefined): FiltroGuardado | undefined {
  if (!f) return undefined;
  const r: FiltroGuardado = {
    ...(f.desde ? { desde: f.desde } : {}),
    ...(f.hasta ? { hasta: f.hasta } : {}),
    ...(f.sinTipos?.length ? { sinTipos: [...f.sinTipos] } : {}),
    ...(f.aislados ? { aislados: [...f.aislados] } : {}),
    ...(f.ocultos?.length ? { ocultos: [...f.ocultos] } : {}),
    ...(f.caja ? { caja: [...f.caja] as FiltroGuardado["caja"] } : {}),
  };
  return Object.keys(r).length ? r : undefined;
}

/** Una vista como vista guardada (I3), con la cámara que tiene ahora. */
export function aGuardada(v: EstadoVista, nombre: string, camara: unknown): VistaGuardada {
  const filtro = v.tipo === "3d" ? filtroAGuardar(v.filtro) : undefined;
  const c = camara as Partial<Camara3D & Camara2D> | null;
  return {
    nombre,
    tipo: v.tipo,
    ...(v.tipo === "planta" && v.planta ? { planta: v.planta } : {}),
    ...(v.tipo === "3d" && v.planta3d ? { planta: v.planta3d } : {}),
    ...(v.eje && v.tipo === "alzado" ? { eje: v.eje } : {}),
    ...(v.tipo === "planta" ? { dibujo: v.dibujo } : {}),
    ...(v.tipo === "3d" ? { modo3d: v.modo3d, proyeccion: v.proyeccion, ...(v.color3d && v.color3d !== "tipo" ? { color3d: v.color3d } : {}) } : {}),
    ...(v.tipo === "alzado" && v.profundidad !== undefined ? { profundidad: v.profundidad } : {}),
    ...(v.tipo === "alzado" && v.modoAlzado ? { modoAlzado: v.modoAlzado } : {}),
    ...(v.tipo === "3d" && c?.C && c.T ? { camara3d: { C: [...c.C] as [number, number, number], T: [...c.T] as [number, number, number] } } : {}),
    ...(v.tipo !== "3d" && c?.escala !== undefined ? { camara2d: { cx: c.cx!, cy: c.cy!, escala: c.escala } } : {}),
    ...(filtro ? { filtro } : {}),
  };
}

/** Lo que una vista guardada cambia de una vista (I3). */
function desdeGuardada(v: EstadoVista, g: VistaGuardada): EstadoVista {
  const b = base(g.tipo);
  const cam = g.tipo === "3d" ? g.camara3d : g.camara2d;
  const f = g.filtro;
  return {
    ...v,
    tipo: g.tipo,
    planta: g.tipo === "3d" ? v.planta : (g.planta ?? v.planta),
    planta3d: g.tipo === "3d" ? (g.planta ?? null) : (v.planta3d ?? null),
    eje: g.eje ?? v.eje,
    dibujo: g.dibujo ?? b.dibujo,
    modo3d: g.modo3d ?? b.modo3d,
    proyeccion: g.proyeccion ?? b.proyeccion,
    color3d: g.color3d ?? "tipo",
    profundidad: g.profundidad,
    modoAlzado: g.modoAlzado,
    filtro: f ? { desde: f.desde ?? null, hasta: f.hasta ?? null, sinTipos: f.sinTipos ? [...f.sinTipos] : [], aislados: f.aislados ? [...f.aislados] : null, ocultos: f.ocultos ? [...f.ocultos] : [], caja: f.caja ? ([...f.caja] as CajaSeccion) : null } : {},
    camaras: { ...v.camaras, ...(cam ? { [g.tipo]: cam } : {}) },
    salto: (v.salto ?? 0) + 1,
  };
}

/**
 * R-30: al pasar a más vistas, las que se destapan no repiten un 3D (o una planta de la misma
 * planta) que ya se ve: toman el tipo que falta (planta, 3D, alzado). Salían dos 3D iguales en 2×2
 * cuando un modo había llevado la primera vista al 3D. Los alzados sin eje se reparten los ejes al
 * dibujarse (`ejePorDefecto`).
 */
export function sinRepetir(vistas: readonly EstadoVista[], antes: number, despues: number): EstadoVista[] {
  const r = [...vistas];
  for (let k = antes; k < despues; k++) {
    const v = r[k]!;
    const repite = r.slice(0, k).some((w) => w.tipo === v.tipo && (v.tipo === "3d" || (v.tipo === "planta" && w.planta === v.planta)));
    if (!repite) continue;
    const falta = (["planta", "3d", "alzado"] as const).find((t) => !r.slice(0, k).some((w) => w.tipo === t));
    // Con los tres ya a la vista, un alzado más (por otro eje)
    r[k] = { ...v, tipo: falta ?? "alzado" };
  }
  return r;
}

/** El estado de las vistas de un proyecto (`clave`: su nombre o su fichero). */
export function useEstadoVistas(clave: string): Vistas {
  const [e, setE] = useState<EstadoVistas>(() => leer(clave) ?? POR_DEFECTO);
  const [claveE, setClaveE] = useState(clave);
  if (clave !== claveE) {
    setClaveE(clave);
    setE(leer(clave) ?? POR_DEFECTO);
  }
  useEffect(() => escribir(clave, e), [clave, e]);
  const poner = useCallback((i: number, c: Partial<EstadoVista>) => setE((x) => ({ ...x, vistas: x.vistas.map((v, k) => (k === i ? { ...v, ...c } : v)) })), []);
  const setDisposicion = useCallback((d: Disposicion) => setE((x) => ({ ...x, disposicion: d, vistas: sinRepetir(x.vistas, vistasDe(x.disposicion), vistasDe(d)), activa: Math.min(x.activa, vistasDe(d) - 1) })), []);
  const activar = useCallback((i: number) => setE((x) => (x.activa === i ? x : { ...x, activa: i })), []);
  const irATipo = useCallback(
    (t: TipoVista) =>
      setE((x) => {
        if (x.vistas[x.activa]!.tipo === t) return x;
        const n = vistasDe(x.disposicion);
        const otra = x.vistas.slice(0, n).findIndex((v) => v.tipo === t);
        if (otra >= 0 && n > 1) return { ...x, activa: otra };
        return { ...x, vistas: x.vistas.map((v, k) => (k === x.activa ? { ...v, tipo: t } : v)) };
      }),
    [],
  );
  const abrirAlzado = useCallback(
    (eje: string) =>
      setE((x) => {
        const n = vistasDe(x.disposicion);
        let i = x.vistas.slice(0, n).findIndex((v, k) => v.tipo === "alzado" && k !== x.activa);
        let disposicion = x.disposicion;
        if (i < 0) {
          if (n === 1) {
            disposicion = "1|1";
            i = 1;
          } else i = x.activa === n - 1 ? n - 2 : n - 1;
        }
        return { ...x, disposicion, activa: i, vistas: x.vistas.map((v, k) => (k === i ? { ...v, tipo: "alzado", eje } : v)) };
      }),
    [],
  );
  const abrirGuardada = useCallback((g: VistaGuardada) => setE((x) => ({ ...x, vistas: x.vistas.map((v, k) => (k === x.activa ? desdeGuardada(v, g) : v)) })), []);
  const sinPlantas3D = useCallback(() => setE((x) => (x.vistas.some((v) => v.planta3d) ? { ...x, vistas: x.vistas.map((v) => (v.planta3d ? { ...v, planta3d: null } : v)) } : x)), []);
  return useMemo(() => ({ ...e, poner, setDisposicion, activar, irATipo, abrirAlzado, abrirGuardada, sinPlantas3D }), [e, poner, setDisposicion, activar, irATipo, abrirAlzado, abrirGuardada, sinPlantas3D]);
}

export const ContextoVistas = createContext<Vistas | null>(null);

export function useVistas(): Vistas {
  const v = useContext(ContextoVistas);
  if (!v) throw new Error("useVistas fuera de <ContextoVistas>");
  return v;
}
