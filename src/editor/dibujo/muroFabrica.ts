/**
 * La herramienta «Fábrica» (`docs/fem3d/fabrica.md` §14): el muro de carga de ladrillo o de bloque, aparte
 * del de hormigón.
 *
 * - **En el modelo es un muro más** (`muros`), con su material de fábrica: lo que cambia es cómo se pide. Se
 *   eligen la pieza, su resistencia, el mortero y el espesor, y el material se crea solo la primera vez (o se
 *   reutiliza el que ya es igual).
 * - **Lo que la comprobación necesita y no está en el modelo** (lo que entran los forjados, y si da al
 *   interior) se escribe ya al dibujarlo, en `armado.fabrica.<muro>`. En el mismo paso de deshacer.
 * - **La base** no se pregunta: en el cálculo no toma momento (FA-a). Sólo si nace en la cimentación o sobre
 *   otra pieza, que sale de la planta de la que arranca.
 *
 * Puro: sin IO.
 */
import type { Material, ModeloFisico, Muro } from "../../compilador/fisico.ts";
import { esFabrica } from "../../compilador/fabrica.ts";
import { erroresDatosFabrica, type DatosFabricaMuro } from "../../comprobaciones/fabrica/datos.ts";
import type { ArmadoProyecto } from "../../agente/armaduraBase.ts";
import { fkFabrica, fkTabla, morterosDe, type DatosFabrica, type PiezaFabrica } from "../../normas/cteFabrica.ts";
import { idMaterialLibre } from "../gestores.ts";
import type { Operacion } from "../operaciones.ts";
import type { Objeto } from "../referencias.ts";
import type { Alinear } from "./herramientas.ts";

export type MaterialFabrica = Extract<Material, { tipo: "fabrica" }>;

export interface PlantillaMuroFabrica extends Partial<DatosFabrica> {
  desde?: string;
  hasta?: string;
  /** m. */
  espesor?: number;
  alinear?: Alinear;
  /** El material de fábrica del proyecto que se usa tal cual (con su peso y su fk); sin él, el de `pieza`, `fb`, `fm` y `fk`. */
  material?: string;
  /** Nace sobre un forjado, una viga u otro muro. Sin decirlo, si no arranca de la planta más baja. */
  apeado?: boolean;
  /** Lo que entran en él los forjados y las vigas, mm (`armado.fabrica`). */
  entrega?: number;
  /** Da al interior del edificio (`armado.fabrica`). */
  interior?: boolean;
}

/** Ladrillo perforado de 10 N/mm² con mortero de 5, un pie: lo más corriente de un muro de carga. */
export const FABRICA_TIPICA = { pieza: "perforado", fb: 10, fm: 5, espesor: 0.24 } as const;

/** Los espesores corrientes de cada pieza, m, con su nombre. El que no está se escribe. */
export function espesoresFabrica(pieza: PiezaFabrica): readonly (readonly [number, string])[] {
  if (pieza === "bloque-aligerado") return [[0.14, "14 cm"], [0.19, "19 cm"], [0.24, "24 cm"], [0.29, "29 cm"]];
  if (pieza === "bloque-hueco") return [[0.15, "15 cm"], [0.2, "20 cm"], [0.25, "25 cm"], [0.3, "30 cm"]];
  return [[0.115, "½ pie"], [0.24, "1 pie"], [0.365, "1½ pie"], [0.49, "2 pies"]];
}

/** El par [fb, fm] de la tabla 4.4 más parecido al dado que esa pieza tiene (al cambiar de pieza). */
export function parPara(pieza: PiezaFabrica, fb: number, fm: number): readonly [number, number] {
  const d = ([b, m]: readonly [number, number]) => Math.abs(b - fb) * 100 + Math.abs(m - fm);
  return morterosDe(pieza).reduce((a, b) => (d(b) < d(a) ? b : a));
}

/** La plantilla con lo que no dice tomado del último muro de fábrica o, sin ninguno, de lo típico. */
export function fabricaEfectiva(m: ModeloFisico, t: PlantillaMuroFabrica): PlantillaMuroFabrica {
  const material = (id: string | undefined) => m.materiales.filter(esFabrica).find((x) => x.id === id);
  const ultimo = m.muros?.findLast((w) => material(w.material));
  const de = material(t.material) ?? (t.pieza === undefined ? material(ultimo?.material) : undefined);
  const datos = de ? { material: de.id, pieza: de.pieza, fb: de.fb, fm: de.fm, fk: de.fk } : { material: undefined, pieza: t.pieza ?? FABRICA_TIPICA.pieza, fb: t.fb ?? FABRICA_TIPICA.fb, fm: t.fm ?? FABRICA_TIPICA.fm, fk: t.fk };
  return { ...t, ...datos, espesor: t.espesor ?? ultimo?.espesor ?? FABRICA_TIPICA.espesor };
}

/** El material de la plantilla: el suyo, uno igual del proyecto o el que hay que crear (`nuevo`); null si le falta algo. */
export function materialFabrica(m: ModeloFisico, t: PlantillaMuroFabrica): { material: MaterialFabrica; nuevo: boolean } | null {
  const suyos = m.materiales.filter(esFabrica);
  const dado = suyos.find((x) => x.id === t.material);
  if (dado) return { material: dado, nuevo: false };
  if (!t.pieza) return null;
  const { pieza, fb, fm, fk } = t;
  // Una fk escrita que es la de la tabla no hace otro material
  const propia = fk !== undefined && !(fb !== undefined && fm !== undefined && fkTabla(pieza, fb, fm) === fk) ? fk : undefined;
  const f = fkFabrica({ pieza, ...(fb !== undefined ? { fb } : {}), ...(fm !== undefined ? { fm } : {}), ...(propia !== undefined ? { fk: propia } : {}) });
  if (f === null || !(f > 0)) return null;
  const igual = suyos.find((x) => x.pieza === pieza && x.peso === undefined && x.fk === propia && x.fb === fb && x.fm === fm);
  if (igual) return { material: igual, nuevo: false };
  const id = idMaterialLibre(m, `${LETRAS[pieza]}-fk${f}`);
  return { material: { id, tipo: "fabrica", pieza, ...(fb !== undefined ? { fb } : {}), ...(fm !== undefined ? { fm } : {}), ...(propia !== undefined ? { fk: propia } : {}) }, nuevo: true };
}
const LETRAS: Readonly<Record<PiezaFabrica, string>> = { "macizo-junta-delgada": "LMJ", macizo: "LM", perforado: "LP", "bloque-aligerado": "BA", "bloque-hueco": "BH" };

/** Lo de la comprobación del muro, o undefined si no hay nada escrito. */
export function datosMuro(t: PlantillaMuroFabrica): DatosFabricaMuro | undefined {
  const d: DatosFabricaMuro = { ...(t.entrega !== undefined ? { entrega: t.entrega } : {}), ...(t.interior ? { interior: true } : {}) };
  return Object.keys(d).length ? d : undefined;
}

/** Lo que le falta a la plantilla de Fábrica para dibujar, o null (las plantas, aparte). */
export function faltaMuroFabrica(m: ModeloFisico, t: PlantillaMuroFabrica): string | null {
  if (!(t.espesor !== undefined && t.espesor > 0)) return "Escriba en Propiedades el espesor del muro de fábrica.";
  if (!materialFabrica(m, t)) return "Elija en Propiedades la pieza y el mortero de la fábrica (o escriba su fk).";
  const d = datosMuro(t);
  const e = d ? erroresDatosFabrica(d, t.espesor * 1000) : [];
  return e.length ? `En Propiedades, ${e[0]}.` : null;
}

/** ¿Nace sobre otra pieza? Lo que dice la plantilla o, sin decirlo, si no arranca de la planta más baja. */
export const estaApeado = (m: ModeloFisico, t: PlantillaMuroFabrica, desde: string): boolean => t.apeado ?? desde !== m.plantas.at(-1)?.id;

/** El armado con los datos de un muro de fábrica (o sin ellos). */
export function operacionDatosFabrica(armado: ArmadoProyecto | undefined, muro: string, datos: DatosFabricaMuro | undefined): Operacion {
  const { [muro]: _m, ...otros } = armado?.fabrica ?? {};
  const fabrica = datos && Object.keys(datos).length ? { ...otros, [muro]: datos } : otros;
  const { fabrica: _f, ...resto } = armado ?? {};
  const nuevo: ArmadoProyecto = { ...resto, ...(Object.keys(fabrica).length ? { fabrica } : {}) };
  return { op: "armado", armado: Object.keys(nuevo).length ? nuevo : null };
}

/** Las operaciones de un muro de fábrica nuevo: su material si no está, el muro y sus datos. */
export function operacionesMuroFabrica(m: ModeloFisico, t: PlantillaMuroFabrica, w: Pick<Muro, "id" | "puntos" | "desde" | "hasta">, armado: ArmadoProyecto | undefined): Operacion[] | string {
  const falta = faltaMuroFabrica(m, t);
  if (falta) return falta;
  const { material, nuevo } = materialFabrica(m, t)!;
  const muro: Muro = { ...w, espesor: t.espesor!, material: material.id, ...(estaApeado(m, t, w.desde) ? { base: "ninguno" as const } : {}) };
  const datos = datosMuro(t);
  return [
    ...(nuevo ? [{ op: "crear", coleccion: "materiales", objeto: material as unknown as Objeto } as const] : []),
    { op: "crear", coleccion: "muros", objeto: muro as unknown as Objeto },
    ...(datos ? [operacionDatosFabrica(armado, w.id, datos)] : []),
  ];
}
