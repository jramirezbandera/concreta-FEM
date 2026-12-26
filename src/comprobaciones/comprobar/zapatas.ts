/**
 * Fase CO5 (`docs/fem3d/comprobaciones.md` §8.9): comprobar la zapata aislada de un pilar con sus
 * dimensiones y sus parrillas.
 *
 * El juez es el módulo de zapatas de Concreta (`calcIsolatedFooting`, copiado sin tocar en
 * `../concreta/`): la presión sobre el área equivalente frente a la tensión admisible (DB SE-C
 * 4.3.1.3), con la distribución trapecial, bitriangular o de contacto parcial; el vuelco (FS ≥ 2) y el
 * deslizamiento (FS ≥ 1,5) con acciones características; y, con las de cálculo, la flexión o la biela
 * y tirante (rígida si el vuelo no pasa de 2h), el cortante a un canto útil, el punzonamiento en los
 * perímetros dentro de 2d, los anclajes, las cuantías y la parrilla superior si hay despegue. Toma un
 * juego de esfuerzos y un γ global; lo que le falta va aquí:
 *
 *  - **Dos llamadas por terna,** cada una con sus filas (las demás se tiran): una con la carga
 *    característica de una combinación GEO o GEO-SIS para el terreno (presión, vuelco y, con la H de la
 *    combinación, el deslizamiento: `filaDeslizamiento`); y una con la de cálculo de una combinación de
 *    ELU (ELU-PT, ELU-ACC, ELU-SIS) para el armado, sin mayorar (γ = 1). Las dos van sin cortante: su
 *    momento en la cara inferior (H·h) ya está en la carga con su sentido, y el módulo, que no lo
 *    conoce, probaría los dos.
 *  - **La posición.** El módulo tiene el lindero de una medianera en x = −B/2 y la esquina en (−B/2,
 *    −L/2). Una zapata con otros linderos se le da girada o reflejada para que caigan ahí (con un
 *    lindero según y, con x e y cambiados), y sus filas vuelven a los ejes de la zapata.
 *  - **Las vigas centradoras:** la luz es la distancia del eje del pilar al del pilar al que va,
 *    proyectada en la dirección perpendicular al lindero; si esa dirección y la de la viga se separan
 *    más de `ANGULO_CENTRADORA`, pendiente. La descarga al pilar interior no se descuenta de su zapata
 *    (del lado seguro en la presión) y la viga no se comprueba: sus esfuerzos van como información.
 *  - **Un pilar circular** de diámetro D se le da como uno cuadrado de lado π·D/4: el perímetro a
 *    cualquier distancia es el del círculo (el del punzonamiento, exacto), y su cara queda más cerca
 *    del centro que la del círculo (la flexión de los vuelos, del lado seguro).
 *  - **Las tierras:** la profundidad del módulo es Df = h + las tierras sobre la zapata.
 *
 *  - **R5 (`../terrenoSituacion.ts`):** en GEO-SIS, el vuelco y el deslizamiento del módulo con los
 *    coeficientes de la situación extraordinaria (F14); y el par alrededor de la vertical del pilar, con
 *    H, frente al rozamiento de la base (F19, fila `deslizamiento-giro`).
 *
 * Lo que no se comprueba no sale nunca como «cumple»: va a `pendientes`. El pilar que tira de la
 * zapata (N ≤ 0 en una combinación) también: el módulo sólo conoce la compresión.
 */
import { isolatedFootingDefaults, type IsolatedFootingInputs, type TipoZapata } from "../concreta/data/defaults.ts";
import { calcIsolatedFooting, posicionPilar, vigasActivas, type IsolatedFootingResult } from "../concreta/lib/calculations/isolatedFooting.ts";
import { toStatus, type CheckRow, type CheckStatus } from "../concreta/lib/calculations/types.ts";
import { DATOS_ARMADO, tipoZapata, type DatosArmado, type ParrillaZapata, type Zapata } from "../armado.ts";
import type { CargaZapata, DemandasZapata, EscalarCombinado } from "../demandas/zapatas.ts";
import { limiteDe, valorDe } from "../cifras.ts";
import { deslizamientoGiro, filaDeslizamiento, filasTerrenoSituacion } from "../terrenoSituacion.ts";
import { dentroDeZapata, type CargasCentradora, type DentroZapata, type EsfuerzoCentradora } from "../dentroZapata.ts";

export type { EsfuerzoCentradora } from "../dentroZapata.ts";

/** Una viga centradora que se separa más que esto (grados) de la perpendicular al lindero no se le da al módulo. */
export const ANGULO_CENTRADORA = 15;
/** Sin compresión (N ≤ 0), el pilar tira de la zapata: el módulo no lo comprueba. */
export const N_MINIMO = 0;
/** kN/m³: el peso del hormigón de la zapata (A3-5: si se levanta). */
const PESO_HORMIGON = 25;

/** Lo que hay que cambiar si una fila falla: el tamaño en planta, el canto o una parrilla. */
export type GrupoZapata = "planta" | "canto" | "inferior-x" | "inferior-y" | "superior-x" | "superior-y";

export interface FilaZapata {
  /** El del módulo, en los ejes de la zapata (`bearing`, `overturn-x`, `flexion-y`…). */
  id: string;
  descripcion: string;
  articulo: string;
  /** El del módulo; infinito si falla sin cociente. */
  aprovechamiento: number;
  estado: CheckStatus;
  comb?: string;
  grupo: GrupoZapata;
  valor?: string;
  limite?: string;
  /** Un aviso del módulo que no es un incumplimiento (la excentricidad de más de un tercio del lado, el anclaje con patilla). */
  informativa?: true;
}

/** Los datos de la zapata que no son suyos: el hormigón, el acero, el recubrimiento y el terreno. */
export interface DatosZapata {
  /** MPa. */
  fck: number;
  fyk: number;
  /** mm, hasta la cara de la barra. */
  recubrimiento: number;
  /** kPa; sin ella, el terreno no se comprueba. */
  tensionAdmisible?: number;
  /** En GEO-SIS, kPa. */
  tensionAdmisibleSismo?: number;
  /** kN/m³. */
  pesoEspecifico: number;
  rozamiento: number;
  /** m sobre la zapata. */
  tierras: number;
  /** Al proponer: sólo zapatas rígidas (vuelo ≤ 2h). Sin él, sí (`DATOS_ARMADO.zapatasRigidas`). */
  rigidas?: boolean;
  /** Al proponer: los cantos entre los que se elige, m, de menor a mayor. Sin él, los de la tabla. */
  cantos?: readonly number[];
  /** Fase ZC: el módulo de balasto del terreno, kN/m³ (la rigidez de una combinada frente a él); sin él, 120·σadm. */
  balasto?: number;
}

/** Una viga centradora: el pilar al que va y su luz (m) proyectada; y, como información, lo más que lleva en ELU. */
export interface CentradoraZapata {
  pilar: string;
  /** En los ejes de la zapata. */
  direccion: "x" | "y";
  luz: number;
  /** El ángulo con la perpendicular al lindero, grados. */
  angulo: number;
  /**
   * A3-10: m, lo que el pilar interior se aparta de la perpendicular al lindero (en los ejes del
   * módulo, con su signo). La fuerza de la viga, a ese brazo, da a la zapata un momento de lado.
   */
  desvio?: number;
  /** De cálculo: cortante y momento en la cara interior de la zapata, kN y kN·m, y su combinación. */
  Vd?: number;
  Md?: number;
  comb?: string;
  /** m: del eje del pilar a la cara interior de la zapata (donde se da el momento). */
  dCara?: number;
  /**
   * A3-5: por qué sus esfuerzos no son la envolvente de todas las combinaciones de ELU (una en la que
   * el pilar tira de la zapata, o que el módulo rechaza, no llega a dar los suyos): la viga no se da
   * por comprobada.
   */
  incompleta?: string;
  /**
   * CO5-j, para comprobar la viga: de las combinaciones de ELU, el mayor momento en la cara interior
   * de la zapata que tracciona la cara superior de la viga (la viga levanta el pilar interior) y el que
   * tracciona la inferior, con su cortante; los de las combinaciones sísmicas aparte (van con el axil
   * de atado); y los de la ELS cuasipermanente (fisuración).
   */
  superior?: EsfuerzoCentradora;
  inferior?: EsfuerzoCentradora;
  superiorSismo?: EsfuerzoCentradora;
  inferiorSismo?: EsfuerzoCentradora;
  cpSuperior?: EsfuerzoCentradora;
  cpInferior?: EsfuerzoCentradora;
  /** Los mayores dentro de la zapata, entre la cara del pilar y la suya (`dentroZapata.ts`): los del arranque de la viga. */
  dentro?: DentroZapata;
  /**
   * La descarga al pilar interior por combinación, kN: [mínima, máxima]; positiva lo levanta, negativa
   * lo carga. `geo`, con acciones características (el terreno); `elu`, de cálculo (el armado).
   */
  descarga?: { geo: Record<string, [number, number]>; elu: Record<string, [number, number]> };
}

/** El otro pilar de una viga centradora: su eje en planta, m. */
export interface OtroPilar {
  id: string;
  punto: readonly [number, number];
}

export interface ComprobacionZapata {
  pilar: string;
  tipo: TipoZapata;
  cumple: boolean;
  filas: FilaZapata[];
  /** Lo que no se comprueba; `arranque`, una combinación en la que el pilar tira de la zapata (las demás sí se comprueban). */
  pendientes: { motivo: string; comb?: string; arranque?: true }[];
  /** De la combinación de mayor presión: la presión sobre el área equivalente y la máxima (kPa), y la distribución. */
  presion?: { qb: number; sigmaMax: number; sigmaMin: number; distribucion: IsolatedFootingResult["distributionType"]; fraccionApoyada: number; tensionAdmisible: number; comb: string };
  /** Rígida (vuelo ≤ 2h): biela y tirante; flexible: flexión, cortante. De la combinación de ELU que manda. */
  rigida?: boolean;
  centradoras: CentradoraZapata[];
  /**
   * Información: lo que pide la carga a la parrilla inferior en cada dirección de la zapata, antes de
   * la cuantía mínima (las filas de armado dan la mayor de las dos). De las direcciones que se
   * comprueban (las de una viga centradora no).
   */
  armaduraCarga?: { x?: ArmaduraCarga; y?: ArmaduraCarga };
  llamadas: number;
  /** La terna que tumbó la comprobación: con ella empieza la siguiente (al proponer). */
  primera?: { grupo: "geo" | "elu"; i: number };
}

/** mm²/m: la mayor que pide la carga en las combinaciones de ELU (infinita, sección sobrearmada), con su combinación; y la cuantía mínima. */
export interface ArmaduraCarga {
  carga: number;
  comb: string;
  minima: number;
}

export interface OpcionesComprobarZapata {
  /** Cortar en la primera fila que falla (al proponer). */
  parar?: boolean;
  /** Empezar por esta terna. */
  primero?: { grupo: "geo" | "elu"; i: number };
  /** JU4: aquí se apunta de qué sale cada fila (por su id): la entrada del módulo y la carga (la justificación). */
  ver?: Map<string, OrigenFilaZapata>;
}

/** JU4: la llamada al módulo que da una fila y la carga del pilar de la que sale. */
export interface OrigenFilaZapata {
  entrada: IsolatedFootingInputs;
  carga: CargaZapata;
}

/** Una zapata con dimensiones y parrilla inferior: la que se puede comprobar. */
export type ZapataCompleta = Zapata & { B: number; L: number; h: number; inferior: ParrillaZapata };

export const completa = (z: Zapata | undefined): z is ZapataCompleta => !!z && z.B !== undefined && z.L !== undefined && z.h !== undefined && !!z.inferior;

/**
 * Los datos de la zapata: el hormigón (el suyo, el de la obra o HA-25), el acero y el recubrimiento
 * de la obra, y el terreno.
 */
export function datosZapata(fck: number, armado: DatosArmado | undefined, terreno: { tensionAdmisible?: number; tensionAdmisibleSismo?: number; pesoEspecifico?: number; rozamiento?: number; tierras?: number; balasto?: number } | undefined, tierras?: number): DatosZapata {
  return {
    fck,
    fyk: armado?.fyk ?? DATOS_ARMADO.fyk,
    recubrimiento: armado?.recubrimientoZapatas ?? DATOS_ARMADO.recubrimientoZapatas,
    ...(terreno?.tensionAdmisible !== undefined ? { tensionAdmisible: terreno.tensionAdmisible } : {}),
    ...(terreno?.tensionAdmisibleSismo !== undefined ? { tensionAdmisibleSismo: terreno.tensionAdmisibleSismo } : {}),
    pesoEspecifico: terreno?.pesoEspecifico ?? 18,
    rozamiento: terreno?.rozamiento ?? 0.5,
    tierras: tierras ?? terreno?.tierras ?? 0,
    rigidas: armado?.zapatasRigidas ?? DATOS_ARMADO.zapatasRigidas,
    ...(terreno?.balasto !== undefined ? { balasto: terreno.balasto } : {}),
  };
}

/**
 * Cómo se le da la zapata al módulo: sus ejes (u, v) son los de la zapata (x, y), cambiados si
 * `cambia`, y con el signo `su`, `sv`: u = su·x (o su·y), v = sv·y (o sv·x).
 */
export interface Orientacion {
  tipo: TipoZapata;
  cambia: boolean;
  su: 1 | -1;
  sv: 1 | -1;
}

export function orientacion(z: Zapata): Orientacion {
  const ls = z.linderos ?? [];
  const tipo = tipoZapata(z);
  if (tipo === "centrada") return { tipo, cambia: false, su: 1, sv: 1 };
  // El lindero del módulo está en −u: una cara «+» va a −u con su = −1
  const signo = (l: string): 1 | -1 => (l[0] === "+" ? -1 : 1);
  if (tipo === "medianera") {
    const l = ls[0]!;
    return l[1] === "x" ? { tipo, cambia: false, su: signo(l), sv: 1 } : { tipo, cambia: true, su: signo(l), sv: 1 };
  }
  const lx = ls.find((l) => l[1] === "x")!;
  const ly = ls.find((l) => l[1] === "y")!;
  return { tipo, cambia: false, su: signo(lx), sv: signo(ly) };
}

/** Un vector (x, y) de la zapata en los ejes del módulo. */
const aModulo = (o: Orientacion, x: number, y: number): [number, number] => (o.cambia ? [o.su * y, o.sv * x] : [o.su * x, o.sv * y]);

/** Un id o un texto del módulo en los ejes de la zapata: con los ejes cambiados, x por y. */
function aZapata(o: Orientacion, t: string): string {
  if (!o.cambia) return t;
  return t.replace(/-([xy])\b/g, (_, e: string) => `-${e === "x" ? "y" : "x"}`).replace(/dir\. ([xy])\b/g, (_, e: string) => `dir. ${e === "x" ? "y" : "x"}`);
}

/** Las filas de cada llamada. */
const FILAS_TERRENO = new Set(["bearing", "excentricidad-x", "excentricidad-y", "overturn-x", "overturn-y"]);
const FILA_DESLIZAMIENTO = "sliding";
/** R5 (F19): el deslizamiento con el par alrededor de la vertical (`../terrenoSituacion.ts`). */
export const FILA_GIRO = "deslizamiento-giro";
/** Un par alrededor de la vertical menor que esto (kN·m) no da fila: es ruido del cálculo. */
export const MZ_MINIMO = 0.01;

/** El grupo de una fila (en los ejes de la zapata). */
function grupoDe(id: string, r: CheckRow): GrupoZapata {
  if (FILAS_TERRENO.has(id) || id === FILA_DESLIZAMIENTO || id === FILA_GIRO || /^(bearing|overturn|excentricidad)/.test(id)) return "planta";
  if (/^punzonamiento|^cortante-/.test(id)) return "canto";
  // Sobrearmada: no la arregla una parrilla
  if (/^(flexion|biela-tirante)-/.test(id) && r.value === "∞") return "canto";
  const d = id.endsWith("-y") ? "y" : "x";
  if (/^(armado-sup|traccion-sup|separacion-sup)-/.test(id)) return `superior-${d}`;
  return `inferior-${d}`;
}

export { limiteDe, valorDe };

/** Lo que va igual en las tres llamadas: la geometría, los materiales, el terreno y la armadura, en los ejes del módulo. */
export function entradaBase(D: DemandasZapata, z: ZapataCompleta, d: DatosZapata, o: Orientacion, vigas: { x?: number; y?: number }): IsolatedFootingInputs {
  const [cx, cy] = D.circular ? [(Math.PI * D.cx) / 4, (Math.PI * D.cx) / 4] : [D.cx, D.cy];
  const [B, L] = o.cambia ? [z.L, z.B] : [z.B, z.L];
  const [bc, hc] = o.cambia ? [cy, cx] : [cx, cy];
  const inf = o.cambia ? { x: z.inferior.y, y: z.inferior.x } : z.inferior;
  const sup = z.superior && (o.cambia ? { x: z.superior.y, y: z.superior.x } : z.superior);
  return {
    ...isolatedFootingDefaults,
    title: "",
    B,
    L,
    h: z.h,
    bc,
    hc,
    Df: z.h + d.tierras,
    cover: d.recubrimiento,
    // Sin la tensión admisible, las filas del terreno no se toman
    sigma_adm: d.tensionAdmisible ?? 1,
    loadsAreFactored: false,
    loadFactor: 1,
    N: 0,
    Mx: 0,
    My: 0,
    Hx: 0,
    Hy: 0,
    fck: d.fck,
    fyk: d.fyk,
    phi_x: inf.x.diametro,
    s_x: inf.x.separacion,
    phi_y: inf.y.diametro,
    s_y: inf.y.separacion,
    gamma_soil_kN_m3: d.pesoEspecifico,
    mu_friction: d.rozamiento,
    tipo: o.tipo,
    vigaX: vigas.x !== undefined,
    luzX: vigas.x ?? isolatedFootingDefaults.luzX,
    vigaY: vigas.y !== undefined,
    luzY: vigas.y ?? isolatedFootingDefaults.luzY,
    supLleva: !!sup,
    phi_sup_x: sup?.x.diametro ?? isolatedFootingDefaults.phi_sup_x,
    s_sup_x: sup?.x.separacion ?? isolatedFootingDefaults.s_sup_x,
    phi_sup_y: sup?.y.diametro ?? isolatedFootingDefaults.phi_sup_y,
    s_sup_y: sup?.y.separacion ?? isolatedFootingDefaults.s_sup_y,
  };
}

/** Una carga en los ejes del módulo: N, y Mx y My con su convenio (la excentricidad de la resultante es M/N, ey con Mx y ex con My). */
export function cargaModulo(c: CargaZapata, o: Orientacion): { N: number; Mx: number; My: number; H: number } {
  // En los ejes de la zapata: ex = My/N, ey = −Mx/N
  const [eu, ev] = aModulo(o, c.My, -c.Mx);
  return { N: c.N, Mx: ev, My: eu, H: Math.hypot(c.Hx, c.Hy) };
}

/** Las vigas centradoras de una zapata, en los ejes del módulo; o por qué no se le pueden dar. */
export function centradorasDe(D: DemandasZapata, z: Zapata, o: Orientacion, otros: readonly OtroPilar[]): { vigas: { x?: number; y?: number }; desvios: { x?: number; y?: number }; lista: CentradoraZapata[]; pendientes: string[] } {
  const vigas: { x?: number; y?: number } = {};
  const desvios: { x?: number; y?: number } = {};
  const lista: CentradoraZapata[] = [];
  const pendientes: string[] = [];
  const t = (D.giro * Math.PI) / 180;
  const [c, s] = [Math.cos(t), Math.sin(t)];
  for (const id of z.centradoras ?? []) {
    const p = otros.find((x) => x.id === id);
    if (!p) {
      pendientes.push(`la viga centradora va a ${id}, que no tiene posición`);
      continue;
    }
    const [gx, gy] = [p.punto[0] - D.punto[0], p.punto[1] - D.punto[1]];
    const [dx, dy] = [c * gx + s * gy, -s * gx + c * gy];
    const [du, dv] = aModulo(o, dx, dy);
    // La viga del módulo según u va hacia +u (el interior de una medianera o de una esquina); según v, sólo en esquina
    const enU = du > 0 && (o.tipo === "medianera" || o.tipo === "esquina");
    const enV = dv > 0 && o.tipo === "esquina";
    const angU = enU ? (Math.atan2(Math.abs(dv), du) * 180) / Math.PI : Infinity;
    const angV = enV ? (Math.atan2(Math.abs(du), dv) * 180) / Math.PI : Infinity;
    const porU = angU <= angV;
    const ang = porU ? angU : angV;
    if (!(ang <= ANGULO_CENTRADORA)) {
      pendientes.push(`la viga centradora a ${id} no va hacia el interior en perpendicular a un lindero (se separa ${Number.isFinite(ang) ? `${ang.toFixed(0)}°` : "más de 90°"})`);
      continue;
    }
    const k = porU ? "x" : "y";
    if (vigas[k] !== undefined) {
      pendientes.push(`hay dos vigas centradoras en la misma dirección (la de ${id} sobra)`);
      continue;
    }
    vigas[k] = porU ? du : dv;
    const desvio = porU ? dv : du;
    if (Math.abs(desvio) > DESVIO_NULO) desvios[k] = desvio;
    // Su dirección en los ejes de la zapata: la que va a u (o a v) en el módulo
    const direccion: "x" | "y" = (porU ? !o.cambia : o.cambia) ? "x" : "y";
    lista.push({ pilar: id, direccion, luz: porU ? du : dv, angulo: ang, ...(desvios[k] !== undefined ? { desvio } : {}) });
  }
  return { vigas, desvios, lista, pendientes };
}

/** m: un desvío menor no cambia nada (la viga en perpendicular, con el redondeo de las coordenadas). */
const DESVIO_NULO = 1e-6;

/**
 * A3-10: el equilibrio del módulo (`descargasPorCaso`) con las vigas oblicuas. La fuerza de la viga
 * según u (a, la descarga del módulo) actúa en (ℓx, dvx) desde el pilar, y la de la viga según v (b), en
 * (duy, ℓy): además de su momento en su plano tiene uno de lado, a·dvx en Mx y b·duy en My, que el
 * módulo no ve (sólo recibe ℓx y ℓy). Con R la reacción del terreno en el centro de la zapata:
 *   R − a − b = N,  −ex0·R + ℓx·a + duy·b = −My,  −ey0·R + dvx·a + ℓy·b = −Mx
 * (sin viga en un eje, su incógnita es 0). La carga que se le da al módulo lleva esos momentos de lado
 * sumados: con ella, el módulo da la misma descarga y la presión de la estática de verdad. Sin desvíos,
 * la carga tal cual (los mismos bits).
 */
export function fuerzasOblicuas(m: { N: number; Mx: number; My: number }, ex0: number, ey0: number, luz: { x?: number; y?: number }, desvios: { x?: number; y?: number }): { a: number; b: number; Mx: number; My: number } | null {
  if (desvios.x === undefined && desvios.y === undefined) return null;
  const [lx, ly, dvx, duy] = [luz.x, luz.y, desvios.x ?? 0, desvios.y ?? 0];
  // Filas: [R, a, b | rhs]
  const A = [
    [1, -1, -1, m.N],
    lx !== undefined ? [-ex0, lx, duy, -m.My] : [0, 1, 0, 0],
    ly !== undefined ? [-ey0, dvx, ly, -m.Mx] : [0, 0, 1, 0],
  ];
  const det = (M: number[][], c?: number) => {
    const g = (i: number, j: number) => (j === c ? M[i]![3]! : M[i]![j]!);
    return g(0, 0) * (g(1, 1) * g(2, 2) - g(1, 2) * g(2, 1)) - g(0, 1) * (g(1, 0) * g(2, 2) - g(1, 2) * g(2, 0)) + g(0, 2) * (g(1, 0) * g(2, 1) - g(1, 1) * g(2, 0));
  };
  const D0 = det(A);
  if (!(Math.abs(D0) > 1e-12)) return null;
  const a = det(A, 1) / D0;
  const b = det(A, 2) / D0;
  return { a, b, Mx: m.Mx + a * dvx, My: m.My + b * duy };
}

/**
 * CO5-j6: lo que descarga cada viga centradora de una zapata en su pilar interior, por caso base (kN;
 * positivo lo levanta), por el pilar al que va. Son las cuentas del equilibrio del módulo
 * (`equilibrio` de `isolatedFooting.ts`, que no se exporta): R = (N − My/ℓx − Mx/ℓy)/(1 − ex0/ℓx −
 * ey0/ℓy), ΔNx = (R·ex0 − My)/ℓx y ΔNy = (R·ey0 − Mx)/ℓy, con la carga del pilar en los ejes del módulo
 * (`cargaModulo`). Es lineal en (N, Mx, My) y sin término constante (no lleva el peso de la zapata):
 * la descarga de una combinación es la combinación de las de sus casos base, y la de varias vigas en
 * un pilar, su suma caso a caso, que se combina con las cargas de ese pilar (`conDescargas`). Contrastada
 * con el `dN` del módulo en `vigasAtado.test.ts`. Null si las demandas no tienen casos base o si la
 * zapata no se le puede dar al módulo (sus pendientes lo dicen).
 */
export function descargasPorCaso(D: DemandasZapata, z: ZapataCompleta, d: DatosZapata, otros: readonly OtroPilar[]): Map<string, Float64Array> | null {
  return equilibrioPorCaso(D, z, d, otros)?.descargas ?? null;
}

/** El equilibrio de la zapata con sus vigas centradoras por caso base: lo que descarga cada una en su pilar interior y, para lo que lleva dentro de la zapata, la reacción del terreno y los momentos del pilar que toma cada eje del módulo. */
function equilibrioPorCaso(D: DemandasZapata, z: ZapataCompleta, d: DatosZapata, otros: readonly OtroPilar[]): { descargas: Map<string, Float64Array>; R: Float64Array; momento: { x: Float64Array; y: Float64Array } } | null {
  if (!D.porCaso || D.cx <= 0 || D.cy <= 0) return null;
  const o = orientacion(z);
  const cen = centradorasDe(D, z, o, otros);
  if (cen.pendientes.length || !cen.lista.length) return null;
  const e0 = entradaBase(D, z, d, o, cen.vigas);
  const { cx, cy } = posicionPilar(e0);
  const vigas = vigasActivas(e0);
  const [luzX, luzY] = [e0.luzX ?? 0, e0.luzY ?? 0];
  const [ex0, ey0] = [-cx, -cy];
  const den = 1 - (vigas.x ? ex0 / luzX : 0) - (vigas.y ? ey0 / luzY : 0);
  const v = D.porCaso(z.h);
  const nb = v.length / 6;
  const r = new Map<string, Float64Array>();
  const de = (k: "x" | "y") => cen.lista.find((y) => (o.cambia ? (k === "x" ? "y" : "x") : k) === y.direccion);
  const [px, py] = [vigas.x ? de("x") : undefined, vigas.y ? de("y") : undefined];
  const [dx, dy] = [px ? new Float64Array(nb) : null, py ? new Float64Array(nb) : null];
  const reaccion = new Float64Array(nb);
  const momento = { x: new Float64Array(nb), y: new Float64Array(nb) };
  for (let k = 0; k < nb; k++) {
    const m = cargaModulo({ comb: "", situacion: "GEO", Hx: v[6 * k]!, Hy: v[6 * k + 1]!, N: v[6 * k + 2]!, Mx: v[6 * k + 3]!, My: v[6 * k + 4]! }, o);
    const ob = fuerzasOblicuas(m, ex0, ey0, { ...(vigas.x ? { x: luzX } : {}), ...(vigas.y ? { y: luzY } : {}) }, cen.desvios);
    if (ob) {
      if (dx) dx[k] = ob.a;
      if (dy) dy[k] = ob.b;
      [reaccion[k], momento.x[k], momento.y[k]] = [m.N + ob.a + ob.b, ob.My, ob.Mx];
      continue;
    }
    const R = (m.N - (vigas.x ? m.My / luzX : 0) - (vigas.y ? m.Mx / luzY : 0)) / den;
    if (dx) dx[k] = (R * ex0 - m.My) / luzX;
    if (dy) dy[k] = (R * ey0 - m.Mx) / luzY;
    [reaccion[k], momento.x[k], momento.y[k]] = [R, m.My, m.Mx];
  }
  if (px && dx) r.set(px.pilar, dx);
  if (py && dy) r.set(py.pilar, dy);
  return { descargas: r, R: reaccion, momento };
}

const reducidas = new WeakMap<object, Map<string, { geo: CargaZapata[]; elu: CargaZapata[] }>>();

/**
 * Lo que el módulo da al terreno (la presión, la excentricidad, el vuelco y el deslizamiento) no
 * depende de las parrillas: sale de las dimensiones, el pilar, las cargas y el terreno. Al proponer,
 * las zapatas que sólo cambian de parrilla repiten esas llamadas (más de la mitad de las de una
 * comprobación entera); aquí se guardan por pilar, con la entrada sin las parrillas, sólo de lo que
 * se toma de ellas. Sólo cuando las parrillas no pueden hacer que el módulo la rechace (sus
 * diámetros y separaciones, y el canto útil), así que da lo mismo que llamarlo.
 */
interface Terreno {
  checks: CheckRow[];
  qb: number;
  /** R5 (F19): μ·V y el área equivalente, para el deslizamiento con el giro. */
  Rd: number;
  Beq: number;
  Leq: number;
  sigma_max: number;
  sigma_min: number;
  distributionType: IsolatedFootingResult["distributionType"];
  loaded_area_fraction: number;
  /** CO5-j: la descarga de las vigas centradoras (x e y del módulo), kN con su signo. */
  dN: [number | null, number | null];
}
const terrenos = new WeakMap<DemandasZapata, Map<string, Map<string, Terreno>>>();
const PARRILLAS = new Set(["phi_x", "s_x", "phi_y", "s_y", "supLleva", "phi_sup_x", "s_sup_x", "phi_sup_y", "s_sup_y"]);
/** Lo que cambia de una llamada del terreno a otra con la misma zapata: la terna y la tensión admisible. */
const VARIAN = new Set(["sigma_adm", "N", "Mx", "My"]);
const texto = (v: unknown) => (typeof v === "number" && Object.is(v, -0) ? "-0" : String(v));
/** La zapata, sin sus parrillas: todo lo de la entrada salvo lo que cambia de una terna a otra. */
const claveZapata = (inp: IsolatedFootingInputs): string => {
  let k = "";
  for (const [c, v] of Object.entries(inp)) if (!PARRILLAS.has(c) && !VARIAN.has(c)) k += `${c}=${texto(v)};`;
  return k;
};
const claveTerna = (inp: IsolatedFootingInputs): string => `${texto(inp.sigma_adm)}|${texto(inp.N)}|${texto(inp.Mx)}|${texto(inp.My)}`;
/** Las parrillas no hacen que el módulo la rechace (`calcIsolatedFooting`: sus diámetros, separaciones y cantos útiles). */
const parrillasValidas = (inp: IsolatedFootingInputs): boolean =>
  inp.phi_x > 0 && inp.phi_y > 0 && inp.s_x > 0 && inp.s_y > 0 && (!inp.supLleva || (inp.phi_sup_x > 0 && inp.phi_sup_y > 0 && inp.s_sup_x > 0 && inp.s_sup_y > 0)) && inp.h * 1000 - inp.cover - inp.phi_x / 2 > 0 && inp.h * 1000 - inp.cover - inp.phi_x - inp.phi_y / 2 > 0;

/**
 * Las ternas que cuentan para una zapata: sin las que son la imagen especular de otra. El módulo es
 * simétrico respecto a los ejes de una zapata centrada (sólo cuentan |Mx| y |My|) y, en una de
 * medianera, respecto al perpendicular al lindero (sólo cuenta |Mx| del módulo): dos ternas que sólo
 * difieren en esos signos dan lo mismo, y va una. No se queda con la de mayor |M| de las que difieren
 * en su valor: el módulo no es monótono en la excentricidad (al concentrarse la presión cambia lo que
 * se descuenta bajo el pilar en el punzonamiento), y se perdería la pésima.
 */
export function ternasDe(c: { geo: CargaZapata[]; elu: CargaZapata[] }, o: Orientacion): { geo: CargaZapata[]; elu: CargaZapata[] } {
  let porTipo = reducidas.get(c);
  if (!porTipo) reducidas.set(c, (porTipo = new Map()));
  const k = `${o.tipo}|${o.cambia}|${o.su}|${o.sv}`;
  const hit = porTipo.get(k);
  if (hit) return hit;
  const reducir = (l: CargaZapata[]) => {
    const r: CargaZapata[] = [];
    const vistos = new Set<string>();
    for (const x of l) {
      // Los momentos del módulo: Mx según v y My según u; sin signo, lo simétrico
      const m = cargaModulo(x, o);
      const u = o.tipo === "centrada" ? Math.abs(m.My) : m.My;
      const v = o.tipo === "esquina" ? m.Mx : Math.abs(m.Mx);
      const clave = `${x.comb}|${m.N}|${u}|${v}|${m.H}|${Math.abs(x.Mz ?? 0)}`;
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      r.push(x);
    }
    return r;
  };
  const x = { geo: reducir(c.geo), elu: reducir(c.elu) };
  porTipo.set(k, x);
  return x;
}

/**
 * Comprueba la zapata de un pilar en todas sus combinaciones: de cada fila, la peor, con su
 * combinación. `otros`, los ejes de los pilares a los que van sus vigas centradoras.
 */
export function comprobarZapata(D: DemandasZapata, z: ZapataCompleta, d: DatosZapata, otros: readonly OtroPilar[] = [], op: OpcionesComprobarZapata = {}): ComprobacionZapata {
  const o = orientacion(z);
  const filas = new Map<string, FilaZapata>();
  const pendientes: { motivo: string; comb?: string; arranque?: true }[] = [];
  const pendiente = (motivo: string, comb?: string) => {
    if (!pendientes.some((p) => p.motivo === motivo)) pendientes.push({ motivo, ...(comb ? { comb } : {}) });
  };
  /** La combinación en la que más tira el pilar de la zapata. */
  let tira: { N: number; comb: string } | undefined;
  const cen = centradorasDe(D, z, o, otros);
  for (const m of cen.pendientes) pendiente(m);
  const base: ComprobacionZapata = { pilar: D.pilar, tipo: o.tipo, cumple: false, filas: [], pendientes, centradoras: cen.lista, llamadas: 0 };
  if (D.cx <= 0 || D.cy <= 0) {
    pendiente(`la sección ${D.seccion.id} del pilar no es rectangular, circular ni un perfil de acero`);
    return base;
  }
  if (cen.pendientes.length) return base;
  const e0 = entradaBase(D, z, d, o, cen.vigas);
  // A3-10: con una viga oblicua, los momentos de lado que da su fuerza (y entonces las ternas que son
  // la imagen especular de otra ya no dan lo mismo: van todas)
  const oblicua = cen.desvios.x !== undefined || cen.desvios.y !== undefined;
  const { geo, elu } = oblicua ? D.cargas(z.h) : ternasDe(D.cargas(z.h), o);
  const posPilar = oblicua ? posicionPilar(e0) : null;
  const activas = oblicua ? vigasActivas(e0) : null;
  const delModulo = (c: CargaZapata) => {
    const m = cargaModulo(c, o);
    if (!oblicua) return m;
    const ob = fuerzasOblicuas(m, -posPilar!.cx, -posPilar!.cy, { ...(activas!.x ? { x: e0.luzX } : {}), ...(activas!.y ? { y: e0.luzY } : {}) }, cen.desvios);
    return ob ? { ...m, Mx: ob.Mx, My: ob.My } : m;
  };
  let llamadas = 0;
  let presion: ComprobacionZapata["presion"];
  let rigida: boolean | undefined;
  let peorElu = -Infinity;
  const armaduraCarga: { x?: ArmaduraCarga; y?: ArmaduraCarga } = {};
  let primera: ComprobacionZapata["primera"];
  let parado = false;
  const tomar = (rs: readonly CheckRow[], quiere: (id: string) => boolean, comb: string, terna: { grupo: "geo" | "elu"; i: number }, entrada: IsolatedFootingInputs) => {
    let falla = false;
    for (const r of rs) {
      if (r.status === "neutral" || !quiere(r.id)) continue;
      const id = aZapata(o, r.id);
      const u = Number.isFinite(r.utilization) ? r.utilization : Infinity;
      const f: FilaZapata = { id, descripcion: aZapata(o, r.description), articulo: r.article, aprovechamiento: u, estado: r.status, comb, grupo: grupoDe(id, r), ...(valorDe(r) ? { valor: valorDe(r) } : {}), ...(limiteDe(r) ? { limite: limiteDe(r) } : {}), ...(r.status === "warn" && u >= 1 ? { informativa: true as const } : {}) };
      const prev = filas.get(id);
      const peso = (x: FilaZapata) => (x.estado === "fail" ? 1 : 0);
      if (!prev || peso(f) > peso(prev) || (peso(f) === peso(prev) && f.aprovechamiento > prev.aprovechamiento)) {
        filas.set(id, f);
        op.ver?.set(id, { entrada, carga: (terna.grupo === "geo" ? geo : elu)[terna.i]! });
      }
      if (r.status === "fail") falla = true;
    }
    if (falla && !primera) primera = terna;
    if (falla && op.parar) parado = true;
  };
  const llamar = (inp: IsolatedFootingInputs, comb: string): IsolatedFootingResult | null => {
    llamadas++;
    const r = calcIsolatedFooting(inp);
    if (r.error) {
      pendiente(`el módulo de zapatas no la admite: ${r.error}`, comb);
      return null;
    }
    return r;
  };
  let porZapata = terrenos.get(D);
  if (!porZapata) terrenos.set(D, (porZapata = new Map()));
  const validas = parrillasValidas(e0);
  const kz = validas ? claveZapata(e0) : "";
  let guardados = validas ? porZapata.get(kz) : undefined;
  if (validas && !guardados) porZapata.set(kz, (guardados = new Map()));
  /** La llamada del terreno, o la que ya se hizo con la misma entrada salvo las parrillas. */
  const delTerreno = (inp: IsolatedFootingInputs, comb: string, quiere: (id: string) => boolean): Terreno | null => {
    const k = validas ? claveTerna(inp) : "";
    const hit = validas ? guardados!.get(k) : undefined;
    if (hit) return hit;
    const r = llamar({ ...inp, soloTerreno: true }, comb);
    if (!r) return null;
    const x: Terreno = { checks: r.checks.filter((f) => quiere(f.id)), qb: r.qb, Rd: r.Rd_slide, Beq: r.B_eq, Leq: r.L_eq, sigma_max: r.sigma_max, sigma_min: r.sigma_min, distributionType: r.distributionType, loaded_area_fraction: r.loaded_area_fraction, dN: [r.vigaX?.dN_sls ?? null, r.vigaY?.dN_sls ?? null] };
    if (validas) guardados!.set(k, x);
    return x;
  };
  const terreno = (c: CargaZapata, i: number) => {
    const m = delModulo(c);
    if (!(m.N > N_MINIMO)) return void (tira = !tira || m.N < tira.N ? { N: m.N, comb: c.comb } : tira);
    if (d.tensionAdmisible === undefined) return void pendiente("sin la tensión admisible del terreno (obra.terreno.tensionAdmisible), la presión, el vuelco y el deslizamiento no se comprueban");
    const sigma = c.situacion === "GEO-SIS" ? (d.tensionAdmisibleSismo ?? d.tensionAdmisible) : d.tensionAdmisible;
    const inp = { ...e0, sigma_adm: sigma, N: m.N, Mx: m.Mx, My: m.My };
    const r = delTerreno(inp, c.comb, (id) => FILAS_TERRENO.has(id));
    if (!r) return;
    // R5 (F14): el vuelco con los coeficientes de su situación
    tomar(filasTerrenoSituacion(r.checks, c.situacion), (id) => FILAS_TERRENO.has(id), c.comb, { grupo: "geo", i }, inp);
    if (!presion || r.qb > presion.qb) presion = { qb: r.qb, sigmaMax: r.sigma_max, sigmaMin: r.sigma_min, distribucion: r.distributionType, fraccionApoyada: r.loaded_area_fraction, tensionAdmisible: sigma, comb: c.comb };
    r.dN.forEach((dN, k) => dN !== null && descargar("geo", k === 0 ? "x" : "y", c.comb, dN));
    if (parado) return;
    // R5 (F19): el par alrededor de la vertical, con H, por el rozamiento de la base
    const Mz = Math.abs(c.Mz ?? 0);
    if (Mz > MZ_MINIMO) {
      const g = deslizamientoGiro(m.H, Mz, r.Rd, r.Beq, r.Leq, c.situacion);
      const u = g.aprovechamiento;
      tomar([{ id: FILA_GIRO, description: "Deslizamiento con el par alrededor de la vertical (rozamiento de la base)", value: g.valor, limit: g.limite, utilization: u, status: Number.isFinite(u) ? toStatus(u) : "fail", article: "CTE DB-SE-C 4.2.2.1.2 (tabla 2.1)" }], () => true, c.comb, { grupo: "geo", i }, inp);
    }
    if (parado || !(m.H > 0)) return;
    // R5 (F14): γR de su situación
    tomar(filasTerrenoSituacion([filaDeslizamiento(m.H, r.Rd)], c.situacion), (id) => id === FILA_DESLIZAMIENTO, c.comb, { grupo: "geo", i }, inp);
  };
  const armado = (c: CargaZapata, i: number) => {
    const m = delModulo(c);
    if (!(m.N > N_MINIMO)) {
      for (const y of cen.lista) y.incompleta ??= `en ${c.comb} el pilar tira de la zapata (N = ${m.N.toFixed(1).replace(".", ",")} kN) y los esfuerzos de la viga en esa combinación no se conocen`;
      return void (tira = !tira || m.N < tira.N ? { N: m.N, comb: c.comb } : tira);
    }
    const inp = { ...e0, loadsAreFactored: true, N: m.N, Mx: m.Mx, My: m.My };
    const r = llamar(inp, c.comb);
    if (!r) {
      for (const y of cen.lista) y.incompleta ??= `el módulo de zapatas no admite la combinación ${c.comb} y los esfuerzos de la viga en ella no se conocen`;
      return;
    }
    tomar(r.checks, (id) => !FILAS_TERRENO.has(id) && id !== FILA_DESLIZAMIENTO, c.comb, { grupo: "elu", i }, inp);
    // Lo que pide la carga en cada dirección que se comprueba (en los ejes de la zapata)
    for (const k of ["x", "y"] as const) {
      if (!r.checks.some((x) => x.status !== "neutral" && (x.id === `biela-tirante-${k}` || x.id === `flexion-${k}`))) continue;
      const req = k === "x" ? r.As_req_x : r.As_req_y;
      const dir = o.cambia ? (k === "x" ? "y" : "x") : k;
      const prev = armaduraCarga[dir];
      if (!prev || req > prev.carga) armaduraCarga[dir] = { carga: req, comb: c.comb, minima: k === "x" ? r.As_min_x : r.As_min_y };
    }
    const u = Math.max(...r.checks.filter((x) => x.status !== "neutral" && !FILAS_TERRENO.has(x.id) && x.id !== FILA_DESLIZAMIENTO && Number.isFinite(x.utilization)).map((x) => x.utilization));
    if (u > peorElu) {
      peorElu = u;
      rigida = r.isRigid;
    }
    for (const [k, v] of [["x", r.vigaX], ["y", r.vigaY]] as const) {
      if (!v) continue;
      const x = deModulo(k);
      if (!x) continue;
      // Lo que lleva entre zapatas; dentro de la excéntrica, `dentro` (sólo con casos base)
      const e: EsfuerzoCentradora = { Vd: v.VdVano, Md: v.MdCara, comb: c.comb };
      if (!(e.Vd <= (x.Vd ?? -1))) Object.assign(x, { Vd: e.Vd, Md: e.Md, comb: c.comb });
      x.dCara = v.dCara;
      const sismo = c.situacion === "ELU-SIS";
      const campo0 = v.traccion === "superior" ? "superior" : "inferior";
      const dentro: DentroZapata = (x.dentro ??= {});
      const eMax: EsfuerzoCentradora = { Vd: v.VdVano, Md: v.Md, comb: c.comb };
      for (const k of [campo0, ...(sismo ? [`${campo0}Sismo` as const] : [])] as const) if (!(eMax.Md <= (dentro[k]?.Md ?? -1))) dentro[k] = eMax;
      if (!(v.Vd <= (dentro.cortante?.Vd ?? -1))) dentro.cortante = { Vd: v.Vd, Md: (v.traccion === "superior" ? 1 : -1) * v.Md, comb: c.comb };
      for (const campo of v.dN_sls >= 0 ? (["superior", ...(sismo ? ["superiorSismo" as const] : [])] as const) : (["inferior", ...(sismo ? ["inferiorSismo" as const] : [])] as const))
        if (!(e.Md <= (x[campo]?.Md ?? -1))) x[campo] = e;
      descargar("elu", k, c.comb, v.dN_sls);
    }
  };
  /** La centradora que el módulo tiene en su eje `k`. */
  function deModulo(k: "x" | "y"): CentradoraZapata | undefined {
    return cen.lista.find((y) => (o.cambia ? (k === "x" ? "y" : "x") : k) === y.direccion);
  }
  /** Apunta la descarga de una combinación: su mínima y su máxima (con el sismo hay varias ternas). */
  function descargar(grupo: "geo" | "elu", k: "x" | "y", comb: string, dN: number): void {
    const x = deModulo(k);
    if (!x) return;
    const d = ((x.descarga ??= { geo: {}, elu: {} })[grupo][comb] ??= [dN, dN]);
    d[0] = Math.min(d[0], dN);
    d[1] = Math.max(d[1], dN);
  }
  // CO5-j: los momentos de las centradoras en la ELS cuasipermanente (su fisuración)
  const cuasipermanente = () => {
    for (const c of D.cargas(z.h).cp ?? []) {
      const m = delModulo(c);
      if (!(m.N > N_MINIMO)) continue;
      const r = llamar({ ...e0, N: m.N, Mx: m.Mx, My: m.My }, c.comb);
      if (!r) continue;
      for (const [k, v] of [["x", r.vigaX], ["y", r.vigaY]] as const) {
        const x = v && deModulo(k);
        if (!v || !x) continue;
        const campo = v.dN_sls >= 0 ? "cpSuperior" : "cpInferior";
        if (!(v.MdCara <= (x[campo]?.Md ?? -1))) x[campo] = { Vd: v.VdVano, Md: v.MdCara, comb: c.comb };
        const suyo = v.traccion === "superior" ? "cpSuperior" : "cpInferior";
        const dentro: DentroZapata = (x.dentro ??= {});
        if (!(v.Md <= (dentro[suyo]?.Md ?? -1))) dentro[suyo] = { Vd: v.VdVano, Md: v.Md, comb: c.comb };
      }
    }
  };
  /**
   * A3-5: la descarga de cada viga centradora es lineal en las cargas del pilar y no lleva el peso de
   * la zapata (que actúa en su centro, `descargasPorCaso`), así que sus esfuerzos salen de combinar la
   * de cada caso base: Vd = |ΔN| y Md = |ΔN|·(ℓ − dCara) en la cara interior de la zapata, como en el
   * módulo, en todas las combinaciones de ELU y de la ELS cuasipermanente, también en las que el pilar
   * tira de la zapata; con el sismo, con su propia amplitud (VS-o). La viga sólo queda incompleta si la
   * zapata se levanta: la reacción del terreno R = N + ΣΔN, con 0,9 de su peso y el de sus tierras, no
   * llega a 0 (entonces la zapata no equilibra la viga). False si no hay casos base (unas demandas
   * hechas a mano): los esfuerzos se quedan con los del módulo.
   */
  function linealCentradoras(): boolean {
    if (!D.porCaso || !D.combinarEscalar) return false;
    const combinar = D.combinarEscalar;
    // «Con y sin» lo que le descargan otras centradoras (`conDescargas`): las dos variantes del pilar
    const variantes = [D.porCaso, ...(D.porCasoSinDescarga ? [D.porCasoSinDescarga] : [])].map((pc) => {
      const eq = equilibrioPorCaso({ ...D, porCaso: pc }, z, d, otros);
      if (!eq) return null;
      const casos = eq.descargas;
      const v = pc(z.h);
      const nb = v.length / 6;
      const R = new Float64Array(nb);
      for (let k = 0; k < nb; k++) R[k] = v[6 * k + 2]!;
      for (const dn of casos.values()) for (let k = 0; k < nb; k++) R[k]! += dn[k]!;
      return { casos, R, eq };
    });
    if (variantes.some((x) => !x)) return false;
    const vs = variantes as { casos: Map<string, Float64Array>; R: Float64Array; eq: NonNullable<ReturnType<typeof equilibrioPorCaso>> }[];
    /** De cada combinación, los valores de una magnitud por caso de cada variante, juntos. */
    const juntos = (por: (x: (typeof vs)[number]) => Float64Array | undefined): EscalarCombinado | null => {
      const r = vs.map((x) => {
        const v = por(x);
        return v ? combinar(v) : null;
      });
      if (r.some((x) => !x)) return null;
      const g = r as EscalarCombinado[];
      const une = (k: keyof EscalarCombinado) => g[0]![k].map((c, i) => ({ ...c, valores: g.flatMap((y) => y[k][i]!.valores) }));
      return { geo: une("geo"), elu: une("elu"), cp: une("cp") };
    };
    const peso = 0.9 * z.B * z.L * (PESO_HORMIGON * z.h + d.pesoEspecifico * d.tierras);
    const levanta = juntos((x) => x.R)!.elu.find((c) => c.valores.some((r) => !(r + peso > 0)));
    const pos = posicionPilar(e0);
    for (const x of cen.lista) {
      const g = juntos((y) => y.casos.get(x.pilar));
      if (!g) return false;
      const k = (o.cambia ? x.direccion === "y" : x.direccion === "x") ? "x" : "y";
      const dCara = k === "x" ? e0.B / 2 - pos.cx : e0.L / 2 - pos.cy;
      const luz = k === "x" ? e0.luzX! : e0.luzY!;
      if (!(luz > dCara)) return false;
      for (const c of ["Vd", "Md", "comb", "superior", "inferior", "superiorSismo", "inferiorSismo", "cpSuperior", "cpInferior", "incompleta", "dentro"] as const) delete x[c];
      x.dCara = dCara;
      x.descarga = { geo: {}, elu: {} };
      for (const c of g.geo) x.descarga.geo[c.comb] = [Math.min(...c.valores), Math.max(...c.valores)];
      for (const c of g.elu) {
        x.descarga.elu[c.comb] = [Math.min(...c.valores), Math.max(...c.valores)];
        const sismo = c.situacion === "ELU-SIS";
        for (const dN of c.valores) {
          const e: EsfuerzoCentradora = { Vd: Math.abs(dN), Md: Math.abs(dN) * (luz - dCara), comb: c.comb };
          if (!(e.Vd <= (x.Vd ?? -1))) Object.assign(x, { Vd: e.Vd, Md: e.Md, comb: c.comb });
          for (const campo of dN >= 0 ? (["superior", ...(sismo ? ["superiorSismo" as const] : [])] as const) : (["inferior", ...(sismo ? ["inferiorSismo" as const] : [])] as const))
            if (!(e.Md <= (x[campo]?.Md ?? -1))) x[campo] = e;
        }
      }
      for (const c of g.cp)
        for (const dN of c.valores) {
          const campo = dN >= 0 ? "cpSuperior" : "cpInferior";
          const Md = Math.abs(dN) * (luz - dCara);
          if (!(Md <= (x[campo]?.Md ?? -1))) x[campo] = { Vd: Math.abs(dN), Md, comb: c.comb };
        }
      // Dentro de la zapata, donde está el flector máximo (al proponer la zapata no hace falta)
      if (!op.parar) {
        const pilar = (k === "x" ? e0.bc : e0.hc) / 2;
        const dentro = dentroDeZapata({ yL: -pilar, pilar, cara: dCara }, (por) =>
          juntos((y) => {
            const dN = y.casos.get(x.pilar)!;
            const c: CargasCentradora = { P: y.eq.R.map((R, i) => R - dN[i]!), R: y.eq.R, M0: y.eq.momento[k] };
            return por(c);
          }),
        );
        if (!dentro) return false;
        x.dentro = dentro;
      }
      if (levanta) x.incompleta = `en ${levanta.comb} la zapata se levanta (la reacción del terreno, con 0,9 de su peso y el de sus tierras, no llega a 0) y no equilibra la viga`;
    }
    return true;
  }
  // El orden: la terna que tumbó la anterior, el terreno y el armado
  const orden: { grupo: "geo" | "elu"; i: number }[] = [...geo.map((_, i) => ({ grupo: "geo" as const, i })), ...elu.map((_, i) => ({ grupo: "elu" as const, i }))];
  if (op.primero) {
    const k = orden.findIndex((x) => x.grupo === op.primero!.grupo && x.i === op.primero!.i);
    if (k > 0) orden.unshift(...orden.splice(k, 1));
  }
  for (const t of orden) {
    if (t.grupo === "geo") terreno(geo[t.i]!, t.i);
    else armado(elu[t.i]!, t.i);
    if (parado) break;
  }
  // A3-5: los esfuerzos de las centradoras, de la cuenta lineal por caso base (no dependen de que el
  // pilar comprima ni de que el módulo admita la terna); si no se puede, los de las llamadas al módulo
  if (cen.lista.length && !linealCentradoras()) {
    if (!parado) cuasipermanente();
  }
  if (tira) pendientes.push({ motivo: `el pilar tira de la zapata (N = ${tira.N.toFixed(1).replace(".", ",")} kN): el arranque (su peso frente a la tracción y el anclaje del pilar) no se comprueba`, comb: tira.comb, arranque: true });
  // Un pilar de acero va por la caja de su perfil, sin la placa de anclaje (no está en el modelo): se dice
  if ((D.seccion.forma === "I" || D.seccion.forma === "perfil") && filas.size) {
    const m = (x: number) => x.toFixed(2).replace(".", ",");
    filas.set("pilar-acero", { id: "pilar-acero", descripcion: `Pilar de acero ${D.seccion.id}: la zapata se calcula con su caja de ${D.circular ? `Ø${m(D.cx)}` : `${m(D.cx)} × ${m(D.cy)}`} m, sin la placa de anclaje (del lado seguro: la placa acorta el vuelo y alarga el perímetro de punzonamiento)`, articulo: "", aprovechamiento: 0, estado: "ok", grupo: "canto", informativa: true });
  }
  // R5 (F15): sin combinaciones de terreno no se ha mirado el terreno, y sin las de ELU, el armado
  if (!geo.length) pendiente("no hay combinaciones de terreno (GEO o GEO-SIS): la presión, el vuelco y el deslizamiento no se comprueban");
  if (!elu.length) pendiente("no hay combinaciones de ELU: el armado, el cortante y el punzonamiento no se comprueban");
  const lista = [...filas.values()];
  const cumple = !parado && !pendientes.length && lista.length > 0 && !lista.some((f) => f.estado === "fail");
  const conCarga = armaduraCarga.x || armaduraCarga.y;
  return { ...base, cumple, filas: lista, llamadas, ...(presion ? { presion } : {}), ...(rigida !== undefined ? { rigida } : {}), ...(conCarga ? { armaduraCarga } : {}), ...(primera ? { primera } : {}) };
}
