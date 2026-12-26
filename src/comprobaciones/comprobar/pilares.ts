/**
 * Fase CO1 (`docs/fem3d/comprobaciones.md` §4.1 y §4.3): comprobar un pilar con un armado dado.
 *
 * El juez es el módulo de pilares de Concreta (`calcRCColumn`, copiado sin tocar en `../concreta/`).
 * Aquí sólo se le llama, demanda a demanda, y de cada fila suya se guarda la peor: su mayor
 * aprovechamiento, con la combinación y el extremo que la dan (§4.2, punto 2: donde hay interacción,
 * todas las combinaciones).
 *
 * Lo que el módulo no comprueba no sale nunca como «cumple» (§4.2, punto 9): va a `pendientes` y el
 * tramo no cumple. Hoy, lo que no es hormigón rectangular o circular y β = 1 cuando el segundo orden
 * global no está en los esfuerzos. El cortante de un pilar circular, con las definiciones del CE
 * aplicadas al círculo (CO1-b, `seccionCortanteCircular`).
 *
 * Además de las filas del módulo: el cortante en las dos direcciones (`calcRcShear`, del módulo de
 * vigas, como hace Concreta en sus pórticos) y, donde el pilar tracciona, la flexotracción contra la
 * envolvente N–M que da el propio módulo para ese armado.
 *
 * **Tres secciones (CO1-f):** la base, el centro y la cabeza del tramo, cada una con los cercos de su
 * zona (`cercosPie`, `cercos`, `cercosCabeza`). En las tres, todas sus demandas (hasta la auditoría 5,
 * F21, el centro saltaba las que creía cubiertas, y el orden de las combinaciones cambiaba el
 * veredicto). La fila de la zona densificada (§9.5.3(4)) es sólo de los extremos, y allí es una
 * comprobación: el módulo sólo avisa porque ve un estribado corrido, pero aquí los cercos del pie y de
 * la cabeza son los escritos (F25).
 *
 * **Un tramo con cargas a lo largo (F22):** además, sus estaciones interiores, cada una con los cercos
 * de la zona en que cae (y los de la zona vecina si está a menos de un décimo del tramo, para cubrir el
 * cortante justo en el cambio de zona).
 *
 * **La flexión esviada (SM-1):** en rectangular, con la sección exacta (`flexionEsviada.ts`) sobre los
 * momentos totales del módulo, en lugar de su fila con la fórmula aproximada de §5.8.9(4). También la
 * flexotracción. **Los γ de la situación sísmica,** 1,3 y 1,0 (`gammas.ts`), en todas las filas resistentes.
 *
 * **El torsor (F18):** con el cortante y la flexocompresión de su misma demanda (`torsionPilar.ts`).
 *
 * **Los cercos de una sección que sólo tracciona:** el módulo no se llama con tracción, y las reglas
 * de los cercos (Ø, separación y zona densificada) salían sólo de las secciones comprimidas. Un tramo
 * que tracciona en el centro (P1 de la vivienda en la cubierta) daba «Cumple» con los cercos del
 * centro a 400 mm. Ahora esa sección las comprueba con sus cercos, con la llamada de la compresión
 * mínima (`ND_MINIMO`, la de la envolvente N–M).
 *
 * Unidades del armado: mm y MPa, las del módulo.
 */
import { buildColumnInteraction, calcRCColumn, ejeIntermedia, type CheckRow, type CheckStatus, type InteractionPoint } from "../concreta/lib/calculations/rcColumns.ts";
import { calcRcShear } from "../concreta/lib/calculations/rcBeams.ts";
import { makeCheck, toStatus } from "../concreta/lib/calculations/types.ts";
import { getConcrete } from "../concreta/data/materials.ts";
import { getBarArea } from "../concreta/data/rebar.ts";
import { dec } from "../concreta/lib/units/format.ts";
import type { RCColumnInputs } from "../concreta/data/defaults.ts";
import { cercosEnPilar, type ArmadoPilar, type SeccionPilar } from "../armado.ts";
import type { Demanda, DemandasPilar, DemandasTramo } from "../demandas/pilares.ts";
import { zonasCercosPilar, type ZonasCercosPilar } from "../dibujoArmado.ts";
import { solapesPilar } from "../solapes.ts";
import { entradaPilar, geometriaPilar, ND_MINIMO, type EntradaPilar, type GeometriaPilar } from "./entradaPilar.ts";
import { momentoEsviado, superficieGuardada, type SeccionEsviada, type SuperficieEsviada } from "./flexionEsviada.ts";
import { GAMMAS_SISMO, resistencias, TEXTO_GAMMAS_SISMO, type Gammas } from "./gammas.ts";
import { ALCANCE_SUJETA, interioresPilar, textoInteriores } from "../interiores.ts";
import { filasSismoCercosPilar, filasSismoPilar, MAYORACION_CORTANTE, zonaSismoPilar } from "../sismoArmado.ts";
import { combinaCortantes, filasTorsorPilar, TORSOR_NULO, type CortantePilar } from "./torsionPilar.ts";

export type { ArmadoPilar, BarrasCara } from "../armado.ts";

/** La sección del tramo: uno de sus extremos o, CO1-f, su centro. */
export type Extremo = SeccionPilar;

export interface FilaPilar {
  id: string;
  descripcion: string;
  articulo: string;
  /** El del módulo; infinito si la fila falla sin cociente, y 0 en las informativas. */
  aprovechamiento: number;
  estado: CheckStatus;
  /** La fila no comprueba nada: da un dato (una condición de la norma, una clase). */
  informativa?: true;
  /** La combinación y el extremo del tramo que dan ese aprovechamiento. */
  comb: string;
  extremo: Extremo;
  /** F22: en una estación interior de un tramo con cargas a lo largo, dónde: m desde la cara de abajo. */
  s?: number;
  /** Con los signos pésimos del sismo (VS-o). */
  pesimos?: true;
  /** LI8: en un tramo sujeto a media altura, el trozo (de abajo arriba, desde 1) que da ese aprovechamiento. */
  trozo?: number;
  /** La fila del módulo, entera. */
  fila: CheckRow;
}

export interface Pendiente {
  motivo: string;
  /** Cuántas demandas quedan sin comprobar por ese motivo, y la primera. */
  demandas: number;
  comb?: string;
  extremo?: Extremo;
}

export interface ComprobacionTramo {
  planta: string;
  plantaBase: string;
  seccion: string;
  /** Una por fila del módulo, con su peor demanda. */
  filas: FilaPilar[];
  /** El mayor de las filas (0 sin ninguna; infinito si alguna falla sin cociente). */
  aprovechamiento: number;
  pendientes: Pendiente[];
  /** Ninguna fila falla y nada queda pendiente. */
  cumple: boolean;
  /** Llamadas al módulo. */
  llamadas: number;
}

export interface ComprobacionPilar {
  pilar: string;
  betaUno: boolean;
  cumple: boolean;
  tramos: ComprobacionTramo[];
}

/** La entrada del módulo: la de la demanda más el armado y, con el sismo, sus γ. */
export function entradaModulo(e: EntradaPilar, a: ArmadoPilar, g?: Gammas): RCColumnInputs {
  return {
    title: "",
    b: e.b,
    h: e.h,
    cover: a.recubrimiento,
    cornerBarDiam: a.esquinas ?? 0,
    nBarsX: a.caraB?.n ?? 0,
    barDiamX: a.caraB?.diametro ?? 0,
    nBarsY: a.caraH?.n ?? 0,
    barDiamY: a.caraH?.diametro ?? 0,
    stirrupDiam: a.cercos.diametro,
    stirrupSpacing: a.cercos.separacion,
    // Las intermedias, sujetas: los cercos interiores son de aquí (`interiores.ts`)
    horquillas: true,
    fck: e.fck,
    fyk: a.fyk,
    Nd: e.Nd,
    MEdy: e.MEdy,
    MEdz: e.MEdz,
    L: e.L,
    beta: e.beta,
    ...(a.phiEf !== undefined ? { phiEf: a.phiEf } : {}),
    sectionType: e.sectionType,
    ...(e.sectionType === "circular" ? { D: e.D!, nBarsCirc: a.anillo?.n ?? 0, circBarDiam: a.anillo?.diametro ?? 0 } : {}),
    ...(g ? { gammaC: g.c, gammaS: g.s } : {}),
  };
}

/** Las filas de resistencia, que con el sismo van con sus γ. */
const RESISTENTE = /^(nd-max|nm-|biaxial|flexion|flexotraccion|traccion|cortante|biela|torsion-(biela|cercos|longitudinal))/;
export const gammasDe = (d: Demanda): Gammas | undefined => (d.sismica ? GAMMAS_SISMO : undefined);

/** La sección de un pilar rectangular con su armado; las barras, donde las pone el módulo. */
export function seccionPilarEsviada(geo: Pick<GeometriaPilar, "b" | "h" | "fck">, a: ArmadoPilar, g?: Gammas): SeccionEsviada {
  const { b, h, fck } = geo;
  const [nB, oB, nH, oH, esq] = [a.caraB?.n ?? 0, a.caraB?.diametro ?? 0, a.caraH?.n ?? 0, a.caraH?.diametro ?? 0, a.esquinas ?? 0];
  const dPrima = a.recubrimiento + a.cercos.diametro + esq / 2;
  const [v, w] = [h / 2 - dPrima, b / 2 - dPrima];
  // Las intermedias apoyan en el cerco: las más gruesas que las de esquina, más adentro
  const eje = (o: number) => ejeIntermedia({ cover: a.recubrimiento, stirrupDiam: a.cercos.diametro, cornerBarDiam: esq }, o);
  const [vB, wH] = [h / 2 - eje(oB), b / 2 - eje(oH)];
  const barras: { v: number; w: number; area: number }[] = [];
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) barras.push({ v: s * v, w: t * w, area: getBarArea(esq) });
    for (let i = 1; i <= nB; i++) barras.push({ v: s * vB, w: -w + (2 * w * i) / (nB + 1), area: getBarArea(oB) });
    for (let i = 1; i <= nH; i++) barras.push({ v: -v + (2 * v * i) / (nH + 1), w: s * wH, area: getBarArea(oH) });
  }
  const mat = getConcrete(fck);
  const { fcd, fyd } = resistencias(fck, a.fyk, g);
  return { b, h, barras, fcd, fyd, epsC2: mat.eps_c2, epsCu: mat.eps_cu, nExp: mat.n };
}

/** Su superficie de agotamiento. */
export function superficiePilar(geo: Pick<GeometriaPilar, "b" | "h" | "fck">, a: ArmadoPilar, g?: Gammas): SuperficieEsviada {
  const { b, h, fck } = geo;
  const [nB, oB, nH, oH, esq] = [a.caraB?.n ?? 0, a.caraB?.diametro ?? 0, a.caraH?.n ?? 0, a.caraH?.diametro ?? 0, a.esquinas ?? 0];
  return superficieGuardada([b, h, fck, a.fyk, a.recubrimiento, a.cercos.diametro, esq, nB, oB, nH, oH, g?.c, g?.s].join("|"), () => seccionPilarEsviada(geo, a, g));
}

/** |MEd|/MRd con el axil `Nc` (kN, compresión positiva) en la dirección del momento; infinito si la sección no equilibra ese axil. */
function usoEsviado(sup: SuperficieEsviada, Nc: number, My: number, Mz: number): { u: number; M: number; MRd: number } {
  const M = Math.hypot(My, Mz);
  if (!(M > 0)) return { u: 0, M, MRd: 0 };
  const MRd = momentoEsviado(sup, Nc, My, Mz);
  return { u: MRd !== null && MRd > 1e-9 ? M / MRd : Infinity, M, MRd: MRd ?? 0 };
}

/** Las del módulo que no se toman: lo que dice que no mira (aquí va aparte) y los cercos interiores, que son de `interiores.ts`. */
const AJENA = /^(scope-|cover-min$|bar-restraint$)/;
export function moduloSinNotas(inp: RCColumnInputs): ReturnType<typeof calcRCColumn> {
  const r = calcRCColumn(inp);
  return r.valid ? { ...r, checks: r.checks.filter((f) => !AJENA.test(f.id)) } : r;
}

/**
 * Una llamada al módulo, con su fila `biaxial-check` (rectangular) cambiada por la de la sección exacta,
 * sobre los mismos momentos totales, con sus excentricidades. Si la sección se aplasta, la del módulo.
 */
export function moduloPilar(e: EntradaPilar, a: ArmadoPilar, g?: Gammas): ReturnType<typeof calcRCColumn> {
  const r = moduloSinNotas(entradaModulo(e, a, g));
  if (!r.valid || e.sectionType !== "rectangular") return r;
  const k = r.checks.findIndex((f) => f.id === "biaxial-check");
  if (k < 0 || !Number.isFinite(r.checks[k]!.utilization)) return r;
  const x = usoEsviado(superficiePilar(e, a, g), e.Nd, r.MEd_tot_y, r.MEd_tot_z);
  r.checks[k] = {
    ...makeCheck("biaxial-check", "Flexión esviada, con la sección exacta: MEd ≤ MRd(N) en la dirección del momento", x.M, x.MRd, `${dec(x.M, 1)} kN·m`, `${dec(x.MRd, 1)} kN·m`, "CE Anejo 19 §6.1 y §5.8.9"),
    utilization: x.u,
    status: toStatus(x.u),
  };
  return r;
}

/**
 * El veredicto de una fila es su `status`, no su número: el módulo da NaN a las filas informativas
 * (que nunca fallan) y NaN o infinito a las que fallan sin cociente (la sección aplastada).
 */
const gravedad = (e: CheckStatus) => (e === "fail" ? 2 : e === "warn" ? 1 : 0);
const informativa = (f: CheckRow) => f.status !== "fail" && (f.neutral === true || !Number.isFinite(f.utilization));
const aprovechamientoDe = (f: CheckRow) => (Number.isFinite(f.utilization) ? f.utilization : f.status === "fail" ? Infinity : 0);
/** Si una fila va por delante de la que ya hay de su id: más grave o, a igual gravedad, con más aprovechamiento (las neutras, con mayor valor). */
function esPeor(previa: Pick<FilaPilar, "estado" | "aprovechamiento" | "fila"> | undefined, f: Pick<FilaPilar, "estado" | "aprovechamiento" | "fila">): boolean {
  if (!previa) return true;
  if (gravedad(f.estado) !== gravedad(previa.estado)) return gravedad(f.estado) > gravedad(previa.estado);
  if (f.estado === "neutral" && previa.estado === "neutral") return (f.fila.valueNum ?? 0) > (previa.fila.valueNum ?? 0);
  return f.aprovechamiento > previa.aprovechamiento;
}

/** Capacidad a flexión de una envolvente N–M del módulo con el axil N (kN, compresión positiva). */
export function capacidad(curva: InteractionPoint[], N: number): number | null {
  if (curva.length < 2 || N < curva[0]!.N || N > curva[curva.length - 1]!.N) return null;
  for (let i = 0; i < curva.length - 1; i++) {
    const p = curva[i]!;
    const q = curva[i + 1]!;
    if (N >= p.N && N <= q.N) return q.N - p.N < 1e-9 ? Math.max(p.M, q.M) : p.M + ((N - p.N) / (q.N - p.N)) * (q.M - p.M);
  }
  return null;
}

/**
 * Lo del tramo que no depende de la demanda: las envolventes N–M del armado, que da el propio módulo
 * (`buildColumnInteraction`, con su modelo de la sección), y las filas de una llamada con la
 * compresión mínima, de las que salen las reglas de armado de un pilar que sólo tracciona.
 */
export interface Envolventes {
  y: InteractionPoint[];
  /** La superficie de la sección rectangular; en la circular basta una envolvente, con el momento resultante. */
  esviada: SuperficieEsviada | null;
  filas: CheckRow[];
}

export function envolventes(e: Omit<EntradaPilar, "Nd" | "MEdy" | "MEdz">, a: ArmadoPilar, g?: Gammas): Envolventes | { error: string } {
  const minima: EntradaPilar = { ...e, Nd: ND_MINIMO, MEdy: 0, MEdz: 0 };
  const entrada = entradaModulo(minima, a, g);
  const r = moduloPilar(minima, a, g);
  if (!r.valid) return { error: r.error ?? "sin motivo" };
  const i = buildColumnInteraction(entrada, r);
  if (!i.valid || !i.y) return { error: "sin envolvente N–M" };
  return { y: i.y.reinforced, esviada: e.sectionType === "rectangular" ? superficiePilar(e, a, g) : null, filas: r.checks };
}

/**
 * Flexotracción (y la compresión de menos de 1 kN, que el módulo no admite): la demanda, de primer
 * orden y sin excentricidad mínima (no hay pandeo), contra la envolvente N–M del armado en su rama
 * de tracción. Entre dos puntos de la envolvente se interpola en línea recta, que queda por dentro
 * (del lado seguro). En rectangular, la superficie de la sección a flexión esviada (SM-1).
 */
function filasTraccion(env: Envolventes, N: number, My: number, Mz: number): CheckRow[] {
  const NtRd = -env.y[0]!.N;
  const filas: CheckRow[] = [];
  if (N > 0) filas.push(makeCheck("traccion", "Tracción: NEd ≤ As·fyd", N, NtRd, `${dec(N, 1)} kN`, `${dec(NtRd, 1)} kN`, "CE Anejo 19 §6.1"));
  const cociente = (curva: InteractionPoint[], M: number) => {
    const MRd = capacidad(curva, -N);
    return M <= 0 ? 0 : MRd !== null && MRd > 1e-9 ? M / MRd : Infinity;
  };
  const u = env.esviada ? usoEsviado(env.esviada, -N, My, Mz).u : cociente(env.y, Math.hypot(My, Mz));
  filas.push({
    id: "flexotraccion",
    description: env.esviada ? "Flexotracción, con la sección exacta: MEd ≤ MRd(N) en la dirección del momento" : "Flexotracción: MEd/MRd(N) ≤ 1",
    value: Number.isFinite(u) ? dec(u, 3) : "—",
    limit: "≤ 1,0",
    utilization: u,
    status: toStatus(u),
    article: "CE Anejo 19 §6.1",
  });
  return filas;
}

/**
 * Cortante de un pilar rectangular, como lo hace Concreta en sus pórticos (`fem2d/checks.ts`): en
 * cada dirección, `calcRcShear` con la cara traccionada de esa flexión, las dos ramas del cerco y
 * σcp con su signo, del axil de la misma demanda; VRd = máx(VRd,c; mín(VRd,s; VRd,máx)) (§6.2.1(4)).
 * Con cortante en las dos direcciones, la interacción cuadrática de los dos aprovechamientos,
 * √((VEdy/VRdy)² + (VEdz/VRdz)²) ≤ 1 (CO1-c, decisión del usuario del 2026-12-21; antes, CO1-a, la
 * suma). El CE (Anejo 19 §6.2) no da regla para el cortante en dos direcciones de un pilar rectangular.
 */
export const CORTANTE_ESVIADO = "interacción cuadrática de las dos direcciones (CO1-c)";

function filasCortante(e: Pick<EntradaPilar, "b" | "h" | "fck">, a: ArmadoPilar, N: number, Vy: number, Vz: number, partes?: CortantePilar[], g?: Gammas): CheckRow[] {
  const { fcd, fyd } = resistencias(e.fck, a.fyk, g);
  const esquina = getBarArea(a.esquinas ?? 0);
  const dPrima = a.recubrimiento + a.cercos.diametro + (a.esquinas ?? 0) / 2;
  const Asw = a.cercos.separacion > 0 ? (2 * getBarArea(a.cercos.diametro)) / a.cercos.separacion : 0;
  const sigmaCp = (-N * 1000) / (e.b * e.h);
  const filas: CheckRow[] = [];
  const usos: number[] = [];
  for (const [eje, V, ancho, canto, cara] of [
    ["z", Math.abs(Vz), e.b, e.h, a.caraB],
    ["y", Math.abs(Vy), e.h, e.b, a.caraH],
  ] as const) {
    if (!(V > 1e-6)) continue;
    const As = 2 * esquina + (cara?.n ?? 0) * getBarArea(cara?.diametro ?? 0);
    const c = calcRcShear({ b: ancho, d: canto - dPrima, fck: e.fck, fcd, fyd, As, Asw, hasStirrups: Asw > 0, sigmaCp, ...(g ? { gammaC: g.c } : {}) });
    const VRd = Math.max(c.VRdc, Math.min(c.VRds, c.VRdmax));
    partes?.push({ V, VRdc: c.VRdc, VRds: c.VRds, VRdMax: c.VRdmax, VRd });
    filas.push(makeCheck(`cortante-${eje}`, `Cortante V${eje}: VEd ≤ VRd`, V, VRd, `${dec(V, 1)} kN`, `${dec(VRd, 1)} kN`, "CE Anejo 19 §6.2"));
    filas.push(makeCheck(`biela-${eje}`, `Biela comprimida V${eje}: VEd ≤ VRd,máx`, V, c.VRdmax, `${dec(V, 1)} kN`, `${dec(c.VRdmax, 1)} kN`, "CE Anejo 19 §6.2.3(3)"));
    usos.push(VRd > 0 ? V / VRd : Infinity);
  }
  if (usos.length === 2) {
    const u = combinaCortantes(usos);
    filas.push({
      id: "cortante-esviado",
      description: "Cortante en las dos direcciones: √((VEdy/VRdy)² + (VEdz/VRdz)²) ≤ 1",
      value: Number.isFinite(u) ? dec(u, 3) : "—",
      limit: "≤ 1,0",
      utilization: u,
      status: toStatus(u),
      article: "CE Anejo 19 §6.2 (interacción cuadrática)",
    });
  }
  return filas;
}

/**
 * Cortante de un pilar circular (CO1-b, desde el 2026-12-17 con las definiciones del CE; antes, el
 * cuadrado inscrito). El módulo no lo tiene y el CE (Anejo 19 §6.2) no da una regla para el círculo:
 * se aplican al círculo sus definiciones, en la peor orientación del anillo. La sección es isótropa,
 * así que se comprueba el cortante resultante, no la suma de las dos direcciones.
 *  - d, el canto útil (§6.2.2(1)): de la fibra más comprimida al centro de gravedad de la armadura de
 *    tracción, las barras por debajo del centro.
 *  - Asl (§6.2.2(1)): esas barras.
 *  - La orientación del anillo, la peor. Entre dos giros en que una barra cruza el diámetro neutro las
 *    barras de tracción son las mismas y la capacidad crece al alejarse de ellos, así que la peor está
 *    en uno de esos giros: con la barra del diámetro dentro (el menor d) o, con n impar, fuera (una
 *    barra menos). Con n par, al girar entra una y sale la opuesta, y sólo vale la primera.
 *  - z = 0,9·d (§6.2.3(1)), así que el cordón comprimido va a 0,1·d de la fibra comprimida.
 *  - bw (§6.2.3(1)): la menor anchura del círculo entre los dos cordones, la de la cuerda a 0,1·d o a d.
 *    La misma en VRd,c y en VRd,máx.
 *  - σcp = NEd/Ac (§6.2.2(1)), con el área del círculo.
 *  - El cerco circular: el CE no lo trata; cada cerco cuenta π/2 veces el área de su barra (las dos
 *    ramas por π/4), por su inclinación sobre la fisura.
 */
export const CORTANTE_CIRCULAR = "definiciones del CE Anejo 19 §6.2 aplicadas al círculo, en la peor orientación del anillo (CO1-b)";

/** La sección del cortante de un pilar circular (CO1-b), en mm y mm²: lo de `filasCortanteCircular`. */
export interface SeccionCortanteCircular {
  /** Radio del círculo de los centros de las barras. */
  rs: number;
  d: number;
  z: number;
  bw: number;
  /** Barras de Asl. */
  nTraccion: number;
  As: number;
}

/**
 * Las orientaciones candidatas a la peor (una con n par, dos con n impar): las barras a −π/2 + 2πk/n del
 * eje de tracción, con la k = 0 en el diámetro neutro.
 */
export function seccionesCortanteCircular(D: number, a: Pick<ArmadoPilar, "recubrimiento" | "cercos" | "anillo">): SeccionCortanteCircular[] {
  const diam = a.anillo?.diametro ?? 0;
  const n = a.anillo?.n ?? 0;
  const rs = D / 2 - (a.recubrimiento + a.cercos.diametro + diam / 2);
  const ancho = (t: number) => 2 * Math.sqrt(Math.max(t * (D - t), 0));
  const seccion = (cos: number[]): SeccionCortanteCircular => {
    let suma = 0;
    for (const c of cos) suma += c;
    const d = D / 2 + (cos.length > 0 ? (rs * suma) / cos.length : 0);
    const z = 0.9 * d;
    return { rs, d, z, bw: Math.min(ancho(d - z), ancho(d)), nTraccion: cos.length, As: cos.length * getBarArea(diam) };
  };
  // Las de ángulo en [−π/2, π/2): la k = 0 (coseno 0) y las siguientes
  const cos: number[] = [];
  for (let k = 0; 2 * k < n; k++) cos.push(k === 0 ? 0 : Math.cos(-Math.PI / 2 + (2 * Math.PI * k) / n));
  const out = [seccion(cos)];
  if (n % 2 === 1 && cos.length > 1) out.push(seccion(cos.slice(1)));
  return out;
}

function filasCortanteCircular(e: Pick<EntradaPilar, "D" | "fck">, a: ArmadoPilar, N: number, Vy: number, Vz: number, partes?: CortantePilar[], g?: Gammas): CheckRow[] {
  const V = Math.hypot(Vy, Vz);
  if (!(V > 1e-6)) return [];
  const D = e.D!;
  const { fcd, fyd } = resistencias(e.fck, a.fyk, g);
  const Asw = a.cercos.separacion > 0 ? ((Math.PI / 4) * 2 * getBarArea(a.cercos.diametro)) / a.cercos.separacion : 0;
  const sigmaCp = (-N * 1000) / ((Math.PI * D * D) / 4);
  // La peor orientación, para el cortante y para la biela por separado
  let VRd = Infinity;
  let VRdmax = Infinity;
  let VRdc = Infinity;
  let VRds = Infinity;
  let manda: SeccionCortanteCircular | null = null;
  for (const s of seccionesCortanteCircular(D, a)) {
    if (!(s.d > 0 && s.bw > 0)) {
      partes?.push({ V, VRdc: 0, VRds: 0, VRdMax: 0, VRd: 0 });
      return [makeCheck("cortante", "Cortante (sección circular): VEd ≤ VRd", V, 0, `${dec(V, 1)} kN`, "—", "CE Anejo 19 §6.2")];
    }
    const c = calcRcShear({ b: s.bw, d: s.d, fck: e.fck, fcd, fyd, As: s.As, Asw, hasStirrups: Asw > 0, sigmaCp, ...(g ? { gammaC: g.c } : {}) });
    const v = Math.max(c.VRdc, Math.min(c.VRds, c.VRdmax));
    if (v < VRd) {
      VRd = v;
      manda = s;
    }
    VRdmax = Math.min(VRdmax, c.VRdmax);
    VRdc = Math.min(VRdc, c.VRdc);
    VRds = Math.min(VRds, c.VRds);
  }
  partes?.push({ V, VRdc, VRds, VRdMax: VRdmax, VRd });
  return [
    makeCheck("cortante", `Cortante (sección circular, bw = ${dec(manda!.bw, 0)} mm, d = ${dec(manda!.d, 0)} mm): VEd ≤ VRd`, V, VRd, `${dec(V, 1)} kN`, `${dec(VRd, 1)} kN`, "CE Anejo 19 §6.2"),
    makeCheck("biela", "Biela comprimida (sección circular): VEd ≤ VRd,máx", V, VRdmax, `${dec(V, 1)} kN`, `${dec(VRdmax, 1)} kN`, "CE Anejo 19 §6.2.3(3)"),
  ];
}

/**
 * F18: la armadura longitudinal de la demanda con la del torsor. La tracción `F` (kN) del torsor, repartida
 * por el perímetro, baja el axil de la sección; los momentos son los totales de la demanda: los del
 * módulo con sus excentricidades o, con tracción, los del cálculo. null si el módulo no lo admite.
 */
function filaTorsionLongitudinal(geo: GeometriaPilar, a: ArmadoPilar, env: () => Envolventes | { error: string }, N: number, My: number, Mz: number, F: number, g?: Gammas): CheckRow | null {
  const N2 = N + F;
  let u: number;
  if (-N2 >= ND_MINIMO) {
    // Sin longitud no hay más excentricidades: la mínima ya va en los momentos totales, con más axil
    const r = moduloPilar({ ...geo, Nd: -N2, MEdy: My, MEdz: Mz, L: 1e-6, beta: 1 }, a, g);
    if (!r.valid) return null;
    const f = r.checks.find((x) => x.id === "biaxial-check" || x.id === "flexion-check");
    if (!f) return null;
    u = f.utilization;
  } else {
    const e = env();
    if ("error" in e) return null;
    u = filasTraccion(e, N2, My, Mz).reduce((m, f) => Math.max(m, f.utilization), 0);
  }
  return {
    id: "torsion-longitudinal",
    description: "Armadura longitudinal a flexocompresión y torsión (la del torsor, como tracción)",
    value: Number.isFinite(u) ? `${dec(u, 3)} (${dec(F, 1)} kN del torsor)` : "—",
    limit: "≤ 1,0",
    utilization: u,
    status: toStatus(u),
    article: "CE Anejo 19 §6.3.2(3)",
  };
}

/** El cortante de una demanda y, si lo hay, su torsor: `traccion`, la longitudinal que pide (kN); `sinPared`, no se puede comprobar. */
function filasCortanteTorsor(geo: GeometriaPilar, a: ArmadoPilar, esfuerzos: readonly number[], mayora = 1, g?: Gammas): { filas: CheckRow[]; traccion: number; sinPared: boolean } {
  const [N, , , T] = esfuerzos as [number, number, number, number];
  // D1: con el sismo, el cortante que hay que resistir es un 25 % mayor (NCSE-02, art. 4.5.3.1)
  const [Vy, Vz] = [mayora * esfuerzos[1]!, mayora * esfuerzos[2]!];
  const partes: CortantePilar[] = [];
  const filas = geo.sectionType === "rectangular" ? filasCortante(geo, a, N, Vy, Vz, partes, g) : filasCortanteCircular(geo, a, N, Vy, Vz, partes, g);
  if (mayora !== 1) for (const f of filas) f.description += ` (VEd ×${dec(mayora, 2)}, NCSE-02 art. 4.5.3.1)`;
  if (!(Math.abs(T) > TORSOR_NULO)) return { filas, traccion: 0, sinPared: false };
  const t = filasTorsorPilar(geo, a, T, N, partes, g);
  return t ? { filas: [...filas, ...t.filas], traccion: t.traccion, sinPared: false } : { filas, traccion: 0, sinPared: true };
}

/** La zona densificada, en un extremo del tramo: con los cercos escritos por zonas, pasarse no es un aviso (F25). */
const conZonaDensa = (filas: CheckRow[]): CheckRow[] => filas.map((f) => (f.id === "stirrup-densification" && f.status === "warn" ? { ...f, status: "fail" as const } : f));
const deCercos = (f: CheckRow) => f.id === "stirrup-diam" || f.id === "stirrup-spacing" || f.id === "stirrup-densification";

const medidasPilar = (geo: GeometriaPilar): { b: number; h: number } | { D: number } => (geo.sectionType === "circular" ? { D: geo.D! } : { b: geo.b, h: geo.h });
/**
 * PL4-2: ninguna barra a más de 150 mm de otra sujeta (CE A19 §9.5.3(6)). Los cercos interiores que
 * pone el programa cumplen por cómo se eligen: van como dato. Los que ha escrito el usuario se comprueban.
 */
function filasInteriores(s: { b: number; h: number } | { D: number }, a: ArmadoPilar): CheckRow[] {
  const r = interioresPilar(s, a, a.recubrimiento);
  if (!r) return [];
  const caras = [["caraB", "b"], ["caraH", "h"]] as const;
  const escrita = caras.some(([k]) => r.caras[k].n && r.caras[k].escrita);
  if (!escrita && !r.piezas.length) return [];
  const d = Math.max(r.caras.caraB.distancia, r.caras.caraH.distancia);
  const u = d / ALCANCE_SUJETA;
  const con = textoInteriores(r.piezas);
  return [
    {
      id: "cercos-interiores",
      description: "Barras a más de 150 mm de otra sujeta por los cercos",
      valueStr: `${d.toFixed(0)} mm${con ? `, con ${con} en cada nivel de cercos` : ", sin cercos interiores"}`,
      limitStr: `≤ ${ALCANCE_SUJETA} mm`,
      utilization: escrita ? u : NaN,
      status: u > 1 + 1e-9 ? "fail" : "ok",
      ...(escrita ? {} : { neutral: true }),
      article: "CE Anejo 19 §9.5.3(6)",
    },
  ];
}

/** D1: por cuánto va el cortante de un tramo. */
export const mayoracion = (t: DemandasTramo) => (t.sismo ? MAYORACION_CORTANTE : 1);

/** F22: la sección (pie, centro o cabeza) en que cae cada estación interior de un tramo con ese armado. */
export function zonasDe(t: DemandasTramo, geo: GeometriaPilar, a: ArmadoPilar): ZonasCercosPilar {
  const diametros = a.anillo ? [a.anillo.diametro] : [a.esquinas ?? 0, ...(a.caraB?.n ? [a.caraB.diametro] : []), ...(a.caraH?.n ? [a.caraH.diametro] : [])];
  return zonasCercosPilar(geo.sectionType === "circular" ? { D: geo.D! } : { b: geo.b, h: geo.h }, t.longitudLibre, Math.max(...diametros), solapesPilar(geo.fck, { fyk: a.fyk }), zonaSismoPilar(t.sismo, medidasPilar(geo)));
}
const zonaEn = (z: ZonasCercosPilar, s: number): Extremo => (s <= z.pie ? "base" : s >= z.libre - z.cabeza ? "cabeza" : "centro");
/** Las secciones cuyos cercos tienen que resistir el cortante de una estación: la suya y la vecina a menos de un décimo del tramo. */
export const zonasCerca = (z: ZonasCercosPilar, s: number): Extremo[] => [...new Set([zonaEn(z, s), zonaEn(z, s - z.libre / 10), zonaEn(z, s + z.libre / 10)])];

/**
 * CO1-f: si el cortante (o la torsión) de la sección central falla con los cercos del centro de `a`, en
 * alguna de sus demandas. Lo único del centro que depende de sus cercos: para probar separaciones sin repetir la
 * comprobación de los extremos (`aflojarCentro`).
 */
export function fallaCortanteCentro(t: DemandasTramo, a: ArmadoPilar): boolean {
  const geo = geometriaPilar(t);
  if ("motivo" in geo || !t.centro) return false;
  const centro: ArmadoPilar = { ...a, cercos: cercosEnPilar(a, "centro") };
  for (const d of t.centro.demandas) {
    if (filasCortanteTorsor(geo, centro, d.esfuerzos, mayoracion(t), gammasDe(d)).filas.some((f) => f.status === "fail")) return true;
  }
  return false;
}

/**
 * Lo de un extremo del tramo (la base o la cabeza) con el armado de su sección: la peor de cada fila
 * entre sus demandas, en el orden en que salieron. Se guarda la última de cada extremo para no
 * repetirla cuando el tramo se vuelve a comprobar con la misma sección en ese extremo: al abrir los
 * cercos del centro (CO1-f) cambia sólo la sección central, y las llamadas al módulo de los dos
 * extremos, que son casi todas, eran las mismas.
 *
 * Sólo se guarda un extremo entero, con todas sus demandas de flexocompresión admitidas por el módulo
 * (sin tracción ni pendientes: ésos van por el camino de siempre). Juntar la peor de cada extremo en
 * el orden base, centro, cabeza da lo mismo que recorrer sus demandas seguidas: la peor de cada fila
 * es un máximo en el que, a igualdad, se queda la primera.
 */
interface Parcial {
  clave: string;
  filas: FilaPilar[];
  llamadas: number;
}
const PARCIALES = new WeakMap<DemandasTramo, Partial<Record<Extremo, Parcial>>>();
/** Lo del módulo en el centro no depende de la separación de sus cercos: se guarda aparte (y el cortante se rehace). */
const CENTROS = new WeakMap<DemandasTramo, Parcial>();
/** Lo que de un armado ve una sección (`entradaModulo`, `filasCortante`). */
const claveSeccion = (a: ArmadoPilar) => JSON.stringify([a.esquinas ?? null, a.caraB ?? null, a.caraH ?? null, a.anillo ?? null, a.cercos, a.recubrimiento, a.fyk, a.phiEf ?? null]);

/** `hastaFallo`: lo deja en la primera fila que falla (para probar armados de una tabla). */
/**
 * LI8: la comprobación de un tramo sujeto a media altura, con la de sus trozos: de cada fila, la peor
 * (con su trozo); los pendientes, sumados. Cumple si cumplen todos.
 */
export function fundirTrozos(t: DemandasTramo, cs: readonly ComprobacionTramo[]): ComprobacionTramo {
  const filas = new Map<string, FilaPilar>();
  const pendientes = new Map<string, Pendiente>();
  cs.forEach((c, i) => {
    for (const f of c.filas) {
      const previa = filas.get(f.id);
      if (esPeor(previa, f)) filas.set(f.id, { ...f, trozo: i + 1 });
    }
    for (const p of c.pendientes) {
      const previo = pendientes.get(p.motivo);
      if (previo) previo.demandas += p.demandas;
      else pendientes.set(p.motivo, { ...p });
    }
  });
  const lista = [...filas.values()];
  return {
    planta: t.planta,
    plantaBase: t.plantaBase,
    seccion: t.seccion.id,
    filas: lista,
    aprovechamiento: cs.reduce((m, c) => Math.max(m, c.aprovechamiento), 0),
    pendientes: [...pendientes.values()],
    cumple: cs.every((c) => c.cumple),
    llamadas: cs.reduce((m, c) => m + c.llamadas, 0),
  };
}

export function comprobarTramo(t: DemandasTramo, a: ArmadoPilar, betaUno = true, hastaFallo = false): ComprobacionTramo {
  if (t.trozos) return fundirTrozos(t, t.trozos.map((x) => comprobarTramo(x, a, betaUno, hastaFallo)));
  const filas = new Map<string, FilaPilar>();
  const pendientes = new Map<string, Pendiente>();
  let llamadas = 0;
  const pendiente = (motivo: string, d?: Demanda, extremo?: Extremo) => {
    const p = pendientes.get(motivo);
    if (p) p.demandas++;
    else pendientes.set(motivo, { motivo, demandas: 1, ...(d ? { comb: d.comb } : {}), ...(extremo ? { extremo } : {}) });
  };
  /** Se queda con la peor de cada fila. `siFalta`: sólo si esa fila no ha salido de ninguna demanda. */
  /** Las filas del extremo que se recorre, para guardarlas (`Parcial`); null si no se guardan. */
  let propias: Map<string, FilaPilar> | null = null;
  const anotar = (lista: CheckRow[], d: Demanda, extremo: Extremo, siFalta = false) => {
    for (const fila of lista) {
      const u = aprovechamientoDe(fila);
      const previa = filas.get(fila.id);
      if (previa && siFalta) continue;
      const esta = { estado: fila.status, aprovechamiento: u, fila };
      const peor = esPeor(previa, esta);
      const peorPropia = propias !== null && esPeor(propias.get(fila.id), esta);
      if (fila.status === "fail") falla = true;
      if (!peor && !peorPropia) continue;
      const nueva: FilaPilar = {
        id: fila.id,
        descripcion: d.sismica && RESISTENTE.test(fila.id) ? `${fila.description} (${TEXTO_GAMMAS_SISMO})` : fila.description,
        articulo: fila.article,
        aprovechamiento: u,
        estado: fila.status,
        ...(informativa(fila) ? { informativa: true as const } : {}),
        comb: d.comb,
        extremo,
        ...(d.s !== undefined ? { s: d.s } : {}),
        ...(d.pesimos ? { pesimos: true as const } : {}),
        fila,
      };
      if (peor) filas.set(fila.id, nueva);
      if (peorPropia) propias!.set(fila.id, nueva);
    }
  };
  if (!betaUno) pendiente("β = 1 no vale: el segundo orden global está desactivado y la estructura es traslacional");
  const geo = geometriaPilar(t);
  // Por los γ y el Ø de los cercos de su sección, que mueve las barras (hasta JU3, los de la primera sección valían para las tres)
  const envs = new Map<string, Envolventes | { error: string }>();
  let traccionada: { d: Demanda; extremo: Extremo; env: Envolventes } | undefined;
  let falla = false;
  const envolvente = (a: ArmadoPilar, g?: Gammas) => {
    const clave = `${g?.c}|${g?.s}|${a.cercos.diametro}`;
    let env = envs.get(clave);
    if (!env) envs.set(clave, (env = "motivo" in geo ? { error: geo.motivo } : envolventes({ ...geo, L: t.longitudLibre, beta: 1 }, a, g)));
    return env;
  };
  /** Las secciones con las reglas de sus cercos: el módulo se llamó con alguna de sus demandas. */
  const conReglas = new Set<Extremo>();
  const total = a;
  /**
   * Una demanda con el armado `a` de su sección: el cortante y el torsor (con los cercos de `conCercos`), y
   * la flexión con el axil. `soloCortante`: lo del módulo ya está. false si algo no se puede guardar
   * (tracción o pendientes).
   */
  const demanda = (d: Demanda, a: ArmadoPilar, extremo: Extremo, conCercos: readonly ArmadoPilar[], soloCortante = false): boolean => {
    if ("motivo" in geo) {
      pendiente(geo.motivo, d, extremo);
      return false;
    }
    const e = entradaPilar(t, d);
    if (e.tipo === "pendiente") {
      pendiente(e.motivo, d, extremo);
      return false;
    }
    const g = gammasDe(d);
    let bien = true;
    let F = 0;
    // (lo que depende de la separación de los cercos del centro no se guarda con lo del módulo)
    const guardar = propias;
    if (extremo === "centro") propias = null;
    for (const x of conCercos) {
      const c = filasCortanteTorsor(geo, x, d.esfuerzos, mayoracion(t), g);
      anotar(c.filas, d, extremo);
      F = Math.max(F, c.traccion);
      if (c.sinPared) {
        bien = false;
        pendiente("la sección es demasiado pequeña para su recubrimiento: su torsión no se puede comprobar", d, extremo);
      }
    }
    const longitudinal = (My: number, Mz: number) => {
      if (!(F > 0)) return;
      const f = filaTorsionLongitudinal(geo, a, () => envolvente(a, g), d.esfuerzos[0]!, My, Mz, F, g);
      const previas = propias;
      if (extremo === "centro") propias = null;
      if (f) anotar([f], d, extremo);
      else {
        bien = false;
        pendiente("el módulo no admite la flexocompresión con la armadura del torsor", d, extremo);
      }
      propias = previas;
    };
    propias = guardar;
    if (e.tipo === "traccion") {
      const env = envolvente(a, g);
      if ("error" in env) {
        pendiente(`el módulo no admite la entrada: ${env.error}`, d, extremo);
        return false;
      }
      traccionada ??= { d, extremo, env };
      anotar(filasTraccion(env, e.N, e.My, e.Mz), d, extremo);
      longitudinal(Math.abs(e.My), Math.abs(e.Mz));
      return false;
    }
    if (soloCortante && !(F > 0)) return bien;
    const r = moduloPilar(e.entrada, a, g);
    if (!r.valid) {
      pendiente(`el módulo no admite la entrada: ${r.error ?? "sin motivo"}`, d, extremo);
      return false;
    }
    if (!soloCortante) {
      llamadas++;
      // Las reglas de los cercos del centro, abajo, con su separación; las de una estación interior, las de su zona
      const propia = extremo !== "centro" && d.s === undefined;
      if (propia) conReglas.add(extremo);
      anotar(propia ? conZonaDensa(r.checks) : r.checks.filter((f) => !deCercos(f)), d, extremo);
    }
    // En circular, el momento total es el resultante
    if (geo.sectionType === "circular") longitudinal(r.M_res ?? 0, 0);
    else longitudinal(r.MEd_tot_y, r.MEd_tot_z);
    return bien;
  };
  // Las reglas que no dependen de la demanda, con la primera: los cercos interiores y (D1) las de la NCSE-02
  if (!("motivo" in geo)) {
    const primera = [["base", t.base], ["cabeza", t.cabeza], ...(t.centro ? [["centro", t.centro] as const] : [])] as const;
    const con = primera.find(([, x]) => x.demandas.length);
    const d0 = con?.[1].demandas[0] ?? t.interior?.[0];
    if (d0) {
      const m = medidasPilar(geo);
      anotar(filasInteriores(m, total), d0, con?.[0] ?? "base");
      if (t.sismo) anotar(filasSismoPilar(t.sismo, m, total, total.recubrimiento), d0, con?.[0] ?? "base");
      if (t.sismo) for (const x of ["base", "cabeza"] as const) anotar(filasSismoCercosPilar(t.sismo, m, total, cercosEnPilar(total, x)), d0, x);
    }
  }
  recorrido: for (const [extremo, ext] of [["base", t.base], ...(t.centro ? [["centro", t.centro] as const] : []), ["cabeza", t.cabeza]] as const) {
    // La sección, con los cercos de su zona
    const a: ArmadoPilar = { ...total, cercos: cercosEnPilar(total, extremo) };
    // Un extremo ya comprobado con esta misma sección: sus filas, como si se recorrieran sus demandas
    const guardable = extremo !== "centro" && !("motivo" in geo) && ext.demandas.length > 0;
    const clave = guardable ? claveSeccion(a) : "";
    const previo = guardable ? PARCIALES.get(t)?.[extremo] : undefined;
    if (previo && previo.clave === clave && !(hastaFallo && (falla || previo.filas.some((f) => f.estado === "fail")))) {
      for (const f of previo.filas) {
        if (f.estado === "fail") falla = true;
        if (esPeor(filas.get(f.id), f)) filas.set(f.id, f);
      }
      llamadas += previo.llamadas;
      conReglas.add(extremo);
      continue;
    }
    // En el centro, lo del módulo se guarda sin la separación de sus cercos (al proponer se prueban varias)
    const claveCentro = extremo === "centro" ? claveSeccion({ ...a, cercos: { ...a.cercos, separacion: 0 } }) : "";
    const centro = extremo === "centro" ? CENTROS.get(t) : undefined;
    const hecho = centro?.clave === claveCentro ? centro : undefined;
    propias = guardable || extremo === "centro" ? new Map() : null;
    const antes = llamadas;
    let entero = true;
    if (hecho) {
      for (const f of hecho.filas) {
        if (f.estado === "fail") falla = true;
        if (esPeor(filas.get(f.id), f)) filas.set(f.id, f);
      }
      llamadas += hecho.llamadas;
    }
    for (const d of ext.demandas) {
      if (hastaFallo && falla) break recorrido;
      if (!demanda(d, a, extremo, [a], !!hecho)) entero = false;
    }
    // (si se cortó en un fallo, `break recorrido` no llega aquí: sólo se guarda un extremo entero)
    if (entero && propias && guardable) {
      const guardados = PARCIALES.get(t) ?? {};
      guardados[extremo] = { clave, filas: [...propias.values()], llamadas: llamadas - antes };
      PARCIALES.set(t, guardados);
    } else if (entero && propias && !hecho) CENTROS.set(t, { clave: claveCentro, filas: [...propias.values()], llamadas: llamadas - antes });
    propias = null;
  }
  // F22: las estaciones interiores de un tramo con cargas a lo largo
  if (t.interior?.length && !(hastaFallo && falla) && !("motivo" in geo)) {
    const z = zonasDe(t, geo, total);
    for (const d of t.interior) {
      if (hastaFallo && falla) break;
      const extremo = zonaEn(z, d.s!);
      demanda(d, { ...total, cercos: cercosEnPilar(total, extremo) }, extremo, zonasCerca(z, d.s!).map((x) => ({ ...total, cercos: cercosEnPilar(total, x) })));
    }
  }
  // Una sección sin la llamada al módulo (sólo tracciona): las reglas de sus cercos, con los de su zona
  if (!(hastaFallo && falla) && !("motivo" in geo))
    for (const [extremo, ext] of [["base", t.base], ...(t.centro ? [["centro", t.centro] as const] : []), ["cabeza", t.cabeza]] as const) {
      if (conReglas.has(extremo) || !ext.demandas.length) continue;
      const aSec: ArmadoPilar = { ...total, cercos: cercosEnPilar(total, extremo) };
      // Como la de la envolvente N–M, no cuenta en `llamadas` (las de las demandas)
      const r = moduloSinNotas(entradaModulo({ ...geo, L: t.longitudLibre, beta: 1, Nd: ND_MINIMO, MEdy: 0, MEdz: 0 }, aSec));
      if (!r.valid) continue;
      anotar(conZonaDensa(r.checks).filter((f) => deCercos(f) && (extremo !== "centro" || f.id !== "stirrup-densification")), ext.demandas[0]!, extremo);
    }
  // Un pilar que sólo tracciona: las reglas de armado, de la llamada con la compresión mínima
  if (traccionada)
    anotar(
      traccionada.env.filas.filter((f) => !informativa(f) && f.id !== "stirrup-densification"),
      traccionada.d,
      traccionada.extremo,
      true,
    );
  const lista = [...filas.values()];
  if (lista.length === 0 && pendientes.size === 0) pendiente("el tramo no tiene demandas: sin combinaciones de ELU no hay comprobación");
  const aprovechamiento = lista.reduce((m, f) => Math.max(m, f.aprovechamiento), 0);
  return {
    planta: t.planta,
    plantaBase: t.plantaBase,
    seccion: t.seccion.id,
    filas: lista,
    aprovechamiento,
    pendientes: [...pendientes.values()],
    cumple: pendientes.size === 0 && lista.every((f) => f.estado !== "fail"),
    llamadas,
  };
}

/** Comprueba un pilar: `armado` da el de cada tramo (con su índice en `tramos`). */
export function comprobarPilar(d: DemandasPilar, armado: (t: DemandasTramo, i: number) => ArmadoPilar): ComprobacionPilar {
  const tramos = d.tramos.map((t, i) => comprobarTramo(t, armado(t, i), d.betaUno));
  return { pilar: d.pilar, betaUno: d.betaUno, cumple: tramos.every((t) => t.cumple), tramos };
}
