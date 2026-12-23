/**
 * Fase MU3 (`docs/fem3d/muros.md` §4.3 y §10): el armado de un muro de hormigón, como dato del
 * proyecto (`armado.muros.<id>`, fuera de la huella, como el de las losas).
 *
 * - **La parrilla base,** en todo el muro: la armadura vertical y la horizontal de cada cara (Ø y
 *   separación, mm). Las caras son las de las franjas (`compilador/franjasMuros.ts`): la izquierda y la
 *   derecha yendo del primer punto del muro al último.
 * - **La horizontal va por fuera** (MU3-a): en cada cara, la barra horizontal está junto a la cara y la
 *   vertical, por dentro de ella. El recubrimiento de la obra es el de la horizontal; la vertical tiene
 *   uno más el diámetro de la horizontal de su cara.
 * - **Refuerzos:** barras que se suman a la base de una dirección y una cara en un rectángulo del muro
 *   desarrollado (s, la estación a lo largo del eje del muro desde su primer punto; z, la cota; m). Un
 *   refuerzo cubre las estaciones de las franjas de su dirección con el punto (s, z) del centro de la
 *   franja en la estación dentro del rectángulo.
 * - **Horquillas** (R5, F29): el atado transversal de las dos parrillas (CE A19 §9.6.4(2)), su Ø y
 *   cuántas hay por m² de muro. Hacen falta cuando alguna barra de la parrilla pasa de Ø16 o tiene un
 *   recubrimiento de no más de 2Ø; sin ellas, la comprobación lo deja pendiente.
 * - **β** de la longitud de pandeo de las franjas verticales entre plantas (MU-f); por defecto, 1.
 * - **`pantalla`** (D1): con sismo, si se le aplican las reglas de la NCSE-02 para las pantallas de
 *   rigidización; sin escribirlo, lo decide `pantallasSismo.ts`.
 * - **Dinteles** (A3-15): el armado propio de un dintel, por su id (`fem consultar muro`), como el de
 *   una viga: barras inferiores y superiores (número y Ø) y cercos. Sin él, el dintel se comprueba
 *   con lo que le da la parrilla (`armadoDintelParrilla`): una barra horizontal de cada cara abajo y
 *   otra arriba, y la vertical de las dos caras como cercos de dos ramas.
 *
 * Puro: sin IO.
 */
import { erroresFijas } from "./fijas.ts";
import { DIAMETROS, type BarrasCara, type CercosViga } from "./armado.ts";

export const CARAS_MURO = ["izquierda", "derecha"] as const;
export type CaraMuro = (typeof CARAS_MURO)[number];
export const DIRECCIONES_MURO = ["vertical", "horizontal"] as const;
export type DireccionMuro = (typeof DIRECCIONES_MURO)[number];

/** Un diámetro a una separación, mm. */
export interface BarrasMuro {
  diametro: number;
  separacion: number;
}

/** Las barras de una dirección en las dos caras. */
export type ParrillaMuro = Record<CaraMuro, BarrasMuro>;

/** Barras que se suman a la base en un rectángulo del muro desarrollado. */
export interface RefuerzoMuro {
  direccion: DireccionMuro;
  cara: CaraMuro;
  /** Estaciones a lo largo del eje del muro, desde su primer punto, m. */
  s: [number, number];
  /** Cotas, m. */
  z: [number, number];
  barras: BarrasMuro;
  /** Lo ha puesto o cambiado el usuario: «Proponer» lo conserva y cuenta con él. */
  fijo?: boolean;
}

/** El armado propio de un dintel (A3-15), como el de una viga. */
export interface ArmadoDintel {
  inferior: BarrasCara;
  superior: BarrasCara;
  cercos: CercosViga;
  /** Lo ha puesto o cambiado el usuario: «Proponer» lo conserva y cuenta con él. */
  fijo?: boolean;
}

export interface ArmadoMuro {
  vertical: ParrillaMuro;
  horizontal: ParrillaMuro;
  refuerzos?: RefuerzoMuro[];
  /** β de la longitud de pandeo de las franjas verticales entre plantas (MU-f). Por defecto, 1. */
  beta?: number;
  /** D1: si se comprueba como pantalla de rigidización frente al sismo (NCSE-02, art. 4.5.5). Sin ella, automático: sí, salvo los muros sólo de sótano. No cambia el cálculo. */
  pantalla?: boolean;
  /** A3-15: el armado propio de cada dintel, por su id; sin él, el de la parrilla. */
  dinteles?: Record<string, ArmadoDintel>;
  /** R5 (F29): las horquillas que atan las dos parrillas (§9.6.4(2)). */
  horquillas?: HorquillasMuro;
  /** D1: los cercos de los dos bordes de cada machón en la parte baja del muro, con sismo (NCSE-02, art. 4.5.5, figura 4.21), mm. */
  cercosBorde?: { diametro: number; separacion: number };
  /** Las rutas de lo que ha puesto el usuario (`fijas.ts`): «Proponer» lo conserva y propone lo demás con ello. */
  fijas?: string[];
}

/** R5 (F29): las horquillas de un muro: su Ø (mm) y cuántas hay por m² de muro. */
export interface HorquillasMuro {
  diametro: number;
  porM2: number;
}

/** «hØ8 4/m²». */
export const textoHorquillas = (h: HorquillasMuro): string => `hØ${h.diametro} ${String(h.porM2).replace(".", ",")}/m²`;

/** A3-15: lo que la parrilla da a un dintel sin armado propio: una horizontal de cada cara abajo y arriba, y la vertical de las dos caras como cercos de dos ramas. */
export function armadoDintelParrilla(a: Pick<ArmadoMuro, "vertical" | "horizontal">): ArmadoDintel {
  const h = Math.min(a.horizontal.izquierda.diametro, a.horizontal.derecha.diametro);
  return {
    inferior: { n: 2, diametro: h },
    superior: { n: 2, diametro: h },
    cercos: { diametro: Math.min(a.vertical.izquierda.diametro, a.vertical.derecha.diametro), separacion: Math.max(a.vertical.izquierda.separacion, a.vertical.derecha.separacion), ramas: 2 },
  };
}

/** «2Ø12 · 2Ø12 · cØ8/200». */
export const textoArmadoDintel = (d: ArmadoDintel): string => `${d.inferior.n}Ø${d.inferior.diametro} · ${d.superior.n}Ø${d.superior.diametro} · cØ${d.cercos.diametro}/${d.cercos.separacion}${(d.cercos.ramas ?? 2) !== 2 ? ` (${d.cercos.ramas} ramas)` : ""}`;

const AREA = (d: number) => (Math.PI * d * d) / 4;

/** mm² por metro. */
export const areaBarrasMuro = (b: BarrasMuro): number => (AREA(b.diametro) * 1000) / b.separacion;

/** «Ø12/200». */
export const textoBarrasMuro = (b: BarrasMuro): string => `Ø${b.diametro}/${b.separacion}`;

/** «v Ø12/200 · Ø12/200 | h Ø10/200 · Ø10/200 · 3 refuerzos». */
export function textoArmadoMuro(a: ArmadoMuro): string {
  const par = (p: ParrillaMuro) => `${textoBarrasMuro(p.izquierda)} · ${textoBarrasMuro(p.derecha)}`;
  const n = a.refuerzos?.length ?? 0;
  const nd = Object.keys(a.dinteles ?? {}).length;
  return [`v ${par(a.vertical)}`, `h ${par(a.horizontal)}`, ...(n ? [`${n} refuerzo${n > 1 ? "s" : ""}`] : []), ...(nd ? [`${nd} dintel${nd > 1 ? "es" : ""}`] : []), ...(a.horquillas ? [textoHorquillas(a.horquillas)] : []), ...(a.cercosBorde ? [`borde cØ${a.cercosBorde.diametro}/${a.cercosBorde.separacion}`] : []), ...(a.beta !== undefined ? [`β ${a.beta}`] : [])].join(" | ");
}

/** El refuerzo cubre el punto (s, z) del muro desarrollado (con una holgura de 1 mm). */
export const cubre = (r: Pick<RefuerzoMuro, "s" | "z">, s: number, z: number): boolean => s >= r.s[0] - 1e-3 && s <= r.s[1] + 1e-3 && z >= r.z[0] - 1e-3 && z <= r.z[1] + 1e-3;

/** Lo que no vale del armado de un muro, en palabras; vacío si es un dato admisible. */
export function erroresArmadoMuro(a: ArmadoMuro): string[] {
  if (!a || typeof a !== "object") return ["no es un armado de muro"];
  const r: string[] = erroresFijas(a);
  const barras = (b: BarrasMuro | undefined, que: string) => {
    if (!b || typeof b !== "object") return void r.push(`falta ${que}`);
    if (!DIAMETROS.includes(b.diametro)) r.push(`${que}: Ø${String(b.diametro)} no es un diámetro de barra (${DIAMETROS.join(", ")})`);
    if (!(Number.isFinite(b.separacion) && b.separacion > 0)) r.push(`${que}: la separación ${String(b.separacion)} no vale (mm, > 0)`);
  };
  for (const d of DIRECCIONES_MURO) {
    const p = a[d];
    if (!p || typeof p !== "object") {
      r.push(`falta la armadura ${d}`);
      continue;
    }
    for (const c of CARAS_MURO) barras(p[c], `la ${d} de la cara ${c}`);
  }
  (a.refuerzos ?? []).forEach((x, i) => {
    const que = `el refuerzo ${i + 1}`;
    if (!x || typeof x !== "object") return void r.push(`${que} no vale`);
    if (!DIRECCIONES_MURO.includes(x.direccion)) r.push(`${que}: la dirección tiene que ser vertical u horizontal`);
    if (!CARAS_MURO.includes(x.cara)) r.push(`${que}: la cara tiene que ser izquierda o derecha`);
    for (const [k, v] of [["s", x.s], ["z", x.z]] as const) if (!(Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) && v[1] > v[0])) r.push(`${que}: ${k} tiene que ser [desde, hasta] en m, con hasta > desde`);
    barras(x.barras, que);
  });
  if (a.beta !== undefined && !(Number.isFinite(a.beta) && a.beta > 0 && a.beta <= 3)) r.push(`β = ${String(a.beta)} no vale (entre 0 y 3)`);
  if (a.pantalla !== undefined && typeof a.pantalla !== "boolean") r.push("pantalla tiene que ser true o false (sin ella, automático)");
  if (a.horquillas !== undefined) {
    const h = a.horquillas;
    if (!h || typeof h !== "object" || !DIAMETROS.includes(h.diametro) || !(Number.isFinite(h.porM2) && h.porM2 > 0)) r.push(`las horquillas tienen que ser { diametro (${DIAMETROS.join(", ")}), porM2 (> 0) }`);
  }
  if (a.cercosBorde !== undefined) barras(a.cercosBorde, "los cercos de borde");
  if (a.dinteles !== undefined) {
    if (!a.dinteles || typeof a.dinteles !== "object" || Array.isArray(a.dinteles)) r.push("dinteles tiene que ser un objeto por id de dintel");
    else
      for (const [id, x] of Object.entries(a.dinteles)) {
        const que = `el dintel ${id}`;
        if (!x || typeof x !== "object") {
          r.push(`${que} no vale`);
          continue;
        }
        for (const k of ["inferior", "superior"] as const) {
          const b = x[k];
          if (!b || !(Number.isInteger(b.n) && b.n >= 2)) r.push(`${que}: ${k} tiene que llevar n ≥ 2 barras`);
          if (!b || !DIAMETROS.includes(b.diametro)) r.push(`${que}: el Ø de ${k} no es un diámetro de barra (${DIAMETROS.join(", ")})`);
        }
        const c = x.cercos;
        if (!c || !DIAMETROS.includes(c.diametro) || !(Number.isFinite(c.separacion) && c.separacion > 0) || (c.ramas !== undefined && !(Number.isInteger(c.ramas) && c.ramas >= 2))) r.push(`${que}: los cercos tienen que ser { diametro, separacion (mm), ramas? ≥ 2 }`);
      }
  }
  return r;
}
