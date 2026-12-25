/**
 * Los datos de la obra (fase DO, `docs/fem3d/datos-obra.md`): el uso del edificio y el material por
 * defecto de cada tipo de elemento. Van en el `proyecto.json` fuera del modelo, como las vistas y la
 * armadura base: no entran en la huella ni en el cálculo. Sólo deciden lo que se propone al crear
 * (el material de una sección o un forjado nuevos, la Q de uso de los casos típicos).
 *
 * El nombre, la descripción y el emplazamiento no están aquí: el nombre y la descripción son del
 * proyecto (`nombre`, `descripcion`) y el emplazamiento es del modelo (`acciones.emplazamiento`),
 * porque de él salen el viento, la nieve y el sismo.
 *
 * Puro: sin IO.
 */
import type { CategoriaUso } from "../combinaciones/psi.ts";
import { erroresCapas, erroresMicropilotesObra, type CapaTerreno, type MicropilotesObra } from "../comprobaciones/armadoEncepados.ts";
import { EXPOSICIONES, FLECHAS_ACTIVAS, type DatosArmado } from "../comprobaciones/armado.ts";
import { errorCantosZapatas } from "../comprobaciones/cantosZapatas.ts";
import { erroresIncendioObra, type IncendioObra } from "../comprobaciones/incendio/datos.ts";
import { erroresMaderaObra, type MaderaObra } from "../comprobaciones/madera/datos.ts";
import { erroresFabricaObra, type FabricaObra } from "../comprobaciones/fabrica/datos.ts";
import type { Material, ModeloFisico } from "../compilador/fisico.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import { erroresHormigonObra, type HormigonObra } from "../planos/datosHormigon.ts";

/** Los tipos de elemento con material por defecto (DO-h): las vigas van con los forjados. Las zapatas (CO5) no están en el modelo: su hormigón es el de sus comprobaciones. */
export const TIPOS_OBRA = ["forjados", "pilares", "muros", "perfiles", "zapatas"] as const;
export type TipoObra = (typeof TIPOS_OBRA)[number];

/** El material por defecto de cada tipo de elemento: el id de un material del modelo. */
export interface MaterialesObra {
  /** Losas, paños (su vigueta) y vigas de hormigón. */
  forjados?: string;
  /** Las secciones de los pilares de hormigón. */
  pilares?: string;
  muros?: string;
  /** Las secciones de acero (perfiles laminados), de pilares, vigas y barras. */
  perfiles?: string;
  /** CO5: el hormigón de las zapatas de los pilares (fuera del modelo: el de sus comprobaciones). */
  zapatas?: string;
}

/**
 * CO5: el terreno bajo las zapatas, del estudio geotécnico. Sin la tensión admisible no se comprueba
 * ninguna zapata; lo demás tiene valor por defecto (`DATOS_TERRENO`).
 */
export interface DatosTerreno {
  /** Tensión admisible del terreno, kPa (la presión total bruta sobre el área equivalente, DB SE-C 4.3.1.3). */
  tensionAdmisible?: number;
  /** En las combinaciones sísmicas (GEO-SIS), kPa; sin ella, la de arriba. */
  tensionAdmisibleSismo?: number;
  /** Peso específico de las tierras sobre las zapatas, kN/m³. */
  pesoEspecifico?: number;
  /** Coeficiente de rozamiento entre la zapata y el terreno, para el deslizamiento. */
  rozamiento?: number;
  /** Tierras sobre la cara superior de las zapatas, m (la de cada zapata puede ser otra). */
  tierras?: number;
  /** Fase ZC: módulo de balasto, kN/m³ (si una zapata combinada es rígida frente al terreno); sin él, 120·tensionAdmisible. */
  balasto?: number;
  /**
   * Fase EP: las capas del terreno, de arriba abajo desde `cota`, con la resistencia límite por fuste
   * del estudio geotécnico: con ellas se sabe lo que resiste un micropilote. No tienen valor por defecto.
   */
  capas?: CapaTerreno[];
  /** Fase EP: la cota de la cara de arriba de la primera capa, m; sin ella, 0. */
  cota?: number;
  /** Fase EP: la profundidad del nivel freático desde `cota`, m. */
  nivelFreatico?: number;
}

/** Lo del terreno que tiene valor por defecto. */
export const DATOS_TERRENO = { pesoEspecifico: 18, rozamiento: 0.5, tierras: 0 } as const;

/** DO: los datos de la obra. No entran en la huella ni en el cálculo. */
export interface ObraProyecto {
  /** La categoría de uso del edificio (DB SE-AE tabla 3.1), para la Q de los casos típicos. */
  uso?: CategoriaUso;
  /** El material por defecto de cada tipo de elemento, para lo que se crea. */
  materiales?: MaterialesObra;
  /** CO: lo común a las armaduras de la obra: acero, recubrimiento y fluencia. Lo que falta, por defecto. */
  armado?: DatosArmado;
  /** PL5: lo que hay que decir del hormigón para pedirlo (consistencia, árido, exposición, control), para el cuadro de los planos. No cambia nada del cálculo. */
  hormigon?: HormigonObra;
  /** CO5: el terreno bajo las zapatas. */
  terreno?: DatosTerreno;
  /**
   * Fase EP: los micropilotes de la obra: su perforación, su acero, su lechada y su inyección; o, en
   * lugar del terreno por capas, lo que resiste cada uno (`tope`).
   */
  micropilotes?: MicropilotesObra;
  /** MD: lo común a las piezas de madera (la clase de servicio). */
  madera?: MaderaObra;
  /** FA: lo común a los muros de fábrica: el control de fabricación de sus piezas y la categoría de su ejecución, que dan su γM. */
  fabrica?: FabricaObra;
  /**
   * IN: la resistencia al fuego que se exige (R, minutos): la de la obra, la de cada planta y la de las
   * zonas dibujadas, y el revestimiento por tipo de pieza. Sin ninguna escrita, el incendio no se comprueba.
   */
  incendio?: IncendioObra;
}

/** La familia de material de cada tipo: la que se propone y la que lista su desplegable. */
export const FAMILIA_OBRA: Record<TipoObra, Material["tipo"]> = { forjados: "hormigon", pilares: "hormigon", muros: "hormigon", perfiles: "acero", zapatas: "hormigon" };

/** El nombre de cada tipo en un texto. */
export const NOMBRE_TIPO_OBRA: Record<TipoObra, string> = { forjados: "forjados y vigas", pilares: "pilares", muros: "muros", perfiles: "perfiles de acero", zapatas: "zapatas" };

/** Por debajo de esta tensión admisible, kPa, el valor es casi seguro una unidad equivocada (un terreno blando anda por 75–100). */
export const TENSION_BAJA = 50;

/** Lo que conviene saber de una tensión admisible muy baja (null si es corriente): cuánto es en kg/cm² y lo que sería si venía en t/m². */
export function avisoTension(kPa: number | undefined): string | null {
  if (kPa === undefined || !(kPa > 0) || kPa >= TENSION_BAJA) return null;
  const t = (v: number, d: number) => String(Number(v.toFixed(d))).replace(".", ",");
  return `Una tensión admisible de ${t(kPa, 1)} kPa son ${t(kPa / 100, 2)} kg/cm², muy poco para cimentar con zapatas. Si el estudio geotécnico da ${t(kPa, 1)} t/m² (${t(kPa / 10, 1)} kg/cm²), son ${t(10 * kPa, 0)} kPa.`;
}

/** Los materiales que no existen en el modelo. */
export function comprobarObra(o: ObraProyecto | undefined, m: ModeloFisico): Diagnostico[] {
  const r: Diagnostico[] = [];
  const hay = new Set(m.materiales.map((x) => x.id));
  for (const t of TIPOS_OBRA) {
    const id = o?.materiales?.[t];
    if (id !== undefined && !hay.has(id))
      r.push({ codigo: "obra/material-inexistente", severidad: "error", mensaje: `El material por defecto de los ${NOMBRE_TIPO_OBRA[t]} es «${id}», que no es un material del modelo.`, ids: [id], detalles: { tipo: t } });
  }
  const a = o?.armado;
  const rango = (v: number | undefined, que: string, min: number, max: number, unidad: string) => {
    if (v !== undefined && !(Number.isFinite(v) && v >= min && v <= max))
      r.push({ codigo: "obra/armado", severidad: "error", mensaje: `${que} de las armaduras de la obra tiene que estar entre ${min} y ${max}${unidad}, y es ${String(v)}.` });
  };
  rango(a?.fyk, "El límite elástico (fyk)", 400, 600, " MPa");
  rango(a?.recubrimiento, "El recubrimiento", 10, 100, " mm");
  rango(a?.phiEf, "El coeficiente de fluencia efectivo (phiEf)", 0, 4, "");
  rango(a?.recubrimientoZapatas, "El recubrimiento de las zapatas (recubrimientoZapatas)", 20, 150, " mm");
  rango(a?.recubrimientoTierras, "El recubrimiento de los muros contra el terreno (recubrimientoTierras)", 20, 150, " mm");
  if (a?.exposicion !== undefined && !EXPOSICIONES.includes(a.exposicion))
    r.push({ codigo: "obra/armado", severidad: "error", mensaje: `La clase de exposición de las armaduras de la obra tiene que ser una de ${EXPOSICIONES.join(", ")}, y es ${String(a.exposicion)}.` });
  if (a?.zapatasRigidas !== undefined && typeof a.zapatasRigidas !== "boolean")
    r.push({ codigo: "obra/armado", severidad: "error", mensaje: `Que las zapatas propuestas sean rígidas (zapatasRigidas) es true o false, y es ${String(a.zapatasRigidas)}.` });
  const eCantos = a?.cantosZapatas === undefined ? null : errorCantosZapatas(a.cantosZapatas);
  if (eCantos) r.push({ codigo: "obra/armado", severidad: "error", mensaje: `${eCantos[0]!.toUpperCase()}${eCantos.slice(1)} (cantosZapatas), y es ${JSON.stringify(a!.cantosZapatas)}.` });
  if (a?.minimaReducidaCimentacion !== undefined && typeof a.minimaReducidaCimentacion !== "boolean")
    r.push({ codigo: "obra/armado", severidad: "error", mensaje: `La armadura mínima reducida de las losas de cimentación (minimaReducidaCimentacion) es true o false, y es ${String(a.minimaReducidaCimentacion)}.` });
  if (a?.flechaActiva !== undefined && !(FLECHAS_ACTIVAS as readonly number[]).includes(a.flechaActiva))
    r.push({ codigo: "obra/armado", severidad: "error", mensaje: `El límite de la flecha activa de la obra (flechaActiva) tiene que ser ${FLECHAS_ACTIVAS.join(", ")} (L/…), y es ${String(a.flechaActiva)}.` });
  for (const e of erroresHormigonObra(o?.hormigon)) r.push({ codigo: "obra/hormigon", severidad: "error", mensaje: `Del hormigón de la obra: ${e}.` });
  for (const e of erroresMaderaObra(o?.madera)) r.push({ codigo: "obra/madera", severidad: "error", mensaje: `${e[0]!.toUpperCase()}${e.slice(1)}.` });
  for (const e of erroresFabricaObra(o?.fabrica)) r.push({ codigo: "obra/fabrica", severidad: "error", mensaje: `${e[0]!.toUpperCase()}${e.slice(1)}.` });
  for (const e of erroresIncendioObra(o?.incendio, m.plantas.map((x) => x.id))) r.push({ codigo: "obra/incendio", severidad: "error", ...e });
  // CO5: el terreno
  const t = o?.terreno;
  const terreno = (v: number | undefined, que: string, min: number, max: number, unidad: string) => {
    if (v !== undefined && !(Number.isFinite(v) && v >= min && v <= max))
      r.push({ codigo: "obra/terreno", severidad: "error", mensaje: `${que} del terreno tiene que estar entre ${min} y ${max}${unidad}, y es ${String(v)}.` });
  };
  terreno(t?.tensionAdmisible, "La tensión admisible (tensionAdmisible)", 10, 5000, " kPa");
  terreno(t?.tensionAdmisibleSismo, "La tensión admisible en las combinaciones sísmicas (tensionAdmisibleSismo)", 10, 5000, " kPa");
  terreno(t?.pesoEspecifico, "El peso específico de las tierras (pesoEspecifico)", 10, 25, " kN/m³");
  terreno(t?.rozamiento, "El coeficiente de rozamiento (rozamiento)", 0.1, 1.5, "");
  terreno(t?.tierras, "El espesor de las tierras sobre las zapatas (tierras)", 0, 10, " m");
  terreno(t?.balasto, "El módulo de balasto (balasto)", 500, 1000000, " kN/m³");
  // EP: las capas y los micropilotes
  terreno(t?.cota, "La cota de la primera capa (cota)", -1000, 1000, " m");
  terreno(t?.nivelFreatico, "La profundidad del nivel freático (nivelFreatico)", 0, 200, " m");
  for (const e of erroresCapas(t?.capas)) r.push({ codigo: "obra/terreno", severidad: "error", mensaje: `Del terreno de la obra, ${e}.` });
  for (const e of erroresMicropilotesObra(o?.micropilotes)) r.push({ codigo: "obra/micropilotes", severidad: "error", mensaje: `De los micropilotes de la obra: ${e}.` });
  return r;
}

/** El bloque sin lo vacío: undefined si no queda nada. */
export function limpiarObra(o: ObraProyecto | null | undefined): ObraProyecto | undefined {
  if (!o) return undefined;
  const materiales: MaterialesObra = {};
  for (const t of TIPOS_OBRA) {
    const v = o.materiales?.[t];
    if (v !== undefined && v !== "") materiales[t] = v;
  }
  // Una clave que no es un tipo se queda, para que la rechace el esquema
  for (const [k, v] of Object.entries(o.materiales ?? {})) if (!(TIPOS_OBRA as readonly string[]).includes(k) && v !== undefined) (materiales as Record<string, string>)[k] = v;
  const { uso: _u, materiales: _m, ...resto } = o;
  for (const k of ["madera", "fabrica", "incendio", "hormigon"] as const) if (resto[k] && !Object.values(resto[k]!).some((v) => v !== undefined)) delete resto[k];
  const r: ObraProyecto = { ...(o.uso ? { uso: o.uso } : {}), ...(Object.keys(materiales).length ? { materiales } : {}), ...resto };
  return Object.keys(r).length ? r : undefined;
}

/**
 * El bloque tras una operación del editor: los materiales renombrados o reasignados (`viejo →
 * nuevo`) con su nuevo id, y sin los que se borraron (un valor por defecto que desaparece no rompe
 * nada: se vuelve a proponer el más usado). Lo que ya no existía antes se queda como está (lo dice
 * `comprobarObra`; no se pierde en silencio).
 */
export function seguirMateriales(o: ObraProyecto | undefined, renombres: ReadonlyMap<string, string>, antes: ModeloFisico, despues: ModeloFisico): ObraProyecto | undefined {
  if (!o?.materiales) return o;
  const eran = new Set(antes.materiales.map((x) => x.id));
  const son = new Set(despues.materiales.map((x) => x.id));
  let cambia = false;
  const materiales: MaterialesObra = { ...o.materiales };
  for (const t of TIPOS_OBRA) {
    const id = o.materiales[t];
    if (id === undefined) continue;
    const n = renombres.get(id) ?? id;
    if (eran.has(id) && !son.has(n)) {
      delete materiales[t];
      cambia = true;
    } else if (n !== id) {
      materiales[t] = n;
      cambia = true;
    }
  }
  return cambia ? limpiarObra({ ...o, materiales }) : o;
}

/** IN: lo del incendio tras una operación del editor: cada planta y cada zona, con el nuevo id de su planta, y sin las de una planta borrada. */
export function seguirIncendioObra(o: ObraProyecto | undefined, renombres: ReadonlyMap<string, string>, antes: ModeloFisico, despues: ModeloFisico): ObraProyecto | undefined {
  const x = o?.incendio;
  if (!o || (!x?.plantas && !x?.zonas)) return o;
  const eran = new Set(antes.plantas.map((p) => p.id));
  const son = new Set(despues.plantas.map((p) => p.id));
  let cambia = false;
  /** El id nuevo de una planta; null, ya no está. */
  const nueva = (id: string): string | null => {
    if (!eran.has(id)) return id;
    const n = renombres.get(id) ?? id;
    if (n !== id || !son.has(n)) cambia = true;
    return son.has(n) ? n : null;
  };
  const plantas = Object.fromEntries(Object.entries(x.plantas ?? {}).flatMap(([id, r]) => (nueva(id) === null ? [] : [[nueva(id)!, r]])));
  const zonas = (x.zonas ?? []).flatMap((z) => (nueva(z.planta) === null ? [] : [{ ...z, planta: nueva(z.planta)! }]));
  if (!cambia) return o;
  const { plantas: _p, zonas: _z, ...resto } = x;
  return limpiarObra({ ...o, incendio: { ...resto, ...(Object.keys(plantas).length ? { plantas } : {}), ...(zonas.length ? { zonas } : {}) } });
}

/** El material por defecto de un tipo, si está en el modelo. */
export function materialDeObra(o: ObraProyecto | undefined, tipo: TipoObra, m: ModeloFisico): string | undefined {
  const id = o?.materiales?.[tipo];
  return id !== undefined && m.materiales.some((x) => x.id === id) ? id : undefined;
}
