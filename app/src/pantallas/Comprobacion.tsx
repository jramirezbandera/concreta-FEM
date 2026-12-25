/**
 * El espacio Comprobación (CO6, `docs/fem3d/comprobaciones.md` §4.6, §8.10 y §8.14): los pilares, las
 * vigas, las losas y su punzonamiento, comprobados con el armado en barras del proyecto.
 *
 * - **El armado viene propuesto** (§8.14): al entrar con un cálculo, lo que no tiene armado recibe el
 *   de las tablas (el primero que cumple), en toda la obra, una vez por cálculo; es un paso de deshacer.
 *   «Proponer» lo vuelve a pedir: en la barra, en todo el tipo, en lo que falta o en toda la obra; en el
 *   banco, en su pieza.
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
import { ChevronDown, ChevronLeft, ChevronRight, Lock, Wand2 } from "lucide-react";
import { Fragment, startTransition, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ArmadoProyecto } from "../../../src/agente/armaduraBase.ts";
import { avisoTension, type ObraProyecto } from "../../../src/agente/obra.ts";
import type { TramoEnvolvente } from "../../../src/agente/consultas.ts";
import { reticulaLosa } from "../../../src/compilador/abacos.ts";
import { conRefuerzos, deIdPunta, textoBarrasForjado } from "../../../src/comprobaciones/armado.ts";
import type { ArmadoChapa, ArmadoForjado, ArmadoVanoViga, ArmadoViguetas, CercosForjado, DatosArmado, RefuerzoForjado } from "../../../src/comprobaciones/armado.ts";
import { armadoParcial, elementoDeId, fijar, gruposArmado, gruposFijos, idElemento, leerArmado, ponerArmado, ponerEnVanos, sinElemento, soltarTodo, type DestinoVano } from "../../../src/editor/armadoBarras.ts";
import type { Operacion } from "../../../src/editor/operaciones.ts";
import { conElemento, conZona } from "../../../src/editor/refuerzosPlanta.ts";
import type { CaraDibujada } from "../../../src/visor/armadoPlanta.ts";
import { COLOR_APROVECHAMIENTO, obraZapatasDeObra, PIEZA_MICROPILOTE, type DatosArmar, type DatosEsfuerzosArmado, type FichaComprobacion, type FilaModulo, type ObraZapatas, type ParteComprobada, type TipoComprobacion } from "../../../src/visor/comprobaciones.ts";
import { paradasDe, parteDeParada } from "../../../src/visor/recorrido.ts";
import { CLASES } from "../../../src/visor/comprobacionVistas.ts";
import type { PiezasArmadas } from "../../../src/visor/armaduras3d.ts";
import type { OpcionesLosas } from "../../../src/visor/armaduras/losas.ts";
import type { TipoElegible } from "../../../src/visor/protocolo.ts";
import { ALTO_DOCK_MINIMIZADO, altoMedioDock, Chip, Disposicion, Herramienta, MenuFlotante, Segmentado, Separador } from "../armazon/Disposicion.tsx";
import { Situacion } from "../armazon/Situacion.tsx";
import { corta, NavComprobacion } from "./NavComprobacion.tsx";
import { CuadroPilares } from "./CuadroPilares.tsx";
import { HojaPieza } from "./HojaPieza.tsx";
import { JustificacionFila, Justificar, type ConQueJustificar } from "./Justificacion.tsx";
import { PanelNudos } from "./Nudos.tsx";
import type { NudoVista } from "../../../src/visor/nudos.ts";
import { mandaDe } from "../../../src/visor/incendioParte.ts";
import { cuentasEstado, estadoDe, textoCuentas } from "./estadoParte.ts";
import { Barras, BarraEstados, Cifras, ComoSeLee } from "./DibujosResultado.tsx";
import { Plegado } from "../componentes/Plegado.tsx";
import { usePaneles } from "../armazon/paneles.ts";
import { IcAbacos, IcComprobacion, IcEncepado, IcEscalera, IcLosas, IcMuro, IcPilares, IcViga, IcZapata, type Icono } from "../armazon/iconos.tsx";
import { AvanceTarea, useTareas } from "../componentes/AvanceTareas.tsx";
import { Proceso, useProceso } from "../componentes/Proceso.tsx";
import { registroProceso } from "../sesion/registroProceso.ts";
import { AvisoDesactualizado, Cabecera, Fila, filaElegible, ListaDiagnosticos, Seccion } from "../componentes/comunes.tsx";
import { useVisor } from "../contexto.ts";
import { fmt, plural, textoApp } from "../fmt.ts";
import { usePedido } from "../sesion/usePedido.ts";
import { FormArmado, FormVano, irACampos, useBorrador, type Elemento } from "../editor/FormArmado.tsx";
import { rutasEn, CroquisLosa, CroquisPilar, CroquisPunzonamiento, CroquisViga, CroquisZapata, CroquisCombinada, CroquisCorrida, CroquisMuro } from "../editor/CroquisArmado.tsx";
import { CroquisEncepado, CroquisMicropilote } from "../editor/CroquisEncepado.tsx";
import { encepadosDibujo, pilarDeEncepado } from "../../../src/editor/encepados.ts";
import { muroDeEncepadoCorrido } from "../../../src/editor/encepadosCorridos.ts";
import { idsEnEncepado, type EncepadoCorrido } from "../../../src/comprobaciones/armadoEncepadoCorrido.ts";
import { CroquisEncepadoCorrido } from "../editor/CroquisEncepadoCorrido.tsx";
import { abrirGestor } from "../editor/referencia.tsx";
import { DespiecePortico, type EstadoVano } from "../editor/DespiecePortico.tsx";
import { CuadroDespiece, DespiecePlegado } from "../editor/CuadroDespiece.tsx";
import { AlzadoMuro } from "../editor/AlzadoMuro.tsx";
import { DespieceMuro, fichaConCaras, gruposConCaras } from "../editor/DespieceMuro.tsx";
import { despieceCorrida, despieceMuro, geometriaCorrida } from "../../../src/comprobaciones/despieceMuros.ts";
import type { ArmadoEscalera } from "../../../src/comprobaciones/armado.ts";
import type { ArmadoMuro } from "../../../src/comprobaciones/armadoMuros.ts";
import type { ZapataCorrida } from "../../../src/comprobaciones/armadoCorridas.ts";
import { FormAcero } from "../editor/FormAcero.tsx";
import { CantosZapatas } from "../editor/CantosZapatas.tsx";
import { sinCantosFijados, type CantosZapatas as Cantos } from "../../../src/comprobaciones/cantosZapatas.ts";
import { CroquisViguetas } from "../editor/CroquisViguetas.tsx";
import { CroquisChapa } from "../editor/CroquisChapa.tsx";
import { CroquisEscaleraArmada } from "../editor/CroquisEscaleraArmada.tsx";
import { CroquisFabrica } from "../editor/CroquisFabrica.tsx";
import { FormFabrica } from "../editor/FormFabrica.tsx";
import { DibujoSeccion } from "../editor/Gestores.tsx";
import { BandaProbar, ProbarSeccion, recalculando, useProbar, type ConQueProbar } from "../editor/ProbarSeccion.tsx";
import { FormIncendio, FormMadera } from "../editor/FormMadera.tsx";
import type { ResultadoIncendio } from "../../../src/comprobaciones/incendio/resultado.ts";
import { COLUMNAS_VANO, FILAS_VANO, TablaExtremos } from "./Extremos.tsx";
import { EXTREMOS_TRAMO, TERNAS, TITULO_PESIMOS } from "./Ternas.tsx";
import { Dialogo } from "../editor/Dialogos.tsx";
import { EditorRefuerzos, type NuevoElemento } from "../dibujo/refuerzos.ts";
import { pilarDeZapata } from "../../../src/editor/zapatas.ts";
import { BarraVistas } from "../vistas/BarraVistas.tsx";
import { useVistas, vistasDe } from "../vistas/estado.ts";
import type { EstadoVista } from "../vistas/estado.ts";
import type { CajaSeccion } from "../vistas/vista3d.ts";
import { Fuente3DModelo, FuenteEscena, mirarCaja3D, planoAlzado, repintarVistas, ZonaVistas } from "../vistas/Zona.tsx";
import { Vacio } from "../componentes/Vacio.tsx";

/** Otros cantos para las zapatas de la obra; `soltar`, también en las que los tienen fijados. */
interface CambioCantos {
  valor: Cantos | undefined;
  soltar: boolean;
}
const conCantos = (d: DatosArmado, valor: Cantos | undefined): DatosArmado => {
  const { cantosZapatas: _c, ...resto } = d;
  return valor === undefined ? resto : { ...resto, cantosZapatas: valor };
};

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
    title: "Cada unión de una losa con un pilar o con la punta de un muro: lo que la losa le pasa",
  },
  {
    id: "muros",
    nombre: "Muros",
    icono: IcMuro,
    title: "Cada muro de hormigón: flexocompresión y fisuración por franjas, pandeo, cortante, machones y dinteles. Los de fábrica: compresión con su esbeltez, apoyos y reglas del sismo",
  },
  {
    id: "escaleras",
    nombre: "Escaleras",
    icono: IcEscalera,
    title: "Cada escalera: la flexión, el cortante, la fisuración y la flecha de su losa, el murete del rellano o su viga",
  },
  {
    id: "zapatas",
    nombre: "Zapatas",
    icono: IcZapata,
    title: "La zapata aislada de cada pilar y la corrida de cada muro (presión sobre el terreno, vuelco, deslizamiento, flexión, cortante y punzonamiento), y las vigas centradoras y de atado entre ellas",
  },
  {
    id: "encepados",
    nombre: "Encepados",
    icono: IcEncepado,
    title: "El micropilote de la obra, el encepado de cada pilar y el corrido de cada muro: lo que carga cada micropilote, bielas y tirantes, cortante, armaduras y la viga que se lleva su momento de lado",
  },
];
/** EP3: la pestaña de los encepados, sólo si la obra los lleva. */
const TIPOS_SIN_ENCEPADOS = TIPOS.filter((t) => t.id !== "encepados");
/** Una fila en palabras: las corridas y los encepados corridos, por su muro («EC:M2»). */
const nombreClave = (c: string) => (c.startsWith("EC:") ? `encepado de ${c.slice(3)}` : c.startsWith("ZK:") ? `zapata corrida de ${c.slice(3)}` : c);
/** Volver a proponerlo todo, en el menú «Proponer» (pregunta antes si ya hay armado). */
const TODO_EL_TIPO: Record<TipoComprobacion, string> = {
  pilares: "Todos los pilares…",
  vigas: "Todas las vigas…",
  losas: "Todas las losas…",
  punzonamiento: "Todo el punzonamiento…",
  muros: "Todos los muros…",
  escaleras: "Todas las escaleras…",
  zapatas: "Todas las zapatas…",
  encepados: "Todos los encepados…",
};
const PARTE: Record<TipoComprobacion, [string, string]> = {
  pilares: ["tramo", "tramos"],
  vigas: ["vano", "vanos"],
  losas: ["losa", "losas"],
  punzonamiento: ["unión", "uniones"],
  muros: ["muro", "muros"],
  escaleras: ["escalera", "escaleras"],
  zapatas: ["zapata", "zapatas"],
  encepados: ["encepado", "encepados"],
};
const NOMBRE_TIPO: Record<TipoComprobacion, string> = {
  pilares: "Tramo de pilar",
  vigas: "Vano de viga",
  losas: "Losa",
  punzonamiento: "Punzonamiento",
  muros: "Muro",
  escaleras: "Escalera",
  zapatas: "Zapata",
  encepados: "Encepado",
};

/** CO5-j: una viga de cimentación va en la pestaña de las zapatas, con su nombre. */
/** Lo que es una parte, por su clave y su nombre: la tabla la da antes que su ficha. */
const nombreTipo = (tipo: TipoComprobacion, p: ParteComprobada): string => {
  if (p.clave === PIEZA_MICROPILOTE) return "Micropilote";
  const deCimentacion = { "VC:": "Viga de cimentación", "ZC:": "Zapata combinada", "ZK:": "Zapata corrida", "EC:": "Encepado corrido" }[p.clave.slice(0, 3)];
  if (deCimentacion) return deCimentacion;
  if (esBarra(p)) return "Barra";
  if (p.parte.startsWith("chapa colaborante ")) return "Chapa colaborante";
  if (esViguetas(p)) return p.origen === "madera" ? "Viguetas de madera" : p.origen === "acero" ? "Viguetas metálicas" : p.origen === "no-aplica" ? "Viguetas" : "Viguetas de hormigón";
  return NOMBRE_TIPO[tipo];
};
/** Fase AE: una barra entre dos niveles, que va en la pestaña de las vigas sin pórtico ni vanos. */
const esBarra = (p: { parte: string }): boolean => p.parte.startsWith("barra ");
/** MD2 y UN2: las viguetas de un forjado, también en la de las vigas, en una sola fila. */
const esViguetas = (p: { parte: string }): boolean => /^(viguetas|chapa colaborante) /.test(p.parte);
/** Lo que de la pestaña de las vigas no tiene pórtico. */
const sinPortico = (p: { parte: string }): boolean => esBarra(p) || esViguetas(p);

/** AE, MD e IN: los datos de pandeo de las piezas de acero y de madera, y los de su incendio. */
const dePerfiles = (a: ArmadoProyecto): ArmadoProyecto => ({ ...(a.acero ? { acero: a.acero } : {}), ...(a.madera ? { madera: a.madera } : {}), ...(a.incendio ? { incendio: a.incendio } : {}) });

/** Del armado del proyecto, lo que cuenta en las comprobaciones de un tipo (la clave del pedido no cambia con lo demás). */
function armadoDe(tipo: TipoComprobacion, a: ArmadoProyecto | undefined): ArmadoProyecto | undefined {
  if (!a) return undefined;
  const r: ArmadoProyecto =
    tipo === "pilares"
      ? { ...(a.pilares ? { pilares: a.pilares } : {}), ...dePerfiles(a) }
      : tipo === "vigas"
        ? { ...(a.vigas ? { vigas: a.vigas } : {}), ...(a.viguetas ? { viguetas: a.viguetas } : {}), ...(a.chapas ? { chapas: a.chapas } : {}), ...dePerfiles(a) }
        : tipo === "losas"
          ? a.forjados
            ? { forjados: a.forjados }
            : {}
          : tipo === "escaleras"
            ? { ...(a.escaleras ? { escaleras: a.escaleras } : {}) }
          : tipo === "muros"
            ? // §16: con las corridas, para las esperas de su despiece (no cambian lo que se comprueba)
              { ...(a.muros ? { muros: a.muros } : {}), ...(a.muros && a.zapatasCorridas ? { zapatasCorridas: a.zapatasCorridas } : {}), ...(a.incendio ? { incendio: a.incendio } : {}), ...(a.fabrica ? { fabrica: a.fabrica } : {}) }
          : tipo === "zapatas"
            ? // MU5: con las corridas, y el armado de los muros (el arranque, que comprueba la corrida)
              { ...(a.zapatas ? { zapatas: a.zapatas } : {}), ...(a.vigasCimentacion ? { vigasCimentacion: a.vigasCimentacion } : {}), ...(a.zapatasCombinadas ? { zapatasCombinadas: a.zapatasCombinadas } : {}), ...(a.zapatasCorridas ? { zapatasCorridas: a.zapatasCorridas } : {}), ...(a.muros && a.zapatasCorridas ? { muros: a.muros } : {}), ...(a.encepados ? { encepados: a.encepados } : {}), ...(a.encepadosCorridos ? { encepadosCorridos: a.encepadosCorridos } : {}) }
          : tipo === "encepados"
            ? // EP3: con las vigas que les llegan y las zapatas del otro extremo de esas vigas
              { ...(a.encepados ? { encepados: a.encepados } : {}), ...(a.encepadosCorridos ? { encepadosCorridos: a.encepadosCorridos, ...(a.muros ? { muros: a.muros } : {}) } : {}), ...(a.micropilote ? { micropilote: a.micropilote } : {}), ...(a.vigasCimentacion ? { vigasCimentacion: a.vigasCimentacion } : {}), ...(a.zapatas ? { zapatas: a.zapatas } : {}), ...(a.zapatasCombinadas ? { zapatasCombinadas: a.zapatasCombinadas } : {}) }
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
  { id: "armado", nombre: "Armado", title: "La planta con el armado dibujado: los refuerzos y los cercos de las losas, las barras de los pilares, el armado de cada vano y los perímetros de punzonamiento; en el alzado, los cercos de borde y las horquillas de los muros; en el 3D, las barras dentro del hormigón" },
  { id: "aprovechamiento", nombre: "Aprovechamiento", title: "La planta con cada pieza del color de su aprovechamiento, sin el armado" },
];
/** §8.60: los pilares, en las vistas o en su cuadro. */
type VerPilares = "vistas" | "cuadro";
const VER_PILARES: { id: VerPilares; nombre: string; title: string }[] = [
  { id: "vistas", nombre: "Vistas", title: "La planta, el alzado y el 3D" },
  { id: "cuadro", nombre: "Cuadro", title: "El cuadro de pilares: cada pilar en una columna y cada planta en una fila, con su sección armada. Se edita desde él, un tramo o varios a la vez" },
];
/** Se vuelve a entrar en los pilares como se dejaron. */
const CLAVE_VER_PILARES = "concreta-fem:ver-pilares";
const leerVerPilares = (): VerPilares => {
  try {
    return localStorage.getItem(CLAVE_VER_PILARES) === "cuadro" ? "cuadro" : "vistas";
  } catch {
    return "vistas";
  }
};
const RETICULA: { id: "si" | "no"; nombre: string; title: string }[] = [
  { id: "si", nombre: "Sí", title: "En un reticular, sus casetones de fondo, en la planta y en el 3D sólido o translúcido: los nervios van entre ellos" },
  { id: "no", nombre: "No", title: "Sin los casetones, en la planta y en el 3D: sólo el armado" },
];
const BASE: { id: "si" | "no"; nombre: string; title: string }[] = [
  { id: "si", nombre: "Sí", title: "También la armadura base, barra a barra: en la planta, más fina; en el 3D, con su diámetro" },
  { id: "no", nombre: "No", title: "Sólo los refuerzos y los cercos: la armadura base es de toda la losa y va en la leyenda" },
];
const EN_3D: { id: "pestana" | "obra"; nombre: string; title: string }[] = [
  { id: "pestana", nombre: "Esta pestaña", title: "En el 3D, el armado de las piezas de esta pestaña" },
  { id: "obra", nombre: "Toda la obra", title: "En el 3D, las barras de pilares, vigas, losas, muros y cimentación a la vez, para ver cómo se cruzan" },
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
const ELEGIBLES: Record<TipoComprobacion, TipoElegible[]> = { pilares: ["pilar"], vigas: ["viga", "pano", "barra"], losas: ["losa"], punzonamiento: ["pilar", "punta"], muros: ["muro"], escaleras: ["escalera"], zapatas: ["pilar", "vigaCimentacion"], encepados: ["pilar", "muro", "vigaCimentacion"] };
/** Sin tipo elegido: cualquier pieza que se comprueba; al elegirla, su tipo. */
const ELEGIBLES_TODO: TipoElegible[] = ["pilar", "viga", "losa", "muro", "escalera", "pano", "barra"];

/**
 * El tipo de comprobación de lo elegido en una vista: un pilar, sus tramos; una viga, sus vanos; una barra, ella; un forjado de viguetas, sus viguetas; una
 * losa, o un refuerzo, unos cercos o un ábaco suyos («L1/R3»), la losa; la unión de un pilar con la losa
 * de una planta («P1/N2», del 3D del punzonamiento), su punzonamiento; un muro, el muro; su zapata
 * corrida («M1/ZK»), las zapatas; un encepado («P1/E», «M1/EC»), los encepados. Lo demás (cargas…), ninguno.
 */
export function tipoDeElegido(id: string | undefined, m: { pilares?: readonly { id: string }[]; vigas?: readonly { id: string }[]; barras?: readonly { id: string }[]; losas?: readonly { id: string }[]; muros?: readonly { id: string }[]; panos?: readonly { id: string }[]; escaleras?: readonly { id: string }[] } | undefined): TipoComprobacion | null {
  if (!id || !m) return null;
  if (m.pilares?.some((p) => p.id === id)) return "pilares";
  if (m.vigas?.some((v) => v.id === id) || m.barras?.some((b) => b.id === id)) return "vigas";
  // MD2 y UN: un forjado de viguetas
  if (m.panos?.some((x) => x.id === id)) return "vigas";
  if (m.muros?.some((w) => w.id === id)) return "muros";
  if (m.escaleras?.some((x) => x.id === id)) return "escaleras";
  // CO4-9: la punta de un muro («M2:inicio»), y su unión con la losa de una planta («M2:inicio/PL1»)
  const punta = deIdPunta(id.split("/")[0]!);
  if (punta && m.muros?.some((w) => w.id === punta.muro)) return "punzonamiento";
  if (pilarDeEncepado(id) && m.pilares?.some((p) => p.id === pilarDeEncepado(id))) return "encepados";
  if (muroDeEncepadoCorrido(id) && m.muros?.some((w) => w.id === muroDeEncepadoCorrido(id))) return "encepados";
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

/** Las piezas cuyas barras dibuja el 3D de cada pestaña; de las demás no hay despiece en el espacio. */
const BARRAS_3D: Partial<Record<TipoComprobacion, PiezasArmadas[]>> = { pilares: ["pilares"], vigas: ["vigas"], losas: ["losas"], muros: ["muros"], zapatas: ["cimentacion"] };

/** El armado en 3D: las barras de la pestaña, o las de toda la obra (sin `de`), dentro del hormigón translúcido. */
function Armaduras3DComprobacion({ de, tipo, armado, obra, nudos, losas, reticula = false }: { /** Qué se ve de las losas. */ losas?: OpcionesLosas; /** Con los casetones de los reticulares. */ reticula?: boolean; de?: PiezasArmadas[]; /** Las barras, colocadas en cada nudo. */ nudos?: { obraZapatas: ObraZapatas }; tipo: TipoComprobacion; armado: ArmadoProyecto | undefined; obra: ObraProyecto | undefined }) {
  const { proyecto } = useVisor();
  const r = usePedido(proyecto.cliente, { tipo: "armaduras-3d", ...(de ? { de } : {}), ...(nudos ? { nudos } : {}), ...(losas ? { losas } : {}), ...(armado ? { armado } : {}), ...(obra ? { obra } : {}) });
  const encepados = encepadosDibujo(armado, obra);
  return (
    <Fuente3DModelo
      casetones={reticula}
      elegibles={tipo === "zapatas" || tipo === "encepados" ? [...ELEGIBLES[tipo], "zapata"] : ELEGIBLES[tipo]}
      zapatas={armado?.zapatas ?? {}}
      vigasCimentacion={armado?.vigasCimentacion ?? {}}
      zapatasCombinadas={armado?.zapatasCombinadas ?? {}}
      zapatasCorridas={armado?.zapatasCorridas ?? {}}
      {...(encepados ? { encepados } : {})}
      resultados={{ armaduras: r.datos ?? null, leyenda: r.datos ? { leyenda: r.datos.leyenda, tituloLeyenda: "Armado", notas: r.datos.notas } : null, cargando: r.cargando, ...(r.datos && !r.datos.barras ? { aviso: losas && Object.keys(armado?.forjados ?? {}).length ? "No hay barras que dibujar de lo que se ve: mire «Se ve» y «Base»." : "No hay barras que dibujar: ninguna pieza tiene su armado." } : {}) }}
    />
  );
}

/** §8.21: el 3D de Comprobación con el punzonamiento a la vista: la superficie crítica de cada unión y las ramas de sus cercos, dentro del hormigón translúcido. */
function Punzonamiento3D({ armado, datos }: { armado: ArmadoProyecto | undefined; datos: DatosArmado }) {
  const { proyecto } = useVisor();
  const r = usePedido(proyecto.cliente, { tipo: "punzonamiento-3d", ...(armado ? { armado } : {}), datos });
  return <Fuente3DModelo casetones={false} elegibles={ELEGIBLES.punzonamiento} resultados={{ diagramas: r.datos, armaduras: r.datos?.armaduras ?? null, leyenda: r.datos ? { leyenda: r.datos.leyenda, tituloLeyenda: "Punzonamiento", notas: r.datos.notas } : null, cargando: r.cargando }} />;
}

const COLORES_CLASES = CLASES.map((c) => COLOR_APROVECHAMIENTO[c]);
const SIN_CLASES = new Uint8Array(0);
const SIN_ENCEPADOS = { encepados: {}, perforacion: 0 };

/**
 * VC3: el 3D de pilares, vigas, losas, muros y zapatas: el sólido con cada tramo, vano o losa del color de su
 * aprovechamiento (los colores de la planta) y lo demás, tenue. En alámbrico no se ve el color.
 */
function Comprobacion3D({ tipo, armado, datos, obraZapatas }: { tipo: Exclude<TipoComprobacion, "punzonamiento">; armado: ArmadoProyecto | undefined; datos: DatosArmado; obraZapatas?: ObraZapatas }) {
  const { proyecto } = useVisor();
  const r = usePedido(proyecto.cliente, { tipo: "comprobacion-solido", de: tipo, ...(armado ? { armado } : {}), datos, ...(obraZapatas ? { obraZapatas } : {}) });
  const clases = useMemo(
    () => (r.datos ? { clase: r.datos.clase, colores: COLORES_CLASES, leyenda: { leyenda: r.datos.leyenda, tituloLeyenda: r.datos.tituloLeyenda, notas: [...r.datos.notas, "El color va en el sólido: en alámbrico no se ve."] } } : { clase: SIN_CLASES, colores: COLORES_CLASES, leyenda: { leyenda: [], notas: [] }, cargando: r.cargando }),
    [r.datos, r.cargando],
  );
  return <Fuente3DModelo elegibles={tipo === "zapatas" || tipo === "encepados" ? [...ELEGIBLES[tipo], "zapata"] : ELEGIBLES[tipo]} encepados={encepadosDibujo(armado, obraZapatas) ?? SIN_ENCEPADOS} clases={clases} zapatas={armado?.zapatas ?? {}} vigasCimentacion={armado?.vigasCimentacion ?? {}} zapatasCombinadas={armado?.zapatasCombinadas ?? {}} zapatasCorridas={armado?.zapatasCorridas ?? {}} />;
}

/** JU1: lo solicitado y lo que aguanta, en una línea. */
const cifrasFila = (f: FilaModulo) => (f.valor && f.limite ? `${f.valor} ${/^[≤≥<>]/.test(f.limite) ? "" : "de "}${f.limite}` : f.valor);
const lugarDe = (f: FilaModulo) => [cifrasFila(f), f.lugar, f.s !== undefined ? `s = ${fmt(f.s, 2)} m` : undefined, f.comb ? `${f.comb}${f.pesimos ? " ±" : ""}` : undefined].filter(Boolean).join(" · ");

/** El croquis del armado de una parte: el del borrador (lo que se está escribiendo), a escala. */
function Croquis({ ficha, armado, activo, grande, esfuerzos, sinDespiece }: { /** En Propiedades: sólo el dibujo. */ sinDespiece?: boolean; ficha: FichaComprobacion; armado: Record<string, unknown> | undefined; activo: string | null; grande?: boolean; esfuerzos?: DatosEsfuerzosArmado | null }) {
  const g = ficha.geometria;
  const rec = ficha.recubrimiento;
  if (g.tipo === "pilares") return <CroquisPilar seccion={g.seccion} armado={armado} recubrimiento={rec} activo={activo} libre={g.libre} solapes={g.solapes} zonaSismo={g.zonaSismo} esfuerzos={esfuerzos} {...(grande ? { grande } : {})} />;
  if (g.tipo === "viguetas") return <CroquisViguetas g={g} armado={armado as Partial<ArmadoViguetas> | undefined} recubrimiento={rec} activo={activo} {...(grande ? { grande } : {})} />;
  if (g.tipo === "chapas") return <CroquisChapa g={g} armado={armado as Partial<ArmadoChapa> | undefined} recubrimiento={rec} activo={activo} {...(grande ? { grande } : {})} />;
  // Unas viguetas de otro material que no se comprueba no tienen un vano que dibujar
  if (g.tipo === "vigas" && !(g.luz > 0)) return null;
  if (g.tipo === "vigas") return <CroquisViga g={g} armado={armado} recubrimiento={rec} activo={activo} {...(grande ? { grande } : {})} />;
  if (g.tipo === "escaleras") return <CroquisEscaleraArmada g={g} armado={armado as Partial<ArmadoEscalera> | undefined} datos={{ recubrimiento: rec }} activo={activo} {...(sinDespiece ? { sinDespiece } : {})} />;
  if (g.tipo === "losas") return <CroquisLosa g={g} armado={armado} recubrimiento={rec} activo={activo} />;
  if (g.tipo === "zapatas") return <CroquisZapata g={g} armado={armado} recubrimiento={rec} activo={activo} />;
  if (g.tipo === "encepado") return <CroquisEncepado soloPlanta={!!sinDespiece} g={g} armado={armado} recubrimiento={rec} activo={activo} />;
  if (g.tipo === "encepadoCorrido") return <CroquisEncepadoCorrido soloPlanta={!!sinDespiece} g={g} armado={armado as Partial<EncepadoCorrido> | undefined} recubrimiento={rec} activo={activo} />;
  if (g.tipo === "micropilote") return <CroquisMicropilote soloPerfil={!!sinDespiece} g={g} armado={armado} activo={activo} />;
  if (g.tipo === "zapataCombinada") return <CroquisCombinada g={g} armado={armado} recubrimiento={rec} activo={activo} />;
  // El alzado del muro, el de los planos, tramo a tramo (planos.md §16).
  // §16: bajo el croquis del muro y de su zapata corrida, su despiece, con lo que se está escribiendo
  // §17: el despiece, plegado: sobre su alzado, tramo a tramo
  if (g.tipo === "muros") {
    const despiezado = !sinDespiece && g.despiece ? despieceMuro(g.despiece.geometria, armado as Partial<ArmadoMuro> | undefined, g.despiece.datos) : null;
    const croquis = (parte: "todo" | "alzado" | "seccion") => <CroquisMuro parte={parte} g={g} armado={armado} recubrimiento={rec} activo={activo} pantalla={ficha.armado.tipo === "muros" && !!ficha.armado.pantalla && ((armado as Partial<ArmadoMuro> | undefined)?.pantalla ?? ficha.armado.pantalla.automatica)} />;
    return (
      <>
        {!!despiezado?.posiciones.length && g.despiece && <AlzadoMuro key={ficha.clave} g={{ ...g, despiece: g.despiece }} d={despiezado} armado={armado as Partial<ArmadoMuro> | undefined} recubrimiento={rec} activo={activo} />}
        {croquis(sinDespiece ? "alzado" : despiezado?.posiciones.length ? "seccion" : "todo")}
        {!!despiezado?.posiciones.length && (
          <DespiecePlegado>
            <DespieceMuro key={ficha.clave} g={g} d={despiezado} armado={armado as Partial<ArmadoMuro> | undefined} activo={activo} />
          </DespiecePlegado>
        )}
        {!sinDespiece && despiezado && !despiezado.posiciones.length && <p className="nota">Sin parrillas no hay despiece: «Proponer» pone las de las tablas.</p>}
      </>
    );
  }
  if (g.tipo === "zapataCorrida")
    return (
      <>
        <CroquisCorrida g={g} armado={armado} recubrimiento={rec} activo={activo} />
        {!sinDespiece && g.despiece && <DespiecePlegado><CuadroDespiece d={despieceCorrida(geometriaCorrida(g.despiece.base, armado as Partial<ZapataCorrida> | undefined), armado as Partial<ZapataCorrida> | undefined, g.despiece.datos)} activo={activo} vacio="Sin canto ni parrilla no hay despiece: «Proponer» los pone." /></DespiecePlegado>}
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

/** EP3: lo de un encepado o del micropilote que no se cambia aquí, y lo que falta en Datos de la obra. */
function PosicionEncepado({ ficha }: { ficha: FichaComprobacion }) {
  const { proyecto } = useVisor();
  const obra = proyecto.edicion?.proyecto.obra;
  const sinTerreno = sinDatosMicropilotes(obra);
  const e = ficha.armado.tipo === "encepado" ? ficha.armado.armado : null;
  const hormigon = ficha.datos.find((x) => x.nombre === "Hormigón")?.valor;
  return (
    <div className="posicion-zapata" data-posicion-encepado>
      {sinTerreno && <FaltaTerreno />}
      {ficha.armado.tipo === "micropilote" ? (
        <p className="nota" style={{ color: "var(--color-text-primary)" }}>
          El mismo en todos los encepados: al cambiarlo se comprueban todos.{" "}
          {ficha.armado.conTope ? "Lo que resiste lo ha dado usted; aquí, la placa de su cabeza." : "El terreno, la perforación y el acero, en Datos de la obra."}
        </p>
      ) : ficha.armado.tipo === "encepadoCorrido" ? (
        <p className="nota" style={{ color: "var(--color-text-primary)" }}>
          {hormigon ? `${hormigon} · ` : ""}
          {ficha.armado.armado?.lindero ? `medianera a la ${ficha.armado.armado.lindero} · ` : ""}
          {ficha.armado.armado?.solera ? "el empuje, a la solera" : "el empuje, a los micropilotes"}. Su lindero, el empuje, el hormigón y las tierras, en Modelo.
        </p>
      ) : (
        <p className="nota" style={{ color: "var(--color-text-primary)" }}>
          {hormigon ? `${hormigon} · ` : ""}
          {e?.giro === 90 ? "girado 90° · " : ""}Su giro, su hormigón y las tierras de encima, en Modelo.
        </p>
      )}
    </div>
  );
}

/** EP3: ¿faltan el terreno por capas y el tope de un micropilote? Sin uno de los dos no se comprueba ni se propone nada. */
export const sinDatosMicropilotes = (o: Pick<ObraZapatas, "terreno" | "micropilotes"> | undefined): boolean => !o?.micropilotes?.tope && !o?.terreno?.capas?.length;

function FaltaTerreno() {
  return (
    <div className="msj warn" data-sin-terreno>
      Falta el terreno por capas del estudio geotécnico (o lo que resiste cada micropilote): sin él, los encepados no se comprueban ni se proponen.{" "}
      <button type="button" className="btn" style={{ height: 24 }} onClick={() => abrirGestor({ coleccion: "obra", parte: "micropilotes" })} title="Datos de la obra: el terreno y los micropilotes">
        Datos de la obra
      </button>
    </div>
  );
}

/** UI2-29: las filas de la ficha en Propiedades, como mucho. */
const MAX_RESUMEN = 6;

/**
 * Las filas del módulo de una parte, las que no cumplen primero: la tabla de la ficha y del banco. En
 * el banco (`ancha`), con dónde y con qué combinación en sus columnas y el aprovechamiento dibujado.
 * JU: un clic en una fila la despliega con su justificación (`Justificacion.tsx`).
 */
function TablaFilas({ ficha, ancha, resumen }: { ficha: FichaComprobacion; ancha?: boolean; /** UI2-29: en Propiedades, sólo la que manda y las que no cumplen o avisan (todas, en el banco). */ resumen?: boolean }) {
  // La que manda, por algo más que su id: en un muro o una losa, la misma comprobación sale en cada franja
  const suya = mandaDe(ficha).manda;
  const manda = ficha.filas.find((x) => x.id === suya?.id && x.lugar === suya.lugar && x.s === suya.s && x.comb === suya.comb) ?? ficha.filas.find((x) => x.id === suya?.id);
  // Las que no cumplen, primero; luego la que manda y las demás con esfuerzos, por aprovechamiento; las
  // reglas de armado (cuantías, separaciones), detrás, que a 1,00 tapaban a la que manda; al final, los datos
  const peso = (x: FilaModulo) => (x.informativa ? -1e9 : x.estado === "fail" ? 1e9 : x === manda ? 1e6 : x.regla ? (x.incendio ? 500 : 0) : 1e3) + Math.min(499, x.aprovechamiento ?? 0);
  const todas = [...ficha.filas].sort((a, b) => peso(b) - peso(a));
  const filas = resumen ? todas.filter((f) => f === manda || (!f.informativa && f.estado !== "ok")).slice(0, MAX_RESUMEN) : todas;
  const [abiertas, setAbiertas] = useState<ReadonlySet<string>>(new Set());
  if (!filas.length) return null;
  const columnas = ancha ? 6 : 2;
  // Una losa repite la misma comprobación en el mismo sitio (una por sección): cada una, con su orden
  const vistas = new Map<string, number>();
  const claves = filas.map((f) => {
    const k = [f.id, f.lugar, f.trozo].join("|");
    const n = vistas.get(k) ?? 0;
    vistas.set(k, n + 1);
    return `${k}|${n}`;
  });
  const valor = (f: FilaModulo) => (f.informativa ? "dato" : f.aprovechamiento === null ? (f.estado === "fail" ? "no" : "sí") : aprov(f.aprovechamiento));
  const tabla = (
    <table className="tb" data-filas-modulo data-ancha={ancha || undefined} data-resumen={resumen || undefined}>
      <thead>
        <tr>
          <th>Comprobación</th>
          {ancha && <th className="col-cifra">Valor</th>}
          {ancha && <th className="col-cifra">Límite</th>}
          {ancha && <th>Dónde</th>}
          {ancha && <th>Combinación</th>}
          <th>Aprov.</th>
        </tr>
      </thead>
      <tbody>
        {filas.map((f, i) => {
          // Al cambiar el armado, la combinación o la estación que mandan pueden ser otras: sigue abierta
          const clave = claves[i]!;
          const abierta = abiertas.has(clave);
          const alternar = () => setAbiertas((x) => new Set(abierta ? [...x].filter((y) => y !== clave) : [...x, clave]));
          return (
          <Fragment key={`${f.id}#${i}`}>
          <tr data-manda={f === manda || undefined} data-incendio-fila={f.incendio} data-abierta={abierta || undefined} className="clic" onClick={alternar}>
            <td className="txt et">
              <button type="button" className="ju-abrir" aria-expanded={abierta} title={abierta ? "Plegar el desarrollo" : "Ver de dónde sale"} onClick={(e) => (e.stopPropagation(), alternar())}>
                <ChevronRight size={14} aria-hidden />
                {textoApp(f.descripcion)}
              </button>
              <small>{ancha ? f.articulo : [f.articulo, lugarDe(f)].filter(Boolean).join(" · ")}</small>
              {/* (con el banco estrecho, en lugar de sus dos columnas) */}
              {ancha && cifrasFila(f) && <small className="cifras-fila">{cifrasFila(f)}</small>}
            </td>
            {ancha && <td className="col-cifra">{f.valor ?? "—"}</td>}
            {ancha && <td className="col-cifra">{f.limite ?? "—"}</td>}
            {ancha && (
              <td className="txt">
                <span className="donde-fila">{[f.lugar, f.s !== undefined ? `s\u00a0=\u00a0${fmt(f.s, 2)}\u00a0m` : undefined].filter(Boolean).join(" · ") || "—"}</span>
              </td>
            )}
            {ancha && (
              <td className="txt mono">
                {f.regla && !f.incendio ? <span className="regla-armado">regla de armado</span> : (f.comb ?? "—")}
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
          {abierta && (
            <tr className="ju-fila">
              <td colSpan={columnas}>
                <JustificacionFila ficha={ficha} fila={f} />
              </td>
            </tr>
          )}
          </Fragment>
          );
        })}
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

/** Las flechas del banco (§8.68): dónde se está y a dónde llevan (null, no hay más). */
interface PasosBanco {
  sitio: string;
  anterior: string | null;
  siguiente: string | null;
  ir: (paso: -1 | 1) => void;
}

/** La flecha que se acaba de usar: el banco de la pieza siguiente es otro (y se monta más de una vez mientras llega), y el foco sigue en ella hasta que se pulsa en otro sitio. */
let flechaUsada: -1 | 1 | null = null;

/** El nombre de la pieza entre sus dos flechas. */
function TituloBanco({ pasos, children }: { pasos?: PasosBanco | null; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (flechaUsada === null || (document.activeElement && document.activeElement !== document.body)) return;
    const b = ref.current?.querySelector<HTMLButtonElement>(`[data-paso="${flechaUsada}"]`);
    if (!b) return;
    // (en el último, la otra flecha)
    (b.disabled ? ref.current?.querySelector<HTMLButtonElement>("[data-paso]:not(:disabled)") : b)?.focus({ preventScroll: true });
  });
  useEffect(() => {
    const soltar = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.("[data-paso]")) flechaUsada = null;
    };
    window.addEventListener("pointerdown", soltar, true);
    return () => window.removeEventListener("pointerdown", soltar, true);
  }, []);
  const flecha = (paso: -1 | 1) => {
    const a = paso < 0 ? pasos!.anterior : pasos!.siguiente;
    const nombre = paso < 0 ? "Anterior" : "Siguiente";
    return (
      <button
        type="button"
        className="ib"
        data-paso={paso}
        aria-label={nombre}
        disabled={a === null}
        title={a === null ? undefined : `${nombre}: ${a}`}
        onClick={() => {
          flechaUsada = paso;
          pasos!.ir(paso);
        }}
      >
        {paso < 0 ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
      </button>
    );
  };
  const nombre = <strong className="mono text-[13px] text-text-primary">{children}</strong>;
  if (!pasos) return nombre;
  return (
    <span ref={ref} className="banco-pasos">
      {flecha(-1)}
      {nombre}
      {flecha(1)}
      <small className="text-text-tertiary" data-pasos>
        {pasos.sitio}
      </small>
    </span>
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
  pasos,
  ficha: propia,
  probar,
  proponer,
  ocupado,
  cargando,
  elegido,
  onElemento,
  alQuitar,
  alDibujar,
  alActivar,
  portico,
  vano,
  irA,
  vigente,
  bloqueado = false,
  esfuerzos,
  aviso,
}: {
  /** El armado con el que se comprueba y se dibuja: el del proyecto o, con una propuesta en marcha, lo propuesto hasta ahora. */
  vigente: ArmadoProyecto | undefined;
  /** Con una propuesta en marcha no se edita: se escribe al acabar. */
  bloqueado?: boolean;
  /** §8.68: al pórtico o a la pieza anterior y siguiente, sin volver a la tabla. */
  pasos?: PasosBanco | null;
  /** Se está comprobando (lo último escrito, o el vano recién elegido). */
  cargando?: boolean;
  /** De una viga: los apoyos del vano, de izquierda a derecha en el despiece, y si va dibujada al revés. */
  vano?: { apoyos: readonly [string | null, string | null]; invertida: boolean } | null;
  /** Una armadura pinchada en el dibujo: sus rutas, para llevar el foco a su campo (otra lista, otro clic). */
  irA?: readonly string[] | null;
  tipo: TipoComprobacion;
  ficha: FichaComprobacion;
  /** §8.59: con qué se prueban otras secciones de acero o de madera. */
  probar?: ConQueProbar;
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
  const banco = useRef<HTMLDivElement>(null);
  // Con otra sección a prueba, las comprobaciones del banco son las suyas
  const prob = useProbar(tipo, propia, probar);
  const ficha = prob?.elegida?.probada.ficha ?? propia;
  const conQueJustificar = useContext(Justificar);
  const [error, setError] = useState<string | null>(null);
  const [activo, ponerActivo] = useState<string | null>(null);
  const setActivo = (r: string | null) => {
    ponerActivo(r);
    alActivar?.(r);
  };
  // El armado de la parte es el del proyecto en este momento: lo comprobado llega después
  const suyo = ed ? leerArmado(vigente, tipo, ficha) : (ficha.armado.armado as Record<string, unknown> | undefined);
  const claveParte = JSON.stringify({ ...ficha.armado, armado: suyo });
  const parte = useMemo(() => JSON.parse(claveParte) as typeof ficha.armado, [claveParte]); // eslint-disable-line react-hooks/exhaustive-deps -- por su contenido
  const armadoVivo = parte.armado as Record<string, unknown> | undefined;
  // (la ficha puede ser otro objeto en cada pintado: de ella sólo cuenta la geometría de un muro)
  const claveMuro = ficha.geometria.tipo === "muros" ? JSON.stringify(ficha.geometria) : "";
  const grupos = useMemo(() => gruposConCaras(gruposArmado(parte), ficha, parte.tipo === "muros" ? parte.armado : undefined), [parte, claveMuro]); // eslint-disable-line react-hooks/exhaustive-deps -- por su contenido
  const escribir = (valor: object | null, etiqueta: string): string | null => {
    if (!ed) return "El proyecto no se puede editar.";
    const r = ed.editar({ op: "armado", armado: ponerArmado(ed.proyecto.armado, tipo, ficha, valor) }, etiqueta);
    const e = r.ok ? null : r.errores.map((e) => textoApp(e.mensaje)).join(" ");
    setError(e);
    return e;
  };
  const { borrador, cambiar, confirmar, error: errorCampo } = useBorrador({
    de: ficha.clave,
    armado: armadoVivo,
    grupos,
    guardar: (nuevo, que) => {
      if (!ed) return "El proyecto no se puede editar.";
      const r = ed.editar({ op: "armado", armado: ponerArmado(ed.proyecto.armado, tipo, ficha, nuevo) }, `Armado de ${ficha.clave}${que ? `: ${que}` : ""}`);
      return r.ok ? null : r.errores.map((e) => textoApp(e.mensaje)).join(" ");
    },
  });
  // Lo que se dibuja: lo escrito, aunque esté a medias (sin nada escrito ni en el proyecto, nada)
  const dibujado = useMemo(() => (Object.values(borrador).some((v) => v.trim() !== "") || armadoVivo ? armadoParcial(armadoVivo, grupos, borrador) : undefined), [borrador, grupos, armadoVivo]);
  useEffect(() => {
    alDibujar?.(ficha.clave, dibujado);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sólo al cambiar lo dibujado
  }, [dibujado, ficha.clave]);
  // Una armadura pinchada en el dibujo: su campo
  const llevar = (rutas: readonly string[]) => {
    if (rutas.length) irACampos(banco.current, rutas);
  };
  useEffect(() => {
    if (irA) llevar(irA);
  }, [irA]); // eslint-disable-line react-hooks/exhaustive-deps -- en cada clic
  /** Lo que ha puesto el usuario en esta pieza. */
  const fijados = gruposFijos(armadoVivo, grupos);
  const quitarElemento = (x: Elemento) => {
    if (parte.tipo !== "losas" || !parte.armado) return;
    escribir(sinElemento(parte.armado, x), `Quitar ${x.lista === "refuerzos" ? "el refuerzo" : "los cercos"} ${x.indice + 1} de ${ficha.clave}`);
    // Los de detrás cambian de número: lo elegido deja de ser uno de ellos
    alQuitar();
  };
  const e = estadoDe(ficha);
  const total = mandaDe(ficha);
  const sinLosa = tipo === "punzonamiento" && ficha.origen === "sin-armado";
  const noAplica = ficha.origen === "no-aplica";
  // AE: un perfil de acero no lleva armado: en su lugar, sus datos de pandeo y de arriostramiento
  // MD: ni uno de madera
  const deMadera = ficha.origen === "madera";
  const deFabrica = ficha.origen === "fabrica";
  const deAcero = ficha.origen === "acero" || deMadera || deFabrica;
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
  const deLosaConElementos = tipo === "losas" && parte.tipo === "losas" && !!(parte.armado?.refuerzos?.length || parte.armado?.cercos?.length);
  const formulario = { grupos, armado: armadoVivo, borrador, onCambio: cambiar, onSalir: confirmar, onFijar: (g: (typeof grupos)[number], si: boolean) => void (armadoVivo && escribir(fijar(armadoVivo, g, si), `${si ? "Fijar" : "Soltar"} ${g.titulo.toLowerCase()} de ${ficha.clave}`)), activo, onActivo: setActivo };
  const hoja = !noAplica && ficha.filas.length > 0 && <HojaPieza con={ficha === propia ? conQueJustificar : null} clave={ficha.clave} obra={ed?.proyecto.nombre} onError={setError} />;
  return (
    <div ref={banco} className="banco-armado" data-banco-armado data-tipo={tipo}>
      <header className="banco-cabecera">
        <TituloBanco pasos={pasos}>
          {ficha.pieza} · {ficha.parte}
        </TituloBanco>
        <span className={`pill ${e.tono}`}>
          {e.texto}
          {total.aprovechamiento !== null ? ` · ${aprov(total.aprovechamiento)}` : ""}
        </span>
        {ficha.seccion && <small className="text-text-tertiary">Sección {ficha.seccion}</small>}
        {!noAplica && <span className="banco-texto mono">{(ficha.armado.tipo === "losas" && ficha.armado.armado ? textoLosa(ficha.armado.armado) : ficha.texto) ?? (ficha.origen === "sin-armadura" ? "Sin armadura de punzonamiento" : "Sin armado")}</span>}
        {!editable && hoja && <span className="banco-botones">{hoja}</span>}
        {editable && (
          <span className="banco-botones">
            {fijados.length > 0 && (
              <small className="banco-fijadas" data-fijadas={fijados.length}>
                <Lock size={12} strokeWidth={2.2} aria-hidden />
                {plural(fijados.length, "armadura fijada", "armaduras fijadas")}
                <button type="button" className="enlace" disabled={!ed} onClick={() => void escribir(soltarTodo(armadoVivo!, grupos), `Soltar lo fijado de ${ficha.clave}`)} title="Deja de ser suyo: «Proponer» podrá cambiarlo todo">
                  Soltar
                </button>
              </small>
            )}
            {hoja}
            <button type="button" className="btn" disabled={ocupado || !ed} onClick={proponer} title={fijados.length ? "Vuelve a proponer lo que no ha fijado usted, contando con lo suyo" : "El primer armado de las tablas con el que todo cumple"}>
              {fijados.length ? "Proponer lo demás" : "Proponer"}
            </button>
            <button type="button" className="btn" disabled={!armadoVivo || !ed} onClick={() => void escribir(null, `Quitar el armado de ${ficha.clave}`)}>
              Quitar
            </button>
          </span>
        )}
      </header>
      {(error || errorCampo || aviso || prob?.elegida) && (
        <div className="banco-avisos">
          {prob && <BandaProbar p={prob} tipo={tipo} pieza={ficha.pieza} onError={setError} />}
          {(error || errorCampo) && <p className="msj fail" data-error-armado>{error ?? errorCampo}</p>}
          {aviso && (
            <p className="msj neu aviso-proponer" data-aviso-proponer>
              {aviso}
            </p>
          )}
        </div>
      )}
      <div className="banco-dibujo">
        {portico}
        {/* (la sección de una pieza de acero o de madera, a la derecha, con su nombre) */}
        {!portico &&
          (deFabrica ? (
            ficha.geometria.tipo === "muros" && ficha.geometria.fabrica?.seccion && <CroquisFabrica s={ficha.geometria.fabrica.seccion} fk={ficha.geometria.fabrica.fk} />
          ) : sinLosa || deAcero ? null : (
            // Un clic en una barra, un cerco o su entrada de la leyenda lleva a su campo
            <div className="banco-croquis" data-editable={editable || undefined} onClick={editable ? (x) => llevar(rutasEn(x.currentTarget, x.clientX, x.clientY)) : undefined}>
              <Croquis ficha={ficha} armado={dibujado} activo={activo} grande {...(esfuerzos && tipo === "pilares" ? { esfuerzos } : {})} />
            </div>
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
        ) : deFabrica ? (
          <>
            <p className="nota" data-fabrica style={{ color: "var(--color-text-primary)" }}>
              {ficha.texto}. Un muro de fábrica no lleva armado: su espesor se cambia en Modelo; su resistencia, en el material; y el control y la ejecución, en los datos de la obra.
            </p>
            {ficha.datos.filter((d) => d.nombre === "Qué haría falta").map((d) => (
              <p key={d.nombre} className="msj warn mx-3.5 mb-2" data-haria-falta>
                {d.valor}
              </p>
            ))}
            <FormFabrica muro={ficha.pieza} />
          </>
        ) : deAcero ? (
          <>
            <ProbarSeccion p={prob} tipo={tipo} nombre={ficha.texto?.split(" · ")[0] ?? ficha.seccion ?? ""} dibujo={deMadera ? <CroquisMadera ficha={ficha} /> : prob?.actual ? <DibujoSeccion datos={prob.elegida?.datos ?? prob.actual.datos} /> : null} />
            {deMadera ? <FormMadera pieza={ficha.pieza} /> : <FormAcero pieza={ficha.pieza} />}
          </>
        ) : (
          <>
            <h4>{vano ? <>Armado del {ficha.parte}</> : "Armado"}</h4>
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
            {(ficha.geometria.tipo === "encepado" || ficha.geometria.tipo === "encepadoCorrido" || ficha.geometria.tipo === "micropilote") && <PosicionEncepado ficha={ficha} />}
            {ficha.geometria.tipo === "vigasCimentacion" && (
              <p className="nota" data-posicion-viga-cimentacion style={{ color: "var(--color-text-primary)" }}>
                <strong className="font-medium">{ficha.geometria.clase === "centradora" ? `Viga centradora de la zapata de ${ficha.geometria.apoyos[0]}` : "Viga de atado"}</strong> · {fmt(ficha.geometria.luz, 2)} m entre las caras de {tipo === "encepados" ? "la cimentación" : "las zapatas"} de {ficha.geometria.apoyos.join(" y ")}. Los pilares que une y si es centradora, en Modelo; aquí, su sección y su armado, corrido en toda la viga.
              </p>
            )}
            <fieldset disabled={bloqueado || !ed} className="contents">
              {vano && tipo === "vigas" ? <FormVano {...formulario} {...vano} /> : <FormArmado {...formulario} elegido={elegido} onElemento={onElemento} onQuitar={quitarElemento} />}
            </fieldset>
            <p className="nota">
              {bloqueado ? "Se está proponiendo el armado de la obra: se podrá cambiar al acabar." : "Se guarda solo. Lo que cambie queda con candado: «Proponer» lo respeta."}
              {deLosaConElementos ? " Un clic en el número de un refuerzo o de unos cercos lo elige en la planta: allí se estira por las asas de sus lados, se mueve por la del centro y Supr lo quita; «Añadir», en la barra, pone uno nuevo con dos clics." : ""}
            </p>
          </>
        )}
        {!noAplica && (tipo === "pilares" || tipo === "vigas" || tipo === "losas" || tipo === "muros") && (ficha.incendio || deMadera) && <FormIncendio pieza={ficha.pieza} />}
      </div>
      <div className="banco-comprobaciones" data-banco-comprobaciones data-cargando={cargando || undefined}>
        {!ficha.filas.length && cargando && <p className="nota">Comprobando…</p>}
        {ficha.incendio && <Incendio r={ficha.incendio} />}
        {ficha.filas.length > 0 && (
          <div>
            <h4>
              Comprobaciones{total.manda ? <small> · manda: {textoApp(total.manda.descripcion)}</small> : null}
            </h4>
            {ficha.pendientes.length > 0 &&
              !noAplica &&
              ficha.pendientes.map((x) => (
                <p key={x} className="msj warn">
                  Sin comprobar: {textoApp(x)}
                </p>
              ))}
            {/* Las de un muro son más de cien, y la tabla se mide al montarse: tras el dibujo y el formulario */}
            {/* (las de una sección a prueba no son las del proyecto: su desarrollo no se pide) */}
            <Justificar value={ficha === propia ? conQueJustificar : null}>
              {ficha.filas.length > 40 ? (
                <TrasPintar>
                  <TablaFilas ficha={ficha} ancha />
                </TrasPintar>
              ) : (
                <TablaFilas ficha={ficha} ancha />
              )}
            </Justificar>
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

/** Fase IN: el estado frente al fuego, en palabras y con su color. */
const NOMBRE_INCENDIO: Record<ResultadoIncendio["estado"], string> = { cumple: "Llega sola", protegida: "Protegida", "necesita-proteccion": "Proteger", "sin-comprobar": "Sin comprobar" };
const tonoIncendio = (r: ResultadoIncendio) => (r.estado === "cumple" || r.estado === "protegida" ? "ok" : "warn");

/** Fase IN: qué da de sí la pieza en un incendio, en una frase. Sus comprobaciones, con sus números, van en la tabla con las demás. */
function Incendio({ r }: { r: ResultadoIncendio }) {
  const tono = tonoIncendio(r);
  const de = r.origen === "obra" ? "toda la obra" : r.origen === "pieza" ? "esta pieza" : `la ${r.origen} ${r.nombre ?? ""}`;
  return (
    <div className={`msj ${tono}`} data-incendio={r.estado}>
      <strong className="font-medium">Incendio, R {r.exigida}</strong> <small>({de})</small>: {textoApp(r.texto)}.
      {r.proteccion && r.estado !== "protegida" && <small className="block">Con {r.proteccion}.</small>}
      {r.avisos?.map((a) => (
        <small key={a} className="block">
          {textoApp(a)}
        </small>
      ))}
    </div>
  );
}

/** Fase MD: la sección de una pieza de madera a escala y, si se le pide una R, lo que queda de ella tras el incendio. */
function CroquisMadera({ ficha }: { ficha: FichaComprobacion }) {
  const m = /^(\d+(?:,\d+)?) × (\d+(?:,\d+)?)/.exec(ficha.texto ?? "");
  if (!m) return <>{ficha.texto}</>;
  const [b, h] = [m[1]!, m[2]!].map((x) => Number(x.replace(",", "."))) as [number, number];
  const e = 110 / Math.max(b, h);
  const q = ficha.incendio?.residual;
  // Con tres caras al fuego, lo que se quema de canto es por abajo
  const tres = !!q && Math.abs(b - q.b - (h - q.h)) > 0.01;
  const [x0, y0] = [90 - (b * e) / 2, 10];
  const hay = !!q && q.b > 0 && q.h > 0;
  return (
    <figure className="m-0" data-croquis-madera>
      <svg role="img" aria-label={`Sección de ${ficha.texto}${hay ? `; tras ${ficha.incendio!.exigida} minutos de incendio quedan ${fmt(q.b, 0)} × ${fmt(q.h, 0)} mm` : ""}`} viewBox={`0 0 180 ${h * e + 34}`} style={{ width: 200, maxWidth: "100%", display: "block", margin: "0 auto" }}>
        <rect x={x0} y={y0} width={b * e} height={h * e} fill={q ? "#8a6d4b" : "#e2c79b"} fillOpacity={q ? 0.35 : 1} stroke="#8a5a2b" />
        {hay && <rect x={x0 + ((b - q.b) / 2) * e} y={tres ? y0 : y0 + ((h - q.h) / 2) * e} width={q.b * e} height={q.h * e} fill="#e2c79b" stroke="#8a5a2b" strokeDasharray="4 2" />}
        <text x={90} y={h * e + 28} textAnchor="middle" fontSize={11} fill="currentColor">
          {fmt(b, 0)} × {fmt(h, 0)} mm
        </text>
      </svg>
      {q && <figcaption className="nota text-center">{hay ? `Tras ${ficha.incendio!.exigida} min de incendio cuentan ${fmt(q.b, 0)} × ${fmt(q.h, 0)} mm` : `Tras ${ficha.incendio!.exigida} min de incendio no queda sección`}</figcaption>}
    </figure>
  );
}

/**
 * La ficha de una parte, en Propiedades: su estado, su armado en una línea, sus datos y todas las filas del
 * módulo. El armado se edita abajo, en el banco.
 *
 * Al pasar de una pieza a otra, la cabecera y el aprovechamiento de la nueva salen de la tabla, al momento;
 * lo que hay que pedir (`ficha`, null hasta que llega) deja a la vista lo de la anterior, atenuado y sin
 * poderse pulsar. Vaciarlo, o volver al resumen del tipo, hacía parpadear el panel en cada clic.
 */
function Ficha({ tipo, parte, ficha, anterior, cargando, editar }: { tipo: TipoComprobacion; parte: ParteComprobada; ficha: FichaComprobacion | null; anterior: FichaComprobacion | null; cargando: boolean; editar: () => void }) {
  const suya = ficha ?? parte;
  const e = estadoDe(suya);
  const total = mandaDe(suya);
  const noAplica = suya.origen === "no-aplica";
  const cuerpo = ficha ?? anterior;
  return (
    <>
      <Cabecera icono={TIPOS.find((t) => t.id === tipo)!.icono} tipo={nombreTipo(tipo, suya)} titulo={suya.pieza} mono detalle={noAplica ? suya.parte : [suya.parte, suya.seccion].filter(Boolean).join(" · ")}>
        <span className={`pill ${e.tono}`} data-estado-ficha>
          {e.texto}
        </span>
      </Cabecera>
      {!noAplica && (total.aprovechamiento !== null || total.manda?.incendio) && (
        <Cifras
          cifras={[
            {
              nombre: total.manda ? textoApp(total.manda.descripcion) : "Aprovechamiento",
              valor: aprov(total.aprovechamiento),
              pie: total.manda ? lugarDe(total.manda) : undefined,
              pista: `La comprobación que manda${total.manda ? ` (${total.manda.articulo})` : ""}: 1,00 es el límite`,
              ...(e.tono === "fail" ? { tono: "fail" as const } : (total.aprovechamiento ?? 1) > 0.9 ? { tono: "warn" as const } : {}),
            },
          ]}
        />
      )}
      {!noAplica &&
        suya.pendientes.map((x) => (
          <p key={x} className="msj warn">
            Sin comprobar: {textoApp(x)}
          </p>
        ))}
      {cuerpo ? (
        <div className="ficha-cuerpo" data-ficha={cuerpo.clave} data-llegando={!ficha || undefined} aria-busy={!ficha || undefined} inert={!ficha}>
          <CuerpoFicha tipo={tipo} ficha={cuerpo} cargando={cargando} editar={editar} />
        </div>
      ) : (
        <p className="nota">Comprobando…</p>
      )}
    </>
  );
}

function CuerpoFicha({ tipo, ficha, cargando, editar }: { tipo: TipoComprobacion; ficha: FichaComprobacion; cargando: boolean; editar: () => void }) {
  if (ficha.origen === "no-aplica")
    return (
      <>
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
  const deMadera = ficha.origen === "madera";
  const deFabrica = ficha.origen === "fabrica";
  const deAcero = ficha.origen === "acero" || deMadera || deFabrica;
  const dibujo = !deAcero && !(ficha.origen === "sin-armado");
  return (
    <>
      <Seccion titulo={deFabrica ? "Fábrica" : deMadera ? "Sección" : deAcero ? "Perfil" : "Armado"} valor={ficha.origen === "sin-armado" && tipo !== "punzonamiento" ? "sin armado" : ficha.origen === "sin-armadura" ? "sin armadura de punzonamiento" : undefined}>
        {/* El croquis ya dice sus barras en su pie; el de una losa las lleva en la tabla */}
        {dibujo && (
          // (de un pilar a otro, el dibujo cambia en su sitio; el de un muro, que es grande, se vuelve a dejar para después)
          <TrasPintar key={ficha.geometria.tipo === "muros" ? ficha.clave : ""}>
            <div className={tipo === "losas" ? "croquis-sin-pie" : undefined}>
              <Croquis ficha={ficha} armado={armado} activo={null} sinDespiece />
            </div>
          </TrasPintar>
        )}
        {deMadera && <CroquisMadera ficha={ficha} />}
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
          <button type="button" className="btn" onClick={editar} title={deFabrica ? "En el panel de abajo: la entrega de los forjados, si da al interior y todas sus comprobaciones" : deAcero ? "En el panel de abajo: probar otra sección, las longitudes entre arriostramientos y los coeficientes de pandeo de la pieza" : "Abajo, en «Armado»: el dibujo de la pieza a escala y su armado para cambiarlo"}>
            {deFabrica ? "Apoyo y comprobaciones" : deMadera ? "Sección, pandeo e incendio" : deAcero ? "Sección y pandeo" : "Editar el armado"}
          </button>
        </div>
      </Seccion>
      {ficha.incendio && (
        <Seccion titulo="Incendio" valor={`R ${ficha.incendio.exigida}`}>
          <div className="px-3.5 pb-2">
            <Incendio r={ficha.incendio} />
          </div>
        </Seccion>
      )}
      {/* UI2-29: aquí sólo la que manda y las que no cumplen; todas, con dónde y con qué combinación, en el banco de abajo */}
      <Seccion titulo="Comprobaciones" valor={cargando ? "…" : ficha.fallan ? `${ficha.fallan} no ${ficha.fallan === 1 ? "cumple" : "cumplen"}` : `${ficha.filas.length}`}>
        <TablaFilas key={ficha.clave} ficha={ficha} resumen />
        <div className="px-3.5 pb-2 pt-1">
          <button type="button" className="enlace" onClick={editar} title="En el panel de abajo: todas las comprobaciones con dónde y con qué combinación, junto al dibujo de la pieza">
            Ver las {ficha.filas.length} {deAcero ? "con sus esfuerzos" : "en «Armado»"}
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
const TODOS_LOS_TIPOS: readonly TipoComprobacion[] = ["pilares", "vigas", "losas", "punzonamiento", "muros", "escaleras", "zapatas", "encepados"];
/** Una propuesta que tarda más que esto abre sola la pestaña «Proceso» (una corta no hace parpadear el panel), ms. */
const ESPERA_PROCESO = 1200;
/** Las piezas sin propuesta que se listan una a una en el registro del proceso. */
const MAX_SIN_PROPUESTA = 300;

/** EP3: los encepados que con una viga de cimentación podrían ser de dos: sólo se sabe al proponer. */
const avisoConVigas = (d: DatosArmar): string => d.diagnosticos.filter((x) => x.codigo === "comprobacion/encepados-con-vigas").map((x) => textoApp(x.mensaje)).join(" ");

/** EP3: un pilar o un encepado pinchados («P1», «P1/E») son la fila de su encepado (EP4: un muro, la del corrido); una viga, la suya. */
const idDeEncepado = (id: string, a: ArmadoProyecto | undefined): string => (pilarDeEncepado(id) || muroDeEncepadoCorrido(id) ? id : a?.encepados?.[id] ? `${id}/E` : a?.encepadosCorridos?.[id] ? `${id}/EC` : id);

/** «3 zapatas y 1 viga»: las vigas de cimentación van en la misma pestaña, y no son zapatas. */
export function cuentaCimentacion(partes: readonly { clave: string; origen: string }[], uno = "zapata"): string {
  const cuentan = partes.filter((p) => p.origen !== "no-aplica" && p.clave !== PIEZA_MICROPILOTE);
  const vigas = cuentan.filter((p) => p.clave.startsWith("VC:")).length;
  const zapatas = cuentan.length - vigas;
  return [zapatas || !vigas ? plural(zapatas, uno) : "", vigas ? plural(vigas, "viga") : ""].filter(Boolean).join(" y ");
}

export function ModoComprobacion({
  automatico = true,
  espera = null,
  rearmar = false,
  onRearmar,
}: {
  /** §8.66: se ha pedido volver a armar toda la obra (menú «Calculado»): se pregunta aquí. */
  rearmar?: boolean;
  /** La petición ya se ha recogido. */
  onRearmar?: () => void;
  /** §8.14: proponer solo lo que no tiene armado (por defecto, sí). */
  automatico?: boolean;
  /** Sin el cálculo de esta versión del modelo, lo que se ve en su lugar. El cuadro de pilares (§8.60) sigue: sólo le faltan los aprovechamientos. */
  espera?: ReactNode;
}) {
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
  // Al entrar, el panel inferior abierto y sin maximizar (plegado o maximizado pasa desapercibido), a la
  // altura en que se dejó; sólo si era casi nada, a medio camino
  useEffect(() => {
    const pv = panVivo.current;
    // (tras «Usar y recalcular» no se ha salido de aquí: el panel sigue como estaba)
    if (recalculando.si) {
      window.setTimeout(() => (recalculando.si = false), 0);
      return;
    }
    const bajo = pv.alto <= ALTO_DOCK_MINIMIZADO;
    if (pv.dock && !pv.max && !bajo) return;
    pv.poner({ dock: true, max: false, ...(bajo ? { alto: altoMedioDock(window.innerHeight) } : {}) });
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
  const [verPilares, setVerPilares] = useState<VerPilares>(leerVerPilares);
  const enCuadro = modo === "pilares" && verPilares === "cuadro";
  // El cuadro va en el sitio de las vistas: con el panel de abajo maximizado no se vería (también al entrar en Pilares con él puesto)
  const quitarMaximizado = () => {
    if (panVivo.current.dock && panVivo.current.max) panVivo.current.poner({ max: false });
  };
  useEffect(() => {
    if (enCuadro) quitarMaximizado();
  }, [enCuadro]);
  // «Armado | Aprovechamiento» sólo donde cambia algo: la planta; en las losas, también el 3D; en los muros, las tres
  const vistas = useVistas();
  const [cara, setCara] = useState<CaraDibujada>("todas");
  /** Los casetones de los reticulares, de fondo del armado de las losas. */
  const [reticula, setReticula] = useState(true);
  // La armadura base: en la planta taparía los refuerzos; en el 3D es el armado de la losa
  const [base, setBase] = useState(false);
  const [base3D, setBase3D] = useState(true);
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
  /** §8.66: la pregunta de volver a armar toda la obra, abierta. */
  const [sustituirObra, setSustituirObra] = useState(rearmar);
  useEffect(() => {
    if (!rearmar) return;
    setSustituirObra(true);
    onRearmar?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- una vez por petición
  }, [rearmar]);
  /** Lo que ha hecho «Proponer» en la pieza del banco (§8.16): también si no cambia nada, y por qué. */
  const [avisoPieza, setAvisoPieza] = useState<{ clave: string; texto: string } | null>(null);
  const ed = proyecto.edicion;
  const entero = ed?.proyecto.armado;
  // El armado con el que se comprueba y se dibuja: con una propuesta en marcha, lo propuesto hasta ahora
  const vigente = enCurso?.armado ?? entero;
  const armado = useMemo(() => armadoDe(tipo, vigente), [tipo, vigente?.pilares, vigente?.vigas, vigente?.forjados, vigente?.punzonamiento, vigente?.placas, vigente?.zapatas, vigente?.vigasCimentacion, vigente?.zapatasCombinadas, vigente?.encepados, vigente?.encepadosCorridos, vigente?.micropilote, vigente?.muros, vigente?.zapatasCorridas, vigente?.acero, vigente?.madera, vigente?.fabrica, vigente?.incendio]); // eslint-disable-line react-hooks/exhaustive-deps -- sólo los bloques del tipo
  const activo = !proyecto.desactualizado && !espera;
  useEffect(() => {
    if (activo) return void window.setTimeout(() => (recalculando.si = false), 0);
    // Lo que dijo «Proponer» era del modelo de antes
    setPropuesta(null);
    setAvisoPieza(null);
  }, [activo]);
  /** El tipo que se mira se está proponiendo y aún no ha acabado: su tabla y su planta esperan (no se comprueba con el armado de antes). */
  const proponiendose = !!enCurso && enCurso.tipos.includes(tipo) && !enCurso.hechos.includes(tipo);
  // Los datos de armado de la obra (acero, recubrimiento, la mínima reducida…), como el armado: en cada pedido
  const claveDatos = JSON.stringify(ed?.proyecto.obra?.armado ?? {});
  const datosObra = useMemo(() => JSON.parse(claveDatos) as DatosArmado, [claveDatos]);
  // CO5: el terreno y el hormigón de las zapatas de la obra, igual: en cada pedido
  const obraVivo = ed?.proyecto.obra;
  const claveZapatas = JSON.stringify(obraZapatasDeObra(obraVivo));
  const obraZapatas = useMemo(() => JSON.parse(claveZapatas) as ObraZapatas, [claveZapatas]);
  const conQueProbar = useMemo<ConQueProbar>(() => ({ armado, datos: datosObra, obraZapatas }), [armado, datosObra, obraZapatas]);
  const sinTension = obraZapatas.terreno?.tensionAdmisible === undefined;
  // EP3: la obra con encepados lleva su pestaña; sin el terreno, no se proponen
  const conEncepados = idsEnEncepado(vigente).length > 0;
  // ES3: y la de las escaleras, si las hay
  const conEscaleras = !!ed?.proyecto.modelo.escaleras?.length;
  const tiposVistos = useMemo(() => (conEncepados || modo === "encepados" ? TIPOS : TIPOS_SIN_ENCEPADOS).filter((t) => t.id !== "escaleras" || conEscaleras), [conEncepados, modo, conEscaleras]);
  const sinTerreno = sinDatosMicropilotes(obraZapatas);
  const r = usePedido(proyecto.cliente, activo && !proponiendose ? { tipo: "comprobaciones", de: tipo, ...(armado ? { armado } : {}), datos: datosObra, obraZapatas } : null);
  const d = r.datos && r.datos.tipo === tipo ? r.datos : null;
  // (con todas las piezas de acero o de madera no hay armado que dibujar)
  // Los muros de ladrillo no se arman ni se comprueban como los de hormigón: van aparte
  const mezclados = tipo === "muros" && !!d && d.partes.some((p) => p.origen === "fabrica") && d.partes.some((p) => p.origen !== "fabrica");
  const sinArmado = !!d && d.partes.length > 0 && d.partes.every((p) => p.origen === "acero" || p.origen === "madera" || p.origen === "fabrica" || p.origen === "no-aplica") && tipo !== "punzonamiento";
  const en3D = vistas.vistas.slice(0, vistasDe(vistas.disposicion)).some((v) => v.tipo === "3d");
  const activa3D = vistas.vistas[vistas.activa]?.tipo === "3d";
  // El armado en 3D: las barras de la pestaña o las de toda la obra
  const [todaLaObra, setTodaLaObra] = useState(false);
  // Los nudos: con su pestaña abierta, el 3D lleva las barras de pilares y vigas donde caben
  const conNudos = !!modo && (tipo === "pilares" || tipo === "vigas") && !proponiendose;
  const enNudos = conNudos && pan.dock && pan.pestana === "nudos";
  const pn = usePedido(proyecto.cliente, activo && conNudos && (enNudos || (!!d && !sinArmado)) ? { tipo: "nudos", ...(vigente ? { armado: vigente } : {}), ...(obraVivo ? { obra: obraVivo } : {}), obraZapatas } : null);
  const [nudo, setNudo] = useState<string | null>(null);
  // (dar un nudo por resuelto no cambia ninguna barra: el 3D no se vuelve a pedir)
  const armado3D = vigente?.nudosResueltos ? { ...vigente, nudosResueltos: undefined } : vigente;
  const barras3D = !!modo && dibujo === "armado" && !proponiendose && (todaLaObra || enNudos || (!sinArmado && !!BARRAS_3D[tipo]));
  const conDibujo = !sinArmado && vistas.vistas.slice(0, vistasDe(vistas.disposicion)).some((v) => v.tipo === "planta" || modo === "muros" || (modo !== "encepados" && v.tipo === "3d"));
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
  // JU: con lo mismo que se ha comprobado; mientras se vuelve a comprobar, lo desplegado se queda como estaba
  const conQueJustificar = useMemo<ConQueJustificar>(() => (f.cargando || proponiendose ? null : { de: tipo, ...(armado ? { armado } : {}), datos: datosObra, obraZapatas }), [f.cargando, proponiendose, tipo, armado, datosObra, obraZapatas]);
  const fichaLlegada = f.datos && elegida && f.datos.clave === elegida.clave ? f.datos : null;
  const ficha = useMemo(() => fichaLlegada && fichaConCaras(fichaLlegada), [fichaLlegada]);

  // §8.13: el pórtico de la viga elegida, para su despiece. No depende del armado: se pide una vez por viga
  const pp = usePedido(proyecto.cliente, activo && tipo === "vigas" && elegida && !sinPortico(elegida) ? { tipo: "portico", viga: elegida.pieza, datos: datosObra } : null);
  const portico = tipo === "vigas" && elegida && pp.datos?.portico.vigas.some((v) => v.id === elegida.pieza) ? pp.datos : null;
  // §8.14: las envolventes de ELU de lo que se edita en el banco (el pórtico de la viga, el tramo del pilar), con él abierto
  const enBanco = pan.dock && pan.pestana === "armado";
  const pe = usePedido(
    proyecto.cliente,
    !activo || !elegida || !enBanco ? null : tipo === "vigas" ? (sinPortico(elegida) ? null : { tipo: "esfuerzos-portico", viga: elegida.pieza }) : tipo === "pilares" && elegida.planta ? { tipo: "esfuerzos-pilar", pilar: elegida.pieza, planta: elegida.planta } : null,
  );
  const esfuerzos = (tipo === "vigas" || tipo === "pilares") && elegida ? (pe.datos ?? null) : null;
  const [escrito, setEscrito] = useState<{ clave: string; armado: Record<string, unknown> | undefined } | null>(null);
  // Mientras llega, la de la pieza de antes (del mismo tipo)
  const deAntes = !fichaLlegada && elegida && f.cargando && f.datos && d?.partes.some((p) => p.clave === f.datos!.clave) ? f.datos : null;
  const fichaAnterior = useMemo(() => deAntes && fichaConCaras(deAntes), [deAntes]);
  const [activoFicha, setActivoFicha] = useState<string | null>(null);
  /** Las rutas de la barra pinchada en las secciones de un vano: el banco lleva a su campo. */
  const [irARutas, setIrARutas] = useState<string[] | null>(null);
  const vigasArmadas = vigente?.vigas;
  const armadosPortico = useMemo(() => {
    const r: Record<string, Partial<ArmadoVanoViga> | null | undefined> = {};
    for (const v of portico?.portico.vanos ?? []) r[v.clave] = escrito && escrito.clave === v.clave && v.clave === clave ? (escrito.armado as Partial<ArmadoVanoViga> | undefined) : vigasArmadas?.[v.viga]?.[v.vano] && conRefuerzos(vigasArmadas[v.viga]![v.vano]!);
    return r;
  }, [portico, vigasArmadas, escrito, clave]);

  // Lo elegido en las vistas: la primera parte de esa pieza que no cumple (o la primera). Un refuerzo
  // o una zona de cercos de una losa («L1/R3»), su losa
  const elegidoVista = elegidos[elegidos.length - 1];
  const elemento = tipo === "losas" && elegidoVista ? elementoDeId(elegidoVista) : null;
  // Una zapata pinchada («P1/Z») es la de su pilar
  const ultimo = elemento?.losa ?? (tipo === "zapatas" && elegidoVista ? (pilarDeZapata(elegidoVista) ?? elegidoVista) : tipo === "encepados" && elegidoVista ? idDeEncepado(elegidoVista, vigente) : elegidoVista);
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
        if (pan.pestana !== "avisos" && pan.pestana !== "nudos") pan.abrirPestana("armado");
      }
      return;
    }
    if ((elegida?.objeto ?? elegida?.pieza) === ultimo) return;
    const suyas = d.partes.filter((p) => (p.objeto ?? p.pieza) === ultimo);
    if (suyas.length) {
      // (en el punzonamiento, la unión de la planta que se mira: es la que se ha pinchado)
      setClave(((tipo === "punzonamiento" ? suyas.find((p) => p.planta === planta) : undefined) ?? suyas.find((p) => !p.cumple) ?? suyas[0]!).clave);
      // Elegida en una vista: su armado, abajo
      if (pan.pestana !== "avisos" && pan.pestana !== "nudos") pan.abrirPestana("armado");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sólo al cambiar lo elegido o la tabla
  }, [ultimo, d, modo]);

  // Los nudos: el del pilar elegido en una vista (en la planta que se mira, si lo hay en ella) o, de una viga, el peor de los suyos
  const nudosVistos = enNudos ? pn.datos?.nudos : undefined;
  useEffect(() => {
    if (!nudosVistos || !elegidoVista) return;
    const suyos = nudosVistos.filter((n) => n.pilar === elegidoVista || n.vigas.includes(elegidoVista));
    if (!suyos.length || suyos.some((n) => n.clave === nudo)) return;
    setNudo((suyos.find((n) => n.pilar === elegidoVista && n.planta === planta) ?? suyos.find((n) => n.estado !== "cabe") ?? suyos[0]!).clave);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- al cambiar lo elegido o los nudos
  }, [elegidoVista, nudosVistos]);
  const elegirNudo = (n: NudoVista) => {
    setNudo(n.clave);
    setElegidos([tipo === "vigas" ? n.vigas[0]! : n.pilar]);
    setPlanta(n.planta);
  };
  const resolverNudo = (n: NudoVista, si: boolean) => {
    if (!ed) return;
    const a = ed.proyecto.armado;
    const { [n.planta]: _, ...resto } = a?.nudosResueltos?.[n.pilar] ?? {};
    ed.editar({ op: "armado", armado: { ...a, nudosResueltos: { ...a?.nudosResueltos, [n.pilar]: si ? { ...resto, [n.planta]: { barras: n.barras } } : resto } } }, `${si ? "Resuelto" : "Volver a avisar de"} el nudo de ${n.pilar} en ${n.planta}`);
  };
  const verNudo = (n: NudoVista) => {
    // (sin elegir su pilar: resaltado, tapa los colores de las barras)
    setNudo(n.clave);
    setElegidos([]);
    setPlanta(n.planta);
    const lado = Math.max(...n.contorno.map((p) => Math.max(Math.abs(p[0]), Math.abs(p[1])))) / 1000 + 0.45;
    const [x, y, z] = n.centro;
    const caja: CajaSeccion = [x - lado, y - lado, z - 0.85, x + lado, y + lado, z + 0.3];
    vistas.irATipo("3d");
    // (la vista a la que lleva `irATipo`: la que ya sea un 3D o la activa)
    const otra = vistas.vistas.slice(0, vistasDe(vistas.disposicion)).findIndex((v) => v.tipo === "3d");
    const i = vistas.vistas[vistas.activa]!.tipo === "3d" || otra < 0 ? vistas.activa : otra;
    vistas.poner(i, { planta3d: null, filtro: { ...vistas.vistas[i]!.filtro, aislados: null, caja } });
    mirarCaja3D(caja);
  };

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
    // (el micropilote de la obra no es ningún objeto del dibujo)
    setElegidos(p.pieza === PIEZA_MICROPILOTE ? [] : [p.objeto ?? p.pieza]);
    // La planta de las vistas, la de la parte (la cabeza del tramo, la losa)
    if (p.planta) setPlanta(p.planta);
  };

  /** Pide el armado de las tablas y lo escribe en el proyecto (un paso de deshacer). `solo`: lo propone el programa al entrar; si no cambia nada, no escribe. */
  const proponer = async (tipos: readonly TipoComprobacion[], { cambio, ...o }: { soloSinArmado?: boolean; ids?: string[]; cambio?: CambioCantos }, etiqueta: string, solo = false) => {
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
          ...(entero ? { armado: cambio?.soltar ? sinCantosFijados(entero) : entero } : {}),
          datos: cambio ? conCantos(datosObra, cambio.valor) : datosObra,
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
        for (const y of datos.sinPropuesta.slice(0, MAX_SIN_PROPUESTA)) reg.anotar("aviso", `Sin propuesta · ${nombreClave(y.clave)}: ${textoApp(y.motivo).replace(/^sin propuesta: /, "")}`);
        if (datos.sinPropuesta.length > MAX_SIN_PROPUESTA) reg.anotar("aviso", `… y ${datos.sinPropuesta.length - MAX_SIN_PROPUESTA} más sin propuesta.`);
      }
      if (solo && JSON.stringify(datos.armado ?? {}) === JSON.stringify(entero ?? {})) return void reg?.acabar("fin", "Lo propuesto es lo que ya había: no se ha cambiado nada.");
      // Los cantos que se han pedido y las zapatas con ellos, en un paso de deshacer
      const escribir = { op: "armado", armado: datos.armado } as const;
      const ap = ed.editar(cambio ? { op: "lote", operaciones: [{ op: "obra", obra: { ...ed.proyecto.obra, armado: conCantos(datosObra, cambio.valor) } }, escribir] } : escribir, etiqueta);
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
      // §8.55: lo que ha puesto el usuario se respeta; si con ello no se llega, el motivo ya lo dice
      const suyas = gruposFijos(leerArmado(entero, tipo, fc), gruposArmado(fc.armado)).length;
      const suyasTexto = suyas ? ` ${suyas === 1 ? "Se ha respetado la armadura que ha fijado usted" : `Se han respetado las ${suyas} armaduras que ha fijado usted`}.` : "";
      const porLoSuyo = !!sin && /que ha puesto usted|lo que ha fijado usted/.test(sin.motivo);
      const motivo = sin ? textoApp(sin.motivo).replace(/^./, (l) => l.toUpperCase()) : "";
      const antes = JSON.stringify(entero ?? {});
      const despues = JSON.stringify(datos.armado ?? {});
      if (antes === despues) {
        if (porLoSuyo) return decir(`${motivo}. Cámbiela o suelte su candado y vuelva a proponer. No se ha cambiado nada.`);
        if (sin) return decir(`Sin propuesta: ${textoApp(sin.motivo).replace(/^sin propuesta: /, "")}.${tipo === "encepados" ? "" : " Hay que cambiar la sección, el canto o el material."}`);
        if (tipo === "punzonamiento") {
          const v = fc.datos.find((y) => y.nombre.startsWith("vEd / vRd,c"))?.valor;
          return decir(`No hace falta armadura de punzonamiento: ${fc.pieza} cumple sin ella${typeof v === "number" ? ` (vEd/vRd,c = ${fmt(v, 2)} ≤ 1)` : ""}. No se ha cambiado nada.`);
        }
        if (!fc.cumple) return decir(`Lo propuesto es lo que ya tiene, y no cumple${fc.manda ? ` «${textoApp(fc.manda.descripcion)}»` : ""}: las tablas no tienen nada que lo arregle${suyas ? " con lo que ha fijado usted" : ""}. No se ha cambiado nada; hay que ${suyas ? "soltar algún candado o " : ""}cambiar la sección, el canto o el material.`);
        return decir(suyas ? `No hay nada que cambiar.${suyasTexto}` : `Lo propuesto es lo que ya tiene: ${tipo === "vigas" ? "las corridas y los refuerzos de las tablas que cumplen con menos acero" : "el primer armado de las tablas con el que todo cumple"}. No se ha cambiado nada.`);
      }
      const ap = ed.editar({ op: "armado", armado: datos.armado }, `Armado propuesto: ${fc.pieza}`);
      if (!ap.ok) return decir(`El armado propuesto no se pudo escribir en el proyecto. ${ap.errores.slice(0, 2).map((y) => textoApp(y.mensaje)).join(" ")}`);
      decir(porLoSuyo ? `Propuesto lo demás. ${motivo}: cámbiela o suelte su candado. Se deshace con Ctrl+Z.` : sin ? `Propuesto lo que se ha podido; sin propuesta: ${textoApp(sin.motivo)}. Se deshace con Ctrl+Z.` : `${fc.pieza === PIEZA_MICROPILOTE ? "Propuestos el micropilote de la obra y los encepados" : `Armado propuesto en ${fc.pieza}`}: ${suyas ? "lo demás, con las tablas y contando con lo suyo" : tipo === "vigas" ? "las corridas y los refuerzos de las tablas que cumplen con menos acero" : tipo === "encepados" ? "el de menos micropilotes y menos hormigón que cumple" : "el primero de las tablas con el que todo cumple"}.${suyasTexto}${avisoConVigas(datos) ? ` ${avisoConVigas(datos)}` : ""} Se deshace con Ctrl+Z.`);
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
  // (el micropilote de la obra no es un encepado más)
  const cuentas = cuentasEstado((d?.partes ?? []).filter((p) => p.clave !== PIEZA_MICROPILOTE));
  // EP3: los encepados y su terreno no entran en la huella: los puestos después (o el terreno, al llegar) también se proponen
  const marca = (t: TipoComprobacion) => `${huella}/${t}${t === "encepados" ? `/${sinTerreno ? "sin" : "con"}/${idsEnEncepado(entero).sort().join(",")}` : ""}`;
  const propon = useRef(proponer);
  propon.current = proponer;
  useEffect(() => {
    // (con la pregunta de volver a armarlo todo abierta, se espera a lo que se conteste)
    if (!automatico || !activo || !ed || !proyecto.cliente || !d || ocupado || sustituirObra) return;
    if (yaPropuesto(proyecto.fuente, marca(tipo))) return;
    marcarPropuesto(proyecto.fuente, marca(tipo));
    if (!faltan) return;
    // Lo que ya se propuso en este cálculo (y quizá se ha quitado) no se repite
    const nuevos = tiposObra.filter((t) => t === tipo || !yaPropuesto(proyecto.fuente, marca(t)));
    marcarPropuesto(proyecto.fuente, ...TODOS_LOS_TIPOS.map(marca));
    if (!nuevos.length) return;
    void propon.current(nuevos, { soloSinArmado: true }, PROPUESTA_SOLA, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- al llegar la tabla de un tipo
  }, [automatico, activo, d, tipo, huella, faltan, ocupado, sustituirObra]);

  /** Los tipos de «toda la obra»: sin la tensión admisible del terreno, sin las zapatas (no se pueden proponer). */
  const tiposObra = TODOS_LOS_TIPOS.filter((t) => (t !== "escaleras" || conEscaleras) && (t !== "zapatas" || !sinTension) && (t !== "encepados" || (conEncepados && !sinTerreno)));
  const [uno, varios] = PARTE[tipo];
  const cimentacion = tipo === "zapatas" || tipo === "encepados";
  /** Lo del terreno que falta para esta pestaña. */
  const faltanDatos = tipo === "encepados" ? sinTerreno : tipo === "zapatas" && sinTension;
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
  const aplicarCantos = (valor: Cantos | undefined, soltar: boolean) => void proponer(["zapatas"], { cambio: { valor, soltar } }, "Cantos de las zapatas");
  const proponerObra = () => void proponer(tiposObra, { soloSinArmado: true }, "Armado propuesto: lo que falta en la obra");
  const rearmarObra = () => {
    // Es la propuesta de este cálculo: al acabar, el programa no propone otra vez por su cuenta lo que falte
    marcarPropuesto(proyecto.fuente, ...TODOS_LOS_TIPOS.map(marca));
    void proponer(tiposObra, {}, "Armado propuesto: toda la obra");
  };
  const proponerTodo = () => void proponer([tipo], {}, `Armado propuesto: ${nombreTipo}`);
  /** CO6-b: «Todo» pregunta antes de sustituir el armado que ya tengan (escrito a mano o propuesto antes). */
  const pedirTodo = () => {
    const ya = d?.partes.filter((p) => p.origen === "proyecto").length ?? 0;
    if (ya) setSustituir(ya);
    else proponerTodo();
  };
  // IN-b: con alguna R pedida, hasta dónde llega cada una, en su columna
  const conIncendio = !!d?.partes.some((p) => p.incendio);
  const partes = useMemo(() => {
    if (!d) return [];
    if (!peores) return d.partes;
    const peso = (p: ParteComprobada) => (p.cumple ? 0 : 1e9) + (mandaDe(p).aprovechamiento ?? 1e6);
    return [...d.partes].sort((a, b) => peso(b) - peso(a));
  }, [d, peores]);

  const pilaresZapatas = useMemo(() => new Set(tipo === "zapatas" ? (d?.partes ?? []).map((p) => p.pieza) : []), [d, tipo]);
  /** Desde la barra: con la tabla delante, que es donde se dice lo propuesto (el cuadro de pilares lo dice en el suyo). */
  const desdeBarra = (f: () => void) => () => {
    if (!enCuadro) pan.abrirPestana("tabla");
    f();
  };
  // §8.65: volver a proponer, a la vista desde cualquier pestaña. El botón no cambia de ancho mientras se
  // propone: con «Proponiendo…» aquí, la barra se recolocaba y la vista parpadeaba (§8.16)
  const menuProponer = !sinArmado && (
    <>
      {modo && <Separador />}
      <MenuFlotante
        etiqueta="Proponer armado"
        boton={({ abierto, alternar, ref }) => (
          <button ref={ref} type="button" className="herr" data-on={abierto} data-menu-proponer aria-haspopup="menu" aria-expanded={abierto} aria-label="Proponer armado" disabled={!ed || ocupado || !activo} title="Proponer armado: volver a pedir el de las tablas, por ejemplo tras cambiar el terreno o un material" onClick={alternar}>
            <Wand2 size={20} strokeWidth={1.6} />
            <span>
              Proponer <ChevronDown size={11} className="inline" aria-hidden="true" />
            </span>
          </button>
        )}
      >
        {modo && (
          <>
            <button type="button" disabled={faltanDatos} title={faltanDatos ? "Faltan los datos del terreno, en Datos de la obra" : "De nuevo desde cero: sustituye lo que tengan (lo pregunta antes) y respeta lo que ha fijado usted"} onClick={desdeBarra(pedirTodo)}>
              {TODO_EL_TIPO[tipo]}
            </button>
            <button type="button" disabled={faltanDatos} title={faltanDatos ? "Faltan los datos del terreno, en Datos de la obra" : "Lo ya armado se queda"} onClick={desdeBarra(proponerFalta)}>
              Sólo lo que falta en {nombreTipo}
            </button>
            {tipo === "zapatas" && (
              <button type="button" disabled={faltanDatos} title="Cuántos cantos distintos llevan las zapatas de la obra, o cuáles: se eligen encima de la tabla" onClick={desdeBarra(() => window.setTimeout(() => document.getElementById("cantos-zapatas")?.focus(), 50))}>
                Cantos de las zapatas…
              </button>
            )}
          </>
        )}
        <button type="button" title="Lo ya armado se queda" onClick={desdeBarra(proponerObra)}>
          Lo que falta en toda la obra
        </button>
        <button type="button" title="De nuevo desde cero, en todas las piezas (lo pregunta antes); respeta lo que ha fijado usted" onClick={() => setSustituirObra(true)}>
          Volver a armar toda la obra…
        </button>
      </MenuFlotante>
    </>
  );

  const herramientas = (
    <>
      <div role="group" aria-label="Qué se comprueba" className="flex items-stretch">
        {tiposVistos.map((t) => (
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
      {modo === "pilares" && (
        <Segmentado
          etiqueta="Ver"
          opciones={VER_PILARES}
          valor={verPilares}
          onCambio={(v) => {
            setVerPilares(v);
            quitarMaximizado();
            try {
              localStorage.setItem(CLAVE_VER_PILARES, v);
            } catch {
              // Sin localStorage, vale mientras no se salga
            }
          }}
        />
      )}
      {modo && conDibujo && !enCuadro && <Segmentado etiqueta="Dibujo" opciones={DIBUJOS} valor={dibujo} onCambio={setDibujo} />}
      {modo && en3D && dibujo === "armado" && !enCuadro && <Segmentado etiqueta="En 3D" opciones={EN_3D} valor={todaLaObra ? "obra" : "pestana"} onCambio={(v) => setTodaLaObra(v === "obra")} />}
      {tipo === "losas" && dibujo === "armado" && <Segmentado etiqueta="Se ve" opciones={CARAS} valor={cara} onCambio={setCara} />}
      {tipo === "losas" && dibujo === "armado" && <Segmentado etiqueta="Base" opciones={BASE} valor={(activa3D ? base3D : base) ? "si" : "no"} onCambio={(v) => (activa3D ? setBase3D : setBase)(v === "si")} />}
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
      {menuProponer}
      {!enCuadro && (
        <>
          <Separador />
          <BarraVistas />
        </>
      )}
    </>
  );

  // Lo mismo que el menú «Proponer» de la barra, encima de la tabla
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
        onClick={proponerObra}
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
                .map((x) => `${nombreClave(x.clave)} (${textoApp(x.motivo).replace(/^sin propuesta: /, "")})`)
                .join("; ")}
              {propuesta.datos!.sinPropuesta.length > 8 ? `; y ${propuesta.datos!.sinPropuesta.length - 8} más` : ""}.
            </span>
          )}{" "}
          {avisoConVigas(propuesta.datos!) && <span data-con-vigas>{avisoConVigas(propuesta.datos!)} </span>}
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
          {tiposVistos.map((t) => (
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
      <p className="nota">{proponiendose ? `El armado de ${tipo === "punzonamiento" ? "punzonamiento" : `${tipo === "pilares" || tipo === "muros" || tipo === "encepados" ? "los" : "las"} ${nombreTipo}`} se está proponiendo: su tabla sale en cuanto acabe. Lo ya propuesto se puede ir viendo en las otras pestañas.` : avances ? "Comprobando: en un edificio grande, la primera vez tarda." : "Comprobando…"}</p>
    </>
  ) : (
    <Seccion
      titulo={TIPOS.find((t) => t.id === tipo)!.nombre}
      valor={
        <span data-resumen-comprobacion>
          {cimentacion ? (
            // La pestaña lleva también las vigas de cimentación, y sin la tensión del terreno no hay nada comprobado: «0 de 4 zapatas cumplen» decía que fallaban
            `${cuentaCimentacion(d.partes, uno)}${d.resumen.partes > d.resumen.sinArmado ? ` · ${d.resumen.cumplen - cuentas.sinProteger} ${d.resumen.cumplen - cuentas.sinProteger === 1 ? "cumple" : "cumplen"}` : ""}`
          ) : (
            <>
              {d.resumen.cumplen - cuentas.sinProteger} de {plural(d.resumen.partes, uno, varios)} cumplen
            </>
          )}
          {textoCuentas(cuentas) ? ` · ${textoCuentas(cuentas)}` : ""}
          {d.resumen.sinArmado ? (faltanDatos ? ` · ${plural(d.resumen.sinArmado, "pendiente")} de los datos del terreno` : ` · ${d.resumen.sinArmado} sin armado`) : ""}
          {d.resumen.noAplica ? ` · ${d.resumen.noAplica} no se comprueban` : ""}
          {r.cargando ? " · comprobando…" : ""}
        </span>
      }
    >
      {/* (si todo lo de la pestaña es de acero o de madera, no hay armado que proponer) */}
      {!sinArmado && barraProponer}
      {tipo === "zapatas" && !sinTension && d.partes.length > 0 && <CantosZapatas armado={vigente} ids={pilaresZapatas} valor={datosObra.cantosZapatas} ocupado={!ed || ocupado || !activo} onAplicar={aplicarCantos} />}
      {irACimentacion && (
        <p className="nota" data-ir-cimentacion>
          La planta a la vista no es la de la cimentación.{" "}
          <button type="button" className="enlace" onClick={() => setPlanta(irACimentacion)}>
            Ir a {irACimentacion}
          </button>
        </p>
      )}
      {tipo === "encepados" && sinTerreno && <FaltaTerreno />}
      {tipo === "zapatas" && sinTension && (
        <div className="msj warn" data-sin-tension>
          Falta la tensión admisible del terreno (del estudio geotécnico): sin ella, las zapatas no se comprueban frente al terreno ni se proponen.{" "}
          <button type="button" className="btn" style={{ height: 24 }} onClick={() => abrirGestor({ coleccion: "obra" })} title="Datos de la obra: el terreno">
            Datos de la obra
          </button>
        </div>
      )}
      {tipo === "zapatas" && avisoTension(obraZapatas.terreno?.tensionAdmisible) && (
        <div className="msj warn" data-tension-baja>
          {avisoTension(obraZapatas.terreno?.tensionAdmisible)}{" "}
          <button type="button" className="btn" style={{ height: 24 }} onClick={() => abrirGestor({ coleccion: "obra" })} title="Datos de la obra: el terreno">
            Datos de la obra
          </button>
        </div>
      )}
      {avances}
      {proponiendose && <p className="nota">El armado de esta pestaña se está proponiendo: la tabla es la de antes, y se pone al día en cuanto acabe.</p>}
      {resumenPropuesta}
      {d.partes.length === 0 ? (
        <p className="nota">{tipo === "punzonamiento" ? "Ninguna losa pasa carga a un pilar por su huella ni a la punta de un muro (los pilares van dentro del ancho de sus vigas, o no hay losas)." : `No hay ${varios} que comprobar.`}</p>
      ) : (
        <>
          {(mezclados
            ? [
                { titulo: "De hormigón", fabrica: false, partes: partes.filter((p) => p.origen !== "fabrica") },
                { titulo: "De fábrica", fabrica: true, partes: partes.filter((p) => p.origen === "fabrica") },
              ]
            : [{ titulo: "", fabrica: false, partes }]
          ).map((g) => (
            <Fragment key={g.titulo}>
              {g.titulo && <p className="campo-grupo" data-grupo-muros>{g.titulo}</p>}
              <TablaEnColumnas>
                <table className="tb" data-tabla-comprobacion>
                  <thead>
                    <tr>
                      <th>{tipo === "vigas" ? "Viga" : tipo === "losas" ? "Losa" : tipo === "muros" ? "Muro" : tipo === "escaleras" ? "Escalera" : cimentacion || tipo === "punzonamiento" ? "Pieza" : "Pilar"}</th>
                      <th className="txt">{tipo === "losas" || cimentacion ? "Tipo" : tipo === "punzonamiento" ? "Planta · losa" : tipo === "vigas" ? "Vano" : tipo === "muros" || tipo === "escaleras" ? "Plantas" : "Tramo"}</th>
                      {tipo !== "punzonamiento" && <th className="izq">{tipo === "losas" || cimentacion ? "Planta" : "Sección"}</th>}
                      <th className="txt">{sinArmado || g.fabrica ? "Material" : "Armado"}</th>
                      <th>Aprov.</th>
                      <th className="txt">Manda</th>
                      {conIncendio && <th className="txt">Incendio</th>}
                      <th>Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.partes.map((p) => {
                      const e = estadoDe(p);
                      const { aprovechamiento, manda } = mandaDe(p);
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
                          {tipo !== "punzonamiento" && <td className="izq">{(tipo === "losas" || cimentacion ? p.planta : p.seccion) ?? "—"}</td>}
                          {/* «no se comprueba» ya lo dice su estado */}
                          <td className="txt">{p.origen === "no-aplica" ? "—" : (p.texto ?? "—")}</td>
                          <td className={e.tono === "fail" ? "f" : e.tono === "warn" ? "w" : undefined}>{aprov(aprovechamiento)}</td>
                          <td className="txt manda" title={!manda && p.origen === "no-aplica" && p.pendientes[0] ? textoApp(p.pendientes[0]) : undefined}>
                            {manda ? textoApp(manda.descripcion) : p.pendientes[0] ? (p.origen === "no-aplica" ? motivoCorto(textoApp(p.pendientes[0])) : textoApp(p.pendientes[0])) : "—"}
                            {manda && <small>{lugarDe(manda)}</small>}
                          </td>
                          {conIncendio && (
                            <td className="txt" title={p.incendio ? textoApp(p.incendio.texto) : undefined}>
                              {p.incendio ? (
                                <>
                                  <span className={`pill ${tonoIncendio(p.incendio)}`}>{NOMBRE_INCENDIO[p.incendio.estado]}</span>
                                  <small>
                                    R {p.incendio.exigida}
                                    {p.incendio.llega !== undefined && p.incendio.estado === "necesita-proteccion" ? (p.incendio.llega > 0 ? ` · llega a R ${p.incendio.llega}` : ` · no llega a R ${p.incendio.acero ? 30 : 15}`) : ""}
                                  </small>
                                </>
                              ) : (
                                "—"
                              )}
                            </td>
                          )}
                          <td>
                            <span className={`pill ${e.tono}`}>{e.texto}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </TablaEnColumnas>
            </Fragment>
          ))}
          <p className="nota">
            <label className="mr-3 inline-flex items-center gap-1.5">
              <input type="checkbox" checked={peores} onChange={(x) => setPeores(x.target.checked)} /> Los peores, primero
            </label>
            Doble clic en una fila abre su armado. Aprov.: el de la comprobación que manda (la que no cumple, si la hay; si no, la de agotamiento más alta).{" "}
            {tipo === "encepados"
              ? `Con acero B${d.datos.fyk} y recubrimiento de ${d.datos.recubrimientoZapatas} mm: los datos de la obra. Todo, con las cargas mayoradas. Los encepados no entran en el cálculo (la base del pilar o del muro va fija): cambiarlos no recalcula.`
              : tipo === "zapatas"
              ? `Con acero B${d.datos.fyk}, recubrimiento de ${d.datos.recubrimientoZapatas} mm y ${sinTension ? "sin la tensión admisible del terreno" : `el terreno a ${fmt(obraZapatas.terreno!.tensionAdmisible!, 0)} kPa`}: los datos de la obra. ${proyecto.estado?.cimentacionEnCalculo ? `Las zapatas y sus vigas van en el cálculo, sobre el terreno con un balasto de ${fmt(proyecto.estado.cimentacionEnCalculo.balasto, 0)} kN/m³: la presión es la del cálculo, y cambiar sus medidas pide recalcular (el armado, no).` : "La zapata no entra en el cálculo (la base del pilar o del muro va empotrada): cambiarla no recalcula."}`
              : `Con acero B${d.datos.fyk}, recubrimiento de ${d.datos.recubrimiento} mm hasta el cerco, φef = ${fmt(d.datos.phiEf, 1)}, exposición ${d.datos.exposicion} y flecha activa L/${d.datos.flechaActiva}: los datos de la obra. El armado no entra en el cálculo: cambiarlo no recalcula.`}
          </p>
        </>
      )}
    </Seccion>
  );

  /** Una misma armadura en varios vanos (una barra corrida, los dos lados de un apoyo), en un paso. */
  const escribirEnVanos = (ds: readonly DestinoVano[], valor: object | null, que: string): string | null => {
    if (!ed) return "El proyecto no se puede editar.";
    const x = ed.editar({ op: "armado", armado: ponerEnVanos(ed.proyecto.armado, ds, valor) }, `Armado de ${ds.map((y) => y.clave).join(", ")}: ${que}`);
    return x.ok ? null : x.errores.map((y) => textoApp(y.mensaje)).join(" ");
  };
  const fijarEnVanos = (ds: readonly DestinoVano[], si: boolean) => {
    if (!ed) return;
    let a = ed.proyecto.armado;
    for (const y of ds) a = ponerEnVanos(a, [y], (leerArmado(a, "vigas", { pieza: y.viga, clave: y.clave })?.[y.ruta] as object | undefined) ?? null, si);
    ed.editar({ op: "armado", armado: a ?? {} }, `${si ? "Fijar" : "Soltar"} una armadura de ${ds.map((y) => y.clave).join(", ")}`);
  };
  const estadosPortico = useMemo(() => {
    const r: Record<string, EstadoVano> = {};
    if (tipo === "vigas") for (const x of d?.partes ?? []) r[x.clave] = { ...estadoDe(x), aprovechamiento: mandaDe(x).aprovechamiento };
    return r;
  }, [d, tipo]);
  const panelPortico = tipo !== "vigas" || !elegida || sinPortico(elegida) ? null : pp.diagnosticos ? (
    <p className="msj fail">{pp.diagnosticos.map((x) => textoApp(x.mensaje)).join(" ")}</p>
  ) : !portico ? (
    <p className="nota">Preparando el pórtico…</p>
  ) : (
    <DespiecePortico
      esfuerzos={esfuerzos}
      datos={portico}
      soloEsfuerzos={portico.portico.vanos.every((v) => v.material !== undefined)}
      armados={armadosPortico}
      estados={estadosPortico}
      elegida={clave}
      activo={activoFicha}
      onVano={(c) => {
        const x = d?.partes.find((y) => y.clave === c);
        if (x) elegir(x);
      }}
      onRutas={setIrARutas}
      {...(ed && !enCurso ? { onEscribir: escribirEnVanos, onFijar: (ds: readonly DestinoVano[], si: boolean) => fijarEnVanos(ds, si) } : {})}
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
        estados={{ [ficha.clave]: { ...estadoDe(ficha), aprovechamiento: mandaDe(ficha).aprovechamiento } }}
        elegida={ficha.clave}
        activo={activoFicha?.startsWith("armado.") ? activoFicha.slice(7) : activoFicha}
      />
    ) : null;

  // Los de los nudos no bloquean nada: se suman a los avisos y llevan a su pestaña
  const deNudos = (conNudos && !sinArmado && pn.datos?.avisos) || [];
  const diagnosticos = [...(d?.diagnosticos ?? []), ...deNudos];
  const irANudos = (
    <button type="button" className="enlace mr-3 text-[12px]" onClick={() => pan.abrirPestana("nudos")}>
      Ver los nudos
    </button>
  );
  const avisos = !modo ? <Vacio titulo="Elija una pieza">Los avisos son los de lo que se comprueba: elija una pieza o el tipo, en la barra.</Vacio> : d && diagnosticos.length > 0 ? <ListaDiagnosticos ds={diagnosticos} onObjeto={(id) => setElegidos([id])} acciones={{ "nudo/no-caben": irANudos, "nudo/viga-por-dentro": irANudos }} /> : <Vacio titulo="Sin avisos" />;

  // §8.68: las flechas del banco. En las vigas, de pórtico en pórtico, con el número de los planos; en lo demás, de fila en fila de la tabla
  const paradas = useMemo(() => (d ? paradasDe(d.partes, d.porticos) : []), [d]);
  const parada = elegida ? paradas.findIndex((x) => x.claves.includes(elegida.clave)) : -1;
  const pasos: PasosBanco | null =
    parada < 0 || !d || paradas.length < 2
      ? null
      : {
          sitio: paradas[parada]!.sitio,
          anterior: paradas[parada - 1]?.nombre ?? null,
          siguiente: paradas[parada + 1]?.nombre ?? null,
          ir: (paso) => {
            const x = paradas[parada + paso];
            const p = x && d.partes.find((y) => y.clave === parteDeParada(x, d.partes));
            if (p) elegir(p);
          },
        };

  // Al pasar de un vano a otro del pórtico, el banco no espera a la comprobación: su armado ya se sabe
  const fichaBanco: FichaComprobacion | null = ficha ?? (elegida && portico && elegida.origen !== "acero" ? { ...elegida, filas: [], datos: [], pendientes: [], armado: { tipo: "vigas" }, geometria: { tipo: "vigas", luz: 0, apoyos: [null, null] }, recubrimiento: d?.datos.recubrimiento ?? 30 } as unknown as FichaComprobacion : null);
  const vanoDelBanco = elegida && portico ? portico.portico.vanos.find((v) => v.clave === elegida.clave) : undefined;
  const nombreApoyo = (i: number | null) => (i === null ? null : portico!.portico.apoyos[i]!.objeto);
  const vanoBanco = vanoDelBanco ? { apoyos: [nombreApoyo(vanoDelBanco.apoyos[0]), nombreApoyo(vanoDelBanco.apoyos[1])] as const, invertida: vanoDelBanco.invertida } : null;
  const banco = !activo ? (
    <div className="p-3">
      <AvisoDesactualizado que="este armado" />
    </div>
  ) : !modo ? (
    <Vacio titulo="Nada elegido">Elija un pilar, una viga o una losa en la planta o en el 3D: aquí se dibuja a escala y se cambia su armado.</Vacio>
  ) : !elegida ? (
    <Vacio titulo={`Elija ${uno === "losa" || uno === "zapata" || uno === "escalera" ? `una ${uno}` : `un ${uno === "unión" ? "pilar o la punta de un muro" : uno}`} en la planta o en la tabla`}>
      Aquí se dibuja a escala{tipo === "vigas" ? ", con el despiece de su pórtico (la alineación entera de la que forma parte)," : ""} y se {sinArmado ? "prueban otras secciones" : "cambia su armado"}.
    </Vacio>
  ) : !fichaBanco ? (
    // (las flechas siguen en su sitio mientras llega la ficha: se puede pasar de largo)
    <>
      <header className="banco-cabecera">
        <TituloBanco pasos={pasos}>
          {elegida.pieza} · {elegida.parte}
        </TituloBanco>
      </header>
      <p className="nota">{f.diagnosticos ? f.diagnosticos.map((x) => textoApp(x.mensaje)).join(" ") : "Comprobando…"}</p>
    </>
  ) : (
    <BancoArmado
      // (los vanos de un pórtico, en el mismo banco: el dibujo y lo que se edita en él siguen al pasar de uno a otro)
      key={portico ? `vigas/${portico.portico.id}` : `${tipo}/${fichaBanco.clave}`}
      tipo={tipo}
      ficha={fichaBanco}
      pasos={pasos}
      cargando={f.cargando || !ficha}
      vano={vanoBanco}
      vigente={vigente}
      probar={conQueProbar}
      bloqueado={!!enCurso}
      irA={irARutas}
      ocupado={ocupado}
      elegido={elemento && elemento.losa === fichaBanco.pieza ? elemento : null}
      onElemento={(x) => setElegidos([idElemento(fichaBanco.pieza, x)])}
      alQuitar={() => setElegidos([fichaBanco.pieza])}
      {...(esfuerzos ? { esfuerzos } : {})}
      {...(tipo === "vigas" || gCim ? { alDibujar: (c: string, a: Record<string, unknown> | undefined) => setEscrito({ clave: c, armado: a }), alActivar: setActivoFicha, portico: gCim ? panelCim : panelPortico } : {})}
      aviso={avisoPieza?.clave === fichaBanco.clave ? avisoPieza.texto : null}
      proponer={() => void (ficha && proponerPieza(ficha))}
    />
  );

  const justas = (d?.partes ?? []).map((p) => ({ ...p, ...mandaDe(p), entera: p })).filter((p) => p.aprovechamiento !== null && Number.isFinite(p.aprovechamiento)).sort((a, b) => b.aprovechamiento! - a.aprovechamiento!).slice(0, 6);
  const propiedades = !modo ? (
    <>
      <Cabecera icono={IcComprobacion} tipo="Comprobación" titulo="Elija una pieza" detalle="En la planta, en el alzado o en el 3D" />
      <p className="nota">Un clic en un pilar, una viga o una losa abre su comprobación. Con un tipo elegido en la barra sólo se eligen sus piezas; otro clic en él lo suelta.</p>
    </>
  ) : elegida && !f.diagnosticos ? (
      <Ficha key={tipo} tipo={tipo} parte={elegida} ficha={ficha} anterior={fichaAnterior} cargando={f.cargando} editar={() => pan.abrirPestana("armado")} />
    ) : (
      <>
        <Cabecera icono={TIPOS.find((t) => t.id === tipo)!.icono} tipo="Comprobación" titulo={TIPOS.find((t) => t.id === tipo)!.nombre} detalle={TIPOS.find((t) => t.id === tipo)!.title} />
        {d && (
          <Seccion titulo="Estado" valor={cimentacion ? cuentaCimentacion(d.partes, uno) : plural(d.resumen.partes, uno, varios)}>
            <BarraEstados
              partes={[
                { nombre: "Cumplen", n: cuentas.cumplen, tono: "ok" },
                { nombre: "No cumplen", n: cuentas.noCumplen, tono: "fail" },
                { nombre: "Sin comprobar", n: cuentas.sinComprobar, tono: "warn" },
                { nombre: "Necesitan protección", n: cuentas.sinProteger, tono: "warn" },
                { nombre: faltanDatos ? "Faltan datos del terreno" : "Sin armado", n: cuentas.sinArmado, tono: "neu" },
                { nombre: "No se comprueban", n: cuentas.noAplica, tono: "neu" },
              ]}
            />
          </Seccion>
        )}
        {conIncendio && (
          <Seccion titulo="Incendio">
            <BarraEstados
              partes={(["cumple", "protegida", "necesita-proteccion", "sin-comprobar"] as const).map((e) => ({
                nombre: { cumple: "Llegan solas", protegida: "Protegidas", "necesita-proteccion": "Necesitan protección", "sin-comprobar": "Sin comprobar" }[e],
                n: (d?.partes ?? []).filter((p) => p.incendio?.estado === e).length,
                tono: e === "cumple" || e === "protegida" ? "ok" : e === "necesita-proteccion" ? "warn" : "neu",
              }))}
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
                nombre: tipo === "losas" || tipo === "muros" || tipo === "escaleras" || cimentacion ? p.pieza : <>{p.pieza} <i>{corta(p.parte)}</i></>,
                alPulsar: () => elegir(p.entera),
                pista: `${p.parte}${p.manda ? `: ${textoApp(p.manda.descripcion)}` : ""}`,
                v: p.aprovechamiento!,
                texto: aprov(p.aprovechamiento),
                tono: estadoDe(p.entera).tono === "fail" ? "fail" : p.aprovechamiento! > 0.9 ? "warn" : "ok",
              }))}
            />
          </Seccion>
        )}
        <p className="nota">{elegida ? f.diagnosticos?.map((x) => textoApp(x.mensaje)).join(" ") : `Elija ${uno === "losa" || uno === "zapata" || uno === "escalera" ? `una ${uno}` : `un ${uno === "unión" ? "pilar o la punta de un muro" : uno}`} en la vista o en la tabla.`}</p>
        <ComoSeLee etiqueta="De dónde sale el armado">
          <p>Viene propuesto: el primero de las tablas con el que todo cumple. Se cambia abajo, en «Armado», y «Proponer armado» lo vuelve a pedir.</p>
        </ComoSeLee>
      </>
    );

  // §8.60: el cuadro de pilares, en el sitio de las vistas
  const escribirCuadro = (o: Operacion, etiqueta: string): string | null => {
    if (!ed) return "El proyecto no se puede editar.";
    setPropuesta(null);
    const x = ed.editar(o, etiqueta);
    return x.ok ? null : x.errores.map((y) => textoApp(y.mensaje)).join(" ");
  };
  /** Lo que ha hecho «Proponer» desde el cuadro, en una línea (lo que propone el programa al entrar está encima de la tabla). */
  const notaCuadro = (() => {
    if (!propuesta || propuesta.solo) return null;
    if (propuesta.error || propuesta.aviso) return propuesta.error ?? propuesta.aviso ?? null;
    const x = propuesta.datos!.resumen.pilares;
    if (!x) return null;
    const sin = propuesta.datos!.sinPropuesta;
    return `Propuesto el armado de ${x.propuestas} de ${plural(x.partes, "tramo")}. ${sin.length ? `Sin propuesta: ${sin.slice(0, 3).map((y) => `${y.clave.replace("/", " · ")}, ${textoApp(y.motivo)}`).join("; ")}${sin.length > 3 ? ` y ${sin.length - 3} más` : ""}. ` : ""}Se deshace con Ctrl+Z.`;
  })();
  const cuadro = enCuadro && modeloVivo && (
    <CuadroPilares
      modelo={modeloVivo}
      armado={vigente}
      delProyecto={entero}
      datos={datosObra}
      partes={activo && !proponiendose ? (d?.partes ?? null) : null}
      desactualizado={!activo}
      calcular={activo || proyecto.fase === "calculando" || !proyecto.estado?.compila ? null : proyecto.calcular}
      cargando={r.cargando || proponiendose}
      clave={clave}
      nota={notaCuadro}
      onElegir={(c) => {
        const p = d?.partes.find((x) => x.clave === c);
        if (p) elegir(p);
        else setClave(c);
      }}
      onArmado={() => pan.abrirPestana("armado")}
      escribirArmado={(a, etiqueta) => escribirCuadro({ op: "armado", armado: a }, etiqueta)}
      escribirModelo={escribirCuadro}
      proponer={(ids) => void proponer(["pilares"], { ids }, `Armado propuesto: ${ids.length > 4 ? plural(ids.length, "pilar", "pilares") : ids.join(", ")}`)}
      bloqueado={!ed || !!enCurso || ocupado}
    />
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
        {sustituir} de {plural(d?.partes.length ?? 0, uno, varios)} ya {sustituir === 1 ? "tiene" : "tienen"} {tipo === "punzonamiento" ? "armadura de punzonamiento" : "armado"} en el proyecto, escrito a mano o propuesto antes. Se {sustituir === 1 ? "sustituye" : "sustituyen"} por lo que salga ahora de las tablas
        {tipo === "punzonamiento" ? " y se quita la armadura que ya no haga falta" : ""}. Lo que ha fijado usted (el candado) se respeta. Se deshace con Ctrl+Z.
      </p>
    </Dialogo>
  );

  const dialogoObra = sustituirObra && !espera && (
    <Dialogo
      titulo="Volver a armar toda la obra"
      onCerrar={() => setSustituirObra(false)}
      pie={
        <>
          <button type="button" className="btn" onClick={() => setSustituirObra(false)}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-peligro"
            autoFocus
            disabled={!ed || ocupado || !activo}
            title={ocupado ? "Ya se está proponiendo un armado: espere a que acabe o cancélelo" : undefined}
            onClick={() => {
              setSustituirObra(false);
              desdeBarra(rearmarObra)();
            }}
          >
            Volver a armar
          </button>
        </>
      }
    >
      <p data-sustituir-obra>
        El armado de toda la obra se propone de nuevo con los esfuerzos del último cálculo, y sustituye al que hay ahora ({TIPOS.filter((t) => tiposObra.includes(t.id)).map((t) => t.nombre.toLowerCase()).join(", ")}). Lo que ha fijado usted (el candado) se respeta. Se deshace con Ctrl+Z.
      </p>
      {sinTension && !conEncepados && <p className="msj warn">Las zapatas se quedan como están: falta la tensión admisible del terreno, en Datos de la obra.</p>}
    </Dialogo>
  );

  if (espera && !cuadro) return espera;
  return (
    <Justificar value={conQueJustificar}>
      {dialogoSustituir}
      {dialogoObra}
      <Disposicion
        paneles={pan}
        etiquetaHerramientas="Herramientas de Comprobación"
        herramientas={herramientas}
        vista={
          cuadro || <ZonaVistas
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
              // (también el punzonamiento va dentro del hormigón translúcido)
              ...(barras3D || (tipo === "punzonamiento" && !proponiendose) ? { barras3D: true } : {}),
              ...(tipo === "punzonamiento" && !proponiendose ? { tresD: () => <Punzonamiento3D armado={armado} datos={datosObra} /> } : {}),
              // VC3: pilares, vigas, losas (sin el armado dibujado) y zapatas, el sólido del color de su aprovechamiento
              ...(tipo !== "punzonamiento" && !(tipo === "losas" && dibujo === "armado") && !proponiendose ? { tresD: () => <Comprobacion3D tipo={tipo} armado={armado} datos={datosObra} obraZapatas={obraZapatas} /> } : {}),
              // VC3: en el alzado, lo que el plano ve de cada parte, del color de su aprovechamiento (mientras se propone, el modelo)
              alzado: (v: EstadoVista) => <FuenteEscena fuente={v.eje ? { tipo: "alzado", plano: planoAlzado(v.eje, v), ...(!proponiendose ? { comprobacion: { de: tipo, ...(armado ? { armado } : {}), datos: datosObra, obraZapatas, ...(tipo === "muros" && dibujo === "armado" ? { dibujo } : {}) } } : {}) } : null} elegibles={elegibles} />,
              ...(barras3D ? { tresD: () => <Armaduras3DComprobacion {...(todaLaObra ? {} : { de: enNudos ? (["pilares", "vigas"] as PiezasArmadas[]) : BARRAS_3D[tipo]! })} {...(enNudos ? { nudos: { obraZapatas } } : {})} {...(tipo === "losas" ? { losas: { cara, base: base3D }, reticula } : {})} tipo={tipo} armado={armado3D} obra={proyecto.edicion?.proyecto.obra} /> } : {}),
              // Mientras se propone, el modelo, para no enseñar lo de antes
              ...(proponiendose ? { tresD: () => <Fuente3DModelo elegibles={elegibles} /> } : {}),
              // (mientras se propone el armado de lo que se mira, la planta del modelo: la de su armado sale al acabar)
              planta: (v) => (!v.planta ? null : proponiendose ? <FuenteEscena fuente={{ tipo: "planta", planta: v.planta, vista: { vista: "modelo" } }} dibujo={null} elegibles={elegibles} /> : <FuenteEscena fuente={{ tipo: "planta", planta: v.planta, vista: { vista: "comprobacion", de: tipo, ...(armado ? { armado } : {}), datos: datosObra, obraZapatas, ...(dibujo === "armado" ? { dibujo, ...(tipo === "losas" && cara !== "todas" ? { cara } : {}), ...(tipo === "losas" && !reticula ? { reticula: false } : {}), ...(tipo === "losas" && base ? { base: true } : {}) } : {}) } }} dibujo={editable ? er.adaptador(v.planta) : null} elegibles={elegibles} />),
              cabeceraPlanta: () => (
                <>
                  <Chip acento>
                    {sinArmado ? "Comprobación" : dibujo === "armado" ? "Armado" : "Aprovechamiento"} · {TIPOS.find((t) => t.id === tipo)!.nombre.toLowerCase()}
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
                tipos={tiposVistos}
                partes={modo ? partes : []}
                nombres={PARTE[tipo]}
                clave={clave}
                cargando={r.cargando || proponiendose}
                sinCalcular={!activo}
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
            insignia: modo && d ? (cuentas.noCumplen ? `${cuentas.noCumplen} ✕` : cuentas.sinComprobar ? `${cuentas.sinComprobar} ?` : cuentas.sinProteger ? `${cuentas.sinProteger} !` : cuentas.sinArmado ? "…" : "✓") : undefined,
            contenido: tabla,
          },
          { id: "armado", titulo: elegida && esViguetas(elegida) && elegida.origen !== "acero" && elegida.origen !== "madera" ? "Armado" : elegida?.origen === "acero" || elegida?.origen === "madera" ? (portico ? "Pórtico" : "Sección") : tipo === "vigas" ? (sinArmado ? "Pórtico" : "Armado · pórtico") : sinArmado ? "Sección" : "Armado", contenido: banco },
          ...(conNudos && !sinArmado
            ? [{ id: "nudos", titulo: "Nudos", insignia: pn.datos?.nudos.length ? pn.datos.avisos.length || "✓" : undefined, contenido: pn.diagnosticos ? <p className="msj fail">{pn.diagnosticos.map((x) => textoApp(x.mensaje)).join(" ")}</p> : !pn.datos && avances ? <>{avances}<p className="nota">Los nudos se revisan con las vigas comprobadas: en un edificio grande, la primera vez tarda.</p></> : <PanelNudos datos={pn.datos} cargando={pn.cargando} clave={nudo} elegir={elegirNudo} ver3D={verNudo} resolver={ed ? resolverNudo : undefined} /> }]
            : []),
          { id: "proceso", titulo: "Proceso", insignia: proceso.enMarcha ? "…" : undefined, contenido: <Proceso cliente={proyecto.cliente} /> },
          {
            id: "avisos",
            titulo: "Avisos",
            insignia: (modo && diagnosticos.length) || undefined,
            contenido: avisos,
          },
        ]}
      />
    </Justificar>
  );
}
