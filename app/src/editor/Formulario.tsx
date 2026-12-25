/**
 * El inspector como formulario del objeto elegido (V2a, §6.2): las columnas de su tabla, una por
 * línea, con su unidad, por grupos («Sección», «Material y peso»…). Se escribe igual que en la tabla
 * (Intro o salir del campo), con las mismas funciones puras: un dato que no vale no entra y se dice
 * por qué.
 *
 * Lo que ayuda a meter los datos (de la prueba de uso del 2026-10-28): lo obligatorio va marcado
 * con «*» y, vacío, lo dice el campo; un campo opcional vacío enseña lo que vale (`estadoCampos`); la
 * ayuda de cada campo sale en un globo al pasar el ratón por su «?» (`Ayuda`); y un forjado lleva su
 * croquis (`CroquisForjado.tsx`), enlazado con sus campos. Un pilar, la lista de sus tramos con la
 * sección de cada uno (`FichaPilar.tsx`).
 */
import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type ComponentType, type ReactNode } from "react";
import { operacionFila } from "../../../src/editor/edicion.ts";
import { conHuecos } from "../../../src/editor/escaleras.ts";
import { moverPilar } from "../../../src/editor/estirar.ts";
import { croquisForjado, croquisViga, estadoCampos, type EstadoCampo } from "../../../src/editor/ficha.ts";
import { comoUna } from "../../../src/editor/gestores.ts";
import { leerPlanos } from "../../../src/editor/aguas.ts";
import { columnasComunes, operacionVarios, type ColumnaComun } from "../../../src/editor/varios.ts";
import { desglosePesoFila, DEF_TABLAS, conActual, contexto, filaConValor, objetosTabla, tablaDeObjeto, tipologiaFila, type Columna, type NombreTabla } from "../../../src/editor/tablas.ts";
import type { Fila } from "../../../src/editor/celdas.ts";
import type { Contexto } from "../../../src/editor/tablas.ts";
import { Ayuda } from "../componentes/Ayuda.tsx";
import { Elegido, TextoOpcion } from "../componentes/Desplegable.tsx";
import { Seccion } from "../componentes/comunes.tsx";
import { useVisor } from "../contexto.ts";
import { PlantaForjado, SeccionForjado } from "./CroquisForjado.tsx";
import { FachadaPanel } from "./FichaFachada.tsx";
import { SeccionEscaleraPanel } from "./CroquisEscalera.tsx";
import { FaldonPanel } from "./FichaFaldon.tsx";
import { HuecosFachada, PorcheFaldon, VientoCara, VientoForjado } from "./VientoCara.tsx";
import { EjeViga, PosicionViga, SeccionViga } from "./CroquisViga.tsx";
import { ValorCarga } from "./FichaCarga.tsx";
import { ArmadoBaseForjado, FijarAbacos, PesoForjado, RigidezAligeradoPanel, TerrenoForjado } from "./FichaForjado.tsx";
import { TramosPilarPanel } from "./FichaPilar.tsx";
import { AlzadoMuroPanel } from "./FichaMuro.tsx";
import { FormFabrica } from "./FormFabrica.tsx";
import { ElegirAccion } from "./ElegirAccion.tsx";
import { breve, esMedio, esTercio } from "./presentacion.ts";
import { FIJO, SelectorPuntoFijo } from "./PuntoFijo.tsx";
import { BaseFabrica, BaseVinculo, CoartadosFicha, UnionesEsquema } from "./Vinculos.tsx";
import type { PuntoFijo } from "../../../src/compilador/fisico.ts";
import { abrirGestor, ARTICULO, esDelGestor, OpcionesGestor, pedidoCampo } from "./referencia.tsx";
import { esSimbolo, fmt } from "../fmt.ts";
import { ChapaDeFila, TipologiaViguetaPanel } from "./TipologiaVigueta.tsx";
import { useAlCambiar } from "./useAlCambiar.ts";
import { Plegado } from "../componentes/Plegado.tsx";
import { PendienteVarios } from "./AguasForjado.tsx";
import { PendienteForjado, resumenPendiente } from "./PendienteForjado.tsx";

/** El grupo que va plegado: lo que casi nunca hace falta (2026-10-28, cargas). */
const AVANZADAS = "Opciones avanzadas";
/** Los puntos en planta, que se cambian en el dibujo: plegados (un contorno de treinta vértices en una caja no se lee). */
const COORDENADAS = "Coordenadas";
/** Lo que sólo cuenta si una rampa cruza la pieza (LI7 a LI9). */
const RAMPA = "Con una rampa";
/** El de un forjado con su desnivel o su plano inclinado, que se da sobre su dibujo (`PendienteForjado.tsx`). */
const COTA_FORJADO = "Cota y pendiente";
/** El primer grupo, sin título: la cabecera ya dice qué es. */
const GENERAL = "General";
const PLEGADOS: ReadonlySet<string> = new Set([AVANZADAS, COORDENADAS, RAMPA]);
/** Los de una tabla que van plegados con lo que valen en su título (un forjado: lo que casi siempre sale solo). */
const PLEGADOS_EN: Partial<Record<NombreTabla, Readonly<Record<string, (f: Fila, ctx: Contexto) => string>>>> = {
  forjados: {
    "Peso propio": (f, ctx) => {
      const pp = (f.pp ?? "").trim();
      if (pp) return `${pp} kN/m², escrito`;
      const d = desglosePesoFila(f, ctx);
      return d ? `${fmt(d.pp, 2)} kN/m²` : "falta";
    },
    [COTA_FORJADO]: (f, ctx) => {
      const inclinado = resumenPendiente(f, ctx);
      if (inclinado) return inclinado;
      const d = (f.desnivel ?? "").trim();
      return `${d && d !== "0" ? `${d.replace("-", "−")} m` : "en la cota"}${(f.tipo ?? "").trim() === "cimentacion" ? "" : " · horizontal"}`;
    },
    "Rigidez del aligerado": (f) => ((f.multiplicadores ?? "").trim() ? "la mía" : "calculada"),
  },
  vigas: { "Eje de cálculo": (f) => ((f.insercion ?? "").trim() === "superior" ? "en el centro de la viga" : "en el forjado") },
};

/** El grupo de un faldón con su dibujo: qué piezas reciben el tablero (VC). */
const APOYOS_FALDON = "Dónde apoya";
const VIENTO_CARA = "Viento";
const CPE = ["cpe+X", "cpe-X", "cpe+Y", "cpe-Y"] as const;

/** Los grupos de campos de una tabla, en orden; lo que no está en ninguno va al final, sin título. */
const GRUPOS: Partial<Record<NombreTabla, readonly (readonly [string, readonly string[]])[]>> = {
  forjados: [
    [GENERAL, ["id", "nombre", "planta", "tipo"]],
    ["Sección", ["chapa", "espesor", "material", "intereje", "nervio", "cantoBovedilla", "capa", "caseton", "seccion", "continuas", "bovedilla"]],
    ["Terreno", ["balasto", "horizontal", "tension"]],
    ["Geometría en planta", ["direccion", "paso", "abacosPilares"]],
    ["Peso propio", ["pp", "relleno", "procedencia"]],
    [COTA_FORJADO, ["desnivel", "plano"]],
    ["Rigidez del aligerado", ["multiplicadores"]],
    [COORDENADAS, ["contorno", "huecos", "abacos"]],
  ],
  pilares: [
    [GENERAL, ["id", "nombre"]],
    ["Posición", ["x", "y", "giro"]],
    ["Punto fijo", ["fijo"]],
    ["Plantas y sección", ["desde", "hasta", "seccion"]],
    ["Tramos", ["tramos"]],
    ["Base", ["base"]],
    ["Unión con el nudo", ["libBase", "libCabeza"]],
    [RAMPA, ["cambioSeccion", "nivelCabeza"]],
  ],
  vigas: [
    [GENERAL, ["id", "nombre"]],
    ["Planta y sección", ["planta", "seccion"]],
    ["Posición", ["posicion"]],
    ["Uniones", ["libInicio", "libFin"]],
    ["Eje de cálculo", ["insercion"]],
    [RAMPA, ["nivel"]],
    [COORDENADAS, ["puntos"]],
  ],
  barras: [
    [GENERAL, ["id", "nombre"]],
    ["Inicio", ["plantaInicio", "xInicio", "yInicio"]],
    ["Fin", ["plantaFin", "xFin", "yFin"]],
    ["Sección", ["seccion", "giro", "soloTraccion"]],
    ["Uniones", ["libInicio", "libFin"]],
    [RAMPA, ["nivelInicio", "nivelFin"]],
  ],
  escaleras: [
    [GENERAL, ["id", "nombre"]],
    ["Medidas", ["tipo", "desde", "hasta", "forma", "giro", "ancho", "ojo", "meseta", "tabicas", "pisos", "huella", "canto", "material", "peso"]],
    ["Apoyo del rellano", ["apoyo", "en", "espesor", "materialMurete", "pie", "sobre", "b", "h"]],
    ["Cargas", ["solado", "uso", "izquierdo", "derecho", "muertas", "casoUso"]],
    ["Uso y sismo", ["restringida", "deslizante"]],
    [COORDENADAS, ["x", "y", "direccion"]],
  ],
  faldones: [
    [GENERAL, ["id", "nombre", "planta"]],
    [APOYOS_FALDON, ["apoya"]],
    [VIENTO_CARA, ["abierta", "obstruccion", ...CPE]],
    [COORDENADAS, ["contorno", "huecos"]],
  ],
  fachadas: [
    [GENERAL, ["id", "nombre", "planta", "desde"]],
    [APOYOS_FALDON, ["trabaja", "apoya"]],
    [VIENTO_CARA, ["huecos", ...CPE]],
    [COORDENADAS, ["puntos"]],
  ],
  apoyos: [
    [GENERAL, ["id", "planta"]],
    ["Posición", ["x", "y"]],
    ["Lo que sujeta", ["coartados"]],
  ],
  apoyosLineales: [
    [GENERAL, ["id", "planta"]],
    ["Lo que sujeta", ["coartados"]],
    [COORDENADAS, ["puntos"]],
  ],
  muros: [
    [GENERAL, ["id", "nombre"]],
    ["Plantas y sección", ["desde", "hasta", "espesor", "material"]],
    ["Base", ["base"]],
    ["Tramos y huecos", ["huecos"]],
    [COORDENADAS, ["puntos"]],
  ],
  murosFabrica: [
    [GENERAL, ["id", "nombre"]],
    ["Plantas y sección", ["desde", "hasta", "espesor", "material"]],
    ["Arranque", ["base"]],
    ["Tramos y huecos", ["huecos"]],
    [COORDENADAS, ["puntos"]],
  ],
  casos: [
    ["El caso", ["id", "nombre", "pesoPropio"]],
    ["Para las combinaciones", ["tipo", "psi", "familia", "duracion"]],
    ["Según la acción", ["permanente", "direccion", "signo", "derivadoDe"]],
  ],
  cargas: [
    ["La carga", ["id", "tipo", "caso", "planta", "sobre"]],
    ["Dónde", ["x", "y", "puntos"]],
    ["Valor", ["q", "qb", "F", "M", "lado", "z0", "z1", "p0", "p1"]],
    [AVANZADAS, ["ejes", "desde", "hasta"]],
  ],
};

/** El nombre de un campo según la fila, si no es su título de la tabla («sobre» de una carga de viga es «viga»). */
const TITULO_EN: Partial<Record<NombreTabla, (clave: string, f: Fila) => string | undefined>> = {
  forjados: (clave, f) => ((f.chapa ?? "").trim() && clave === "espesor" ? "canto del forjado" : (f.chapa ?? "").trim() && clave === "continuas" ? "losa continua" : clave === "seccion" && (f.capa ?? "").trim() ? "perfil" : undefined),
  cargas: (clave, f) => {
    const tipo = (f.tipo ?? "").trim().toLowerCase();
    if (clave === "sobre") return ({ viga: "viga", pilar: "pilar", empuje: "muro", superficie: "forjado" } as Record<string, string>)[tipo];
    if (clave === "puntos") return ({ lineal: "recorrido", superficie: "zona" } as Record<string, string>)[tipo];
    if (clave === "x" || clave === "y") return `${clave} del punto`;
  },
};

/** ¿Se abre el grupo plegado? Sí si algo de él no está en su valor por defecto. */
const ABRIR_AVANZADAS: Partial<Record<NombreTabla, (f: Fila) => boolean>> = {
  cargas: (f) => (f.ejes ?? "").trim().toLowerCase() === "local" || !!(f.desde ?? "").trim() || !!(f.hasta ?? "").trim(),
};

/** Las columnas por grupos (`GRUPOS`); una tabla sin grupos, un solo grupo sin título. */
function agrupar<T>(tabla: NombreTabla, cosas: readonly T[], clave: (x: T) => string): { titulo: string | null; cosas: T[] }[] {
  const g = GRUPOS[tabla];
  if (!g) return [{ titulo: null, cosas: [...cosas] }];
  const r = g.map(([titulo, claves]) => ({ titulo: titulo as string | null, cosas: claves.flatMap((k) => cosas.filter((x) => clave(x) === k)) }));
  const resto = cosas.filter((x) => !g.some(([, claves]) => claves.includes(clave(x))));
  if (resto.length) r.push({ titulo: null, cosas: resto });
  return r.filter((x) => x.cosas.length);
}

interface PropsCroquis {
  id: string;
  fila: Fila;
  ctx: Contexto;
  activo: string | null;
  onCampo: (clave: string) => void;
  /** Escribe un campo, como si se tecleara. */
  escribir: (clave: string, valor: string) => void;
  /** Escribe varios campos en un paso de deshacer. */
  escribirVarios: (cambios: Readonly<Record<string, string>>) => void;
  errores: Readonly<Record<string, string>>;
  rigidezReticular: "uniforme" | "bruta";
}

/** El dibujo (o la tabla) que encabeza un grupo de una tabla. */
const CROQUIS: Partial<Record<NombreTabla, Record<string, ComponentType<PropsCroquis>>>> = {
  forjados: {
    "Geometría en planta": ({ id, fila, ctx, activo, onCampo }) => (
      <>
        <PlantaForjado c={croquisForjado(fila, ctx)} activo={activo} onCampo={onCampo} />
        {(fila.abacosPilares ?? "").trim() && <FijarAbacos losa={id} />}
      </>
    ),
    Sección: ({ id, fila, ctx, activo, onCampo, escribirVarios }) => (
      <>
        {(fila.tipo ?? "").trim() === "unidireccional" && <TipologiaViguetaPanel id={id} fila={fila} ctx={ctx} escribirVarios={escribirVarios} />}
        <SeccionForjado c={croquisForjado(fila, ctx)} activo={activo} onCampo={onCampo} />
        {(fila.tipo ?? "").trim() === "unidireccional" && <ChapaDeFila fila={fila} escribirVarios={escribirVarios} />}
      </>
    ),
    [COTA_FORJADO]: (p) => <PendienteForjado {...p} />,
    "Peso propio": PesoForjado,
    Terreno: TerrenoForjado,
    "Rigidez del aligerado": ({ rigidezReticular, ...p }) => <RigidezAligeradoPanel {...p} rigidez={rigidezReticular} />,
  },
  pilares: { Tramos: TramosPilarPanel, "Punto fijo": PuntoFijoFicha, Base: (p) => <BaseVinculo tabla="pilares" {...p} /> },
  vigas: {
    "Planta y sección": ({ fila, ctx }) => <SeccionViga c={croquisViga(fila, ctx)} />,
    Posición: ({ fila, ctx, escribir, errores }) => <PosicionViga c={croquisViga(fila, ctx)} escribir={escribir} error={errores.posicion} />,
    Uniones: UnionesEsquema,
    "Eje de cálculo": ({ fila, ctx, escribir, errores }) => <EjeViga c={croquisViga(fila, ctx)} escribir={escribir} error={errores.insercion} />,
  },
  barras: { Uniones: UnionesEsquema },
  escaleras: { Medidas: ({ id, ctx, escribirVarios }) => <SeccionEscaleraPanel id={id} modelo={ctx.modelo} escribirVarios={escribirVarios} /> },
  faldones: { [APOYOS_FALDON]: (p) => <FaldonPanel {...p} />, [VIENTO_CARA]: (p) => <><PorcheFaldon {...p} /><VientoCara {...p} /></> },
  fachadas: { [APOYOS_FALDON]: (p) => <FachadaPanel {...p} />, [VIENTO_CARA]: (p) => <><HuecosFachada {...p} /><VientoCara {...p} /></> },
  apoyos: { "Lo que sujeta": CoartadosFicha },
  apoyosLineales: { "Lo que sujeta": CoartadosFicha },
  // MU1: la planta del muro con sus tramos, el alzado del elegido con sus huecos y los empujes en sección
  muros: { "Tramos y huecos": ({ id }) => <AlzadoMuroPanel id={id} />, Base: (p) => <BaseVinculo tabla="muros" {...p} /> },
  murosFabrica: {
    "Tramos y huecos": ({ id }) => <AlzadoMuroPanel id={id} />,
    "Arranque": (p) => (
      <>
        <BaseFabrica {...p} />
        <FormFabrica muro={p.id} />
      </>
    ),
  },
  cargas: { Valor: ValorCarga },
  // V5: la acción de un caso, como tarjetas
  casos: { "Para las combinaciones": ({ fila, escribir, activo }) => <ElegirAccion fila={fila} escribir={escribir} activo={activo} /> },
};

/** El punto fijo de un pilar sobre su sección. */
function PuntoFijoFicha({ fila, ctx, escribir, errores }: PropsCroquis) {
  const valor = ((fila.fijo ?? "").trim() || "centro") as PuntoFijo;
  const giro = Number((fila.giro ?? "").replace(",", ".")) || 0;
  const vale = valor in FIJO;
  return (
    <div className="v5-vinculo">
      <SelectorPuntoFijo seccion={ctx.modelo.secciones.find((s) => s.id === fila.seccion)} giro={giro} valor={vale ? valor : "centro"} onCambio={(f) => escribir("fijo", f === "centro" ? "" : f)} />
      {errores.fijo ? <p className="error">{errores.fijo}</p> : <p className="v5-ayuda">En (x, y) va {valor === "centro" || !vale ? "el centro" : `el ${FIJO[valor]}`.replace("el esquina", "la esquina")} de la sección, en todas las plantas.</p>}
    </div>
  );
}

/** Los campos que no se enseñan como campo: los lleva el croquis de su grupo (los multiplicadores; el valor de una carga). */
const EN_CROQUIS: Partial<Record<NombreTabla, ReadonlySet<string>>> = { faldones: new Set(["abierta", "obstruccion", ...CPE]), fachadas: new Set(["trabaja", "huecos", ...CPE]), forjados: new Set(["multiplicadores", "plano"]), pilares: new Set(["tramos", "fijo", "base"]), vigas: new Set(["posicion", "insercion"]), apoyos: new Set(["coartados"]), apoyosLineales: new Set(["coartados"]), muros: new Set(["huecos", "base"]), murosFabrica: new Set(["huecos", "base"]), cargas: new Set(["q", "qb", "F", "M"]), casos: new Set(["tipo"]) };

/** UI2-11: el nombre de obra del campo, si la columna lo tiene («Libre en la base» por «lib. base»). */
const nombreCampo = (c: Columna) => c.nombre ?? c.titulo;

/**
 * V5: la ayuda de un campo, corta y a la vista bajo él: sus primeras frases enteras, hasta el primer «;»
 * o unas dos líneas (lo que sigue son detalles, en el globo). Nunca se corta una frase.
 */
export function ayudaCorta(a: string): string {
  let t = "";
  for (const frase of a.split(/;\s/)[0]!.trim().split(/(?<=[.:»)])\s+(?=[A-ZÁÉÍÓÚÑ«])/)) {
    if (t && t.length + frase.length > 110) break;
    t += (t ? " " : "") + frase;
  }
  return t.charAt(0).toUpperCase() + t.slice(1) + (/[.…»)]$/.test(t) ? "" : ".");
}

/** El nombre del campo: «*» si es obligatorio y, si tiene ayuda, subrayado de puntos (en un globo, al pasar el ratón; UI2-12). */
function Etiqueta({ c, estado, conUnidad, titulo }: { c: Columna; estado?: EstadoCampo; conUnidad: boolean; titulo?: string }) {
  // Con ayuda, el globo dice el nombre entero: sin el `title`, que sacaría una segunda pista encima
  const nombre = (
    <span className="campo-nombre" title={c.ayuda ? undefined : (titulo ?? nombreCampo(c))} data-simbolo={esSimbolo(titulo ?? nombreCampo(c)) || undefined}>
      {titulo ?? nombreCampo(c)}
      {estado?.obligatorio && (
        <b className="campo-oblig" title="obligatorio">
          *
        </b>
      )}
    </span>
  );
  return (
    <span>
      {c.ayuda ? <Ayuda texto={c.ayuda}>{nombre}</Ayuda> : nombre}
      {c.unidad && conUnidad && <small>{c.unidad}</small>}
    </span>
  );
}

/**
 * Los campos por grupos, con el croquis de cada grupo si lo tiene. Los de `PLEGADOS`, plegados salvo
 * con `abrir` (AVANZADAS) o si `atencion` dice que uno suyo la pide (un error, un dato que falta).
 */
function Grupos<T>({ tabla, cosas, clave, campo, croquis, abrir, atencion, plegados }: { tabla: NombreTabla; cosas: readonly T[]; clave: (x: T) => string; campo: (x: T) => ReactNode; croquis?: (grupo: string) => ReactNode; abrir?: boolean; atencion?: (clave: string, grupo: string) => boolean; /** Los que van plegados con su valor en el título. */ plegados?: Readonly<Record<string, string>> }) {
  return (
    <>
      {agrupar(tabla, cosas, clave).map((g, i) =>
        g.titulo && (PLEGADOS.has(g.titulo) || plegados?.[g.titulo] !== undefined) ? (
          <Plegado key={g.titulo} titulo={g.titulo} valor={plegados?.[g.titulo]} abierto={(g.titulo === AVANZADAS && !!abrir) || g.cosas.some((c) => !!atencion?.(clave(c), g.titulo!))}>
            {croquis?.(g.titulo)}
            {g.cosas.map(campo)}
          </Plegado>
        ) : (
          <Fragment key={g.titulo ?? `g${i}`}>
            {g.titulo && g.titulo !== GENERAL && <h3 className="campo-grupo">{g.titulo}</h3>}
            {g.titulo && croquis?.(g.titulo)}
            {g.cosas.map(campo)}
          </Fragment>
        ),
      )}
    </>
  );
}

/** La tabla del editor de un objeto (null si no está en el proyecto: un eje propuesto). */
export function tablaDe(m: Parameters<typeof tablaDeObjeto>[0], id: string): NombreTabla | null {
  return tablaDeObjeto(m, id);
}

/**
 * Lo que un gestor necesita de una ficha con «Aplicar» (`auditoria-ui.md`, D-19: todos los gestores
 * confirman igual). El formulario lo rellena en cada render.
 */
export interface ControlFicha {
  /** Lleva lo escrito al modelo en un paso de deshacer; devuelve si se hizo (si no, los errores van en sus campos). */
  aplicar: () => boolean;
  /** Tira lo escrito. */
  descartar: () => void;
}

/**
 * `diferido`: lo escrito se queda en la ficha (Intro o salir del campo no lo llevan al modelo) hasta
 * que el gestor llama a `control.aplicar`; `alCambiar` dice si hay algo sin aplicar. Sin él, cada
 * campo se escribe al salir de él, como en Propiedades.
 */
export function FormularioObjeto({
  id,
  tabla,
  diferido,
  estilo = "panel",
}: {
  id: string;
  tabla: NombreTabla;
  diferido?: { control: { current: ControlFicha | null }; alCambiar: (cambiado: boolean) => void };
  /** V5: «panel», Propiedades: los cortos de dos en dos y sólo la ayuda breve; «ficha»: el nombre encima del campo y su ayuda a la vista debajo (en un gestor, más ancho). */
  estilo?: "ficha" | "panel";
}) {
  const { proyecto, setSeleccion } = useVisor();
  const [foco, setFoco] = useState<string | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);
  const caja = useRef<HTMLDivElement>(null);
  const ed = proyecto.edicion!;
  const m = ed.proyecto.modelo;
  const def = DEF_TABLAS[tabla];
  const objeto = objetosTabla(m, tabla).find((o) => o.id === id);
  const ctx = useMemo(() => contexto(m), [m]);
  const fila = useMemo(() => (objeto ? def.fila(objeto, ctx) : null), [objeto, def, ctx]);
  const [borrador, setBorrador] = useState<Record<string, string>>({});
  const [errores, setErrores] = useState<Record<string, string>>({});
  /** Lo que dijo el último movimiento de un pilar (sus vigas), hasta que se elige otro objeto. */
  const [movido, setMovido] = useState<string | null>(null);

  // Con «Aplicar», lo escrito sigue aunque el modelo cambie por otro lado; se tira al cambiar de objeto
  useAlCambiar([id, diferido ? null : fila], () => {
    setBorrador({});
    setErrores({});
  });
  useEffect(() => setMovido(null), [id]);
  /** Lo escrito que no es lo del modelo. */
  const cambios = fila ? Object.fromEntries(Object.entries(borrador).filter(([k, v]) => v !== (fila[k] ?? ""))) : {};
  const cambiado = Object.keys(cambios).length > 0;
  const alCambiar = diferido?.alCambiar;
  useEffect(() => alCambiar?.(cambiado), [alCambiar, cambiado]);
  useEffect(() => () => alCambiar?.(false), [alCambiar]);

  if (!objeto || !fila) return <p className="nota">Este objeto ya no está en el proyecto.</p>;

  /** Cambia de tipo (Forjados) y aún le falta algo: el borrador es la fila entera, que se guarda al completarla. */
  const pendiente = borrador.tipo !== undefined && borrador.tipo !== fila.tipo;
  const actual = { ...fila, ...borrador };

  /** Escribe varios campos en un paso de deshacer (el valor de una carga: q y qb a la vez); devuelve si se hizo. */
  const escribirVarios = (cambios: Readonly<Record<string, string>>): boolean => {
    const claves = Object.keys(cambios).filter((k) => pendiente || cambios[k] !== (fila[k] ?? ""));
    if (!claves.length) return true;
    const nueva = claves.reduce((f, k) => filaConValor(def, f, k, cambios[k]!), pendiente ? actual : fila);
    const t = operacionFila(m, tabla, id, nueva);
    if (!t.ok) {
      if (t.errores.every((e) => e.mensaje === "falta el dato") && ((claves.includes("tipo") && def.conValor) || pendiente)) {
        setBorrador(nueva);
        setErrores(Object.fromEntries(t.errores.map((e) => [e.columna ?? "", "falta el dato: se guarda en cuanto esté completo"])));
        return false;
      }
      // Con varios campos, el error va al que lo causa si se sabe
      const col = t.errores.find((e) => e.columna && claves.includes(e.columna))?.columna ?? claves[0]!;
      setErrores({ ...errores, [col]: t.errores.map((e) => e.mensaje).join(" · ") });
      return false;
    }
    const titulo = (k: string) => def.columnas.find((c) => c.clave === k)!.titulo;
    // La x o la y de un pilar lo mueven con sus vigas, como sus cotas (CT3; UI-3: antes las dejaba atrás)
    let operacion = t.operacion;
    let avisos: string[] = [];
    if (tabla === "pilares" && claves.every((k) => k === "x" || k === "y") && t.operacion.op === "cambiar") {
      const n = t.operacion.objeto as unknown as { x: number; y: number };
      const mv = moverPilar(m, id, [n.x, n.y]);
      if (mv.ok) {
        operacion = mv.operacion;
        avisos = [mv.vigas.length ? `Lo siguen ${mv.vigas.join(", ")}.` : "No lo sigue ninguna viga.", ...mv.avisos];
      }
    }
    // El hueco de una escalera sigue a sus medidas
    if (tabla === "escaleras") {
      const c = conHuecos(m, operacion);
      operacion = c.operacion;
      avisos = c.avisos;
    }
    const r = ed.editar(operacion, `${id} · ${claves.map((k) => `${titulo(k)} = ${cambios[k] || "(vacío)"}`).join(", ")}`);
    if (!r.ok) {
      setErrores({ ...errores, [claves[0]!]: r.errores.map((e) => e.mensaje).join(" ") });
      return false;
    }
    setMovido(avisos.length ? avisos.join(" ") : null);
    // En un gestor, lo elegido en la vista no se toca (el gestor sigue la ficha por su posición)
    if (!diferido && t.operacion.op === "cambiar" && t.operacion.objeto.id !== id) setSeleccion(t.operacion.objeto.id);
    return true;
  };

  /** `elegido`: lo elegido en un desplegable (si no, lo escrito en el campo). Con «Aplicar», se queda en la ficha. */
  const escribir = (clave: string, elegido?: string) => {
    if (diferido) {
      if (elegido !== undefined) setBorrador({ ...borrador, [clave]: elegido });
      return;
    }
    const v = elegido ?? borrador[clave];
    if (v !== undefined) escribirVarios({ [clave]: v });
  };
  /** Lo que escribe un croquis: con «Aplicar», a la ficha. */
  const escribirCroquis = (c: Readonly<Record<string, string>>) => (diferido ? setBorrador({ ...borrador, ...c }) : escribirVarios(c));
  if (diferido) {
    diferido.control.current = {
      aplicar: () => {
        if (!cambiado) return true;
        const hecho = escribirVarios(cambios);
        if (hecho) {
          setBorrador({});
          setErrores({});
        }
        return hecho;
      },
      descartar: () => {
        setBorrador({});
        setErrores({});
      },
    };
  }

  /**
   * GE: «Nueva…» o «Editar…» de un desplegable de referencia abre su gestor; lo que crea y la
   * asignación van en un lote (un paso de deshacer).
   */
  const gestor = (clave: string, eleccion: string) => {
    const col = def.columnas.find((c) => c.clave === clave)!;
    abrirGestor(
      pedidoCampo({
        coleccion: col.referencia!,
        eleccion,
        valor: actual[clave] ?? "",
        tabla,
        clave,
        fila: actual,
        // UN: la de unas viguetas metálicas o de madera, de su material
        ...(tabla === "forjados" && clave === "seccion" ? { familia: ({ metalica: "acero", madera: "madera" } as const)[tipologiaFila(actual, ctx) as "metalica" | "madera"] } : {}),
        para: `${col.titulo === "vigueta" ? "la vigueta" : ARTICULO[col.referencia!]} de ${id}`,
        alElegir: (nuevo, crear) => {
          // «Usar» la que ya tiene no es un paso de deshacer
          if (!crear.length && !pendiente && (fila[clave] ?? "") === nuevo) return null;
          const t = operacionFila(m, tabla, id, filaConValor(def, pendiente ? actual : fila, clave, nuevo));
          if (!t.ok) return t.errores.map((e) => e.mensaje).join(" · ");
          const r = ed.editar(comoUna([...crear, t.operacion]), `${id} · ${col.titulo} = ${nuevo}`);
          return r.ok ? null : r.errores.map((e) => e.mensaje).join(" ");
        },
      }),
    );
  };

  const estados = estadoCampos(def, actual, ctx, objeto);
  const Croquis = CROQUIS[tabla];
  /** Un clic en el croquis lleva al campo. */
  const irACampo = (clave: string) => {
    const e = caja.current?.querySelector<HTMLElement>(`[data-clave="${clave}"]`);
    // El de unas coordenadas está plegado
    const plegado = e?.closest("details");
    if (plegado) plegado.open = true;
    e?.focus();
  };

  const cuerpo = (
      <div className="form-datos" data-estilo={estilo} ref={caja}>
        {movido && <p className="nota">{movido}</p>}
        {pendiente && (
          <p className="nota">
            {id} pasa a ser {actual.tipo}: falta lo marcado.{" "}
            <button type="button" className="text-accent hover:underline" onClick={() => (setBorrador({}), setErrores({}))}>
              Dejarlo como estaba
            </button>
          </p>
        )}
        <Grupos
          tabla={tabla}
          // Lo que no aplica al tipo (Forjados) no se enseña si está vacío
          // UN4: el intereje de una chapa colaborante es sólo el ancho de las franjas de cálculo: está en la tabla
          cosas={def.columnas.filter((c) => !(tabla === "forjados" && c.clave === "intereje" && (actual.chapa ?? "").trim()) && !(def.aplica && !(borrador[c.clave] ?? fila[c.clave]) && !def.aplica(c.clave, actual)) && !(def.sobra?.(c.clave, ctx, actual) && !(borrador[c.clave] ?? fila[c.clave])))}
          clave={(c) => c.clave}
          plegados={Object.fromEntries(Object.entries(PLEGADOS_EN[tabla] ?? {}).map(([g, valor]) => [g, valor(actual, ctx)]))}
          abrir={!!ABRIR_AVANZADAS[tabla]?.(actual)}
          atencion={(k, g) => !!errores[k] || (!!estados[k]?.obligatorio && !(actual[k] ?? "").trim()) || (g === RAMPA && !!(actual[k] ?? "").trim())}
          croquis={(g) => {
            const C = Croquis?.[g];
            return (
              C && (
                <C
                  id={id}
                  fila={actual}
                  ctx={ctx}
                  activo={sobre ?? foco}
                  onCampo={irACampo}
                  escribir={escribir}
                  escribirVarios={escribirCroquis}
                  errores={errores}
                  rigidezReticular={ed.proyecto.opciones?.rigidezReticular ?? "uniforme"}
                />
              )
            );
          }}
          campo={(c) => {
              if (EN_CROQUIS[tabla]?.has(c.clave)) return null;
              // Inclinado, la cota va en las alturas de sus lados
              if (tabla === "forjados" && c.clave === "desnivel" && (actual.plano ?? "").trim() && !(actual.desnivel ?? "").trim()) return null;
              const valor = borrador[c.clave] ?? fila[c.clave] ?? "";
              const err = errores[c.clave];
              const opciones = c.opciones && !c.calculada ? c.opciones(ctx, actual) : null;
              const estado = estados[c.clave];
              const falta = !!estado?.obligatorio && !valor.trim();
              return (
                <label
                  key={c.clave}
                  className="campo"
                  data-medio={esMedio(c.clave) || undefined}
                  data-tercio={(tabla === "forjados" && esTercio(c.clave, (actual.tipo ?? "").trim().toLowerCase())) || undefined}
                  data-activo={(sobre ?? foco) === c.clave || undefined}
                  onFocus={() => setFoco(c.clave)}
                  onBlur={() => setFoco(null)}
                  onMouseEnter={() => setSobre(c.clave)}
                  onMouseLeave={() => setSobre(null)}
                >
                  <Etiqueta c={c} estado={estado} conUnidad={!!opciones} titulo={TITULO_EN[tabla]?.(c.clave, actual)} />
                  {opciones ? (
                    <select
                      className="sel"
                      value={valor}
                      data-error={!!err}
                      data-falta={falta || undefined}
                      data-clave={c.clave}
                      aria-label={nombreCampo(c)}
                      aria-invalid={!!err}
                      onChange={(e) => {
                        setErrores({ ...errores, [c.clave]: "" });
                        if (c.referencia && esDelGestor(e.target.value)) return gestor(c.clave, e.target.value);
                        escribir(c.clave, e.target.value);
                      }}
                    >
                      <Elegido />
                      {/* Un valor que no está entre las opciones (escrito en la tabla) se conserva */}
                      {conActual(opciones, valor).map((o) => (
                        <option key={o.valor} value={o.valor}>
                          <TextoOpcion valor={o.valor} texto={o.texto} />
                        </option>
                      ))}
                      {/* Dentro de un gestor no se abre otro */}
                      {c.referencia && !diferido && <OpcionesGestor coleccion={c.referencia} valor={valor} />}
                    </select>
                  ) : (
                    // R-27: vacío con un valor por defecto en palabras («todo el forjado»), sin la unidad suelta detrás
                    <span className="unidad" data-unidad={!valor.trim() && estado?.defecto && !/\d/.test(estado.defecto) ? undefined : c.unidad} style={c.unidad ? ({ "--u": c.unidad.length } as CSSProperties) : undefined}>
                    <input
                      value={foco === c.clave || err || borrador[c.clave] !== undefined ? valor : corto(valor)}
                      title={corto(valor) === valor ? undefined : `${valor} (el valor entero, al editarlo)`}
                      placeholder={c.calculada ? undefined : estado?.obligatorio ? "obligatorio" : (estado?.defecto ?? "—")}
                      readOnly={c.calculada}
                      data-error={!!err}
                      data-falta={falta || undefined}
                      data-clave={c.clave}
                      aria-label={nombreCampo(c)}
                      aria-invalid={!!err}
                      onChange={(e) => {
                        setBorrador({ ...borrador, [c.clave]: e.target.value });
                        if (err) setErrores({ ...errores, [c.clave]: "" });
                      }}
                      onBlur={() => escribir(c.clave)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") (diferido ? diferido.control.current?.aplicar() : escribir(c.clave));
                        if (e.key === "Escape" && !diferido) {
                          setBorrador({ ...borrador, [c.clave]: fila[c.clave] ?? "" });
                          setErrores({ ...errores, [c.clave]: "" });
                        }
                      }}
                    />
                    </span>
                  )}
                  {err ? <p className="error">{err}</p> : breve(tabla, c.clave) ? <p className="v5-ayuda">{breve(tabla, c.clave)}</p> : estilo === "ficha" && c.ayuda ? <p className="v5-ayuda">{ayudaCorta(c.ayuda)}</p> : null}
                </label>
              );
          }}
        />
        {tabla === "forjados" && !diferido && objeto && <ArmadoBaseForjado losa={id} fila={actual} />}
        {tabla === "forjados" && !diferido && objeto && (actual.plano ?? "").trim() && <VientoForjado id={id} />}
        <p className="nota form-leyenda">
          <b className="campo-oblig">*</b> obligatorio. Un campo vacío dice en gris lo que vale.
        </p>
      </div>
  );
  return cuerpo;
}

/**
 * Un número con más de cuatro decimales («1,1224373576309794», de un punto girado), con cuatro y sin
 * entrar en el campo: al editarlo se ve entero, y salir sin cambiarlo no toca nada.
 */
export const corto = (t: string): string => t.replace(/-?\d+,\d{5,}(?![\de])/g, (n) => String(Number(Number(n.replace(",", ".")).toFixed(4))).replace(".", ","));

/** Lo que se ve en un campo cuyo valor no es el mismo en todos los elegidos. */
const VARIOS = "\u0000varios";

/**
 * Varios objetos de una tabla a la vez (`src/editor/varios.ts`): cada columna con el valor de todos
 * o «(varios)», y lo que se escribe va a todos en un paso de deshacer. El id no sale: es de cada uno.
 */
export function FormularioVarios({ ids, tabla }: { ids: readonly string[]; tabla: NombreTabla }) {
  const { proyecto } = useVisor();
  const ed = proyecto.edicion!;
  const m = ed.proyecto.modelo;
  const def = DEF_TABLAS[tabla];
  const ctx = useMemo(() => contexto(m), [m]);
  const claveIds = ids.join(" ");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- por su contenido: la lista llega nueva en cada render
  const cols = useMemo(() => {
    const r = columnasComunes(m, tabla, ids);
    // Unos faldones: sus alturas, juntas y con su dibujo de números, no los puntos de cada plano
    return tabla === "forjados" && leerPlanos(m, ids) ? r.filter((c) => c.columna.clave !== "plano" && c.columna.clave !== "desnivel") : r;
  }, [m, tabla, claveIds]);
  const [borrador, setBorrador] = useState<Record<string, string>>({});
  const [errores, setErrores] = useState<Record<string, string>>({});

  useAlCambiar([cols], () => {
    setBorrador({});
    setErrores({});
  });

  const etiqueta = (titulo: string, v: string) => `${ids.length} ${def.titulo.toLowerCase()} · ${titulo} = ${v || "(vacío)"}`;

  /** `elegido`: lo elegido en un desplegable (si no, lo escrito en el campo). */
  const escribir = (c: ColumnaComun, elegido?: string) => {
    const v = elegido ?? borrador[c.columna.clave];
    // En un campo «varios», dejarlo vacío es no tocarlo
    if (v === undefined || v === VARIOS || v === c.valor || (c.valor === null && v === "")) return;
    const t = operacionVarios(m, tabla, ids, c.columna.clave, v);
    if (!t.ok) return setErrores({ ...errores, [c.columna.clave]: [...new Set(t.errores.map((e) => e.mensaje))].join(" · ") + ` (${[...new Set(t.errores.map((e) => e.id))].join(", ")})` });
    const r = ed.editar(t.operacion, etiqueta(c.columna.titulo, v));
    if (!r.ok) return setErrores({ ...errores, [c.columna.clave]: r.errores.map((e) => e.mensaje).join(" ") });
  };

  const gestor = (c: ColumnaComun, eleccion: string) => {
    const primero = objetosTabla(m, tabla).find((o) => o.id === ids[0]);
    abrirGestor(
      pedidoCampo({
        coleccion: c.columna.referencia!,
        eleccion,
        valor: c.valor ?? "",
        tabla,
        clave: c.columna.clave,
        fila: primero ? def.fila(primero, ctx) : {},
        para: `${c.columna.titulo === "vigueta" ? "la vigueta" : ARTICULO[c.columna.referencia!]} de ${ids.length} ${def.titulo.toLowerCase()}`,
        alElegir: (nuevo, crear) => {
          if (!crear.length && c.valor === nuevo) return null;
          // Lo creado aún no está en el modelo: la referencia se comprueba al aplicar el lote
          const t = operacionVarios(m, tabla, ids, c.columna.clave, nuevo);
          if (!t.ok) return [...new Set(t.errores.map((e) => e.mensaje))].join(" · ");
          const r = ed.editar(comoUna([...crear, t.operacion]), etiqueta(c.columna.titulo, nuevo));
          return r.ok ? null : r.errores.map((e) => e.mensaje).join(" ");
        },
      }),
    );
  };

  return (
    <Seccion titulo={`Datos · ${ids.length} ${def.titulo.toLowerCase()}`}>
      <div className="form-datos" data-estilo="panel">
        <p className="nota">Lo que escriba va a los {ids.length}; «varios» es que no lo tienen igual.</p>
        {tabla === "forjados" && <PendienteVarios ids={ids} />}
        <Grupos
          tabla={tabla}
          cosas={cols}
          clave={(c) => c.columna.clave}
          campo={(c) => {
              const clave = c.columna.clave;
              const valor = borrador[clave] ?? c.valor ?? "";
              const err = errores[clave];
              const opciones = c.columna.opciones && !c.columna.calculada ? c.columna.opciones(ctx) : null;
              return (
                <label key={clave} className="campo" data-medio={esMedio(clave) || undefined}>
                  <Etiqueta c={c.columna} conUnidad={!!opciones} />
                  {opciones ? (
                    <select
                      className="sel"
                      value={c.valor === null ? VARIOS : valor}
                      data-error={!!err}
                      aria-label={nombreCampo(c.columna)}
                      aria-invalid={!!err}
                      onChange={(e) => {
                        setErrores({ ...errores, [clave]: "" });
                        if (c.columna.referencia && esDelGestor(e.target.value)) return gestor(c, e.target.value);
                        escribir(c, e.target.value);
                      }}
                    >
                      <Elegido />
                      {c.valor === null && <option value={VARIOS}>(varios)</option>}
                      {(c.valor === null ? opciones : conActual(opciones, valor)).map((o) => (
                        <option key={o.valor} value={o.valor}>
                          <TextoOpcion valor={o.valor} texto={o.texto} />
                        </option>
                      ))}
                      {c.columna.referencia && <OpcionesGestor coleccion={c.columna.referencia} valor={c.valor ?? ""} />}
                    </select>
                  ) : (
                    <span className="unidad" data-unidad={c.columna.unidad} style={c.columna.unidad ? ({ "--u": c.columna.unidad.length } as CSSProperties) : undefined}>
                      <input
                        value={valor}
                        placeholder={c.valor === null ? "(varios)" : c.columna.calculada ? undefined : "—"}
                        readOnly={c.columna.calculada}
                        data-error={!!err}
                        aria-label={nombreCampo(c.columna)}
                        aria-invalid={!!err}
                        onChange={(e) => {
                          setBorrador({ ...borrador, [clave]: e.target.value });
                          if (err) setErrores({ ...errores, [clave]: "" });
                        }}
                        onBlur={() => escribir(c)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") escribir(c);
                          if (e.key === "Escape") {
                            const { [clave]: _b, ...resto } = borrador;
                            setBorrador(resto);
                            setErrores({ ...errores, [clave]: "" });
                          }
                        }}
                      />
                    </span>
                  )}
                  {err && <p className="error">{err}</p>}
                </label>
              );
          }}
        />
      </div>
    </Seccion>
  );
}
