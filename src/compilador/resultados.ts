/**
 * Resultados por pieza física: los diagramas del motor (`DiagramasBarras`) recorridos por
 * estaciones de la pieza con el mapeo, nunca por proximidad (§8.1).
 *
 * Los pares de la losa en las vigas (`docs/fem3d/diagramas-vigas.md`): en cada nudo interior de una
 * viga o una vigueta, las láminas le pasan (directamente o por el enlace de los nudos de sus caras)
 * un par concentrado, que es su momento torsor a lo largo de la viga repartido en los nudos. En el
 * diagrama de la barra sale como un salto de T y My en cada nudo: dientes de sierra que dependen de
 * la malla (el M⁻ de la cara, del lado del salto que se lea). Por defecto, la parte del salto que
 * viene de las láminas se reparte a medias entre los dos medios tramos vecinos como un par uniforme
 * (`DiagramaBarra.conPares`): el diagrama sale continuo, el cortante no cambia y en cada barra se
 * cumple el equilibrio con su par repartido. Lo demás (una carga nodal o una puntual de la barra en
 * el nudo) se queda como salto. Mz no se toca: en él actúa también el diafragma. Con
 * `suavizado: false`, los diagramas del motor tal cual.
 *
 * Los casos ligeros (VS3): los de los modos de vibración, que van detrás de los del modelo, no llevan
 * cargas en las barras, así que sus esfuerzos son lineales en cada barra y quedan dichos por los de
 * sus dos extremos, que ya están en sus resultados (`esfuerzosBarras`). De ellos no se guarda ningún
 * diagrama (son un objeto por barra y por caso: con 21 modos, el edificio objetivo no cabía en
 * memoria): `extremos` da sus esfuerzos de extremo, con los pares de la losa, y `diagrama` lo hace
 * cada vez que se pide.
 *
 * Lo de cada barra (sus diagramas y sus saltos) se guarda sólo de las últimas que se han pedido
 * (`BARRAS_GUARDADAS`): lo de las demás se rehace con las mismas cuentas, los mismos bits.
 */
import { DiagramasBarras } from "../motor/barras.ts";
import type { DiagramaBarra } from "../elementos/cargasBarra.ts";
import { FuerzasNodales } from "../motor/fuerzasNodales.ts";
import type { ModeloAnalitico, ResultadoCaso } from "../motor/modelo.ts";
import { Recientes } from "../motor/recientes.ts";
import type { Mapeo } from "./mapeo.ts";

export interface TramoFlexible {
  barra: number;
  /** Estaciones de los extremos del tramo flexible (i', j') en la pieza. */
  s0: number;
  s1: number;
  /** Tramo de la polilínea (vigas) o planta de la cabeza (pilares). */
  tramo: number;
  /** LI8: el trozo de un tramo de pilar sujeto a media altura (`BarraMapeada.trozo`). */
  trozo?: number;
}

/**
 * Las barras cuyos diagramas y saltos se guardan: las últimas que se han pedido. Los de las demás se
 * rehacen cuando se vuelven a pedir, con las mismas cuentas (los mismos bits). Quien los lee va pieza
 * a pieza (cada barra, con todos sus casos y combinaciones seguidos), así que no se rehacen casi
 * nunca; y guardarlos todos no cabe: en el edificio de 7 plantas con el viento, el sismo y la
 * imperfección (22 573 barras y 17 casos), proponer las vigas dejaba 700 000 diagramas y 3,1 GB, y
 * la pestaña se cerraba.
 */
export const BARRAS_GUARDADAS = 1024;

interface DiagramasGuardados {
  /** Por caso: con los pares de la losa repartidos (`diagrama`) y el del motor (`crudo`). */
  d: (DiagramaBarra | undefined)[];
  c: (DiagramaBarra | undefined)[];
}

export class EsfuerzosPiezas {
  /** Los diagramas de las barras del modelo (también los usan los cortes de las bandas, `Consultas.cortes`). */
  readonly diagramas: DiagramasBarras;
  /** Los diagramas de las últimas barras pedidas. */
  private readonly guardadas: Recientes<number, DiagramasGuardados>;
  readonly modelo: ModeloAnalitico;
  readonly mapeo: Mapeo;
  readonly casos: readonly ResultadoCaso[];

  /** Reparte los pares de la losa en vigas y viguetas (por defecto, sí). */
  readonly suavizado: boolean;
  private fuerzasC: FuerzasNodales | null = null;
  /** Por barra (las últimas pedidas): la parte de la losa de los saltos de [T, My] en sus nudos i y j, por caso. */
  private readonly saltos: Recientes<number, Float64Array[] | null>;
  private readonly gLaminas = new Map<number, Float64Array[]>();
  private preparado = false;
  private laminasNudo: { ptr: Uint32Array; idx: Uint32Array } = { ptr: new Uint32Array(1), idx: new Uint32Array(0) };
  private esclavosDe = new Map<number, number[]>();
  private esEsclavo = new Uint8Array(0);
  /** Barras, apoyos y muelles de cada nudo (lo que, además de las láminas y las cargas, le puede llegar). */
  private barrasNudo = new Uint16Array(0);
  private sujeto = new Uint8Array(0);
  /** Cargas nodales de cada caso, por nudo. */
  private nodales: Map<number, Float64Array>[] = [];

  /** Primer caso ligero (los de detrás también lo son); sin ellos, el número de casos. */
  readonly ligeros: number;

  /**
   * `casos`: los de un cálculo válido del `modelo`, en su orden. `ligeros`: el índice del primer caso
   * ligero (cabecera): los de los modos, sin cargas en las barras.
   */
  /** `barrasGuardadas` y `barrasConCargas`: cuántas barras se guardan (para las pruebas; por defecto, `BARRAS_GUARDADAS` y `BARRAS_CON_CARGAS`). */
  constructor(modelo: ModeloAnalitico, mapeo: Mapeo, casos: readonly ResultadoCaso[], opciones: { suavizado?: boolean; ligeros?: number; barrasGuardadas?: number; barrasConCargas?: number } = {}) {
    this.modelo = modelo;
    this.mapeo = mapeo;
    this.casos = casos;
    this.diagramas = new DiagramasBarras(modelo, opciones.barrasConCargas !== undefined ? { barrasConCargas: opciones.barrasConCargas } : {});
    this.suavizado = opciones.suavizado ?? true;
    const n = opciones.barrasGuardadas ?? BARRAS_GUARDADAS;
    this.guardadas = new Recientes(n);
    // Los saltos de una barra piden los diagramas de las vecinas: más, para que no se pisen
    this.saltos = new Recientes(4 * n);
    this.ligeros = opciones.ligeros ?? casos.length;
    for (let k = this.ligeros; k < casos.length; k++) if (modelo.casos[k]?.barras?.length) throw new Error(`EsfuerzosPiezas: el caso ${modelo.casos[k]!.id} lleva cargas en las barras y no puede ser ligero`);
  }

  /** Tramos flexibles de una pieza, en orden (los mismos cada vez que se piden: no se cambian). */
  tramos(pieza: string): readonly TramoFlexible[] {
    let ts = this.tramosVistos.get(pieza);
    if (!ts) {
      ts = (this.mapeo.piezas[pieza] ?? []).map((b) => {
        const m = this.mapeo.barras[b]!;
        return { barra: b, s0: m.s[1], s1: m.s[2], tramo: m.tramo, ...(m.trozo !== undefined ? { trozo: m.trozo } : {}) };
      });
      this.tramosVistos.set(pieza, ts);
    }
    return ts;
  }
  private readonly tramosVistos = new Map<string, readonly TramoFlexible[]>();

  /** Diagrama de la barra `b` en el caso `k` (con los pares de la losa repartidos si `suavizado`). */
  diagrama(b: number, k: number): DiagramaBarra {
    const ligero = k >= this.ligeros;
    const g = ligero ? undefined : this.guardada(b);
    let d = g?.d[k];
    if (!d) {
      d = this.crudo(b, k);
      const j = this.suavizado ? this.saltosLosa(b)?.[k] : undefined;
      // −J_i/2·(1 − x/L) + J_j/2·x/L: la mitad de cada salto a cada lado de su nudo
      if (j && j.some((v) => v !== 0)) d = d.conPares([-j[0]! / 2, -j[1]! / 2, 0], [(j[0]! + j[2]!) / (2 * d.L), (j[1]! + j[3]!) / (2 * d.L), 0]);
      if (g) g.d[k] = d;
    }
    return d;
  }

  /** El diagrama del motor, sin repartir nada. */
  private crudo(b: number, k: number): DiagramaBarra {
    if (k >= this.ligeros) return this.diagramas.diagrama(b, k, this.casos[k]!);
    const g = this.guardada(b);
    let d = g.c[k];
    if (!d) g.c[k] = d = this.diagramas.diagrama(b, k, this.casos[k]!);
    return d;
  }

  /** Lo guardado de la barra b, que pasa a ser la más reciente; la más antigua sale si sobran. */
  private guardada(b: number): DiagramasGuardados {
    let g = this.guardadas.get(b);
    if (!g) this.guardadas.set(b, (g = { d: [], c: [] }));
    return g;
  }

  /**
   * Los esfuerzos [N, Vy, Vz, T, My, Mz] de la barra `b` en los dos extremos de su tramo flexible (en
   * 0⁺ y en L⁻: 12 números) en el caso `k`, con los pares de la losa repartidos si `suavizado`: los de
   * `diagrama(b, k)` en sus extremos. En un caso ligero salen de sus resultados, sin hacer el diagrama.
   */
  extremos(b: number, k: number, destino: Float64Array = new Float64Array(12), o = 0): Float64Array {
    if (k < this.ligeros) {
      const d = this.diagrama(b, k);
      destino.set(d.esfuerzosEn(0, 1), o);
      destino.set(d.esfuerzosEn(d.L, -1), o + 6);
      return destino;
    }
    const e = this.casos[k]!.esfuerzosBarras;
    for (let c = 0; c < 12; c++) destino[o + c] = e[12 * b + c]!;
    const j = this.suavizado ? this.saltosLosa(b)?.[k] : undefined;
    if (j) {
      // el par repartido de `diagrama`: −J_i/2 en 0 y +J_j/2 en L, en T y en My
      destino[o + 3]! -= j[0]! / 2;
      destino[o + 4]! -= j[1]! / 2;
      destino[o + 9]! += j[2]! / 2;
      destino[o + 10]! += j[3]! / 2;
    }
    return destino;
  }

  /**
   * La parte de las láminas de los saltos de [T, My] en los nudos i y j de la barra `b`, por caso
   * ([T_i, My_i, T_j, My_j], en sus ejes locales; el salto es lo de la derecha menos lo de la
   * izquierda al recorrer la pieza). Sólo en los nudos interiores de una viga o una vigueta: el
   * extremo común de dos tramos flexibles seguidos del mismo tramo de la polilínea, con los mismos
   * ejes, y que no es esclavo de un enlace. null si la barra no tiene ninguno.
   *
   * Con `laminas`, siempre por las fuerzas de las láminas (`saltoLaminas`); si no, en un nudo al que
   * sólo llegan sus dos barras, láminas y cargas, es el salto entre las fuerzas de extremo de las dos
   * barras menos el de las cargas nodales: lo mismo, sin la rigidez de las láminas.
   */
  saltosLosa(b: number, laminas = false): Float64Array[] | null {
    if (!laminas && this.saltos.has(b)) return this.saltos.get(b)!;
    let r: Float64Array[] | null = null;
    const m = this.mapeo.barras[b]!;
    if ((m.tipo === "viga" || m.tipo === "vigueta") && this.modelo.laminas?.length) {
      this.preparar();
      const ts = this.tramos(m.pieza);
      const k = ts.findIndex((t) => t.barra === b);
      const t = ts[k]!;
      const nudos = (x: number) => this.modelo.barras![x]!.nudos;
      const [i, j] = nudos(b);
      const a = ts[k - 1];
      const c = ts[k + 1];
      const interior = (n: number) => !this.esEsclavo[n] && this.colgados(n).some((v) => this.laminasNudo.ptr[v + 1]! > this.laminasNudo.ptr[v]!);
      const enI = a && a.tramo === t.tramo && Math.abs(a.s1 - t.s0) <= 1e-9 && nudos(a.barra)[1] === i && this.mismosEjes(a.barra, b) && interior(i) ? a.barra : null;
      const enJ = c && c.tramo === t.tramo && Math.abs(t.s1 - c.s0) <= 1e-9 && nudos(c.barra)[0] === j && this.mismosEjes(c.barra, b) && interior(j) ? c.barra : null;
      if (enI !== null || enJ !== null) {
        const JI = enI !== null ? this.saltoNudo(enI, b, i, laminas) : null;
        const JJ = enJ !== null ? this.saltoNudo(b, enJ, j, laminas) : null;
        r = this.casos.map((_, q) => Float64Array.of(JI?.[q]![0] ?? 0, JI?.[q]![1] ?? 0, JJ?.[q]![0] ?? 0, JJ?.[q]![1] ?? 0));
      }
    }
    if (!laminas) this.saltos.set(b, r);
    return r;
  }

  /** La parte de la losa del salto de [T, My] en el nudo n, entre la barra `a` (que acaba en n) y la `b` (que empieza), por caso. */
  private saltoNudo(a: number, b: number, n: number, laminas: boolean): [number, number][] {
    const R = this.diagramas.barra(b).R;
    // Equilibrio del nudo con las fuerzas de extremo de las dos barras (`fuerzasDeExtremo`): un par C
    // sobre el nudo (en los ejes de la barra) da un salto de T de −Cx y de My de Cy
    const salto = (C: ArrayLike<number>): [number, number] => [-(R[0]! * C[0]! + R[1]! * C[1]! + R[2]! * C[2]!), R[3]! * C[0]! + R[4]! * C[1]! + R[5]! * C[2]!];
    if (laminas || !this.limpio(n, a, b)) {
      const P = this.paresLaminas(n);
      return P.map((C) => salto(C));
    }
    return this.casos.map((caso, q) => {
      const [T, M] = salto(this.parCargas(n, q, R[2] === 0 && R[5] === 0));
      if (q >= this.ligeros) {
        // Un caso ligero (sin cargas en las barras): las fuerzas de extremo, las de sus resultados
        const e = caso.esfuerzosBarras;
        return [e[12 * b + 3]! - e[12 * a + 9]! - T, e[12 * b + 4]! - e[12 * a + 10]! - M];
      }
      // Entre las fuerzas de extremo: en L por la derecha y en 0 por la izquierda (con las puntuales de las barras en el nudo)
      const [ea, eb] = [this.crudo(a, q), this.crudo(b, q)];
      const [fa, fb] = [ea.esfuerzosEn(ea.L, 1), eb.esfuerzosEn(0, -1)];
      return [fb[3]! - fa[3]! - T, fb[4]! - fa[4]! - M];
    });
  }

  /** Al nudo y a lo que cuelga de él sólo llegan sus dos barras, láminas y cargas (ni otras barras, ni apoyos, ni muelles). */
  private limpio(n: number, a: number, b: number): boolean {
    for (const v of this.colgados(n)) {
      if (this.sujeto[v]) return false;
      let propias = 0;
      for (const x of [a, b]) for (const w of this.modelo.barras![x]!.nudos) if (w === v) propias++;
      if (this.barrasNudo[v]! > propias) return false;
    }
    return true;
  }

  /** El nudo y los que cuelgan de él por enlaces rígidos (las caras de la viga, LV). */
  private colgados(n: number): number[] {
    const r = [n];
    for (let k = 0; k < r.length; k++) for (const e of this.esclavosDe.get(r[k]!) ?? []) if (!r.includes(e)) r.push(e);
    return r;
  }

  /**
   * Par de las cargas nodales del caso q sobre el nudo n y lo que cuelga de él, trasladado a n (global).
   * `soloXY`: sólo hacen falta sus componentes X e Y (el salto de una barra horizontal).
   */
  private parCargas(n: number, q: number, soloXY = false): number[] {
    const P = this.modelo.nudos[n]!;
    const C = [0, 0, 0];
    // IG: las de un caso derivado no están en `nodales` (salen de las de su origen): las da
    // `FuerzasNodales`. Son fuerzas horizontales: con todo lo que cuelga a la cota del nudo no dan par
    // en X ni en Y, y no hace falta montarlas (lo normal: las caras de la viga, en el plano del forjado)
    const derivado = this.modelo.casos[q]?.derivado !== undefined;
    if (derivado && soloXY && this.colgados(n).every((v) => this.modelo.nudos[v]!.z === P.z)) return C;
    const derivadas = derivado ? (this.fuerzasC ??= new FuerzasNodales(this.modelo)).cargasNodales(q) : null;
    for (const v of this.colgados(n)) {
      const f = derivadas ? derivadas.subarray(6 * v, 6 * v + 6) : this.nodales[q]!.get(v);
      if (!f) continue;
      const Q = this.modelo.nudos[v]!;
      const [dx, dy, dz] = [Q.x - P.x, Q.y - P.y, Q.z - P.z];
      C[0]! += f[3]! + dy * f[2]! - dz * f[1]!;
      C[1]! += f[4]! + dz * f[0]! - dx * f[2]!;
      C[2]! += f[5]! + dx * f[1]! - dy * f[0]!;
    }
    return C;
  }

  /** Las dos barras tienen los mismos ejes locales: el salto se lee igual en las dos. */
  private mismosEjes(a: number, b: number): boolean {
    const [Ra, Rb] = [this.diagramas.barra(a).R, this.diagramas.barra(b).R];
    for (let f = 0; f < 3; f++) if (Ra[3 * f]! * Rb[3 * f]! + Ra[3 * f + 1]! * Rb[3 * f + 1]! + Ra[3 * f + 2]! * Rb[3 * f + 2]! < 1 - 1e-9) return false;
    return true;
  }

  /**
   * Par (global) que las láminas ejercen sobre el nudo `n`, por caso: el de las que lo tocan y el de
   * las de los nudos que cuelgan de él, trasladado a `n` (M + d × F, con −g lo que la lámina ejerce
   * sobre el nudo).
   */
  private paresLaminas(n: number): Float64Array[] {
    const fuerzas = (this.fuerzasC ??= new FuerzasNodales(this.modelo));
    const nudos = new Set(this.colgados(n));
    const { ptr, idx } = this.laminasNudo;
    const laminas = new Set<number>();
    for (const v of nudos) for (let p = ptr[v]!; p < ptr[v + 1]!; p++) laminas.add(idx[p]!);
    const P = this.modelo.nudos[n]!;
    const r = this.casos.map(() => new Float64Array(3));
    for (const l of [...laminas].sort((x, y) => x - y)) {
      let g = this.gLaminas.get(l);
      if (!g) this.gLaminas.set(l, (g = fuerzas.laminaCasos(l, this.casos)));
      this.modelo.laminas![l]!.nudos.forEach((v, a) => {
        if (!nudos.has(v)) return;
        const Q = this.modelo.nudos[v]!;
        const [dx, dy, dz] = [Q.x - P.x, Q.y - P.y, Q.z - P.z];
        g!.forEach((ge, q) => {
          const [Fx, Fy, Fz] = [-ge[6 * a]!, -ge[6 * a + 1]!, -ge[6 * a + 2]!];
          const C = r[q]!;
          C[0]! += -ge[6 * a + 3]! + dy * Fz - dz * Fy;
          C[1]! += -ge[6 * a + 4]! + dz * Fx - dx * Fz;
          C[2]! += -ge[6 * a + 5]! + dx * Fy - dy * Fx;
        });
      });
    }
    return r;
  }

  /** Las láminas de cada nudo (CSR), los enlaces rígidos, lo que llega a cada nudo y las cargas nodales. */
  private preparar(): void {
    if (this.preparado) return;
    this.preparado = true;
    const nn = this.modelo.nudos.length;
    const ls = this.modelo.laminas ?? [];
    const ptr = new Uint32Array(nn + 1);
    for (const l of ls) for (const v of l.nudos) ptr[v + 1]!++;
    for (let v = 0; v < nn; v++) ptr[v + 1]! += ptr[v]!;
    const idx = new Uint32Array(ptr[nn]!);
    const pos = ptr.slice(0, nn);
    ls.forEach((l, k) => {
      for (const v of l.nudos) idx[pos[v]!++] = k;
    });
    this.laminasNudo = { ptr, idx };
    this.esEsclavo = new Uint8Array(nn);
    for (const x of this.modelo.restricciones ?? [])
      if (x.tipo === "enlace-rigido") {
        this.esclavosDe.set(x.maestro, [...(this.esclavosDe.get(x.maestro) ?? []), ...x.esclavos]);
        for (const e of x.esclavos) this.esEsclavo[e] = 1;
      }
    this.barrasNudo = new Uint16Array(nn);
    for (const b of this.modelo.barras ?? []) for (const v of b.nudos) this.barrasNudo[v]!++;
    this.sujeto = new Uint8Array(nn);
    for (const a of this.modelo.apoyos ?? []) this.sujeto[a.nudo] = 1;
    for (const m of this.modelo.muelles ?? []) for (const v of m.nudos) this.sujeto[v] = 1;
    this.nodales = this.modelo.casos.map((caso) => {
      const m = new Map<number, Float64Array>();
      for (const cn of caso.nodales ?? []) {
        let f = m.get(cn.nudo);
        if (!f) m.set(cn.nudo, (f = new Float64Array(6)));
        for (let g = 0; g < 6; g++) f[g]! += cn.f[g]!;
      }
      return m;
    });
  }

  /**
   * Esfuerzos [N, Vy, Vz, T, My, Mz] en la estación `s` de la pieza, en el caso `k`, en los ejes
   * locales de su tramo. En el extremo común de dos tramos flexibles, `lado` elige el de la
   * izquierda (−1) o el de la derecha (+1). null si `s` cae en una zona rígida o fuera de la pieza.
   */
  en(pieza: string, k: number, s: number, lado: -1 | 1 = 1, tol = 1e-9): number[] | null {
    const ts = this.tramos(pieza).filter((t) => s >= t.s0 - tol && s <= t.s1 + tol);
    if (!ts.length) return null;
    const t = lado < 0 ? ts[0]! : ts[ts.length - 1]!;
    const x = Math.min(t.s1 - t.s0, Math.max(0, s - t.s0));
    return this.diagrama(t.barra, k).esfuerzosEn(x, lado);
  }
}
