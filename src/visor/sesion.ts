/**
 * Sesión del visor (V1, `docs/fem3d/visor.md` §3.1): un proyecto abierto con su compilación, sus
 * resultados y sus consultas. Vive en el worker de sesión, que la guarda entre pedidos para que
 * compilar, calcular y consultar no bloqueen la interfaz; los tests la usan directamente en Node.
 *
 * Todo número que la sesión da sale de las mismas funciones que la CLI (`cli/ordenes.ts`): las
 * consultas de C5 y de A1, las escenas de A4 y la revisión de A3. La sesión no escribe nada.
 *
 * Regla del visor: un resultado sólo existe si viene de un cálculo válido de esta misma huella. Los
 * resultados guardados por la CLI se usan si su huella, su núcleo (sha256 del WASM) y el sha256 de
 * sus bytes casan; si no, se dice por qué y se recalcula.
 *
 * Abierta con `diferir`, la sesión no compila hasta que algo lo necesita (`compilar()`, el estado
 * completo, los diagnósticos, el cálculo o una consulta): lo que sólo necesita el modelo físico (la
 * planta y el alzado del modelo y de las cargas, el alámbrico, el sólido sin paños y las cargas en
 * el 3D) se dibuja antes, con la huella que dará la compilación (`huellaSinCompilar`). En el edificio
 * objetivo con vigas, compilar tarda ~3 s y el dibujo, milisegundos.
 *
 * Puro: sin IO (el núcleo WASM lo inicia quien crea la sesión).
 */
import { vistaArmadoBarras, type CaraDibujada } from "./armadoPlanta.ts";
import type { ZonaIncendio } from "../comprobaciones/incendio/datos.ts";
import { vistaComprobacion, type ObraZapatas, type TipoComprobacion } from "./comprobaciones.ts";
import { vistaAlzadoComprobacion } from "./comprobacionVistas.ts";
import { laminaMuroEn, vistaAlzadoMuros, vistaAlzadoPilares } from "./alzadoResultados.ts";
import { vistaAlzadoMurosFranjas } from "./murosFranjas.ts";
import type { MagnitudMuro } from "../agente/render/muro.ts";
import { canonico3D, tramosEspacio } from "../agente/render/diagramas.ts";
import { conjuntoCombinaciones, seleccionPorDefecto, type ConjuntoCombinaciones, type Proposito } from "../agente/combinaciones.ts";
import { resumen, type Resumen } from "../agente/consultas.ts";
import { leerProyecto, type Proyecto, type VistaGuardada } from "../agente/proyecto.ts";
import { conjuntoPorDefecto, planoDeEje, ResultadosRender, vistaAlzado, vistaAlzadoCargas, vistaAlzadoDiagramas, vistaAxiles, vistaCampo, vistaCargas, vistaDiagnosticos, vistaDiagramas, vistaMalla, capaMalla, vistaModelo, vistaAlzadoReacciones, vistaReacciones, type Campo, type EscalaMapa, type Escena, type EsfuerzoPlano, type ModoAlzado, type PlanoAlzado, type Vec2 } from "../agente/render/index.ts";
import { vistaArmado, type Armadura, type FiltroArmado } from "../agente/render/armado.ts";
import type { DatosArmado as DatosArmadoObra, VigaCimentacion, Zapata, ZapataCombinada } from "../comprobaciones/armado.ts";
import type { ZapataCorrida } from "../comprobaciones/armadoCorridas.ts";
import type { DatosVista } from "../agente/render/modelo.ts";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import { armado3D, puntoArmado, tramosPlanta, type Armado3D, type FueraArmado, type ValorArmado } from "./armado.ts";
import { casosSueltos, propositoCampo, UNIDADES_CAMPO, type Envolvente, type EsfuerzoPlanta } from "../agente/render/resultados.ts";
import { desempaquetarResultados, empaquetarResultados, type CabeceraResultados } from "../agente/resultados.ts";
import { sensatezPrevia } from "../agente/sensatez.ts";
import { diagnosticoAjeno, modeloCalculo, type CimentacionModelo } from "../agente/cimentacionCalculo.ts";
import { conCimentacion } from "../comprobaciones/enCalculo.ts";
import { SITUACIONES, type Situacion } from "../combinaciones/generador.ts";
import { compilar, huellaSinCompilar, type ResultadoCompilacion } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import { ejesDe } from "../compilador/ejes.ts";
import { traducirDiagnosticos } from "../compilador/mapeo.ts";
import { calcular } from "../motor/calcular.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import type { ResultadoCaso, ResultadoModal } from "../motor/modelo.ts";
import { alambrico, type Alambrico } from "./alambrico.ts";
import { hayRampas } from "../compilador/dibujoRampa.ts";
import { piezasSolido, piezasZapatas, solido, solidoDePiezas, type Solido } from "./solido.ts";
import { diagramas3D, type Diagramas3D, type Esfuerzo3D, type PiezasDiagrama } from "./diagramas3d.ts";
import { visibleConFiltro, type FiltroObjetos, elegir, elegirVentana, prepararEscena, resaltar, type Eleccion, type EscenaPreparada } from "./escena.ts";
import { idPunta } from "../comprobaciones/armado.ts";
import type { TipoElegible } from "./protocolo.ts";
import { pilarDeEncepado, type EncepadosDibujo } from "../editor/encepados.ts";
import { pilarDeZapata } from "../editor/zapatas.ts";
import { isovalores3D, valorEnLamina, type Isovalores3D, type SuperficiesMapa } from "./isovalores3d.ts";
import { pilares3D, type MagnitudPilares, type Pilares3D } from "./pilares3d.ts";
import { reacciones3D, type Reacciones3D } from "./reacciones3d.ts";
import { cargas3D, type Cargas3D } from "./cargas3d.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { casosPrograma, datosModal, datosSegundoOrden, datosSismo, datosViento, fisicoConPrograma, formaModo, zonasViento, type CasoVisor, type DatosModal, type DatosSegundoOrden, type DatosSismo, type DatosViento } from "./programa.ts";
import { desplazamientos, type DatosDeformada } from "./datos.ts";
import { vistaAlzadoDeformada, vistaPlantaDeformada, type DeformadaDibujo } from "../agente/render/deformada.ts";

export type Compilado = Extract<ResultadoCompilacion, { valido: true }>;

/** Los propósitos de las vistas de Resultados: lo que pinta cada una por defecto. */
export const PROPOSITOS_VISTA = ["esfuerzos", "desplazamientos", "reacciones"] as const;
export type PropositoVista = (typeof PROPOSITOS_VISTA)[number];

/** Qué combinaciones usa una pantalla. */
export type EleccionCombinaciones =
  /** Las de las consultas de A1 y del render de A4 para el propósito de la vista. */
  | { tipo: "defecto" }
  /** Todas las de unas situaciones del generador (la envolvente, o la que gobierna en un mapa). */
  | { tipo: "situaciones"; situaciones: Situacion[] }
  /** Una sola combinación del generador, por su nombre. */
  | { tipo: "combinacion"; situaciones: Situacion[]; nombre: string }
  /** Un caso suelto. */
  | { tipo: "caso"; caso: string }
  /** Una combinación, por su nombre, de las de otra elección (la pésima de un conjunto, para la deformada). */
  | { tipo: "una"; de: EleccionCombinaciones; nombre: string };

export type VistaPlanta =
  /** CO5: con las zapatas del proyecto (`armado.zapatas`), que van en el pedido como el armado. */
  | { vista: "modelo"; zapatas?: Record<string, Zapata>; /** CO5-j: y sus vigas de cimentación. */ vigasCimentacion?: Record<string, VigaCimentacion>; /** ZC: y sus zapatas combinadas. */ zapatasCombinadas?: Record<string, ZapataCombinada>; /** MU5: y las zapatas corridas de los muros. */ zapatasCorridas?: Record<string, ZapataCorrida>; /** EP3: y los encepados de micropilotes. */ encepados?: EncepadosDibujo; /** IN: y las zonas de incendio de la obra. */ zonasIncendio?: readonly ZonaIncendio[] }
  | { vista: "cargas"; caso: string }
  | { vista: "diagnosticos" }
  | { vista: "malla" }
  | VistaResultadosPlanta;

/** Las vistas de planta con resultados. `malla`: con la malla de la planta encima (`capaMalla`). */
export type VistaResultadosPlanta = (
  /** `escala`: la del mapa (`EscalaMapa`); sin ella, la completa. */
  /** `envolvente`: con varias combinaciones, el mapa de su envolvente en cada nudo (UI-1); sin ella, la que gobierna en la planta. */
  | { vista: "campo"; campo: Campo; combinaciones: EleccionCombinaciones; escala?: EscalaMapa; envolvente?: Envolvente }
  /** `de: "barras"`: los de las barras entre dos niveles que llegan a la planta, y no los de sus vigas. */
  | { vista: "vigas"; esfuerzo: EsfuerzoPlanta; combinaciones: EleccionCombinaciones; de?: "barras" }
  | { vista: "pilares-n"; combinaciones: EleccionCombinaciones }
  /** Fase F: la demanda de Wood–Armer de una armadura de las franjas de la planta. */
  /** AB: la armadura base va en el pedido (la del proyecto que se edita), así que cambiarla no reabre la sesión. */
  | { vista: "armado"; combinaciones: EleccionCombinaciones; armadura: Armadura; escala?: EscalaMapa; armado?: ArmadoProyecto; soloExceso?: boolean; filtro?: FiltroArmado }
  /** Las reacciones de los objetos de la planta (I4); `escala`, la de las flechas horizontales. */
  | { vista: "reacciones"; combinaciones: EleccionCombinaciones; escala?: number }
  /** VC2: la deformada de la planta (lo horizontal), de una combinación o de un modo. */
  | { vista: "deformada"; deformada: DeformadaPedido }
  /** CO6-d: las partes de un tipo de comprobación, del color de su aprovechamiento; el armado va en el pedido, como el de AB. */
  /** `dibujo: "armado"` (§8.11): con el armado en barras dibujado; `cara`, los refuerzos de las losas que se ven. */
  | { vista: "comprobacion"; de: TipoComprobacion; armado?: ArmadoProyecto; dibujo?: "armado"; cara?: CaraDibujada; /** En un reticular, sus casetones de fondo (por defecto, sí). */ reticula?: boolean; /** También la armadura base de las losas, barra a barra (por defecto, no). */ base?: boolean; /** Los datos de armado de la obra, si han cambiado desde que se abrió (`Sesion.datosArmado`). */ datos?: DatosArmadoObra; /** CO5: el terreno y el hormigón de las zapatas de la obra, como `datos`. */ obraZapatas?: ObraZapatas }
) & { malla?: boolean };

/** El plano de un alzado que pide la interfaz: el de un eje (los del modelo o los propuestos) o el que pasa por dos puntos. */
/** El plano de un alzado y cómo se dibujan sus piezas (`modo`: por defecto, «solido»; «analitico» necesita la compilación). */
export type PlanoPedido = ({ eje: string; profundidad?: number } | { desde: Vec2; hasta: Vec2; profundidad?: number }) & { modo?: ModoAlzado };

/** Los diagramas de las barras del plano de un alzado (I4): el esfuerzo en el plano y sus combinaciones. */
export interface DiagramasAlzado {
  esfuerzo: EsfuerzoPlano;
  combinaciones: EleccionCombinaciones;
  /** Por la que se multiplica la escala automática. */
  escala?: number;
  /** Sólo los de las barras entre dos niveles (Resultados · Barras). */
  de?: "barras";
}

/** Las reacciones de los objetos del plano de un alzado (I4). */
export interface ReaccionesAlzado {
  combinaciones: EleccionCombinaciones;
  /** Por la que se multiplica la escala automática. */
  escala?: number;
}

/** VC3: la comprobación de un tipo en un alzado, con su armado (como la vista `comprobacion` de la planta). */
export interface ComprobacionAlzado {
  de: TipoComprobacion;
  armado?: ArmadoProyecto;
  /** Los datos de armado de la obra, si han cambiado desde que se abrió (`Sesion.datosArmado`). */
  datos?: DatosArmadoObra;
  /** CO5: el terreno y el hormigón de las zapatas de la obra, como `datos`. */
  obraZapatas?: ObraZapatas;
  /** D1: también los cercos de borde y las horquillas de los muros. */
  dibujo?: "armado";
}

/** VC4: los pilares del plano de un alzado por su N o su ν (los del 3D de Pilares). */
export interface PilaresAlzado {
  magnitud: MagnitudPilares;
  combinaciones: EleccionCombinaciones;
}

/**
 * VC4: el mapa de un campo en los muros del plano de un alzado (el del 3D de Losas); o, con
 * `magnitud` (Muros, §9.3), sus franjas de armado coloreadas.
 */
export type MurosAlzado =
  | {
      campo: Campo;
      combinaciones: EleccionCombinaciones;
      escala?: EscalaMapa;
      envolvente?: Envolvente;
    }
  | { magnitud: MagnitudMuro; combinaciones: EleccionCombinaciones };

/** Lo demás que se dibuja en un alzado con resultados (VC4). */
export interface ExtrasAlzado {
  pilares?: PilaresAlzado;
  muros?: MurosAlzado;
  /** CO5: las zapatas del proyecto, en el alzado del modelo (van en el pedido, como el armado). */
  zapatas?: Record<string, Zapata>;
  /** CO5-j: y sus vigas de cimentación. */
  vigasCimentacion?: Record<string, VigaCimentacion>;
  /** ZC: y sus zapatas combinadas. */
  zapatasCombinadas?: Record<string, ZapataCombinada>;
  /** MU5: y las zapatas corridas de los muros. */
  zapatasCorridas?: Record<string, ZapataCorrida>;
  /** EP3: y los encepados de micropilotes. */
  encepados?: EncepadosDibujo;
}

/**
 * VC5: lo que hay bajo el cursor de una planta o un alzado con resultados, como el del 3D
 * (`Objetivo3D` de la app): una barra con su estación (Diagramas), la lámina de un muro con el punto
 * en el espacio (el mapa de los muros de un alzado), el tramo de un pilar (Pilares: el que llega a
 * `planta`) o el objeto de una reacción.
 */
export type Objetivo2D =
  | { tipo: "barra"; pieza: string; s: number; p: [number, number, number] }
  | { tipo: "lamina"; lamina: number; p: [number, number, number] }
  | { tipo: "pilar"; pilar: string; planta: string }
  | { tipo: "reaccion"; objeto: string };

/** VC2: una deformada en planta o en alzado: la de una combinación (una sola) o la forma de un modo, por la escala. */
export type DeformadaPedido = ({ combinaciones: EleccionCombinaciones } | { modo: number }) & { escala: number };

/** Las cargas de un caso en un alzado (tras I4). */
export interface CargasAlzado {
  caso: string;
  /** Por la que se multiplica la escala automática. */
  escala?: number;
}

/** Una escena que se puede pedir, elegir y resaltar (I2): la de una planta en una vista, o un alzado (con diagramas o reacciones, en I4; con las cargas de un caso, tras I4). */
export type FuenteEscena = { tipo: "planta"; planta: string; vista: VistaPlanta } | { tipo: "alzado"; plano: PlanoPedido; diagramas?: DiagramasAlzado; reacciones?: ReaccionesAlzado; cargas?: CargasAlzado; deformada?: DeformadaPedido; comprobacion?: ComprobacionAlzado } & ExtrasAlzado;

/** Los diagramas de las barras en el 3D (I4). */
export interface PedidoDiagramas3D {
  esfuerzo: Esfuerzo3D;
  combinaciones: EleccionCombinaciones;
  /** Sólo los de una planta; null, todos. */
  planta: string | null;
  piezas: PiezasDiagrama;
  escala?: number;
}

/** Los isovalores de las losas y los muros en el 3D (I4). */
export interface PedidoIsovalores3D {
  campo: Campo;
  combinaciones: EleccionCombinaciones;
  planta: string | null;
  /** Por defecto, las losas. */
  superficies?: SuperficiesMapa;
  escala?: EscalaMapa;
  /** UI-1: con varias combinaciones, su envolvente (como en la planta). */
  envolvente?: Envolvente;
}

/** AB: el armado en el 3D, de una planta o de todas (null), con la base del proyecto que se edita. */
export interface PedidoArmado3D {
  armadura: Armadura;
  combinaciones: EleccionCombinaciones;
  planta: string | null;
  escala?: EscalaMapa;
  armado?: ArmadoProyecto;
  soloExceso?: boolean;
  filtro?: FiltroArmado;
}

/** AB: el valor del mapa de armado en un punto (m, globales) de una planta. */
export interface PedidoValorArmado {
  planta: string;
  armadura: Armadura;
  combinaciones: EleccionCombinaciones;
  x: number;
  y: number;
  armado?: ArmadoProyecto;
}

/** Los pilares en el 3D por colores (I4): N o ν de cada tramo. */
export interface PedidoPilares3D {
  magnitud: MagnitudPilares;
  combinaciones: EleccionCombinaciones;
  planta: string | null;
}

/** El valor de un mapa bajo el cursor (I4): en un punto de una lámina, en una combinación. */
export interface PedidoValorLamina {
  campo: Campo;
  /** Las del mapa y, de ellas, la dibujada (`nombre`) o, en una envolvente (UI-1), la que manda en el punto. */
  combinaciones: EleccionCombinaciones;
  nombre?: string;
  envolvente?: Envolvente;
  lamina: number;
  punto: readonly [number, number, number];
}

export interface ValorLamina {
  valor: number;
  unidad: string;
  objeto: string;
  planta: string;
  lamina: number;
  comb: string;
}

export interface PlantaVisor {
  id: string;
  nombre?: string;
  cota: number | null;
  /** Altura de la planta (la del modelo físico; null en la cimentación). */
  altura: number | null;
  /** Diagnósticos (errores y avisos) de objetos de la planta. */
  avisos: number;
  errores: number;
}

export interface CombinacionDisponible {
  situacion: Situacion;
  nombre: string;
  etiqueta: string;
}

export interface EstadoSesion {
  huella: string;
  nombre?: string;
  descripcion?: string;
  compila: boolean;
  /**
   * La sesión aún no ha compilado (abierta con `diferir`): `compila` es false sin serlo, y sólo están
   * los diagnósticos de la sensatez previa. Lo que no necesita la compilación ya se puede pedir.
   */
  compilando?: true;
  /** Compilación y sensatez previa y, si se calculó, avisos del cálculo; errores primero. */
  diagnosticos: Diagnostico[];
  hipotesis: string[];
  plantas: PlantaVisor[];
  /** Los casos del fichero y, detrás, los del programa (VS4: el viento y el sismo de `acciones`, con `programa`). */
  casos: CasoVisor[];
  resumen: Resumen | null;
  estadisticas: { nudos: number; barras: number; laminas: number; ecuaciones?: number } | null;
  /** Hay resultados válidos de esta huella. */
  calculado: boolean;
  /** De dónde salen: un cálculo en esta sesión o los guardados por la CLI. */
  origen: "calculo" | "guardados" | null;
  equilibrio: { id: string; fuerzas: number; momentos: number }[];
  combinaciones: CombinacionDisponible[];
  /** Sin combinaciones del generador, por qué: el mensaje de la consulta y los casos sin acción. */
  sinCombinaciones?: { mensaje: string; sinAccion: string[] };
  /** UI-12: lo que es «Por defecto» en cada propósito (con resultados), para decirlo en el selector. */
  defectos?: Partial<Record<PropositoVista, { descripcion: string; n: number }>>;
  /** sha256 de los resultados empaquetados como `resultados.bin` (el mismo que guarda la CLI): criterio 2 de V1. */
  sha256Resultados: string | null;
  /** I2: los ejes de replanteo que se dibujan (los del modelo o, si no tiene, los propuestos). */
  ejes: { id: string; nombre?: string; desde: Vec2; hasta: Vec2; propuesto: boolean }[];
  /** I3: las vistas guardadas en el proyecto. */
  vistas: VistaGuardada[];
  /** LC2: las losas de cimentación del modelo, con su planta (sin ellas, vacío): Resultados · Losas da su σ del terreno. */
  /** Las losas de cimentación del cálculo; ZT: con `zapata`, la de la zapata de ese pilar (o de los de una combinada: la cimentación en el cálculo). */
  cimentacion: { losa: string; planta: string; zapata?: string }[];
  /**
   * ZT: la cimentación en el cálculo, si va (las zapatas y sus vigas, sobre el terreno con este balasto).
   * `zapatas`, las aisladas; ZT2: las `combinadas` y los `muros` sobre su zapata corrida (sus ids); `vigas`,
   * también las centradoras de las corridas.
   */
  cimentacionEnCalculo?: { balasto: number; zapatas: number; vigas: number; combinadas: string[]; muros: string[] };
}

export type Apertura = { valido: true; sesion: Sesion } | { valido: false; diagnosticos: Diagnostico[] };

/** Avisos de la sensatez previa que la app sólo enseña con resultados. */
const SOLO_CALCULADO = new Set(["sensatez/caso-vacio"]);

const ordenSeveridad = (ds: readonly Diagnostico[]) => [...ds].sort((a, b) => (a.severidad === "error" ? 0 : 1) - (b.severidad === "error" ? 0 : 1));

/** Plantas de cada objeto físico (las que atraviesa, para los verticales), para contar los avisos por planta. */
function plantasDeObjetos(p: Proyecto): Map<string, string[]> {
  const f = p.modelo;
  const ids = f.plantas.map((x) => x.id);
  const idx = new Map(ids.map((id, i) => [id, i]));
  const rango = (desde: string, hasta: string) => {
    const a = idx.get(desde);
    const b = idx.get(hasta);
    return a === undefined || b === undefined ? [] : ids.slice(Math.min(a, b), Math.max(a, b) + 1);
  };
  const m = new Map<string, string[]>();
  for (const x of f.pilares ?? []) m.set(x.id, rango(x.desde, x.hasta));
  for (const x of f.muros ?? []) m.set(x.id, rango(x.desde, x.hasta));
  for (const lista of [f.vigas, f.losas, f.panos, f.bandas, f.apoyosLineales] as ({ id: string; planta?: string }[] | undefined)[]) for (const x of lista ?? []) if (x.planta) m.set(x.id, [x.planta]);
  for (const id of ids) m.set(id, [id]);
  return m;
}

/** Errores y avisos de cada planta: los de los objetos que la tocan. */
function cuentaPorPlanta(p: Proyecto, diagnosticos: readonly Diagnostico[]): Map<string, { avisos: number; errores: number }> {
  const porObjeto = plantasDeObjetos(p);
  const cuenta = new Map<string, { avisos: number; errores: number }>();
  for (const d of diagnosticos) {
    const plantas = new Set((d.ids ?? []).flatMap((id) => porObjeto.get(id) ?? []));
    for (const x of plantas) {
      const c = cuenta.get(x) ?? { avisos: 0, errores: 0 };
      if (d.severidad === "error") c.errores++;
      else c.avisos++;
      cuenta.set(x, c);
    }
  }
  return cuenta;
}

export class Sesion {
  /** El proyecto del fichero: el que se dibuja (el modelo físico) y el que edita la app. */
  readonly proyecto: Proyecto;
  /**
   * ZT: el que se compila, se calcula y se consulta. Con la cimentación en el cálculo
   * (`armado.cimentacionEnCalculo`), su modelo lleva además las zapatas y las vigas de cimentación
   * (`modeloCalculo`, lo mismo que la CLI); sin ella, es `proyecto`.
   */
  readonly calculo: Proyecto;
  /** ZT: lo que la cimentación en el cálculo ha metido en el modelo (null sin ella). */
  readonly cimentacion: CimentacionModelo | null;
  /** ZT: sus avisos (lo que no entra, la falta del balasto) y su hipótesis. */
  private readonly avisosCalculo: Diagnostico[];
  /**
   * Los datos de armado de la obra (`obra.armado`: acero, recubrimiento, exposición, la armadura mínima
   * reducida…). No entran en la huella ni en el cálculo: como el armado, la app los manda con cada
   * pedido de comprobación (`datos`), y cambian sin reabrir el proyecto ni perder los resultados.
   */
  datosArmado: DatosArmadoObra | undefined;
  /** sha256 del núcleo WASM con el que se calcula (el de los resultados guardados tiene que coincidir). */
  readonly motor: string;
  private readonly previa: Diagnostico[];
  /** null hasta compilar (sólo con `diferir`). */
  private comp: ResultadoCompilacion | null = null;
  private res: Resumen | null = null;
  private huellaC: string | null = null;
  private casosR: ResultadoCaso[] | null = null;
  /** VS2: el análisis modal de los resultados, si el proyecto lleva `acciones.sismo`. */
  private modalR: ResultadoModal | null = null;
  private cabecera: CabeceraResultados | null = null;
  private origenR: "calculo" | "guardados" | null = null;
  private shaR: string | null = null;
  private qC: Consultas | null = null;
  private rrC: ResultadosRender | null = null;
  /** VS4: el modelo físico con las cargas del programa, para dibujarlas (las del sismo, con resultados). */
  private programaC: ModeloFisico | null = null;
  private programaConQ = false;
  /** Escenas ya hechas, por su clave (las mismas que pide la interfaz al moverse). */
  private readonly escenas = new Map<string, Escena>();

  private constructor(proyecto: Proyecto, motor: string, diferir: boolean) {
    this.proyecto = proyecto;
    const mc = modeloCalculo(proyecto);
    this.calculo = mc.modelo === proyecto.modelo ? proyecto : { ...proyecto, modelo: mc.modelo };
    this.cimentacion = mc.cimentacion;
    this.avisosCalculo = mc.diagnosticos;
    this.datosArmado = proyecto.obra?.armado;
    this.motor = motor;
    this.previa = sensatezPrevia(this.calculo.modelo, proyecto.opciones)
      .flatMap((x) => x.avisos)
      .filter((d) => !diagnosticoAjeno(d, this.cimentacion));
    if (!diferir) this.compilar();
  }

  /**
   * Lee y compila un proyecto; con `diferir`, sólo lo lee (compila cuando algo lo necesita). No
   * valido: el JSON o su esquema (lo que un modelo que no compila sí tiene: una huella y su dibujo).
   */
  static abrir(texto: string, motor: string, opciones: { diferir?: boolean } = {}): Apertura {
    const l = leerProyecto(texto);
    if (!l.valido) return { valido: false, diagnosticos: l.diagnosticos };
    return { valido: true, sesion: new Sesion(l.proyecto, motor, !!opciones.diferir) };
  }

  /** Compila, si no lo ha hecho ya. */
  compilar(): ResultadoCompilacion {
    if (this.comp) return this.comp;
    const c0 = compilar(this.calculo.modelo, this.calculo.opciones);
    // ZT: sin los avisos de lo que la cimentación ha metido que no dicen nada (el pp nulo de las zapatas)
    const c = this.cimentacion ? { ...c0, diagnosticos: c0.diagnosticos.filter((d) => !diagnosticoAjeno(d, this.cimentacion)) } : c0;
    if (c.valido) {
      const r = resumen(this.calculo, c);
      this.res = r.valido ? r.valor : null;
    }
    this.comp = c;
    return c;
  }

  /** Ya compiló (sin `diferir`, siempre). */
  get compilada(): boolean {
    return this.comp !== null;
  }

  /** La compilación (si la sesión aún no ha compilado, compila). */
  get compilacion(): ResultadoCompilacion {
    return this.compilar();
  }

  /** La de la compilación; sin compilar, la que dará (`huellaSinCompilar`). */
  get huella(): string {
    return this.comp ? this.comp.huella : (this.huellaC ??= huellaSinCompilar(this.calculo.modelo, this.calculo.opciones));
  }

  get compilado(): Compilado | null {
    return this.compilacion.valido ? this.compilacion : null;
  }

  get calculado(): boolean {
    return this.casosR !== null;
  }

  get casos(): ResultadoCaso[] | null {
    return this.casosR;
  }

  /** Las consultas de C5 sobre el cálculo (null sin resultados). */
  get q(): Consultas | null {
    if (!this.qC && this.casosR && this.compilacion.valido) this.qC = conCimentacion(new Consultas(this.calculo.modelo, this.compilacion, this.casosR, this.calculo.opciones, this.modalR), this.cimentacion);
    return this.qC;
  }

  get rr(): ResultadosRender | null {
    const q = this.q;
    if (!this.rrC && q && this.compilacion.valido) this.rrC = new ResultadosRender(q, this.compilacion);
    return this.rrC;
  }

  get resumen(): Resumen | null {
    this.compilar();
    return this.res;
  }

  get cabeceraResultados(): CabeceraResultados | null {
    return this.cabecera;
  }

  /** Todos los diagnósticos que se enseñan: compilación, sensatez previa y cálculo. */
  get diagnosticos(): Diagnostico[] {
    return ordenSeveridad([...this.avisosCalculo, ...this.compilacion.diagnosticos, ...this.previaMostrada, ...(this.cabecera?.diagnosticos ?? [])]);
  }

  /**
   * La sensatez previa que se enseña: un caso sin cargas sólo se avisa con resultados (mientras se
   * modela, un caso recién creado aún no tiene sus cargas; `fem validar` sí lo da).
   */
  private get previaMostrada(): Diagnostico[] {
    return this.calculado ? this.previa : this.previa.filter((d) => !SOLO_CALCULADO.has(d.codigo));
  }

  /**
   * El estado de la sesión, que compila si aún no lo ha hecho; con `sinCompilar`, el que se sabe sin
   * compilar (`compilando`: la huella, las plantas, los casos, los ejes y la sensatez previa).
   */
  estado(o: { sinCompilar?: boolean } = {}): EstadoSesion {
    if (o.sinCompilar && !this.comp) return this.estadoSinCompilar();
    const f = this.proyecto.modelo;
    const cotas = cotasPlantas(f.plantas);
    const cuenta = cuentaPorPlanta(this.proyecto, this.diagnosticos);
    const c = this.compilacion;
    return {
      huella: c.huella,
      ...(this.proyecto.nombre ? { nombre: this.proyecto.nombre } : {}),
      ...(this.proyecto.descripcion ? { descripcion: this.proyecto.descripcion } : {}),
      compila: c.valido,
      diagnosticos: this.diagnosticos,
      hipotesis: c.valido ? c.hipotesis : [],
      plantas: f.plantas.map((p, i) => ({ id: p.id, ...(p.nombre ? { nombre: p.nombre } : {}), cota: cotas[i] ?? null, altura: p.altura, avisos: cuenta.get(p.id)?.avisos ?? 0, errores: cuenta.get(p.id)?.errores ?? 0 })),
      casos: casosPrograma(f),
      resumen: this.res,
      estadisticas: c.valido ? { nudos: c.estadisticas.nudos, barras: c.estadisticas.barras, laminas: c.estadisticas.laminas, ...(this.cabecera ? { ecuaciones: this.cabecera.estadisticas.ecuaciones } : {}) } : null,
      calculado: this.calculado,
      origen: this.origenR,
      equilibrio: (this.cabecera?.casos ?? []).map((x) => ({ id: x.id, ...x.equilibrio })),
      ...this.combinacionesEstado(),
      ...this.defectosEstado(),
      sha256Resultados: this.shaR,
      ejes: this.ejesEstado(),
      vistas: this.proyecto.vistas ?? [],
      cimentacion: this.losasCimentacion(),
      ...this.cimentacionEstado(),
    };
  }

  private estadoSinCompilar(): EstadoSesion {
    const f = this.proyecto.modelo;
    const cotas = cotasPlantas(f.plantas);
    const diagnosticos = ordenSeveridad([...this.avisosCalculo, ...this.previaMostrada]);
    const cuenta = cuentaPorPlanta(this.proyecto, diagnosticos);
    return {
      huella: this.huella,
      ...(this.proyecto.nombre ? { nombre: this.proyecto.nombre } : {}),
      ...(this.proyecto.descripcion ? { descripcion: this.proyecto.descripcion } : {}),
      compila: false,
      compilando: true,
      diagnosticos,
      hipotesis: [],
      plantas: f.plantas.map((p, i) => ({ id: p.id, ...(p.nombre ? { nombre: p.nombre } : {}), cota: cotas[i] ?? null, altura: p.altura, avisos: cuenta.get(p.id)?.avisos ?? 0, errores: cuenta.get(p.id)?.errores ?? 0 })),
      casos: casosPrograma(f),
      resumen: null,
      estadisticas: null,
      calculado: false,
      origen: null,
      equilibrio: [],
      combinaciones: [],
      sha256Resultados: null,
      ejes: this.ejesEstado(),
      vistas: this.proyecto.vistas ?? [],
      cimentacion: this.losasCimentacion(),
      ...this.cimentacionEstado(),
    };
  }

  /** Las losas de cimentación del cálculo (ZT: con las zapatas que van en él, `zapata` su pilar). */
  private losasCimentacion(): EstadoSesion["cimentacion"] {
    const pilarDe = new Map([...(this.cimentacion?.zapatas ?? [])].map(([pilar, losa]) => [losa, pilar]));
    for (const [z, losa] of this.cimentacion?.combinadas ?? []) pilarDe.set(losa, (this.proyecto.armado?.zapatasCombinadas?.[z]?.pilares ?? [z]).join(", "));
    return (this.calculo.modelo.losas ?? []).filter((l) => l.cimentacion).map((l) => ({ losa: l.id, planta: l.planta, ...(pilarDe.has(l.id) ? { zapata: pilarDe.get(l.id)! } : {}) }));
  }

  private cimentacionEstado(): Pick<EstadoSesion, "cimentacionEnCalculo"> {
    const c = this.cimentacion;
    return c ? { cimentacionEnCalculo: { balasto: c.balasto, zapatas: c.zapatas.size, vigas: c.vigas.size + c.centradoras.size, combinadas: [...c.combinadas.keys()], muros: [...c.muros.keys()] } } : {};
  }

  private ejesEstado(): EstadoSesion["ejes"] {
    const x = ejesDe(this.proyecto.modelo);
    return x.ejes.map((e) => ({ id: e.id, ...(e.nombre ? { nombre: e.nombre } : {}), desde: e.desde, hasta: e.hasta, propuesto: x.propuestos }));
  }

  // ─── Resultados ───────────────────────────────────────────────────────────────────────────────

  /**
   * Usa los resultados que guardó la CLI en `.fem/<huella>/`. Se rechazan (con el motivo) si no son
   * de esta huella, de este núcleo o si sus bytes no son los que se guardaron.
   */
  async usarGuardados(textoCabecera: string, bytes: Uint8Array): Promise<{ ok: true } | { ok: false; motivo: string }> {
    if (!this.compilacion.valido) return { ok: false, motivo: "el modelo no compila" };
    let cab: CabeceraResultados & { motor?: string; sha256?: string };
    try {
      cab = JSON.parse(textoCabecera) as typeof cab;
    } catch {
      return { ok: false, motivo: "resultados.json no es JSON" };
    }
    if (cab.huella !== this.huella) return { ok: false, motivo: `son de otra huella (${String(cab.huella).slice(0, 8)})` };
    if (cab.motor !== this.motor) return { ok: false, motivo: "se calcularon con otro núcleo de cálculo" };
    if (typeof cab.sha256 !== "string") return { ok: false, motivo: "no llevan el sha256 de sus datos (los guardó una versión anterior de la CLI)" };
    if ((await sha256Bytes(bytes)) !== cab.sha256) return { ok: false, motivo: "resultados.bin no es el que se guardó (su sha256 no coincide)" };
    const d = desempaquetarResultados(cab, bytes, this.compilacion.modelo);
    if ("motivo" in d) return { ok: false, motivo: d.motivo };
    const casos = d.casos;
    // Los del modelo compilado: con los casos del programa (el viento de VS1), que no están en el fichero
    if (casos.map((x) => x.id).join("\n") !== this.compilacion.modelo.casos.map((x) => x.id).join("\n")) return { ok: false, motivo: "sus casos no son los del proyecto" };
    this.fijar(casos, cab, "guardados", cab.sha256, d.modal);
    return { ok: true };
  }

  /**
   * Calcula (el núcleo ya iniciado). No válido: el modelo no compila o el cálculo falló (sin equilibrio, mecanismo…).
   * `alProgreso`, el del motor: cada fase que termina, con su duración (R-25: la app dice por dónde va).
   */
  async calcular(opciones: { alProgreso?: (fase: string, ms: number) => void } = {}): Promise<{ ok: true; cabecera: CabeceraResultados; bytes: Uint8Array } | { ok: false; diagnosticos: Diagnostico[] }> {
    const c = this.compilacion;
    if (!c.valido) return { ok: false, diagnosticos: c.diagnosticos.filter((d) => d.severidad === "error") };
    const r = calcular(c.modelo, opciones.alProgreso ? { alProgreso: opciones.alProgreso } : {});
    const diags = traducirDiagnosticos(r.diagnosticos, c.modelo, c.mapeo);
    if (!r.valido) return { ok: false, diagnosticos: ordenSeveridad(diags) };
    const { cabecera, bytes } = empaquetarResultados(c.huella, c.modelo, r.casos, r.estadisticas, diags, r.modal);
    this.fijar(r.casos, cabecera, "calculo", await sha256Bytes(bytes), r.modal);
    return { ok: true, cabecera, bytes };
  }

  /**
   * Los resultados de un cálculo de esta sesión, empaquetados como `.fem/<huella>/` (los mismos bytes
   * que dio `calcular`, con su sha256); null si no hay o si vinieron ya guardados. Se empaquetan al
   * pedirlos: guardarlos costaba tanto como los resultados (VS4).
   */
  paquete(): { cabecera: CabeceraResultados; bytes: Uint8Array; sha256: string } | null {
    if (!this.casosR || !this.cabecera || this.origenR !== "calculo" || !this.compilacion.valido || !this.shaR) return null;
    const c = this.compilacion;
    const { cabecera, bytes } = empaquetarResultados(c.huella, c.modelo, this.casosR, this.cabecera.estadisticas, this.cabecera.diagnosticos, this.modalR ?? undefined);
    return { cabecera, bytes, sha256: this.shaR };
  }

  private fijar(casos: ResultadoCaso[], cabecera: CabeceraResultados, origen: "calculo" | "guardados", sha: string, modal?: ResultadoModal): void {
    this.casosR = casos;
    this.modalR = modal ?? null;
    this.shaR = sha;
    this.cabecera = cabecera;
    this.origenR = origen;
    this.qC = null;
    this.rrC = null;
    this.programaC = null;
    this.escenas.clear();
  }

  /**
   * El modelo físico que se dibuja en Cargas: el del proyecto con los casos y las cargas del programa
   * (`fisicoConPrograma`). Sin resultados no lleva las del sismo; con ellos, sí (y se rehace una vez).
   */
  get fisicoCargas(): ModeloFisico {
    const q = this.casosR && this.compilacion.valido ? this.q : null;
    if (!this.programaC || (q !== null) !== this.programaConQ) {
      this.programaC = fisicoConPrograma(this.proyecto.modelo, q);
      this.programaConQ = q !== null;
    }
    return this.programaC;
  }

  // ─── Las acciones del programa (VS4) ──────────────────────────────────────────────────────────

  /** El viento del programa, para su ficha (sin calcular). */
  viento(): DatosViento {
    return datosViento(this.proyecto.modelo);
  }

  /** El sismo del programa: el espectro de ahora y, con resultados, la consulta `sismo`. */
  sismoDatos(): DatosSismo {
    return datosSismo(this.proyecto.modelo, this.casosR && this.compilacion.valido ? this.q : null);
  }

  /** SO: el segundo orden global (con resultados, la consulta `segundo-orden`). */
  segundoOrdenDatos(): DatosSegundoOrden {
    return datosSegundoOrden(this.proyecto.modelo, this.casosR && this.compilacion.valido ? this.q : null);
  }

  /** Las masas y los modos (con resultados). */
  modal(): DatosModal {
    return datosModal(this.proyecto.modelo, this.casosR && this.compilacion.valido ? this.q : null);
  }

  /** La forma del modo n (1, el de mayor periodo) como una deformada, o por qué no. */
  modo(n: number): { valido: true; valor: DatosDeformada } | { valido: false; diagnosticos: Diagnostico[] } {
    const q = this.casosR && this.compilacion.valido ? this.q : null;
    if (!q) return { valido: false, diagnosticos: [{ codigo: "visor/sin-resultados", severidad: "error", mensaje: "Los modos necesitan el cálculo." }] };
    const r = formaModo(q, n);
    return r ? { valido: true, valor: r } : { valido: false, diagnosticos: [{ codigo: "visor/modo", severidad: "error", mensaje: q.modal ? `No hay ningún modo ${n} (hay ${q.modal.modos.length}).` : "Los resultados no llevan el análisis modal." }] };
  }

  // ─── Combinaciones ────────────────────────────────────────────────────────────────────────────

  combinacionesDisponibles(): CombinacionDisponible[] {
    const q = this.q;
    if (!q) return [];
    const r: CombinacionDisponible[] = [];
    for (const situacion of SITUACIONES) {
      const x = q.combinaciones({ situaciones: [situacion] });
      if (x.valido) for (const c of x.valor) r.push({ situacion, nombre: c.id, etiqueta: c.etiqueta });
    }
    return r;
  }

  /** Las combinaciones del generador y, si no hay ninguna (y compila), por qué. */
  private combinacionesEstado(): Pick<EstadoSesion, "combinaciones" | "sinCombinaciones"> {
    const combinaciones = this.combinacionesDisponibles();
    const q = this.q;
    if (combinaciones.length || !q) return { combinaciones };
    const x = q.combinaciones();
    const mensaje = x.valido ? "Los casos no dan ninguna combinación CTE/NCSE." : x.diagnosticos.map((d) => d.mensaje).join(" ");
    return { combinaciones, sinCombinaciones: { mensaje, sinAccion: q.fisico.casos.filter((c) => !c.accion).map((c) => c.id) } };
  }

  /** Lo que es «Por defecto» en cada propósito, si hay resultados (UI-12). */
  private defectosEstado(): Pick<EstadoSesion, "defectos"> {
    if (!this.q || !this.resumen) return {};
    const defectos: NonNullable<EstadoSesion["defectos"]> = {};
    for (const p of PROPOSITOS_VISTA) {
      const c = this.conjunto({ tipo: "defecto" }, p);
      if (c.valido) defectos[p] = { descripcion: c.valor.descripcion, n: c.valor.nombres.length };
    }
    return { defectos };
  }

  /** El conjunto de combinaciones de una elección, para un propósito. */
  conjunto(e: EleccionCombinaciones, proposito: Proposito): { valido: true; valor: ConjuntoCombinaciones } | { valido: false; diagnosticos: Diagnostico[] } {
    const q = this.q;
    if (!q || !this.resumen) return { valido: false, diagnosticos: [{ codigo: "visor/sin-resultados", severidad: "error", mensaje: "No hay resultados de esta huella." }] };
    switch (e.tipo) {
      case "defecto":
        // Las reacciones se dibujan en la ELS característica (UI-11); lo lineal, por casos
        return proposito === "lineal" || proposito === "reacciones" ? conjuntoCombinaciones(q, seleccionPorDefecto(q.fisico.casos, proposito)) : { valido: true, valor: conjuntoPorDefecto(q, this.resumen!, proposito) };
      case "situaciones":
        return conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: e.situaciones });
      case "combinacion": {
        const r = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: e.situaciones });
        if (!r.valido) return r;
        const k = r.valor.nombres.indexOf(e.nombre);
        if (k < 0) return { valido: false, diagnosticos: [{ codigo: "visor/combinacion", severidad: "error", mensaje: `No hay ninguna combinación ${e.nombre}.` }] };
        const v = r.valor;
        return { valido: true, valor: { descripcion: e.nombre, nombres: [v.nombres[k]!], etiquetas: [v.etiquetas[k]!], factores: [v.factores[k]!] } };
      }
      case "caso":
        return conjuntoCombinaciones(q, { tipo: "expresiones", expresiones: [e.caso] });
      case "una": {
        const r = this.conjunto(e.de, proposito);
        if (!r.valido) return r;
        const k = r.valor.nombres.indexOf(e.nombre);
        if (k < 0) return { valido: false, diagnosticos: [{ codigo: "visor/combinacion", severidad: "error", mensaje: `No hay ninguna combinación ${e.nombre}.` }] };
        const v = r.valor;
        return { valido: true, valor: { descripcion: e.nombre, nombres: [v.nombres[k]!], etiquetas: [v.etiquetas[k]!], factores: [v.factores[k]!] } };
      }
    }
  }

  // ─── Escenas de planta ────────────────────────────────────────────────────────────────────────

  /** La escena de A4 de una planta (la misma que `fem render`), o por qué no se puede dibujar. */
  escenaA4(planta: string, v: VistaPlanta): { valido: true; valor: Escena } | { valido: false; diagnosticos: Diagnostico[] } {
    const f = this.proyecto.modelo;
    if (!f.plantas.some((p) => p.id === planta)) return { valido: false, diagnosticos: [{ codigo: "visor/planta", severidad: "error", mensaje: `La planta ${planta} no existe.` }] };
    const clave = JSON.stringify([planta, v]);
    const hecha = this.escenas.get(clave);
    if (hecha) return { valido: true, valor: hecha };
    const d = { ...(this.proyecto.nombre ? { nombre: this.proyecto.nombre } : {}), huella: this.huella };
    let e: Escena;
    switch (v.vista) {
      case "modelo":
        e = vistaModelo(f, planta, d, { ...(v.zapatas ? { zapatas: v.zapatas } : {}), ...(v.vigasCimentacion ? { vigasCimentacion: v.vigasCimentacion } : {}), ...(v.zapatasCombinadas ? { zapatasCombinadas: v.zapatasCombinadas } : {}), ...(v.zapatasCorridas ? { zapatasCorridas: v.zapatasCorridas } : {}), ...(v.encepados ? { encepados: v.encepados } : {}), ...(v.zonasIncendio ? { zonasIncendio: v.zonasIncendio } : {}) });
        break;
      case "cargas": {
        // VS4: con los casos y las cargas del programa (el viento y, con resultados, el sismo)
        const fp = this.fisicoCargas;
        if (!fp.casos.some((c) => c.id === v.caso)) return { valido: false, diagnosticos: [{ codigo: "visor/caso", severidad: "error", mensaje: `El caso ${v.caso} no existe.` }] };
        e = vistaCargas(fp, planta, v.caso, d, zonasViento(this.viento(), planta, v.caso));
        break;
      }
      case "diagnosticos":
        e = vistaDiagnosticos(f, planta, this.diagnosticos, d);
        break;
      default: {
        const rr = this.rr;
        if (!rr) return { valido: false, diagnosticos: [{ codigo: "visor/sin-resultados", severidad: "error", mensaje: "Esta vista necesita el cálculo." }] };
        if (v.vista !== "malla" && v.malla) {
          // La malla encima del resultado (el de la escena sin ella), debajo de los rótulos
          const { malla: _, ...sin } = v;
          const r = this.escenaA4(planta, sin as VistaPlanta);
          if (!r.valido) return r;
          const m = capaMalla(rr, planta);
          const textos = r.valor.primitivas.filter((p) => p.tipo === "texto");
          e = { ...r.valor, primitivas: [...r.valor.primitivas.filter((p) => p.tipo !== "texto"), ...m.primitivas, ...textos], leyenda: [...r.valor.leyenda, ...m.leyenda], notas: [...r.valor.notas, ...m.notas] };
        } else if (v.vista === "malla") e = vistaMalla(rr, planta, d);
        else if (v.vista === "comprobacion") {
          const c = v.dibujo === "armado" ? vistaArmadoBarras(this, planta, v.de, v.armado, d, v.cara, v.reticula !== false, v.base === true) : vistaComprobacion(this, planta, v.de, v.armado, d);
          if (!c.valido) return c;
          e = c.valor;
        }
        else if (v.vista === "reacciones") {
          const conj = this.conjunto(v.combinaciones, "reacciones");
          if (!conj.valido) return conj;
          e = vistaReacciones(rr, planta, conj.valor, d, v.escala);
        } else if (v.vista === "deformada") {
          const def = this.deformadaDibujo(v.deformada);
          if (!def.valido) return def;
          e = vistaPlantaDeformada(rr, planta, def.valor, d);
        } else {
          const conj = this.conjunto(v.combinaciones, v.vista === "campo" ? propositoCampo(v.campo) : "esfuerzos");
          if (!conj.valido) return conj;
          e = v.vista === "campo" ? vistaCampo(rr, planta, v.campo, conj.valor, d, v.escala, v.envolvente) : v.vista === "vigas" ? vistaDiagramas(rr, planta, v.esfuerzo, conj.valor, d, v.de === "barras") : v.vista === "armado" ? this.vistaArmado(rr, planta, v, conj.valor, d) : vistaAxiles(rr, planta, conj.valor, d);
        }
      }
    }
    this.escenas.set(clave, e);
    return { valido: true, valor: e };
  }

  private vistaArmado(rr: ResultadosRender, planta: string, v: Extract<VistaPlanta, { vista: "armado" }>, conj: ConjuntoCombinaciones, d: DatosVista): Escena {
    const fs = tramosPlanta(rr.q, planta, v.armadura, conj);
    return vistaArmado(rr, planta, v.armadura, conj, d, { ...(v.escala ? { escala: v.escala } : {}), ...(v.armado ? { armado: v.armado } : {}), ...(v.soloExceso !== undefined ? { soloExceso: v.soloExceso } : {}), ...(v.filtro ? { filtro: v.filtro } : {}), ...(fs.valido ? { franjas: fs.valor } : {}) });
  }

  escena(planta: string, v: VistaPlanta): { valido: true; valor: EscenaPreparada } | { valido: false; diagnosticos: Diagnostico[] } {
    const e = this.escenaA4(planta, v);
    return e.valido ? { valido: true, valor: prepararEscena(e.valor) } : e;
  }

  /** El alzado de un plano (I2), o por qué no se puede dibujar. Sólo necesita el modelo físico (también con las cargas); con diagramas o reacciones (I4), el cálculo. */
  alzadoA4(p: PlanoPedido, diagramas?: DiagramasAlzado, reacciones?: ReaccionesAlzado, cargas?: CargasAlzado, deformada?: DeformadaPedido, comprobacion?: ComprobacionAlzado, extras: ExtrasAlzado = {}): { valido: true; valor: Escena } | { valido: false; diagnosticos: Diagnostico[] } {
    const f = this.proyecto.modelo;
    const clave = JSON.stringify(["alzado", p, diagramas ?? null, ...(reacciones ? [reacciones] : []), ...(cargas ? [{ cargas }] : []), ...(deformada ? [{ deformada }] : []), ...(comprobacion ? [{ comprobacion }] : []), ...(extras.pilares ? [{ pilares: extras.pilares }] : []), ...(extras.muros ? [{ muros: extras.muros }] : []), ...(extras.zapatas ? [{ zapatas: extras.zapatas }] : []), ...(extras.vigasCimentacion ? [{ vigasCimentacion: extras.vigasCimentacion }] : []), ...(extras.zapatasCombinadas ? [{ zapatasCombinadas: extras.zapatasCombinadas }] : []), ...(extras.zapatasCorridas ? [{ zapatasCorridas: extras.zapatasCorridas }] : []), ...(extras.encepados ? [{ encepados: extras.encepados }] : [])]);
    const hecha = this.escenas.get(clave);
    if (hecha) return { valido: true, valor: hecha };
    let plano: PlanoAlzado | null;
    const modo = p.modo ?? "solido";
    // Sólo el analítico espera a la compilación (AL-4: el dibujo del modelo físico, no)
    const c = modo === "analitico" ? this.compilado : null;
    if (modo === "analitico" && !c) return { valido: false, diagnosticos: [{ codigo: "visor/no-compila", severidad: "error", mensaje: "El modelo analítico necesita que el modelo compile." }] };
    const cr = modo !== "analitico" && this.conRampas ? this.compilado : null;
    const base = { modo, analitico: c ? { modelo: c.modelo, mapeo: c.mapeo } : null, ...(cr ? { calculo: { modelo: cr.modelo, mapeo: cr.mapeo } } : {}) };
    if ("eje" in p) plano = planoDeEje(f, p.eje, p.profundidad);
    else plano = p.desde[0] === p.hasta[0] && p.desde[1] === p.hasta[1] ? null : { desde: p.desde, hasta: p.hasta, ...(p.profundidad !== undefined ? { profundidad: p.profundidad } : {}) };
    if (!plano) return { valido: false, diagnosticos: [{ codigo: "visor/alzado", severidad: "error", mensaje: "eje" in p ? `No hay ningún eje ${p.eje}.` : "Los dos puntos del alzado son el mismo." }] };
    const d = { ...(this.proyecto.nombre ? { nombre: this.proyecto.nombre } : {}), huella: this.huella };
    let e: Escena;
    if (diagramas) {
      const rr = this.rr;
      if (!rr) return { valido: false, diagnosticos: [{ codigo: "visor/sin-resultados", severidad: "error", mensaje: "Los diagramas necesitan el cálculo." }] };
      const conj = this.conjunto(diagramas.combinaciones, "esfuerzos");
      if (!conj.valido) return conj;
      e = vistaAlzadoDiagramas(rr, plano, diagramas.esfuerzo, conj.valor, d, diagramas.escala, modo, diagramas.de === "barras");
    } else if (reacciones) {
      const rr = this.rr;
      if (!rr) return { valido: false, diagnosticos: [{ codigo: "visor/sin-resultados", severidad: "error", mensaje: "Las reacciones necesitan el cálculo." }] };
      const conj = this.conjunto(reacciones.combinaciones, "reacciones");
      if (!conj.valido) return conj;
      e = vistaAlzadoReacciones(rr, plano, conj.valor, d, reacciones.escala, modo);
    } else if (deformada) {
      const rr = this.rr;
      if (!rr) return { valido: false, diagnosticos: [{ codigo: "visor/sin-resultados", severidad: "error", mensaje: "La deformada necesita el cálculo." }] };
      const def = this.deformadaDibujo(deformada);
      if (!def.valido) return def;
      e = vistaAlzadoDeformada(rr, plano, def.valor, d, modo);
    } else if (extras.pilares) {
      const rr = this.rr;
      if (!rr) return { valido: false, diagnosticos: [{ codigo: "visor/sin-resultados", severidad: "error", mensaje: "Los pilares por colores necesitan el cálculo." }] };
      const conj = this.conjunto(extras.pilares.combinaciones, "esfuerzos");
      if (!conj.valido) return conj;
      e = vistaAlzadoPilares(rr, plano, extras.pilares.magnitud, conj.valor, d, base);
    } else if (extras.muros) {
      const rr = this.rr;
      if (!rr) return { valido: false, diagnosticos: [{ codigo: "visor/sin-resultados", severidad: "error", mensaje: "Los mapas necesitan el cálculo." }] };
      const m = extras.muros;
      if ("magnitud" in m) {
        const conj = this.conjunto(m.combinaciones, "esfuerzos");
        if (!conj.valido) return conj;
        e = vistaAlzadoMurosFranjas(rr.q, plano, m.magnitud, conj.valor, d, base);
      } else {
        const conj = this.conjunto(m.combinaciones, propositoCampo(m.campo));
        if (!conj.valido) return conj;
        e = vistaAlzadoMuros(rr, plano, m.campo, conj.valor, d, { ...base, ...(m.escala ? { escala: m.escala } : {}), ...(m.envolvente ? { envolvente: m.envolvente } : {}) });
      }
    } else if (comprobacion) {
      if (comprobacion.datos !== undefined) this.datosArmado = comprobacion.datos;
      const c = vistaAlzadoComprobacion(this, plano, comprobacion.de, comprobacion.armado, d, { ...base, barras: comprobacion.dibujo === "armado" });
      if (!c.valido) return c;
      e = c.valor;
    } else if (cargas) {
      const fp = this.fisicoCargas;
      if (!fp.casos.some((c) => c.id === cargas.caso)) return { valido: false, diagnosticos: [{ codigo: "visor/caso", severidad: "error", mensaje: `El caso ${cargas.caso} no existe.` }] };
      e = vistaAlzadoCargas(fp, plano, cargas.caso, d, cargas.escala, base);
    } else e = vistaAlzado(f, plano, d, { ...base, ...(extras.zapatas ? { zapatas: extras.zapatas } : {}), ...(extras.vigasCimentacion ? { vigasCimentacion: extras.vigasCimentacion } : {}), ...(extras.zapatasCombinadas ? { zapatasCombinadas: extras.zapatasCombinadas } : {}), ...(extras.zapatasCorridas ? { zapatasCorridas: extras.zapatasCorridas } : {}), ...(extras.encepados ? { encepados: extras.encepados } : {}) });
    this.escenas.set(clave, e);
    return { valido: true, valor: e };
  }

  alzado(p: PlanoPedido, diagramas?: DiagramasAlzado, reacciones?: ReaccionesAlzado, cargas?: CargasAlzado, deformada?: DeformadaPedido, comprobacion?: ComprobacionAlzado, extras: ExtrasAlzado = {}): { valido: true; valor: EscenaPreparada } | { valido: false; diagnosticos: Diagnostico[] } {
    const e = this.alzadoA4(p, diagramas, reacciones, cargas, deformada, comprobacion, extras);
    return e.valido ? { valido: true, valor: prepararEscena(e.valor) } : e;
  }

  // ─── 3D con resultados (I4) ───────────────────────────────────────────────────────────────────

  private origenC: [number, number, number] | null = null;

  /** El origen de las coordenadas del 3D: el del alámbrico, para que todo se pinte en las mismas. */
  get origen3D(): [number, number, number] {
    return (this.origenC ??= alambrico(this.proyecto.modelo).origen);
  }

  private conRampasC: boolean | null = null;

  /** ¿Tiene el modelo alguna rampa? Entonces el dibujo de sus pilares y barras necesita la compilación (LI8 y LI9). */
  get conRampas(): boolean {
    return (this.conRampasC ??= hayRampas(this.proyecto.modelo));
  }

  /** El alámbrico; con rampas, con los pilares y las barras donde los deja el cálculo (si compila). */
  alambrico(): Alambrico {
    return alambrico(this.proyecto.modelo, this.conRampas ? this.compilado : null);
  }

  private solidoC: Solido | null = null;
  private solidoLisoC: Solido | null = null;
  private piezasC: ReturnType<typeof piezasSolido> | null = null;
  private piezasLisoC: ReturnType<typeof piezasSolido> | null = null;

  /**
   * El 3D sólido (I3), en el origen del 3D y con las viguetas de la compilación si compila. Se hace
   * una vez (en el reticular grande, ~1,5 s) y se da una copia: la respuesta se va por Transferable.
   * Sin paños no usa la compilación, así que no la espera.
   */
  solido(casetones = true, zapatas?: Readonly<Record<string, Zapata>>, vigasCimentacion?: Readonly<Record<string, VigaCimentacion>>, combinadas?: Readonly<Record<string, ZapataCombinada>>, corridas?: Readonly<Record<string, ZapataCorrida>>, encepados?: EncepadosDibujo): Solido {
    const f = this.proyecto.modelo;
    // (LI8 y LI9: con rampas, también: sus pilares y barras se dibujan donde los deja el cálculo)
    const comp = f.panos?.length || this.conRampas ? this.compilado : null;
    const hacer = (c: boolean) => solido(f, this.origen3D, comp, c ? {} : { casetones: false });
    const liso = !casetones && !!f.losas?.some((l) => l.reticular);
    // CO5: con las zapatas del proyecto (van en el pedido), detrás de las piezas del modelo, que se guardan
    if ([zapatas, vigasCimentacion, combinadas, corridas, encepados?.encepados, encepados?.corridos].some((x) => x && Object.keys(x).length)) {
      const base = liso ? (this.piezasLisoC ??= piezasSolido(f, comp, { casetones: false })) : (this.piezasC ??= piezasSolido(f, comp, {}));
      return solidoDePiezas(f, this.origen3D, [...base.piezas, ...piezasZapatas(f, zapatas ?? {}, vigasCimentacion, combinadas, corridas, encepados)], base.notas);
    }
    // §8.20: sin los casetones de los reticulares (si no hay ninguno, es el mismo)
    const x = !liso ? (this.solidoC ??= hacer(true)) : (this.solidoLisoC ??= hacer(false));
    return { ...x, triangulos: x.triangulos.slice(), objeto: x.objeto.slice(), planta: x.planta.slice(), caseton: x.caseton.slice(), aristas: x.aristas.slice(), objetoArista: x.objetoArista.slice(), plantaArista: x.plantaArista.slice(), juntas: x.juntas.slice(), objetoJunta: x.objetoJunta.slice(), plantaJunta: x.plantaJunta.slice() };
  }

  /** Las cargas de un caso en el 3D (tras I4): sólo necesitan el modelo físico. */
  cargas3D(caso: string, escala?: number): { valido: true; valor: Cargas3D } | { valido: false; diagnosticos: Diagnostico[] } {
    const f = this.fisicoCargas;
    if (!f.casos.some((c) => c.id === caso)) return { valido: false, diagnosticos: [{ codigo: "visor/caso", severidad: "error", mensaje: `El caso ${caso} no existe.` }] };
    return { valido: true, valor: cargas3D(f, this.origen3D, caso, escala) };
  }

  diagramas3D(p: PedidoDiagramas3D): { valido: true; valor: Diagramas3D } | { valido: false; diagnosticos: Diagnostico[] } {
    const rr = this.rr;
    if (!rr) return { valido: false, diagnosticos: [{ codigo: "visor/sin-resultados", severidad: "error", mensaje: "Los diagramas necesitan el cálculo." }] };
    if (p.planta !== null && !this.proyecto.modelo.plantas.some((x) => x.id === p.planta)) return { valido: false, diagnosticos: [{ codigo: "visor/planta", severidad: "error", mensaje: `La planta ${p.planta} no existe.` }] };
    const conj = this.conjunto(p.combinaciones, "esfuerzos");
    if (!conj.valido) return conj;
    return { valido: true, valor: diagramas3D(rr, this.origen3D, p.esfuerzo, conj.valor, { planta: p.planta, piezas: p.piezas, ...(p.escala !== undefined ? { escala: p.escala } : {}) }) };
  }

  isovalores3D(p: PedidoIsovalores3D): { valido: true; valor: Isovalores3D } | { valido: false; diagnosticos: Diagnostico[] } {
    const rr = this.rr;
    if (!rr) return { valido: false, diagnosticos: [{ codigo: "visor/sin-resultados", severidad: "error", mensaje: "Los isovalores necesitan el cálculo." }] };
    if (p.planta !== null && !this.proyecto.modelo.plantas.some((x) => x.id === p.planta)) return { valido: false, diagnosticos: [{ codigo: "visor/planta", severidad: "error", mensaje: `La planta ${p.planta} no existe.` }] };
    const conj = this.conjunto(p.combinaciones, propositoCampo(p.campo));
    if (!conj.valido) return conj;
    return { valido: true, valor: isovalores3D(rr, this.origen3D, p.campo, conj.valor, { planta: p.planta, ...(p.superficies ? { superficies: p.superficies } : {}), ...(p.escala ? { escala: p.escala } : {}), ...(p.envolvente ? { envolvente: p.envolvente } : {}) }) };
  }

  pilares3D(p: PedidoPilares3D): { valido: true; valor: Pilares3D } | { valido: false; diagnosticos: Diagnostico[] } {
    const rr = this.rr;
    if (!rr) return { valido: false, diagnosticos: [{ codigo: "visor/sin-resultados", severidad: "error", mensaje: "Los pilares por colores necesitan el cálculo." }] };
    if (p.planta !== null && !this.proyecto.modelo.plantas.some((x) => x.id === p.planta)) return { valido: false, diagnosticos: [{ codigo: "visor/planta", severidad: "error", mensaje: `La planta ${p.planta} no existe.` }] };
    const conj = this.conjunto(p.combinaciones, "esfuerzos");
    if (!conj.valido) return conj;
    return { valido: true, valor: pilares3D(rr, this.origen3D, p.magnitud, conj.valor, p.planta) };
  }

  reacciones3D(e: EleccionCombinaciones, escala?: number): { valido: true; valor: Reacciones3D } | { valido: false; diagnosticos: Diagnostico[] } {
    const rr = this.rr;
    if (!rr) return { valido: false, diagnosticos: [{ codigo: "visor/sin-resultados", severidad: "error", mensaje: "Las reacciones necesitan el cálculo." }] };
    const conj = this.conjunto(e, "reacciones");
    if (!conj.valido) return conj;
    return reacciones3D(rr, this.origen3D, conj.valor, escala);
  }

  /** AB: el armado en el 3D (`armado.ts`): una planta o todas, con la base del pedido. */
  armado3D(p: PedidoArmado3D): { valido: true; valor: Armado3D } | { valido: false; diagnosticos: Diagnostico[] } {
    const rr = this.rr;
    if (!rr) return { valido: false, diagnosticos: [{ codigo: "visor/sin-resultados", severidad: "error", mensaje: "El armado necesita el cálculo." }] };
    if (p.planta !== null && !this.proyecto.modelo.plantas.some((x) => x.id === p.planta)) return { valido: false, diagnosticos: [{ codigo: "visor/planta", severidad: "error", mensaje: `La planta ${p.planta} no existe.` }] };
    const conj = this.conjunto(p.combinaciones, "esfuerzos");
    if (!conj.valido) return conj;
    return armado3D(rr, this.origen3D, p.armadura, conj.valor, { planta: p.planta, ...(p.escala ? { escala: p.escala } : {}), ...(p.armado ? { armado: p.armado } : {}), ...(p.soloExceso !== undefined ? { soloExceso: p.soloExceso } : {}), ...(p.filtro ? { filtro: p.filtro } : {}) });
  }

  /** AB: el valor del mapa de armado en un punto de una planta o, fuera de las franjas, por qué. */
  valorArmado(p: PedidoValorArmado): { valido: true; valor: ValorArmado | FueraArmado } | { valido: false; diagnosticos: Diagnostico[] } {
    const q = this.q;
    if (!q) return { valido: false, diagnosticos: [{ codigo: "visor/sin-resultados", severidad: "error", mensaje: "No hay resultados de esta huella." }] };
    if (!this.proyecto.modelo.plantas.some((x) => x.id === p.planta)) return { valido: false, diagnosticos: [{ codigo: "visor/planta", severidad: "error", mensaje: `La planta ${p.planta} no existe.` }] };
    const conj = this.conjunto(p.combinaciones, "esfuerzos");
    if (!conj.valido) return conj;
    return puntoArmado(q, p.planta, p.armadura, conj.valor, p.x, p.y, p.armado);
  }

  /** El valor de un mapa en un punto de una lámina, en la combinación dibujada (null: sin mapa o fuera de ella). */
  valorLamina(p: PedidoValorLamina): { valido: true; valor: ValorLamina | null } | { valido: false; diagnosticos: Diagnostico[] } {
    const rr = this.rr;
    if (!rr) return { valido: false, diagnosticos: [{ codigo: "visor/sin-resultados", severidad: "error", mensaje: "No hay resultados de esta huella." }] };
    if (!Number.isInteger(p.lamina) || p.lamina < 0 || p.lamina >= (rr.c.modelo.laminas?.length ?? 0)) return { valido: false, diagnosticos: [{ codigo: "visor/lamina", severidad: "error", mensaje: `No hay ninguna lámina ${p.lamina}.` }] };
    const proposito = propositoCampo(p.campo);
    if (p.envolvente) {
      // La de ese punto: cada combinación en él (lineal en los casos) y, de ellas, la mayor o la menor
      const conj = this.conjunto(p.combinaciones, proposito);
      if (!conj.valido) return conj;
      // (VS4: el valor de cada caso lógico en el punto; el de un caso del sismo, el de sus modos combinados en los nudos, interpolado)
      const porLogico = casosSueltos(rr.q.sup).map((c) => valorEnLamina(rr, p.campo, c, p.lamina, p.punto));
      const h = porLogico[0];
      if (!h) return { valido: true, valor: null };
      const valores = Float64Array.from(porLogico, (x) => x!.valor);
      let mejor = { valor: p.envolvente === "max" ? -Infinity : Infinity, comb: "" };
      conj.valor.factores.forEach((f, kc) => {
        const v = rr.q.sup.combinarLogico(valores, 1, f)[0]!;
        if (p.envolvente === "max" ? v > mejor.valor : v < mejor.valor) mejor = { valor: v, comb: conj.valor.nombres[kc]! };
      });
      return { valido: true, valor: { valor: mejor.valor, objeto: h.objeto, planta: h.planta, unidad: UNIDADES_CAMPO[p.campo], lamina: p.lamina, comb: mejor.comb } };
    }
    if (p.nombre === undefined) return { valido: false, diagnosticos: [{ codigo: "visor/combinacion", severidad: "error", mensaje: "Falta la combinación dibujada." }] };
    const conj = this.conjunto({ tipo: "una", de: p.combinaciones, nombre: p.nombre }, proposito);
    if (!conj.valido) return conj;
    const v = valorEnLamina(rr, p.campo, conj.valor.factores[0]!, p.lamina, p.punto);
    return { valido: true, valor: v ? { ...v, unidad: UNIDADES_CAMPO[p.campo], lamina: p.lamina, comb: p.nombre } : null };
  }

  escenaDe(fu: FuenteEscena): { valido: true; valor: Escena } | { valido: false; diagnosticos: Diagnostico[] } {
    return fu.tipo === "planta" ? this.escenaA4(fu.planta, fu.vista) : this.alzadoA4(fu.plano, fu.diagramas, fu.reacciones, fu.cargas, fu.deformada, fu.comprobacion, { ...(fu.pilares ? { pilares: fu.pilares } : {}), ...(fu.muros ? { muros: fu.muros } : {}), ...(fu.zapatas ? { zapatas: fu.zapatas } : {}), ...(fu.vigasCimentacion ? { vigasCimentacion: fu.vigasCimentacion } : {}), ...(fu.zapatasCombinadas ? { zapatasCombinadas: fu.zapatasCombinadas } : {}), ...(fu.zapatasCorridas ? { zapatasCorridas: fu.zapatasCorridas } : {}), ...(fu.encepados ? { encepados: fu.encepados } : {}) });
  }

  /**
   * VC2: lo que dibuja una deformada en planta o en alzado: los desplazamientos de la del 3D
   * (`desplazamientos`, también su error con el sismo del programa) con los factores de su
   * combinación para los rótulos, o la forma de un modo, sin ellos.
   */
  private deformadaDibujo(p: DeformadaPedido): { valido: true; valor: DeformadaDibujo } | { valido: false; diagnosticos: Diagnostico[] } {
    if ("modo" in p) {
      const m = this.modo(p.modo);
      return m.valido ? { valido: true, valor: { u: m.valor.u, escala: p.escala, etiqueta: m.valor.etiqueta } } : m;
    }
    const d = desplazamientos(this, p.combinaciones);
    if (!d.valido) return d;
    const conj = this.conjunto(p.combinaciones, "desplazamientos");
    if (!conj.valido) return conj;
    return { valido: true, valor: { u: d.valor.u, escala: p.escala, etiqueta: d.valor.etiqueta, factores: conj.valor.factores[0]!, comb: d.valor.comb } };
  }

  /** El plano de un alzado pedido, o null. */
  private planoDe(p: PlanoPedido): PlanoAlzado | null {
    if ("eje" in p) return planoDeEje(this.proyecto.modelo, p.eje, p.profundidad);
    return p.desde[0] === p.hasta[0] && p.desde[1] === p.hasta[1] ? null : { desde: p.desde, hasta: p.hasta, ...(p.profundidad !== undefined ? { profundidad: p.profundidad } : {}) };
  }

  /** VC5: lo que hay bajo un punto de una escena plana con resultados (`Objetivo2D`), o null. */
  objetivo(fu: FuenteEscena, punto: readonly [number, number], radio: number, filtro?: FiltroObjetos): Objetivo2D | null {
    const rr = this.rr;
    if (!rr) return null;
    const q: Vec2 = [punto[0], punto[1]];
    const plano = fu.tipo === "alzado" ? this.planoDe(fu.plano) : null;
    if (fu.tipo === "alzado" && fu.muros && "magnitud" in fu.muros) return null;
    if (fu.tipo === "alzado" && fu.muros) return plano ? (s => (s ? { tipo: "lamina", ...s } : null))(laminaMuroEn(rr, plano, q)) : null;
    const diagramas = fu.tipo === "alzado" ? !!fu.diagramas : fu.vista.vista === "vigas";
    const pilares = fu.tipo === "alzado" ? !!fu.pilares : fu.vista.vista === "pilares-n";
    const reacciones = fu.tipo === "alzado" ? !!fu.reacciones : fu.vista.vista === "reacciones";
    if (!diagramas && !pilares && !reacciones) return null;
    const el = this.elegir(fu, punto, radio, undefined, pilares ? ["pilar"] : undefined, filtro);
    if (!el) return null;
    const id = el.objeto;
    if (reacciones) return { tipo: "reaccion", objeto: id };
    if (pilares) {
      if (fu.tipo === "planta") return { tipo: "pilar", pilar: id, planta: fu.planta };
      // En el alzado, el tramo de la cota del punto: la planta de su cabeza
      const pl = this.proyecto.modelo.plantas;
      const cotas = cotasPlantas(pl);
      for (let k = 0; k < pl.length; k++) {
        const [z1, z0] = [cotas[k], cotas[k + 1]];
        if (z1 !== null && z1 !== undefined && z0 !== null && z0 !== undefined && q[1] > z0 && q[1] <= z1 + 1e-9) return { tipo: "pilar", pilar: id, planta: pl[k]!.id };
      }
      return null;
    }
    // Diagramas: la estación de la pieza más cercana al punto, por el eje de sus tramos en la vista
    const a2 = (v: readonly number[]): Vec2 => {
      if (!plano) return [v[0]!, v[1]!];
      const L = Math.hypot(plano.hasta[0] - plano.desde[0], plano.hasta[1] - plano.desde[1]);
      return [((v[0]! - plano.desde[0]) * (plano.hasta[0] - plano.desde[0]) + (v[1]! - plano.desde[1]) * (plano.hasta[1] - plano.desde[1])) / L, v[2]!];
    };
    let mejor: { d: number; s: number; p: [number, number, number] } | null = null;
    for (const tr of tramosEspacio(rr, id, canonico3D)) {
      if (fu.tipo === "planta" && tr.planta !== fu.planta) continue;
      const [a, b] = [a2(tr.a), a2(tr.b)];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const l2 = dx * dx + dy * dy;
      // Un pilar en planta es un punto: no tiene estación que leer
      if (l2 < 1e-12) continue;
      const f = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2));
      const d = Math.hypot(a[0] + f * dx - q[0], a[1] + f * dy - q[1]);
      if (!mejor || d < mejor.d) mejor = { d, s: tr.t.s0 + f * (tr.t.s1 - tr.t.s0), p: [tr.a[0] + f * (tr.b[0] - tr.a[0]), tr.a[1] + f * (tr.b[1] - tr.a[1]), tr.a[2] + f * (tr.b[2] - tr.a[2])] };
    }
    return mejor ? { tipo: "barra", pieza: id, s: mejor.s, p: mejor.p } : null;
  }

  /** El objeto bajo un punto de una escena (o, con `objetos`, esos objetos), resaltado. */
  elegir(fu: FuenteEscena, punto: readonly [number, number] | null, radio: number, objetos?: readonly string[], elegibles?: readonly TipoElegible[], filtro?: FiltroObjetos, tras?: string): Eleccion | null {
    const e = this.escenaDe(fu);
    if (!e.valido) return null;
    if (objetos !== undefined) return objetos.length ? resaltar(e.valor, objetos) : null;
    return punto ? elegir(e.valor, punto, radio, this.admiteVisible(elegibles, filtro), tras) : null;
  }

  /** Los objetos de una ventana de una escena (`elegirVentana`). */
  ventana(fu: FuenteEscena, caja: [number, number, number, number], modo: "dentro" | "toca", elegibles?: readonly TipoElegible[], filtro?: FiltroObjetos): string[] {
    const e = this.escenaDe(fu);
    return e.valido ? elegirVentana(e.valor, caja, modo, this.admiteVisible(elegibles, filtro)) : [];
  }

  /** Lo de unos tipos (`admite`) que además se ve con el filtro de la vista (VC6: lo aislado y lo oculto). */
  private admiteVisible(elegibles: readonly TipoElegible[] | undefined, filtro: FiltroObjetos | undefined): ((objeto: string) => boolean) | undefined {
    const a = this.admite(elegibles);
    const v = visibleConFiltro(filtro);
    if (!v) return a;
    return a ? (o) => a(o) && v(o) : v;
  }

  /** Los objetos del proyecto de unos tipos (`TipoElegible`), como predicado; sin tipos, todos. */
  private admite(elegibles: readonly TipoElegible[] | undefined): ((objeto: string) => boolean) | undefined {
    if (!elegibles?.length) return undefined;
    // ZT: con lo que la cimentación en el cálculo añade (las vigas C-… y las losas Z-…), que se dibujan
    // en las vistas de resultados (en las del modelo no están, y no se eligen)
    const m = this.calculo.modelo;
    const ids = new Set<string>();
    const losas = new Set<string>();
    const vigasCimentacion = elegibles.includes("vigaCimentacion");
    for (const t of elegibles) {
      if (t === "pilar") for (const x of m.pilares ?? []) ids.add(x.id);
      else if (t === "viga") for (const x of m.vigas ?? []) ids.add(x.id);
      else if (t === "barra") for (const x of m.barras ?? []) ids.add(x.id);
      else if (t === "muro") for (const x of m.muros ?? []) ids.add(x.id);
      else if (t === "escalera") for (const x of m.escaleras ?? []) ids.add(x.id);
      // CO4-9: las puntas de los muros («M2:inicio»)
      else if (t === "punta") for (const x of m.muros ?? []) ids.add(idPunta(x.id, "inicio")).add(idPunta(x.id, "fin"));
      else if (t === "vigaCimentacion") continue;
      else if (t === "pano") for (const x of m.panos ?? []) ids.add(x.id);
      else for (const x of m.losas ?? []) losas.add(x.id);
    }
    return (o) => {
      if (ids.has(o) || losas.has(o)) return true;
      // CO5-j, ZC y MU5: con las zapatas, sus vigas de cimentación, sus combinadas y las corridas de los muros
      if (vigasCimentacion && (o.endsWith("/VC") || o.endsWith("/ZC") || o.endsWith("/ZK") || o.endsWith("/EC") || pilarDeZapata(o) !== null || pilarDeEncepado(o) !== null)) return true;
      // Un refuerzo o una zona de cercos de una losa: «<losa>/R<n>», «<losa>/C<n>»
      const k = o.lastIndexOf("/");
      return k > 0 && losas.has(o.slice(0, k)) && /^[RC]\d+$/.test(o.slice(k + 1));
    };
  }
}

/** sha256 en hexadecimal de unos bytes, con el SubtleCrypto del entorno (navegador, worker, Node o Bun). */
export async function sha256Bytes(bytes: Uint8Array): Promise<string> {
  const h = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>));
  return Array.from(h, (b) => b.toString(16).padStart(2, "0")).join("");
}
