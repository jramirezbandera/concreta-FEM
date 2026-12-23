/**
 * El espacio Comprobación (CO6, `docs/fem3d/comprobaciones.md` §4.6, §8.10 y §8.14): los pilares, las
 * vigas, las losas y su punzonamiento, comprobados con el armado en barras del proyecto.
 *
 * - **El armado viene propuesto** (§8.14): al entrar con un cálculo, lo que no tiene armado recibe el
 *   de las tablas (el primero que cumple), en toda la obra, una vez por cálculo; es un paso de deshacer.
 *   «Proponer» lo vuelve a pedir: en lo que falta, en todo el tipo, en la pieza o en toda la obra.
 * - Abajo, la tabla del tipo elegido: una fila por tramo, vano, losa o unión de pilar y losa, con su
 *   armado, el aprovechamiento, la comprobación que manda y su combinación. Un clic elige la pieza
 *   en las vistas; doble clic (o Intro) abre su armado.
 * - Abajo también, «Armado»: el banco de la pieza elegida, con su dibujo a escala (el despiece del
 *   pórtico de una viga) y su armado como formulario (se cambia y se vuelve a comprobar al momento,
 *   sin recalcular: el armado no entra en el cálculo). Elegir una pieza en la planta lo abre.
 * - En Propiedades, la ficha: el estado, sus datos y todas las filas del módulo de comprobación.
 * - En la planta de las losas (§8.12, `dibujo/refuerzos.ts`): el refuerzo o la zona de cercos elegido
 *   se estira por las asas de sus lados y se mueve por la del centro; «Añadir» pone uno nuevo con dos
 *   clics, y Supr quita el elegido. Cada cambio, un paso de deshacer.
 *
 * - Con una viga elegida (§8.13), el banco dibuja el despiece de su alineación (su pórtico)
 *   entera: cada barra con su marca, sus patillas y su largo, los cercos contados y la tabla de
 *   despiece. Sigue a lo que se escribe en la ficha del vano elegido, y un clic en otro vano lo elige.
 *
 * Todo número sale de los pedidos `comprobaciones`, `comprobacion` y `armar` de la sesión, que
 * llaman a lo que da la orden de comprobar del agente. El armado va en cada pedido.
 */
import { TablaEnColumnas } from "../componentes/TablaEnColumnas.tsx";
import { startTransition, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ArmadoProyecto } from "../../../src/agente/armaduraBase.ts";
import type { TramoEnvolvente } from "../../../src/agente/consultas.ts";
import { reticulaLosa } from "../../../src/compilador/abacos.ts";
import { textoBarrasForjado } from "../../../src/comprobaciones/armado.ts";
import type { ArmadoForjado, ArmadoVanoViga, CercosForjado, DatosArmado, RefuerzoForjado } from "../../../src/comprobaciones/armado.ts";
import { armadoDeBorrador, armadoParcial, borradorArmado, DIAMETROS_BARRA, elementoDeId, gruposArmado, idElemento, ponerArmado, sinElemento, type GrupoArmado } from "../../../src/editor/armadoBarras.ts";
import { conElemento, conZona } from "../../../src/editor/refuerzosPlanta.ts";
import type { CaraDibujada } from "../../../src/visor/armadoPlanta.ts";
import { COLOR_APROVECHAMIENTO, type DatosArmar, type DatosEsfuerzosArmado, type FichaComprobacion, type FilaModulo, type ObraZapatas, type ParteComprobada, type TipoComprobacion } from "../../../src/visor/comprobaciones.ts";
import { CLASES } from "../../../src/visor/comprobacionVistas.ts";
import type { TipoElegible } from "../../../src/visor/protocolo.ts";
import { ALTO_DOCK_MINIMIZADO, altoMedioDock, Chip, Disposicion, Herramienta, Segmentado, Separador } from "../armazon/Disposicion.tsx";
import { Situacion } from "../armazon/Situacion.tsx";
import { corta, NavComprobacion } from "./NavComprobacion.tsx";
import { cuentasEstado, estadoDe, textoCuentas } from "./estadoParte.ts";
import { Barras, BarraEstados, Cifras, ComoSeLee } from "./DibujosResultado.tsx";
import { Plegado } from "../componentes/Plegado.tsx";
import { usePaneles } from "../armazon/paneles.ts";
import { IcAbacos, IcComprobacion, IcLosas, IcMuro, IcPilares, IcViga, IcZapata, type Icono } from "../armazon/iconos.tsx";
import { AvanceTarea, useTareas } from "../componentes/AvanceTareas.tsx";
import { Proceso, useProceso } from "../componentes/Proceso.tsx";
import { registroProceso } from "../sesion/registroProceso.ts";
import { AvisoDesactualizado, Cabecera, Fila, filaElegible, ListaDiagnosticos, Seccion } from "../componentes/comunes.tsx";
import { useVisor } from "../contexto.ts";
import { fmt, plural, textoApp } from "../fmt.ts";
import { usePedido } from "../sesion/usePedido.ts";
import { CroquisLosa, CroquisPilar, CroquisPunzonamiento, CroquisViga, CroquisZapata, CroquisCombinada, CroquisCorrida, CroquisMuro } from "../editor/CroquisArmado.tsx";
import { abrirGestor } from "../editor/referencia.tsx";
import { DespiecePortico, type EstadoVano } from "../editor/DespiecePortico.tsx";
import { CuadroDespiece } from "../editor/CuadroDespiece.tsx";
import { despieceCorrida, despieceMuro, geometriaCorrida } from "../../../src/comprobaciones/despieceMuros.ts";
import type { ArmadoMuro } from "../../../src/comprobaciones/armadoMuros.ts";
import type { ZapataCorrida } from "../../../src/comprobaciones/armadoCorridas.ts";
import { FormAcero } from "../editor/FormAcero.tsx";
import { COLUMNAS_VANO, FILAS_VANO, TablaExtremos } from "./Extremos.tsx";
import { EXTREMOS_TRAMO, TERNAS, TITULO_PESIMOS } from "./Ternas.tsx";
import { Dialogo } from "../editor/Dialogos.tsx";
import { EditorRefuerzos, type NuevoElemento } from "../dibujo/refuerzos.ts";
import { BarraVistas } from "../vistas/BarraVistas.tsx";
import type { EstadoVista } from "../vistas/estado.ts";
import { Fuente3DModelo, FuenteEscena, planoAlzado, repintarVistas, ZonaVistas } from "../vistas/Zona.tsx";
import { Vacio } from "../componentes/Vacio.tsx";
import { Grupo } from "../componentes/Grupo.tsx";
import { useAlCambiar } from "../editor/useAlCambiar.ts";

const TIPOS: { id: TipoComprobacion; nombre: string; title: string; icono: Icono }[] = [
  {
    id: "pilares",
    nombre: "Pilares",
    icono: IcPilares,
    title: "Cada tramo de pilar: flexocompresión esviada, cortante y reglas de armado",
  },
  {
    id: "vigas",
    nombre: "Vigas",
    icono: IcViga,
    title: "Cada vano de viga: flexión, cortante, fisuración, flecha y torsión",
  },
  {
    id: "losas",
    nombre: "Losas",
    icono: IcLosas,
    title: "Cada losa maciza o reticular: flexión, fisuración y cortante por franjas",
  },
  {
    id: "punzonamiento",
    nombre: "Punzonamiento",
    icono: IcAbacos,
    title: "Cada unión de pilar y losa: lo que la losa pasa al pilar",
  },
  {
    id: "muros",
    nombre: "Muros",
    icono: IcMuro,
    title: "Cada muro de hormigón: flexocompresión y fisuración por franjas, pandeo, cortante, machones y dinteles",
  },
  {
    id: "zapatas",
    nombre: "Zapatas",
    icono: IcZapata,
    title: "La zapata aislada de cada pilar y la corrida de cada muro (presión sobre el terreno, vuelco, deslizamiento, flexión, cortante y punzonamiento), y las vigas centradoras y de atado entre ellas",
  },
];
const PARTE: Record<TipoComprobacion, [string, string]> = {
  pilares: ["tramo", "tramos"],
  vigas: ["vano", "vanos"],
  losas: ["losa", "losas"],
  punzonamiento: ["unión", "uniones"],
  muros: ["muro", "muros"],
  zapatas: ["zapata", "zapatas"],
};
const NOMBRE_TIPO: Record<TipoComprobacion, string> = {
  pilares: "Tramo de pilar",
  vigas: "Vano de viga",
  losas: "Losa",
  punzonamiento: "Punzonamiento",
  muros: "Muro",
  zapatas: "Zapata",
};

/** CO5-j: una viga de cimentación va en la pestaña de las zapatas, con su nombre. */
const nombreTipo = (tipo: TipoComprobacion, f: FichaComprobacion): string => (f.armado.tipo === "vigasCimentacion" ? "Viga de cimentación" : f.armado.tipo === "zapataCombinada" ? "Zapata combinada" : f.armado.tipo === "zapataCorrida" ? "Zapata corrida" : esBarra(f) ? "Barra" : NOMBRE_TIPO[tipo]);
/** Fase AE: una barra entre dos niveles, que va en la pestaña de las vigas sin pórtico ni vanos. */
const esBarra = (p: { parte: string }): boolean => p.parte.startsWith("barra ");

/** Del armado del proyecto, lo que cuenta en las comprobaciones de un tipo (la clave del pedido no cambia con lo demás). */
function armadoDe(tipo: TipoComprobacion, a: ArmadoProyecto | undefined): ArmadoProyecto | undefined {
  if (!a) return undefined;
  const r: ArmadoProyecto =
    tipo === "pilares"
      ? a.pilares
        ? { pilares: a.pilares }
        : {}
      : tipo === "vigas"
        ? a.vigas
          ? { vigas: a.vigas }
          : {}
        : tipo === "losas"
          ? a.forjados
            ? { forjados: a.forjados }
            : {}
          : tipo === "muros"
            ? // §16: con las corridas, para las esperas de su despiece (no cambian lo que se comprueba)
              { ...(a.muros ? { muros: a.muros } : {}), ...(a.muros && a.zapatasCorridas ? { zapatasCorridas: a.zapatasCorridas } : {}) }
          : tipo === "zapatas"
            ? // MU5: con las corridas, y el armado de los muros (el arranque, que comprueba la corrida)
              { ...(a.zapatas ? { zapatas: a.zapatas } : {}), ...(a.vigasCimentacion ? { vigasCimentacion: a.vigasCimentacion } : {}), ...(a.zapatasCombinadas ? { zapatasCombinadas: a.zapatasCombinadas } : {}), ...(a.zapatasCorridas ? { zapatasCorridas: a.zapatasCorridas } : {}), ...(a.muros && a.zapatasCorridas ? { muros: a.muros } : {}) }
          : {
              ...(a.forjados ? { forjados: a.forjados } : {}),
              ...(a.punzonamiento ? { punzonamiento: a.punzonamiento } : {}),
              ...(a.placas ? { placas: a.placas } : {}),
            };
  return Object.keys(r).length ? r : undefined;
}

/** Lo que dibuja la planta: cada pieza con su armado en barras, o sólo el color de su aprovechamiento. */
type Dibujo = "armado" | "aprovechamiento";
const DIBUJOS: { id: Dibujo; nombre: string; title: string }[] = [
  { id: "armado", nombre: "Armado", title: "La planta con el armado dibujado: los refuerzos y los cercos de las losas, las barras de los pilares, el armado de cada vano y los perímetros de punzonamiento; en los muros, también en el alzado y en el 3D, los cercos de borde y las horquillas" },
  { id: "aprovechamiento", nombre: "Aprovechamiento", title: "La planta con cada pieza del color de su aprovechamiento, sin el armado" },
];
const RETICULA: { id: "si" | "no"; nombre: string; title: string }[] = [
  { id: "si", nombre: "Sí", title: "En un reticular, sus casetones de fondo, en la planta y en el 3D sólido o translúcido: los nervios van entre ellos" },
  { id: "no", nombre: "No", title: "Sin los casetones, en la planta y en el 3D: sólo el armado" },
];
const BASE: { id: "si" | "no"; nombre: string; title: string }[] = [
  { id: "si", nombre: "Sí", title: "También la armadura base, barra a barra y más fina, en la planta y en el 3D: en un reticular, una línea por nervio" },
  { id: "no", nombre: "No", title: "Sólo los refuerzos y los cercos: la armadura base es de toda la losa y va en la leyenda" },
];
const CARAS: { id: CaraDibujada; nombre: string; title: string }[] = [
  { id: "todas", nombre: "Todo", title: "Los refuerzos de las dos caras (los inferiores en azul y los superiores en rojo) y los cercos" },
  { id: "inferior", nombre: "Inferior", title: "Sólo los refuerzos de la cara inferior" },
  { id: "superior", nombre: "Superior", title: "Sólo los refuerzos de la cara superior" },
  { id: "cercos", nombre: "Cercos", title: "Sólo las zonas de cercos (de los nervios, de los ábacos o de una losa maciza)" },
];

/** Lo que se puede añadir a una losa en la planta (§8.12): su clave en el desplegable. */
const ANADIR: { id: string; nombre: string; nuevo: NuevoElemento }[] = [
  { id: "x-inf", nombre: "Refuerzo X inferior", nuevo: { lista: "refuerzos", armadura: "x-inf" } },
  { id: "x-sup", nombre: "Refuerzo X superior", nuevo: { lista: "refuerzos", armadura: "x-sup" } },
  { id: "y-inf", nombre: "Refuerzo Y inferior", nuevo: { lista: "refuerzos", armadura: "y-inf" } },
  { id: "y-sup", nombre: "Refuerzo Y superior", nuevo: { lista: "refuerzos", armadura: "y-sup" } },
  { id: "cercos-x", nombre: "Cercos X", nuevo: { lista: "cercos", direccion: "x" } },
  { id: "cercos-y", nombre: "Cercos Y", nuevo: { lista: "cercos", direccion: "y" } },
];
const enFoco = () => {
  const a = document.activeElement;
  return a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement || a instanceof HTMLSelectElement || (a instanceof HTMLElement && a.isContentEditable);
};

/**
 * Lo que se elige en las vistas en cada pestaña: sólo lo que comprueba (pinchando un pilar se cogía la
 * viga o la losa). En el 3D, también lo que tapa otra pieza; en el punzonamiento, el pilar de la unión.
 */
const ELEGIBLES: Record<TipoComprobacion, TipoElegible[]> = { pilares: ["pilar"], vigas: ["viga"], losas: ["losa"], punzonamiento: ["pilar"], muros: ["muro"], zapatas: ["pilar", "vigaCimentacion"] };
/** Sin tipo elegido: cualquier pieza que se comprueba; al elegirla, su tipo. */
const ELEGIBLES_TODO: TipoElegible[] = ["pilar", "viga", "losa", "muro"];

/**
 * El tipo de comprobación de lo elegido en una vista: un pilar, sus tramos; una viga, sus vanos; una
 * losa, o un refuerzo, unos cercos o un ábaco suyos («L1/R3»), la losa; la unión de un pilar con la losa
 * de una planta («P1/N2», del 3D del punzonamiento), su punzonamiento; un muro, el muro; su zapata
 * corrida («M1/ZK»), las zapatas. Lo demás (barras, cargas…), ninguno.
 */
export function tipoDeElegido(id: string | undefined, m: { pilares?: readonly { id: string }[]; vigas?: readonly { id: string }[]; losas?: readonly { id: string }[]; muros?: readonly { id: string }[] } | undefined): TipoComprobacion | null {
  if (!id || !m) return null;
  if (m.pilares?.some((p) => p.id === id)) return "pilares";
  if (m.vigas?.some((v) => v.id === id)) return "vigas";
  if (m.muros?.some((w) => w.id === id)) return "muros";
  if (id.endsWith("/ZK") && m.muros?.some((w) => `${w.id}/ZK` === id)) return "zapatas";
  const barra = id.indexOf("/");
  const base = barra < 0 ? id : id.slice(0, barra);
  if (m.losas?.some((l) => l.id === base)) return "losas";
  if (barra >= 0 && m.pilares?.some((p) => p.id === base)) return "punzonamiento";
  return null;
}

const aprov = (x: number | null) => (x === null ? "—" : fmt(x, 2));
/**
 * UI2-26: por qué no se comprueba, en la tabla, hasta los dos puntos («P1 queda dentro del ancho de
 * las vigas V1, V2»); entero, en la pista de la celda y en el banco de armado. Entero eran cuatro líneas.
 */
const motivoCorto = (s: string) => {
  const i = s.indexOf(": ");
  return i > 0 ? s.slice(0, i) : s;
};

/**
 * §8.16: el 3D de Comprobación con las losas a la vista: los refuerzos de las losas barra a barra, en la
 * cota de su cara (los superiores en rojo y los inferiores en azul), sobre el modelo en alámbrico.
 */
function Armado3DLosas({ armado, cara, datos, base, reticula }: { armado: ArmadoProyecto | undefined; cara: CaraDibujada; datos: DatosArmado; base: boolean; reticula: boolean }) {
  const { proyecto } = useVisor();
  const r = usePedido(proyecto.cliente, { tipo: "armado-losas-3d", planta: null, ...(armado ? { armado } : {}), ...(cara !== "todas" ? { cara } : {}), ...(base ? { base } : {}), datos });
  return <Fuente3DModelo casetones={reticula} elegibles={ELEGIBLES.losas} resultados={{ diagramas: r.datos, leyenda: r.datos ? { leyenda: r.datos.leyenda, tituloLeyenda: "Armado de las losas", notas: r.datos.notas } : null, cargando: r.cargando }} />;
}

/** §8.21: el 3D de Comprobación con el punzonamiento a la vista: el perímetro crítico y los de cercos de cada unión, sobre su losa. */
function Punzonamiento3D({ armado, datos }: { armado: ArmadoProyecto | undefined; datos: DatosArmado }) {
  const { proyecto } = useVisor();
  const r = usePedido(proyecto.cliente, { tipo: "punzonamiento-3d", ...(armado ? { armado } : {}), datos });
  return <Fuente3DModelo elegibles={ELEGIBLES.punzonamiento} resultados={{ diagramas: r.datos, leyenda: r.datos ? { leyenda: r.datos.leyenda, tituloLeyenda: "Punzonamiento", notas: r.datos.notas } : null, cargando: r.cargando }} />;
}

const COLORES_CLASES = CLASES.map((c) => COLOR_APROVECHAMIENTO[c]);
const SIN_CLASES = new Uint8Array(0);

/**
 * VC3: el 3D de pilares, vigas, losas, muros y zapatas: el sólido con cada tramo, vano o losa del color de su
 * aprovechamiento (los colores de la planta) y lo demás, tenue. En alámbrico no se ve el color.
 */
function Comprobacion3D({ tipo, armado, datos, obraZapatas, barras }: { /** D1: con los cercos de borde y las horquillas de los muros. */ barras: boolean; tipo: Exclude<TipoComprobacion, "punzonamiento">; armado: ArmadoProyecto | undefined; datos: DatosArmado; obraZapatas?: ObraZapatas }) {
  const { proyecto } = useVisor();
  const r = usePedido(proyecto.cliente, { tipo: "comprobacion-solido", de: tipo, ...(armado ? { armado } : {}), datos, ...(tipo === "zapatas" && obraZapatas ? { obraZapatas } : {}), ...(barras && tipo === "muros" ? { dibujo: "armado" as const } : {}) });
  const clases = useMemo(
    () => (r.datos ? { clase: r.datos.clase, colores: COLORES_CLASES, diagramas: r.datos.armado ?? null, leyenda: { leyenda: r.datos.leyenda, tituloLeyenda: r.datos.tituloLeyenda, notas: [...r.datos.notas, "El color va en el sólido: en alámbrico no se ve."] } } : { clase: SIN_CLASES, colores: COLORES_CLASES, leyenda: { leyenda: [], notas: [] }, cargando: r.cargando }),
    [r.datos, r.cargando],
  );
  return <Fuente3DModelo elegibles={ELEGIBLES[tipo]} clases={clases} zapatas={armado?.zapatas ?? {}} vigasCimentacion={armado?.vigasCimentacion ?? {}} zapatasCombinadas={armado?.zapatasCombinadas ?? {}} zapatasCorridas={armado?.zapatasCorridas ?? {}} />;
}

const lugarDe = (f: FilaModulo) => [f.lugar, f.s !== undefined ? `s = ${fmt(f.s, 2)} m` : undefined, f.comb ? `${f.comb}${f.pesimos ? " ±" : ""}` : undefined].filter(Boolean).join(" · ");

/** Lo que resalta un grupo en el croquis: la ruta de su objeto en el armado (o la de su primer campo, si van en la raíz). */
const rutaGrupo = (g: GrupoArmado) => g.ruta || g.campos[0]!.ruta;

/** El croquis del armado de una parte: el del borrador (lo que se está escribiendo), a escala. */
function Croquis({ ficha, armado, activo, grande, esfuerzos, sinDespiece }: { /** En Propiedades: sólo el dibujo. */ sinDespiece?: boolean; ficha: FichaComprobacion; armado: Record<string, unknown> | undefined; activo: string | null; grande?: boolean; esfuerzos?: DatosEsfuerzosArmado | null }) {
  const g = ficha.geometria;
  const rec = ficha.recubrimiento;
  if (g.tipo === "pilares") return <CroquisPilar seccion={g.seccion} armado={armado} recubrimiento={rec} activo={activo} libre={g.libre} solapes={g.solapes} zonaSismo={g.zonaSismo} esfuerzos={esfuerzos} {...(grande ? { grande } : {})} />;
  if (g.tipo === "vigas") return <CroquisViga g={g} armado={armado} recubrimiento={rec} activo={activo} {...(grande ? { grande } : {})} />;
  if (g.tipo === "losas") return <CroquisLosa g={g} armado={armado} recubrimiento={rec} activo={activo} />;
  if (g.tipo === "zapatas") return <CroquisZapata g={g} armado={armado} recubrimiento={rec} activo={activo} />;
  if (g.tipo === "zapataCombinada") return <CroquisCombinada g={g} armado={armado} recubrimiento={rec} activo={activo} />;
  // §16: bajo el croquis del muro y de su zapata corrida, su despiece, con lo que se está escribiendo
  if (g.tipo === "muros")
    return (
      <>
        <CroquisMuro soloAlzado={!!sinDespiece} g={g} armado={armado} recubrimiento={rec} activo={activo} pantalla={ficha.armado.tipo === "muros" && !!ficha.armado.pantalla && ((armado as Partial<ArmadoMuro> | undefined)?.pantalla ?? ficha.armado.pantalla.automatica)} />
        {!sinDespiece && g.despiece && <CuadroDespiece d={despieceMuro(g.despiece.geometria, armado as Partial<ArmadoMuro> | undefined, g.despiece.datos)} activo={activo} vacio="Sin parrillas no hay despiece: «Proponer» pone las de las tablas." />}
      </>
    );
  if (g.tipo === "zapataCorrida")
    return (
      <>
        <CroquisCorrida g={g} armado={armado} recubrimiento={rec} activo={activo} />
        {!sinDespiece && g.despiece && <CuadroDespiece d={despieceCorrida(geometriaCorrida(g.despiece.base, armado as Partial<ZapataCorrida> | undefined), armado as Partial<ZapataCorrida> | undefined, g.despiece.datos)} activo={activo} vacio="Sin canto ni parrilla no hay despiece: «Proponer» los pone." />}
      </>
    );
  if (g.tipo === "vigasCimentacion") {
    // CO5-j: como un vano de viga, entre las caras de las zapatas, con la sección y el armado que se están escribiendo
    const [b, h] = [armado?.b, armado?.h];
    const seccion = typeof b === "number" && typeof h === "number" && b > 0 && h > 0 ? { b: b * 1000, h: h * 1000 } : g.seccion;
    return <CroquisViga g={{ tipo: "vigas", ...(seccion ? { seccion } : {}), luz: g.luz, apoyos: g.apoyos }} armado={armado?.armado as Partial<ArmadoVanoViga> | undefined} recubrimiento={rec} activo={activo?.startsWith("armado.") ? activo.slice(7) : activo} {...(grande ? { grande } : {})} />;
  }
  return <CroquisPunzonamiento g={g} armado={armado} activo={activo} />;
}

type Elemento = NonNullable<GrupoArmado["elemento"]>;

/** Los campos de un grupo del armado. */
function CamposGrupo({ g, borrador, onCambio }: { g: GrupoArmado; borrador: Readonly<Record<string, string>>; onCambio: (ruta: string, v: string) => void }) {
  return (
    <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
      {g.campos.map((c) => {
        const nombre = `${g.titulo}: ${c.etiqueta}`;
        return (
          <label key={c.ruta} className="flex items-center gap-1 text-[12px] text-text-secondary">
            {c.etiqueta}
            {c.clase === "siNo" ? (
              <select className="sel denso" aria-label={g.titulo} value={borrador[c.ruta] ?? ""} onChange={(e) => onCambio(c.ruta, e.target.value)}>
                <option value="">Automático{c.defecto ? `: ${c.defecto}` : ""}</option>
                <option value="si">Sí</option>
                <option value="no">No</option>
              </select>
            ) : c.clase === "diametro" ? (
              <select className="sel denso" style={{ width: 62 }} aria-label={nombre} value={borrador[c.ruta] ?? ""} onChange={(e) => onCambio(c.ruta, e.target.value)}>
                <option value="">—</option>
                {DIAMETROS_BARRA.map((d) => (
                  <option key={d} value={String(d)}>
                    {d}
                  </option>
                ))}
              </select>
            ) : (
              <input className="sel denso text-right" style={{ width: c.clase === "mm" ? 62 : 48 }} inputMode="decimal" aria-label={nombre} placeholder={c.defecto} title={c.defecto ? `Vacío, ${c.defecto}` : undefined} value={borrador[c.ruta] ?? ""} onChange={(e) => onCambio(c.ruta, e.target.value)} />
            )}
          </label>
        );
      })}
    </div>
  );
}

/** La fila de un elemento de una losa (un refuerzo o una zona de cercos), en su tabla. */
function FilaElemento({ g, on, borrador, onCambio, onElemento, onQuitar, refFila }: { g: GrupoArmado; on: boolean; borrador: Readonly<Record<string, string>>; onCambio: (ruta: string, v: string) => void; onElemento?: ((e: Elemento) => void) | undefined; onQuitar?: ((e: Elemento) => void) | undefined; refFila?: React.Ref<HTMLTableRowElement> | undefined }) {
  const e = g.elemento!;
  // «R3 · X superior · ábacos», «C1 · nervios X»: su número y lo que es
  const [id, ...que] = g.titulo.split(" · ");
  const cara = e.lista === "cercos" ? "cercos" : /inferior/.test(g.titulo) ? "inferior" : "superior";
  return (
    <tr ref={refFila} className="elemento-armado" data-on={on || undefined} data-cara={cara}>
      <td className="et">
        <button type="button" className="mono" title={`${g.titulo}: elegirlo en la planta`} onClick={() => onElemento?.(e)}>
          <i aria-hidden />
          {id}
        </button>
      </td>
      <td className="txt">{que.join(" · ")}</td>
      <td title="Largo de las barras × ancho que cubren">{g.nota}</td>
      <td className="txt">
        <CamposGrupo g={g} borrador={borrador} onCambio={onCambio} />
      </td>
      <td>
        <button type="button" className="px-1 text-text-tertiary hover:text-state-fail" aria-label={`Quitar: ${g.titulo}`} title="Quitarlo del armado" onClick={() => onQuitar?.(e)}>
          ×
        </button>
      </td>
    </tr>
  );
}

/** El orden de una armadura en las tablas: por cara y, dentro, por dirección. */
const ordenArmadura = (g: GrupoArmado) => (/inferior/.test(g.titulo) ? 0 : 2) + (/ Y /.test(`${g.titulo} `) ? 1 : 0);

/**
 * El formulario del armado de una parte: el borrador, por grupos. En una losa, la armadura base va en
 * una tabla (una fila por dirección; inferior y superior, en columnas) y los refuerzos y las zonas de
 * cercos, en otras dos, una fila cada uno: un clic en su número lo elige en la planta, y la «×» lo quita.
 */
function FormArmado({
  grupos,
  borrador,
  onCambio,
  onActivo,
  elegido = null,
  onElemento,
  onQuitar,
}: {
  grupos: readonly GrupoArmado[];
  borrador: Readonly<Record<string, string>>;
  onCambio: (ruta: string, v: string) => void;
  onActivo: (grupo: string | null) => void;
  elegido?: Elemento | null;
  onElemento?: (e: Elemento) => void;
  onQuitar?: (e: Elemento) => void;
}) {
  const fijos = grupos.filter((g) => !g.elemento);
  const [verCara, setVerCara] = useState<"todas" | "inferior" | "superior">("todas");
  const refuerzos = grupos.filter((g) => g.elemento?.lista === "refuerzos");
  const cercos = grupos.filter((g) => g.elemento?.lista === "cercos");
  const elegidoRef = useRef<HTMLTableRowElement>(null);
  // Los refuerzos y los cercos, en dos pestañas: una lista a la vez
  const [listaVista, setListaVista] = useState<"refuerzos" | "cercos">("refuerzos");
  const lista = (listaVista === "refuerzos" ? refuerzos.length : cercos.length) ? listaVista : refuerzos.length ? "refuerzos" : "cercos";
  // El elegido en la planta, a la vista (en su pestaña)
  useEffect(() => {
    if (elegido) setListaVista(elegido.lista);
  }, [elegido?.lista, elegido?.indice]); // eslint-disable-line react-hooks/exhaustive-deps -- al cambiar lo elegido
  useEffect(() => {
    elegidoRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [elegido?.lista, elegido?.indice, lista]);
  // Una losa: sus grupos fijos son «base.x-inf», «abacos.y-sup»…: en una tabla, por dirección y cara
  const deLosa = fijos.length > 0 && fijos.every((g) => /^(base|abacos)\.[xy]-(inf|sup)$/.test(g.ruta));
  const esOn = (g: GrupoArmado) => elegido?.lista === g.elemento!.lista && elegido.indice === g.elemento!.indice;
  const tablaElementos = (lista: "refuerzos" | "cercos", gs: readonly GrupoArmado[]) => (
    <div data-lista-armado={lista} className="min-w-0">
      <div className="titulo-lista">
        <Grupo rol="tablist" etiqueta="Refuerzos y cercos de la losa" className="pestanas-lista">
          {(["refuerzos", "cercos"] as const).map((l) => {
            const n = (l === "refuerzos" ? refuerzos : cercos).length;
            return n ? (
              <button key={l} type="button" role="tab" aria-selected={l === lista} data-on={l === lista || undefined} onClick={() => setListaVista(l)}>
                {l === "refuerzos" ? "Refuerzos" : "Cercos"} · {n}
              </button>
            ) : null;
          })}
        </Grupo>
        {lista === "refuerzos" && (
          <span role="group" aria-label="Refuerzos que se ven en la lista" className="seg">
            {(["todas", "inferior", "superior"] as const).map((c) => (
              <button key={c} type="button" data-on={verCara === c || undefined} aria-pressed={verCara === c} onClick={() => setVerCara(c)}>
                {c === "todas" ? "Todos" : c === "inferior" ? "Inferiores" : "Superiores"}
              </button>
            ))}
          </span>
        )}
      </div>
      <table className="tb tabla-armado">
        <thead>
          <tr>
            <th>N.º</th>
            <th>{lista === "refuerzos" ? "Armadura" : "De"}</th>
            <th title="Largo de las barras × ancho que cubren">Zona</th>
            <th>{lista === "refuerzos" ? "Barras" : "Cercos"}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {(lista === "refuerzos" ? [...gs].sort((a, b) => ordenArmadura(a) - ordenArmadura(b)).filter((g) => verCara === "todas" || (verCara === "inferior") === /inferior/.test(g.titulo)) : gs).map((g) => (
            <FilaElemento key={g.ruta} g={g} on={esOn(g)} borrador={borrador} onCambio={onCambio} onElemento={onElemento} onQuitar={onQuitar} refFila={esOn(g) ? elegidoRef : undefined} />
          ))}
        </tbody>
      </table>
    </div>
  );
  return (
    <div className={`px-3.5 pb-1${deLosa ? " form-losa" : ""}`} data-form-armado onMouseLeave={() => onActivo(null)} onBlur={() => onActivo(null)}>
      {deLosa ? (
        <table className="tb tabla-armado tabla-base" data-base-losa>
          <thead>
            <tr>
              <th>Armadura base</th>
              <th>
                <i data-cara="inferior" aria-hidden /> Inferior
              </th>
              <th>
                <i data-cara="superior" aria-hidden /> Superior
              </th>
            </tr>
          </thead>
          <tbody>
            {[...new Set(fijos.map((g) => g.ruta.split(".")[0]!))].flatMap((raiz) =>
              (["x", "y"] as const).map((dir) => {
                const de = (cara: "inf" | "sup") => fijos.find((g) => g.ruta === `${raiz}.${dir}-${cara}`);
                const primero = de("inf") ?? de("sup");
                if (!primero) return null;
                // «Nervios, X inferior» → «Nervios X»; «Base X inferior» → «Base X»
                const nombre = `${primero.titulo.split(/[ ,]/)[0]} ${dir.toUpperCase()}`;
                return (
                  <tr key={`${raiz}.${dir}`}>
                    <td className="et">
                      {nombre}
                      {primero.opcional && <small>opcional</small>}
                    </td>
                    {(["inf", "sup"] as const).map((cara) => {
                      const g = de(cara);
                      return (
                        <td key={cara} className="txt" onMouseEnter={() => g && onActivo(rutaGrupo(g))} onFocus={() => g && onActivo(rutaGrupo(g))}>
                          {g ? <CamposGrupo g={g} borrador={borrador} onCambio={onCambio} /> : "—"}
                        </td>
                      );
                    })}
                  </tr>
                );
              }),
            )}
          </tbody>
        </table>
      ) : (
        <div className="grupos-armado">
          {fijos.map((g) => (
            <div key={g.titulo} className="mt-1.5" onMouseEnter={() => onActivo(rutaGrupo(g))} onFocus={() => onActivo(rutaGrupo(g))}>
              <div className="text-[12px] text-text-secondary">
                <span {...(g.ayuda ? { title: g.ayuda } : {})}>{g.titulo}</span>
                {g.opcional && <small className="ml-1 text-text-tertiary">(opcional)</small>}
              </div>
              <CamposGrupo g={g} borrador={borrador} onCambio={onCambio} />
              {g.nota && !g.elemento && !g.ruta && <p className="mt-0.5 max-w-[44ch] text-[12px] text-text-tertiary">{g.nota}</p>}
            </div>
          ))}
        </div>
      )}
      {(refuerzos.length > 0 || cercos.length > 0) && (
        <div className="listas-armado">{tablaElementos(lista, lista === "refuerzos" ? refuerzos : cercos)}</div>
      )}
    </div>
  );
}

const NOMBRE_LINDERO: Record<string, string> = { "+x": "+x", "-x": "−x", "+y": "+y", "-y": "−y" };

/**
 * CO5: lo de una zapata que no es su armado: su tipo, sus linderos y sus vigas centradoras, que se
 * editan en Modelo; y, sin la tensión admisible de la obra, el aviso con el acceso a Datos de la obra.
 */
function PosicionZapata({ ficha }: { ficha: FichaComprobacion }) {
  const { proyecto } = useVisor();
  const g = ficha.geometria;
  if (g.tipo !== "zapatas") return null;
  const terreno = proyecto.edicion?.proyecto.obra?.terreno;
  const hormigon = ficha.datos.find((x) => x.nombre === "Hormigón")?.valor;
  return (
    <div className="posicion-zapata" data-posicion-zapata>
      {terreno?.tensionAdmisible === undefined && (
        <div className="msj warn" data-sin-tension>
          Sin la tensión admisible del terreno no se comprueba la zapata frente al terreno (presión, vuelco y deslizamiento) ni se propone.{" "}
          <button type="button" className="btn" style={{ height: 24 }} onClick={() => abrirGestor({ coleccion: "obra" })} title="Datos de la obra: el terreno del estudio geotécnico">
            Datos de la obra
          </button>
        </div>
      )}
      <p className="nota" style={{ color: "var(--color-text-primary)" }}>
        <strong className="font-medium">{ficha.parte[0]!.toUpperCase() + ficha.parte.slice(1)}</strong>
        {g.linderos.length ? ` · ${g.linderos.length === 1 ? "lindero" : "linderos"} ${g.linderos.map((l) => NOMBRE_LINDERO[l] ?? l).join(" y ")}` : ""}
        {g.centradoras.length ? ` · viga centradora a ${g.centradoras.join(" y ")}` : ""}
        {hormigon ? ` · ${hormigon}` : ""}
        {g.tierras !== undefined ? ` · ${fmt(g.tierras, 2)} m de tierras encima` : ""}
        {terreno?.tensionAdmisible !== undefined ? ` · terreno a ${fmt(terreno.tensionAdmisible, 0)} kPa` : ""}. Su posición, en Modelo; aquí, sus medidas y sus parrillas (x, según el canto del pilar).
      </p>
    </div>
  );
}

/** UI2-29: las filas de la ficha en Propiedades, como mucho. */
const MAX_RESUMEN = 6;

/**
 * Las filas del módulo de una parte, las que no cumplen primero: la tabla de la ficha y del banco. En
 * el banco (`ancha`), con dónde y con qué combinación en sus columnas y el aprovechamiento dibujado.
 */
function TablaFilas({ ficha, ancha, resumen }: { ficha: FichaComprobacion; ancha?: boolean; /** UI2-29: en Propiedades, sólo la que manda y las que no cumplen o avisan (todas, en el banco). */ resumen?: boolean }) {
  // La que manda, por algo más que su id: en un muro o una losa, la misma comprobación sale en cada franja
  const manda = ficha.filas.find((x) => x.id === ficha.manda?.id && x.lugar === ficha.manda.lugar && x.s === ficha.manda.s && x.comb === ficha.manda.comb) ?? ficha.filas.find((x) => x.id === ficha.manda?.id);
  // Las que no cumplen, primero; luego la que manda y las demás con esfuerzos, por aprovechamiento; las
  // reglas de armado (cuantías, separaciones), detrás, que a 1,00 tapaban a la que manda; al final, los datos
  const peso = (x: FilaModulo) => (x.informativa ? -1e9 : x.estado === "fail" ? 1e9 : x === manda ? 1e6 : x.regla ? 0 : 1e3) + Math.min(999, x.aprovechamiento ?? 0);
  const todas = [...ficha.filas].sort((a, b) => peso(b) - peso(a));
  const filas = resumen ? todas.filter((f) => f === manda || (!f.informativa && f.estado !== "ok")).slice(0, MAX_RESUMEN) : todas;
  if (!filas.length) return null;
  const valor = (f: FilaModulo) => (f.informativa ? "dato" : f.aprovechamiento === null ? (f.estado === "fail" ? "no" : "sí") : aprov(f.aprovechamiento));
  const tabla = (
    <table className="tb" data-filas-modulo data-ancha={ancha || undefined} data-resumen={resumen || undefined}>
      <thead>
        <tr>
          <th>Comprobación</th>
          {ancha && <th>Dónde</th>}
          {ancha && <th>Combinación</th>}
          <th>Aprov.</th>
        </tr>
      </thead>
      <tbody>
        {filas.map((f, i) => (
          <tr key={`${f.id}#${i}`} data-manda={f === manda || undefined}>
            <td className="txt et">
              {textoApp(f.descripcion)}
              <small>{ancha ? f.articulo : [f.articulo, lugarDe(f)].filter(Boolean).join(" · ")}</small>
            </td>
            {ancha && (
              <td className="txt">
                <span className="donde-fila">{[f.lugar, f.s !== undefined ? `s = ${fmt(f.s, 2)} m` : undefined].filter(Boolean).join(" · ") || "—"}</span>
              </td>
            )}
            {ancha && (
              <td className="txt mono">
                {f.regla ? <span className="regla-armado">regla de armado</span> : (f.comb ?? "—")}
                {f.pesimos && !f.regla ? " ±" : ""}
              </td>
            )}
            <td className={f.estado === "fail" ? "f" : f.estado === "warn" ? "w" : undefined}>
              {ancha && !f.informativa && f.aprovechamiento !== null && (
                <span className="barra-aprov" data-estado={f.estado} aria-hidden>
                  <i style={{ width: `${Math.min(1, Math.max(0, f.aprovechamiento)) * 100}%` }} />
                </span>
              )}
              {valor(f)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  // En el banco, a todo su ancho: las filas de una losa (cientos) en dos columnas si caben
  return ancha ? <TablaEnColumnas maxColumnas={2}>{tabla}</TablaEnColumnas> : tabla;
}

/** Lo que no se ha comprobado de una parte, y las hipótesis de partida de su comprobación (el punzonamiento). */
function Hipotesis({ ficha }: { ficha: FichaComprobacion }) {
  if (!ficha.hipotesis?.length) return null;
  return (
    <ul className="hipotesis" data-hipotesis>
      {ficha.hipotesis.map((x) => (
        <li key={x}>{textoApp(x)}</li>
      ))}
    </ul>
  );
}

/** Los esfuerzos de la terna, [N, Vy, Vz, T, My, Mz], en el orden de la tabla del tramo, y el de cada pésimo. */
const COLUMNAS_TERNA = [
  { c: 0, nombre: "N kN" },
  { c: 1, nombre: "Vy kN" },
  { c: 2, nombre: "Vz kN" },
  { c: 4, nombre: "My kN·m" },
  { c: 5, nombre: "Mz kN·m" },
] as const;
const DE_TERNA: Record<string, number> = { "N-": 0, "N+": 0, My: 4, Mz: 5 };

/**
 * De qué combinación salen los esfuerzos de un tramo de pilar: en la cabeza y en el pie, la que da cada
 * pésimo (en negrita), con los demás esfuerzos de esa misma combinación.
 */
function TernasTramo({ t, combinaciones }: { t: TramoEnvolvente; combinaciones: string }) {
  return (
    <div className="banco-esfuerzos" data-ternas-tramo>
      <h4>
        Esfuerzos del tramo<small> · {combinaciones}: la combinación que da cada pésimo, con sus concomitantes</small>
      </h4>
      <table className="tb">
        <thead>
          <tr>
            <th style={{ textAlign: "left" }}>Dónde</th>
            <th style={{ textAlign: "left" }}>Pésimo</th>
            <th style={{ textAlign: "left" }}>Combinación</th>
            {COLUMNAS_TERNA.map((c) => (
              <th key={c.c}>{c.nombre}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {EXTREMOS_TRAMO.map((ex) =>
            TERNAS.map((p, j) => {
              const x = t[ex.k][p.k];
              return (
                <tr key={`${ex.k}${p.k}`} data-terna={`${ex.k} ${p.k}`}>
                  {j === 0 && (
                    <td className="et" rowSpan={TERNAS.length}>
                      {ex.nombre}
                    </td>
                  )}
                  <td className="et" title={p.title}>
                    {p.nombre}
                  </td>
                  <td className="txt mono">
                    {x?.comb ?? "—"}
                    {x?.pesimos && (
                      <span title={TITULO_PESIMOS} aria-label={`, ${TITULO_PESIMOS.toLowerCase()}`}>
                        {" "}±
                      </span>
                    )}
                  </td>
                  {COLUMNAS_TERNA.map((c) => (
                    <td key={c.c}>{!x ? "—" : c.c === DE_TERNA[p.k] ? <b>{fmt(x.esfuerzos[c.c]!, 1)}</b> : fmt(x.esfuerzos[c.c]!, 1)}</td>
                  ))}
                </tr>
              );
            }),
          )}
        </tbody>
      </table>
      <p className="nota">N &lt; 0, compresión; My y Mz, en los ejes de la sección. Con «±» (el sismo del programa), cada esfuerzo va con su signo pésimo: no es un estado simultáneo.</p>
    </div>
  );
}

const COLUMNAS_VANO_BANCO = [{ c: 0, nombre: "N kN" }, ...COLUMNAS_VANO];

/** Los extremos del vano elegido con su combinación: flexión, cortante, torsor y axil, cada uno con los demás de su combinación. */
function EsfuerzosVano({ ficha, esfuerzos }: { ficha: FichaComprobacion; esfuerzos: DatosEsfuerzosArmado }) {
  const ex = esfuerzos.vanos?.[ficha.clave];
  if (!ex) return null;
  const T = ex.T?.v ?? 0;
  const ns = Object.values(ex).flatMap((x) => (x.esfuerzos ? [x.esfuerzos[0]!] : []));
  const sinAxil = esfuerzos.axilSinValor?.includes(ficha.pieza);
  return (
    <div className="banco-esfuerzos" data-esfuerzos-vano>
      <h4>
        Esfuerzos del vano<small> · {esfuerzos.combinaciones}</small>
      </h4>
      <p className="nota" style={{ color: "var(--color-text-primary)" }}>
        Torsor: {Math.abs(T) < 0.05 ? "sin torsor apreciable" : `|T| máx. = ${fmt(Math.abs(T), 1)} kN·m (${ex.T?.comb ?? ""})`}. Axil:{" "}
        {sinAxil ? "sin valor (la viga va en un forjado con diafragma rígido, que se lo lleva)" : ns.length ? `de ${fmt(Math.min(...ns), 1)} a ${fmt(Math.max(...ns), 1)} kN en sus extremos (negativo, compresión)` : "—"}.
      </p>
      <TablaExtremos grupos={[{ extremos: ex }]} filas={FILAS_VANO} columnas={COLUMNAS_VANO_BANCO} />
      <p className="nota">Cada fila, un extremo del vano (en negrita) con los demás esfuerzos de su combinación en ese punto. Las curvas de T y de N se ven bajo el despiece, marcándolas en «Esfuerzos».</p>
    </div>
  );
}

/**
 * El banco de armado de una parte, en el panel de abajo. Arriba, la pieza, su estado y los botones.
 * Debajo, a lo ancho: su dibujo a escala (el despiece del pórtico de una viga; el croquis de las
 * demás), que sigue a lo que se escribe, con los esfuerzos y su combinación; el armado como
 * formulario; y sus comprobaciones, con dónde y con qué combinación.
 */
function BancoArmado({
  tipo,
  ficha,
  proponer,
  ocupado,
  elegido,
  onElemento,
  alQuitar,
  alDibujar,
  alActivar,
  portico,
  esfuerzos,
  aviso,
}: {
  tipo: TipoComprobacion;
  ficha: FichaComprobacion;
  /** Lo que ha hecho «Proponer» en esta pieza, en palabras (también cuando no cambia nada, y por qué). */
  aviso?: string | null;
  /** §8.14: las envolventes de ELU de la pieza, para dibujarlas con su armado, y sus pésimos con su combinación. */
  esfuerzos?: DatosEsfuerzosArmado | null;
  proponer: () => void;
  ocupado: boolean;
  elegido: Elemento | null;
  onElemento: (e: Elemento) => void;
  alQuitar: () => void;
  /** Lo que se está escribiendo (el armado a medias) y el campo con el foco: los sigue el despiece del pórtico. */
  alDibujar?: (clave: string, armado: Record<string, unknown> | undefined) => void;
  alActivar?: (ruta: string | null) => void;
  /** El despiece del pórtico de la viga (§8.13): el dibujo del banco, en lugar del croquis del vano. */
  portico?: ReactNode;
}) {
  const { proyecto } = useVisor();
  const ed = proyecto.edicion;
  // Por su contenido: otra respuesta con el mismo armado (el mismo pedido otra vez) no tira lo escrito
  const claveArmado = JSON.stringify(ficha.armado);
  const grupos = useMemo(() => gruposArmado(JSON.parse(claveArmado) as typeof ficha.armado), [claveArmado]); // eslint-disable-line react-hooks/exhaustive-deps -- por su contenido
  const delProyecto = useMemo(() => borradorArmado((JSON.parse(claveArmado) as typeof ficha.armado).armado, grupos), [claveArmado, grupos]); // eslint-disable-line react-hooks/exhaustive-deps -- por su contenido
  const [borrador, setBorrador] = useState(delProyecto);
  const [error, setError] = useState<string | null>(null);
  const [activo, ponerActivo] = useState<string | null>(null);
  const setActivo = (r: string | null) => {
    ponerActivo(r);
    alActivar?.(r);
  };
  // Lo que se dibuja: lo escrito, aunque esté a medias (sin nada escrito ni en el proyecto, nada)
  const dibujado = useMemo(() => (Object.values(borrador).some((v) => v.trim() !== "") || ficha.armado.armado ? armadoParcial(ficha.armado.armado, grupos, borrador) : undefined), [borrador, grupos, claveArmado]); // eslint-disable-line react-hooks/exhaustive-deps -- el armado, por su contenido
  // Otra parte, u otro armado de ésta (propuesto, deshecho): el borrador vuelve a ser el del proyecto
  useAlCambiar([delProyecto], () => {
    setBorrador(delProyecto);
    setError(null);
  });
  useEffect(() => {
    alDibujar?.(ficha.clave, dibujado);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sólo al cambiar lo dibujado
  }, [dibujado, ficha.clave]);
  const cambiado = Object.keys(delProyecto).some((k) => (borrador[k] ?? "") !== delProyecto[k]);
  const escribir = (valor: object | null, etiqueta: string) => {
    if (!ed) return setError("El proyecto no se puede editar.");
    const r = ed.editar(
      {
        op: "armado",
        armado: ponerArmado(ed.proyecto.armado, tipo, ficha, valor),
      },
      etiqueta,
    );
    setError(r.ok ? null : r.errores.map((e) => textoApp(e.mensaje)).join(" "));
  };
  const aplicar = () => {
    const r = armadoDeBorrador(ficha.armado.armado, grupos, borrador);
    if (!r.ok) return setError(r.error);
    escribir(r.armado, `Armado de ${ficha.clave}`);
  };
  const quitarElemento = (x: Elemento) => {
    if (ficha.armado.tipo !== "losas" || !ficha.armado.armado) return;
    escribir(sinElemento(ficha.armado.armado, x), `Quitar ${x.lista === "refuerzos" ? "el refuerzo" : "los cercos"} ${x.indice + 1} de ${ficha.clave}`);
    // Los de detrás cambian de número: lo elegido deja de ser uno de ellos
    alQuitar();
  };
  const cambiar = (ruta: string, v: string) => setBorrador((b) => ({ ...b, [ruta]: v }));
  const e = estadoDe(ficha);
  const sinLosa = tipo === "punzonamiento" && ficha.origen === "sin-armado";
  const noAplica = ficha.origen === "no-aplica";
  // AE: un perfil de acero no lleva armado: en su lugar, sus datos de pandeo y de arriostramiento
  const deAcero = ficha.origen === "acero";
  const editable = !noAplica && !sinLosa && !deAcero;
  // CO3-k: en una losa de cimentación, la armadura mínima reducida de la obra (un dato de la obra, no de la losa)
  const deCimentacion = ficha.geometria.tipo === "losas" && !!ficha.geometria.cimentacion;
  const reducida = !!ed?.proyecto.obra?.armado?.minimaReducidaCimentacion;
  const ponerReducida = (v: boolean) => {
    if (!ed) return;
    const { minimaReducidaCimentacion: _m, ...armado } = ed.proyecto.obra?.armado ?? {};
    const nuevo = v ? { ...armado, minimaReducidaCimentacion: true } : armado;
    const { armado: _a, ...obra } = ed.proyecto.obra ?? {};
    const r = ed.editar({ op: "obra", obra: { ...obra, ...(Object.keys(nuevo).length ? { armado: nuevo } : {}) } }, v ? "Armadura mínima reducida en las losas de cimentación" : "Armadura mínima del Código en las losas de cimentación");
    setError(r.ok ? null : r.errores.map((x) => textoApp(x.mensaje)).join(" "));
  };
  const deLosaConElementos = tipo === "losas" && ficha.armado.tipo === "losas" && !!(ficha.armado.armado?.refuerzos?.length || ficha.armado.armado?.cercos?.length);
  return (
    <div className="banco-armado" data-banco-armado data-tipo={tipo}>
      <header className="banco-cabecera">
        <strong className="mono text-[13px] text-text-primary">
          {ficha.pieza} · {ficha.parte}
        </strong>
        <span className={`pill ${e.tono}`}>
          {e.texto}
          {ficha.aprovechamiento !== null ? ` · ${aprov(ficha.aprovechamiento)}` : ""}
        </span>
        {ficha.seccion && <small className="text-text-tertiary">Sección {ficha.seccion}</small>}
        {!noAplica && <span className="banco-texto mono">{(ficha.armado.tipo === "losas" && ficha.armado.armado ? textoLosa(ficha.armado.armado) : ficha.texto) ?? (ficha.origen === "sin-armadura" ? "Sin armadura de punzonamiento" : "Sin armado")}</span>}
        {editable && (
          <span className="banco-botones">
            {cambiado && <small className="text-state-warn">Cambios sin aplicar</small>}
            <button type="button" className="btn btn-p" disabled={!cambiado || !ed} onClick={aplicar} title="Guarda en el proyecto lo escrito y vuelve a comprobar la pieza">
              Aplicar
            </button>
            <button type="button" className="btn" disabled={ocupado || !ed} onClick={proponer} title="El primer armado de las tablas con el que todo cumple">
              Proponer
            </button>
            <button type="button" className="btn" disabled={!ficha.armado.armado || !ed} onClick={() => escribir(null, `Quitar el armado de ${ficha.clave}`)}>
              Quitar
            </button>
          </span>
        )}
      </header>
      {(error || aviso) && (
        <div className="banco-avisos">
          {error && <p className="msj fail">{error}</p>}
          {aviso && (
            <p className="msj neu aviso-proponer" data-aviso-proponer>
              {aviso}
            </p>
          )}
        </div>
      )}
      <div className="banco-dibujo">
        {portico ??
          (sinLosa ? null : deAcero ? (
            <div className="croquis croquis-vacio" data-croquis-acero>
              {ficha.texto}: un perfil de acero no lleva armado. A la derecha, sus coeficientes de pandeo.
            </div>
          ) : (
            <Croquis ficha={ficha} armado={dibujado} activo={activo} grande {...(esfuerzos && tipo === "pilares" ? { esfuerzos } : {})} />
          ))}
        {tipo === "pilares" && esfuerzos?.ternas && <TernasTramo t={esfuerzos.ternas} combinaciones={esfuerzos.combinaciones} />}
      </div>
      {/* En una losa, el armado y sus comprobaciones van uno encima de otro a la derecha del dibujo, a todo su ancho (en las demás, `display: contents`: tres columnas) */}
      <div className="banco-lado">
      <div className="banco-form">
        {noAplica ? (
          <p className="nota" data-no-aplica style={{ color: "var(--color-text-primary)" }}>
            {textoApp(ficha.pendientes[0] ?? "No se comprueba.")}.
          </p>
        ) : sinLosa ? (
          <p className="nota">La losa no tiene armado: el punzonamiento depende de su armadura de flexión. Ármela en Losas.</p>
        ) : deAcero ? (
          <FormAcero pieza={ficha.pieza} />
        ) : (
          <>
            <h4>Armado</h4>
            {deCimentacion && (
              <div className="minima-reducida" data-minima-reducida>
                <label className="flex items-start gap-2">
                  <input type="checkbox" className="mt-0.5" checked={reducida} disabled={!ed} onChange={(x) => ponerReducida(x.target.checked)} />
                  <span>
                    <strong>Armadura mínima reducida</strong> en las losas de cimentación de la obra: donde no se llega a la mínima del Código Estructural, vale 1,2 veces la necesaria en ELU, con un suelo del 0,9 ‰.
                  </span>
                </label>
                <p>
                  Es la alternativa del mismo apartado (Anejo 19 §9.2.1.1), que el Código reserva a elementos en los que se acepta cierto riesgo de rotura frágil: lo decide el proyectista. {reducida ? "Activada: «Proponer» da una base menor, con refuerzos donde hagan falta." : "Sin ella, la base no baja de la mínima del Código y casi nunca hacen falta refuerzos."}
                </p>
              </div>
            )}
            {ficha.geometria.tipo === "zapatas" && <PosicionZapata ficha={ficha} />}
            {ficha.geometria.tipo === "vigasCimentacion" && (
              <p className="nota" data-posicion-viga-cimentacion style={{ color: "var(--color-text-primary)" }}>
                <strong className="font-medium">{ficha.geometria.clase === "centradora" ? `Viga centradora de la zapata de ${ficha.geometria.apoyos[0]}` : "Viga de atado"}</strong> · {fmt(ficha.geometria.luz, 2)} m entre las caras de las zapatas de {ficha.geometria.apoyos.join(" y ")}. Los pilares que une y si es centradora, en Modelo; aquí, su sección y su armado, corrido en toda la viga.
              </p>
            )}
            <FormArmado grupos={grupos} borrador={borrador} onCambio={cambiar} onActivo={setActivo} elegido={elegido} onElemento={onElemento} onQuitar={quitarElemento} />
            <p className="nota">
              El dibujo sigue a lo que se escribe; «Aplicar» lo guarda y vuelve a comprobar.
              {deLosaConElementos ? " Un clic en el número de un refuerzo o de unos cercos lo elige en la planta: allí se estira por las asas de sus lados, se mueve por la del centro y Supr lo quita; «Añadir», en la barra, pone uno nuevo con dos clics." : ""}
            </p>
          </>
        )}
      </div>
      <div className="banco-comprobaciones" data-banco-comprobaciones>
        {ficha.filas.length > 0 && (
          <div>
            <h4>
              Comprobaciones{ficha.manda ? <small> · manda: {textoApp(ficha.manda.descripcion)}</small> : null}
            </h4>
            {ficha.pendientes.length > 0 &&
              !noAplica &&
              ficha.pendientes.map((x) => (
                <p key={x} className="msj warn">
                  Sin comprobar: {textoApp(x)}
                </p>
              ))}
            <TablaFilas ficha={ficha} ancha />
          </div>
        )}
        {!ficha.filas.length && ficha.pendientes.length > 0 && !noAplica && (
          <div>
            <h4>Sin comprobar</h4>
            {ficha.pendientes.map((x) => (
              <p key={x} className="msj warn">
                {textoApp(x)}
              </p>
            ))}
          </div>
        )}
        {tipo === "vigas" && esfuerzos && <EsfuerzosVano ficha={ficha} esfuerzos={esfuerzos} />}
        {ficha.hipotesis?.length ? (
          <div>
            <h4>Hipótesis de partida</h4>
            <Hipotesis ficha={ficha} />
          </div>
        ) : null}
      </div>
      </div>
    </div>
  );
}

/**
 * Lo de dentro, en una tarea aparte tras el primer fotograma: el croquis de un muro son cientos de líneas,
 * y con el del banco en la misma tarea pasaba de 50 ms (banco mu5).
 */
function TrasPintar({ children }: { children: ReactNode }) {
  const [ver, setVer] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => startTransition(() => setVer(true)));
    return () => cancelAnimationFrame(id);
  }, []);
  return ver ? <>{children}</> : null;
}

/** En la cabecera del banco, lo que no está en su tabla de la base: cuántos refuerzos y cercos. */
const textoLosa = (a: ArmadoForjado): string => [plural(a.refuerzos?.length ?? 0, "refuerzo"), ...(a.cercos?.length ? [`${plural(a.cercos.length, "zona")} de cercos`] : []), ...(a.baseFija ? ["base fija"] : [])].join(" · ");

/** El armado de una losa, en una tabla: la base (y la de los ábacos) por dirección y cara, y cuántos refuerzos. */
function ArmadoLosa({ a }: { a: ArmadoForjado }) {
  const n = a.refuerzos?.length ?? 0;
  const c = a.cercos?.length ?? 0;
  const filas = (de: ArmadoForjado["base"], nombre: string) =>
    (["x", "y"] as const).map((d) => (
      <tr key={nombre + d}>
        <td className="et">
          {nombre} {d.toUpperCase()}
        </td>
        {(["inf", "sup"] as const).map((k) => {
          const b = de[`${d}-${k}`];
          return <td key={k}>{b ? textoBarrasForjado(b) : "—"}</td>;
        })}
      </tr>
    ));
  return (
    <>
      <table className="tb" aria-label="Armado de la losa">
        <thead>
          <tr>
            <th />
            <th>Inferior</th>
            <th>Superior</th>
          </tr>
        </thead>
        <tbody>
          {filas(a.base, "Base")}
          {a.abacos && filas(a.abacos, "Ábacos")}
        </tbody>
      </table>
      <p className="nota">
        {n ? `${plural(n, "refuerzo")}` : "Sin refuerzos"}
        {c ? ` y ${plural(c, "zona")} de cercos` : ""}
        {n || c ? ", en la planta." : "."}
      </p>
    </>
  );
}

/** La ficha de una parte, en Propiedades: su estado, su armado en una línea, sus datos y todas las filas del módulo. El armado se edita abajo, en el banco. */
function Ficha({ tipo, ficha, cargando, editar }: { tipo: TipoComprobacion; ficha: FichaComprobacion; cargando: boolean; editar: () => void }) {
  const e = estadoDe(ficha);
  if (ficha.origen === "no-aplica")
    return (
      <>
        <Cabecera icono={TIPOS.find((t) => t.id === tipo)!.icono} tipo={nombreTipo(tipo, ficha)} titulo={ficha.pieza} mono detalle={ficha.parte}>
          <span className="pill neu" data-estado-ficha>
            {e.texto}
          </span>
        </Cabecera>
        <Seccion titulo="Por qué no se comprueba">
          <p className="nota" style={{ color: "var(--color-text-primary)" }}>
            {textoApp(ficha.pendientes[0] ?? "")}.
          </p>
          <Croquis ficha={ficha} armado={undefined} activo={null} />
          <Hipotesis ficha={ficha} />
        </Seccion>
        {ficha.datos.length > 0 && (
          <Seccion titulo="Datos">
            {ficha.datos.map((d) => (
              <Fila key={d.nombre} k={d.nombre} v={typeof d.valor === "number" ? `${fmt(d.valor, Number.isInteger(d.valor) ? 0 : 0)}${d.unidad ? ` ${d.unidad}` : ""}` : d.valor} />
            ))}
          </Seccion>
        )}
      </>
    );
  const armado = ficha.armado.armado as Record<string, unknown> | undefined;
  const deAcero = ficha.origen === "acero";
  const dibujo = !deAcero && !(ficha.origen === "sin-armado");
  return (
    <>
      <Cabecera icono={TIPOS.find((t) => t.id === tipo)!.icono} tipo={nombreTipo(tipo, ficha)} titulo={ficha.pieza} mono detalle={[ficha.parte, ficha.seccion].filter(Boolean).join(" · ")}>
        <span className={`pill ${e.tono}`} data-estado-ficha>
          {e.texto}
        </span>
      </Cabecera>
      {ficha.aprovechamiento !== null && (
        <Cifras
          cifras={[
            {
              nombre: ficha.manda ? textoApp(ficha.manda.descripcion) : "Aprovechamiento",
              valor: aprov(ficha.aprovechamiento),
              pie: ficha.manda ? lugarDe(ficha.manda) : undefined,
              pista: `La comprobación que manda${ficha.manda ? ` (${ficha.manda.articulo})` : ""}: 1,00 es el límite`,
              ...(e.tono === "fail" ? { tono: "fail" as const } : ficha.aprovechamiento > 0.9 ? { tono: "warn" as const } : {}),
            },
          ]}
        />
      )}
      {ficha.pendientes.map((x) => (
        <p key={x} className="msj warn">
          Sin comprobar: {textoApp(x)}
        </p>
      ))}
      <Seccion titulo={deAcero ? "Perfil" : "Armado"} valor={ficha.origen === "sin-armado" && tipo !== "punzonamiento" ? "sin armado" : ficha.origen === "sin-armadura" ? "sin armadura de punzonamiento" : undefined}>
        {/* El croquis ya dice sus barras en su pie; el de una losa las lleva en la tabla */}
        {dibujo && (
          <TrasPintar>
            <div className={tipo === "losas" ? "croquis-sin-pie" : undefined}>
              <Croquis ficha={ficha} armado={armado} activo={null} sinDespiece />
            </div>
          </TrasPintar>
        )}
        {ficha.armado.tipo === "losas" && ficha.armado.armado ? (
          <ArmadoLosa a={ficha.armado.armado} />
        ) : (
          ficha.texto && !dibujo && (
            <p className="nota mono" style={{ color: "var(--color-text-primary)" }}>
              {ficha.texto}
            </p>
          )
        )}
        <div className="px-3.5 pb-2 pt-1">
          <button type="button" className="btn" onClick={editar} title={deAcero ? "Abajo, en «Armado»: las longitudes entre arriostramientos y los coeficientes de pandeo de la pieza" : "Abajo, en «Armado»: el dibujo de la pieza a escala y su armado para cambiarlo"}>
            {deAcero ? "Pandeo y arriostramientos" : "Editar el armado"}
          </button>
        </div>
      </Seccion>
      {/* UI2-29: aquí sólo la que manda y las que no cumplen; todas, con dónde y con qué combinación, en el banco de abajo */}
      <Seccion titulo="Comprobaciones" valor={cargando ? "…" : ficha.fallan ? `${ficha.fallan} no ${ficha.fallan === 1 ? "cumple" : "cumplen"}` : `${ficha.filas.length}`}>
        <TablaFilas ficha={ficha} resumen />
        <div className="px-3.5 pb-2 pt-1">
          <button type="button" className="enlace" onClick={editar} title="Abajo, en «Armado»: todas las comprobaciones con dónde y con qué combinación, junto al dibujo de la pieza">
            Ver las {ficha.filas.length} en «Armado»
          </button>
        </div>
      </Seccion>
      {ficha.hipotesis?.length ? (
        <Plegado titulo="Hipótesis de partida" valor={plural(ficha.hipotesis.length, "hipótesis", "hipótesis")}>
          <Hipotesis ficha={ficha} />
        </Plegado>
      ) : null}
      {ficha.datos.length > 0 && (
        <Plegado titulo="Datos de la comprobación" valor={ficha.datos.slice(0, 2).map((d) => d.nombre).join(", ") + (ficha.datos.length > 2 ? "…" : "")}>
          {ficha.datos.map((d) => (
            <Fila key={d.nombre} k={d.nombre} v={typeof d.valor === "number" ? `${fmt(d.valor, Number.isInteger(d.valor) ? 0 : 2)}${d.unidad ? ` ${d.unidad}` : ""}` : d.valor} />
          ))}
        </Plegado>
      )}
    </>
  );
}

/**
 * Lo que ya se ha propuesto solo: por cálculo (su huella) y tipo, una vez. Se recuerda en el navegador:
 * al recargar la página se volvía a proponer lo que se había deshecho.
 */
const PROPUESTA_SOLA = "Armado propuesto: lo que falta en la obra";
const CLAVE_PROPUESTO = "concreta-fem:propuesto-solo";
const PROPUESTO_SOLO = new Set<string>(leerPropuesto());
function leerPropuesto(): string[] {
  try {
    const x: unknown = JSON.parse(localStorage.getItem(CLAVE_PROPUESTO) ?? "[]");
    return Array.isArray(x) ? x.filter((y): y is string => typeof y === "string") : [];
  } catch {
    return [];
  }
}
/**
 * Un proyecto sin sitio donde guardarse (un ejemplo) se abre siempre como estaba, sin lo propuesto: ahí
 * se recuerda sólo mientras está abierto (con lo del navegador, al reabrirlo salía todo «sin armado»).
 */
const PROPUESTO_ABIERTO = new WeakMap<object, Set<string>>();
type FuenteProyecto = { tipo: string } | null;
function yaPropuesto(fuente: FuenteProyecto, m: string): boolean {
  return fuente?.tipo === "texto" ? !!PROPUESTO_ABIERTO.get(fuente)?.has(m) : PROPUESTO_SOLO.has(m);
}
function marcarPropuesto(fuente: FuenteProyecto, ...marcas: string[]): void {
  if (fuente?.tipo === "texto") {
    const s = PROPUESTO_ABIERTO.get(fuente) ?? new Set<string>();
    for (const m of marcas) s.add(m);
    PROPUESTO_ABIERTO.set(fuente, s);
    return;
  }
  for (const m of marcas) PROPUESTO_SOLO.add(m);
  try {
    localStorage.setItem(CLAVE_PROPUESTO, JSON.stringify([...PROPUESTO_SOLO].slice(-600)));
  } catch {
    // Sin localStorage, vale para esta sesión de la página
  }
}
const TODOS_LOS_TIPOS: readonly TipoComprobacion[] = ["pilares", "vigas", "losas", "punzonamiento", "muros", "zapatas"];
/** Una propuesta que tarda más que esto abre sola la pestaña «Proceso» (una corta no hace parpadear el panel), ms. */
const ESPERA_PROCESO = 1200;
/** Las piezas sin propuesta que se listan una a una en el registro del proceso. */
const MAX_SIN_PROPUESTA = 300;

/** «3 zapatas y 1 viga»: las vigas de cimentación van en la misma pestaña, y no son zapatas. */
export function cuentaCimentacion(partes: readonly { clave: string; origen: string }[]): string {
  const cuentan = partes.filter((p) => p.origen !== "no-aplica");
  const vigas = cuentan.filter((p) => p.clave.startsWith("VC:")).length;
  const zapatas = cuentan.length - vigas;
  return [zapatas || !vigas ? plural(zapatas, "zapata") : "", vigas ? plural(vigas, "viga") : ""].filter(Boolean).join(" y ");
}

export function ModoComprobacion({ automatico = true }: { /** §8.14: proponer solo lo que no tiene armado (por defecto, sí). */ automatico?: boolean }) {
  const { proyecto, setElegidos, elegidos, planta, setPlanta } = useVisor();
  const pan = usePaneles("comprobacion", {
    props: true,
    dock: true,
    pestana: "tabla",
    // UI2-29: el 40 % del alto bajo la barra (antes, 440 px: el 45 % a 1080 px)
    alto: altoMedioDock(window.innerHeight),
  });
  const panVivo = useRef(pan);
  panVivo.current = pan;
  // Al entrar, el panel inferior a medio camino si se dejó plegado, minimizado o maximizado: así se ve
  // que está y que se puede subir o plegar (lo plegado o lo maximizado pasa desapercibido)
  useEffect(() => {
    const pv = panVivo.current;
    if (pv.dock && !pv.max && pv.alto > ALTO_DOCK_MINIMIZADO) return;
    pv.poner({ dock: true, max: false, alto: altoMedioDock(window.innerHeight) });
  }, []);
  const proceso = useProceso();
  /**
   * Lo que se comprueba (la pestaña de la barra). Sin ella (por defecto) se elige cualquier pieza, y al
   * elegir una se pasa a su tipo; pulsar la pestaña activa la suelta. Se entra con lo elegido en otro
   * espacio: en su tipo, con su comprobación.
   */
  const [modo, setModo] = useState<TipoComprobacion | null>(() => tipoDeElegido(elegidos[elegidos.length - 1], proyecto.edicion?.proyecto.modelo));
  /** El tipo de los pedidos: sin pestaña, el de los pilares (su tabla, sólo para proponer al entrar lo que falta, §8.14). */
  const tipo: TipoComprobacion = modo ?? "pilares";
  const elegibles = modo ? ELEGIBLES[modo] : ELEGIBLES_TODO;
  const [clave, setClave] = useState<string | null>(null);
  const [peores, setPeores] = useState(false);
  const [dibujo, setDibujo] = useState<Dibujo>("armado");
  const [cara, setCara] = useState<CaraDibujada>("todas");
  /** Los casetones de los reticulares, de fondo del armado de las losas. */
  const [reticula, setReticula] = useState(true);
  const [base, setBase] = useState(false);
  const [anadir, setAnadir] = useState<string>("");
  const [anadirEn, setAnadirEn] = useState<"nervios" | "abacos">("nervios");
  const [avisoPlanta, setAvisoPlanta] = useState<string | null>(null);
  const editor = useRef<EditorRefuerzos | null>(null);
  editor.current ??= new EditorRefuerzos();
  const [ocupado, setOcupado] = useState(false);
  const [propuesta, setPropuesta] = useState<{
    datos: DatosArmar | null;
    error: string | null;
    /** La hizo el programa al entrar (§8.14). */
    solo?: boolean;
    /** Lo que pasó sin ser un error (una propuesta cancelada a medias). */
    aviso?: string;
  } | null>(null);
  /**
   * Una propuesta de la obra o de un tipo entero en marcha: los tipos que arma, los que ya ha acabado y
   * el armado con lo propuesto hasta ahí (ya comprobado en el worker). Mientras dura, lo acabado se ve
   * con ese armado, y lo que falta no se pide (se está proponiendo): se escribe en el proyecto al final,
   * en un solo paso de deshacer.
   */
  const [enCurso, setEnCurso] = useState<{ tipos: readonly TipoComprobacion[]; hechos: readonly TipoComprobacion[]; armado: ArmadoProyecto | null } | null>(null);
  const tareas = useTareas(proyecto.cliente);
  /** CO6-b: «Todo» con partes que ya tienen armado espera a que se confirme. */
  const [sustituir, setSustituir] = useState<number | null>(null);
  /** Lo que ha hecho «Proponer» en la pieza del banco (§8.16): también si no cambia nada, y por qué. */
  const [avisoPieza, setAvisoPieza] = useState<{ clave: string; texto: string } | null>(null);
  const ed = proyecto.edicion;
  const entero = ed?.proyecto.armado;
  // El armado con el que se comprueba y se dibuja: con una propuesta en marcha, lo propuesto hasta ahora
  const vigente = enCurso?.armado ?? entero;
  const armado = useMemo(() => armadoDe(tipo, vigente), [tipo, vigente?.pilares, vigente?.vigas, vigente?.forjados, vigente?.punzonamiento, vigente?.placas, vigente?.zapatas, vigente?.vigasCimentacion, vigente?.zapatasCombinadas, vigente?.muros, vigente?.zapatasCorridas]); // eslint-disable-line react-hooks/exhaustive-deps -- sólo los bloques del tipo
  const activo = !proyecto.desactualizado;
  /** El tipo que se mira se está proponiendo y aún no ha acabado: su tabla y su planta esperan (no se comprueba con el armado de antes). */
  const proponiendose = !!enCurso && enCurso.tipos.includes(tipo) && !enCurso.hechos.includes(tipo);
  // Los datos de armado de la obra (acero, recubrimiento, la mínima reducida…), como el armado: en cada pedido
  const claveDatos = JSON.stringify(ed?.proyecto.obra?.armado ?? {});
  const datosObra = useMemo(() => JSON.parse(claveDatos) as DatosArmado, [claveDatos]);
  // CO5: el terreno y el hormigón de las zapatas de la obra, igual: en cada pedido
  const obraVivo = ed?.proyecto.obra;
  const claveZapatas = JSON.stringify({ ...(obraVivo?.terreno ? { terreno: obraVivo.terreno } : {}), ...(obraVivo?.materiales?.zapatas ? { hormigon: obraVivo.materiales.zapatas } : {}) });
  const obraZapatas = useMemo(() => JSON.parse(claveZapatas) as ObraZapatas, [claveZapatas]);
  const sinTension = obraZapatas.terreno?.tensionAdmisible === undefined;
  const r = usePedido(proyecto.cliente, activo && !proponiendose ? { tipo: "comprobaciones", de: tipo, ...(armado ? { armado } : {}), datos: datosObra, obraZapatas } : null);
  const d = r.datos && r.datos.tipo === tipo ? r.datos : null;
  const elegida = d?.partes.find((p) => p.clave === clave) ?? null;
  const f = usePedido(
    proyecto.cliente,
    activo && elegida && !proponiendose
      ? {
          tipo: "comprobacion",
          de: tipo,
          clave: elegida.clave,
          ...(armado ? { armado } : {}),
          datos: datosObra,
          obraZapatas,
        }
      : null,
  );
  const ficha = f.datos && elegida && f.datos.clave === elegida.clave ? f.datos : null;

  // §8.13: el pórtico de la viga elegida, para su despiece. No depende del armado: se pide una vez por viga
  const pp = usePedido(proyecto.cliente, activo && tipo === "vigas" && elegida && !esBarra(elegida) ? { tipo: "portico", viga: elegida.pieza, datos: datosObra } : null);
  const portico = tipo === "vigas" && elegida && pp.datos?.portico.vigas.some((v) => v.id === elegida.pieza) ? pp.datos : null;
  // §8.14: las envolventes de ELU de lo que se edita en el banco (el pórtico de la viga, el tramo del pilar), con él abierto
  const enBanco = pan.dock && pan.pestana === "armado";
  const pe = usePedido(
    proyecto.cliente,
    !activo || !elegida || !enBanco ? null : tipo === "vigas" ? (esBarra(elegida) ? null : { tipo: "esfuerzos-portico", viga: elegida.pieza }) : tipo === "pilares" && elegida.planta ? { tipo: "esfuerzos-pilar", pilar: elegida.pieza, planta: elegida.planta } : null,
  );
  const esfuerzos = (tipo === "vigas" || tipo === "pilares") && elegida ? (pe.datos ?? null) : null;
  const [escrito, setEscrito] = useState<{ clave: string; armado: Record<string, unknown> | undefined } | null>(null);
  const [activoFicha, setActivoFicha] = useState<string | null>(null);
  const vigasArmadas = entero?.vigas;
  const armadosPortico = useMemo(() => {
    const r: Record<string, Partial<ArmadoVanoViga> | null | undefined> = {};
    for (const v of portico?.portico.vanos ?? []) r[v.clave] = escrito && escrito.clave === v.clave && v.clave === clave ? (escrito.armado as Partial<ArmadoVanoViga> | undefined) : vigasArmadas?.[v.viga]?.[v.vano];
    return r;
  }, [portico, vigasArmadas, escrito, clave]);

  // Lo elegido en las vistas: la primera parte de esa pieza que no cumple (o la primera). Un refuerzo
  // o una zona de cercos de una losa («L1/R3»), su losa
  const elegidoVista = elegidos[elegidos.length - 1];
  const elemento = tipo === "losas" && elegidoVista ? elementoDeId(elegidoVista) : null;
  const ultimo = elemento?.losa ?? elegidoVista;
  // Sin pestaña, lo que se elige en una vista lleva a su tipo (con una, sólo se eligen los suyos)
  const modeloVivo = ed?.proyecto.modelo;
  useEffect(() => {
    if (modo) return;
    const t = tipoDeElegido(elegidoVista, modeloVivo);
    if (!t) return;
    setModo(t);
    setClave(null);
    setPropuesta(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- al cambiar lo elegido (y al llegar el modelo, si se entra antes)
  }, [elegidoVista, !!modeloVivo]);
  useEffect(() => {
    if (!modo || !d || !ultimo) return;
    // §8.21: elegida en el 3D por su clave (la unión de un pilar con la losa de una planta)
    const porClave = d.partes.find((p) => p.clave === ultimo);
    if (porClave) {
      if (elegida?.clave !== porClave.clave) {
        setClave(porClave.clave);
        if (pan.pestana !== "avisos") pan.abrirPestana("armado");
      }
      return;
    }
    if ((elegida?.objeto ?? elegida?.pieza) === ultimo) return;
    const suyas = d.partes.filter((p) => (p.objeto ?? p.pieza) === ultimo);
    if (suyas.length) {
      setClave((suyas.find((p) => !p.cumple) ?? suyas[0]!).clave);
      // Elegida en una vista: su armado, abajo
      if (pan.pestana !== "avisos") pan.abrirPestana("armado");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sólo al cambiar lo elegido o la tabla
  }, [ultimo, d, modo]);

  // §8.12: los refuerzos y los cercos de las losas, con el ratón en la planta
  const losasModelo = ed?.proyecto.modelo.losas;
  const hayReticular = !!losasModelo?.some((l) => l.reticular);
  const editable = tipo === "losas" && dibujo === "armado" && !!ed && activo && !enCurso;
  const er = editor.current;
  const escribirLosa = (losa: string, a: ArmadoForjado, etiqueta: string): boolean => {
    if (!ed) return false;
    const x = ed.editar({ op: "armado", armado: { ...entero, forjados: { ...entero?.forjados, [losa]: a } } }, etiqueta);
    setAvisoPlanta(x.ok ? null : x.errores.map((y) => textoApp(y.mensaje)).join(" "));
    return x.ok;
  };
  er.losas = useMemo(
    () =>
      (losasModelo ?? []).map((l) => {
        // §8.19: en un reticular, lo que va por nervios se engancha a los lindes entre ellos
        const ret = l.reticular ? reticulaLosa(l) : null;
        return { id: l.id, planta: l.planta, eje1: l.eje1, contorno: l.contorno, armado: entero?.forjados?.[l.id], ...(ret ? { nervios: { x: ret.x, y: ret.y } } : {}) };
      }),
    [losasModelo, entero?.forjados],
  );
  er.elegido = editable && elemento ? { losa: elemento.losa, elemento: { lista: elemento.lista, indice: elemento.indice } } : null;
  const nuevoElegido = editable ? (ANADIR.find((x) => x.id === anadir)?.nuevo ?? null) : null;
  er.nuevo = nuevoElegido ? { ...nuevoElegido, en: anadirEn } : null;
  er.alAvisar = setAvisoPlanta;
  er.alMover = (losa, e, zona) => {
    const a = entero?.forjados?.[losa];
    if (a) escribirLosa(losa, conZona(a, e, zona), `Zona de ${idElemento(losa, e)}`);
  };
  er.alAnadir = (losa, n, zona) => {
    const a = entero?.forjados?.[losa];
    const reticular = !!losasModelo?.find((l) => l.id === losa)?.reticular;
    if (!a) return;
    const en = reticular ? anadirEn : undefined;
    // CO3-l: unos cercos de los ábacos o de una maciza, con sus ramas por metro de ancho
    const porMetro = !reticular || en === "abacos";
    const nuevo: RefuerzoForjado | CercosForjado = n.lista === "cercos" ? { direccion: n.direccion, ...zona, cercos: porMetro ? { diametro: 6, separacion: 150, ramas: 5 } : { diametro: 6, separacion: 150 }, ...(reticular && en === "abacos" ? { en } : {}) } : { armadura: n.armadura, ...zona, barras: en === "nervios" ? { diametro: 12, n: 1 } : { diametro: 12, separacion: 200 }, ...(en ? { en } : {}) };
    const r = conElemento(a, nuevo);
    if (!escribirLosa(losa, r.armado, `Añadir ${idElemento(losa, r.elemento)}`)) return;
    setAnadir("");
    setElegidos([idElemento(losa, r.elemento)]);
  };
  const quitarElegido = () => {
    const a = elemento && entero?.forjados?.[elemento.losa];
    if (!elemento || !a || !a[elemento.lista]?.[elemento.indice]) return;
    if (escribirLosa(elemento.losa, sinElemento(a, elemento), `Quitar ${idElemento(elemento.losa, elemento)}`)) setElegidos([elemento.losa]);
  };
  const quitar = useRef(quitarElegido);
  quitar.current = quitarElegido;
  useEffect(() => {
    if (!editable) return;
    const tecla = (ev: KeyboardEvent) => {
      if (enFoco() || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (ev.key === "Escape") {
        // Primero lo que está a medias; después, la herramienta de añadir
        if (er.cancelar()) repintarVistas();
        else if (er.nuevo) setAnadir("");
        else return;
        setAvisoPlanta(null);
        ev.stopPropagation();
        ev.preventDefault();
      } else if ((ev.key === "Delete" || ev.key === "Backspace") && er.elegido && !er.ocupado) {
        quitar.current();
        ev.preventDefault();
      }
    };
    window.addEventListener("keydown", tecla, true);
    return () => window.removeEventListener("keydown", tecla, true);
  }, [editable, er]);
  // Al cambiar de herramienta o al dejar de poder editar, nada a medias
  useEffect(() => {
    er.cancelar();
    setAvisoPlanta(null);
    repintarVistas();
  }, [anadir, editable, er]);

  /** La pestaña de la barra; sin ella, también sin nada elegido (si no, lo elegido volvería a llevar a su tipo). */
  const ponerModo = (t: TipoComprobacion | null) => {
    setModo(t);
    setClave(null);
    setPropuesta(null);
    if (t) return;
    setElegidos([]);
    // El banco de armado se queda sin pieza: abajo, qué comprobar
    if (pan.dock && pan.pestana === "armado") pan.abrirPestana("tabla");
  };

  const elegir = (p: ParteComprobada) => {
    setClave(p.clave);
    setElegidos([p.objeto ?? p.pieza]);
    // La planta de las vistas, la de la parte (la cabeza del tramo, la losa)
    if (p.planta) setPlanta(p.planta);
  };

  /** Pide el armado de las tablas y lo escribe en el proyecto (un paso de deshacer). `solo`: lo propone el programa al entrar; si no cambia nada, no escribe. */
  const proponer = async (tipos: readonly TipoComprobacion[], o: { soloSinArmado?: boolean; ids?: string[] }, etiqueta: string, solo = false) => {
    if (!proyecto.cliente || !ed || ocupado) return;
    setOcupado(true);
    setPropuesta(null);
    // Lo de un tipo entero (o de la obra) va saliendo tipo a tipo: lo acabado se ve mientras sigue con lo demás
    const porTipos = !o.ids;
    const hechos: TipoComprobacion[] = [];
    let parcial: ArmadoProyecto | null = null;
    if (porTipos) setEnCurso({ tipos, hechos: [], armado: null });
    // El registro del proceso (pestaña «Proceso»). Si tarda, la pestaña se abre sola; al acabar, vuelve la de antes
    const reg = porTipos ? registroProceso : null;
    const nombres = (ts: readonly TipoComprobacion[]) => ts.map((t) => TIPOS.find((y) => y.id === t)!.nombre.toLowerCase()).join(", ");
    reg?.empezar("Proponiendo el armado", `${etiqueta}${solo ? " (lo propone el programa al entrar en Comprobación)" : ""} · ${nombres(tipos)}`);
    let pestanaAntes: string | null = null;
    const abrir = reg
      ? setTimeout(() => {
          const pv = panVivo.current;
          if (pv.dock && pv.pestana === "proceso") return;
          pestanaAntes = pv.dock ? (pv.pestana ?? "tabla") : null;
          pv.abrirPestana("proceso");
        }, ESPERA_PROCESO)
      : undefined;
    try {
      const x = await proyecto.cliente.pedir(
        {
          tipo: "armar",
          tipos,
          ...(entero ? { armado: entero } : {}),
          datos: datosObra,
          obraZapatas,
          ...o,
        },
        {
          alAvance: (a) => {
            reg?.avance(a);
            if (!a.parcial || !porTipos) return;
            parcial = a.parcial;
            hechos.push(a.tipo);
            setEnCurso({ tipos, hechos: [...hechos], armado: a.parcial });
          },
        },
      );
      if (!x.ok) {
        // Cancelada a medias: los tipos acabados se quedan (ya están comprobados); el que iba a medias, no
        const cancelada = x.diagnosticos.some((y) => y.codigo === "visor/cancelado");
        const acabados = hechos.map((t) => TIPOS.find((y) => y.id === t)!.nombre.toLowerCase());
        if (cancelada && parcial && acabados.length && JSON.stringify(parcial) !== JSON.stringify(entero ?? {})) {
          const ap = ed.editar({ op: "armado", armado: parcial }, etiqueta);
          reg?.acabar("aviso", ap.ok ? `Cancelada: se queda lo ya propuesto (${acabados.join(", ")}).` : "Cancelada, y lo ya propuesto no se pudo escribir en el proyecto.");
          return setPropuesta({ datos: null, error: ap.ok ? null : "La propuesta se canceló y lo ya propuesto no se pudo escribir en el proyecto.", ...(ap.ok ? { aviso: `Propuesta cancelada: se queda lo ya propuesto (${acabados.join(", ")}). Se deshace con Ctrl+Z.` } : {}) });
        }
        if (cancelada) reg?.acabar("aviso", "Cancelada: no se ha cambiado nada.");
        else reg?.acabar("error", x.diagnosticos.map((y) => textoApp(y.mensaje)).join(" "));
        return setPropuesta(cancelada ? { datos: null, error: null, aviso: "Propuesta cancelada: no se ha cambiado nada." } : { datos: null, error: x.diagnosticos.map((y) => textoApp(y.mensaje)).join(" ") });
      }
      const datos = x.valor as DatosArmar;
      if (reg) {
        for (const [t, r] of Object.entries(datos.resumen) as [TipoComprobacion, NonNullable<DatosArmar["resumen"][TipoComprobacion]>][])
          reg.anotar("dato", `${TIPOS.find((y) => y.id === t)!.nombre}: ${r.propuestas} de ${r.partes} con ${t === "punzonamiento" ? "armadura propuesta" : "propuesta"}${r.sinPropuesta ? `, ${r.sinPropuesta} sin ella` : ""}${r.conservadas ? `, ${r.conservadas} con ${t === "punzonamiento" ? "la suya" : "el suyo"}` : ""}.`);
        for (const y of datos.sinPropuesta.slice(0, MAX_SIN_PROPUESTA)) reg.anotar("aviso", `Sin propuesta · ${y.clave}: ${textoApp(y.motivo)}`);
        if (datos.sinPropuesta.length > MAX_SIN_PROPUESTA) reg.anotar("aviso", `… y ${datos.sinPropuesta.length - MAX_SIN_PROPUESTA} más sin propuesta.`);
      }
      if (solo && JSON.stringify(datos.armado ?? {}) === JSON.stringify(entero ?? {})) return void reg?.acabar("fin", "Lo propuesto es lo que ya había: no se ha cambiado nada.");
      const ap = ed.editar({ op: "armado", armado: datos.armado }, etiqueta);
      if (ap.ok) reg?.acabar("fin", "Armado propuesto y escrito en el proyecto; se deshace con Ctrl+Z.");
      else reg?.acabar("error", "El armado propuesto no se pudo escribir en el proyecto.");
      setPropuesta(
        ap.ok
          ? { datos, error: null, ...(solo ? { solo } : {}) }
          : {
              datos: null,
              // Lo primero que no vale (un armado propuesto que el proyecto rechaza lo repite pieza a pieza)
              error: `El armado propuesto no se pudo escribir en el proyecto. ${ap.errores
                .slice(0, 2)
                .map((y) => textoApp(y.mensaje))
                .join(" ")}${ap.errores.length > 2 ? ` (y ${ap.errores.length - 2} más)` : ""}`,
            },
      );
    } catch {
      // El proyecto cambió mientras se proponía: lo propuesto era de la versión anterior
      setPropuesta({
        datos: null,
        error: "El proyecto cambió mientras se proponía el armado: vuelva a pedirlo.",
      });
      reg?.acabar("error", "El proyecto cambió mientras se proponía el armado: hay que volver a pedirlo.");
    } finally {
      setOcupado(false);
      setEnCurso(null);
      clearTimeout(abrir);
      reg?.acabar("aviso", "Interrumpido.");
      // La pestaña que había antes de abrirse sola la del proceso, si se sigue en ella
      const pv = panVivo.current;
      if (pestanaAntes && pv.dock && pv.pestana === "proceso") pv.abrirPestana(pestanaAntes);
    }
  };

  /**
   * «Proponer» en el banco: el armado de las tablas para la pieza de la ficha, y en palabras lo que ha
   * pasado. Si lo propuesto es lo que ya tenía, no se escribe nada (ni un paso de deshacer) y se dice
   * por qué: en el punzonamiento, que la unión cumple sin armadura.
   */
  const proponerPieza = async (fc: FichaComprobacion) => {
    if (!proyecto.cliente || !ed || ocupado) return;
    setOcupado(true);
    setAvisoPieza(null);
    const decir = (texto: string) => setAvisoPieza({ clave: fc.clave, texto });
    try {
      const x = await proyecto.cliente.pedir({ tipo: "armar", tipos: [tipo], ...(entero ? { armado: entero } : {}), datos: datosObra, obraZapatas, ...(fc.armado.tipo === "vigasCimentacion" ? { viga: [fc.armado.de, fc.armado.a] as const } : { ids: [fc.pieza] }) });
      if (!x.ok) return decir(x.diagnosticos.map((y) => textoApp(y.mensaje)).join(" "));
      const datos = x.valor as DatosArmar;
      const sin = datos.sinPropuesta.find((y) => y.clave === fc.clave) ?? datos.sinPropuesta.find((y) => y.clave.startsWith(`${fc.pieza}/`) || y.clave === fc.pieza);
      const antes = JSON.stringify(entero ?? {});
      const despues = JSON.stringify(datos.armado ?? {});
      if (antes === despues) {
        if (sin) return decir(`Sin propuesta: ${textoApp(sin.motivo)}. Hay que cambiar la sección, el canto o el material.`);
        if (tipo === "punzonamiento") {
          const v = fc.datos.find((y) => y.nombre.startsWith("vEd / vRd,c"))?.valor;
          return decir(`No hace falta armadura de punzonamiento: ${fc.pieza} cumple sin ella${typeof v === "number" ? ` (vEd/vRd,c = ${fmt(v, 2)} ≤ 1)` : ""}. No se ha cambiado nada.`);
        }
        if (!fc.cumple) return decir(`Lo propuesto es lo que ya tiene, y no cumple${fc.manda ? ` «${textoApp(fc.manda.descripcion)}»` : ""}: las tablas no tienen nada que lo arregle. No se ha cambiado nada; hay que cambiar la sección, el canto o el material.`);
        return decir("Lo propuesto es lo que ya tiene: el primer armado de las tablas con el que todo cumple. No se ha cambiado nada.");
      }
      const ap = ed.editar({ op: "armado", armado: datos.armado }, `Armado propuesto: ${fc.pieza}`);
      if (!ap.ok) return decir(`El armado propuesto no se pudo escribir en el proyecto. ${ap.errores.slice(0, 2).map((y) => textoApp(y.mensaje)).join(" ")}`);
      decir(sin ? `Propuesto lo que se ha podido; sin propuesta: ${textoApp(sin.motivo)}. Se deshace con Ctrl+Z.` : `Armado propuesto en ${fc.pieza}: el primero de las tablas con el que todo cumple. Se deshace con Ctrl+Z.`);
    } catch {
      decir("El proyecto cambió mientras se proponía el armado: vuelva a pedirlo.");
    } finally {
      setOcupado(false);
    }
  };

  // §8.14: el armado viene propuesto. Con la tabla del tipo a la vista y partes sin armado, lo que
  // falta en toda la obra, una vez por cálculo (deshecho, no vuelve solo: están los botones)
  const huella = proyecto.estado?.huella ?? "";
  const faltan = d?.resumen.sinArmado ?? 0;
  const cuentas = cuentasEstado(d?.partes ?? []);
  const propon = useRef(proponer);
  propon.current = proponer;
  useEffect(() => {
    if (!automatico || !activo || !ed || !proyecto.cliente || !d || ocupado) return;
    const marca = (t: TipoComprobacion) => `${huella}/${t}`;
    if (yaPropuesto(proyecto.fuente, marca(tipo))) return;
    marcarPropuesto(proyecto.fuente, marca(tipo));
    if (!faltan) return;
    marcarPropuesto(proyecto.fuente, ...TODOS_LOS_TIPOS.map(marca));
    void propon.current(tiposObra, { soloSinArmado: true }, PROPUESTA_SOLA, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- al llegar la tabla de un tipo
  }, [automatico, activo, d, tipo, huella, faltan, ocupado]);

  /** Los tipos de «toda la obra»: sin la tensión admisible del terreno, sin las zapatas (no se pueden proponer). */
  const tiposObra = sinTension ? TODOS_LOS_TIPOS.filter((t) => t !== "zapatas") : TODOS_LOS_TIPOS;
  const [uno, varios] = PARTE[tipo];
  const cimentacion = tipo === "zapatas";
  // La cimentación se mira en su planta: el plano se quedaba en N1 con las piezas en Cim
  const plantasPartes = cimentacion ? [...new Set((d?.partes ?? []).flatMap((p) => (p.planta ? [p.planta] : [])))] : [];
  // Al pasar a las zapatas, la planta de la cimentación (B-14)
  useEffect(() => {
    if (cimentacion && plantasPartes.length && planta && !plantasPartes.includes(planta)) setPlanta(plantasPartes[plantasPartes.length - 1]!);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- al entrar en el tipo, cuando llegan sus partes; después manda quien mira
  }, [cimentacion, plantasPartes.join("|")]);
  const irACimentacion = plantasPartes.length && planta && !plantasPartes.includes(planta) ? plantasPartes[plantasPartes.length - 1]! : null;
  const nombreTipo = TIPOS.find((t) => t.id === tipo)!.nombre.toLowerCase();
  const tareaArmar = tareas.find((t) => t.pedido.tipo === "armar");
  const tareaTabla = [...tareas].reverse().find((t) => t.pedido.tipo !== "armar");
  const proponerFalta = () => void proponer([tipo], { soloSinArmado: true }, tipo === "punzonamiento" ? "Armado propuesto: punzonamiento sin armadura escrita" : `Armado propuesto: ${varios} sin armado`);
  const proponerTodo = () => void proponer([tipo], {}, `Armado propuesto: ${nombreTipo}`);
  /** CO6-b: «Todo» pregunta antes de sustituir el armado que ya tengan (escrito a mano o propuesto antes). */
  const pedirTodo = () => {
    const ya = d?.partes.filter((p) => p.origen === "proyecto").length ?? 0;
    if (ya) setSustituir(ya);
    else proponerTodo();
  };
  const partes = useMemo(() => {
    if (!d) return [];
    if (!peores) return d.partes;
    const peso = (p: ParteComprobada) => (p.cumple ? 0 : 1e9) + (p.aprovechamiento ?? 1e6);
    return [...d.partes].sort((a, b) => peso(b) - peso(a));
  }, [d, peores]);

  const herramientas = (
    <>
      <div role="group" aria-label="Qué se comprueba" className="flex items-stretch">
        {TIPOS.map((t) => (
          <Herramienta
            key={t.id}
            icono={t.icono}
            nombre={t.nombre}
            title={modo === t.id ? `${t.title}. Otro clic la suelta y se elige cualquier pieza` : t.title}
            activa={modo === t.id}
            onClick={() => ponerModo(modo === t.id ? null : t.id)}
          />
        ))}
      </div>
      <Separador />
      {modo && <Segmentado etiqueta="Dibujo" opciones={DIBUJOS} valor={dibujo} onCambio={setDibujo} />}
      {tipo === "losas" && dibujo === "armado" && <Segmentado etiqueta="Se ve" opciones={CARAS} valor={cara} onCambio={setCara} />}
      {tipo === "losas" && dibujo === "armado" && <Segmentado etiqueta="Base" opciones={BASE} valor={base ? "si" : "no"} onCambio={(v) => setBase(v === "si")} />}
      {tipo === "losas" && dibujo === "armado" && hayReticular && <Segmentado etiqueta="Retícula" opciones={RETICULA} valor={reticula ? "si" : "no"} onCambio={(v) => setReticula(v === "si")} />}
      {editable && (
        <div role="group" aria-label="Añadir a una losa" className="flex items-center gap-1.5">
          <select className="sel" style={{ height: 28 }} value={anadir} onChange={(x) => setAnadir(x.target.value)} aria-label="Añadir a una losa" title="Un refuerzo o una zona de cercos nuevos: elija cuál y dé en la planta dos esquinas opuestas de su zona">
            <option value="">Añadir…</option>
            {ANADIR.map((x) => (
              <option key={x.id} value={x.id}>
                {x.nombre}
              </option>
            ))}
          </select>
          {hayReticular && anadir !== "" && (
            <select className="sel" style={{ height: 28 }} value={anadirEn} onChange={(x) => setAnadirEn(x.target.value as "nervios" | "abacos")} aria-label={`En un reticular, ${er.nuevo?.lista === "cercos" ? "los cercos son" : "el refuerzo es"} de`} title={er.nuevo?.lista === "cercos" ? "En un reticular: los cercos son de los nervios (cercos de cada nervio) o de los ábacos (repartidos, con sus ramas por metro)" : "En un reticular: el refuerzo es de los nervios (barras por nervio) o de los ábacos (una parrilla)"}>
              <option value="nervios">en los nervios</option>
              <option value="abacos">en los ábacos</option>
            </select>
          )}
        </div>
      )}
      <Separador />
      <BarraVistas />
    </>
  );

  // §8.16: el armado viene propuesto solo, así que volver a pedirlo no va en la barra: va encima de la tabla
  const barraProponer = (
    <div role="group" aria-label="Proponer armado" className="barra-proponer" data-barra-proponer>
      <span className="text-[12px] text-text-secondary">Volver a proponer el armado:</span>
      <button type="button" className="btn" style={{ height: 24 }} disabled={!ed || ocupado || !activo} onClick={proponerFalta} title={tipo === "punzonamiento" ? "La armadura de punzonamiento que haga falta en las uniones que no tienen una escrita" : `El armado de las tablas en los ${varios} que no tienen`}>
        Lo que falta
      </button>
      <button type="button" className="btn" style={{ height: 24 }} disabled={!ed || ocupado || !activo} onClick={pedirTodo} title={`El armado de las tablas en todos los ${varios}: sustituye al que tengan (lo pregunta antes)`}>
        Todo
      </button>
      <button
        type="button"
        className="btn"
        style={{ height: 24 }}
        disabled={!ed || ocupado || !activo}
        onClick={() => void proponer(tiposObra, { soloSinArmado: true }, "Armado propuesto: lo que falta en la obra")}
        title="Lo que falta: propone el armado de lo que no lo tiene; lo ya armado se queda"
      >
        Toda la obra
      </button>
      <span className="text-[12px] text-text-secondary" style={{ visibility: ocupado && !tareaArmar ? "visible" : "hidden" }}>
        Proponiendo…
      </span>
    </div>
  );

  // Lo que el worker lleva entre manos: la propuesta (si la hay) y lo último que se le ha pedido comprobar
  const avances = proyecto.cliente && (tareaArmar || tareaTabla) && (
    <>
      {tareaArmar && <AvanceTarea grande tarea={tareaArmar} cliente={proyecto.cliente} />}
      {tareaTabla && <AvanceTarea grande tarea={tareaTabla} cliente={proyecto.cliente} />}
    </>
  );

  const resumenPropuesta = propuesta && (
    <div className="nota" data-propuesta>
      {propuesta.error ? (
        <span className="text-state-fail">{propuesta.error}</span>
      ) : propuesta.aviso ? (
        <span>{propuesta.aviso}</span>
      ) : (
        <>
          {propuesta.solo && <strong className="mr-2 font-medium text-text-primary">Armado propuesto por el programa en lo que no lo tenía.</strong>}
          {(Object.entries(propuesta.datos!.resumen) as [TipoComprobacion, NonNullable<DatosArmar["resumen"][TipoComprobacion]>][]).map(([t, x]) => {
            const conservadas = x.conservadas ?? 0;
            const noNecesitan = x.partes - x.propuestas - x.sinPropuesta - conservadas;
            return (
              <span key={t} className="mr-3">
                {TIPOS.find((y) => y.id === t)!.nombre}: {t === "punzonamiento" ? `${x.propuestas} de ${x.partes} con armadura propuesta${noNecesitan ? `, ${noNecesitan} no la necesitan` : ""}` : `${x.propuestas} de ${x.partes} con propuesta`}
                {x.sinPropuesta ? `, ${x.sinPropuesta} sin ella` : ""}
                {conservadas ? `, ${conservadas} con ${t === "punzonamiento" ? "la suya" : "el suyo"}` : ""}.
              </span>
            );
          })}
          {propuesta.datos!.sinPropuesta.length > 0 && (
            <span className="text-state-warn">
              Sin propuesta (hay que cambiar la sección o el material):{" "}
              {propuesta
                .datos!.sinPropuesta.slice(0, 8)
                .map((x) => `${x.clave} (${textoApp(x.motivo)})`)
                .join("; ")}
              {propuesta.datos!.sinPropuesta.length > 8 ? `; y ${propuesta.datos!.sinPropuesta.length - 8} más` : ""}.
            </span>
          )}{" "}
          {propuesta.solo && ed?.deshacerEtiqueta === PROPUESTA_SOLA ? (
            <>
              Está ya en el proyecto; el que había no se ha tocado.{" "}
              <button
                type="button"
                className="enlace"
                data-quitar-propuesto
                onClick={() => {
                  ed.deshacer();
                  setPropuesta({ datos: null, error: null, aviso: "Quitado el armado propuesto. No vuelve solo: se pide con «Lo que falta» o «Toda la obra»." });
                }}
              >
                Quitar lo propuesto
              </button>
            </>
          ) : (
            "Se deshace con Ctrl+Z."
          )}
        </>
      )}
    </div>
  );

  // Sin pestaña: qué comprobar, y lo que hace el programa al entrar (proponer lo que falta)
  const tablaLibre = (
    <Seccion titulo="Comprobación">
      {avances}
      {resumenPropuesta}
      <div data-comprobacion-libre>
        <Vacio titulo="Elija qué comprobar">Un pilar, una viga o una losa en la planta o en el 3D: se abre su comprobación. O una pestaña de la barra, con todas las de su tipo.</Vacio>
        <div role="group" aria-label="Comprobar por tipo" className="flex flex-wrap justify-center gap-1.5 pb-3">
          {TIPOS.map((t) => (
            <button key={t.id} type="button" className="btn" onClick={() => ponerModo(t.id)} title={t.title}>
              {t.nombre}
            </button>
          ))}
        </div>
      </div>
    </Seccion>
  );

  const tabla = !activo ? (
    <div className="p-3">
      <AvisoDesactualizado que="estas comprobaciones" />
    </div>
  ) : !modo ? (
    tablaLibre
  ) : r.diagnosticos ? (
    <p className="msj fail">{r.diagnosticos.map((x) => textoApp(x.mensaje)).join(" ")}</p>
  ) : !d ? (
    <>
      {avances}
      <p className="nota">{proponiendose ? `El armado de ${tipo === "punzonamiento" ? "punzonamiento" : `${tipo === "pilares" ? "los" : "las"} ${nombreTipo}`} se está proponiendo: su tabla sale en cuanto acabe. Lo ya propuesto se puede ir viendo en las otras pestañas.` : avances ? "Comprobando: en un edificio grande, la primera vez tarda." : "Comprobando…"}</p>
    </>
  ) : (
    <Seccion
      titulo={TIPOS.find((t) => t.id === tipo)!.nombre}
      valor={
        <span data-resumen-comprobacion>
          {cimentacion ? (
            // La pestaña lleva también las vigas de cimentación, y sin la tensión del terreno no hay nada comprobado: «0 de 4 zapatas cumplen» decía que fallaban
            `${cuentaCimentacion(d.partes)}${d.resumen.partes > d.resumen.sinArmado ? ` · ${d.resumen.cumplen} ${d.resumen.cumplen === 1 ? "cumple" : "cumplen"}` : ""}`
          ) : (
            <>
              {d.resumen.cumplen} de {plural(d.resumen.partes, uno, varios)} cumplen
            </>
          )}
          {textoCuentas(cuentas) ? ` · ${textoCuentas(cuentas)}` : ""}
          {d.resumen.sinArmado ? (cimentacion && sinTension ? ` · ${plural(d.resumen.sinArmado, "pendiente")} de los datos del terreno` : ` · ${d.resumen.sinArmado} sin armado`) : ""}
          {d.resumen.noAplica ? ` · ${d.resumen.noAplica} no se comprueban` : ""}
          {r.cargando ? " · comprobando…" : ""}
        </span>
      }
    >
      {barraProponer}
      {irACimentacion && (
        <p className="nota" data-ir-cimentacion>
          La planta a la vista no es la de la cimentación.{" "}
          <button type="button" className="enlace" onClick={() => setPlanta(irACimentacion)}>
            Ir a {irACimentacion}
          </button>
        </p>
      )}
      {tipo === "zapatas" && sinTension && (
        <div className="msj warn" data-sin-tension>
          Falta la tensión admisible del terreno (del estudio geotécnico): sin ella, las zapatas no se comprueban frente al terreno ni se proponen.{" "}
          <button type="button" className="btn" style={{ height: 24 }} onClick={() => abrirGestor({ coleccion: "obra" })} title="Datos de la obra: el terreno">
            Datos de la obra
          </button>
        </div>
      )}
      {avances}
      {proponiendose && <p className="nota">El armado de esta pestaña se está proponiendo: la tabla es la de antes, y se pone al día en cuanto acabe.</p>}
      {resumenPropuesta}
      {d.partes.length === 0 ? (
        <p className="nota">{tipo === "punzonamiento" ? "Ninguna losa pasa carga a un pilar por su huella (los pilares van dentro del ancho de sus vigas, o no hay losas)." : `No hay ${varios} que comprobar.`}</p>
      ) : (
        <>
          <TablaEnColumnas>
            <table className="tb" data-tabla-comprobacion>
              <thead>
                <tr>
                  <th>{tipo === "vigas" ? "Viga" : tipo === "losas" ? "Losa" : tipo === "muros" ? "Muro" : tipo === "zapatas" ? "Pieza" : "Pilar"}</th>
                  <th className="txt">{tipo === "losas" || tipo === "zapatas" ? "Tipo" : tipo === "punzonamiento" ? "Planta · losa" : tipo === "vigas" ? "Vano" : tipo === "muros" ? "Plantas" : "Tramo"}</th>
                  {tipo !== "punzonamiento" && <th className="izq">{tipo === "losas" || tipo === "zapatas" ? "Planta" : "Sección"}</th>}
                  <th className="txt">Armado</th>
                  <th>Aprov.</th>
                  <th className="txt">Manda</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {partes.map((p) => {
                  const e = estadoDe(p);
                  return (
                    <tr
                      key={p.clave}
                      className="clic"
                      data-on={p.clave === clave}
                      {...filaElegible(() => elegir(p), p.clave === clave)}
                      onDoubleClick={() => {
                        elegir(p);
                        pan.abrirPestana("armado");
                      }}
                      title="Doble clic: su armado"
                    >
                      <td>{p.pieza}</td>
                      <td className="txt">{p.parte}</td>
                      {tipo !== "punzonamiento" && <td className="izq">{(tipo === "losas" || tipo === "zapatas" ? p.planta : p.seccion) ?? "—"}</td>}
                      {/* «no se comprueba» ya lo dice su estado */}
                      <td className="txt">{p.origen === "no-aplica" ? "—" : (p.texto ?? "—")}</td>
                      <td className={e.tono === "fail" ? "f" : undefined}>{aprov(p.aprovechamiento)}</td>
                      <td className="txt manda" title={!p.manda && p.origen === "no-aplica" && p.pendientes[0] ? textoApp(p.pendientes[0]) : undefined}>
                        {p.manda ? textoApp(p.manda.descripcion) : p.pendientes[0] ? (p.origen === "no-aplica" ? motivoCorto(textoApp(p.pendientes[0])) : textoApp(p.pendientes[0])) : "—"}
                        {p.manda && <small>{lugarDe(p.manda)}</small>}
                      </td>
                      <td>
                        <span className={`pill ${e.tono}`}>{e.texto}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TablaEnColumnas>
          <p className="nota">
            <label className="mr-3 inline-flex items-center gap-1.5">
              <input type="checkbox" checked={peores} onChange={(x) => setPeores(x.target.checked)} /> Los peores, primero
            </label>
            Doble clic en una fila abre su armado. Aprov.: el de la comprobación que manda (la que no cumple, si la hay; si no, la de agotamiento más alta).{" "}
            {tipo === "zapatas"
              ? `Con acero B${d.datos.fyk}, recubrimiento de ${d.datos.recubrimientoZapatas} mm y ${sinTension ? "sin la tensión admisible del terreno" : `el terreno a ${fmt(obraZapatas.terreno!.tensionAdmisible!, 0)} kPa`}: los datos de la obra. ${proyecto.estado?.cimentacionEnCalculo ? `Las zapatas y sus vigas van en el cálculo, sobre el terreno con un balasto de ${fmt(proyecto.estado.cimentacionEnCalculo.balasto, 0)} kN/m³: la presión es la del cálculo, y cambiar sus medidas pide recalcular (el armado, no).` : "La zapata no entra en el cálculo (la base del pilar o del muro va empotrada): cambiarla no recalcula."}`
              : `Con acero B${d.datos.fyk}, recubrimiento de ${d.datos.recubrimiento} mm hasta el cerco, φef = ${fmt(d.datos.phiEf, 1)}, exposición ${d.datos.exposicion} y flecha activa L/${d.datos.flechaActiva}: los datos de la obra. El armado no entra en el cálculo: cambiarlo no recalcula.`}
          </p>
        </>
      )}
    </Seccion>
  );

  const estadosPortico = useMemo(() => {
    const r: Record<string, EstadoVano> = {};
    if (tipo === "vigas") for (const x of d?.partes ?? []) r[x.clave] = { ...estadoDe(x), aprovechamiento: x.aprovechamiento };
    return r;
  }, [d, tipo]);
  const panelPortico = tipo !== "vigas" || !elegida || esBarra(elegida) ? null : pp.diagnosticos ? (
    <p className="msj fail">{pp.diagnosticos.map((x) => textoApp(x.mensaje)).join(" ")}</p>
  ) : !portico ? (
    <p className="nota">Preparando el pórtico…</p>
  ) : (
    <DespiecePortico
      esfuerzos={esfuerzos}
      datos={portico}
      armados={armadosPortico}
      estados={estadosPortico}
      elegida={clave}
      activo={activoFicha}
      onVano={(c) => {
        const x = d?.partes.find((y) => y.clave === c);
        if (x) elegir(x);
      }}
    />
  );

  // CO5-j: el despiece de una viga de cimentación (un vano entre sus dos zapatas), con lo que se está escribiendo
  const gCim = ficha && ficha.geometria.tipo === "vigasCimentacion" ? ficha.geometria : null;
  const armadoCim = !ficha || !gCim ? undefined : escrito && escrito.clave === ficha.clave ? (escrito.armado?.armado as Partial<ArmadoVanoViga> | undefined) : ficha.armado.tipo === "vigasCimentacion" ? ficha.armado.armado?.armado : undefined;
  const panelCim =
    ficha && gCim ? (
      <DespiecePortico
        datos={gCim.portico}
        armados={{ [ficha.clave]: armadoCim }}
        estados={{ [ficha.clave]: { ...estadoDe(ficha), aprovechamiento: ficha.aprovechamiento } }}
        elegida={ficha.clave}
        activo={activoFicha?.startsWith("armado.") ? activoFicha.slice(7) : activoFicha}
      />
    ) : null;

  const avisos = !modo ? <Vacio titulo="Elija una pieza">Los avisos son los de lo que se comprueba: elija una pieza o el tipo, en la barra.</Vacio> : d && d.diagnosticos.length > 0 ? <ListaDiagnosticos ds={d.diagnosticos} onObjeto={(id) => setElegidos([id])} /> : <Vacio titulo="Sin avisos" />;

  const banco = !activo ? (
    <div className="p-3">
      <AvisoDesactualizado que="este armado" />
    </div>
  ) : !modo ? (
    <Vacio titulo="Nada elegido">Elija un pilar, una viga o una losa en la planta o en el 3D: aquí se dibuja a escala y se cambia su armado.</Vacio>
  ) : !elegida ? (
    <Vacio titulo={`Elija ${uno === "losa" || uno === "zapata" ? `una ${uno}` : `un ${uno === "unión" ? "pilar" : uno}`} en la planta o en la tabla`}>
      Aquí se dibuja a escala{tipo === "vigas" ? ", con el despiece de su pórtico (la alineación entera de la que forma parte)," : ""} y se cambia su armado.
    </Vacio>
  ) : !ficha ? (
    <p className="nota">{f.diagnosticos ? f.diagnosticos.map((x) => textoApp(x.mensaje)).join(" ") : "Comprobando…"}</p>
  ) : (
    <BancoArmado
      key={`${tipo}/${ficha.clave}`}
      tipo={tipo}
      ficha={ficha}
      ocupado={ocupado}
      elegido={elemento && elemento.losa === ficha.pieza ? elemento : null}
      onElemento={(x) => setElegidos([idElemento(ficha.pieza, x)])}
      alQuitar={() => setElegidos([ficha.pieza])}
      {...(esfuerzos ? { esfuerzos } : {})}
      {...(tipo === "vigas" || gCim ? { alDibujar: (c: string, a: Record<string, unknown> | undefined) => setEscrito({ clave: c, armado: a }), alActivar: setActivoFicha, portico: gCim ? panelCim : panelPortico } : {})}
      aviso={avisoPieza?.clave === ficha.clave ? avisoPieza.texto : null}
      proponer={() => void proponerPieza(ficha)}
    />
  );

  const justas = [...(d?.partes ?? [])].filter((p) => p.aprovechamiento !== null && Number.isFinite(p.aprovechamiento)).sort((a, b) => b.aprovechamiento! - a.aprovechamiento!).slice(0, 6);
  const propiedades = !modo ? (
    <>
      <Cabecera icono={IcComprobacion} tipo="Comprobación" titulo="Elija una pieza" detalle="En la planta, en el alzado o en el 3D" />
      <p className="nota">Un clic en un pilar, una viga o una losa abre su comprobación. Con un tipo elegido en la barra sólo se eligen sus piezas; otro clic en él lo suelta.</p>
    </>
  ) : elegida && ficha ? (
      <Ficha key={`${tipo}/${ficha.clave}`} tipo={tipo} ficha={ficha} cargando={f.cargando} editar={() => pan.abrirPestana("armado")} />
    ) : (
      <>
        <Cabecera icono={TIPOS.find((t) => t.id === tipo)!.icono} tipo="Comprobación" titulo={TIPOS.find((t) => t.id === tipo)!.nombre} detalle={TIPOS.find((t) => t.id === tipo)!.title} />
        {d && (
          <Seccion titulo="Estado" valor={cimentacion ? cuentaCimentacion(d.partes) : plural(d.resumen.partes, uno, varios)}>
            <BarraEstados
              partes={[
                { nombre: "Cumplen", n: cuentas.cumplen, tono: "ok" },
                { nombre: "No cumplen", n: cuentas.noCumplen, tono: "fail" },
                { nombre: "Sin comprobar", n: cuentas.sinComprobar, tono: "warn" },
                { nombre: cimentacion && sinTension ? "Faltan datos del terreno" : "Sin armado", n: cuentas.sinArmado, tono: "neu" },
                { nombre: "No se comprueban", n: cuentas.noAplica, tono: "neu" },
              ]}
            />
          </Seccion>
        )}
        {justas.length > 0 && (
          <Seccion titulo="Las más justas" valor="la marca, el límite">
            <Barras
              etiqueta="Aprovechamiento de las más justas"
              limite={1}
              filas={justas.map((p) => ({
                clave: p.clave,
                // Con varias partes de la misma pieza, cuál es (el vano, el tramo, la losa)
                nombre: tipo === "losas" || tipo === "muros" || tipo === "zapatas" ? p.pieza : <>{p.pieza} <i>{corta(p.parte)}</i></>,
                alPulsar: () => elegir(p),
                pista: `${p.parte}${p.manda ? `: ${textoApp(p.manda.descripcion)}` : ""}`,
                v: p.aprovechamiento!,
                texto: aprov(p.aprovechamiento),
                tono: estadoDe(p).tono === "fail" ? "fail" : p.aprovechamiento! > 0.9 ? "warn" : "ok",
              }))}
            />
          </Seccion>
        )}
        <p className="nota">{elegida ? "Comprobando…" : `Elija ${uno === "losa" || uno === "zapata" ? `una ${uno}` : `un ${uno === "unión" ? "pilar" : uno}`} en la vista o en la tabla.`}</p>
        <ComoSeLee etiqueta="De dónde sale el armado">
          <p>Viene propuesto: el primero de las tablas con el que todo cumple. Se cambia abajo, en «Armado», y «Proponer armado» lo vuelve a pedir.</p>
        </ComoSeLee>
      </>
    );

  const dialogoSustituir = sustituir !== null && (
    <Dialogo
      titulo="Sustituir el armado"
      onCerrar={() => setSustituir(null)}
      pie={
        <>
          <button type="button" className="btn" onClick={() => setSustituir(null)}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setSustituir(null);
              proponerFalta();
            }}
          >
            Sólo lo que falta
          </button>
          <button
            type="button"
            className="btn btn-peligro"
            autoFocus
            onClick={() => {
              setSustituir(null);
              proponerTodo();
            }}
          >
            Sustituir
          </button>
        </>
      }
    >
      <p data-sustituir>
        {sustituir} de {plural(d?.partes.length ?? 0, uno, varios)} ya {sustituir === 1 ? "tiene" : "tienen"} {tipo === "punzonamiento" ? "armadura de punzonamiento" : "armado"} en el proyecto, escrito a mano o propuesto antes. «Todo» {sustituir === 1 ? "lo" : "los"} sustituye por el de las tablas
        {tipo === "punzonamiento" ? " y quita la armadura que ya no haga falta" : ""}. Se deshace con Ctrl+Z.
      </p>
    </Dialogo>
  );

  return (
    <>
      {dialogoSustituir}
      <Disposicion
        paneles={pan}
        etiquetaHerramientas="Herramientas de Comprobación"
        herramientas={herramientas}
        vista={
          <ZonaVistas
            fuentes={!modo ? {
              // Sin pestaña, el modelo: se elige cualquier pieza que se comprueba (VC1: en los tres tipos de vista)
              elegibles: ELEGIBLES_TODO,
              tresD: () => <Fuente3DModelo elegibles={ELEGIBLES_TODO} />,
              planta: (v) => (!v.planta ? null : <FuenteEscena fuente={{ tipo: "planta", planta: v.planta, vista: { vista: "modelo" } }} dibujo={null} elegibles={ELEGIBLES_TODO} />),
              cabeceraPlanta: () => (
                <Chip acento>
                  <span data-chip-libre>Comprobación · elija un pilar, una viga o una losa</span>
                </Chip>
              ),
            } : {
              // VC1: lo de su pestaña se elige en los tres tipos de vista, también en el alzado (que dibuja el modelo)
              dibuja: "La comprobación",
              elegibles,
              // CO6-d: la planta, con cada parte del color de su aprovechamiento (la escena del worker)
              ...(tipo === "losas" && dibujo === "armado" && !proponiendose ? { tresD: () => <Armado3DLosas armado={armado} cara={cara} datos={datosObra} base={base} reticula={reticula} /> } : {}),
              ...(tipo === "punzonamiento" && !proponiendose ? { tresD: () => <Punzonamiento3D armado={armado} datos={datosObra} /> } : {}),
              // VC3: pilares, vigas, losas (sin el armado dibujado) y zapatas, el sólido del color de su aprovechamiento
              ...(tipo !== "punzonamiento" && !(tipo === "losas" && dibujo === "armado") && !proponiendose ? { tresD: () => <Comprobacion3D tipo={tipo} armado={armado} datos={datosObra} obraZapatas={obraZapatas} barras={dibujo === "armado"} /> } : {}),
              // VC3: en el alzado, lo que el plano ve de cada parte, del color de su aprovechamiento (mientras se propone, el modelo)
              alzado: (v: EstadoVista) => <FuenteEscena fuente={v.eje ? { tipo: "alzado", plano: planoAlzado(v.eje, v), ...(!proponiendose ? { comprobacion: { de: tipo, ...(armado ? { armado } : {}), datos: datosObra, obraZapatas, ...(tipo === "muros" && dibujo === "armado" ? { dibujo } : {}) } } : {}) } : null} elegibles={elegibles} />,
              // Mientras se propone, el modelo, para no enseñar lo de antes
              ...(proponiendose ? { tresD: () => <Fuente3DModelo elegibles={elegibles} /> } : {}),
              // (mientras se propone el armado de lo que se mira, la planta del modelo: la de su armado sale al acabar)
              planta: (v) => (!v.planta ? null : proponiendose ? <FuenteEscena fuente={{ tipo: "planta", planta: v.planta, vista: { vista: "modelo" } }} dibujo={null} elegibles={elegibles} /> : <FuenteEscena fuente={{ tipo: "planta", planta: v.planta, vista: { vista: "comprobacion", de: tipo, ...(armado ? { armado } : {}), datos: datosObra, ...(tipo === "zapatas" ? { obraZapatas } : {}), ...(dibujo === "armado" ? { dibujo, ...(tipo === "losas" && cara !== "todas" ? { cara } : {}), ...(tipo === "losas" && !reticula ? { reticula: false } : {}), ...(tipo === "losas" && base ? { base: true } : {}) } : {}) } }} dibujo={editable ? er.adaptador(v.planta) : null} elegibles={elegibles} />),
              cabeceraPlanta: () => (
                <>
                  <Chip acento>
                    {dibujo === "armado" ? "Armado" : "Aprovechamiento"} · {TIPOS.find((t) => t.id === tipo)!.nombre.toLowerCase()}
                  </Chip>
                  {proponiendose && (
                    <Chip>
                      <span data-proponiendose>proponiendo su armado…</span>
                    </Chip>
                  )}
                  {editable && (avisoPlanta || anadir !== "") && (
                    <Chip>
                      <span data-aviso-planta className={avisoPlanta ? "text-state-fail" : undefined}>
                        {avisoPlanta ?? `${ANADIR.find((x) => x.id === anadir)!.nombre}: dos clics, las esquinas opuestas de su zona · Esc`}
                      </span>
                    </Chip>
                  )}
                </>
              ),
            }}
          />
        }
        nav={{
          titulo: "Navegador",
          contenido: (
            <>
              <Situacion />
              <NavComprobacion
                tipo={modo}
                tipos={TIPOS}
                partes={modo ? partes : []}
                nombres={PARTE[tipo]}
                clave={clave}
                cargando={r.cargando || proponiendose}
                estado={estadoDe}
                elegir={elegir}
                abrirArmado={() => pan.abrirPestana("armado")}
                ponerTipo={ponerModo}
              />
            </>
          ),
        }}
        props={{ titulo: "Propiedades", contenido: propiedades }}
        dock={[
          {
            id: "tabla",
            titulo: "Comprobaciones",
            insignia: modo && d ? (cuentas.noCumplen ? `${cuentas.noCumplen} ✕` : cuentas.sinComprobar ? `${cuentas.sinComprobar} ?` : cuentas.sinArmado ? "…" : "✓") : undefined,
            contenido: tabla,
          },
          { id: "armado", titulo: tipo === "vigas" ? "Armado · pórtico" : "Armado", contenido: banco },
          { id: "proceso", titulo: "Proceso", insignia: proceso.enMarcha ? "…" : undefined, contenido: <Proceso cliente={proyecto.cliente} /> },
          {
            id: "avisos",
            titulo: "Avisos",
            insignia: (modo && d?.diagnosticos.length) || undefined,
            contenido: avisos,
          },
        ]}
      />
    </>
  );
}
