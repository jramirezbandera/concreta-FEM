/**
 * Auditoría 5, R1 (`docs/fem3d/auditoria-5.md` §8): los esfuerzos concomitantes de una zona de viga que
 * pueden mandar en una comprobación que junta varios (la flexión con tracción, la torsión con el cortante
 * y la flexión, la interacción del acero). Con sólo los extremos de My, Vz y T se perdían el axil y la
 * flexión lateral de las demás combinaciones (F07) y la combinación con más flexión junto a su torsor (F28).
 *
 * No se elige por un esfuerzo: se guarda todo punto (combinación y estación) que ningún otro cubre en
 * todas las componentes a la vez. Como cada comprobación crece con cada una, la peor está en esos puntos,
 * y comprobarlos da lo mismo que comprobarlos todos (como la frontera de los pares (M, N) de los muros).
 *
 *  - **Hormigón,** por cara: la tracción N⁺, |Vz|, |T| y el momento que tracciona esa cara, con su signo.
 *    Con tracción, también los puntos que traccionan la otra: el axil solo puede agotar la cara con menos
 *    armadura. Aparte, la mayor compresión, el mayor |Mz| y el mayor |Vy|. Con flexión lateral (CO2-o), los
 *    puntos de N⁺, My de cada cara y |Mz|, y los de N⁺, |Vy| y |Vz|, también por cara.
 *  - **Acero,** con tracción y con compresión por separado: |N|, |Vy|, |Vz|, |My| y |Mz|. Sin el torsor, que
 *    se comprueba solo, y con los valores absolutos, porque el vuelco de cada ala va aparte, con sus leyes.
 */
import { esfuerzosPesimos } from "../../agente/consultas.ts";
import type { ExtremoViga } from "./vigas.ts";

/** Un punto queda cubierto por otro que no baja de él en más de esto: 1e-4 de su valor más 1e-4 (kN, kN·m). */
export const HOLGURA_CUBRE = 1e-4;
/** Tracción (kN) desde la que la flexión se comprueba con su axil. */
export const TRACCION_MINIMA = 1;
/** Momento (kN·m) o cortante (kN) laterales por debajo de los que una viga de hormigón no tiene flexión lateral. */
export const LATERAL_MINIMO = 1;
/** Torsor (kN·m) por debajo del cual un punto no tiene torsión. */
export const TORSOR_MINIMO = 1e-6;

/** Los puntos que ningún otro cubre en todas sus componentes. */
class Frontera {
  private claves: Float64Array[] = [];
  readonly puntos: ExtremoViga[] = [];

  /** `k`: el vector de trabajo con las componentes del punto (se copia si entra). */
  poner(k: Float64Array, punto: () => ExtremoViga): void {
    const { claves, puntos } = this;
    const m = k.length;
    for (let j = 0; j < claves.length; j++) {
      const c = claves[j]!;
      let i = 0;
      while (i < m && c[i]! >= k[i]! - HOLGURA_CUBRE * (1 + Math.abs(k[i]!))) i++;
      if (i < m) continue;
      // El que cubre, al principio: suele cubrir también a los siguientes
      if (j > 0) {
        [claves[0], claves[j]] = [c, claves[0]!];
        [puntos[0], puntos[j]] = [puntos[j]!, puntos[0]!];
      }
      return;
    }
    // Lo que cubre el nuevo se quita sin holgura: así lo descartado queda siempre a una sola holgura de un punto
    let n = 0;
    for (let j = 0; j < claves.length; j++) {
      const c = claves[j]!;
      let i = 0;
      while (i < m && c[i]! <= k[i]!) i++;
      if (i === m) continue;
      claves[n] = c;
      puntos[n++] = puntos[j]!;
    }
    claves.length = n;
    puntos.length = n;
    claves.push(k.slice());
    puntos.push(punto());
  }
}

export interface InteraccionZona {
  /** Hormigón: por cara traccionada; el momento de cada punto va con el signo de My. */
  inferior: ExtremoViga[];
  superior: ExtremoViga[];
  /** Acero. */
  acero: ExtremoViga[];
  /** El punto de mayor compresión, |Mz| y |Vy| (`valor`, en valor absoluto); null si es nulo. */
  compresion: ExtremoViga | null;
  mz: ExtremoViga | null;
  vy: ExtremoViga | null;
  /** CO2-o: los puntos con flexión lateral que pueden mandar en la flexión esviada, y los de los dos cortantes. */
  lateral: ExtremoViga[];
  cortantes: ExtremoViga[];
}

/**
 * Va recogiendo los puntos de una zona, de todas sus combinaciones.
 *
 * Sin `escalera` (un hormigón cuya torsión no se va a armar), los puntos sin tracción no se guardan: en su
 * lugar va uno por cara con el mayor |Vz|, |T| y momento a la vez. No es un estado simultáneo: sólo cuenta
 * si al final la torsión se comprueba (un recubrimiento enorme), y es más desfavorable que todos.
 */
export class RecogerInteraccion {
  private readonly inf = new Frontera();
  private readonly sup = new Frontera();
  private readonly traccion = new Frontera();
  private readonly comprimida = new Frontera();
  private readonly lateralInf = new Frontera();
  private readonly lateralSup = new Frontera();
  private readonly cortantesInf = new Frontera();
  private readonly cortantesSup = new Frontera();
  private readonly k3 = new Float64Array(3);
  private compresion: ExtremoViga | null = null;
  private mz: ExtremoViga | null = null;
  private vy: ExtremoViga | null = null;
  private readonly k4 = new Float64Array(4);
  private readonly k5 = new Float64Array(5);
  private readonly acero: boolean;
  private readonly sinAxil: boolean;
  private readonly escalera: boolean;
  /** Sin escalera: los mayores |Vz| y |T| y los momentos de cada cara, y dónde está el torsor. */
  private readonly peor = { Vz: 0, T: 0, inf: 0, sup: 0, s: 0, comb: "", pesimos: false, hay: false };

  constructor(acero: boolean, sinAxil: boolean, escalera = true) {
    this.acero = acero;
    this.sinAxil = sinAxil;
    this.escalera = escalera || acero;
  }

  /** Los esfuerzos de una combinación en un punto; `sismo`, la amplitud del sismo del programa (VS-o) o null. Se copian. */
  punto(s: number, comb: string, estatica: ArrayLike<number>, sismo: ArrayLike<number> | null): void {
    if (!this.escalera && this.soloPeor(s, comb, estatica, sismo)) return;
    if (!sismo) {
      this.uno(s, comb, estatica, false, null);
      return;
    }
    // Los signos pésimos: My hacia las dos caras y N con los dos signos
    const p = { estatica, sismo };
    if (this.acero) {
      this.uno(s, comb, esfuerzosPesimos(p, { 0: 1 }), true, null);
      if (!this.sinAxil) this.uno(s, comb, esfuerzosPesimos(p, { 0: -1 }), true, null);
      return;
    }
    this.uno(s, comb, esfuerzosPesimos(p, { 0: 1, 4: 1 }), true, "inferior");
    this.uno(s, comb, esfuerzosPesimos(p, { 0: 1, 4: -1 }), true, "superior");
    const C = sismo[0]! - estatica[0]!;
    if (!this.sinAxil && C > (this.compresion?.valor ?? 0)) this.compresion = { valor: C, s, comb, esfuerzos: esfuerzosPesimos(p, { 0: -1 }), pesimos: true };
  }

  /** Sin escalera: anota lo peor del punto; false si además hay que mirarlo entero (tira, tiene flexión lateral, o es el mayor en N, Mz o Vy). */
  private soloPeor(s: number, comb: string, S: ArrayLike<number>, A: ArrayLike<number> | null): boolean {
    const p = this.peor;
    const a = (c: number) => (A ? A[c]! : 0);
    const T = Math.abs(S[3]!) + a(3);
    if (!p.hay || T > p.T) {
      p.T = T;
      p.s = s;
      p.comb = comb;
      p.pesimos = A !== null;
      p.hay = true;
    }
    p.Vz = Math.max(p.Vz, Math.abs(S[2]!) + a(2));
    p.inf = Math.max(p.inf, S[4]! + a(4));
    p.sup = Math.max(p.sup, a(4) - S[4]!);
    const N = this.sinAxil ? 0 : S[0]!;
    if (!this.sinAxil && (N + a(0) > TRACCION_MINIMA || a(0) - N > (this.compresion?.valor ?? 0))) return false;
    const [Mz, Vy] = [Math.abs(S[5]!) + a(5), Math.abs(S[1]!) + a(1)];
    return Mz <= Math.min(LATERAL_MINIMO, this.mz?.valor ?? 0) && Vy <= Math.min(LATERAL_MINIMO, this.vy?.valor ?? 0);
  }

  private uno(s: number, comb: string, e: ArrayLike<number>, pesimos: boolean, cara: "inferior" | "superior" | null): void {
    const N = this.sinAxil ? 0 : e[0]!;
    const My = e[4]!;
    const hacer = (): ExtremoViga => ({ valor: this.acero ? Math.abs(My) : My, s, comb, esfuerzos: Array.from(e), ...(pesimos ? { pesimos: true as const } : {}) });
    if (this.acero) {
      const k = this.k5;
      k[0] = Math.abs(N);
      k[1] = Math.abs(e[1]!);
      k[2] = Math.abs(e[2]!);
      k[3] = Math.abs(My);
      k[4] = Math.abs(e[5]!);
      (N > 0 ? this.traccion : this.comprimida).poner(k, hacer);
      return;
    }
    if (!pesimos && -N > (this.compresion?.valor ?? 0)) this.compresion = { ...hacer(), valor: -N };
    const [Vy, Mz] = [Math.abs(e[1]!), Math.abs(e[5]!)];
    if (Mz > (this.mz?.valor ?? 0)) this.mz = { ...hacer(), valor: Mz };
    if (Vy > (this.vy?.valor ?? 0)) this.vy = { ...hacer(), valor: Vy };
    if (Mz > LATERAL_MINIMO) {
      const q = this.k3;
      q[0] = Math.max(0, N);
      q[1] = Math.abs(My);
      q[2] = Mz;
      (My >= 0 ? this.lateralInf : this.lateralSup).poner(q, hacer);
    }
    if (Vy > LATERAL_MINIMO) {
      // Por la cara que tracciona: el cortante vertical resiste con su armadura, y la tracción baja el hormigón
      const q = this.k3;
      q[0] = Math.max(0, N);
      q[1] = Vy;
      q[2] = Math.abs(e[2]!);
      (My >= 0 ? this.cortantesInf : this.cortantesSup).poner(q, hacer);
    }
    const tira = N > TRACCION_MINIMA;
    const k = this.k4;
    k[0] = tira ? N : 0;
    k[1] = Math.abs(e[2]!);
    k[2] = Math.abs(e[3]!);
    // Sin tracción ni torsor no hay nada que juntar: la flexión y el cortante van con sus extremos
    if (!tira && (!this.escalera || !(k[2]! > TORSOR_MINIMO))) return;
    if (cara !== "superior" && (My >= 0 || tira)) {
      k[3] = My;
      this.inf.poner(k, hacer);
    }
    if (cara !== "inferior" && (My <= 0 || tira)) {
      k[3] = -My;
      this.sup.poner(k, hacer);
    }
  }

  valor(): InteraccionZona {
    const p = this.peor;
    if (!this.escalera && p.T > TORSOR_MINIMO) {
      const punto = (M: number): ExtremoViga => ({ valor: M, s: p.s, comb: p.comb, esfuerzos: [0, 0, p.Vz, p.T, M, 0], ...(p.pesimos ? { pesimos: true as const } : {}) });
      this.inf.poner(Float64Array.of(0, p.Vz, p.T, p.inf), () => punto(p.inf));
      this.sup.poner(Float64Array.of(0, p.Vz, p.T, p.sup), () => punto(-p.sup));
    }
    return { inferior: this.inf.puntos, superior: this.sup.puntos, acero: [...this.traccion.puntos, ...this.comprimida.puntos], compresion: this.compresion, mz: this.mz, vy: this.vy, lateral: [...this.lateralInf.puntos, ...this.lateralSup.puntos], cortantes: [...this.cortantesInf.puntos, ...this.cortantesSup.puntos] };
  }
}

const REDUCIDOS = new WeakMap<readonly ExtremoViga[], Map<string, ExtremoViga[]>>();

/**
 * De unos puntos, los que pueden mandar en una comprobación que sólo crece con algunas componentes
 * (`clave`, que las da; `id`, para guardarlo): comprobarlos todos da lo mismo, pero repite.
 */
export function losQueMandan(puntos: readonly ExtremoViga[], id: string, clave: (e: readonly number[]) => number[]): ExtremoViga[] {
  let m = REDUCIDOS.get(puntos);
  if (!m) REDUCIDOS.set(puntos, (m = new Map()));
  let r = m.get(id);
  if (!r) {
    const f = new Frontera();
    for (const x of puntos) f.poner(Float64Array.from(clave(x.esfuerzos)), () => x);
    m.set(id, (r = f.puntos));
  }
  return r;
}
