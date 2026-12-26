/**
 * Fase CO (`docs/fem3d/comprobaciones.md` §4.4): el armado en barras, como dato.
 *
 * Va en el `proyecto.json` fuera del modelo (`armado.pilares`, `armado.vigas`, y los datos comunes en `obra.armado`):
 * no entra en la huella ni en el cálculo, así que cambiarlo no recalcula.
 *
 * Sólo tipos y cuentas de barras: sin las copias de Concreta, para que lo use también el proyecto.
 * Unidades: mm y MPa.
 */
import { getSizesUPN } from "./concreta/data/steelProfiles.ts";
import { getBarArea } from "./concreta/data/rebar.ts";
import { erroresFijas } from "./fijas.ts";

/** Barras intermedias de una cara, entre las de esquina; o las del anillo de un pilar circular. */
export interface BarrasCara {
  n: number;
  /** Ø, mm. */
  diametro: number;
}

export interface Cercos {
  /** Ø, mm. */
  diametro: number;
  /** Separación, mm. */
  separacion: number;
}

/** El armado de un tramo de pilar. Rectangular: `esquinas`, `caraB` y `caraH`; circular: `anillo`. */
export interface ArmadoTramoPilar {
  /** Ø de las cuatro barras de esquina, mm. */
  esquinas?: number;
  /** Intermedias en cada una de las dos caras de ancho b (las que trabajan con My, el canto h). */
  caraB?: BarrasCara;
  /** Intermedias en cada una de las dos caras de canto h (las que trabajan con Mz). */
  caraH?: BarrasCara;
  /** Barras repartidas en el anillo de una sección circular. */
  anillo?: BarrasCara;
  /** Los cercos del centro del tramo y, donde no se dan los de un extremo, también los de ese extremo. */
  cercos: Cercos;
  /** CO1-f: los de la zona junto al pie y junto a la cabeza del tramo (`zonasCercosPilar`), si son otros. */
  cercosPie?: Cercos;
  cercosCabeza?: Cercos;
  /**
   * Los cercos interiores: cuántas de las intermedias de cada cara b y de cada cara h sujetan, repartidas
   * por la cara. Sin escribirlo, las menos con las que ninguna barra queda a más de 150 mm de una sujeta
   * (CE A19 §9.5.3(6), `interiores.ts`). Un número escrito se comprueba.
   */
  interiores?: { caraB?: number; caraH?: number };
  /** Las rutas de lo que ha puesto el usuario (`fijas.ts`): «Proponer» lo conserva y propone lo demás con ello. */
  fijas?: string[];
}

/** Las tres secciones en que se comprueba un tramo de pilar, de abajo arriba (CO1-f). */
export const SECCIONES_PILAR = ["base", "centro", "cabeza"] as const;
export type SeccionPilar = (typeof SECCIONES_PILAR)[number];

/** Los cercos de una sección del tramo: los de su zona o, sin ellos, los del centro. */
export const cercosEnPilar = (t: Pick<ArmadoTramoPilar, "cercos" | "cercosPie" | "cercosCabeza">, s: SeccionPilar): Cercos => (s === "base" ? (t.cercosPie ?? t.cercos) : s === "cabeza" ? (t.cercosCabeza ?? t.cercos) : t.cercos);

/** Los cercos más fuertes de los dos extremos del tramo: el mayor Ø y la menor separación. */
export function cercosExtremos(t: Pick<ArmadoTramoPilar, "cercos" | "cercosPie" | "cercosCabeza">): Cercos {
  const [p, c] = [cercosEnPilar(t, "base"), cercosEnPilar(t, "cabeza")];
  return { diametro: Math.max(p.diametro, c.diametro), separacion: Math.min(p.separacion, c.separacion) };
}

/** Clases de exposición del módulo de vigas: fijan la abertura de fisura admisible (CE A19 tabla 7.1N). */
export const EXPOSICIONES = ["XC1", "XC2", "XC3", "XC4", "XS1", "XS2", "XS3", "XD1", "XD2", "XD3"] as const;
export type Exposicion = (typeof EXPOSICIONES)[number];

/** Los límites de la flecha activa del DB SE 4.3.3.1(1): L/500 (tabiques frágiles), L/400 (ordinarios) o L/300. */
export const FLECHAS_ACTIVAS = [300, 400, 500] as const;

/** Lo común a todas las piezas de hormigón de la obra (`obra.armado`). Lo que falta, `DATOS_ARMADO`. */
export interface DatosArmado {
  /** Límite elástico del acero de las armaduras, MPa. */
  fyk?: number;
  /** Recubrimiento geométrico hasta el cerco, mm. */
  recubrimiento?: number;
  /** Coeficiente de fluencia efectivo φef: el de los pilares (CE A19 5.37) y el de la flecha diferida de las vigas (§7.4.3). */
  phiEf?: number;
  /** CO2: clase de exposición, para la abertura de fisura admisible de las vigas (XC1, 0,4 mm; las demás, 0,3 mm). */
  exposicion?: Exposicion;
  /** CO2: el denominador del límite de la flecha activa de las vigas, L/… (DB SE 4.3.3.1(1)): 300, 400 o 500. */
  flechaActiva?: number;
  /** CO5: recubrimiento geométrico de las parrillas de las zapatas, mm (hasta la cara de la barra). */
  recubrimientoZapatas?: number;
  /** D3: recubrimiento geométrico de la cara de un muro contra el terreno (la que recibe un empuje), mm. Sin él, el de las demás, con un aviso. */
  recubrimientoTierras?: number;
  /**
   * CO3-k: en las losas de cimentación, la armadura mínima de tracción reducida (CE A19 §9.2.1.1(1),
   * la alternativa: 1,2 veces la necesaria en ELU), con el suelo geométrico de `CUANTIA_GEOMETRICA`.
   * Es una decisión del proyectista sobre el elemento; por defecto, no.
   */
  minimaReducidaCimentacion?: boolean;
  /**
   * Zapatas rígidas (2026-12-05): al proponer una zapata, su canto es como poco la mitad de su mayor
   * vuelo (vuelo ≤ 2h, CE A19 §9.8.2 y EHE-08 58.2.1.1: la regla con la que el módulo de zapatas elige
   * biela y tirante). Por defecto, sí; con false, el canto más pequeño que cumple, aunque sea flexible.
   * Lo que el ingeniero escribe no se toca.
   */
  zapatasRigidas?: boolean;
  /**
   * Los cantos de las zapatas aisladas y combinadas al proponerlas (`cantosZapatas.ts`): cuántos distintos
   * como mucho en la obra (de 1 a 6; 0, cada zapata el suyo) o una lista con los que se quieren, en metros.
   * Sin él, como mucho 3. El canto que el ingeniero escribe en una zapata no se toca.
   */
  cantosZapatas?: number | number[];
}

/** CO3-k: la armadura mínima reducida es este factor por la necesaria en ELU (CE A19 §9.2.1.1(1)). */
export const FACTOR_MINIMA_REDUCIDA = 1.2;
/** CO3-k: el suelo de la mínima reducida, por cara y dirección, sobre la sección bruta: 0,9 ‰ con B500 y 1,0 ‰ con menos (la mitad de la geométrica de las losas de la EHE-08, tabla 42.3.5). */
export const cuantiaGeometrica = (fyk: number): number => (fyk >= 500 ? 0.0009 : 0.001);

export const DATOS_ARMADO: Required<Omit<DatosArmado, "recubrimientoTierras" | "cantosZapatas">> = { fyk: 500, recubrimiento: 30, phiEf: 2, exposicion: "XC2", flechaActiva: 400, recubrimientoZapatas: 50, minimaReducidaCimentacion: false, zapatasRigidas: true };

/** El armado de un tramo con los datos de la obra: lo que se le da a la comprobación. */
export interface ArmadoPilar extends ArmadoTramoPilar {
  recubrimiento: number;
  fyk: number;
  /** Sin él, el 2 del módulo. */
  phiEf?: number;
}

export function armadoPilar(t: ArmadoTramoPilar, d?: DatosArmado): ArmadoPilar {
  return { ...t, recubrimiento: d?.recubrimiento ?? DATOS_ARMADO.recubrimiento, fyk: d?.fyk ?? DATOS_ARMADO.fyk, phiEf: d?.phiEf ?? DATOS_ARMADO.phiEf };
}

const area = (d: number) => (Math.PI * d * d) / 4;

/** Barras longitudinales de un tramo. */
export function barrasDe(t: ArmadoTramoPilar): number {
  return t.anillo ? t.anillo.n : 4 + 2 * (t.caraB?.n ?? 0) + 2 * (t.caraH?.n ?? 0);
}

/** Área de la armadura longitudinal, mm² (nominal: π·Ø²/4). */
export function areaDe(t: ArmadoTramoPilar): number {
  if (t.anillo) return t.anillo.n * area(t.anillo.diametro);
  return 4 * area(t.esquinas ?? 0) + 2 * (t.caraB?.n ?? 0) * area(t.caraB?.diametro ?? 0) + 2 * (t.caraH?.n ?? 0) * area(t.caraH?.diametro ?? 0);
}

const igualesCercos = (a: Cercos, b: Cercos) => a.diametro === b.diametro && a.separacion === b.separacion;

/** «cØ6/180 (pie y cabeza, /100)»: los cercos del centro y, si son otros, los de los extremos. */
export function textoCercosPilar(t: Pick<ArmadoTramoPilar, "cercos" | "cercosPie" | "cercosCabeza">): string {
  const c = t.cercos;
  const de = (x: Cercos) => (x.diametro === c.diametro ? `/${x.separacion}` : `cØ${x.diametro}/${x.separacion}`);
  const [p, k] = [cercosEnPilar(t, "base"), cercosEnPilar(t, "cabeza")];
  const centro = `cØ${c.diametro}/${c.separacion}`;
  if (igualesCercos(p, c) && igualesCercos(k, c)) return centro;
  if (igualesCercos(p, k)) return `${centro} (pie y cabeza, ${de(p)})`;
  return `${centro} (${[igualesCercos(p, c) ? "" : `pie, ${de(p)}`, igualesCercos(k, c) ? "" : `cabeza, ${de(k)}`].filter(Boolean).join("; ")})`;
}

/** «4Ø16 + 4Ø12 (caras b) · cØ6/180 (pie y cabeza, /100)», para una tabla o un texto. */
export function textoArmado(t: ArmadoTramoPilar): string {
  const partes: string[] = [];
  if (t.anillo) partes.push(`${t.anillo.n}Ø${t.anillo.diametro}`);
  else {
    partes.push(`4Ø${t.esquinas ?? 0}`);
    if (t.caraB?.n) partes.push(`${2 * t.caraB.n}Ø${t.caraB.diametro} (caras b)`);
    if (t.caraH?.n) partes.push(`${2 * t.caraH.n}Ø${t.caraH.diametro} (caras h)`);
  }
  return `${partes.join(" + ")} · ${textoCercosPilar(t)}`;
}

/**
 * «8Ø16», «4Ø20+4Ø16»: sólo las barras longitudinales, juntas por diámetro y de mayor a menor, para
 * rotular un pilar en planta (UI2-35: con el armado entero sólo cabían 7 rótulos de 23).
 */
export function textoBarrasPilar(t: ArmadoTramoPilar): string {
  const n = new Map<number, number>();
  const sumar = (d: number | undefined, k: number) => {
    if (d && k) n.set(d, (n.get(d) ?? 0) + k);
  };
  if (t.anillo) sumar(t.anillo.diametro, t.anillo.n);
  else {
    sumar(t.esquinas, 4);
    sumar(t.caraB?.diametro, 2 * (t.caraB?.n ?? 0));
    sumar(t.caraH?.diametro, 2 * (t.caraH?.n ?? 0));
  }
  return [...n].sort((a, b) => b[0] - a[0]).map(([d, k]) => `${k}Ø${d}`).join("+");
}

export const DIAMETROS = [6, 8, 10, 12, 16, 20, 25, 32];

/** Lo que no vale de un armado de tramo, en palabras; vacío si es un dato admisible. */
export function erroresArmado(t: ArmadoTramoPilar): string[] {
  const r: string[] = erroresFijas(t);
  const diam = (d: number | undefined, que: string) => {
    if (d === undefined || !DIAMETROS.includes(d)) r.push(`${que}: Ø${String(d)} no es un diámetro de barra (${DIAMETROS.join(", ")})`);
  };
  const cara = (c: BarrasCara | undefined, que: string, minimo: number) => {
    if (!c) return;
    if (!(Number.isInteger(c.n) && c.n >= minimo)) r.push(`${que}: ${String(c.n)} barras no vale (un entero ≥ ${minimo})`);
    if (c.n > 0 || minimo > 0) diam(c.diametro, que);
  };
  if (t.anillo) {
    cara(t.anillo, "el anillo", 1);
    if (t.esquinas !== undefined || t.caraB || t.caraH) r.push("un anillo (sección circular) no lleva esquinas ni caras");
  } else {
    diam(t.esquinas, "las esquinas");
    cara(t.caraB, "las caras b", 0);
    cara(t.caraH, "las caras h", 0);
  }
  if (!t.cercos) r.push("faltan los cercos");
  for (const [k, que] of [["caraB", "caras b"], ["caraH", "caras h"]] as const) {
    const n = t.interiores?.[k];
    if (n !== undefined && !(Number.isInteger(n) && n >= 0)) r.push(`las barras sujetas en las ${que}: ${String(n)} no vale (un entero ≥ 0)`);
  }
  for (const [c, que] of [[t.cercos, "los cercos"], [t.cercosPie, "los cercos del pie"], [t.cercosCabeza, "los cercos de la cabeza"]] as const) {
    if (!c) continue;
    diam(c.diametro, que);
    if (!(Number.isFinite(c.separacion) && c.separacion > 0)) r.push(`${que}: la separación ${String(c.separacion)} no vale (mm, > 0)`);
  }
  return r;
}

// ─── Vigas (CO2) ────────────────────────────────────────────────────────────────────────────────

/** Los cercos de una viga: con sus ramas verticales (por defecto, 2; 1, un gancho, sólo con una barra por cara: CO2-p). */
export interface CercosViga extends Cercos {
  ramas?: number;
}

/**
 * El armado de un vano de viga (CO2). Cada cara lleva sus barras corridas y, donde haga falta, un
 * refuerzo que se suma a ellas, con su propio diámetro (CO2-m, §8.57).
 *
 * El vano va en tres zonas: el cuarto de su luz junto a cada apoyo (`inicio` y `fin`, en el sentido
 * de la viga) y el centro. La armadura inferior y la superior son corridas en todo el vano. A la de
 * cada zona se le suma su refuerzo (`refuerzoInicio` y `refuerzoFin`, arriba; `refuerzoInferior`, abajo
 * en el centro). La superior de un apoyo se puede dar también entera (`superiorInicio`, `superiorFin`:
 * el total de esa zona, sin las corridas), pero no las dos cosas. Los cercos de los apoyos pueden ser otros.
 */
export interface ArmadoVanoViga {
  /** Cara inferior, en todo el vano. */
  inferior: BarrasCara;
  /** Cara superior, corrida: la de la zona central (el montaje). */
  superior: BarrasCara;
  /** Cara superior en el cuarto del vano junto a su apoyo de inicio; sin ella, `superior`. */
  superiorInicio?: BarrasCara;
  /** Cara superior en el cuarto junto al apoyo del fin; sin ella, `superior`. */
  superiorFin?: BarrasCara;
  /** Refuerzo de la cara superior en el cuarto junto a cada apoyo: barras que se suman a las corridas (`superior`), del diámetro que sea. */
  refuerzoInicio?: BarrasCara;
  refuerzoFin?: BarrasCara;
  /** Refuerzo de la cara inferior en la zona central: barras que se suman a las corridas (`inferior`), del diámetro que sea. */
  refuerzoInferior?: BarrasCara;
  /** Cercos de la zona central (y de todo el vano, si no se dan los de los apoyos). */
  cercos: CercosViga;
  cercosInicio?: CercosViga;
  cercosFin?: CercosViga;
  /**
   * Barras en cada cara lateral, entre la armadura superior y la inferior (n por cara). Sólo cuentan
   * para la separación de las barras de una viga con torsión de equilibrio (CE A19 §9.2.3(4)).
   */
  piel?: BarrasCara;
  /** Las rutas de lo que ha puesto el usuario (`fijas.ts`): «Proponer» lo conserva y propone lo demás con ello. */
  fijas?: string[];
}

/** El armado de un vano con los datos de la obra: lo que se le da a la comprobación. */
export interface ArmadoViga extends ArmadoVanoViga {
  recubrimiento: number;
  fyk: number;
  phiEf: number;
  exposicion: Exposicion;
  flechaActiva: number;
}

export function armadoViga(t: ArmadoVanoViga, d?: DatosArmado): ArmadoViga {
  return {
    ...t,
    recubrimiento: d?.recubrimiento ?? DATOS_ARMADO.recubrimiento,
    fyk: d?.fyk ?? DATOS_ARMADO.fyk,
    phiEf: d?.phiEf ?? DATOS_ARMADO.phiEf,
    exposicion: d?.exposicion ?? DATOS_ARMADO.exposicion,
    flechaActiva: d?.flechaActiva ?? DATOS_ARMADO.flechaActiva,
  };
}

export const ramasDe = (c: CercosViga): number => c.ramas ?? 2;

// ─── Una sola barra por cara (CO2-p, §8.69) ────────────────────────────────────────────────────────

/**
 * El ancho hasta el que una viga puede llevar una sola barra por cara, mm: una viga estrecha (una pérgola,
 * una celosía) en la que no caben dos. Criterio propio: la norma no pide un número de barras, pide una
 * dentro de cada doblez de los cercos (CE A19 §8.5(1)).
 */
export const ANCHO_UNA_BARRA = 150;

const CERCOS_VANO = ["cercos", "cercosInicio", "cercosFin"] as const;

/** ¿Lleva una sola barra corrida arriba y otra abajo? */
export const unaBarra = (a: Partial<ArmadoVanoViga> | null | undefined): boolean => a?.inferior?.n === 1 && a.superior?.n === 1;

/**
 * El armado de un vano con los cercos que pide su número de barras: con una sola por cara, ganchos de una
 * rama (si no se han escrito otras); con dos o más, nunca de una. Lo demás, tal cual.
 */
export function cercosSegunBarras<T extends Partial<ArmadoVanoViga>>(a: T): T {
  const una = unaBarra(a);
  const r = { ...a };
  let cambia = false;
  for (const k of CERCOS_VANO) {
    const c = a[k];
    if (!c || !(una ? c.ramas === undefined : c.ramas === 1)) continue;
    const { ramas: _r, ...resto } = c;
    r[k] = una ? { ...resto, ramas: 1 } : resto;
    cambia = true;
  }
  return cambia ? r : a;
}

// ─── Las barras de una cara con diámetros distintos (CO2-m, §8.57) ─────────────────────────────────

/**
 * Las barras de una cara en una zona. Con un solo diámetro, `n` y `diametro` tal cual. Con corridas y
 * refuerzo de diámetros distintos, `n` y `diametro` son los **equivalentes** (n·área(Ø) es el acero que
 * hay, y Ø/2 el canto que se pierde hasta su centro de gravedad, con todas apoyadas en el cerco), así
 * que la flexión, el cortante, la torsión y la flecha salen exactos con ellos; `grupos` lleva las de verdad,
 * para lo que va barra a barra (la separación y la fisuración).
 */
export interface BarrasSeccion extends BarrasCara {
  grupos?: readonly BarrasCara[];
}

/** Los grupos de barras de verdad de una cara. */
export const gruposDe = (b: BarrasSeccion): readonly BarrasCara[] => b.grupos ?? [b];

/** Las corridas con su refuerzo, si lo hay. Del mismo diámetro, son sólo más barras. */
export function sumarBarras(corridas: BarrasCara, refuerzo: BarrasCara | undefined): BarrasSeccion {
  if (!refuerzo) return corridas;
  if (refuerzo.diametro === corridas.diametro) return { n: corridas.n + refuerzo.n, diametro: corridas.diametro };
  const grupos = [corridas, refuerzo];
  const As = grupos.reduce((t, g) => t + g.n * getBarArea(g.diametro), 0);
  const diametro = grupos.reduce((t, g) => t + g.n * getBarArea(g.diametro) * g.diametro, 0) / As;
  return { n: As / getBarArea(diametro), diametro, grupos };
}

type ZonaVanoViga = "inicio" | "centro" | "fin";
/** La armadura superior de una zona: la corrida (o la entera del apoyo) con su refuerzo. */
export function superiorDeZona(a: Pick<ArmadoVanoViga, "superior" | "superiorInicio" | "superiorFin" | "refuerzoInicio" | "refuerzoFin">, zona: ZonaVanoViga): BarrasSeccion {
  if (zona === "centro") return a.superior;
  return zona === "inicio" ? sumarBarras(a.superiorInicio ?? a.superior, a.refuerzoInicio) : sumarBarras(a.superiorFin ?? a.superior, a.refuerzoFin);
}
/** La armadura inferior de una zona: la corrida y, en el centro, su refuerzo. */
export const inferiorDeZona = (a: Pick<ArmadoVanoViga, "inferior" | "refuerzoInferior">, zona: ZonaVanoViga): BarrasSeccion => (zona === "centro" ? sumarBarras(a.inferior, a.refuerzoInferior) : a.inferior);

/** La entera de un apoyo y su refuerzo, por el campo de la entera. */
export const REFUERZO_DE = { superiorInicio: "refuerzoInicio", superiorFin: "refuerzoFin" } as const;

/**
 * El mismo armado con la superior de cada apoyo dicha como corridas más refuerzo, que es como se
 * dibuja y se edita. Sólo si las corridas son parte de ella (del mismo diámetro y no más barras); una
 * entera de otro diámetro se queda como está. La sección y su comprobación son las mismas.
 */
export function conRefuerzos<T extends Partial<ArmadoVanoViga>>(a: T): T {
  const r = { ...a };
  let cambia = false;
  for (const campo of ["superiorInicio", "superiorFin"] as const) {
    const refuerzo = REFUERZO_DE[campo];
    const [z, c] = [a[campo], a.superior];
    if (z && (!c || a[refuerzo] || z.diametro !== c.diametro || z.n < c.n)) continue;
    if (z) {
      delete r[campo];
      if (z.n > c!.n) r[refuerzo] = { n: z.n - c!.n, diametro: z.diametro };
      cambia = true;
    }
    if (r.fijas?.includes(campo)) {
      r.fijas = [...new Set(r.fijas.map((k) => (k === campo ? refuerzo : k)))].sort();
      cambia = true;
    }
  }
  return cambia ? r : a;
}

/** «3Ø16», o «2Ø12 + 1Ø16» con diámetros distintos. */
export const textoBarras = (b: BarrasSeccion) => gruposDe(b).map((g) => `${g.n}Ø${g.diametro}`).join(" + ");
const textoCercos = (c: CercosViga) => `cØ${c.diametro}/${c.separacion}${ramasDe(c) !== 2 ? ` (${ramasDe(c)}R)` : ""}`;

/** «inf 3Ø16 · sup 2Ø12 (inicio 4Ø16, fin 3Ø16) · cØ8/200 (inicio cØ8/100)», para una tabla o un texto. */
export function textoArmadoViga(t: ArmadoVanoViga): string {
  const apoyos = (i: string | undefined, f: string | undefined) => {
    const p = [...(i ? [`inicio ${i}`] : []), ...(f ? [`fin ${f}`] : [])];
    return p.length ? ` (${p.join(", ")})` : "";
  };
  const deApoyo = (zona: "inicio" | "fin", propia: unknown) => (propia ? textoBarras(superiorDeZona(t, zona)) : undefined);
  return [
    `inf ${textoBarras(t.inferior)}${t.refuerzoInferior ? ` (centro ${textoBarras(inferiorDeZona(t, "centro"))})` : ""}`,
    `sup ${textoBarras(t.superior)}${apoyos(deApoyo("inicio", t.superiorInicio ?? t.refuerzoInicio), deApoyo("fin", t.superiorFin ?? t.refuerzoFin))}`,
    `${textoCercos(t.cercos)}${apoyos(t.cercosInicio && textoCercos(t.cercosInicio), t.cercosFin && textoCercos(t.cercosFin))}`,
    ...(t.piel?.n ? [`piel ${textoBarras(t.piel)} por cara`] : []),
  ].join(" · ");
}

/** Acero longitudinal de un vano, mm² (nominal), para ordenar: el corrido más lo que añaden los apoyos, a un cuarto de la luz cada uno. */
export function areaVano(t: ArmadoVanoViga): number {
  const A = (b: BarrasCara) => b.n * area(b.diametro);
  const R = (b: BarrasCara | undefined, parte: number) => (b ? parte * A(b) : 0);
  return A(t.inferior) + 0.5 * A(t.superior) + 0.25 * A(t.superiorInicio ?? t.superior) + 0.25 * A(t.superiorFin ?? t.superior) + (t.piel ? 2 * A(t.piel) : 0) + R(t.refuerzoInicio, 0.25) + R(t.refuerzoFin, 0.25) + R(t.refuerzoInferior, 0.5);
}

/** Lo que no vale del armado de un vano de viga, en palabras; vacío si es un dato admisible. */
export function erroresArmadoViga(t: ArmadoVanoViga): string[] {
  const r: string[] = erroresFijas(t);
  // CO2-p: una sola barra por cara, con ganchos de una rama
  const una = unaBarra(t);
  const barras = (c: BarrasCara | undefined, que: string, obligatoria: boolean, minimo = una ? 1 : 2) => {
    if (!c) {
      if (obligatoria) r.push(`falta ${que}`);
      return;
    }
    if (!(Number.isInteger(c.n) && c.n >= minimo)) r.push(c.n === 1 ? `${que}: con una sola barra, la otra cara también lleva una (y los cercos son ganchos de una rama); si no, al menos dos, una en cada esquina del cerco` : `${que}: ${String(c.n)} barras no vale (un entero ≥ ${minimo}${minimo > 1 ? ": una en cada esquina del cerco" : ""})`);
    if (!DIAMETROS.includes(c.diametro)) r.push(`${que}: Ø${String(c.diametro)} no es un diámetro de barra (${DIAMETROS.join(", ")})`);
  };
  const cercos = (c: CercosViga | undefined, que: string, obligatorios: boolean) => {
    if (!c) {
      if (obligatorios) r.push(`faltan ${que}`);
      return;
    }
    if (!DIAMETROS.includes(c.diametro)) r.push(`${que}: Ø${String(c.diametro)} no es un diámetro de barra (${DIAMETROS.join(", ")})`);
    if (!(Number.isFinite(c.separacion) && c.separacion > 0)) r.push(`${que}: la separación ${String(c.separacion)} no vale (mm, > 0)`);
    if (una) {
      if (ramasDe(c) !== 1) r.push(`${que}: con una sola barra por cara son ganchos de una rama (ramas: 1), que un cerco cerrado pide una barra en cada esquina`);
    } else if (c.ramas !== undefined && !(Number.isInteger(c.ramas) && c.ramas >= 2)) r.push(`${que}: ${String(c.ramas)} ramas no vale (un entero ≥ 2${c.ramas === 1 ? "; una, sólo con una sola barra por cara" : ""})`);
  };
  if (una)
    for (const [b, que] of [[t.superiorInicio, "la superior del inicio"], [t.superiorFin, "la superior del fin"], [t.refuerzoInicio, "el refuerzo superior del inicio"], [t.refuerzoFin, "el refuerzo superior del fin"], [t.refuerzoInferior, "el refuerzo inferior"]] as const)
      if (b && (b.n > 1 || que.startsWith("el refuerzo"))) r.push(`${que}: con una sola barra por cara no caben más; suba su diámetro o ponga dos corridas`);
  barras(t.inferior, "la armadura inferior", true);
  barras(t.superior, "la armadura superior", true);
  barras(t.superiorInicio, "la armadura superior del inicio", false);
  barras(t.superiorFin, "la armadura superior del fin", false);
  barras(t.refuerzoInicio, "el refuerzo superior del inicio", false, 1);
  barras(t.refuerzoFin, "el refuerzo superior del fin", false, 1);
  barras(t.refuerzoInferior, "el refuerzo inferior", false, 1);
  for (const [campo, zona] of [["superiorInicio", "inicio"], ["superiorFin", "fin"]] as const)
    if (t[campo] && t[REFUERZO_DE[campo]]) r.push(`la superior del ${zona} va entera (${campo}) o como refuerzo de las corridas (${REFUERZO_DE[campo]}), no de las dos maneras`);
  cercos(t.cercos, "los cercos", true);
  cercos(t.cercosInicio, "los cercos del inicio", false);
  cercos(t.cercosFin, "los cercos del fin", false);
  if (t.piel) {
    if (!(Number.isInteger(t.piel.n) && t.piel.n >= 0)) r.push(`las barras de piel: ${String(t.piel.n)} por cara no vale (un entero ≥ 0)`);
    if (t.piel.n > 0 && !DIAMETROS.includes(t.piel.diametro)) r.push(`las barras de piel: Ø${String(t.piel.diametro)} no es un diámetro de barra (${DIAMETROS.join(", ")})`);
  }
  return r;
}

// ─── Viguetas de hormigón (UN2) ─────────────────────────────────────────────────────────────────

/**
 * UN2: el armado de las viguetas de hormigón de un forjado unidireccional, el mismo en todas y en todos sus
 * vanos. Barras por vigueta (por nervio).
 */
export interface ArmadoViguetas {
  /** Inferior, de apoyo a apoyo: la de la vigueta, si es prefabricada. */
  inferior: BarrasCara;
  /** Los negativos: superior sobre cada apoyo, en el cuarto de la luz de cada vano (y en todo un voladizo). */
  negativos?: BarrasCara;
  /** Superior de montaje, corrida: se suma a los negativos. Sólo hace falta si el centro de un vano tracciona por arriba. */
  montaje?: BarrasCara;
  /** Cercos de dos ramas (o la celosía de la vigueta), en toda su longitud; sin ellos, el nervio resiste el cortante solo. */
  cercos?: Cercos;
  /** Lo que ha puesto el usuario («inferior», «negativos», «montaje», «cercos»): «Proponer» lo conserva. */
  fijas?: string[];
}

/** «2Ø12 · negativos 1Ø16 · cØ6/150». */
export function textoArmadoViguetas(a: ArmadoViguetas): string {
  return [`${a.inferior.n}Ø${a.inferior.diametro}`, a.negativos ? `negativos ${a.negativos.n}Ø${a.negativos.diametro}` : null, a.montaje ? `montaje ${a.montaje.n}Ø${a.montaje.diametro}` : null, a.cercos ? `cØ${a.cercos.diametro}/${a.cercos.separacion}` : null].filter(Boolean).join(" · ");
}

/** Lo que no vale del armado de unas viguetas, en palabras; vacío si es un dato admisible. */
export function erroresArmadoViguetas(a: ArmadoViguetas): string[] {
  if (!a || typeof a !== "object") return ["tiene que ser { inferior, negativos?, montaje?, cercos? }"];
  const r: string[] = erroresFijas(a);
  if (!a.inferior) r.push("falta la armadura inferior");
  for (const [b, que] of [[a.inferior, "la armadura inferior"], [a.negativos, "los negativos"], [a.montaje, "el montaje"]] as const) {
    if (!b) continue;
    if (!(Number.isInteger(b.n) && b.n >= 1)) r.push(`${que}: ${String(b.n)} barras no vale (un entero ≥ 1)`);
    if (!DIAMETROS.includes(b.diametro)) r.push(`${que}: Ø${String(b.diametro)} no es un diámetro de barra (${DIAMETROS.join(", ")})`);
  }
  if (a.cercos) {
    if (!DIAMETROS.includes(a.cercos.diametro)) r.push(`los cercos: Ø${String(a.cercos.diametro)} no es un diámetro de barra (${DIAMETROS.join(", ")})`);
    if (!(Number.isFinite(a.cercos.separacion) && a.cercos.separacion > 0)) r.push(`los cercos: la separación ${String(a.cercos.separacion)} no vale (mm, > 0)`);
  }
  return r;
}

// ─── Chapa colaborante (UN4) ────────────────────────────────────────────────────────────────────

/** Una parrilla o unas barras sueltas: Ø y separación, mm. */
export interface BarrasCada {
  diametro: number;
  separacion: number;
}

/**
 * UN4: lo que se decide de un forjado de chapa colaborante además de la chapa (que está en el modelo, con su
 * espesor y su canto): los puntales del hormigonado y las armaduras de arriba, las mismas en todo el forjado.
 */
export interface ArmadoChapa {
  /** Filas de puntales por vano mientras fragua el hormigón: 0, 1 (a media luz) o 2 (a los tercios). */
  puntales: number;
  /** La malla de arriba, en las dos direcciones y en todo el forjado. */
  malla: BarrasCada;
  /** Barras de arriba sobre cada apoyo, a lo largo de los nervios, en 0,3 veces la luz a cada lado (y en todo un voladizo): se suman a la malla. */
  negativos?: BarrasCada;
  /** Lo que ha puesto el usuario («puntales», «malla», «negativos»): «Proponer» lo conserva. */
  fijas?: string[];
}

/** «1 puntal por vano · malla Ø6/200 · negativos Ø10/200». */
export function textoArmadoChapa(a: ArmadoChapa): string {
  return [a.puntales ? `${a.puntales} ${a.puntales === 1 ? "puntal" : "puntales"} por vano` : "sin puntales", `malla Ø${a.malla.diametro}/${a.malla.separacion}`, a.negativos ? `negativos Ø${a.negativos.diametro}/${a.negativos.separacion}` : null].filter(Boolean).join(" · ");
}

/** Los diámetros de una malla electrosoldada, mm: también los de 4 y 5, que no son de barra suelta. */
export const DIAMETROS_MALLA = [4, 5, ...DIAMETROS];

/** Lo que no vale del armado de una chapa colaborante, en palabras; vacío si es un dato admisible. */
export function erroresArmadoChapa(a: ArmadoChapa): string[] {
  if (!a || typeof a !== "object") return ["tiene que ser { puntales, malla, negativos? }"];
  const r: string[] = erroresFijas(a);
  if (!(Number.isInteger(a.puntales) && a.puntales >= 0 && a.puntales <= 4)) r.push(`los puntales por vano: ${String(a.puntales)} no vale (un entero de 0 a 4)`);
  if (!a.malla) r.push("falta la malla");
  for (const [b, que, vale] of [[a.malla, "la malla", DIAMETROS_MALLA], [a.negativos, "los negativos", DIAMETROS]] as const) {
    if (!b) continue;
    if (!vale.includes(b.diametro)) r.push(`${que}: Ø${String(b.diametro)} no es un diámetro (${vale.join(", ")})`);
    if (!(Number.isFinite(b.separacion) && b.separacion > 0)) r.push(`${que}: la separación ${String(b.separacion)} no vale (mm, > 0)`);
  }
  return r;
}

// ─── Escaleras (ES2) ────────────────────────────────────────────────────────────────────────────

/** ES2: el armado de una escalera, el mismo en todas sus plantas y tramos. */
export interface ArmadoEscalera {
  /** Las barras de abajo, a lo largo de los tramos. */
  inferior: BarrasCada;
  /** Las de arriba, a lo largo de los tramos: corridas. */
  superior: BarrasCada;
  /** El reparto, a través, por dentro de las otras y en las dos caras. */
  reparto: BarrasCada;
  /** Las de abajo del rellano a través, si apoya en sus lados; sin ellas, el reparto. */
  rellano?: BarrasCada;
  /** La viga del rellano entre dos pilares. */
  viga?: ArmadoVanoViga;
  /** Lo que ha puesto el usuario («inferior», «superior», «reparto», «rellano»): «Proponer» lo conserva. */
  fijas?: string[];
}

export const BARRAS_ESCALERA = ["inferior", "superior", "reparto", "rellano"] as const;

/** «Ø12/150 abajo · Ø10/200 arriba · reparto Ø8/200». */
export function textoArmadoEscalera(a: ArmadoEscalera): string {
  const b = (x: BarrasCada) => `Ø${x.diametro}/${x.separacion}`;
  return [`${b(a.inferior)} abajo`, `${b(a.superior)} arriba`, `reparto ${b(a.reparto)}`, a.rellano ? `rellano a través ${b(a.rellano)}` : null].filter(Boolean).join(" · ");
}

/** Lo que no vale del armado de una escalera, en palabras; vacío si es un dato admisible. */
export function erroresArmadoEscalera(a: ArmadoEscalera): string[] {
  if (!a || typeof a !== "object") return ["tiene que ser { inferior, superior, reparto, rellano?, viga? }"];
  const r: string[] = erroresFijas(a);
  for (const k of BARRAS_ESCALERA) {
    const b = a[k];
    if (b === undefined) {
      if (k !== "rellano") r.push(`falta la armadura «${k}»`);
      continue;
    }
    if (!DIAMETROS.includes(b?.diametro)) r.push(`${k}: Ø${String(b?.diametro)} no es un diámetro (${DIAMETROS.join(", ")})`);
    if (!(Number.isFinite(b?.separacion) && b.separacion > 0)) r.push(`${k}: la separación ${String(b?.separacion)} no vale (mm, > 0)`);
  }
  if (a.viga !== undefined) for (const e of erroresArmadoViga(a.viga)) r.push(`la viga del rellano: ${e}`);
  return r;
}

// ─── Forjados (CO3) ─────────────────────────────────────────────────────────────────────────────

/** Las cuatro armaduras de una losa: X (su dirección 1) o Y (la 2), inferior o superior (las de `agente/armaduraBase.ts`). */
export type ArmaduraForjado = "x-inf" | "x-sup" | "y-inf" | "y-sup";
export const ARMADURAS_FORJADO: readonly ArmaduraForjado[] = ["x-inf", "x-sup", "y-inf", "y-sup"];

/**
 * Barras de una armadura de un forjado: en una losa maciza y en los ábacos de un reticular, un
 * diámetro a una separación (mm); en los nervios de un reticular, `n` barras por nervio.
 */
export interface BarrasForjado {
  /** Ø, mm. */
  diametro: number;
  /** Separación entre barras, mm (maciza y ábacos). */
  separacion?: number;
  /** Barras por nervio (reticular). */
  n?: number;
}

/**
 * Un refuerzo: barras que se suman a la base en un rectángulo de la losa, en los ejes de su armadura
 * (s a lo largo de las barras y t en transversal: s = p·d y t = p·n, con d según el eje 1 de la losa
 * en las armaduras X y según el 2 en las Y; m). Cubre las estaciones de las franjas de esa dirección
 * con s en [s0, s1] y el centro de la franja en [t0, t1].
 */
export interface RefuerzoForjado {
  armadura: ArmaduraForjado;
  s: [number, number];
  t: [number, number];
  barras: BarrasForjado;
  /** En un reticular (obligatorio): el refuerzo es de los ábacos (Ø y separación) o de los nervios (n por nervio). */
  en?: "abacos" | "nervios";
  /** Lo ha puesto o cambiado el usuario: «Proponer» lo conserva y cuenta con él. */
  fijo?: boolean;
}

/**
 * Cercos en un rectángulo de la losa, en los ejes de su dirección (como un refuerzo: s a lo largo de
 * las franjas X o Y, t en transversal; m). Fuera de ellos, la losa va sin armadura transversal.
 *
 * - **De los nervios de un reticular** (sin `en`): cercos de cada nervio, de `ramas` ramas (2 por
 *   defecto).
 * - **De los ábacos de un reticular** (`en: "abacos"`) **o de una losa maciza** (CO3-l): cercos
 *   repartidos por la losa, con `ramas` ramas **por metro** de ancho (obligatorio), cada `separacion`
 *   a lo largo de la dirección.
 */
export interface CercosForjado {
  direccion: "x" | "y";
  s: [number, number];
  t: [number, number];
  cercos: CercosViga;
  /** En un reticular: los cercos son de los ábacos (ramas por metro). Sin él, de los nervios. */
  en?: "abacos";
  /** Los ha puesto o cambiado el usuario: «Proponer» los conserva y cuenta con ellos. */
  fijo?: boolean;
}

/** CO3-l: ¿van los cercos repartidos por metro de losa (ábacos o maciza) y no por nervio? */
export const cercosPorMetro = (c: Pick<CercosForjado, "en">, reticular: boolean): boolean => !reticular || c.en === "abacos";

/** El armado de una losa maciza o reticular (CO3). */
export interface ArmadoForjado {
  /** La armadura base de cada cara y dirección, en toda la losa: la parrilla de una maciza (Ø y separación) o el montaje de los nervios de un reticular (n por nervio). */
  base: Record<ArmaduraForjado, BarrasForjado>;
  /** En un reticular: la parrilla de los ábacos (Ø y separación). En ellos no se cuentan las barras de los nervios. */
  abacos?: Record<ArmaduraForjado, BarrasForjado>;
  refuerzos?: RefuerzoForjado[];
  /** Los cercos, por zonas: de los nervios o de los ábacos de un reticular, o de una losa maciza (CO3-l). */
  cercos?: CercosForjado[];
  /**
   * La base (y la parrilla de los ábacos) es del usuario, escrita en Propiedades del forjado
   * (2026-12-05): «Proponer» la conserva y sólo propone los refuerzos y los cercos.
   */
  baseFija?: boolean;
  /** Las rutas de lo que ha puesto el usuario (`fijas.ts`): «Proponer» lo conserva y propone lo demás con ello. */
  fijas?: string[];
}

export const areaBarra = area;

/** mm² por metro (con separación) o por nervio (con n). */
export function areaBarrasForjado(b: BarrasForjado): number {
  return b.n !== undefined ? b.n * area(b.diametro) : (area(b.diametro) * 1000) / (b.separacion ?? Infinity);
}

/** «Ø12/200» o «2Ø12». */
export const textoBarrasForjado = (b: BarrasForjado): string => (b.n !== undefined ? `${b.n}Ø${b.diametro}` : `Ø${b.diametro}/${b.separacion}`);

/** «x-inf Ø10/200 · x-sup Ø10/200 · … · 6 refuerzos», para una tabla o un texto. */
export function textoArmadoForjado(a: ArmadoForjado): string {
  const cuatro = (r: Record<ArmaduraForjado, BarrasForjado>) => ARMADURAS_FORJADO.map((k) => `${k} ${r[k] ? textoBarrasForjado(r[k]) : "—"}`).join(" · ");
  const n = a.refuerzos?.length ?? 0;
  const c = a.cercos?.length ?? 0;
  return [cuatro(a.base), ...(a.baseFija ? ["base fija"] : []), ...(a.abacos ? [`ábacos: ${cuatro(a.abacos)}`] : []), ...(n ? [`${n} refuerzo${n > 1 ? "s" : ""}`] : []), ...(c ? [`${c} zona${c > 1 ? "s" : ""} de cercos`] : [])].join(" · ");
}

/** Lo que no vale del armado de una losa, en palabras; vacío si es un dato admisible. */
export function erroresArmadoForjado(a: ArmadoForjado, reticular: boolean): string[] {
  const r: string[] = erroresFijas(a);
  const barras = (b: BarrasForjado | undefined, que: string, porNervio: boolean) => {
    if (!b || typeof b !== "object") return void r.push(`falta ${que}`);
    if (!DIAMETROS.includes(b.diametro)) r.push(`${que}: Ø${String(b.diametro)} no es un diámetro de barra (${DIAMETROS.join(", ")})`);
    if (porNervio) {
      if (!(Number.isInteger(b.n) && b.n! >= 1)) r.push(`${que}: ${String(b.n)} barras por nervio no vale (un entero ≥ 1)`);
      if (b.separacion !== undefined) r.push(`${que}: en los nervios van n barras por nervio, no una separación`);
    } else {
      if (!(Number.isFinite(b.separacion) && b.separacion! > 0)) r.push(`${que}: la separación ${String(b.separacion)} no vale (mm, > 0)`);
      if (b.n !== undefined) r.push(`${que}: lleva una separación, no n barras por nervio`);
    }
  };
  if (a.baseFija !== undefined && typeof a.baseFija !== "boolean") r.push("baseFija es sí o no (true o false)");
  if (!a.base || typeof a.base !== "object") r.push("falta la armadura base");
  else for (const k of ARMADURAS_FORJADO) barras(a.base[k], `la base ${k}`, reticular);
  if (a.abacos !== undefined) {
    if (!reticular) r.push("la parrilla de los ábacos es de un reticular");
    else for (const k of ARMADURAS_FORJADO) barras(a.abacos[k], `la parrilla ${k} de los ábacos`, false);
  }
  (a.refuerzos ?? []).forEach((x, i) => {
    const que = `el refuerzo ${i + 1}`;
    if (!ARMADURAS_FORJADO.includes(x.armadura)) return void r.push(`${que}: «${String(x.armadura)}» no es una armadura (${ARMADURAS_FORJADO.join(", ")})`);
    for (const [k, v] of [["s", x.s], ["t", x.t]] as const) if (!(Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) && v[1] > v[0])) r.push(`${que}: ${k} tiene que ser [desde, hasta] en m, con hasta > desde`);
    if (reticular && x.en !== "abacos" && x.en !== "nervios") r.push(`${que}: en un reticular hay que decir si es de los ábacos o de los nervios (en)`);
    if (!reticular && x.en !== undefined) r.push(`${que}: «en» es de los reticulares`);
    barras(x.barras, `${que} (${x.armadura})`, reticular && x.en === "nervios");
  });
  (a.cercos ?? []).forEach((x, i) => {
    const que = `los cercos ${i + 1}`;
    if (x.direccion !== "x" && x.direccion !== "y") r.push(`${que}: la dirección tiene que ser x o y`);
    if (reticular && x.en !== undefined && x.en !== "abacos") r.push(`${que}: «en» es «abacos» o nada (los nervios)`);
    if (!reticular && x.en !== undefined) r.push(`${que}: «en» es de los reticulares`);
    for (const [k, v] of [["s", x.s], ["t", x.t]] as const) if (!(Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) && v[1] > v[0])) r.push(`${que}: ${k} tiene que ser [desde, hasta] en m, con hasta > desde`);
    const c = x.cercos;
    if (!c || typeof c !== "object") return void r.push(`${que}: faltan el diámetro y la separación`);
    if (!DIAMETROS.includes(c.diametro)) r.push(`${que}: Ø${String(c.diametro)} no es un diámetro de barra (${DIAMETROS.join(", ")})`);
    if (!(Number.isFinite(c.separacion) && c.separacion > 0)) r.push(`${que}: la separación ${String(c.separacion)} no vale (mm, > 0)`);
    if (cercosPorMetro(x, reticular)) {
      if (!(Number.isInteger(c.ramas) && c.ramas! >= 1)) r.push(`${que}: en ${reticular ? "los ábacos" : "una losa maciza"} hay que dar las ramas por metro de ancho (ramas, un entero ≥ 1)`);
    } else if (c.ramas !== undefined && !(Number.isInteger(c.ramas) && c.ramas >= 2)) r.push(`${que}: ${String(c.ramas)} ramas no vale (un entero ≥ 2)`);
  });
  return r;
}

// ─── Punzonamiento (CO4) ────────────────────────────────────────────────────────────────────────

/**
 * La armadura de punzonamiento de una losa junto a un pilar (CO4): cercos verticales en perímetros
 * alrededor del pilar, como los toma el módulo de punzonamiento (tipo viga, α = 90°). En cada
 * perímetro, `ramas` ramas por cada cara del pilar que tiene losa delante (4 en un pilar interior, 3
 * en uno de borde y 2 en uno de esquina); los perímetros, cada `separacion` (sr), el primero a no más
 * de medio canto útil de la cara y hasta donde ya no hacen falta.
 */
export interface ArmaduraPunzonamiento {
  /** Ø de las ramas, mm. */
  diametro: number;
  /** Ramas por cara del pilar con losa, en cada perímetro. */
  ramas: number;
  /** Separación radial entre perímetros, mm. */
  separacion: number;
  /** Las rutas de lo que ha puesto el usuario (`fijas.ts`): «Proponer» lo conserva y propone lo demás con ello. */
  fijas?: string[];
}

/**
 * «Ø8 4R/150 radial», para una tabla o un texto. «radial» porque la comprobación reparte las ramas a lo
 * largo de cada perímetro (CE fig. A19.6.22 A): montadas en cruz, en una banda delante de cada cara
 * (fig. A19.6.22 B), el perímetro exterior eficaz es mucho menor y con bandas del ancho de la cara no
 * llega nunca (Guía de aplicación del CE a edificación, §6.3.8). El texto lo dice para que en obra no
 * se monten en cruz.
 */
export const textoPunzonamiento = (a: ArmaduraPunzonamiento): string => `Ø${a.diametro} ${a.ramas}R/${a.separacion} radial`;

/** Lo que no vale de una armadura de punzonamiento, en palabras; vacío si es un dato admisible. */
export function erroresPunzonamiento(a: ArmaduraPunzonamiento): string[] {
  const r: string[] = erroresFijas(a);
  if (!a || typeof a !== "object") return ["faltan el diámetro, las ramas y la separación"];
  if (!DIAMETROS.includes(a.diametro)) r.push(`Ø${String(a.diametro)} no es un diámetro de barra (${DIAMETROS.join(", ")})`);
  if (!(Number.isInteger(a.ramas) && a.ramas >= 1)) r.push(`${String(a.ramas)} ramas por cara no vale (un entero ≥ 1)`);
  if (!(Number.isFinite(a.separacion) && a.separacion > 0)) r.push(`la separación ${String(a.separacion)} no vale (mm, > 0)`);
  return r;
}

/**
 * La placa de acero entre una losa y un pilar de acero (fase PA): la que recibe la losa que cuelga de él,
 * o la de la base del que carga sobre ella. Es el área cargada del punzonamiento. Centrada en el perfil,
 * del acero del pilar; junto a un borde de la losa, se corta en él.
 */
export interface PlacaPunzonamiento {
  /** Lado según el canto h del perfil, mm. */
  a: number;
  /** Lado según el ancho b del perfil, mm. */
  b: number;
  /** Espesor, mm. */
  t: number;
  /**
   * Una cruceta de perfiles UPN soldada a la placa, por su tamaño (160: UPN 160). No se cuenta con ella:
   * si la placa sola no basta, la unión queda pendiente de que el ingeniero compruebe su reparto.
   */
  cruceta?: number;
}

/** «placa 400×400×25» (con «+ cruceta UPN 160» si la lleva). */
export const textoPlaca = (p: PlacaPunzonamiento): string => `placa ${p.a}×${p.b}×${p.t}${p.cruceta !== undefined ? ` + cruceta UPN ${p.cruceta}` : ""}`;

/** Lo que no vale de una placa, en palabras; vacío si es un dato admisible. */
export function erroresPlaca(p: PlacaPunzonamiento): string[] {
  if (!p || typeof p !== "object") return ["faltan sus lados y su espesor"];
  const r: string[] = [];
  for (const [k, que, max] of [["a", "el lado a", 3000], ["b", "el lado b", 3000], ["t", "el espesor", 100]] as const)
    if (!(Number.isFinite(p[k]) && p[k] > 0 && p[k] <= max)) r.push(`${que} (${String(p[k])}) no vale (mm, mayor que 0 y hasta ${max})`);
  if (p.cruceta !== undefined && !getSizesUPN().includes(p.cruceta)) r.push(`UPN ${String(p.cruceta)} no es un perfil del catálogo (${getSizesUPN().join(", ")})`);
  return r;
}

// ─── Zapatas (CO5) ──────────────────────────────────────────────────────────────────────────────

/** Una cara del pilar enrasada con el borde de su zapata (el lindero), en los ejes de la zapata. */
export const LINDEROS = ["+x", "-x", "+y", "-y"] as const;
export type Lindero = (typeof LINDEROS)[number];

/** Las barras de una dirección de la parrilla de una zapata. */
export interface BarrasZapata {
  /** Ø, mm. */
  diametro: number;
  /** Separación, mm. */
  separacion: number;
}

/** Una parrilla: las barras según x (paralelas a B) y según y (paralelas a L). */
export interface ParrillaZapata {
  x: BarrasZapata;
  y: BarrasZapata;
}

/**
 * La zapata aislada de un pilar (CO5), fuera del modelo: el cálculo sigue con la base del pilar
 * empotrada (CO-j). Sus ejes son los del tramo más bajo del pilar: x según su canto h (con giro 0, +X)
 * e y a 90°. B es el lado según x y L según y, en m; h, el canto.
 *
 * Lo de la posición (`linderos`, `centradoras`) es del ingeniero y `fem armar` lo respeta; las
 * dimensiones y las parrillas, las propone. Sin dimensiones o sin parrilla inferior, la zapata no se da
 * por comprobada.
 */
export interface Zapata {
  B?: number;
  L?: number;
  h?: number;
  /**
   * Las caras del pilar enrasadas con el borde de la zapata: ninguna, centrada; una, de medianera; dos
   * contiguas («-x» y «-y»…), de esquina.
   */
  linderos?: Lindero[];
  /**
   * Vigas centradoras: el pilar interior al que va cada una, en la dirección perpendicular a un
   * lindero (la viga se lleva la excentricidad en esa dirección; el módulo la resuelve analíticamente).
   */
  centradoras?: string[];
  /** El hormigón de la zapata (un material del modelo); sin él, el de `obra.materiales.zapatas` o HA-25. */
  material?: string;
  /** Tierras sobre la cara superior de la zapata, m; sin él, las de la obra (`obra.terreno.tierras`). */
  tierras?: number;
  /** La parrilla inferior. */
  inferior?: ParrillaZapata;
  /** La parrilla superior, si la lleva (la pide el despegue). */
  superior?: ParrillaZapata;
  /** Las rutas de lo que ha puesto el usuario (`fijas.ts`): «Proponer» lo conserva y propone lo demás con ello. */
  fijas?: string[];
}

/** «Ø12/200» de unas barras de zapata. */
export const textoBarrasZapata = (b: BarrasZapata): string => `Ø${b.diametro}/${b.separacion}`;

const metros = (x: number) => x.toFixed(2).replace(".", ",");

/** «2,00 × 2,00 × 0,60 · inf. x Ø12/200, y Ø12/200 · sup. …», para una tabla o un texto. */
export function textoZapata(z: Zapata): string {
  const partes: string[] = [];
  if (z.B !== undefined && z.L !== undefined && z.h !== undefined) partes.push(`${metros(z.B)} × ${metros(z.L)} × ${metros(z.h)}`);
  if (z.inferior) partes.push(`inf. x ${textoBarrasZapata(z.inferior.x)}, y ${textoBarrasZapata(z.inferior.y)}`);
  if (z.superior) partes.push(`sup. x ${textoBarrasZapata(z.superior.x)}, y ${textoBarrasZapata(z.superior.y)}`);
  return partes.join(" · ");
}

/** La planta de la zapata, en planta: su rectángulo con sus linderos, girado con el pilar. */
export function contornoZapata(D: { punto: readonly number[]; giro: number; cx: number; cy: number; circular: boolean }, z: Zapata & { B: number; L: number }): [number, number][] {
  const [cx, cy] = D.circular ? [D.cx, D.cx] : [D.cx, D.cy];
  let [ox, oy] = [0, 0];
  for (const l of z.linderos ?? []) {
    const s = l[0] === "+" ? 1 : -1;
    // La cara «+x» del pilar, en el borde +B/2: el centro de la zapata, hacia −x
    if (l[1] === "x") ox = s * (cx / 2 - z.B / 2);
    else oy = s * (cy / 2 - z.L / 2);
  }
  const t = (D.giro * Math.PI) / 180;
  const [c, s] = [Math.cos(t), Math.sin(t)];
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
    const x = ox + (a! * z.B) / 2;
    const y = oy + (b! * z.L) / 2;
    return [D.punto[0] + c * x - s * y, D.punto[1] + s * x + c * y] as [number, number];
  });
}

/** El tipo de una zapata por sus linderos. */
export function tipoZapata(z: Zapata): "centrada" | "medianera" | "esquina" {
  const n = z.linderos?.length ?? 0;
  return n === 0 ? "centrada" : n === 1 ? "medianera" : "esquina";
}

/** Lo que no vale de una zapata, en palabras (sin mirar el modelo); vacío si es un dato admisible. */
export function erroresZapata(z: Zapata): string[] {
  if (!z || typeof z !== "object") return ["no es una zapata"];
  const r: string[] = erroresFijas(z);
  const dims = [z.B, z.L, z.h];
  if (dims.some((v) => v !== undefined) && dims.some((v) => v === undefined)) r.push("las dimensiones van juntas: B, L y h");
  for (const [k, v, max] of [["B", z.B, 20], ["L", z.L, 20], ["h", z.h, 4]] as const)
    if (v !== undefined && !(Number.isFinite(v) && v > 0 && v <= max)) r.push(`${k} = ${String(v)} no vale (m, entre 0 y ${max})`);
  const ls = z.linderos ?? [];
  if (!Array.isArray(ls)) r.push("los linderos van en una lista («-x», «+y»…)");
  else {
    for (const l of ls) if (!LINDEROS.includes(l)) r.push(`«${String(l)}» no es un lindero (${LINDEROS.join(", ")})`);
    if (new Set(ls).size !== ls.length) r.push("hay un lindero repetido");
    if (ls.length > 2) r.push("una zapata aislada tiene como mucho dos linderos (la de esquina)");
    if (ls.length === 2 && ls[0]![1] === ls[1]![1]) r.push("los dos linderos de una zapata de esquina son contiguos: uno según x y otro según y");
  }
  if (z.centradoras !== undefined) {
    if (!Array.isArray(z.centradoras) || z.centradoras.some((c) => typeof c !== "string" || !c)) r.push("las vigas centradoras van en una lista con el id del pilar al que va cada una");
    else {
      if (new Set(z.centradoras).size !== z.centradoras.length) r.push("hay una viga centradora repetida");
      if (z.centradoras.length > ls.length) r.push(`una zapata ${tipoZapata(z) === "centrada" ? "centrada no lleva vigas centradoras" : `con ${ls.length} lindero${ls.length > 1 ? "s" : ""} lleva como mucho ${ls.length} viga${ls.length > 1 ? "s" : ""} centradora${ls.length > 1 ? "s" : ""}`}`);
    }
  }
  if (z.tierras !== undefined && !(Number.isFinite(z.tierras) && z.tierras >= 0 && z.tierras <= 10)) r.push(`las tierras sobre la zapata, ${String(z.tierras)}, no valen (m, entre 0 y 10)`);
  const parrilla = (p: ParrillaZapata | undefined, que: string) => {
    if (p === undefined) return;
    if (!p || typeof p !== "object") return void r.push(`la parrilla ${que} no vale`);
    for (const k of ["x", "y"] as const) {
      const b = p[k];
      if (!b || typeof b !== "object") {
        r.push(`falta la parrilla ${que} según ${k}`);
        continue;
      }
      if (!DIAMETROS.includes(b.diametro)) r.push(`la parrilla ${que} según ${k}: Ø${String(b.diametro)} no es un diámetro de barra (${DIAMETROS.join(", ")})`);
      if (!(Number.isFinite(b.separacion) && b.separacion > 0)) r.push(`la parrilla ${que} según ${k}: la separación ${String(b.separacion)} no vale (mm, > 0)`);
    }
  };
  parrilla(z.inferior, "inferior");
  parrilla(z.superior, "superior");
  return r;
}

// ─── Zapatas combinadas (ZC, 2026-12-05) ──────────────────────────────────────────────────────────

/** El lado de una zapata combinada enrasado con la cara de fuera de su primer o de su último pilar. */
export type LinderoCombinada = "inicio" | "fin";

/** La parrilla de una zapata combinada: x a lo largo de los pilares, y a lo ancho. */
export interface ParrillaCombinada {
  x: BarrasZapata;
  y: BarrasZapata;
}

/**
 * La zapata combinada de dos o más pilares alineados (ZC, `docs/fem3d/comprobaciones.md` §8.38), fuera
 * del modelo como las aisladas: el cálculo sigue con las bases empotradas. Sus ejes: x a lo largo, del
 * primer pilar de `pilares` al último; y a 90°. L es el largo (según x), B el ancho, h el canto, m.
 *
 * `centro`, la posición de su centro a lo largo del eje, en m desde el primer pilar; sin él, al
 * proponerla, en la resultante de las cargas características permanentes y variables (sin propuesta,
 * a mitad de las caras de fuera de los pilares extremos). Con un `lindero`, el borde de ese lado va
 * en la cara de fuera de su pilar extremo y no lleva `centro`. Un pilar con combinada no lleva aislada.
 */
export interface ZapataCombinada {
  pilares: string[];
  L?: number;
  B?: number;
  h?: number;
  centro?: number;
  lindero?: LinderoCombinada;
  material?: string;
  tierras?: number;
  /** Inferior: x, la longitudinal (la capa de abajo); y, la transversal. */
  inferior?: ParrillaCombinada;
  /** La longitudinal superior, si la lleva (la piden los momentos entre pilares). */
  superior?: BarrasZapata;
  /** Las rutas de lo que ha puesto el usuario (`fijas.ts`): «Proponer» lo conserva y propone lo demás con ello. */
  fijas?: string[];
}

/** «4,20 × 1,80 × 0,60 · inf. x Ø16/200, y Ø12/200 · sup. Ø12/200». */
export function textoZapataCombinada(z: ZapataCombinada): string {
  const partes: string[] = [];
  if (z.L !== undefined && z.B !== undefined && z.h !== undefined) partes.push(`${metros(z.L)} × ${metros(z.B)} × ${metros(z.h)}`);
  if (z.inferior) partes.push(`inf. x ${textoBarrasZapata(z.inferior.x)}, y ${textoBarrasZapata(z.inferior.y)}`);
  if (z.superior) partes.push(`sup. ${textoBarrasZapata(z.superior)}`);
  return partes.join(" · ");
}

/** Lo que no vale de una zapata combinada, en palabras (sin mirar el modelo); vacío si es un dato admisible. */
export function erroresZapataCombinada(z: ZapataCombinada): string[] {
  if (!z || typeof z !== "object") return ["no es una zapata combinada"];
  const r: string[] = erroresFijas(z);
  if (!Array.isArray(z.pilares) || z.pilares.some((p) => typeof p !== "string" || !p)) r.push("los pilares van en una lista con su id");
  else {
    if (z.pilares.length < 2) r.push("una zapata combinada lleva al menos dos pilares");
    if (new Set(z.pilares).size !== z.pilares.length) r.push("hay un pilar repetido");
  }
  const dims = [z.L, z.B, z.h];
  if (dims.some((v) => v !== undefined) && dims.some((v) => v === undefined)) r.push("las dimensiones van juntas: L, B y h");
  for (const [k, v, max] of [["L", z.L, 40], ["B", z.B, 20], ["h", z.h, 4]] as const)
    if (v !== undefined && !(Number.isFinite(v) && v > 0 && v <= max)) r.push(`${k} = ${String(v)} no vale (m, entre 0 y ${max})`);
  if (z.centro !== undefined && !Number.isFinite(z.centro)) r.push(`el centro ${String(z.centro)} no vale (m desde el primer pilar)`);
  if (z.lindero !== undefined && z.lindero !== "inicio" && z.lindero !== "fin") r.push(`«${String(z.lindero)}» no es un lindero de una combinada (inicio o fin)`);
  if (z.lindero !== undefined && z.centro !== undefined) r.push("con un lindero, el centro sale del largo: no se da");
  if (z.tierras !== undefined && !(Number.isFinite(z.tierras) && z.tierras >= 0 && z.tierras <= 10)) r.push(`las tierras sobre la zapata, ${String(z.tierras)}, no valen (m, entre 0 y 10)`);
  const barras = (b: BarrasZapata | undefined, que: string) => {
    if (!b || typeof b !== "object") return void r.push(`falta ${que}`);
    if (!DIAMETROS.includes(b.diametro)) r.push(`${que}: Ø${String(b.diametro)} no es un diámetro de barra (${DIAMETROS.join(", ")})`);
    if (!(Number.isFinite(b.separacion) && b.separacion > 0)) r.push(`${que}: la separación ${String(b.separacion)} no vale (mm, > 0)`);
  };
  if (z.inferior !== undefined) {
    if (!z.inferior || typeof z.inferior !== "object") r.push("la parrilla inferior no vale");
    else {
      barras(z.inferior.x, "la parrilla inferior según x");
      barras(z.inferior.y, "la parrilla inferior según y");
    }
  }
  if (z.superior !== undefined) barras(z.superior, "la armadura superior");
  return r;
}

// ─── Vigas de cimentación: centradoras y de atado (CO5-j) ───────────────────────────────────────

/**
 * Una viga de cimentación entre las zapatas de dos pilares, fuera del modelo como ellas (CO-j): el
 * cálculo no la ve. Es **centradora** si la zapata de uno de sus pilares la tiene en sus
 * `centradoras` (va del pilar de medianera o de esquina al interior, y se lleva la excentricidad de
 * esa zapata); si no, es **de atado** (riostra): sólo lleva el axil de la NCSE-02 §4.3.2.
 *
 * `b` y `h`, m (las dos o ninguna); el armado, el de un vano de viga, corrido de zapata a zapata (sin
 * refuerzos de apoyo). Sin sección o sin armado no se da por comprobada; `fem armar` los propone.
 */
export interface VigaCimentacion {
  /** Los pilares de las dos zapatas que une. En una centradora, `de` es el de la zapata excéntrica. */
  de: string;
  a: string;
  b?: number;
  h?: number;
  /** Su hormigón (un material del modelo); sin él, el de `obra.materiales.zapatas` o HA-25. */
  material?: string;
  armado?: ArmadoVanoViga;
  /** Las rutas de lo que ha puesto el usuario (`fijas.ts`): «Proponer» lo conserva y propone lo demás con ello. */
  fijas?: string[];
}

/** «0,40 × 0,60 · inf 3Ø16 · sup 3Ø16 · cØ8/200». */
export function textoVigaCimentacion(v: VigaCimentacion): string {
  const partes: string[] = [];
  if (v.b !== undefined && v.h !== undefined) partes.push(`${metros(v.b)} × ${metros(v.h)}`);
  if (v.armado) partes.push(textoArmadoViga(v.armado));
  return partes.join(" · ");
}

/** Lo que no vale de una viga de cimentación, en palabras (sin mirar el modelo). */
export function erroresVigaCimentacion(v: VigaCimentacion): string[] {
  if (!v || typeof v !== "object") return ["no es una viga de cimentación"];
  const r: string[] = erroresFijas(v);
  if (typeof v.de !== "string" || !v.de || typeof v.a !== "string" || !v.a) r.push("faltan los pilares que une (de, a)");
  else if (v.de === v.a) r.push("une un pilar consigo mismo");
  if ((v.b === undefined) !== (v.h === undefined)) r.push("el ancho y el canto van juntos: b y h");
  for (const [k, x, max] of [["b", v.b, 3], ["h", v.h, 4]] as const) if (x !== undefined && !(Number.isFinite(x) && x > 0 && x <= max)) r.push(`${k} = ${String(x)} no vale (m, entre 0 y ${max})`);
  if (v.armado !== undefined) {
    if (!v.armado || typeof v.armado !== "object") r.push("el armado no vale");
    else {
      r.push(...erroresArmadoViga(v.armado));
      if (v.b === undefined) r.push("tiene armado y no tiene sección (b, h)");
    }
  }
  return r;
}

/** La viga de cimentación del proyecto entre dos pilares (en cualquier sentido), con su id. */
export function vigaEntre(vigas: Record<string, VigaCimentacion> | undefined, p: string, q: string): [string, VigaCimentacion] | undefined {
  return Object.entries(vigas ?? {}).find(([, v]) => (v.de === p && v.a === q) || (v.de === q && v.a === p));
}

/** Desde un punto de dentro de un polígono, la distancia a su borde en una dirección (unitaria); 0 si no lo corta. */
export function salida(c: readonly (readonly [number, number])[], p: readonly number[], d: readonly [number, number]): number {
  let t = Infinity;
  for (let i = 0; i < c.length; i++) {
    const [a, b] = [c[i]!, c[(i + 1) % c.length]!];
    const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
    const den = d[0] * ey - d[1] * ex;
    if (Math.abs(den) < 1e-12) continue;
    const [wx, wy] = [a[0] - p[0]!, a[1] - p[1]!];
    const s = (wx * ey - wy * ex) / den;
    const u = (wx * d[1] - wy * d[0]) / den;
    if (s > 1e-9 && u >= -1e-9 && u <= 1 + 1e-9) t = Math.min(t, s);
  }
  return Number.isFinite(t) ? t : 0;
}

/** El id de una punta en las comprobaciones: `<muro>:inicio` o `<muro>:fin`, por el orden en que está dibujado. */
export const idPunta = (muro: string, extremo: "inicio" | "fin"): string => `${muro}:${extremo}`;

/** El muro y el extremo de un id de punta; null si no lo es. */
export function deIdPunta(id: string): { muro: string; extremo: "inicio" | "fin" } | null {
  const m = /^(.+):(inicio|fin)$/.exec(id);
  return m ? { muro: m[1]!, extremo: m[2] as "inicio" | "fin" } : null;
}
