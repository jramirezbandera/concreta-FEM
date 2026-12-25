/**
 * Armadura base de las losas (fase AB, `docs/fem3d/armado.md` §2.5): el momento que cubre la
 * armadura base de cada losa y armadura (kN·m/m), que el ingeniero da para ver sólo lo que queda por
 * encima (las zonas de refuerzo). Va en el `proyecto.json` fuera del modelo, como las vistas: no entra
 * en la huella ni en el cálculo.
 *
 * La base de una losa y una armadura es la de la losa si la tiene; si no, la común; si no, no hay.
 *
 * Puro: sin IO.
 */
import { deIdPunta, idPunta, erroresArmado, erroresArmadoForjado, erroresArmadoChapa, erroresArmadoEscalera, type ArmadoEscalera, erroresArmadoViguetas, type ArmadoChapa, type ArmadoViguetas, erroresArmadoViga, erroresPlaca, erroresPunzonamiento, erroresVigaCimentacion, erroresZapata, erroresZapataCombinada, type ArmadoForjado, type ArmadoTramoPilar, type ArmadoVanoViga, type ArmaduraPunzonamiento, type PlacaPunzonamiento, type VigaCimentacion, type Zapata, type ZapataCombinada } from "../comprobaciones/armado.ts";
import { erroresEncepado, erroresMicropilote, type Encepado, type MicropiloteProyecto } from "../comprobaciones/armadoEncepados.ts";
import { erroresEncepadoCorrido, type EncepadoCorrido } from "../comprobaciones/armadoEncepadoCorrido.ts";
import { erroresDatosAcero, type DatosAcero } from "../comprobaciones/acero/datos.ts";
import { erroresDatosIncendio, type DatosIncendio } from "../comprobaciones/incendio/datos.ts";
import { erroresDatosMadera, type DatosMadera } from "../comprobaciones/madera/datos.ts";
import { erroresDatosFabrica, type DatosFabricaMuro } from "../comprobaciones/fabrica/datos.ts";
import { esFabrica } from "../compilador/fabrica.ts";
import { erroresArmadoMuro, type ArmadoMuro } from "../comprobaciones/armadoMuros.ts";
import { erroresZapataCorrida, type CentradoraCorrida, type ZapataCorrida } from "../comprobaciones/armadoCorridas.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";

/** Las cuatro armaduras de una losa: X (su dirección 1) o Y (la 2), inferior o superior. */
export const ARMADURAS = ["x-inf", "x-sup", "y-inf", "y-sup"] as const;
export type Armadura = (typeof ARMADURAS)[number];

/** El momento que cubre la armadura base de cada armadura, kN·m/m (≥ 0). La que no se da, no hay. */
export interface BasesArmado {
  "x-inf"?: number;
  "x-sup"?: number;
  "y-inf"?: number;
  "y-sup"?: number;
}

/**
 * AB: la armadura base de las losas (kN·m/m). CO: el armado en barras de los pilares y de las vigas.
 * No entra en la huella ni en el cálculo.
 */
export interface ArmadoProyecto {
  /** La base común a todas las losas, por armadura. */
  base?: BasesArmado;
  /** Por losa (su id), lo que difiere de la común. */
  losas?: Record<string, BasesArmado>;
  /**
   * CO: el armado de cada pilar (su id), por tramo: la clave es la planta de la cabeza del tramo.
   * Los datos comunes (acero, recubrimiento), en `obra.armado`.
   */
  pilares?: Record<string, Record<string, ArmadoTramoPilar>>;
  /**
   * CO2: el armado de cada viga (su id), vano a vano en su orden a lo largo de la viga (entre las
   * caras de sus apoyos); null, el vano que no lo tiene.
   */
  vigas?: Record<string, (ArmadoVanoViga | null)[]>;
  /**
   * CO3: el armado en barras de cada losa maciza o reticular (su id): la base de cada cara y
   * dirección, la parrilla de los ábacos y los refuerzos.
   */
  forjados?: Record<string, ArmadoForjado>;
  /**
   * UN2: el armado de las viguetas de hormigón de cada forjado unidireccional (su id), el mismo en todas:
   * las barras inferiores, los negativos sobre los apoyos y, si hacen falta, el montaje y los cercos.
   */
  viguetas?: Record<string, ArmadoViguetas>;
  /**
   * UN4: lo de cada forjado de chapa colaborante (su id) que no es la chapa: los puntales por vano al
   * hormigonar, la malla de arriba y los negativos sobre los apoyos.
   */
  chapas?: Record<string, ArmadoChapa>;
  /** ES2: el armado de cada escalera (su id): las barras de abajo, las de arriba y el reparto, y la viga de su rellano si la lleva. */
  escaleras?: Record<string, ArmadoEscalera>;
  /**
   * CO4: la armadura de punzonamiento de la losa junto a cada pilar (su id), por la planta de la
   * losa. Sin ella, la losa se comprueba ahí sin armadura de punzonamiento.
   */
  punzonamiento?: Record<string, Record<string, ArmaduraPunzonamiento>>;
  /**
   * PA: la placa de cada pilar de acero (su id) en cada losa a la que se une, por la planta de la
   * losa: el área cargada de su punzonamiento. Sin ella, esa unión queda pendiente.
   */
  placas?: Record<string, Record<string, PlacaPunzonamiento>>;
  /**
   * Los nudos en que las barras no caben que el ingeniero da por resueltos a su manera (segunda capa,
   * barras agrupadas…), por pilar (su id) y planta: ya no avisan. Lo pone él, en la app; no cambia
   * ninguna comprobación.
   */
  nudosResueltos?: Record<string, Record<string, NudoResuelto>>;
  /**
   * CO5: la zapata aislada de cada pilar (su id) que la lleva: su posición (linderos, vigas
   * centradoras), sus dimensiones y sus parrillas. El terreno, en `obra.terreno`.
   */
  zapatas?: Record<string, Zapata>;
  /**
   * ZC: las zapatas combinadas (su id, «ZC1»…), cada una con sus pilares alineados, sus dimensiones
   * y sus parrillas. Un pilar con combinada no lleva aislada.
   */
  zapatasCombinadas?: Record<string, ZapataCombinada>;
  /**
   * Fase EP: el micropilote de toda la obra: su tubo, su longitud y la placa de su cabeza. El terreno, en
   * `obra.terreno.capas` (o su tope, en `obra.micropilotes`).
   */
  micropilote?: MicropiloteProyecto;
  /**
   * Fase EP: el encepado de micropilotes de cada pilar (su id) que lo lleva: cuántos, a qué separación,
   * su canto y su armado. Un pilar con encepado no lleva zapata.
   */
  encepados?: Record<string, Encepado>;
  /**
   * Fase EP4: el encepado corrido de cada muro (su id) que va sobre micropilotes: en cuántas filas, a qué
   * separación, su canto y su armado. Un muro con encepado corrido no lleva zapata corrida.
   */
  encepadosCorridos?: Record<string, EncepadoCorrido>;
  /**
   * CO5-j: las vigas de cimentación (su id, «VC1»…): las centradoras (las que alguna zapata tiene en
   * sus `centradoras`) y las de atado entre zapatas, con su sección y su armado.
   */
  vigasCimentacion?: Record<string, VigaCimentacion>;
  /**
   * AE: lo que la comprobación de una pieza de acero (un pilar, una viga o una barra, por su id)
   * necesita y no está en el modelo: los coeficientes β de sus longitudes de pandeo y la distancia
   * entre arriostramientos de cada ala frente al vuelco. Lo que falta sale solo (β = 1; el ala
   * superior arriostrada si la viga tiene un forjado encima).
   */
  acero?: Record<string, DatosAcero>;
  /**
   * MD: lo mismo de cada pieza de madera (un pilar, una viga, una barra o, para sus viguetas, un paño, por su id): los β de su pandeo,
   * la distancia entre los puntos que sujetan de lado cada borde y su clase de servicio, si no es la de la obra.
   */
  madera?: Record<string, DatosMadera>;
  /** FA: lo mismo de cada muro de fábrica (su id): lo que entran en él los forjados y las vigas, y si da al interior. */
  fabrica?: Record<string, DatosFabricaMuro>;
  /**
   * IN: lo que una pieza (por su id) lleva distinto frente al fuego: su resistencia exigida, sus caras
   * expuestas y su revestimiento. Lo común, en `obra.incendio`.
   */
  incendio?: Record<string, DatosIncendio>;
  /**
   * MU3: el armado de cada muro de hormigón (su id): la parrilla vertical y horizontal de cada cara,
   * los refuerzos en rectángulos del muro desarrollado y el β de su pandeo.
   */
  muros?: Record<string, ArmadoMuro>;
  /**
   * MU4: la zapata corrida de cada muro con base (su id): un vuelo a cada lado del muro (o el lindero
   * de la medianera), su canto, su parrilla, cómo se equilibra (`reparto`) y sus vigas centradoras.
   */
  zapatasCorridas?: Record<string, ZapataCorrida>;
  /**
   * Fase ZT (`docs/fem3d/comprobaciones.md` §8.43 y §8.49): las zapatas y las vigas de cimentación,
   * dentro del modelo de cálculo, sobre el terreno (Winkler). Cada zapata con sus dimensiones es una
   * losa de cimentación de su planta (B × L, con sus linderos, del canto h) en la que se apoya su
   * pilar; cada viga de cimentación con sección, una viga entre los pies de sus pilares que apoya en el
   * terreno por su ancho, con el mismo balasto. También cada zapata combinada con sus medidas, como una losa
   * bajo sus pilares, y la zapata corrida (o la común) de cada muro, como muelles bajo su base: el muro
   * asienta y gira con ella, la excentricidad de una medianera la equilibran el muro y los forjados del
   * modelo (el `reparto` escrito no actúa) y sus centradoras son vigas de él. Lo horizontal, coartado en las zapatas, como en la
   * losa de cimentación. Con ella, las zapatas se comprueban con la presión que sale del cálculo y las
   * vigas, con sus esfuerzos del modelo. Sin ella (lo de siempre), los pilares y los muros van empotrados y
   * zapatas y vigas, fuera del modelo.
   *
   * El balasto, kN/m³, lo da siempre el ingeniero (no hay valor por defecto): sin él, la opción no se
   * aplica y se avisa. `fem balastos` compara la presión de cada zapata con varios.
   */
  cimentacionEnCalculo?: CimentacionEnCalculo;
}

/** Un nudo dado por resuelto. */
export interface NudoResuelto {
  /** Las barras que tenía al darlo por resuelto, como las escribe el programa: si cambian, vuelve a avisar. */
  barras: string;
}

/** Fase ZT: la opción de meter la cimentación en el cálculo. */
export interface CimentacionEnCalculo {
  /** Módulo de balasto vertical del terreno, kN/m³ (de la placa de 30 × 30 corregido al tamaño de la zapata: lo decide el ingeniero). */
  balasto?: number;
}

/** Fase ZT: el intervalo admisible del balasto de la cimentación en el cálculo, kN/m³ (el de `obra.terreno.balasto`). */
export const BALASTO_CALCULO = [500, 1e6] as const;

/** La base de una losa en una armadura (kN·m/m), o null si no hay. */
export function baseDe(a: ArmadoProyecto | undefined, losa: string, armadura: Armadura): number | null {
  return a?.losas?.[losa]?.[armadura] ?? a?.base?.[armadura] ?? null;
}

/** ¿Hay alguna base en esta armadura (común o de alguna losa)? */
export const hayBase = (a: ArmadoProyecto | undefined, armadura: Armadura): boolean => a?.base?.[armadura] !== undefined || Object.values(a?.losas ?? {}).some((b) => b[armadura] !== undefined);

/**
 * Lo que el esquema no ve: los valores, finitos y ≥ 0, y cada losa, una del modelo (las losas del
 * modelo son las macizas y las reticulares: las que tienen franjas).
 */
export function comprobarArmado(a: ArmadoProyecto | undefined, m: ModeloFisico): Diagnostico[] {
  if (!a) return [];
  const r: Diagnostico[] = [];
  const losas = new Set((m.losas ?? []).map((l) => l.id));
  const valores = (b: BasesArmado, donde: string, ids: string[]) => {
    for (const k of ARMADURAS) {
      const v = b[k];
      if (v !== undefined && !(Number.isFinite(v) && v >= 0)) r.push({ codigo: "armado/base", severidad: "error", mensaje: `La armadura base ${k} de ${donde} tiene que ser un número ≥ 0 (kN·m/m), y es ${String(v)}.`, ...(ids.length ? { ids } : {}), detalles: { armadura: k } });
    }
  };
  if (a.base) valores(a.base, "todas las losas", []);
  for (const [id, b] of Object.entries(a.losas ?? {})) {
    if (!losas.has(id)) r.push({ codigo: "armado/losa", severidad: "error", mensaje: `La armadura base es de «${id}», que no es una losa del modelo (las franjas son de las losas macizas y reticulares).`, ids: [id] });
    else valores(b, `la losa ${id}`, [id]);
  }
  const pilares = new Set((m.pilares ?? []).map((p) => p.id));
  const plantas = new Set(m.plantas.map((p) => p.id));
  for (const [id, tramos] of Object.entries(a.pilares ?? {})) {
    if (!pilares.has(id)) {
      r.push({ codigo: "armado/pilar", severidad: "error", mensaje: `Hay un armado de «${id}», que no es un pilar del modelo.`, ids: [id] });
      continue;
    }
    for (const [planta, t] of Object.entries(tramos)) {
      if (!plantas.has(planta)) r.push({ codigo: "armado/planta", severidad: "error", mensaje: `El armado del pilar ${id} tiene un tramo en «${planta}», que no es una planta del modelo (cada tramo va por la planta de su cabeza).`, ids: [id] });
      for (const e of erroresArmado(t)) r.push({ codigo: "armado/barras", severidad: "error", mensaje: `El armado del pilar ${id} en ${planta} no vale: ${e}.`, ids: [id], detalles: { planta } });
    }
  }
  const vigas = new Set((m.vigas ?? []).map((v) => v.id));
  for (const [id, vanos] of Object.entries(a.vigas ?? {})) {
    if (!vigas.has(id)) {
      r.push({ codigo: "armado/viga", severidad: "error", mensaje: `Hay un armado de «${id}», que no es una viga del modelo.`, ids: [id] });
      continue;
    }
    if (!Array.isArray(vanos)) {
      r.push({ codigo: "armado/barras", severidad: "error", mensaje: `El armado de la viga ${id} tiene que ser la lista de sus vanos, en su orden.`, ids: [id] });
      continue;
    }
    vanos.forEach((t, i) => {
      if (t === null) return;
      for (const e of erroresArmadoViga(t)) r.push({ codigo: "armado/barras", severidad: "error", mensaje: `El armado de la viga ${id} en su vano ${i} no vale: ${e}.`, ids: [id], detalles: { vano: i } });
    });
  }
  for (const [id, porPlanta] of Object.entries(a.punzonamiento ?? {})) {
    // CO4-9: también la de la punta de un muro («M2:inicio», «M2:fin»)
    const punta = deIdPunta(id);
    if (!pilares.has(id) && !(punta && (m.muros ?? []).some((w) => w.id === punta.muro))) {
      r.push({ codigo: "armado/pilar", severidad: "error", mensaje: `Hay una armadura de punzonamiento de «${id}», que no es un pilar del modelo ni la punta de un muro («M2:inicio» o «M2:fin»).`, ids: [id] });
      continue;
    }
    for (const [planta, t] of Object.entries(porPlanta ?? {})) {
      if (!plantas.has(planta)) r.push({ codigo: "armado/planta", severidad: "error", mensaje: `La armadura de punzonamiento del pilar ${id} está en «${planta}», que no es una planta del modelo (va por la planta de la losa).`, ids: [id] });
      for (const e of erroresPunzonamiento(t)) r.push({ codigo: "armado/barras", severidad: "error", mensaje: `La armadura de punzonamiento del pilar ${id} en ${planta} no vale: ${e}.`, ids: [id], detalles: { planta } });
    }
  }
  for (const [id, porPlanta] of Object.entries(a.placas ?? {})) {
    if (!pilares.has(id)) {
      r.push({ codigo: "armado/pilar", severidad: "error", mensaje: `Hay una placa de «${id}», que no es un pilar del modelo.`, ids: [id] });
      continue;
    }
    for (const [planta, t] of Object.entries(porPlanta ?? {})) {
      if (!plantas.has(planta)) r.push({ codigo: "armado/planta", severidad: "error", mensaje: `La placa del pilar ${id} está en «${planta}», que no es una planta del modelo (va por la planta de la losa).`, ids: [id] });
      for (const e of erroresPlaca(t)) r.push({ codigo: "armado/placa", severidad: "error", mensaje: `La placa del pilar ${id} en ${planta} no vale: ${e}.`, ids: [id], detalles: { planta } });
    }
  }
  for (const [id, porPlanta] of Object.entries(a.nudosResueltos ?? {})) {
    if (!pilares.has(id)) r.push({ codigo: "armado/pilar", severidad: "error", mensaje: `Hay un nudo resuelto de «${id}», que no es un pilar del modelo.`, ids: [id] });
    else for (const planta of Object.keys(porPlanta ?? {})) if (!plantas.has(planta)) r.push({ codigo: "armado/planta", severidad: "error", mensaje: `El nudo resuelto del pilar ${id} está en «${planta}», que no es una planta del modelo.`, ids: [id] });
  }
  const materiales = new Map(m.materiales.map((x) => [x.id, x]));
  const pilarDe = new Map((m.pilares ?? []).map((p) => [p.id, p]));
  for (const [id, z] of Object.entries(a.zapatas ?? {})) {
    const p = pilarDe.get(id);
    if (!p) {
      r.push({ codigo: "armado/pilar", severidad: "error", mensaje: `Hay una zapata de «${id}», que no es un pilar del modelo.`, ids: [id] });
      continue;
    }
    if (p.base === "ninguno") r.push({ codigo: "armado/zapata", severidad: "error", mensaje: `El pilar ${id} lleva zapata, pero nace sobre otra pieza (base «ninguno»): no llega a la cimentación.`, ids: [id] });
    for (const e of erroresZapata(z)) r.push({ codigo: "armado/zapata", severidad: "error", mensaje: `La zapata del pilar ${id} no vale: ${e}.`, ids: [id] });
    if (z && typeof z === "object") {
      if (z.material !== undefined) {
        const mat = materiales.get(z.material);
        if (!mat) r.push({ codigo: "armado/zapata", severidad: "error", mensaje: `La zapata del pilar ${id} es de «${z.material}», que no es un material del modelo.`, ids: [id, z.material] });
        else if (mat.tipo !== "hormigon") r.push({ codigo: "armado/zapata", severidad: "error", mensaje: `La zapata del pilar ${id} es de «${z.material}», que no es un hormigón.`, ids: [id, z.material] });
      }
      for (const c of Array.isArray(z.centradoras) ? z.centradoras : []) {
        if (c === id) r.push({ codigo: "armado/zapata", severidad: "error", mensaje: `La viga centradora de la zapata del pilar ${id} va a él mismo: va al pilar interior.`, ids: [id] });
        else if (!pilarDe.has(c)) r.push({ codigo: "armado/zapata", severidad: "error", mensaje: `La viga centradora de la zapata del pilar ${id} va a «${c}», que no es un pilar del modelo.`, ids: [id] });
      }
    }
  }
  // ZC: las zapatas combinadas, con pilares del modelo que llegan a la cimentación, sin aislada ni otra combinada
  const enCombinada = new Map<string, string>();
  for (const [id, z] of Object.entries(a.zapatasCombinadas ?? {})) {
    for (const e of erroresZapataCombinada(z)) r.push({ codigo: "armado/zapata-combinada", severidad: "error", mensaje: `La zapata combinada ${id} no vale: ${e}.`, ids: [id] });
    if (!z || typeof z !== "object" || !Array.isArray(z.pilares)) continue;
    for (const p of z.pilares) {
      const pilar = pilarDe.get(p);
      if (!pilar) r.push({ codigo: "armado/zapata-combinada", severidad: "error", mensaje: `La zapata combinada ${id} lleva «${p}», que no es un pilar del modelo.`, ids: [id] });
      else if (pilar.base === "ninguno") r.push({ codigo: "armado/zapata-combinada", severidad: "error", mensaje: `La zapata combinada ${id} lleva el pilar ${p}, que nace sobre otra pieza: no llega a la cimentación.`, ids: [id, p] });
      if (a.zapatas?.[p]) r.push({ codigo: "armado/zapata-combinada", severidad: "error", mensaje: `El pilar ${p} tiene zapata aislada y va también en la combinada ${id}: una de las dos sobra.`, ids: [id, p] });
      const otra = enCombinada.get(p);
      if (otra && otra !== id) r.push({ codigo: "armado/zapata-combinada", severidad: "error", mensaje: `El pilar ${p} va en dos zapatas combinadas (${otra} y ${id}).`, ids: [id, p] });
      enCombinada.set(p, id);
    }
    const plantas = new Set(z.pilares.map((p) => pilarDe.get(p)?.desde).filter((x) => x !== undefined));
    if (plantas.size > 1) r.push({ codigo: "armado/zapata-combinada", severidad: "error", mensaje: `Los pilares de la zapata combinada ${id} no arrancan en la misma planta.`, ids: [id] });
    if (z.material !== undefined) {
      const mat = materiales.get(z.material);
      if (!mat || mat.tipo !== "hormigon") r.push({ codigo: "armado/zapata-combinada", severidad: "error", mensaje: `La zapata combinada ${id} es de «${z.material}», que no es un hormigón del modelo.`, ids: [id, z.material] });
    }
  }
  // EP: el micropilote de la obra y los encepados, de pilares que llegan a la cimentación y sin zapata
  if (a.micropilote !== undefined) for (const e of erroresMicropilote(a.micropilote)) r.push({ codigo: "armado/micropilote", severidad: "error", mensaje: `El micropilote de la obra no vale: ${e}.` });
  for (const [id, e] of Object.entries(a.encepados ?? {})) {
    const p = pilarDe.get(id);
    if (!p) {
      r.push({ codigo: "armado/pilar", severidad: "error", mensaje: `Hay un encepado de «${id}», que no es un pilar del modelo.`, ids: [id] });
      continue;
    }
    if (p.base === "ninguno") r.push({ codigo: "armado/encepado", severidad: "error", mensaje: `El pilar ${id} lleva encepado, pero nace sobre otra pieza (base «ninguno»): no llega a la cimentación.`, ids: [id] });
    for (const x of erroresEncepado(e)) r.push({ codigo: "armado/encepado", severidad: "error", mensaje: `El encepado del pilar ${id} no vale: ${x}.`, ids: [id] });
    if (a.zapatas?.[id]) r.push({ codigo: "armado/encepado", severidad: "error", mensaje: `El pilar ${id} tiene zapata y encepado: uno de los dos sobra.`, ids: [id] });
    const zc = enCombinada.get(id);
    if (zc) r.push({ codigo: "armado/encepado", severidad: "error", mensaje: `El pilar ${id} tiene encepado y va también en la zapata combinada ${zc}: uno de los dos sobra.`, ids: [id, zc] });
    if (e && typeof e === "object" && e.material !== undefined && materiales.get(e.material)?.tipo !== "hormigon") r.push({ codigo: "armado/encepado", severidad: "error", mensaje: `El encepado del pilar ${id} es de «${e.material}», que no es un hormigón del modelo.`, ids: [id, e.material] });
  }
  // Fase ZT: el balasto de la cimentación en el cálculo (sin él, se avisa al aplicarla: no es un error)
  const ce = a.cimentacionEnCalculo as unknown;
  if (ce !== undefined) {
    if (!ce || typeof ce !== "object" || Array.isArray(ce)) r.push({ codigo: "armado/cimentacion-calculo", severidad: "error", mensaje: "La cimentación en el cálculo (cimentacionEnCalculo) tiene que ser { balasto } (kN/m³)." });
    else {
      const k = (ce as Record<string, unknown>).balasto;
      if (k !== undefined && !(typeof k === "number" && Number.isFinite(k) && k >= BALASTO_CALCULO[0] && k <= BALASTO_CALCULO[1]))
        r.push({ codigo: "armado/cimentacion-calculo", severidad: "error", mensaje: `El balasto de la cimentación en el cálculo tiene que ser un número entre ${BALASTO_CALCULO[0]} y ${BALASTO_CALCULO[1]} kN/m³, y es ${String(k)}.` });
    }
  }
  const pares = new Set<string>();
  for (const [id, v] of Object.entries(a.vigasCimentacion ?? {})) {
    for (const e of erroresVigaCimentacion(v)) r.push({ codigo: "armado/viga-cimentacion", severidad: "error", mensaje: `La viga de cimentación ${id} no vale: ${e}.`, ids: [id] });
    if (!v || typeof v !== "object" || typeof v.de !== "string" || typeof v.a !== "string") continue;
    for (const p of [v.de, v.a]) {
      const pilar = pilarDe.get(p);
      if (!pilar) r.push({ codigo: "armado/viga-cimentacion", severidad: "error", mensaje: `La viga de cimentación ${id} va a «${p}», que no es un pilar del modelo.`, ids: [id] });
      else if (pilar.base === "ninguno") r.push({ codigo: "armado/viga-cimentacion", severidad: "error", mensaje: `La viga de cimentación ${id} va al pilar ${p}, que nace sobre otra pieza: no llega a la cimentación.`, ids: [id, p] });
    }
    const par = [v.de, v.a].sort().join(" ↔ ");
    if (pares.has(par)) r.push({ codigo: "armado/viga-cimentacion", severidad: "error", mensaje: `Hay dos vigas de cimentación entre ${v.de} y ${v.a} (${id} sobra).`, ids: [id] });
    pares.add(par);
    if (v.material !== undefined) {
      const mat = materiales.get(v.material);
      if (!mat || mat.tipo !== "hormigon") r.push({ codigo: "armado/viga-cimentacion", severidad: "error", mensaje: `La viga de cimentación ${id} es de «${v.material}», que no es un hormigón del modelo.`, ids: [id, v.material] });
    }
  }
  const lineales = new Set([...(m.pilares ?? []), ...(m.vigas ?? []), ...(m.barras ?? [])].map((x) => x.id));
  // MD2: los de la madera y el incendio, también de un forjado de viguetas (por su id, para todas ellas)
  const panos = new Set((m.panos ?? []).map((x) => x.id));
  for (const [id, d] of Object.entries(a.acero ?? {})) {
    if (!lineales.has(id) && !panos.has(id)) r.push({ codigo: "armado/acero", severidad: "error", mensaje: `Hay datos de acero de «${id}», que no es un pilar, una viga, una barra ni un forjado de viguetas del modelo.`, ids: [id] });
    for (const e of erroresDatosAcero(d)) r.push({ codigo: "armado/acero", severidad: "error", mensaje: `Los datos de acero de ${id} no valen: ${e}.`, ids: [id] });
  }
  for (const [id, d] of Object.entries(a.madera ?? {})) {
    if (!lineales.has(id) && !panos.has(id)) r.push({ codigo: "armado/madera", severidad: "error", mensaje: `Hay datos de madera de «${id}», que no es un pilar, una viga, una barra ni un forjado de viguetas del modelo.`, ids: [id] });
    if (d?.cargaCompartida !== undefined && !panos.has(id)) r.push({ codigo: "armado/madera", severidad: "error", mensaje: `La carga compartida (ksys) es de las viguetas de un forjado, y «${id}» no lo es.`, ids: [id] });
    for (const e of erroresDatosMadera(d)) r.push({ codigo: "armado/madera", severidad: "error", mensaje: `Los datos de madera de ${id} no valen: ${e}.`, ids: [id] });
  }
  for (const [id, d] of Object.entries(a.fabrica ?? {})) {
    const w = (m.muros ?? []).find((x) => x.id === id);
    if (!w || !esFabrica(materiales.get(w.material))) r.push({ codigo: "armado/fabrica", severidad: "error", mensaje: `Hay datos de fábrica de «${id}», que no es un muro de fábrica del modelo.`, ids: [id] });
    for (const e of erroresDatosFabrica(d, w ? 1000 * w.espesor : undefined)) r.push({ codigo: "armado/fabrica", severidad: "error", mensaje: `Los datos de fábrica de ${id} no valen: ${e}.`, ids: [id] });
  }
  for (const [id, d] of Object.entries(a.incendio ?? {})) {
    const esLosa = (m.losas ?? []).some((l) => l.id === id);
    if (!lineales.has(id) && !panos.has(id) && !esLosa && !(m.muros ?? []).some((w) => w.id === id)) r.push({ codigo: "armado/incendio", severidad: "error", mensaje: `Hay datos de incendio de «${id}», que no es un pilar, una viga, una barra, un forjado ni un muro del modelo.`, ids: [id] });
    if (d?.relacionLuces !== undefined && !esLosa) r.push({ codigo: "armado/incendio", severidad: "error", mensaje: `La relación de luces es de una losa, y «${id}» no lo es.`, ids: [id] });
    for (const e of erroresDatosIncendio(d)) r.push({ codigo: "armado/incendio", severidad: "error", mensaje: `Los datos de incendio de ${id} no valen: ${e}.`, ids: [id] });
  }
  for (const [id, d] of Object.entries(a.viguetas ?? {})) {
    if (!panos.has(id)) r.push({ codigo: "armado/viguetas", severidad: "error", mensaje: `Hay un armado de viguetas de «${id}», que no es un forjado unidireccional del modelo.`, ids: [id] });
    for (const e of erroresArmadoViguetas(d)) r.push({ codigo: "armado/barras", severidad: "error", mensaje: `El armado de las viguetas de ${id} no vale: ${e}.`, ids: [id] });
  }
  const conChapa = new Set((m.panos ?? []).filter((x) => x.chapa).map((x) => x.id));
  for (const [id, d] of Object.entries(a.chapas ?? {})) {
    if (!conChapa.has(id)) r.push({ codigo: "armado/chapa", severidad: "error", mensaje: `Hay puntales y armaduras de chapa colaborante de «${id}», que no es un forjado de chapa del modelo.`, ids: [id] });
    for (const e of erroresArmadoChapa(d)) r.push({ codigo: "armado/barras", severidad: "error", mensaje: `Lo del forjado de chapa ${id} no vale: ${e}.`, ids: [id] });
  }
  for (const [id, d] of Object.entries(a.escaleras ?? {})) {
    if (!(m.escaleras ?? []).some((x) => x.id === id)) r.push({ codigo: "armado/escalera", severidad: "error", mensaje: `Hay un armado de escalera de «${id}», que no es una escalera del modelo.`, ids: [id] });
    for (const e of erroresArmadoEscalera(d)) r.push({ codigo: "armado/barras", severidad: "error", mensaje: `El armado de la escalera ${id} no vale: ${e}.`, ids: [id] });
  }
  const deMuro = new Map((m.muros ?? []).map((w) => [w.id, w]));
  for (const [id, w] of Object.entries(a.muros ?? {})) {
    const muro = deMuro.get(id);
    if (!muro) {
      r.push({ codigo: "armado/muro", severidad: "error", mensaje: `Hay un armado de «${id}», que no es un muro del modelo.`, ids: [id] });
      continue;
    }
    if (materiales.get(muro.material)?.tipo !== "hormigon") r.push({ codigo: "armado/muro", severidad: "error", mensaje: `El muro ${id} lleva armado y no es de hormigón (${muro.material}).`, ids: [id] });
    for (const e of erroresArmadoMuro(w)) r.push({ codigo: "armado/barras", severidad: "error", mensaje: `El armado del muro ${id} no vale: ${e}.`, ids: [id] });
  }
  // EP4: los encepados corridos, de muros con base y sin zapata corrida
  for (const [id, e] of Object.entries(a.encepadosCorridos ?? {})) {
    const muro = deMuro.get(id);
    if (!muro) {
      r.push({ codigo: "armado/encepado-corrido", severidad: "error", mensaje: `Hay un encepado corrido de «${id}», que no es un muro del modelo.`, ids: [id] });
      continue;
    }
    if (muro.base === "ninguno") r.push({ codigo: "armado/encepado-corrido", severidad: "error", mensaje: `El muro ${id} lleva encepado corrido, pero nace sobre otra pieza (base «ninguno»): no llega a la cimentación.`, ids: [id] });
    for (const x of erroresEncepadoCorrido(e)) r.push({ codigo: "armado/encepado-corrido", severidad: "error", mensaje: `El encepado corrido del muro ${id} no vale: ${x}.`, ids: [id] });
    if (a.zapatasCorridas?.[id]) r.push({ codigo: "armado/encepado-corrido", severidad: "error", mensaje: `El muro ${id} tiene zapata corrida y encepado corrido: uno de los dos sobra.`, ids: [id] });
    if (e && typeof e === "object" && e.material !== undefined && materiales.get(e.material)?.tipo !== "hormigon") r.push({ codigo: "armado/encepado-corrido", severidad: "error", mensaje: `El encepado corrido del muro ${id} es de «${e.material}», que no es un hormigón del modelo.`, ids: [id] });
  }
  // MU4: las zapatas corridas, de muros con base; sus centradoras, a pilares del modelo que llegan a la cimentación
  for (const [id, z] of Object.entries(a.zapatasCorridas ?? {})) {
    const muro = deMuro.get(id);
    if (!muro) {
      r.push({ codigo: "armado/zapata-corrida", severidad: "error", mensaje: `Hay una zapata corrida de «${id}», que no es un muro del modelo.`, ids: [id] });
      continue;
    }
    if (muro.base === "ninguno") r.push({ codigo: "armado/zapata-corrida", severidad: "error", mensaje: `El muro ${id} lleva zapata corrida, pero nace sobre otra pieza (base «ninguno»): no llega a la cimentación.`, ids: [id] });
    for (const e of erroresZapataCorrida(z)) r.push({ codigo: "armado/zapata-corrida", severidad: "error", mensaje: `La zapata corrida del muro ${id} no vale: ${e}.`, ids: [id] });
    if (!z || typeof z !== "object") continue;
    for (const k of Object.keys(z.tramos ?? {})) if (Number(k) > muro.puntos.length - 1) r.push({ codigo: "armado/zapata-corrida", severidad: "error", mensaje: `La zapata corrida del muro ${id} da vuelos al tramo ${k}, y el muro tiene ${muro.puntos.length - 1}.`, ids: [id] });
    for (const c of Object.keys(z.centradoras && typeof z.centradoras === "object" ? z.centradoras : {})) {
      const pilar = pilarDe.get(c);
      if (!pilar) r.push({ codigo: "armado/zapata-corrida", severidad: "error", mensaje: `Una viga centradora de la zapata corrida del muro ${id} va a «${c}», que no es un pilar del modelo.`, ids: [id] });
      else if (pilar.base === "ninguno") r.push({ codigo: "armado/zapata-corrida", severidad: "error", mensaje: `Una viga centradora de la zapata corrida del muro ${id} va al pilar ${c}, que nace sobre otra pieza: no llega a la cimentación.`, ids: [id, c] });
    }
    if (z.material !== undefined) {
      const mat = materiales.get(z.material);
      if (!mat || mat.tipo !== "hormigon") r.push({ codigo: "armado/zapata-corrida", severidad: "error", mensaje: `La zapata corrida del muro ${id} es de «${z.material}», que no es un hormigón del modelo.`, ids: [id, z.material] });
    }
  }
  const deLosa = new Map((m.losas ?? []).map((l) => [l.id, l]));
  for (const [id, f] of Object.entries(a.forjados ?? {})) {
    const l = deLosa.get(id);
    if (!l) {
      r.push({ codigo: "armado/losa", severidad: "error", mensaje: `Hay un armado de «${id}», que no es una losa del modelo (se arman las losas macizas y reticulares).`, ids: [id] });
      continue;
    }
    if (!f || typeof f !== "object") {
      r.push({ codigo: "armado/barras", severidad: "error", mensaje: `El armado de la losa ${id} no vale.`, ids: [id] });
      continue;
    }
    for (const e of erroresArmadoForjado(f, l.reticular !== undefined)) r.push({ codigo: "armado/barras", severidad: "error", mensaje: `El armado de la losa ${id} no vale: ${e}.`, ids: [id] });
  }
  return r;
}

/** El bloque sin lo vacío (una losa sin valores, un bloque sin nada): undefined si no queda nada. */
export function limpiarArmado(a: ArmadoProyecto | undefined): ArmadoProyecto | undefined {
  if (!a) return undefined;
  const limpio = (b: BasesArmado | undefined): BasesArmado | undefined => {
    if (!b) return undefined;
    // Una clave que no es una armadura se queda, para que la rechace el esquema
    const c: Record<string, number> = {};
    for (const [k, v] of Object.entries(b)) if (v !== undefined) c[k] = v;
    return Object.keys(c).length ? c : undefined;
  };
  const base = limpio(a.base);
  const losas: Record<string, BasesArmado> = {};
  for (const id of Object.keys(a.losas ?? {}).sort()) {
    const b = limpio(a.losas![id]);
    if (b) losas[id] = b;
  }
  const pilares: Record<string, Record<string, ArmadoTramoPilar>> = {};
  for (const id of Object.keys(a.pilares ?? {}).sort()) if (Object.keys(a.pilares![id]!).length) pilares[id] = a.pilares![id]!;
  const vigas: Record<string, (ArmadoVanoViga | null)[]> = {};
  for (const id of Object.keys(a.vigas ?? {}).sort()) if (a.vigas![id]!.some((v) => v !== null)) vigas[id] = a.vigas![id]!;
  const forjados: Record<string, ArmadoForjado> = {};
  for (const id of Object.keys(a.forjados ?? {}).sort()) forjados[id] = a.forjados![id]!;
  const viguetas: Record<string, ArmadoViguetas> = {};
  for (const id of Object.keys(a.viguetas ?? {}).sort()) viguetas[id] = a.viguetas![id]!;
  const chapas: Record<string, ArmadoChapa> = {};
  for (const id of Object.keys(a.chapas ?? {}).sort()) chapas[id] = a.chapas![id]!;
  const escaleras: Record<string, ArmadoEscalera> = {};
  for (const id of Object.keys(a.escaleras ?? {}).sort()) escaleras[id] = a.escaleras![id]!;
  const placas: Record<string, Record<string, PlacaPunzonamiento>> = {};
  for (const id of Object.keys(a.placas ?? {}).sort()) if (Object.keys(a.placas![id] ?? {}).length) placas[id] = a.placas![id]!;
  const punzonamiento: Record<string, Record<string, ArmaduraPunzonamiento>> = {};
  for (const id of Object.keys(a.punzonamiento ?? {}).sort()) if (Object.keys(a.punzonamiento![id] ?? {}).length) punzonamiento[id] = a.punzonamiento![id]!;
  const nudosResueltos: Record<string, Record<string, NudoResuelto>> = {};
  for (const id of Object.keys(a.nudosResueltos ?? {}).sort()) if (Object.keys(a.nudosResueltos![id] ?? {}).length) nudosResueltos[id] = a.nudosResueltos![id]!;
  const zapatas: Record<string, Zapata> = {};
  for (const id of Object.keys(a.zapatas ?? {}).sort()) zapatas[id] = a.zapatas![id]!;
  // EP: un encepado sin nada escrito vale (el pilar va sobre micropilotes: lo demás lo propone el programa)
  const encepados: Record<string, Encepado> = {};
  for (const id of Object.keys(a.encepados ?? {}).sort()) encepados[id] = a.encepados![id]!;
  const encepadosCorridos: Record<string, EncepadoCorrido> = {};
  for (const id of Object.keys(a.encepadosCorridos ?? {}).sort()) encepadosCorridos[id] = a.encepadosCorridos![id]!;
  const vigasCimentacion: Record<string, VigaCimentacion> = {};
  for (const id of Object.keys(a.vigasCimentacion ?? {}).sort()) vigasCimentacion[id] = a.vigasCimentacion![id]!;
  const zapatasCombinadas: Record<string, ZapataCombinada> = {};
  for (const id of Object.keys(a.zapatasCombinadas ?? {}).sort()) zapatasCombinadas[id] = a.zapatasCombinadas![id]!;
  const acero: Record<string, DatosAcero> = {};
  for (const id of Object.keys(a.acero ?? {}).sort()) if (a.acero![id] && Object.keys(a.acero![id]!).length) acero[id] = a.acero![id]!;
  const conDatos = <T extends object>(de: Record<string, T> | undefined): Record<string, T> => Object.fromEntries(Object.keys(de ?? {}).sort().flatMap((id) => (de![id] && Object.keys(de![id]!).length ? [[id, de![id]!]] : [])));
  const [madera, fabrica, incendio] = [conDatos(a.madera), conDatos(a.fabrica), conDatos(a.incendio)];
  const muros: Record<string, ArmadoMuro> = {};
  for (const id of Object.keys(a.muros ?? {}).sort()) muros[id] = a.muros![id]!;
  const zapatasCorridas: Record<string, ZapataCorrida> = {};
  for (const id of Object.keys(a.zapatasCorridas ?? {}).sort()) zapatasCorridas[id] = a.zapatasCorridas![id]!;
  const r: ArmadoProyecto = {
    ...(a.cimentacionEnCalculo ? { cimentacionEnCalculo: a.cimentacionEnCalculo } : {}),
    ...(base ? { base } : {}),
    ...(Object.keys(losas).length ? { losas } : {}),
    ...(Object.keys(pilares).length ? { pilares } : {}),
    ...(Object.keys(vigas).length ? { vigas } : {}),
    ...(Object.keys(forjados).length ? { forjados } : {}),
    ...(Object.keys(viguetas).length ? { viguetas } : {}),
    ...(Object.keys(chapas).length ? { chapas } : {}),
    ...(Object.keys(escaleras).length ? { escaleras } : {}),
    ...(Object.keys(punzonamiento).length ? { punzonamiento } : {}),
    ...(Object.keys(placas).length ? { placas } : {}),
    ...(Object.keys(nudosResueltos).length ? { nudosResueltos } : {}),
    ...(Object.keys(zapatas).length ? { zapatas } : {}),
    ...(a.micropilote && Object.keys(a.micropilote).length ? { micropilote: a.micropilote } : {}),
    ...(Object.keys(encepados).length ? { encepados } : {}),
    ...(Object.keys(encepadosCorridos).length ? { encepadosCorridos } : {}),
    ...(Object.keys(vigasCimentacion).length ? { vigasCimentacion } : {}),
    ...(Object.keys(zapatasCombinadas).length ? { zapatasCombinadas } : {}),
    ...(Object.keys(acero).length ? { acero } : {}),
    ...(Object.keys(madera).length ? { madera } : {}),
    ...(Object.keys(fabrica).length ? { fabrica } : {}),
    ...(Object.keys(incendio).length ? { incendio } : {}),
    ...(Object.keys(muros).length ? { muros } : {}),
    ...(Object.keys(zapatasCorridas).length ? { zapatasCorridas } : {}),
  };
  return Object.keys(r).length ? r : undefined;
}

/**
 * El bloque tras una operación del editor que cambia el modelo de `antes` a `despues`: las losas
 * renombradas (`viejo → nuevo`) con su nuevo id, y sin las que se borraron. Lo que ya no era una losa
 * antes se queda como está (lo dice `comprobarArmado`; no se pierde en silencio).
 */
export function seguirLosas(a: ArmadoProyecto | undefined, renombres: ReadonlyMap<string, string>, antes: ModeloFisico, despues: ModeloFisico): ArmadoProyecto | undefined {
  if (!a?.losas && !a?.forjados) return a;
  const eran = new Set((antes.losas ?? []).map((l) => l.id));
  const son = new Set((despues.losas ?? []).map((l) => l.id));
  const seguir = <T,>(de: Record<string, T> | undefined): Record<string, T> | undefined => {
    if (!de) return undefined;
    const r: Record<string, T> = {};
    for (const [id, b] of Object.entries(de)) {
      const n = renombres.get(id) ?? id;
      if (eran.has(id) && !son.has(n)) continue;
      r[n] = b;
    }
    return r;
  };
  const [losas, forjados] = [seguir(a.losas), seguir(a.forjados)];
  return limpiarArmado({ ...a, ...(losas ? { losas } : {}), ...(forjados ? { forjados } : {}) });
}

/**
 * Lo mismo con el armado de los pilares: el pilar renombrado, con su nuevo id; el borrado, fuera; y
 * los tramos, con el nuevo id de su planta (sin los de una planta borrada).
 */
export function seguirPilares(a: ArmadoProyecto | undefined, renombres: ReadonlyMap<string, string>, antes: ModeloFisico, despues: ModeloFisico): ArmadoProyecto | undefined {
  if (!a?.pilares && !a?.punzonamiento && !a?.placas && !a?.nudosResueltos) return a;
  // CO4-9: con las puntas de los muros («M2:inicio»), que siguen a su muro
  const conPuntas = (x: ModeloFisico) => new Set([...(x.pilares ?? []).map((p) => p.id), ...(x.muros ?? []).flatMap((m) => [idPunta(m.id, "inicio"), idPunta(m.id, "fin")])]);
  const eran = conPuntas(antes);
  const son = conPuntas(despues);
  const nuevoId = (id: string): string => {
    const p = deIdPunta(id);
    const muro = p && renombres.get(p.muro);
    return renombres.get(id) ?? (muro ? idPunta(muro, p.extremo) : id);
  };
  const eranPlantas = new Set(antes.plantas.map((p) => p.id));
  const sonPlantas = new Set(despues.plantas.map((p) => p.id));
  let cambia = false;
  /** Un bloque por pilar y planta (el armado de sus tramos, o la armadura de punzonamiento, CO4, la placa, PA, o el nudo resuelto). */
  const seguir = <T,>(de: Record<string, Record<string, T>> | undefined): Record<string, Record<string, T>> | undefined => {
    if (!de) return undefined;
    const r: Record<string, Record<string, T>> = {};
    for (const [id, tramos] of Object.entries(de)) {
      const n = eran.has(id) ? nuevoId(id) : id;
      if (n !== id) cambia = true;
      if (eran.has(id) && !son.has(n)) {
        cambia = true;
        continue;
      }
      const t: Record<string, T> = {};
      for (const [planta, x] of Object.entries(tramos)) {
        const np = eranPlantas.has(planta) ? (renombres.get(planta) ?? planta) : planta;
        if (np !== planta) cambia = true;
        if (eranPlantas.has(planta) && !sonPlantas.has(np)) {
          cambia = true;
          continue;
        }
        t[np] = x;
      }
      r[n] = t;
    }
    return r;
  };
  const [pilares, punzonamiento, placas, nudosResueltos] = [seguir(a.pilares), seguir(a.punzonamiento), seguir(a.placas), seguir(a.nudosResueltos)];
  return cambia ? limpiarArmado({ ...a, ...(pilares ? { pilares } : {}), ...(punzonamiento ? { punzonamiento } : {}), ...(placas ? { placas } : {}), ...(nudosResueltos ? { nudosResueltos } : {}) }) : a;
}

/** Lo mismo con los datos de las piezas de acero, los de las de madera, los de los muros de fábrica, los de incendio y el armado de las viguetas (pilares, vigas, barras, forjados y muros): la renombrada, con su nuevo id; la borrada, fuera. */
export function seguirAcero(a: ArmadoProyecto | undefined, renombres: ReadonlyMap<string, string>, antes: ModeloFisico, despues: ModeloFisico): ArmadoProyecto | undefined {
  if (!a?.acero && !a?.madera && !a?.fabrica && !a?.incendio && !a?.viguetas && !a?.chapas && !a?.escaleras) return a;
  const ids = (m: ModeloFisico) => new Set([...(m.pilares ?? []), ...(m.vigas ?? []), ...(m.barras ?? []), ...(m.panos ?? []), ...(m.losas ?? []), ...(m.muros ?? []), ...(m.escaleras ?? [])].map((x) => x.id));
  const [eran, son] = [ids(antes), ids(despues)];
  let cambia = false;
  const seguir = <T,>(de: Record<string, T> | undefined): Record<string, T> => {
    const r: Record<string, T> = {};
    for (const [id, d] of Object.entries(de ?? {})) {
      const n = eran.has(id) ? (renombres.get(id) ?? id) : id;
      if (n !== id) cambia = true;
      if (eran.has(id) && !son.has(n)) {
        cambia = true;
        continue;
      }
      r[n] = d;
    }
    return r;
  };
  // (un forjado que deja de ser de chapa pierde lo de su chapa: no valdría)
  const deChapa = (m: ModeloFisico) => new Set((m.panos ?? []).filter((x) => x.chapa).map((x) => x.id));
  const [conAntes, conDespues] = [deChapa(antes), deChapa(despues)];
  const chapas = seguir(a.chapas);
  for (const id of Object.keys(chapas)) {
    if (conDespues.has(id) || (!conAntes.has(id) && ![...renombres.values()].includes(id))) continue;
    delete chapas[id];
    cambia = true;
  }
  const [acero, madera, fabrica, incendio, viguetas, escaleras] = [seguir(a.acero), seguir(a.madera), seguir(a.fabrica), seguir(a.incendio), seguir(a.viguetas), seguir(a.escaleras)];
  return cambia ? limpiarArmado({ ...a, acero, madera, fabrica, incendio, viguetas, chapas, escaleras }) : a;
}

/** MU3: lo mismo con el armado de los muros: el renombrado, con su nuevo id; el borrado, fuera. */
export function seguirMuros(a: ArmadoProyecto | undefined, renombres: ReadonlyMap<string, string>, antes: ModeloFisico, despues: ModeloFisico): ArmadoProyecto | undefined {
  if (!a?.muros && !a?.zapatasCorridas && !a?.encepadosCorridos) return a;
  const eran = new Set((antes.muros ?? []).map((w) => w.id));
  const son = new Set((despues.muros ?? []).map((w) => w.id));
  let cambia = false;
  const seguir = <T>(de: Record<string, T> | undefined): Record<string, T> => {
    const r: Record<string, T> = {};
    for (const [id, w] of Object.entries(de ?? {})) {
      const n = eran.has(id) ? (renombres.get(id) ?? id) : id;
      if (n !== id) cambia = true;
      if (eran.has(id) && !son.has(n)) {
        cambia = true;
        continue;
      }
      r[n] = w;
    }
    return r;
  };
  const muros = seguir(a.muros);
  // MU4: su zapata corrida, con él
  const zapatasCorridas = seguir(a.zapatasCorridas);
  // EP4: y su encepado corrido
  const encepadosCorridos = seguir(a.encepadosCorridos);
  return cambia ? limpiarArmado({ ...a, muros, zapatasCorridas, encepadosCorridos }) : a;
}

/** Lo mismo con el armado de las vigas: la renombrada, con su nuevo id; la borrada, fuera. */
export function seguirVigas(a: ArmadoProyecto | undefined, renombres: ReadonlyMap<string, string>, antes: ModeloFisico, despues: ModeloFisico): ArmadoProyecto | undefined {
  if (!a?.vigas) return a;
  const eran = new Set((antes.vigas ?? []).map((v) => v.id));
  const son = new Set((despues.vigas ?? []).map((v) => v.id));
  const vigas: Record<string, (ArmadoVanoViga | null)[]> = {};
  let cambia = false;
  for (const [id, vanos] of Object.entries(a.vigas)) {
    const n = eran.has(id) ? (renombres.get(id) ?? id) : id;
    if (n !== id) cambia = true;
    if (eran.has(id) && !son.has(n)) {
      cambia = true;
      continue;
    }
    vigas[n] = vanos;
  }
  return cambia ? limpiarArmado({ ...a, vigas }) : a;
}

/**
 * CO5: lo mismo con las zapatas: la del pilar renombrado, con su nuevo id; la del borrado, fuera; las
 * vigas centradoras, al nuevo id de su pilar (y sin las que iban a uno borrado: la viga ya no existe);
 * y el hormigón, al nuevo id de su material (sin él, si se borró: va el de la obra).
 */
export function seguirZapatas(a: ArmadoProyecto | undefined, renombres: ReadonlyMap<string, string>, antes: ModeloFisico, despues: ModeloFisico): ArmadoProyecto | undefined {
  if (!a?.zapatas && !a?.encepados && !a?.encepadosCorridos && !a?.vigasCimentacion && !a?.zapatasCombinadas && !a?.zapatasCorridas) return a;
  const eran = new Set((antes.pilares ?? []).map((p) => p.id));
  const son = new Set((despues.pilares ?? []).map((p) => p.id));
  const eranMat = new Set(antes.materiales.map((x) => x.id));
  const sonMat = new Set(despues.materiales.map((x) => x.id));
  const pilar = (id: string): string | null => {
    const n = eran.has(id) ? (renombres.get(id) ?? id) : id;
    return eran.has(id) && !son.has(n) ? null : n;
  };
  let cambia = false;
  // CO5-j: las vigas de cimentación, a los nuevos ids de sus pilares (sin las de un pilar borrado) y de su material
  const vigasCimentacion: Record<string, VigaCimentacion> = {};
  for (const [id, v] of Object.entries(a.vigasCimentacion ?? {})) {
    if (!v || typeof v !== "object" || typeof v.de !== "string" || typeof v.a !== "string") {
      vigasCimentacion[id] = v;
      continue;
    }
    const [de, hasta] = [pilar(v.de), pilar(v.a)];
    if (de === null || hasta === null) {
      cambia = true;
      continue;
    }
    let w = v;
    if (de !== v.de || hasta !== v.a) {
      cambia = true;
      w = { ...w, de, a: hasta };
    }
    if (w.material !== undefined && eranMat.has(w.material)) {
      const nm = renombres.get(w.material) ?? w.material;
      if (!sonMat.has(nm)) {
        cambia = true;
        const { material: _m, ...resto } = w;
        w = resto;
      } else if (nm !== w.material) {
        cambia = true;
        w = { ...w, material: nm };
      }
    }
    vigasCimentacion[id] = w;
  }
  const zapatas: Record<string, Zapata> = {};
  for (const [id, z] of Object.entries(a.zapatas ?? {})) {
    const n = pilar(id);
    if (n !== id) cambia = true;
    if (n === null) continue;
    let w = z;
    if (z && typeof z === "object" && Array.isArray(z.centradoras)) {
      const cs = z.centradoras.map(pilar).filter((c): c is string => c !== null);
      if (cs.length !== z.centradoras.length || cs.some((c, i) => c !== z.centradoras![i])) {
        cambia = true;
        const { centradoras: _c, ...resto } = w;
        w = cs.length ? { ...resto, centradoras: cs } : resto;
      }
    }
    if (w && typeof w === "object" && w.material !== undefined && eranMat.has(w.material)) {
      const nm = renombres.get(w.material) ?? w.material;
      if (!sonMat.has(nm)) {
        cambia = true;
        const { material: _m, ...resto } = w;
        w = resto;
      } else if (nm !== w.material) {
        cambia = true;
        w = { ...w, material: nm };
      }
    }
    zapatas[n] = w;
  }
  // EP: los encepados, con el nuevo id de su pilar (sin los de uno borrado) y de su hormigón
  const encepados: Record<string, Encepado> = {};
  for (const [id, e] of Object.entries(a.encepados ?? {})) {
    const n = pilar(id);
    if (n !== id) cambia = true;
    if (n === null) continue;
    let w = e;
    if (e && typeof e === "object" && e.material !== undefined && eranMat.has(e.material)) {
      const nm = renombres.get(e.material) ?? e.material;
      const { material: _m, ...resto } = e;
      if (nm !== e.material || !sonMat.has(nm)) cambia = true;
      w = sonMat.has(nm) ? { ...e, material: nm } : resto;
    }
    encepados[n] = w;
  }
  // ZC: las combinadas, con sus pilares renombrados; sin los borrados (con menos de dos, fuera) y con su material
  const zapatasCombinadas: Record<string, ZapataCombinada> = {};
  for (const [id, z] of Object.entries(a.zapatasCombinadas ?? {})) {
    if (!z || typeof z !== "object" || !Array.isArray(z.pilares)) {
      zapatasCombinadas[id] = z;
      continue;
    }
    let w = z;
    const ps = z.pilares.map(pilar).filter((p): p is string => p !== null);
    if (ps.length !== z.pilares.length || ps.some((p, i) => p !== z.pilares[i])) {
      cambia = true;
      if (ps.length < 2) continue;
      w = { ...w, pilares: ps };
    }
    if (w.material !== undefined && eranMat.has(w.material)) {
      const nm = renombres.get(w.material) ?? w.material;
      cambia ||= nm !== w.material || !sonMat.has(nm);
      if (!sonMat.has(nm)) {
        const { material: _m, ...resto } = w;
        w = resto;
      } else w = { ...w, material: nm };
    }
    zapatasCombinadas[id] = w;
  }
  // MU4: las centradoras de las zapatas corridas, al nuevo id de su pilar interior (sin las de uno borrado)
  const zapatasCorridas: Record<string, ZapataCorrida> = {};
  for (const [id, z] of Object.entries(a.zapatasCorridas ?? {})) {
    if (!z || typeof z !== "object" || !z.centradoras || typeof z.centradoras !== "object") {
      zapatasCorridas[id] = z;
      continue;
    }
    const centradoras: Record<string, CentradoraCorrida> = {};
    for (const [p, c] of Object.entries(z.centradoras)) {
      const n = pilar(p);
      if (n !== p) cambia = true;
      if (n !== null) centradoras[n] = c;
    }
    const { centradoras: _c, ...resto } = z;
    zapatasCorridas[id] = Object.keys(centradoras).length ? { ...resto, centradoras } : resto;
  }
  return cambia ? limpiarArmado({ ...a, zapatas, ...(a.encepados ? { encepados } : {}), vigasCimentacion, zapatasCombinadas, ...(a.zapatasCorridas ? { zapatasCorridas } : {}) }) : a;
}
