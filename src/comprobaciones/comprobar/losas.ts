/**
 * Fase CO3 (`docs/fem3d/comprobaciones.md` §4.3): comprobar una losa maciza o reticular con un armado
 * dado.
 *
 * El juez es el módulo de forjados de Concreta (`calcForjados`, copiado sin tocar en `../concreta/`):
 * un metro de losa maciza o un nervio en T de un reticular, con su armadura base y un refuerzo por
 * cara. Su sección «vano» es aquí la cara inferior y su «apoyo», la superior.
 *
 * Las estaciones de las franjas de una dirección (`demandas/losas.ts`) se agrupan por la sección que
 * trabaja en ellas: la clase (maciza, nervio o ábaco), los refuerzos que las cubren en cada cara y,
 * en los nervios, sus cercos y la luz de su franja (de ella sale el ancho eficaz de la T, del que
 * dependen el momento resistente y la cuantía mínima).
 * Cada fila del módulo depende de un solo esfuerzo (la flexión, del momento de su cara; la
 * fisuración, del cuasipermanente; el cortante, del cortante), así que basta una llamada por grupo
 * con el mayor de cada uno: cada fila es la peor de las que darían sus estaciones una a una, y lleva
 * la franja, la estación y la combinación que la dan.
 *
 * Qué se le da al módulo:
 *  - maciza: la parrilla base (Ø y separación) y los refuerzos que cubren la estación;
 *  - nervio: las barras de montaje por nervio y los refuerzos de los nervios; los esfuerzos, por el
 *    ancho que lleva el nervio (el de su franja);
 *  - ábaco: la parrilla de los ábacos y sus refuerzos, como una maciza del canto total (las barras de
 *    los nervios que lo cruzan no se cuentan);
 *  - varios refuerzos sobre la misma estación y cara: su suma, como uno del mayor diámetro (en un
 *    nervio, sólo si son del mismo diámetro; si no, pendiente);
 *  - la dirección 2 (las armaduras Y) va por dentro de la 1. En una maciza y en los ábacos, su
 *    recubrimiento es el de la obra más el mayor diámetro de la base de la dirección 1. En un nervio,
 *    el módulo usa el mismo recubrimiento hacia abajo y hacia los lados, y con eso las barras dejarían
 *    de caber en su ancho: se le quita ese diámetro al canto, que da el mismo canto útil (la
 *    fisuración y la cuantía mínima salen entonces con el recubrimiento de la obra y ese canto);
 *  - la fisuración, con el momento cuasipermanente entero (`loadType: "custom"`, ψ₂ = 0);
 *  - el cortante, contra VRd,c; donde lo cubre una zona de cercos (`cercos`), con ellos (si la cubren
 *    varias, con la de más acero por metro): en los nervios, cercos de nervio; en los ábacos y en una
 *    maciza, cercos con sus ramas por metro de ancho (CO3-l).
 *
 * **El cortante sin cercos (CO3-l):** el módulo toma para ρl la menor armadura de las dos caras y el
 * menor canto útil. El Anejo 19 §6.2.2(1) pide la armadura **traccionada** (anclada lbd + d más allá de
 * la sección, que es lo que hace el despiece de los refuerzos): aquí VRd,c sale con la fórmula del
 * módulo y el As y el d que da el módulo de la cara que tracciona en cada estación (la de mayor
 * momento de ELU; si ninguna tracciona, la más débil). Las estaciones de un grupo se reparten por esa
 * cara y sale una fila por cara. En los ábacos y en una maciza la fila lleva la armadura de esa cara:
 * la arregla un refuerzo (o, si no basta con uno razonable, una zona de cercos; `../armar/losas.ts`).
 * Con cercos, las filas son las del módulo, más el canto mínimo de una losa con armadura de cortante
 * (§9.3.2(1)) y la separación transversal entre ramas (§9.3.2(4)) en los ábacos y las macizas.
 *
 * Qué filas se toman: las de la flexión de una cara (momento, cuantía mínima, fisuración), sólo si
 * esa cara tracciona en alguna estación del grupo; la separación y la cuantía máxima, siempre; la del
 * cortante, si alguna estación del grupo lo tiene (junto a los pilares es del punzonamiento, CO4).
 * Las longitudes de anclaje y las filas informativas del módulo (esbeltez, reparto) no se toman.
 *
 * Lo que no se comprueba no sale nunca como «cumple»: va a `pendientes`.
 *
 * **La armadura mínima reducida (CO3-k,** `obra.armado.minimaReducidaCimentacion`**):** sólo en una losa
 * de cimentación y sólo donde la del módulo no se cumple (§9.2.1.1, ec. 9.1). Su fila `as-min` se
 * sustituye por las dos de la alternativa del mismo apartado:
 *  - `as-min`: el suelo geométrico, As ≥ `cuantiaGeometrica`·b·h (una regla de armado);
 *  - `as-min-elu`: As ≥ 1,2 veces la necesaria en ELU, comprobada como 1,2·MEd ≤ MRd. Es del lado
 *    seguro: MRd es cóncavo en As, así que la armadura necesaria no pasa de As·MEd/MRd. Depende de la
 *    demanda, como la flexión: donde no cumple, hace falta un refuerzo.
 *
 * **Las losas inclinadas (fase LI5, LI-i;** `docs/fem3d/losas-inclinadas.md` §12**):** sus estaciones llevan
 * el axil de su franja (`EstacionLosa.axil`), y con él cambian tres filas:
 *  - **la flexión** (`bending`), con la tracción de membrana de la misma combinación (los pares de la
 *    frontera de cada estación). En una maciza y en los ábacos, exacta: MEd ≤ MRd(N) de la sección de
 *    1 m con las barras de las dos caras (`capacidadFranja`, la de los muros, MU3: `beamMNCapacity` con
 *    cada capa a su profundidad), con el As y el d de cada cara que da el módulo. En un nervio (una T,
 *    que `capacidadFranja` no resuelve), con el **momento equivalente** MEd + N·h/2 contra el MRd del
 *    módulo: N actúa en el plano medio de la lámina, y con el bloque de compresión a una profundidad
 *    a ≥ 0 la tracción de la armadura es (M + N·(h/2 − a))/z ≤ (M + N·h/2)/z₀ (z ≥ z₀, el brazo a
 *    flexión simple: con tracción el bloque es menor). Del lado seguro;
 *  - **la fisuración,** con el momento cuasipermanente más N·h/2 (la misma cota, con el brazo elástico);
 *  - **el cortante sin cercos,** con VRd,c menos 0,15·σt·b·d (§6.2.2(1): σcp < 0 con tracción), con la
 *    mayor tracción de la estación.
 * **La compresión no se cuenta a favor** (LI5-b: ni en la flexión, ni en el cortante, ni en la
 * fisuración), y no se comprueba el pandeo de la losa: si pasa de `COMPRESION_RELEVANTE`·fcd·Ac, la losa
 * trabaja como un muro y queda pendiente. Con cercos, el cortante es el del módulo, sin el axil.
 *
 * Unidades del armado: mm y MPa, las del módulo.
 */
import { calcForjados, type ForjadosResult } from "../concreta/lib/calculations/rcSlabs.ts";
import { asMinRectangular } from "../concreta/lib/calculations/cuantiaMinima.ts";
import { getConcrete, getFyd } from "../concreta/data/materials.ts";
import { makeCheckQty, makeDetailingCheck, toStatus, type CheckRow, type CheckStatus } from "../concreta/lib/calculations/types.ts";
import { GAMMA_C } from "../concreta/data/factors.ts";
import { forjadosDefaults, type ForjadosInputs } from "../concreta/data/defaults.ts";
import { ARMADURAS_FORJADO, areaBarra, cercosPorMetro, cuantiaGeometrica, DATOS_ARMADO, FACTOR_MINIMA_REDUCIDA, ramasDe, type ArmadoForjado, type ArmaduraForjado, type BarrasForjado, type CercosForjado, type DatosArmado, type Exposicion, type RefuerzoForjado } from "../armado.ts";
import { armaduraDe, COMPRESION_RELEVANTE, direccionArmadura, type DemandasLosa, type EstacionLosa, type SeccionLosa } from "../demandas/losas.ts";
import type { PuntoMN } from "../demandas/muros.ts";
import { capacidadFranja, minimoFranja } from "./muros.ts";
import { cantoCapas, estadoCapas, mayorDiametro, separacionCapa, type Capa } from "../capas.ts";

/** El armado de una losa con los datos de la obra: lo que se le da a la comprobación. */
export interface ArmadoLosa extends ArmadoForjado {
  recubrimiento: number;
  fyk: number;
  exposicion: Exposicion;
  /** CO3-k: en una losa de cimentación, la armadura mínima reducida (1,2 veces la necesaria en ELU, con su suelo geométrico). */
  minimaReducida?: boolean;
}

/** CO3-k: ¿vale la alternativa de la armadura mínima en esta losa con este armado? */
export const conMinimaReducida = (d: Pick<DemandasLosa, "cimentacion">, a: Pick<ArmadoLosa, "minimaReducida">): boolean => !!a.minimaReducida && d.cimentacion;

export function armadoLosa(a: ArmadoForjado, d?: DatosArmado): ArmadoLosa {
  return { ...a, recubrimiento: d?.recubrimiento ?? DATOS_ARMADO.recubrimiento, fyk: d?.fyk ?? DATOS_ARMADO.fyk, exposicion: d?.exposicion ?? DATOS_ARMADO.exposicion, ...(d?.minimaReducidaCimentacion ? { minimaReducida: true } : {}) };
}

/**
 * Lo que hay que aumentar si una fila falla: la base de una armadura, la parrilla de los ábacos, un
 * refuerzo o una zona de cercos (su índice), el cortante sin cercos de un nervio (pide una zona de
 * cercos; el de un ábaco o una maciza va con su cara traccionada, CO3-l) o la sección (nada que
 * proponer).
 */
export type GrupoLosa = `base:${ArmaduraForjado}` | `abacos:${ArmaduraForjado}` | `refuerzo:${number}` | `cercos:${number}` | "cortante" | "seccion";

export interface FilaLosa {
  /** `<armadura>/<fila del módulo>` o, la del cortante, `<x|y>/shear`. */
  id: string;
  armadura?: ArmaduraForjado;
  direccion: 1 | 2;
  seccion: SeccionLosa;
  /** Los refuerzos (sus índices) que cubren las estaciones de la fila en su cara (en la del cortante, en las dos). */
  refuerzos: number[];
  descripcion: string;
  articulo: string;
  /** El del módulo; infinito si la fila falla sin cociente. */
  aprovechamiento: number;
  estado: CheckStatus;
  /** La estación y la combinación de la demanda de la fila (las reglas de armado no tienen). */
  franja?: string;
  s?: number;
  comb?: string;
  /** En la fila del momento: el resistente, kN·m por metro (el del nervio, entre su intereje). */
  resistente?: number;
  grupo: GrupoLosa;
  /** La fila del módulo, entera. */
  fila: CheckRow;
}

export interface ComprobacionLosa {
  losa: string;
  filas: FilaLosa[];
  /** El mayor de las filas (0 sin ninguna; infinito si alguna falla sin cociente). */
  aprovechamiento: number;
  pendientes: { motivo: string }[];
  /** Ninguna fila falla y nada queda pendiente. */
  cumple: boolean;
  /** Llamadas al módulo. */
  llamadas: number;
  /** Refuerzos (sus índices) que no cubren ninguna estación de su losa. */
  sinEstaciones: number[];
}

/** Por debajo de esto (kN·m/m), una cara no tracciona. */
export const MOMENTO_MINIMO = 1e-6;
const EPS = 1e-6;

/**
 * Las del módulo que no se toman: lo que dice que no mira, los cercos del vano (aquí son los de cada
 * estación) y la armadura en los apoyos, que supone un vano aislado con sus refuerzos cortados: aquí cada
 * refuerzo tiene su sitio y se comprueba en todas las estaciones que cubre.
 */
const AJENAS = /^(scope-|apoyo-|.*-vano$)/;
const FILAS_TRACCION = new Set(["bending", "bending-over", "as-min", "cracking"]);

/** Lo que una clase de sección de la losa le pide al armado; o por qué no se puede comprobar. */
function baseDe(a: ArmadoLosa, seccion: SeccionLosa): Record<ArmaduraForjado, BarrasForjado> | null {
  return seccion === "abaco" ? (a.abacos ?? null) : a.base;
}

/** ¿Cubre el refuerzo la estación? (su armadura es de la dirección de la estación: no se mira). */
export function cubre(r: RefuerzoForjado, e: Pick<EstacionLosa, "s" | "t0" | "t1" | "seccion">): boolean {
  const tc = (e.t0 + e.t1) / 2;
  if (e.seccion === "maciza" ? r.en !== undefined : r.en !== (e.seccion === "abaco" ? "abacos" : "nervios")) return false;
  return e.s >= r.s[0] - EPS && e.s <= r.s[1] + EPS && tc >= r.t[0] - EPS && tc <= r.t[1] + EPS;
}

/** ¿Cubre la zona de cercos la estación? (los de los nervios, sólo nervios; los de los ábacos, sólo ábacos; en una maciza, la losa). */
export function cubreCercos(c: CercosForjado, e: Pick<EstacionLosa, "s" | "t0" | "t1" | "seccion">): boolean {
  const tc = (e.t0 + e.t1) / 2;
  if (e.seccion === "abaco" ? c.en !== "abacos" : c.en !== undefined) return false;
  return e.s >= c.s[0] - EPS && e.s <= c.s[1] + EPS && tc >= c.t[0] - EPS && tc <= c.t[1] + EPS;
}

/** CO3-l: la cara que tracciona en una estación: la de mayor momento de ELU; null si ninguna. */
export function caraTraccionada(e: Pick<EstacionLosa, "inferior" | "superior">): "inferior" | "superior" | null {
  const cara = e.superior >= e.inferior ? "superior" : "inferior";
  return e[cara] > MOMENTO_MINIMO ? cara : null;
}

/**
 * CO3-l: VRd,c (kN, por metro o por nervio) con la armadura de una cara: la fórmula del módulo
 * (Anejo 19 §6.2.2, ec. 6.2a y 6.2b, con su vmín) con el As y el d de esa cara que da el módulo.
 * `b`, el ancho del cortante (mm): 1 000 en una maciza o un ábaco, el del nervio en un reticular.
 */
export function vrdcCara(sec: Pick<ForjadosResult["vano"], "As" | "d">, b: number, fck: number): number {
  const d = sec.d;
  if (!(d > 0)) return 0;
  const k = Math.min(1 + Math.sqrt(200 / d), 2);
  const rho = Math.min(sec.As / (b * d), 0.02);
  const v1 = ((0.18 / GAMMA_C) * k * Math.pow(100 * rho * fck, 1 / 3) * b * d) / 1000;
  const v2 = ((0.051 / GAMMA_C) * Math.pow(k, 1.5) * Math.sqrt(fck) * b * d) / 1000;
  return Math.max(v1, v2);
}

export interface CortanteCara {
  cara: "inferior" | "superior";
  /** El cortante de la estación que manda, kN (por metro o por nervio), y su resistente. */
  VEd: number;
  VRdc: number;
  de: EstacionLosa;
  estaciones: EstacionLosa[];
  /** El resistente de una estación de esta cara: VRd,c, menos lo que le quita su tracción en una losa inclinada (LI5). */
  resistente: (e: EstacionLosa) => number;
}

/**
 * F23: la tracción de membrana (kN/m) por debajo de la cual un grupo de estaciones se comprueba a
 * flexión con el módulo, como sin axil. Una losa sin diafragma rígido y sólo con cargas verticales no
 * tiene tracción (0, no ruido), y la sección con axil da un MRd hasta un 1,5 % distinto del módulo.
 */
export const TRACCION_NULA = 1e-6;

/** El área de hormigón que lleva el axil de un metro de losa o de un nervio (mm²) y su ancho de cortante (mm). */
export function seccionAxil(d: Pick<DemandasLosa, "espesor" | "reticular">, seccion: SeccionLosa): { Ac: number; b: number } {
  const h = 1000 * d.espesor;
  if (seccion !== "nervio") return { Ac: 1000 * h, b: 1000 };
  const r = d.reticular!;
  return { Ac: 1e6 * (r.intereje * r.capa + r.nervio * (d.espesor - r.capa)), b: 1000 * r.nervio };
}

/**
 * LI5: lo que la tracción de membrana de una estación le quita a su VRd,c (kN, por metro o por nervio):
 * 0,15·σt·b·d (CE A19 §6.2.2(1), con σcp = −N/Ac). 0 en una losa horizontal y con compresión.
 */
export function reduccionCortante(d: Pick<DemandasLosa, "espesor" | "reticular">, seccion: SeccionLosa, e: EstacionLosa, canto: number): number {
  if (!e.axil || !(e.axil.traccion > 0)) return 0;
  const { Ac, b } = seccionAxil(d, seccion);
  return (0.15 * (e.axil.traccion * e.ancho * 1000) * b * canto) / Ac / 1000;
}

/** Una maciza o un ábaco de menos de 200 mm con cercos: no se cuentan (CE A19 §9.3.2(1)). */
export const cercosNoCuentan = (d: Pick<DemandasLosa, "espesor">, g: Pick<Grupo, "seccion" | "cercos">): boolean => g.cercos >= 0 && g.seccion !== "nervio" && 1000 * d.espesor < 200 - 1e-9;

/** El cortante sin cercos de un grupo, por la cara que tracciona en cada estación (CO3-l). */
export function cortantesPorCara(res: ForjadosResult, g: Pick<Grupo, "seccion" | "estaciones">, d: Pick<DemandasLosa, "material" | "reticular" | "espesor" | "inclinada">): CortanteCara[] {
  const fck = d.material.tipo === "hormigon" ? d.material.fck : NaN;
  const b = g.seccion === "nervio" ? 1000 * d.reticular!.nervio : 1000;
  const vrdc = { inferior: vrdcCara(res.vano, b, fck), superior: vrdcCara(res.apoyo, b, fck) };
  const canto = { inferior: res.vano.d, superior: res.apoyo.d };
  const debil = vrdc.inferior <= vrdc.superior ? "inferior" : "superior";
  const r = new Map<"inferior" | "superior", CortanteCara>();
  for (const e of g.estaciones) {
    if (e.cortante === null) continue;
    const cara = caraTraccionada(e) ?? debil;
    const v = e.cortante * e.ancho;
    const x = r.get(cara);
    if (!d.inclinada) {
      if (!x) r.set(cara, { cara, VEd: v, VRdc: vrdc[cara], de: e, estaciones: [e], resistente: () => vrdc[cara] });
      else {
        x.estaciones.push(e);
        if (v > x.VEd) [x.VEd, x.de] = [v, e];
      }
      continue;
    }
    // LI5: cada estación con su resistente; manda la de mayor cociente
    const resistente = (y: EstacionLosa) => Math.max(0, vrdc[cara] - reduccionCortante(d, g.seccion, y, canto[cara]));
    const vr = resistente(e);
    const u = (a: number, c: number) => (c > 0 ? a / c : a > 0 ? Infinity : 0);
    if (!x) r.set(cara, { cara, VEd: v, VRdc: vr, de: e, estaciones: [e], resistente });
    else {
      x.estaciones.push(e);
      if (u(v, vr) > u(x.VEd, x.VRdc)) [x.VEd, x.VRdc, x.de] = [v, vr, e];
    }
  }
  return (["inferior", "superior"] as const).flatMap((c) => (r.has(c) ? [r.get(c)!] : []));
}

/**
 * D2: el cortante con cercos de una estación con tracción de membrana va con cot θ = 1 (bielas a 45°):
 * la tracción baja la inclinación con la que se fisura la losa y el cot θ = 2 del módulo no vale. La
 * mitad de cercos y, en la biela, 1,25 veces la del módulo (cot θ + tan θ, de 2,5 a 2).
 */
export const resistenteCercos = (res: Pick<ForjadosResult, "VRd" | "VRds" | "VRdmax">, e: Pick<EstacionLosa, "axil">): number => ((e.axil?.traccion ?? 0) > TRACCION_NULA ? Math.min(res.VRds / 2, 1.25 * res.VRdmax) : res.VRd);

/** La sección de un grupo de estaciones: su clase, los refuerzos que las cubren en cada cara y sus cercos (−1, sin ellos). */
export interface Grupo {
  seccion: SeccionLosa;
  inf: number[];
  sup: number[];
  cercos: number;
  estaciones: EstacionLosa[];
}

function grupos(a: ArmadoLosa, k: 1 | 2, estaciones: readonly EstacionLosa[]): Grupo[] {
  const [ai, as] = [armaduraDe(k, "inferior"), armaduraDe(k, "superior")];
  const suyos = (a.refuerzos ?? []).map((r, i) => ({ r, i })).filter(({ r }) => r.armadura === ai || r.armadura === as);
  const eje = k === 1 ? "x" : "y";
  const acero = (c: CercosForjado) => (ramasDe(c.cercos) * areaBarra(c.cercos.diametro)) / c.cercos.separacion;
  const susCercos = (a.cercos ?? []).map((c, i) => ({ c, i })).filter(({ c }) => c.direccion === eje);
  const porClave = new Map<string, Grupo>();
  for (const e of estaciones) {
    const inf: number[] = [];
    const sup: number[] = [];
    for (const { r, i } of suyos) if (cubre(r, e)) (r.armadura === ai ? inf : sup).push(i);
    // Los cercos de la zona de más acero por metro que la cubre (a igual acero, la primera)
    let cercos = -1;
    for (const { c, i } of susCercos) if (cubreCercos(c, e) && (cercos < 0 || acero(c) > acero(a.cercos![cercos]!))) cercos = i;
    // En un nervio, la luz de su franja al mm: es otra sección (otro ancho eficaz)
    const clave = `${e.seccion}|${inf.join(",")}|${sup.join(",")}|${cercos}|${e.seccion === "nervio" ? Math.round(1000 * e.luz) : ""}`;
    let g = porClave.get(clave);
    if (!g) porClave.set(clave, (g = { seccion: e.seccion, inf, sup, cercos, estaciones: [] }));
    g.estaciones.push(e);
  }
  return [...porClave.values()];
}

/** Varios refuerzos de una cara, como uno: la suma de sus áreas con el mayor diámetro. null si no se puede (nervio con diámetros distintos). */
function refuerzoEquivalente(rs: readonly BarrasForjado[], porNervio: boolean): BarrasForjado | null {
  if (!rs.length) return porNervio ? { diametro: 0, n: 0 } : { diametro: 0, separacion: 0 };
  if (rs.length === 1) return rs[0]!;
  const diametro = Math.max(...rs.map((r) => r.diametro));
  if (porNervio) return rs.every((r) => r.diametro === diametro) ? { diametro, n: rs.reduce((x, r) => x + (r.n ?? 0), 0) } : null;
  const As = rs.reduce((x, r) => x + (areaBarra(r.diametro) * 1000) / r.separacion!, 0);
  return { diametro, separacion: (areaBarra(diametro) * 1000) / As };
}

/**
 * LI5: el momento de dimensionado de una cara de una estación con su tracción de membrana, como momento
 * equivalente (kN·m/m): el mayor M + N·h/2 de sus pares, con su combinación. Sin axil, el de la estación.
 */
export function momentoEquivalente(e: EstacionLosa, cara: "inferior" | "superior", espesor: number): { m: number; comb: string } {
  const propio = { m: e[cara], comb: cara === "inferior" ? e.combInferior : e.combSuperior };
  if (!e.axil) return propio;
  let r = { m: 0, comb: "" };
  for (const p of e.axil[cara]) {
    const m = p.m + (p.n * espesor) / 2;
    if (m > r.m) r = { m, comb: p.comb };
  }
  return r;
}

/** LI5: el momento cuasipermanente de una cara con su tracción (M + N·h/2), kN·m/m. Sin axil, el de la estación. */
export function cuasipermanenteEquivalente(e: EstacionLosa, cara: "inferior" | "superior", espesor: number): number {
  const m = cara === "inferior" ? e.cpInferior : e.cpSuperior;
  return e.axil ? m + (e.axil.cp * espesor) / 2 : m;
}

/** Los esfuerzos de un grupo, en lo que pide el módulo (por metro, o por nervio), con la estación que da cada uno. */
export interface Esfuerzos {
  inferior: number;
  superior: number;
  cortante: number;
  cpInferior: number;
  cpSuperior: number;
  de: { inferior?: EstacionLosa; superior?: EstacionLosa; cortante?: EstacionLosa; cpInferior?: EstacionLosa; cpSuperior?: EstacionLosa };
  /** La combinación del momento de cada cara. */
  comb: { inferior: string; superior: string };
  conCortante: boolean;
  luz: number;
}

/** `espesor` (m), el de la losa: en una inclinada, los momentos son los equivalentes con su tracción (LI5). */
function esfuerzosGrupo(g: Pick<Grupo, "estaciones">, espesor: number): Esfuerzos {
  const r: Esfuerzos = { inferior: 0, superior: 0, cortante: 0, cpInferior: 0, cpSuperior: 0, de: {}, comb: { inferior: "", superior: "" }, conCortante: false, luz: Infinity };
  for (const e of g.estaciones) {
    const w = e.ancho;
    if (!e.axil) {
      for (const k of ["inferior", "superior", "cpInferior", "cpSuperior"] as const) if (e[k] * w > r[k]) [r[k], r.de[k]] = [e[k] * w, e];
      if (r.de.inferior === e) r.comb.inferior = e.combInferior;
      if (r.de.superior === e) r.comb.superior = e.combSuperior;
    } else
      for (const cara of ["inferior", "superior"] as const) {
        const x = momentoEquivalente(e, cara, espesor);
        if (x.m * w > r[cara]) [r[cara], r.de[cara], r.comb[cara]] = [x.m * w, e, x.comb];
        const k = cara === "inferior" ? "cpInferior" : "cpSuperior";
        const cp = cuasipermanenteEquivalente(e, cara, espesor);
        if (cp * w > r[k]) [r[k], r.de[k]] = [cp * w, e];
      }
    if (e.cortante !== null) {
      r.conCortante = true;
      if (e.cortante * w > r.cortante) [r.cortante, r.de.cortante] = [e.cortante * w, e];
    }
    r.luz = Math.min(r.luz, e.luz);
  }
  return r;
}

/** LI5: la sección de 1 m de una maciza o un ábaco para `capacidadFranja`, con el As y el d de cada cara que da el módulo. */
export function seccionFranja(h: number, fck: number, fyk: number, res: Pick<ForjadosResult, "vano" | "apoyo">, cara: "inferior" | "superior"): Parameters<typeof capacidadFranja>[0] {
  const [tens, comp] = cara === "inferior" ? [res.vano, res.apoyo] : [res.apoyo, res.vano];
  return { b: 1000, h, fck, fyk, yComp: h - comp.d, AsComp: comp.As, yTens: tens.d, AsTens: tens.As };
}

/**
 * LI5: la flexión con tracción de membrana de una cara en una maciza o un ábaco: la sección de 1 m con
 * las barras de las dos caras (el As y el d de cada una, los del módulo) y MRd(N) de `capacidadFranja`.
 */
interface FlexionAxil {
  /** El aprovechamiento de un par (infinito si la tracción agota la armadura). */
  util: (p: PuntoMN) => { util: number; MRd: number };
  /** El peor par de unas estaciones; null si ninguno tiene momento ni tracción. */
  peor: (estaciones: readonly EstacionLosa[]) => { util: number; MRd: number; p: PuntoMN; e: EstacionLosa } | null;
  /** El de una estación (0 sin pares). */
  estacion: (e: EstacionLosa) => number;
  llamadas: () => number;
}

export function flexionAxil(h: number, fck: number, fyk: number, res: ForjadosResult, cara: "inferior" | "superior"): FlexionAxil {
  const seccion = seccionFranja(h, fck, fyk, res, cara);
  const hechas = new Map<number, { util0: number; MRd: number; NtRd: number }>();
  const capacidad = (n: number) => {
    let c = hechas.get(n);
    if (!c) {
      const x = capacidadFranja(seccion, -n);
      hechas.set(n, (c = x.mode === "ok" && x.MRd > 0 ? { util0: 1 / x.MRd, MRd: x.MRd, NtRd: x.NtRd } : { util0: Infinity, MRd: 0, NtRd: x.NtRd }));
    }
    return c;
  };
  const util = (p: PuntoMN) => {
    const c = capacidad(p.n);
    // Dentro del dominio, M/MRd(N); sin momento, lo que la tracción sola gasta de la armadura (N/NtRd)
    return { util: c.util0 === Infinity ? Infinity : Math.max(p.m * c.util0, c.NtRd > 0 ? p.n / c.NtRd : 0), MRd: c.MRd };
  };
  const pares = (e: EstacionLosa) => (e.axil?.[cara] ?? []).filter((p) => p.m > 1e-9 || p.n > 1e-9);
  return {
    util,
    peor: (estaciones) => {
      let peor: { util: number; MRd: number; p: PuntoMN; e: EstacionLosa } | null = null;
      for (const e of estaciones)
        for (const p of pares(e)) {
          // El que no puede pasar del peor (con una cota de MRd(N) por debajo), sin resolver la sección
          if (peor && p.m >= 0 && !hechas.has(p.n)) {
            const c = minimoFranja(seccion, -p.n);
            if (c.MRd > 0 && p.m * (1 + 1e-9) <= peor.util * c.MRd && p.n * (1 + 1e-9) <= peor.util * c.NtRd) continue;
          }
          const x = util(p);
          if (!peor || x.util > peor.util) peor = { ...x, p, e };
        }
      return peor;
    },
    estacion: (e) => pares(e).reduce((m, p) => Math.max(m, util(p).util), 0),
    llamadas: () => hechas.size,
  };
}

/** La entrada del módulo para una sección (la de un grupo de estaciones), sin sus esfuerzos; o por qué no se puede. */
export function entradaGrupo(d: Pick<DemandasLosa, "espesor" | "material" | "reticular">, a: ArmadoLosa, k: 1 | 2, g: Pick<Grupo, "seccion" | "inf" | "sup" | "cercos">): Omit<ForjadosInputs, "vano_Md" | "apoyo_Md" | "VEd" | "vano_M_G" | "apoyo_M_G" | "spanLength"> | { motivo: string } {
  const porNervio = g.seccion === "nervio";
  const base = baseDe(a, g.seccion);
  if (!base) return { motivo: "el armado no tiene la parrilla de los ábacos (abacos), y la losa tiene estaciones en ellos" };
  const [ai, as] = [armaduraDe(k, "inferior"), armaduraDe(k, "superior")];
  const [bi, bs] = [base[ai], base[as]];
  const ref = (ids: number[]) => refuerzoEquivalente(ids.map((i) => a.refuerzos![i]!.barras), porNervio);
  const [ri, rs] = [ref(g.inf), ref(g.sup)];
  if (!ri || !rs) return { motivo: `hay refuerzos de distinto diámetro solapados en los nervios (${[...g.inf, ...g.sup].map((i) => i + 1).join(", ")}): el módulo toma un solo refuerzo por cara` };
  // La dirección 2 va por dentro de la 1: pierde el mayor diámetro de la base de la 1, en el
  // recubrimiento (maciza y ábacos) o en el canto (nervios: el recubrimiento del módulo es también el lateral)
  const dentro = k === 2 ? Math.max(base["x-inf"].diametro, base["x-sup"].diametro) : 0;
  const cover = a.recubrimiento + (porNervio ? 0 : dentro);
  const comun = {
    ...forjadosDefaults,
    title: "",
    h: 1000 * d.espesor - (porNervio ? dentro : 0),
    cover,
    fck: d.material.tipo === "hormigon" ? d.material.fck : NaN,
    fyk: a.fyk,
    exposureClass: a.exposicion,
    stirrupsEnabled: false,
    tipoVano: "continuo-interior" as const,
    vano_M_Q: 0,
    apoyo_M_Q: 0,
    loadType: "custom",
    psi2Custom: 0,
  };
  const c = g.cercos >= 0 ? a.cercos![g.cercos]!.cercos : null;
  if (porNervio)
    return {
      ...comun,
      ...(c ? { stirrupsEnabled: true, vano_stirrupDiam: c.diametro, vano_stirrupSpacing: c.separacion, vano_stirrupLegs: ramasDe(c), apoyo_stirrupDiam: c.diametro, apoyo_stirrupSpacing: c.separacion, apoyo_stirrupLegs: ramasDe(c) } : {}),
      variant: "reticular",
      hFlange: 1000 * d.reticular!.capa,
      bWeb: 1000 * d.reticular!.nervio,
      intereje: 1000 * d.reticular!.intereje,
      base_inf_nBars: bi.n ?? 0,
      base_inf_barDiam: bi.diametro,
      base_sup_nBars: bs.n ?? 0,
      base_sup_barDiam: bs.diametro,
      refuerzo_vano_inf_nBars: ri.n ?? 0,
      refuerzo_vano_inf_barDiam: ri.diametro,
      refuerzo_apoyo_sup_nBars: rs.n ?? 0,
      refuerzo_apoyo_sup_barDiam: rs.diametro,
    };
  return {
    ...comun,
    ...(c ? { stirrupsEnabled: true, vano_stirrupDiam: c.diametro, vano_stirrupSpacing: c.separacion, vano_stirrupLegs: ramasDe(c), apoyo_stirrupDiam: c.diametro, apoyo_stirrupSpacing: c.separacion, apoyo_stirrupLegs: ramasDe(c) } : {}),
    variant: "maciza",
    base_inf_phi_mac: bi.diametro,
    base_inf_s_mac: bi.separacion ?? 0,
    base_sup_phi_mac: bs.diametro,
    base_sup_s_mac: bs.separacion ?? 0,
    refuerzo_vano_inf_phi_mac: ri.diametro,
    refuerzo_vano_inf_s_mac: ri.separacion ?? 0,
    refuerzo_apoyo_sup_phi_mac: rs.diametro,
    refuerzo_apoyo_sup_s_mac: rs.separacion ?? 0,
  };
}

/** La entrada entera del módulo: la del grupo con sus esfuerzos (kN·m y kN, por metro o por nervio) y la luz (m). */
export function entradaLosa(parcial: Omit<ForjadosInputs, "vano_Md" | "apoyo_Md" | "VEd" | "vano_M_G" | "apoyo_M_G" | "spanLength">, x: { inferior: number; superior: number; cortante: number; cpInferior: number; cpSuperior: number; luz: number }): ForjadosInputs {
  return { ...parcial, spanLength: 1000 * x.luz, vano_Md: x.inferior, apoyo_Md: x.superior, VEd: x.cortante, vano_M_G: x.cpInferior, apoyo_M_G: x.cpSuperior };
}

/** Las entradas del módulo de una losa, grupo a grupo (para las pruebas de identidad y para medir). */
export function entradasLosa(d: DemandasLosa, a: ArmadoLosa): { direccion: 1 | 2; seccion: SeccionLosa; inf: number[]; sup: number[]; cercos: number; estaciones: EstacionLosa[]; entrada: ForjadosInputs | null }[] {
  return ([1, 2] as const).flatMap((k) =>
    grupos(a, k, d.direcciones[k - 1]!.estaciones).map((g) => {
      const p = entradaGrupo(d, a, k, g);
      return { direccion: k, seccion: g.seccion, inf: g.inf, sup: g.sup, cercos: g.cercos, estaciones: g.estaciones, entrada: "motivo" in p ? null : entradaLosa(p, esfuerzosGrupo(g, d.espesor)) };
    }),
  );
}

export interface OpcionesComprobarLosa {
  /** Sólo estas estaciones de esta dirección (para proponer un refuerzo): sin los pendientes de la losa entera. */
  solo?: { direccion: 1 | 2; estaciones: readonly EstacionLosa[] };
  /** JU4: las filas de cada grupo de estaciones con lo que las ha dado (la justificación). */
  ver?: (filas: readonly FilaLosa[], x: DetalleGrupoLosa) => void;
}

/** JU4: un grupo de estaciones comprobado: su sección, la entrada del módulo, sus esfuerzos y el resultado. */
export interface DetalleGrupoLosa {
  direccion: 1 | 2;
  grupo: Grupo;
  parcial: Parameters<typeof entradaLosa>[0];
  esfuerzos: Esfuerzos;
  res: ForjadosResult;
}

export function comprobarLosa(d: DemandasLosa, a: ArmadoLosa, op: OpcionesComprobarLosa = {}): ComprobacionLosa {
  const filas: FilaLosa[] = [];
  const pendientes: { motivo: string }[] = [];
  const motivos = new Set<string>();
  const pendiente = (motivo: string) => {
    if (motivos.has(motivo)) return;
    motivos.add(motivo);
    pendientes.push({ motivo });
  };
  let llamadas = 0;
  const fin = (): ComprobacionLosa => ({
    losa: d.losa,
    filas,
    aprovechamiento: filas.reduce((m, f) => Math.max(m, f.aprovechamiento), 0),
    pendientes,
    cumple: !pendientes.length && filas.every((f) => f.estado !== "fail"),
    llamadas,
    sinEstaciones: [],
  });
  if (d.material.tipo !== "hormigon") {
    pendiente(`el material ${d.material.id} no es hormigón`);
    return fin();
  }
  // A4-28 y F23: lo que tiene que pasar por la losa como tracción, recogido por el diafragma rígido
  if (d.empujeEnDiafragma && !op.solo)
    pendiente(
      `la losa ${d.empujeEnDiafragma} y su planta (${d.planta}) tiene diafragma rígido: la tracción que le deja no se calcula. Para que se calcule y se compruebe, ponga la planta sin diafragma`,
    );
  // LI5-b: la compresión de una losa inclinada no se cuenta a favor, y su pandeo no se comprueba: con
  // mucha, trabaja como un muro
  if (d.inclinada && !op.solo) {
    const fcd = getConcrete(d.material.fck).fcd;
    for (const dir of d.direcciones) {
      let peor: EstacionLosa | null = null;
      for (const e of dir.estaciones) if (e.axil && e.axil.compresion * e.ancho * 1000 > COMPRESION_RELEVANTE * fcd * seccionAxil(d, e.seccion).Ac && (!peor || e.axil.compresion > peor.axil!.compresion)) peor = e;
      if (peor)
        pendiente(
          `la losa lleva en ${dir.direccion === 1 ? "X" : "Y"} una compresión de más del ${Math.round(100 * COMPRESION_RELEVANTE)} % de fcd·Ac (${peor.axil!.compresion.toFixed(0)} kN/m en ${peor.franja}, s = ${peor.s.toFixed(2)} m, ${peor.axil!.combCompresion}): trabaja como un muro, y su pandeo no se comprueba`,
        );
    }
  }
  if (!op.solo && d.sinELS) pendiente("sin combinaciones de ELS cuasipermanente (casos sin acción), la fisuración no se comprueba");
  const cubiertas = new Set<number>();
  const cercosUsados = new Set<number>();
  for (const k of op.solo ? [op.solo.direccion] : ([1, 2] as const)) {
    const eje = k === 1 ? "x" : "y";
    for (const g of grupos(a, k, op.solo ? op.solo.estaciones : d.direcciones[k - 1]!.estaciones)) {
      for (const i of [...g.inf, ...g.sup]) cubiertas.add(i);
      if (g.cercos >= 0) cercosUsados.add(g.cercos);
      const parcial = entradaGrupo(d, a, k, g);
      if ("motivo" in parcial) {
        pendiente(parcial.motivo);
        continue;
      }
      const x = esfuerzosGrupo(g, d.espesor);
      const res: ForjadosResult = calcForjados(entradaLosa(parcial, x));
      llamadas++;
      if (!res.valid) {
        pendiente(`el módulo no admite la sección ${g.seccion === "abaco" ? "de los ábacos" : g.seccion === "nervio" ? "del nervio" : "de la losa"} en ${eje.toUpperCase()}: ${res.error ?? "entrada no válida"}`);
        continue;
      }
      const desde = filas.length;
      const basico = (cara: "inferior" | "superior"): GrupoLosa => {
        const ids = cara === "inferior" ? g.inf : g.sup;
        return ids.length ? `refuerzo:${Math.min(...ids)}` : `${g.seccion === "abaco" ? "abacos" : "base"}:${armaduraDe(k, cara)}`;
      };
      const ancho = g.seccion === "nervio" ? d.reticular!.intereje : 1;
      for (const [cara, sec] of [
        ["inferior", res.vano],
        ["superior", res.apoyo],
      ] as const) {
        const armadura = armaduraDe(k, cara);
        const tracciona = x[cara] > MOMENTO_MINIMO;
        const flexion = sec.checks.find((f) => f.id === "bending");
        // LI5: en una maciza o un ábaco inclinados (o sin diafragma rígido, F23), la flexión con su
        // tracción, exacta (MRd(N)). Sin tracción en el grupo, la del módulo, como en una losa cualquiera
        const conAxil = d.inclinada && g.seccion !== "nervio" && tracciona && g.estaciones.some((e) => (e.axil?.traccion ?? 0) > TRACCION_NULA) ? flexionAxil(parcial.h, d.material.fck, a.fyk, res, cara).peor(g.estaciones) : null;
        // La fila de flexión con la tracción (LI5, F23); la usa también la alternativa de CO3-k
        const flexionAx = conAxil
          ? Number.isFinite(conAxil.util)
            ? { ...makeCheckQty("bending", `Flexión con la tracción de membrana: MEd ≤ MRd(N), N = ${conAxil.p.n.toFixed(1)} kN/m`, conAxil.p.m, conAxil.MRd, "moment", "CE Anejo 19 §6.1"), utilization: conAxil.util, status: toStatus(conAxil.util) }
            : { id: "bending", description: `La tracción de membrana agota la armadura: N = ${conAxil.p.n.toFixed(1)} kN/m`, valueStr: `N = ${conAxil.p.n.toFixed(1)} kN/m`, limitStr: "As·fyd", utilization: Infinity, status: "fail" as const, article: "CE Anejo 19 §6.1" }
          : null;
        for (const f00 of sec.checks) {
          let f0 = f00;
          // Sin momento en servicio en esta cara no hay fisura que mirar
          if (AJENAS.test(f00.id) || (f00.id === "cracking" && !(x[cara === "inferior" ? "cpInferior" : "cpSuperior"] > 0))) continue;
          if (flexionAx && f00.id === "bending") f0 = flexionAx;
          else if (d.inclinada && f00.id === "bending" && tracciona && g.seccion === "nervio") f0 = { ...f00, description: `${f00.description} (con la tracción de membrana: MEd + N·h/2)` };

          if (f0.id.startsWith("anchorage-")) continue;
          if (FILAS_TRACCION.has(f0.id) && !tracciona) continue;
          // CO3-k: donde la mínima del módulo no se cumple, las dos filas de su alternativa
          const alternativa = f0.id === "as-min" && f0.status === "fail" && conMinimaReducida(d, a) && flexion && Number.isFinite((flexionAx ?? flexion).utilization) && f0.utilization > 0 ? filasMinimaReducida(f0, flexionAx ?? flexion, 1000 * d.espesor, a.fyk, d.material.fck) : null;
          for (const f of alternativa ?? [f0]) {
          const de = f.id === "bending" && conAxil ? conAxil.e : f.id === "bending" || f.id === "as-min-elu" ? x.de[cara] : f.id === "cracking" ? x.de[cara === "inferior" ? "cpInferior" : "cpSuperior"] : undefined;
          filas.push({
            id: `${armadura}/${f.id}`,
            armadura,
            direccion: k,
            seccion: g.seccion,
            refuerzos: cara === "inferior" ? g.inf : g.sup,
            descripcion: f.description,
            articulo: f.article,
            aprovechamiento: f.utilization,
            estado: f.status,
            ...(de ? { franja: de.franja, s: de.s, comb: f.id === "bending" && conAxil ? conAxil.p.comb : f.id === "bending" || f.id === "as-min-elu" ? x.comb[cara] : "ELS-CP" } : {}),
            ...(f.id === "bending" ? { resistente: conAxil ? conAxil.MRd : sec.MRd / ancho } : {}),
            // La separación máxima de una maciza es de su parrilla base; la cuantía máxima no la arregla más acero
            grupo: f.id === "as-max" ? "seccion" : f.id === "bar-spacing-maciza" ? (`${g.seccion === "abaco" ? "abacos" : "base"}:${armadura}` as GrupoLosa) : basico(cara),
            fila: f,
          });
          }
        }
      }
      if (x.conCortante) {
        // D2: con cercos, la estación con tracción de membrana de mayor cortante, si manda
        // Con menos de 200 mm los cercos de una losa no cuentan (§9.3.2(1)): como si no los hubiera
        const sinCercos = g.cercos < 0 || cercosNoCuentan(d, g);
        const traccionada = sinCercos ? undefined : g.estaciones.reduce<EstacionLosa | undefined>((m, e) => (e.cortante !== null && (e.axil?.traccion ?? 0) > TRACCION_NULA && (!m || e.cortante * e.ancho > m.cortante! * m.ancho) ? e : m), undefined);
        for (const f0 of res.shearChecks) {
          // Sin cercos, el cortante va por la cara traccionada (CO3-l), abajo
          if ((/^shear(-max)?$/.test(f0.id) && sinCercos) || AJENAS.test(f0.id) || (f0.id === "stirrup-legs-spacing" && g.seccion !== "nervio")) continue;
          let [f, de] = [f0, x.de.cortante];
          if (f0.id === "shear" && traccionada) {
            const v = traccionada.cortante! * traccionada.ancho;
            const f1 = makeCheckQty("shear", `Cortante VEd ≤ VRd (con cercos, cot θ = 1 por la tracción de membrana, ${traccionada.axil!.traccion.toFixed(1)} kN/m)`, v, resistenteCercos(res, traccionada), "force", "CE Anejo 19 §6.2.3");
            if (f1.utilization >= f0.utilization) [f, de] = [f1, traccionada];
          }
          filas.push({
            id: `${eje}/${f.id}`,
            direccion: k,
            seccion: g.seccion,
            refuerzos: [...new Set([...g.inf, ...g.sup])],
            descripcion: f.description,
            articulo: f.article,
            aprovechamiento: f.utilization,
            estado: f.status,
            ...(de ? { franja: de.franja, s: de.s, comb: de.combCortante } : {}),
            // La biela no la arreglan más cercos; el cortante sin cercos pide una zona de cercos (en un nervio)
            grupo: f.id === "shear-max" ? "seccion" : g.cercos >= 0 ? `cercos:${g.cercos}` : "cortante",
            fila: f,
          });
        }
        if (sinCercos)
          for (const v of cortantesPorCara(res, g, d)) {
            const losa = g.seccion !== "nervio";
            const tr = v.de.axil?.traccion ?? 0;
            const f = makeCheckQty("shear", `Cortante VEd ≤ VRd,c (sin cercos; ρl de la cara ${v.cara}${tr > 0 ? `; con la tracción de membrana, ${tr.toFixed(1)} kN/m` : ""})`, v.VEd, v.VRdc, "force", "CE Anejo 19 §6.2.2");
            filas.push({
              id: `${eje}/shear`,
              ...(losa ? { armadura: armaduraDe(k, v.cara) } : {}),
              direccion: k,
              seccion: g.seccion,
              refuerzos: v.cara === "inferior" ? g.inf : g.sup,
              descripcion: f.description,
              articulo: f.article,
              aprovechamiento: f.utilization,
              estado: f.status,
              franja: v.de.franja,
              s: v.de.s,
              comb: v.de.combCortante,
              grupo: losa ? basico(v.cara) : "cortante",
              fila: f,
            });
          }
        if (g.cercos >= 0 && g.seccion !== "nervio") {
          // Las reglas de una losa con armadura de cortante (§9.3.2)
          const c = a.cercos![g.cercos]!.cercos;
          const h = 1000 * d.espesor;
          const dd = Math.min(res.vano.d, res.apoyo.d);
          const st = 1000 / ramasDe(c);
          const de = x.de.cortante;
          const reglas: [CheckRow, GrupoLosa][] = [
            [makeDetailingCheck("slab-stirrup-h", "Canto mínimo de una losa con armadura de cortante", 200, h, "h,mín = 200 mm", `h = ${h.toFixed(0)} mm`, "CE Anejo 19 §9.3.2(1)"), "seccion"],
            [makeDetailingCheck("slab-stirrup-st", "Separación transversal entre ramas", st, 1.5 * dd, `st = ${st.toFixed(0)} mm`, `st,máx = 1,5·d = ${(1.5 * dd).toFixed(0)} mm`, "CE Anejo 19 §9.3.2(4)"), `cercos:${g.cercos}`],
          ];
          for (const [f, grupo] of reglas)
            filas.push({ id: `${eje}/${f.id}`, direccion: k, seccion: g.seccion, refuerzos: [...new Set([...g.inf, ...g.sup])], descripcion: f.description, articulo: f.article, aprovechamiento: f.utilization, estado: f.status, ...(de ? { franja: de.franja, s: de.s, comb: de.combCortante } : {}), grupo, fila: f });
        }
      }
      op.ver?.(filas.slice(desde), { direccion: k, grupo: g, parcial, esfuerzos: x, res });
    }
  }
  // R4 (F26): que quepan las cuatro capas de la parrilla y su separación libre
  filas.push(...filasCapasLosa(d, a));
  const r = fin();
  if (!op.solo) r.sinEstaciones = (a.refuerzos ?? []).map((_, i) => i).filter((i) => !cubiertas.has(i));
  return r;
}

/** Las cuatro capas de una maciza o de los ábacos, cada una con sus refuerzos, y el Ø de los cercos que las abrazan (mm; 0 sin ellos). */
export function capasLosa(d: Pick<DemandasLosa, "reticular">, a: ArmadoLosa, seccion: "maciza" | "abaco"): { capas: Record<ArmaduraForjado, Capa>; cerco: number } {
  const base = seccion === "abaco" ? a.abacos! : a.base;
  const capa = (arm: ArmaduraForjado): Capa => ({
    base: { diametro: base[arm].diametro, separacion: base[arm].separacion ?? Infinity },
    refuerzos: (a.refuerzos ?? []).flatMap((r, i) => (r.armadura === arm && (seccion === "abaco") === (r.en === "abacos") && r.barras.separacion ? [{ indice: i, barras: { diametro: r.barras.diametro, separacion: r.barras.separacion } }] : [])),
  });
  // Los cercos de la losa (CO3-l) abrazan la parrilla por fuera: su diámetro va en el recubrimiento
  const cerco = Math.max(0, ...(a.cercos ?? []).filter((x) => cercosPorMetro(x, !!d.reticular) && (seccion === "abaco") === (x.en === "abacos")).map((x) => x.cercos.diametro));
  return { capas: Object.fromEntries(ARMADURAS_FORJADO.map((arm) => [arm, capa(arm)])) as Record<ArmaduraForjado, Capa>, cerco };
}

/**
 * R4 (F26, `../capas.ts`): las filas de las capas de una maciza o de los ábacos de un reticular: el
 * canto (cuatro capas, la X por fuera y la Y por dentro) y la separación libre de cada capa con su
 * refuerzo intercalado. La del canto va en las cuatro armaduras (cada una puede ser la que no cabe);
 * su grupo, la base o el refuerzo de mayor diámetro de esa capa. En los nervios, el hueco de las barras
 * lo mira el módulo (`arrangeNervioBars`).
 */
export function filasCapasLosa(d: Pick<DemandasLosa, "espesor" | "reticular" | "direcciones">, a: ArmadoLosa): FilaLosa[] {
  const filas: FilaLosa[] = [];
  const secciones: ("maciza" | "abaco")[] = d.reticular ? (a.abacos && d.direcciones.some((x) => x.estaciones.some((e) => e.seccion === "abaco")) ? ["abaco"] : []) : ["maciza"];
  for (const seccion of secciones) {
    const { capas, cerco } = capasLosa(d, a, seccion);
    const h = 1000 * d.espesor;
    const rec = a.recubrimiento + cerco;
    const c = cantoCapas(h, rec, [
      [capas["x-inf"], capas["y-inf"]],
      [capas["x-sup"], capas["y-sup"]],
    ]);
    const donde = seccion === "abaco" ? " (ábacos)" : "";
    const desc = `Caben las cuatro capas de la parrilla${donde}: 2·r + Σ Ø + libre ≤ h`;
    const valor = `2·${rec} + ${c.diametros.join(" + ")} + ${c.libreMinima.toFixed(0)} = ${c.necesario.toFixed(0)} mm`;
    const estado = estadoCapas;
    for (const arm of ARMADURAS_FORJADO) {
      const m = mayorDiametro(capas[arm]);
      const grupo: GrupoLosa = m.refuerzo >= 0 ? `refuerzo:${m.refuerzo}` : `${seccion === "abaco" ? "abacos" : "base"}:${arm}`;
      const fila: CheckRow = { id: "capas", description: desc, valueStr: valor, limitStr: `h = ${h.toFixed(0)} mm`, utilization: c.aprovechamiento, status: estado(c.aprovechamiento), article: "CE Anejo 19 §8.2(2)" };
      filas.push({ id: `${arm}/capas`, armadura: arm, direccion: direccionArmadura(arm), seccion, refuerzos: m.refuerzo >= 0 ? [m.refuerzo] : [], descripcion: desc, articulo: fila.article, aprovechamiento: c.aprovechamiento, estado: fila.status, grupo, fila });
      const sp = separacionCapa(capas[arm]);
      const dsep = `Distancia libre entre barras de la capa ${arm}${donde}${sp.refuerzo >= 0 ? `, con el refuerzo ${sp.refuerzo + 1}` : ""}`;
      const fs: CheckRow = { id: "libre", description: dsep, valueStr: `${sp.libre.toFixed(0)} mm`, limitStr: `≥ máx(Ø; 20) = ${sp.libreMinima.toFixed(0)} mm`, utilization: sp.aprovechamiento, status: estado(sp.aprovechamiento), article: "CE Anejo 19 §8.2(2)" };
      filas.push({ id: `${arm}/libre`, armadura: arm, direccion: direccionArmadura(arm), seccion, refuerzos: sp.refuerzo >= 0 ? [sp.refuerzo] : [], descripcion: dsep, articulo: fs.article, aprovechamiento: sp.aprovechamiento, estado: fs.status, grupo: sp.refuerzo >= 0 ? `refuerzo:${sp.refuerzo}` : `${seccion === "abaco" ? "abacos" : "base"}:${arm}`, fila: fs });
    }
  }
  return filas;
}

/**
 * CO3-k: las dos filas de la armadura mínima reducida de una cara, de la fila `as-min` del módulo (que
 * no cumple: su aprovechamiento es As,mín/As) y de la de su flexión (MEd/MRd). `h`, el canto, mm.
 */
function filasMinimaReducida(minima: CheckRow, flexion: CheckRow, h: number, fyk: number, fck: number): CheckRow[] {
  // El acero de la cara, de la cuenta del módulo: su fila es As,mín/As, con As,mín el de (9.1) en un metro de losa
  const As = asMinRectangular(1000, h, getConcrete(fck).fctm, getFyd(fyk)) / minima.utilization;
  const geo = cuantiaGeometrica(fyk) * 1000 * h;
  const uGeo = As > 0 ? geo / As : Infinity;
  const uElu = FACTOR_MINIMA_REDUCIDA * flexion.utilization;
  const estado = (u: number): CheckStatus => (u <= 1 + 1e-9 ? "ok" : "fail");
  return [
    { ...minima, description: `Armadura mínima de tracción reducida: suelo geométrico (${(1000 * cuantiaGeometrica(fyk)).toFixed(1).replace(".", ",")} ‰ de la sección)`, value: `As,geo = ${geo.toFixed(0)} mm²`, limit: `As = ${Number.isFinite(As) ? As.toFixed(0) : "—"} mm²`, utilization: uGeo, status: estado(uGeo), article: "CE Anejo 19 §9.2.1.1(1), alternativa; suelo de la EHE-08, tabla 42.3.5" },
    { ...minima, id: "as-min-elu", description: `Armadura mínima de tracción reducida: ${String(FACTOR_MINIMA_REDUCIDA).replace(".", ",")} veces la necesaria en ELU (${String(FACTOR_MINIMA_REDUCIDA).replace(".", ",")}·MEd ≤ MRd)`, value: `${String(FACTOR_MINIMA_REDUCIDA).replace(".", ",")}·MEd/MRd = ${uElu.toFixed(3).replace(".", ",")}`, limit: "≤ 1,0", utilization: uElu, status: estado(uElu), article: "CE Anejo 19 §9.2.1.1(1), alternativa" },
  ];
}

/**
 * Las estaciones de una dirección en las que el cortante no cumple con el armado dado (las que piden
 * cercos), de las secciones dadas (los nervios, por defecto): sin cercos, las que pasan del VRd,c de
 * su cara traccionada (CO3-l); con cercos, las que no quedan por debajo del resistente del grupo. Un
 * grupo cumple sus filas del cortante si y sólo si no falla ninguna de sus estaciones.
 */
export function estacionesSinCortante(d: DemandasLosa, a: ArmadoLosa, k: 1 | 2, secciones: readonly SeccionLosa[] = ["nervio"]): EstacionLosa[] {
  const r: EstacionLosa[] = [];
  if (d.material.tipo !== "hormigon") return r;
  for (const g of grupos(a, k, d.direcciones[k - 1]!.estaciones)) {
    if (!secciones.includes(g.seccion)) continue;
    const parcial = entradaGrupo(d, a, k, g);
    if ("motivo" in parcial) continue;
    const x = esfuerzosGrupo(g, d.espesor);
    if (!x.conCortante) continue;
    const res = calcForjados(entradaLosa(parcial, x));
    if (!res.valid) continue;
    if (g.cercos < 0) {
      for (const v of cortantesPorCara(res, g, d)) if (v.VEd >= v.VRdc) for (const e of v.estaciones) if (e.cortante! * e.ancho >= v.resistente(e)) r.push(e);
    } else for (const e of g.estaciones) if (e.cortante !== null && e.cortante * e.ancho > 0 && e.cortante * e.ancho >= resistenteCercos(res, e)) r.push(e);
  }
  return r;
}

/**
 * Las estaciones de una armadura en las que su flexión o su fisuración no cumplen con el armado dado
 * (las que piden un refuerzo). De cada grupo, el momento resistente y el mayor momento cuasipermanente
 * con el que la fisura cumple (por bisección sobre el módulo: la abertura crece con el momento); la
 * estación falla si su momento pasa de uno de los dos. Con ello, un grupo cumple esas dos filas si y
 * sólo si no falla ninguna de sus estaciones.
 *
 * Con la armadura mínima reducida (CO3-k) y un grupo que no llega a la mínima del módulo, el momento
 * no puede pasar de MRd/1,2 (la fila `as-min-elu`).
 *
 * En los ábacos y en una maciza sin cercos, también las del cortante sin cercos cuya cara traccionada es
 * la de esta armadura (CO3-l): las arregla más acero en esa cara.
 */
export function estacionesQueFallan(d: DemandasLosa, a: ArmadoLosa, armadura: ArmaduraForjado): EstacionLosa[] {
  const k = direccionArmadura(armadura);
  const inferior = armadura.endsWith("inf");
  const r: EstacionLosa[] = [];
  if (d.material.tipo !== "hormigon") return r;
  for (const g of grupos(a, k, d.direcciones[k - 1]!.estaciones)) {
    const parcial = entradaGrupo(d, a, k, g);
    if ("motivo" in parcial) continue;
    const x = esfuerzosGrupo(g, d.espesor);
    const con = (m: number, cp: number) => {
      const res = calcForjados(entradaLosa(parcial, { ...x, inferior: inferior ? m : 0, superior: inferior ? 0 : m, cpInferior: inferior ? cp : 0, cpSuperior: inferior ? 0 : cp, cortante: 0 }));
      return res.valid ? (inferior ? res.vano : res.apoyo) : null;
    };
    const [M, Mcp] = inferior ? [x.inferior, x.cpInferior] : [x.superior, x.cpSuperior];
    const falla = (sec: NonNullable<ReturnType<typeof con>>, id: string) => sec.checks.some((f) => f.id === id && f.status === "fail");
    // CO3-l: el cortante sin cercos de un ábaco o una maciza, por la cara traccionada
    if (g.seccion !== "nervio" && g.cercos < 0 && x.conCortante) {
      const res = calcForjados(entradaLosa(parcial, x));
      if (res.valid)
        for (const v of cortantesPorCara(res, g, d))
          if (v.cara === (inferior ? "inferior" : "superior") && v.VEd >= v.VRdc) for (const e of v.estaciones) if (e.cortante! * e.ancho >= v.resistente(e)) r.push(e);
    }
    const sec = con(M, Mcp);
    if (!sec) continue;
    // CO3-k: sin la mínima del módulo, la alternativa: 1,2·MEd ≤ MRd
    const reducida = conMinimaReducida(d, a) && M > MOMENTO_MINIMO && falla(sec, "as-min");
    // LI5: en una maciza o un ábaco inclinados, la flexión con su tracción (la fila de `comprobarLosa`)
    const cara = inferior ? "inferior" : "superior";
    let conAxil: FlexionAxil | null = null;
    if (d.inclinada && g.seccion !== "nervio" && g.estaciones.some((e) => (e.axil?.traccion ?? 0) > TRACCION_NULA)) {
      const res = calcForjados(entradaLosa(parcial, x));
      if (res.valid) conAxil = flexionAxil(parcial.h, d.material.fck, a.fyk, res, cara);
    }
    const factor = reducida ? FACTOR_MINIMA_REDUCIDA : 1;
    const fallaM = conAxil ? factor * (conAxil.peor(g.estaciones)?.util ?? 0) >= 1 : reducida ? FACTOR_MINIMA_REDUCIDA * M > sec.MRd * (1 + 1e-9) : falla(sec, "bending");
    // El mayor momento cuasipermanente con el que la fisura cumple
    let cpLimite = Infinity;
    if (falla(sec, "cracking")) {
      let [lo, hi] = [0, Mcp];
      for (let i = 0; i < 40 && hi - lo > 1e-9 * Mcp; i++) {
        const m = (lo + hi) / 2;
        if (falla(con(0, m)!, "cracking")) hi = m;
        else lo = m;
      }
      cpLimite = lo;
    }
    if (!fallaM && cpLimite === Infinity) continue;
    for (const e of g.estaciones) {
      const [m, cp] = [momentoEquivalente(e, cara, d.espesor).m, cuasipermanenteEquivalente(e, cara, d.espesor)];
      // «falla» del módulo: aprovechamiento ≥ 1
      if ((fallaM && (conAxil ? factor * conAxil.estacion(e) >= 1 : reducida ? FACTOR_MINIMA_REDUCIDA * m * e.ancho > sec.MRd * (1 + 1e-9) : m * e.ancho >= sec.MRd)) || cp * e.ancho > cpLimite) if (!r.includes(e)) r.push(e);
    }
  }
  return r;
}
