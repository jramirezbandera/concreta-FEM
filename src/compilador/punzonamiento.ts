/**
 * Fase CO4 (`docs/fem3d/comprobaciones.md` §8.7): lo que el forjado pasa a un pilar en una planta, para
 * el punzonamiento (CO-i).
 *
 * El pilar se une a la losa por su huella (C2-d, HR): su nudo de la planta es el maestro de un enlace
 * rígido cuyos esclavos son los nudos de la losa dentro de la huella (y, con la unión por las caras de
 * las vigas, los de las caras que caen en su zona rígida). Lo que la losa le pasa es, por caso base, la
 * suma de las fuerzas nodales de sus láminas (g = k·u − f_eq, lo que los nudos hacen sobre ellas,
 * cambiado de signo) en esos nudos, reducida al nudo del pilar: exacta, en equilibrio con lo que la
 * losa carga, y lineal en los casos.
 *
 * **Lo de las vigas planas cuenta** (SM-4a, decisión del usuario, 2026-12-22; `comprobaciones.md`
 * §8.54, cambia CO4-a). Una viga plana (de hormigón, rectangular, en el plano del forjado y de canto no
 * mayor que el de la losa) es hormigón del mismo canto dentro del perímetro crítico, que la cruza. Con
 * la fuerza de la losa sola y el perímetro entero, la tensión salía hasta un 45 % baja en las cubiertas;
 * y el reparto entre losa y viga en la cara del pilar es un par local que depende de la malla y de la
 * torsión de la viga (la losa puede dar más que todo lo que le llega al pilar, con la viga tirando hacia
 * arriba), mientras que la suma no. Por eso un pilar metido en el ancho de sus vigas planas, al que la
 * losa no toca la huella (los de esquina), también se comprueba.
 *
 * Las vigas de más canto que la losa (y las metálicas) siguen fuera: son el cortante de la viga (CO2).
 *
 * Componentes, sobre el pilar y respecto a su nudo, en ejes globales: [Fz, Mx, My] del forjado (la losa
 * y las vigas planas) y, de ellas, [Fz, Mx, My] de las vigas planas, como información (kN, kN·m). Con
 * las cargas de gravedad, Fz < 0 (el forjado cuelga del pilar).
 *
 * **Las puntas de los muros** (CO4-9, §8.63): `transmitidoPunta` da lo que el forjado deja en un muro
 * desde su punta libre, nudo a nudo, acumulado a lo largo de él.
 */
import type { FuerzasNodales } from "../motor/fuerzasNodales.ts";
import type { ModeloAnalitico, ResultadoCaso } from "../motor/modelo.ts";
import type { Vec2 } from "./fisico.ts";
import { tramosMalla } from "./esfuerzosMuros.ts";
import type { Mapeo } from "./mapeo.ts";
import { puntoEnPoligono } from "./poligonos.ts";
import type { Contexto } from "./validar.ts";

/** Valores por caso base de `TransmitidoPilar.porBase`. */
export const N_TRANSMITIDO = 6;

export interface TransmitidoPilar {
  pilar: string;
  planta: string;
  /** El nudo del pilar en la planta y su punto. */
  nudo: number;
  punto: [number, number, number];
  /** La losa a la que se une: la de más láminas en sus nudos o, si ninguna los toca, la que cae sobre él. */
  losa: string;
  /** Canto de la losa, m. */
  espesor: number;
  /** Los ábacos de la losa, si es reticular. */
  abacos: Vec2[][] | null;
  /** Nudos rígidos con el del pilar (él incluido) y láminas de losa que los tocan. */
  nudos: number;
  laminas: number;
  /** Vigas planas que le llegan (cuentan) y las demás vigas (no). */
  vigasPlanas: string[];
  vigas: string[];
  /** Por caso base: [Fz, Mx, My] de la losa y las vigas planas, y [Fz, Mx, My] de las vigas planas solas. */
  porBase: Float64Array;
}

const TOL_CANTO = 1e-6;

/** Los índices de la consulta, hechos una vez por modelo. */
export class IndicePunzonamiento {
  /** Enlaces rígidos de los que cada nudo es maestro. */
  private readonly deMaestro = new Map<number, number[]>();
  /** Láminas y barras de cada nudo. */
  private readonly laminasDe = new Map<number, number[]>();
  private readonly barrasDe = new Map<number, number[]>();

  /** Los enlaces rígidos de cada nudo, sea maestro o esclavo (sólo si se piden, `unidos`). */
  private enlacesDe?: Map<number, number[]>;

  private readonly modelo: ModeloAnalitico;

  constructor(modelo: ModeloAnalitico) {
    this.modelo = modelo;
    (modelo.restricciones ?? []).forEach((r, i) => {
      if (r.tipo !== "enlace-rigido") return;
      let l = this.deMaestro.get(r.maestro);
      if (!l) this.deMaestro.set(r.maestro, (l = []));
      l.push(i);
    });
    const anotar = (m: Map<number, number[]>, nudos: readonly number[], i: number) => {
      for (const v of nudos) {
        let l = m.get(v);
        if (!l) m.set(v, (l = []));
        l.push(i);
      }
    };
    (modelo.laminas ?? []).forEach((l, i) => anotar(this.laminasDe, l.nudos, i));
    (modelo.barras ?? []).forEach((b, i) => anotar(this.barrasDe, b.nudos, i));
  }

  /** El nudo y todos los que cuelgan de él por enlaces rígidos (cadenas incluidas). */
  rigidos(nudo: number): number[] {
    const vistos = new Set<number>([nudo]);
    const pila = [nudo];
    while (pila.length) {
      const v = pila.pop()!;
      for (const ir of this.deMaestro.get(v) ?? [])
        for (const s of this.modelo.restricciones![ir]!.esclavos)
          if (!vistos.has(s)) {
            vistos.add(s);
            pila.push(s);
          }
    }
    return [...vistos].sort((a, b) => a - b);
  }

  /** El nudo y todos los unidos a él por enlaces rígidos, de maestro a esclavo y al revés. */
  unidos(nudo: number): number[] {
    if (!this.enlacesDe) {
      this.enlacesDe = new Map();
      (this.modelo.restricciones ?? []).forEach((r, i) => {
        if (r.tipo !== "enlace-rigido") return;
        for (const v of [r.maestro, ...r.esclavos]) {
          const l = this.enlacesDe!.get(v);
          if (l) l.push(i);
          else this.enlacesDe!.set(v, [i]);
        }
      });
    }
    const vistos = new Set<number>([nudo]);
    const pila = [nudo];
    while (pila.length) {
      const v = pila.pop()!;
      for (const ir of this.enlacesDe.get(v) ?? []) {
        const r = this.modelo.restricciones![ir]!;
        for (const s of [r.maestro, ...r.esclavos])
          if (!vistos.has(s)) {
            vistos.add(s);
            pila.push(s);
          }
      }
    }
    return [...vistos].sort((a, b) => a - b);
  }

  laminas(nudos: readonly number[]): number[] {
    return [...new Set(nudos.flatMap((v) => this.laminasDe.get(v) ?? []))].sort((a, b) => a - b);
  }

  barras(nudos: readonly number[]): number[] {
    return [...new Set(nudos.flatMap((v) => this.barrasDe.get(v) ?? []))].sort((a, b) => a - b);
  }
}

/**
 * La losa que llega a la huella del pilar en la planta (la de más láminas en sus nudos rígidos), sin
 * calcular nada; null si el pilar no llega a la planta o ninguna losa toca su huella (va dentro del
 * ancho de sus vigas, o no hay losa).
 */
export function losaEnHuella(mapeo: Mapeo, indice: IndicePunzonamiento, pilar: string, planta: string): string | null {
  const nudo = mapeo.nudosPilar[`${pilar}@${planta}`];
  if (nudo === undefined) return null;
  const cuenta = new Map<string, number>();
  for (const l of indice.laminas(indice.rigidos(nudo))) {
    const losa = mapeo.laminas?.[l]?.losa;
    if (losa !== undefined) cuenta.set(losa, (cuenta.get(losa) ?? 0) + 1);
  }
  return [...cuenta].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] ?? null;
}

/** Distancia de un punto a un polígono (0 si está dentro), m. */
export function distanciaPoligono(c: Vec2, p: readonly Vec2[]): number {
  if (puntoEnPoligono(c, p)) return 0;
  let m = Infinity;
  for (let i = 0; i < p.length; i++) {
    const [a, b] = [p[i]!, p[(i + 1) % p.length]!];
    const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
    const L2 = ex * ex + ey * ey;
    const t = L2 > 0 ? Math.min(1, Math.max(0, ((c[0] - a[0]) * ex + (c[1] - a[1]) * ey) / L2)) : 0;
    m = Math.min(m, Math.hypot(c[0] - a[0] - t * ex, c[1] - a[1] - t * ey));
  }
  return m;
}

/**
 * La losa sobre un pilar al que ninguna le toca la huella: la más cercana de la planta con el contorno a
 * no más de media anchura de sus vigas (dibujada hasta el eje, hasta la cara o hasta el borde), fuera de
 * sus huecos. null si no hay ninguna: es un pilar de una pérgola o de un hueco.
 */
function losaSobre(ctx: Contexto, planta: string, c: Vec2, semiancho: number): string | null {
  let mejor: { id: string; d: number } | null = null;
  for (const l of ctx.losas) {
    if (l.losa.planta !== planta || l.rampa || (l.losa.huecos ?? []).some((h) => puntoEnPoligono(c, h))) continue;
    const d = distanciaPoligono(c, l.losa.contorno);
    if (d <= semiancho + 1e-6 && (!mejor || d < mejor.d - 1e-9)) mejor = { id: l.losa.id, d };
  }
  return mejor?.id ?? null;
}

/**
 * Lo que el forjado pasa al pilar en la planta; null si el pilar no llega a ella o no se une a ninguna
 * losa, ni por su huella ni por sus vigas planas.
 */
export function transmitidoPilar(
  ctx: Contexto,
  compilado: { modelo: ModeloAnalitico; mapeo: Mapeo },
  fuerzas: FuerzasNodales,
  casos: readonly ResultadoCaso[],
  indice: IndicePunzonamiento,
  pilar: string,
  planta: string,
): TransmitidoPilar | null {
  const { modelo, mapeo } = compilado;
  const nudo = mapeo.nudosPilar[`${pilar}@${planta}`];
  if (nudo === undefined) return null;
  const S = indice.rigidos(nudo);
  const pos = new Map(S.map((v, i) => [v, i]));
  // Las láminas de losa en esos nudos, y su losa (la de más láminas)
  const cuenta = new Map<string, number>();
  const laminas = indice.laminas(S).filter((l) => {
    const losa = mapeo.laminas?.[l]?.losa;
    if (losa === undefined) return false;
    cuenta.set(losa, (cuenta.get(losa) ?? 0) + 1);
    return true;
  });
  const n0 = modelo.nudos[nudo]!;
  const deVigas = new Set(indice.barras(S).map((b) => mapeo.barras[b]!).filter((m) => m.tipo === "viga" && !m.auxiliar).map((m) => m.pieza));
  const bVigas = Math.max(0, ...(mapeo.anchos ?? []).filter((a) => a.planta === planta && !a.tira && deVigas.has(a.viga)).map((a) => a.b));
  const losa = laminas.length ? [...cuenta].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]![0] : losaSobre(ctx, planta, [n0.x, n0.y], bVigas / 2);
  if (losa === null) return null;
  const lc = ctx.losaDe.get(losa);
  if (!lc) return null;
  const espesor = lc.losa.espesor;
  // Las vigas que llegan: planas (cuentan) o no
  const planas = new Set<string>();
  const otras = new Set<string>();
  const barras = indice.barras(S).filter((b) => {
    const m = mapeo.barras[b]!;
    if (m.tipo !== "viga" || m.auxiliar) return false;
    const v = ctx.vigaDe.get(m.pieza);
    const sc = v && ctx.secciones.get(v.seccion);
    const plana = !!v && !!sc && v.insercion !== "superior" && sc.material === "hormigon" && sc.forma === "rectangular" && sc.canto <= espesor + TOL_CANTO;
    (plana ? planas : otras).add(m.pieza);
    return plana;
  });
  if (!laminas.length && !barras.length) return null;
  const [x0, y0, z0] = [n0.x, n0.y, n0.z];
  const nb = casos.length;
  const porBase = new Float64Array(N_TRANSMITIDO * nb);
  /** Suma −g de un elemento en los nudos de S, reducida al nudo del pilar. */
  const sumar = (nudos: readonly number[], g: readonly Float64Array[], desde: number) => {
    nudos.forEach((v, a) => {
      if (!pos.has(v)) return;
      const n = modelo.nudos[v]!;
      const [dx, dy, dz] = [n.x - x0, n.y - y0, n.z - z0];
      for (let k = 0; k < nb; k++) {
        const o = 6 * a;
        const [fx, fy, fz] = [-g[k]![o]!, -g[k]![o + 1]!, -g[k]![o + 2]!];
        const p = N_TRANSMITIDO * k + desde;
        porBase[p]! += fz;
        porBase[p + 1]! += -g[k]![o + 3]! + dy * fz - dz * fy;
        porBase[p + 2]! += -g[k]![o + 4]! + dz * fx - dx * fz;
      }
    });
  };
  for (const l of laminas) sumar(modelo.laminas![l]!.nudos, fuerzas.laminaCasos(l, casos), 0);
  for (const b of barras) for (const desde of [0, 3]) sumar(modelo.barras![b]!.nudos, fuerzas.barraCasos(b, casos), desde);
  return {
    pilar,
    planta,
    nudo,
    punto: [x0, y0, z0],
    losa,
    espesor,
    abacos: lc.reticular ? lc.reticular.abacos : null,
    nudos: S.length,
    laminas: laminas.length,
    vigasPlanas: [...planas].sort(),
    vigas: [...otras].sort(),
    porBase,
  };
}

/** Los dos extremos de un muro abierto, por el orden en que está dibujado. */
export type ExtremoMuro = "inicio" | "fin";

/** Valores por caso base y nudo de `TransmitidoPunta.acumulado`: la Fz de la losa y las vigas planas, y la de las vigas planas. */
export const N_PUNTA = 2;

export interface TransmitidoPunta {
  muro: string;
  extremo: ExtremoMuro;
  planta: string;
  /** La punta en planta y la dirección del muro desde ella hacia dentro. */
  punto: Vec2;
  u: Vec2;
  /** Lo que mide el tramo del muro de la punta, m. */
  largo: number;
  /** Las vigas planas que llegan a los nudos dados (cuentan) y las demás (no). */
  vigasPlanas: string[];
  vigas: string[];
  /**
   * Nudo a nudo del muro desde la punta, hasta `alcance`: su distancia (m) y, por caso base, la suma de
   * lo que el forjado deja en el muro desde la punta hasta él (él incluido): [Fz, Fz de las vigas planas],
   * kN; con las cargas de gravedad, < 0.
   */
  acumulado: { s: number; porBase: Float64Array }[];
}

/**
 * CO4-9: lo que la losa y las vigas planas dejan en un muro junto a su punta libre, en la planta: la suma
 * de las fuerzas nodales de sus láminas (y barras) en los nudos del muro de la cota de la planta y en
 * los unidos a ellos por enlaces rígidos (las caras de las vigas que llegan), acumulada desde la punta.
 * `acumulado` vacío: ninguna losa ni viga plana llega ahí al muro.
 *
 * Casi todo entra en el nudo de la punta: es la concentración que en un pilar da el punzonamiento. En el
 * muestrario, de 67 a 72 kN en una punta con h entre 0,25 y 0,75, y en el medio metro siguiente, ±6.
 */
export function transmitidoPunta(
  ctx: Contexto,
  compilado: { modelo: ModeloAnalitico; mapeo: Mapeo },
  fuerzas: FuerzasNodales,
  casos: readonly ResultadoCaso[],
  indice: IndicePunzonamiento,
  muro: string,
  extremo: ExtremoMuro,
  losa: string,
  alcance: number,
): TransmitidoPunta | null {
  const { modelo, mapeo } = compilado;
  const m = ctx.muroDe.get(muro);
  const lc = ctx.losaDe.get(losa);
  if (!m || !lc) return null;
  const tramos = tramosMalla(m, modelo, mapeo, ctx.op.epsSnap);
  const t = extremo === "inicio" ? tramos[0] : tramos[tramos.length - 1];
  if (!t) return null;
  const fin: Vec2 = [t.A[0] + t.largo * t.u[0], t.A[1] + t.largo * t.u[1]];
  const punto = extremo === "inicio" ? t.A : fin;
  const u: Vec2 = extremo === "inicio" ? t.u : [-t.u[0], -t.u[1]];
  const planta = lc.losa.planta;
  const deLosa = (l: number) => {
    const id = mapeo.laminas?.[l]?.losa;
    return id !== undefined && ctx.losaDe.get(id)?.losa.planta === planta;
  };
  const z0 = ctx.cotas[ctx.planta.get(planta)!]!;
  // Los nudos del muro a la cota de la planta (o en los que la toca una losa suya, si va inclinada), desde la punta
  const nudos = t.nudos
    .filter((x) => Math.abs(x.z - z0) <= 1e-6 || indice.laminas([x.n]).some(deLosa))
    .map((x) => ({ n: x.n, s: Math.max(0, extremo === "inicio" ? x.s - t.s0 : t.s0 + t.largo - x.s) }))
    .sort((a, b) => a.s - b.s || a.n - b.n);
  const planas = new Set<string>();
  const otras = new Set<string>();
  const esPlana = (b: number): boolean => {
    const mb = mapeo.barras[b]!;
    if (mb.tipo !== "viga" || mb.auxiliar) return false;
    const v = ctx.vigaDe.get(mb.pieza);
    const sc = v && ctx.secciones.get(v.seccion);
    const plana = !!v && !!sc && v.insercion !== "superior" && sc.material === "hormigon" && sc.forma === "rectangular" && sc.canto <= lc.losa.espesor + TOL_CANTO;
    (plana ? planas : otras).add(mb.pieza);
    return plana;
  };
  const vistos = new Set<number>();
  const total = new Float64Array(N_PUNTA * casos.length);
  const acumulado: TransmitidoPunta["acumulado"] = [];
  let algo = false;
  for (const x of nudos) {
    // (el primero más allá del alcance también, para no quedarse corto entre dos nudos)
    if (acumulado.length && acumulado[acumulado.length - 1]!.s >= alcance) break;
    const S = indice.unidos(x.n).filter((v) => !vistos.has(v));
    for (const v of S) vistos.add(v);
    const pos = new Set(S);
    const sumar = (ns: readonly number[], g: readonly Float64Array[], desde: readonly number[]) => {
      algo = true;
      ns.forEach((v, a) => {
        if (pos.has(v)) for (let k = 0; k < casos.length; k++) for (const j of desde) total[N_PUNTA * k + j]! -= g[k]![6 * a + 2]!;
      });
    };
    for (const l of indice.laminas(S)) if (deLosa(l)) sumar(modelo.laminas![l]!.nudos, fuerzas.laminaCasos(l, casos), [0]);
    for (const b of indice.barras(S)) if (esPlana(b)) sumar(modelo.barras![b]!.nudos, fuerzas.barraCasos(b, casos), [0, 1]);
    acumulado.push({ s: x.s, porBase: Float64Array.from(total) });
  }
  return { muro, extremo, planta, punto: [punto[0], punto[1]], u, largo: t.largo, vigasPlanas: [...planas].sort(), vigas: [...otras].sort(), acumulado: algo ? acumulado : [] };
}
