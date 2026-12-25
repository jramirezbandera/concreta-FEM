/**
 * La app (interfaz v4, `docs/fem3d/interfaz.md` §3 y §13): barra superior con los espacios de
 * trabajo, el estado del cálculo y las acciones del proyecto; el espacio elegido (Modelo, Cargas,
 * Resultados o Revisión) en la disposición común, y una barra de estado que dice de dónde salen los
 * resultados.
 *
 * Atajos:
 * - Ctrl+K: la paleta de órdenes;
 * - Ctrl+S guarda; Ctrl+Z y Ctrl+Y (o Ctrl+Mayús+Z) deshacen y rehacen fuera de un campo de texto
 *   (dentro, deshacen lo escrito en el campo);
 * - AvPág y RePág: la planta de arriba o la de abajo (con un alzado activo, el eje siguiente o el
 *   anterior de su dirección); Esc: soltar lo elegido;
 * - desde I2: F encuadra la vista activa y Ctrl+1…4 cambian la disposición de las vistas.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Download, FolderInput, FolderOpen, History, Moon, MoreHorizontal, Play, Redo2, RefreshCw, Save, Search, Settings, Sun, Undo2, Wand2, X } from "lucide-react";
import { lista, indiceIds } from "../../src/editor/referencias.ts";
import { DEF_TABLAS, TABLAS, type NombreTabla } from "../../src/editor/tablas.ts";
import { MenuFlotante, ejeVecino } from "./armazon/Disposicion.tsx";
import { Paleta, type Orden } from "./armazon/Paleta.tsx";
import { IcInforme } from "./armazon/iconos.tsx";
import { AvanceTareas } from "./componentes/AvanceTareas.tsx";
import { DialogoVersiones } from "./armazon/Versiones.tsx";
import { GestorAbierto } from "./editor/Gestores.tsx";
import { DialogoAlinear, DialogoVigasBorde } from "./editor/Dialogos.tsx";
import { abrirGestor } from "./editor/referencia.tsx";
import { hayAlmacen } from "./sesion/almacen.ts";
import { ContextoPaneles, useAlmacenPaneles, type EstadoPaneles } from "./armazon/paneles.ts";
import { ContextoVisor, type Espacio, type ModoResultados } from "./contexto.ts";
import { modosConDatos } from "./espacios/modosConDatos.ts";
import { EspacioModelo } from "./espacios/Modelo.tsx";
import { EspacioResultados } from "./espacios/Resultados.tsx";
import { cota, fmt, plural } from "./fmt.ts";
import type { EstadoSesion } from "../../src/visor/sesion.ts";
import { Inicio, abrirDesdeUrl } from "./Inicio.tsx";
import { ModoComprobacion } from "./pantallas/Comprobacion.tsx";
import { EspacioDocumentos } from "./pantallas/Documentos.tsx";
import { EspacioRevision } from "./pantallas/Revision.tsx";
import { confirmarCampo, useProyecto, type ACarpeta, type ProyectoAbierto } from "./sesion/useProyecto.ts";
import { claveEstadoApp, FICHERO_APP, textoEstadoApp } from "../../src/agente/estadoApp.ts";
import { ContextoVistas, DISPOSICIONES, useEstadoVistas } from "./vistas/estado.ts";
import { encuadrarActiva } from "./vistas/Zona.tsx";
import { useTheme } from "./tema/useTheme.ts";

/**
 * `pestana: false`: sin pestaña en la barra. El informe de revisión se abre desde el menú del estado
 * del cálculo («Calculado ▾») y desde la paleta: no pesa tanto como para ocupar una (decisión del
 * usuario, 2026-11-28).
 */
const ESPACIOS: { id: Espacio; nombre: string; calculo: boolean; pestana?: false }[] = [
  { id: "modelo", nombre: "Modelo", calculo: false },
  { id: "cargas", nombre: "Cargas", calculo: false },
  { id: "resultados", nombre: "Resultados", calculo: true },
  { id: "comprobacion", nombre: "Comprobación", calculo: true },
  // PL: sin el cálculo también hay planos (salen como borrador)
  { id: "documentos", nombre: "Documentos", calculo: false },
  { id: "revision", nombre: "Informe de revisión", calculo: true, pestana: false },
];

/** `claves`: lo que se busca en la paleta sin estar en el nombre (UI-41: «flecha», «axil», «momento»). */
const MODOS: { id: ModoResultados; nombre: string; claves: string }[] = [
  { id: "losas", nombre: "Losas", claves: "flecha uz momentos M11 M22 cortantes mapa isovalores" },
  { id: "diagramas", nombre: "Diagramas de vigas", claves: "momento flector cortante My Vz vanos barras viguetas" },
  { id: "vigas", nombre: "Vigas", claves: "cuadro vanos momento cortante torsor My Vz T extremos" },
  { id: "barras", nombre: "Barras", claves: "diagonales tornapuntas arriostramientos cerchas pares axil N traccion compresion" },
  { id: "pilares", nombre: "Pilares", claves: "axil N ternas cabeza pie cuadro" },
  { id: "muros", nombre: "Muros", claves: "franjas machones dinteles base muro sotano empuje desarrollado" },
  { id: "escaleras", nombre: "Escaleras", claves: "escalera rellano murete momento flecha reaccion" },
  { id: "armado", nombre: "Armado de losas", claves: "franjas Wood-Armer refuerzo armadura base" },
  { id: "deformada", nombre: "Deformada y desplomes", claves: "deriva desplome viento sismo" },
  { id: "modal", nombre: "Modal: masas, modos y sismo", claves: "modos vibracion periodo masa sismo espectro cortante" },
  { id: "reacciones", nombre: "Reacciones", claves: "cimentacion apoyos cargas en cimentacion" },
];

/** Pausa tras un cambio de lo elegido antes de dejarlo para el agente (`.fem/app.json`). */
export const PAUSA_ESTADO_APP_MS = 300;

/** `?espacio=…&modo=…` o, como en V1, `?pantalla=…`. Sin modo, null: el primero con datos de la obra. */
function inicial(): { espacio: Espacio; modo: ModoResultados | null } {
  const q = new URLSearchParams(location.search);
  const viejo: Record<string, [Espacio, ModoResultados?]> = { modelo: ["modelo"], losas: ["resultados", "losas"], vigas: ["resultados", "diagramas"], pilares: ["resultados", "pilares"], desplomes: ["resultados", "deformada"], revision: ["revision"] };
  const p = viejo[q.get("pantalla") ?? ""];
  // Comprobación fue un modo de Resultados (`?espacio=resultados&modo=comprobacion`): es su espacio
  const eraModo = q.get("modo") === "comprobacion";
  const espacio = eraModo ? "comprobacion" : ((q.get("espacio") as Espacio | null) ?? p?.[0] ?? "modelo");
  const modo = (q.get("modo") as ModoResultados | null) ?? p?.[1] ?? null;
  return { espacio: ESPACIOS.some((x) => x.id === espacio) ? espacio : "modelo", modo: MODOS.some((x) => x.id === modo) ? modo : null };
}

/** Un modelo sin ninguna pieza (recién empezado): se compila y se «calcula», pero no hay nada calculado. */
const sinPiezas = (e: EstadoSesion): boolean => !!e.estadisticas && !e.estadisticas.barras && !e.estadisticas.laminas;

function Estado({ p, onRevision, onRearmar, onDiagnosticos }: { p: ProyectoAbierto; onRevision: () => void; onRearmar: () => void; onDiagnosticos: () => void }) {
  const e = p.estado;
  const cuantos = (s: string) => e?.diagnosticos.filter((d) => d.severidad === s).length ?? 0;
  const [errores, avisos] = [cuantos("error"), cuantos("aviso")];
  // Calculado y en reposo: la píldora es un menú con lo que se hace con un cálculo (el informe, recalcular y volver a armar)
  const conMenu = !!e?.calculado && !p.desactualizado && p.fase !== "calculando" && p.fase !== "error" && !e.compilando && e.compila && !sinPiezas(e);
  return (
    <span className="flex shrink-0 items-center" data-estado={p.desactualizado ? "desactualizado" : p.fase === "error" ? "error" : !p.estado ? "vacio" : p.estado.compilando ? "compilando" : !p.estado.compila ? "no-compila" : p.estado.calculado ? "calculado" : "sin-calcular"} data-huella={p.estado?.huella ?? ""}>
      {conMenu ? (
        <MenuFlotante
          etiqueta="Cálculo"
          boton={({ abierto, alternar, ref }) => (
            <button ref={ref} type="button" className="pill ok pill-menu" aria-haspopup="menu" aria-expanded={abierto} title={`Calculado: el informe de revisión, recalcular y volver a armar. Versión del modelo ${e!.huella.slice(0, 8)}`} onClick={alternar}>
              Calculado <ChevronDown size={12} aria-hidden="true" />
            </button>
          )}
        >
          <button type="button" role="menuitem" onClick={onRevision}>
            <IcInforme size={15} /> Informe de revisión
          </button>
          <button type="button" role="menuitem" onClick={p.recalcular} title="De nuevo, sin usar los resultados guardados">
            <RefreshCw size={15} /> Recalcular
          </button>
          {p.edicion && (
            <button type="button" role="menuitem" data-rearmar onClick={onRearmar} title="El armado de las tablas con los esfuerzos de este cálculo, en toda la obra: lo pregunta antes y respeta lo que ha fijado usted">
              <Wand2 size={15} /> Volver a armar toda la obra…
            </button>
          )}
        </MenuFlotante>
      ) : (
        <TextoEstado p={p} />
      )}
      {/* «Calculado» en verde dice que el cálculo cuadra, no que no haya nada que mirar: los errores y avisos, al lado */}
      {e && !e.compilando && !p.desactualizado && p.fase !== "calculando" && (errores > 0 || (avisos > 0 && !sinPiezas(e))) && (
        <button type="button" className={`pill pill-menu ml-1 ${errores ? "fail" : "warn"}`} data-avisos={avisos} title="Ver los diagnósticos del modelo y del cálculo" onClick={onDiagnosticos}>
          {[errores && plural(errores, "error", "errores"), avisos && plural(avisos, "aviso")].filter(Boolean).join(" · ")}
        </button>
      )}
    </span>
  );
}

/**
 * R-25: lo que está haciendo el cálculo, por la última fase que terminó (`alProgreso` del motor, en
 * su orden: numeración, cargas, patrón, ensamblado, análisis, factorización, resolución, residuo,
 * refinamiento, solución y recuperación). Sin ninguna aún, se prepara el modelo.
 */
const DESPUES_DE: Record<string, string> = {
  numeracion: "aplicando las cargas",
  cargas: "ensamblando",
  patron: "ensamblando",
  ensamblado: "factorizando",
  "solucion.analisis": "factorizando",
  "solucion.factorizacion": "resolviendo los casos",
  "solucion.resolucion": "comprobando la solución",
  "solucion.residuo": "comprobando la solución",
  "solucion.refinamiento": "comprobando la solución",
  solucion: "recuperando los esfuerzos",
  recuperacion: "comprobando el equilibrio",
};
const textoProgreso = (fase: string | null | undefined): string => (fase ? (DESPUES_DE[fase] ?? "calculando") : "preparando el modelo");

/** R-25: el botón que para un cálculo en curso. */
function BotonCancelar({ p }: { p: ProyectoAbierto }) {
  if (p.fase !== "calculando" || !p.cancelar) return null;
  return (
    <button type="button" className="btn" onClick={p.cancelar} title="Parar el cálculo: la versión queda sin calcular">
      <X size={15} /> Cancelar
    </button>
  );
}

function TextoEstado({ p }: { p: ProyectoAbierto }) {
  const e = p.estado;
  if (p.desactualizado) return <span className="pill warn">{p.fase === "calculando" ? "Calculando" : p.edicion?.pendiente ? "Leyendo lo editado" : "Abriendo"} · resultados desactualizados</span>;
  // La huella, en el título y en Revisión: en la píldora era un código que no dice nada (UI-43)
  const huella = e ? `Versión del modelo ${e.huella.slice(0, 8)}` : undefined;
  if (p.fase === "calculando")
    return (
      <span className="pill warn" title={huella} data-progreso={p.progreso ?? ""}>
        Calculando · {textoProgreso(p.progreso)}
      </span>
    );
  if (p.fase === "error") return <span className="pill fail" title={p.errores.map((d) => d.mensaje).join(" ") || undefined}>{!e ? "No se puede abrir" : e.compila ? "El cálculo falló" : "No se pudo compilar"}</span>;
  if (!e) return null;
  if (e.compilando) return <span className="pill warn" title={`Compilando: el modelo ya se dibuja; la malla y el cálculo, al acabar. ${huella}`}>Compilando</span>;
  if (!e.compila) return <span className="pill fail" title={`Los errores, en Diagnósticos. ${huella}`}>No compila</span>;
  if (sinPiezas(e)) return <span className="pill neu" title="Todavía no hay nada que calcular: empiece por los ejes o los pilares">Modelo vacío</span>;
  if (e.calculado) return <span className="pill ok" title={huella}>Calculado</span>;
  return <span className="pill neu" title={huella}>Sin calcular</span>;
}

function ConCampoAMedias({ children }: { children: (aMedias: boolean) => ReactNode }) {
  return children(useCampoAMedias());
}

/**
 * Hay un campo de Propiedades o una celda con algo escrito que aún no está en el proyecto (se pasa con
 * Intro, al salir de él o con Ctrl+S): la cabecera no puede decir «Guardado». Los campos de un diálogo
 * no cuentan (tienen su «Aplicar»), ni los de las herramientas (no son del proyecto).
 */
function useCampoAMedias(): boolean {
  const [medias, setMedias] = useState(false);
  useEffect(() => {
    let campo: HTMLInputElement | null = null;
    let valor = "";
    const esDelProyecto = (t: EventTarget | null): t is HTMLInputElement => t instanceof HTMLInputElement && !t.readOnly && t.type !== "checkbox" && !!t.closest(".form-datos, [role=gridcell]") && !t.closest("[role=dialog]");
    const entrar = (x: FocusEvent) => {
      campo = esDelProyecto(x.target) ? x.target : null;
      // Una celda que se abre tecleando ya lleva la primera letra
      valor = campo?.closest("[role=gridcell]")?.getAttribute("title") ?? campo?.value ?? "";
      setMedias(!!campo && campo.value !== valor && !!campo.closest("[role=gridcell]"));
    };
    const escribir = (x: Event) => campo && x.target === campo && setMedias(campo.value !== valor);
    const salir = () => {
      campo = null;
      setMedias(false);
    };
    // Intro lo aplica sin salir del campo; si no vale, se queda a medias con su error
    const tecla = (x: KeyboardEvent) => {
      if (!campo || x.target !== campo || (x.key !== "Enter" && x.key !== "Escape")) return;
      window.setTimeout(() => {
        if (!campo) return;
        if (campo.getAttribute("aria-invalid") !== "true") valor = campo.value;
        setMedias(campo.value !== valor);
      }, 0);
    };
    document.addEventListener("focusin", entrar);
    document.addEventListener("input", escribir);
    document.addEventListener("focusout", salir);
    document.addEventListener("keydown", tecla, true);
    return () => {
      document.removeEventListener("focusin", entrar);
      document.removeEventListener("input", escribir);
      document.removeEventListener("focusout", salir);
      document.removeEventListener("keydown", tecla, true);
    };
  }, []);
  return medias;
}

const enCampo = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement;

export function App() {
  const proyecto = useProyecto();
  const { theme, toggleTheme } = useTheme();
  const paneles = useAlmacenPaneles();
  const [{ espacio, modo: modoElegido }, setDonde] = useState(inicial);
  const [elegidos, setElegidosE] = useState<string[]>([]);
  // «Vigas de borde» de un forjado ya dibujado (sin «Con zunchos», importado o del agente), desde la paleta
  const [vigasBorde, setVigasBorde] = useState(false);
  // MA5: «Alinear» lo casi alineado, también desde la paleta
  const [alinear, setAlinear] = useState(false);
  const seleccion = elegidos[elegidos.length - 1] ?? null;
  const [paleta, setPaleta] = useState(false);
  const [versionesAbiertas, setVersionesAbiertas] = useState(false);
  const [sobrescribir, setSobrescribir] = useState(false);
  /** `agente.md` §13: lo que dijo «Pasar a una carpeta», hasta que se cierra la banda. */
  const [enCarpeta, setEnCarpeta] = useState<ACarpeta | null>(null);
  const [tablaPedida, setTablaPedida] = useState<{ tabla: NombreTabla; n: number } | null>(null);

  // ?proyecto=<url> o ?ejemplo=<nombre>: abrir al cargar
  useEffect(() => {
    void abrirDesdeUrl(proyecto);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sólo al cargar la página
  }, []);

  const e = proyecto.estado;
  const ed = proyecto.edicion;
  // Mientras no se elige un modo de Resultados, uno que enseñe algo: con un pilar solo, Losas abría vacía.
  // El que se ve al entrar se queda (no cambia al editar), y desde ahí manda lo que se elija
  const modoConDatos = modosConDatos(e, !!ed?.proyecto.modelo.barras?.length)[0]!;
  const modo = modoElegido ?? modoConDatos;
  const modoRef = useRef(modo);
  modoRef.current = modo;
  // Las vistas, recordadas por proyecto (I2); la planta es la de la vista activa
  const vistas = useEstadoVistas(e?.nombre ?? (proyecto.fuente?.tipo === "origen" ? proyecto.fuente.origen.fichero : (proyecto.fuente?.nombre ?? "")));
  // En un 3D, la planta que aísla, si se ha elegido una; si no, la de la planta (al volver a ella, la misma)
  const vAct = vistas.vistas[vistas.activa]!;
  const planta = (vAct.tipo === "3d" ? vAct.planta3d : null) ?? vAct.planta;
  const { poner: ponerVista, activa: vistaActiva, setDisposicion } = vistas;
  const vistasRef = useRef(vistas);
  vistasRef.current = vistas;
  const elegidosRef = useRef(elegidos);
  elegidosRef.current = elegidos;
  // En un 3D que aísla una planta, cambiar de planta cambia la aislada; sin ninguna, el 3D sigue con todas
  const aislaPlanta = vAct.tipo === "3d" && !!vAct.planta3d;
  const setPlanta = useCallback((p: string) => ponerVista(vistaActiva, aislaPlanta ? { planta: p, planta3d: p } : { planta: p }), [ponerVista, vistaActiva, aislaPlanta]);
  // Resultados y Revisión sólo con un cálculo de esta huella (criterio 3 de I1). UI-9: tras editar o
  // deshacer no se sale de ellos; se ve que lo de antes ya no vale, con su «Calcular», y al volver el
  // cálculo siguen el modo, la planta y la cámara
  const sinCalculo = (espacio === "resultados" || espacio === "comprobacion" || espacio === "revision") && !e?.calculado;
  const espacioValido: Espacio = sinCalculo && !e ? "modelo" : espacio;
  const clave = espacioValido === "resultados" ? `resultados:${modo}` : espacioValido;

  const irA = useCallback((x: Espacio, m?: ModoResultados) => setDonde((d) => ({ espacio: x, modo: m ?? d.modo ?? (x === "resultados" ? modoRef.current : null) })), []);
  // Al entrar en un espacio o un modo, los 3D no aíslan ninguna planta (la prueba de uso: aislar la de
  // la planta que se miraba era lioso); sólo la que se elija en la cabecera del 3D
  const { sinPlantas3D } = vistas;
  useEffect(() => sinPlantas3D(), [clave, sinPlantas3D]);
  // P-27: al acabar un cálculo fuera de Resultados, un aviso con el camino (antes, sólo cambiaba la píldora)
  const [recienCalculado, setRecienCalculado] = useState(false);
  const faseAntes = useRef(proyecto.fase);
  useEffect(() => {
    const antes = faseAntes.current;
    faseAntes.current = proyecto.fase;
    // Sólo si se pidió: al abrir un proyecto o leer los resultados guardados, «Calculado» en la cabecera basta
    if (antes === "calculando" && proyecto.fase === "listo" && e?.calculado && !sinPiezas(e) && proyecto.calculoPedido !== false) setRecienCalculado(true);
    else if (proyecto.fase === "calculando" || !e?.calculado) setRecienCalculado(false);
  }, [proyecto.fase, e]);
  useEffect(() => {
    if (!recienCalculado) return;
    const quitar = () => setRecienCalculado(false);
    const t = window.setTimeout(quitar, 12_000);
    // Al ponerse con otra cosa ya no hace falta, y tapaba lo que pide la herramienta (abajo en el centro)
    const fuera = (x: Event) => !(x.target as Element | null)?.closest?.(".aviso-calculado") && quitar();
    window.addEventListener("pointerdown", fuera, true);
    window.addEventListener("keydown", fuera, true);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("pointerdown", fuera, true);
      window.removeEventListener("keydown", fuera, true);
    };
  }, [recienCalculado]);
  const { cambiar } = paneles;
  const setElegidos = useCallback(
    (ids: string[]) => {
      setElegidosE((x) => (x.length === ids.length && x.every((y, i) => y === ids[i]) ? x : ids));
      // (en Documentos no hay ficha de lo elegido: se elige para ir a otro espacio)
      if (ids.length && clave !== "documentos") cambiar(clave, { props: true });
    },
    [cambiar, clave],
  );
  /** Abre Diagnósticos: en Modelo o, si se está en Cargas, sin salir de ella. */
  const enCargas = espacioValido === "cargas";
  const verDiagnosticos = () => {
    const x = enCargas ? "cargas" : "modelo";
    cambiar(x, { dock: true, pestana: "diagnosticos" });
    irA(x);
  };
  // §8.66: volver a armar toda la obra: lo pregunta y lo hace Comprobación, que es donde se ve
  const [rearmar, setRearmar] = useState(false);
  const volverAArmar = () => {
    setRearmar(true);
    irA("comprobacion");
  };
  const setSeleccion = useCallback((id: string | null) => setElegidos(id ? [id] : []), [setElegidos]);
  const [casoPedido, setCasoPedido] = useState<string | null>(null);
  const verCaso = useCallback((id: string) => {
    setCasoPedido(id);
    setDonde((d) => ({ ...d, espacio: "cargas" }));
  }, []);
  const pedirTabla = useCallback((t: NombreTabla) => {
    setTablaPedida((x) => ({ tabla: t, n: (x?.n ?? 0) + 1 }));
    setDonde((d) => ({ ...d, espacio: d.espacio === "cargas" ? "cargas" : "modelo" }));
  }, []);

  // La planta elegida se conserva al recargar si sigue existiendo; si no, la primera
  const plantas = e?.plantas;
  const plantaValida = plantas?.some((p) => p.id === planta) ? planta : (plantas?.[0]?.id ?? null);

  // `agente.md` §13: lo que se mira, en `.fem/app.json` junto al proyecto, para el agente (`fem
  // seleccion`). Sólo en una carpeta o con el servidor local, tras una pausa y si cambió algo
  const origenApp = proyecto.fuente?.tipo === "origen" && proyecto.fuente.origen.escribirDerivado ? proyecto.fuente.origen : null;
  const estadoParaAgente = useMemo(
    () => (origenApp ? { proyecto: origenApp.fichero, huella: e?.huella ?? null, sinGuardar: !!ed?.sinGuardar, espacio: espacioValido, ...(espacioValido === "resultados" ? { modo } : {}), planta: plantaValida, elegidos } : null),
    [origenApp, e?.huella, ed?.sinGuardar, espacioValido, modo, plantaValida, elegidos],
  );
  const escritoParaAgente = useRef<string | null>(null);
  useEffect(() => {
    if (!origenApp || !estadoParaAgente) return;
    const clave = claveEstadoApp(estadoParaAgente);
    if (clave === escritoParaAgente.current) return;
    const t = window.setTimeout(() => {
      void origenApp.escribirDerivado!(FICHERO_APP, textoEstadoApp(estadoParaAgente, new Date())).then((ok) => {
        if (ok) escritoParaAgente.current = clave;
      });
    }, PAUSA_ESTADO_APP_MS);
    return () => window.clearTimeout(t);
  }, [origenApp, estadoParaAgente]);

  // Atajos
  useEffect(() => {
    const f = (x: KeyboardEvent) => {
      const mod = x.ctrlKey || x.metaKey;
      const k = x.key.toLowerCase();
      if (mod && !x.altKey && k === "k") {
        x.preventDefault();
        setPaleta((v) => !v);
        return;
      }
      if (mod && !x.altKey && !x.shiftKey && ["1", "2", "3", "4"].includes(x.key) && !document.querySelector("[role=dialog]")) {
        x.preventDefault();
        setDisposicion(DISPOSICIONES[Number(x.key) - 1]!.id);
        return;
      }
      if (paleta || document.querySelector("[role=dialog]")) {
        // Ctrl+S en un diálogo no guarda la página del navegador: lo suyo se confirma con «Aplicar»
        if (mod && !x.altKey && k === "s") x.preventDefault();
        return;
      }
      // I3: H aísla lo elegido en la vista activa (otra vez, lo suelta); Ctrl+H lo oculta; Mayús+H lo muestra todo; VC6: también en planta y alzado
      if (k === "h" && !x.altKey && !enCampo(x.target) && !(x.target as HTMLElement | null)?.closest?.("[role=grid]")) {
        const v = vistasRef.current.vistas[vistasRef.current.activa];
        if (!v) return;
        x.preventDefault();
        const f = v.filtro ?? {};
        const ids = elegidosRef.current;
        if (x.shiftKey) ponerVista(vistaActiva, { filtro: { caja: f.caja ?? null } });
        else if (mod) {
          if (ids.length) ponerVista(vistaActiva, { filtro: { ...f, ocultos: [...new Set([...(f.ocultos ?? []), ...ids])] } });
        } else if (f.aislados) ponerVista(vistaActiva, { filtro: { ...f, aislados: null } });
        else if (ids.length) ponerVista(vistaActiva, { filtro: { ...f, aislados: [...ids] } });
        return;
      }
      if (mod && !x.altKey && ed) {
        if (k === "s") {
          x.preventDefault();
          // Lo que se está escribiendo entra en lo que se guarda: decía «Guardado» y al recargar no estaba
          confirmarCampo(true);
          void (ed.modo === "descargar" && hayAlmacen() ? ed.alNavegador() : ed.guardar());
        } else if (!enCampo(x.target) && k === "z" && !x.shiftKey) {
          x.preventDefault();
          ed.deshacer();
        } else if (!enCampo(x.target) && (k === "y" || (k === "z" && x.shiftKey))) {
          x.preventDefault();
          ed.rehacer();
        }
        return;
      }
      // Una tecla que ya usó una herramienta (Esc con un punto en curso de Mover…) no es un atajo
      if (x.defaultPrevented || mod || x.altKey || enCampo(x.target) || (x.target as HTMLElement | null)?.closest?.("[role=grid]")) return;
      const va = vistasRef.current.vistas[vistasRef.current.activa];
      if ((x.key === "PageUp" || x.key === "PageDown") && va?.tipo === "alzado" && e?.ejes.length) {
        x.preventDefault();
        const actual = e.ejes.some((y) => y.id === va.eje) ? va.eje! : e.ejes[0]!.id;
        const otro = ejeVecino(e.ejes, actual, x.key === "PageUp" ? -1 : 1);
        if (otro) ponerVista(vistaActiva, { eje: otro });
      } else if ((x.key === "PageUp" || x.key === "PageDown") && plantas?.length) {
        x.preventDefault();
        const i = plantas.findIndex((p) => p.id === plantaValida);
        const j = Math.max(0, Math.min(plantas.length - 1, i + (x.key === "PageUp" ? -1 : 1)));
        setPlanta(plantas[j]!.id);
      } else if (x.key === "Escape") setElegidosE([]);
      else if (x.key === "f" || x.key === "F") encuadrarActiva();
      else if (x.key === "F7" && va) {
        // La rejilla de la vista activa, como en AutoCAD
        x.preventDefault();
        ponerVista(vistaActiva, { rejilla: va.rejilla === false });
      }
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [ed, e, paleta, plantas, plantaValida, setPlanta, setDisposicion, ponerVista, vistaActiva]);

  const navegador = proyecto.fuente?.tipo === "origen" ? proyecto.fuente.origen.navegador : undefined;
  // Lo que aún no se ha guardado, antes de ver las versiones (restaurar parte de lo guardado)
  const pasarACarpeta = () => void ed?.aCarpeta?.().then((r) => r && setEnCarpeta(r));
  const abrirVersiones = () => void (ed?.sinGuardar ? ed.guardar() : Promise.resolve()).then(() => setVersionesAbiertas(true));

  // Órdenes de la paleta
  const ordenes = useMemo<Orden[]>(() => {
    const r: Orden[] = [];
    for (const x of ESPACIOS) r.push({ id: `esp-${x.id}`, grupo: "Espacio", nombre: x.nombre, ...(x.id === "comprobacion" ? { claves: "comprobar armar armado barras cercos aprovechamiento pilares vigas losas punzonamiento despiece" } : x.id === "documentos" ? { claves: "planos laminas DXF PDF replanteo exportar cajetin" } : {}), hacer: () => irA(x.id), deshabilitada: x.calculo && !e?.calculado });
    for (const m of MODOS) r.push({ id: `modo-${m.id}`, grupo: "Resultados", nombre: m.nombre, claves: m.claves, hacer: () => irA("resultados", m.id), deshabilitada: !e?.calculado });
    for (const p of e?.plantas ?? []) r.push({ id: `planta-${p.id}`, grupo: "Planta", nombre: `${p.id} ${cota(p.cota)}${p.nombre ? ` · ${p.nombre}` : ""}`, hacer: () => setPlanta(p.id) });
    if (ed) for (const t of TABLAS) r.push({ id: `tabla-${t}`, grupo: "Tabla", nombre: DEF_TABLAS[t].titulo, hacer: () => pedirTabla(t) });
    if (ed) {
      r.push({ id: "datos-obra", grupo: "Modelo", nombre: "Datos de la obra… (nombre, emplazamiento, uso y materiales)", claves: "datos generales municipio", hacer: () => abrirGestor({ coleccion: "obra" }) });
      r.push({ id: "gestor-secciones", grupo: "Modelo", nombre: "Secciones… (gestor)", hacer: () => abrirGestor({ coleccion: "secciones" }) });
      r.push({ id: "gestor-nueva-seccion", grupo: "Modelo", nombre: "Nueva sección…", hacer: () => abrirGestor({ coleccion: "secciones", nueva: true }) });
      r.push({ id: "gestor-materiales", grupo: "Modelo", nombre: "Materiales… (gestor)", hacer: () => abrirGestor({ coleccion: "materiales" }) });
      r.push({ id: "gestor-nuevo-material", grupo: "Modelo", nombre: "Nuevo material…", hacer: () => abrirGestor({ coleccion: "materiales", nueva: true }) });
      r.push({ id: "gestor-casos", grupo: "Cargas", nombre: "Casos de carga… (gestor)", hacer: () => abrirGestor({ coleccion: "casos" }) });
      r.push({ id: "cargas-plantas", grupo: "Cargas", nombre: "Cargas por plantas… (muertas y uso, en todos los forjados)", claves: "sobrecarga solado tabiqueria superficie", hacer: () => abrirGestor({ coleccion: "cargasPlantas" }) });
      r.push({ id: "gestor-hipotesis", grupo: "Cargas", nombre: "Nuevo caso… / Casos típicos…", claves: "hipótesis", hacer: () => abrirGestor({ coleccion: "casos", nueva: true }) });
      r.push({ id: "vigas-borde", grupo: "Modelo", nombre: "Vigas de borde… (los zunchos de un forjado ya dibujado)", hacer: () => setVigasBorde(true) });
      r.push({ id: "alinear", grupo: "Modelo", nombre: "Alinear… (pilares y vértices casi alineados)", claves: "descuadres ajustar", hacer: () => setAlinear(true) });
      r.push({ id: "gestor-plantas", grupo: "Modelo", nombre: "Plantas… / Añadir plantas…", hacer: () => abrirGestor({ coleccion: "plantas", nueva: true, ...(plantaValida ? { planta: plantaValida } : {}) }) });
    }
    const vivo: Partial<EstadoPaneles> = paneles.vivos.get(clave) ?? {};
    r.push(
      { id: "calcular", grupo: "Proyecto", nombre: e?.calculado ? "Recalcular" : "Calcular", hacer: () => (e?.calculado || !proyecto.calcular ? proyecto.recalcular() : proyecto.calcular()), deshabilitada: !e?.compila || proyecto.fase === "calculando" || (!!ed && proyecto.desactualizado) },
      ...(ed ? [{ id: "rearmar", grupo: "Proyecto", nombre: "Volver a armar toda la obra…", claves: "proponer armado rearmar", hacer: volverAArmar, deshabilitada: !e?.calculado || proyecto.desactualizado || proyecto.fase === "calculando" || sinPiezas(e) }] : []),
      ...(ed?.modo === "escribir" ? [{ id: "guardar", grupo: "Proyecto", nombre: "Guardar", atajo: "Ctrl+S", hacer: () => void ed.guardar(), deshabilitada: !ed.sinGuardar }] : []),
      ...(ed?.modo === "descargar" && hayAlmacen() ? [{ id: "al-navegador", grupo: "Proyecto", nombre: "Guardar en mis proyectos (en este navegador)", atajo: "Ctrl+S", hacer: () => void ed.alNavegador() }] : []),
      { id: "exportar", grupo: "Proyecto", nombre: "Exportar el proyecto (.json)", hacer: () => ed?.exportar(), deshabilitada: !ed },
      ...(ed?.aCarpeta ? [{ id: "a-carpeta", grupo: "Proyecto", nombre: "Pasar a una carpeta… (para trabajar con el agente)", claves: "disco agente fem", hacer: pasarACarpeta }] : []),
      ...(ed?.modo === "auto" ? [{ id: "versiones", grupo: "Proyecto", nombre: "Versiones anteriores…", hacer: abrirVersiones }] : []),
      { id: "deshacer", grupo: "Proyecto", nombre: ed?.deshacerEtiqueta ? `Deshacer: ${ed.deshacerEtiqueta}` : "Deshacer", atajo: "Ctrl+Z", hacer: () => ed?.deshacer(), deshabilitada: !ed?.deshacerEtiqueta },
      { id: "rehacer", grupo: "Proyecto", nombre: ed?.rehacerEtiqueta ? `Rehacer: ${ed.rehacerEtiqueta}` : "Rehacer", atajo: "Ctrl+Y", hacer: () => ed?.rehacer(), deshabilitada: !ed?.rehacerEtiqueta },
      { id: "abrir", grupo: "Proyecto", nombre: "Mis proyectos (abrir otro)", hacer: () => location.assign(location.pathname) },
      { id: "nav", grupo: "Paneles", nombre: vivo.nav === false ? "Abrir el navegador" : "Plegar el navegador", hacer: () => cambiar(clave, { nav: vivo.nav === false }) },
      { id: "props", grupo: "Paneles", nombre: vivo.props === false ? "Abrir las propiedades" : "Plegar las propiedades", hacer: () => cambiar(clave, { props: vivo.props === false }) },
      { id: "dock", grupo: "Paneles", nombre: vivo.dock ? "Plegar el panel inferior" : "Abrir el panel inferior", hacer: () => cambiar(clave, { dock: !vivo.dock }) },
      { id: "tema", grupo: "Vista", nombre: theme === "dark" ? "Tema claro" : "Tema oscuro", hacer: toggleTheme },
      { id: "soltar", grupo: "Vista", nombre: "Soltar lo elegido", atajo: "Esc", hacer: () => setElegidosE([]), deshabilitada: !seleccion },
      { id: "encuadrar", grupo: "Vista", nombre: "Encuadrar la vista activa", atajo: "F", hacer: encuadrarActiva },
      ...DISPOSICIONES.map((d) => ({ id: `disp-${d.id}`, grupo: "Vistas", nombre: d.nombre, atajo: d.atajo, hacer: () => vistas.setDisposicion(d.id) })),
      ...(["planta", "alzado", "3d"] as const).map((t) => ({ id: `tipo-${t}`, grupo: "Vistas", nombre: `La vista activa, ${t === "3d" ? "en 3D" : `en ${t}`}`, hacer: () => vistas.irATipo(t), deshabilitada: t === "alzado" && !e?.ejes.length })),
      ...(e?.ejes ?? []).map((x) => ({ id: `alzado-${x.id}`, grupo: "Alzado", nombre: `Eje ${x.nombre ?? x.id}${x.propuesto ? " (propuesto)" : ""}`, hacer: () => vistas.abrirAlzado(x.id) })),
    );
    return r;
  }, [e, ed, proyecto, irA, pedirTabla, paneles, clave, cambiar, theme, toggleTheme, seleccion, vistas, plantaValida]);

  // Lo elegido que desaparece del proyecto (deshacer una copia, borrarlo) se suelta: Propiedades y el 3D
  // seguían con él. También lo que cuelga de él («P1/Z», «L1/R3»). Lo que nunca estuvo (un eje propuesto,
  // una vigueta) no se toca
  const modeloAntes = useRef(ed?.proyecto.modelo);
  useEffect(() => {
    const [antes, ahora] = [modeloAntes.current, ed?.proyecto.modelo];
    modeloAntes.current = ahora;
    if (!antes || !ahora || antes === ahora || !elegidosRef.current.length) return;
    const [ia, ib] = [indiceIds(antes), indiceIds(ahora)];
    const fuera = (id: string) => ia.has(id) && !ib.has(id);
    setElegidosE((x) => (x.some((id) => fuera(id) || fuera(id.split("/")[0]!)) ? x.filter((id) => !fuera(id) && !fuera(id.split("/")[0]!)) : x));
  }, [ed?.proyecto.modelo]);

  // Los objetos del proyecto, para la paleta: elegirlo y llevar su planta
  const m = ed?.proyecto.modelo;
  const objetos = useCallback(
    (consulta: string): Orden[] => {
      if (!m || consulta.trim().length < 1) return [];
      const r: Orden[] = [];
      for (const [id, { coleccion }] of indiceIds(m)) {
        if (coleccion === "plantas") continue;
        r.push({
          id: `obj-${id}`,
          grupo: coleccion,
          nombre: id,
          hacer: () => {
            const o = lista(m, coleccion).find((x) => x.id === id) as { planta?: unknown; hasta?: unknown } | undefined;
            if (typeof o?.planta === "string") setPlanta(o.planta);
            else if (typeof o?.hasta === "string") setPlanta(o.hasta);
            setSeleccion(id);
          },
        });
      }
      return r;
    },
    [m, setSeleccion],
  );

  // P-26: la pestaña y la barra dicen el proyecto con su nombre de ahora (el editado, sin esperar a la
  // sesión); antes la pestaña era siempre «FEM 3D · Visor» y la barra de estado seguía con el viejo
  const nombreProyecto = ed?.proyecto.nombre || e?.nombre || (proyecto.fuente?.tipo === "origen" ? proyecto.fuente.origen.fichero : (proyecto.fuente?.nombre ?? ""));
  const conProyecto = !!e;
  useEffect(() => {
    document.title = conProyecto && nombreProyecto ? `${nombreProyecto} · Concreta FEM 3D` : "Concreta FEM 3D";
  }, [conProyecto, nombreProyecto]);

  if (!e && proyecto.fase !== "error") return <Inicio proyecto={proyecto} />;

  const pie =
    proyecto.fuente?.tipo === "origen"
      ? proyecto.fuente.origen.navegador
        ? `${ed?.proyecto.nombre ? `en este navegador / ${ed.proyecto.nombre}` : proyecto.fuente.origen.descripcion} · se guarda solo${ed?.guardado.tipo === "guardado" && ed.guardado.ms ? ` (en ${ed.guardado.ms.toFixed(0)} ms)` : ""}`
        : `${proyecto.fuente.origen.descripcion} · vigilando cambios${ed?.guardado.tipo === "guardado" ? ` · guardado en ${ed.guardado.ms.toFixed(0)} ms` : ""}`
      : proyecto.fuente
        ? `${proyecto.fuente.nombre} · sin guardar en ningún sitio${hayAlmacen() ? " (Guardar en mis proyectos, o Exportar)" : " (Exportar lo descarga)"}`
        : "";
  const resultados = !e?.calculado
    ? ""
    : e.origen === "guardados"
      ? `resultados guardados ${navegador ? "en este navegador" : "junto al proyecto"} · leídos en ${fmt(proyecto.tiempos.guardados ?? 0, 2)} s`
      : `compilado en ${fmt(proyecto.tiempos.abrir ?? 0, 2)} s y calculado en ${fmt(proyecto.tiempos.calcular ?? 0, 2)} s${proyecto.motivoGuardados ? ` · los guardados no valían: ${proyecto.motivoGuardados}` : ""}`;

  return (
    <ContextoPaneles.Provider value={paneles}>
      <ContextoVistas.Provider value={vistas}>
      <ContextoVisor.Provider value={{ proyecto, planta: plantaValida, setPlanta, seleccion, setSeleccion, elegidos, setElegidos, espacio: espacioValido, modo, irA, tablaPedida, pedirTabla, verCaso, casoPedido, ...(navegador ? { verVersiones: abrirVersiones } : {}) }}>
        <div className="flex h-full flex-col">
          <header className="barra-sup">
            <span className="flex shrink-0 items-center gap-1.5 text-[15px] font-semibold">
              <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="h-[18px] w-[18px]" aria-hidden="true" />
              <span className="marca-texto">Concreta</span>
            </span>
            {ed ? (
              <button type="button" className="nombre-proyecto min-w-0 max-w-[340px] shrink truncate rounded px-1 text-[13px] text-text-primary hover:bg-bg-surface" title={`${nombreProyecto ? `${nombreProyecto} · ` : ""}Datos de la obra`} onClick={() => abrirGestor({ coleccion: "obra" })}>
                {nombreProyecto || "Sin nombre"}
              </button>
            ) : (
              <span className="nombre-proyecto min-w-0 max-w-[340px] shrink truncate px-1 text-[13px] text-text-primary" title={nombreProyecto || undefined}>
                {nombreProyecto}
              </span>
            )}
            <nav className="espacios" aria-label="Espacios de trabajo">
              {ESPACIOS.filter((x) => x.pestana !== false).map((x) => (
                <button key={x.id} type="button" aria-current={espacioValido === x.id ? "page" : undefined} disabled={x.calculo && !e?.calculado && espacioValido !== x.id} title={x.calculo && !e?.calculado ? "Necesita el cálculo" : undefined} onClick={() => irA(x.id)}>
                  {x.nombre}
                </button>
              ))}
            </nav>
            {/* La paleta, discreta y en el centro de la barra, como un campo de búsqueda: entre los botones
                de la derecha competía con Calcular. Centrada en el hueco entre los dos lados, no en la
                ventana: así nunca se monta encima y el nombre del proyecto conserva su sitio */}
            <span className="flex-1" />
            <button type="button" className="btn-buscar" onClick={() => setPaleta(true)} title="Buscar u ordenar: la paleta de órdenes (Ctrl+K)" aria-label="Buscar u ordenar (Ctrl+K)">
              <Search size={14} aria-hidden="true" />
              <span className="btn-buscar-texto">
                <span className="btn-buscar-largo">Buscar u ordenar…</span>
                <span className="btn-buscar-corto">Buscar…</span>
              </span>
              <span className="kbd btn-buscar-atajo" aria-hidden="true">Ctrl+K</span>
            </button>
            <span className="flex-1" />
            {ed ? (
              <>
                <button type="button" className="ib" onClick={ed.deshacer} disabled={!ed.deshacerEtiqueta} title={ed.deshacerEtiqueta ? `Deshacer: ${ed.deshacerEtiqueta} (Ctrl+Z)` : "Nada que deshacer"} aria-label="Deshacer">
                  <Undo2 size={16} />
                </button>
                <button type="button" className="ib" onClick={ed.rehacer} disabled={!ed.rehacerEtiqueta} title={ed.rehacerEtiqueta ? `Rehacer: ${ed.rehacerEtiqueta} (Ctrl+Y)` : "Nada que rehacer"} aria-label="Rehacer">
                  <Redo2 size={16} />
                </button>
                {/* Aparte: con el estado en App, la primera letra de cada celda repintaba la aplicación entera */}
                <ConCampoAMedias>
                {(aMedias) => ed.modo === "auto" ? (
                  // AL-b: se guarda solo; aquí sólo se dice cómo va
                  // Con su ancho fijo: «Guardando…» y «Guardado» se alternan en cada cambio y movían la barra
                  <span className="guardado flex min-w-[5.75rem] shrink-0 items-center gap-1 px-1 text-[12px] whitespace-nowrap text-text-secondary" role="status" aria-label="Estado del guardado" data-sin-guardar={ed.sinGuardar} title="Se guarda solo en este navegador">
                    {/* UI-25: con un error o un conflicto el autoguardado se para; decía «Guardando…» */}
                    {ed.conflicto ? (
                      <span className="text-state-warn">Conflicto: sin guardar</span>
                    ) : ed.guardado.tipo === "error" ? (
                      <span className="text-state-fail">Sin guardar · error</span>
                    ) : aMedias ? (
                      <span className="text-state-warn" title="Lo que está escribiendo aún no está en el proyecto: Intro o Ctrl+S lo aplican">
                        Editando…
                      </span>
                    ) : ed.sinGuardar ? (
                      "Guardando…"
                    ) : (
                      <>
                        <Check size={14} /> <span className="guardado-texto">Guardado</span>
                      </>
                    )}
                  </span>
                ) : ed.modo === "descargar" && hayAlmacen() ? (
                  <button type="button" className="btn" onClick={() => void ed.alNavegador()} title="Guardarlo en este navegador, con los demás proyectos (Ctrl+S); desde ahí se guarda solo">
                    {/* En un portátil, corto: con sólo el icono no se veía que un ejemplo no se guarda */}
                    <Save size={15} /> <span className="et">Guardar en mis proyectos</span>
                    <span className="et-corto" aria-hidden="true">Guardar copia</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className={`btn ${ed.sinGuardar ? "btn-p" : ""}`}
                    onClick={() => void ed.guardar()}
                    disabled={(!ed.sinGuardar && !aMedias) || ed.guardado.tipo === "guardando"}
                    data-sin-guardar={ed.sinGuardar}
                    title={ed.modo === "escribir" ? `Guardar en ${proyecto.fuente?.tipo === "origen" ? proyecto.fuente.origen.fichero : ""} (Ctrl+S)` : "Este navegador no guarda proyectos: guardar descarga el fichero (Ctrl+S)"}
                  >
                    <Save size={15} /> {ed.guardado.tipo === "guardando" ? "Guardando…" : ed.modo === "escribir" ? "Guardar" : "Descargar"}
                    {ed.sinGuardar && <span aria-label="sin guardar">●</span>}
                  </button>
                )}
                </ConCampoAMedias>
              </>
            ) : (
              <span className="pill neu" title="Este fichero no es un proyecto válido: no se puede editar">
                SÓLO LECTURA
              </span>
            )}
            <Estado p={proyecto} onRevision={() => irA("revision")} onRearmar={volverAArmar} onDiagnosticos={verDiagnosticos} />
            <BotonCancelar p={proyecto} />
            {/* Calculando, la píldora dice por dónde va y al lado está «Cancelar»: un «Calculando…» más no cabía a 1366 px */}
            {ed && e?.compila && !e.calculado && !proyecto.desactualizado && proyecto.fase !== "calculando" ? (
              <button type="button" className="btn btn-p" onClick={proyecto.calcular} title="Calcular esta versión del proyecto">
                <Play size={15} /> Calcular
              </button>
            ) : !ed && e?.compila && !e.calculado && proyecto.fase !== "calculando" ? (
              // Sólo lectura y sin calcular: no hay «Calcular» del editor
              <button type="button" className="btn" onClick={proyecto.recalcular} title="Calcular este proyecto">
                <Play size={15} /> Calcular
              </button>
            ) : null}
            {/* Lo que se hace de vez en cuando con el proyecto, en un menú: la barra se queda con los espacios,
                la paleta, deshacer, el guardado y el cálculo */}
            <MenuFlotante
              etiqueta="Proyecto y preferencias"
              boton={({ abierto, alternar, ref }) => (
                <button ref={ref} type="button" className="ib" aria-haspopup="menu" aria-expanded={abierto} aria-label="Más" title="Más: datos de la obra, versiones, exportar, otros proyectos y el tema" onClick={alternar}>
                  <MoreHorizontal size={16} />
                </button>
              )}
            >
              {ed && (
                <button type="button" role="menuitem" onClick={() => abrirGestor({ coleccion: "obra" })}>
                  <Settings size={15} /> Datos de la obra…
                </button>
              )}
              {ed && navegador && (
                <button type="button" role="menuitem" onClick={abrirVersiones}>
                  <History size={15} /> Versiones anteriores…
                </button>
              )}
              {ed && (
                <button type="button" role="menuitem" aria-label="Exportar el proyecto (.json)" onClick={ed.exportar} title="Descarga su .json, con el nombre del proyecto">
                  <Download size={15} /> Exportar el proyecto (.json)
                </button>
              )}
              {ed?.aCarpeta && (
                <button type="button" role="menuitem" onClick={pasarACarpeta}>
                  <FolderInput size={15} /> Pasar a una carpeta (para el agente)…
                </button>
              )}
              {ed && <span className="herr-sep" role="separator" />}
              <button type="button" role="menuitem" onClick={() => location.assign(location.pathname)}>
                <FolderOpen size={15} /> Mis proyectos (abrir otro)
              </button>
              <span className="herr-sep" role="separator" />
              <button type="button" role="menuitem" onClick={toggleTheme}>
                {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />} {theme === "dark" ? "Tema claro" : "Tema oscuro"}
              </button>
            </MenuFlotante>
          </header>

          {enCarpeta && (
            <div className={`banda ${enCarpeta.ok ? "ok" : "fail"}`} role={enCarpeta.ok ? "status" : "alert"}>
              <span className="min-w-0 flex-1">
                {enCarpeta.ok ? (
                  <>
                    <strong>
                      En la carpeta {enCarpeta.carpeta}, como {enCarpeta.fichero}.
                    </strong>{" "}
                    Desde ahora se guarda ahí, y lo que cambie el agente en ese fichero se ve aquí solo.
                    {enCarpeta.plantillas ? ` Con ${enCarpeta.plantillas === 1 ? "su plantilla DXF" : `sus ${enCarpeta.plantillas} plantillas DXF`}.` : ""}
                    {enCarpeta.resultados ? " Con lo calculado: el agente no tiene que recalcular." : ""}
                    {enCarpeta.faltan.length ? ` No se encontró ${enCarpeta.faltan.join(", ")}: cópielo a la carpeta a mano.` : ""} La copia de «Mis proyectos» se queda como estaba.
                  </>
                ) : (
                  <strong>{enCarpeta.mensaje}</strong>
                )}
              </span>
              <button type="button" className="ib" onClick={() => setEnCarpeta(null)} aria-label="Cerrar" title="Cerrar">
                <X size={15} />
              </button>
            </div>
          )}
          {ed?.conflicto && (
            <div className="banda warn" role="alert">
              <span className="min-w-0 flex-1">
                <strong>{ed.conflicto}</strong> No se ha recargado ni sobrescrito nada.
              </span>
              <button type="button" className="btn" onClick={ed.recargarDisco} title="Se pierden los cambios de aquí">
                {navegador ? "Quedarme con lo guardado" : "Quedarme con el del disco"}
              </button>
              {/* UI-31: pisar los cambios de fuera se confirma, como recargar dice lo que se pierde */}
              {sobrescribir ? (
                <>
                  <span className="text-[12px]">{navegador ? "Se pierde lo de la otra pestaña." : "Se pierden los cambios de fuera; en una carpeta no queda copia."}</span>
                  <button type="button" className="btn btn-peligro" onClick={() => (setSobrescribir(false), void ed.guardar({ forzar: true }))}>
                    Sobrescribir
                  </button>
                  <button type="button" className="btn" onClick={() => setSobrescribir(false)}>
                    Cancelar
                  </button>
                </>
              ) : (
                <button type="button" className="btn" onClick={() => setSobrescribir(true)} title={navegador ? "Se pierde lo de la otra pestaña" : "Se pierden los cambios de fuera"}>
                  {navegador ? "Quedarme con lo de aquí" : "Quedarme con lo de aquí (sobrescribir el del disco)"}
                </button>
              )}
            </div>
          )}
          {ed && <GestorAbierto />}
          {ed && vigasBorde && <DialogoVigasBorde onCerrar={() => setVigasBorde(false)} />}
          {ed && alinear && <DialogoAlinear onCerrar={() => setAlinear(false)} />}
          {versionesAbiertas && navegador && ed && (
            <DialogoVersiones
              id={navegador}
              nombre={e?.nombre ?? "el proyecto"}
              onCerrar={() => setVersionesAbiertas(false)}
              onRestaurada={() => {
                setVersionesAbiertas(false);
                ed.recargarDisco();
              }}
            />
          )}
          {recienCalculado && espacioValido !== "resultados" && espacioValido !== "comprobacion" && espacioValido !== "documentos" && espacioValido !== "revision" && e?.calculado && (
            // Flotando sobre la vista: como banda, empujaba el dibujo 39 px al aparecer y otra vez al irse
            <div className="aviso-flota aviso-calculado" role="status">
              <span className="min-w-0 flex-1">
                <strong>Calculado{e.origen !== "guardados" && proyecto.tiempos.calcular !== undefined ? ` en ${fmt(proyecto.tiempos.calcular, 1)} s` : ""}.</strong> Los resultados de esta versión ya se pueden ver.
              </span>
              <button
                type="button"
                className="btn btn-p"
                onClick={() => {
                  setRecienCalculado(false);
                  irA("resultados");
                }}
              >
                Ver resultados →
              </button>
              <button type="button" className="ib" aria-label="Cerrar el aviso" title="Cerrar" onClick={() => setRecienCalculado(false)}>
                <X size={15} />
              </button>
            </div>
          )}
          {ed?.guardado.tipo === "error" && (
            <div className="banda fail" role="alert">
              <span className="min-w-0 flex-1">
                <strong>No se guardó.</strong> {ed.guardado.mensaje} Los cambios siguen aquí.
              </span>
              <button type="button" className="btn" onClick={() => void ed.guardar()}>
                Reintentar
              </button>
            </div>
          )}

          {proyecto.fase === "error" && e && proyecto.errores.length > 0 && (
            // UI-27: por qué falló, a la vista (antes, sólo en una nota del navegador)
            <div className="banda fail" role="alert">
              <span className="min-w-0 flex-1">
                <strong>{e.compila ? "El cálculo falló." : "No se pudo compilar."}</strong> {proyecto.errores.map((d) => d.mensaje).join(" ")}
                {proyecto.errores.some((d) => d.ids?.length) && (
                  <>
                    {" "}
                    {[...new Set(proyecto.errores.flatMap((d) => d.ids ?? []))].slice(0, 8).map((id) => (
                      <button key={id} type="button" className="btn btn-sm ml-1" onClick={() => setElegidos([id])}>
                        {id}
                      </button>
                    ))}
                  </>
                )}
              </span>
              <button
                type="button"
                className="btn"
                onClick={verDiagnosticos}
              >
                Ver en Diagnósticos
              </button>
            </div>
          )}

          <main className="flex min-h-0 flex-1">
            {proyecto.fase === "error" && !e ? (
              <PantallaError p={proyecto} />
            ) : espacioValido === "comprobacion" ? (
              // §8.60: sin el cálculo de esta versión no se desmonta, porque el cuadro de pilares sigue a la vista y editable
              <ModoComprobacion rearmar={rearmar} onRearmar={() => setRearmar(false)} espera={sinCalculo ? <EsperaCalculo p={proyecto} donde="Comprobación" onModelo={() => irA("modelo")} /> : null} />
            ) : sinCalculo && e ? (
              <EsperaCalculo p={proyecto} donde={espacioValido === "revision" ? "Revisión" : "Resultados"} onModelo={() => irA("modelo")} />
            ) : espacioValido === "resultados" ? (
              <EspacioResultados />
            ) : espacioValido === "documentos" ? (
              <EspacioDocumentos />
            ) : espacioValido === "revision" ? (
              <EspacioRevision />
            ) : (
              <EspacioModelo key={espacioValido} espacio={espacioValido} />
            )}
          </main>

          <footer className="barra-estado">
            <span className="shrink-0 whitespace-nowrap mono" data-cursor="" aria-live="off" />
            {/* R-24: lo que no cabe, entero en el título */}
            <span className="min-w-0 shrink truncate" title={pie || undefined}>{pie}</span>
            <span className="min-w-0 flex-1 truncate" title={resultados || undefined}>{resultados}</span>
            {/* Lo que el worker lleva entre manos (proponer el armado, comprobar un tipo entero), esté donde esté el usuario */}
            <AvanceTareas cliente={proyecto.cliente} />
            <span className="shrink-0">kN · m</span>
            {e?.estadisticas && (
              <span className="shrink-0 whitespace-nowrap">
                {e.estadisticas.nudos} nudos{e.estadisticas.ecuaciones ? ` · ${e.estadisticas.ecuaciones} ecuaciones` : ""} · {e.estadisticas.barras} barras · {e.estadisticas.laminas} láminas
              </span>
            )}
            {e?.sha256Resultados && (
              // Las huellas de los resultados y del núcleo, para los bancos y en Revisión: en el pie eran códigos sin sentido (UI-43)
              <span hidden data-sha={e.sha256Resultados} data-origen={e.origen} />
            )}
          </footer>
        </div>
        {paleta && <Paleta ordenes={ordenes} objetos={objetos} onCerrar={() => setPaleta(false)} />}
      </ContextoVisor.Provider>
      </ContextoVistas.Provider>
    </ContextoPaneles.Provider>
  );
}

/**
 * Resultados o Revisión sin el cálculo de esta versión (UI-9): lo que pasa (se está calculando, no
 * compila, o se editó o se deshizo algo) y el botón para seguir, sin salir del espacio.
 */
function EsperaCalculo({ p, donde, onModelo }: { p: ProyectoAbierto; donde: string; onModelo: () => void }) {
  const e = p.estado!;
  const ed = p.edicion;
  const ocupado = p.fase === "calculando" || p.fase === "abriendo" || e.compilando || (p.desactualizado && !!ed?.pendiente);
  return (
    <div className="espera-calculo" role="status">
      <h1>{ocupado ? (p.fase === "calculando" ? "Calculando…" : "Leyendo lo editado…") : !e.compila ? "El modelo no compila" : p.fase === "error" ? "El cálculo falló" : "Los resultados eran de otra versión"}</h1>
      <p>
        {ocupado
          ? `${p.fase === "calculando" ? `Ahora, ${textoProgreso(p.progreso)}. ` : ""}${donde} sale en cuanto termine.`
          : !e.compila
            ? "Corrija los errores (en Modelo, pestaña Diagnósticos) y calcule de nuevo."
            : p.fase === "error"
              ? "El motivo está en la banda de arriba y en Diagnósticos."
              : `El proyecto cambió desde el último cálculo${ed?.rehacerEtiqueta ? ` (se deshizo «${ed.rehacerEtiqueta}»)` : ed?.deshacerEtiqueta ? ` («${ed.deshacerEtiqueta}»)` : ""}. Calcule para ver ${donde === "Revisión" ? "el informe" : "los resultados"} de esta versión.`}
      </p>
      <div className="flex gap-2">
        {!ocupado && e.compila && (
          <button type="button" className="btn btn-p" onClick={p.calcular}>
            <Play size={15} /> Calcular
          </button>
        )}
        <BotonCancelar p={p} />
        <button type="button" className="btn" onClick={onModelo}>
          Ir a Modelo
        </button>
      </div>
    </div>
  );
}

/**
 * Por qué no se pudo abrir (UI-28): el fichero (no es JSON, no pasa el esquema) o la app (el
 * núcleo no se descargó, el worker falló). Antes se culpaba siempre al fichero.
 */
function PantallaError({ p }: { p: ProyectoAbierto }) {
  const delFichero = p.errores.length > 0 && p.errores.every((d) => !d.codigo.startsWith("visor/"));
  const leer = p.errores.some((d) => d.codigo === "visor/fichero");
  const origen = p.fuente?.tipo === "origen" ? p.fuente.origen : null;
  return (
    <div className="mx-auto mt-16 w-[640px] max-w-full px-4">
      <h1 className="text-[15px] font-semibold">No se pudo abrir el proyecto</h1>
      <p className="mt-1 text-text-secondary">
        {delFichero
          ? `El fichero no es un proyecto válido. ${origen && !origen.navegador ? "Corríjalo: la app lo recargará sola al guardarlo." : "Corríjalo y vuelva a abrirlo."}`
          : leer
            ? "No se pudo leer el proyecto (el fichero se movió, o el navegador perdió el permiso para la carpeta)."
            : "La app no pudo prepararlo: no es un problema del proyecto. Compruebe la conexión (la primera vez se descarga el núcleo de cálculo) y vuelva a intentarlo."}
      </p>
      <ul className="mt-4 list-none p-0">
        {p.errores.map((d, i) => (
          <li key={i} className="border-b border-border-sub py-2 text-[12px]">
            <p>{d.mensaje}</p>
            <span className="mono text-[11px] text-text-tertiary">{d.codigo}</span>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex gap-2">
        {!delFichero && !leer && (
          <button type="button" className="btn btn-p" onClick={() => location.reload()}>
            Volver a intentarlo
          </button>
        )}
        <button type="button" className={`btn ${delFichero || leer ? "btn-p" : ""}`} onClick={() => location.assign(location.pathname)}>
          Volver a Mis proyectos
        </button>
      </div>
    </div>
  );
}
