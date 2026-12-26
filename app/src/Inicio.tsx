/**
 * Pantalla de inicio (fase AL, `docs/fem3d/almacen-local.md` §3.5): los proyectos de este navegador
 * (IndexedDB), uno nuevo, importar un proyecto.json y los ejemplos del repositorio. Abrir una carpeta
 * del disco queda aparte, para trabajar con el agente (AL-a). Cada proyecto se reconoce por el dibujo
 * de su estructura (`inicio/estampa.ts`); el último, en grande. También abre lo que diga la URL:
 *   ?local=<id>                                          (un proyecto del navegador)
 *   ?proyecto=<url del proyecto en el servidor local>   (se vigila, como una carpeta)
 *   ?ejemplo=<nombre>                                    (uno de EJEMPLOS o de BASICOS)
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowRight, Copy, Download, FolderOpen, History, Loader2, Moon, MoreHorizontal, Plus, Search, Sun, Terminal, Trash2, Upload, X } from "lucide-react";
import { useTheme } from "./tema/useTheme.ts";
import { leerProyecto } from "../../src/agente/proyecto.ts";
import { proyectoNuevo } from "../../src/editor/plantilla.ts";
import { serializar } from "../../src/editor/serializar.ts";
import { borrar, crear, duplicar, ficha, hayAlmacen, leer, listar, origenNavegador, persistente, type Ficha } from "./sesion/almacen.ts";
import { descargar, elegirCarpeta, hayCarpetas, origenCarpeta, origenUrl, proyectosEn, type Directorio } from "./sesion/origen.ts";
import { nombreFichero, type ProyectoAbierto } from "./sesion/useProyecto.ts";
import { MenuFlotante } from "./armazon/Disposicion.tsx";
import { DialogoVersiones } from "./armazon/Versiones.tsx";
import { Dialogo } from "./editor/Dialogos.tsx";
import { abrirGestor, cerrarGestor } from "./editor/referencia.tsx";
import { fechaCorta, fmt, plural } from "./fmt.ts";
import type { Resumen } from "./inicio/estampa.ts";
import { useEstampa } from "./inicio/estampas.ts";
import { Lamina } from "./inicio/Lamina.tsx";
import { soltarPintor } from "./inicio/pintor.ts";
import "./inicio/inicio.css";

/**
 * Proyectos de ejemplo, del más pequeño al más grande: obras enteras que entre todas usan cada herramienta
 * (`src/agente/ejemplosApp.test.ts` lo comprueba). Las escribe `scripts/ejemplos-app.ts` en `ejemplos/app/`;
 * no se tocan a mano.
 */
interface Ejemplar {
  titulo: string;
  detalle: string;
  cargar: () => Promise<string>;
}
export const EJEMPLOS: Record<string, Ejemplar> = {
  casa: { titulo: "Casa entre medianeras", detalle: "Hormigón, forjados de viguetas, zapatas de medianera y escalera.", cargar: () => import("../../ejemplos/app/casa.json?raw").then((m) => m.default) },
  vivienda: { titulo: "Vivienda unifamiliar", detalle: "Proyecto real: cubiertas reticulares a dos alturas y pérgola.", cargar: () => import("../../ejemplos/app/vivienda.json?raw").then((m) => m.default) },
  pareadas: { titulo: "Viviendas pareadas con sótano", detalle: "Muro de sótano, losa de cimentación, reticular y cubierta inclinada.", cargar: () => import("../../ejemplos/app/pareadas.json?raw").then((m) => m.default) },
  pueblo: { titulo: "Casa de pueblo con muros de carga", detalle: "Muros de ladrillo, viguetas metálicas y zapatas corridas.", cargar: () => import("../../ejemplos/app/pueblo.json?raw").then((m) => m.default) },
  madera: { titulo: "Casa de madera con porche", detalle: "Viguetas, cubierta de barras a dos aguas, faldones y fachadas.", cargar: () => import("../../ejemplos/app/madera.json?raw").then((m) => m.default) },
  nave: { titulo: "Nave de exposición y taller", detalle: "Pórticos de acero, correas, cruces, portón y chapa colaborante.", cargar: () => import("../../ejemplos/app/nave.json?raw").then((m) => m.default) },
  cultural: { titulo: "Centro cultural con graderío", detalle: "Forjado inclinado, vigas peraltadas, escalera en C y micropilotes.", cargar: () => import("../../ejemplos/app/cultural.json?raw").then((m) => m.default) },
  edificio: { titulo: "Edificio de viviendas con garaje", detalle: "El grande: siete plantas, dos portales y rampa de garaje. Tarda más en calcular.", cargar: () => import("../../ejemplos/app/edificio.json?raw").then((m) => m.default) },
};

/**
 * Casos básicos, de manual: una viga, un pórtico, una cercha… Su descripción dice qué mirar y cuánto tiene que
 * dar (`src/agente/ejemplosBasicos.test.ts` lo comprueba). También los escribe `scripts/ejemplos-app.ts`.
 */
export const BASICOS: Record<string, Ejemplar> = {
  vigas: { titulo: "Viga metálica", detalle: "Biapoyada, empotrada y en voladizo: cómo cambia el momento.", cargar: () => import("../../ejemplos/basicos/vigas.json?raw").then((m) => m.default) },
  continua: { titulo: "Viga continua de hormigón", detalle: "Tres vanos: el armado sigue la gráfica de momentos.", cargar: () => import("../../ejemplos/basicos/continua.json?raw").then((m) => m.default) },
  portico: { titulo: "Pórtico de nudos rígidos", detalle: "Acero, con carga vertical y un empuje de lado.", cargar: () => import("../../ejemplos/basicos/portico.json?raw").then((m) => m.default) },
  arriostrado: { titulo: "Estructura arriostrada", detalle: "Cuatro plantas de acero articuladas y sus diagonales.", cargar: () => import("../../ejemplos/basicos/arriostrado.json?raw").then((m) => m.default) },
  cercha: { titulo: "Cercha metálica", detalle: "16 m de luz: cordones, montantes y diagonales.", cargar: () => import("../../ejemplos/basicos/cercha.json?raw").then((m) => m.default) },
  nudillo: { titulo: "Cubierta de par y nudillo", detalle: "Madera, con la teja y la nieve en los faldones.", cargar: () => import("../../ejemplos/basicos/nudillo.json?raw").then((m) => m.default) },
  losa: { titulo: "Losa apoyada en sus lados", detalle: "Trabaja en las dos direcciones; las esquinas se levantan.", cargar: () => import("../../ejemplos/basicos/losa.json?raw").then((m) => m.default) },
  muro: { titulo: "Muro de contención", detalle: "En ménsula, con el empuje de tierras y su zapata.", cargar: () => import("../../ejemplos/basicos/muro.json?raw").then((m) => m.default) },
};
/** El ejemplo de `?ejemplo=<nombre>`: una obra o un caso básico. */
const ejemplar = (k: string): Ejemplar | undefined => EJEMPLOS[k] ?? BASICOS[k];

/** La extensión de Claude Desktop (`scripts/paquete-mcpb.ts`), publicada junto a la app en GitHub Pages. */
export const URL_EXTENSION = "https://jramirezbandera.github.io/concreta-FEM/concreta-fem.mcpb";

export async function abrirDesdeUrl(p: ProyectoAbierto): Promise<void> {
  const q = new URLSearchParams(location.search);
  // DO: `fem visor --nuevo` abre la obra nueva con sus datos y sus plantas, como «Proyecto nuevo»;
  // el parámetro se quita para que recargar no lo repita
  if (q.get("nuevo") === "1") {
    abrirGestor({ coleccion: "obra", inicio: true });
    q.delete("nuevo");
    history.replaceState(null, "", `${location.pathname}${q.size ? `?${q}` : ""}${location.hash}`);
  }
  const local = q.get("local");
  if (local && hayAlmacen()) {
    const f = await ficha(local).catch(() => null);
    if (f) return p.abrirOrigen(origenNavegador(f.id, f.nombre));
  }
  const url = q.get("proyecto");
  if (url) return p.abrirOrigen(origenUrl(url));
  const ej = q.get("ejemplo");
  const x = ej ? ejemplar(ej) : undefined;
  if (x) p.abrirTexto(await x.cargar(), `${ej}.json`);
}

const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Los proyectos que se ven sin pedir los demás: que los ejemplos no queden a varias pantallas. */
const A_LA_VISTA = 12;

/** «3 plantas · 23 pilares»; con lo que haya si no hay pilares. */
function enCorto(r: Resumen): string {
  const p = r.piezas;
  const pieza = p.pilares ? plural(p.pilares, "pilar", "pilares") : p.muros ? plural(p.muros, "muro") : p.barras ? plural(p.barras, "barra") : p.vigas ? plural(p.vigas, "viga") : null;
  return [plural(r.plantas, "planta"), pieza].filter(Boolean).join(" · ");
}

const textoDe = (id: string) => leer(id).then((l) => l?.texto ?? null);
const claveDe = (x: Ficha) => `${x.id}@${x.sello}`;

interface Acciones {
  abrir: (x: Ficha) => void;
  exportar: (x: Ficha) => void;
  versiones: (x: Ficha) => void;
  duplicar: (x: Ficha) => void;
  pedirBorrar: (x: Ficha) => void;
}

function MenuProyecto({ x, a, clase = "" }: { x: Ficha; a: Acciones; clase?: string }) {
  return (
    <MenuFlotante
      etiqueta={`Acciones de ${x.nombre}`}
      boton={({ abierto, alternar, ref }) => (
        <button ref={ref} type="button" className={`ib ${clase}`} aria-label={`Acciones de ${x.nombre}`} title="Exportar, versiones, duplicar o borrar" aria-haspopup="menu" aria-expanded={abierto} onClick={alternar}>
          <MoreHorizontal size={16} />
        </button>
      )}
    >
      <button type="button" onClick={() => a.exportar(x)}>
        <Download size={15} /> Exportar (.json)
      </button>
      <button type="button" onClick={() => a.versiones(x)}>
        <History size={15} /> Versiones anteriores…
      </button>
      <button type="button" onClick={() => a.duplicar(x)}>
        <Copy size={15} /> Duplicar
      </button>
      <span className="herr-sep" aria-hidden="true" />
      <button type="button" className="ini-borrar" onClick={() => a.pedirBorrar(x)}>
        <Trash2 size={15} /> Borrar…
      </button>
    </MenuFlotante>
  );
}

/** El último proyecto, en grande: su estructura con las cotas de sus plantas y lo que la identifica. */
function Portada({ x, a, ocupado }: { x: Ficha; a: Acciones; ocupado: boolean }) {
  const e = useEstampa(claveDe(x), () => textoDe(x.id), true);
  const r = e?.resumen;
  const p = r?.piezas;
  const piezas = p
    ? [
        p.pilares && plural(p.pilares, "pilar", "pilares"),
        p.vigas && plural(p.vigas, "viga"),
        p.barras && plural(p.barras, "barra"),
        p.forjados && plural(p.forjados, "forjado"),
        p.muros && plural(p.muros, "muro"),
        p.escaleras && plural(p.escaleras, "escalera"),
      ].filter(Boolean)
    : [];
  const datos: [string, string][] = [["Modificado", fechaCorta(x.modificado)]];
  if (r?.municipio) datos.push(["Municipio", r.municipio]);
  if (r) datos.push(["Altura", `${plural(r.plantas, "planta")}, ${fmt(r.alto, 2)} m`]);
  if (piezas.length) datos.push(["Piezas", piezas.join(", ")]);
  if (r?.materiales.length) datos.push(["Materiales", r.materiales.join(", ")]);
  return (
    <article className="ini-portada">
      <button type="button" className="ini-portada-abrir" onClick={() => a.abrir(x)} disabled={ocupado} aria-label={`Abrir ${x.nombre}`}>
        <Lamina estampa={e} niveles margenes={{ arriba: 36, derecha: 150, abajo: 36, izquierda: 24 }} />
      </button>
      <div className="ini-portada-datos">
        <p className="ini-portada-antes">Último proyecto</p>
        <h2 title={x.nombre}>{x.nombre}</h2>
        <dl>
          {datos.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <div className="ini-portada-pie">
          <button type="button" className="btn btn-p" onClick={() => a.abrir(x)} disabled={ocupado}>
            Continuar <ArrowRight size={15} />
          </button>
          <MenuProyecto x={x} a={a} />
        </div>
      </div>
    </article>
  );
}

function Proyecto({ x, a, ocupado }: { x: Ficha; a: Acciones; ocupado: boolean }) {
  const e = useEstampa(claveDe(x), () => textoDe(x.id));
  return (
    <li className="ini-ficha">
      <button type="button" className="ini-ficha-abrir" onClick={() => a.abrir(x)} disabled={ocupado} aria-label={`Abrir ${x.nombre}`}>
        <Lamina estampa={e} />
        <span className="ini-ficha-nombre" title={x.nombre}>
          {x.nombre}
        </span>
        <span className="ini-ficha-nota">{e ? enCorto(e.resumen) : "\u00a0"}</span>
        <span className="ini-ficha-nota">Modificado {fechaCorta(x.modificado)}</span>
      </button>
      <MenuProyecto x={x} a={a} clase="ini-ficha-menu" />
    </li>
  );
}

function Ejemplo({ k, abrir, ocupado }: { k: string; abrir: () => void; ocupado: boolean }) {
  const x = ejemplar(k)!;
  const e = useEstampa(`ejemplo:${k}`, x.cargar);
  return (
    <li className="ini-ficha">
      <button type="button" className="ini-ficha-abrir" onClick={abrir} disabled={ocupado}>
        <Lamina estampa={e} />
        <span className="ini-ficha-nombre">{x.titulo}</span>
        <span className="ini-ficha-nota ini-ficha-detalle">{x.detalle}</span>
      </button>
    </li>
  );
}

export function Inicio({ proyecto }: { proyecto: ProyectoAbierto }) {
  const [elegir, setElegir] = useState<{ dir: Directorio; ficheros: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [encima, setEncima] = useState(false);
  const [nuevo, setNuevo] = useState<string | null>(null);
  const [mios, setMios] = useState<Ficha[] | null>(null);
  const [borrando, setBorrando] = useState<Ficha | null>(null);
  const [versionesDe, setVersionesDe] = useState<Ficha | null>(null);
  const [persiste, setPersiste] = useState<boolean | null>(null);
  /** C-13: creando o importando en el navegador (la ref, para el segundo envío del mismo instante). */
  const [creando, setCreando] = useState(false);
  const creandoRef = useRef(false);
  const [filtro, setFiltro] = useState("");
  const [todos, setTodos] = useState(false);
  const [agente, setAgente] = useState(false);
  /** Entradas y salidas del arrastre: `dragleave` salta también al pasar a un hijo. */
  const arrastre = useRef(0);
  const { theme, toggleTheme } = useTheme();
  const ocupado = proyecto.fase === "abriendo" || proyecto.fase === "calculando";
  const almacen = hayAlmacen();

  const releer = useCallback(() => {
    if (!almacen) return;
    listar().then(setMios, (e: unknown) => setError(`No se pudo leer la lista de proyectos del navegador: ${mensaje(e)}`));
    persistente().then(setPersiste, () => setPersiste(null));
  }, [almacen]);
  useEffect(releer, [releer]);
  // El contexto WebGL de los dibujos es del inicio: al abrir un proyecto se suelta
  useEffect(() => soltarPintor, []);

  const abrir = (f: Ficha) => proyecto.abrirOrigen(origenNavegador(f.id, f.nombre));

  const carpeta = async () => {
    setError(null);
    try {
      const dir = await elegirCarpeta();
      if (!dir) return;
      const ficheros = await proyectosEn(dir);
      if (!ficheros.length) setError(`En la carpeta ${dir.name} no hay ningún .json con el esquema concreta-fem/proyecto@1.`);
      else if (ficheros.length === 1) proyecto.abrirOrigen(origenCarpeta(dir, ficheros[0]!));
      else setElegir({ dir, ficheros });
    } catch (e) {
      setError(mensaje(e));
    }
  };

  /** Proyecto nuevo, en el navegador; sin IndexedDB (algún modo privado), se abre y guardar lo descarga. */
  const crearNuevo = async () => {
    // C-13: un doble clic en «Crear» (o Intro dos veces) creaba dos proyectos
    if (nuevo === null || creandoRef.current) return;
    const nombre = nuevo.trim() || "Proyecto nuevo";
    const texto = serializar(proyectoNuevo(nombre));
    // Lo primero de una obra nueva son sus datos y sus plantas (DO): se abren en cuanto el editor lo esté
    abrirGestor({ coleccion: "obra", inicio: true });
    if (!almacen) return proyecto.abrirTexto(texto, nombreFichero(nombre));
    creandoRef.current = true;
    setCreando(true);
    try {
      abrir(await crear(texto));
    } catch (e) {
      cerrarGestor();
      setError(`No se pudo crear el proyecto en el navegador: ${mensaje(e)}`);
    } finally {
      creandoRef.current = false;
      setCreando(false);
    }
  };

  /** Importar: un proyecto válido pasa al navegador; uno que no pasa el esquema se abre sin guardar, con sus errores. */
  const importar = async (f: File | undefined) => {
    if (!f || creandoRef.current) return;
    setError(null);
    creandoRef.current = true;
    setCreando(true);
    try {
      const texto = await f.text();
      const l = leerProyecto(texto);
      if (!l.valido || !almacen) return proyecto.abrirTexto(texto, f.name);
      // Se guarda el texto canónico (el mismo contenido y la misma huella)
      abrir(await crear(serializar(l.proyecto), f.name.replace(/\.json$/i, "")));
    } catch (e) {
      setError(`No se pudo importar ${f.name}: ${mensaje(e)}`);
    } finally {
      creandoRef.current = false;
      setCreando(false);
    }
  };

  // C-11: las acciones de la lista dicen por qué fallan (IndexedDB, el ejemplo sin conexión); antes el botón no hacía nada
  const exportar = async (x: Ficha) => {
    try {
      const l = await leer(x.id);
      if (l) descargar(l.texto, nombreFichero(x.nombre));
      else setError(`No se pudo exportar ${x.nombre}: ya no está en este navegador.`);
    } catch (e) {
      setError(`No se pudo exportar ${x.nombre}: ${mensaje(e)}`);
    }
  };
  const borrarProyecto = (x: Ficha) =>
    borrar(x.id).then(
      () => {
        setBorrando(null);
        releer();
      },
      (e: unknown) => {
        setBorrando(null);
        setError(`No se pudo borrar ${x.nombre}: ${mensaje(e)}`);
      },
    );
  const duplicarProyecto = (x: Ficha) => duplicar(x.id).then(releer, (e: unknown) => setError(`No se pudo duplicar ${x.nombre}: ${mensaje(e)}`));
  const abrirEjemplo = (k: string, e: { cargar: () => Promise<string> }) => {
    setError(null);
    e.cargar().then(
      (t) => proyecto.abrirTexto(t, `${k}.json`),
      (x: unknown) => setError(`No se pudo cargar el ejemplo (¿sin conexión?): ${mensaje(x)}`),
    );
  };


  const buscar = filtro.trim().toLocaleLowerCase("es");
  const n = mios?.length ?? 0;
  // Buscando, todos los que casan; si no, los que siguen al de la portada
  const lista = buscar ? (mios ?? []).filter((x) => x.nombre.toLocaleLowerCase("es").includes(buscar)) : (mios ?? []).slice(1);
  const visibles = buscar || todos ? lista : lista.slice(0, A_LA_VISTA);
  const acciones: Acciones = {
    abrir,
    exportar: (x) => void exportar(x),
    versiones: setVersionesDe,
    duplicar: (x) => void duplicarProyecto(x),
    pedirBorrar: setBorrando,
  };

  return (
    <div
      className="inicio"
      onDragEnter={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        arrastre.current++;
        setEncima(true);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => {
        arrastre.current = Math.max(0, arrastre.current - 1);
        if (!arrastre.current) setEncima(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        arrastre.current = 0;
        setEncima(false);
        void importar(e.dataTransfer.files[0]);
      }}
    >
      <header className="ini-lateral">
        <div className="ini-marca">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" />
          <h1>
            Concreta <span>FEM 3D</span>
          </h1>
        </div>

        <div className="ini-acciones">
          {nuevo === null ? (
            <button type="button" className="btn btn-p ini-nuevo" onClick={() => setNuevo("")} disabled={ocupado}>
              <Plus size={16} /> Proyecto nuevo
            </button>
          ) : (
            <form
              className="ini-form"
              onSubmit={(e) => {
                e.preventDefault();
                void crearNuevo();
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") setNuevo(null);
              }}
            >
              <label htmlFor="ini-nombre">Nombre del proyecto</label>
              {/* Un nombre es texto, no un número: la letra de la interfaz, no la monoespaciada de `.sel` */}
              <input id="ini-nombre" className="sel" style={{ fontFamily: "var(--font-sans)" }} autoFocus aria-label="Nombre del proyecto" placeholder="Proyecto nuevo" value={nuevo} onChange={(e) => setNuevo(e.target.value)} />
              {!almacen && <p>Este navegador no guarda proyectos (¿modo privado?): guardar lo descargará.</p>}
              <span>
                <button type="submit" className="btn btn-p" disabled={creando}>
                  {creando ? "Creando…" : "Crear"}
                </button>
                <button type="button" className="btn" onClick={() => setNuevo(null)} disabled={creando}>
                  Cancelar
                </button>
              </span>
            </form>
          )}
          {/* C-21: el foco está en el input (sr-only); el anillo lo pinta `:has(input:focus-visible)` */}
          <label className="ini-accion" data-off={ocupado || creando}>
            <Upload size={16} aria-hidden="true" /> Importar un proyecto…
            <input
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={(e) => {
                // Vaciado, para que volver a elegir el mismo fichero tras un error lo vuelva a leer (C-37)
                const f = e.target.files?.[0];
                e.target.value = "";
                void importar(f);
              }}
              disabled={ocupado || creando}
            />
          </label>
          <button type="button" className="ini-accion" onClick={() => void carpeta()} disabled={!hayCarpetas() || ocupado} title={hayCarpetas() ? "Abrir una carpeta: el proyecto se guarda en el disco, donde también lo ve el agente" : "Abrir una carpeta: hace falta Chrome o Edge"}>
            <FolderOpen size={16} aria-hidden="true" /> Abrir una carpeta…
          </button>
        </div>

        {error && (
          <p role="alert" className="msj fail ini-error">
            <span>{error}</span>
            <button type="button" className="ib-chip" aria-label="Cerrar el aviso" onClick={() => setError(null)}>
              <X size={14} />
            </button>
          </p>
        )}

        <div className="ini-pie">
          <button type="button" className="ini-accion" onClick={() => setAgente(true)}>
            <Terminal size={16} aria-hidden="true" /> Trabajar con el agente…
          </button>
          <button type="button" className="ini-accion" onClick={toggleTheme}>
            {theme === "dark" ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />} {theme === "dark" ? "Tema claro" : "Tema oscuro"}
          </button>
          {almacen &&
            (persiste === false && n ? (
              <p className="ini-aviso">
                <AlertTriangle size={14} aria-hidden="true" />
                <span>Este navegador podría borrar los proyectos si se queda sin espacio. Exporte los importantes.</span>
              </p>
            ) : (
              <p>Los proyectos se guardan solos en este navegador. Para llevar uno a otro equipo, expórtelo.</p>
            ))}
        </div>
      </header>

      <main className="ini-hoja">
        {almacen && (
          <section aria-label="Mis proyectos">
            {mios === null ? (
              <div className="ini-portada" aria-busy="true" />
            ) : !n ? (
              <div className="ini-primera">
                <h2>Aún no hay proyectos en este navegador</h2>
                <p>Empiece uno nuevo por sus plantas, importe un proyecto.json o abra uno de estos ejemplos para ver cómo se trabaja.</p>
              </div>
            ) : (
              <>
                {!buscar && <Portada x={mios[0]!} a={acciones} ocupado={ocupado} />}
                {n > 1 && (
                  <div className="ini-titulo">
                    <h2>Mis proyectos</h2>
                    <span className="ini-cuenta">{n}</span>
                    {n > 5 && (
                      <span className="ini-buscar">
                        <Search size={14} aria-hidden="true" />
                        <input type="search" className="sel" style={{ paddingLeft: 28, fontFamily: "var(--font-sans)" }} placeholder="Buscar" aria-label="Buscar en mis proyectos" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
                      </span>
                    )}
                  </div>
                )}
                {buscar && !lista.length && <p className="ini-nada">Ningún proyecto contiene «{filtro.trim()}».</p>}
                {!!visibles.length && (
                  <ul className="ini-fichas">
                    {visibles.map((x) => (
                      <Proyecto key={x.id} x={x} a={acciones} ocupado={ocupado} />
                    ))}
                  </ul>
                )}
                {visibles.length < lista.length && (
                  <button type="button" className="btn ini-todos" onClick={() => setTodos(true)}>
                    Ver los {lista.length - visibles.length} restantes
                  </button>
                )}
              </>
            )}
          </section>
        )}

        <section aria-label="Ejemplos">
          <div className="ini-titulo">
            <h2>Ejemplos</h2>
            <span className="ini-cuenta">Se abren sin guardar</span>
          </div>
          <ul className={n ? "ini-fichas" : "ini-fichas ini-solas"}>
            {Object.keys(EJEMPLOS).map((k) => (
              <Ejemplo key={k} k={k} ocupado={ocupado} abrir={() => abrirEjemplo(k, EJEMPLOS[k]!)} />
            ))}
          </ul>
        </section>

        <section aria-label="Casos básicos">
          <div className="ini-titulo">
            <h2>Casos básicos</h2>
            <span className="ini-cuenta">Su descripción dice cuánto tiene que dar cada uno</span>
          </div>
          <ul className={n ? "ini-fichas" : "ini-fichas ini-solas"}>
            {Object.keys(BASICOS).map((k) => (
              <Ejemplo key={k} k={k} ocupado={ocupado} abrir={() => abrirEjemplo(k, BASICOS[k]!)} />
            ))}
          </ul>
        </section>
      </main>

      {ocupado && (
        <p role="status" className="aviso-flota ini-abriendo">
          <Loader2 size={15} className="animate-spin" aria-hidden="true" /> {proyecto.fase === "abriendo" ? "Abriendo el proyecto…" : "Calculando…"}
        </p>
      )}

      {encima && (
        <div className="ini-soltar">
          <div>
            <Upload size={28} aria-hidden="true" />
            <strong>Suelte el proyecto.json para importarlo</strong>
            <span>{almacen ? "Se guardará en Mis proyectos." : "Se abrirá sin guardar."}</span>
          </div>
        </div>
      )}

      {borrando && (
        <Dialogo
          titulo={`Borrar ${borrando.nombre}`}
          onCerrar={() => setBorrando(null)}
          pie={
            <>
              <button type="button" className="btn" autoFocus onClick={() => setBorrando(null)}>
                Cancelar
              </button>
              <button type="button" className="btn btn-peligro" onClick={() => void borrarProyecto(borrando)}>
                Borrar
              </button>
            </>
          }
        >
          Se borran el proyecto y sus versiones de este navegador. No se puede deshacer.
        </Dialogo>
      )}
      {elegir && (
        <Dialogo
          titulo={`Proyectos en ${elegir.dir.name}`}
          onCerrar={() => setElegir(null)}
          pie={
            <button type="button" className="btn" onClick={() => setElegir(null)}>
              Cancelar
            </button>
          }
        >
          <ul className="ini-ficheros">
            {elegir.ficheros.map((f) => (
              <li key={f}>
                <button type="button" onClick={() => proyecto.abrirOrigen(origenCarpeta(elegir.dir, f))}>
                  {f}
                </button>
              </li>
            ))}
          </ul>
        </Dialogo>
      )}
      {agente && (
        <Dialogo
          titulo="Trabajar con el agente"
          onCerrar={() => setAgente(false)}
          pie={
            <>
              <button type="button" className="btn" onClick={() => setAgente(false)}>
                Cerrar
              </button>
              {/* agente.md §13.4: el paquete se publica con la web (pages.yml); con la dirección entera, para que
                  también valga en el visor local y en desarrollo, donde no está */}
              <a className="btn btn-p" href={URL_EXTENSION} download>
                <Download size={15} /> Descargar la extensión
              </a>
            </>
          }
        >
          <p>Con Claude Desktop, el agente modela, calcula, consulta y revisa los proyectos de una carpeta de su equipo, y abre esta app sobre ellos.</p>
          <ol className="ini-pasos">
            <li>
              <strong>Instale la extensión.</strong> Abra el fichero descargado con Claude Desktop (doble clic, o arrástrelo a Configuración → Extensiones) y pulse «Instalar».
            </li>
            <li>
              <strong>Lleve el proyecto a una carpeta.</strong> «Pasar a una carpeta», en el menú de la app. Uno exportado también vale, con el nombre que tenga.
            </li>
            <li>
              <strong>Dé a Claude la ruta del fichero.</strong> Con la carpeta abierta aquí, la app se recarga sola cuando el agente lo cambia.
            </li>
          </ol>
          <p className="ini-nota">Cuando haya una versión nueva de la app, descargue e instale otra vez la extensión.</p>
        </Dialogo>
      )}
      {versionesDe && (
        <DialogoVersiones
          id={versionesDe.id}
          nombre={versionesDe.nombre}
          onCerrar={() => setVersionesDe(null)}
          onRestaurada={() => {
            const x = versionesDe;
            setVersionesDe(null);
            abrir(x);
          }}
        />
      )}
    </div>
  );
}
