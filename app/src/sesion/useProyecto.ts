/**
 * El proyecto abierto: abrirlo (de una carpeta o de un texto), usar los resultados que guardó la CLI
 * o calcular, vigilar el fichero para recargarlo cuando el agente, o el ingeniero, lo cambie
 * (criterio 5 de V1) y, desde V2a, editarlo y guardarlo (`docs/fem3d/visor.md` §6.1).
 *
 * Reglas:
 * - Criterio 3 de V1 y 4 de V2a: en cuanto se ve que el fichero cambió, o con el primer cambio del
 *   editor, los resultados se marcan como desactualizados, antes de nada más; cada carga lleva un
 *   número de generación y lo que llegue de una carga anterior se descarta.
 * - Al editar, el worker valida y compila la versión nueva (con una pausa corta para no compilar a
 *   cada tecla), pero no calcula: calcular es un botón.
 * - Lo que sólo necesita el modelo físico se dibuja sin esperar a la compilación (en el edificio
 *   objetivo con vigas, ~3 s): el worker abre la versión nueva sin compilar (`diferir`), las vistas
 *   piden su dibujo y, después de ese primer pintado, se le pide `compilar`. Mientras, el estado
 *   dice `compilando` y los diagnósticos son sólo los de la sensatez previa.
 * - El proyecto que se edita está en el hilo principal (`historial`); el worker recibe su texto
 *   canónico. Deshacer devuelve el proyecto anterior tal cual.
 * - AB: un cambio que sólo toca la armadura base (`armado`), las plantillas DXF o las vistas
 *   guardadas no reabre el proyecto ni pierde los resultados: no entran en la huella, y la app los
 *   lee del proyecto que se edita (`FUERA_DEL_WORKER`). Salvo, con la cimentación en el cálculo (ZT),
 *   la opción y las medidas de las zapatas y de sus vigas, que cambian el modelo que se calcula
 *   (`claveCimentacionCalculo`).
 * - Nunca se pisa nada en silencio: si el fichero cambia en el disco con cambios sin guardar, no se
 *   recarga ni se sobrescribe; se avisa (`conflicto`) y el ingeniero elige.
 * - AL (`docs/fem3d/almacen-local.md`): un proyecto del navegador se guarda solo (AL-b), guarda su
 *   versión anterior al abrirse y guarda lo calculado para no recalcular al reabrir. Su «disco» es
 *   IndexedDB, y lo que lo cambia es otra pestaña.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { leerProyecto, type Proyecto } from "../../../src/agente/proyecto.ts";
import { deshacer as deshacerH, hacer, historial as nuevoHistorial, rehacer as rehacerH, type Historial } from "../../../src/editor/historial.ts";
import { aplicar, type Aplicacion, type Operacion } from "../../../src/editor/operaciones.ts";
import { serializar } from "../../../src/editor/serializar.ts";
import { claveCimentacionCalculo } from "../../../src/agente/cimentacionCalculo.ts";
import type { Diagnostico } from "../../../src/motor/diagnosticos.ts";
import type { EstadoSesion } from "../../../src/visor/sesion.ts";
import { descargar, elegirCarpeta, hayCarpetas, origenCarpeta, type Origen } from "./origen.ts";
import { crear, leerDxfGuardado, origenNavegador, versionar, versionarCompila } from "./almacen.ts";
import { ClienteSesion, ErrorObsoleto } from "./cliente.ts";

export type Fase = "vacio" | "abriendo" | "calculando" | "listo" | "error";

/** Un origen que se puede vigilar (carpeta o URL), o un texto suelto (arrastrado o elegido), sin vigilancia. */
export type Fuente = { tipo: "origen"; origen: Origen } | { tipo: "texto"; nombre: string };

export interface Tiempos {
  /** Abrir y compilar. */
  abrir?: number;
  /** Abrir sin compilar: lo que tarda el dibujo en tener su versión. */
  dibujo?: number;
  guardados?: number;
  calcular?: number;
}

export type EstadoGuardado = { tipo: "nada" } | { tipo: "guardando" } | { tipo: "guardado"; ms: number } | { tipo: "error"; mensaje: string };

/** Lo que el editor puede hacer con el proyecto abierto (V2a). */
export interface Edicion {
  /** El proyecto que se edita: el último cambio, aunque el worker aún lo esté compilando. */
  proyecto: Proyecto;
  sinGuardar: boolean;
  /** Etiqueta de lo que se desharía o reharía (null si no hay). */
  deshacerEtiqueta: string | null;
  rehacerEtiqueta: string | null;
  /** Con `calcular`, la versión editada se calcula en cuanto compila. */
  editar: (o: Operacion, etiqueta: string, op?: { calcular?: boolean }) => Aplicacion;
  deshacer: () => void;
  rehacer: () => void;
  /**
   * El último deshacer o rehacer, con la etiqueta de lo que se deshizo o rehízo; `n` cambia en cada
   * uno. Para decirlo en la vista: lo que mueve centímetros (Alinear) no se ve al deshacerlo.
   */
  movimiento?: { tipo: "deshacer" | "rehacer"; etiqueta: string; n: number } | null;
  /** Guarda en el fichero (o lo descarga, sin carpeta); con `forzar`, aunque haya cambiado en el disco. */
  guardar: (o?: { forzar?: boolean }) => Promise<void>;
  /** Descarga el proyecto.json tal como está aquí (AL). */
  exportar: () => void;
  /** AL: un proyecto sin sitio (un ejemplo) pasa al navegador, en esta pestaña y sin perder el deshacer. */
  alNavegador: () => Promise<void>;
  /**
   * `agente.md` §13: el proyecto (del navegador o sin sitio) pasa a una carpeta del disco, para
   * trabajar con el agente: su `proyecto.json`, sus plantillas DXF y lo calculado en `.fem/`. Desde
   * entonces se guarda y se vigila ahí. Sólo con carpetas (Chrome y Edge); null si se canceló.
   */
  aCarpeta?: () => Promise<ACarpeta | null>;
  guardado: EstadoGuardado;
  /** El fichero cambió en el disco con cambios sin guardar, o al guardar: no se ha recargado ni sobrescrito. */
  conflicto: string | null;
  /** Descarta los cambios y lee el fichero del disco. */
  recargarDisco: () => void;
  /**
   * Guardar escribe el fichero (carpeta o servidor local), lo descarga (texto suelto) o, en el
   * navegador, se hace solo (AL-b).
   */
  modo: "escribir" | "descargar" | "auto";
  /** Hay un cambio que el worker aún no ha compilado (también mientras compila). */
  pendiente: boolean;
}

/** Lo que hizo «Pasar a una carpeta». */
export type ACarpeta = { ok: true; carpeta: string; fichero: string; plantillas: number; resultados: boolean; faltan: string[] } | { ok: false; mensaje: string };

export interface ProyectoAbierto {
  fase: Fase;
  estado: EstadoSesion | null;
  cliente: ClienteSesion | null;
  fuente: Fuente | null;
  /** El fichero cambió, o se editó, y aún no hay estado de la versión nueva. */
  desactualizado: boolean;
  /** Por qué no se pudo abrir o calcular. */
  errores: Diagnostico[];
  /** Por qué no se usaron los resultados de `.fem/` (si los había). */
  motivoGuardados: string | null;
  tiempos: Tiempos;
  /** Cuenta las cargas: cambia con cada versión del proyecto. */
  version: number;
  abrirOrigen: (o: Origen) => void;
  abrirTexto: (texto: string, nombre: string) => void;
  /** Calcula de nuevo desde el texto, sin usar los resultados de `.fem/`. */
  recalcular: () => void;
  /** Calcula la versión abierta (tras editar, el worker sólo compila). */
  calcular?: () => void;
  /**
   * R-25: la fase del cálculo en curso que acaba de terminar (las de `alProgreso` del motor), o null
   * si aún no ha terminado ninguna o no se calcula.
   */
  progreso?: string | null;
  /** El último cálculo lo pidió el usuario (no el de abrir el proyecto). */
  calculoPedido?: boolean;
  /** R-25: para el cálculo en curso (cierra el worker, como lo cancela el motor) y deja la versión sin calcular. */
  cancelar?: () => void;
  /** null si el fichero no es un proyecto válido (no se puede editar). */
  edicion?: Edicion | null;
}

/** Cada cuánto se mira si el fichero cambió (criterio 5 de V1: detectarlo en ≤ 2 s). */
export const VIGILANCIA_MS = 1000;
/** C-12: fallos seguidos al vigilar antes de avisar (uno suelto, p. ej. el fichero a medio escribir, no). */
const FALLOS_VIGILANCIA = 3;
/**
 * Pausa tras un cambio del editor antes de compilar la versión nueva. Corta: una celda se confirma
 * con Intro (no a cada tecla) y un pegado es una sola operación; la pausa sólo junta los cambios
 * seguidos (Tab, Tab…) en una compilación.
 */
export const PAUSA_COMPILAR_MS = 150;
/** AL-b: pausa tras el último cambio antes de guardar en el navegador (al ocultar la página, ya). */
export const AUTOGUARDADO_MS = 400;

/**
 * Lo del proyecto que el worker no usa: no entra en la huella ni en el cálculo, y la app lo lee del
 * proyecto que se edita. La armadura base (AB, va en cada pedido), las plantillas DXF (V2c-4: se
 * leen y dibujan en el hilo principal), los datos de los planos (PL: van en su pedido) y las vistas guardadas (I3: las listas leen las editadas); y,
 * de la obra, sus datos de armado, la madera y el incendio (`obra.armado`, `obra.madera` y
 * `obra.incendio`: van con cada pedido de comprobación y no cambian el cálculo).
 * Antes, apagar una capa del DXF reabría el proyecto en un worker nuevo: el dibujo se quedaba sin su
 * versión, la barra pasaba por «Compilando…» y, en Resultados, se perdían los resultados.
 */
const FUERA_DEL_WORKER: ReadonlySet<string> = new Set(["armado", "planos", "plantillas", "vistas"]);

/** ¿Difieren dos proyectos sólo en lo que el worker no usa? (el editor copia sólo lo que cambia: basta comparar referencias) */
export function soloFueraDelWorker(a: Proyecto | null, b: Proyecto): boolean {
  if (!a) return false;
  // ZT: con la cimentación en el cálculo, la opción y las medidas de las zapatas y de sus vigas sí lo cambian
  if (a.armado !== b.armado && claveCimentacionCalculo(a.armado) !== claveCimentacionCalculo(b.armado)) return false;
  const claves = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of FUERA_DEL_WORKER) claves.delete(k);
  for (const k of claves) {
    const [x, y] = [(a as unknown as Record<string, unknown>)[k], (b as unknown as Record<string, unknown>)[k]];
    if (x === y) continue;
    // Lo de la obra que va con cada pedido de comprobación, como el armado
    if (k === "obra" && JSON.stringify(obraDelWorker(x)) === JSON.stringify(obraDelWorker(y))) continue;
    return false;
  }
  return true;
}

/** La obra sin lo que va en cada pedido (los datos de armado, la madera, la fábrica, el incendio, los micropilotes y el hormigón de los planos): lo que el worker lee del proyecto. */
function obraDelWorker(o: unknown): unknown {
  if (!o || typeof o !== "object") return {};
  const { armado: _a, madera: _m, fabrica: _f, incendio: _i, micropilotes: _p, hormigon: _h, terreno, ...resto } = o as Record<string, unknown>;
  // EP3: las capas del terreno son sólo de los micropilotes, que van con cada pedido
  const { capas: _c, cota: _z, nivelFreatico: _n, ...suelo } = (terreno ?? {}) as Record<string, unknown>;
  return { ...resto, ...(Object.keys(suelo).length ? { terreno: suelo } : {}) };
}

/** AB: el nombre de antes (sólo la armadura base). */
export const soloArmado = soloFueraDelWorker;

/** Nombre de fichero para exportar un proyecto («Nave Málaga» → «Nave Málaga.json»). */
export function nombreFichero(nombre: string | undefined): string {
  const n = (nombre ?? "").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
  return `${n || "proyecto"}.json`;
}

/**
 * AL §3.4: lo que se acaba de calcular, a la caché del navegador (si la fuente es del navegador). No
 * bloquea nada; si falla, se recalcula al reabrir.
 */
function guardarCalculo(c: ClienteSesion, f: Fuente, huella: string): void {
  if (f.tipo !== "origen" || !f.origen.guardarResultados) return;
  const o = f.origen;
  void c
    .pedir({ tipo: "paquete" })
    .then((r) => (r.ok && r.valor ? o.guardarResultados!(huella, r.valor.cabecera, r.valor.bytes) : undefined))
    .catch(() => {});
}

/** Lo que recibe una celda en edición para confirmarse sin salir de la hoja (`Hoja.tsx`): su campo no lo hace al perder el foco. */
export const CONFIRMAR_CELDA = "confirmar-celda";

/**
 * Confirma lo que se está escribiendo en un campo (su `onBlur` lo pasa al proyecto, como al salir de
 * él): al guardar, antes de guardar al ocultar la página y antes de avisar al cerrarla. Un diálogo
 * tiene su «Aplicar»: lo suyo no se confirma aquí. Con `seguir`, el foco vuelve al campo (también si
 * lo escrito no vale, que se queda en él con su error).
 */
export function confirmarCampo(seguir = false): void {
  const a = document.activeElement;
  if (!(a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement || a instanceof HTMLSelectElement)) return;
  if (a.closest("[role=dialog]")) return;
  const celda = a.closest("[role=gridcell]");
  if (celda) return void a.dispatchEvent(new CustomEvent(CONFIRMAR_CELDA, { bubbles: true }));
  a.blur();
  if (seguir) window.setTimeout(() => a.isConnected && (document.activeElement === document.body || !document.activeElement) && a.focus({ preventScroll: true }), 0);
}

export function useProyecto(): ProyectoAbierto {
  const [fase, setFase] = useState<Fase>("vacio");
  const [estado, setEstado] = useState<EstadoSesion | null>(null);
  const [cliente, setCliente] = useState<ClienteSesion | null>(null);
  const [fuente, setFuente] = useState<Fuente | null>(null);
  const [desactualizado, setDesactualizado] = useState(false);
  const [errores, setErrores] = useState<Diagnostico[]>([]);
  const [motivoGuardados, setMotivoGuardados] = useState<string | null>(null);
  const [tiempos, setTiempos] = useState<Tiempos>({});
  const [version, setVersion] = useState(0);
  const [hist, setHist] = useState<Historial | null>(null);
  const [movimiento, setMovimiento] = useState<NonNullable<Edicion["movimiento"]> | null>(null);
  /** El proyecto tal como está en el disco (el leído o el último guardado). */
  const [enDisco, setEnDisco] = useState<Proyecto | null>(null);
  const [guardado, setGuardado] = useState<EstadoGuardado>({ tipo: "nada" });
  const [conflicto, setConflicto] = useState<string | null>(null);
  const [pendiente, setPendiente] = useState(false);
  const [progreso, setProgreso] = useState<string | null>(null);
  const gen = useRef(0);
  const pedido = useRef(false);
  /** El texto de la última versión que compiló en esta sesión: queda como versión si el siguiente cambio no compila. */
  const compilaba = useRef<string | null>(null);
  const clienteRef = useRef<ClienteSesion | null>(null);
  const ultimo = useRef<{ texto: string; sello: string | null } | null>(null);
  const histRef = useRef<Historial | null>(null);
  const sinGuardarRef = useRef(false);
  const temporizador = useRef<number | null>(null);
  /** El proyecto que tiene el worker (el último que se le mandó a abrir). */
  const cargado = useRef<Proyecto | null>(null);
  const fuenteRef = useRef<Fuente | null>(null);
  fuenteRef.current = fuente;
  /** Hay una escritura en curso: la siguiente espera (el autoguardado vuelve a mirar cuando acaba). */
  const escribiendo = useRef(false);
  /** C-13: «Guardar en mis proyectos» en curso (el segundo envío se ignora). */
  const creando = useRef(false);
  /** Lo que espera al siguiente commit, cuando ya corrieron los efectos de las vistas (los de los hijos van antes). */
  const alCommit = useRef<(() => void)[]>([]);
  useEffect(() => {
    for (const f of alCommit.current.splice(0)) f();
  });
  /** Tras el siguiente commit; por si no lo hubiera, en 1 s. */
  const despuesDelCommit = useCallback(
    () =>
      new Promise<void>((r) => {
        alCommit.current.push(r);
        window.setTimeout(r, 1000);
      }),
    [],
  );

  const sinGuardar = !!hist && hist.actual !== enDisco;
  sinGuardarRef.current = sinGuardar;
  const enDiscoRef = useRef(enDisco);
  enDiscoRef.current = enDisco;
  /** Lo editado no es lo guardado (con lo que acaba de confirmar un campo, aún sin render). */
  const hayCambios = useCallback(() => !!histRef.current && histRef.current.actual !== enDiscoRef.current, []);
  histRef.current = hist;

  const cargar = useCallback(async (texto: string, f: Fuente, opciones: { sinGuardados?: boolean; sinCalcular?: boolean; pedido?: boolean } = {}) => {
    const g = ++gen.current;
    pedido.current = !!opciones.pedido;
    setDesactualizado(true);
    setFase("abriendo");
    setErrores([]);
    setMotivoGuardados(null);
    const vigente = () => g === gen.current;
    const c = new ClienteSesion();
    try {
      const t0 = performance.now();
      const a = await c.pedir({ tipo: "abrir", texto, diferir: true });
      if (!vigente()) return c.cerrar();
      clienteRef.current?.cerrar();
      clienteRef.current = c;
      setCliente(c);
      setFuente(f);
      setVersion(g);
      const dibujo = (performance.now() - t0) / 1000;
      setTiempos({ dibujo });
      if (!a.ok) {
        setPendiente(false);
        setEstado(null);
        setErrores(a.diagnosticos);
        setFase("error");
        setDesactualizado(false);
        return;
      }
      // Sin compilar: lo que se dibuja ya es de esta versión. Las vistas piden su dibujo en este
      // commit y `compilar` va después en la cola del worker
      setEstado(a.valor);
      setDesactualizado(false);
      await despuesDelCommit();
      if (!vigente()) return;
      const k = await c.pedir({ tipo: "compilar" });
      if (!vigente()) return;
      setPendiente(false);
      const t: Tiempos = { abrir: (performance.now() - t0) / 1000, dibujo };
      setTiempos(t);
      if (!k.ok) {
        // Ya no se está compilando: la cabecera decía a la vez «Compilando» y que no se podía abrir
        const { compilando: _c, ...sin } = a.valor;
        setEstado(sin);
        setErrores(k.diagnosticos);
        setFase("error");
        return;
      }
      setEstado(k.valor);
      if (k.valor.compila) compilaba.current = texto;
      else if (compilaba.current !== null) {
        const [antes, id] = [compilaba.current, f.tipo === "origen" ? f.origen.navegador : undefined];
        compilaba.current = null;
        if (id) void versionarCompila(id, antes).catch(() => {});
      }
      if (!k.valor.compila) {
        // Se dibuja con sus diagnósticos; no hay nada que calcular
        setFase("listo");
        setDesactualizado(false);
        return;
      }
      setFase("calculando");
      if (f.tipo === "origen" && !opciones.sinGuardados) {
        const t1 = performance.now();
        const gd = await f.origen.guardados(a.valor.huella);
        if (!vigente()) return;
        if (gd) {
          const r = await c.pedir({ tipo: "guardados", cabecera: gd.cabecera, bytes: gd.bytes });
          if (!vigente()) return;
          if (r.ok && r.valor.usados) {
            setEstado(r.valor.estado);
            setTiempos({ ...t, guardados: (performance.now() - t1) / 1000 });
            setFase("listo");
            setDesactualizado(false);
            return;
          }
          setMotivoGuardados(r.ok && !r.valor.usados ? r.valor.motivo : "no se pudieron leer");
        }
      }
      if (opciones.sinCalcular) {
        setFase("listo");
        setDesactualizado(false);
        return;
      }
      const t2 = performance.now();
      setProgreso(null);
      const r = await c.pedir({ tipo: "calcular" }, { alProgreso: (fase) => vigente() && setProgreso(fase) });
      if (!vigente()) return;
      setTiempos({ ...t, calcular: (performance.now() - t2) / 1000 });
      if (!r.ok) {
        setErrores(r.diagnosticos);
        setFase("error");
      } else {
        setEstado(r.valor);
        setFase("listo");
        guardarCalculo(c, f, r.valor.huella);
      }
      setDesactualizado(false);
    } catch (e) {
      if (e instanceof ErrorObsoleto || !vigente()) return;
      setErrores([{ codigo: "visor/error-interno", severidad: "error", mensaje: e instanceof Error ? e.message : String(e) }]);
      setFase("error");
      setDesactualizado(false);
    }
  }, [despuesDelCommit]);

  /** El proyecto del texto leído pasa a ser el que se edita, sin historia (null si no es válido). */
  const empezarEdicion = useCallback((texto: string) => {
    compilaba.current = null;
    const l = leerProyecto(texto);
    const h = l.valido ? nuevoHistorial(l.proyecto) : null;
    histRef.current = h;
    cargado.current = h?.actual ?? null;
    setHist(h);
    setEnDisco(h?.actual ?? null);
    setConflicto(null);
    setGuardado({ tipo: "nada" });
  }, []);

  const abrirOrigen = useCallback(
    (o: Origen) => {
      void (async () => {
        // C-12: si leer lanza (IndexedDB, permisos), se dice; antes el clic no hacía nada
        let l: Awaited<ReturnType<Origen["leer"]>>;
        const f: Fuente = { tipo: "origen", origen: o };
        try {
          // AL §3.3: lo que había al abrir queda como versión, antes de cualquier cambio
          if (o.navegador) await versionar(o.navegador).catch(() => {});
          l = await o.leer(o.fichero);
        } catch (e) {
          setErrores([{ codigo: "visor/fichero", severidad: "error", mensaje: `No se pudo leer ${o.descripcion}: ${e instanceof Error ? e.message : String(e)}` }]);
          setFase("error");
          return;
        }
        if (!l) {
          setErrores([{ codigo: "visor/fichero", severidad: "error", mensaje: `No se pudo leer ${o.descripcion}.` }]);
          setFase("error");
          return;
        }
        ultimo.current = { texto: l.texto, sello: l.sello };
        empezarEdicion(l.texto);
        await cargar(l.texto, f);
      })();
    },
    [cargar, empezarEdicion],
  );

  const abrirTexto = useCallback(
    (texto: string, nombre: string) => {
      ultimo.current = { texto, sello: null };
      empezarEdicion(texto);
      void cargar(texto, { tipo: "texto", nombre });
    },
    [cargar, empezarEdicion],
  );

  const recalcular = useCallback(() => {
    const h = histRef.current;
    const texto = h ? serializar(h.actual) : ultimo.current?.texto;
    if (h) cargado.current = h.actual;
    if (texto !== undefined && fuente) void cargar(texto, fuente, { sinGuardados: true, pedido: true });
  }, [cargar, fuente]);

  const calcular = useCallback(() => {
    const c = clienteRef.current;
    const f = fuenteRef.current;
    if (!c) return;
    const g = gen.current;
    pedido.current = true;
    setFase("calculando");
    setErrores([]);
    setProgreso(null);
    const t0 = performance.now();
    void c.pedir({ tipo: "calcular" }, { alProgreso: (fase) => g === gen.current && setProgreso(fase) }).then(
      (r) => {
        if (g !== gen.current) return;
        setTiempos((t) => ({ ...t, calcular: (performance.now() - t0) / 1000, guardados: undefined }));
        if (!r.ok) {
          setErrores(r.diagnosticos);
          setFase("error");
        } else {
          setEstado(r.valor);
          setFase("listo");
          if (f) guardarCalculo(c, f, r.valor.huella);
        }
      },
      (e: unknown) => {
        if (e instanceof ErrorObsoleto || g !== gen.current) return;
        setErrores([{ codigo: "visor/error-interno", severidad: "error", mensaje: e instanceof Error ? e.message : String(e) }]);
        setFase("error");
      },
    );
  }, []);

  /**
   * R-25: cancelar el cálculo es cerrar su worker (no hay otra forma: el cálculo es síncrono en él)
   * y abrir la misma versión en otro, sin calcular. Lo editado no se pierde: se abre lo que se edita.
   */
  const cancelar = useCallback(() => {
    const h = histRef.current;
    const texto = h ? serializar(h.actual) : ultimo.current?.texto;
    const f = fuenteRef.current;
    if (texto === undefined || !f) return;
    if (h) cargado.current = h.actual;
    clienteRef.current?.cerrar();
    setProgreso(null);
    void cargar(texto, f, { sinCalcular: true });
  }, [cargar]);

  /** Compila la versión editada tras una pausa; los resultados se marcan como desactualizados ya. */
  const programar = useCallback(
    (p: Proyecto, calculando = false) => {
      // Sólo cambió lo que el worker no usa (armadura base, plantillas DXF, vistas guardadas): sigue
      // con su proyecto y sus resultados; el siguiente cambio de verdad le manda todo
      if (soloFueraDelWorker(cargado.current, p)) return;
      cargado.current = p;
      // Antes de nada: lo que se ve ya no es de esta versión, y lo que llegue de antes se descarta
      gen.current++;
      setDesactualizado(true);
      setPendiente(true);
      if (temporizador.current !== null) window.clearTimeout(temporizador.current);
      temporizador.current = window.setTimeout(() => {
        temporizador.current = null;
        if (fuente) void cargar(serializar(p), fuente, calculando ? { sinGuardados: true, pedido: true } : { sinCalcular: true });
      }, PAUSA_COMPILAR_MS);
    },
    [cargar, fuente],
  );

  const editar = useCallback(
    (o: Operacion, etiqueta: string, op: { calcular?: boolean } = {}): Aplicacion => {
      const h = histRef.current;
      if (!h) return { ok: false, errores: [{ codigo: "editor/sin-proyecto", severidad: "error", mensaje: "No hay ningún proyecto que editar." }] };
      const r = aplicar(h.actual, o);
      if (!r.ok) return r;
      const n = hacer(h, r.proyecto, etiqueta);
      histRef.current = n;
      setHist(n);
      setGuardado({ tipo: "nada" });
      programar(n.actual, !!op.calcular);
      return r;
    },
    [programar],
  );

  const mover = useCallback(
    (f: (h: Historial) => Historial) => {
      const h = histRef.current;
      if (!h) return;
      const n = f(h);
      if (n === h) return;
      // Lo que se deshace es lo último del pasado; lo que se rehace, lo primero del futuro
      const tipo = n.pasado.length < h.pasado.length ? "deshacer" : "rehacer";
      const etiqueta = (tipo === "deshacer" ? h.pasado.at(-1) : h.futuro[0])?.etiqueta ?? "";
      histRef.current = n;
      setHist(n);
      setMovimiento((m) => ({ tipo, etiqueta, n: (m?.n ?? 0) + 1 }));
      programar(n.actual);
    },
    [programar],
  );

  const guardar = useCallback(
    async (o: { forzar?: boolean } = {}) => {
      const h = histRef.current;
      if (!h || !fuente) return;
      const p = h.actual;
      const texto = serializar(p);
      // Nunca se guarda un fichero que no pase leerProyecto (criterio de §6.1)
      const l = leerProyecto(texto);
      if (!l.valido) {
        setGuardado({ tipo: "error", mensaje: `El proyecto no pasa el esquema: no se guarda (${l.diagnosticos[0]?.mensaje ?? ""}).` });
        return;
      }
      // UI-31: antes de pisar lo de fuera en una carpeta, una copia (`proyecto.json.bak`)
      if (o.forzar && fuente.tipo === "origen" && !fuente.origen.navegador && fuente.origen.escribirFichero) {
        const fuera = await fuente.origen.leer(fuente.origen.fichero).catch(() => null);
        if (fuera) {
          const b = await fuente.origen.escribirFichero(`${fuente.origen.fichero}.bak`, fuera.texto);
          if (!b.ok) {
            setGuardado({ tipo: "error", mensaje: `No se sobrescribió: no se pudo dejar la copia de lo de fuera (${b.mensaje})` });
            return;
          }
        }
      }
      if (fuente.tipo === "texto") {
        descargar(texto, fuente.nombre);
        setEnDisco(p);
        setGuardado({ tipo: "guardado", ms: 0 });
        return;
      }
      if (escribiendo.current) return;
      escribiendo.current = true;
      setGuardado({ tipo: "guardando" });
      const t0 = performance.now();
      let r: Awaited<ReturnType<Origen["escribir"]>>;
      try {
        r = await fuente.origen.escribir(texto, { sello: ultimo.current?.sello ?? null, forzar: o.forzar });
        // El sello nuevo, antes de soltar la marca: la vigilancia no lo puede ver como un cambio de fuera
        if (r.ok) ultimo.current = { texto, sello: r.sello };
      } finally {
        escribiendo.current = false;
      }
      if (r.ok) {
        setEnDisco(p);
        setConflicto(null);
        setGuardado({ tipo: "guardado", ms: performance.now() - t0 });
      } else if (r.conflicto) {
        setConflicto(r.mensaje);
        setGuardado({ tipo: "nada" });
      } else setGuardado({ tipo: "error", mensaje: r.mensaje });
    },
    [fuente],
  );

  const recargarDisco = useCallback(() => {
    if (!fuente || fuente.tipo !== "origen") return;
    void (async () => {
      const o = fuente.origen;
      // Lo de aquí sólo deja de valer si se lee algo: si el proyecto ya no está, los resultados
      // siguen siendo los de lo que se ve (UI-29: antes quedaban «desactualizados» y sin Recalcular)
      const l = await o.leer(o.fichero);
      if (!l) {
        setGuardado({ tipo: "error", mensaje: `No se pudo leer ${o.descripcion}: ${o.navegador ? "ya no está en este navegador" : "el fichero se movió o se borró"}. Lo de aquí sigue sin guardar.` });
        return;
      }
      setDesactualizado(true);
      ultimo.current = { texto: l.texto, sello: l.sello };
      empezarEdicion(l.texto);
      await cargar(l.texto, fuente);
    })();
  }, [cargar, fuente, empezarEdicion]);

  // Vigilancia del fichero
  useEffect(() => {
    if (!fuente || fuente.tipo !== "origen") return;
    const o = fuente.origen;
    let parado = false;
    let ocupado = false;
    /** C-12: fallos seguidos al mirar; al tercero se avisa una vez, y un acierto vuelve a contar. */
    let fallos = 0;
    const mirar = async () => {
      if (ocupado || parado || !ultimo.current) return;
      ocupado = true;
      try {
        const s = await o.sello(o.fichero);
        // Un sello nuevo durante una escritura propia es el de esa escritura (con el autoguardado, a menudo)
        if (escribiendo.current) return;
        if (s && s !== ultimo.current.sello) {
          if (sinGuardarRef.current) {
            // Con cambios sin guardar no se recarga ni se pisa nada: se avisa y elige el ingeniero
            setConflicto(o.navegador ? "El proyecto cambió en otra pestaña y aquí hay cambios sin guardar." : `${o.fichero} cambió en el disco y aquí hay cambios sin guardar.`);
          } else {
            // Antes de leerlo: lo que se ve ya no es de este fichero
            setDesactualizado(true);
            const l = await o.leer(o.fichero);
            if (l && !parado && !sinGuardarRef.current) {
              const cambio = l.texto !== ultimo.current.texto;
              ultimo.current = { ...ultimo.current, texto: l.texto, sello: l.sello };
              if (cambio) {
                empezarEdicion(l.texto);
                await cargar(l.texto, fuente);
              } else setDesactualizado(false);
            }
          }
        }
        fallos = 0;
      } catch (e) {
        if (++fallos === FALLOS_VIGILANCIA && !parado) {
          setGuardado({ tipo: "error", mensaje: `No se puede vigilar ${o.descripcion} (${e instanceof Error ? e.message : String(e)}): los cambios de fuera no se verán hasta que vuelva a leerse.` });
        }
      } finally {
        ocupado = false;
      }
    };
    const t = window.setInterval(() => void mirar(), VIGILANCIA_MS);
    return () => {
      parado = true;
      window.clearInterval(t);
    };
  }, [fuente, cargar, empezarEdicion]);

  // AL-b: en el navegador se guarda solo tras una pausa (no con un conflicto ni tras un error: hasta el siguiente cambio)
  const auto = fuente?.tipo === "origen" && !!fuente.origen.navegador;
  const guardarRef = useRef(guardar);
  guardarRef.current = guardar;
  useEffect(() => {
    if (!auto || !sinGuardar || conflicto || guardado.tipo === "error" || guardado.tipo === "guardando") return;
    const t = window.setTimeout(() => void guardarRef.current(), AUTOGUARDADO_MS);
    return () => window.clearTimeout(t);
  }, [auto, sinGuardar, hist, enDisco, conflicto, guardado]);
  useEffect(() => {
    if (!auto) return;
    const f = () => {
      if (document.visibilityState !== "hidden") return;
      confirmarCampo();
      if (hayCambios()) void guardarRef.current();
    };
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, [auto]);

  // AL: la URL dice qué proyecto del navegador está abierto (recargar la página lo vuelve a abrir)
  useEffect(() => {
    const id = fuente?.tipo === "origen" ? fuente.origen.navegador : undefined;
    if (!id) return;
    const u = new URL(location.href);
    if (u.search === `?local=${encodeURIComponent(id)}`) return;
    u.search = `?local=${encodeURIComponent(id)}`;
    history.replaceState(null, "", u);
  }, [fuente]);

  const exportar = useCallback(() => {
    const h = histRef.current;
    if (!h) return;
    const f = fuenteRef.current;
    const nombre = f?.tipo === "texto" ? f.nombre : f?.origen.navegador ? nombreFichero(h.actual.nombre) : (f?.origen.fichero ?? "proyecto.json");
    descargar(serializar(h.actual), nombre);
  }, []);

  const alNavegador = useCallback(async () => {
    const h = histRef.current;
    const f = fuenteRef.current;
    // C-13: un segundo Ctrl+S (o doble clic) antes de que la fuente nueva llegue a `fuenteRef` creaba otro
    if (!h || f?.tipo !== "texto" || creando.current) return;
    const texto = serializar(h.actual);
    const l = leerProyecto(texto);
    if (!l.valido) {
      setGuardado({ tipo: "error", mensaje: `El proyecto no pasa el esquema: no se guarda (${l.diagnosticos[0]?.mensaje ?? ""}).` });
      return;
    }
    creando.current = true;
    try {
      const fi = await crear(texto, f.nombre.replace(/\.json$/i, ""));
      ultimo.current = { texto, sello: String(fi.sello) };
      setEnDisco(h.actual);
      setGuardado({ tipo: "guardado", ms: 0 });
      const nf: Fuente = { tipo: "origen", origen: origenNavegador(fi.id, fi.nombre) };
      setFuente(nf);
      // Ya, sin esperar al render: lo que llegue detrás ve que la fuente es el navegador
      fuenteRef.current = nf;
      // Lo calculado en esta pestaña, también a la caché
      const c = clienteRef.current;
      if (c?.huella) guardarCalculo(c, nf, c.huella);
    } catch (e) {
      setGuardado({ tipo: "error", mensaje: `No se pudo guardar en el navegador: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      creando.current = false;
    }
  }, []);

  const aCarpeta = useCallback(async (): Promise<ACarpeta | null> => {
    const h = histRef.current;
    const f = fuenteRef.current;
    if (!h || creando.current) return null;
    const dir = await elegirCarpeta("readwrite");
    if (!dir) return null;
    creando.current = true;
    try {
      const texto = serializar(h.actual);
      // El nombre: proyecto.json, o el del proyecto si la carpeta ya tiene uno; nunca encima de otro
      const libre = async (n: string) => {
        try {
          await dir.getFileHandle(n);
          return false;
        } catch {
          return true;
        }
      };
      const candidatos = ["proyecto.json", nombreFichero(h.actual.nombre)];
      let fichero: string | null = null;
      for (const n of candidatos) if (await libre(n)) (fichero ??= n);
      if (!fichero) return { ok: false, mensaje: `La carpeta ${dir.name} ya tiene ${candidatos.filter((x, i) => candidatos.indexOf(x) === i).join(" y ")}: no se pisa. Elija otra carpeta (una por obra).` };
      const nuevo = origenCarpeta(dir, fichero);
      const w = await nuevo.escribir(texto, { sello: null });
      if (!w.ok) return { ok: false, mensaje: w.mensaje };
      // Las plantillas DXF, junto al proyecto (del navegador o de la carpeta de antes)
      let plantillas = 0;
      const faltan: string[] = [];
      for (const t of h.actual.plantillas ?? []) {
        const bytes = (f?.tipo === "origen" ? await f.origen.leerBytes?.(t.fichero).catch(() => null) : null) ?? (await leerDxfGuardado(t.sha256).catch(() => null));
        if (bytes && (await nuevo.dejarFichero!(t.fichero, bytes))) plantillas++;
        else faltan.push(t.fichero);
      }
      // Lo calculado, en `.fem/<huella>/` como lo deja la CLI: el agente no recalcula. Si es de una
      // versión anterior a lo editado, la CLI no lo usa (busca la huella del fichero)
      let resultados = false;
      const huella = clienteRef.current?.huella;
      if (huella && f?.tipo === "origen") {
        const g = await f.origen.guardados(huella).catch(() => null);
        if (g) resultados = (await nuevo.escribirDerivado!(`${huella}/resultados.bin`, g.bytes)) && (await nuevo.escribirDerivado!(`${huella}/resultados.json`, g.cabecera));
      }
      ultimo.current = { texto, sello: w.sello };
      setEnDisco(h.actual);
      setGuardado({ tipo: "guardado", ms: 0 });
      setConflicto(null);
      const nf: Fuente = { tipo: "origen", origen: nuevo };
      setFuente(nf);
      fuenteRef.current = nf;
      // La URL ya no es la de un proyecto del navegador (recargar volvería a él)
      if (location.search.includes("local=")) history.replaceState(null, "", location.pathname);
      return { ok: true, carpeta: dir.name, fichero, plantillas, resultados, faltan };
    } catch (e) {
      return { ok: false, mensaje: `No se pudo pasar a la carpeta: ${e instanceof Error ? e.message : String(e)}` };
    } finally {
      creando.current = false;
    }
  }, []);

  // Avisar al cerrar la página con cambios sin guardar, también con lo que se está escribiendo en un
  // campo que aún no se ha confirmado (UI-26: se perdía al recargar con la barra diciendo «Guardado»)
  useEffect(() => {
    if (!hist) return;
    const f = (e: BeforeUnloadEvent) => {
      confirmarCampo();
      if (!hayCambios()) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, [hist, hayCambios]);

  useEffect(
    () => () => {
      clienteRef.current?.cerrar();
      if (temporizador.current !== null) window.clearTimeout(temporizador.current);
    },
    [],
  );

  const edicion: Edicion | null = hist
    ? {
        proyecto: hist.actual,
        sinGuardar,
        deshacerEtiqueta: hist.pasado.at(-1)?.etiqueta ?? null,
        rehacerEtiqueta: hist.futuro[0]?.etiqueta ?? null,
        editar,
        deshacer: () => mover(deshacerH),
        rehacer: () => mover(rehacerH),
        movimiento,
        guardar,
        guardado,
        conflicto,
        recargarDisco,
        exportar,
        alNavegador,
        ...(hayCarpetas() && !(fuente?.tipo === "origen" && !fuente.origen.navegador) ? { aCarpeta } : {}),
        modo: auto ? "auto" : fuente?.tipo === "origen" ? "escribir" : "descargar",
        pendiente,
      }
    : null;


  return { fase, estado, cliente, fuente, desactualizado, errores, motivoGuardados, tiempos, version, abrirOrigen, abrirTexto, recalcular, calcular, progreso: fase === "calculando" ? progreso : null, calculoPedido: pedido.current, cancelar, edicion };
}
