/**
 * Paso 4 del compilador: cargas físicas → cargas analíticas, y el control «sin pérdidas».
 *
 * - Una carga repartida sobre una pieza se reparte sobre los trozos de su eje analítico
 *   (`piezas.ts`): en un tramo flexible es una carga de barra exacta (no se trocea la barra, COM-13);
 *   en una zona rígida o fuera de la cadena va al nudo como fuerza y momento estáticamente
 *   equivalentes (E2: el motor sólo carga el tramo flexible).
 * - Una carga puntual va al nudo del pilar en cuya huella cae, a la viga sobre la que cae (a
 *   ≤ ε_snap de su eje) o, si no, al nudo a ≤ ε_snap, con el momento de transporte de la distancia
 *   entre el punto y el eje o el nudo.
 * - Todo va en ejes globales; las cargas "local" se giran aquí con los ejes de cada tramo.
 * - Barras entre dos niveles (fase BN): su peso, γ·A por metro de su longitud real, y sus cargas, por
 *   metro de su longitud real, sobre su recta como las de viga y pilar.
 * - Losas (C2): el peso propio sale de su pp, como carga de superficie de cada lámina, y una viga
 *   rectangular de hormigón bajo losa pesa sólo lo que su ancho no pesa ya como forjado: en una
 *   maciza, su descuelgue (C2-g); en un aligerado, también γ·t − pp (AU-4). Las cargas de superficie van
 *   por lámina entera (las zonas están sembradas en la malla), las lineales a los nudos de sus
 *   aristas y las puntuales que caen en una losa a su vértice (C2-h).
 * - El ancho de las vigas que se unen a la losa por sus caras (fase LV): lo que cae en él (el pp de
 *   la losa y sus cargas de superficie, por las piezas de la malla; los lados de las lineales; las
 *   puntuales) pasa a la viga como una carga repartida exacta sobre su eje y el momento de transporte
 *   (la torsión). El peso de la viga sigue siendo el de C2-g: el total no cambia.
 * - Muros (C3): pesan γ·t por lámina, menos su solape con las losas, que va como carga lineal hacia
 *   arriba en la cota de la planta (C3-g). Los empujes van por lámina con su valor en cada nudo
 *   (bilineal: exacto con una ley lineal en z, C3-h). Su resultante física se calcula por franjas
 *   entre estaciones, sin las láminas, restando los huecos.
 * - Paños unidireccionales (C4): su pp y las cargas de superficie, lineales y puntuales que caen en
 *   ellos van a sus viguetas y a las vigas de sus lados paralelos por la regla de la palanca
 *   (`RepartoPano`, C4-e). Su resultante física se calcula con los polígonos del paño unido, sin
 *   las viguetas. Una viga bajo un paño pesa sólo lo que su ancho no pesa ya como paño (C2-g con el canto de la
 *   vigueta y el pp del paño, AU-4).
 * - Sin pérdidas (regla 3 del plan): la resultante física de cada caso (F y M respecto al centro
 *   del modelo, calculada sobre la pieza entera) tiene que coincidir con la analítica (leída del
 *   modelo analítico ya montado, con sus offsets) a 1e-9. La de las losas se calcula sin la malla,
 *   con sus polígonos ya unidos (`poligonos.ts`): así comprueba también el mallado.
 */
import type { CargaBarra, ModeloAnalitico, Vec3 } from "../motor/modelo.ts";
import { Diagnosticos } from "../motor/diagnosticos.ts";
import type { CargaFisica, Vec2, Viga } from "./fisico.ts";
import { alDiafragma, soloEnFaldon, vientoEnLosas, type Losas } from "./losas.ts";
import { franjas, franjasLibres } from "./muros.ts";
import { diafragmaDe, type Piezas, type Recta } from "./piezas.ts";
import { areaConSigno, momentosInterseccion, momentosRegion, puntoEnRegion, recorteRegionConvexo, type Momentos, type Region } from "./poligonos.ts";
import type { Topologia } from "./topologia.ts";
import { cotaNudo, seccionTramo } from "./topologia.ts";
import { RepartoPano, trozosEnPanos, type BordePano, type EmisorPano, type NudosBorde, type PanosU, type Receptor } from "./unidireccional.ts";
import { distanciaARegion } from "./topologia.ts";
import { Inclinacion } from "./inclinacion.ts";
import type { Contexto, MuroCompilado } from "./validar.ts";
import { sinSembrar, type CargaZona } from "./vientoForjados.ts";

/**
 * C3-g y A2-58: la parte del canto de la losa que ocupa el muro que llega a ella, [desde abajo (su
 * cabeza), desde arriba (su base)], según el plano del forjado.
 */
export const SOLAPE_MURO_LOSA: Record<"superior" | "medio", readonly [number, number]> = { superior: [1, 0], medio: [0.5, 0.5] };

export const TOL_SIN_PERDIDAS = 1e-9;

type V = [number, number, number];
const cruz = (a: readonly number[], b: readonly number[]): V => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const mas = (a: readonly number[], b: readonly number[]): V => [a[0]! + b[0]!, a[1]! + b[1]!, a[2]! + b[2]!];
const menos = (a: readonly number[], b: readonly number[]): V => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const por = (a: readonly number[], k: number): V => [a[0]! * k, a[1]! * k, a[2]! * k];
const norma = (a: readonly number[]) => Math.sqrt(a[0]! * a[0]! + a[1]! * a[1]! + a[2]! * a[2]!);

/** Resultante de un conjunto de cargas respecto a un punto, con sus escalas (como el motor). */
export interface Resultante {
  F: V;
  M: V;
  escalaF: number;
  escalaM: number;
}

const resultanteCero = (): Resultante => ({ F: [0, 0, 0], M: [0, 0, 0], escalaF: 0, escalaM: 0 });

/** Suma una fuerza F aplicada en X (relativo al centro) y un momento M. */
function sumarPuntual(r: Resultante, X: readonly number[], F: readonly number[], M: readonly number[]): void {
  acumularPuntual(r, X[0]!, X[1]!, X[2]!, F[0]!, F[1]!, F[2]!, M[0]!, M[1]!, M[2]!);
}

/**
 * `sumarPuntual` por componentes y sin crear arrays: las mismas operaciones, en el mismo orden, que
 * r.F = mas(r.F, F) y r.M = mas(mas(r.M, cruz(X, F)), M), así que los mismos bits. Por aquí pasan
 * los cientos de miles de cargas de barra de las piezas del ancho (LV) en el control sin pérdidas.
 */
function acumularPuntual(r: Resultante, x0: number, x1: number, x2: number, f0: number, f1: number, f2: number, m0: number, m1: number, m2: number): void {
  const F = r.F;
  const M = r.M;
  F[0] = F[0] + f0;
  F[1] = F[1] + f1;
  F[2] = F[2] + f2;
  M[0] = M[0] + (x1 * f2 - x2 * f1) + m0;
  M[1] = M[1] + (x2 * f0 - x0 * f2) + m1;
  M[2] = M[2] + (x0 * f1 - x1 * f0) + m2;
  const nF = Math.sqrt(f0 * f0 + f1 * f1 + f2 * f2);
  r.escalaF += nF;
  r.escalaM += Math.sqrt(x0 * x0 + x1 * x1 + x2 * x2) * nF + Math.sqrt(m0 * m0 + m1 * m1 + m2 * m2);
}

/**
 * Suma una carga lineal de q1 (en X1) a q2 (en X1 + Δ·e), relativa al centro:
 * F = (q1 + q2)·Δ/2 y M = X1 × F + e × Δ²·(q1/6 + q2/3).
 */
function sumarLineal(r: Resultante, X1: readonly number[], e: readonly number[], delta: number, q1: readonly number[], q2: readonly number[]): void {
  // Por componentes y sin crear arrays, con las mismas operaciones en el mismo orden que con los
  // vectores (los mismos bits): F = por(mas(q1, q2), delta / 2), S = por(mas(por(q1, 1 / 6), por(q2, 1 / 3)), delta²)
  const x0 = X1[0]!;
  const x1 = X1[1]!;
  const x2 = X1[2]!;
  const e0 = e[0]!;
  const e1 = e[1]!;
  const e2 = e[2]!;
  const k = delta / 2;
  const f0 = (q1[0]! + q2[0]!) * k;
  const f1 = (q1[1]! + q2[1]!) * k;
  const f2 = (q1[2]! + q2[2]!) * k;
  const d2 = delta * delta;
  const s0 = (q1[0]! * (1 / 6) + q2[0]! * (1 / 3)) * d2;
  const s1 = (q1[1]! * (1 / 6) + q2[1]! * (1 / 3)) * d2;
  const s2 = (q1[2]! * (1 / 6) + q2[2]! * (1 / 3)) * d2;
  const F = r.F;
  const M = r.M;
  F[0] = F[0] + f0;
  F[1] = F[1] + f1;
  F[2] = F[2] + f2;
  M[0] = M[0] + (x1 * f2 - x2 * f1 + (e1 * s2 - e2 * s1));
  M[1] = M[1] + (x2 * f0 - x0 * f2 + (e2 * s0 - e0 * s2));
  M[2] = M[2] + (x0 * f1 - x1 * f0 + (e0 * s1 - e1 * s0));
  const m = (norma(q1) + norma(q2)) / 2;
  r.escalaF += m * delta;
  const y0 = x0 + e0 * delta;
  const y1 = x1 + e1 * delta;
  const y2 = x2 + e2 * delta;
  r.escalaM += Math.max(Math.sqrt(x0 * x0 + x1 * x1 + x2 * x2), Math.sqrt(y0 * y0 + y1 * y1 + y2 * y2)) * m * delta;
}

/** Una losa, un ábaco o un paño bajo las vigas de su planta, con su espesor y su pp (kN/m²). */
interface RegionPeso {
  region: Region;
  t: number;
  pp: number;
  /** De un ábaco: la región de su losa (un ábaco de fachada se sale de ella). */
  en?: Region;
  /** Fase DN: el desnivel de su cara superior. */
  dz: number;
}

export interface CargasCompiladas {
  /**
   * Por caso: cargas nodales (por nudo provisional), cargas de barra (por barra de `piezas`) y
   * cargas de superficie globales por lámina (por índice de lámina, ya canónico): uniformes o con
   * un valor por nudo (empujes, C3-h).
   */
  casos: { nodales: Map<number, number[]>; barras: CargaBarra[]; laminas: Map<number, number[]>; laminasNodos: Map<number, number[][]> }[];
  /** Por caso: resultante física respecto a `centro`. */
  fisicas: Resultante[];
  /** Puntuales que van al diafragma sin nudo propio (SP-5). */
  alDiafragma: string[];
  /** LI3 (LI-f): las del viento del programa repartidas entre los nudos de una cubierta inclinada. */
  enFaldones: string[];
  /** Las del viento del programa repartidas entre los nudos de las losas de una planta sin diafragma rígido. */
  enPlanta: string[];
  /**
   * Fase LI: las de las barras (fase BN) con un extremo en una losa inclinada, aparte: están sobre la
   * barra ya inclinada, y lo demás, en plano. Por caso, como `casos` y `fisicas`.
   */
  inclinadas: { casos: Pick<CargasCompiladas["casos"][number], "nodales" | "barras">[]; fisicas: Resultante[] } | null;
}

/** Suma una carga de superficie uniforme q sobre una figura de momentos m, a la cota z (relativa al centro). */
function sumarSuperficie(r: Resultante, m: Momentos, z: number, q: readonly number[]): void {
  if (!(m.A > 0)) return;
  sumarPuntual(r, [m.Sx / m.A, m.Sy / m.A, z], por(q, m.A), [0, 0, 0]);
}

/**
 * C2-g: tramos de peso de una viga de hormigón rectangular bajo losa. De cada mitad de su ancho (del eje
 * a una cara) se le quita lo que la losa que la cubre ya pesa como forjado: (b/2)·pp por metro, sin pasar
 * de γ·(b/2)·min(h, t) (AU-4: en un aligerado o un paño, el ancho pesa como hormigón, no como el forjado).
 * A2-31: con el área de la losa (o del ábaco, que va antes que su losa en `regiones`) en esa mitad, en
 * tramos partidos donde el eje y las caras cortan el borde de una losa o de un ábaco y en los vértices que
 * caen dentro del ancho; en cada tramo, la fracción cubierta. Antes se miraba un punto a b/4 del eje, y un
 * borde entre el eje y la cara dejaba sin contar, o contaba de más, hasta γ·t·b/4 por metro. Con la mitad
 * cubierta entera o nada, lo de antes con los mismos bits.
 */
function pesoBajoLosa(r: Recta, w: number, b: number, h: number, regiones: readonly RegionPeso[], eps: number, dv = 0): { desde: number; hasta: number; w: number }[] {
  const gamma = w / (b * h);
  const n: Vec2 = [-r.e[1], r.e[0]];
  const cortes = new Set<number>([0, r.len]);
  const enRecta = (sigma: number) => sigma > eps && sigma < r.len - eps;
  for (const { region } of regiones)
    for (const p of [region.contorno, ...region.huecos])
      for (let i = 0; i < p.length; i++) {
        const [A, B] = [p[i]!, p[(i + 1) % p.length]!];
        // Los vértices dentro del ancho
        const wa = [A[0] - r.O[0], A[1] - r.O[1]];
        const sa = wa[0]! * r.e[0] + wa[1]! * r.e[1];
        const ta = wa[0]! * n[0] + wa[1]! * n[1];
        if (Math.abs(ta) < b / 2 - eps && enRecta(sa)) cortes.add(sa);
        // Los cortes del lado con el eje y con las dos caras: O + o·n + σ·e = A + τ·(B − A)
        const d: Vec2 = [B[0] - A[0], B[1] - A[1]];
        const den = r.e[0] * d[1] - r.e[1] * d[0];
        if (Math.abs(den) < 1e-14) continue;
        for (const o of [0, b / 2, -b / 2]) {
          const wx = A[0] - r.O[0] - o * n[0];
          const wy = A[1] - r.O[1] - o * n[1];
          const sigma = (wx * d[1] - wy * d[0]) / den;
          const tau = (wx * r.e[1] - wy * r.e[0]) / den;
          if (tau >= 0 && tau <= 1 && enRecta(sigma)) cortes.add(sigma);
        }
      }
  // Sin tramos más cortos que ε_geom (un borde que corta el eje casi en el mismo punto dos veces)
  const cs = [...cortes].sort((x, y) => x - y).filter((x, i, l) => i === 0 || i === l.length - 1 || x - l[i - 1]! > eps);
  if (cs.length > 2 && cs[cs.length - 1]! - cs[cs.length - 2]! <= eps) cs.splice(cs.length - 2, 1);
  const punto = (sg: number, o: number): Vec2 => [r.O[0] + sg * r.e[0] + o * n[0], r.O[1] + sg * r.e[1] + o * n[1]];
  const tramos: { desde: number; hasta: number; w: number }[] = [];
  for (let i = 0; i + 1 < cs.length; i++) {
    const [s0, s1] = [cs[i]!, cs[i + 1]!];
    const media = (b / 2) * (s1 - s0);
    let quita = 0;
    for (const lado of [1, -1]) {
      // La mitad del ancho de este lado en el tramo
      const Z: Vec2[] = [punto(s0, 0), punto(s1, 0), punto(s1, (lado * b) / 2), punto(s0, (lado * b) / 2)];
      const deAbacos = new Map<Region, number>();
      for (const x of regiones) {
        let A: number;
        if (x.en) {
          // Un ábaco, dentro de su losa (uno de fachada se sale de ella)
          A = (recorteRegionConvexo(x.region, Z) ?? []).reduce((t, z) => t + Math.abs(momentosInterseccion(x.en!, z).A), 0);
          deAbacos.set(x.en, (deAbacos.get(x.en) ?? 0) + A);
        } else A = Math.abs(momentosInterseccion(x.region, Z).A) - (deAbacos.get(x.region) ?? 0);
        let fr = A / media;
        if (!(fr > 1e-9)) continue;
        if (fr > 1 - 1e-9) fr = 1;
        // En una maciza con su pp (γ·t), lo de C2-g con los mismos bits. Fase DN: con un desnivel, lo
        // que se solapan en canto la viga (con la cara superior en dv) y el forjado, y del forjado esa parte
        const desnivel = dv !== 0 || x.dz !== 0;
        const solape = desnivel ? Math.max(0, Math.min(dv, x.dz) - Math.max(dv - h, x.dz - x.t)) : 0;
        const solido = gamma * (b / 2) * (desnivel ? solape : Math.min(h, x.t));
        const forjado = desnivel ? (b / 2) * x.pp * (solape / x.t) : (b / 2) * x.pp;
        const q = forjado < solido * (1 - 1e-9) ? forjado : solido;
        quita += fr === 1 ? q : fr * q;
      }
    }
    const wi = w - quita;
    const ult = tramos[tramos.length - 1];
    if (ult && ult.w === wi) ult.hasta = s1;
    else tramos.push({ desde: s0, hasta: s1, w: wi });
  }
  return tramos;
}

/**
 * A-9: trozos [desde, hasta] de la recta r de una viga de la planta k que corren por el eje de un
 * muro que llega a esa planta desde abajo (los dos extremos del tramo del muro a ≤ ε de la recta),
 * con el espesor del muro. La viga cuelga del forjado dentro del muro, que pesa de forjado a forjado.
 */
export function tramosSobreMuros(r: Recta, k: number, muros: readonly MuroCompilado[], eps: number): { desde: number; hasta: number; t: number }[] {
  const res: { desde: number; hasta: number; t: number }[] = [];
  const L = Math.hypot(r.e[0], r.e[1]);
  if (!(L > 0)) return res;
  const u: Vec2 = [r.e[0] / L, r.e[1] / L];
  const pr = (Q: Vec2) => {
    const dx = Q[0] - r.O[0];
    const dy = Q[1] - r.O[1];
    return { s: (dx * u[0] + dy * u[1]) / L, d: Math.abs(dx * u[1] - dy * u[0]) };
  };
  for (const m of muros) {
    if (!(k >= m.kh && k < m.kb)) continue;
    const p = m.muro.puntos;
    for (let i = 1; i < p.length; i++) {
      const [a, b] = [pr(p[i - 1]!), pr(p[i]!)];
      if (a.d > eps || b.d > eps) continue;
      const desde = Math.max(0, Math.min(a.s, b.s));
      const hasta = Math.min(r.len, Math.max(a.s, b.s));
      if (hasta - desde > eps) res.push({ desde, hasta, t: m.material.t });
    }
  }
  return res.sort((x, y) => x.desde - y.desde);
}

/** Los tramos de peso de una viga de ancho b con lo que corre por un muro de espesor t reducido a lo que sobresale de él: w·max(0, b − t)/b. Una peraltada, además, con lo que sube sobre la cota, a la que llega el muro (`sobre`, kN/m²). */
function quitarMuros(tramos: readonly { desde: number; hasta: number; w: number }[], muros: readonly { desde: number; hasta: number; t: number }[], b: number, sobre = 0): { desde: number; hasta: number; w: number }[] {
  if (!muros.length) return [...tramos];
  const r: { desde: number; hasta: number; w: number }[] = [];
  for (const t of tramos) {
    const cortes = [...new Set([t.desde, t.hasta, ...muros.flatMap((m) => [m.desde, m.hasta]).filter((s) => s > t.desde && s < t.hasta)])].sort((x, y) => x - y);
    for (let i = 0; i + 1 < cortes.length; i++) {
      const [a, c] = [cortes[i]!, cortes[i + 1]!];
      const sm = (a + c) / 2;
      const m = muros.find((x) => sm > x.desde && sm < x.hasta);
      r.push({ desde: a, hasta: c, w: m ? (t.w * Math.max(0, b - m.t)) / b + (sobre ? sobre * Math.min(b, m.t) : 0) : t.w });
    }
  }
  return r;
}

export function construirCargas(ctx: Contexto, topo: Topologia, piezas: Piezas, losas: Losas, centro: Vec3, diag: Diagnosticos, panos: PanosU | null = null, inclinadas: ReadonlyMap<string, Recta> | null = null): CargasCompiladas {
  // Con barras inclinadas (por su id, su recta ya en su sitio), sus cargas van en una segunda tanda de
  // casos: las del caso c, en la posición c + nCasos
  const nCasos = ctx.casos.length;
  const tandas = inclinadas?.size ? [...ctx.casos, ...ctx.casos] : ctx.casos;
  const casos = tandas.map(() => ({ nodales: new Map<number, number[]>(), barras: [] as CargaBarra[], laminas: new Map<number, number[]>(), laminasNodos: new Map<number, number[][]>() }));
  const deDiafragma: string[] = [];
  const enFaldones: string[] = [];
  const enPlanta: string[] = [];
  const lamina = (c: number, l: number, q: readonly number[]) => {
    const m = casos[c]!.laminas;
    let v = m.get(l);
    if (!v) m.set(l, (v = [0, 0, 0]));
    for (let i = 0; i < 3; i++) v[i]! += q[i]!;
  };
  const laminaNodos = (c: number, l: number, q: readonly (readonly number[])[]) => {
    const m = casos[c]!.laminasNodos;
    let v = m.get(l);
    if (!v) m.set(l, (v = [0, 1, 2, 3].map(() => [0, 0, 0])));
    for (let n = 0; n < 4; n++) for (let i = 0; i < 3; i++) v[n]![i]! += q[n]![i]!;
  };
  // Las láminas de los muros van tras las de las losas en el modelo analítico
  const nLosas = losas.laminas.length;
  const fisicas = tandas.map(resultanteCero);
  const Xn = (n: number, r?: Recta): V => [topo.nudos[n]!.x, topo.nudos[n]!.y, r?.sube ? cotaNudo(ctx, topo.nudos[n]!) + r.sube[n]! : cotaNudo(ctx, topo.nudos[n]!)];
  const P = (r: Recta, sigma: number): V => mas(r.O, por(r.e, sigma));
  const aGlobal = (r: Recta, ejes: "global" | "local", q: readonly number[]): V =>
    ejes === "global" ? [q[0]!, q[1]!, q[2]!] : mas(mas(por(r.ex, q[0]!), por(r.ey, q[1]!)), por(r.ez, q[2]!));

  const nodal = (c: number, n: number, F: readonly number[], M: readonly number[]) => {
    const m = casos[c]!.nodales;
    let v = m.get(n);
    if (!v) m.set(n, (v = [0, 0, 0, 0, 0, 0]));
    for (let i = 0; i < 3; i++) {
      v[i]! += F[i]!;
      v[3 + i]! += M[i]!;
    }
  };

  /** Carga lineal global de q1 (en σa) a q2 (en σb) sobre una recta, repartida en sus trozos. */
  const repartir = (c: number, r: Recta, sa: number, sb: number, q1: V, q2: V) => {
    sumarLineal(fisicas[c]!, menos(P(r, sa), centro), r.e, sb - sa, q1, q2);
    aplicarLineal(c, r, sa, sb, q1, q2);
  };
  /**
   * ¿Van los trozos de la recta en orden (desde y hasta no decrecientes)? Lo están por construcción
   * (`piezas.ts`); se comprueba una vez por recta para que la búsqueda binaria de `aplicarLineal`
   * nunca cambie el resultado del recorrido completo.
   */
  const trozosOrdenados = new WeakMap<Recta, boolean>();
  const ordenados = (r: Recta): boolean => {
    let o = trozosOrdenados.get(r);
    if (o === undefined) {
      o = true;
      for (let i = 1; i < r.trozos.length && o; i++) o = r.trozos[i]!.desde >= r.trozos[i - 1]!.desde && r.trozos[i]!.hasta >= r.trozos[i - 1]!.hasta;
      trozosOrdenados.set(r, o);
    }
    return o;
  };
  /** Lo analítico de `repartir`, sin la resultante física (C4: la de un paño sale de su polígono). */
  const aplicarLineal = (c: number, r: Recta, sa: number, sb: number, q1: V, q2: V) => {
    const q = (s: number): V => (sb === sa ? q1 : mas(q1, por(menos(q2, q1), (s - sa) / (sb - sa))));
    const tz = r.trozos;
    // Sólo los trozos que pueden solapar [sa, sb]: desde el primero con hasta > sa (búsqueda binaria)
    // hasta el primero con desde ≥ sb. Los demás no pasaban la comprobación de abajo; con las piezas
    // del ancho de una viga (miles por tramo, cada una sobre uno o dos trozos) recorrerlos todos
    // costaba la mitad de las cargas.
    const ord = ordenados(r);
    let i0 = 0;
    if (ord) {
      let hi0 = tz.length;
      while (i0 < hi0) {
        const mid = (i0 + hi0) >> 1;
        if (tz[mid]!.hasta > sa) hi0 = mid;
        else i0 = mid + 1;
      }
    }
    for (let i = i0; i < tz.length; i++) {
      const t = tz[i]!;
      if (ord && !(t.desde < sb)) break;
      const lo = Math.max(sa, t.desde);
      const hi = Math.min(sb, t.hasta);
      if (!(hi > lo)) continue;
      const [qlo, qhi] = [q(lo), q(hi)];
      if ("barra" in t && hi - lo <= 1e-6) {
        // Un trozo de redondeo (más corto que lo que el motor admite en una carga distribuida): su
        // fuerza en su centro con el momento de su reparto, exacto
        const d = hi - lo;
        const sm = (lo + hi) / 2;
        casos[c]!.barras.push({ tipo: "puntual", barra: t.barra, ejes: "global", x: sm - t.ip, F: por(mas(qlo, qhi), d / 2), M: cruz(r.e, por(menos(qhi, qlo), (d * d) / 12)) });
      } else if ("barra" in t) {
        casos[c]!.barras.push({ tipo: "distribuida", barra: t.barra, ejes: "global", qa: qlo, qb: qhi, a: lo - t.ip, b: hi - t.ip });
      } else {
        const d = hi - lo;
        const F = por(mas(qlo, qhi), d / 2);
        const M = mas(cruz(menos(P(r, lo), Xn(t.nudo, r)), F), cruz(r.e, por(mas(por(qlo, 1 / 6), por(qhi, 1 / 3)), d * d)));
        nodal(c, t.nudo, F, M);
      }
    }
  };

  /** Fuerza F y momento M aplicados en Q, en el punto σ de una recta. */
  const puntualEnRecta = (c: number, r: Recta, sigma: number, Q: V, F: V, M: V) => {
    const t = r.trozos.find((t) => sigma >= t.desde && sigma <= t.hasta)!;
    if ("barra" in t) casos[c]!.barras.push({ tipo: "puntual", barra: t.barra, ejes: "global", x: sigma - t.ip, F, M: mas(M, cruz(menos(Q, P(r, sigma)), F)) });
    else nodal(c, t.nudo, F, mas(M, cruz(menos(Q, Xn(t.nudo)), F)));
  };

  // Fase LV: lo que cae en el ancho de una viga, a la viga
  /** Recta del tramo de la viga de un ancho. */
  const rectasAncho = new Map<number, Recta>();
  const rectaAncho = (g: number): Recta => {
    let r = rectasAncho.get(g);
    if (!r) {
      const x = losas.anchos[g]!;
      rectasAncho.set(g, (r = piezas.rectasDe.get(x.viga)!.find((r) => r.tramo === x.tramo)!));
    }
    return r;
  };
  /**
   * Las σ de la cadena de un tramo, y si van en orden (lo están por construcción): con ellas, las
   * cortes de `piezaAViga` y el nudo de cada trozo salen por búsqueda binaria, con el mismo resultado
   * que el recorrido completo.
   */
  const sigmasCadena = new WeakMap<readonly { sigma: number }[], { s: number[]; ordenada: boolean }>();
  const sigmasDe = (cad: readonly { sigma: number }[]) => {
    let x = sigmasCadena.get(cad);
    if (!x) {
      const s = cad.map((n) => n.sigma);
      let ordenada = true;
      for (let i = 1; i < s.length && ordenada; i++) ordenada = s[i]! >= s[i - 1]!;
      sigmasCadena.set(cad, (x = { s, ordenada }));
    }
    return x;
  };
  /** Primer índice i con s[i] > v (s ordenada), o s.length. */
  const cotaSuperior = (s: readonly number[], v: number): number => {
    let lo = 0;
    let hi = s.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (s[mid]! > v) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  };
  /** Primer índice i con s[i] ≥ v (s ordenada), o s.length. */
  const cotaInferior = (s: readonly number[], v: number): number => {
    let lo = 0;
    let hi = s.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (s[mid]! >= v) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  };
  /**
   * La geometría de una pieza del ancho, que no depende de la carga ni del caso: sus σ, el ancho del
   * corte central y, para el momento de transporte, el coeficiente de cada nudo del eje. Se calcula
   * una vez por pieza (cada una recibe su peso y cada carga de superficie que la cubre: en el edificio
   * objetivo, 130 000 llamadas para 43 000 piezas) y la carga entra después en `piezaAViga`, con las
   * mismas operaciones y en el mismo orden que antes, así que los mismos bits.
   */
  type GeoPieza = { s0: number; s1: number; s2: number; wm: number; nudos: number[]; cn: number[]; cz: number[] } | null;
  const geoPiezas = new WeakMap<readonly Vec2[], GeoPieza>();
  const geoPieza = (g: number, v: readonly Vec2[]): GeoPieza => {
    const hecha = geoPiezas.get(v);
    if (hecha !== undefined) return hecha;
    const r = rectaAncho(g);
    const [ex, ey] = [r.e[0], r.e[1]];
    const sg = (X: Vec2) => (X[0] - r.O[0]) * ex + (X[1] - r.O[1]) * ey;
    const tau = (X: Vec2) => -(X[0] - r.O[0]) * ey + (X[1] - r.O[1]) * ex;
    const [p0, p1, p2] = v.map((X) => ({ s: sg(X), t: tau(X) })).sort((a, b) => a.s - b.s);
    const L = p2!.s - p0!.s;
    if (!(L > 0)) {
      geoPiezas.set(v, null);
      return null;
    }
    const wm = Math.abs(p1!.t - (p0!.t + ((p2!.t - p0!.t) * (p1!.s - p0!.s)) / L));
    const geo: GeoPieza = { s0: p0!.s, s1: p1!.s, s2: p2!.s, wm, nudos: [], cn: [], cz: [] };
    // El momento de transporte, m(σ) = w(σ)·(τ̄(σ)·n + Δz·ẑ) × q (τ̄, el desvío medio del corte), a los
    // nudos del eje con las funciones lineales entre ellos, integrado exacto (Simpson: es cúbico). La
    // suma es el momento de la pieza, y lo que recibe cada nudo no depende de cómo se triangula el
    // ancho (con un momento puntual en el centroide de cada pieza, un giro de la planta lo cambiaba).
    // Aquí quedan, por nudo, los coeficientes de n × q (cn) y de Δz·ẑ × q (cz)
    const cad = losas.anchos[g]!.tramo.cadena;
    const tl = p0!.t + ((p2!.t - p0!.t) * (p1!.s - p0!.s)) / L;
    const tm = (p1!.t + tl) / 2;
    for (const [a, b, wa, wb, ta, tb] of [
      [p0!.s, p1!.s, 0, wm, p0!.t, tm],
      [p1!.s, p2!.s, wm, 0, tm, p2!.t],
    ] as const) {
      if (!(b > a)) continue;
      const lin = (x: number, ya: number, yb: number) => ya + ((yb - ya) * (x - a)) / (b - a);
      // Coeficientes de n × q y de Δz·ẑ × q en σ = x
      const dens = (x: number): [number, number] => {
        const w = lin(x, wa, wb);
        return [w * lin(x, ta, tb), w];
      };
      const sc = sigmasDe(cad);
      // Las σ de la cadena dentro de (a, b): por búsqueda binaria si van en orden (las de un tramo
      // siempre), con el mismo resultado que el filtro de toda la cadena
      const cortes = sc.ordenada ? [a, ...sc.s.slice(cotaSuperior(sc.s, a), cotaInferior(sc.s, b)), b] : [a, ...sc.s.filter((x) => x > a && x < b), b];
      for (let i = 0; i + 1 < cortes.length; i++) {
        const [x0, x1] = [cortes[i]!, cortes[i + 1]!];
        const xm = (x0 + x1) / 2;
        let k: number;
        if (sc.ordenada) k = Math.max(0, cotaSuperior(sc.s, xm) - 1);
        else {
          k = cad.length - 1;
          while (k > 0 && cad[k]!.sigma > xm) k--;
        }
        // Fuera de la cadena, al nudo del extremo; dentro, a los dos que rodean el trozo
        const fuera = xm <= cad[0]!.sigma || k === cad.length - 1;
        const [s0, s1] = fuera ? [0, 1] : [cad[k]!.sigma, cad[k + 1]!.sigma];
        const N = (x: number) => (fuera ? 1 : (s1 - x) / (s1 - s0));
        const I = [0, 0, 0, 0];
        for (const [x, peso] of [
          [x0, 1],
          [xm, 4],
          [x1, 1],
        ] as const) {
          const [f1, f2] = dens(x);
          I[0]! += peso * f1 * N(x);
          I[1]! += peso * f2 * N(x);
          I[2]! += peso * f1 * (1 - N(x));
          I[3]! += peso * f2 * (1 - N(x));
        }
        const h = (x1 - x0) / 6;
        geo.nudos.push(cad[k]!.nudo);
        geo.cn.push(h * I[0]!);
        geo.cz.push(h * I[1]!);
        if (!fuera) {
          geo.nudos.push(cad[k + 1]!.nudo);
          geo.cn.push(h * I[2]!);
          geo.cz.push(h * I[3]!);
        }
      }
    }
    geoPiezas.set(v, geo);
    return geo;
  };
  /**
   * Carga de superficie uniforme q (global) sobre el triángulo v del ancho g, a su viga: la fuerza
   * repartida sobre el eje, q por el ancho del triángulo en cada σ, y el momento de transporte
   * A·(X_c − P(σ_c)) × q en σ_c. Con los vértices por σ (s0 ≤ s1 ≤ s2), el ancho crece linealmente
   * de 0 en s0 al del corte por el vértice central, wm, y vuelve a 0 en s2: dos cargas lineales
   * exactas que suman A = wm·(s2 − s0)/2. wm sale de la arista larga, así que dos vértices con casi
   * la misma σ (un giro de la planta la cambia en un redondeo) no lo alteran.
   */
  const piezaAViga = (c: number, g: number, v: readonly Vec2[], q: readonly number[]) => {
    const geo = geoPieza(g, v);
    if (!geo) return;
    const r = rectaAncho(g);
    const z = ctx.cotas[losas.anchos[g]!.k]!;
    const { s0, s1, s2, wm } = geo;
    if (s1 > s0) aplicarLineal(c, r, s0, s1, [0, 0, 0], por(q, wm));
    if (s2 > s1) aplicarLineal(c, r, s1, s2, por(q, wm), [0, 0, 0]);
    const nq = cruz([-r.e[1], r.e[0], 0], q);
    const zq = por(cruz([0, 0, 1], q), z - r.O[2]);
    for (let i = 0; i < geo.nudos.length; i++) nodal(c, geo.nudos[i]!, [0, 0, 0], mas(por(nq, geo.cn[i]!), por(zq, geo.cz[i]!)));
  };
  /** Carga lineal uniforme q (global, por metro) sobre el lado AB del ancho g, a su viga. */
  const ladoAViga = (c: number, g: number, A: Vec2, B: Vec2, q: readonly number[]) => {
    const r = rectaAncho(g);
    const z = ctx.cotas[losas.anchos[g]!.k]!;
    const sg = (X: Vec2) => (X[0] - r.O[0]) * r.e[0] + (X[1] - r.O[1]) * r.e[1];
    const L = Math.sqrt((B[0] - A[0]) * (B[0] - A[0]) + (B[1] - A[1]) * (B[1] - A[1]));
    const [sa, sb] = [sg(A), sg(B)];
    const Xm: V = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, z];
    const sm = (sa + sb) / 2;
    const F = por(q, L);
    if (Math.abs(sb - sa) > 1e-9 * Math.max(1, L)) {
      const f = por(q, L / Math.abs(sb - sa));
      aplicarLineal(c, r, Math.min(sa, sb), Math.max(sa, sb), f, f);
      puntualEnRecta(c, r, sm, P(r, sm), [0, 0, 0], cruz(menos(Xm, P(r, sm)), F));
    } else puntualEnRecta(c, r, sm, Xm, F, [0, 0, 0]);
  };

  /** El caso y las rectas de las cargas de una barra (fase BN): con un extremo en una losa inclinada, los de su segunda tanda. */
  const deBarra = (c: number, id: string): { c: number; rectas: readonly Recta[] } => {
    const real = inclinadas?.get(id);
    return real ? { c: c + nCasos, rectas: [real] } : { c, rectas: piezas.rectasDe.get(id) ?? [] };
  };

  /** Carga repartida sobre una pieza entre dos estaciones (en sus ejes), tramo a tramo. */
  const sobrePieza = (c: number, id: string, rectas: readonly Recta[], ejes: "global" | "local", q: readonly number[], qb: readonly number[] | undefined, desde: number | undefined, hasta: number | undefined, idCarga: string) => {
    const total = rectas.reduce((s, r) => Math.max(s, r.s0 + r.len), 0);
    const a = desde ?? 0;
    const b = hasta ?? total;
    const tol = ctx.op.epsGeom;
    if (a < -tol || b > total + tol || !(b > a)) {
      diag.error("carga/fuera-de-pieza", `La carga ${idCarga} va de ${a} a ${b} m, fuera de ${id} (de 0 a ${total.toPrecision(6)} m).`, [idCarga, id]);
      return;
    }
    const q2 = qb ?? q;
    const qEn = (s: number): V => (b === a ? [q[0]!, q[1]!, q[2]!] : mas(q, por(menos(q2, q), (s - a) / (b - a))));
    for (const r of rectas) {
      const lo = Math.max(a, r.s0);
      const hi = Math.min(b, r.s0 + r.len);
      if (!(hi > lo)) continue;
      // A4-11. El giro en el plano x-z y el factor por metro real se combinan:
      // f cos θ = 1, f sen θ = pendiente firmada. El eje y queda horizontal.
      const inclinada = (s: number, f: number, p: number): V => {
        const q = qEn(s);
        if (ejes === "global" || !p) return por(aGlobal(r, ejes, q), f) as V;
        return aGlobal(r, ejes, [q[0]! - p * q[2]!, f * q[1]!, q[2]! + p * q[0]!]);
      };
      // A4-11: una carga de viga va por metro real: bajo una losa o un paño inclinados, por lo que crece cada trozo
      if (r.tramo?.rampa !== undefined) {
        // LI7: en una viga que va con una rampa, también por metro real
        const pl = ctx.losas[r.tramo.rampa]!.plano!;
        const p = pl.gx * r.e[0]! + pl.gy * r.e[1]!;
        const f = Math.hypot(1, p);
        repartir(c, r, lo - r.s0, hi - r.s0, inclinada(lo, f, p), inclinada(hi, f, p));
        continue;
      }
      const kv = r.tipo === "viga" && ctx.inclinacion ? ctx.planta.get(ctx.vigas.find((v) => v.id === id)?.planta ?? "") : undefined;
      if (kv !== undefined && ctx.inclinacion!.enPlanta(kv)) {
        for (const [s0, s1, f, p] of ctx.inclinacion!.trozosPeso(kv, r.O, r.e, lo - r.s0, hi - r.s0)) repartir(c, r, s0, s1, inclinada(s0 + r.s0, f, p), inclinada(s1 + r.s0, f, p));
        continue;
      }
      repartir(c, r, lo - r.s0, hi - r.s0, aGlobal(r, ejes, qEn(lo)), aGlobal(r, ejes, qEn(hi)));
    }
  };

  // Momentos de una figura respecto al centro del modelo (en planta), y cota relativa de una planta
  // Los de una región, con sus vértices ya respecto al centro (A2-15): con las coordenadas absolutas, la
  // fórmula del área suma términos de orden x³, y a 1,5 km del origen el control sin pérdidas de una
  // losa de 10 m fallaba en los momentos (2,5e-9 con 1e-9 de tolerancia, «Es un fallo del compilador»)
  const alCentro = (p: readonly Vec2[]): Vec2[] => p.map((q) => [q[0] - centro[0], q[1] - centro[1]]);
  const regionAlCentro = (r: Region): Region => ({ contorno: alCentro(r.contorno), huecos: r.huecos.map(alCentro) });
  const momentosEnCentro = (r: Region): Momentos => momentosRegion(regionAlCentro(r));
  /** Los de la intersección de una región con una zona, también respecto al centro (sus triángulos van en las coordenadas que se le dan). */
  const interseccionEnCentro = (r: Region, z: readonly Vec2[]): Momentos => momentosInterseccion(regionAlCentro(r), alCentro(z));
  const cota = (planta: string) => ctx.cotas[ctx.planta.get(planta)!]! - centro[2];
  /** Losas y paños (C4) de la planta de una viga, con su región unida y su espesor (C2-g). */
  const regionesLosa = (i: number): RegionPeso[] => {
    const l = ctx.losas[i]!;
    return [
      ...(l.reticular?.abacos ?? []).map((ab) => ({ region: { contorno: ab, huecos: [] }, t: l.material.t, pp: l.reticular!.ppAbaco, en: losas.regiones[i]!, dz: l.losa.desnivel ?? 0 })),
      { region: losas.regiones[i]!, t: l.material.t, pp: l.pp, dz: l.losa.desnivel ?? 0 },
    ];
  };
  const regionesBajo = (v: Viga): RegionPeso[] => [
    ...ctx.losas.flatMap((l, i) => (l.losa.planta === v.planta && !l.rampa ? regionesLosa(i) : [])),
    ...ctx.panos.flatMap((p, i) => (p.pano.planta === v.planta && panos ? [{ region: panos.regiones[i]!, t: p.seccion.canto, pp: p.pano.pp, dz: p.pano.desnivel ?? 0 }] : [])),
  ];

  // Reparto de los paños (C4-e): a las rectas de sus viguetas y de las vigas de sus lados paralelos, y
  // a los nudos de los muros de sus lados paralelos
  /** Nudos de los receptores de borde del paño i: de una viga, su cadena; de un muro, los de sus lados en la cota. */
  const nudosBorde = (i: number): NudosBorde => {
    const { d } = panos!.marcos[i]!;
    const k = ctx.panos[i]!.k;
    const sd = (X: readonly number[]) => X[0]! * d[0] + X[1]! * d[1];
    const lados = (b: BordePano) => losas.ladosMuros.filter((l) => l.k === k && l.w === b.muro!.w && l.i === b.muro!.i);
    return {
      nudos: (b) => {
        if (b.tramo) {
          const t = b.tramo.t;
          return b.tramo.cadena.map((x) => ({ nudo: x.nudo, s: sd([t.A[0] + x.sigma * t.u[0], t.A[1] + x.sigma * t.u[1]]) })).sort((x, y) => x.s - y.s);
        }
        const ns = new Set(lados(b).flatMap((l) => l.nudos));
        return [...ns].map((nudo) => ({ nudo, s: sd(Xn(nudo)) })).sort((x, y) => x.s - y.s);
      },
      trozos: (b) => {
        if (b.tramo) return [[b.a, b.b]];
        const ts = lados(b)
          .map((l) => [Math.min(sd(l.A), sd(l.B)), Math.max(sd(l.A), sd(l.B))] as [number, number])
          .sort((x, y) => x[0] - y[0]);
        const r: [number, number][] = [];
        for (const t of ts) {
          const u = r[r.length - 1];
          if (u && t[0] <= u[1] + ctx.op.epsGeom) u[1] = Math.max(u[1], t[1]);
          else r.push([t[0], t[1]]);
        }
        return r;
      },
    };
  };
  const repartos = new Map<number, RepartoPano>();
  const reparto = (i: number) => {
    let x = repartos.get(i);
    if (!x) repartos.set(i, (x = new RepartoPano(panos!, i, nudosBorde(i))));
    return x;
  };
  const emisor = (c: number, i: number): EmisorPano => {
    const z = ctx.cotas[ctx.panos[i]!.k]!;
    const { d, n } = panos!.marcos[i]!;
    const nb = nudosBorde(i);
    /** Nudos del receptor por su estación en el marco del paño. */
    const nudosDe = (rec: Receptor): { nudo: number; s: number }[] => (rec.tipo === "vigueta" ? panos!.viguetas[rec.v]!.cadena.map((x) => ({ nudo: x.nudo, s: x.sigma })) : nb.nudos(rec.b));
    /** Punto (σ, η) del paño, a la cota de la planta. */
    const Q = (sg: number, eta: number): V => [sg * d[0] + eta * n[0], sg * d[1] + eta * n[1], z];
    /**
     * Fuerza f(σ) lineal de fa (en sa) a fb (en sb) sobre el lado de un muro: a sus nudos por la
     * palanca entre los dos que rodean cada trozo (exacta en fuerza y momento; el punto de aplicación
     * se lleva a cada nudo con su momento de transporte).
     */
    const enMuro = (b: BordePano, sa: number, sb: number, fa: V, fb: V) => {
      const ns = nb.nudos(b);
      const L = sb - sa;
      const f = (sg: number): V => (L > 0 ? mas(fa, por(menos(fb, fa), (sg - sa) / L)) : fa);
      const cortes = [sa, ...ns.map((x) => x.s).filter((x) => x > sa && x < sb), sb];
      for (let j = 0; j + 1 < cortes.length; j++) {
        const [s0, s1] = [cortes[j]!, cortes[j + 1]!];
        const [q0, q1] = [f(s0), f(s1)];
        const l = s1 - s0;
        let k = 0;
        while (k + 2 < ns.length && ns[k + 1]!.s <= (s0 + s1) / 2) k++;
        const [A, B] = [ns[k]!, ns[Math.min(k + 1, ns.length - 1)]!];
        // F y su primer momento respecto a A: l·(q0 + q1)/2 y (s0 − sA)·F + l²·(q0/6 + q1/3)
        const F = por(mas(q0, q1), l / 2);
        const S = mas(por(F, s0 - A.s), por(mas(por(q0, 1 / 6), por(q1, 1 / 3)), l * l));
        const FB = B.s > A.s ? por(S, 1 / (B.s - A.s)) : ([0, 0, 0] as V);
        const FA = menos(F, FB);
        nodal(c, A.nudo, FA, cruz(menos(Q(A.s, b.eta), Xn(A.nudo)), FA));
        if (B.nudo !== A.nudo) nodal(c, B.nudo, FB, cruz(menos(Q(B.s, b.eta), Xn(B.nudo)), FB));
      }
    };
    const rectaDe = (rec: Receptor): { r: Recta; s: (sigma: number) => number; X: (sigma: number) => V } => {
      if (rec.tipo === "vigueta") {
        const v = panos!.viguetas[rec.v]!;
        const r = piezas.rectasDe.get(v.id)![0]!;
        return { r, s: (sg) => sg - v.a, X: (sg) => [sg * d[0] + v.eta * n[0], sg * d[1] + v.eta * n[1], z] };
      }
      const tv = rec.b.tramo!;
      const r = piezas.rectasDe.get(tv.viga.id)!.find((x) => x.tramo === tv)!;
      const eta = rec.b.eta;
      const X = (sg: number): V => [sg * d[0] + eta * n[0], sg * d[1] + eta * n[1], z];
      return { r, s: (sg) => (X(sg)[0] - r.O[0]) * r.e[0] + (X(sg)[1] - r.O[1]) * r.e[1], X };
    };
    const momento = (rec: Receptor, sg: number, M: readonly number[]) => {
      const ns = nudosDe(rec);
      let k = 0;
      while (k + 2 < ns.length && ns[k + 1]!.s < sg) k++;
      const [a, b] = [ns[k]!, ns[Math.min(k + 1, ns.length - 1)]!];
      const w = b.s > a.s ? Math.min(1, Math.max(0, (sg - a.s) / (b.s - a.s))) : 0;
      if (w < 1) nodal(c, a.nudo, [0, 0, 0], por(M, 1 - w));
      if (w > 0) nodal(c, b.nudo, [0, 0, 0], por(M, w));
    };
    return {
      momento,
      lineal: (rec, sa, sb, qa, qb) => {
        if (rec.tipo === "borde" && rec.b.muro) return enMuro(rec.b, sa, sb, [qa[0]!, qa[1]!, qa[2]!], [qb[0]!, qb[1]!, qb[2]!]);
        const { r, s } = rectaDe(rec);
        const [a, b] = [s(sa), s(sb)];
        const [q1, q2]: [V, V] = [
          [qa[0]!, qa[1]!, qa[2]!],
          [qb[0]!, qb[1]!, qb[2]!],
        ];
        if (a <= b) aplicarLineal(c, r, a, b, q1, q2);
        else aplicarLineal(c, r, b, a, q2, q1);
        // Una viga con el eje bajo el forjado (C1-c): el transporte vertical de la carga
        const dz = z - r.O[2];
        if (dz !== 0) momento(rec, (sa + sb) / 2, cruz([0, 0, dz], por(mas(q1, q2), (sb - sa) / 2)));
      },
      puntual: (rec, sg, F) => {
        if (rec.tipo === "borde" && rec.b.muro) {
          // Una fuerza concentrada: a los dos nudos que la rodean por la palanca
          const ns = nb.nudos(rec.b);
          let k = 0;
          while (k + 2 < ns.length && ns[k + 1]!.s < sg) k++;
          const [A, B] = [ns[k]!, ns[Math.min(k + 1, ns.length - 1)]!];
          const w = B.s > A.s ? (sg - A.s) / (B.s - A.s) : 0;
          const [FA, FB] = [por(F, 1 - w), por(F, w)];
          nodal(c, A.nudo, FA, cruz(menos(Q(A.s, rec.b.eta), Xn(A.nudo)), FA));
          if (B.nudo !== A.nudo) nodal(c, B.nudo, FB, cruz(menos(Q(B.s, rec.b.eta), Xn(B.nudo)), FB));
          return;
        }
        const { r, s, X } = rectaDe(rec);
        puntualEnRecta(c, r, s(sg), X(sg), [F[0]!, F[1]!, F[2]!], [0, 0, 0]);
      },
      aNudo: (nudo, Q, F, M) => nodal(c, nudo, F, mas(M, cruz(menos([Q[0], Q[1], z], Xn(nudo)), F))),
    };
  };
  const panosDe = (planta: string) => ctx.panos.flatMap((p, i) => (p.pano.planta === planta && panos?.porPano[i]!.length ? [i] : []));
  /** Reparte una carga lineal q sobre los lados que caen en los paños de la planta; devuelve lo que queda fuera (m). */
  const linealEnPanos = (c: number, planta: string, lados: readonly (readonly [Vec2, Vec2])[], q: V): number => {
    let fuera = 0;
    const lista = panosDe(planta).map((i) => ({ i, region: panos!.regiones[i]! }));
    for (const [A, B] of lados) {
      const L = Math.sqrt((B[0] - A[0]) * (B[0] - A[0]) + (B[1] - A[1]) * (B[1] - A[1]));
      let cubierto = 0;
      for (const t of trozosEnPanos(A, B, lista)) cubierto += reparto(t.i).segmento(t.A, t.B, q, emisor(c, t.i));
      fuera += Math.max(0, L - cubierto);
    }
    return fuera;
  };

  // Fase LI: lo que crece la superficie de cada losa inclinada (1/cos θ). Las cargas se calculan en
  // planta con su total verdadero; `inclinarModelo` las reparte después sin cambiar su resultante
  const inc = ctx.inclinacion;
  const crece = (losa: number) => (inc ? inc.crece(losa) : 1);
  /** LI-c: una carga de superficie va por superficie real o en proyección horizontal. */
  const medidaReal = (carga: Extract<CargaFisica, { tipo: "superficie" }>) => {
    if (carga.medida) return carga.medida === "real";
    const t = ctx.casos[ctx.caso.get(carga.caso)!]!.accion?.tipo;
    return t !== "Q" && t !== "S";
  };
  const conMedida = (q: readonly number[], k: number): readonly number[] => (k === 1 ? q : por(q, k));
  /** El peso de una viga (w por metro real) de la estación a a la b de su recta, con lo que crece bajo una losa inclinada. */
  const pesoViga = (r: Recta, k: number, a: number, b: number, w: number) => {
    // LI7: una viga que va con una rampa, por lo que crece con su pendiente
    if (r.tramo?.rampa !== undefined) {
      const f = creceEnRampa(ctx, r);
      return repartir(cPeso, r, a, b, [0, 0, -w * f], [0, 0, -w * f]);
    }
    if (!inc?.enPlanta(k)) return repartir(cPeso, r, a, b, [0, 0, -w], [0, 0, -w]);
    for (const [s0, s1, f] of inc.trozosPeso(k, r.O, r.e, a, b)) repartir(cPeso, r, s0, s1, [0, 0, -w * f], [0, 0, -w * f]);
  };

  // Peso propio (C1-h): vigas en toda su longitud (bajo losa, sólo su descuelgue, C2-g); pilares, tramo a tramo con su sección
  const cPeso = ctx.casos.findIndex((c) => c.pesoPropio === true);
  if (cPeso >= 0) {
    for (const p of ctx.pilares) {
      const rs = piezas.rectasDe.get(p.id) ?? [];
      if (!rs.length) continue;
      const kb = ctx.planta.get(p.desde)!;
      const kh = ctx.planta.get(p.hasta)!;
      const zb = ctx.cotas[kb]!;
      for (let k = kb; k > kh; k--) {
        const w = ctx.secciones.get(seccionTramo(ctx, p, k - 1))!.peso;
        // LI8: con el cambio de sección en una rampa, cada sección pesa hasta ella
        const [z0, z1] = [piezas.cambiosPilar.get(`${p.id}@${k}`) ?? ctx.cotas[k]!, piezas.cambiosPilar.get(`${p.id}@${k - 1}`) ?? (k - 1 === kh ? piezas.cabezasRampa.get(p.id) : undefined) ?? ctx.cotas[k - 1]!];
        // PF: el tramo, en la recta de su eje (la que empieza en su base o antes)
        const r = rs.findLast((x) => x.O[2] <= z0) ?? rs[0]!;
        if (w > 0 && z1 > z0) repartir(cPeso, r, z0 - zb - r.s0, z1 - zb - r.s0, [0, 0, -w], [0, 0, -w]);
      }
    }
    for (const v of ctx.vigas) {
      const sc = ctx.secciones.get(v.seccion)!;
      const w = sc.peso;
      if (!(w > 0)) continue;
      const dePlanta = regionesBajo(v);
      const k = ctx.planta.get(v.planta)!;
      for (const r of piezas.rectasDe.get(v.id) ?? []) {
        // LI8: el tramo que va con una rampa está bajo ella (y no bajo lo de la planta, que queda a otra cota)
        const regiones = r.tramo?.rampa !== undefined ? regionesLosa(r.tramo.rampa) : dePlanta;
        const dv = r.tramo?.rampa !== undefined ? 0 : (ctx.desnivelViga.get(v.id) ?? 0);
        if (sc.material !== "hormigon" || sc.forma !== "rectangular" || sc.huella?.tipo !== "rectangulo") {
          pesoViga(r, k, 0, r.len, w);
          continue;
        }
        const enMuros = tramosSobreMuros(r, k, ctx.muros, ctx.op.epsSnap);
        if (!regiones.length && !enMuros.length) {
          pesoViga(r, k, 0, r.len, w);
          continue;
        }
        // C2-g bajo las losas y los paños; A-9 sobre los muros
        const bajo = regiones.length ? pesoBajoLosa(r, w, sc.huella.b, sc.canto, regiones, ctx.op.epsGeom, dv) : [{ desde: 0, hasta: r.len, w }];
        const sobre = v.posicion === "peraltada" ? (w / (sc.huella.b * sc.canto)) * Math.max(0, dv) : 0;
        for (const t of quitarMuros(bajo, enMuros, sc.huella.b, sobre)) if (t.w > 0) pesoViga(r, k, t.desde, t.hasta, t.w);
      }
    }
    // Barras (fase BN): γ·A por metro de su longitud real
    for (const b of ctx.barras) {
      const w = ctx.secciones.get(b.seccion)!.peso;
      const { c, rectas } = deBarra(cPeso, b.id);
      for (const r of rectas) if (w > 0) repartir(c, r, 0, r.len, [0, 0, -w], [0, 0, -w]);
    }
    // Losas: su pp, por lámina (C2-g); en un reticular, el de la zona aligerada o el de los ábacos (C4-i)
    losas.laminas.forEach((l, i) => {
      const lc = ctx.losas[l.losa]!;
      const pp = l.abaco ? lc.reticular!.ppAbaco : lc.pp;
      if (pp > 0) lamina(cPeso, i, [0, 0, -pp * crece(l.losa)]);
    });
    // Fase LV: el de las piezas en el ancho de las vigas, a la viga
    for (const pa of losas.piezasAncho) {
      const lc = ctx.losas[pa.losa]!;
      const pp = pa.abaco ? lc.reticular!.ppAbaco : lc.pp;
      if (pp > 0) piezaAViga(cPeso, pa.ancho, pa.v, [0, 0, -pp * crece(pa.losa)]);
    }
    ctx.losas.forEach((l, i) => {
      // Con las láminas o las piezas del ancho (A2-16: una losa de 0,5 m sobre una viga de 30 queda
      // entera en el ancho y sus tiras, sin láminas, y su peso, que va a la viga, no se contaba aquí)
      if (!losas.laminas.some((x) => x.losa === i) && !losas.piezasAncho.some((x) => x.losa === i)) return;
      if (l.pp > 0) sumarSuperficie(fisicas[cPeso]!, momentosEnCentro(losas.regiones[i]!), cota(l.losa.planta), [0, 0, -l.pp * crece(i)]);
      // Ábacos: la diferencia con la zona aligerada sobre su parte dentro de la losa unida
      const dif = l.reticular ? l.reticular.ppAbaco - l.reticular.ppAligerada : 0;
      if (dif !== 0) for (const ab of losas.abacosUnidos.get(i) ?? []) sumarSuperficie(fisicas[cPeso]!, interseccionEnCentro(losas.regiones[i]!, ab), cota(l.losa.planta), [0, 0, -dif * crece(i)]);
    });
    // Paños (C4-f): su pp, repartido a las viguetas; la física, sobre el paño unido
    for (const i of ctx.panos.flatMap((_, i) => (panos?.porPano[i]!.length ? [i] : []))) {
      const p = ctx.panos[i]!;
      if (!(p.pano.pp > 0)) continue;
      // LI5: en un paño inclinado, por su superficie real
      const pp = p.pano.pp * crece(Inclinacion.pano(i));
      reparto(i).superficie([0, 0, -pp], null, emisor(cPeso, i));
      sumarSuperficie(fisicas[cPeso]!, momentosEnCentro(panos!.regiones[i]!), cota(p.pano.planta), [0, 0, -pp]);
    }
    // Muros (C3-g): γ·t por lámina; la física, por franjas sin los huecos
    losas.muros.forEach((lm, j) => {
      const m = ctx.muros[lm.w]!;
      if (m.gamma * m.material.t > 0) lamina(cPeso, nLosas + j, [0, 0, -m.gamma * m.material.t]);
    });
    const plan = losas.planMuros;
    for (const pa of plan?.panos ?? []) {
      const m = ctx.muros[pa.w]!;
      const w = m.gamma * m.material.t;
      if (!(w > 0)) continue;
      for (const f of franjas(pa))
        for (const [za, zb] of franjasLibres(plan!, pa, f.sm, ctx.cotas[pa.k + 1]!, ctx.cotas[pa.k]!)) {
          const A = f.L * (zb - za);
          sumarPuntual(fisicas[cPeso]!, [f.A[0] + (f.u[0] * f.L) / 2 - centro[0], f.A[1] + (f.u[1] * f.L) / 2 - centro[1], (za + zb) / 2 - centro[2]], [0, 0, -w * A], [0, 0, 0]);
        }
    }
    // Solape muro–losa (C3-g): γ·(t/2)·e·f hacia arriba por lado cubierto, con f lo que la losa ocupa
    // del muro que llega: con el plano medio, e/2 en la cabeza del de debajo y e/2 en la base del de
    // encima; con RV-b (la cota es la cara superior), todo el canto en la cabeza del de debajo y nada en
    // la base del de encima (A2-58: antes, e/2 y e/2 también con RV-b)
    const [fDebajo, fEncima] = SOLAPE_MURO_LOSA[ctx.op.planoForjado];
    for (const ld of losas.ladosMuros) {
      const m = ctx.muros[ld.w]!;
      const L = Math.sqrt((ld.B[0] - ld.A[0]) * (ld.B[0] - ld.A[0]) + (ld.B[1] - ld.A[1]) * (ld.B[1] - ld.A[1]));
      const u: Vec2 = [(ld.B[0] - ld.A[0]) / L, (ld.B[1] - ld.A[1]) / L];
      const M: Vec2 = [(ld.A[0] + ld.B[0]) / 2, (ld.A[1] + ld.B[1]) / 2];
      const idPlanta = ctx.plantas[ld.k]!.id;
      let e = 0;
      for (const s of [1, -1]) {
        const q: Vec2 = [M[0] - (s * u[1] * m.material.t) / 4, M[1] + (s * u[0] * m.material.t) / 4];
        const i = ctx.losas.findIndex((l, li) => l.losa.planta === idPlanta && !l.rampa && puntoEnRegion(q, losas.regiones[li]!));
        if (i >= 0) e += ctx.losas[i]!.material.t;
      }
      const qz = m.gamma * (m.material.t / 2) * e * ((ld.debajo ? fDebajo : 0) + (ld.encima ? fEncima : 0));
      if (!(qz > 0)) continue;
      nodal(cPeso, ld.nudos[0], [0, 0, (qz * L) / 4], [0, 0, 0]);
      nodal(cPeso, ld.nudos[1], [0, 0, (qz * L) / 2], [0, 0, 0]);
      nodal(cPeso, ld.nudos[2], [0, 0, (qz * L) / 4], [0, 0, 0]);
      sumarLineal(fisicas[cPeso]!, [ld.A[0] - centro[0], ld.A[1] - centro[1], ctx.cotas[ld.k]! - centro[2]], [u[0], u[1], 0], L, [0, 0, qz], [0, 0, qz]);
    }
  }

  /**
   * Una zona de viento en una losa (`sinSembrar`): cada lámina lleva la carga por la parte de ella que cae en la zona,
   * y cada pieza del ancho de una viga, lo mismo a su viga. La fuerza es la de la zona, exacta (se comprueba).
   */
  const zonaDeViento = (c: number, carga: CargaZona) => {
    const i = ctx.losas.findIndex((l) => l.losa.id === carga.losa);
    const q = medidaReal(carga) ? conMedida(carga.q, crece(i)) : carga.q;
    const zc = cota(carga.planta);
    let A = 0;
    const sumar = (p: readonly Vec2[], f: number) => {
      const m = momentosRegion({ contorno: alCentro(p), huecos: [] });
      sumarSuperficie(fisicas[c]!, { A: m.A * f, Sx: m.Sx * f, Sy: m.Sy * f }, zc, q);
      A += m.A * f;
    };
    const [partes, partesA] = [losas.partesSuperficie.get(carga.id) ?? [], losas.partesAncho.get(carga.id) ?? []];
    (losas.superficies.get(carga.id) ?? []).forEach((l, j) => {
      lamina(c, l, por(q, partes[j]!));
      sumar(losas.laminas[l]!.nudos.map((n): Vec2 => [topo.nudos[n]!.x, topo.nudos[n]!.y]), partes[j]!);
    });
    (losas.superficiesAncho.get(carga.id) ?? []).forEach((j, n) => {
      const pa = losas.piezasAncho[j]!;
      piezaAViga(c, pa.ancho, pa.v, por(q, partesA[n]!));
      sumar(pa.v, partesA[n]!);
    });
    const exacta = interseccionEnCentro(losas.regiones[i]!, carga.zona).A;
    if (Math.abs(A - exacta) > 1e-6 * Math.max(1, exacta)) diag.error("viento/zona-sin-malla", `El viento de la zona ${carga.id} no cae entero en la malla de la losa ${carga.losa}: ${A.toFixed(4)} m² de ${exacta.toFixed(4)}.`, [carga.losa!]);
  };

  for (const carga of ctx.cargas) {
    const c = ctx.caso.get(carga.caso)!;
    if (carga.tipo === "puntual") {
      const k = ctx.planta.get(carga.planta)!;
      const Q: V = [carga.x, carga.y, ctx.cotas[k]!];
      const F: V = carga.F ? [...carga.F] : [0, 0, 0];
      const M: V = carga.M ? [...carga.M] : [0, 0, 0];
      const destino = topo.localizar(k, [carga.x, carga.y]);
      const enLosa = losas.puntos.get(carga.id);
      // En un paño (C4-e): a sus viguetas
      const enPano = !destino && enLosa === undefined ? panosDe(carga.planta).find((i) => distanciaARegion([carga.x, carga.y], panos!.regiones[i]!) <= 1e-9) : undefined;
      // Fase LV: en el ancho de una viga, fuera de su eje, a la viga
      const enAncho = !destino && enLosa === undefined && enPano === undefined ? losas.puntosAncho.get(carga.id) : undefined;
      // SP-5: una puntual sólo horizontal en una losa con diafragma rígido, al nudo del diafragma más
      // cercano con su momento de transporte (Mz: el nudo está en la cota de la planta). También si cae
      // en el eje de una viga del diafragma (A2-11: la del viento en la viga central le dejaba un
      // cortante lateral que no existe); en un nudo, a ese nudo, como siempre
      const libre = destino ? destino.tipo !== "nudo" : enLosa === undefined && enPano === undefined && enAncho === undefined;
      const sinPunto = libre && alDiafragma(ctx, k, carga);
      // LI3 (LI-f): la del viento del programa en una cubierta inclinada, que no tiene diafragma (LI-a):
      // repartida entre los nudos de las losas inclinadas de la planta, por su área tributaria en planta
      // y con una variación lineal a través del viento, para que den su resultante y su momento respecto
      // a la vertical (los de la puntual en su punto, exactos). Lo exacto son las plantas semirrígidas (VS6)
      const fN = Math.hypot(F[0], F[1]);
      // A4-8: lo mismo en una cubierta de paños de viguetas inclinados y sin losas, donde el viento del
      // programa llega a la cabeza de un pilar: repartida entre los nudos de las viguetas inclinadas
      const esViento = ctx.casos[c]?.accion?.familia === "viento" && F[2] === 0 && M[0] === 0 && M[1] === 0;
      const viguetasInclinadas =
        esViento && fN > 0 && panos && !ctx.losas.some((l) => l.losa.planta === carga.planta && !l.rampa) && diafragmaDe(ctx, k) === "rigido" ? panos.viguetas.filter((v) => v.k === k && ctx.panos[v.pano]!.plano) : [];
      // En una planta con losas horizontales y sin diafragma rígido, lo mismo entre los nudos de esas losas
      const enLosas = esViento && fN > 0 && vientoEnLosas(ctx, k, carga);
      if (viguetasInclinadas.length || enLosas || (sinPunto && fN > 0 && soloEnFaldon(ctx, carga))) {
        const areas = new Map<number, number>();
        for (const v of viguetasInclinadas) {
          const s = ctx.panos[v.pano]!.pano.intereje;
          v.cadena.forEach((e, i) => {
            const largo = ((i > 0 ? e.sigma - v.cadena[i - 1]!.sigma : 0) + (i + 1 < v.cadena.length ? v.cadena[i + 1]!.sigma - e.sigma : 0)) / 2;
            areas.set(e.nudo, (areas.get(e.nudo) ?? 0) + s * largo);
          });
        }
        if (!viguetasInclinadas.length) for (const l of losas.laminas) {
          const lc = ctx.losas[l.losa]!;
          if (l.k !== k || (enLosas ? !!lc.plano : !lc.plano || lc.rampa)) continue;
          const X = l.nudos.map((n) => Xn(n));
          const A = 0.5 * Math.abs((X[2]![0] - X[0]![0]) * (X[3]![1] - X[1]![1]) - (X[2]![1] - X[0]![1]) * (X[3]![0] - X[1]![0]));
          for (const n of l.nudos) areas.set(n, (areas.get(n) ?? 0) + A / 4);
        }
        const ns = [...areas.keys()].sort((a, b) => a - b);
        // p, perpendicular a la fuerza: el momento respecto a la vertical de una fuerza en r es −|F|·(r·p)
        const pp: Vec2 = [-F[1] / fN, F[0] / fN];
        let [At, St] = [0, 0];
        for (const n of ns) {
          At += areas.get(n)!;
          St += areas.get(n)! * (Xn(n)[0] * pp[0] + Xn(n)[1] * pp[1]);
        }
        const tc = St / At;
        let It = 0;
        for (const n of ns) It += areas.get(n)! * (Xn(n)[0] * pp[0] + Xn(n)[1] * pp[1] - tc) ** 2;
        const beta = It > 0 ? (At / It) * (Q[0] * pp[0] + Q[1] * pp[1] - tc - M[2] / fN) : 0;
        sumarPuntual(fisicas[c]!, menos(Q, centro), F, M);
        for (const n of ns) {
          const w = (areas.get(n)! * (1 + beta * (Xn(n)[0] * pp[0] + Xn(n)[1] * pp[1] - tc))) / At;
          nodal(c, n, [F[0] * w, F[1] * w, 0], [0, 0, 0]);
        }
        (enLosas ? enPlanta : enFaldones).push(carga.id);
        continue;
      }
      const diafragma = sinPunto ? piezas.diafragmas.find((d) => d.k === k) : undefined;
      if (diafragma) {
        let n = diafragma.nudos[0]!;
        let dmin = Infinity;
        for (const m of diafragma.nudos) {
          const d = Math.hypot(Xn(m)[0] - Q[0], Xn(m)[1] - Q[1]);
          if (d < dmin) [dmin, n] = [d, m];
        }
        const [dx, dy] = [Q[0] - Xn(n)[0], Q[1] - Xn(n)[1]];
        sumarPuntual(fisicas[c]!, menos(Q, centro), F, M);
        nodal(c, n, F, [M[0], M[1], M[2] + dx * F[1] - dy * F[0]]);
        deDiafragma.push(carga.id);
        continue;
      }
      if (!destino && enLosa === undefined && enPano === undefined && enAncho === undefined) {
        diag.error("carga/sin-destino", `La carga ${carga.id} no cae sobre ningún pilar, nudo, viga, losa ni paño de la planta ${carga.planta} (tolerancia ${ctx.op.epsSnap} m).`, [carga.id]);
        continue;
      }
      sumarPuntual(fisicas[c]!, menos(Q, centro), F, M);
      if (enPano !== undefined) reparto(enPano).puntual([carga.x, carga.y], F, M, emisor(c, enPano));
      else if (enAncho !== undefined) {
        const r = rectaAncho(enAncho);
        const sg = (Q[0] - r.O[0]) * r.e[0] + (Q[1] - r.O[1]) * r.e[1];
        puntualEnRecta(c, r, sg, Q, F, M);
      } else if (!destino) nodal(c, enLosa!, F, mas(M, cruz(menos(Q, Xn(enLosa!)), F)));
      else if (destino.tipo === "nudo") nodal(c, destino.nudo, F, mas(M, cruz(menos(Q, Xn(destino.nudo)), F)));
      else {
        const r = piezas.rectasDe.get(destino.tramo.viga.id)!.find((r) => r.tramo === destino.tramo)!;
        puntualEnRecta(c, r, destino.sigma, Q, F, M);
      }
    } else if (carga.tipo === "superficie") {
      // C2-h: por lámina entera; la resultante física, sobre la losa (o la zona ∩ las losas) unida
      const real = inc !== null && medidaReal(carga);
      const qEn = (losa: number) => (real ? conMedida(carga.q, crece(losa)) : carga.q);
      if (sinSembrar(carga) && carga.losa !== undefined) {
        zonaDeViento(c, carga);
        continue;
      }
      for (const l of losas.superficies.get(carga.id) ?? []) lamina(c, l, qEn(losas.laminas[l]!.losa));
      for (const j of losas.superficiesAncho.get(carga.id) ?? []) piezaAViga(c, losas.piezasAncho[j]!.ancho, losas.piezasAncho[j]!.v, qEn(losas.piezasAncho[j]!.losa));
      const zona = losas.zonasUnidas.get(carga.id) ?? (carga.zona && panosDe(carga.planta).length ? carga.zona.map((x) => [x[0], x[1]] as Vec2) : undefined);
      // La intersección de dos polígonos sin área común no da 0 exacto sino un resto de redondeo
      // (hasta 1e-12 m²): con «> 0», una zona entera fuera de las losas perdía su carga con sólo un
      // aviso (A2-7). El umbral es relativo al área de la zona
      const umbral = zona ? 1e-9 * Math.abs(areaConSigno(zona)) : 0;
      let A = 0;
      ctx.losas.forEach((l, i) => {
        if (l.losa.planta !== carga.planta || carga.pano !== undefined || (carga.losa !== undefined && l.losa.id !== carga.losa)) return;
        // LI2: a una rampa, las que nombran su losa y las de toda la planta
        if (l.rampa && carga.losa === undefined && carga.zona) return;
        const m = zona ? interseccionEnCentro(losas.regiones[i]!, zona) : momentosEnCentro(losas.regiones[i]!);
        A += m.A;
        sumarSuperficie(fisicas[c]!, m, cota(carga.planta), qEn(i));
      });
      // Paños (C4-e): la parte que cae en ellos, a sus viguetas; la física, sobre el paño unido
      for (const i of panosDe(carga.planta)) {
        if (carga.losa !== undefined || (carga.pano !== undefined && ctx.panos[i]!.pano.id !== carga.pano)) continue;
        const m = zona ? interseccionEnCentro(panos!.regiones[i]!, zona) : momentosEnCentro(panos!.regiones[i]!);
        if (!(m.A > umbral)) continue;
        A += m.A;
        const qp = qEn(Inclinacion.pano(i));
        reparto(i).superficie(qp, zona ?? null, emisor(c, i));
        sumarSuperficie(fisicas[c]!, m, cota(carga.planta), qp);
      }
      const Az = zona ? Math.abs(areaConSigno(zona)) : A;
      const conPanos = ctx.panos.some((p) => p.pano.planta === carga.planta);
      if (!(A > umbral)) diag.error("carga/fuera-de-losa", `La carga ${carga.id} no cae sobre ninguna losa${conPanos ? " ni ningún paño" : ""} de la planta ${carga.planta}.`, [carga.id]);
      else if (Az - A > 1e-6 * Az && !sinSembrar(carga))
        diag.aviso(
          "carga/zona-fuera-de-losa",
          `${(Az - A).toFixed(3)} m² de la zona de la carga ${carga.id} caen fuera de las losas${conPanos ? " y los paños" : ""}${carga.losa ? ` (o de la losa ${carga.losa})` : carga.pano ? ` (o del paño ${carga.pano})` : ""} y no son carga (C2-h).`,
          [carga.id],
          { area: Az - A },
        );
    } else if (carga.tipo === "lineal") {
      // C2-h: a los nudos de sus aristas (exacto con las funciones lineales del borde de la lámina)
      // A4-11: por metro real: en una losa o un paño inclinados, cada tramo con lo que crece (1/cos de su pendiente)
      const kl = ctx.planta.get(carga.planta)!;
      const incL = inc?.enPlanta(kl) ? inc : null;
      // La pendiente se mide una vez por recta dibujada, con sus trozos (`trozosPeso`, como el peso de una viga),
      // y no lado a lado del arreglo: el plano de una losa sigue un poco fuera de ella (`alcance`), y un lado que
      // acaba junto a su borde salía inclinado aunque la viga que lleva la carga sea horizontal
      const rectasL = incL
        ? carga.puntos.slice(1).flatMap((B, i) => {
            const A = carga.puntos[i]!;
            const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
            if (!(L > 0)) return [];
            const e = [(B[0] - A[0]) / L, (B[1] - A[1]) / L] as const;
            return [{ A, e, L, trozos: incL.trozosPeso(kl, A, e, 0, L) }];
          })
        : [];
      /** Un lado (o un trozo suyo), partido donde cambia de plano: [A, B, factor]. */
      const partes = (A: Vec2, B: Vec2): [Vec2, Vec2, number][] => {
        const l = Math.hypot(B[0] - A[0], B[1] - A[1]);
        if (!rectasL.length || !(l > 0)) return [[A, B, 1]];
        // La recta dibujada de la que es el lado: la más cercana a sus dos extremos
        const lejos = (r: (typeof rectasL)[number], X: Vec2) => {
          const s = Math.min(r.L, Math.max(0, (X[0] - r.A[0]) * r.e[0] + (X[1] - r.A[1]) * r.e[1]));
          return Math.hypot(X[0] - r.A[0] - s * r.e[0], X[1] - r.A[1] - s * r.e[1]);
        };
        let r = rectasL[0]!;
        let d = Infinity;
        for (const x of rectasL) {
          const dx = Math.max(lejos(x, A), lejos(x, B));
          if (dx < d) [r, d] = [x, dx];
        }
        const s = (X: Vec2) => (X[0] - r.A[0]) * r.e[0] + (X[1] - r.A[1]) * r.e[1];
        const [sa, sb] = [s(A), s(B)];
        // Los cambios de plano dentro del lado (no los que caen en sus extremos, a ε_geom)
        const tol = Math.min(ctx.op.epsGeom, l / 4);
        const cortes = r.trozos.slice(1).map(([s0]) => (s0 - sa) / (sb - sa)).filter((x) => x * l > tol && (1 - x) * l > tol).sort((x, y) => x - y);
        const en = (x: number): Vec2 => (x === 0 ? A : x === 1 ? B : [A[0] + x * (B[0] - A[0]), A[1] + x * (B[1] - A[1])]);
        const xs = [0, ...cortes, 1];
        return xs.slice(1).map((x1, i) => {
          const m = sa + ((xs[i]! + x1) / 2) * (sb - sa);
          return [en(xs[i]!), en(x1), (r.trozos.find((z) => m <= z[1]) ?? r.trozos.at(-1)!)[2]];
        });
      };
      /** Lo que mide de verdad cada metro en planta de una arista de la malla. */
      const realDe = (A: readonly number[], B: readonly number[]) => {
        if (!incL) return 1;
        const [P, Q]: [Vec2, Vec2] = [[A[0]!, A[1]!], [B[0]!, B[1]!]];
        const L = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
        return L > 0 ? partes(P, Q).reduce((s, [X, Y, f]) => s + f * Math.hypot(Y[0] - X[0], Y[1] - X[1]), 0) / L : 1;
      };
      for (const [a, b] of losas.lineas.get(carga.id) ?? []) {
        const [Xa, Xb] = [Xn(a), Xn(b)];
        const L = norma(menos(Xb, Xa)) * realDe(Xa, Xb);
        nodal(c, a, por(carga.q, L / 2), [0, 0, 0]);
        nodal(c, b, por(carga.q, L / 2), [0, 0, 0]);
      }
      // Fase LV: los lados en el ancho de una viga, a la viga
      for (const x of losas.lineasAncho.get(carga.id) ?? []) for (const [A, B, f] of partes(x.A, x.B)) ladoAViga(c, x.ancho, A, B, f === 1 ? carga.q : por(carga.q, f));
      // C4-e: los lados que no van sobre la malla ni sobre un muro, a los paños; en una planta sin
      // losas ni muros, toda la polilínea. Lo que no cubran se perdería: error
      const unida = losas.lineasUnidas.get(carga.id);
      const p: Vec2[] = unida ?? carga.puntos.map((x) => [x[0], x[1]] as Vec2);
      const sueltos: [Vec2, Vec2][] = unida ? (losas.lineasFuera.get(carga.id) ?? []) : p.slice(1).map((B, i) => [p[i]!, B]);
      if (sueltos.length) {
        let fuera = 0;
        if (!incL) fuera = linealEnPanos(c, carga.planta, sueltos, [carga.q[0], carga.q[1], carga.q[2]]);
        else for (const [A, B] of sueltos) for (const [A2, B2, f] of partes(A, B)) fuera += linealEnPanos(c, carga.planta, [[A2, B2]], [carga.q[0] * f, carga.q[1] * f, carga.q[2] * f]);
        if (fuera > ctx.op.epsGeom)
          diag.error(
            "carga/fuera-de-losa",
            `La carga lineal ${carga.id} no va entera sobre las losas, los paños o los ejes de los muros de la planta ${carga.planta}: ${fuera.toFixed(3)} m caen fuera y se perderían.`,
            [carga.id],
            { longitud: fuera },
          );
      }
      const z = ctx.cotas[ctx.planta.get(carga.planta)!]!;
      for (let i = 0; i + 1 < p.length; i++) {
        for (const [A2, B2, f] of partes(p[i]!, p[i + 1]!)) {
          const X1: V = [A2[0], A2[1], z];
          const d = menos([B2[0], B2[1], z], X1);
          const L = norma(d);
          const qf = f === 1 ? carga.q : por(carga.q, f);
          sumarLineal(fisicas[c]!, menos(X1, centro), por(d, 1 / L), L, qf, qf);
        }
      }
    } else if (carga.tipo === "empuje") {
      // C3-h: por lámina con su valor en cada nudo; la física, por franjas sin los huecos
      const plan = losas.planMuros!;
      const w = ctx.muros.findIndex((m) => m.muro.id === carga.muro);
      const m = ctx.muros[w]!;
      const ley = plan.empujes.get(carga.id)!;
      const base = ctx.cotas[m.kb]!;
      const [a, b] = [base + carga.z0, base + carga.z1];
      const p = (z: number) => carga.p0 + ((carga.p1 - carga.p0) * (z - a)) / (b - a);
      // Empuja hacia el otro lado: −n del lado del terreno (n izquierda = (−u_y, u_x))
      const s = carga.lado === "izquierdo" ? -1 : 1;
      const dir = (u: Vec2): V => [-s * u[1], s * u[0], 0];
      losas.muros.forEach((lm, j) => {
        if (lm.w !== w) return;
        const zm = (lm.z0 + lm.z1) / 2;
        if (!(zm > ley.z0 && zm < ley.z1)) return;
        const d = dir(lm.eje1);
        laminaNodos(c, nLosas + j, lm.nudos.map((n) => por(d, p(cotaNudo(ctx, topo.nudos[n]!)))));
      });
      for (const pa of plan.panos) {
        if (pa.w !== w) continue;
        for (const f of franjas(pa))
          for (const [za, zb] of franjasLibres(plan, pa, f.sm, Math.max(ctx.cotas[pa.k + 1]!, ley.z0), Math.min(ctx.cotas[pa.k]!, ley.z1))) {
            const X1: V = [f.A[0] + (f.u[0] * f.L) / 2 - centro[0], f.A[1] + (f.u[1] * f.L) / 2 - centro[1], za - centro[2]];
            sumarLineal(fisicas[c]!, X1, [0, 0, 1], zb - za, por(dir(f.u), f.L * p(za)), por(dir(f.u), f.L * p(zb)));
          }
      }
    } else if (carga.tipo === "viga") {
      sobrePieza(c, carga.viga, piezas.rectasDe.get(carga.viga) ?? [], carga.ejes, carga.q, carga.qb, carga.desde, carga.hasta, carga.id);
    } else if (carga.tipo === "barra") {
      const b = deBarra(c, carga.barra);
      sobrePieza(b.c, carga.barra, b.rectas, carga.ejes, carga.q, carga.qb, carga.desde, carga.hasta, carga.id);
    } else if (carga.tipo === "pilar") {
      sobrePieza(c, carga.pilar, piezas.rectasDe.get(carga.pilar) ?? [], carga.ejes, carga.q, carga.qb, carga.desde, carga.hasta, carga.id);
    }
    // Las de borde (MA4) llegan resueltas en lineales (`bordes.ts`)
  }
  return {
    casos: casos.slice(0, nCasos),
    fisicas: fisicas.slice(0, nCasos),
    alDiafragma: deDiafragma,
    enFaldones,
    enPlanta,
    inclinadas: inclinadas?.size ? { casos: casos.slice(nCasos), fisicas: fisicas.slice(nCasos) } : null,
  };
}

/**
 * Resultante de las cargas de un caso del modelo analítico, respecto a `centro`, leída del propio
 * modelo: nudos, offsets y tramos flexibles (sólo cargas globales, que son las que emite el
 * compilador).
 */
export function resultanteAnalitica(modelo: ModeloAnalitico, c: number, centro: Vec3): Resultante {
  const r = resultanteCero();
  const caso = modelo.casos[c]!;
  const X = (n: number): V => {
    const nd = modelo.nudos[n]!;
    return [nd.x - centro[0], nd.y - centro[1], nd.z - centro[2]];
  };
  for (const cn of caso.nodales ?? []) sumarPuntual(r, X(cn.nudo), cn.f.slice(0, 3), cn.f.slice(3, 6));
  // Superficie uniforme y global sobre una lámina plana: q·A en su centroide (dos triángulos). Con
  // un valor por nudo, la integral del campo bilineal con 2×2 puntos de Gauss (exacta en las
  // láminas rectangulares de los muros)
  const nudos = modelo.nudos;
  const cx = centro[0];
  const cy = centro[1];
  const cz = centro[2];
  for (const cl of caso.laminas ?? []) {
    if (cl.tipo !== "superficie" || cl.ejes !== "global") throw new Error("resultanteAnalitica: sólo superficies globales");
    const nl = modelo.laminas![cl.lamina]!.nudos;
    if (typeof cl.q[0] !== "number") {
      const [a, b, c2, d] = nl.map(X) as [V, V, V, V];
      const qs = cl.q as readonly (readonly number[])[];
      const g = 1 / Math.sqrt(3);
      for (const [xi, eta] of [[-g, -g], [g, -g], [g, g], [-g, g]] as const) {
        const N = [(1 - xi) * (1 - eta), (1 + xi) * (1 - eta), (1 + xi) * (1 + eta), (1 - xi) * (1 + eta)].map((x) => x / 4);
        const dxi = [-(1 - eta), 1 - eta, 1 + eta, -(1 + eta)].map((x) => x / 4);
        const deta = [-(1 - xi), -(1 + xi), 1 + xi, 1 - xi].map((x) => x / 4);
        const P4 = [a, b, c2, d];
        let Xg: V = [0, 0, 0];
        let Xx: V = [0, 0, 0];
        let Xe: V = [0, 0, 0];
        let qg: V = [0, 0, 0];
        for (let n = 0; n < 4; n++) {
          Xg = mas(Xg, por(P4[n]!, N[n]!));
          Xx = mas(Xx, por(P4[n]!, dxi[n]!));
          Xe = mas(Xe, por(P4[n]!, deta[n]!));
          qg = mas(qg, por(qs[n]!, N[n]!));
        }
        sumarPuntual(r, Xg, por(qg, norma(cruz(Xx, Xe))), [0, 0, 0]);
      }
      continue;
    }
    // Por componentes y sin crear arrays, con las mismas operaciones en el mismo orden que con los
    // vectores (los mismos bits): t1 = |(b − a) × (c − a)| / 2, t2 = |(c − a) × (d − a)| / 2,
    // g1 = ((a + b) + c) / 3, g2 = ((a + c) + d) / 3 y X = (g1·t1 + g2·t2) · (1 / A)
    const na = nudos[nl[0]!]!;
    const nb = nudos[nl[1]!]!;
    const nc = nudos[nl[2]!]!;
    const nd = nudos[nl[3]!]!;
    const a0 = na.x - cx;
    const a1 = na.y - cy;
    const a2 = na.z - cz;
    const b0 = nb.x - cx;
    const b1 = nb.y - cy;
    const b2 = nb.z - cz;
    const c0 = nc.x - cx;
    const c1 = nc.y - cy;
    const c2 = nc.z - cz;
    const d0 = nd.x - cx;
    const d1 = nd.y - cy;
    const d2 = nd.z - cz;
    const ba0 = b0 - a0;
    const ba1 = b1 - a1;
    const ba2 = b2 - a2;
    const ca0 = c0 - a0;
    const ca1 = c1 - a1;
    const ca2 = c2 - a2;
    const da0 = d0 - a0;
    const da1 = d1 - a1;
    const da2 = d2 - a2;
    const u0 = ba1 * ca2 - ba2 * ca1;
    const u1 = ba2 * ca0 - ba0 * ca2;
    const u2 = ba0 * ca1 - ba1 * ca0;
    const t1 = Math.sqrt(u0 * u0 + u1 * u1 + u2 * u2) / 2;
    const v0 = ca1 * da2 - ca2 * da1;
    const v1 = ca2 * da0 - ca0 * da2;
    const v2 = ca0 * da1 - ca1 * da0;
    const t2 = Math.sqrt(v0 * v0 + v1 * v1 + v2 * v2) / 2;
    const A = t1 + t2;
    const iA = 1 / A;
    const g10 = (a0 + b0 + c0) * (1 / 3);
    const g11 = (a1 + b1 + c1) * (1 / 3);
    const g12 = (a2 + b2 + c2) * (1 / 3);
    const g20 = (a0 + c0 + d0) * (1 / 3);
    const g21 = (a1 + c1 + d1) * (1 / 3);
    const g22 = (a2 + c2 + d2) * (1 / 3);
    const q = cl.q as Vec3;
    acumularPuntual(r, (g10 * t1 + g20 * t2) * iA, (g11 * t1 + g21 * t2) * iA, (g12 * t1 + g22 * t2) * iA, q[0] * A, q[1] * A, q[2] * A, 0, 0, 0);
  }
  // La geometría de cada barra (extremos con sus offsets, dirección y longitud) se calcula una vez
  // y vale para todas sus cargas: con las piezas del ancho (LV) una barra lleva decenas
  const geo: ({ ip: V; e: V; L: number } | undefined)[] = new Array(modelo.barras?.length ?? 0);
  for (const cb of caso.barras ?? []) {
    let gb = geo[cb.barra];
    if (!gb) {
      const b = modelo.barras![cb.barra]!;
      const ip = mas(X(b.nudos[0]), b.offsets?.i ?? [0, 0, 0]);
      const jp = mas(X(b.nudos[1]), b.offsets?.j ?? [0, 0, 0]);
      const d = menos(jp, ip);
      const L = norma(d);
      geo[cb.barra] = gb = { ip, e: por(d, 1 / L), L };
    }
    if (cb.ejes !== "global") throw new Error("resultanteAnalitica: sólo cargas globales");
    const { ip, e, L } = gb;
    if (cb.tipo === "puntual") sumarPuntual(r, mas(ip, por(e, cb.x)), cb.F ?? [0, 0, 0], cb.M ?? [0, 0, 0]);
    else {
      const a = cb.a ?? 0;
      const b2 = cb.b ?? L;
      sumarLineal(r, mas(ip, por(e, a)), e, b2 - a, cb.qa, cb.qb ?? cb.qa);
    }
  }
  return r;
}

/** Errores relativos de fuerzas y momentos entre dos resultantes. */
export function diferenciaResultantes(a: Resultante, b: Resultante): { fuerzas: number; momentos: number } {
  const escF = Math.max(a.escalaF, b.escalaF);
  const escM = Math.max(a.escalaM, b.escalaM);
  return {
    fuerzas: escF > 0 ? norma(menos(a.F, b.F)) / escF : 0,
    momentos: escM > 0 ? norma(menos(a.M, b.M)) / escM : 0,
  };
}

/** LI7: lo que mide de verdad cada metro en planta de una viga que va con una rampa. */
function creceEnRampa(ctx: Contexto, r: Recta): number {
  const pl = ctx.losas[r.tramo!.rampa!]!.plano!;
  return Math.hypot(1, pl.gx * r.e[0]! + pl.gy * r.e[1]!);
}
