/**
 * Fase MU4 (`docs/fem3d/muros.md` §4.4 y §11): la zapata corrida de un muro, como dato del proyecto
 * (`armado.zapatasCorridas.<muro>`, fuera del modelo y de la huella, como las zapatas aisladas).
 *
 * - **No es centrada por definición:** tiene un vuelo a cada lado del muro, medidos desde sus caras
 *   (`vueloIzquierda`, `vueloDerecha`, m). Los lados son los de las caras del muro (`armadoMuros.ts`):
 *   izquierda y derecha yendo del primer punto del muro al último. En un muro de sótano, la puntera y
 *   el talón son esos dos vuelos; en medianería, uno de los dos es 0.
 * - **`lindero`:** el lado que no puede volar (la medianera): su vuelo es 0 y no se propone.
 * - **`reparto`,** cómo se equilibra la zapata cuando la resultante no cae en su centro:
 *   - `"lineal"`: la presión del terreno, lineal (trapecial o triangular), con lo que el muro da en su
 *     base. Por defecto sin lindero.
 *   - `"uniforme"` (MU-j): la presión, uniforme; el par que falta lo lleva el muro, con un tirante en el
 *     forjado que lo sujeta y el rozamiento de la zapata. Por defecto con lindero y sin centradoras.
 * - **`centradoras`:** las vigas centradoras, perpendiculares al muro, por el pilar interior al que va
 *   cada una, con su sección y su armado. Cada una equilibra el trozo de muro que le toca.
 * - **`tramos`** (MU-k): los vuelos de un tramo del muro («1», «2»…), si no son los del muro; el canto
 *   es uno.
 * - **`inferior`:** la parrilla, transversal (la que trabaja, por debajo) y longitudinal.
 * - **`superior`** (ZT3): las barras de arriba a lo largo del muro. Sólo hacen falta si la zapata va en el
 *   cálculo y el hormigón en masa no basta a lo largo (`corridas.ts`). Con `comun`, en las dos direcciones.
 * - **`comun`:** una sola zapata para todo el muro (un núcleo de ascensor o de escalera: sus tramos
 *   trabajan juntos y uno a uno no se sostienen): el rectángulo que envuelve al muro, según su primer
 *   tramo, más `vuelo` por fuera de sus caras. No lleva vuelos por lado, lindero ni centradoras. Con
 *   `superior`, la armadura de la cara de arriba entre los muros (en las dos direcciones).
 *
 * Puro: sin IO.
 */
import { erroresFijas } from "./fijas.ts";
import { DIAMETROS, erroresArmadoViga, type ArmadoVanoViga, type BarrasZapata } from "./armado.ts";
import { CARAS_MURO, type CaraMuro } from "./armadoMuros.ts";

export const REPARTOS_CORRIDA = ["lineal", "uniforme"] as const;
export type RepartoCorrida = (typeof REPARTOS_CORRIDA)[number];

/** La parrilla inferior: las barras a través del muro (las que trabajan) y a lo largo (reparto). */
export interface ParrillaCorrida {
  transversal: BarrasZapata;
  longitudinal: BarrasZapata;
}

/** Una viga centradora de una zapata corrida: del muro al pilar interior de su clave. */
export interface CentradoraCorrida {
  b?: number;
  h?: number;
  armado?: ArmadoVanoViga;
}

export interface VuelosCorrida {
  /** m desde la cara izquierda del muro. */
  vueloIzquierda?: number;
  /** m desde la cara derecha del muro. */
  vueloDerecha?: number;
}

export interface ZapataCorrida extends VuelosCorrida {
  /** Canto, m (uno en todo el muro, MU-k). */
  h?: number;
  /** El lado de la medianera: no vuela. */
  lindero?: CaraMuro;
  reparto?: RepartoCorrida;
  /** Las vigas centradoras, por el id del pilar interior al que va cada una. */
  centradoras?: Record<string, CentradoraCorrida>;
  /** Los vuelos propios de un tramo («1», «2»…). */
  tramos?: Record<string, VuelosCorrida>;
  material?: string;
  /** Tierras sobre los vuelos, m: las mismas a los dos lados o las de cada uno (un sótano: dentro, la solera; fuera, el relleno). */
  tierras?: number | Record<CaraMuro, number>;
  inferior?: ParrillaCorrida;
  /** Una sola zapata para todo el muro: su rectángulo envolvente más este vuelo, m. */
  comun?: { vuelo?: number };
  /** La armadura de la cara de arriba: las barras a lo largo del muro o, con `comun`, en las dos direcciones. */
  superior?: BarrasZapata;
  /** Las rutas de lo que ha puesto el usuario (`fijas.ts`): «Proponer» lo conserva y propone lo demás con ello. */
  fijas?: string[];
}

/** Los vuelos del tramo i (desde 0): los suyos o los del muro; el del lindero, 0. */
export function vuelosDeTramo(z: ZapataCorrida, i: number): { izquierda: number | undefined; derecha: number | undefined } {
  const t = z.tramos?.[String(i + 1)];
  const de = (lado: CaraMuro, k: "vueloIzquierda" | "vueloDerecha") => (z.lindero === lado ? 0 : (t?.[k] ?? z[k]));
  return { izquierda: de("izquierda", "vueloIzquierda"), derecha: de("derecha", "vueloDerecha") };
}

/** Las tierras sobre cada vuelo, m. */
export function tierrasCorrida(z: Pick<ZapataCorrida, "tierras">, porDefecto: number): Record<CaraMuro, number> {
  const t = z.tierras;
  if (t === undefined) return { izquierda: porDefecto, derecha: porDefecto };
  return typeof t === "number" ? { izquierda: t, derecha: t } : { izquierda: t.izquierda, derecha: t.derecha };
}

export type CorridaCompleta = ZapataCorrida & { h: number; inferior: ParrillaCorrida };

/** Con canto, parrilla y los dos vuelos de cada uno de sus `tramos` tramos: la que se puede comprobar. */
export function corridaCompleta(z: ZapataCorrida | undefined, tramos: number): z is CorridaCompleta {
  if (!z || z.h === undefined || !z.inferior) return false;
  if (z.comun) return z.comun.vuelo !== undefined;
  for (let i = 0; i < tramos; i++) {
    const v = vuelosDeTramo(z, i);
    if (v.izquierda === undefined || v.derecha === undefined) return false;
  }
  return true;
}

const m2 = (x: number) => x.toFixed(2).replace(".", ",");

/** «izq. 0,00 + der. 0,90 × 0,50 · transv. Ø12/200, long. Ø12/250». */
export function textoZapataCorrida(z: ZapataCorrida): string {
  const v = vuelosDeTramo(z, 0);
  const n = Object.keys(z.tramos ?? {}).length;
  const c = Object.keys(z.centradoras ?? {}).length;
  if (z.comun)
    return [
      z.comun.vuelo !== undefined && z.h !== undefined ? `común, vuelo ${m2(z.comun.vuelo)} × ${m2(z.h)}` : "común, sin dimensiones",
      ...(z.inferior ? [`inf. Ø${z.inferior.transversal.diametro}/${z.inferior.transversal.separacion} y Ø${z.inferior.longitudinal.diametro}/${z.inferior.longitudinal.separacion}`] : []),
      ...(z.superior ? [`sup. Ø${z.superior.diametro}/${z.superior.separacion}`] : []),
    ].join(" · ");
  return [
    v.izquierda !== undefined && v.derecha !== undefined && z.h !== undefined ? `izq. ${m2(v.izquierda)} + der. ${m2(v.derecha)} × ${m2(z.h)}` : "sin dimensiones",
    ...(z.inferior ? [`transv. Ø${z.inferior.transversal.diametro}/${z.inferior.transversal.separacion}, long. Ø${z.inferior.longitudinal.diametro}/${z.inferior.longitudinal.separacion}`] : []),
    ...(z.superior ? [`sup. long. Ø${z.superior.diametro}/${z.superior.separacion}`] : []),
    ...(n ? [`${n} tramo${n > 1 ? "s" : ""} con sus vuelos`] : []),
    ...(c ? [`${c} centradora${c > 1 ? "s" : ""}`] : []),
  ].join(" · ");
}

/** Lo que no vale de una zapata corrida, en palabras; vacío si es un dato admisible. */
export function erroresZapataCorrida(z: ZapataCorrida): string[] {
  if (!z || typeof z !== "object") return ["no es una zapata corrida"];
  const r: string[] = erroresFijas(z);
  const vuelo = (v: unknown, que: string) => {
    if (v !== undefined && !(typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 10)) r.push(`${que} tiene que estar entre 0 y 10 m`);
  };
  vuelo(z.vueloIzquierda, "el vuelo izquierdo");
  vuelo(z.vueloDerecha, "el vuelo derecho");
  if (z.h !== undefined && !(Number.isFinite(z.h) && z.h >= 0.2 && z.h <= 3)) r.push("el canto h tiene que estar entre 0,20 y 3 m");
  if (z.lindero !== undefined && !CARAS_MURO.includes(z.lindero)) r.push("el lindero tiene que ser izquierda o derecha");
  if (z.lindero !== undefined && (z.lindero === "izquierda" ? z.vueloIzquierda : z.vueloDerecha)) r.push(`con el lindero a la ${z.lindero}, ese vuelo es 0`);
  if (z.reparto !== undefined && !REPARTOS_CORRIDA.includes(z.reparto)) r.push("el reparto tiene que ser lineal o uniforme");
  if (z.tramos !== undefined) {
    if (!z.tramos || typeof z.tramos !== "object" || Array.isArray(z.tramos)) r.push("tramos tiene que ser un objeto por número de tramo");
    else
      for (const [k, t] of Object.entries(z.tramos)) {
        if (!/^[1-9]\d*$/.test(k)) r.push(`«${k}» no es un número de tramo (1, 2…)`);
        if (!t || typeof t !== "object") r.push(`los vuelos del tramo ${k} no valen`);
        else {
          vuelo(t.vueloIzquierda, `el vuelo izquierdo del tramo ${k}`);
          vuelo(t.vueloDerecha, `el vuelo derecho del tramo ${k}`);
        }
      }
  }
  if (z.tierras !== undefined) {
    const vs = typeof z.tierras === "number" ? [z.tierras] : z.tierras && typeof z.tierras === "object" ? [z.tierras.izquierda, z.tierras.derecha] : [NaN];
    if (!vs.every((x) => typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= 15)) r.push("las tierras tienen que ser un número o { izquierda, derecha }, entre 0 y 15 m");
  }
  if (z.inferior !== undefined) {
    if (!z.inferior || typeof z.inferior !== "object") r.push("la parrilla inferior no vale");
    else
      for (const k of ["transversal", "longitudinal"] as const) {
        const b = z.inferior[k];
        if (!b || !DIAMETROS.includes(b.diametro) || !(Number.isFinite(b.separacion) && b.separacion > 0)) r.push(`la armadura ${k} tiene que ser { diametro (${DIAMETROS.join(", ")}), separacion (mm) }`);
      }
  }
  if (z.comun !== undefined) {
    if (!z.comun || typeof z.comun !== "object") r.push("comun tiene que ser { vuelo? }");
    else {
      vuelo(z.comun.vuelo, "el vuelo de la zapata común");
      if (z.lindero !== undefined || z.reparto !== undefined || z.centradoras !== undefined || z.tramos !== undefined || z.vueloIzquierda !== undefined || z.vueloDerecha !== undefined) r.push("una zapata común no lleva vuelos por lado, lindero, reparto, tramos ni centradoras");
    }
  }
  if (z.superior !== undefined) {
    if (!z.superior || !DIAMETROS.includes(z.superior.diametro) || !(Number.isFinite(z.superior.separacion) && z.superior.separacion > 0)) r.push(`la armadura superior tiene que ser { diametro (${DIAMETROS.join(", ")}), separacion (mm) }`);
  }
  if (z.centradoras !== undefined) {
    if (!z.centradoras || typeof z.centradoras !== "object" || Array.isArray(z.centradoras)) r.push("centradoras tiene que ser un objeto por id del pilar interior");
    else
      for (const [p, c] of Object.entries(z.centradoras)) {
        if (!c || typeof c !== "object") {
          r.push(`la centradora a ${p} no vale`);
          continue;
        }
        for (const k of ["b", "h"] as const) if (c[k] !== undefined && !(Number.isFinite(c[k]) && c[k]! >= 0.2 && c[k]! <= 3)) r.push(`la centradora a ${p}: ${k} tiene que estar entre 0,20 y 3 m`);
        if ((c.b === undefined) !== (c.h === undefined)) r.push(`la centradora a ${p}: la sección lleva b y h`);
        if (c.armado !== undefined) for (const e of erroresArmadoViga(c.armado)) r.push(`la centradora a ${p}: ${e}`);
      }
  }
  return r;
}
