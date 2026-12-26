/**
 * Fase CO5 (`docs/fem3d/comprobaciones.md` §8.9): las zapatas aisladas de los pilares de un proyecto,
 * con las del proyecto (`armado.zapatas`) o con las que se proponen de las tablas, y el terreno de la
 * obra (`obra.terreno`). Lo que usan `fem comprobar` y `fem armar`, con las demás piezas.
 *
 * Llevan zapata los pilares con reacción en su base (no los apeados ni los que nacen en una losa de
 * cimentación). Un pilar sin zapata en el proyecto no se da por comprobado.
 *
 * Fase ZT: con la cimentación en el cálculo (`enCalculo.ts`), las zapatas que están en el modelo se
 * comprueban con lo que les devuelve el terreno (`reaccionZapata`), que ya lleva lo que les pasan sus
 * vigas de cimentación: sus centradoras no se resuelven aquí. Y las vigas de cimentación del modelo,
 * con sus esfuerzos (`demandasTramoViga`), entre las caras de sus zapatas.
 */
import type { Consultas, Respuesta } from "../compilador/consultas.ts";
import { momentosInterseccion } from "../compilador/poligonos.ts";
import type { Vec2 } from "../compilador/fisico.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import { avisoTension, type ObraProyecto } from "../agente/obra.ts";
import { contornoZapata, DATOS_ARMADO, salida, textoVigaCimentacion, textoZapata, textoZapataCombinada, tipoZapata, vigaEntre, type ArmadoVanoViga, type VigaCimentacion, type Zapata, type ZapataCombinada } from "./armado.ts";
import { combinadaCompleta, comprobarCombinada, conDescargasCombinada, contornoCombinada, demandasCombinada, ejeCombinada, gruposSolapados, ordenarAlineados, proponerCombinada, type CombinadaCompleta, type ComprobacionCombinada, type PilarCombinada } from "./combinadas.ts";
import { conFijas, esFija } from "./fijas.ts";
import { CANTOS_OBRA, elegirCantos } from "./cantosZapatas.ts";
import { CANTOS, proponerZapata } from "./armar/zapatas.ts";
import { completa, comprobarZapata, datosZapata, descargasPorCaso, limiteDe, valorDe, type CentradoraZapata, type ComprobacionZapata, type DatosZapata, type FilaZapata, type OtroPilar, type ZapataCompleta } from "./comprobar/zapatas.ts";
import { demandasZapata, pilaresConZapata, type CargaZapata, type CargasZapata, type DemandasZapata } from "./demandas/zapatas.ts";
import { agotar, type Paso } from "./pasos.ts";
import { armadoPropuestoCorridas, pasosCorridas, type ComprobacionCorridas, type CorridaComprobada, type OpcionesCorridas } from "./corridas.ts";
import type { ZapataCorrida } from "./armadoCorridas.ts";
import type { ArmadoMuro } from "./armadoMuros.ts";
import { comprobarVigaCimentacion, proponerVigaCimentacion, vigaCompleta, type AxilAtado, type ComprobacionVigaCimentacion, type DemandasVigaCimentacion, type FilaAtado } from "./vigasAtado.ts";
import { cimentacionDe } from "./enCalculo.ts";
import { presionLosa, vigaDelModelo, type PresionTerreno } from "./terrenoEnCalculo.ts";

/** El hormigón de una zapata sin el suyo ni el de la obra: el menor del armado (CE). */
export const FCK_ZAPATA = 25;

export interface FilaResumenZapata {
  id: string;
  descripcion: string;
  articulo: string;
  /** null si la fila falla sin cociente. */
  aprovechamiento: number | null;
  estado: FilaZapata["estado"];
  comb?: string;
  valor?: string;
  limite?: string;
  informativa?: true;
}

export interface ZapataComprobada {
  pilar: string;
  planta: string;
  tipo: "centrada" | "medianera" | "esquina";
  /** De dónde sale: del proyecto, de la tabla, o el pilar no tiene zapata (o no tiene dimensiones o parrilla). */
  origen: "proyecto" | "propuesto" | "sin-zapata";
  zapata?: Zapata;
  /** «2,00 × 2,00 × 0,60 · inf. x Ø12/200, y Ø12/200». */
  texto?: string;
  /** El hormigón: su material, el de la obra o «HA-25». */
  hormigon: string;
  cumple: boolean;
  /** El de la fila que manda; null si falla sin cociente o no se ha comprobado. */
  aprovechamiento: number | null;
  manda?: FilaResumenZapata;
  /** Filas que fallan. */
  fallan: number;
  pendientes: { motivo: string; comb?: string }[];
  presion?: ComprobacionZapata["presion"];
  rigida?: boolean;
  /**
   * Información, mm²/m: lo que pide la carga a la parrilla inferior en cada dirección que se comprueba,
   * antes de la cuantía mínima (la mayor de las combinaciones de ELU, con la suya; null, sobrearmada), y
   * esa mínima. Las filas de armado dan la mayor de las dos.
   */
  armaduraCarga?: { x?: { carga: number | null; comb: string; minima: number }; y?: { carga: number | null; comb: string; minima: number } };
  centradoras: CentradoraZapata[];
  filas?: FilaResumenZapata[];
  /** Con una propuesta: las zapatas probadas. */
  probados?: number;
  /**
   * CO5-j: lo que descargan en su pilar las vigas centradoras que le llegan, kN con acciones
   * características (positivo lo levanta): la zapata se comprueba con su carga entera y, además, con ella.
   */
  descargas?: { de: string; minima: number; maxima: number }[];
  /**
   * Fase ZT: la zapata va en el cálculo (la losa `losa`, sobre el terreno con su balasto, kN/m³). Lo
   * que llega a la zapata ya es lo que le devuelve el terreno; `presion` es la de la zapata rígida con
   * esa resultante. Como información, la presión de los muelles del modelo en las combinaciones de
   * GEO, con el peso de la zapata y de sus tierras repartido (kPa): la mayor de un nudo (`maxima`), la
   * media de su combinación (`media`) y la menor (`minima`; negativa, tira: el modelo no la quita).
   */
  terreno?: PresionTerreno & { losa: string };
}

/** CO5-j: una viga de cimentación (centradora o de atado) comprobada. */
export interface VigaCimentacionComprobada {
  /** El del proyecto o, si se propone una centradora que no lo tenía, el nuevo («VC1»…). */
  id: string;
  de: string;
  a: string;
  tipo: "centradora" | "atado";
  planta: string;
  origen: "proyecto" | "propuesto" | "sin-viga";
  viga?: VigaCimentacion;
  /** «0,40 × 0,60 · inf 3Ø16 · sup 3Ø16 · cØ8/200». */
  texto?: string;
  hormigon: string;
  /** Entre ejes de pilares y entre caras de zapatas, m. */
  luz: number;
  libre: number;
  cumple: boolean;
  aprovechamiento: number | null;
  manda?: FilaResumenZapata;
  fallan: number;
  pendientes: { motivo: string }[];
  /** El axil de atado (NCSE-02 §4.3.2); en una centradora, su mayor cortante (en la cara del pilar) y su mayor momento (dentro de la zapata), de cálculo. */
  axil?: AxilAtado;
  cortante?: number;
  momento?: number;
  filas?: FilaResumenZapata[];
  probados?: number;
  /** Los ejes de sus dos pilares en planta y lo que cada zapata tapa de ella desde su eje, m. */
  eje: [[number, number], [number, number]];
  caras: [number, number];
  /** Lo que cada zapata sigue más allá del eje de su pilar, del lado contrario a la viga, m (0, sin dimensiones): hasta ahí se ancla. */
  fuera: [number, number];
  /** El fck de su hormigón, MPa. */
  fck: number;
}

/** ZC: una zapata combinada comprobada. */
export interface CombinadaComprobada {
  /** El del proyecto o, si se propone al unir aisladas que se pisan (ZC-a), el nuevo («ZC1»…). */
  id: string;
  pilares: string[];
  planta: string;
  origen: "proyecto" | "propuesto" | "sin-zapata";
  zapata?: ZapataCombinada;
  /** «6,80 × 1,70 × 0,75 · inf. x Ø16/200, y Ø16/200 · sup. Ø25/275». */
  texto?: string;
  hormigon: string;
  cumple: boolean;
  aprovechamiento: number | null;
  manda?: FilaResumenZapata;
  fallan: number;
  pendientes: { motivo: string; comb?: string }[];
  presion?: ComprobacionCombinada["presion"];
  /** Fase ZT2: con la cimentación en el cálculo, la presión de los muelles de su losa (como la de la aislada). */
  terreno?: PresionTerreno & { losa: string };
  rigida?: boolean;
  filas?: FilaResumenZapata[];
  probados?: number;
  /** Con dimensiones: el rectángulo en planta y su centro a lo largo (m desde el primer pilar). */
  contorno?: [number, number][];
  centro?: number;
  /** ZC-a: une las aisladas propuestas de sus pilares, que se pisaban (y se quitan de `zapatas`). */
  une?: true;
}

export interface ComprobacionZapatas {
  zapatas: ZapataComprobada[];
  resumen: { zapatas: number; cumplen: number; noCumplen: number; sinZapata: number; pendientes: number; llamadas: number };
  /** CO5-j: las vigas de cimentación (sólo si hay alguna). */
  vigas?: VigaCimentacionComprobada[];
  resumenVigas?: { vigas: number; centradoras: number; cumplen: number; noCumplen: number; sinViga: number };
  /** ZC: las zapatas combinadas (sólo si hay alguna). */
  combinadas?: CombinadaComprobada[];
  resumenCombinadas?: { combinadas: number; cumplen: number; noCumplen: number; sinZapata: number };
  /** MU4: las zapatas corridas de los muros con base (sólo si hay alguno). */
  corridas?: CorridaComprobada[];
  resumenCorridas?: ComprobacionCorridas["resumen"];
}

export interface OpcionesZapatas {
  /** Sólo los de estos pilares (por defecto, todos los que llevan zapata). */
  ids?: readonly string[];
  /** Proponer de las tablas en vez de usar las del proyecto. */
  proponer?: boolean;
  /** Dar todas las filas. */
  filas?: boolean;
  /** CO5-j: las vigas de cimentación del proyecto (`armado.vigasCimentacion`): la sección y el armado de las centradoras, y las de atado. */
  vigas?: Record<string, VigaCimentacion>;
  /** Al proponer: lo que el proyecto ya da entero (una zapata con medidas y parrilla, una viga con sección y armado) se comprueba y no se propone. */
  conservar?: boolean;
  /** Al proponer: las vigas del proyecto con sección y armado se comprueban y no se proponen (las zapatas, sí). */
  conservarVigas?: boolean;
  /** Al proponer: sólo la viga entre estos dos pilares (las zapatas y las demás vigas, las del proyecto). */
  soloViga?: readonly [string, string];
  /** ZC: las zapatas combinadas del proyecto (`armado.zapatasCombinadas`); sus pilares no llevan aislada. */
  combinadas?: Record<string, ZapataCombinada>;
  /** ZC-a: al proponer, unir en una combinada las aisladas propuestas que se pisan o quedan a menos de 10 cm, si están alineadas (por defecto, sí). */
  unir?: boolean;
  /** MU4: las zapatas corridas del proyecto (`armado.zapatasCorridas`), por muro. */
  corridas?: Record<string, ZapataCorrida>;
  /** Fase EP: los pilares y los muros sobre micropilotes (`idsEnEncepado`): no llevan zapata, y sus vigas se comprueban con los encepados. */
  enEncepado?: readonly string[];
  /** MU4: el armado de los muros (`armado.muros`): el arranque del muro con el par de una corrida excéntrica (MU-j). */
  armadoMuros?: Record<string, ArmadoMuro>;
  /** JU4: con qué se comprueba cada zapata del proyecto (la justificación). */
  ver?: (pilar: string, x: ConQueZapata) => void;
  /** JU5: lo mismo, de las combinadas y de las vigas de cimentación del proyecto, con sus filas recién hechas. */
  verCombinada?: (id: string, x: { zapata: CombinadaCompleta; datos: DatosZapata; filas: readonly FilaZapata[] }) => void;
  verCorrida?: NonNullable<OpcionesCorridas["ver"]>;
  verViga?: (de: string, a: string, x: { demandas: DemandasVigaCimentacion; b: number; h: number; fck: number; armado: ArmadoVanoViga; filas: readonly FilaAtado[] }) => void;
}

/** JU4: lo que recibe `comprobarZapata`. */
export interface ConQueZapata {
  D: DemandasZapata;
  zapata: ZapataCompleta;
  datos: DatosZapata;
  otros: OtroPilar[];
}

/** CO5-j: lo que descarga una viga centradora en su pilar interior; con `casos`, por caso base (CO5-j6). */
export type DescargaCentradora = NonNullable<CentradoraZapata["descarga"]> & { casos?: Float64Array };

/**
 * CO5-j: las demandas de una zapata con lo que descargan en su pilar las vigas centradoras que le
 * llegan («con y sin», decisión del usuario): a sus cargas se añaden las del pilar descargado. Así la
 * presión y el armado se comprueban también con la carga entera, y el vuelco, el deslizamiento y el
 * despegue, con la descargada; si la viga carga el pilar (descarga negativa), con eso de más.
 *
 * **CO5-j6 (decisión del usuario, 2026-12-05):** la descarga es lineal en las cargas del pilar de la
 * zapata excéntrica (`descargasPorCaso`), así que, con las de todas las vigas por caso base, el axil del
 * pilar descargado es, caso a caso, el suyo menos la suma de las descargas, y se combina entero: con el
 * sismo, su parte estática y una sola amplitud, combinada modo a modo (VS-o). Antes se sumaban las
 * pésimas de cada viga, que no son simultáneas: con dos centradoras de esquina en una medianera con
 * sismo, la zapata no tenía propuesta. Las demandas hechas a mano, sin casos base, siguen así: a cada
 * carga, la misma con su axil menos la mínima y la máxima de su combinación sumadas.
 */
export function conDescargas(D: DemandasZapata, ds: readonly DescargaCentradora[]): DemandasZapata {
  if (!ds.length) return D;
  if (D.porCaso && D.cargasCon && ds.every((d) => d.casos)) {
    const { porCaso, cargasCon } = { porCaso: D.porCaso, cargasCon: D.cargasCon };
    const suma = new Float64Array(ds[0]!.casos!.length);
    for (const d of ds) for (let k = 0; k < suma.length; k++) suma[k]! += d.casos![k]!;
    const cache = new Map<number, CargasZapata>();
    return {
      ...D,
      cargas: (h) => {
        const hit = cache.get(h);
        if (hit) return hit;
        const [c, x] = [D.cargas(h), cargasCon(h, suma)];
        const y: CargasZapata = { geo: [...c.geo, ...x.geo], elu: [...c.elu, ...x.elu], ...(c.cp ? { cp: c.cp } : {}) };
        cache.set(h, y);
        return y;
      },
      porCasoSinDescarga: D.porCasoSinDescarga ?? porCaso,
      // Lo que esta zapata, si es a su vez excéntrica, descarga en otro pilar: con su axil ya descargado
      porCaso: (h) => {
        const v = porCaso(h).slice();
        for (let k = 0; k < suma.length; k++) v[6 * k + 2]! -= suma[k]!;
        return v;
      },
      cargasCon: (h, dN) => cargasCon(h, suma.map((x, k) => x + (dN[k] ?? 0))),
    };
  }
  const cache = new Map<number, CargasZapata>();
  const { porCaso: _p, cargasCon: _c, ...sinCasos } = D;
  return {
    ...sinCasos,
    cargas: (h) => {
      const hit = cache.get(h);
      if (hit) return hit;
      const c = D.cargas(h);
      const mas = (l: CargaZapata[], g: "geo" | "elu"): CargaZapata[] => {
        const r = [...l];
        for (const x of l) {
          let [mn, mx] = [0, 0];
          for (const d of ds) {
            const v = d[g][x.comb];
            if (v) [mn, mx] = [mn + v[0], mx + v[1]];
          }
          for (const dN of new Set([mn, mx])) if (dN !== 0) r.push({ ...x, N: x.N - dN });
        }
        return r;
      };
      const y: CargasZapata = { geo: mas(c.geo, "geo"), elu: mas(c.elu, "elu"), ...(c.cp ? { cp: c.cp } : {}) };
      cache.set(h, y);
      return y;
    },
  };
}

const finito = (x: number) => (Number.isFinite(x) ? x : null);

const fila = (f: FilaZapata): FilaResumenZapata => ({
  id: f.id,
  descripcion: f.descripcion,
  articulo: f.articulo,
  aprovechamiento: finito(f.aprovechamiento),
  estado: f.estado,
  ...(f.comb ? { comb: f.comb } : {}),
  ...(f.valor ? { valor: f.valor } : {}),
  ...(f.limite ? { limite: f.limite } : {}),
  ...(f.informativa ? { informativa: true as const } : {}),
});

/** Las filas de agotamiento (las demás son reglas de armado: se cumplen o no). */
export const AGOTAMIENTO = /^(bearing|overturn-|sliding|biela-tirante-|flexion-|cortante-|punzonamiento|armado-sup-|traccion-sup-|transversal-|rigidez-|despegue-)/;

/** Los cantos de la tabla mayores que los de la obra. */
const mayoresQue = (cantos: readonly number[]) => CANTOS.filter((x) => x > (cantos.at(-1) ?? 0) + 1e-9);

/** La fila que manda: la que falla, si falla alguna; si no, la de agotamiento de mayor aprovechamiento. */
function manda(c: { filas: readonly FilaZapata[] }): FilaZapata | undefined {
  let m: FilaZapata | undefined;
  const peso = (f: FilaZapata) => (f.estado === "fail" ? 2 : !f.informativa && AGOTAMIENTO.test(f.id) ? 1 : 0);
  for (const f of c.filas) if (!m || peso(f) > peso(m) || (peso(f) === peso(m) && f.aprovechamiento > m.aprovechamiento)) m = f;
  return m;
}

/** La planta de la zapata (`armado.ts`, para que la use también el dibujo sin las comprobaciones). */
export { contornoZapata };

export function comprobarZapatas(q: Consultas, zapatas: Record<string, Zapata> | undefined, obra: ObraProyecto | undefined, op: OpcionesZapatas = {}): Respuesta<ComprobacionZapatas> {
  return agotar(pasosZapatas(q, zapatas, obra, op));
}

/** `comprobarZapatas`, por pasos (`pasos.ts`): avisa tras cada zapata. */
export function* pasosZapatas(q: Consultas, zapatas: Record<string, Zapata> | undefined, obra: ObraProyecto | undefined, op: OpcionesZapatas = {}): Generator<Paso, Respuesta<ComprobacionZapatas>> {
  // MU4: las zapatas corridas de los muros, antes: los pilares que arrancan en un muro van en la suya, y sus
  // centradoras descargan en los pilares interiores
  const rc = yield* pasosCorridas(q, op.corridas, obra, { ...(op.ids ? { ids: op.ids } : {}), ...(op.enEncepado ? { enEncepado: op.enEncepado } : {}), proponer: !!op.proponer && !op.soloViga, ...(op.filas ? { filas: true } : {}), ...(op.conservar ? { conservar: true } : {}), ...(op.armadoMuros ? { armadoMuros: op.armadoMuros } : {}), ...(op.verCorrida ? { ver: op.verCorrida } : {}) });
  if (!rc.valido) return rc;
  const enMuro = rc.valor.pilaresEnMuros;
  const descargasCorridas = rc.valor.descargas;
  const deCorridas = rc.valor.corridas.length ? { corridas: rc.valor.corridas, resumenCorridas: rc.valor.resumen } : {};
  const enEncepado = new Set(op.enEncepado ?? []);
  const todos = pilaresConZapata(q).filter((id) => !enMuro.has(id) && !enEncepado.has(id));
  // ZC-e: un pilar con combinada no lleva aislada
  const enCombinada = new Set(Object.values(op.combinadas ?? {}).flatMap((z) => z?.pilares ?? []));
  const ids = (op.ids ? todos.filter((id) => op.ids!.includes(id)) : todos).filter((id) => !enCombinada.has(id));
  const combinadasPedidas = Object.entries(op.combinadas ?? {}).filter(([id, z]) => !op.ids || op.ids.includes(id) || (z?.pilares ?? []).some((p) => op.ids!.includes(p)));
  const diagnosticos: Diagnostico[] = [...rc.diagnosticos];
  const conAislada = [...enMuro.keys()].filter((p) => zapatas?.[p]);
  if (conAislada.length) diagnosticos.push({ codigo: "comprobacion/zapata-de-pilar-en-muro", severidad: "aviso", mensaje: `${conAislada.join(", ")} ${conAislada.length > 1 ? "arrancan" : "arranca"} en la base de un muro y ${conAislada.length > 1 ? "tienen" : "tiene"} zapata aislada en el proyecto (armado.zapatas): no se comprueba; su carga va a la zapata corrida del muro.`, ids: conAislada });
  const resumen = { zapatas: 0, cumplen: 0, noCumplen: 0, sinZapata: 0, pendientes: 0, llamadas: 0 };
  const lista: ZapataComprobada[] = [];
  if (!ids.length && !combinadasPedidas.length) return { valido: true, valor: { zapatas: lista, resumen, ...deCorridas }, diagnosticos };
  const terreno = obra?.terreno;
  const armado = obra?.armado;
  const materiales = new Map(q.fisico.materiales.map((m) => [m.id, m]));
  const hormigon = (z: Zapata | undefined): { fck: number; nombre: string; defecto: boolean } => {
    const id = z?.material ?? obra?.materiales?.zapatas;
    const m = id !== undefined ? materiales.get(id) : undefined;
    return m && m.tipo === "hormigon" ? { fck: m.fck, nombre: m.id, defecto: false } : { fck: FCK_ZAPATA, nombre: `HA-${FCK_ZAPATA}`, defecto: true };
  };
  // Los ejes de los pilares a los que pueden ir las vigas centradoras: el de su base o, sin base, su posición
  const otros: OtroPilar[] = [];
  const cache = new Map<string, OtroPilar>();
  const otro = (id: string): OtroPilar | undefined => {
    if (cache.has(id)) return cache.get(id);
    const p = q.fisico.pilares?.find((x) => x.id === id);
    if (!p) return undefined;
    const r = (p.base ?? "empotrado") !== "ninguno" ? q.reacciones(id) : null;
    const x: OtroPilar = { id, punto: r?.valido ? [r.valor.punto[0], r.valor.punto[1]] : [p.x, p.y] };
    cache.set(id, x);
    return x;
  };
  let porDefecto = 0;
  const contornos: { pilar: string; c: Vec2[] }[] = [];
  /** Las propuestas flexibles porque ningún canto de la tabla las deja rígidas. */
  const flexibles: string[] = [];
  // CO5-j: las centradoras que llegan a cada pilar (I ← E), y el orden: la zapata excéntrica, antes que la del
  // pilar interior, que se comprueba también con su descarga. Las que hacen falta y no se piden se comprueban
  // con la del proyecto, sin listarlas.
  const conZapata = new Set(todos);
  const pedidos = new Set(ids);
  // Fase ZT: las zapatas que van en el cálculo (sus centradoras están en el modelo)
  const cim = cimentacionDe(q);
  const enModelo = (id: string) => cim?.zapatas.has(id) ?? false;
  const llegan = new Map<string, string[]>();
  for (const [e, z] of Object.entries(zapatas ?? {})) for (const i of z?.centradoras ?? []) if (conZapata.has(e) && !enModelo(e)) llegan.set(i, [...(llegan.get(i) ?? []), e]);
  const orden: string[] = [];
  const estado = new Map<string, 1 | 2>();
  const enCiclo = new Set<string>();
  const visitar = (id: string): void => {
    if (estado.get(id) === 2) return;
    if (estado.get(id) === 1) return void enCiclo.add(id);
    estado.set(id, 1);
    for (const e of llegan.get(id) ?? []) visitar(e);
    estado.set(id, 2);
    orden.push(id);
  };
  for (const id of ids) visitar(id);
  // A3-11: las zapatas excéntricas cuyas centradoras llegan a un pilar de una combinada, antes que ella
  for (const [, zc] of combinadasPedidas) for (const p of zc?.pilares ?? []) for (const e of llegan.get(p) ?? []) if (!enCombinada.has(e)) visitar(e);
  /** Lo hecho de cada pilar: sus demandas, su zapata final y su comprobación (con sus centradoras). */
  const hechos = new Map<string, { D: DemandasZapata; zapata?: Zapata; c?: ComprobacionZapata; casos?: Map<string, Float64Array> | null }>();
  // Los cantos de la obra: los que se han pedido o, si no, los que se eligen con todas propuestas por su cuenta
  const pedidosCantos = armado?.cantosZapatas ?? CANTOS_OBRA;
  let cantosObra: readonly number[] | undefined = Array.isArray(pedidosCantos) ? [...pedidosCantos].sort((x, y) => x - y) : undefined;
  const vuelve = new Set<string>();
  /** La zapata de un pilar: la propuesta (con esos cantos) o la del proyecto, comprobada. Repetida, sustituye a la de antes. */
  function* hacer(id: string, cantos: readonly number[] | undefined): Generator<Paso, { valido: false; diagnosticos: Diagnostico[] } | null> {
    const dz = demandasZapata(q, id);
    if (!dz.valido) return dz;
    if (vuelve.has(id)) {
      for (const l of [lista, contornos] as { pilar: string }[][]) {
        const i = l.findIndex((x) => x.pilar === id);
        if (i >= 0) l.splice(i, 1);
      }
      if (flexibles.includes(id)) flexibles.splice(flexibles.indexOf(id), 1);
    }
    for (const x of dz.diagnosticos) if (!diagnosticos.some((y) => y.codigo === x.codigo && y.mensaje === x.mensaje)) diagnosticos.push(x);
    const pedido = pedidos.has(id);
    const proponer = !!op.proponer && pedido && !op.soloViga && !(op.conservar && completa(zapatas?.[id]));
    // Lo que descargan en él las centradoras que le llegan
    const descargas: DescargaCentradora[] = [];
    const info: NonNullable<ZapataComprobada["descargas"]> = [];
    const sinDescarga: string[] = [];
    for (const e of llegan.get(id) ?? []) {
      const d = enCiclo.has(id) || enCiclo.has(e) || !completa(hechos.get(e)?.zapata) ? undefined : hechos.get(e)?.c?.centradoras.find((x) => x.pilar === id)?.descarga;
      if (!d) {
        sinDescarga.push(e);
        continue;
      }
      const casos = hechos.get(e)?.casos?.get(id);
      descargas.push(casos ? { ...d, casos } : d);
      const vs = Object.values(d.geo).flat();
      if (vs.length) info.push({ de: e, minima: Math.min(...vs), maxima: Math.max(...vs) });
    }
    // MU4: y las de las zapatas corridas de los muros
    for (const x of descargasCorridas.get(id) ?? []) {
      descargas.push({ geo: x.geo, elu: x.elu, casos: x.casos });
      const vs = Object.values(x.geo).flat();
      if (vs.length) info.push({ de: x.de, minima: Math.min(...vs), maxima: Math.max(...vs) });
    }
    const D = conDescargas(dz.valor, descargas);
    const delProyecto = zapatas?.[id];
    // Fase ZT: en el cálculo, sin sus centradoras (las lleva el modelo); se le devuelven al acabar
    const previa = enModelo(id) && delProyecto?.centradoras ? sinCentradoras(delProyecto) : delProyecto;
    const conSus = (z: Zapata | undefined): Zapata | undefined => (z && z !== delProyecto && delProyecto?.centradoras && enModelo(id) ? { ...z, centradoras: delProyecto.centradoras } : z);
    const h = hormigon(previa);
    if (h.defecto && pedido && !vuelve.has(id)) porDefecto++;
    const d: DatosZapata = { ...datosZapata(h.fck, armado, terreno, previa?.tierras), ...(cantos ? { cantos } : {}) };
    otros.length = 0;
    for (const c of previa?.centradoras ?? []) {
      const x = otro(c);
      if (x) otros.push(x);
    }
    const base = { pilar: id, planta: D.planta, tipo: tipoZapata(previa ?? {}), hormigon: h.nombre };
    let c: ComprobacionZapata;
    let zapata: Zapata | undefined = previa;
    let origen: ZapataComprobada["origen"] = "proyecto";
    let extra: Partial<ZapataComprobada> = {};
    if (proponer) {
      const p = proponerZapata(D, previa, d, otros);
      c = p.comprobacion;
      zapata = p.zapata ?? previa;
      // Con centradoras, lo que llevan dentro de la zapata: al buscarla no se pide
      if (p.zapata?.centradoras?.length) c = { ...comprobarZapata(D, p.zapata, d, otros), llamadas: c.llamadas };
      origen = p.zapata ? "propuesto" : completa(previa) ? "proyecto" : "sin-zapata";
      extra = { probados: p.probados };
      if (p.aviso) flexibles.push(id);
      if (p.motivo && !c.pendientes.some((x) => !x.arranque && p.motivo!.includes(x.motivo))) c = { ...c, pendientes: [...c.pendientes, { motivo: `sin propuesta: ${p.motivo}` }], cumple: false };
      else if (p.motivo) c = { ...c, cumple: false };
    } else if (!completa(previa)) {
      hechos.set(id, { D: dz.valor, ...(delProyecto ? { zapata: delProyecto } : {}) });
      if (!pedido) return null;
      lista.push({ ...base, origen: "sin-zapata", ...(delProyecto ? { zapata: delProyecto } : {}), cumple: false, aprovechamiento: null, fallan: 0, centradoras: [], pendientes: [{ motivo: previa ? "la zapata del proyecto no tiene sus dimensiones (B, L, h) o su parrilla inferior" : "el pilar no tiene zapata en el proyecto (armado.zapatas)" }] });
      yield { fase: "comprobación", hecho: lista.length, total: ids.length, pieza: id };
      return null;
    } else {
      op.ver?.(id, { D, zapata: previa, datos: d, otros: [...otros] });
      c = comprobarZapata(D, previa, d, otros);
    }
    if (sinDescarga.length)
      c = { ...c, cumple: false, pendientes: [...c.pendientes, { motivo: `no se conoce lo que descarga en su pilar la viga centradora de ${sinDescarga.join(", ")} (${enCiclo.has(id) ? "las centradoras forman un ciclo" : "su zapata no tiene dimensiones o no se comprueba"})` }] };
    // CO5-j6: lo que su zapata, si es excéntrica, descarga en cada pilar interior, por caso base
    hechos.set(id, { D: dz.valor, ...(zapata ? { zapata: conSus(zapata)! } : {}), c, casos: completa(zapata) && zapata.centradoras?.length ? descargasPorCaso(D, zapata, d, otros) : null });
    zapata = conSus(zapata);
    // Fase ZT: la presión de los muelles del modelo, como información
    const terrenoModelo = D.losa && completa(zapata) ? presionLosa(q, D.losa, zapata.h, d) : undefined;
    if (!pedido) return null;
    resumen.llamadas += c.llamadas;
    const m = manda(c);
    if (zapata && completa(zapata)) contornos.push({ pilar: id, c: contornoZapata(D, zapata) });
    lista.push({
      ...(info.length ? { descargas: info } : {}),
      ...base,
      origen,
      ...(zapata ? { zapata, texto: textoZapata(zapata) } : {}),
      cumple: c.cumple,
      aprovechamiento: m ? finito(m.aprovechamiento) : null,
      ...(m ? { manda: fila(m) } : {}),
      fallan: c.filas.filter((f) => f.estado === "fail").length,
      pendientes: c.pendientes,
      ...(c.presion ? { presion: c.presion } : {}),
      ...(c.rigida !== undefined ? { rigida: c.rigida } : {}),
      ...(c.armaduraCarga ? { armaduraCarga: Object.fromEntries(Object.entries(c.armaduraCarga).map(([k, a]) => [k, { ...a, carga: finito(a.carga) }])) } : {}),
      centradoras: c.centradoras,
      ...(op.filas ? { filas: c.filas.map(fila) } : {}),
      ...extra,
      ...(terrenoModelo ? { terreno: terrenoModelo } : {}),
    });
    yield { fase: !proponer ? "comprobación" : vuelve.has(id) ? "con los cantos de la obra" : "propuesta de la tabla", hecho: lista.length, total: ids.length, pieza: id };
    return null;
  }
  for (const id of orden) {
    const mal = yield* hacer(id, cantosObra);
    if (mal) return mal;
  }
  if (op.proponer && !op.soloViga && !cantosObra && pedidosCantos !== 0) {
    const propuestas = lista.filter((z) => z.origen === "propuesto" && completa(z.zapata) && !esFija(z.zapata, "h"));
    const suyas = new Set(propuestas.map((z) => z.pilar));
    // Los que no se tocan: los fijados, los de las zapatas que no se han pedido y los de las combinadas con medidas
    const presentes = [
      ...todos.filter((id) => !suyas.has(id) && !enCombinada.has(id)).flatMap((id) => (pedidos.has(id) ? (lista.find((z) => z.pilar === id && z.origen !== "sin-zapata")?.zapata?.h ?? []) : completa(zapatas?.[id]) ? zapatas![id]!.h! : [])),
      ...Object.values(op.combinadas ?? {}).flatMap((z) => (z?.h !== undefined && (esFija(z, "h") || op.conservar) ? [z.h] : [])),
    ];
    const volumen = (z: Zapata | undefined) => (completa(z) ? z.B * z.L * z.h : 0);
    const resto = todos.filter((id) => !suyas.has(id)).reduce((v, id) => v + volumen(zapatas?.[id]), 0);
    cantosObra = elegirCantos(propuestas.map((z) => ({ h: z.zapata!.h!, area: z.zapata!.B! * z.zapata!.L! })), presentes, pedidosCantos as number, resto);
    // Otra vez las que cambian de canto y, detrás, las que reciben la descarga de una de ellas
    const antes = new Map(propuestas.map((z) => [z.pilar, z.zapata!.h!]));
    for (const id of orden) {
      const h = antes.get(id);
      if (h === undefined) continue;
      const cambia = !cantosObra.some((x) => Math.abs(x - h) < 1e-9);
      if (!cambia && !(llegan.get(id) ?? []).some((e) => vuelve.has(e))) continue;
      vuelve.add(id);
      // Los de la tabla mayores que los elegidos, detrás: si lo que le descargan ha subido, puede hacer falta otro
      const mal = yield* hacer(id, [...cantosObra.filter((x) => !cambia || x >= h - 1e-9), ...mayoresQue(cantosObra)]);
      if (mal) return mal;
    }
  }
  // En el orden de los pilares, no en el de las centradoras
  const puesto = new Map(ids.map((id, i) => [id, i]));
  lista.sort((x, y) => puesto.get(x.pilar)! - puesto.get(y.pilar)!);

  // ─── ZC: las zapatas combinadas ────────────────────────────────────────────────────────────────
  const combinadas: CombinadaComprobada[] = [];
  const usadas = new Set(Object.keys(op.combinadas ?? {}));
  const idZC = (): string => {
    for (let n = 1; ; n++) if (!usadas.has(`ZC${n}`)) return usadas.add(`ZC${n}`), `ZC${n}`;
  };
  const porUnir: [string, ZapataCombinada][] = [];
  /** Las aisladas que se pisan y no se han unido (no alineadas, con centradoras, con un lindero que no es de un extremo): para el aviso. */
  const sinUnir: string[][] = [];
  if (op.proponer && (op.unir ?? true) && !op.soloViga) {
    const candidatos = contornos.filter((c) => {
      const z = lista.find((x) => x.pilar === c.pilar);
      return z?.origen === "propuesto" && !z.zapata?.centradoras?.length && !llegan.has(c.pilar) && !conFijas(z.zapata);
    });
    for (const g of gruposSolapados(candidatos, separacionPoligonos)) {
      const ps = ordenarAlineados(g.map((p) => pilarCombinada(hechos.get(p)!.D)));
      const lindero = ejeCombinada(ps).valido ? linderoDeGrupo(ps, (p) => hechos.get(p)?.zapata) : null;
      if (lindero === null) sinUnir.push(ps.map((p) => p.pilar));
      else porUnir.push([idZC(), { pilares: ps.map((p) => p.pilar), ...(lindero ? { lindero } : {}) }]);
    }
  }
  const quitar = (pilares: readonly string[]) => {
    for (const p of pilares) {
      const i = lista.findIndex((z) => z.pilar === p);
      if (i >= 0) lista.splice(i, 1);
      const j = contornos.findIndex((c) => c.pilar === p);
      if (j >= 0) contornos.splice(j, 1);
    }
  };
  const totalZC = combinadasPedidas.length + porUnir.length;
  for (const [id, previa, nueva] of [...combinadasPedidas.map(([i, z]) => [i, z, false] as const), ...porUnir.map(([i, z]) => [i, z, true] as const)]) {
    const h = hormigon(previa.material !== undefined ? { material: previa.material } : undefined);
    if (h.defecto) porDefecto++;
    const base = { id, pilares: [...previa.pilares], hormigon: h.nombre };
    const D0 = demandasCombinada(q, id, previa);
    // A3-11: lo que descargan en sus pilares las centradoras de otras zapatas («con y sin», como la aislada)
    const porPilar = new Map<string, Float64Array>();
    const sinDescargaZC: string[] = [];
    if (D0.valido && !nueva)
      for (const p of previa.pilares)
        for (const e of llegan.get(p) ?? []) {
          const casos = !enCombinada.has(e) && completa(hechos.get(e)?.zapata) ? hechos.get(e)?.casos?.get(p) : undefined;
          if (!casos) {
            sinDescargaZC.push(`${e} → ${p}`);
            continue;
          }
          const suma = porPilar.get(p);
          porPilar.set(p, suma ? suma.map((x, k) => x + casos[k]!) : casos);
        }
    const D = D0.valido ? { ...D0, valor: conDescargasCombinada(D0.valor, porPilar) } : D0;
    if (!D.valido) {
      if (nueva) continue;
      combinadas.push({ ...base, planta: "", origen: "sin-zapata", zapata: previa, cumple: false, aprovechamiento: null, fallan: 0, pendientes: D.diagnosticos.filter((x) => x.severidad === "error").map((x) => ({ motivo: x.mensaje })) });
      continue;
    }
    for (const x of D.diagnosticos) if (!diagnosticos.some((y) => y.codigo === x.codigo && y.mensaje === x.mensaje)) diagnosticos.push(x);
    // Con los cantos de la obra y, si no basta ninguno y no los ha dicho el usuario, uno mayor
    const cantosZC = cantosObra && (Array.isArray(pedidosCantos) || !cantosObra.length ? cantosObra : [...cantosObra, ...mayoresQue(cantosObra)]);
    const d: DatosZapata = { ...datosZapata(h.fck, armado, terreno, previa.tierras), ...(cantosZC?.length ? { cantos: cantosZC } : {}) };
    const proponer = nueva || (!!op.proponer && !op.soloViga && !(op.conservar && combinadaCompleta(previa)));
    let c: ComprobacionCombinada;
    let zapata: ZapataCombinada = previa;
    let origen: CombinadaComprobada["origen"] = "proyecto";
    let probados: number | undefined;
    if (proponer) {
      const pr = proponerCombinada(D.valor, previa, d);
      probados = pr.probados;
      c = pr.comprobacion;
      if (pr.zapata) [zapata, origen] = [pr.zapata, "propuesto"];
      else if (nueva) {
        // No se ha podido: se quedan las aisladas, con el aviso de que se pisan
        sinUnir.push([...previa.pilares]);
        continue;
      } else {
        origen = combinadaCompleta(previa) ? "proyecto" : "sin-zapata";
        c = { ...c, cumple: false, pendientes: [...c.pendientes, { motivo: `sin propuesta: ${pr.motivo}` }] };
      }
      if (pr.aviso) flexibles.push(id);
    } else if (!combinadaCompleta(previa)) {
      combinadas.push({ ...base, planta: D.valor.planta, origen: "sin-zapata", zapata: previa, cumple: false, aprovechamiento: null, fallan: 0, pendientes: [{ motivo: "la zapata combinada del proyecto no tiene sus dimensiones (L, B, h) o su parrilla inferior" }] });
      yield { fase: "comprobación", hecho: combinadas.length, total: totalZC, pieza: id };
      continue;
    } else {
      c = comprobarCombinada(D.valor, previa, d);
      op.verCombinada?.(id, { zapata: previa, datos: d, filas: c.filas });
    }
    if (sinDescargaZC.length) c = { ...c, cumple: false, pendientes: [...c.pendientes, { motivo: `no se conoce lo que descarga en su pilar la viga centradora ${sinDescargaZC.join(", ")} (la zapata excéntrica no tiene dimensiones, no se comprueba o es de otra combinada)` }] };
    if (nueva) quitar(previa.pilares);
    resumen.llamadas += c.llamadas;
    const m = manda(c);
    const losaZC = cim?.combinadas.get(id);
    const terrenoZC = losaZC && combinadaCompleta(zapata) ? presionLosa(q, losaZC, zapata.h, d) : undefined;
    const contorno = combinadaCompleta(zapata) ? contornoCombinada(D.valor.eje, c.centro, zapata.L, zapata.B) : undefined;
    if (contorno) contornos.push({ pilar: id, c: contorno });
    combinadas.push({
      ...base,
      planta: D.valor.planta,
      origen,
      zapata,
      texto: textoZapataCombinada(zapata),
      cumple: c.cumple,
      aprovechamiento: m ? finito(m.aprovechamiento) : null,
      ...(m ? { manda: fila(m) } : {}),
      fallan: c.filas.filter((f) => f.estado === "fail").length,
      pendientes: c.pendientes,
      ...(c.presion ? { presion: c.presion } : {}),
      ...(terrenoZC ? { terreno: terrenoZC } : {}),
      rigida: c.rigida,
      ...(op.filas ? { filas: c.filas.map(fila) } : {}),
      ...(probados !== undefined ? { probados } : {}),
      ...(contorno ? { contorno, centro: c.centro } : {}),
      ...(nueva ? { une: true as const } : {}),
    });
    yield { fase: proponer ? "propuesta de la tabla" : "comprobación", hecho: combinadas.length, total: totalZC, pieza: id };
  }

  // ─── CO5-j: las vigas de cimentación ───────────────────────────────────────────────────────────
  const vigas: VigaCimentacionComprobada[] = [];
  /** Las demandas de la zapata de un pilar (las ya hechas, o las suyas si lleva zapata). */
  const demandasDe = (id: string): DemandasZapata | undefined => {
    const h = hechos.get(id);
    if (h) return h.D;
    if (!conZapata.has(id)) return undefined;
    const r = demandasZapata(q, id);
    return r.valido ? r.valor : undefined;
  };
  const zapataDe = (id: string): Zapata | undefined => hechos.get(id)?.zapata ?? zapatas?.[id];
  /** NCSE-02 §4.3.2: la mayor fuerza horizontal de la base de un pilar en las combinaciones sísmicas de ELU. */
  const axiles = new Map<string, AxilAtado | null>();
  const axilDe = (id: string): AxilAtado | null => {
    if (axiles.has(id)) return axiles.get(id)!;
    let m: AxilAtado | null = null;
    for (const c of demandasDe(id)?.cargas(0).elu ?? []) {
      if (c.situacion !== "ELU-SIS") continue;
      const H = Math.hypot(c.Hx, c.Hy);
      if (H > (m?.valor ?? 0)) m = { valor: H, comb: c.comb, pilar: id };
    }
    axiles.set(id, m);
    return m;
  };
  const libres = new Set(Object.keys(op.vigas ?? {}));
  const idNuevo = (): string => {
    for (let n = 1; ; n++) if (!libres.has(`VC${n}`)) return libres.add(`VC${n}`), `VC${n}`;
  };
  const pares: { id?: string; de: string; a: string; tipo: "centradora" | "atado"; previa?: VigaCimentacion; mutua?: boolean }[] = [];
  const centradoras = new Set<string>();
  for (const e of Object.keys(zapatas ?? {}).sort())
    for (const i of zapatas![e]?.centradoras ?? []) {
      const v = vigaEntre(op.vigas, e, i);
      if (v) centradoras.add(v[0]);
      // A3-9: dos zapatas que se declaran centradora la una de la otra son una sola viga, no dos
      const mutua = pares.find((x) => x.tipo === "centradora" && x.de === i && x.a === e);
      if (mutua) mutua.mutua = true;
      else pares.push({ ...(v ? { id: v[0], previa: v[1] } : {}), de: e, a: i, tipo: "centradora" });
    }
  for (const id of Object.keys(op.vigas ?? {}).sort()) if (!centradoras.has(id) && !enEncepado.has(op.vigas![id]!.de) && !enEncepado.has(op.vigas![id]!.a)) pares.push({ id, de: op.vigas![id]!.de, a: op.vigas![id]!.a, tipo: "atado", previa: op.vigas![id]! });
  for (const par of pares) {
    if (op.ids && !pedidos.has(par.de) && !pedidos.has(par.a)) continue;
    // Fase ZT: la viga del modelo, si va en el cálculo
    const vm = par.id ? cim?.vigas.get(par.id) : undefined;
    const [Dde, Da] = [demandasDe(par.de), demandasDe(par.a)];
    const pendientes: string[] = [];
    for (const [p, D] of [[par.de, Dde], [par.a, Da]] as const) if (!D) pendientes.push(`el pilar ${p} no tiene reacción en su base (no lleva zapata)`);
    const [pde, pa] = [Dde?.punto ?? otro(par.de)?.punto, Da?.punto ?? otro(par.a)?.punto];
    if (!pde || !pa) continue;
    const dist = Math.hypot(pa[0]! - pde[0]!, pa[1]! - pde[1]!);
    const dir: [number, number] = dist > 0 ? [(pa[0]! - pde[0]!) / dist, (pa[1]! - pde[1]!) / dist] : [1, 0];
    const cara = (D: DemandasZapata | undefined, id: string, d: [number, number]): number => {
      const z = zapataDe(id);
      return D && z && z.B !== undefined && z.L !== undefined ? salida(contornoZapata(D, z as Zapata & { B: number; L: number }), D.punto, d) : 0;
    };
    let centradora: CentradoraZapata | undefined;
    if (par.tipo === "centradora" && !vm) {
      centradora = completa(hechos.get(par.de)?.zapata) ? hechos.get(par.de)?.c?.centradoras.find((x) => x.pilar === par.a) : undefined;
      if (!centradora || centradora.dCara === undefined) pendientes.push(`la zapata de ${par.de} no tiene dimensiones o no se comprueba: no se conocen los esfuerzos de su viga centradora`);
      else if (centradora.incompleta) pendientes.push(`${centradora.incompleta}: la viga no se da por comprobada`);
      // A3-9: el otro extremo es una articulación sólo si su zapata no es excéntrica a lo largo de la viga
      const za = zapataDe(par.a);
      if (!par.mutua && Da && za?.linderos?.length) {
        const g = (Da.giro * Math.PI) / 180;
        const enLaViga = za.linderos.some((l) => {
          const sg = l[0] === "+" ? 1 : -1;
          const n: [number, number] = l[1] === "x" ? [sg * Math.cos(g), sg * Math.sin(g)] : [-sg * Math.sin(g), sg * Math.cos(g)];
          return Math.abs(n[0] * dir[0] + n[1] * dir[1]) > Math.SQRT1_2;
        });
        if (enLaViga) pendientes.push(`la zapata de ${par.a} tiene un lindero en la dirección de la viga (es excéntrica a lo largo de ella): la viga no acaba en una articulación y no se comprueba así`);
      }
      if (par.mutua) pendientes.push(`las zapatas de ${par.de} y ${par.a} se declaran centradora la una de la otra: una viga que centra las dos a la vez no se comprueba (cada una se calcula con el otro extremo articulado)`);
    }
    const axil = [axilDe(par.de), axilDe(par.a)].reduce<AxilAtado | null>((m, x) => (x && x.valor > (m?.valor ?? 0) ? x : m), null);
    const [caraDe, caraA] = [centradora?.dCara ?? cara(Dde, par.de, dir), cara(Da, par.a, [-dir[0], -dir[1]])];
    const delModelo = vm ? vigaDelModelo(q, vm, par.previa?.de === par.a, dist, caraDe, caraA) : undefined;
    if (delModelo && "motivo" in delModelo) pendientes.push(delModelo.motivo);
    const dem: DemandasVigaCimentacion = {
      id: par.id ?? "",
      de: par.de,
      a: par.a,
      tipo: par.tipo,
      luz: centradora?.luz ?? dist,
      caraDe,
      caraA,
      ...(centradora ? { centradora } : {}),
      conCp: (Dde?.cargas(0).cp?.length ?? 0) > 0,
      axil,
      pendientes,
      ...(delModelo && !("motivo" in delModelo) ? delModelo : {}),
    };
    const hv = hormigon(par.previa?.material !== undefined ? { material: par.previa.material } : undefined);
    let cv: ComprobacionVigaCimentacion | null = null;
    let viga: VigaCimentacion | undefined = par.previa;
    let origen: VigaCimentacionComprobada["origen"] = vigaCompleta(par.previa) ? "proyecto" : "sin-viga";
    let probados: number | undefined;
    const motivos: { motivo: string }[] = [];
    const esta = !op.soloViga || (op.soloViga.includes(par.de) && op.soloViga.includes(par.a));
    if (op.proponer && esta && !((op.conservar || op.conservarVigas) && vigaCompleta(par.previa))) {
      const p = proponerVigaCimentacion(dem, { de: par.de, a: par.a, ...(par.previa?.b !== undefined && par.previa.h !== undefined ? { b: par.previa.b, h: par.previa.h } : {}), ...(par.previa?.material !== undefined ? { material: par.previa.material } : {}), ...(conFijas(par.previa) ? { armado: par.previa!.armado, fijas: par.previa!.fijas } : {}) }, hv.fck, armado);
      probados = p.probados;
      cv = p.comprobacion;
      if (p.viga) [viga, origen] = [p.viga, "propuesto"];
      else motivos.push({ motivo: `sin propuesta: ${p.motivo}` });
    } else if (vigaCompleta(par.previa)) {
      const { b, h, armado: suyo } = par.previa;
      cv = comprobarVigaCimentacion(dem, b, h, hv.fck, suyo, armado);
      op.verViga?.(par.de, par.a, { demandas: dem, b, h, fck: hv.fck, armado: suyo, filas: cv.filas });
    } else motivos.push({ motivo: par.previa ? "la viga del proyecto no tiene su sección (b, h) o su armado" : "la viga centradora no tiene sección ni armado en el proyecto (armado.vigasCimentacion)" });
    const filasV = cv?.filas ?? [];
    // La que manda: la que falla; si no, la de mayor aprovechamiento de las que tienen demanda (no una regla de armado)
    const pesoV = (f: FilaAtado) => (f.estado === "fail" ? 2 : f.informativa || !f.comb ? 0 : 1);
    const mv = filasV.reduce<FilaAtado | undefined>((m, f) => (!m || pesoV(f) > pesoV(m) || (pesoV(f) === pesoV(m) && f.aprovechamiento > m.aprovechamiento) ? f : m), undefined);
    const filaV = (f: FilaAtado): FilaResumenZapata => ({
      id: f.id,
      descripcion: f.descripcion,
      articulo: f.articulo,
      aprovechamiento: finito(f.aprovechamiento),
      estado: f.estado,
      ...(f.comb ? { comb: f.comb } : {}),
      ...(valorDe(f.fila) ? { valor: valorDe(f.fila) } : {}),
      ...(limiteDe(f.fila) ? { limite: limiteDe(f.fila) } : {}),
      ...(f.informativa ? { informativa: true as const } : {}),
    });
    const todosPendientes = [...(cv?.pendientes ?? pendientes.map((motivo) => ({ motivo }))), ...motivos.filter((x) => !(cv?.pendientes ?? []).some((y) => x.motivo.includes(y.motivo)))];
    const dentro = centradora?.dentro;
    const momento = Math.max(...[centradora?.superior, centradora?.inferior, dentro?.superior, dentro?.inferior].map((e) => e?.Md ?? 0));
    vigas.push({
      id: par.id ?? (origen === "propuesto" ? idNuevo() : `${par.de}–${par.a}`),
      de: par.de,
      a: par.a,
      tipo: par.tipo,
      planta: Dde?.planta ?? Da?.planta ?? "",
      origen,
      ...(viga ? { viga, texto: textoVigaCimentacion(viga) } : {}),
      hormigon: hv.nombre,
      luz: dem.luz,
      libre: Math.max(0, dem.luz - dem.caraDe - dem.caraA),
      cumple: !!cv?.cumple && !motivos.length,
      aprovechamiento: mv ? finito(mv.aprovechamiento) : null,
      ...(mv ? { manda: filaV(mv) } : {}),
      fallan: filasV.filter((f) => f.estado === "fail").length,
      pendientes: todosPendientes,
      ...(axil ? { axil } : {}),
      ...(centradora?.Vd !== undefined ? { cortante: Math.max(centradora.Vd, dentro?.cortante?.Vd ?? 0) } : {}),
      ...(momento > 0 ? { momento } : {}),
      ...(op.filas ? { filas: filasV.map(filaV) } : {}),
      ...(probados !== undefined ? { probados } : {}),
      eje: [[pde[0]!, pde[1]!], [pa[0]!, pa[1]!]],
      caras: [dem.caraDe, dem.caraA],
      fuera: [cara(Dde, par.de, [-dir[0], -dir[1]]), cara(Da, par.a, dir)],
      fck: hv.fck,
    });
  }
  for (const z of lista) {
    resumen.zapatas++;
    if (z.origen === "sin-zapata") resumen.sinZapata++;
    if (z.pendientes.length) resumen.pendientes++;
    if (z.cumple) resumen.cumplen++;
    else resumen.noCumplen++;
  }
  // Avisos
  if (terreno?.tensionAdmisible === undefined)
    diagnosticos.push({ codigo: "comprobacion/sin-tension-admisible", severidad: "aviso", mensaje: "Sin la tensión admisible del terreno (obra.terreno.tensionAdmisible, del estudio geotécnico), las zapatas no se comprueban frente al terreno (presión, vuelco y deslizamiento) ni se proponen." });
  const baja = avisoTension(terreno?.tensionAdmisible);
  if (baja) diagnosticos.push({ codigo: "comprobacion/tension-admisible-baja", severidad: "aviso", mensaje: baja });
  const faltan = [
    ...(terreno?.pesoEspecifico === undefined ? ["el peso específico de las tierras (18 kN/m³)"] : []),
    ...(terreno?.rozamiento === undefined ? ["el rozamiento con el terreno (0,5)"] : []),
    ...(terreno?.tierras === undefined && lista.some((z) => z.zapata?.tierras === undefined) ? ["las tierras sobre las zapatas (ninguna)"] : []),
    ...(armado?.recubrimientoZapatas === undefined ? [`el recubrimiento de sus parrillas (${DATOS_ARMADO.recubrimientoZapatas} mm)`] : []),
  ];
  if (faltan.length) diagnosticos.push({ codigo: "comprobacion/zapatas-por-defecto", severidad: "aviso", mensaje: `Las zapatas se comprueban con valores por defecto de lo que no está en la obra: ${faltan.join(", ")} (obra.terreno, obra.armado).`, detalles: { faltan } });
  if (porDefecto) diagnosticos.push({ codigo: "comprobacion/zapatas-hormigon-por-defecto", severidad: "aviso", mensaje: `${porDefecto} zapata${porDefecto > 1 ? "s van" : " va"} con HA-${FCK_ZAPATA}: no tienen hormigón propio ni de la obra (obra.materiales.zapatas).` });
  if (!op.proponer && resumen.sinZapata) diagnosticos.push({ codigo: "comprobacion/sin-zapata", severidad: "aviso", mensaje: `${resumen.sinZapata} de los ${resumen.zapatas} pilares con zapata no la tienen en el proyecto, o le faltan sus dimensiones o su parrilla (armado.zapatas): no se comprueban. «fem armar» las propone.` });
  // CO5-j: las vigas de cimentación
  const sinViga = vigas.filter((v) => v.origen === "sin-viga");
  if (!op.proponer && sinViga.length)
    diagnosticos.push({ codigo: "comprobacion/sin-viga-cimentacion", severidad: "aviso", mensaje: `${sinViga.length === 1 ? "Una viga de cimentación no tiene" : `${sinViga.length} vigas de cimentación no tienen`} sección o armado en el proyecto (armado.vigasCimentacion; ${sinViga.map((v) => `${v.de}–${v.a}`).join(", ")}): no se comprueban. «fem armar» las propone.`, ids: sinViga.flatMap((v) => [v.de, v.a]) });
  const vigasModelo = vigas.filter((v) => cim?.vigas.has(v.id));
  if (vigasModelo.length)
    diagnosticos.push({ codigo: "comprobacion/vigas-cimentacion-calculo", severidad: "info", mensaje: `${vigasModelo.length === vigas.length ? "Las vigas de cimentación van" : `${vigasModelo.map((v) => v.id).join(", ")} ${vigasModelo.length > 1 ? "van" : "va"}`} en el cálculo (sobre el terreno): se comprueban con sus esfuerzos del modelo entre las caras de sus zapatas (flexión, cortante y fisuración, en todas las combinaciones), con el axil de atado de la NCSE-02 §4.3.2 (la mayor fuerza horizontal de la base de sus pilares en las combinaciones sísmicas) y, si hay sismo, la flexión sísmica del modelo con esa tracción. La flecha no se comprueba (van sobre el terreno).`, ids: vigasModelo.map((v) => v.id) });
  if (vigas.length > vigasModelo.length)
    diagnosticos.push({ codigo: "comprobacion/vigas-cimentacion-hipotesis", severidad: "info", mensaje: "Las vigas de cimentación no están en el modelo de cálculo: las centradoras llevan el cortante y el momento con los que el módulo de zapatas equilibra la zapata excéntrica, y todas, el axil de atado de la NCSE-02 §4.3.2 (la mayor fuerza horizontal de la base de sus pilares en las combinaciones sísmicas). La zapata del pilar interior se comprueba con su carga entera y, además, con lo que la centradora le descarga. No se comprueban su peso, las cargas sobre ellas ni el pandeo (van contra el terreno)." });
  // NCSE-02 §4.3.2: con sismo, cada zapata, atada en dos direcciones
  if (!op.ids) {
    const d = diagnosticoAtado(q, zapatas, op.vigas, enEncepado);
    if (d) diagnosticos.push(d);
  }
  // Dos zapatas que se pisan: no son aisladas
  const caja = (c: Vec2[]) => [Math.min(...c.map((p) => p[0])), Math.min(...c.map((p) => p[1])), Math.max(...c.map((p) => p[0])), Math.max(...c.map((p) => p[1]))] as const;
  const solapadas: string[][] = [];
  for (let i = 0; i < contornos.length; i++)
    for (let j = i + 1; j < contornos.length; j++) {
      const [a, b] = [caja(contornos[i]!.c), caja(contornos[j]!.c)];
      if (a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1]) continue;
      if (momentosInterseccion({ contorno: contornos[i]!.c, huecos: [] }, contornos[j]!.c).A > 1e-6) solapadas.push([contornos[i]!.pilar, contornos[j]!.pilar]);
    }
  if (flexibles.length)
    diagnosticos.push({ codigo: "comprobacion/zapata-flexible", severidad: "aviso", mensaje: `${flexibles.length > 1 ? `Las zapatas de ${flexibles.join(", ")} se proponen flexibles` : `La zapata de ${flexibles[0]} se propone flexible`}: ningún canto de la tabla (hasta 2,00 m) ${flexibles.length > 1 ? "las deja" : "la deja"} rígida (vuelo ≤ 2h). Con vigas centradoras o una zapata combinada vuela menos.`, ids: flexibles });
  if (solapadas.length)
    diagnosticos.push({ codigo: "comprobacion/zapatas-solapadas", severidad: "aviso", mensaje: `Se pisan las zapatas de ${solapadas.map((p) => p.join(" y ")).join("; ")}: no son aisladas. Si sus pilares están alineados, únelas en una zapata combinada («Unir» en Modelo; «fem armar» las une al proponerlas); si no, hace falta una losa.`, ids: [...new Set(solapadas.flat())] });
  if (sinUnir.length)
    diagnosticos.push({ codigo: "comprobacion/zapatas-sin-unir", severidad: "aviso", mensaje: `Las zapatas de ${sinUnir.map((g) => g.join(", ")).join("; ")} se pisan y no se unen en una combinada: sus pilares no están alineados (como mucho ${15}°), llevan vigas centradoras, tienen un lindero que no es el de un extremo o la combinada no tiene propuesta. Hace falta una losa o colocarlas a mano.`, ids: [...new Set(sinUnir.flat())] });
  if (combinadas.length)
    diagnosticos.push({ codigo: "comprobacion/combinadas-hipotesis", severidad: "info", mensaje: "Las zapatas combinadas se comprueban rígidas, con la presión lineal del terreno bajo ellas (hace falta que no despeguen en ELU y que su rigidez frente al terreno lo permita, ACI 336.2R): a lo largo como una viga sobre sus pilares, a lo ancho como una banda de ancho c + h bajo cada pilar que vuela desde sus caras, y el punzonamiento de cada pilar. Están fuera del modelo de cálculo, como las aisladas." });
  const resumenVigas = { vigas: vigas.length, centradoras: vigas.filter((v) => v.tipo === "centradora").length, cumplen: vigas.filter((v) => v.cumple).length, noCumplen: vigas.filter((v) => !v.cumple).length, sinViga: sinViga.length };
  const resumenCombinadas = { combinadas: combinadas.length, cumplen: combinadas.filter((z) => z.cumple).length, noCumplen: combinadas.filter((z) => !z.cumple).length, sinZapata: combinadas.filter((z) => z.origen === "sin-zapata").length };
  return { valido: true, valor: { zapatas: lista, resumen, ...(vigas.length ? { vigas, resumenVigas } : {}), ...(combinadas.length ? { combinadas, resumenCombinadas } : {}), ...deCorridas }, diagnosticos };
}

/**
 * NCSE-02 §4.3.2: con sismo (alguna zapata con fuerza horizontal en su base en las combinaciones
 * sísmicas), cada zapata se ata a las contiguas en dos direcciones. El aviso con las que no lo están
 * (por las vigas del proyecto y las centradoras de las zapatas), o null.
 */
export function diagnosticoAtado(q: Consultas, zapatas: Record<string, Zapata> | undefined, vigas: Record<string, VigaCimentacion> | undefined, sin: ReadonlySet<string> = new Set()): Diagnostico | null {
  const todos = pilaresConZapata(q).filter((id) => !sin.has(id));
  const puntos = new Map<string, readonly number[]>();
  let conSismo = false;
  for (const id of todos) {
    const D = demandasZapata(q, id);
    if (!D.valido) continue;
    puntos.set(id, D.valor.punto);
    conSismo ||= D.valor.cargas(0).elu.some((c) => c.situacion === "ELU-SIS" && Math.hypot(c.Hx, c.Hy) > 0);
  }
  if (!conSismo) return null;
  const pares: [string, string][] = Object.values(vigas ?? {}).map((v) => [v.de, v.a]);
  for (const [e, z] of Object.entries(zapatas ?? {})) for (const i of z?.centradoras ?? []) pares.push([e, i]);
  const direcciones = new Map<string, number[]>();
  for (const [de, a] of pares) {
    const [x, y] = [puntos.get(de), puntos.get(a)];
    if (!x || !y) continue;
    const ang = Math.atan2(y[1]! - x[1]!, y[0]! - x[0]!);
    for (const p of [de, a]) direcciones.set(p, [...(direcciones.get(p) ?? []), ang]);
  }
  const dos = (l: readonly number[]) => l.some((x) => l.some((y) => Math.abs(Math.sin(x - y)) > 0.5));
  const sueltas = todos.filter((p) => puntos.has(p) && !dos(direcciones.get(p) ?? []));
  if (!sueltas.length) return null;
  return {
    codigo: "comprobacion/zapatas-sin-atar",
    severidad: "aviso",
    mensaje: `Con sismo, cada zapata se ata a las contiguas en dos direcciones (NCSE-02 §4.3.2): no lo están ${sueltas.length === puntos.size ? "ninguna" : sueltas.join(", ")}. Con ac ≥ 0,16 g hacen falta vigas de atado (armado.vigasCimentacion); con menos puede valer una solera de 15 cm a nivel de las zapatas, que aquí no se comprueba.`,
    ids: sueltas,
  };
}

/** CO5-j: el bloque `armado.vigasCimentacion` con lo propuesto (las centradoras que no estaban, con su id nuevo). */
export function armadoPropuestoVigasCimentacion(c: ComprobacionZapatas, previo: Record<string, VigaCimentacion> | undefined): Record<string, VigaCimentacion> {
  const r: Record<string, VigaCimentacion> = { ...(previo ?? {}) };
  for (const v of c.vigas ?? []) if (v.origen === "propuesto" && v.viga) r[v.id] = v.viga;
  return r;
}

/**
 * El bloque `armado.zapatas` con lo propuesto: donde se propone, lo de antes se sustituye (su posición,
 * hormigón y tierras se quedan). ZC-e: los pilares de una combinada propuesta, sin aislada.
 */
export function armadoPropuestoZapatas(c: ComprobacionZapatas, previo: Record<string, Zapata> | undefined): Record<string, Zapata> {
  const r: Record<string, Zapata> = { ...(previo ?? {}) };
  for (const z of c.zapatas) if (z.origen === "propuesto" && z.zapata) r[z.pilar] = z.zapata;
  for (const z of c.combinadas ?? []) if (z.origen === "propuesto") for (const p of z.pilares) delete r[p];
  return r;
}

/** ZC: el bloque `armado.zapatasCombinadas` con lo propuesto (las nuevas de unir aisladas, con su id). */
export function armadoPropuestoCombinadas(c: ComprobacionZapatas, previo: Record<string, ZapataCombinada> | undefined): Record<string, ZapataCombinada> {
  const r: Record<string, ZapataCombinada> = { ...(previo ?? {}) };
  for (const z of c.combinadas ?? []) if (z.origen === "propuesto" && z.zapata) r[z.id] = z.zapata;
  return r;
}

/** Lo que una combinada necesita de un pilar (lo da `DemandasZapata`). */
const pilarCombinada = (D: DemandasZapata): PilarCombinada => ({ pilar: D.pilar, punto: D.punto, giro: D.giro, cx: D.cx, cy: D.cy, circular: D.circular });

/**
 * ZC-a: el lindero de la combinada que une unas aisladas con los suyos: ninguno; «inicio» o «fin» si
 * sólo el pilar de un extremo lo tiene, mirando hacia fuera a lo largo; o null si un lindero no es así
 * (no se unen).
 */
export function linderoDeGrupo(ps: readonly PilarCombinada[], zapata: (p: string) => Zapata | undefined): "inicio" | "fin" | undefined | null {
  const ej = ejeCombinada(ps);
  if (!ej.valido) return null;
  const u = ej.eje.u;
  let r: "inicio" | "fin" | undefined;
  for (const [k, p] of ps.entries()) {
    const ls = zapata(p.pilar)?.linderos ?? [];
    if (!ls.length) continue;
    if (ls.length > 1 || r) return null;
    const t = (p.giro * Math.PI) / 180;
    const s = ls[0]![0] === "+" ? 1 : -1;
    const v = ls[0]![1] === "x" ? [s * Math.cos(t), s * Math.sin(t)] : [-s * Math.sin(t), s * Math.cos(t)];
    const dot = v[0]! * u[0] + v[1]! * u[1];
    if (k === 0 && dot < -0.999) r = "inicio";
    else if (k === ps.length - 1 && dot > 0.999) r = "fin";
    else return null;
  }
  return r;
}

/** La distancia entre dos polígonos convexos en planta: 0 si se pisan. */
function separacionPoligonos(a: readonly (readonly [number, number])[], b: readonly (readonly [number, number])[]): number {
  if (momentosInterseccion({ contorno: a as Vec2[], huecos: [] }, b as Vec2[]).A > 1e-9) return 0;
  const aSeg = (p: readonly [number, number], q: readonly [number, number], r: readonly [number, number]) => {
    const [dx, dy] = [r[0] - q[0], r[1] - q[1]];
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.min(1, Math.max(0, ((p[0] - q[0]) * dx + (p[1] - q[1]) * dy) / l2)) : 0;
    return Math.hypot(p[0] - q[0] - t * dx, p[1] - q[1] - t * dy);
  };
  let m = Infinity;
  for (const [P, Q] of [[a, b], [b, a]] as const) for (const p of P) for (let i = 0; i < Q.length; i++) m = Math.min(m, aSeg(p, Q[i]!, Q[(i + 1) % Q.length]!));
  return m;
}

/** MU4: el bloque `armado.zapatasCorridas` con lo propuesto. */
export function armadoPropuestoZapatasCorridas(c: ComprobacionZapatas, previo: Record<string, ZapataCorrida> | undefined): Record<string, ZapataCorrida> {
  return armadoPropuestoCorridas({ corridas: c.corridas ?? [], resumen: { corridas: 0, cumplen: 0, noCumplen: 0, sinZapata: 0 }, descargas: new Map(), pilaresEnMuros: new Map() }, previo);
}

/** Fase ZT: la zapata sin sus vigas centradoras (van en el modelo). */
function sinCentradoras(z: Zapata): Zapata {
  const { centradoras: _, ...resto } = z;
  return resto;
}
