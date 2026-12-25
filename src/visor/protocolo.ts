/**
 * Protocolo del worker de sesión del visor (V1). El hilo principal manda pedidos con un id y recibe
 * la respuesta con ese id y la huella de la sesión que la contestó: la interfaz descarta toda
 * respuesta cuya huella no sea la del proyecto que tiene abierto (criterio 3 de V1, PLA-15).
 *
 * Abrir otro proyecto, o el mismo cambiado, es crear otro worker: así cancelar es `terminate`, una
 * respuesta tardía de la sesión anterior no puede llegar, y la memoria de la anterior se libera.
 */
import type { AlcanceHoja, PdfHojas } from "./hojas.ts";
import type { MotivosBorrador } from "../planos/estado.ts";
import type { DatosPlanos, FicheroPlanos, PedidoPlanos } from "./planos.ts";
import type { DatosProbar, PedidoProbar } from "./probarSeccion.ts";
import type { EscalaMapa } from "../agente/render/isovalores.ts";
import type { Campo, Envolvente } from "../agente/render/resultados.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import type { DatosEscaleras } from "./escaleras.ts";
import type { DatosBarras, DatosDeformada, DatosDesplomes, DatosEstacion, DatosLosas, DatosObjeto, DatosPilares, DatosVigas, ArmadoRevision, DatosRevision, DatosViga, Esfuerzo, FilaPilar, Combinaciones, Geometria3D, PiezaListada, ReaccionesCasos, ValorPunto } from "./datos.ts";
import type { Eleccion, EscenaPreparada, FiltroObjetos } from "./escena.ts";
import type { Alambrico } from "./alambrico.ts";
import type { Solido } from "./solido.ts";
import type { Armaduras3D, PiezasArmadas } from "./armaduras3d.ts";
import type { OpcionesLosas } from "./armaduras/losas.ts";
import type { Diagramas3D } from "./diagramas3d.ts";
import type { DatosNudos } from "./nudos.ts";
import type { Isovalores3D } from "./isovalores3d.ts";
import type { Armado3D, FueraArmado, ValorArmado } from "./armado.ts";
import type { Pilares3D } from "./pilares3d.ts";
import type { DatosFranjaMuro, DatosMuro, DatosMuros, MagnitudVistaMuro } from "./muros.ts";
import type { MurosFranjas3D } from "./murosFranjas.ts";
import type { MagnitudMuro } from "../agente/render/muro.ts";
import type { Reacciones3D } from "./reacciones3d.ts";
import type { Cargas3D } from "./cargas3d.ts";
import type { DatosArmado, DatosFranja } from "./franjas.ts";
import type { DatosArmado as DatosArmadoObra, VigaCimentacion, Zapata, ZapataCombinada } from "../comprobaciones/armado.ts";
import type { ZapataCorrida } from "../comprobaciones/armadoCorridas.ts";
import type { EncepadosDibujo } from "../editor/encepados.ts";
import type { Armadura, FiltroArmado } from "../agente/render/armado.ts";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import type { DatosArmar, DatosComprobaciones, DatosEsfuerzosArmado, DatosJustificacion, DatosPortico, FichaComprobacion, FilaPedida, ObraZapatas, PedidoArmar, ProgresoTarea, TipoComprobacion } from "./comprobaciones.ts";
import type { DatosModal, DatosSegundoOrden, DatosSismo, DatosViento } from "./programa.ts";
import type { ClasesSolido } from "./comprobacionVistas.ts";
import type { CargasAlzado, ComprobacionAlzado, ExtrasAlzado, Objetivo2D, DeformadaPedido, DiagramasAlzado, EleccionCombinaciones, EstadoSesion, FuenteEscena, PedidoDiagramas3D, PedidoArmado3D, PedidoIsovalores3D, PedidoPilares3D, PedidoValorArmado, PedidoValorLamina, PlanoPedido, ReaccionesAlzado, ValorLamina, VistaPlanta } from "./sesion.ts";

/**
 * Lo único que se puede elegir en una planta (Comprobación: sólo lo de la pestaña; antes se cogía sin
 * querer la viga o la losa al pinchar un pilar). «losa» admite también sus refuerzos y sus zonas de
 * cercos («L1/R3», «L1/C2»).
 */
/** `vigaCimentacion` (CO5-j): las vigas de cimentación, por su id de selección (`<id>/VC`). */
export type TipoElegible = "punta" | "pilar" | "viga" | "losa" | "muro" | "escalera" | "vigaCimentacion" | "pano" | "barra";

export type Pedido =
  /** Con `diferir`, no compila: contesta con el estado `compilando` y compila con `compilar` o con lo primero que lo necesite. */
  | { tipo: "abrir"; texto: string; diferir?: boolean }
  /** Compila la sesión abierta con `diferir` (si no lo ha hecho ya) y da su estado. */
  | { tipo: "compilar" }
  | { tipo: "guardados"; cabecera: string; bytes: Uint8Array }
  | { tipo: "calcular" }
  /** AL: los resultados del último cálculo empaquetados como `.fem/<huella>/` (una vez; null si no hay), para la caché del navegador. */
  | { tipo: "paquete" }
  | { tipo: "estado" }
  | { tipo: "escena"; planta: string; vista: VistaPlanta }
  /** Un alzado; con `diagramas`, los de las barras del plano, y con `reacciones`, las de sus objetos (I4); con `cargas`, las de un caso. */
  | { tipo: "alzado"; plano: PlanoPedido; diagramas?: DiagramasAlzado; reacciones?: ReaccionesAlzado; cargas?: CargasAlzado; deformada?: DeformadaPedido; comprobacion?: ComprobacionAlzado } & ExtrasAlzado
  /** El objeto bajo un punto de una escena, o (con `objetos`) esos objetos, resaltados. */
  /** VC5: lo que hay bajo el cursor de una planta o un alzado con resultados. */
  | { tipo: "objetivo"; fuente: FuenteEscena; punto: readonly [number, number]; radio: number; filtro?: FiltroObjetos }
  | { tipo: "elegir"; fuente: FuenteEscena; punto: readonly [number, number] | null; radio: number; objetos?: string[]; elegibles?: TipoElegible[]; /** VC6: lo aislado y lo oculto de la vista no se elige. */ filtro?: FiltroObjetos; /** Lo elegido ahora: de varias cargas en el mismo sitio, da la siguiente. */ tras?: string }
  /** Los objetos de una ventana (m) de una escena: «dentro», de izquierda a derecha; «toca», de derecha a izquierda. */
  | { tipo: "ventana"; fuente: FuenteEscena; caja: [number, number, number, number]; modo: "dentro" | "toca"; elegibles?: TipoElegible[]; filtro?: FiltroObjetos }
  /** El 3D alámbrico del modelo físico (I2). */
  | { tipo: "alambrico" }
  /** El 3D sólido: las secciones extruidas, con sus aristas (I3). */
  /** `casetones: false`: los reticulares, sin sus casetones (como una maciza de su canto). */
  /** CO5: `zapatas`, las del proyecto (`armado.zapatas`, en el pedido como el armado). */
  | { tipo: "solido"; casetones?: false; zapatas?: Record<string, Zapata>; /** CO5-j: y sus vigas de cimentación. */ vigasCimentacion?: Record<string, VigaCimentacion>; /** ZC: y sus zapatas combinadas. */ zapatasCombinadas?: Record<string, ZapataCombinada>; /** MU5: y las zapatas corridas de los muros. */ zapatasCorridas?: Record<string, ZapataCorrida>; /** EP3: y los encepados de micropilotes. */ encepados?: EncepadosDibujo }
  | { tipo: "objeto"; id: string }
  | { tipo: "losas"; planta: string; campo: Campo; combinaciones: EleccionCombinaciones; escala?: EscalaMapa; malla?: boolean; envolvente?: Envolvente }
  | { tipo: "valor-punto"; planta: string; campo: Campo; combinaciones: EleccionCombinaciones; x: number; y: number; escala?: EscalaMapa; envolvente?: Envolvente }
  | { tipo: "piezas"; planta: string }
  | { tipo: "viga"; id: string; esfuerzo: Esfuerzo; combinaciones: EleccionCombinaciones }
  | { tipo: "estacion"; id: string; esfuerzo: Esfuerzo; combinaciones: EleccionCombinaciones; s: number }
  | { tipo: "pilares"; planta: string; combinaciones: EleccionCombinaciones; malla?: boolean }
  | { tipo: "vigas"; planta: string; combinaciones: EleccionCombinaciones }
  /** `planta: null`, las de toda la obra. */
  | { tipo: "barras"; planta: string | null; combinaciones: EleccionCombinaciones }
  | { tipo: "pilar"; id: string; combinaciones: EleccionCombinaciones }
  /** ES: los esfuerzos, la flecha y las reacciones de todas las escaleras. */
  | { tipo: "escaleras"; combinaciones: EleccionCombinaciones }
  /** Fase F: el mapa de una armadura de las franjas de una planta, con su tabla, y el detalle de una franja. */
  | { tipo: "armado"; planta: string; combinaciones: EleccionCombinaciones; armadura: Armadura; escala?: EscalaMapa; armado?: ArmadoProyecto; soloExceso?: boolean; filtro?: FiltroArmado }
  | { tipo: "franja"; id: string; combinaciones: EleccionCombinaciones }
  /** MU2: los muros de una planta por una magnitud de sus franjas o un campo (§9.3), un muro desarrollado y una franja de un muro. */
  | { tipo: "muros"; planta: string; magnitud: MagnitudVistaMuro; combinaciones: EleccionCombinaciones; envolvente?: Envolvente }
  | { tipo: "muro"; id: string; magnitud: MagnitudVistaMuro; combinaciones: EleccionCombinaciones; envolvente?: Envolvente }
  /** §9.3: las franjas de los muros en el 3D (los que llegan a `planta`, o todos). */
  | { tipo: "muros3d"; magnitud: MagnitudMuro; combinaciones: EleccionCombinaciones; planta: string | null }
  | { tipo: "franja-muro"; id: string; combinaciones: EleccionCombinaciones }
  | { tipo: "desplomes"; combinaciones: EleccionCombinaciones }
  | { tipo: "geometria" }
  | { tipo: "deformada"; combinaciones: EleccionCombinaciones }
  /** I4: los diagramas de las barras y los isovalores de las losas en el 3D. */
  | ({ tipo: "diagramas3d" } & PedidoDiagramas3D)
  | ({ tipo: "isovalores3d" } & PedidoIsovalores3D)
  /** I4: los pilares por colores, las reacciones y el valor de un mapa bajo el cursor. */
  | ({ tipo: "pilares3d" } & PedidoPilares3D)
  | { tipo: "reacciones3d"; combinaciones: EleccionCombinaciones; escala?: number }
  /** Las cargas de un caso en el 3D. */
  | { tipo: "cargas3d"; caso: string; escala?: number }
  /** UI-11: las reacciones de cada objeto por caso. */
  | { tipo: "reacciones-casos" }
  | ({ tipo: "valor-lamina" } & PedidoValorLamina)
  /** AB: el armado en el 3D y el valor de un punto de su mapa. */
  | ({ tipo: "armado3d" } & PedidoArmado3D)
  | ({ tipo: "valor-armado" } & PedidoValorArmado)
  /** El armado en 3D: las barras de las clases de pieza de `de` (sin él, de toda la obra), de los mismos despieces que los planos. */
  | { tipo: "armaduras-3d"; de?: PiezasArmadas[]; armado?: ArmadoProyecto; obra?: ObraProyecto; /** Con las barras colocadas en cada nudo (una tarea: comprueba antes las vigas). */ nudos?: { obraZapatas?: ObraZapatas }; /** Qué se ve de las losas (por defecto, todo). */ losas?: OpcionesLosas }
  /** Si las barras caben en cada nudo de pilar y vigas. */
  | { tipo: "nudos"; armado?: ArmadoProyecto; obra?: ObraProyecto; obraZapatas?: ObraZapatas }
  /** CO6 (§8.21): el punzonamiento en el 3D: el perímetro crítico y los de cercos de cada unión, en todas las plantas. */
  | { tipo: "punzonamiento-3d"; armado?: ArmadoProyecto; datos?: DatosArmadoObra }
  /** VC3: la clase de aprovechamiento de cada triángulo del sólido (el del pedido `solido` con los mismos `casetones`). */
  /** El sólido lleva las zapatas de `armado.zapatas` (las del pedido `solido` con las mismas, triángulo a triángulo). */
  | { tipo: "comprobacion-solido"; de: Exclude<TipoComprobacion, "punzonamiento">; armado?: ArmadoProyecto; datos?: DatosArmadoObra; obraZapatas?: ObraZapatas; casetones?: false; /** D1: también los cercos de borde y las horquillas de los muros. */ dibujo?: "armado" }
  /** `provisional`: sin el peso propio calculado, para enseñarla antes (luego se pide sin él). */
  | ({ tipo: "revision"; provisional?: boolean } & ArmadoRevision)
  /**
   * CO6: pone al día, por turnos (es una tarea), las comprobaciones del armado que lleva el informe:
   * la Revisión la pide entre la provisional y la final, que después sale al momento.
   */
  | ({ tipo: "revision-armado" } & ArmadoRevision)
  /** Adelanta la recuperación SPR de una planta (la primera vez cuesta ~0,3 s en el edificio objetivo). */
  | { tipo: "precalentar"; planta: string }
  /** VS4: las acciones del programa. El viento y el espectro no necesitan el cálculo; los modos y la forma de uno (1, el de mayor periodo), sí. */
  | { tipo: "viento" }
  | { tipo: "sismo" }
  | { tipo: "modal" }
  | { tipo: "modo"; modo: number }
  /** SO: el segundo orden global (con resultados). */
  | { tipo: "segundo-orden" }
  /** CO6: la tabla de comprobaciones de un tipo de pieza con el armado dado, la ficha de una parte y el armado que proponen las tablas. */
  /** `datos`: los de armado de la obra (`obra.armado`) con los que se comprueba desde ese pedido (`Sesion.datosArmado`); sin ellos, los de la sesión. */
  /** `obraZapatas` (CO5): el terreno y el hormigón de las zapatas de la obra, igual que `datos`. */
  | { tipo: "comprobaciones"; de: TipoComprobacion; armado?: ArmadoProyecto; datos?: DatosArmadoObra; obraZapatas?: ObraZapatas }
  | { tipo: "comprobacion"; de: TipoComprobacion; clave: string; armado?: ArmadoProyecto; datos?: DatosArmadoObra; obraZapatas?: ObraZapatas }
  /** JU: la justificación de una fila de una ficha: lo solicitado por hipótesis y su desarrollo. */
  | { tipo: "justificacion"; de: TipoComprobacion; clave: string; fila: FilaPedida; armado?: ArmadoProyecto; datos?: DatosArmadoObra; obraZapatas?: ObraZapatas }
  /** JU6: las hojas en PDF de unas piezas de un tipo, con su desarrollo (una tarea). `obra`, el nombre que llevan arriba. */
  | { tipo: "hojas"; de: TipoComprobacion; claves: string[]; alcance: AlcanceHoja; obra?: string; armado?: ArmadoProyecto; datos?: DatosArmadoObra; obraZapatas?: ObraZapatas }
  /** CO6 (§8.13): el pórtico de una viga (las vigas alineadas con ella), para su despiece. No depende del armado. */
  | { tipo: "portico"; viga: string; datos?: DatosArmadoObra }
  /** §8.14: las envolventes de ELU para dibujarlas con el armado: las de un pórtico (My, Vz) o las de un tramo de pilar. */
  | { tipo: "esfuerzos-portico"; viga: string; combinaciones?: EleccionCombinaciones }
  | { tipo: "esfuerzos-pilar"; pilar: string; planta: string }
  /** §8.59: otras secciones en una pieza de acero o de madera, con los esfuerzos del cálculo. */
  | ({ tipo: "probar-secciones"; obraZapatas?: ObraZapatas } & PedidoProbar)
  | ({ tipo: "armar" } & PedidoArmar)
  /**
   * PL: los planos. `planos`, la lista de láminas y el dibujo de la que se mira (`ver`); `planos-fichero`, el DXF o el
   * PDF; y `planos-estado` (una tarea), por qué no es definitiva la de cada planta, con lo que se comprueba.
   */
  | ({ tipo: "planos"; ver?: string; /** Si hay resultados: al acabar el cálculo es otro pedido. */ calculado?: boolean } & PedidoPlanos)
  | ({ tipo: "planos-fichero"; formato: "dxf" | "pdf"; ids?: string[] } & PedidoPlanos)
  | ({ tipo: "planos-estado"; /** Si hay resultados: al acabar el cálculo es otro pedido. */ calculado?: boolean } & ArmadoRevision);

/** Lo que devuelve cada pedido cuando sale bien. */
export interface Respuestas {
  abrir: EstadoSesion;
  compilar: EstadoSesion;
  guardados: { usados: true; estado: EstadoSesion } | { usados: false; motivo: string };
  calcular: EstadoSesion;
  paquete: { cabecera: string; bytes: Uint8Array } | null;
  estado: EstadoSesion;
  escena: EscenaPreparada;
  alzado: EscenaPreparada;
  elegir: Eleccion | null;
  ventana: string[];
  alambrico: Alambrico;
  solido: Solido;
  objeto: DatosObjeto;
  losas: DatosLosas;
  "valor-punto": ValorPunto | null;
  piezas: PiezaListada[];
  viga: DatosViga;
  estacion: DatosEstacion;
  objetivo: Objetivo2D | null;
  pilares: DatosPilares;
  vigas: DatosVigas;
  barras: DatosBarras;
  escaleras: DatosEscaleras;
  pilar: { combinaciones: Combinaciones; filas: FilaPilar[] };
  armado: DatosArmado;
  franja: DatosFranja;
  muros: DatosMuros;
  muro: DatosMuro;
  muros3d: MurosFranjas3D;
  "franja-muro": DatosFranjaMuro;
  desplomes: DatosDesplomes;
  geometria: Geometria3D;
  deformada: DatosDeformada;
  diagramas3d: Diagramas3D;
  isovalores3d: Isovalores3D;
  pilares3d: Pilares3D;
  reacciones3d: Reacciones3D;
  cargas3d: Cargas3D;
  "reacciones-casos": ReaccionesCasos;
  "valor-lamina": ValorLamina | null;
  armado3d: Armado3D;
  "armaduras-3d": Armaduras3D;
  nudos: DatosNudos;
  "punzonamiento-3d": Diagramas3D;
  "comprobacion-solido": ClasesSolido;
  "valor-armado": ValorArmado | FueraArmado;
  revision: DatosRevision;
  "revision-armado": null;
  precalentar: null;
  viento: DatosViento;
  sismo: DatosSismo;
  modal: DatosModal;
  modo: DatosDeformada;
  "segundo-orden": DatosSegundoOrden;
  comprobaciones: DatosComprobaciones;
  comprobacion: FichaComprobacion;
  justificacion: DatosJustificacion;
  portico: DatosPortico;
  "esfuerzos-portico": DatosEsfuerzosArmado;
  "esfuerzos-pilar": DatosEsfuerzosArmado;
  "probar-secciones": DatosProbar;
  planos: DatosPlanos;
  "planos-fichero": FicheroPlanos;
  hojas: PdfHojas;
  "planos-estado": MotivosBorrador;
  armar: DatosArmar;
}

export type TipoPedido = Pedido["tipo"];

export type MensajeAlWorker =
  | { tipo: "iniciar"; wasm: ArrayBuffer }
  | { id: number; pedido: Pedido }
  /** Cancela una tarea en marcha (`cola.ts`): el pedido `id` contesta con `visor/cancelado`. */
  | { tipo: "cancelar"; id: number };

export type MensajeDelWorker =
  /** El núcleo está cargado; `motor`, su sha256. */
  | { tipo: "listo"; motor: string; ms: number }
  | { id: number; huella: string | null; ok: true; valor: unknown; ms: number }
  /** Un pedido que no se puede contestar: el modelo, la elección o el estado no lo permiten. */
  | { id: number; huella: string | null; ok: false; diagnosticos: Diagnostico[]; ms: number }
  | { tipo: "fallo"; mensaje: string }
  /**
   * R-25: una fase del cálculo del pedido `id` que acaba de terminar (las de `alProgreso` del motor:
   * numeracion, cargas, patron, ensamblado, solucion.analisis, solucion.factorizacion…), con su
   * duración. Llega mientras el worker calcula; cancelar sigue siendo cerrar el worker.
   */
  | {
      tipo: "progreso";
      id: number;
      fase: string;
      ms: number;
      /** De una tarea (`cola.ts`: una propuesta de armado, una tabla de comprobaciones): por dónde va, pieza a pieza. */
      avance?: ProgresoTarea;
    };
