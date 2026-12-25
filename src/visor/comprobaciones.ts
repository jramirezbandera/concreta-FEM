/**
 * Fase CO6 (`docs/fem3d/comprobaciones.md` §8.10): las comprobaciones de CO1–CO4 para la app. Los
 * pilares, las vigas, las losas y su punzonamiento, con el armado en barras del proyecto, en la
 * forma de una tabla (una fila por tramo, vano, losa o unión de pilar y losa) y de la ficha de una
 * de ellas (todas las filas del módulo), y la propuesta de armado de las tablas.
 *
 * - **Los números son los de `fem comprobar` y `fem armar`:** aquí sólo se llama a `comprobarPilares`,
 *   `comprobarVigas`, `comprobarLosas` y `comprobarPunzonamientos` y se cambia la forma.
 * - **El armado llega en cada pedido,** como la armadura base de AB: no entra en la huella y el worker
 *   no se reabre al cambiarlo. Los datos comunes (`obra.armado`) sí son de la sesión.
 * - **Cambiar el armado de una pieza sólo vuelve a comprobar esa pieza:** lo comprobado se guarda por
 *   pieza con el armado con el que se comprobó (por `Consultas`: otros resultados, otra caché). Con
 *   el armado del proyecto cada pieza es independiente de las demás (las reglas de obra de CO1-e sólo
 *   actúan al proponer); el punzonamiento depende además del armado de las losas.
 * - **Las zapatas (CO5),** una por pilar con base (la del proyecto, `armado.zapatas`): su terreno y su
 *   hormigón (`obra.terreno`, `obra.materiales.zapatas`) llegan también en cada pedido
 *   (`obraZapatas`), como los datos de armado: cambian sin reabrir el proyecto.
 */
import { cimentacionDe, esGenerado } from "../comprobaciones/enCalculo.ts";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ComprobacionesInforme } from "../agente/informe.ts";
import { type ArmadoEscalera, DATOS_ARMADO, type ArmadoForjado, type ArmadoTramoPilar, type ArmadoChapa, type ArmadoVanoViga, type ArmadoViguetas, type ArmaduraPunzonamiento, type DatosArmado, type PlacaPunzonamiento } from "../comprobaciones/armado.ts";
import { AGOTAMIENTO as AG_LOSAS, armadoPropuestoLosas, pasosLosas } from "../comprobaciones/losas.ts";
import { agotar, type Paso } from "../comprobaciones/pasos.ts";
import { pasosBarras } from "../comprobaciones/barras.ts";
import { armadoPropuestoChapas, armadoPropuestoViguetas, ejeVigueta, panosDeViguetas, pasosViguetas, viguetasDe } from "../comprobaciones/viguetas.ts";
import { hayIncendio } from "../comprobaciones/incendio/exigencia.ts";
import type { ResultadoIncendio } from "../comprobaciones/incendio/resultado.ts";
import { filasDeIncendio, type FilaFuego } from "../comprobaciones/incendio/filas.ts";
import { justificarIncendio } from "../comprobaciones/justificar/incendio.ts";
import { apuntar, origenDe } from "../comprobaciones/origenFila.ts";
import { extremoDe, mandaDe, necesitaProteccion } from "./incendioParte.ts";
import { contextosDe } from "../comprobaciones/madera/comprobar.ts";
import type { SeccionFabrica } from "../comprobaciones/fabrica/comprobar.ts";
import { contextoFabrica } from "../comprobaciones/fabrica/datos.ts";
import { murosDeFabrica } from "../compilador/fabrica.ts";
import { AGOTAMIENTO as AG_PILARES, armadoPropuesto, pasosPilares } from "../comprobaciones/pilares.ts";
import { solapesPilar } from "../comprobaciones/armar/pilares.ts";
import { reglasSismo, zonaSismoPilar } from "../comprobaciones/sismoArmado.ts";
import { SITUACIONES_ELU } from "../comprobaciones/demandas/pilares.ts";
import { datosViga, filasPilarQ, type Esfuerzo } from "./datos.ts";
import type { Extremo, TramoEnvolvente } from "../agente/consultas.ts";
import { idsPuntas } from "../comprobaciones/demandas/puntasMuro.ts";
import { centroPunta, huellaPunta } from "../comprobaciones/dibujoPunta.ts";
import { AGOTAMIENTO as AG_PUNZONAMIENTO, armadoPropuestoPunzonamiento, pasosPunzonamientos, placasPropuestas, type PuntaDibujada } from "../comprobaciones/punzonamiento.ts";
import { AGOTAMIENTO as AG_VIGAS, armadoPropuestoVigas, pasosVigas } from "../comprobaciones/vigas.ts";
import { AGOTAMIENTO as AG_ZAPATAS, armadoPropuestoCombinadas, armadoPropuestoVigasCimentacion, armadoPropuestoZapatas, armadoPropuestoZapatasCorridas, contornoZapata, diagnosticoAtado, pasosZapatas, type OpcionesZapatas } from "../comprobaciones/zapatas.ts";
import { AGOTAMIENTO as AG_MUROS, armadoPropuestoMuros, pasosMuros } from "../comprobaciones/muros.ts";
import { AGOTAMIENTO as AG_CORRIDAS, murosConCorrida, type CorridaComprobada } from "../comprobaciones/corridas.ts";
import type { ArmadoMuro } from "../comprobaciones/armadoMuros.ts";
import type { ZapataCorrida } from "../comprobaciones/armadoCorridas.ts";
import { alzadoMuro } from "../editor/muros.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import { completa } from "../comprobaciones/comprobar/zapatas.ts";
import { demandasZapata, pilaresConZapata } from "../comprobaciones/demandas/zapatas.ts";
import type { Lindero, VigaCimentacion, Zapata, ZapataCombinada } from "../comprobaciones/armado.ts";
import { idCombinada } from "../editor/combinadas.ts";
import { ejeCombinada } from "../comprobaciones/combinadas.ts";
import { ANCHO_PROVISIONAL, CANTO_PROVISIONAL, idVigaCimentacion } from "../editor/vigasCimentacion.ts";
import { idZapataCorrida, plantaCorrida, type PlantaCorrida } from "../editor/zapatasCorridas.ts";
import { cortesMuros, type MuroCorrida } from "../comprobaciones/juntasMuros.ts";
import type { CortesCorrida } from "../comprobaciones/plantaCorrida.ts";
import { datosAtado, porticoVigaCimentacion } from "../comprobaciones/vigasAtado.ts";
import type { DatosTerreno, ObraProyecto } from "../agente/obra.ts";
import type { DatosDespiece } from "../comprobaciones/despieceVigas.ts";
import type { BaseDespieceCorrida, DatosDespieceCorrida, DatosDespieceMuro, GeometriaDespieceMuro } from "../comprobaciones/despieceMuros.ts";
import { armadoMuroDibujado, leyendaArmadoMuros, notasArmadoMuros, plantaArmadoMuro, sinUsarMuros } from "./armadoMuros.ts";
import { datosDespieceCorrida, datosDespieceMuro } from "./datosDespiece.ts";
import { armadoPropuestoEncepados, avisosConjunto, pasosEncepados, type EncepadoComprobado } from "../comprobaciones/encepados.ts";
import { tirantesEncepado } from "../comprobaciones/dibujoEncepado.ts";
import { textoMicropilote, type CapaTerreno, type Encepado, type MicropiloteProyecto } from "../comprobaciones/armadoEncepados.ts";
import { capacidadMicropilote, faltaTerreno, obraMicropilotes } from "../comprobaciones/micropilotes.ts";
import { apoyoArranque, type PisoADespiezar } from "../comprobaciones/despieceEscaleras.ts";
import { armadoPropuestoEscaleras, comprobarEscaleras, type FilaEscalera } from "../comprobaciones/escaleras.ts";
import { primitivasEscalera, centroEscalera, escalerasEnPlanta } from "../agente/render/escalera.ts";
import { escaleraEnPlanta, esLigera, plantaEscalera } from "../compilador/plantaEscalera.ts";
import { idEncepado } from "../editor/encepados.ts";
import { idEncepadoCorrido } from "../editor/encepadosCorridos.ts";
import { idsEnEncepado, puertasDe, type EncepadoCorrido } from "../comprobaciones/armadoEncepadoCorrido.ts";
import { avisoEmpujeCorridos, type CorridoComprobado } from "../comprobaciones/encepadosCorridos.ts";
import type { PorticoObra } from "./recorrido.ts";
import { datosDespiece, porticoDe, porticosNumerados, type Portico } from "../comprobaciones/porticos.ts";
import { justificarEscalera, justificarEncepado, justificarCombinada, justificarCorrida, justificarVigaCimentacion, justificarPilar, justificarLosa, justificarMuro, justificarPunzonamiento, justificarBarra, justificarPano, justificarViga, justificarVigaPerfil, justificarZapata, type Justificacion } from "../comprobaciones/justificar/index.ts";
import type { Consultas } from "../compilador/consultas.ts";
import type { Escalera, FichaChapa, ModeloFisico, Muro, Vec2 } from "../compilador/fisico.ts";
import { fichaDeChapa } from "../secciones/chapas.ts";
import { bandaPolilinea, centroTramo, numeroFijo, type EntradaLeyenda, type Escena, type ExtremoRotulado, type Primitiva } from "../agente/render/escena.ts";
import { anchoViga, anillosPilar, esPerfil, fondoModelo, giroTexto, huellaMuro, huellaSeccion, PlantaFisica, rotuloForjado, type DatosVista } from "../agente/render/modelo.ts";
import { cabecera, caja, circuloPilar } from "../agente/render/resultados.ts";
import { momentosInterseccion, puntoEnPoligono } from "../compilador/poligonos.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import type { EleccionCombinaciones, Sesion } from "./sesion.ts";

/** MU5: los muros, antes que las zapatas (el arranque de un muro con zapata corrida excéntrica lleva su armado). */
export const TIPOS_COMPROBACION = ["pilares", "vigas", "losas", "punzonamiento", "muros", "escaleras", "zapatas", "encepados"] as const;
export type TipoComprobacion = (typeof TIPOS_COMPROBACION)[number];

/**
 * CO5: lo de la obra que usan las zapatas además de los datos de armado: el terreno (`obra.terreno`) y
 * su hormigón por defecto (`obra.materiales.zapatas`). Como `Sesion.datosArmado`, llega con cada
 * pedido de comprobación y no entra en la huella.
 */
export interface ObraZapatas {
  terreno?: DatosTerreno;
  hormigon?: string;
  /** Fase EP: los micropilotes de la obra (`obra.micropilotes`). */
  micropilotes?: ObraProyecto["micropilotes"];
  /** Fase MD: la clase de servicio de la madera y su flecha (`obra.madera`), para pilares, vigas y barras. */
  madera?: ObraProyecto["madera"];
  /** Fase FA: el control y la ejecución de los muros de fábrica (`obra.fabrica`). */
  fabrica?: ObraProyecto["fabrica"];
  /** Fase IN: las resistencias al fuego y las protecciones de la obra (`obra.incendio`). */
  incendio?: ObraProyecto["incendio"];
}
const OBRA_ZAPATAS = new WeakMap<Sesion, ObraZapatas>();

/** Lo que hace falta para comprobar sin sesión (la CLI): las consultas y lo de la obra. */
export interface ComprobacionSuelta {
  q: Consultas;
  datosArmado: DatosArmado | undefined;
  obraZapatas: ObraZapatas;
}

/** Lo de la obra con lo que se comprueban las zapatas: lo último que llegó en un pedido o, si no, lo del proyecto abierto. */
export function obraZapatasDe(s: Sesion | ComprobacionSuelta): ObraZapatas {
  if ("obraZapatas" in s) return s.obraZapatas;
  const o = OBRA_ZAPATAS.get(s);
  if (o) return o;
  return obraZapatasDeObra(s.proyecto.obra);
}

/** Lo que llega en un pedido (sin él, se queda lo de antes). */
export function ponerObraZapatas(s: Sesion, o: ObraZapatas | undefined): void {
  if (o !== undefined) OBRA_ZAPATAS.set(s, o);
}

/** La obra que se da a `comprobarZapatas`: los datos de armado, el terreno y el hormigón. */
function obraDeDatos(datos: DatosArmado | undefined, o: ObraZapatas): ObraProyecto {
  return { ...(datos ? { armado: datos } : {}), ...(o.terreno ? { terreno: o.terreno } : {}), ...(o.hormigon ? { materiales: { zapatas: o.hormigon } } : {}), ...(o.micropilotes ? { micropilotes: o.micropilotes } : {}) };
}

/** FA2: lo que se supone al comprobar un muro de fábrica (`comprobaciones/fabrica/comprobar.ts`). */
const HIPOTESIS_FABRICA = [
  "Cada forjado carga el muro a un cuarto de su espesor del eje, por su lado; la excentricidad sale de la diferencia entre los dos lados, con uno cargado del todo y el otro sólo con la carga permanente si es peor.",
  "El muro va articulado en su pie: a media altura queda la mitad del momento de la cabeza.",
  "La excentricidad en la cabeza no pasa de 0,4 veces el espesor: más allá el muro reacciona por capacidad y puede abrirse una fisura en la cara contraria.",
  "La altura de pandeo es la libre entre forjados. Los muros transversales no se cuentan.",
  "La carga se mide en ventanas de 1 m, con el peso del muro.",
];

/** Lo de la obra que se da a las comprobaciones de los pilares, las vigas, las losas y los muros. */
const obraDePiezas = (o: ObraZapatas): ObraProyecto => ({ ...(o.madera ? { madera: o.madera } : {}), ...(o.fabrica ? { fabrica: o.fabrica } : {}), ...(o.incendio ? { incendio: o.incendio } : {}) });

/** Los datos de la obra de los que depende lo comprobado de un tipo, en texto (la clave de la caché). */
const obraClaveDe = (todos: DatosArmado | undefined, o: ObraZapatas, tipo: TipoComprobacion) => {
  // Los cantos de las zapatas sólo cuentan al proponer
  const { cantosZapatas: _c, ...resto } = todos ?? {};
  const datos = todos ? resto : undefined;
  return tipo === "escaleras" ? JSON.stringify([datos ?? null, o.fabrica ?? null, !!o.incendio]) : tipo === "zapatas" ? JSON.stringify([datos ?? null, o.terreno ?? null, o.hormigon ?? null]) : tipo === "encepados" ? JSON.stringify([datos ?? null, o.terreno ?? null, o.hormigon ?? null, o.micropilotes ?? null]) : tipo === "pilares" || tipo === "vigas" ? JSON.stringify([datos ?? null, o.madera ?? null, o.incendio ?? null]) : tipo === "losas" ? JSON.stringify([datos ?? null, o.incendio ?? null]) : tipo === "muros" ? JSON.stringify([datos ?? null, o.incendio ?? null, o.fabrica ?? null]) : JSON.stringify(datos ?? null);
};
/** ZT y ZT2: la zapata va en el cálculo, sobre el terreno: la presión de sus muelles. */
function datosTerreno(t: { balasto: number; maxima: number; media: number; minima: number; comb: string } | undefined, donde: string): DatoFicha[] {
  if (!t) return [];
  return [
    { nombre: "En el cálculo", valor: `sobre el terreno, balasto ${numeroFijo(t.balasto, 0)} kN/m³ (${donde})` },
    { nombre: "Presión del cálculo, máxima", valor: t.maxima, unidad: "kPa" },
    { nombre: "Presión del cálculo, media", valor: t.media, unidad: "kPa" },
    { nombre: "Presión del cálculo, mínima", valor: t.minima, unidad: "kPa" },
    { nombre: "Combinación del cálculo", valor: t.comb },
  ];
}

const obraClave = (s: Sesion, tipo: TipoComprobacion) => obraClaveDe(s.datosArmado, obraZapatasDe(s), tipo);

/** Lo de la obra con lo que se comprueban las zapatas, de un proyecto (`obra.terreno` y `obra.materiales.zapatas`). */
export function obraZapatasDeObra(ob: ObraProyecto | undefined): ObraZapatas {
  return { ...(ob?.terreno ? { terreno: ob.terreno } : {}), ...(ob?.materiales?.zapatas ? { hormigon: ob.materiales.zapatas } : {}), ...(ob?.micropilotes ? { micropilotes: ob.micropilotes } : {}), ...(ob?.madera ? { madera: ob.madera } : {}), ...(ob?.fabrica ? { fabrica: ob.fabrica } : {}), ...(ob?.incendio ? { incendio: ob.incendio } : {}) };
}

/** De los contextos de MD e IN, el del incendio: lo que usan las losas y los muros. */
const soloIncendio = (c: ReturnType<typeof contextosDe>) => (c.incendio ? { incendio: c.incendio } : {});

type Resultado<T> = { valido: true; valor: T } | { valido: false; diagnosticos: Diagnostico[] };
const no = <T>(codigo: string, mensaje: string): Resultado<T> => ({ valido: false, diagnosticos: [{ codigo, severidad: "error", mensaje }] });

/** Una fila del módulo: una comprobación de la norma con su aprovechamiento. */
export interface FilaModulo {
  id: string;
  descripcion: string;
  articulo: string;
  /** null si la fila falla sin cociente. */
  aprovechamiento: number | null;
  estado: "ok" | "warn" | "fail";
  /** JU1: lo solicitado y su límite, escritos (`cifras.ts`). */
  valor?: string;
  limite?: string;
  /** La combinación de la demanda (las reglas de armado no tienen). */
  comb?: string;
  /** Dónde: el extremo del tramo, la zona del vano, la franja y su armadura, la cara de la losa. */
  lugar?: string;
  /** La estación de la demanda a lo largo de la viga o de la franja, m. */
  s?: number;
  /** Con los signos pésimos del sismo (VS-o). */
  pesimos?: true;
  /** No comprueba nada: da un dato. */
  informativa?: true;
  /** LI8: en un pilar sujeto a media altura, el trozo que da la fila (desde 1, de abajo arriba). */
  trozo?: number;
  /** Una regla de armado (cuantías, separaciones, diámetros): cumple o no; no compite con las de esfuerzos. Sólo en la ficha pedida. */
  regla?: true;
  /** Es una comprobación de incendio, con la R que se le pide a la pieza: no cuenta en el «cumple» de la estructura. */
  incendio?: true;
}

/** Una fila de la tabla: un tramo de pilar, un vano de viga, una losa o una unión de pilar y losa. */
export interface ParteComprobada {
  /** «P1/N2», «V3/0», «L1»: lo que se pide para su ficha. */
  clave: string;
  /** El objeto del modelo (para elegirlo en las vistas). */
  pieza: string;
  /** «N1 → N2», «vano 1 · P1 – P2», «maciza», «N2 · L1». */
  parte: string;
  planta?: string;
  seccion?: string;
  /**
   * De dónde sale el armado: del proyecto, o no hay (`sin-armadura`: el punzonamiento, que puede no
   * llevar). `no-aplica`: un pilar que atraviesa la losa sin unión por su huella (dentro del ancho de
   * sus vigas): no tiene punzonamiento que comprobar, y `pendientes` dice por qué.
   */
  origen: "proyecto" | "propuesto" | "sin-armado" | "sin-armadura" | "no-aplica" | "acero" | "madera" | "fabrica";
  /** «4Ø16 + 4Ø12 (caras b) · cØ6/140». */
  texto?: string;
  cumple: boolean;
  aprovechamiento: number | null;
  manda?: FilaModulo;
  /** Filas que fallan. */
  fallan: number;
  /** Lo que queda sin comprobar, en palabras. */
  pendientes: string[];
  /** En una viga, las estaciones del vano a lo largo de ella (m), entre las caras de sus apoyos. */
  tramo?: [number, number];
  /** El id con el que se elige en las vistas, si no es `pieza` (una viga de cimentación: `<id>/VC`). */
  objeto?: string;
  /** Fase IN: su resistencia al fuego, si se le pide alguna: aparte del «cumple». */
  incendio?: ResultadoIncendio;
}

/** Un dato de la ficha («β», 1,15). */
export interface DatoFicha {
  nombre: string;
  valor: number | string;
  unidad?: string;
}

/** Lo de una unión de pilar y losa: los cercos de su punzonamiento y la placa de un pilar de acero. */
export type ArmadoUnion = Partial<ArmaduraPunzonamiento> & { placa?: PlacaPunzonamiento };

/** El armado de una parte, como dato del proyecto; `circular` y `reticular` dicen qué forma tiene (anillo; barras por nervio y ábacos). */
export type ArmadoParte =
  | { tipo: "pilares"; armado?: ArmadoTramoPilar; circular?: true }
  | { tipo: "vigas"; armado?: ArmadoVanoViga }
  /** UN2: las viguetas de hormigón de un forjado (en la pestaña de las vigas), por su id (`armado.viguetas`). */
  | { tipo: "viguetas"; armado?: ArmadoViguetas }
  /** UN4: los puntales, la malla y los negativos de un forjado de chapa colaborante (`armado.chapas`). */
  | { tipo: "chapas"; armado?: ArmadoChapa }
  | { tipo: "losas"; armado?: ArmadoForjado; reticular?: true }
  /** En un pilar de acero (`acero`), los cercos y la placa (`armado.placas`) juntos, y cada cosa puede faltar. */
  | { tipo: "punzonamiento"; armado?: ArmadoUnion; acero?: true }
  | { tipo: "zapatas"; armado?: Zapata }
  /**
   * CO5-j: una viga de cimentación (en la pestaña de las zapatas): la del proyecto, si está (`id`), y
   * los pilares que une. El armado que se edita es la viga entera: su sección (b, h) y su `armado`.
   */
  | { tipo: "vigasCimentacion"; armado?: VigaCimentacion; id?: string; de: string; a: string }
  /** ZC: una zapata combinada (en la pestaña de las zapatas), por su id del proyecto (o el nuevo, si se acaba de proponer al unir). */
  | { tipo: "zapataCombinada"; armado?: ZapataCombinada; id: string }
  /** ES3: una escalera entera (`armado.escaleras`); `lados`, si su rellano salva el ancho de lado a lado; `viga`, si apoya en una entre dos pilares. */
  | { tipo: "escaleras"; armado?: ArmadoEscalera; lados?: true; viga?: true }
  /** MU5: un muro de hormigón, con su armado (`armado.muros`). */
  | { tipo: "muros"; armado?: ArmadoMuro; /** D1: lo que le toca como pantalla en automático; sólo si el sismo pide esas reglas. */ pantalla?: { automatica: boolean; motivo: string } }
  /** EP3: el encepado de micropilotes de un pilar (`armado.encepados`), y el micropilote de toda la obra (`armado.micropilote`); con el tope dado, sólo su placa. */
  | { tipo: "encepado"; armado?: Encepado }
  /** EP4: el encepado corrido de un muro (`armado.encepadosCorridos`). */
  | { tipo: "encepadoCorrido"; armado?: EncepadoCorrido; muro: string }
  | { tipo: "micropilote"; armado?: MicropiloteProyecto; conTope?: true }
  /** MU5: la zapata corrida de un muro (en la pestaña de las zapatas), por el id del muro (`armado.zapatasCorridas`). */
  | { tipo: "zapataCorrida"; armado?: ZapataCorrida; muro: string };

/**
 * Lo que mide una parte, para dibujar su armado (`comprobaciones/dibujoArmado.ts`), en mm: la sección
 * del tramo de pilar o de la viga (sin ella, no es rectangular ni circular: no se dibuja), la luz del
 * vano entre las caras de sus apoyos (m) y la sección de la losa.
 */
export type GeometriaParte =
  | {
      tipo: "pilares";
      seccion?: { b: number; h: number } | { D: number };
      /** CO1-f: el tramo flexible (m) y el solape de cada diámetro en su pie (m), para sus zonas de cercos (`alzadoPilar`). */
      libre?: number;
      solapes?: Record<number, number>;
      /** D1: el largo mínimo de las zonas extremas de cercos que pide el sismo, m. */
      zonaSismo?: number;
    }
  | { tipo: "vigas"; seccion?: { b: number; h: number }; luz: number; apoyos: [string | null, string | null] }
  /** ES3: la escalera y lo que sube en cada planta; `fck`, el de su hormigón (para los anclajes). */
  | { tipo: "escaleras"; escalera: Escalera; pisos: PisoADespiezar[]; fck: number; fyk: number }
  /** UN2: la T de unas viguetas de hormigón (mm) y su mayor luz (m). */
  | { tipo: "viguetas"; seccion: { bf: number; hf: number; bw: number; h: number }; luz: number }
  /** UN4: la chapa colaborante de un forjado (mm) y su mayor luz (m). */
  | { tipo: "chapas"; h: number; perfil: string; espesor: number; ficha: FichaChapa; luz: number }
  | { tipo: "losas"; espesor: number; reticular?: { intereje: number; nervio: number; capa: number }; /** Es una losa de cimentación (CO3-k: admite la armadura mínima reducida). */ cimentacion?: true }
  | { tipo: "punzonamiento"; seccion?: { b: number; h: number } | { D: number }; d?: number; perimetros?: number; alcance?: number; posicion?: string; /** CO4-9: la unión es la punta de un muro. */ punta?: PuntaDibujada }
  /**
   * CO5: el pilar en los ejes de la zapata (x según su canto, mm; circular, su diámetro), sus linderos y
   * sus vigas centradoras (los del proyecto: se editan en Modelo) y, con dimensiones, su contorno en
   * planta (m, globales) y el giro de sus ejes (grados desde +X).
   */
  | { tipo: "zapatas"; pilar?: { cx: number; cy: number; circular: boolean }; linderos: Lindero[]; centradoras: string[]; giro: number; contorno?: Vec2[]; tierras?: number }
  /**
   * CO5-j: una viga de cimentación: su sección (mm), su luz entre las caras de las zapatas (m), los
   * pilares que une, y en planta los ejes de sus pilares y lo que cada zapata tapa de ella (m).
   */
  | { tipo: "vigasCimentacion"; seccion?: { b: number; h: number }; luz: number; apoyos: [string, string]; clase: "centradora" | "atado"; eje: [Vec2, Vec2]; caras: [number, number]; /** Su pórtico (un vano entre las dos zapatas) y los anclajes de su despiece; sin sección, con una provisional. */ portico: DatosPortico }
  /**
   * ZC: una zapata combinada: sus pilares en sus ejes (s a lo largo desde el primero, t a lo ancho, y sus
   * lados ax y ay, m), el ángulo de su eje (grados desde +X) y, con dimensiones, su centro a lo largo y su
   * contorno en planta (m, globales).
   */
  | { tipo: "zapataCombinada"; pilares: { pilar: string; s: number; t: number; ax: number; ay: number }[]; angulo: number; centro?: number; contorno?: Vec2[]; tierras?: number }
  /**
   * EP3: un encepado: su pilar en los ejes de su sección (m) y, completo, su contorno y sus micropilotes en
   * planta (m, globales) con la mayor y la menor de sus reacciones (kN); el micropilote de la obra y lo que
   * resiste cada uno.
   */
  | { tipo: "encepado"; pilar?: { cx: number; cy: number; circular: boolean }; giro: number; contorno?: Vec2[]; micropilotes?: { punto: Vec2; maxima: number; minima: number }[]; perforacion: number; micropilote?: MicropiloteProyecto; resiste?: { compresion: number; traccion: number | null } }
  /**
   * EP4: un encepado corrido: el muro y sus puertas, su contorno de una pieza (con los de los muros que se
   * juntan con él), su ancho y sus bordes respecto al eje del muro, y cada micropilote con su estación.
   */
  | { tipo: "encepadoCorrido"; puntos: Vec2[]; espesor: number; puertas: [number, number][]; anillos: Vec2[][]; seccion?: { y0: number; y1: number; filas: number[] }; micropilotes?: { punto: Vec2; s: number; maxima: number; minima: number }[]; comparte?: string[]; perforacion: number; micropilote?: MicropiloteProyecto; resiste?: { compresion: number; traccion: number | null } }
  /**
   * EP3: el micropilote de la obra: su perforación (mm), la cota de su cabeza (la cara inferior del encepado
   * más alto) y la de la base de los pilares, el terreno por capas desde su cota y el nivel freático (m).
   */
  | { tipo: "micropilote"; perforacion: number; cabeza?: number; base?: number; cota: number; nivelFreatico?: number; capas: CapaTerreno[]; tope?: { compresion: number; traccion?: number } }
  /**
   * MU5: el muro desarrollado (m): su espesor, su largo a lo largo del eje, la cota absoluta de su base
   * (la de los refuerzos y las franjas), su alto, las cotas de las plantas sobre su base, sus tramos y sus
   * huecos (alturas sobre la base).
   */
  | { tipo: "muros"; /** FA2: de un muro de fábrica, su fk y la sección que manda. */ fabrica?: { fk: number; seccion?: SeccionFabrica }; espesor: number; largo: number; zBase: number; alto: number; plantas: { id: string; z: number }[]; tramos: [number, number][]; huecos: { id: string; desde: number; hasta: number; z0: number; z1: number }[]; /** §16: lo que su despiece necesita además del armado. */ despiece?: { geometria: GeometriaDespieceMuro; datos: DatosDespieceMuro; /** §17: su eje en planta y el eje de replanteo de cada tramo. */ puntos?: Vec2[]; ejes?: (string | null)[] } }
  /**
   * MU5: la zapata corrida de un muro: el espesor del muro (m), su lindero, cada tramo con su largo, su
   * ancho, sus vuelos, cómo se equilibra y su contorno en planta (m, globales), o la zapata común.
   */
  | { tipo: "zapataCorrida"; espesor: number; lindero?: "izquierda" | "derecha"; tramos: NonNullable<CorridaComprobada["tramos"]>; comun?: CorridaComprobada["comun"]; pilares: string[]; planta: PlantaCorrida; /** §16: lo que su despiece necesita además del armado (los vuelos, de él). */ despiece?: { base: BaseDespieceCorrida; datos: DatosDespieceCorrida } };

/** La ficha de una parte: todas las filas del módulo y su armado, como dato. */
export interface FichaComprobacion extends ParteComprobada {
  filas: FilaModulo[];
  armado: ArmadoParte;
  datos: DatoFicha[];
  geometria: GeometriaParte;
  /** El recubrimiento hasta el cerco con el que se ha comprobado, mm. */
  recubrimiento: number;
  /** Las hipótesis de partida de la comprobación, en palabras (el punzonamiento). */
  hipotesis?: string[];
}

export interface ResumenComprobaciones {
  piezas: number;
  partes: number;
  cumplen: number;
  noCumplen: number;
  sinArmado: number;
  /** Las que no se comprueban (`no-aplica`): no cuentan en las demás. */
  noAplica: number;
}

export interface DatosComprobaciones {
  tipo: TipoComprobacion;
  partes: ParteComprobada[];
  resumen: ResumenComprobaciones;
  /** Los datos comunes con los que se ha comprobado (`obra.armado` y lo que falta, por defecto). */
  datos: DatosArmado & typeof DATOS_ARMADO;
  diagnosticos: Diagnostico[];
  /** Partes que se han vuelto a comprobar en este pedido (las demás, de la caché). */
  comprobadas: number;
  /** En las vigas: los pórticos de hormigón, con su número en los planos, para pasar de uno a otro en el banco de armado. */
  porticos?: PorticoObra[];
}

// ─── La caché, por consultas ────────────────────────────────────────────────────────────────────

interface Guardado {
  /** El armado con el que se comprobó la pieza, en texto. */
  con: string;
  fichas: FichaComprobacion[];
}
interface Cache {
  piezas: Map<string, Guardado>;
  diagnosticos: Diagnostico[];
}
const CACHES = new WeakMap<Consultas, Record<TipoComprobacion, Cache>>();

function cacheDe(q: Consultas): Record<TipoComprobacion, Cache> {
  let c = CACHES.get(q);
  if (!c) {
    const vacia = (): Cache => ({ piezas: new Map(), diagnosticos: [] });
    CACHES.set(q, (c = { pilares: vacia(), vigas: vacia(), losas: vacia(), punzonamiento: vacia(), muros: vacia(), escaleras: vacia(), zapatas: vacia(), encepados: vacia() }));
  }
  return c;
}

/** En texto y con las claves en orden: el armado que vuelve del proyecto es el mismo aunque el editor lo ordene de otra forma. */
const texto = (x: unknown): string =>
  JSON.stringify(x ?? null, (_k, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, (v as Record<string, unknown>)[k]]),
        )
      : v,
  );

/** Los objetos del modelo que tienen comprobaciones de un tipo, en su orden. */
function piezasDe(q: Consultas, tipo: TipoComprobacion): string[] {
  const f = q.fisico;
  // ZT: sin lo que la cimentación en el cálculo ha metido (sus zapatas y sus vigas se comprueban como tales)
  const delFichero = (id: string) => !esGenerado(q, id);
  // AE: las barras entre dos niveles (diagonales, tornapuntas) van con las vigas, detrás de ellas
  // MD2: y los forjados de viguetas, uno por paño (UN2: con el armado de los de hormigón)
  if (tipo === "vigas") return [...(f.vigas ?? []).map((x) => x.id), ...(f.panos ?? []).map((x) => x.id), ...(f.barras ?? []).map((x) => x.id)].filter(delFichero);
  if (tipo === "losas") return (f.losas ?? []).map((x) => x.id).filter(delFichero);
  // MU5: los muros, todos (los que no son de hormigón lo dicen en su ficha)
  if (tipo === "muros") return (f.muros ?? []).map((x) => x.id);
  // ES3: no están en el modelo resuelto (se calculan aparte)
  if (tipo === "escaleras") return q.escaleras.map((x) => x.escalera.id);
  // EP3: cualquier pilar que pueda llevar encepado (los que lo llevan, en el armado); EP4: y cualquier muro
  if (tipo === "encepados") return [...pilaresConZapata(q), ...murosConCorrida(q)];
  // CO5: los que tienen reacción en su base (no los apeados ni los que nacen en una losa de cimentación);
  // ZT: y los que se apoyan en su zapata, que va en el cálculo; MU5: y los muros con base, por su zapata corrida
  if (tipo === "zapatas") {
    const conReaccion = q.objetosReaccion().filter((o) => o.tipo === "pilar").map((o) => o.id);
    const muros = murosConCorrida(q);
    if (!cimentacionDe(q)) return [...conReaccion, ...muros];
    // Las mismas que comprueba `fem comprobar`: las aisladas y, ZT2, las de los pilares de una combinada
    const ya = new Set(conReaccion);
    return [...conReaccion, ...pilaresConZapata(q).filter((id) => !ya.has(id)), ...muros];
  }
  // CO4-9: las uniones de los pilares y, detrás, las de las puntas libres de los muros
  if (tipo === "punzonamiento") return [...(f.pilares ?? []).map((x) => x.id), ...idsPuntas(q)];
  return (f.pilares ?? []).map((x) => x.id);
}

/** El armado del que depende lo comprobado de una pieza, en texto. */
function armadoDe(tipo: TipoComprobacion, id: string, a: ArmadoProyecto | undefined): string {
  // AE: con los datos de pandeo y de arriostramiento de la pieza, si es de acero
  // MD e IN: y los de la madera y los del incendio
  if (tipo === "pilares") return `${texto(a?.pilares?.[id])}|${texto(a?.acero?.[id])}|${texto(a?.madera?.[id])}|${texto(a?.incendio?.[id])}`;
  if (tipo === "vigas") return `${texto(a?.vigas?.[id])}|${texto(a?.viguetas?.[id])}|${texto(a?.chapas?.[id])}|${texto(a?.acero?.[id])}|${texto(a?.madera?.[id])}|${texto(a?.incendio?.[id])}`;
  if (tipo === "escaleras") return texto(a?.escaleras?.[id]);
  if (tipo === "losas") return `${texto(a?.forjados?.[id])}|${texto(a?.incendio?.[id])}`;
  if (tipo === "muros") return `${texto(a?.muros?.[id])}|${texto(a?.incendio?.[id])}|${texto(a?.fabrica?.[id])}`;
  if (tipo === "zapatas") {
    // MU5: la zapata corrida de un muro, con el armado del muro (su arranque, MU-j); un pilar al que llega
    // una centradora de una corrida, con todas las corridas (su descarga entra en la zapata del pilar)
    const corridas = a?.zapatasCorridas ?? {};
    // EP4: un muro sobre un encepado corrido no lleva zapata
    if (a?.encepadosCorridos && Object.hasOwn(a.encepadosCorridos, id)) return "EC";
    if (Object.hasOwn(corridas, id) || (a?.muros && Object.hasOwn(a.muros, id))) return `ZK|${texto(corridas[id])}|${texto(a?.muros?.[id])}`;
    const deCorrida = Object.values(corridas).some((z) => !!z?.centradoras && Object.hasOwn(z.centradoras, id)) ? `|ZK:${texto(corridas)}` : "";
    // CO5-j: un pilar con una viga de cimentación (centradora o de atado) depende de todas las zapatas y
    // las vigas: la descarga de la centradora entra en la zapata del pilar interior, y la viga va de cara a cara
    const tocado = Object.entries(a?.zapatas ?? {}).some(([p, z]) => !!z?.centradoras?.length && (p === id || z.centradoras.includes(id))) || Object.values(a?.vigasCimentacion ?? {}).some((v) => v.de === id || v.a === id);
    // ZC: un pilar de una zapata combinada depende de ella entera
    const zc = Object.entries(a?.zapatasCombinadas ?? {}).find(([, z]) => z.pilares.includes(id));
    const suya = zc ? `|ZC:${zc[0]}:${texto(zc[1])}` : "";
    // EP: un pilar con encepado no tiene zapata que comprobar
    if (a?.encepados && Object.hasOwn(a.encepados, id)) return `E|${texto(a?.vigasCimentacion)}`;
    return (tocado ? `${texto(a?.zapatas)}|${texto(a?.vigasCimentacion)}${suya}` : `${texto(a?.zapatas?.[id])}${suya}`) + deCorrida;
  }
  if (tipo === "encepados") {
    // EP4: el de un muro, con los de los demás (los que se juntan con él) y el armado del muro (su arranque)
    if (a?.encepadosCorridos && Object.hasOwn(a.encepadosCorridos, id)) return [texto(a.encepadosCorridos), texto(a.micropilote), texto(a.muros?.[id])].join("|");
    const e = a?.encepados?.[id];
    if (!e) return "";
    // Con una viga de cimentación, también los del otro lado (su cara y su momento de lado); la descarga de la centradora de una zapata, dicha
    const otros = [...new Set(Object.values(a?.vigasCimentacion ?? {}).flatMap((v) => (v.de === id ? [v.a] : v.a === id ? [v.de] : [])))].sort();
    const centradora = Object.entries(a?.zapatas ?? {}).filter(([, z]) => z?.centradoras?.includes(id)).map(([p]) => p);
    return [texto(e), texto(a?.micropilote), ...(otros.length ? [texto(a?.vigasCimentacion), ...otros.map((p) => `${p}:${texto(a?.encepados?.[p])}:${texto(a?.zapatas?.[p])}`)] : []), ...centradora].join("|");
  }
  // El punzonamiento, con la armadura de flexión de las losas (cualquiera: no se sabe aquí cuál es la suya)
  return `${texto(a?.punzonamiento?.[id])}|${texto(a?.placas?.[id])}|${texto(a?.forjados)}`;
}

// ─── De cada módulo a la forma común ────────────────────────────────────────────────────────────

type FilaDe = { id: string; descripcion: string; articulo: string; aprovechamiento: number | null; estado: string; valor?: string; limite?: string; comb?: string; s?: number; pesimos?: true; informativa?: true; trozo?: number };
const filaComun = (f: FilaDe, lugar?: string): FilaModulo => ({
  id: f.id,
  descripcion: f.descripcion,
  articulo: f.articulo,
  aprovechamiento: f.aprovechamiento,
  estado: f.estado as FilaModulo["estado"],
  ...(f.valor ? { valor: f.valor } : {}),
  ...(f.limite ? { limite: f.limite } : {}),
  ...(f.comb ? { comb: f.comb } : {}),
  ...(lugar ? { lugar } : {}),
  ...(f.s !== undefined ? { s: f.s } : {}),
  ...(f.pesimos ? { pesimos: true as const } : {}),
  ...(f.informativa ? { informativa: true as const } : {}),
  ...(f.trozo ? { trozo: f.trozo } : {}),
});
/** Una fila de incendio, con su origen: su justificación sale de él (`justificar/incendio.ts`). */
const filaIncendio = (f: FilaFuego): FilaModulo => {
  const r: FilaModulo = { ...filaComun(f, f.lugar), ...(f.regla ? { regla: true as const } : {}), incendio: true };
  apuntar(r, origenDe(f));
  return r;
};
const fallan = (filas: readonly FilaModulo[]) => filas.filter((f) => f.estado === "fail" && !f.informativa).length;

/** La sección de un pilar o de una viga, en mm, si es rectangular o circular. */
function medidas(q: Consultas, id: string | undefined): { b: number; h: number } | { D: number } | undefined {
  const s = q.fisico.secciones.find((x) => x.id === id);
  if (!s || !("forma" in s)) return undefined;
  if (s.forma === "rectangular") return { b: s.b * 1000, h: s.h * 1000 };
  if (s.forma === "circular") return { D: s.D * 1000 };
  return undefined;
}

/** D1: el largo de las zonas extremas de cercos de un pilar que pide el sismo, m. */
const zonaSismoDe = (q: Consultas, id: string | undefined): number | undefined => {
  const m = medidas(q, id);
  return m && zonaSismoPilar(reglasSismo(q), m);
};

const rect = (m: { b: number; h: number } | { D: number } | undefined) => (m && "b" in m ? m : undefined);

function geometriaLosa(q: Consultas, id: string): GeometriaParte {
  const l = q.fisico.losas?.find((x) => x.id === id);
  const r = l?.reticular;
  return { tipo: "losas", espesor: (l?.espesor ?? 0) * 1000, ...(r ? { reticular: { intereje: r.intereje * 1000, nervio: r.nervio * 1000, capa: r.capa * 1000 } } : {}), ...(l?.cimentacion !== undefined ? { cimentacion: true as const } : {}) };
}

/** La sección del tramo de un pilar que llega a una planta por debajo (la de su huella en la losa). */
function seccionEnPlanta(q: Consultas, pilar: string, planta: string): { b: number; h: number } | { D: number } | undefined {
  const p = q.fisico.pilares?.find((x) => x.id === pilar);
  return p ? medidas(q, p.tramos?.find((t) => t.planta === planta)?.seccion ?? p.seccion) : undefined;
}

/** Si alguna sección del pilar es de acero (fase PA: puede llevar placa). */
function deAcero(q: Consultas, pilar: string): boolean {
  const p = q.fisico.pilares?.find((x) => x.id === pilar);
  return !!p && [p.seccion, ...(p.tramos ?? []).map((t) => t.seccion)].some((id) => q.fisico.secciones.some((s) => s.id === id && (s.forma === "I" || s.forma === "perfil")));
}

/** El fck del material de una sección, si es hormigón. */
function fckDe(q: Consultas, seccion: string): number | undefined {
  const sc = q.fisico.secciones.find((x) => x.id === seccion);
  const m = sc && q.fisico.materiales.find((x) => x.id === sc.material);
  return m?.tipo === "hormigon" ? m.fck : undefined;
}

/** ZC: los ejes de una combinada de unos pilares (null si no valen). */
function ejeDe(ps: readonly { pilar: string; punto: readonly number[]; giro: number; cx: number; cy: number; circular: boolean }[]): { angulo: number; pilares: { pilar: string; s: number; t: number; ax: number; ay: number }[] } | null {
  const e = ejeCombinada(ps);
  return e.valido ? { angulo: e.eje.angulo, pilares: e.eje.pilares.map((p) => ({ ...p })) } : null;
}

/**
 * §15: los cortes de las zapatas corridas comprobadas en sus juntas con las de otros muros de su planta,
 * con los vuelos de cada tramo de la comprobación (las comunes, no).
 */
function juntasCorridas(f: ModeloFisico, cs: readonly CorridaComprobada[]): Map<string, CortesCorrida> {
  const porPlanta = new Map<string, MuroCorrida[]>();
  for (const c of cs) {
    const w = f.muros?.find((x) => x.id === c.muro);
    if (!w || c.comun || !c.tramos?.length) continue;
    const vuelos = [...c.tramos].sort((a, b) => a.tramo - b.tramo).map((t): [number, number] => [t.vueloIzquierda, t.vueloDerecha]);
    porPlanta.set(c.planta, [...(porPlanta.get(c.planta) ?? []), { id: w.id, puntos: w.puntos, espesor: w.espesor, vuelos }]);
  }
  const r = new Map<string, CortesCorrida>();
  for (const ws of porPlanta.values()) if (ws.length > 1) for (const [id, x] of cortesMuros(ws)) r.set(id, x);
  return r;
}

/** Dónde, en una fila de una zapata: lo que vale frente a su límite («312 kPa ≤ 250 kPa»). */

/**
 * La planta de una zapata corrida comprobada, de una pieza y unida en los quiebros del muro, con los
 * vuelos de cada tramo de la comprobación (`plantaCorrida`); la común, su rectángulo. Si los tramos no
 * son los del eje del muro, los rectángulos de la comprobación.
 */
function plantaComprobada(w: Muro | undefined, c: CorridaComprobada, cortes: CortesCorrida = {}): PlantaCorrida {
  if (c.comun) return { anillos: [c.comun.contorno], trozos: [c.comun.contorno], cunas: [] };
  const ts = [...(c.tramos ?? [])].sort((a, b) => a.tramo - b.tramo);
  if (!ts.length) return { anillos: [], trozos: [], cunas: [] };
  const nTramos = w ? w.puntos.slice(1).filter((q, i) => Math.hypot(q[0] - w.puntos[i]![0], q[1] - w.puntos[i]![1]) > 0).length : 0;
  if (w && nTramos === ts.length && ts.every((t, i) => t.tramo === i + 1)) return plantaCorrida(w.puntos, w.espesor, ts.map((t) => [t.vueloIzquierda, t.vueloDerecha]), cortes);
  const rect = ts.map((t) => t.contorno as Vec2[]);
  return { anillos: rect, trozos: rect, cunas: [] };
}

const NOMBRE_ARMADURA: Record<string, string> = { "x-inf": "X inferior", "x-sup": "X superior", "y-inf": "Y inferior", "y-sup": "Y superior" };

/** EP3: el id de la fila del micropilote de la obra (no es de ningún pilar). */
export const PIEZA_MICROPILOTE = "Micropilote";

/** EP3: la ficha de un encepado. */
function fichaEncepado(q: Consultas, e: EncepadoComprobado, perforacion: number, micropilote: MicropiloteProyecto | undefined): Omit<FichaComprobacion, "recubrimiento"> {
  const D = demandasZapata(q, e.pilar);
  const dz = D.valido ? D.valor : undefined;
  const filas = (e.filas ?? []).map((f) => filaComun(f));
  const kN = (x: number) => numeroFijo(x, 1);
  const datos: DatoFicha[] = [{ nombre: "Hormigón", valor: e.hormigon }];
  if (e.lados) datos.push({ nombre: "En planta", valor: `${numeroFijo(e.lados[0], 2)} × ${numeroFijo(e.lados[1], 2)} m` });
  if (e.maxima) datos.push({ nombre: "Micropilote más cargado", valor: `${kN(e.maxima.valor)} kN (${e.maxima.comb})` });
  if (e.minima) datos.push({ nombre: e.minima.valor < 0 ? "Micropilote que más tira" : "Micropilote menos cargado", valor: `${kN(Math.abs(e.minima.valor))} kN (${e.minima.comb})` });
  if (e.resiste) datos.push({ nombre: "Resiste cada uno", valor: `${kN(e.resiste.compresion)} kN a compresión${e.resiste.traccion === null ? "" : `, ${kN(e.resiste.traccion)} kN a tracción`}` });
  if (e.deLado) datos.push({ nombre: "Momento de lado", valor: `${kN(e.deLado.momento)} kN·m, a ${e.deLado.vigas.length ? e.deLado.vigas.join(" y ") : "ninguna viga"}` });
  return {
    clave: e.pilar,
    pieza: e.pilar,
    objeto: idEncepado(e.pilar),
    parte: `encepado de ${e.pilar}`,
    planta: e.planta,
    origen: e.origen === "sin-encepado" ? "sin-armado" : e.origen,
    ...(e.texto ? { texto: e.texto } : {}),
    cumple: e.cumple,
    aprovechamiento: e.aprovechamiento,
    ...(e.manda ? { manda: filaComun(e.manda) } : {}),
    fallan: fallan(filas),
    pendientes: e.pendientes.map((x) => x.motivo),
    filas,
    armado: { tipo: "encepado", ...(e.encepado ? { armado: e.encepado } : {}) },
    datos,
    geometria: { tipo: "encepado", ...(dz ? { pilar: { cx: dz.cx, cy: dz.cy, circular: dz.circular } } : {}), giro: dz?.giro ?? 0, ...(e.contorno?.length ? { contorno: e.contorno } : {}), ...(e.micropilotes?.length ? { micropilotes: e.micropilotes } : {}), perforacion, ...(micropilote ? { micropilote } : {}), ...(e.resiste ? { resiste: e.resiste } : {}) },
  };
}

/** EP4: la ficha del encepado corrido de un muro. */
function fichaEncepadoCorrido(q: Consultas, c: CorridoComprobado, perforacion: number, micropilote: MicropiloteProyecto | undefined): Omit<FichaComprobacion, "recubrimiento"> {
  const w = q.fisico.muros?.find((x) => x.id === c.muro);
  const filas = (c.filas ?? []).map((f) => filaComun(f));
  const kN = (x: number) => numeroFijo(x, 1);
  const datos: DatoFicha[] = [{ nombre: "Hormigón", valor: c.hormigon }];
  if (c.ancho !== undefined) datos.push({ nombre: "Ancho", valor: c.ancho, unidad: "m" });
  if (c.maxima) datos.push({ nombre: "Micropilote más cargado", valor: `${kN(c.maxima.valor)} kN (${c.maxima.comb})` });
  if (c.minima) datos.push({ nombre: c.minima.valor < 0 ? "Micropilote que más tira" : "Micropilote menos cargado", valor: `${kN(Math.abs(c.minima.valor))} kN (${c.minima.comb})` });
  if (c.resiste) datos.push({ nombre: "Resiste cada uno", valor: `${kN(c.resiste.compresion)} kN a compresión${c.resiste.traccion === null ? "" : `, ${kN(c.resiste.traccion)} kN a tracción`}` });
  if (c.solera) datos.push({ nombre: `Empuje a la solera (${c.solera.comb})`, valor: c.solera.valor, unidad: "kN/m" });
  if (c.tirante) datos.push({ nombre: `Tirante en el forjado (${c.tirante.comb})`, valor: c.tirante.valor, unidad: "kN/m" });
  if (c.pilares.length) datos.push({ nombre: "Pilares que arrancan en el muro", valor: c.pilares.join(", ") });
  if (c.comparte?.length) datos.push({ nombre: "Comparte micropilote con", valor: c.comparte.join(", ") });
  if (c.nota) datos.push({ nombre: "Por qué no va en una fila", valor: c.nota });
  return {
    clave: `EC:${c.muro}`,
    pieza: c.muro,
    objeto: idEncepadoCorrido(c.muro),
    parte: `encepado corrido de ${c.muro}`,
    planta: c.planta,
    origen: c.origen === "sin-encepado" ? "sin-armado" : c.origen,
    ...(c.texto ? { texto: c.texto } : {}),
    cumple: c.cumple,
    aprovechamiento: c.aprovechamiento,
    ...(c.manda ? { manda: filaComun(c.manda) } : {}),
    fallan: fallan(filas),
    pendientes: c.pendientes.map((x) => x.motivo),
    filas,
    armado: { tipo: "encepadoCorrido", ...(c.encepado ? { armado: c.encepado } : {}), muro: c.muro },
    datos,
    geometria: {
      tipo: "encepadoCorrido",
      puntos: (w?.puntos ?? []).map((p): Vec2 => [p[0], p[1]]),
      espesor: w?.espesor ?? 0,
      puertas: w ? puertasDe(w) : [],
      anillos: c.contorno ?? [],
      ...(c.seccion ? { seccion: c.seccion } : {}),
      ...(c.micropilotes?.length ? { micropilotes: c.micropilotes } : {}),
      ...(c.comparte?.length ? { comparte: c.comparte } : {}),
      perforacion,
      ...(micropilote ? { micropilote } : {}),
      ...(c.resiste ? { resiste: c.resiste } : {}),
    },
  };
}

/** De quién es una ficha de encepado: «encepado de P1» o «encepado corrido de M1». */
const esDeEncepado = (f: FichaComprobacion): boolean => f.geometria.tipo === "encepado" || f.geometria.tipo === "encepadoCorrido";

/**
 * EP3: la fila del micropilote de la obra: con la peor de cada una de sus comprobaciones entre todos los
 * encepados, y dónde. Sale de sus fichas: no vuelve a comprobar nada.
 */
function fichaMicropilote(q: Consultas, a: ArmadoProyecto | undefined, obra: ObraProyecto, datos: DatosArmado | undefined, fichas: readonly FichaComprobacion[]): FichaComprobacion {
  const O = obraMicropilotes(obra);
  const m = a?.micropilote;
  const tope = O.datos.tope;
  const falta = faltaTerreno(O);
  const completo = !!m && m.placa !== undefined && (!!tope || (m.tubo !== undefined && m.longitud !== undefined));
  const peores = new Map<string, FilaModulo>();
  const suyos = fichas.filter(esDeEncepado);
  for (const f of suyos)
    for (const x of f.filas) {
      if (!/^(micropilote-|horizontal$|placa-espesor$)/.test(x.id)) continue;
      const u = (y: FilaModulo) => (y.estado === "fail" ? 1e9 : 0) + (y.aprovechamiento ?? (y.estado === "fail" ? 1e9 : 0)) - (y.informativa ? 1 : 0);
      const p = peores.get(x.id);
      if (!p || u(x) > u(p)) peores.set(x.id, { ...x, lugar: [f.parte ?? `encepado de ${f.pieza}`, x.lugar].filter(Boolean).join(" · ") });
    }
  const filas = [...peores.values()];
  // La cabeza: la cara inferior del encepado más alto (con menos terreno encima no resiste más)
  const cotas = cotasPlantas(q.fisico.plantas);
  const bases = suyos.flatMap((f) => {
    const z = cotas[q.fisico.plantas.findIndex((p) => p.id === f.planta)];
    return typeof z === "number" ? [{ z, h: f.armado.tipo === "encepado" || f.armado.tipo === "encepadoCorrido" ? f.armado.armado?.h : undefined }] : [];
  });
  const cabezas = bases.flatMap((b) => (b.h !== undefined ? [b.z - b.h] : []));
  const cabeza = cabezas.length ? Math.max(...cabezas) : undefined;
  const cap = !falta && completo && cabeza !== undefined ? capacidadMicropilote(O, m?.tubo, m?.longitud, cabeza) : null;
  const d: DatoFicha[] = [];
  const kN = (x: number) => `${numeroFijo(x, 1)} kN`;
  if (cap && !("motivo" in cap)) {
    d.push({ nombre: "Resiste a compresión", valor: `${kN(cap.compresion)}: manda ${cap.manda.compresion}` });
    if (cap.traccion !== null) d.push({ nombre: "Resiste a tracción", valor: `${kN(cap.traccion)}: manda ${cap.manda.traccion}` });
    if (cap.detalle) {
      d.push({ nombre: "Hundimiento por el fuste (límite / 1,65)", valor: kN(cap.detalle.hundimiento) });
      d.push({ nombre: "Tope estructural", valor: `${kN(cap.detalle.estructural)}, con un coeficiente de pandeo de ${numeroFijo(cap.detalle.pandeo, 2)}` });
    }
  }
  const nums = suyos.reduce((s, f) => s + (f.origen === "sin-armado" ? 0 : f.armado.tipo === "encepado" ? (f.armado.armado?.n ?? 0) : f.geometria.tipo === "encepadoCorrido" ? (f.geometria.micropilotes?.length ?? 0) : 0), 0);
  if (nums) d.push({ nombre: "En la obra", valor: `${nums} micropilotes${m?.longitud !== undefined && !tope ? `, ${numeroFijo(nums * m.longitud, 0)} m` : ""}` });
  if (!tope) d.push({ nombre: "Acero del tubo y lechada", valor: `${numeroFijo(O.datos.acero, 0)} MPa y ${numeroFijo(O.datos.lechada, 0)} MPa` });
  const conCociente = filas.filter((f) => !f.informativa);
  const manda = conCociente.reduce<FilaModulo | undefined>((x, f) => (!x || (f.estado === "fail" ? 1 : 0) > (x.estado === "fail" ? 1 : 0) || (f.estado === x.estado && (f.aprovechamiento ?? 1e9) > (x.aprovechamiento ?? 1e9)) ? f : x), undefined);
  const pendientes = [...(falta ? [falta] : []), ...(!falta && !completo ? [`falta ${tope ? "la placa de su cabeza" : "su tubo, su longitud o la placa de su cabeza"}: «Proponer» lo pone`] : []), ...(cap && "motivo" in cap ? [cap.motivo] : [])];
  return {
    clave: PIEZA_MICROPILOTE,
    pieza: PIEZA_MICROPILOTE,
    parte: "de toda la obra",
    origen: completo ? "proyecto" : "sin-armado",
    ...(m ? { texto: textoMicropilote(m, O.datos.perforacion) } : {}),
    cumple: !pendientes.length && filas.length > 0 && filas.every((f) => f.estado !== "fail"),
    aprovechamiento: manda?.aprovechamiento ?? null,
    ...(manda ? { manda } : {}),
    fallan: fallan(filas),
    pendientes,
    filas,
    armado: { tipo: "micropilote", ...(m ? { armado: m } : {}), ...(tope ? { conTope: true as const } : {}) },
    datos: d,
    geometria: { tipo: "micropilote", perforacion: O.datos.perforacion, ...(cabeza !== undefined ? { cabeza } : {}), ...(bases.length ? { base: Math.max(...bases.map((b) => b.z)) } : {}), cota: O.cota, ...(O.nivelFreatico !== null ? { nivelFreatico: O.nivelFreatico } : {}), capas: [...(O.capas ?? [])], ...(tope ? { tope: { compresion: tope.compresion, ...(tope.traccion !== undefined ? { traccion: tope.traccion } : {}) } } : {}) },
    recubrimiento: datos?.recubrimientoZapatas ?? DATOS_ARMADO.recubrimientoZapatas,
  };
}

/** Comprueba las piezas `ids` de un tipo con el armado dado y da sus fichas, por pieza. Por pasos: avisa tras cada pieza (`pasos.ts`). */
function* pasosComprobar(q: Consultas, tipo: TipoComprobacion, ids: readonly string[], a: ArmadoProyecto | undefined, datos: DatosArmado | undefined, obra?: ObraProyecto): Generator<Paso, Resultado<{ fichas: Map<string, FichaComprobacion[]>; diagnosticos: Diagnostico[] }>> {
  const fichas = new Map<string, FichaComprobacion[]>(ids.map((id) => [id, []]));
  const recubrimiento = tipo === "zapatas" || tipo === "encepados" ? (datos?.recubrimientoZapatas ?? DATOS_ARMADO.recubrimientoZapatas) : (datos?.recubrimiento ?? DATOS_ARMADO.recubrimiento);
  // Las de incendio, detrás de las demás (`fallan` y el orden de las otras no las cuentan)
  const a_ = (id: string, f: Omit<FichaComprobacion, "recubrimiento">) => (fichas.get(id) ?? fichas.set(id, []).get(id)!).push({ ...f, ...(f.incendio ? { filas: [...f.filas, ...filasDeIncendio(f.incendio).map(filaIncendio)] } : {}), recubrimiento });
  if (tipo === "zapatas") {
    const r = yield* pasosZapatas(q, a?.zapatas, obra, { ids, filas: true, ...conQueZapatas(a) });
    if (!r.valido) return r;
    // MU5: cada zapata corrida, con su muro (en la pestaña de las zapatas)
    for (const c of r.valor.corridas ?? []) {
      if (!ids.includes(c.muro)) continue;
      const filas = (c.filas ?? []).map((f) => filaComun(f));
      const w = q.fisico.muros?.find((x) => x.id === c.muro);
      const d: DatoFicha[] = [{ nombre: "Tipo", valor: c.comun ? "común a todo el muro" : `corrida, ${c.tramos?.length ?? 0} ${c.tramos?.length === 1 ? "tramo" : "tramos"}` }, { nombre: "Hormigón", valor: c.hormigon }];
      if (c.zapata?.lindero) d.push({ nombre: "Lindero (no vuela)", valor: `cara ${c.zapata.lindero}` });
      if (c.presion) {
        d.push({ nombre: "Presión sobre el área equivalente", valor: c.presion.qb, unidad: "kPa" });
        d.push({ nombre: "Tensión admisible", valor: c.presion.tensionAdmisible, unidad: "kPa" });
        d.push({ nombre: "Combinación de la presión", valor: `${c.presion.comb} (tramo ${c.presion.tramo}, a ${numeroFijo(c.presion.desde, 2)} m)` });
      }
      d.push(...datosTerreno(c.terreno, `muelles bajo la base del muro ${c.muro}`));
      if (c.rigida !== undefined) d.push({ nombre: "Comportamiento", valor: c.rigida ? "rígida (vuelos ≤ 2h)" : "flexible (algún vuelo > 2h)" });
      for (const t of c.tramos ?? []) d.push({ nombre: `Tramo ${t.tramo}`, valor: `${numeroFijo(t.largo, 2)} m · B ${numeroFijo(t.B, 2)} m (izq. ${numeroFijo(t.vueloIzquierda, 2)} + der. ${numeroFijo(t.vueloDerecha, 2)}) · ${t.modo === "lineal" ? "presión lineal" : t.modo === "uniforme" ? "presión uniforme y el par al muro" : "con centradoras"}` });
      if (c.comun) d.push({ nombre: "Zapata común", valor: `${numeroFijo(c.comun.Lu, 2)} × ${numeroFijo(c.comun.Ln, 2)} m, vuelo ${numeroFijo(c.comun.vuelo, 2)} m` });
      if (c.tirante) d.push({ nombre: `Tirante en el forjado (${c.tirante.comb}, tramo ${c.tirante.tramo})`, valor: c.tirante.valor, unidad: "kN/m" });
      for (const x of c.centradoras ?? []) d.push({ nombre: `Viga centradora a ${x.pilar}`, valor: [`luz ${numeroFijo(x.luz, 2)} m`, `Vd ${numeroFijo(x.Vd, 1)} kN`, `Md ${numeroFijo(x.Md, 1)} kN·m`, x.cumple ? "cumple" : "no cumple"].join(" · ") });
      if (c.pilares.length) d.push({ nombre: "Pilares que arrancan en el muro", valor: c.pilares.join(", ") });
      a_(c.muro, {
        clave: `ZK:${c.muro}`,
        pieza: c.muro,
        objeto: idZapataCorrida(c.muro),
        parte: `zapata corrida de ${c.muro}`,
        planta: c.planta,
        origen: c.origen === "sin-zapata" ? "sin-armado" : c.origen,
        ...(c.texto ? { texto: c.texto } : {}),
        cumple: c.cumple,
        aprovechamiento: c.aprovechamiento,
        ...(c.manda ? { manda: filaComun(c.manda) } : {}),
        fallan: fallan(filas),
        pendientes: c.pendientes.map((x) => (x.comb ? `${x.motivo} (${x.comb})` : x.motivo)),
        filas,
        armado: { tipo: "zapataCorrida", ...(c.zapata ? { armado: c.zapata } : {}), muro: c.muro },
        datos: d,
        geometria: (() => {
          const dp = datosDespieceCorrida(q.fisico, c.muro, { ...a?.zapatasCorridas, ...(c.zapata ? { [c.muro]: c.zapata } : {}) }, datos, c.hormigon, c.comun ? { Lu: c.comun.Lu, Ln: c.comun.Ln, vuelo: c.comun.vuelo } : undefined);
          return { tipo: "zapataCorrida" as const, espesor: w?.espesor ?? 0, ...(c.zapata?.lindero ? { lindero: c.zapata.lindero } : {}), tramos: c.tramos ?? [], ...(c.comun ? { comun: c.comun } : {}), pilares: c.pilares, planta: plantaComprobada(w, c, juntasCorridas(q.fisico, r.valor.corridas ?? []).get(c.muro)), ...(dp ? { despiece: dp } : {}) };
        })(),
      });
    }
    // ZC: cada combinada, con su primer pilar pedido (los demás pilares de la combinada no tienen ficha)
    for (const c of r.valor.combinadas ?? []) {
      const duena = c.pilares.find((p) => ids.includes(p)) ?? c.pilares[0]!;
      const filas = (c.filas ?? []).map((f) => filaComun(f));
      const d: DatoFicha[] = [{ nombre: "Tipo", valor: `combinada de ${c.pilares.join(", ")}` }, { nombre: "Hormigón", valor: c.hormigon }];
      if (c.presion) {
        d.push({ nombre: "Presión sobre el área equivalente", valor: c.presion.qb, unidad: "kPa" });
        d.push({ nombre: "Presión máxima", valor: c.presion.sigmaMax, unidad: "kPa" });
        d.push({ nombre: "Tensión admisible", valor: c.presion.tensionAdmisible, unidad: "kPa" });
        d.push({ nombre: "Combinación de la presión", valor: c.presion.comb });
      }
      d.push(...datosTerreno(c.terreno, `losa ${c.terreno?.losa}`));
      if (c.rigida !== undefined) d.push({ nombre: "Comportamiento", valor: c.rigida ? "rígida (vuelos ≤ 2h)" : "flexible (algún vuelo > 2h)" });
      const pil: { pilar: string; s: number; t: number; ax: number; ay: number }[] = [];
      let angulo = 0;
      {
        const D = demandasZapata(q, c.pilares[0]!);
        const ps = c.pilares.map((p) => demandasZapata(q, p)).flatMap((x) => (x.valido ? [x.valor] : []));
        if (D.valido && ps.length === c.pilares.length) {
          const e = ejeDe(ps);
          if (e) {
            angulo = e.angulo;
            pil.push(...e.pilares);
          }
        }
      }
      const zz = c.zapata;
      a_(duena, {
        clave: `ZC:${c.id}`,
        pieza: c.id,
        objeto: idCombinada(c.id),
        parte: `combinada ${c.pilares.join("–")}`,
        planta: c.planta,
        origen: c.origen === "sin-zapata" ? "sin-armado" : c.origen,
        ...(c.texto ? { texto: c.texto } : {}),
        cumple: c.cumple,
        aprovechamiento: c.aprovechamiento,
        ...(c.manda ? { manda: filaComun(c.manda) } : {}),
        fallan: fallan(filas),
        pendientes: c.pendientes.map((x) => (x.comb ? `${x.motivo} (${x.comb})` : x.motivo)),
        filas,
        armado: { tipo: "zapataCombinada", ...(zz ? { armado: zz } : {}), id: c.id },
        datos: d,
        geometria: {
          tipo: "zapataCombinada",
          pilares: pil,
          angulo,
          ...(c.centro !== undefined ? { centro: c.centro } : {}),
          ...(c.contorno ? { contorno: c.contorno } : {}),
          ...(zz?.tierras !== undefined ? { tierras: zz.tierras } : obra?.terreno?.tierras !== undefined ? { tierras: obra.terreno.tierras } : {}),
        },
      });
    }
    // CO5-j: cada viga de cimentación, con la zapata de su `de` (o de su `a`, si aquél no lleva zapata)
    const todas = new Set(piezasDe(q, tipo));
    const pedidas = new Set(ids);
    const vigasDe = new Map<string, NonNullable<typeof r.valor.vigas>>();
    for (const v of r.valor.vigas ?? []) {
      const duena = todas.has(v.de) ? v.de : v.a;
      if (pedidas.has(duena)) vigasDe.set(duena, [...(vigasDe.get(duena) ?? []), v]);
    }
    for (const z of r.valor.zapatas) {
      const D = demandasZapata(q, z.pilar);
      const dz = D.valido ? D.valor : undefined;
      const filas = (z.filas ?? []).map((f) => filaComun(f));
      const d: DatoFicha[] = [{ nombre: "Tipo", valor: z.tipo }, { nombre: "Hormigón", valor: z.hormigon }];
      if (z.presion) {
        d.push({ nombre: "Presión sobre el área equivalente", valor: z.presion.qb, unidad: "kPa" });
        d.push({ nombre: "Presión máxima", valor: z.presion.sigmaMax, unidad: "kPa" });
        d.push({ nombre: "Tensión admisible", valor: z.presion.tensionAdmisible, unidad: "kPa" });
        d.push({ nombre: "Apoyada", valor: `${Math.round(z.presion.fraccionApoyada * 100)} %` });
        d.push({ nombre: "Combinación de la presión", valor: z.presion.comb });
      }
      d.push(...datosTerreno(z.terreno, `losa ${z.terreno?.losa}`));
      if (z.rigida !== undefined) d.push({ nombre: "Comportamiento", valor: z.rigida ? "rígida (vuelo ≤ 2h)" : "flexible (vuelo > 2h)" });
      for (const c of z.centradoras) d.push({ nombre: `Viga centradora a ${c.pilar}`, valor: [`según ${c.direccion}`, `luz ${numeroFijo(c.luz, 2)} m`, c.Vd !== undefined ? `Vd ${numeroFijo(c.Vd, 1)} kN` : "", c.Md !== undefined ? `Md ${numeroFijo(c.Md, 1)} kN·m` : ""].filter(Boolean).join(" · ") });
      const zz = z.zapata;
      const contorno = dz && zz && zz.B !== undefined && zz.L !== undefined ? contornoZapata(dz, zz as Zapata & { B: number; L: number }) : undefined;
      a_(z.pilar, {
        clave: z.pilar,
        pieza: z.pilar,
        parte: z.tipo,
        planta: z.planta,
        origen: z.origen === "sin-zapata" ? "sin-armado" : z.origen,
        ...(z.texto ? { texto: z.texto } : {}),
        cumple: z.cumple,
        aprovechamiento: z.aprovechamiento,
        ...(z.manda ? { manda: filaComun(z.manda) } : {}),
        fallan: fallan(filas),
        pendientes: z.pendientes.map((x) => (x.comb ? `${x.motivo} (${x.comb})` : x.motivo)),
        filas,
        armado: { tipo, ...(zz ? { armado: zz } : {}) },
        datos: d,
        geometria: {
          tipo,
          ...(dz ? { pilar: { cx: dz.cx * 1000, cy: (dz.circular ? dz.cx : dz.cy) * 1000, circular: dz.circular } } : {}),
          linderos: [...(zz?.linderos ?? [])],
          centradoras: [...(zz?.centradoras ?? [])],
          giro: dz?.giro ?? 0,
          ...(contorno ? { contorno } : {}),
          ...(zz?.tierras !== undefined ? { tierras: zz.tierras } : obra?.terreno?.tierras !== undefined ? { tierras: obra.terreno.tierras } : {}),
        },
      });
      for (const v of vigasDe.get(z.pilar) ?? []) {
        const filasV = (v.filas ?? []).map((f) => filaComun(f));
        const enProyecto = !!a?.vigasCimentacion?.[v.id];
        const dv: DatoFicha[] = [
          { nombre: "Tipo", valor: v.tipo === "centradora" ? `centradora de la zapata de ${v.de}` : "de atado" },
          { nombre: "Hormigón", valor: v.hormigon },
          { nombre: "Luz entre ejes", valor: v.luz, unidad: "m" },
          { nombre: "Luz entre caras de zapata", valor: v.libre, unidad: "m" },
        ];
        if (v.cortante !== undefined) dv.push({ nombre: "Cortante de cálculo", valor: v.cortante, unidad: "kN" });
        if (v.momento !== undefined) dv.push({ nombre: "Momento en la cara de la zapata", valor: v.momento, unidad: "kN·m" });
        dv.push(v.axil ? { nombre: `Axil de atado (${v.axil.comb}, base de ${v.axil.pilar})`, valor: v.axil.valor, unidad: "kN" } : { nombre: "Axil de atado", valor: "sin sismo: sólo sus mínimos" });
        const vg = v.viga;
        // Su despiece: un vano entre las dos zapatas, con el recubrimiento de la cimentación (sin sección, una provisional)
        const sv = vg?.b !== undefined && vg.h !== undefined ? { b: vg.b * 1000, h: vg.h * 1000 } : { b: ANCHO_PROVISIONAL * 1000, h: CANTO_PROVISIONAL * 1000 };
        const pv = porticoVigaCimentacion({ clave: `VC:${v.de}>${v.a}`, id: v.id, de: v.de, a: v.a, planta: v.planta, luz: v.luz, caras: v.caras, fuera: v.fuera, seccion: sv, fck: v.fck });
        a_(z.pilar, {
          clave: `VC:${v.de}>${v.a}`,
          pieza: v.id,
          objeto: idVigaCimentacion(v.id),
          parte: v.tipo === "centradora" ? `viga centradora ${v.de} → ${v.a}` : `viga de atado ${v.de} – ${v.a}`,
          planta: v.planta,
          ...(vg?.b !== undefined && vg.h !== undefined ? { seccion: `${numeroFijo(vg.b, 2)} × ${numeroFijo(vg.h, 2)}` } : {}),
          origen: v.origen === "sin-viga" ? "sin-armado" : v.origen,
          ...(v.texto ? { texto: v.texto } : {}),
          cumple: v.cumple,
          aprovechamiento: v.aprovechamiento,
          ...(v.manda ? { manda: filaComun(v.manda) } : {}),
          fallan: fallan(filasV),
          pendientes: v.pendientes.map((x) => x.motivo),
          filas: filasV,
          armado: { tipo: "vigasCimentacion", ...(vg ? { armado: vg } : {}), ...(enProyecto ? { id: v.id } : {}), de: v.de, a: v.a },
          datos: dv,
          geometria: { tipo: "vigasCimentacion", ...(vg?.b !== undefined && vg.h !== undefined ? { seccion: { b: vg.b * 1000, h: vg.h * 1000 } } : {}), luz: v.libre, apoyos: [v.de, v.a], clase: v.tipo, eje: v.eje, caras: v.caras, portico: { portico: pv, despiece: datosDespiece(pv, datosAtado(datos)) } },
        });
      }
    }
    return { valido: true, valor: { fichas, diagnosticos: r.diagnosticos } };
  }
  if (tipo === "encepados") {
    const suyos = ids.filter((id) => a?.encepados?.[id] || a?.encepadosCorridos?.[id]);
    if (!suyos.length) return { valido: true, valor: { fichas, diagnosticos: [] } };
    const r = yield* pasosEncepados(q, a, obra, { ids: suyos, filas: true });
    if (!r.valido) return r;
    const O = obraMicropilotes(obra);
    for (const e of r.valor.encepados) a_(e.pilar, fichaEncepado(q, e, O.datos.perforacion, a?.micropilote));
    for (const c of r.valor.corridos ?? []) a_(c.muro, fichaEncepadoCorrido(q, c, O.datos.perforacion, a?.micropilote));
    for (const v of r.valor.vigas ?? []) {
      // Con el encepado de su `de` (o de su `a`, si aquél va sobre zapata)
      const duena = a?.encepados?.[v.de] ? v.de : v.a;
      if (!suyos.includes(duena)) continue;
      const filas = (v.filas ?? []).map((f) => filaComun(f));
      const suManda = filas.find((f) => f.id === v.manda?.id);
      const vg = v.viga;
      const con = vg?.b !== undefined && vg.h !== undefined ? { b: vg.b * 1000, h: vg.h * 1000 } : undefined;
      const libre = Math.max(0, v.luz - v.caras[0] - v.caras[1]);
      const pv = porticoVigaCimentacion({ clave: `VC:${v.de}>${v.a}`, id: v.id, de: v.de, a: v.a, planta: v.planta, luz: v.luz, caras: v.caras, fuera: v.fuera, seccion: con ?? { b: ANCHO_PROVISIONAL * 1000, h: CANTO_PROVISIONAL * 1000 }, fck: v.fck });
      a_(duena, {
        clave: `VC:${v.de}>${v.a}`,
        pieza: v.id,
        objeto: idVigaCimentacion(v.id),
        parte: `viga de cimentación ${v.de}–${v.a}`,
        planta: v.planta,
        ...(con ? { seccion: `${numeroFijo(con.b / 1000, 2)} × ${numeroFijo(con.h / 1000, 2)}` } : {}),
        origen: v.origen === "sin-viga" ? "sin-armado" : v.origen,
        ...(v.texto ? { texto: v.texto } : {}),
        cumple: v.cumple,
        aprovechamiento: v.aprovechamiento,
        ...(suManda ? { manda: suManda } : {}),
        fallan: fallan(filas),
        pendientes: v.pendientes.map((x) => x.motivo),
        filas,
        armado: { tipo: "vigasCimentacion", ...(vg ? { armado: vg } : {}), id: v.id, de: v.de, a: v.a },
        datos: [
          { nombre: "Tipo", valor: v.momento ? "lleva el momento de lado de un encepado de dos" : "de atado" },
          { nombre: "Hormigón", valor: v.hormigon },
          { nombre: "Luz entre ejes", valor: v.luz, unidad: "m" },
          { nombre: "Luz entre caras", valor: libre, unidad: "m" },
          ...(v.cortante !== undefined ? [{ nombre: "Cortante de cálculo", valor: v.cortante, unidad: "kN" }] : []),
          ...(v.momento !== undefined ? [{ nombre: "Momento en la cara del encepado", valor: v.momento, unidad: "kN·m" }] : []),
          v.axil ? { nombre: `Axil de atado (${v.axil.comb}, base de ${v.axil.pilar})`, valor: v.axil.valor, unidad: "kN" } : { nombre: "Axil de atado", valor: "sin sismo: sólo sus mínimos" },
        ],
        geometria: { tipo: "vigasCimentacion", ...(con ? { seccion: con } : {}), luz: libre, apoyos: [v.de, v.a], clase: "atado", eje: v.eje, caras: v.caras, portico: { portico: pv, despiece: datosDespiece(pv, datosAtado(datos)) } },
      });
    }
    return { valido: true, valor: { fichas, diagnosticos: r.diagnosticos } };
  }
  if (tipo === "escaleras") {
    const r = comprobarEscaleras(q, a?.escaleras, datos, { ids, filas: true, ...(obra?.fabrica ? { fabrica: obra.fabrica } : {}), ...(obra?.incendio ? { incendio: true } : {}) });
    if (!r.valido) return r;
    const lugar = (f: FilaEscalera) => [f.franja && (f.franja === "rellano" ? "rellano" : `tramo ${f.franja}`), f.planta && `hasta ${f.planta}`, f.x !== undefined ? `a ${numeroFijo(f.x, 2)} m` : undefined].filter(Boolean).join(", ") || undefined;
    for (const x of r.valor.escaleras) {
      const c = q.escaleras.find((y) => y.escalera.id === x.escalera)!;
      const E = c.escalera;
      const filas = (x.filas ?? []).map((f) => filaComun(f, lugar(f)));
      const m = q.fisico.materiales.find((y) => y.id === E.material);
      const alto = Math.max(...c.pisos.map((y) => y.altura));
      a_(x.escalera, {
        clave: x.escalera,
        pieza: x.escalera,
        parte: `${x.desde} → ${x.hasta}`,
        planta: x.hasta,
        seccion: esLigera(E) ? E.material : `losa de ${numeroFijo(100 * E.canto, 0)} cm`,
        origen: x.origen,
        ...(x.texto ? { texto: x.texto } : {}),
        cumple: x.cumple,
        aprovechamiento: x.aprovechamiento,
        ...(x.manda ? { manda: filaComun(x.manda, lugar(x.manda)) } : {}),
        fallan: fallan(filas),
        pendientes: x.pendientes.map((y) => y.motivo),
        filas,
        armado: { tipo, ...(x.armado ? { armado: x.armado } : {}), ...(E.rellano?.en === "lados" ? { lados: true as const } : {}), ...(E.rellano?.apoyo === "viga" ? { viga: true as const } : {}) },
        datos: [
          { nombre: "Peldaños", valor: `${E.tabicas.join(" + ")} tabicas de ${numeroFijo((100 * alto) / E.tabicas.reduce((s, y) => s + y, 0), 1)} cm y huella de ${numeroFijo(100 * E.huella, 0)} cm` },
          ...(E.rellano ? [{ nombre: "El rellano apoya", valor: E.rellano.apoyo === "murete" ? `en un murete de ${numeroFijo(100 * E.rellano.espesor, 0)} cm` : E.rellano.apoyo === "muro" ? `en ${E.rellano.muros.join(", ")}` : E.rellano.apoyo === "pies" ? "en pies derechos" : `en una viga entre ${E.rellano.pilares.join(" y ")}` }] : []),
        ],
        hipotesis: esLigera(E) ? [`Carga el edificio con ${numeroFijo(E.peso!, 2)} kN/m² de peso propio, más su solado y su uso.`] : ["Se calcula aparte del edificio, por franjas de 1 m que apoyan sin empuje en los forjados y en el rellano. Su carga sí va en el edificio.", "Lleva el mismo armado en todas sus plantas."],
        geometria: { tipo, escalera: E, pisos: c.pisos.map((y) => ({ abajo: y.abajo, arriba: y.arriba, alto: y.altura, escalera: y.escalera, apoyo: apoyoArranque(q.fisico, y.escalera, y.abajo) })), fck: m?.tipo === "hormigon" ? m.fck : 25, fyk: datos?.fyk ?? DATOS_ARMADO.fyk },
      });
    }
    return { valido: true, valor: { fichas, diagnosticos: r.diagnosticos } };
  }
  if (tipo === "muros") {
    const r = yield* pasosMuros(q, a?.muros, datos, { ids, filas: true, ...soloIncendio(contextosDe(obra, a)), ...contextoFabrica(obra, a) });
    if (!r.valido) return r;
    const cotas = cotasPlantas(q.fisico.plantas);
    const lugarMuro = (f: { franja?: string; l?: number; cara?: string; valor?: string; limite?: string }) => [f.franja, f.l !== undefined ? `a ${numeroFijo(f.l, 2)} m` : undefined, f.cara ? `cara ${f.cara}` : undefined].filter(Boolean).join(" · ") || undefined;
    for (const m of r.valor.muros) {
      const filas = (m.filas ?? []).map((f) => filaComun(f, lugarMuro(f)));
      const al = alzadoMuro(q.fisico, m.muro);
      const kb = q.fisico.plantas.findIndex((x) => x.id === m.desde);
      const d: DatoFicha[] = [
        { nombre: "Espesor", valor: m.espesor, unidad: "m" },
        ...(m.fabrica
          ? [
              { nombre: "Resistencia característica (fk)", valor: m.fabrica.hipotesis.fk, unidad: "N/mm²" },
              { nombre: "Coeficiente de seguridad (γM)", valor: `${numeroFijo(m.fabrica.hipotesis.gamma, 1)} (control ${m.fabrica.hipotesis.control}, ejecución ${m.fabrica.hipotesis.ejecucion}); con sismo, ${numeroFijo(m.fabrica.hipotesis.gammaExtraordinaria, 1)}` },
              ...(m.fabrica.seccion ? [{ nombre: "Altura de cálculo", valor: m.fabrica.seccion.hd / 1000, unidad: "m" }, { nombre: "Excentricidad que manda", valor: m.fabrica.seccion.e, unidad: "mm" }] : []),
              { nombre: "Combinaciones de ELU", valor: m.combinaciones },
              { nombre: "Ventanas de 1 m comprobadas", valor: m.estaciones },
            ]
          : [
              { nombre: "Combinaciones de ELU", valor: m.combinaciones },
              { nombre: "Estaciones comprobadas", valor: m.estaciones },
            ]),
      ];
      if (m.pantalla) d.push({ nombre: "Pantalla frente al sismo", valor: `${m.pantalla.comprobada ? "sí" : "no"}${m.pantalla.comprobada === m.pantalla.automatica ? `. ${m.pantalla.motivo}` : `, por decisión suya (en automático, ${m.pantalla.automatica ? "sí" : "no"})`}` });
      if (m.motivo) d.push({ nombre: m.fabrica ? "Qué haría falta" : "Por qué no hay propuesta", valor: m.motivo });
      a_(m.muro, {
        clave: m.muro,
        pieza: m.muro,
        parte: `${m.desde} → ${m.hasta}`,
        planta: m.hasta,
        seccion: `e = ${numeroFijo(m.espesor * 100, 0)} cm`,
        origen: m.origen,
        ...(m.texto ? { texto: m.texto } : {}),
        cumple: m.cumple,
        aprovechamiento: m.aprovechamiento,
        ...(m.manda ? { manda: filaComun(m.manda, lugarMuro(m.manda)) } : {}),
        fallan: m.fallan,
        pendientes: m.pendientes.map((x) => x.motivo),
        ...(m.incendio ? { incendio: m.incendio } : {}),
        filas,
        armado: { tipo, ...(m.armado ? { armado: m.armado } : {}), ...(m.pantalla ? { pantalla: { automatica: m.pantalla.automatica, motivo: m.pantalla.motivo } } : {}) },
        datos: d,
        ...(m.fabrica ? { hipotesis: HIPOTESIS_FABRICA } : {}),
        geometria: {
          tipo,
          ...(m.fabrica ? { fabrica: { fk: m.fabrica.hipotesis.fk, ...(m.fabrica.seccion ? { seccion: m.fabrica.seccion } : {}) } } : {}),
          espesor: m.espesor,
          largo: al?.largo ?? 0,
          zBase: (kb >= 0 ? cotas[kb] : null) ?? 0,
          alto: al?.alto ?? 0,
          plantas: al?.plantas ?? [],
          tramos: (al?.tramos ?? []).map((t) => [t.s0, t.s1] as [number, number]),
          huecos: (al?.huecos ?? []).map((h) => ({ id: h.id, desde: h.desde, hasta: h.hasta, z0: h.z0, z1: h.z1 })),
        },
      });
    }
    return { valido: true, valor: { fichas, diagnosticos: r.diagnosticos } };
  }
  if (tipo === "pilares") {
    const r = yield* pasosPilares(q, a?.pilares, datos, { ids, filas: true, ...(a?.acero ? { acero: a.acero } : {}), ...contextosDe(obra, a) });
    if (!r.valido) return r;
    const circulares = new Set(q.fisico.secciones.filter((x) => "forma" in x && x.forma === "circular").map((x) => x.id));
    for (const p of r.valor.pilares)
      for (const t of p.tramos) {
        const filas = (t.filas ?? []).map((f) => filaComun(f, f.extremo));
        a_(p.pilar, {
          clave: `${p.pilar}/${t.planta}`,
          pieza: p.pilar,
          parte: `${t.plantaBase} → ${t.planta}`,
          planta: t.planta,
          seccion: t.seccion,
          origen: t.origen,
          ...(t.texto ? { texto: t.texto } : {}),
          cumple: t.cumple,
          aprovechamiento: t.aprovechamiento,
          ...(t.manda ? { manda: filaComun(t.manda, t.manda.extremo) } : {}),
          fallan: fallan(filas),
          pendientes: t.pendientes.map((x) => (x.demandas > 1 ? `${x.motivo} (${x.demandas} demandas)` : x.motivo)),
          filas,
          ...(t.incendio ? { incendio: t.incendio } : {}),
          armado: { tipo, ...(t.armado ? { armado: t.armado } : {}), ...(circulares.has(t.seccion) ? { circular: true as const } : {}) },
          datos: [{ nombre: "Combinaciones de ELU", valor: p.combinaciones }],
          geometria: { tipo, ...(medidas(q, t.seccion) ? { seccion: medidas(q, t.seccion)! } : {}), ...(t.libre !== undefined ? { libre: t.libre } : {}), ...(fckDe(q, t.seccion) !== undefined ? { solapes: solapesPilar(fckDe(q, t.seccion)!, datos) } : {}), ...(zonaSismoDe(q, t.seccion) !== undefined ? { zonaSismo: zonaSismoDe(q, t.seccion)! } : {}) },
        });
      }
    return { valido: true, valor: { fichas, diagnosticos: r.diagnosticos } };
  }
  if (tipo === "vigas") {
    const sonBarras = new Set((q.fisico.barras ?? []).map((x) => x.id));
    const sonPanos = new Set((q.fisico.panos ?? []).map((x) => x.id));
    const deViguetas = new Map(panosDeViguetas(q.fisico).map((x) => [x.pano.id, x]));
    const [deVigas, deBarras, dePanos] = [ids.filter((id) => !sonBarras.has(id) && !sonPanos.has(id)), ids.filter((id) => sonBarras.has(id)), ids.filter((id) => deViguetas.has(id))];
    const diagnosticos: Diagnostico[] = [];
    // MD2 y UN2: las viguetas de cada forjado, en una ficha: de cada comprobación, la peor de todas
    if (dePanos.length) {
      const rp = yield* pasosViguetas(q, { ids: dePanos, filas: true, ...(a?.acero ? { acero: a.acero } : {}), ...(a?.viguetas ? { armado: a.viguetas } : {}), ...(a?.chapas ? { chapas: a.chapas } : {}), ...(datos ? { datos } : {}), ...contextosDe(obra, a), ...(datos?.flechaActiva !== undefined ? { flechaActiva: datos.flechaActiva } : {}) });
      if (!rp.valido) return rp;
      diagnosticos.push(...rp.diagnosticos);
      for (const p of rp.valor.panos) {
        const lugar = (f: { vigueta: string; vano: number }) => (f.vigueta ? `${f.vigueta}${p.vanos > p.viguetas ? `, vano ${f.vano + 1}` : ""}` : undefined);
        const T = deViguetas.get(p.pano)!;
        const deHormigon = p.origen === "proyecto" || p.origen === "propuesto" || p.origen === "sin-armado";
        const filas = (p.filas ?? []).map((f) => filaComun(f, lugar(f)));
        a_(p.pano, {
          clave: `${p.pano}/viguetas`,
          pieza: p.pano,
          parte: p.chapa ? `chapa colaborante de ${p.planta}` : `viguetas de ${p.planta} (${p.viguetas})`,
          planta: p.planta,
          seccion: p.seccion,
          origen: p.origen,
          ...(p.texto ? { texto: p.texto } : {}),
          cumple: p.cumple,
          aprovechamiento: p.aprovechamiento,
          ...(p.manda ? { manda: filaComun(p.manda, lugar(p.manda)) } : {}),
          fallan: fallan(filas),
          pendientes: p.pendientes.map((x) => x.motivo),
          filas,
          ...(p.incendio ? { incendio: p.incendio } : {}),
          armado: p.chapa ? { tipo: "chapas", ...(p.chapa.armado ? { armado: p.chapa.armado } : {}) } : deHormigon ? { tipo: "viguetas", ...(p.armado ? { armado: p.armado } : {}) } : { tipo },
          datos: [
            ...(p.chapa
              ? [{ nombre: "Chapa", valor: p.seccion }]
              : [
                  { nombre: "Viguetas", valor: p.viguetas },
                  { nombre: "Intereje", valor: p.intereje, unidad: "m" },
                ]),
            { nombre: "Luz mayor", valor: p.luz, unidad: "m" },
            { nombre: "Combinaciones de ELU", valor: p.combinaciones },
          ],
          geometria: p.chapa ? { tipo: "chapas", h: 1000 * p.chapa.canto, perfil: p.chapa.perfil, espesor: p.chapa.espesor, ficha: fichaDeChapa(T.pano.chapa!)!, luz: p.luz } : deHormigon && T.seccion.forma === "T" ? { tipo: "viguetas", seccion: { bf: 1000 * T.seccion.bf, hf: 1000 * T.seccion.hf, bw: 1000 * T.seccion.bw, h: 1000 * T.seccion.h }, luz: p.luz } : { tipo, luz: p.luz, apoyos: [null, null] },
        });
      }
    }
    // AE: las barras, cada una entera (de nudo a nudo), con la forma de un vano
    if (deBarras.length) {
      const rb = yield* pasosBarras(q, { ids: deBarras, filas: true, ...(a?.acero ? { acero: a.acero } : {}), ...contextosDe(obra, a), ...(datos?.flechaActiva !== undefined ? { flechaActiva: datos.flechaActiva } : {}) });
      if (!rb.valido) return rb;
      diagnosticos.push(...rb.diagnosticos);
      const LUGAR: Record<string, string> = { base: "inicio", centro: "centro", cabeza: "fin" };
      for (const b of rb.valor.barras) {
        const filas = (b.filas ?? []).map((f) => filaComun(f, f.extremo ? LUGAR[f.extremo] : undefined));
        a_(b.barra, {
          clave: `${b.barra}/0`,
          pieza: b.barra,
          parte: b.plantas[0] === b.plantas[1] ? `barra en ${b.plantas[0]}` : `barra ${b.plantas[0]} → ${b.plantas[1]}`,
          seccion: b.seccion,
          origen: b.origen === "sin-comprobacion" ? "no-aplica" : b.origen,
          ...(b.texto ? { texto: b.texto } : {}),
          cumple: b.cumple,
          aprovechamiento: b.aprovechamiento,
          ...(b.manda ? { manda: filaComun(b.manda, b.manda.extremo ? LUGAR[b.manda.extremo] : undefined) } : {}),
          fallan: fallan(filas),
          pendientes: b.pendientes.map((x) => (x.demandas > 1 ? `${x.motivo} (${x.demandas} demandas)` : x.motivo)),
          filas,
          ...(b.incendio ? { incendio: b.incendio } : {}),
          armado: { tipo },
          datos: [
            { nombre: "Longitud", valor: b.longitud, unidad: "m" },
            { nombre: "Combinaciones de ELU", valor: b.combinaciones },
          ],
          ...(b.pandeo ? { hipotesis: [b.pandeo] } : {}),
          geometria: { tipo, luz: b.longitud, apoyos: [null, null] },
        });
      }
    }
    if (!deVigas.length) return { valido: true, valor: { fichas, diagnosticos } };
    const r = yield* pasosVigas(q, a?.vigas, datos, { ids: deVigas, filas: true, ...(a?.acero ? { acero: a.acero } : {}), ...contextosDe(obra, a) });
    if (!r.valido) return r;
    r.diagnosticos.unshift(...diagnosticos);
    for (const g of r.valor.vigas)
      for (const v of g.vanos) {
        const filas = (v.filas ?? []).map((f) => filaComun(f, f.zona));
        const apoyos = v.apoyos.map((x) => x ?? "libre").join(" – ");
        a_(g.viga, {
          clave: `${g.viga}/${v.vano}`,
          pieza: g.viga,
          parte: `vano ${v.vano + 1} · ${apoyos}`,
          tramo: [v.desde, v.hasta],
          seccion: g.seccion,
          origen: v.origen,
          ...(v.texto ? { texto: v.texto } : {}),
          cumple: v.cumple,
          aprovechamiento: v.aprovechamiento,
          ...(v.manda ? { manda: filaComun(v.manda, v.manda.zona) } : {}),
          fallan: fallan(filas),
          pendientes: v.pendientes.map((x) => (x.zona ? `${x.motivo} (${x.zona})` : x.motivo)),
          filas,
          ...(v.incendio ? { incendio: v.incendio } : {}),
          armado: { tipo, ...(v.armado ? { armado: v.armado } : {}) },
          datos: [
            { nombre: "Desde", valor: v.desde, unidad: "m" },
            { nombre: "Hasta", valor: v.hasta, unidad: "m" },
            { nombre: "Combinaciones de ELU", valor: g.combinaciones },
          ],
          geometria: { tipo, ...(rect(medidas(q, g.seccion)) ? { seccion: rect(medidas(q, g.seccion))! } : {}), luz: v.hasta - v.desde, apoyos: [v.apoyos[0] ?? null, v.apoyos[1] ?? null] },
        });
      }
    return { valido: true, valor: { fichas, diagnosticos: r.diagnosticos } };
  }
  if (tipo === "losas") {
    const r = yield* pasosLosas(q, a?.forjados, datos, { ids, filas: true, ...soloIncendio(contextosDe(obra, a)) });
    if (!r.valido) return r;
    const lugar = (f: { franja?: string; armadura?: string; armado: string }) => [f.franja, f.armadura ? NOMBRE_ARMADURA[f.armadura] : undefined, f.armado].filter(Boolean).join(" · ");
    for (const l of r.valor.losas) {
      const filas = (l.filas ?? []).map((f) => filaComun(f, lugar(f)));
      a_(l.losa, {
        clave: l.losa,
        pieza: l.losa,
        parte: l.tipo,
        planta: l.planta,
        origen: l.origen,
        ...(l.texto ? { texto: l.texto } : {}),
        cumple: l.cumple,
        aprovechamiento: l.aprovechamiento,
        ...(l.manda ? { manda: filaComun(l.manda, lugar(l.manda)) } : {}),
        fallan: l.fallan,
        pendientes: l.pendientes.map((x) => x.motivo),
        ...(l.incendio ? { incendio: l.incendio } : {}),
        filas,
        armado: { tipo, ...(l.armado ? { armado: l.armado } : {}), ...(l.tipo === "reticular" ? { reticular: true as const } : {}) },
        datos: [
          { nombre: "Combinaciones de ELU", valor: l.combinaciones },
          { nombre: "Estaciones comprobadas", valor: l.estaciones },
        ],
        geometria: geometriaLosa(q, l.losa),
      });
    }
    return { valido: true, valor: { fichas, diagnosticos: r.diagnosticos } };
  }
  const r = yield* pasosPunzonamientos(q, a?.forjados, a?.punzonamiento, datos, { ids, filas: true, ...(a?.placas ? { placas: a.placas } : {}) });
  if (!r.valido) return r;
  for (const p of r.valor.pilares) {
    const filas = (p.filas ?? []).map((f) => filaComun(f, `cara ${f.cara}`));
    const d: DatoFicha[] = [];
    if (p.posicion) d.push({ nombre: "Posición", valor: p.posicion });
    if (p.cara) d.push({ nombre: "Cara que manda", valor: p.cara });
    if (p.VEd !== undefined) d.push({ nombre: p.punta ? "VEd (lo que la losa deja en la punta del muro)" : p.vigasPlanas.length ? "VEd (lo que la losa y sus vigas planas pasan al pilar)" : "VEd (lo que la losa pasa al pilar)", valor: p.VEd, unidad: "kN" });
    if (p.porVigasPlanas !== undefined) d.push({ nombre: "De ella, por las vigas planas", valor: p.porVigasPlanas, unidad: "kN" });
    if (p.beta !== undefined) d.push({ nombre: "β", valor: p.beta });
    if (p.u1 !== undefined) d.push({ nombre: "u1 eficaz", valor: p.u1, unidad: "mm" });
    if (p.d !== undefined) d.push({ nombre: "d", valor: p.d, unidad: "mm" });
    if (p.sinArmadura !== null) d.push({ nombre: "vEd / vRd,c (sin armadura)", valor: p.sinArmadura });
    if (p.perimetros !== undefined) d.push({ nombre: "Perímetros de cercos", valor: p.perimetros });
    if (p.alcance !== undefined) d.push({ nombre: p.punta ? "Hasta, desde la cara del muro" : "Hasta, desde la cara del pilar", valor: p.alcance, unidad: "mm" });
    if (p.vigas.length) d.push({ nombre: "Vigas que le llegan", valor: p.vigas.join(", ") });
    a_(p.pilar, {
      clave: `${p.pilar}/${p.planta}`,
      pieza: p.pilar,
      parte: `${p.planta} · ${p.losa}${p.punta ? " · punta de muro" : ""}`,
      planta: p.planta,
      origen: p.origen,
      ...(p.texto ? { texto: p.texto } : {}),
      cumple: p.cumple,
      aprovechamiento: p.aprovechamiento,
      ...(p.manda ? { manda: filaComun(p.manda, `cara ${p.manda.cara}`) } : {}),
      fallan: p.fallan,
      pendientes: p.pendientes.map((x) => x.motivo),
      filas,
      armado: { tipo, ...(p.armadura || p.placa ? { armado: { ...p.armadura, ...(p.placa ? { placa: p.placa } : {}) } } : {}), ...(deAcero(q, p.pilar) ? { acero: true as const } : {}) },
      datos: d,
      geometria: { tipo, ...(p.porPlaca && p.placa ? { seccion: { b: p.placa.b, h: p.placa.a } } : seccionEnPlanta(q, p.pilar, p.planta) ? { seccion: seccionEnPlanta(q, p.pilar, p.planta)! } : {}), ...(p.d !== undefined ? { d: p.d } : {}), ...(p.perimetros !== undefined ? { perimetros: p.perimetros } : {}), ...(p.alcance !== undefined ? { alcance: p.alcance } : {}), ...(p.posicion ? { posicion: p.posicion } : {}), ...(p.punta ? { punta: p.punta } : {}) },
      ...(p.hipotesis ? { hipotesis: p.hipotesis } : {}),
    });
  }
  // Los que atraviesan la losa sin unión con ella ni vigas planas: no se comprueban, y se dice por qué
  for (const s of r.valor.sinUnion)
    a_(s.pilar, {
      clave: `${s.pilar}/${s.planta}`,
      pieza: s.pilar,
      parte: `${s.planta} · ${s.losa}${s.punta ? " · punta de muro" : ""}`,
      planta: s.planta,
      origen: "no-aplica",
      texto: "no se comprueba",
      cumple: true,
      aprovechamiento: null,
      fallan: 0,
      pendientes: [s.motivo],
      filas: [],
      armado: { tipo },
      datos: [...(s.vigas.length ? [{ nombre: "Dentro del ancho de", valor: s.vigas.join(", ") }] : []), { nombre: "d (para dibujar el perímetro)", valor: s.d, unidad: "mm" }],
      geometria: { tipo, ...(seccionEnPlanta(q, s.pilar, s.planta) ? { seccion: seccionEnPlanta(q, s.pilar, s.planta)! } : {}), d: s.d, posicion: "no se comprueba", ...(s.punta ? { punta: s.punta } : {}) },
      hipotesis: s.punta ? [] : [`El perímetro crítico se dibuja a puntos, a 2·d de la cara del pilar, sólo como referencia: d ≈ ${Math.round(s.d)} mm, el canto útil de la armadura superior de la losa junto al pilar (sin armado, el canto menos el recubrimiento y un Ø12).`],
    });
  // Cada pilar, de arriba abajo (el orden de las plantas)
  const orden = new Map(q.fisico.plantas.map((x, i) => [x.id, i]));
  for (const fs of fichas.values()) fs.sort((x, y) => (orden.get(x.planta ?? "") ?? 0) - (orden.get(y.planta ?? "") ?? 0));
  return { valido: true, valor: { fichas, diagnosticos: r.diagnosticos } };
}

/** Las fichas de unas piezas con las consultas dadas, sin la caché (`probarSeccion.ts`): la pasada `hecho` de `total`. */
export function* pasosFichas(q: Consultas, tipo: "pilares" | "vigas", ids: readonly string[], armado: ArmadoProyecto | undefined, datos: DatosArmado | undefined, oz: ObraZapatas, hecho: number, total: number): Generator<Paso, Resultado<FichaComprobacion[]>> {
  const g = pasosComprobar(q, tipo, ids, armado, datos, obraDePiezas(oz));
  for (;;) {
    const r = g.next();
    if (r.done) return r.value.valido ? { valido: true, valor: ids.flatMap((id) => (r.value as { valor: { fichas: Map<string, FichaComprobacion[]> } }).valor.fichas.get(id) ?? []).map((f) => conReglas(tipo, f)) } : r.value;
    yield { fase: "otras secciones", hecho, total, unidad: "secciones" };
  }
}

type AlDia = Resultado<{ fichas: FichaComprobacion[]; diagnosticos: Diagnostico[]; comprobadas: number }>;

/** Lo comprobado de un tipo con el armado dado, de la caché donde vale: las fichas de todas sus piezas, en el orden del modelo. */
export function alDia(s: Sesion | ComprobacionSuelta, tipo: TipoComprobacion, armado: ArmadoProyecto | undefined): AlDia {
  return agotar(pasosAlDia(s, tipo, armado));
}

/**
 * Lo que identifica una puesta al día: el tipo, el armado del que depende y los datos de armado de la
 * obra. Dos pedidos con la misma clave (la tabla y la planta de un tipo) comparten el trabajo
 * (`Atendedor`).
 */
export function claveAlDia(s: Sesion, tipo: TipoComprobacion, armado: ArmadoProyecto | undefined): string {
  const suyo = tipo === "pilares" ? [armado?.pilares, armado?.acero, armado?.madera, armado?.incendio] : tipo === "vigas" ? [armado?.vigas, armado?.viguetas, armado?.chapas, armado?.acero, armado?.madera, armado?.incendio] : tipo === "losas" ? [armado?.forjados, armado?.incendio] : tipo === "muros" ? [armado?.muros, armado?.incendio, armado?.fabrica] : tipo === "zapatas" ? [armado?.zapatas, armado?.vigasCimentacion, armado?.zapatasCombinadas, armado?.zapatasCorridas, armado?.muros] : tipo === "encepados" ? [armado?.encepados, armado?.encepadosCorridos, armado?.micropilote, armado?.vigasCimentacion, armado?.zapatas, armado?.muros] : [armado?.punzonamiento, armado?.placas, armado?.forjados];
  return `${tipo}|${texto(suyo)}|${obraClave(s, tipo)}`;
}

/** Las piezas de un tipo que habría que comprobar con ese armado (las demás están en la caché). */
export function faltanAlDia(s: Sesion, tipo: TipoComprobacion, armado: ArmadoProyecto | undefined): number {
  const q = s.q;
  return q ? faltanQ(q, tipo, armado, s.datosArmado, obraZapatasDe(s)) : 0;
}

function faltanQ(q: Consultas, tipo: TipoComprobacion, armado: ArmadoProyecto | undefined, datos: DatosArmado | undefined, oz: ObraZapatas): number {
  const cache = cacheDe(q)[tipo];
  const obra = obraClaveDe(datos, oz, tipo);
  return piezasDe(q, tipo).filter((id) => cache.piezas.get(id)?.con !== `${armadoDe(tipo, id, armado)}|${obra}`).length;
}

/**
 * `alDia`, por pasos: avisa tras cada pieza que comprueba. Los datos de armado de la obra son los de
 * la sesión al empezar; lo comprobado entra en la caché al acabar (si se deja a medias, quedan las
 * demandas de las piezas ya hechas, que es lo que más tarda).
 */
export function* pasosAlDia(s: Sesion | ComprobacionSuelta, tipo: TipoComprobacion, armado: ArmadoProyecto | undefined): Generator<Paso, AlDia> {
  const q = s.q;
  if (!q) return no("visor/sin-resultados", "No hay resultados de esta huella.");
  return yield* pasosAlDiaQ(q, tipo, armado, s.datosArmado, obraZapatasDe(s));
}

/** `pasosAlDia` con las consultas y los datos de la obra dados (la CLI, sin sesión; la misma caché). */
function* pasosAlDiaQ(q: Consultas, tipo: TipoComprobacion, armado: ArmadoProyecto | undefined, datos: DatosArmado | undefined, oz: ObraZapatas): Generator<Paso, AlDia> {
  const cache = cacheDe(q)[tipo];
  const ids = piezasDe(q, tipo);
  // Lo comprobado vale para su armado y para los datos de armado de la obra (cambian sin recalcular)
  const obra = obraClaveDe(datos, oz, tipo);
  const con = (id: string) => `${armadoDe(tipo, id, armado)}|${obra}`;
  const faltan = ids.filter((id) => cache.piezas.get(id)?.con !== con(id));
  let comprobadas = 0;
  if (faltan.length) {
    const r = yield* pasosComprobar(q, tipo, faltan, armado, datos, tipo === "zapatas" || tipo === "encepados" ? obraDeDatos(datos, oz) : obraDePiezas(oz));
    if (!r.valido) return r;
    for (const id of faltan) {
      const fichas = r.valor.fichas.get(id) ?? [];
      comprobadas += fichas.length;
      cache.piezas.set(id, { con: con(id), fichas });
    }
    // Los avisos que cuentan piezas («3 de 12 tramos sin armado») son de la llamada: se dan sólo los
    // de una llamada con todas; de una parcial, los demás que no estaban
    const cuenta = (d: Diagnostico) => d.codigo === "comprobacion/sin-armado" || d.codigo === "comprobacion/sin-zapata" || d.codigo === "comprobacion/zapatas-hormigon-por-defecto" || d.codigo === "comprobacion/zapatas-solapadas" || d.codigo === "comprobacion/sin-viga-cimentacion" || d.codigo === "comprobacion/zapatas-sin-atar" || CUENTAN_ENCEPADOS.has(d.codigo);
    if (faltan.length === ids.length) cache.diagnosticos = r.valor.diagnosticos;
    else {
      const vistos = new Set(cache.diagnosticos.map((d) => `${d.codigo}|${d.mensaje}`));
      cache.diagnosticos = [...cache.diagnosticos.filter((d) => !cuenta(d)), ...r.valor.diagnosticos.filter((d) => !cuenta(d) && !vistos.has(`${d.codigo}|${d.mensaje}`))];
    }
  }
  const fichas = ids.flatMap((id) => cache.piezas.get(id)?.fichas ?? []);
  // EP3: delante de los encepados, su micropilote (el de todos)
  if (tipo === "encepados" && fichas.length) fichas.unshift(fichaMicropilote(q, armado, obraDeDatos(datos, oz), datos, fichas));
  return { valido: true, valor: { fichas, diagnosticos: cache.diagnosticos, comprobadas } };
}

// ─── Para el informe de revisión (CO6) ──────────────────────────────────────────────────────────

/**
 * Si el proyecto da algún armado en barras o alguna zapata, tiene piezas de madera o muros de fábrica, o pide alguna resistencia
 * al fuego: sin ello, el informe no lleva las comprobaciones.
 */
export function conArmadoComprobable(a: ArmadoProyecto | undefined, f?: ModeloFisico, oz?: ObraZapatas): boolean {
  if (f?.materiales.some((m) => m.tipo === "madera") || (f && murosDeFabrica(f).size) || hayIncendio({ ...(oz?.incendio ? { obra: oz.incendio } : {}), ...(a?.incendio ? { piezas: a.incendio } : {}) })) return true;
  const algo = (x: object | undefined) => !!x && Object.keys(x).length > 0;
  return !!a && (algo(a.pilares) || algo(a.vigas) || algo(a.viguetas) || algo(a.chapas) || algo(a.escaleras) || algo(a.forjados) || algo(a.punzonamiento) || algo(a.zapatas) || algo(a.vigasCimentacion) || algo(a.zapatasCombinadas) || algo(a.muros) || algo(a.zapatasCorridas) || algo(a.encepados) || algo(a.encepadosCorridos));
}

/**
 * Lo que la revisión necesita comprobar aún (0: está todo en la caché de la pestaña Comprobación con
 * ese armado y esos datos).
 */
export function faltanInforme(q: Consultas, armado: ArmadoProyecto | undefined, datos: DatosArmado | undefined, oz: ObraZapatas): number {
  return TIPOS_COMPROBACION.reduce((n, t) => n + faltanQ(q, t, armado, datos, oz), 0);
}

/**
 * Las comprobaciones del armado para el informe de `fem revisar` y de la Revisión de la app: las de la
 * tabla de Comprobación (la misma caché, por `Consultas`), de todos los tipos, en el orden del modelo.
 * null si el proyecto no da armado (`conArmadoComprobable`). Por pasos: la app las lleva por turnos.
 */
export function* pasosInforme(q: Consultas, armado: ArmadoProyecto | undefined, datos: DatosArmado | undefined, oz: ObraZapatas): Generator<ProgresoTarea, ComprobacionesInforme | null> {
  if (!conArmadoComprobable(armado, q.fisico, oz)) return null;
  const tipos: ComprobacionesInforme["tipos"] = [];
  const avisos: string[] = [];
  for (const [k, tipo] of TIPOS_COMPROBACION.entries()) {
    const r = yield* deTipo(pasosAlDiaQ(q, tipo, armado, datos, oz), tipo, k + 1, TIPOS_COMPROBACION.length);
    // Lo que no se ha podido comprobar, como aviso (el resto del informe sale igual)
    if (!r.valido) {
      avisos.push(...r.diagnosticos.map((d) => d.mensaje));
      continue;
    }
    const parteDe = (f: FichaComprobacion) => ({
      parte: f.parte,
      pieza: f.pieza,
      origen: f.origen,
      ...(f.texto ? { texto: f.texto } : {}),
      cumple: f.cumple,
      aprovechamiento: f.aprovechamiento,
      ...(f.manda ? { manda: { descripcion: f.manda.descripcion, articulo: f.manda.articulo, ...(f.manda.comb ? { comb: f.manda.comb } : {}), ...(f.manda.lugar ? { lugar: f.manda.lugar } : {}) } } : {}),
      pendientes: f.pendientes,
      ...(f.incendio ? { incendio: f.incendio } : {}),
    });
    // CO5-j: las vigas de cimentación van con las zapatas en la tabla; en el informe, aparte; MU5: las corridas, también
    const deViga = (f: FichaComprobacion) => f.geometria.tipo === "vigasCimentacion";
    const deCorrida = (f: FichaComprobacion) => f.geometria.tipo === "zapataCorrida";
    // EP3: en los encepados, las vigas que les llegan van con ellos y el micropilote no es una pieza
    const partes = r.valor.fichas.filter((f) => (tipo === "encepados" ? f.clave !== PIEZA_MICROPILOTE : !deViga(f) && !deCorrida(f))).map(parteDe);
    if (partes.length) tipos.push({ tipo, partes });
    const corridas = r.valor.fichas.filter(deCorrida).map(parteDe);
    if (corridas.length) tipos.push({ tipo: "zapatasCorridas", partes: corridas });
    const vigas = r.valor.fichas.filter(deViga).map(parteDe);
    if (vigas.length && tipo !== "encepados") tipos.push({ tipo: "vigasCimentacion", partes: vigas });
    for (const d of r.valor.diagnosticos) if (d.severidad !== "info") avisos.push(d.mensaje);
  }
  return { tipos, avisos };
}

/** `pasosInforme`, de una vez (la CLI). */
export function comprobacionesInforme(q: Consultas, armado: ArmadoProyecto | undefined, datos: DatosArmado | undefined, oz: ObraZapatas): ComprobacionesInforme | null {
  for (const g = pasosInforme(q, armado, datos, oz); ; ) {
    const r = g.next();
    if (r.done) return r.value;
  }
}

/** El pórtico de una viga (pedido `portico`): sus apoyos y sus vanos a lo largo de él, y lo que su despiece necesita además del armado. */
export interface DatosPortico {
  portico: Portico;
  despiece: DatosDespiece;
}

export function datosPortico(s: Sesion, viga: string): Resultado<DatosPortico> {
  const q = s.q;
  if (!q) return no("visor/sin-resultados", "No hay resultados de esta huella.");
  const portico = porticoDe(q, viga);
  if (!portico) return no("visor/comprobacion", `No hay ninguna viga «${viga}» con vanos.`);
  return { valido: true, valor: { portico, despiece: datosDespiece(portico, s.datosArmado) } };
}

/** Un punto de una envolvente: la coordenada del dibujo (m) y el máximo y el mínimo de las combinaciones. */
export interface PuntoEsfuerzo {
  x: number;
  max: number;
  min: number;
}

/**
 * Las envolventes de ELU para dibujarlas con el armado (§8.14): por esfuerzo, sus tramos continuos
 * (se cortan en las zonas rígidas) en la coordenada del dibujo. En un pórtico, su x; en un tramo de
 * pilar, la altura desde la cara de su nudo de abajo. kN y kN·m.
 */
export interface DatosEsfuerzosArmado {
  esfuerzos: Partial<Record<Esfuerzo, PuntoEsfuerzo[][]>>;
  /** Qué combinaciones envuelven («ELU: 12 combinaciones»). */
  combinaciones: string;
  /** En un tramo de pilar: los pésimos de su pie y de su cabeza, cada uno con su combinación y sus [N, Vy, Vz, T, My, Mz] concomitantes. */
  ternas?: TramoEnvolvente;
  /** En un pórtico: los extremos de cada vano (por su clave, «V3/0») con su combinación y sus esfuerzos concomitantes. */
  vanos?: Record<string, Record<string, Extremo>>;
  /** En un pórtico: las vigas cuyo axil no tiene valor (van en un diafragma rígido, que se lo lleva). */
  axilSinValor?: string[];
}

const ELU = { tipo: "situaciones" as const, situaciones: [...SITUACIONES_ELU] };

/** Los puntos de una envolvente entre dos estaciones de su pieza, por tramos flexibles contiguos. */
function tramosEnvolvente(v: { envolvente: { s: number; max: number; min: number }[]; flexibles: [number, number][] }, desde: number, hasta: number): { s: number; max: number; min: number }[][] {
  const continuos: [number, number][] = [];
  for (const [a, b] of [...v.flexibles].sort((x, y) => x[0] - y[0])) {
    const u = continuos[continuos.length - 1];
    if (u && a - u[1] < 1e-9) u[1] = Math.max(u[1], b);
    else continuos.push([a, b]);
  }
  const r: { s: number; max: number; min: number }[][] = [];
  for (const [a, b] of continuos) {
    const [p, q] = [Math.max(a, desde), Math.min(b, hasta)];
    if (!(q > p + 1e-9)) continue;
    const ps = v.envolvente.filter((x) => x.s >= p - 1e-9 && x.s <= q + 1e-9);
    if (ps.length > 1) r.push(ps);
  }
  return r;
}

/** Las envolventes de My y Vz de las vigas de un pórtico, en su x y en su sentido (pedido `esfuerzos-portico`). */
export function esfuerzosPortico(s: Sesion, viga: string, eleccion: EleccionCombinaciones = ELU): Resultado<DatosEsfuerzosArmado> {
  const q = s.q;
  if (!q) return no("visor/sin-resultados", "No hay resultados de esta huella.");
  const p = porticoDe(q, viga);
  if (!p) return no("visor/comprobacion", `No hay ninguna viga «${viga}» con vanos.`);
  const esfuerzos: DatosEsfuerzosArmado["esfuerzos"] = {};
  let combinaciones = "";
  const vanos: Record<string, Record<string, Extremo>> = {};
  const axilSinValor = new Set<string>();
  for (const e of ["My", "Vz", "T", "N"] as const) {
    const tramos: PuntoEsfuerzo[][] = [];
    for (const v of p.vigas) {
      const d = datosViga(s, v.id, e, eleccion);
      if (!d.valido) return d;
      combinaciones = d.valor.combinaciones.descripcion;
      if (d.valor.axilSinValor) axilSinValor.add(v.id);
      d.valor.vanos.forEach((x, i) => (vanos[`${v.id}/${i}`] = x.extremos));
      for (const t of tramosEnvolvente(d.valor, -Infinity, Infinity)) {
        // Una viga dibujada al revés: su s va de derecha a izquierda, y su cortante y su torsor cambian de signo
        const cambia = e === "Vz" || e === "T";
        const ps = t.map((x): PuntoEsfuerzo => (v.invertida ? { x: v.x[1] - x.s, max: cambia ? -x.min : x.max, min: cambia ? -x.max : x.min } : { x: v.x[0] + x.s, max: x.max, min: x.min }));
        tramos.push(v.invertida ? ps.reverse() : ps);
      }
    }
    esfuerzos[e] = tramos.sort((a, b) => a[0]!.x - b[0]!.x);
  }
  return { valido: true, valor: { esfuerzos, combinaciones, vanos, ...(axilSinValor.size ? { axilSinValor: [...axilSinValor] } : {}) } };
}

/** Las envolventes de N, My, Mz, Vy y Vz de un tramo de pilar (el de la cabeza en `planta`), desde la cara de su nudo de abajo (pedido `esfuerzos-pilar`). */
export function esfuerzosTramoPilar(s: Sesion, pilar: string, planta: string): Resultado<DatosEsfuerzosArmado> {
  const q = s.q;
  if (!q) return no("visor/sin-resultados", "No hay resultados de esta huella.");
  const ts = q.pilar(pilar);
  if (!ts.valido) return ts;
  const t = ts.valor.find((x) => x.planta === planta);
  if (!t) return no("visor/comprobacion", `${pilar} no tiene ningún tramo con la cabeza en ${planta}.`);
  const esfuerzos: DatosEsfuerzosArmado["esfuerzos"] = {};
  let combinaciones = "";
  for (const e of ["N", "My", "Mz", "Vz", "Vy"] as const) {
    const d = datosViga(s, pilar, e, ELU);
    if (!d.valido) return d;
    combinaciones = d.valor.combinaciones.descripcion;
    esfuerzos[e] = tramosEnvolvente(d.valor, t.base.s, t.cabeza.s).map((ps) => ps.map((x) => ({ x: x.s - t.base.s, max: x.max, min: x.min })));
  }
  // De qué combinación sale cada pésimo: las ternas del tramo (las de `fem consultar pieza`)
  const conj = s.conjunto(ELU, "esfuerzos");
  const filas = conj.valido ? filasPilarQ(q, conj.valor, pilar) : null;
  const ternas = filas?.valido ? filas.valor.find((x) => x.planta === planta)?.tramo : undefined;
  return { valido: true, valor: { esfuerzos, combinaciones, ...(ternas ? { ternas } : {}) } };
}

export const sinFilas = ({ filas: _f, armado: _a, datos: _d, geometria: _g, recubrimiento: _r, hipotesis: _h, ...p }: FichaComprobacion): ParteComprobada => p;

/** La tabla de un tipo de pieza (pedido `comprobaciones`). */
export function datosComprobaciones(s: Sesion, tipo: TipoComprobacion, armado: ArmadoProyecto | undefined): Resultado<DatosComprobaciones> {
  const r = alDia(s, tipo, armado);
  if (!r.valido) return r;
  const partes = r.valor.fichas.map(sinFilas);
  const sinArmado = partes.filter((p) => p.origen === "sin-armado" && p.clave !== PIEZA_MICROPILOTE).length;
  const diagnosticos = [...r.valor.diagnosticos.filter((d) => d.codigo !== "comprobacion/sin-armado" && !CUENTAN_ENCEPADOS.has(d.codigo)), ...(tipo === "zapatas" ? diagnosticosZapatas(s, r.valor.fichas, armado) : tipo === "encepados" ? diagnosticosEncepados(s, r.valor.fichas, armado) : [])];
  // El micropilote de la obra no es un encepado: no cuenta
  const comprobadas = partes.filter((p) => p.origen !== "no-aplica" && p.clave !== PIEZA_MICROPILOTE);
  return {
    valido: true,
    valor: {
      tipo,
      partes,
      resumen: { piezas: new Set(comprobadas.map((p) => p.pieza)).size, partes: comprobadas.length, cumplen: comprobadas.filter((p) => p.cumple).length, noCumplen: comprobadas.filter((p) => !p.cumple).length, sinArmado, noAplica: partes.filter((p) => p.origen === "no-aplica").length },
      datos: { ...DATOS_ARMADO, ...s.datosArmado },
      diagnosticos,
      comprobadas: r.valor.comprobadas,
      ...(tipo === "vigas" && s.q ? { porticos: porticosNumerados(s.q, s.proyecto.modelo).map(({ planta, numero, portico: p }): PorticoObra => ({ nombre: p.nombre, planta, numero, vigas: p.vigas.map((v) => v.id) })) } : {}),
    },
  };
}

/**
 * CO5: los avisos de las zapatas que cuentan todas (lo que `comprobarZapatas` dice de las que comprueba
 * de una vez), rehechos con todas las de la tabla: tras cambiar una, sólo se vuelve a comprobar ésa.
 */
function diagnosticosZapatas(s: Sesion, fichas: readonly FichaComprobacion[], armado: ArmadoProyecto | undefined): Diagnostico[] {
  const r: Diagnostico[] = [];
  const o = obraZapatasDe(s);
  const materiales = new Map(s.proyecto.modelo.materiales.map((m) => [m.id, m]));
  const deHormigon = (id: string | undefined) => id !== undefined && materiales.get(id)?.tipo === "hormigon";
  const todas = fichas;
  fichas = todas.filter((f) => f.geometria.tipo === "zapatas");
  const porDefecto = fichas.filter((f) => !deHormigon(armado?.zapatas?.[f.pieza]?.material ?? o.hormigon)).length;
  if (porDefecto) r.push({ codigo: "comprobacion/zapatas-hormigon-por-defecto", severidad: "aviso", mensaje: `${porDefecto} zapata${porDefecto > 1 ? "s van" : " va"} con HA-25: no tienen hormigón propio ni de la obra (obra.materiales.zapatas).` });
  const sin = fichas.filter((f) => f.origen === "sin-armado").length;
  if (sin) r.push({ codigo: "comprobacion/sin-zapata", severidad: "aviso", mensaje: `${sin} de los ${fichas.length} pilares con zapata no la tienen en el proyecto, o le faltan sus dimensiones o su parrilla (armado.zapatas): no se comprueban. «fem armar» las propone.` });
  // CO5-j: las vigas de cimentación sin sección o sin armado, y el atado con sismo (NCSE-02 §4.3.2)
  const sinViga = todas.filter((f) => f.geometria.tipo === "vigasCimentacion" && f.origen === "sin-armado");
  if (sinViga.length)
    r.push({ codigo: "comprobacion/sin-viga-cimentacion", severidad: "aviso", mensaje: `${sinViga.length === 1 ? "Una viga de cimentación no tiene" : `${sinViga.length} vigas de cimentación no tienen`} sección o armado (${sinViga.map((f) => f.pieza).join(", ")}): no se comprueban. «Proponer armado» las propone.`, ids: sinViga.map((f) => f.objeto ?? f.pieza) });
  const atado = s.q ? diagnosticoAtado(s.q, armado?.zapatas, armado?.vigasCimentacion, new Set(idsEnEncepado(armado))) : null;
  if (atado) r.push(atado);
  // Dos zapatas que se pisan: no son aisladas
  const contornos = todas.flatMap((f) => ((f.geometria.tipo === "zapatas" || f.geometria.tipo === "zapataCombinada") && f.geometria.contorno ? [{ pilar: f.pieza, c: f.geometria.contorno }] : []));
  const caja = (c: readonly Vec2[]) => [Math.min(...c.map((p) => p[0])), Math.min(...c.map((p) => p[1])), Math.max(...c.map((p) => p[0])), Math.max(...c.map((p) => p[1]))] as const;
  const solapadas: string[][] = [];
  for (let i = 0; i < contornos.length; i++)
    for (let j = i + 1; j < contornos.length; j++) {
      const [a, b] = [caja(contornos[i]!.c), caja(contornos[j]!.c)];
      if (a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1]) continue;
      if (momentosInterseccion({ contorno: contornos[i]!.c, huecos: [] }, contornos[j]!.c).A > 1e-6) solapadas.push([contornos[i]!.pilar, contornos[j]!.pilar]);
    }
  if (solapadas.length) r.push({ codigo: "comprobacion/zapatas-solapadas", severidad: "aviso", mensaje: `Se pisan las zapatas de ${solapadas.map((p) => p.join(" y ")).join("; ")}: no son aisladas. Si sus pilares están alineados, únelas en una zapata combinada («Unir» en Modelo, o «Proponer armado», que las une); si no, hace falta una losa.`, ids: [...new Set(solapadas.flat())] });
  return r;
}

/** EP3: los avisos que cuentan encepados: salen de todas las fichas (`diagnosticosEncepados`), no de cada llamada. */
const CUENTAN_ENCEPADOS = new Set(["comprobacion/encepados-hormigon-por-defecto", "comprobacion/encepados-solapados", "comprobacion/encepados-sin-atar", "comprobacion/encepados-corridos-empuje"]);

/** EP3: los avisos de todos los encepados, desde sus fichas (como `diagnosticosZapatas`). */
function diagnosticosEncepados(s: Sesion, fichas: readonly FichaComprobacion[], armado: ArmadoProyecto | undefined): Diagnostico[] {
  if (!s.q || (!armado?.encepados && !armado?.encepadosCorridos)) return [];
  const suyos = fichas.filter((f) => f.geometria.tipo === "encepado");
  const empuje = avisoEmpujeCorridos(fichas.flatMap((f) => (f.armado.tipo === "encepadoCorrido" && f.origen !== "sin-armado" && f.manda?.id === "horizontal" && !f.armado.armado?.solera ? [f.armado.muro] : [])));
  return [...(empuje ? [empuje] : []), ...avisosConjunto(s.q, armado, obraDeDatos(s.datosArmado, obraZapatasDe(s)), suyos.map((f) => ({ pilar: f.pieza, ...(f.geometria.tipo === "encepado" && f.geometria.contorno ? { contorno: f.geometria.contorno as [number, number][] } : {}) })))];
}

/** Las comprobaciones que dependen de los esfuerzos, de cada tipo (`AGOTAMIENTO` de su módulo); las demás son reglas de armado. */
const DE_ESFUERZOS: Record<TipoComprobacion, readonly RegExp[]> = {
  pilares: [AG_PILARES],
  vigas: [AG_VIGAS, /\/sup-empotramiento$/],
  losas: [AG_LOSAS],
  punzonamiento: [AG_PUNZONAMIENTO],
  muros: [AG_MUROS, /^dintel\/.*\/(tirante-|biela$|cercos$|anclaje-)/],
  escaleras: [/\/(bending|shear|cracking)$/, /^losa\/(sujeta|sismo-|flecha-)/, /^murete\/compresion\//],
  zapatas: [AG_ZAPATAS, AG_CORRIDAS, AG_VIGAS, /^deslizamiento-giro$/],
  encepados: [/^(micropilote-|horizontal$|momento-lado$|strut-|node-column$|tie-steel|anchorage|top-steel|stirrups-v|traccion-|largo-|arranque-muro$)/, AG_VIGAS],
};
const conReglas = (tipo: TipoComprobacion, f: FichaComprobacion): FichaComprobacion => ({
  ...f,
  // Un muro de fábrica no lleva armado: ninguna de sus filas es una regla de armado
  filas: f.filas.map((x) => (x.informativa || x.incendio || f.origen === "fabrica" || DE_ESFUERZOS[tipo].some((r) => r.test(x.id)) || (tipo === "escaleras" && AG_VIGAS.test(x.id.replace(/^viga\//, ""))) ? x : { ...x, regla: true as const })),
});

/** La ficha de una parte (pedido `comprobacion`): todas sus filas. */
export function datosComprobacion(s: Sesion | ComprobacionSuelta, tipo: TipoComprobacion, clave: string, armado: ArmadoProyecto | undefined): Resultado<FichaComprobacion> {
  const r = alDia(s, tipo, armado);
  if (!r.valido) return r;
  const guardada = r.valor.fichas.find((x) => x.clave === clave);
  if (!guardada) return no("visor/comprobacion", `No hay ninguna comprobación «${clave}» en ${tipo}.`);
  const f = conReglas(tipo, guardada);
  // §16: el despiece de un muro, con la zapata corrida que tenga ahora (la ficha guardada no depende de ella)
  if (f.geometria.tipo === "muros" && s.q) {
    const dm = datosDespieceMuro(s.q.fisico, f.clave, armado?.zapatasCorridas, s.datosArmado);
    return { valido: true, valor: dm ? { ...f, geometria: { ...f.geometria, despiece: dm } } : f };
  }
  return { valido: true, valor: f };
}

/** Con qué del armado de la obra se comprueban las zapatas, además de ellas. */
const conQueZapatas = (a: ArmadoProyecto | undefined): OpcionesZapatas => ({
  ...(idsEnEncepado(a).length ? { enEncepado: idsEnEncepado(a) } : {}),
  ...(a?.vigasCimentacion ? { vigas: a.vigasCimentacion } : {}),
  ...(a?.zapatasCombinadas ? { combinadas: a.zapatasCombinadas } : {}),
  ...(a?.zapatasCorridas ? { corridas: a.zapatasCorridas } : {}),
  ...(a?.muros ? { armadoMuros: a.muros } : {}),
});

/** JU: qué fila de una ficha se justifica. */
export type FilaPedida = Pick<FilaModulo, "id" | "lugar" | "s" | "comb" | "trozo"> & { /** Entre varias iguales en lo demás (las reglas de armado de una losa, una por sección): la de este aprovechamiento. */ aprovechamiento?: number | null };

/** JU: de dónde sale una comprobación (`comprobaciones/justificar/`), con lo solicitado por hipótesis y su desarrollo. */
export interface DatosJustificacion extends Justificacion {
  clave: string;
  fila: FilaModulo;
}

export function datosJustificacion(s: Sesion | ComprobacionSuelta, tipo: TipoComprobacion, clave: string, pedida: FilaPedida, armado: ArmadoProyecto | undefined): Resultado<DatosJustificacion> {
  const f = datosComprobacion(s, tipo, clave, armado);
  if (!f.valido) return f;
  const iguales = f.valor.filas.filter((x) => x.id === pedida.id && x.lugar === pedida.lugar && x.s === pedida.s && x.comb === pedida.comb && x.trozo === pedida.trozo);
  const fila = iguales.find((x) => x.aprovechamiento === pedida.aprovechamiento) ?? iguales[0];
  if (!s.q || !fila) return no("visor/justificacion", "Esa comprobación ha cambiado: vuelva a elegirla.");
  const { pieza } = f.valor;
  const con = (j: Justificacion): Resultado<DatosJustificacion> => ({ valido: true, valor: { ...j, clave, fila } });
  if (fila.incendio) {
    const r = justificarIncendio(s.q, pieza, f.valor.planta, fila);
    return r.valido ? con(r.valor) : r;
  }
  const madera = contextosDe(obraDeDatos(s.datosArmado, obraZapatasDe(s)), armado).madera;
  const piezas = { ...(armado?.acero ? { acero: armado.acero } : {}), ...(madera ? { madera } : {}) };
  if (tipo === "vigas" && s.q.fisico.vigas?.some((v) => v.id === pieza)) {
    const a = f.valor.armado;
    const vano = Number(clave.slice(pieza.length + 1));
    const r = a.tipo === "vigas" && a.armado ? justificarViga(s.q, pieza, vano, fila, a.armado, s.datosArmado) : justificarVigaPerfil(s.q, pieza, vano, fila, s.datosArmado, piezas);
    return r.valido ? con(r.valor) : r;
  }
  if (tipo === "vigas" && s.q.fisico.barras?.some((x) => x.id === pieza)) {
    const r = justificarBarra(s.q, pieza, fila, s.datosArmado, piezas);
    return r.valido ? con(r.valor) : r;
  }
  if (tipo === "vigas") {
    // Las viguetas y las chapas: con el armado de su ficha, que puede ser el propuesto
    const datos = s.datosArmado;
    const r = justificarPano(s.q, pieza, fila, { ...piezas, ...(armado?.viguetas ? { armado: armado.viguetas } : {}), ...(armado?.chapas ? { chapas: armado.chapas } : {}), ...(datos ? { datos } : {}), ...(datos?.flechaActiva !== undefined ? { flechaActiva: datos.flechaActiva } : {}) });
    return r.valido ? con(r.valor) : r;
  }
  if (tipo === "pilares") {
    const a = f.valor.armado;
    const r = justificarPilar(s.q, pieza, f.valor.planta!, { ...fila, ...(fila.lugar ? { extremo: fila.lugar } : {}) }, f.valor.origen !== "acero" && f.valor.origen !== "madera" && a.tipo === "pilares" ? a.armado : undefined, s.datosArmado, piezas);
    return r.valido ? con(r.valor) : r;
  }
  if (tipo === "punzonamiento") {
    const planta = f.valor.planta!;
    const r = justificarPunzonamiento(s.q, pieza, planta, fila, armado?.forjados, armado?.punzonamiento?.[pieza]?.[planta], armado?.placas?.[pieza]?.[planta], s.datosArmado);
    return r.valido ? con(r.valor) : r;
  }
  if (tipo === "losas") {
    const r = justificarLosa(s.q, pieza, f.valor.filas.indexOf(fila), fila, armado?.forjados?.[pieza], s.datosArmado);
    return r.valido ? con(r.valor) : r;
  }
  if (tipo === "muros") {
    const r = justificarMuro(s.q, pieza, f.valor.filas.indexOf(fila), fila, armado?.muros?.[pieza], s.datosArmado, contextoFabrica(obraDeDatos(s.datosArmado, obraZapatasDe(s)), armado).fabrica);
    return r.valido ? con(r.valor) : r;
  }
  if (tipo === "zapatas" && f.valor.armado.tipo === "zapatas") {
    const r = justificarZapata(s.q, pieza, fila, armado?.zapatas, obraDeDatos(s.datosArmado, obraZapatasDe(s)), conQueZapatas(armado));
    return r.valido ? con(r.valor) : r;
  }
  if (tipo === "zapatas") {
    const [suyo, obra, op] = [f.valor.armado, obraDeDatos(s.datosArmado, obraZapatasDe(s)), conQueZapatas(armado)];
    const r =
      suyo.tipo === "zapataCombinada" ? justificarCombinada(s.q, suyo.id, fila, armado?.zapatas, obra, op)
      : suyo.tipo === "vigasCimentacion" ? justificarVigaCimentacion(s.q, suyo.de, suyo.a, fila, armado?.zapatas, obra, op)
      : suyo.tipo === "zapataCorrida" ? justificarCorrida(s.q, suyo.muro, fila, armado?.zapatas, obra, op)
      : null;
    if (r) return r.valido ? con(r.valor) : r;
  }
  if (tipo === "escaleras") {
    const r = justificarEscalera(s.q, pieza, fila, armado?.escaleras, s.datosArmado, contextoFabrica(obraDeDatos(s.datosArmado, obraZapatasDe(s)), armado).fabrica?.obra);
    return r.valido ? con(r.valor) : r;
  }
  if (tipo === "encepados" && f.valor.armado.tipo === "micropilote") {
    // Sus filas son las peores de los encepados de la obra (`fichaMicropilote`): se justifican en el suyo
    const r = alDia(s, tipo, armado);
    if (!r.valido) return r;
    for (const x of r.valor.fichas.filter(esDeEncepado)) {
      const suya = x.filas.find((y) => y.id === fila.id && y.comb === fila.comb && y.s === fila.s && y.aprovechamiento === fila.aprovechamiento && [x.parte ?? `encepado de ${x.pieza}`, y.lugar].filter(Boolean).join(" · ") === fila.lugar);
      if (!suya) continue;
      const j = datosJustificacion(s, tipo, x.clave, suya, armado);
      return j.valido ? { valido: true, valor: { ...j.valor, clave, fila } } : j;
    }
  }
  if (tipo === "encepados") {
    const [suyo, obra] = [f.valor.armado, obraDeDatos(s.datosArmado, obraZapatasDe(s))];
    const r =
      suyo.tipo === "encepado" ? justificarEncepado(s.q, pieza, [pieza], fila, armado, obra)
      : suyo.tipo === "encepadoCorrido" ? justificarEncepado(s.q, suyo.muro, [suyo.muro], fila, armado, obra)
      : suyo.tipo === "vigasCimentacion" && suyo.id ? justificarEncepado(s.q, suyo.id, [suyo.de, suyo.a], fila, armado, obra)
      : null;
    if (r) return r.valido ? con(r.valor) : r;
  }
  return con({ bloques: [], sinDesarrollo: true });
}

// ─── Proponer ───────────────────────────────────────────────────────────────────────────────────

export interface PedidoArmar {
  tipos: readonly TipoComprobacion[];
  armado?: ArmadoProyecto;
  /** Los datos de armado de la obra con los que se propone (`Sesion.datosArmado`); sin ellos, los de la sesión. */
  datos?: DatosArmado;
  /** CO5: el terreno y el hormigón de las zapatas de la obra (`obraZapatasDe`); sin ellos, los de la sesión. */
  obraZapatas?: ObraZapatas;
  /** Sólo estas piezas (pilares, vigas o losas; el punzonamiento, el de esos pilares). */
  ids?: readonly string[];
  /**
   * Sólo lo que no tiene armado en el proyecto. En el punzonamiento (CO6-b), sólo las uniones sin
   * armadura de punzonamiento escrita: en ellas se propone la que haga falta, o ninguna; la escrita
   * se conserva aunque ya no hiciera falta o no bastara.
   */
  soloSinArmado?: boolean;
  /** CO5-j, en las zapatas: sólo la viga de cimentación entre estos dos pilares (las zapatas no se tocan). */
  viga?: readonly [string, string];
}

export interface DatosArmar {
  /** El armado del proyecto con lo propuesto: lo que se le da a la operación `armado`. */
  armado: ArmadoProyecto;
  /** Por tipo, lo propuesto y lo que se queda sin propuesta. */
  resumen: Partial<Record<TipoComprobacion, { partes: number; propuestas: number; sinPropuesta: number; conservadas?: number }>>;
  sinPropuesta: { tipo: TipoComprobacion; clave: string; motivo: string }[];
  diagnosticos: Diagnostico[];
}

/** Por dónde va una tarea larga del worker (una propuesta de armado, una tabla de comprobaciones): lo que se le dice a la app. */
export interface ProgresoTarea extends Paso {
  /** Qué se arma o se comprueba. */
  tipo: TipoComprobacion;
  /** En una propuesta de varios tipos: por cuál va (desde 1) y cuántos son. */
  parte?: number;
  partes?: number;
  /** Al acabar un tipo de una propuesta: el armado del proyecto con lo propuesto hasta ahí (ya comprobado: sus tablas salen al momento). */
  parcial?: ArmadoProyecto;
}

/** Los pasos de una comprobación, con su tipo. */
export function* deTipo<T>(g: Generator<Paso, T>, tipo: TipoComprobacion, parte?: number, partes?: number, fase?: string): Generator<ProgresoTarea, T> {
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
    yield { ...r.value, ...(fase ? { fase } : {}), tipo, ...(parte !== undefined ? { parte, partes: partes! } : {}) };
  }
}

/**
 * El armado que proponen las tablas (pedido `armar`), como `fem armar`: los pilares con sus reglas de
 * obra, las vigas, las losas y, con el armado de las losas que queda (el propuesto), el punzonamiento.
 * No escribe nada: la app lo aplica con la operación `armado`.
 */
export function datosArmar(s: Sesion, p: PedidoArmar): Resultado<DatosArmar> {
  return agotar(pasosArmar(s, p));
}

/**
 * `datosArmar`, por pasos: avisa tras cada pieza y, al acabar cada tipo, da el armado con lo propuesto
 * hasta ahí (`parcial`), ya comprobado (su tabla y su planta quedan en la caché: con ese armado salen
 * al momento).
 */
export function* pasosArmar(s: Sesion, p: PedidoArmar): Generator<ProgresoTarea, Resultado<DatosArmar>> {
  const q = s.q;
  if (!q) return no("visor/sin-resultados", "No hay resultados de esta huella.");
  const datos = s.datosArmado;
  const previo = p.armado;
  const armado: ArmadoProyecto = { ...previo };
  const resumen: DatosArmar["resumen"] = {};
  const sinPropuesta: DatosArmar["sinPropuesta"] = [];
  const diagnosticos: Diagnostico[] = [];
  const con = new Set(p.tipos);
  const de = (tipo: TipoComprobacion) => {
    const todas = new Set(piezasDe(q, tipo));
    // ZC: una combinada del proyecto, por su id, con las zapatas
    if (tipo === "zapatas") for (const id of Object.keys(previo?.zapatasCombinadas ?? {})) todas.add(id);
    // EP3: los pilares con encepado no llevan zapata; y en los encepados, sólo ellos (y su micropilote)
    if (tipo === "zapatas") for (const id of idsEnEncepado(previo)) todas.delete(id);
    if (tipo === "encepados") {
      for (const id of [...todas]) if (!previo?.encepados?.[id] && !previo?.encepadosCorridos?.[id]) todas.delete(id);
      if (todas.size) todas.add(PIEZA_MICROPILOTE);
    }
    return p.ids?.length ? p.ids.filter((id) => todas.has(id)) : [...todas];
  };
  const solo = p.soloSinArmado ? { soloSinArmado: true } : {};
  const anotar = (tipo: TipoComprobacion, partes: { clave: string; origen: string; pendientes: string[] }[]) => {
    const mias = partes.filter((x) => x.origen === "propuesto" || x.origen === "sin-armado");
    const sin = mias.filter((x) => x.origen === "sin-armado");
    const conservadas = partes.filter((x) => x.origen === "proyecto").length;
    // (un muro de fábrica no lleva armado: no cuenta)
    resumen[tipo] = { partes: partes.filter((x) => tipo !== "muros" || x.origen !== "fabrica").length, propuestas: mias.length - sin.length, sinPropuesta: sin.length, ...(conservadas ? { conservadas } : {}) };
    for (const x of sin) sinPropuesta.push({ tipo, clave: x.clave, motivo: x.pendientes[0] ?? "sin propuesta" });
  };
  // Los tipos que se arman, en su orden (el punzonamiento, con el armado de las losas ya propuesto)
  const orden = TIPOS_COMPROBACION.filter((t) => con.has(t) && de(t).length > 0);
  const partes = orden.length;
  /** Los bloques vacíos no se escriben. */
  const limpio = (a: ArmadoProyecto): ArmadoProyecto => {
    const r = { ...a };
    for (const k of ["pilares", "vigas", "viguetas", "chapas", "forjados", "punzonamiento", "placas", "muros", "escaleras", "zapatas", "vigasCimentacion", "zapatasCombinadas", "zapatasCorridas", "encepados", "encepadosCorridos"] as const) if (r[k] && !Object.keys(r[k]!).length) delete r[k];
    return r;
  };
  /**
   * Acabado un tipo: lo propuesto se comprueba (queda en la caché) y se da el armado hasta ahí. Con una
   * copia sin objetos compartidos: lo propuesto reutiliza las entradas de las tablas (la armadura
   * inferior y la superior de un apoyo, el mismo objeto «3Ø12»), y las fichas que quedan en la caché
   * llevan su armado: en el formulario, escribir en una armadura cambiaría la otra.
   */
  function* hecho(tipo: TipoComprobacion, parte: number): Generator<ProgresoTarea, void> {
    const copia = JSON.parse(JSON.stringify(limpio(armado))) as ArmadoProyecto;
    yield* deTipo(pasosAlDia(s, tipo, copia), tipo, parte, partes, "comprobación de lo propuesto");
    yield { tipo, fase: "hecho", hecho: 1, total: 1, parte, partes, parcial: copia };
  }
  for (let k = 0; k < orden.length; k++) {
    const tipo = orden[k]!;
    const ids = de(tipo);
    if (tipo === "pilares") {
      const r = yield* deTipo(pasosPilares(q, previo?.pilares, datos, { ids, proponer: true, ...solo, ...(previo?.acero ? { acero: previo.acero } : {}) }), tipo, k + 1, partes);
      if (!r.valido) return r;
      armado.pilares = armadoPropuesto(r.valor, previo?.pilares);
      diagnosticos.push(...r.diagnosticos);
      anotar("pilares", r.valor.pilares.flatMap((x) => x.tramos.map((t) => ({ clave: `${x.pilar}/${t.planta}`, origen: t.origen, pendientes: t.pendientes.map((y) => y.motivo) }))));
    } else if (tipo === "vigas") {
      // UN2: las viguetas de hormigón de cada forjado, con las vigas en la tabla
      const conArmado = new Set(panosDeViguetas(q.fisico).filter((x) => x.material.tipo === "hormigon" && x.seccion.forma === "T").map((x) => x.pano.id));
      const dePanos = ids.filter((id) => conArmado.has(id));
      const vig = { partes: 0, propuestas: 0, sinPropuesta: 0, conservadas: 0 };
      if (dePanos.length) {
        const rg = yield* deTipo(pasosViguetas(q, { ids: dePanos, proponer: true, ...solo, ...(previo?.viguetas ? { armado: previo.viguetas } : {}), ...(previo?.chapas ? { chapas: previo.chapas } : {}), ...(datos ? { datos } : {}), ...(datos?.flechaActiva !== undefined ? { flechaActiva: datos.flechaActiva } : {}) }), tipo, k + 1, partes);
        if (!rg.valido) return rg;
        armado.viguetas = armadoPropuestoViguetas(rg.valor, previo?.viguetas);
        armado.chapas = armadoPropuestoChapas(rg.valor, previo?.chapas);
        for (const x of rg.valor.panos) {
          vig.partes++;
          if (x.origen === "propuesto") vig.propuestas++;
          else if (x.origen === "proyecto") vig.conservadas++;
          else {
            vig.sinPropuesta++;
            sinPropuesta.push({ tipo, clave: `${x.pano}/viguetas`, motivo: x.pendientes[0]?.motivo ?? "sin propuesta" });
          }
          if (x.aviso) sinPropuesta.push({ tipo, clave: `${x.pano}/viguetas`, motivo: x.aviso });
        }
      }
      const sumar = () => {
        if (!vig.partes) return;
        const r = resumen.vigas ?? { partes: 0, propuestas: 0, sinPropuesta: 0 };
        const conservadas = (r.conservadas ?? 0) + vig.conservadas;
        resumen.vigas = { partes: r.partes + vig.partes, propuestas: r.propuestas + vig.propuestas, sinPropuesta: r.sinPropuesta + vig.sinPropuesta, ...(conservadas ? { conservadas } : {}) };
      };
      // AE: las barras van con las vigas en la tabla, pero no llevan armado: no se les propone nada (MD2: ni a las viguetas de madera)
      const sonBarras = new Set([...(q.fisico.barras ?? []), ...(q.fisico.panos ?? [])].map((x) => x.id));
      const deVigas = ids.filter((id) => !sonBarras.has(id));
      if (!deVigas.length) {
        sumar();
        yield* hecho(tipo, k + 1);
        continue;
      }
      const r = yield* deTipo(pasosVigas(q, previo?.vigas, datos, { ids: deVigas, proponer: true, ...solo, ...(previo?.acero ? { acero: previo.acero } : {}) }), tipo, k + 1, partes);
      if (!r.valido) return r;
      armado.vigas = armadoPropuestoVigas(r.valor, previo?.vigas);
      diagnosticos.push(...r.diagnosticos);
      anotar("vigas", r.valor.vigas.flatMap((x) => x.vanos.map((v) => ({ clave: `${x.viga}/${v.vano}`, origen: v.origen, pendientes: v.pendientes.map((y) => y.motivo) }))));
      sumar();
      // Lo que ha puesto el usuario y se queda corto: el vano se propone con ello, y se dice
      for (const x of r.valor.vigas) for (const v of x.vanos) if (v.aviso) sinPropuesta.push({ tipo: "vigas", clave: `${x.viga}/${v.vano}`, motivo: v.aviso });
    } else if (tipo === "losas") {
      const r = yield* deTipo(pasosLosas(q, previo?.forjados, datos, { ids, proponer: true, ...solo, ...(previo ? { bases: previo } : {}) }), tipo, k + 1, partes);
      if (!r.valido) return r;
      armado.forjados = armadoPropuestoLosas(r.valor, previo?.forjados);
      diagnosticos.push(...r.diagnosticos);
      anotar("losas", r.valor.losas.map((l) => ({ clave: l.losa, origen: l.origen, pendientes: l.pendientes.map((y) => y.motivo) })));
      // Lo que se queda sin refuerzo o sin cercos en una losa con propuesta (CO3-l: un cortante que ni el
      // longitudinal ni los cercos arreglan), también: si no, la losa parecería resuelta
      for (const l of r.valor.losas) if (l.origen === "propuesto") for (const z of l.sinRefuerzo ?? []) sinPropuesta.push({ tipo: "losas", clave: l.losa, motivo: z.motivo });
    } else if (tipo === "escaleras") {
      const oz = obraZapatasDe(s);
      const r = comprobarEscaleras(q, previo?.escaleras, datos, { ids, proponer: true, ...solo, ...(oz.fabrica ? { fabrica: oz.fabrica } : {}) });
      if (!r.valido) return r;
      armado.escaleras = armadoPropuestoEscaleras(r.valor, previo?.escaleras);
      diagnosticos.push(...r.diagnosticos);
      anotar("escaleras", r.valor.escaleras.map((x) => ({ clave: x.escalera, origen: x.origen, pendientes: x.pendientes.map((y) => y.motivo) })));
    } else if (tipo === "muros") {
      const r = yield* deTipo(pasosMuros(q, previo?.muros, datos, { ids, proponer: true, ...solo }), tipo, k + 1, partes);
      if (!r.valido) return r;
      armado.muros = armadoPropuestoMuros(r.valor, previo?.muros);
      diagnosticos.push(...r.diagnosticos);
      anotar("muros", r.valor.muros.map((m) => ({ clave: m.muro, origen: m.origen, pendientes: m.motivo ? [m.motivo, ...m.pendientes.map((y) => y.motivo)] : m.pendientes.map((y) => y.motivo) })));
      // Lo que se queda sin refuerzo en un muro con propuesta
      for (const m of r.valor.muros) if (m.origen === "propuesto") for (const z of m.sinRefuerzo ?? []) sinPropuesta.push({ tipo: "muros", clave: m.muro, motivo: `${z.franja} a ${numeroFijo(z.l, 2)} m, cara ${z.cara}: ${z.motivo}` });
    } else if (tipo === "zapatas") {
      // CO6-b: con «sólo lo que falta», las zapatas completas del proyecto (dimensiones y parrilla inferior) y las
      // vigas de cimentación con sección y armado se conservan (se comprueban: su descarga entra en las demás).
      // CO5-j: con una zapata sola, sus vigas completas se conservan; con `viga`, sólo se propone esa viga
      const delPar = p.viga ? p.viga.filter((id) => piezasDe(q, tipo).includes(id)) : null;
      const pedidas = delPar ?? ids;
      let propuestas = 0;
      let conservadas = 0;
      let nVigas = 0;
      const sin: { clave: string; motivo: string }[] = [];
      {
        const r = yield* deTipo(
          pasosZapatas(q, previo?.zapatas, obraDeDatos(s.datosArmado, obraZapatasDe(s)), {
            ids: pedidas,
            proponer: true,
            // EP: los pilares con encepado no llevan zapata
            ...(idsEnEncepado(previo).length ? { enEncepado: idsEnEncepado(previo) } : {}),
            ...(previo?.vigasCimentacion ? { vigas: previo.vigasCimentacion } : {}),
            ...(p.soloSinArmado ? { conservar: true } : {}),
            ...(p.ids?.length && !p.viga ? { conservarVigas: true } : {}),
            ...(p.viga ? { soloViga: p.viga } : {}),
            ...(previo?.zapatasCombinadas ? { combinadas: previo.zapatasCombinadas } : {}),
            // MU5: las corridas, con el armado de los muros que queda (el propuesto, si se acaba de proponer)
            ...(previo?.zapatasCorridas ? { corridas: previo.zapatasCorridas } : {}),
            ...(armado.muros ? { armadoMuros: armado.muros } : {}),
          }),
          tipo,
          k + 1,
          partes,
        );
        if (!r.valido) return r;
        armado.zapatas = armadoPropuestoZapatas(r.valor, previo?.zapatas);
        armado.vigasCimentacion = armadoPropuestoVigasCimentacion(r.valor, previo?.vigasCimentacion);
        armado.zapatasCombinadas = armadoPropuestoCombinadas(r.valor, previo?.zapatasCombinadas);
        armado.zapatasCorridas = armadoPropuestoZapatasCorridas(r.valor, previo?.zapatasCorridas);
        if (!p.viga)
          for (const z of r.valor.corridas ?? [])
            if (z.origen === "propuesto") propuestas++;
            else if (z.origen === "proyecto") conservadas++;
            else sin.push({ clave: `ZK:${z.muro}`, motivo: z.pendientes[z.pendientes.length - 1]?.motivo ?? "sin propuesta" });
        // ZC: las combinadas (las del proyecto y las que unen aisladas que se pisaban)
        if (!p.viga)
          for (const z of r.valor.combinadas ?? [])
            if (z.origen === "propuesto") propuestas++;
            else if (z.origen === "proyecto") conservadas++;
            else sin.push({ clave: `ZC:${z.id}`, motivo: z.pendientes[z.pendientes.length - 1]?.motivo ?? "sin propuesta" });
        diagnosticos.push(...r.diagnosticos);
        if (!p.viga)
          for (const z of r.valor.zapatas)
            if (z.origen === "propuesto") propuestas++;
            else if (z.origen === "proyecto" && completa(previo?.zapatas?.[z.pilar])) conservadas++;
            else sin.push({ clave: z.pilar, motivo: z.pendientes[z.pendientes.length - 1]?.motivo ?? "sin propuesta" });
        for (const v of r.valor.vigas ?? []) {
          if (p.viga && !(p.viga.includes(v.de) && p.viga.includes(v.a))) continue;
          nVigas++;
          if (v.origen === "propuesto") propuestas++;
          else if (v.origen === "proyecto") conservadas++;
          else sin.push({ clave: `VC:${v.de}>${v.a}`, motivo: v.pendientes[v.pendientes.length - 1]?.motivo ?? "sin propuesta" });
        }
      }
      resumen.zapatas = { partes: (p.viga ? 0 : ids.length) + nVigas, propuestas, sinPropuesta: sin.length, ...(conservadas ? { conservadas } : {}) };
      for (const x of sin) sinPropuesta.push({ tipo: "zapatas", ...x });
    } else if (tipo === "encepados") {
      // EP3: el micropilote de la obra, los encepados y las vigas de cimentación que les llegan. Con el
      // micropilote pedido, todos: dependen de él. Con `viga`, sólo esa viga
      const parcial = !!p.ids?.length && !p.ids.includes(PIEZA_MICROPILOTE);
      const mios = p.viga ? p.viga.filter((id) => previo?.encepados?.[id]) : ids.filter((id) => id !== PIEZA_MICROPILOTE);
      const soloViga = p.viga ? Object.entries(previo?.vigasCimentacion ?? {}).find(([, v]) => p.viga!.includes(v.de) && p.viga!.includes(v.a))?.[0] : undefined;
      const r = yield* deTipo(
        pasosEncepados(q, { ...previo, ...(armado.zapatas ? { zapatas: armado.zapatas } : {}), ...(armado.vigasCimentacion ? { vigasCimentacion: armado.vigasCimentacion } : {}), ...(armado.muros ? { muros: armado.muros } : {}) }, obraDeDatos(s.datosArmado, obraZapatasDe(s)), {
          ...(parcial || p.viga ? { ids: mios } : {}),
          proponer: true,
          ...(p.soloSinArmado ? { conservar: true } : {}),
          ...(soloViga !== undefined ? { soloViga } : {}),
        }),
        tipo,
        k + 1,
        partes,
      );
      if (!r.valido) return r;
      Object.assign(armado, armadoPropuestoEncepados(r.valor, armado));
      diagnosticos.push(...r.diagnosticos);
      const [es, vs] = [p.viga ? [] : r.valor.encepados, (r.valor.vigas ?? []).filter((v) => !p.viga || v.id === soloViga)];
      const cs = p.viga ? [] : (r.valor.corridos ?? []);
      const todo = [...es.map((e) => ({ clave: e.pilar, origen: e.origen, pendientes: e.pendientes })), ...cs.map((c) => ({ clave: `EC:${c.muro}`, origen: c.origen, pendientes: c.pendientes })), ...vs.map((v) => ({ clave: `VC:${v.de}>${v.a}`, origen: v.origen, pendientes: v.pendientes }))];
      // Lo propuesto que no llega (una viga sin su encepado, una descarga que no se cuenta), también se dice
      const sin = todo.filter((x) => x.origen === "sin-encepado" || x.origen === "sin-viga");
      const conservados = todo.filter((x) => x.origen === "proyecto").length;
      resumen.encepados = { partes: todo.length, propuestas: todo.length - sin.length - conservados, sinPropuesta: sin.length, ...(conservados ? { conservadas: conservados } : {}) };
      for (const x of sin) sinPropuesta.push({ tipo: "encepados", clave: x.clave, motivo: x.pendientes[x.pendientes.length - 1]?.motivo ?? "sin propuesta" });
    } else {
      // Con el armado de las losas que queda: el que se acaba de proponer o el del proyecto
      const r = yield* deTipo(pasosPunzonamientos(q, armado.forjados, previo?.punzonamiento, datos, { ids, proponer: true, ...(previo?.placas ? { placas: previo.placas } : {}) }), tipo, k + 1, partes);
      if (!r.valido) return r;
      // CO6-b: con «sólo lo que falta», la armadura escrita se conserva (lo propuesto parte de la de antes)
      const escrita = (x: { pilar: string; planta: string }) => !!previo?.punzonamiento?.[x.pilar]?.[x.planta];
      const nuevas = p.soloSinArmado ? r.valor.pilares.filter((x) => !escrita(x)) : r.valor.pilares;
      armado.punzonamiento = armadoPropuestoPunzonamiento({ ...r.valor, pilares: nuevas }, previo?.punzonamiento);
      armado.placas = placasPropuestas({ ...r.valor, pilares: nuevas }, previo?.placas);
      diagnosticos.push(...r.diagnosticos);
      const conservadas = r.valor.pilares.length - nuevas.length;
      const uniones = nuevas.map((x) => ({ clave: `${x.pilar}/${x.planta}`, origen: x.origen, pendientes: x.pendientes.map((y) => y.motivo), sin: !x.cumple && x.origen !== "sin-armado" }));
      const sin = uniones.filter((x) => x.sin || x.origen === "sin-armado");
      resumen.punzonamiento = { partes: r.valor.pilares.length, propuestas: uniones.filter((x) => x.origen === "propuesto").length, sinPropuesta: sin.length, ...(conservadas ? { conservadas } : {}) };
      for (const x of sin) sinPropuesta.push({ tipo: "punzonamiento", clave: x.clave, motivo: x.pendientes[0] ?? "sin propuesta" });
    }
    yield* hecho(tipo, k + 1);
  }
  const vistos = new Set<string>();
  return { valido: true, valor: { armado: limpio(armado), resumen, sinPropuesta, diagnosticos: diagnosticos.filter((d) => d.codigo !== "comprobacion/sin-armado" && !vistos.has(`${d.codigo}|${d.mensaje}`) && !!vistos.add(`${d.codigo}|${d.mensaje}`)) } };
}

// ─── En planta, por colores (CO6-d) ─────────────────────────────────────────────────────────────

/** Lo que dice el color de una parte. */
export type ClaseAprovechamiento = "cumple" | "alto" | "no-cumple" | "sin-armado" | "no-aplica";

/** Por encima de este aprovechamiento, una parte que cumple va en ámbar. */
export const APROVECHAMIENTO_ALTO = 0.9;

/** Los colores de cada clase (los de la leyenda; en el tema oscuro, la app los aclara). */
export const COLOR_APROVECHAMIENTO: Record<ClaseAprovechamiento, string> = { cumple: "#7cc48f", alto: "#f0b443", "no-cumple": "#e2574c", "sin-armado": "#cfd4db", "no-aplica": "#a3aab5" };

/**
 * La clase de una parte: sin armado, gris; no cumple (alguna fila falla), rojo; cumple con el
 * aprovechamiento por encima de `APROVECHAMIENTO_ALTO`, o sin comprobar del todo (lo que queda
 * pendiente, sin que nada falle) o sin llegar a su resistencia al fuego, ámbar; el resto, verde.
 */
export function claseAprovechamiento(p: ParteComprobada): ClaseAprovechamiento {
  if (p.origen === "no-aplica") return "no-aplica";
  if (p.origen === "sin-armado") return "sin-armado";
  if (!p.cumple) return !p.fallan && p.pendientes.length ? "alto" : "no-cumple";
  return necesitaProteccion(p) || (mandaDe(p).aprovechamiento ?? 0) > APROVECHAMIENTO_ALTO ? "alto" : "cumple";
}

/** Los textos de la leyenda (sin «, » ni « (»: la de la app los corta ahí). */
export const TEXTO_CLASE: Record<ClaseAprovechamiento, string> = {
  cumple: `Cumple con ${numeroFijo(APROVECHAMIENTO_ALTO, 2)} o menos`,
  alto: `Cumple con más de ${numeroFijo(APROVECHAMIENTO_ALTO, 2)} o le falta algo por comprobar o proteger`,
  "no-cumple": "No cumple",
  "sin-armado": "Sin armado",
  "no-aplica": "No se comprueba",
};

/** El trozo de una polilínea entre dos estaciones a lo largo de ella (m). */
export function trozo(p: readonly Vec2[], s0: number, s1: number): Vec2[] {
  const r: Vec2[] = [];
  let s = 0;
  for (let i = 1; i < p.length; i++) {
    const [a, b] = [p[i - 1]!, p[i]!];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [t0, t1] = [Math.max(s0, s), Math.min(s1, s + l)];
    if (l > 0 && t1 > t0) {
      const en = (t: number): Vec2 => [a[0] + ((b[0] - a[0]) * (t - s)) / l, a[1] + ((b[1] - a[1]) * (t - s)) / l];
      if (!r.length) r.push(en(t0));
      r.push(en(t1));
    }
    s += l;
  }
  return r;
}

/** CO4-9: la punta de muro de una unión del punzonamiento. */
const puntaDe = (p: FichaComprobacion | undefined): PuntaDibujada | undefined => (p?.geometria.tipo === "punzonamiento" ? p.geometria.punta : undefined);

/**
 * En el punzonamiento, un clic en un ábaco es un clic en su pilar: lo que el fondo dibuja de cada
 * ábaco (`<losa>/A<n>`) que contiene el centro de uno de `pilares` pasa a llevar su id.
 */
export function abacosDePilares(P: Primitiva[], pilares: readonly { id: string; c: Vec2 }[]): void {
  const de = new Map<string, string>();
  // (el centro de un pilar de borde o de esquina cae justo en el contorno de su ábaco: a 1 cm vale)
  const aBorde = (c: Vec2, a: readonly Vec2[]) => {
    let m = Infinity;
    for (let i = 0; i < a.length; i++) {
      const [p, q] = [a[i]!, a[(i + 1) % a.length]!];
      const [ex, ey] = [q[0] - p[0], q[1] - p[1]];
      const L2 = ex * ex + ey * ey;
      const t = L2 > 0 ? Math.min(1, Math.max(0, ((c[0] - p[0]) * ex + (c[1] - p[1]) * ey) / L2)) : 0;
      m = Math.min(m, Math.hypot(c[0] - p[0] - t * ex, c[1] - p[1] - t * ey));
    }
    return m;
  };
  for (const x of P) {
    if (x.tipo !== "poligono" || !x.objeto || !/\/A[1-9]\d*$/.test(x.objeto) || de.has(x.objeto)) continue;
    const anillo = x.anillos[0];
    if (!anillo) continue;
    const p = pilares.find((y) => puntoEnPoligono(y.c, anillo)) ?? pilares.find((y) => aBorde(y.c, anillo) <= 0.01);
    if (p) de.set(x.objeto, p.id);
  }
  if (!de.size) return;
  for (let i = 0; i < P.length; i++) {
    const x = P[i]!;
    // (los trozos de su contorno, no: pasan por encima de la punta de un muro y se llevaban su clic)
    const id = x.tipo !== "linea" && "objeto" in x && x.objeto ? de.get(x.objeto) : undefined;
    if (id) P[i] = { ...x, objeto: id } as Primitiva;
  }
}

const NOMBRE_VISTA: Record<TipoComprobacion, string> = { pilares: "los tramos de pilar que llegan a la planta", vigas: "los vanos de las vigas de la planta", losas: "las losas de la planta", punzonamiento: "el punzonamiento de las losas de la planta junto a cada pilar y en las puntas de los muros", muros: "los muros de la planta", escaleras: "las escaleras que pasan por la planta", zapatas: "las zapatas de los pilares y los muros que arrancan de la planta", encepados: "los encepados de los pilares que arrancan de la planta" };

/**
 * Las barras de una parrilla de zapata en planta: una línea por barra, de borde a borde menos el
 * recubrimiento, en los ejes de la zapata (`contorno`: sus cuatro esquinas, de `contornoZapata`).
 */
function barrasZapata(contorno: readonly Vec2[], z: Zapata, cara: "inferior" | "superior", rec: number): Vec2[][] {
  const pz = z[cara];
  if (!pz || contorno.length !== 4 || z.B === undefined || z.L === undefined) return [];
  const [a, b, , d] = contorno as [Vec2, Vec2, Vec2, Vec2];
  // ex: de la esquina 0 a la 1 (según B); ey: de la 0 a la 3 (según L)
  const ex: Vec2 = [(b[0] - a[0]) / z.B, (b[1] - a[1]) / z.B];
  const ey: Vec2 = [(d[0] - a[0]) / z.L, (d[1] - a[1]) / z.L];
  const en = (u: number, v: number): Vec2 => [a[0] + u * ex[0] + v * ey[0], a[1] + u * ex[1] + v * ey[1]];
  const r = rec / 1000;
  const lineas: Vec2[][] = [];
  // Las de x (paralelas a B), repartidas a lo largo de L; las de y, a lo largo de B
  for (const [dir, largo, ancho] of [["x", z.B, z.L], ["y", z.L, z.B]] as const) {
    const sep = pz[dir].separacion / 1000;
    const libre = ancho - 2 * r;
    if (!(sep > 0) || !(libre > 0)) continue;
    const n = Math.min(80, Math.floor(libre / sep + 1e-9) + 1);
    const paso = n > 1 ? libre / (n - 1) : 0;
    for (let i = 0; i < n; i++) {
      const t = n > 1 ? r + i * paso : ancho / 2;
      lineas.push(dir === "x" ? [en(r, t), en(largo - r, t)] : [en(t, r), en(t, largo - r)]);
    }
  }
  return lineas;
}

/** Lo que se pinta de una parte en planta: un anillo o un contorno con sus huecos. */
export type Banda = Vec2[] | { region: Vec2[][] };
export const anillosBanda = (b: Banda): Vec2[][] => (Array.isArray(b) ? [b] : b.region);

/** MD2 y UN2: las viguetas de los forjados de una planta, cada una con su ancho, y dónde rotular el forjado. */
export function viguetasEnPlanta<P extends ParteComprobada>(q: Consultas, planta: string, partes: readonly P[]): { p: P; bandas: Banda[]; punto: Vec2 }[] {
  const porId = new Map(partes.map((p) => [p.pieza, p]));
  return panosDeViguetas(q.fisico).flatMap(({ pano, seccion }) => {
    const p = porId.get(pano.id);
    if (!p || pano.planta !== planta) return [];
    const ejes = viguetasDe(q, pano.id).map((v) => ejeVigueta(q, v)).filter((e) => e.length === 2);
    if (!ejes.length) return [];
    // El rótulo, donde el del modelo: lejos de las vigas, que llevan el suyo
    const vigas = (q.fisico.vigas ?? []).filter((v) => v.planta === planta).map((v) => v.puntos as Vec2[]);
    // Una chapa colaborante es una losa: el forjado entero, sin sus huecos
    const bandas: Banda[] = pano.chapa ? [{ region: [pano.contorno as Vec2[], ...((pano.huecos ?? []) as Vec2[][])] }] : ejes.flatMap((e) => bandaPolilinea(e, Math.max(anchoViga(seccion), 0.05)));
    return [{ p, bandas, punto: rotuloForjado([pano.contorno as Vec2[], ...((pano.huecos ?? []) as Vec2[][])], vigas) }];
  });
}

/** Las barras comprobadas, en su proyección (como en el modelo, en las plantas de sus dos extremos); una vertical, un cuadrado. */
export function barrasEnPlanta<P extends ParteComprobada>(f: ModeloFisico, planta: string, partes: readonly P[]): { p: P; bandas: Vec2[][]; punto: Vec2; giro?: number }[] {
  const barras = new Map((f.barras ?? []).filter((x) => x.inicio.planta === planta || x.fin.planta === planta).map((x) => [x.id, x]));
  return partes.flatMap((p): { p: P; bandas: Vec2[][]; punto: Vec2; giro?: number }[] => {
    const x = barras.get(p.pieza);
    if (!x) return [];
    const [A, B]: [Vec2, Vec2] = [[x.inicio.x, x.inicio.y], [x.fin.x, x.fin.y]];
    const b = Math.max(anchoViga(f.secciones?.find((y) => y.id === x.seccion)), 0.05);
    const punto: Vec2 = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
    if (Math.hypot(B[0] - A[0], B[1] - A[1]) < b) return [{ p, bandas: [[[A[0] - b, A[1] - b], [A[0] + b, A[1] - b], [A[0] + b, A[1] + b], [A[0] - b, A[1] + b]]], punto }];
    return [{ p, bandas: bandaPolilinea([A, B], b), punto, giro: giroTexto([B[0] - A[0], B[1] - A[1]]) }];
  });
}

/**
 * La planta con cada parte de un tipo del color de su aprovechamiento: la escena de la vista
 * `comprobacion`. En las zapatas, con `barras`, también sus parrillas (la de la planta con el armado).
 */
export function vistaComprobacion(s: Sesion, planta: string, tipo: TipoComprobacion, armado: ArmadoProyecto | undefined, d: DatosVista, op: { barras?: boolean } = {}): Resultado<Escena> {
  const r = alDia(s, tipo, armado);
  if (!r.valido) return r;
  const pl = new PlantaFisica(s.proyecto.modelo, planta);
  const P: Primitiva[] = [...fondoModelo(pl, { atenuado: true }).primitivas];
  const textos: Primitiva[] = [];
  const extremos: ExtremoRotulado[] = [];
  const usadas = new Set<ClaseAprovechamiento>();
  const valor = (p: ParteComprobada) => {
    const u = mandaDe(p).aprovechamiento;
    return u === null ? "—" : numeroFijo(u, 2);
  };
  const anotar = (p: ParteComprobada, anillos: readonly Banda[], donde: Vec2, rotulo: string, giro?: number) => {
    const clase = claseAprovechamiento(p);
    usadas.add(clase);
    for (const a of anillos) P.push({ tipo: "poligono", anillos: anillosBanda(a), estilo: "contorno", relleno: COLOR_APROVECHAMIENTO[clase], objeto: p.pieza });
    textos.push({ tipo: "texto", p: donde, texto: rotulo, tamano: 11, ancla: "medio", dy: 4, fondo: true, prioridad: clase === "no-cumple" ? 60 : 50, ...(giro !== undefined ? { giro } : {}), objeto: p.pieza });
    extremos.push(...extremoDe(p, donde));
  };
  const partes = r.valor.fichas.map(sinFilas);
  const notasTipo: string[] = [];
  const usadoMuros = sinUsarMuros();
  if (tipo === "zapatas" || tipo === "encepados") {
    // Las zapatas, debajo de lo de la planta (el pilar que arranca, encima); sin dimensiones, el pilar en gris
    const pilares = new Map(pl.pilares().map((x) => [x.p.id, x]));
    const debajo: Primitiva[] = [];
    let sinDimensiones = 0;
    let conBarras = false;
    let conTirantes = false;
    for (const f of r.valor.fichas) {
      if (f.planta !== planta || f.geometria.tipo !== "zapatas") continue;
      const g = f.geometria;
      const clase = claseAprovechamiento(f);
      if (g.contorno) {
        usadas.add(clase);
        debajo.push({ tipo: "poligono", anillos: [g.contorno], estilo: "contorno", relleno: COLOR_APROVECHAMIENTO[clase], objeto: f.pieza });
        const z = f.armado.tipo === "zapatas" ? f.armado.armado : undefined;
        if (op.barras && z)
          for (const cara of ["inferior", "superior"] as const)
            for (const l of barrasZapata(g.contorno, z, cara, f.recubrimiento)) {
              conBarras = true;
              debajo.push({ tipo: "linea", puntos: l, estilo: cara === "inferior" ? "armado-inferior" : "armado-superior", objeto: f.pieza });
            }
        const arriba = g.contorno.reduce((m, q) => (q[1] > m[1] ? q : m), g.contorno[0]!);
        const c: Vec2 = [g.contorno.reduce((a, q) => a + q[0], 0) / 4, arriba[1]];
        textos.push({ tipo: "texto", p: c, texto: `${f.pieza} ${valor(f)}`, tamano: 11, ancla: "medio", dy: -4, fondo: true, prioridad: clase === "no-cumple" ? 60 : 50, objeto: f.pieza });
        // Las medidas, bajo la zapata (dentro tapaban el pilar y la parrilla) y sólo si caben en su ancho: de lejos se pisaban con las vecinas
        const xs = g.contorno.map((q) => q[0]);
        if (f.texto) textos.push({ tipo: "texto", p: [c[0], Math.min(...g.contorno.map((q) => q[1]))], texto: f.texto.split(" · ")[0]!, tamano: 11, ancla: "medio", dy: 13, largo: 1.6 * (Math.max(...xs) - Math.min(...xs)), fondo: true, prioridad: 30, clase: "dato", objeto: f.pieza });
        if (f.aprovechamiento !== null) extremos.push({ que: `aprovechamiento de la zapata de ${f.clave}${f.manda ? ` (${f.manda.descripcion})` : ""}`, valor: f.aprovechamiento, unidad: "", objeto: f.pieza, punto: c, ...(f.manda?.comb ? { comb: f.manda.comb } : {}) });
      } else {
        sinDimensiones++;
        const x = pilares.get(f.pieza);
        const h = x && huellaSeccion(x.p, x.seccion);
        if (!h) continue;
        usadas.add(clase);
        const anillo = "anillo" in h ? h.anillo : circuloPilar(h.centro, h.radio);
        P.push({ tipo: "poligono", anillos: [anillo], estilo: "contorno", relleno: COLOR_APROVECHAMIENTO[clase], objeto: f.pieza });
        const c: Vec2 = "anillo" in h ? [h.anillo.reduce((a, q) => a + q[0], 0) / h.anillo.length, h.anillo.reduce((a, q) => a + q[1], 0) / h.anillo.length] : h.centro;
        textos.push({ tipo: "texto", p: c, texto: `${f.pieza} sin zapata`, tamano: 11, ancla: "medio", dy: -12, fondo: true, prioridad: 40, objeto: f.pieza });
      }
    }
    // EP3: los encepados, con sus micropilotes y, con el armado, sus tirantes; sin armar, el pilar en gris
    let sinArmar = 0;
    for (const f of r.valor.fichas) {
      if (f.planta !== planta || f.geometria.tipo !== "encepado") continue;
      const g = f.geometria;
      const clase = claseAprovechamiento(f);
      const objeto = f.objeto ?? f.pieza;
      const h = (() => {
        const x = pilares.get(f.pieza);
        return x && huellaSeccion(x.p, x.seccion);
      })();
      const c: Vec2 | null = !h ? null : "anillo" in h ? [h.anillo.reduce((a, q) => a + q[0], 0) / h.anillo.length, h.anillo.reduce((a, q) => a + q[1], 0) / h.anillo.length] : h.centro;
      if (!g.contorno) {
        sinArmar++;
        if (!h || !c) continue;
        usadas.add(clase);
        P.push({ tipo: "poligono", anillos: ["anillo" in h ? h.anillo : circuloPilar(h.centro, h.radio)], estilo: "contorno", relleno: COLOR_APROVECHAMIENTO[clase], objeto });
        textos.push({ tipo: "texto", p: c, texto: `${f.pieza} sin armar`, tamano: 11, ancla: "medio", dy: -12, fondo: true, prioridad: 40, objeto });
        continue;
      }
      usadas.add(clase);
      debajo.push({ tipo: "poligono", anillos: [g.contorno], estilo: "contorno", relleno: COLOR_APROVECHAMIENTO[clase], objeto });
      for (const m of g.micropilotes ?? []) debajo.push({ tipo: "poligono", anillos: [circuloPilar(m.punto, g.perforacion / 2000, 24)], estilo: "micropilote", objeto });
      const e = f.armado.tipo === "encepado" ? f.armado.armado : undefined;
      if (op.barras && e && g.micropilotes)
        for (const l of tirantesEncepado(e, g.micropilotes.map((m) => m.punto as [number, number]), g.contorno as [number, number][], g.perforacion, f.recubrimiento)) {
          conTirantes = true;
          debajo.push({ tipo: "linea", puntos: l, estilo: "armado-inferior", objeto });
        }
      const [xs, ys] = [g.contorno.map((q) => q[0]), g.contorno.map((q) => q[1])];
      const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
      const arriba: Vec2 = [(x0 + x1) / 2, Math.max(...ys)];
      textos.push({ tipo: "texto", p: arriba, texto: `${f.pieza} ${valor(f)}`, tamano: 11, ancla: "medio", dy: -4, fondo: true, prioridad: clase === "no-cumple" ? 60 : 50, objeto });
      if (e?.n !== undefined) textos.push({ tipo: "texto", p: [arriba[0], Math.min(...ys)], texto: `${e.n} micropilotes${e.h !== undefined ? ` · h ${numeroFijo(e.h, 2)}` : ""}`, tamano: 11, ancla: "medio", dy: 13, largo: 1.6 * (x1 - x0), fondo: true, prioridad: 30, clase: "dato", objeto });
      if (f.aprovechamiento !== null) extremos.push({ que: `aprovechamiento del encepado de ${f.pieza}${f.manda ? ` (${f.manda.descripcion})` : ""}`, valor: f.aprovechamiento, unidad: "", objeto, punto: arriba, ...(f.manda?.comb ? { comb: f.manda.comb } : {}) });
    }
    // EP4: los corridos, bajo su muro; sin armar, el muro en gris
    const murosPlanta = new Map(pl.muros().map((x) => [x.m.id, x.m]));
    let corridosSin = 0;
    for (const f of r.valor.fichas) {
      if (f.planta !== planta || f.geometria.tipo !== "encepadoCorrido") continue;
      const g = f.geometria;
      const clase = claseAprovechamiento(f);
      const objeto = f.objeto ?? f.pieza;
      const w = murosPlanta.get(f.pieza);
      usadas.add(clase);
      if (!g.anillos.length) {
        corridosSin++;
        if (w) for (const q of huellaMuro(w.puntos, w.espesor)) P.push({ tipo: "poligono", anillos: [q], estilo: "contorno", relleno: COLOR_APROVECHAMIENTO[clase], objeto });
        continue;
      }
      debajo.push({ tipo: "poligono", anillos: g.anillos, estilo: "contorno", relleno: COLOR_APROVECHAMIENTO[clase], objeto });
      for (const m of g.micropilotes ?? []) debajo.push({ tipo: "poligono", anillos: [circuloPilar(m.punto, g.perforacion / 2000, 24)], estilo: "micropilote", objeto });
      // El rótulo, por fuera de los micropilotes, a lo largo del tramo más largo (a igual largo, el más horizontal)
      const tramos = g.puntos.slice(1).map((q, i) => ({ a: g.puntos[i]!, v: [q[0] - g.puntos[i]![0], q[1] - g.puntos[i]![1]] as Vec2, L: Math.hypot(q[0] - g.puntos[i]![0], q[1] - g.puntos[i]![1]) }));
      const { a, v, L } = tramos.reduce((x, y) => (y.L > x.L + 1e-6 || (y.L > x.L - 1e-6 && Math.abs(y.v[1]) < Math.abs(x.v[1]) - 1e-6) ? y : x));
      const dir: Vec2 = v[0] < -1e-9 || (Math.abs(v[0]) <= 1e-9 && v[1] < 0) ? [-v[0] / L, -v[1] / L] : [v[0] / L, v[1] / L];
      const fuera = Math.max(Math.abs(g.seccion?.y0 ?? 0), Math.abs(g.seccion?.y1 ?? 0));
      const c: Vec2 = [a[0] + v[0] / 2 - dir[1] * fuera, a[1] + v[1] / 2 + dir[0] * fuera];
      const h = f.armado.tipo === "encepadoCorrido" ? f.armado.armado?.h : undefined;
      textos.push({ tipo: "texto", p: c, texto: `${f.pieza} ${valor(f)}`, tamano: 11, ancla: "medio", dy: -4, fondo: true, prioridad: clase === "no-cumple" ? 60 : 50, giro: giroTexto(dir), objeto });
      if (g.micropilotes?.length) textos.push({ tipo: "texto", p: c, texto: `${g.micropilotes.length} micropilotes${h !== undefined ? ` · h ${numeroFijo(h, 2)}` : ""}`, tamano: 11, ancla: "medio", dy: -19, largo: L, fondo: true, prioridad: 30, clase: "dato", giro: giroTexto(dir), objeto });
      if (f.aprovechamiento !== null) extremos.push({ que: `aprovechamiento del encepado corrido de ${f.pieza}${f.manda ? ` (${f.manda.descripcion})` : ""}`, valor: f.aprovechamiento, unidad: "", objeto, punto: c, ...(f.manda?.comb ? { comb: f.manda.comb } : {}) });
    }
    if (corridosSin) notasTipo.push(`${corridosSin === 1 ? "Un encepado corrido está" : `${corridosSin} encepados corridos están`} sin armar: va su muro en gris.`);
    if (sinArmar) notasTipo.push(`${sinArmar === 1 ? "Un encepado está" : `${sinArmar} encepados están`} sin armar: va su pilar en gris.`);
    if (conTirantes) notasTipo.push("Los tirantes de abajo, barra a barra, en azul; los micropilotes, con su Ø de perforación.");
    // ZC: las combinadas, como las aisladas (por su id de selección)
    for (const f of r.valor.fichas) {
      if (f.planta !== planta || f.geometria.tipo !== "zapataCombinada") continue;
      const g = f.geometria;
      const clase = claseAprovechamiento(f);
      const objeto = f.objeto ?? f.pieza;
      if (!g.contorno) {
        sinDimensiones++;
        continue;
      }
      usadas.add(clase);
      debajo.push({ tipo: "poligono", anillos: [g.contorno], estilo: "contorno", relleno: COLOR_APROVECHAMIENTO[clase], objeto });
      const z = f.armado.tipo === "zapataCombinada" ? f.armado.armado : undefined;
      if (op.barras && z && z.L !== undefined && z.B !== undefined) {
        const comoAislada = { B: z.L, L: z.B, ...(z.inferior ? { inferior: z.inferior } : {}) };
        for (const l of barrasZapata(g.contorno, comoAislada, "inferior", f.recubrimiento)) {
          conBarras = true;
          debajo.push({ tipo: "linea", puntos: l, estilo: "armado-inferior", objeto });
        }
        // La superior, sólo a lo largo (las de x)
        if (z.superior)
          for (const l of barrasZapata(g.contorno, { B: z.L, L: z.B, superior: { x: z.superior, y: z.superior } }, "superior", f.recubrimiento).filter((l) => Math.abs((l[1]![0] - l[0]![0]) * (g.contorno![1]![1] - g.contorno![0]![1]) - (l[1]![1] - l[0]![1]) * (g.contorno![1]![0] - g.contorno![0]![0])) < 1e-6)) {
            conBarras = true;
            debajo.push({ tipo: "linea", puntos: l, estilo: "armado-superior", objeto });
          }
      }
      const arriba = g.contorno.reduce((m, q) => (q[1] > m[1] ? q : m), g.contorno[0]!);
      const c: Vec2 = [g.contorno.reduce((a, q) => a + q[0], 0) / 4, arriba[1]];
      textos.push({ tipo: "texto", p: c, texto: `${f.pieza} ${valor(f)}`, tamano: 11, ancla: "medio", dy: -4, fondo: true, prioridad: clase === "no-cumple" ? 60 : 50, objeto });
      if (f.texto) textos.push({ tipo: "texto", p: c, texto: f.texto.split(" · ")[0]!, tamano: 11, ancla: "medio", dy: 10, fondo: true, prioridad: 30, clase: "dato", objeto });
      if (f.aprovechamiento !== null) extremos.push({ que: `aprovechamiento de la zapata combinada ${f.pieza}${f.manda ? ` (${f.manda.descripcion})` : ""}`, valor: f.aprovechamiento, unidad: "", objeto, punto: c, ...(f.manda?.comb ? { comb: f.manda.comb } : {}) });
    }
    // MU5: las zapatas corridas, tramo a tramo (o la común), bajo el muro; sin dimensiones, el muro en gris
    const muros = new Map(pl.muros().map((x) => [x.m.id, x.m]));
    let corridasSin = 0;
    for (const f of r.valor.fichas) {
      if (f.planta !== planta || f.geometria.tipo !== "zapataCorrida") continue;
      const g = f.geometria;
      const clase = claseAprovechamiento(f);
      const objeto = f.objeto ?? f.pieza;
      const w = muros.get(f.pieza);
      const anillos = g.planta.anillos;
      if (!anillos.length) {
        corridasSin++;
        if (w) {
          usadas.add(clase);
          for (const q of huellaMuro(w.puntos, w.espesor)) P.push({ tipo: "poligono", anillos: [q], estilo: "contorno", relleno: COLOR_APROVECHAMIENTO[clase], objeto });
        }
        continue;
      }
      usadas.add(clase);
      // De una pieza: el contorno (y el hueco de dentro, de un muro cerrado) en un solo polígono
      debajo.push({ tipo: "poligono", anillos, estilo: "contorno", relleno: COLOR_APROVECHAMIENTO[clase], objeto });
      const { p: c, d: dir } = w ? centroTramo(w.puntos) : { p: anillos[0]![0]!, d: [1, 0] as Vec2 };
      textos.push({ tipo: "texto", p: c, texto: `${f.pieza} ${valor(f)}`, tamano: 11, ancla: "medio", dy: -4, fondo: true, prioridad: clase === "no-cumple" ? 60 : 50, giro: giroTexto(dir), objeto });
      if (f.aprovechamiento !== null) extremos.push({ que: `aprovechamiento de la zapata corrida de ${f.pieza}${f.manda ? ` (${f.manda.descripcion})` : ""}`, valor: f.aprovechamiento, unidad: "", objeto, punto: c, ...(f.manda?.comb ? { comb: f.manda.comb } : {}) });
    }
    if (corridasSin) notasTipo.push(`${corridasSin === 1 ? "Un muro no tiene" : `${corridasSin} muros no tienen`} zapata corrida con vuelos, canto y parrilla: va el muro en gris.`);
    // CO5-j: las vigas de cimentación, de cara a cara de las zapatas (debajo de ellas), del color de su aprovechamiento
    const bandas: Primitiva[] = [];
    for (const f of r.valor.fichas) {
      if (f.planta !== planta || f.geometria.tipo !== "vigasCimentacion") continue;
      const g = f.geometria;
      const [p0, p1] = g.eje;
      const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      if (!(L > 1e-6)) continue;
      const dir: Vec2 = [(p1[0] - p0[0]) / L, (p1[1] - p0[1]) / L];
      const [s0, s1] = [g.caras[0], L - g.caras[1]];
      const clase = claseAprovechamiento(f);
      const objeto = f.objeto ?? f.pieza;
      usadas.add(clase);
      bandas.push({ tipo: "linea", puntos: [p0, p1], estilo: g.clase === "centradora" ? "centradora" : "viga-cimentacion-provisional", objeto });
      const medio: Vec2 = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
      if (s1 > s0 + 1e-6) {
        const b = g.seccion ? g.seccion.b / 1000 : ANCHO_PROVISIONAL;
        const n: Vec2 = [(-dir[1] * b) / 2, (dir[0] * b) / 2];
        const en = (t: number, k: 1 | -1): Vec2 => [p0[0] + dir[0] * t + k * n[0], p0[1] + dir[1] * t + k * n[1]];
        bandas.push({ tipo: "poligono", anillos: [[en(s0, -1), en(s1, -1), en(s1, 1), en(s0, 1)]], estilo: "contorno", relleno: COLOR_APROVECHAMIENTO[clase], objeto });
      }
      textos.push({ tipo: "texto", p: medio, texto: `${f.pieza} ${valor(f)}`, tamano: 11, ancla: "medio", dy: 4, fondo: true, prioridad: clase === "no-cumple" ? 58 : 45, giro: giroTexto(dir), objeto });
      if (f.aprovechamiento !== null) extremos.push({ que: `aprovechamiento de la ${f.parte}${f.manda ? ` (${f.manda.descripcion})` : ""}`, valor: f.aprovechamiento, unidad: "", objeto, punto: medio, ...(f.manda?.comb ? { comb: f.manda.comb } : {}) });
    }
    if (bandas.length) notasTipo.push(tipo === "encepados" ? "Las vigas de cimentación que llegan a un encepado, de cara a cara, del color de su aprovechamiento; sin sección, con un ancho provisional." : "Las vigas de cimentación (centradoras y de atado), de cara a cara de las zapatas, del color de su aprovechamiento; sin sección, con un ancho provisional.");
    P.unshift(...bandas, ...debajo);
    if (sinDimensiones) notasTipo.push(`${sinDimensiones === 1 ? "Un pilar no tiene" : `${sinDimensiones} pilares no tienen`} zapata con dimensiones y parrilla: va en gris, sin dibujarla.`);
    if (conBarras) notasTipo.push("Las parrillas de las zapatas, barra a barra: la inferior en azul y la superior en rojo.");
  } else if (tipo === "pilares" || tipo === "punzonamiento") {
    // El tramo con la cabeza en la planta, o la unión con la losa de la planta: en la huella del pilar
    const pilares = new Map(pl.pilares().map((x) => [x.p.id, x]));
    const centros: { id: string; c: Vec2 }[] = [];
    for (const p of partes) {
      if (p.planta !== planta) continue;
      const pt = puntaDe(r.valor.fichas.find((x) => x.clave === p.clave));
      if (pt) {
        const c = centroPunta(pt);
        anotar(p, [huellaPunta(pt)], [c[0], c[1] + pt.espesor / 2], p.origen === "no-aplica" ? `${p.pieza} · no se comprueba` : `${p.pieza} ${valor(p)}`);
        centros.push({ id: p.pieza, c });
        continue;
      }
      const x = pilares.get(p.pieza);
      const h = x && huellaSeccion(x.p, x.seccion);
      if (!h) continue;
      const anillo = "anillo" in h ? h.anillo : circuloPilar(h.centro, h.radio);
      const c: Vec2 = "anillo" in h ? [h.anillo.reduce((a, q) => a + q[0], 0) / h.anillo.length, h.anillo.reduce((a, q) => a + q[1], 0) / h.anillo.length] : h.centro;
      const lado = Math.max(...anillo.map((q) => Math.hypot(q[0] - c[0], q[1] - c[1])));
      // Un perfil de acero, con su forma (no con su caja)
      const forma = esPerfil(x!.seccion) ? anillosPilar(x!.p, x!.seccion) : null;
      anotar(p, forma ?? [anillo], [c[0], c[1] + lado], p.origen === "no-aplica" ? `${p.pieza} · no se comprueba` : `${p.pieza} ${valor(p)}`);
      centros.push({ id: p.pieza, c });
    }
    if (tipo === "punzonamiento") abacosDePilares(P, centros);
  } else if (tipo === "muros") {
    // MU5: cada muro que pasa por la planta (llega a ella o arranca de ella), entero, del color de su aprovechamiento
    const fichas = new Map(partes.map((p) => [p.pieza, p]));
    for (const { m } of pl.muros()) {
      const p = fichas.get(m.id);
      if (!p) continue;
      const { p: c, d: dir } = centroTramo(m.puntos);
      anotar(p, huellaMuro(m.puntos, m.espesor), c, `${m.id} ${valor(p)}`, giroTexto(dir));
    }
    // D1: los cercos de borde y las horquillas, encima de todos los muros
    if (op.barras) {
      const enPlanta = new Set(pl.muros().map((x) => x.m.id));
      for (const p of r.valor.fichas) {
        const x = enPlanta.has(p.pieza) ? armadoMuroDibujado(pl.f, p) : null;
        if (!x) continue;
        const dib = plantaArmadoMuro(x, planta, usadoMuros);
        P.push(...dib.primitivas);
        textos.push(...dib.textos);
      }
      notasTipo.push(...notasArmadoMuros(usadoMuros));
    }
  } else if (tipo === "escaleras") {
    // ES3: sus tramos y su rellano del color de su aprovechamiento, con los peldaños encima
    const fichas = new Map(partes.map((p) => [p.pieza, p]));
    for (const e of escalerasEnPlanta(pl.f, planta)) {
      const p = fichas.get(e.id);
      if (!p) continue;
      const g = plantaEscalera(escaleraEnPlanta(pl.f, e, planta));
      anotar(p, [...g.tramos, ...g.rellanos], centroEscalera(escaleraEnPlanta(pl.f, e, planta)), `${e.id} ${valor(p)}`);
      P.push(...primitivasEscalera(pl.f, e, planta, { estilo: (x) => x, rotulos: false }).filter((x) => x.tipo === "linea"));
    }
  } else if (tipo === "vigas") {
    const vigas = new Map(pl.enPlanta(pl.f.vigas).map((v) => [v.id, v]));
    for (const x of viguetasEnPlanta(s.q!, planta, partes)) anotar(x.p, x.bandas, x.punto, `${x.p.pieza} ${valor(x.p)}`);
    for (const p of partes) {
      const v = vigas.get(p.pieza);
      if (!v || !p.tramo) continue;
      const linea = trozo(v.puntos, p.tramo[0], p.tramo[1]);
      if (linea.length < 2) continue;
      const b = Math.max(anchoViga(pl.f.secciones?.find((x) => x.id === v.seccion)), 0.1);
      // El rótulo, en el medio del vano a lo largo de la viga
      const medio = trozo(v.puntos, (p.tramo[0] + p.tramo[1]) / 2 - 1e-6, (p.tramo[0] + p.tramo[1]) / 2 + 1e-6);
      const m = medio[0] ?? linea[0]!;
      const dir: Vec2 = medio.length > 1 ? [medio[1]![0] - medio[0]![0], medio[1]![1] - medio[0]![1]] : [linea[1]![0] - linea[0]![0], linea[1]![1] - linea[0]![1]];
      anotar(p, bandaPolilinea(linea, b), m, valor(p), giroTexto(dir));
    }
    for (const x of barrasEnPlanta(pl.f, planta, partes)) anotar(x.p, x.bandas, x.punto, `${x.p.pieza} ${valor(x.p)}`, x.giro);
  } else {
    const losas = new Map(pl.enPlanta(pl.f.losas).map((l) => [l.id, l]));
    const coloreadas = new Map<string, Primitiva>();
    for (const p of partes) {
      const l = losas.get(p.pieza);
      if (!l) continue;
      const c: Vec2 = [l.contorno.reduce((a, q) => a + q[0], 0) / l.contorno.length, l.contorno.reduce((a, q) => a + q[1], 0) / l.contorno.length];
      const anillos = [l.contorno.map((q) => [q[0], q[1]] as Vec2), ...(l.huecos ?? []).map((h) => h.map((q) => [q[0], q[1]] as Vec2))];
      // Un polígono con sus huecos (el relleno, par-impar), en el sitio de la losa del fondo
      const clase = claseAprovechamiento(p);
      usadas.add(clase);
      coloreadas.set(l.id, { tipo: "poligono", anillos, estilo: "contorno", relleno: COLOR_APROVECHAMIENTO[clase], objeto: p.pieza });
      textos.push({ tipo: "texto", p: c, texto: `${p.pieza} ${valor(p)}`, tamano: 11, ancla: "medio", fondo: true, prioridad: 60, objeto: p.pieza });
      extremos.push(...extremoDe(p, c));
    }
    // Cada losa coloreada, donde el fondo dibuja la suya y sus ábacos (lo que lleva su id): así las
    // vigas, los pilares y los muros quedan encima
    const de = (o: string | undefined) => (o === undefined ? undefined : [...coloreadas.keys()].find((id) => o === id || o.startsWith(`${id}/`)));
    const puestas = new Set<string>();
    const fondo = P.splice(0);
    for (const x of fondo) {
      const l = x.tipo === "poligono" || x.tipo === "linea" ? de(x.objeto) : undefined;
      if (!l) P.push(x);
      else if (!puestas.has(l)) {
        puestas.add(l);
        P.push(coloreadas.get(l)!);
      }
    }
    for (const [id, x] of coloreadas) if (!puestas.has(id)) P.push(x);
  }
  const leyenda: EntradaLeyenda[] = (["no-cumple", "alto", "cumple", "sin-armado", "no-aplica"] as const).filter((x) => usadas.has(x)).map((x) => ({ relleno: COLOR_APROVECHAMIENTO[x], texto: TEXTO_CLASE[x] }));
  leyenda.push(...leyendaArmadoMuros(usadoMuros));
  const ninguna = !usadas.size;
  return {
    valido: true,
    valor: {
      titulo: d.nombre ?? "Proyecto",
      cabecera: cabecera(pl, `Vista: comprobación de ${NOMBRE_VISTA[tipo]}, con su armado`, d),
      primitivas: [...P, ...textos],
      leyenda,
      tituloLeyenda: "Aprovechamiento (la comprobación que manda)",
      notas: [
        "Rótulo: el aprovechamiento de la comprobación que manda (la que no cumple, si la hay; si no, la de agotamiento más alta). Todas, en la ficha de cada pieza.",
        ...notasTipo,
        ...(ninguna ? [tipo === "pilares" ? "Ningún tramo de pilar tiene la cabeza en esta planta." : tipo === "vigas" ? "No hay vigas en esta planta." : tipo === "escaleras" ? "Ninguna escalera pasa por esta planta." : tipo === "losas" ? "No hay losas macizas ni reticulares en esta planta." : tipo === "zapatas" || tipo === "encepados" ? `Ningún pilar ni ningún muro arranca de esta planta con ${tipo === "zapatas" ? "zapata" : "encepado"}: van en la planta de su base.` : "Ninguna losa de esta planta pasa carga a un pilar por su huella."] : []),
      ],
      extremos: extremos.sort((a, b) => b.valor - a.valor),
      caja: caja(pl),
    },
  };
}
