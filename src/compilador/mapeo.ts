/**
 * Mapeo físico ↔ analítico (§8.1 del diseño): forma parte del artefacto de cálculo y nunca se
 * reconstruye por proximidad. Va en listas paralelas a las del modelo analítico y en registros
 * por objeto físico, todo serializable (sin `Map`).
 */
import type { Diagnostico } from "../motor/diagnosticos.ts";
import type { ModeloAnalitico } from "../motor/modelo.ts";
import type { EscalerasSismo } from "./escaleraSismo.ts";

export interface NudoMapeado {
  /** Objetos físicos que lo originan (pilares, vigas, losas, muros, apoyos); vacío en un maestro de diafragma. */
  fisicos: string[];
  planta: string;
  /** Nudo maestro (auxiliar, sin pieza) del diafragma de su planta. */
  maestro?: true;
}

export interface BarraMapeada {
  pieza: string;
  /** Una vigueta (C4) es una pieza generada: `<paño>:v<n>`. Una barra (fase BN) va entre dos niveles. */
  tipo: "viga" | "pilar" | "vigueta" | "barra";
  /** Tramo de la polilínea de la viga, o índice de la planta de la cabeza del tramo de pilar. */
  tramo: number;
  /**
   * Fase LI8: en un tramo de pilar que una rampa (o un forjado, tras un cambio de sección en la rampa)
   * sujeta a media altura, el trozo de la barra, de abajo arriba desde 0. Cada trozo se comprueba
   * aparte, con su longitud. Sin él, el tramo es un solo trozo.
   */
  trozo?: number;
  /**
   * MD3: las plantas de su inicio y de su fin, en una barra partida por lo que descansa en ella o con un
   * extremo a media altura (la planta de esos nudos no es la suya).
   */
  plantas?: readonly [string, string];
  /** Paño de una vigueta (el objeto físico, C4). */
  pano?: string;
  /**
   * Estaciones a lo largo de la pieza (m, desde el primer punto de la viga, la base del pilar o el
   * inicio de la barra)
   * de [i, i', j', j]: los nudos (proyectados sobre el eje) y los extremos del tramo flexible.
   */
  s: readonly [number, number, number, number];
  /**
   * Barra auxiliar (C3-e): prolonga la viga dentro de un muro por su fila de nudos. No es un tramo
   * de la pieza (no está en `piezas`), y sus s son las del extremo de la viga.
   */
  auxiliar?: true;
  /** Fase ZT2: un trozo de la zapata corrida de un muro sobre el terreno, a lo largo de su base (`pieza`, el muro). Es auxiliar. */
  zapata?: true;
  /**
   * Tramo de viga con torsión de equilibrio (C4-k): sujeta viguetas en voladizo sin otro apoyo, así
   * que su torsión no se reduce y hay que dimensionarlo a torsión.
   */
  torsionEquilibrio?: true;
}

export interface Mapeo {
  nudos: NudoMapeado[];
  barras: BarraMapeada[];
  /** Planta de cada restricción; las huellas (C2-d), además, su pilar, las de las vigas en un muro (C3-i), su viga, la zapata común de un núcleo (ZT2), su muro, y la articulación de una barra que descansa en otra pieza (MD3), su barra. */
  restricciones: { planta: string; pilar?: string; viga?: string; muro?: string; barra?: string }[];
  /** C2 y C3: losa o muro de cada lámina, en paralelo a `modelo.laminas` (sólo si hay láminas); las de los ábacos de un reticular (C4), marcadas. */
  laminas?: { losa?: string; muro?: string; abaco?: true }[];
  /** C2: láminas de cada losa, en orden canónico (sólo si hay losas). */
  losas?: Record<string, number[]>;
  /** C3: láminas de cada muro, por tramo, planta (de abajo arriba), columna y fila (sólo si hay muros). */
  muros?: Record<string, number[]>;
  /** ES4: las escaleras unidas a los forjados que entran en el segundo cálculo de los modos (`modelo.modal.alternativa`), y las que no, con el motivo. */
  escalerasSismo?: Omit<EscalerasSismo, "anadidos">;
  /** Barras de cada pieza física, en orden a lo largo de ella (también las de cada vigueta, C4). */
  piezas: Record<string, number[]>;
  /** C4: viguetas de cada paño unidireccional, por orden de (η, σ) (sólo si hay paños). */
  panos?: Record<string, string[]>;
  /** Nudo del eje de cada pilar en cada planta: clave `${pilar}@${planta}`. */
  nudosPilar: Record<string, number>;
  /** Nudo de cada apoyo físico. */
  apoyos: Record<string, number>;
  /**
   * Fase LV: el ancho de las vigas que se unen a la losa por sus caras (no es losa), por tramo de su
   * polilínea fuera de los muros, con su polígono en planta (sólo si hay alguno). Fase TB: también
   * las tiras de borde (`tira`), que no son losa pero no tienen caras.
   */
  anchos?: { viga: string; planta: string; b: number; poligono: [number, number][]; tira?: true }[];
  /**
   * Fase LC: por losa de cimentación, su balasto (kN/m³), los nudos con muelle (analíticos, en orden)
   * y el área tributaria de cada uno, m² (sólo si hay alguna). σ = k·(−uz) en cada nudo; la reacción
   * de su muelle es k·área·(−uz). `apoyos`: con lo horizontal coartado, los nudos que llevan el apoyo
   * (los de la losa o el maestro de su enlace: el pie de un pilar), que son también de sus reacciones.
   */
  cimentacion?: Record<string, { balasto: number; nudos: number[]; areas: number[]; apoyos?: number[] }>;
  /**
   * Fase ZT: lo que cada viga con `cimentacion` apoya en el terreno: su balasto, su ancho b (m), y sus
   * nudos con muelle, cada uno con su longitud tributaria (m): el muelle es k·b·longitud.
   */
  terrenoVigas?: Record<string, { balasto: number; b: number; nudos: number[]; longitudes: number[] }>;
  /**
   * Fase ZT2: lo que cada muro con `cimentacion` apoya en el terreno por su zapata corrida: su balasto, su
   * área (m²) y, por tramo, los nudos de su base con la K de 3×3 de cada uno sobre (uz, rx, ry), por filas
   * (la fuerza y los momentos del terreno sobre el nudo son −K·q). `comun`: la zapata común de un núcleo,
   * con su K en el maestro del enlace. `apoyos`: los nudos con su apoyo horizontal.
   */
  terrenoMuros?: Record<string, { balasto: number; area: number; tramos: { nudos: number[]; K: number[][] }[]; apoyos: number[]; comun?: { maestro: number; K: number[] } }>;
  /**
   * Fase LV: los nudos del eje de las vigas que apoya cada apoyo lineal que llega a ellas por su
   * ancho o su cara (sólo si hay alguno). No tienen por qué caer sobre su polilínea.
   */
  apoyosEnVigas?: Record<string, number[]>;
}

/** Objetos físicos de cada id analítico (nudos, barras, restricciones y casos). */
export function fisicosDeIds(modelo: ModeloAnalitico, mapeo: Mapeo): Map<string, string[]> {
  const m = new Map<string, string[]>();
  modelo.nudos.forEach((n, i) => m.set(n.id, mapeo.nudos[i]!.maestro ? [mapeo.nudos[i]!.planta] : mapeo.nudos[i]!.fisicos));
  (modelo.barras ?? []).forEach((b, i) => m.set(b.id, [mapeo.barras[i]!.pano ?? mapeo.barras[i]!.pieza]));
  (modelo.laminas ?? []).forEach((l, i) => m.set(l.id, [mapeo.laminas![i]!.losa ?? mapeo.laminas![i]!.muro!]));
  (modelo.restricciones ?? []).forEach((r, i) => m.set(r.id, [mapeo.restricciones[i]!.pilar ?? mapeo.restricciones[i]!.viga ?? mapeo.restricciones[i]!.planta]));
  for (const c of modelo.casos) m.set(c.id, [c.id]);
  return m;
}

/**
 * Traduce los diagnósticos del motor a objetos físicos: `ids` pasa a ser la lista de ids físicos
 * y los analíticos quedan en `detalles.analiticos`. El mensaje no cambia (nombra los objetos
 * analíticos, cuyos ids ya dicen la pieza y la planta).
 */
export function traducirDiagnosticos(diagnosticos: readonly Diagnostico[], modelo: ModeloAnalitico, mapeo: Mapeo): Diagnostico[] {
  const m = fisicosDeIds(modelo, mapeo);
  return diagnosticos.map((d) => {
    if (!d.ids?.length) return d;
    const fisicos = [...new Set(d.ids.flatMap((id) => m.get(id) ?? [id]))];
    return { ...d, ids: fisicos, detalles: { ...d.detalles, analiticos: d.ids } };
  });
}
