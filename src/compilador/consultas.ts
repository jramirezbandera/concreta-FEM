/**
 * Consultas por objeto físico (C5.4, H35, H36, A1): lo que piden los módulos de comprobación de
 * Concreta y la capa de agente, sacado del cálculo por el mapeo y nunca por proximidad (§8.1).
 *
 * Convenios: los del motor y de C1–C5, sin cambiar ningún signo. Los cambios hacia cada módulo (el
 * axil de compresión positivo de rcColumns, los |M| de las vigas…) son de sus extractores, en un
 * solo sitio (H02, H35).
 * - Unidades kN y m (D1); giros en rad.
 * - Esfuerzos [N, Vy, Vz, T, My, Mz] en los ejes locales de la pieza (cabecera de `fisico.ts`), con
 *   el convenio de las barras: N > 0 es tracción; en una viga, My > 0 tracciona la cara inferior
 *   (momento de vano) y Vz es el cortante vertical; en un pilar, My es el momento que flecta en el
 *   plano de su canto h (el de la armadura de las caras de ancho b) y Mz, en el del ancho b.
 * - Desplazamientos y reacciones en ejes globales; los momentos de una resultante, respecto a su
 *   punto.
 *
 * Qué es lineal y qué no:
 * - Los esfuerzos en un punto fijo (cabeza y base de un pilar, una estación de banda, un machón,
 *   una reacción, el maestro de una planta) son lineales en los casos: se dan por caso base (n
 *   valores por caso, seguidos) y una combinación es `Consultas.combinar(v, n, factores)`.
 * - Los máximos sobre una región (el vano de una viga, la flecha de una losa, el desplome de una
 *   planta) no lo son: el máximo de una combinación no es la combinación de los máximos. Esas
 *   consultas reciben los factores de una combinación (o de un caso, `factoresCaso`) y la buscan en
 *   ella, de forma exacta en las barras (diagramas combinados) y nudo a nudo en las losas.
 *
 * Una consulta a un objeto que no existe, o con factores que no casan con los casos, no lanza: da su
 * diagnóstico con el id (`Respuesta`).
 *
 * Casos base y casos lógicos (VS3, `src/motor/espectral.ts`): `casos` son los casos base, los
 * resultados lineales que hay; sin sismo, los del modelo. Con el sismo del programa (`acciones.sismo`
 * con `ab`), detrás van los modos de vibración, uno por caso base, y los casos del modelo físico
 * (`fisico.casos`, los **lógicos**: los que llevan factor en una combinación) acaban en `EX+e`,
 * `EX-e`, `EY+e` y `EY-e`, que no son casos base: su valor en cada variable es la combinación de los
 * de los modos. Los factores de todas las consultas son los de los casos lógicos, y **nadie los
 * aplica a mano**: `combinar`, `sup` (la `Superposicion`) o `diagramaBarra`. Los desplazamientos de
 * los casos del sismo van multiplicados por μ.
 */
import { generarCombinaciones, type Combinacion, type OpcionesCombinaciones } from "../combinaciones/generador.ts";
import { casosCombinacion } from "./accionesCaso.ts";
import { DiagramaBarra } from "../elementos/cargasBarra.ts";
import { CamposLaminas } from "../motor/campos.ts";
import { CasosEfimeros } from "../motor/casosEfimeros.ts";
import { Cortes } from "../motor/cortes.ts";
import { mismosCortes } from "../elementos/tramos.ts";
import { DiagramaCompuesto, EspectralBarra, esfuerzosPartidos, leerDiagrama, nuevaLectura, type DiagramaLeible, type EsfuerzosPartidos } from "../motor/diagramaCompuesto.ts";
import { Diagnosticos, type Diagnostico } from "../motor/diagnosticos.ts";
import { combinarModos, modeloConModos, respuestasModales, Superposicion, type CasoEspectral, type PartesCombinacion } from "../motor/espectral.ts";
import type { ModeloAnalitico, ModoVibracion, ResultadoCaso, ResultadoModal, Vec3 } from "../motor/modelo.ts";
import { alineacionesLosa, semiextension } from "./bandas.ts";
import { EsfuerzosBandas, type EstacionResultado, type LineaReparto } from "./esfuerzosBandas.ts";
import { EsfuerzosFranjas, type DemandasEstacionFranja, type EnvolventeEstacionFranja, type ResultadoFranja } from "./esfuerzosFranjas.ts";
import { EsfuerzosMuros, tramosMalla, type Dintel, type Machon } from "./esfuerzosMuros.ts";
import { EsfuerzosFranjasMuros, type DemandasEstacionMuro, type EnvolventeEstacionMuro, type FranjaMuro, type PerfilBaseTramo, type ResultadoFranjaMuro } from "./franjasMuros.ts";
import type { Franja } from "./franjas.ts";
import { resolverOpciones, type ModeloFisico, type OpcionesCompilacion, type Pilar, type Seccion, type Vec2 } from "./fisico.ts";
import { piezasPorTramo } from "./cimentacion.ts";
import { puntosTramo } from "./terrenoMuros.ts";
import { huellaPilar } from "./geometria2d.ts";
import type { Mapeo } from "./mapeo.ts";
import { diafragmaDe } from "./piezas.ts";
import { suspensionViga, type SuspensionViga } from "./suspension.ts";
import { cargasFabrica, type CargasFabrica } from "./cargasFabrica.ts";
import { IndicePunzonamiento, losaEnHuella, N_PUNTA, N_TRANSMITIDO, transmitidoPilar, transmitidoPunta, type ExtremoMuro, type TransmitidoPilar, type TransmitidoPunta } from "./punzonamiento.ts";
import { EsfuerzosPiezas, type TramoFlexible } from "./resultados.ts";
import { amplificar, calcularSegundoOrden, coeficientes, diagnosticosSegundoOrden, maximos, opcionesSegundoOrden, type CoeficienteHipotesis, type MaximoHipotesis, type SegundoOrdenCalculado } from "./segundoOrden.ts";
import { calcularSismo, sismoDelCalculo, tieneEspectro, type EspectroSismo, type SismoCalculado } from "./sismo.ts";
import { validar, type Contexto, type LosaCompilada, type MuroCompilado } from "./validar.ts";
import { dimensionesPlanta, resolverViento } from "./viento.ts";
import { resolverEscaleras, type EscaleraCalculada } from "./escaleras.ts";
import { calcularImperfeccion, resolverImperfeccion, type ImperfeccionCalculada } from "./imperfeccion.ts";
import { Recientes } from "../motor/recientes.ts";
import { DESPLAZAMIENTO_SIN_SEGUNDO_ORDEN, LIMITE_SEGUNDO_ORDEN, periodoFundamental, simplificado } from "../normas/ncse02.ts";

/**
 * A2-60: los cortes de machones o dinteles que no valen (sus esfuerzos son NaN), en un aviso. También
 * los que valen con alguna componente sin valor (MU3-1: la cabeza de un machón en la cota de un forjado
 * con diafragma rígido, que parte el corte: `corte/restriccion-partida` del motor, que no llegaba aquí).
 */
export function cortesNoValidos(muro: string, cortes: readonly (readonly [string, { valido: boolean; esfuerzos?: ArrayLike<number> }])[]): Diagnostico[] {
  const malos = cortes.filter(([, c]) => !c.valido || (c.esfuerzos !== undefined && !Array.prototype.every.call(c.esfuerzos, Number.isFinite))).map(([n]) => n);
  return malos.length ? [{ codigo: "muro/corte-no-valido", severidad: "aviso", mensaje: `En el muro ${muro}, ${malos.length === 1 ? "el corte" : "los cortes"} ${malos.join(", ")} no ${malos.length === 1 ? "vale" : "valen"}: sus esfuerzos van sin valor (NaN).`, ids: [muro] }] : [];
}

export type Respuesta<T> = { valido: true; valor: T; diagnosticos: Diagnostico[] } | { valido: false; diagnosticos: Diagnostico[] };

/** Barras de las que se guarda lo que no depende de la combinación en los diagramas con sismo (`Consultas.diagramaBarra`). */
const BARRAS_RECIENTES = 256;
/**
 * Barras de las que se guarda el diagrama ya combinado de cada combinación pedida: quien busca la
 * envolvente de una pieza y luego los extremos de sus vanos, o mueve la estación de una viga, pide
 * las mismas combinaciones de las mismas barras, y combinar es casi todo lo que cuesta. Lo que sale
 * se rehace con las mismas cuentas.
 */
const BARRAS_COMBINADAS = 192;

/** Seno mínimo del ángulo entre una pieza y un muro o una viga para que sea su apoyo (≈ 5,7°): más paralelos, la pieza corre por ellos. */
export const SENO_MINIMO_APOYO = 0.1;

/** Esfuerzos de una sección de una pieza: su estación y [N, Vy, Vz, T, My, Mz] por caso (6·nc) o de una combinación (6). */
export interface SeccionPieza {
  s: number;
  esfuerzos: Float64Array;
}

export interface TramoPilar {
  /** Planta de su cabeza y de su base. */
  planta: string;
  plantaBase: string;
  /** De cota a cota, m. La longitud de pandeo la decide el módulo. */
  longitud: number;
  seccion: string;
  /** Giro del canto h en planta, grados desde +X (los ejes de los esfuerzos). */
  giro: number;
  /** En los extremos de su tramo flexible: la base (justo encima de su zona rígida) y la cabeza (justo debajo). */
  base: SeccionPieza;
  cabeza: SeccionPieza;
  /** A media altura de su tramo flexible (CO1-f: la sección de los cercos del centro). */
  centro: SeccionPieza;
  /** Fase LI (LI2): una rampa lo cruza a media altura y lo parte en varias barras; base y cabeza son las del tramo entero. */
  partido?: true;
  /** Sus esfuerzos no van en línea recta de la base a la cabeza (lleva cargas a lo largo): el peor punto puede ser interior (`interiorPieza`). */
  curvo?: true;
  /**
   * Fase LI8: los trozos de un tramo sujeto a media altura (por una rampa que lo cruza, o por el forjado
   * de la planta cuando la sección cambia en la rampa), de abajo arriba: cada uno, de su base a su cabeza,
   * con su longitud entre nudos. Se comprueban uno a uno. Sin él, el tramo es un solo trozo.
   */
  trozos?: TrozoPilar[];
}

/** Un trozo de un tramo de pilar (`TramoPilar.trozos`). */
export interface TrozoPilar {
  /** Entre sus dos nudos, m. */
  longitud: number;
  base: SeccionPieza;
  cabeza: SeccionPieza;
  centro: SeccionPieza;
  /** Como `TramoPilar.curvo`. */
  curvo?: true;
}

/** Una barra entre dos niveles (fase BN), para sus comprobaciones (fase AE). */
export interface BarraConsulta {
  seccion: string;
  /** Entre sus dos nudos, m (la longitud del sistema). */
  longitud: number;
  soloTraccion: boolean;
  /** Las plantas de su inicio y de su fin. */
  plantas: [string, string];
  /** En los extremos de su tramo flexible y a media longitud, por caso base. */
  inicio: SeccionPieza;
  centro: SeccionPieza;
  fin: SeccionPieza;
  /** Como `TramoPilar.curvo`. */
  curvo?: true;
}

export interface ApoyoPieza {
  /** Objeto físico que apoya la pieza en ese nudo. */
  objeto: string;
  tipo: "pilar" | "muro" | "apoyo" | "viga" | "losa";
  /** Estación del nudo (el eje del apoyo) a lo largo de la pieza. */
  s: number;
  /** Estaciones de sus caras: s ∓ media anchura del apoyo a lo largo de la pieza. */
  caras: [number, number];
}

export interface VanoPieza {
  /** Estaciones de sus extremos: las caras de sus apoyos, o el extremo libre de un voladizo. */
  desde: number;
  hasta: number;
  apoyoInicio: ApoyoPieza | null;
  apoyoFin: ApoyoPieza | null;
  /** Tiene algún tramo con torsión de equilibrio (C4-k): su torsión hay que dimensionarla. */
  torsionEquilibrio: boolean;
}

export interface PiezaVanos {
  tipo: "viga" | "vigueta";
  apoyos: ApoyoPieza[];
  vanos: VanoPieza[];
  /**
   * El axil no tiene valor (C1-d): la viga está en el plano de un diafragma rígido, que impide su
   * alargamiento; el axil de atado lo lleva el diafragma, y el de la barra sale nulo.
   */
  axilSinValor: boolean;
}

export interface ExtremoDiagrama {
  s: number;
  valor: number;
  /**
   * VS-o: [N, Vy, Vz, T, My, Mz] en ese punto (por el lado del extremo), partidos
   * (`DiagramaCompuesto.partidoEn`): sin el sismo del programa, `estatica` son los concomitantes de la
   * combinación y `sismo`, ceros; con él, la parte estática y la amplitud del sismo de cada esfuerzo,
   * para los signos pésimos de las comprobaciones que juntan varios (cortante con torsión, flexión con
   * cortante).
   */
  partes: EsfuerzosPartidos;
}

/** Esfuerzos de un vano en una combinación (o un caso). */
export interface EsfuerzosVano {
  /** [N, Vy, Vz, T, My, Mz] en sus extremos (las caras o, si caen en una zona rígida, el extremo del tramo flexible). */
  inicio: SeccionPieza;
  fin: SeccionPieza;
  /** Máximo y mínimo de My (exactos: los extremos del diagrama combinado), de Vz y de T dentro del vano. */
  maxMy: ExtremoDiagrama;
  minMy: ExtremoDiagrama;
  maxVz: ExtremoDiagrama;
  minVz: ExtremoDiagrama;
  maxT: ExtremoDiagrama;
  minT: ExtremoDiagrama;
}

export interface Resultante {
  /** Punto de reducción (global) y nudos que suma. */
  punto: Vec3;
  nudos: number;
  /**
   * De las reacciones, los nudos coartados que el objeto comparte con otros (A2-47): cada uno entra
   * con su parte (los de un pilar o un apoyo puntual son suyos frente a un muro o un apoyo lineal;
   * entre objetos del mismo tipo, a partes iguales), así que la suma de todos los objetos es el total.
   * Sólo en las reacciones; 0 si no comparte ninguno.
   */
  compartidos?: number;
  /** [Fx, Fy, Fz, Mx, My, Mz] globales por caso (6·nc), con los momentos respecto a `punto`. */
  resultante: Float64Array;
}

export interface PlantaConsulta {
  cota: number;
  /** Maestro del diafragma rígido: su punto y [ux, uy, rz] por caso (3·nc); null sin diafragma rígido. */
  maestro: { punto: Vec3; u: Float64Array } | null;
}

/** Masa de una planta con diafragma rígido en el análisis modal (VS2). */
export interface PlantaModal {
  planta: string;
  cota: number;
  /** Masa, t; centro de masas, m; inercia de giro respecto a él, t·m². */
  masa: number;
  cm: [number, number];
  J: number;
  /** De la masa, la de los nudos que no son del diafragma y le llegan por su cota, t. */
  repartida: number;
}

/** El análisis modal por plantas: `forma` y `fuerzas` de cada modo van de 3 en 3, en el orden de `plantas`. */
export interface ModosConsulta {
  g: number;
  masas: ResultadoModal["masas"];
  cm: [number, number];
  plantas: PlantaModal[];
  modos: readonly ModoVibracion[];
  /** VS6, con la masa en los nudos: fracción de la masa que no mueven estos modos, en X y en Y (entra como una respuesta estática). */
  residual?: [number, number];
}

/** Un nivel (las plantas de una cota) en el sismo de una dirección (VS3). */
export interface NivelSismo {
  /** Plantas con diafragma rígido en esa cota. */
  plantas: string[];
  cota: number;
  /** Masa, t. */
  masa: number;
  /**
   * Cortante combinado bajo el nivel y fuerza equivalente (la combinación de las fuerzas del nivel en
   * cada modo, como CYPECAD: VS3-d; las de todos los niveles suman más que el cortante en la base), kN.
   */
  cortante: number;
  fuerza: number;
  /** Excentricidad accidental, m, y par de su torsor, kN·m (sumados los de sus plantas). */
  excentricidad: number;
  par: number;
  /** Desplazamiento combinado del nivel y deriva respecto al de debajo, m, ya por μ. */
  desplazamiento: number;
  deriva: number;
  /** Altura hasta el nivel de debajo (el más bajo, hasta la planta más baja), m. */
  altura: number;
  /** Art. 3.8: θ = P·d/(V·h), con P el peso sísmico del nivel y de los de encima. */
  theta: number;
}

/** El sismo en una dirección (VS3). */
export interface DireccionSismo {
  eje: "X" | "Y";
  /** μ y β = ν/μ de la dirección. */
  mu: number;
  beta: number;
  /** Se ha tomado α = 2,5 por encima de TB (C > 1,8 con el periodo fundamental mayor que TB, art. 2.4). */
  mesetaLarga: boolean;
  /** El modo de más masa efectiva en la dirección (el que da el signo): su número (1, el de mayor periodo), su periodo y su fracción de masa. */
  dominante: { modo: number; periodo: number; masaEfectiva: number };
  /** Cortante combinado en la base, kN; peso sísmico (la masa de los diafragmas por g), kN; y su cociente. */
  basal: number;
  peso: number;
  coeficiente: number;
  /** Por modo: periodo (s), αᵢ del art. 3.6.2.2, aceleración (m/s²), fracción de masa en la dirección y cortante en la base (kN, con signo). */
  modos: { periodo: number; alfa: number; aceleracion: number; masaEfectiva: number; basal: number }[];
  /** VS6, con la masa en los nudos: la que no mueven los modos (fracción), su aceleración (la mayor del espectro, m/s²) y su cortante en la base, kN. */
  residual?: { masa: number; aceleracion: number; basal: number };
  /** De arriba abajo. */
  niveles: NivelSismo[];
  /** El mayor desplazamiento combinado (por μ), m, y la mayor θ. */
  desplazamientoMaximo: number;
  thetaMaxima: number;
  /**
   * El cortante en la base del método simplificado (art. 3.7), sólo para contrastar (VS-j): con el
   * periodo del modo dominante y, si el sistema estructural tiene expresión que se pueda evaluar, con
   * el periodo fundamental aproximado del art. 3.7.2.2.
   */
  simplificado: { origen: "modal" | "formula"; TF: number; modos: number; basal: number }[];
}

/** El sismo del programa (VS3): el espectro, la respuesta en X y en Y y sus casos. */
export interface SismoConsulta {
  espectro: EspectroSismo;
  g: number;
  /** Los casos del sismo, al final de los casos del modelo. */
  casos: string[];
  direcciones: [DireccionSismo, DireccionSismo];
  /** ES4: lo mismo con las escaleras unidas a los forjados dentro del cálculo: el periodo del modo dominante y el cortante en la base. */
  conEscaleras?: SismoConEscaleras;
}

export interface SismoConEscaleras {
  escaleras: string[];
  direcciones: { eje: "X" | "Y"; T: number; cortanteBasal: number }[];
}

export interface Desplome {
  pilar: string;
  /** Desplazamiento horizontal de su nudo en la planta respecto al de la planta de abajo (m). */
  dx: number;
  dy: number;
  d: number;
  /** d / altura de la planta. */
  relativo: number;
}

export interface Desplomes {
  /** Altura entre la planta y la de abajo, m. */
  altura: number;
  pilares: Desplome[];
  /** El mayor desplome relativo (null si no hay pilares entre las dos plantas). */
  maximo: Desplome | null;
}

export interface FlechaPunto {
  nudo: number;
  punto: Vec3;
  /** Flecha hacia abajo, m (positiva hacia abajo). */
  flecha: number;
}

export interface Recuadro {
  /** Pilares de sus esquinas: (i, j), (i, j+1), (i+1, j), (i+1, j+1) de las alineaciones. */
  pilares: [string, string, string, string];
  /** La mayor flecha relativa a sus esquinas (la uz de la losa menos la interpolación bilineal de las de sus pilares), positiva hacia abajo. */
  maxima: FlechaPunto | null;
}

export interface Flechas {
  /** La mayor flecha absoluta de la losa (uz más negativa), positiva hacia abajo. */
  maxima: FlechaPunto;
  /** Recuadros entre cuatro pilares de dos alineaciones consecutivas de cada dirección (las de las bandas, C5-b). */
  recuadros: Recuadro[];
}

/** Lo de las flechas de una losa que no depende de la combinación (`geometriaFlechas`). */
interface GeometriaFlechas {
  nudos: number[];
  recuadros: { pilares: [string, string, string, string]; esquinas: number[]; nudos: number[]; xi: number[]; eta: number[] }[];
}

const ANCHO_POR_FORMA = (s: Seccion): number => (s.forma === "rectangular" ? s.b : s.forma === "T" ? s.bw : s.forma === "circular" ? s.D : s.forma === "general" ? (s.b ?? 0) : 0);

/** Sección del tramo de pilar cuya cabeza está en la planta, o la del pilar. */
const seccionPilarEn = (p: Pilar, planta: string): string => p.tramos?.find((t) => t.planta === planta)?.seccion ?? p.seccion;

export class Consultas {
  /** El modelo físico, con los casos del programa: `fisico.casos` son los casos lógicos (cabecera). */
  readonly fisico: ModeloFisico;
  private escalerasC: EscaleraCalculada[] | undefined;
  /** ES: las escaleras del modelo, calculadas aparte (`escaleras.ts`). */
  get escaleras(): readonly EscaleraCalculada[] {
    return (this.escalerasC ??= resolverEscaleras(this.fisico).calculadas);
  }
  /** El modelo analítico; con el sismo del programa, con un caso por modo detrás de los suyos. */
  readonly modelo: ModeloAnalitico;
  /** El modelo analítico tal como se compiló (sin los casos de los modos): con él se sabe si otra compilación es la de estas consultas. */
  readonly compilado: ModeloAnalitico;
  readonly mapeo: Mapeo;
  /** Los casos base: los resultados del cálculo y, con el sismo del programa, los de cada modo. */
  readonly casos: readonly ResultadoCaso[];
  /** VS2: el análisis modal del cálculo (sólo con `acciones.sismo` en el proyecto). */
  readonly modal: ResultadoModal | null;
  /** VS3: de los factores de los casos lógicos a los valores de los casos base. */
  readonly sup: Superposicion;
  /** VS3: el sismo del programa (espectro, respuesta en X y en Y); null sin `ab` o sin modos. */
  readonly sismoCalculado: SismoCalculado | null;
  private readonly ctx: Contexto;
  private readonly opciones: OpcionesCompilacion;
  private piezasC?: EsfuerzosPiezas;
  private bandasC?: EsfuerzosBandas;
  private franjasC?: EsfuerzosFranjas;
  private camposC?: CamposLaminas;
  private cortesC?: Cortes;
  private efimerosC?: CasosEfimeros;
  private murosC?: EsfuerzosMuros;
  private readonly fabricaC = new Map<string, CargasFabrica>();
  private franjasMurosC?: EsfuerzosFranjasMuros;
  private punzC?: IndicePunzonamiento;
  private readonly transmitidos = new Map<string, TransmitidoPilar | null>();
  /** SO: el segundo orden global de este cálculo, una vez (`segundoOrdenCalculado`). */
  private soC?: SegundoOrdenCalculado;
  private readonly flechasGeo = new Map<string, GeometriaFlechas>();
  /** VS3: de las últimas barras con diagramas de combinaciones con sismo, lo que no depende de la combinación (`diagramaBarra`). */
  private readonly combinacionesVistas = new WeakMap<object, { copia: Float64Array; partes: PartesCombinacion; clave: string }>();
  private readonly combinados = new Recientes<number, Map<object, DiagramaBarra | DiagramaCompuesto>>(BARRAS_COMBINADAS);
  private readonly barrasSismo = new Map<number, { extremos: Map<Int32Array, Float64Array>; espectrales: Map<CasoEspectral, EspectralBarra>; estaticos: Map<string, DiagramaBarra> }>();
  private readonly apoyoEnNudo = new Map<number, string>();
  private readonly coartado = new Set<number>();
  private readonly nudoPorId = new Map<string, number>();

  /**
   * @param fisico el modelo físico que se compiló (con sus bandas) y `opciones`, las de la compilación.
   * @param compilado su modelo analítico y su mapeo; `casos`, los resultados de un cálculo válido;
   * `modal`, su análisis modal, si lo tiene.
   */
  constructor(fisico: ModeloFisico, compilado: { modelo: ModeloAnalitico; mapeo: Mapeo }, casos: readonly ResultadoCaso[], opciones: OpcionesCompilacion = {}, modal?: ResultadoModal | null) {
    // VS1: con los casos y las cargas del viento del programa, al final, como en la compilación: los
    // casos del modelo físico casan uno a uno con los resultados
    // IG: y detrás, los de la imperfección geométrica global
    fisico = resolverImperfeccion(resolverViento(fisico).modelo).modelo;
    this.mapeo = compilado.mapeo;
    this.compilado = compilado.modelo;
    this.modal = modal ?? null;
    this.opciones = opciones;
    const diag = new Diagnosticos();
    const ctx = validar(fisico, resolverOpciones(opciones), diag);
    if (!ctx || diag.hayErrores) throw new Error("Consultas: el modelo físico no es válido (tiene que ser el que se compiló)");
    if (casos.length !== compilado.modelo.casos.length) throw new Error(`Consultas: ${casos.length} resultados para ${compilado.modelo.casos.length} casos`);
    this.ctx = ctx;
    // VS3: con el espectro y los modos, los modos son casos base y los casos del sismo, lógicos
    const md = this.modal;
    const sismo = md
      ? sismoDelCalculo(
          calcularSismo(fisico)?.espectro ?? null,
          md,
          casos.length,
          (k) => this.plantaDeNivel(md.diafragmas[k]!),
          (planta) => dimensionesPlanta(fisico, ctx.planta.get(planta)!),
        )
      : null;
    this.sismoCalculado = sismo;
    if (sismo && sismo.logicos.length) {
      this.modelo = modeloConModos(compilado.modelo, sismo.casosBase);
      this.casos = [...casos, ...sismo.resultadosBase];
      this.fisico = { ...fisico, casos: [...fisico.casos, ...sismo.casos] };
      this.sup = new Superposicion(this.casos.length, [...fisico.casos.map((c, base) => ({ id: c.id, base })), ...sismo.logicos]);
    } else {
      this.modelo = compilado.modelo;
      this.casos = casos;
      this.fisico = fisico;
      this.sup = Superposicion.directa(fisico.casos.map((c) => c.id));
    }
    for (const [id, n] of Object.entries(this.mapeo.apoyos)) this.apoyoEnNudo.set(n, id);
    for (const a of this.modelo.apoyos ?? []) this.coartado.add(a.nudo);
    this.modelo.nudos.forEach((n, i) => this.nudoPorId.set(n.id, i));
  }

  /** Número de casos base: los de `casos` (lo que mide un vector «por caso» de una consulta). */
  get nb(): number {
    return this.casos.length;
  }

  /** Número de casos lógicos: los de `fisico.casos`, los que llevan factor. */
  get nl(): number {
    return this.sup.nl;
  }

  /**
   * La combinación de un vector por caso base (n valores por caso, seguidos) con los factores de los
   * casos lógicos. `desplazamiento`: son desplazamientos o giros (los del sismo van por μ).
   */
  combinar(porBase: ArrayLike<number>, n: number, factores: ArrayLike<number>, desplazamiento = false): Float64Array {
    return this.sup.combinar(porBase, n, factores, desplazamiento);
  }

  private piezas(): EsfuerzosPiezas {
    // VS3: los casos de los modos (detrás de los del modelo) son ligeros: sin cargas en las barras
    return (this.piezasC ??= new EsfuerzosPiezas(this.modelo, this.mapeo, this.casos, { ligeros: this.compilado.casos.length }));
  }

  /**
   * Los esfuerzos de las piezas de este cálculo (con los pares de la losa repartidos), los mismos
   * para todo lo que los lea: cada uno guarda sus diagramas, y rehacerlos en cada consumidor (render,
   * sensatez, envolventes…) costaba en el edificio objetivo ~1 s por consumidor.
   */
  get esfuerzosPiezas(): EsfuerzosPiezas {
    return this.piezas();
  }

  private no<T>(codigo: string, mensaje: string, ids: string[]): Respuesta<T> {
    const d = new Diagnosticos();
    d.error(codigo, mensaje, ids);
    return { valido: false, diagnosticos: d.lista };
  }

  private noExiste<T>(que: string, id: string): Respuesta<T> {
    return this.no("consulta/no-existe", `${que} «${id}» no existe en el modelo.`, [id]);
  }

  /** null si los factores valen (uno finito por caso lógico); si no, la respuesta de error. */
  private factoresMal<T>(f: ArrayLike<number>, id: string): Respuesta<T> | null {
    if (this.sup.defecto(f) === null) return null;
    return this.no("consulta/factores", `Los factores de la combinación tienen que ser ${this.nl} números finitos, uno por caso (${this.fisico.casos.map((c) => c.id).join(", ")}).`, [id]);
  }

  // ─── Pilares ────────────────────────────────────────────────────────────────────────────────

  /** La planta de un nivel del análisis modal: la de su diafragma o, con la masa en los nudos (VS6), la que le da nombre. */
  plantaDeNivel(n: { restriccion: number; id: string }): string {
    return n.restriccion >= 0 ? this.mapeo.restricciones[n.restriccion]!.planta : n.id;
  }

  /**
   * A4-3: la longitud de un tramo de pilar, de nudo a nudo. Es la de las cotas de sus plantas salvo
   * bajo una losa inclinada (LI), que sube la cabeza (o la base del tramo de encima): entonces, la real.
   */
  private longitudTramo(primera: number, ultima: number, entreCotas: number): number {
    const bs = this.modelo.barras ?? [];
    const [A, B] = [this.modelo.nudos[bs[primera]!.nudos[0]], this.modelo.nudos[bs[ultima]!.nudos[1]]];
    if (!A || !B) return entreCotas;
    const real = B.z - A.z;
    return Math.abs(real - entreCotas) <= 1e-9 ? entreCotas : real;
  }

  /** Si los esfuerzos de esos tramos flexibles seguidos no van en línea recta de un extremo al otro: cargas a lo largo en algún caso, o un nudo en medio. */
  private curvo(ts: readonly TramoFlexible[]): boolean {
    const ep = this.piezas();
    return ts.length > 1 || ts.some((t) => Array.from({ length: ep.ligeros }, (_, k) => k).some((k) => !ep.diagrama(t.barra, k).rectos));
  }

  /**
   * Auditoría 5, R2 (F22): los esfuerzos de una combinación en las estaciones interiores de una pieza, entre
   * `desde` y `hasta` (m a lo largo de ella, sin ellos): las de su diagrama (los cortes de las cargas y los
   * extremos de cada esfuerzo) y los décimos de cada barra, porque donde se juntan varios esfuerzos el peor
   * punto puede no ser extremo de ninguno. En un salto, los dos lados. `ver` recibe cómo partirlos con el
   * sismo (los vectores se reutilizan: copiarlos). false si los factores no valen.
   */
  interiorPieza(id: string, desde: number, hasta: number, factores: ArrayLike<number>, ver: (s: number, partes: EsfuerzosPartidos) => void): boolean {
    if (this.sup.defecto(factores) !== null) return false;
    const trabajo: EsfuerzosPartidos = { estatica: new Float64Array(6), sismo: new Float64Array(6) };
    const margen = 1e-6 * (hasta - desde);
    for (const t of this.piezas().tramos(id)) {
      if (!(t.s1 > desde && t.s0 < hasta)) continue;
      const D = this.diagramaCombinado(t.barra, factores);
      const xs = new Set(D.estaciones());
      for (let k = 0; k <= 10; k++) xs.add(k === 10 ? D.L : (D.L * k) / 10);
      for (const x of [...xs].sort((a, b) => a - b)) {
        const s = t.s0 + x;
        if (!(s > desde + margen && s < hasta - margen)) continue;
        let antes: number[] | null = null;
        for (const lado of [-1, 1] as const) {
          if ((x === 0 && lado < 0) || (x === D.L && lado > 0)) continue;
          const p = esfuerzosPartidos(D, x, lado, trabajo);
          const ahora = [...p.estatica, ...p.sismo];
          if (antes && ahora.every((v, i) => v === antes![i])) continue;
          antes = ahora;
          ver(s, p);
        }
      }
    }
    return true;
  }

  /** Tramos del pilar (de la base a la cabeza), con sus esfuerzos por caso base en base, centro y cabeza. */
  pilar(id: string): Respuesta<TramoPilar[]> {
    const p = this.ctx.pilarDe.get(id);
    if (!p) return this.noExiste("El pilar", id);
    const ep = this.piezas();
    const nc = this.nb;
    const grupos = new Map<number, ReturnType<EsfuerzosPiezas["tramos"]>>();
    for (const t of ep.tramos(id)) grupos.set(t.tramo, [...(grupos.get(t.tramo) ?? []), t]);
    const r: TramoPilar[] = [];
    const secciones = (ts: ReturnType<EsfuerzosPiezas["tramos"]>) => {
      const [a, b] = [ts[0]!, ts[ts.length - 1]!];
      const base = new Float64Array(6 * nc);
      const cabeza = new Float64Array(6 * nc);
      const centro = new Float64Array(6 * nc);
      // La sección central: a media altura del tramo flexible, en la barra que la contiene
      const sm = (a.s0 + b.s1) / 2;
      const m = ts.find((t) => sm >= t.s0 - 1e-12 && sm <= t.s1 + 1e-12) ?? a;
      const xm = Math.min(Math.max(sm - m.s0, 0), m.s1 - m.s0);
      const fm = m.s1 > m.s0 ? xm / (m.s1 - m.s0) : 0;
      for (let c = 0; c < nc; c++) {
        // (en un caso de un modo, de sus resultados, sin hacer el diagrama: `EsfuerzosPiezas.extremos`;
        // sin cargas a lo largo, sus esfuerzos son lineales entre los dos extremos de la barra)
        if (c >= ep.ligeros) {
          base.set(ep.extremos(a.barra, c).subarray(0, 6), 6 * c);
          cabeza.set(ep.extremos(b.barra, c).subarray(6, 12), 6 * c);
          const e = ep.extremos(m.barra, c);
          for (let k = 0; k < 6; k++) centro[6 * c + k] = e[k]! + fm * (e[6 + k]! - e[k]!);
          continue;
        }
        base.set(ep.diagrama(a.barra, c).esfuerzosEn(0, 1), 6 * c);
        cabeza.set(ep.diagrama(b.barra, c).esfuerzosEn(b.s1 - b.s0, -1), 6 * c);
        centro.set(ep.diagrama(m.barra, c).esfuerzosEn(xm, 1), 6 * c);
      }
      return { base: { s: a.s0, esfuerzos: base }, cabeza: { s: b.s1, esfuerzos: cabeza }, centro: { s: sm, esfuerzos: centro }, ...(this.curvo(ts) ? { curvo: true as const } : {}) };
    };
    const zNudo = (n: number) => this.modelo.nudos[n]!.z;
    for (const [k, ts] of grupos) {
      const [a, b] = [ts[0]!, ts[ts.length - 1]!];
      const { base, cabeza, centro, curvo } = secciones(ts);
      // LI8: los trozos entre los nudos que sujetan el tramo
      const porTrozo = new Map<number, typeof ts>();
      for (const t of ts) if (t.trozo !== undefined) porTrozo.set(t.trozo, [...(porTrozo.get(t.trozo) ?? []), t]);
      const trozos: TrozoPilar[] = [...porTrozo.values()].map((g) => ({
        longitud: zNudo(this.modelo.barras![g[g.length - 1]!.barra]!.nudos[1]) - zNudo(this.modelo.barras![g[0]!.barra]!.nudos[0]),
        ...secciones(g),
      }));
      const planta = this.ctx.plantas[k]!.id;
      r.push({
        planta,
        plantaBase: this.ctx.plantas[k + 1]!.id,
        longitud: this.longitudTramo(a.barra, b.barra, this.ctx.cotas[k]! - this.ctx.cotas[k + 1]!),
        seccion: seccionPilarEn(p, planta),
        giro: p.giro ?? 0,
        base,
        cabeza,
        centro,
        ...(curvo ? { curvo } : {}),
        ...(ts.length > 1 ? { partido: true as const } : {}),
        ...(trozos.length > 1 ? { trozos } : {}),
      });
    }
    return { valido: true, valor: r, diagnosticos: [] };
  }

  // ─── Barras entre dos niveles ───────────────────────────────────────────────────────────────

  /**
   * Fase AE: una barra del modelo físico (`barras`, fase BN), con sus esfuerzos por caso base en los
   * extremos de su tramo flexible y a media longitud, como los tramos de un pilar. `longitud`, la del
   * sistema: entre sus dos nudos.
   */
  barra(id: string): Respuesta<BarraConsulta> {
    const f = this.fisico.barras?.find((b) => b.id === id);
    const indices = this.mapeo.piezas[id];
    if (!f || !indices?.length || this.mapeo.barras[indices[0]!]!.tipo !== "barra") return this.noExiste("La barra", id);
    const ep = this.piezas();
    const ts = ep.tramos(id);
    if (!ts.length) return this.no("consulta/sin-tramo", `La barra «${id}» no tiene tramo flexible.`, [id]);
    const nc = this.nb;
    const [a, b] = [ts[0]!, ts[ts.length - 1]!];
    const inicio = new Float64Array(6 * nc);
    const fin = new Float64Array(6 * nc);
    const centro = new Float64Array(6 * nc);
    const sm = (a.s0 + b.s1) / 2;
    const m = ts.find((t) => sm >= t.s0 - 1e-12 && sm <= t.s1 + 1e-12) ?? a;
    const xm = Math.min(Math.max(sm - m.s0, 0), m.s1 - m.s0);
    const fm = m.s1 > m.s0 ? xm / (m.s1 - m.s0) : 0;
    for (let c = 0; c < nc; c++) {
      if (c >= ep.ligeros) {
        inicio.set(ep.extremos(a.barra, c).subarray(0, 6), 6 * c);
        fin.set(ep.extremos(b.barra, c).subarray(6, 12), 6 * c);
        const e = ep.extremos(m.barra, c);
        for (let k = 0; k < 6; k++) centro[6 * c + k] = e[k]! + fm * (e[6 + k]! - e[k]!);
        continue;
      }
      inicio.set(ep.diagrama(a.barra, c).esfuerzosEn(0, 1), 6 * c);
      fin.set(ep.diagrama(b.barra, c).esfuerzosEn(b.s1 - b.s0, -1), 6 * c);
      centro.set(ep.diagrama(m.barra, c).esfuerzosEn(xm, 1), 6 * c);
    }
    const [A, B] = [this.modelo.nudos[this.modelo.barras![indices[0]!]!.nudos[0]]!, this.modelo.nudos[this.modelo.barras![indices[indices.length - 1]!]!.nudos[1]]!];
    return {
      valido: true,
      valor: {
        seccion: f.seccion,
        longitud: Math.hypot(B.x - A.x, B.y - A.y, B.z - A.z),
        soloTraccion: f.soloTraccion === true,
        plantas: [f.inicio.planta, f.fin.planta],
        inicio: { s: a.s0, esfuerzos: inicio },
        centro: { s: sm, esfuerzos: centro },
        fin: { s: b.s1, esfuerzos: fin },
        ...(this.curvo(ts) ? { curvo: true as const } : {}),
      },
      diagnosticos: [],
    };
  }

  // ─── Vigas y viguetas ───────────────────────────────────────────────────────────────────────

  /** Dirección en planta de la barra b (de su nudo i a su nudo j). */
  /**
   * La dirección en planta de una barra: la de su tramo flexible (de i' a j', tras los offsets), que
   * es la de la pieza dibujada. La recta entre sus nudos no vale: en una viga cuyo eje no pasa por el
   * eje del pilar (enrasada a una cara, o con el punto fijo del pilar fuera de su centro), el nudo
   * del pilar queda a un lado del eje de la viga y esa recta va inclinada, con lo que la media anchura
   * del apoyo a lo largo de la viga salía de más (un 50 × 50 a 0,10 m del eje, 0,35 m en vez de 0,25)
   * y la cara, dentro del vano.
   */
  private direccionBarra(b: number): Vec2 {
    const barra = this.modelo.barras![b]!;
    const [i, j] = barra.nudos;
    const [A, B] = [this.modelo.nudos[i]!, this.modelo.nudos[j]!];
    const [di, dj] = [barra.offsets?.i, barra.offsets?.j];
    const [dx, dy] = [B.x + (dj?.[0] ?? 0) - A.x - (di?.[0] ?? 0), B.y + (dj?.[1] ?? 0) - A.y - (di?.[1] ?? 0)];
    const L = Math.hypot(dx, dy);
    if (L > 1e-12) return [dx / L, dy / L];
    const Ln = Math.hypot(B.x - A.x, B.y - A.y);
    return [(B.x - A.x) / Ln, (B.y - A.y) / Ln];
  }

  /**
   * Fase LI (LI3): lo que mide de verdad cada metro en planta del tramo flexible de la barra b (1 en una
   * horizontal). Las estaciones de una pieza van en longitud real, y la media anchura de un apoyo (la de
   * un pilar, vertical, en planta) se mide a lo largo de una viga inclinada con este factor.
   */
  private creceBarra(b: number): number {
    const barra = this.modelo.barras![b]!;
    const [i, j] = barra.nudos;
    const [A, B] = [this.modelo.nudos[i]!, this.modelo.nudos[j]!];
    const [di, dj] = [barra.offsets?.i, barra.offsets?.j];
    const dz = B.z + (dj?.[2] ?? 0) - A.z - (di?.[2] ?? 0);
    if (dz === 0) return 1;
    const L = Math.hypot(B.x + (dj?.[0] ?? 0) - A.x - (di?.[0] ?? 0), B.y + (dj?.[1] ?? 0) - A.y - (di?.[1] ?? 0));
    return L > 1e-12 ? Math.hypot(L, dz) / L : 1;
  }

  /** Los nudos que son esclavos (o maestro) de un diafragma rígido. */
  private enDiafragma(): Set<number> {
    if (!this.nudosDiafragma) {
      this.nudosDiafragma = new Set();
      for (const r of this.modelo.restricciones ?? []) if (r.tipo === "diafragma") for (const n of [r.maestro, ...r.esclavos]) this.nudosDiafragma.add(n);
    }
    return this.nudosDiafragma;
  }
  private nudosDiafragma: Set<number> | null = null;

  /** Tramo de una polilínea en planta que pasa por P (a ≤ ε_snap), con su dirección. */
  private tramoPor(puntos: readonly Vec2[], P: Vec2): Vec2 | null {
    for (let i = 1; i < puntos.length; i++) {
      const [A, B] = [puntos[i - 1]!, puntos[i]!];
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      const u: Vec2 = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
      const s = (P[0] - A[0]) * u[0] + (P[1] - A[1]) * u[1];
      const d = Math.abs((P[0] - A[0]) * u[1] - (P[1] - A[1]) * u[0]);
      if (d <= this.ctx.op.epsSnap && s >= -this.ctx.op.epsSnap && s <= L + this.ctx.op.epsSnap) return u;
    }
    return null;
  }

  /**
   * Apoyo de la pieza en el nudo n (u: su dirección allí), o null. Un pilar, un muro o un apoyo lo
   * son siempre; otra viga, sólo en un extremo de la pieza (la viga que acaba en otra se apoya en
   * ella; la que la cruza, no: lo decide su rigidez, y el vano sigue). En una vigueta, todo nudo
   * interior es un apoyo (va de apoyo a apoyo, C4) y una losa también lo es (su borde).
   */
  private apoyoEn(pieza: string, n: number, s: number, u: Vec2, extremo: boolean, vigueta: boolean, crece = 1): ApoyoPieza | null {
    const nd = this.modelo.nudos[n]!;
    const P: Vec2 = [nd.x, nd.y];
    const fis = this.mapeo.nudos[n]!.fisicos;
    const planta = this.mapeo.nudos[n]!.planta;
    // (LI3: en una viga inclinada, la media anchura medida a lo largo de ella)
    const conCaras = (objeto: string, tipo: ApoyoPieza["tipo"], media: number): ApoyoPieza => ({ objeto, tipo, s, caras: [s - media * crece, s + media * crece] });
    const pilar = fis.map((f) => this.ctx.pilarDe.get(f)).find((p) => p !== undefined);
    if (pilar) {
      const forma = this.ctx.secciones.get(seccionPilarEn(pilar, planta))?.huella ?? null;
      return conCaras(pilar.id, "pilar", semiextension(huellaPilar(pilar.x, pilar.y, pilar.giro ?? 0, forma), u));
    }
    const seno = (w: Vec2) => Math.abs(u[0] * w[1] - u[1] * w[0]);
    for (const f of fis) {
      const m = this.ctx.muroDe.get(f);
      if (!m) continue;
      const w = this.tramoPor(m.muro.puntos, P);
      if (w && seno(w) >= SENO_MINIMO_APOYO) return conCaras(m.muro.id, "muro", m.material.t / 2 / seno(w));
    }
    const apoyo = this.apoyoEnNudo.get(n);
    if (apoyo) return conCaras(apoyo, "apoyo", 0);
    if (extremo || vigueta) {
      for (const f of fis) {
        const v = f !== pieza ? this.ctx.vigaDe.get(f) : undefined;
        if (!v) continue;
        const w = this.tramoPor(v.puntos, P);
        const sec = this.fisico.secciones.find((x) => x.id === v.seccion);
        if (w && seno(w) >= SENO_MINIMO_APOYO) return conCaras(v.id, "viga", (sec ? ANCHO_POR_FORMA(sec) : 0) / 2 / seno(w));
      }
    }
    if (vigueta) {
      const losa = fis.find((f) => this.ctx.losaDe.has(f));
      if (losa) return conCaras(losa, "losa", 0);
      if (!extremo) return conCaras(pieza, "apoyo", 0);
    }
    return null;
  }

  /** Lo que se lee de cada diagrama en `vanoZonas` (de trabajo). */
  private readonly lectura = nuevaLectura();

  /** Apoyos y vanos de una viga o una vigueta (`<paño>:v<n>`). No dependen de la combinación: se hacen una vez y quien los lee no los cambia. */
  viga(id: string): Respuesta<PiezaVanos> {
    let r = this.vigasVistas.get(id);
    if (!r) this.vigasVistas.set(id, (r = this.calcularViga(id)));
    return r;
  }
  private readonly vigasVistas = new Map<string, Respuesta<PiezaVanos>>();

  private calcularViga(id: string): Respuesta<PiezaVanos> {
    const barras = this.mapeo.piezas[id];
    const tipo = barras?.length ? this.mapeo.barras[barras[0]!]!.tipo : undefined;
    if (!barras || (tipo !== "viga" && tipo !== "vigueta")) return this.noExiste("La viga", id);
    const vigueta = tipo === "vigueta";
    // Nudos a lo largo de la pieza, con la dirección de la barra de cada lado
    const nudos: { n: number; s: number; u: Vec2; crece: number }[] = [];
    barras.forEach((b, i) => {
      const [ni, nj] = this.modelo.barras![b]!.nudos;
      const s = this.mapeo.barras[b]!.s;
      const u = this.direccionBarra(b);
      const crece = this.creceBarra(b);
      if (i === 0) nudos.push({ n: ni, s: s[0], u, crece });
      nudos.push({ n: nj, s: s[3], u, crece });
    });
    const apoyos: ApoyoPieza[] = [];
    nudos.forEach((q, i) => {
      const a = this.apoyoEn(id, q.n, q.s, q.u, i === 0 || i === nudos.length - 1, vigueta, q.crece);
      if (a) apoyos.push(a);
    });
    const [s0, s1] = [nudos[0]!.s, nudos[nudos.length - 1]!.s];
    const vanos: VanoPieza[] = [];
    const eq = (a: number, b: number) => barras.some((x) => this.mapeo.barras[x]!.torsionEquilibrio && this.mapeo.barras[x]!.s[2] > a && this.mapeo.barras[x]!.s[1] < b);
    const nuevo = (desde: number, hasta: number, ai: ApoyoPieza | null, af: ApoyoPieza | null) => {
      if (hasta - desde > this.ctx.op.epsGeom) vanos.push({ desde, hasta, apoyoInicio: ai, apoyoFin: af, torsionEquilibrio: eq(desde, hasta) });
    };
    if (!apoyos.length) nuevo(s0, s1, null, null);
    else {
      const [primero, ultimo] = [apoyos[0]!, apoyos[apoyos.length - 1]!];
      if (primero.s > s0 + this.ctx.op.epsGeom) nuevo(s0, primero.caras[0], null, primero);
      for (let i = 1; i < apoyos.length; i++) nuevo(apoyos[i - 1]!.caras[1], apoyos[i]!.caras[0], apoyos[i - 1]!, apoyos[i]!);
      if (ultimo.s < s1 - this.ctx.op.epsGeom) nuevo(ultimo.caras[1], s1, ultimo, null);
    }
    // C1-d: una viga (o una vigueta) en el plano de un diafragma rígido no tiene axil
    const enPlano = vigueta || this.ctx.vigaDe.get(id)?.insercion !== "superior";
    const planta = this.ctx.planta.get(this.mapeo.nudos[nudos[0]!.n]!.planta)!;
    // (LI3: una viga bajo una losa inclinada tiene sus nudos fuera del diafragma, LI-a: su axil vale)
    const fuera = nudos.some((q) => !this.enDiafragma().has(q.n));
    const axilSinValor = enPlano && diafragmaDe(this.ctx, planta) === "rigido" && !(fuera && (this.ctx.losas.some((l) => l.plano && l.losa.planta === this.ctx.plantas[planta]!.id) || this.ctx.panos.some((p) => p.plano && p.pano.planta === this.ctx.plantas[planta]!.id)));
    return { valido: true, valor: { tipo, apoyos, vanos, axilSinValor }, diagnosticos: [] };
  }

  /**
   * Diagrama de la barra b en una combinación (los factores de los casos lógicos): la combinación de
   * los diagramas de sus casos y, si lleva algún caso del sismo, la de los modos en cada punto
   * (`DiagramaCompuesto`).
   */
  diagramaBarra(b: number, f: ArrayLike<number>): DiagramaBarra | DiagramaCompuesto {
    // La combinación partida, una vez por combinación y no por barra (quien recorre las barras pasa los
    // mismos vectores de factores): se reconoce por ser el mismo vector con los mismos números
    let u = typeof f === "object" ? this.combinacionesVistas.get(f) : undefined;
    if (!u || !mismosCortes(u.copia, f)) {
      const partes = this.sup.partes(f);
      u = { copia: Float64Array.from(f), partes, clave: partes.espectrales.length ? partes.lineal.join(",") : "" };
      if (typeof f === "object") this.combinacionesVistas.set(f, u);
    }
    // Lo ya combinado de esta barra con esta combinación (la clave es `u`: cambia si cambian los factores)
    let hechos = this.combinados.get(b);
    if (!hechos) this.combinados.set(b, (hechos = new Map()));
    const hecho = hechos.get(u);
    if (hecho) return hecho;
    const D = this.combinarBarra(b, u.partes, u.clave);
    hechos.set(u, D);
    return D;
  }

  private combinarBarra(b: number, partes: PartesCombinacion, clave: string): DiagramaBarra | DiagramaCompuesto {
    const ep = this.piezas();
    const { lineal, espectrales } = partes;
    const estatico = (): DiagramaBarra => {
      const ks: number[] = [];
      for (let k = 0; k < lineal.length; k++) if (lineal[k]) ks.push(k);
      return ks.length
        ? DiagramaBarra.combinar(
            ks.map((k) => ep.diagrama(b, k)),
            ks.map((k) => lineal[k]!),
          )
        : DiagramaBarra.combinar([ep.diagrama(b, 0)], [0]);
    };
    if (!espectrales.length) return estatico();
    // Lo de la barra que no depende de la combinación: las de la situación sísmica (el ± y el 30 % de
    // cada caso del sismo, con y sin las variables) comparten los casos espectrales y su parte estática
    let cb = this.barrasSismo.get(b);
    if (cb) this.barrasSismo.delete(b);
    else cb = { extremos: new Map(), espectrales: new Map(), estaticos: new Map() };
    this.barrasSismo.set(b, cb);
    if (this.barrasSismo.size > BARRAS_RECIENTES) this.barrasSismo.delete(this.barrasSismo.keys().next().value!);
    let D = cb.estaticos.get(clave);
    if (!D) cb.estaticos.set(clave, (D = estatico()));
    const guardada = cb;
    return new DiagramaCompuesto(
      D,
      espectrales.map(({ factor, caso }) => {
        let e = guardada.espectrales.get(caso);
        if (!e) {
          // Los esfuerzos de los modos en los extremos de la barra (los mismos para los casos que comparten
          // los modos): de sus resultados, sin hacer un diagrama por modo; los diagramas, sólo si se piden
          // los desplazamientos
          let ext = guardada.extremos.get(caso.modos);
          if (ext === undefined) {
            ext = new Float64Array(12 * caso.modos.length);
            caso.modos.forEach((k, i) => ep.extremos(b, k, ext!, 12 * i));
            guardada.extremos.set(caso.modos, ext);
          }
          guardada.espectrales.set(caso, (e = new EspectralBarra(caso, () => Array.from(caso.modos, (k) => ep.diagrama(b, k)), ext, D!.L)));
        }
        return { factor, espectral: e };
      }),
    );
  }

  private diagramaCombinado(b: number, f: ArrayLike<number>): DiagramaLeible {
    return this.diagramaBarra(b, f);
  }

  /** Esfuerzos de la pieza en s con su diagrama combinado; null si s cae fuera de sus tramos flexibles. */
  private seccion(id: string, f: ArrayLike<number>, s: number, lado: -1 | 1, diagrama: (b: number) => DiagramaLeible = (b) => this.diagramaCombinado(b, f)): SeccionPieza | null {
    const ts = this.piezas()
      .tramos(id)
      .filter((t) => s >= t.s0 - 1e-9 && s <= t.s1 + 1e-9);
    if (!ts.length) return null;
    const t = lado < 0 ? ts[0]! : ts[ts.length - 1]!;
    const x = Math.min(t.s1 - t.s0, Math.max(0, s - t.s0));
    return { s, esfuerzos: Float64Array.from(diagrama(t.barra).esfuerzosEn(x, lado)) };
  }

  /**
   * Fase AE: la componente `c` de [N, Vy, Vz, T, My, Mz] de una pieza en unas estaciones (m a lo largo
   * de ella) con una combinación: la ley en esos puntos, para quien necesita su forma (el C1 del
   * vuelco). NaN donde la estación cae fuera de sus tramos flexibles. En un salto, el lado de la derecha.
   */
  esfuerzoEn(id: string, factores: ArrayLike<number>, estaciones: readonly number[], c: number): number[] {
    if (this.sup.defecto(factores) !== null) return estaciones.map(() => NaN);
    const tramos = this.piezas().tramos(id);
    return estaciones.map((s) => {
      const ts = tramos.filter((t) => s >= t.s0 - 1e-9 && s <= t.s1 + 1e-9);
      if (!ts.length) return NaN;
      const t = ts[ts.length - 1]!;
      return this.diagramaCombinado(t.barra, factores).esfuerzoEn(c, Math.min(t.s1 - t.s0, Math.max(0, s - t.s0)), 1);
    });
  }

  /** Esfuerzos del vano i de la viga en una combinación (sus factores por caso, o `factoresCaso`). */
  vano(id: string, i: number, factores: ArrayLike<number>): Respuesta<EsfuerzosVano> {
    const r = this.vanoZonas(id, i, factores);
    return r.valido ? { valido: true, valor: r.valor[0]!, diagnosticos: r.diagnosticos } : r;
  }

  /**
   * Lo de `vano` para un solo esfuerzo: el mayor y el menor de la componente `c` de [N, Vy, Vz, T, My, Mz]
   * en el vano i de la viga con la combinación, y dónde están. Los mismos números y las mismas s que
   * los `maxMy`, `minMy`, `maxVz`… de `vano` (las mismas estaciones, en el mismo orden), sin los otros
   * cinco esfuerzos, ni sus partes, ni las secciones de los extremos; null donde `vano` no es válido.
   * Para quien recorre todas las combinaciones de todos los vanos de una planta (los diagramas).
   */
  extremosVano(id: string, i: number, factores: ArrayLike<number>, c: number): { max: { s: number; valor: number }; min: { s: number; valor: number } } | null {
    let vanos = this.vanosVistos.get(id);
    if (vanos === undefined) {
      const r = this.viga(id);
      const tramos = r.valido ? this.piezas().tramos(id) : [];
      vanos = r.valido
        ? r.valor.vanos.map((v) => {
            const ts = tramos.filter((t) => t.s1 > v.desde + 1e-9 && t.s0 < v.hasta - 1e-9);
            return ts.length ? { desde: Math.max(v.desde, ts[0]!.s0), hasta: Math.min(v.hasta, ts[ts.length - 1]!.s1), ts } : null;
          })
        : null;
      this.vanosVistos.set(id, vanos);
    }
    const v = vanos?.[i];
    if (!v || this.sup.defecto(factores) !== null) return null;
    const { desde, hasta } = v;
    let [maxV, maxS, minV, minS] = [-Infinity, desde, Infinity, desde];
    for (const t of v.ts) {
      const [a, b] = [Math.max(desde, t.s0) - t.s0, Math.min(hasta, t.s1) - t.s0];
      if (!(b > a)) continue;
      const D = this.diagramaCombinado(t.barra, factores);
      const ver = (x: number, lado: -1 | 1) => {
        const e = D.esfuerzoEn(c, x, lado);
        if (e > maxV) [maxV, maxS] = [e, t.s0 + x];
        if (e < minV) [minV, minS] = [e, t.s0 + x];
      };
      // Como en `vanoZonas`: a por la derecha, b por la izquierda y las estaciones de dentro por los dos lados
      ver(a, 1);
      ver(b, -1);
      for (const x of D.estaciones()) {
        if (!(x > a && x < b)) continue;
        ver(x, -1);
        ver(x, 1);
      }
    }
    return { max: { s: maxS, valor: maxV }, min: { s: minS, valor: minV } };
  }
  /** Por viga: de cada vano, sus extremos dentro de sus tramos flexibles y esos tramos (null si cae entero en zonas rígidas); null si no es una viga. */
  private readonly vanosVistos = new Map<string, ({ desde: number; hasta: number; ts: TramoFlexible[] } | null)[] | null>();

  /**
   * Fase CO2: como `vano`, con el vano partido en zonas por unas fracciones de su longitud (crecientes,
   * entre 0 y 1: [0,25; 0,75] da el cuarto junto a cada apoyo y el centro). De cada zona, los esfuerzos
   * en sus dos extremos y los máximos y mínimos dentro de ella, con el diagrama de la combinación
   * hecho una vez por tramo. Sin fracciones, el vano entero (lo de `vano`). Fase ZT: con `rango`
   * ([desde, hasta], m a lo largo de la viga), ese trozo en lugar del vano entre caras (una viga de
   * cimentación, entre las caras de sus zapatas). `cada` ve todos los puntos que se miran, con su zona, su
   * estación y sus esfuerzos o, con el sismo, cómo partirlos (los vectores se reutilizan: copiarlos).
   */
  vanoZonas(
    id: string,
    i: number,
    factores: ArrayLike<number>,
    fracciones: readonly number[] = [],
    rango?: readonly [number, number],
    cada?: (zona: number, s: number, e: ArrayLike<number>, partes: () => EsfuerzosPartidos) => void,
  ): Respuesta<EsfuerzosVano[]> {
    const r = this.viga(id);
    if (!r.valido) return r;
    const mal = this.factoresMal<EsfuerzosVano[]>(factores, id);
    if (mal) return mal;
    const v = r.valor.vanos[i];
    if (!v) return this.no("consulta/no-existe", `La viga ${id} no tiene vano ${i} (tiene ${r.valor.vanos.length}).`, [id]);
    if (fracciones.some((x, k) => !(x > (k ? fracciones[k - 1]! : 0) && x < 1))) return this.no("consulta/fracciones", `Las fracciones de las zonas de un vano tienen que ser crecientes y estar entre 0 y 1 (${fracciones.join(", ")}).`, [id]);
    const [va, vb] = rango ?? [v.desde, v.hasta];
    const ts = this.piezas()
      .tramos(id)
      .filter((t) => t.s1 > va + 1e-9 && t.s0 < vb - 1e-9);
    if (!ts.length) return this.no("consulta/sin-tramo-flexible", `El vano ${i} de la viga ${id} cae entero en zonas rígidas.`, [id]);
    // Extremos: la cara, o el extremo del tramo flexible si la cara cae en una zona rígida
    const desde = Math.max(va, ts[0]!.s0);
    const hasta = Math.min(vb, ts[ts.length - 1]!.s1);
    const limites = [desde, ...fracciones.map((x) => desde + x * (hasta - desde)), hasta];
    // El diagrama de la combinación, una vez por tramo
    const hechos = new Map<number, DiagramaLeible>();
    const diagrama = (b: number): DiagramaLeible => {
      let D = hechos.get(b);
      if (!D) hechos.set(b, (D = this.diagramaCombinado(b, factores)));
      return D;
    };
    // Cada extremo con el punto donde está, para partir allí sus esfuerzos al final (VS-o)
    type Donde = { s: number; valor: number; D: DiagramaLeible | null; x: number; lado: -1 | 1 };
    const partido = (d: Donde): ExtremoDiagrama => ({ s: d.s, valor: d.valor, partes: d.D ? esfuerzosPartidos(d.D, d.x, d.lado) : { estatica: new Float64Array(6), sismo: new Float64Array(6) } });
    const zonas: EsfuerzosVano[] = [];
    const trabajo: EsfuerzosPartidos = { estatica: new Float64Array(6), sismo: new Float64Array(6) };
    // El punto que se mira (un extremo de la zona, o la estación k de lo leído), y cómo partir allí sus esfuerzos
    const e = new Float64Array(6);
    const R = this.lectura;
    let [Da, xa, la, ka] = [null as DiagramaLeible | null, 0, 1 as -1 | 1, -1];
    const partes = (): EsfuerzosPartidos => {
      if (ka < 0) return esfuerzosPartidos(Da!, xa, la, trabajo);
      if (!R.conSismo) return { estatica: Float64Array.from(e), sismo: new Float64Array(6) };
      const j = la < 0 ? 0 : 1;
      for (let c = 0; c < 6; c++) {
        trabajo.estatica[c] = R.estatica[j][6 * ka + c]!;
        trabajo.sismo[c] = R.sismo[j][6 * ka + c]!;
      }
      return trabajo;
    };
    const extremos = limites.slice(1).map((_, z) => {
      const nuevo = (valor: number): Donde => ({ s: limites[z]!, valor, D: null, x: 0, lado: 1 });
      return { maxMy: nuevo(-Infinity), minMy: nuevo(Infinity), maxVz: nuevo(-Infinity), minVz: nuevo(Infinity), maxT: nuevo(-Infinity), minT: nuevo(Infinity) };
    });
    const poner = (d: Donde, valor: number, s: number) => {
      d.valor = valor;
      d.s = s;
      d.D = Da;
      d.x = xa;
      d.lado = la;
    };
    const ver = (z: number, s: number) => {
      const ext = extremos[z]!;
      const [Vz, T, My] = [e[2]!, e[3]!, e[4]!];
      if (My > ext.maxMy.valor) poner(ext.maxMy, My, s);
      if (My < ext.minMy.valor) poner(ext.minMy, My, s);
      if (Vz > ext.maxVz.valor) poner(ext.maxVz, Vz, s);
      if (Vz < ext.minVz.valor) poner(ext.minVz, Vz, s);
      if (T > ext.maxT.valor) poner(ext.maxT, T, s);
      if (T < ext.minT.valor) poner(ext.minT, T, s);
      cada?.(z, s, e, partes);
    };
    // Tramo a tramo, leído entero una vez, y de él lo de cada zona (cada una ve sus puntos en el mismo orden)
    for (const t of ts) {
      let leido = false;
      for (let z = 0; z + 1 < limites.length; z++) {
        const [a, b] = [Math.max(limites[z]!, t.s0) - t.s0, Math.min(limites[z + 1]!, t.s1) - t.s0];
        if (!(b > a)) continue;
        Da = diagrama(t.barra);
        if (!leido) leerDiagrama(Da, R);
        leido = true;
        // a, por la derecha, y b, por la izquierda
        ka = -1;
        [xa, la] = [a, 1];
        e.set(Da.esfuerzosEn(a, 1));
        ver(z, t.s0 + a);
        [xa, la] = [b, -1];
        e.set(Da.esfuerzosEn(b, -1));
        ver(z, t.s0 + b);
        // Las estaciones de dentro, por los dos lados
        const { xs } = R;
        for (let k = 0; k < xs.length; k++) {
          const x = xs[k]!;
          if (!(x > a && x < b)) continue;
          [xa, ka] = [x, k];
          for (let j = 0; j < 2; j++) {
            la = j === 0 ? -1 : 1;
            const v = R.e[j]!;
            for (let c = 0; c < 6; c++) e[c] = v[6 * k + c]!;
            ver(z, t.s0 + x);
          }
        }
      }
    }
    for (let z = 0; z + 1 < limites.length; z++) {
      const ext = extremos[z]!;
      zonas.push({
        inicio: this.seccion(id, factores, limites[z]!, 1, diagrama)!,
        fin: this.seccion(id, factores, limites[z + 1]!, -1, diagrama)!,
        maxMy: partido(ext.maxMy),
        minMy: partido(ext.minMy),
        maxVz: partido(ext.maxVz),
        minVz: partido(ext.minVz),
        maxT: partido(ext.maxT),
        minT: partido(ext.minT),
      });
    }
    return { valido: true, valor: zonas, diagnosticos: [] };
  }

  /**
   * Diagrama de la pieza (viga, vigueta o pilar) en una combinación: sus estaciones (las de cada
   * tramo flexible: extremos, cuartos, puntos de carga y extremos interiores de My y Mz, H36) con
   * [N, Vy, Vz, T, My, Mz] en cada una (por la izquierda y por la derecha en los saltos).
   */
  diagrama(id: string, factores: ArrayLike<number>): Respuesta<{ s: number; izquierda: Float64Array; derecha: Float64Array }[]> {
    if (!this.mapeo.piezas[id]?.length) return this.noExiste("La pieza", id);
    const mal = this.factoresMal<{ s: number; izquierda: Float64Array; derecha: Float64Array }[]>(factores, id);
    if (mal) return mal;
    const r: { s: number; izquierda: Float64Array; derecha: Float64Array }[] = [];
    for (const t of this.piezas().tramos(id)) {
      const D = this.diagramaCombinado(t.barra, factores);
      for (const x of D.estaciones()) r.push({ s: t.s0 + x, izquierda: Float64Array.from(D.esfuerzosEn(x, -1)), derecha: Float64Array.from(D.esfuerzosEn(x, 1)) });
    }
    return { valido: true, valor: r, diagnosticos: [] };
  }

  // ─── Punzonamiento (CO4) ────────────────────────────────────────────────────────────────────

  /**
   * CO4: lo que el forjado pasa a un pilar en una planta (la losa por su huella y las vigas planas;
   * de ellas, lo de las vigas, aparte), por caso base, respecto al nudo del pilar (`punzonamiento.ts`). `valor: null` si el pilar
   * no se une a ninguna losa en esa planta.
   */
  transmitidoPilar(pilar: string, planta: string): Respuesta<TransmitidoPilar | null> {
    if (!this.ctx.pilarDe.has(pilar)) return this.noExiste("El pilar", pilar);
    if (!this.ctx.planta.has(planta)) return this.noExiste("La planta", planta);
    const clave = `${pilar}@${planta}`;
    if (!this.transmitidos.has(clave))
      this.transmitidos.set(clave, transmitidoPilar(this.ctx, { modelo: this.modelo, mapeo: this.mapeo }, this.cortes.fuerzas, this.casos, (this.punzC ??= new IndicePunzonamiento(this.modelo)), pilar, planta));
    return { valido: true, valor: this.transmitidos.get(clave)!, diagnosticos: [] };
  }

  /**
   * CO4: la losa que toca la huella de un pilar en una planta (sin calcular nada), o null: el pilar va
   * dentro del ancho de sus vigas, o no hay losa.
   */
  losaEnHuella(pilar: string, planta: string): string | null {
    return losaEnHuella(this.mapeo, (this.punzC ??= new IndicePunzonamiento(this.modelo)), pilar, planta);
  }

  /**
   * CO4: lo que el forjado pasa a un pilar en cada combinación (factores por caso lógico): la parte
   * estática de [Fz, Mx, My] de la losa con las vigas planas y de las vigas planas solas (6, kN y kN·m, sobre el pilar y respecto
   * a su nudo, en ejes globales) y, con el sismo del programa, la amplitud de cada una (VS-o: sin
   * signo ni simultaneidad; quien comprueba toma el peor signo de cada una). null si no hay losa.
   */
  punzonamiento(pilar: string, planta: string, combinaciones: readonly ArrayLike<number>[]): Respuesta<{ estatica: Float64Array; sismo: Float64Array }[] | null> {
    for (const f of combinaciones) {
      const mal = this.factoresMal<{ estatica: Float64Array; sismo: Float64Array }[] | null>(f, pilar);
      if (mal) return mal;
    }
    const t = this.transmitidoPilar(pilar, planta);
    if (!t.valido) return t;
    if (!t.valor) return { valido: true, valor: null, diagnosticos: [] };
    const porBase = t.valor.porBase;
    return { valido: true, valor: combinaciones.map((f) => this.sup.partir(porBase, N_TRANSMITIDO, f)), diagnosticos: [] };
  }

  /**
   * CO4-9: lo que el forjado deja en un muro junto a su punta libre, en la planta de una losa, nudo a
   * nudo desde la punta y acumulado (`transmitidoPunta`), en cada combinación: la parte estática de
   * [Fz, Fz de las vigas planas] (kN, sobre el muro) y, con el sismo del programa, su amplitud. null si
   * el muro o la losa no son de hormigón en láminas o no se tocan.
   */
  punzonamientoPunta(muro: string, extremo: ExtremoMuro, losa: string, alcance: number, combinaciones: readonly ArrayLike<number>[]): Respuesta<(Omit<TransmitidoPunta, "acumulado"> & { acumulado: { s: number; combos: { estatica: Float64Array; sismo: Float64Array }[] }[] }) | null> {
    if (!this.ctx.muroDe.has(muro)) return this.noExiste("El muro", muro);
    if (!this.ctx.losaDe.has(losa)) return this.noExiste("La losa", losa);
    for (const f of combinaciones) {
      const mal = this.factoresMal<never>(f, muro);
      if (mal) return mal;
    }
    const t = transmitidoPunta(this.ctx, { modelo: this.modelo, mapeo: this.mapeo }, this.cortes.fuerzas, this.casos, (this.punzC ??= new IndicePunzonamiento(this.modelo)), muro, extremo, losa, alcance);
    if (!t) return { valido: true, valor: null, diagnosticos: [] };
    return { valido: true, valor: { ...t, acumulado: t.acumulado.map((x) => ({ s: x.s, combos: combinaciones.map((f) => this.sup.partir(x.porBase, N_PUNTA, f)) })) }, diagnosticos: [] };
  }

  /**
   * Lo que cuelga de una viga entre dos estaciones suyas (las caras de los apoyos de un vano), por metro
   * y por caso base (`suspension.ts`): para los cercos de suspensión de una peraltada. Se combina con
   * `sup.partir`.
   */
  suspensionViga(id: string, desde: number, hasta: number): Respuesta<SuspensionViga> {
    if (!this.ctx.vigaDe.has(id) || !this.mapeo.piezas[id]?.length) return this.noExiste("La viga", id);
    return { valido: true, valor: suspensionViga(this.ctx, { modelo: this.modelo, mapeo: this.mapeo }, this.cortes.fuerzas, this.casos, (this.punzC ??= new IndicePunzonamiento(this.modelo)), this.piezas(), id, desde, hasta), diagnosticos: [] };
  }

  // ─── Bandas, machones y dinteles ────────────────────────────────────────────────────────────

  /** Los campos SPR del modelo (E5), los mismos para las bandas, los muros y los mapas de A4. */
  get campos(): CamposLaminas {
    return (this.camposC ??= new CamposLaminas(this.modelo));
  }

  /** Los cortes del modelo, con los diagramas de las barras de las piezas: los mismos para las bandas y los muros. */
  get cortes(): Cortes {
    return (this.cortesC ??= new Cortes(this.modelo, { diagramas: this.piezas().diagramas }));
  }

  /**
   * VS4: los casos de los modos como casos base efímeros de `campos` y `cortes`: lo que guardan de
   * ellos se suelta al cambiar de planta (sólo hace falta su combinación, los casos del sismo, y ésa
   * es por planta). Lo de los casos del cálculo también se suelta al cambiar de planta (también sin
   * modos): con todos los casos del programa, guardarlo de todas las plantas no cabía.
   */
  get efimeros(): CasosEfimeros {
    return (this.efimerosC ??= new CasosEfimeros(this.campos, () => this.cortesC ?? null, this.casos, this.sup.basesEspectrales));
  }

  /** Estaciones de una banda con sus esfuerzos por caso (C5.2). */
  banda(id: string): Respuesta<EstacionResultado[]> {
    this.bandasC ??= new EsfuerzosBandas(this.fisico, this.modelo, this.casos, { epsGeom: this.ctx.op.epsGeom, campos: this.campos, cortes: this.cortes, combinar: this.combinarBase, efimeros: this.efimeros ?? undefined });
    const r = this.bandasC.estaciones(id);
    return r ? { valido: true, valor: r, diagnosticos: r.flatMap((e) => e.diagnosticos) } : this.noExiste("La banda", id);
  }

  /**
   * Reparto entre bandas de pilares y centrales en las líneas de caras y de vanos de una losa, en
   * la dirección `direccion` y la combinación `factores` (C5-d): con un aviso donde sale de la tabla
   * I.1 del Anejo I.
   */
  reparto(losa: string, direccion: Vec2, factores: ArrayLike<number>): Respuesta<LineaReparto[]> {
    if (!this.ctx.losaDe.has(losa)) return this.noExiste("La losa", losa);
    const mal = this.factoresMal<LineaReparto[]>(factores, losa);
    if (mal) return mal;
    this.bandasC ??= new EsfuerzosBandas(this.fisico, this.modelo, this.casos, { epsGeom: this.ctx.op.epsGeom, campos: this.campos, cortes: this.cortes, combinar: this.combinarBase, efimeros: this.efimeros ?? undefined });
    const r = this.bandasC.reparto(losa, direccion, factores);
    return { valido: true, valor: r.lineas, diagnosticos: r.diagnosticos };
  }

  // ─── Franjas de armado (fase F) ─────────────────────────────────────────────────────────────

  /** `combinar`, para lo que combina por dentro (las bandas, las franjas). */
  readonly combinarBase = (porBase: ArrayLike<number>, n: number, factores: ArrayLike<number>): Float64Array => this.sup.combinar(porBase, n, factores);

  private esfuerzosFranjas(): EsfuerzosFranjas {
    return (this.franjasC ??= new EsfuerzosFranjas(this.ctx, { modelo: this.modelo, mapeo: this.mapeo }, this.casos, { campos: this.campos, cortes: this.cortes, combinar: this.combinarBase, logicos: this.sup, efimeros: this.efimeros ?? undefined }));
  }

  /** Las franjas de armado de una losa maciza o reticular, o de todas (fase F). */
  franjas(losa?: string): Respuesta<Franja[]> {
    if (losa !== undefined && !this.ctx.losaDe.has(losa)) return this.noExiste("La losa", losa);
    return { valido: true, valor: this.esfuerzosFranjas().franjas(losa), diagnosticos: [] };
  }

  /** Estaciones de una franja con sus momentos medios por caso (fase F). */
  franja(id: string): Respuesta<ResultadoFranja> {
    const r = this.esfuerzosFranjas().estaciones(id);
    return r ? { valido: true, valor: r, diagnosticos: [...r.diagnosticos, ...r.estaciones.flatMap((e) => e.diagnosticos)] } : this.noExiste("La franja", id);
  }

  /**
   * Wood–Armer de una franja en las combinaciones dadas (factores por caso), por combinación y con
   * los momentos medios: en cada estación, la mayor demanda inferior y superior de su dirección y el
   * mx máximo y mínimo, con la combinación (su índice) que los da.
   */
  armadoFranja(id: string, combinaciones: readonly ArrayLike<number>[]): Respuesta<EnvolventeEstacionFranja[]> {
    for (const f of combinaciones) {
      const mal = this.factoresMal<EnvolventeEstacionFranja[]>(f, id);
      if (mal) return mal;
    }
    const r = this.esfuerzosFranjas().envolvente(id, combinaciones);
    return r ? { valido: true, valor: r, diagnosticos: [] } : this.noExiste("La franja", id);
  }

  /**
   * CO3: el mayor cortante medio |v| (kN/m) de cada estación de una franja en las combinaciones dadas,
   * con la combinación (su índice) que lo da. Con el sismo del programa, el pésimo (VS-o).
   */
  cortanteFranja(id: string, combinaciones: readonly ArrayLike<number>[]): Respuesta<{ v: number; comb: number }[]> {
    for (const f of combinaciones) {
      const mal = this.factoresMal<{ v: number; comb: number }[]>(f, id);
      if (mal) return mal;
    }
    const r = this.esfuerzosFranjas().envolventeCortante(id, combinaciones);
    return r ? { valido: true, valor: r, diagnosticos: [] } : this.noExiste("La franja", id);
  }

  /**
   * Fase LI: el mayor y el menor axil medio (kN/m, tracción positiva) de cada estación de una franja de
   * una losa inclinada en las combinaciones dadas, con la combinación (su índice) que lo da. Con el sismo
   * del programa, los pésimos (VS-o).
   */
  axilFranja(id: string, combinaciones: readonly ArrayLike<number>[]): Respuesta<{ max: number; combMax: number; min: number; combMin: number }[]> {
    for (const f of combinaciones) {
      const mal = this.factoresMal<{ max: number; combMax: number; min: number; combMin: number }[]>(f, id);
      if (mal) return mal;
    }
    const r = this.esfuerzosFranjas().envolventeAxil(id, combinaciones);
    return r ? { valido: true, valor: r, diagnosticos: [] } : this.noExiste("La franja de una losa inclinada", id);
  }

  /** A4-28 y F23: la tracción de membrana de una losa horizontal (`EsfuerzosFranjas.empuje`). */
  empujeLosa(id: string): { modo: "membrana" } | { modo: "diafragma"; motivo: string } | null {
    return this.esfuerzosFranjas().empuje(id);
  }

  /**
   * Fase LI5: Wood–Armer de cada cara y la tracción de dimensionado (n + |nxy|) de cada estación de una
   * franja de una losa inclinada, combinación a combinación (la flexión con axil, LI-i).
   */
  demandasFranjaLosa(id: string, combinaciones: readonly ArrayLike<number>[]): Respuesta<DemandasEstacionFranja[]> {
    for (const f of combinaciones) {
      const mal = this.factoresMal<DemandasEstacionFranja[]>(f, id);
      if (mal) return mal;
    }
    const r = this.esfuerzosFranjas().porCombinacion(id, combinaciones);
    return r ? { valido: true, valor: r, diagnosticos: [] } : this.noExiste("La franja de una losa inclinada", id);
  }

  private muros(): EsfuerzosMuros {
    return (this.murosC ??= new EsfuerzosMuros(this.fisico, { modelo: this.modelo, mapeo: this.mapeo }, this.casos, { ...this.opciones, campos: this.campos, cortes: this.cortes, efimeros: this.efimeros ?? undefined }));
  }

  /** Machones del muro (C5.3). */
  machones(muro: string): Respuesta<Machon[]> {
    const r = this.muros().machones(muro);
    return r ? { valido: true, valor: r, diagnosticos: cortesNoValidos(muro, r.flatMap((m) => [[`${m.id} (base)`, m.base], [`${m.id} (cabeza)`, m.cabeza]] as const)) } : this.noExiste("El muro", muro);
  }

  /** Dinteles del muro (C5.3). */
  dinteles(muro: string): Respuesta<Dintel[]> {
    const r = this.muros().dinteles(muro);
    return r ? { valido: true, valor: r, diagnosticos: cortesNoValidos(muro, r.flatMap((d) => [[`${d.id} (inicio)`, d.inicio], [`${d.id} (centro)`, d.centro], [`${d.id} (fin)`, d.fin]] as const)) } : this.noExiste("El muro", muro);
  }

  // ─── Franjas de los muros (fase MU) ─────────────────────────────────────────────────────────

  private esfuerzosFranjasMuros(): EsfuerzosFranjasMuros {
    return (this.franjasMurosC ??= new EsfuerzosFranjasMuros(this.ctx, { modelo: this.modelo, mapeo: this.mapeo }, this.casos, { campos: this.campos, cortes: this.cortes, combinar: this.combinarBase, logicos: this.sup, efimeros: this.efimeros ?? undefined }));
  }

  /**
   * A3-3: los nudos de un muro sujetos fuera de su plano por un forjado: los que comparte con una
   * lámina que no es de un muro (una losa), y los de un diafragma con alguna barra horizontal en él
   * (vigas o viguetas: un forjado que en el modelo no es una losa). El diafragma de una planta sin
   * nada en ella (una doble altura) no sujeta a nadie. Con su tramo (desde 0), su s a lo largo del
   * muro y su cota. Es lo que parte la longitud de pandeo de sus franjas verticales.
   */
  nudosSujetosMuro(muro: string): Respuesta<{ tramo: number; s: number; z: number }[]> {
    const m = this.ctx.muroDe.get(muro);
    if (!m) return this.noExiste("El muro", muro);
    const M = this.compilado;
    const deMuros = new Set(Object.values(this.mapeo.muros ?? {}).flat());
    const sujetos = new Set<number>();
    (M.laminas ?? []).forEach((l, i) => {
      if (!deMuros.has(i)) for (const n of l.nudos) sujetos.add(n);
    });
    const conBarra = new Set<number>();
    for (const b of M.barras ?? []) {
      const [P, Q] = [M.nudos[b.nudos[0]]!, M.nudos[b.nudos[1]]!];
      if (Math.abs(P.z - Q.z) <= 0.1 * Math.hypot(P.x - Q.x, P.y - Q.y)) for (const n of b.nudos) conBarra.add(n);
    }
    for (const r of M.restricciones ?? []) {
      if (r.tipo !== "diafragma") continue;
      const ns = [r.maestro, ...r.esclavos];
      if (ns.some((n) => conBarra.has(n))) for (const n of ns) sujetos.add(n);
    }
    const valor = tramosMalla(m, M, this.mapeo, this.ctx.op.epsSnap).flatMap((t, i) => t.nudos.filter((x) => sujetos.has(x.n)).map((x) => ({ tramo: i, s: x.s, z: x.z })));
    return { valido: true, valor, diagnosticos: [] };
  }

  /**
   * FA2: lo que pide la comprobación de un muro de fábrica (DB SE-F), por caso base: el axil de cada machón
   * en su base y en su cabeza, lo que cada forjado deja en el muro por cada lado y las piezas que apoyan en él.
   */
  cargasFabrica(muro: string): Respuesta<CargasFabrica> {
    const guardada = this.fabricaC.get(muro);
    if (guardada) return { valido: true, valor: guardada, diagnosticos: [] };
    const m = this.muros().machones(muro);
    const r = m && cargasFabrica(this.ctx, this.modelo, this.mapeo, this.cortes.fuerzas, this.casos, muro, m);
    if (!r) return this.noExiste("El muro", muro);
    this.fabricaC.set(muro, r);
    return { valido: true, valor: r, diagnosticos: [] };
  }

  /** Las franjas de armado de un muro, verticales y horizontales de cada tramo (MU2). */
  franjasMuro(muro: string): Respuesta<FranjaMuro[]> {
    if (!this.ctx.muroDe.has(muro)) return this.noExiste("El muro", muro);
    return { valido: true, valor: this.esfuerzosFranjasMuros().franjas(muro), diagnosticos: [] };
  }

  /** Estaciones de una franja de un muro con sus medios por caso (MU2). */
  franjaMuro(id: string): Respuesta<ResultadoFranjaMuro> {
    const r = this.esfuerzosFranjasMuros().estaciones(id);
    return r ? { valido: true, valor: r, diagnosticos: r.estaciones.flatMap((e) => e.diagnosticos) } : this.noExiste("La franja del muro", id);
  }

  /** Wood–Armer de cada cara y los extremos de mx, n y v de una franja de un muro en las combinaciones dadas (MU2). */
  armadoFranjaMuro(id: string, combinaciones: readonly ArrayLike<number>[]): Respuesta<EnvolventeEstacionMuro[]> {
    for (const f of combinaciones) {
      const mal = this.factoresMal<EnvolventeEstacionMuro[]>(f, id);
      if (mal) return mal;
    }
    const r = this.esfuerzosFranjasMuros().envolvente(id, combinaciones);
    return r ? { valido: true, valor: r, diagnosticos: [] } : this.noExiste("La franja del muro", id);
  }

  /** Wood–Armer de cada cara, n y |v| de cada estación de una franja de un muro, combinación a combinación (MU3). */
  demandasFranjaMuro(id: string, combinaciones: readonly ArrayLike<number>[]): Respuesta<DemandasEstacionMuro[]> {
    for (const f of combinaciones) {
      const mal = this.factoresMal<DemandasEstacionMuro[]>(f, id);
      if (mal) return mal;
    }
    const r = this.esfuerzosFranjasMuros().porCombinacion(id, combinaciones);
    return r ? { valido: true, valor: r, diagnosticos: [] } : this.noExiste("La franja del muro", id);
  }

  /** El perfil de la base de cada tramo de un muro: lo que da a lo que tiene debajo, nudo a nudo y por metro (MU2). */
  perfilBaseMuro(muro: string): Respuesta<PerfilBaseTramo[]> {
    const r = this.esfuerzosFranjasMuros().perfilBase(muro);
    return r ? { valido: true, valor: r, diagnosticos: r.flatMap((t) => t.diagnosticos) } : this.noExiste("El muro", muro);
  }

  /**
   * MU4: los pilares con base que arrancan en la base de un muro (su nudo, o los nudos de la base del
   * muro unidos a él por su huella rígida), con lo que su cimentación recibe de más sobre lo que da el
   * muro (`perfilBaseMuro`): la reacción de su nudo, que se lleva entera (A2-47), menos lo que las
   * láminas del muro ya entregan en esos nudos. Por caso base, `[N, M, H]` (kN, kN·m, kN) respecto al eje
   * del tramo: N > 0 comprime; M > 0 lleva la resultante hacia la derecha del muro; H > 0, hacia la
   * derecha. Un pilar en la esquina de varios tramos (de éste o de otros muros) se reparte entre ellos.
   * Fase ZT2: en un muro sobre su zapata corrida, los que nacen en él (sin base), con la carga de su pie.
   */
  pilaresEnBaseMuro(muro: string): Respuesta<{ pilar: string; tramo: number; s: number; porCaso: Float64Array }[]> {
    const m = this.ctx.muroDe.get(muro);
    if (!m) return this.noExiste("El muro", muro);
    const valor: { pilar: string; tramo: number; s: number; porCaso: Float64Array }[] = [];
    if ((m.muro.base ?? "empotrado") === "ninguno") return { valido: true, valor, diagnosticos: [] };
    const M = this.modelo;
    const zb = this.ctx.cotas[m.kb]!;
    const maestro = new Map<number, number>();
    for (const r of M.restricciones ?? []) if (r.tipo === "enlace-rigido") for (const e of r.esclavos) maestro.set(e, r.maestro);
    const eps = this.ctx.op.epsSnap;
    const baseDe = (w: MuroCompilado) => (Math.abs(this.ctx.cotas[w.kb]! - zb) <= 1e-9 && (w.muro.base ?? "empotrado") !== "ninguno" ? tramosMalla(w, M, this.mapeo, eps).map((t) => ({ w, t, base: t.nudos.filter((x) => Math.abs(x.z - zb) <= 1e-9) })) : []);
    const propios = baseDe(m);
    const otros = this.ctx.muros.filter((w) => w !== m).flatMap(baseDe);
    const perfil = this.esfuerzosFranjasMuros().perfilBase(muro);
    const nb = this.nb;
    const sobreTerreno = m.muro.cimentacion !== undefined;
    for (const p of this.ctx.pilares) {
      const sinBase = (p.base ?? "empotrado") === "ninguno";
      if (sinBase && !sobreTerreno) continue;
      const nP = this.mapeo.nudosPilar[`${p.id}@${p.desde}`];
      if (nP === undefined || (!sinBase && !this.coartado.has(nP)) || Math.abs(M.nudos[nP]!.z - zb) > 1e-9) continue;
      const suyo = (n: number) => n === nP || maestro.get(n) === nP;
      const P = M.nudos[nP]!;
      // Con la base del muro y la del pilar coartadas, el nudo del pilar es otro que el del muro en
      // ese punto (no hay enlace entre dos nudos fijos): cuenta también el que cae en el espesor del tramo
      const dentro = (w: MuroCompilado, t: { A: readonly number[]; u: readonly number[]; largo: number }) => {
        const [dx, dy] = [P.x - t.A[0]!, P.y - t.A[1]!];
        const s = dx * t.u[0]! + dy * t.u[1]!;
        return Math.abs(-dx * t.u[1]! + dy * t.u[0]!) <= w.muro.espesor / 2 + eps && s >= -eps && s <= t.largo + eps;
      };
      const en = propios.map((x) => x.base.filter((y) => suyo(y.n)));
      const toca = propios.map((x, i) => en[i]!.length > 0 || dentro(m, x.t));
      if (!toca.some(Boolean)) continue;
      // Fase ZT2: con el muro sobre su zapata, el pilar nace en él (sin base) y lo que le entrega es la
      // carga de su pie; las láminas del muro no se la llevan
      const pie = sinBase ? this.cargaPiePilar(p.id) : null;
      if (pie && !(pie.valido && pie.valor)) continue;
      const R = pie?.valido ? pie.valor : null;
      const partes = toca.filter(Boolean).length + otros.filter((x) => x.base.some((y) => suyo(y.n)) || dentro(x.w, x.t)).length;
      propios.forEach(({ t }, i) => {
        if (!toca[i]) return;
        const nr = [t.u[1], -t.u[0]];
        const [dx, dy] = [P.x - t.A[0], P.y - t.A[1]];
        const fuera = dx * nr[0]! + dy * nr[1]!;
        const v = new Float64Array(3 * nb);
        const pf = perfil?.[i];
        const js = R ? [] : pf?.valido ? pf.s.flatMap((s, j) => (en[i]!.some((y) => Math.abs(y.s - s) <= 1e-7) ? [j] : [])) : [];
        for (let k = 0; k < nb; k++) {
          if (R) {
            const N = R[6 * k + 2]!;
            v[3 * k] = N / partes;
            v[3 * k + 1] = (-(R[6 * k + 3]! * t.u[0] + R[6 * k + 4]! * t.u[1]) + N * fuera) / partes;
            v[3 * k + 2] = -(R[6 * k]! * nr[0]! + R[6 * k + 1]! * nr[1]!) / partes;
            continue;
          }
          const rk = this.casos[k]!.reacciones;
          const N = rk[6 * nP + 2]!;
          v[3 * k] = N / partes;
          v[3 * k + 1] = (-(rk[6 * nP + 3]! * t.u[0] + rk[6 * nP + 4]! * t.u[1]) + N * fuera) / partes;
          v[3 * k + 2] = -(rk[6 * nP]! * nr[0]! + rk[6 * nP + 1]! * nr[1]!) / partes;
          for (const j of js) {
            const w = pf!.porMetro[j]!;
            const L = pf!.tributaria[j]!;
            v[3 * k]! += w[6 * k]! * L;
            v[3 * k + 1]! -= w[6 * k + 4]! * L;
            v[3 * k + 2]! -= w[6 * k + 2]! * L;
          }
        }
        valor.push({ pilar: p.id, tramo: i, s: t.s0 + dx * t.u[0] + dy * t.u[1], porCaso: v });
      });
    }
    return { valido: true, valor, diagnosticos: [] };
  }

  // ─── Reacciones ─────────────────────────────────────────────────────────────────────────────

  /** Nudos coartados de un objeto físico que da reacciones: apoyo, pilar (su base), muro (su base) o apoyo lineal. */
  private nudosReaccion(id: string): number[] | null | "sin-base" {
    if (id in this.mapeo.apoyos) return [this.mapeo.apoyos[id]!];
    const p = this.ctx.pilarDe.get(id);
    if (p) {
      if (p.base === "ninguno") return "sin-base";
      const n = this.mapeo.nudosPilar[`${id}@${p.desde}`];
      return n === undefined ? [] : [n];
    }
    const m = this.ctx.muroDe.get(id);
    if (m) {
      if (m.muro.base === "ninguno") return "sin-base";
      // Fase ZT2: sobre su zapata corrida, los de sus muelles y los de su apoyo horizontal
      const tm = this.mapeo.terrenoMuros?.[id];
      if (tm) return [...new Set([...tm.tramos.flatMap((t) => t.nudos), ...tm.apoyos])].sort((a, b) => a - b);
      const z = this.ctx.cotas[m.kb]!;
      const nudos = new Set<number>();
      for (const l of this.mapeo.muros?.[id] ?? []) for (const n of this.modelo.laminas![l]!.nudos) if (Math.abs(this.modelo.nudos[n]!.z - z) <= 1e-9 && this.coartado.has(n)) nudos.add(n);
      return [...nudos].sort((a, b) => a - b);
    }
    const al = this.ctx.apoyosLineales.find((a) => a.id === id);
    if (al) {
      const z = this.ctx.cotas[this.ctx.planta.get(al.planta)!]!;
      const r: number[] = [];
      for (const n of this.coartado) {
        const nd = this.modelo.nudos[n]!;
        if (Math.abs(nd.z - z) <= 1e-9 && this.tramoPor(al.puntos, [nd.x, nd.y])) r.push(n);
      }
      // Fase LV: los del eje de las vigas a las que llega por su ancho o su cara
      for (const n of this.mapeo.apoyosEnVigas?.[id] ?? []) if (!r.includes(n)) r.push(n);
      return r.sort((a, b) => a - b);
    }
    // Fase LC: una losa de cimentación, por sus muelles y sus apoyos horizontales
    const cim = this.mapeo.cimentacion?.[id];
    if (cim) return [...new Set([...cim.nudos, ...(cim.apoyos ?? [])])].sort((a, b) => a - b);
    return null;
  }

  /**
   * Los objetos con reacciones, en el orden del modelo: los pilares y muros con base (la de la
   * compilación: los que arrancan en una losa de cimentación sin base escrita no la tienen, LC-c), los
   * apoyos, los apoyos lineales y las losas de cimentación.
   */
  objetosReaccion(): { id: string; tipo: "pilar" | "muro" | "apoyo" | "apoyo lineal" | "losa de cimentación" }[] {
    return [
      ...this.ctx.pilares.filter((p) => (p.base ?? "empotrado") !== "ninguno").map((p) => ({ id: p.id, tipo: "pilar" as const })),
      ...this.ctx.muros.filter((m) => (m.muro.base ?? "empotrado") !== "ninguno").map((m) => ({ id: m.muro.id, tipo: "muro" as const })),
      ...this.ctx.apoyos.map((a) => ({ id: a.id, tipo: "apoyo" as const })),
      ...this.ctx.apoyosLineales.map((a) => ({ id: a.id, tipo: "apoyo lineal" as const })),
      ...this.ctx.losas.filter((l) => l.losa.cimentacion !== undefined).map((l) => ({ id: l.losa.id, tipo: "losa de cimentación" as const })),
    ];
  }

  /**
   * Fase LC: lo que una losa de cimentación apoya en el terreno: su balasto, sus nudos con muelle (con
   * su punto y su área tributaria) y el asiento uz de cada uno por caso base (`uz[k·n + i]`, como las
   * demás variables por caso). σ = k·(−uz), positiva en compresión.
   */
  terreno(id: string): Respuesta<{ balasto: number; tensionAdmisible?: number; nudos: number[]; puntos: Vec3[]; areas: number[]; uz: Float64Array; pilares: { id: string; nudo: number; punto: Vec3 }[] }> {
    const cim = this.mapeo.cimentacion?.[id];
    const lc = this.ctx.losaDe.get(id);
    if (!cim || !lc) return lc ? this.no("consulta/sin-terreno", `La losa ${id} no es de cimentación.`, [id]) : this.noExiste("La losa", id);
    const n = cim.nudos.length;
    const uz = new Float64Array(n * this.nb);
    for (let k = 0; k < this.nb; k++) {
      const u = this.casos[k]!.u;
      cim.nudos.forEach((v, i) => (uz[k * n + i] = u[6 * v + 2]!));
    }
    const ta = lc.losa.cimentacion!.tensionAdmisible;
    const punto = (v: number): Vec3 => [this.modelo.nudos[v]!.x, this.modelo.nudos[v]!.y, this.modelo.nudos[v]!.z];
    // Los pilares que arrancan en ella (LC-c: base "ninguno" en su planta), con el nudo de su pie
    const enLosa = new Set([...cim.nudos, ...(cim.apoyos ?? [])]);
    // (o los de su huella rígida, si es de esta losa: en una planta con varias, cada pilar, en la suya)
    const huella = new Map<string, number>();
    this.mapeo.restricciones.forEach((r, i) => {
      const x = this.modelo.restricciones![i]!;
      if (r.pilar && r.planta === lc.losa.planta && x.esclavos.some((e) => enLosa.has(e))) huella.set(r.pilar, x.maestro);
    });
    const pilares = this.ctx.pilares.flatMap((p) => {
      const v = this.mapeo.nudosPilar[`${p.id}@${lc.losa.planta}`];
      if (p.desde !== lc.losa.planta || (p.base ?? "empotrado") !== "ninguno" || v === undefined) return [];
      return enLosa.has(v) || huella.get(p.id) === v ? [{ id: p.id, nudo: v, punto: punto(v) }] : [];
    });
    return {
      valido: true,
      valor: { balasto: cim.balasto, ...(ta !== undefined ? { tensionAdmisible: ta } : {}), nudos: cim.nudos, puntos: cim.nudos.map(punto), areas: cim.areas, uz, pilares },
      diagnosticos: [],
    };
  }

  /**
   * Fase ZT2: lo que un muro apoya en el terreno por su zapata corrida. Por tramo (desde 0), en cada nudo
   * de su base, por caso base, lo que su trozo de zapata recibe (`fuerzas[3·(k·n + j)]`): [N, M, ML], kN y
   * kN·m, con N > 0 comprimiendo, M el momento a través que lleva la resultante hacia la derecha del muro
   * (el convenio de `pilaresEnBaseMuro`) y ML el que la lleva hacia el final del tramo. Y el asiento uz
   * por caso base de los puntos de la zapata en los que están los extremos de la presión
   * (`uz[k·np + i]`; σ = k·(−uz)); y `N`, la carga entera por caso base, kN. Con la zapata común, sin tramos: es un sólido rígido.
   */
  terrenoMuro(id: string): Respuesta<{ balasto: number; area: number; articulado: boolean; comun: boolean; tramos: { nudos: number[]; fuerzas: Float64Array }[]; puntos: { tramo: number; P: Vec2 }[]; uz: Float64Array; N: Float64Array }> {
    const m = this.ctx.muroDe.get(id);
    if (!m) return this.noExiste("El muro", id);
    const tm = this.mapeo.terrenoMuros?.[id];
    if (!tm) return this.no("consulta/sin-terreno", `El muro ${id} no va sobre su zapata corrida en el cálculo.`, [id]);
    const [w, nb] = [m.muro, this.nb];
    const articulado = w.base === "articulado";
    const XY = (n: number): Vec2 => [this.modelo.nudos[n]!.x, this.modelo.nudos[n]!.y];
    const q3 = (k: number, n: number) => [this.casos[k]!.u[6 * n + 2]!, this.casos[k]!.u[6 * n + 3]!, this.casos[k]!.u[6 * n + 4]!] as const;
    const tramos = tm.tramos.map((t, i) => {
      const [A, B] = [w.puntos[i]!, w.puntos[i + 1]!];
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L] as const;
      const fuerzas = new Float64Array(3 * nb * t.nudos.length);
      for (let k = 0; k < nb; k++)
        t.nudos.forEach((n, j) => {
          const [K, q] = [t.K[j]!, q3(k, n)];
          const [Fz, Mx, My] = [0, 1, 2].map((r) => -(K[3 * r]! * q[0] + K[3 * r + 1]! * q[1] + K[3 * r + 2]! * q[2])) as [number, number, number];
          const o = 3 * (k * t.nudos.length + j);
          fuerzas[o] = Fz;
          fuerzas[o + 1] = -(Mx * u[0] + My * u[1]);
          fuerzas[o + 2] = Mx * u[1] - My * u[0];
        });
      return { nudos: t.nudos, fuerzas };
    });
    const muestras: { tramo: number; P: Vec2; c: { n: number; c: readonly [number, number, number] }[] }[] = [];
    if (tm.comun) {
      const [n, X] = [tm.comun.maestro, XY(tm.comun.maestro)];
      for (const p of w.cimentacion!.piezas) for (const P of p.poligono) muestras.push({ tramo: p.tramo - 1, P, c: [{ n, c: [1, P[1] - X[1], -(P[0] - X[0])] }] });
    } else
      piezasPorTramo(w).forEach((piezas, i) => {
        const ns = tm.tramos[i]!.nudos;
        if (!ns.length) return;
        for (const x of puntosTramo({ A: w.puntos[i]!, B: w.puntos[i + 1]!, nudos: ns.map(XY), piezas }, tm.balasto, articulado)) muestras.push({ tramo: i, P: x.P, c: x.c.map((y) => ({ n: ns[y.i]!, c: y.c })) });
      });
    const uz = new Float64Array(nb * muestras.length);
    for (let k = 0; k < nb; k++)
      muestras.forEach((x, i) => {
        let s = 0;
        for (const { n, c } of x.c) {
          const q = q3(k, n);
          s += c[0] * q[0] + c[1] * q[1] + c[2] * q[2];
        }
        uz[k * muestras.length + i] = s;
      });
    const N = new Float64Array(nb);
    for (let k = 0; k < nb; k++) {
      if (tm.comun) q3(k, tm.comun.maestro).forEach((x, i) => (N[k]! -= tm.comun!.K[i]! * x));
      for (const t of tramos) for (let j = 0; j < t.nudos.length; j++) N[k]! += t.fuerzas[3 * (k * t.nudos.length + j)]!;
    }
    return { valido: true, valor: { balasto: tm.balasto, area: tm.area, articulado, comun: !!tm.comun, tramos, puntos: muestras.map((x) => ({ tramo: x.tramo, P: x.P })), uz, N }, diagnosticos: [] };
  }

  /**
   * Fase ZT2: los esfuerzos [N, Vy, Vz, T, My, Mz] de cada trozo de la zapata corrida de un muro como barra a
   * lo largo de su base (`CimentacionMuro.seccion`), por caso base, en sus dos extremos (6·nb cada uno); vacío
   * si la zapata no lleva sección (articulada o común).
   */
  zapataMuro(id: string): { tramo: number; nudos: [number, number]; extremos: [Float64Array, Float64Array] }[] {
    const r: { tramo: number; nudos: [number, number]; extremos: [Float64Array, Float64Array] }[] = [];
    this.mapeo.barras.forEach((b, i) => {
      if (!b.zapata || b.pieza !== id) return;
      const extremo = (e: number) => {
        const v = new Float64Array(6 * this.nb);
        for (let k = 0; k < this.nb; k++) for (let c = 0; c < 6; c++) v[6 * k + c] = this.casos[k]!.esfuerzosBarras[12 * i + 6 * e + c]!;
        return v;
      };
      const [n0, n1] = this.modelo.barras![i]!.nudos;
      r.push({ tramo: b.tramo, nudos: [n0, n1], extremos: [extremo(0), extremo(1)] });
    });
    return r;
  }

  /** Fase ZT2: la carga vertical que una viga se lleva del nudo en el que empieza, por caso base (kN, hacia abajo positiva); null si no hay tal viga. */
  cargaArranqueViga(id: string): Float64Array | null {
    const b = this.mapeo.piezas[id]?.[0];
    if (b === undefined) return null;
    // El cortante de su primer extremo: en una viga horizontal, la carga que entra por él
    return Float64Array.from({ length: this.nb }, (_, k) => this.casos[k]!.esfuerzosBarras[12 * b + 2]!);
  }

  /**
   * Fase ZT: lo que un pilar entrega en su pie, por caso, como la reacción de una base empotrada en él: de
   * los esfuerzos de la base de su tramo más bajo, cambiados de signo, en ejes globales, y llevados de la
   * sección (encima de su zona rígida) al pie. null si no tiene tramo en su planta de arranque.
   */
  cargaPiePilar(id: string): Respuesta<Float64Array | null> {
    const tr = this.pilar(id);
    if (!tr.valido) return tr;
    const desde = this.ctx.pilarDe.get(id)!.desde;
    const t = tr.valor.find((x) => x.plantaBase === desde);
    if (!t) return { valido: true, valor: null, diagnosticos: [] };
    const E = t.base.esfuerzos;
    const nb = E.length / 6;
    const g = ((t.giro ?? 0) * Math.PI) / 180;
    const [c, s] = [Math.cos(g), Math.sin(g)];
    // La sección de la base, sobre el pie del pilar (a lo largo del pilar, que es vertical)
    const dz = t.base.s;
    const R = new Float64Array(6 * nb);
    for (let k = 0; k < nb; k++) {
      const [N, Vy, Vz, T, My, Mz] = [E[6 * k]!, E[6 * k + 1]!, E[6 * k + 2]!, E[6 * k + 3]!, E[6 * k + 4]!, E[6 * k + 5]!];
      const Fx = -(Vy * s + Vz * c);
      const Fy = -(-Vy * c + Vz * s);
      R[6 * k] = Fx;
      R[6 * k + 1] = Fy;
      R[6 * k + 2] = -N;
      R[6 * k + 3] = -(-My * s + Mz * c) - dz * Fy;
      R[6 * k + 4] = -(My * c + Mz * s) + dz * Fx;
      R[6 * k + 5] = -T;
    }
    return { valido: true, valor: R, diagnosticos: [] };
  }

  private reclamados?: Map<number, { puntuales: number; lineales: number }>;

  /**
   * Cuántos objetos con reacciones reclaman cada nudo coartado: los puntuales (apoyos y bases de
   * pilar) y los lineales (bases de muro y apoyos lineales). Dos muros en L comparten la arista, y un
   * apoyo lineal toma todo nudo coartado de su recta, también la base de un pilar (A2-47).
   */
  private nudosReclamados(): Map<number, { puntuales: number; lineales: number }> {
    if (this.reclamados) return this.reclamados;
    const r = new Map<number, { puntuales: number; lineales: number }>();
    const f = this.fisico;
    const objetos: [string, boolean][] = [
      ...(f.apoyos ?? []).map((a) => [a.id, true] as [string, boolean]),
      ...(f.pilares ?? []).map((p) => [p.id, true] as [string, boolean]),
      ...(f.muros ?? []).map((m) => [m.id, false] as [string, boolean]),
      ...(f.apoyosLineales ?? []).map((a) => [a.id, false] as [string, boolean]),
      // Fase LC: una losa de cimentación reclama sus nudos como un objeto lineal
      ...Object.keys(this.mapeo.cimentacion ?? {}).map((id) => [id, false] as [string, boolean]),
    ];
    for (const [id, puntual] of objetos) {
      const ns = this.nudosReaccion(id);
      if (!Array.isArray(ns)) continue;
      for (const n of new Set(ns)) {
        const x = r.get(n) ?? { puntuales: 0, lineales: 0 };
        if (puntual) x.puntuales++;
        else x.lineales++;
        r.set(n, x);
      }
    }
    return (this.reclamados = r);
  }

  /**
   * Resultante de las reacciones de un apoyo, un pilar (su base), un muro (su base) o un apoyo
   * lineal, por caso, respecto al centro de sus nudos coartados. Un nudo que reclaman varios objetos
   * entra con su parte (`Resultante.compartidos`), así que los objetos suman el total (A2-47).
   */
  reacciones(id: string): Respuesta<Resultante> {
    const nudos = this.nudosReaccion(id);
    if (nudos === null) return this.noExiste("El objeto con reacciones", id);
    if (nudos === "sin-base") return this.no("consulta/sin-reaccion", `${id} nace sobre otra pieza (base "ninguno"): no tiene reacciones.`, [id]);
    const puntual = id in this.mapeo.apoyos || this.ctx.pilarDe.has(id);
    const rec = this.nudosReclamados();
    let compartidos = 0;
    const peso = nudos.map((n) => {
      const x = rec.get(n) ?? { puntuales: puntual ? 1 : 0, lineales: puntual ? 0 : 1 };
      if (x.puntuales + x.lineales > 1) compartidos++;
      return puntual ? 1 / x.puntuales : x.puntuales ? 0 : 1 / x.lineales;
    });
    const c = [0, 0, 0];
    for (const n of nudos) {
      const nd = this.modelo.nudos[n]!;
      c[0]! += nd.x / nudos.length;
      c[1]! += nd.y / nudos.length;
      c[2]! += nd.z / nudos.length;
    }
    const punto: Vec3 = [c[0]!, c[1]!, c[2]!];
    const nc = this.nb;
    const R = new Float64Array(6 * nc);
    for (let k = 0; k < nc; k++) {
      const rk = this.casos[k]!.reacciones;
      nudos.forEach((n, i) => {
        const w = peso[i]!;
        if (!w) return;
        const nd = this.modelo.nudos[n]!;
        const r = [nd.x - punto[0], nd.y - punto[1], nd.z - punto[2]];
        const F = [rk[6 * n]!, rk[6 * n + 1]!, rk[6 * n + 2]!];
        // Con w = 1 (lo de siempre), los mismos bits que sin el reparto
        const M = [rk[6 * n + 3]! + r[1]! * F[2]! - r[2]! * F[1]!, rk[6 * n + 4]! + r[2]! * F[0]! - r[0]! * F[2]!, rk[6 * n + 5]! + r[0]! * F[1]! - r[1]! * F[0]!];
        for (let a = 0; a < 3; a++) {
          R[6 * k + a] += w === 1 ? F[a]! : w * F[a]!;
          R[6 * k + 3 + a] += w === 1 ? M[a]! : w * M[a]!;
        }
      });
    }
    const diagnosticos: Diagnostico[] = compartidos
      ? [{ codigo: "consulta/reaccion-compartida", severidad: "info", mensaje: `${compartidos} de los ${nudos.length} nudos de reacción de ${id} son también de otro apoyo, pilar o muro: cada uno entra con su parte (los de un pilar o un apoyo puntual, enteros frente a un muro o un apoyo lineal; entre iguales, a partes iguales).`, ids: [id] }]
      : [];
    return { valido: true, valor: { punto, nudos: nudos.length, compartidos, resultante: R }, diagnosticos };
  }

  // ─── Plantas ────────────────────────────────────────────────────────────────────────────────

  /** Cota y desplazamiento del maestro del diafragma rígido de la planta, por caso. */
  planta(id: string): Respuesta<PlantaConsulta> {
    const k = this.ctx.planta.get(id);
    if (k === undefined) return this.noExiste("La planta", id);
    const n = this.nudoPorId.get(`${id}:maestro`);
    let maestro: PlantaConsulta["maestro"] = null;
    if (n !== undefined && this.mapeo.nudos[n]!.maestro) {
      const u = new Float64Array(3 * this.nb);
      this.casos.forEach((c, j) => {
        u[3 * j] = c.u[6 * n]!;
        u[3 * j + 1] = c.u[6 * n + 1]!;
        u[3 * j + 2] = c.u[6 * n + 5]!;
      });
      const nd = this.modelo.nudos[n]!;
      maestro = { punto: [nd.x, nd.y, nd.z], u };
    }
    return { valido: true, valor: { cota: this.ctx.cotas[k]!, maestro }, diagnosticos: [] };
  }

  /**
   * Masas y modos de vibración (VS2): la masa, el centro de masas y la inercia de giro de cada planta
   * con diafragma rígido, y todos los modos, del periodo mayor al menor.
   */
  modos(): Respuesta<ModosConsulta> {
    const md = this.modal;
    if (!md) {
      return this.no(
        "consulta/sin-modal",
        this.fisico.acciones?.sismo === undefined
          ? 'El proyecto no tiene el sismo en sus acciones: los modos de vibración se calculan con "acciones": { "sismo": {} } en el modelo.'
          : "Los resultados no llevan el análisis modal: hay que volver a calcular.",
        [],
      );
    }
    const plantas = md.diafragmas.map((df): PlantaModal => ({ planta: this.plantaDeNivel(df), cota: df.z, masa: df.masa, cm: df.cm, J: df.J, repartida: df.repartida }));
    return { valido: true, valor: { g: md.g, masas: md.masas, cm: md.cm, plantas, modos: md.modos, ...(md.residual ? { residual: md.residual } : {}) }, diagnosticos: [] };
  }

  /**
   * A2-24: las bases de cada nivel espectral (índices en `niveles`; −1, la cimentación), las de los
   * tramos de pilar que llegan a él: bajando por el pilar desde su nudo en el nivel, el primer nudo que
   * es de un diafragma, o su arranque si ninguno lo es y arranca de la cimentación. Un pilar que pasa
   * junto a una planta más baja sin unirse a su diafragma (la cubierta de una planta `escalon`) tiene la
   * base más abajo. Un nivel sin pilares no tiene más base que la de debajo.
   */
  private basesNiveles(niveles: readonly { diafragmas: readonly number[] }[]): number[][] {
    const md = this.modal!;
    const nivelDe = new Map<number, number>();
    // VS6: con la masa en los nudos, el nivel de un nudo que no es de un diafragma es el de su planta
    const nivelPlanta = new Map<string, number>();
    const enlace = new Map<number, number>();
    for (const r of this.modelo.restricciones ?? []) if (r.tipo === "enlace-rigido") for (const e of r.esclavos) enlace.set(e, r.maestro);
    niveles.forEach((nv, i) => {
      for (const k of nv.diafragmas) {
        const df = md.diafragmas[k]!;
        nivelPlanta.set(this.plantaDeNivel(df), i);
        if (df.restriccion < 0) continue;
        const r = this.modelo.restricciones![df.restriccion]!;
        nivelDe.set(r.maestro, i);
        for (const e of r.esclavos) nivelDe.set(e, i);
      }
    });
    const nivelNudo = (n: number | undefined): number | undefined => {
      for (let paso = 0; n !== undefined && paso < 8; paso++) {
        const v = nivelDe.get(n);
        if (v !== undefined) return v;
        n = enlace.get(n);
      }
      return undefined;
    };
    const bases = niveles.map(() => new Set<number>());
    for (const p of this.ctx.pilares) {
      const [ka, kb] = [this.ctx.planta.get(p.hasta)!, this.ctx.planta.get(p.desde)!];
      let arriba: number | undefined;
      for (let k = ka; k <= kb; k++) {
        const nudo = this.mapeo.nudosPilar[`${p.id}@${this.ctx.plantas[k]!.id}`];
        const v = nivelNudo(nudo) ?? (md.nudosMasa && nudo !== undefined ? nivelPlanta.get(this.ctx.plantas[k]!.id) : undefined);
        if (v === undefined) continue;
        if (arriba !== undefined && v !== arriba) bases[arriba]!.add(v);
        arriba = v;
      }
      if (arriba !== undefined && kb === this.ctx.plantaBaja && (p.base ?? "empotrado") !== "ninguno") bases[arriba]!.add(-1);
    }
    return bases.map((b) => [...b].sort((a, c) => a - c));
  }

  /**
   * El sismo del programa (VS3): el emplazamiento y el espectro, y en cada dirección, los modos con
   * su aceleración y su cortante en la base, los cortantes combinados de planta, las fuerzas
   * equivalentes y los pares de la excentricidad accidental, los desplazamientos (por μ), el índice θ
   * de los efectos de segundo orden (art. 3.8) y el cortante en la base del método simplificado.
   */
  sismo(): Respuesta<SismoConsulta> {
    const sc = this.sismoCalculado;
    const md = this.modal;
    if (!sc || !md) {
      const s = this.fisico.acciones?.sismo;
      return this.no(
        "consulta/sin-sismo",
        s === undefined
          ? 'El proyecto no tiene el sismo en sus acciones: con "acciones": { "sismo": { "ine": "29008", "terreno": …, "mu": … } } (o con "ab" y "K" en lugar del código INE del municipio) se calcula por espectros de respuesta.'
          : !tieneEspectro(this.fisico)
            ? "El sismo de las acciones no lleva la aceleración básica «ab» del emplazamiento ni el código INE de su municipio («ine»): sin ellos sólo hay masas y modos (fem consultar modos)."
            : "Los resultados no llevan el análisis modal: hay que volver a calcular.",
        [],
      );
    }
    if (!sc.logicos.length) return { valido: false, diagnosticos: sc.diagnosticos };
    const { espectro } = sc;
    const em = espectro.emplazamiento;
    const z0 = this.ctx.cotas[this.ctx.plantas.length - 1]!;
    const plantaDe = (k: number) => this.plantaDeNivel(md.diafragmas[k]!);
    const diags: Diagnostico[] = [...sc.diagnosticos];
    const bases = this.basesNiveles(sc.respuestas[0].niveles);
    const direcciones = ([0, 1] as const).map((eje): DireccionSismo => {
      const r = sc.respuestas[eje];
      const peso = md.masas.diafragmas * md.g;
      let encima = 0;
      const x = new Float64Array(r.coeficientes.length);
      const iResidual = respuestasModales(md).findIndex((m) => m.complemento?.tipo === "residual" && m.complemento.eje === eje);
      const niveles = r.niveles.map((n, i): NivelSismo => {
        encima += n.masa;
        // A2-24: la θ con el nivel de debajo y con cada otra base de la que le llega un tramo de pilar
        // (la cimentación, −1, o un nivel más bajo: la cubierta de una planta `escalon` junto a otra
        // más baja), y la mayor. Con el nivel de debajo, lo de siempre.
        const debajo = r.niveles[i + 1];
        let altura = n.z - (debajo ? debajo.z : z0);
        let deriva = n.deriva;
        let theta = n.cortante > 0 && altura > 0 ? (encima * md.g * deriva) / (n.cortante * altura) : 0;
        for (const b of bases[i]!) {
          if (b === i + 1 || (b === -1 && !debajo)) continue;
          const nb = b === -1 ? null : r.niveles[b]!;
          const h = n.z - (nb ? nb.z : z0);
          for (let m = 0; m < x.length; m++) x[m] = n.modos[m]! - (nb ? nb.modos[m]! : 0);
          const d = r.ductilidad * combinarModos(x, r.regla);
          const t = n.cortante > 0 && h > 0 ? (encima * md.g * d) / (n.cortante * h) : 0;
          if (t > theta) [theta, altura, deriva] = [t, h, d];
        }
        return {
          plantas: n.diafragmas.map(plantaDe),
          cota: n.z,
          masa: n.masa,
          cortante: n.cortante,
          fuerza: n.fuerza,
          excentricidad: Math.max(0, ...n.diafragmas.map((k) => sc.excentricidades[eje][k]!)),
          par: n.diafragmas.reduce((s, k) => s + (r.pares?.[k] ?? 0), 0),
          desplazamiento: n.desplazamiento,
          deriva,
          altura,
          theta,
        };
      });
      const dom = md.modos[r.dominante]!;
      // El método simplificado, con las plantas de abajo arriba y sus alturas sobre la planta más baja
      const plantas = [...r.niveles].reverse().map((n) => ({ h: n.z - z0, P: n.masa * md.g }));
      const H = plantas.length ? plantas[plantas.length - 1]!.h : 0;
      const simp: DireccionSismo["simplificado"] = [];
      const conTF = (origen: "modal" | "formula", TF: number | null) => {
        if (TF === null || !(TF > 0) || !(H > 0)) return;
        const s = simplificado(plantas, TF, H, em.ac, espectro.beta[eje], em.TB);
        simp.push({ origen, TF, modos: s.modos, basal: s.basal });
      };
      conTF("modal", dom.periodo);
      if (espectro.sistema && espectro.sistema !== "porticos-ha-pantallas" && espectro.sistema !== "acero-triangulado") {
        // L: la dimensión en planta en el sentido de la oscilación (la mayor de sus plantas)
        const L = Math.max(0, ...this.ctx.plantas.map((_, k) => dimensionesPlanta(this.fisico, k)?.[eje] ?? 0));
        conTF("formula", periodoFundamental(espectro.sistema, { n: plantas.length, H, L, B: 0 }));
      }
      return {
        eje: eje === 0 ? "X" : "Y",
        mu: espectro.mu[eje],
        beta: espectro.beta[eje],
        mesetaLarga: sc.mesetaLarga[eje],
        dominante: { modo: r.dominante + 1, periodo: dom.periodo, masaEfectiva: r.masaEfectiva[r.dominante]! },
        basal: r.basal,
        peso,
        coeficiente: peso > 0 ? r.basal / peso : 0,
        modos: md.modos.map((m, i) => ({ periodo: m.periodo, alfa: r.aceleraciones[i]! / (em.ac * md.g), aceleracion: r.aceleraciones[i]!, masaEfectiva: r.masaEfectiva[i]!, basal: r.basalModos[i]! })),
        ...(iResidual >= 0 ? { residual: { masa: r.masaEfectiva[iResidual]!, aceleracion: r.aceleraciones[iResidual]!, basal: r.basalModos[iResidual]! } } : {}),
        niveles,
        desplazamientoMaximo: Math.max(0, ...niveles.map((n) => n.desplazamiento)),
        thetaMaxima: Math.max(0, ...niveles.map((n) => n.theta)),
        simplificado: simp,
      };
    }) as [DireccionSismo, DireccionSismo];
    const alt = sc.conEscaleras;
    const con: SismoConEscaleras | null = alt ? { escaleras: this.mapeo.escalerasSismo?.dentro ?? [], direcciones: alt.respuestas.map((r, eje) => ({ eje: eje === 0 ? "X" : "Y", T: md.alternativa!.modos[r.dominante]!.periodo, cortanteBasal: r.basal })) } : null;
    // Art. 3.8: los efectos de segundo orden
    for (const d of direcciones) {
      const H = d.niveles.length ? d.niveles[0]!.cota - z0 : 0;
      const altos = d.niveles.filter((n) => n.theta >= LIMITE_SEGUNDO_ORDEN);
      if (altos.length && d.desplazamientoMaximo > DESPLAZAMIENTO_SIN_SEGUNDO_ORDEN * H)
        diags.push({
          codigo: "sismo/segundo-orden",
          severidad: "aviso",
          mensaje: `Con el sismo según ${d.eje}, el desplazamiento máximo (${(1000 * d.desplazamientoMaximo).toFixed(1)} mm) pasa del 2 ‰ de la altura y en ${altos.length === 1 ? "la planta" : "las plantas"} ${altos.map((n) => n.plantas.join("/")).join(", ")} P·d/(V·h) llega a ${Math.max(...altos.map((n) => n.theta)).toFixed(2)}, por encima de 0,10 (NCSE-02, art. 3.8): hay que considerar los efectos de segundo orden${opcionesSegundoOrden(this.fisico.acciones?.segundoOrden).amplificar ? ": el cálculo los considera con el coeficiente de estabilidad global de cada hipótesis horizontal (segundo orden global, P-Δ), que no es el método de la norma sismorresistente; compruebe que el γz del sismo cubre lo que pide el art. 3.8." : ", y el segundo orden global del cálculo está desactivado: las combinaciones son de primer orden."}`,
          ids: altos.flatMap((n) => n.plantas),
        });
    }
    return { valido: true, valor: { espectro, g: md.g, casos: sc.casos.map((c) => c.id), direcciones, ...(con ? { conEscaleras: con } : {}) }, diagnosticos: diags };
  }

  /**
   * Desplomes de los pilares entre la planta y la de debajo en una combinación (CTE DB SE 4.3.3.2):
   * el desplazamiento horizontal relativo de sus nudos en las dos plantas, y el mayor.
   */
  desplomes(id: string, factores: ArrayLike<number>): Respuesta<Desplomes> {
    const k = this.ctx.planta.get(id);
    if (k === undefined) return this.noExiste("La planta", id);
    if (k + 1 >= this.ctx.plantas.length) return this.no("consulta/sin-planta-inferior", `La planta ${id} es la más baja: no tiene desplome.`, [id]);
    const mal = this.factoresMal<Desplomes>(factores, id);
    if (mal) return mal;
    const abajo = this.ctx.plantas[k + 1]!.id;
    const altura = this.ctx.cotas[k]! - this.ctx.cotas[k + 1]!;
    const partes = this.sup.partes(factores);
    const fl = partes.lineal;
    const u = (n: number, c: number) => {
      let v = 0;
      for (let j = 0; j < fl.length; j++) if (fl[j]) v += fl[j]! * this.casos[j]!.u[6 * n + c]!;
      return v;
    };
    // El desplome es una diferencia de desplazamientos: la de los casos del sismo, la de cada modo, combinada
    const relativo = (a: number, b: number, c: number) => {
      const v = u(a, c) - u(b, c);
      return partes.espectrales.length ? v + this.sup.deEspectrales(partes, (j) => this.casos[j]!.u[6 * a + c]! - this.casos[j]!.u[6 * b + c]!, true) : v;
    };
    const pilares: Desplome[] = [];
    for (const p of this.ctx.pilares) {
      const [a, b] = [this.mapeo.nudosPilar[`${p.id}@${id}`], this.mapeo.nudosPilar[`${p.id}@${abajo}`]];
      if (a === undefined || b === undefined) continue;
      const [dx, dy] = [relativo(a, b, 0), relativo(a, b, 1)];
      const d = Math.hypot(dx, dy);
      pilares.push({ pilar: p.id, dx, dy, d, relativo: d / altura });
    }
    const maximo = pilares.reduce<Desplome | null>((m, q) => (!m || q.relativo > m.relativo ? q : m), null);
    return { valido: true, valor: { altura, pilares, maximo }, diagnosticos: [] };
  }

  // ─── Losas ──────────────────────────────────────────────────────────────────────────────────

  /**
   * Flechas de una losa en una combinación: la mayor de toda la losa y, en cada recuadro entre
   * cuatro pilares de dos alineaciones consecutivas de cada dirección, la mayor relativa a sus
   * esquinas. Son flechas elásticas del modelo; la activa, con la fluencia y la fisuración, es del
   * módulo de comprobación.
   */
  flechas(id: string, factores: ArrayLike<number>): Respuesta<Flechas> {
    const l = this.ctx.losaDe.get(id);
    if (!l) return this.noExiste("La losa", id);
    const mal = this.factoresMal<Flechas>(factores, id);
    if (mal) return mal;
    const partes = this.sup.partes(factores);
    const fl = partes.lineal;
    const conSismo = partes.espectrales.length > 0;
    /** La parte lineal de uz. */
    const uzLineal = (n: number) => {
      let v = 0;
      for (let j = 0; j < fl.length; j++) if (fl[j]) v += fl[j]! * this.casos[j]!.u[6 * n + 2]!;
      return v;
    };
    /** uz del nudo: con los casos del sismo, su uz combinada (por μ). */
    const uz = (n: number) => (conSismo ? uzLineal(n) + this.sup.deEspectrales(partes, (j) => this.casos[j]!.u[6 * n + 2]!, true) : uzLineal(n));
    const { nudos, recuadros: geo } = this.geometriaFlechas(id, l);
    const punto = (n: number): Vec3 => [this.modelo.nudos[n]!.x, this.modelo.nudos[n]!.y, this.modelo.nudos[n]!.z];
    let maxima: FlechaPunto = { nudo: nudos[0]!, punto: punto(nudos[0]!), flecha: -uz(nudos[0]!) };
    for (const n of nudos) if (-uz(n) > maxima.flecha) maxima = { nudo: n, punto: punto(n), flecha: -uz(n) };
    const recuadros: Recuadro[] = [];
    for (const g of geo) {
      if (g.esquinas.some((n) => n < 0)) continue;
      const w = g.esquinas.map((n) => uzLineal(n));
      const [e0, e1, e2, e3] = g.esquinas as [number, number, number, number];
      let mejor: FlechaPunto | null = null;
      for (let k = 0; k < g.nudos.length; k++) {
        const n = g.nudos[k]!;
        const [xi, eta] = [g.xi[k]!, g.eta[k]!];
        // esquinas: (i, j) = (t0, s0); (i, j+1) = (t0, s1); (i+1, j) = (t1, s0); (i+1, j+1) = (t1, s1)
        const base = (1 - eta) * ((1 - xi) * w[0]! + xi * w[1]!) + eta * ((1 - xi) * w[2]! + xi * w[3]!);
        let f = base - uzLineal(n);
        // La flecha relativa es lineal en los desplazamientos: la de los casos del sismo, la de cada modo, combinada
        if (conSismo)
          f += this.sup.deEspectrales(
            partes,
            (j) => {
              const u = this.casos[j]!.u;
              return (1 - eta) * ((1 - xi) * u[6 * e0 + 2]! + xi * u[6 * e1 + 2]!) + eta * ((1 - xi) * u[6 * e2 + 2]! + xi * u[6 * e3 + 2]!) - u[6 * n + 2]!;
            },
            true,
          );
        if (!mejor || f > mejor.flecha) mejor = { nudo: n, punto: punto(n), flecha: f };
      }
      recuadros.push({ pilares: g.pilares, maxima: mejor });
    }
    return { valido: true, valor: { maxima, recuadros }, diagnosticos: [] };
  }

  /**
   * Lo de las flechas de una losa que no depende de la combinación (se calcula la primera vez): sus
   * nudos y, por recuadro entre cuatro pilares de dos alineaciones consecutivas de cada dirección, sus
   * pilares, los nudos de sus esquinas (−1 si no hay) y los nudos de dentro con sus coordenadas
   * relativas (ξ a lo largo de la dirección 1, η a lo largo de la 2).
   */
  private geometriaFlechas(id: string, l: LosaCompilada): GeometriaFlechas {
    const hecha = this.flechasGeo.get(id);
    if (hecha) return hecha;
    const nudos = [...new Set((this.mapeo.losas?.[id] ?? []).flatMap((i) => [...this.modelo.laminas![i]!.nudos]))].sort((a, b) => a - b);
    // Recuadros: las alineaciones de la dirección 1 (t a lo largo de n1) y de la 2 (t a lo largo de d1)
    const [dir1, dir2] = alineacionesLosa(this.ctx, l);
    const A = [...dir1!.alineaciones].sort((a, b) => a.t - b.t);
    const B = [...dir2!.alineaciones].sort((a, b) => a.t - b.t);
    const [d1, n1] = [dir1!.d, dir1!.n];
    const esquina = (a: { pilares: string[] }, b: { pilares: string[] }) => {
      const comunes = a.pilares.filter((p) => b.pilares.includes(p));
      return comunes.length === 1 ? comunes[0]! : null;
    };
    const recuadros: GeometriaFlechas["recuadros"] = [];
    for (let i = 0; i + 1 < A.length; i++)
      for (let j = 0; j + 1 < B.length; j++) {
        const ps = [esquina(A[i]!, B[j]!), esquina(A[i]!, B[j + 1]!), esquina(A[i + 1]!, B[j]!), esquina(A[i + 1]!, B[j + 1]!)];
        if (ps.some((p) => p === null)) continue;
        const esquinas = ps.map((p) => this.mapeo.nudosPilar[`${p}@${l.losa.planta}`] ?? -1);
        const [s0, s1, t0, t1] = [B[j]!.t, B[j + 1]!.t, A[i]!.t, A[i + 1]!.t];
        const dentro: number[] = [];
        const xi: number[] = [];
        const eta: number[] = [];
        for (const n of nudos) {
          const nd = this.modelo.nudos[n]!;
          const s = nd.x * d1[0] + nd.y * d1[1];
          const t = nd.x * n1[0] + nd.y * n1[1];
          if (s < s0 - 1e-9 || s > s1 + 1e-9 || t < t0 - 1e-9 || t > t1 + 1e-9) continue;
          dentro.push(n);
          xi.push((s - s0) / (s1 - s0));
          eta.push((t - t0) / (t1 - t0));
        }
        recuadros.push({ pilares: ps as [string, string, string, string], esquinas, nudos: dentro, xi, eta });
      }
    const g = { nudos, recuadros };
    this.flechasGeo.set(id, g);
    return g;
  }

  // ─── Combinaciones ──────────────────────────────────────────────────────────────────────────

  /**
   * Combinaciones CTE/NCSE de los casos (C5-f), con el generador de `src/combinaciones/`, si todos
   * los casos llevan su `accion`. Sus factores van en el orden de los casos del modelo.
   */
  combinaciones(opciones: OpcionesCombinaciones = {}): Respuesta<Combinacion[]> {
    const g = this.combinacionesGeneradas(opciones);
    if (!g.valido) return g;
    // SO: las hipótesis horizontales, por su coeficiente de estabilidad global en cada combinación
    const so = this.segundoOrdenCalculado();
    if (!so.opciones.amplificar || !so.horizontales.length) return g;
    const valor: Combinacion[] = [];
    for (const c of g.valor) {
      const a = amplificar(so, c);
      if (!a) return { valido: false, diagnosticos: diagnosticosSegundoOrden(so, g.valor) };
      valor.push(a);
    }
    return { valido: true, valor, diagnosticos: [] };
  }

  /** Las combinaciones del generador, sin el segundo orden (los factores de primer orden). */
  combinacionesGeneradas(opciones: OpcionesCombinaciones = {}): Respuesta<Combinacion[]> {
    // Los casos lógicos: con el sismo del programa, también los suyos (VS3)
    const logicos = this.fisico.casos;
    const sin = logicos.filter((c) => !c.accion).map((c) => c.id);
    if (sin.length) return this.no("consulta/sin-accion", `Para generar las combinaciones, todos los casos tienen que llevar su acción (tipo, ψ…); no la llevan: ${sin.join(", ")}.`, sin);
    try {
      return { valido: true, valor: generarCombinaciones(casosCombinacion(logicos), opciones), diagnosticos: [] };
    } catch (e) {
      return this.no("consulta/combinaciones", `No se pueden generar las combinaciones: ${e instanceof Error ? e.message : String(e)}.`, logicos.map((c) => c.id));
    }
  }

  // ─── Imperfección global (IG) ───────────────────────────────────────────────────────────────

  /** IG: la imperfección geométrica global de este cálculo (su θ y sus casos); null si no la hay. */
  imperfeccion(): ImperfeccionCalculada | null {
    return calcularImperfeccion(this.fisico).imperfeccion;
  }

  // ─── Segundo orden (SO) ─────────────────────────────────────────────────────────────────────

  /** SO: el segundo orden global de este cálculo (`segundoOrden.ts`), calculado una vez. */
  segundoOrdenCalculado(): SegundoOrdenCalculado {
    return (this.soC ??= calcularSegundoOrden(this.fisico.casos, this.modelo, this.casos, this.sup, opcionesSegundoOrden(this.fisico.acciones?.segundoOrden)));
  }

  /** SO: Q y γz de cada hipótesis horizontal con factor en una combinación (con los factores de primer orden). */
  coeficientesSegundoOrden(factores: ArrayLike<number>): CoeficienteHipotesis[] {
    return coeficientes(this.segundoOrdenCalculado(), factores);
  }

  /**
   * SO: el segundo orden global sobre las combinaciones del generador (`fem consultar segundo-orden`):
   * el nivel z₀, cada hipótesis horizontal con su momento volcador y sus índices C_k, y en cada
   * combinación su Q y su γz; lo peor de cada hipótesis; y los diagnósticos (traslacional, fuera del
   * método, inestable, o el recordatorio de β > 1 si está desactivado).
   */
  segundoOrden(opciones: OpcionesCombinaciones = {}): Respuesta<SegundoOrdenConsulta> {
    const so = this.segundoOrdenCalculado();
    const ids = this.fisico.casos.map((c) => c.id);
    // Sin hipótesis horizontales no hay nada que calcular (ni hacen falta las combinaciones)
    if (!so.horizontales.length) return { valido: true, valor: { amplificar: so.opciones.amplificar, multiplicador: so.opciones.multiplicador, z0: so.z0, gravitatorios: so.gravitatorios.map((k) => ids[k]!), hipotesis: [], sinCarga: so.sinCarga, sinMomento: so.sinMomento, combinaciones: [], maximos: [] }, diagnosticos: diagnosticosSegundoOrden(so, []) };
    const g = this.combinacionesGeneradas(opciones);
    if (!g.valido) return g;
    const porCaso = (v: Float64Array) => Object.fromEntries(so.gravitatorios.map((k) => [ids[k]!, v[k]!]));
    const combinaciones = g.valor.flatMap((c) => coeficientes(so, c.factores).map((x) => ({ combinacion: c.id, situacion: c.situacion, caso: x.caso, Q: x.Q, coeficiente: x.coeficiente })));
    return {
      valido: true,
      valor: {
        amplificar: so.opciones.amplificar,
        multiplicador: so.opciones.multiplicador,
        z0: so.z0,
        gravitatorios: so.gravitatorios.map((k) => ids[k]!),
        hipotesis: so.horizontales.map((h) => ({ caso: h.caso, direccion: h.direccion, V: h.V, MH: h.MH, z0: h.z0, MPdelta: porCaso(h.MPdelta), C: porCaso(h.C), ...(h.referencia ? { referencia: h.referencia } : {}) })),
        sinCarga: so.sinCarga,
        sinMomento: so.sinMomento,
        combinaciones,
        maximos: maximos(so, g.valor),
      },
      diagnosticos: diagnosticosSegundoOrden(so, g.valor),
    };
  }
}

/** SO: lo que da `Consultas.segundoOrden()`. */
export interface SegundoOrdenConsulta {
  amplificar: boolean;
  multiplicador: number;
  /** La cota de los apoyos horizontales más bajos, m (el z0 de cada hipótesis no baja de ella). */
  z0: number;
  /** Los casos gravitatorios (los que no son hipótesis horizontales), en su orden. */
  gravitatorios: string[];
  /** Cada hipótesis horizontal: dirección unitaria, cortante en la base (kN), momento volcador (kN·m) respecto a su nivel sin desplazamientos z0 (m, A2-4) y, por caso gravitatorio, su M_Pδ (kN·m, ya por el multiplicador) y su C. */
  hipotesis: { caso: string; direccion: [number, number]; V: number; MH: number; z0: number; MPdelta: Record<string, number>; C: Record<string, number>; /** VC: los C son los de esta otra (la imperfección en su dirección): el viento lleva carga vertical y su momento volcador no mide la rigidez. */ referencia?: string }[];
  /** Hipótesis horizontales sin carga horizontal (no se amplifican). */
  sinCarga: string[];
  /** F11: hipótesis que mueven la estructura sin momento volcador (fuera del método; no se amplifican). */
  sinMomento: string[];
  /** Por combinación del generador e hipótesis con factor en ella: Q y γz (null si Q ≥ 1). */
  combinaciones: { combinacion: string; situacion: string; caso: string; Q: number; coeficiente: number | null }[];
  /** Lo peor de cada hipótesis. */
  maximos: MaximoHipotesis[];
}
