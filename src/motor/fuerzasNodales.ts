/**
 * Fuerzas nodales de los elementos y de las restricciones (E5): la base del corte por fuerzas
 * nodales (H18, H25; S7 §2.6 del área 8).
 *
 * - Fuerza nodal de un elemento: g = k·u − f_eq, lo que sus nudos ejercen sobre él (6 por nudo, en
 *   ejes globales), con k su rigidez en globales, u los desplazamientos de sus nudos y f_eq las
 *   fuerzas nodales equivalentes de las cargas que lleva. Con sus cargas, g está en equilibrio: k
 *   no hace trabajo en un movimiento de sólido rígido y f_eq es estáticamente equivalente a la
 *   carga.
 * - En cada nudo, Σ g (de todos sus elementos) = P + R + C: carga nodal, reacción (de apoyos y
 *   muelles a tierra, que por eso no cuentan como elementos aquí) y fuerza de las restricciones
 *   sobre el nudo. Fuera de las restricciones, C es el residuo del solver.
 * - Fuerzas de cada restricción (un cuerpo rígido sin masa) sobre sus nudos: en un esclavo, la C
 *   del nudo (un GDL sólo puede ser esclavo de una restricción) menos lo que le llega de las
 *   restricciones de las que es maestro; en el maestro, lo que cierra el equilibrio del cuerpo. Se
 *   resuelven desde las hojas de las cadenas (huella → cabeza de pilar → diafragma) hacia arriba.
 *   Un diafragma sólo da fuerzas en sus GDL (ux, uy, rz).
 *
 * Todo es lineal en (u, cargas): las fuerzas de una combinación son la combinación de las de sus
 * casos.
 */
import { equivalentesEnNudos, cargasDeBarrasDelCaso, type BarraPreparada } from "./barras.ts";
import { cargasDerivadas, origenesDerivados, pesosNodales } from "./derivados.ts";
import { Diagnosticos } from "./diagnosticos.ts";
import { elementosDelModelo, esMuelleATierra, geometria, rigidezGlobal, type ElementoMotor, type Geometria } from "./elementos.ts";
import { cargasDeLaminasDelCaso, rigidezLamina, type LaminaPreparada } from "./laminas.ts";
import type { CargaBarra, CargaLamina, ModeloAnalitico, ResultadoCaso } from "./modelo.ts";

/**
 * Componentes de un nudo que fija cada tipo de restricción (sobre las demás no hace fuerza). En una
 * articulación, las de sus esclavos (con eje, también el momento según él); a su maestro le llegan además los momentos del brazo.
 */
const COMPONENTES_RESTRICCION = {
  diafragma: [true, true, false, false, false, true],
  "enlace-rigido": [true, true, true, true, true, true],
  articulacion: [true, true, true, false, false, false],
} as const;

/** Fuerzas de una restricción sobre sus nudos: 6 por nudo, en el orden [maestro, ...esclavos]. */
export type FuerzasRestriccion = Float64Array;

/**
 * AU-8: qué falla en `casos` como lista de los resultados de todos los casos del modelo, en su orden
 * (las cargas equivalentes de `casos[k]` son las de `modelo.casos[k]`), o null.
 */
export function defectoCasos(modelo: ModeloAnalitico, casos: readonly ResultadoCaso[]): string | null {
  if (casos.length !== modelo.casos.length) return `hay ${casos.length} resultados para los ${modelo.casos.length} casos del modelo: tienen que ser todos, en su orden`;
  for (let k = 0; k < casos.length; k++)
    if (casos[k]!.id !== modelo.casos[k]!.id) return `el resultado ${k + 1} es del caso «${casos[k]!.id}» y el caso ${k + 1} del modelo es «${modelo.casos[k]!.id}»: tienen que ir en el orden del modelo`;
  return null;
}

interface CargasCaso {
  /**
   * Equivalentes por barra (12, globales en los nudos), preparadas la primera vez que se pide cada
   * una, como las láminas: el corte de una franja sólo pide láminas, y prepararlas todas en cada caso
   * era un tercio del primer mapa de armado del edificio objetivo.
   */
  barra(b: number): Float64Array | undefined;
  /**
   * Equivalentes por lámina (24, globales), preparadas la primera vez que se pide cada una: una cara
   * de banda sólo toca unas pocas, y prepararlas todas costaba ~0,5 s en el edificio objetivo (V2b).
   */
  lamina(l: number): Float64Array | undefined;
  /** Cargas nodales (6 por nudo). */
  nodales: Float64Array;
}

export class FuerzasNodales {
  readonly modelo: ModeloAnalitico;
  readonly geo: Geometria;
  /** Elementos del motor (barras, láminas y muelles), en el orden de `elementosDelModelo`. */
  readonly elementos: readonly ElementoMotor[];
  private readonly porBarra: (ElementoMotor | undefined)[] = [];
  private readonly porLamina: (ElementoMotor | undefined)[] = [];
  private readonly cargas: (CargasCaso | undefined)[];
  /** El vector de cargas nodales de los casos que no tienen (compartido, nulo). */
  private sinNodales?: Float64Array;
  private incidencia: { ptr: Uint32Array; idx: Uint32Array } | null = null;
  /** IG: el caso de origen de cada caso derivado (−1 en los demás) y la carga vertical por nudo de cada origen, ya hecha. */
  private readonly origen: Int32Array;
  private readonly pesosOrigen = new Map<number, Float64Array>();

  constructor(modelo: ModeloAnalitico) {
    this.modelo = modelo;
    this.geo = geometria(modelo);
    // Supone un modelo ya calculado y válido: un error aquí es un mal uso
    const diag = new Diagnosticos();
    this.elementos = elementosDelModelo(modelo, this.geo, diag);
    if (diag.hayErrores) throw new Error(`FuerzasNodales: el modelo tiene errores (${diag.lista[0]!.mensaje}); calcúlalo antes con calcular()`);
    for (const e of this.elementos) {
      if (e.tipo === "barra") this.porBarra[e.indice] = e;
      else if (e.tipo === "lamina") this.porLamina[e.indice] = e;
    }
    this.cargas = new Array(modelo.casos.length);
    this.origen = origenesDerivados(modelo.casos, diag);
    if (diag.hayErrores) throw new Error(`FuerzasNodales: el modelo tiene errores (${diag.lista[0]!.mensaje}); calcúlalo antes con calcular()`);
  }

  /** Las listas de resultados ya comprobadas con `defectoCasos`. */
  private readonly comprobados = new WeakSet<readonly ResultadoCaso[]>();

  /** AU-8: un mal uso (resultados que no son los de todos los casos, en orden) es un error, no un resultado. */
  private comprobar(casos: readonly ResultadoCaso[]): void {
    if (this.comprobados.has(casos)) return;
    const d = defectoCasos(this.modelo, casos);
    if (d) throw new Error(`FuerzasNodales: ${d}`);
    this.comprobados.add(casos);
  }

  private comprobarUno(k: number, r: ResultadoCaso): void {
    if (this.modelo.casos[k]?.id !== r.id) throw new Error(`FuerzasNodales: el resultado es del caso «${r.id}» y el caso ${k} del modelo es «${this.modelo.casos[k]?.id}»`);
  }

  /** Barra preparada (ejes, tramo flexible, offsets). */
  barraPreparada(b: number): BarraPreparada {
    const e = this.porBarra[b];
    if (!e) throw new Error(`FuerzasNodales: no hay barra ${b}`);
    return e.barra!;
  }

  /** Lámina preparada (ejes, coordenadas locales, sección). */
  laminaPreparada(l: number): LaminaPreparada {
    const e = this.porLamina[l];
    if (!e) throw new Error(`FuerzasNodales: no hay lámina ${l}`);
    return e.lamina!;
  }

  /** Cargas del caso k por elemento (se preparan la primera vez que se piden). */
  private cargasCaso(k: number): CargasCaso {
    let c = this.cargas[k];
    if (c) return c;
    const caso = this.modelo.casos[k];
    if (!caso) throw new Error(`FuerzasNodales: no hay caso ${k}`);
    const preparadasB: (BarraPreparada | undefined)[] = [];
    const preparadasL: (LaminaPreparada | undefined)[] = [];
    for (const e of this.elementos) {
      if (e.barra) preparadasB[e.indice] = e.barra;
      if (e.lamina) preparadasL[e.indice] = e.lamina;
    }
    // Las cargas de cada barra, en su orden: `cargasDeBarrasDelCaso` con sólo las suyas da sus FER
    // bit a bit (cada barra suma las suyas en el orden del caso; `DiagramasBarras` hace lo mismo)
    const deBarra = new Map<number, CargaBarra[]>();
    for (const cb of caso.barras ?? []) {
      let l = deBarra.get(cb.barra);
      if (!l) deBarra.set(cb.barra, (l = []));
      l.push(cb);
    }
    const hechasB = new Map<number, Float64Array | undefined>();
    const barra = (b: number): Float64Array | undefined => {
      if (hechasB.has(b)) return hechasB.get(b);
      const cs = deBarra.get(b);
      let r: Float64Array | undefined;
      if (cs) {
        const d = new Diagnosticos();
        const cb = cargasDeBarrasDelCaso(caso.id, cs, preparadasB, this.modelo, this.geo, d).porBarra.get(b);
        if (d.hayErrores) throw new Error(`FuerzasNodales: el caso ${caso.id} tiene cargas no válidas (${d.lista[0]!.mensaje})`);
        if (cb) r = equivalentesEnNudos(preparadasB[b]!, cb.ferC);
      }
      hechasB.set(b, r);
      return r;
    };
    // Las cargas de cada lámina, en su orden (la suma de sus equivalentes es la misma, bit a bit)
    const deLamina = new Map<number, CargaLamina[]>();
    for (const cl of caso.laminas ?? []) {
      let l = deLamina.get(cl.lamina);
      if (!l) deLamina.set(cl.lamina, (l = []));
      l.push(cl);
    }
    const hechas = new Map<number, Float64Array | undefined>();
    const lamina = (l: number): Float64Array | undefined => {
      if (hechas.has(l)) return hechas.get(l);
      const cs = deLamina.get(l);
      let r: Float64Array | undefined;
      if (cs) {
        const d = new Diagnosticos();
        const m = new Map<number, Float64Array>();
        cargasDeLaminasDelCaso(caso.id, cs, preparadasL, this.modelo, this.geo, d, m, true);
        if (d.hayErrores) throw new Error(`FuerzasNodales: el caso ${caso.id} tiene cargas no válidas (${d.lista[0]!.mensaje})`);
        r = m.get(l);
      }
      hechas.set(l, r);
      return r;
    };
    // Sin cargas nodales (los casos de los modos, VS3), el vector nulo compartido: 6·n ceros por caso
    // eran 4 MB por modo en el edificio objetivo
    let nodales: Float64Array;
    if (caso.derivado) {
      // IG: las de un caso derivado, con la carga vertical por nudo de su origen (las cuentas del cálculo)
      const o = this.origen[k]!;
      let pesos = this.pesosOrigen.get(o);
      if (!pesos) this.pesosOrigen.set(o, (pesos = pesosNodales(this.modelo.casos[o]!, this.modelo, this.geo, preparadasB, preparadasL)));
      nodales = cargasDerivadas(caso.derivado, pesos);
    } else if (caso.nodales?.length) {
      nodales = new Float64Array(6 * this.modelo.nudos.length);
      for (const cn of caso.nodales) for (let g = 0; g < 6; g++) nodales[6 * cn.nudo + g]! += cn.f[g]!;
    } else nodales = this.sinNodales ??= new Float64Array(6 * this.modelo.nudos.length);
    c = { barra, lamina, nodales };
    this.cargas[k] = c;
    return c;
  }

  /** Cargas nodales del caso k (6 por nudo, globales). */
  cargasNodales(k: number): Float64Array {
    return this.cargasCaso(k).nodales;
  }

  /** Los desplazamientos de los nudos de un elemento (de trabajo; ninguno tiene más de 4 nudos). */
  private readonly uElemento = new Float64Array(24);

  /**
   * g = k·u − f_eq de un elemento del motor con las cargas del caso k (6 por nudo); con k = null,
   * sólo k·u. `K`: su rigidez global, si ya se tiene.
   */
  deElemento(e: ElementoMotor, k: number | null, u: ArrayLike<number>, K?: Float64Array): Float64Array {
    const m = 6 * e.nudos.length;
    const Ke = K ?? rigidezGlobal(this.modelo, e);
    const g = new Float64Array(m);
    const ue = this.uElemento;
    for (let n = 0; n < e.nudos.length; n++) for (let q = 0; q < 6; q++) ue[6 * n + q] = u[6 * e.nudos[n]! + q]!;
    for (let a = 0; a < m; a++) {
      let s = 0;
      const fila = m * a;
      for (let b = 0; b < m; b++) s += Ke[fila + b]! * ue[b]!;
      g[a] = s;
    }
    if (k === null) return g;
    const eq = e.tipo === "barra" ? this.cargasCaso(k).barra(e.indice) : e.tipo === "lamina" ? this.cargasCaso(k).lamina(e.indice) : undefined;
    if (eq) for (let a = 0; a < m; a++) g[a] -= eq[a]!;
    return g;
  }

  /** Fuerzas que los nudos i y j ejercen sobre la barra b en el caso k (12, globales). */
  barra(b: number, k: number, r: ResultadoCaso): Float64Array {
    const e = this.porBarra[b];
    if (!e) throw new Error(`FuerzasNodales: no hay barra ${b}`);
    this.comprobarUno(k, r);
    return this.deElemento(e, k, r.u);
  }

  /** Fuerzas que los 4 nudos ejercen sobre la lámina l en el caso k (24, globales). */
  lamina(l: number, k: number, r: ResultadoCaso): Float64Array {
    const e = this.porLamina[l];
    if (!e) throw new Error(`FuerzasNodales: no hay lámina ${l}`);
    this.comprobarUno(k, r);
    return this.deElemento(e, k, r.u, rigidezLamina(e.lamina!));
  }

  /**
   * g de un elemento en todos los casos (`casos[k]`, el caso k del modelo), con su rigidez calculada
   * una vez. Con `en` (un array con un hueco por caso que falta), sólo los que faltan, en él: los
   * mismos valores que de nuevo (VS4: lo que los cortes sueltan de los casos de los modos).
   */
  private deElementoCasos(e: ElementoMotor, casos: readonly ResultadoCaso[], en?: (Float64Array | undefined)[]): Float64Array[] {
    this.comprobar(casos);
    if (en) {
      if (en.length !== casos.length) throw new Error(`FuerzasNodales: ${en.length} huecos para ${casos.length} casos`);
      let K: Float64Array | null = null;
      casos.forEach((r, k) => {
        if (en[k]) return;
        K ??= rigidezGlobal(this.modelo, e);
        en[k] = this.deElemento(e, k, r.u, K);
      });
      return en as Float64Array[];
    }
    const K = rigidezGlobal(this.modelo, e);
    return casos.map((r, k) => this.deElemento(e, k, r.u, K));
  }

  /** `barra` en todos los casos (o, con `en`, en los que le faltan). */
  barraCasos(b: number, casos: readonly ResultadoCaso[], en?: (Float64Array | undefined)[]): Float64Array[] {
    const e = this.porBarra[b];
    if (!e) throw new Error(`FuerzasNodales: no hay barra ${b}`);
    return this.deElementoCasos(e, casos, en);
  }

  /** `lamina` en todos los casos (o, con `en`, en los que le faltan). */
  laminaCasos(l: number, casos: readonly ResultadoCaso[], en?: (Float64Array | undefined)[]): Float64Array[] {
    const e = this.porLamina[l];
    if (!e) throw new Error(`FuerzasNodales: no hay lámina ${l}`);
    return this.deElementoCasos(e, casos, en);
  }

  /** Elementos (índices en `elementos`) que tocan cada nudo, sin los muelles a tierra (CSR). */
  private incidencias(): { ptr: Uint32Array; idx: Uint32Array } {
    if (this.incidencia) return this.incidencia;
    const nn = this.modelo.nudos.length;
    const ptr = new Uint32Array(nn + 1);
    const validos = this.elementos.map((e) => !esMuelleATierra(e));
    this.elementos.forEach((e, ie) => {
      if (validos[ie]) for (const v of e.nudos) ptr[v + 1]!++;
    });
    for (let v = 0; v < nn; v++) ptr[v + 1]! += ptr[v]!;
    const idx = new Uint32Array(ptr[nn]!);
    const pos = ptr.slice(0, nn);
    this.elementos.forEach((e, ie) => {
      if (validos[ie]) for (const v of e.nudos) idx[pos[v]!++] = ie;
    });
    this.incidencia = { ptr, idx };
    return this.incidencia;
  }

  /**
   * Σ g de los elementos (sin los muelles a tierra) en cada nudo de `nudos`, por caso: 6 por nudo
   * de la lista. La rigidez de cada elemento se calcula una sola vez para todos los casos.
   */
  sumaEnNudos(nudos: readonly number[], casos: readonly ResultadoCaso[]): Float64Array[] {
    this.comprobar(casos);
    const { ptr, idx } = this.incidencias();
    const pos = new Int32Array(this.modelo.nudos.length).fill(-1);
    nudos.forEach((v, i) => (pos[v] = i));
    const usados = new Set<number>();
    for (const v of nudos) for (let p = ptr[v]!; p < ptr[v + 1]!; p++) usados.add(idx[p]!);
    const out = casos.map(() => new Float64Array(6 * nudos.length));
    const ue = new Float64Array(24);
    for (const ie of usados) {
      const e = this.elementos[ie]!;
      const K = rigidezGlobal(this.modelo, e);
      const m = 6 * e.nudos.length;
      casos.forEach((r, k) => {
        const o = out[k]!;
        for (let b = 0; b < m; b++) ue[b] = r.u[6 * e.nudos[(b / 6) | 0]! + (b % 6)]!;
        const eq = e.tipo === "barra" ? this.cargasCaso(k).barra(e.indice) : e.tipo === "lamina" ? this.cargasCaso(k).lamina(e.indice) : undefined;
        // Sólo las filas de los nudos de la lista: g = k·u − f_eq
        for (let a = 0; a < e.nudos.length; a++) {
          const i = pos[e.nudos[a]!]!;
          if (i < 0) continue;
          for (let c = 0; c < 6; c++) {
            const fila = m * (6 * a + c);
            let s = eq ? -eq[6 * a + c]! : 0;
            for (let b = 0; b < m; b++) s += K[fila + b]! * ue[b]!;
            o[6 * i + c]! += s;
          }
        }
      });
    }
    return out;
  }

  /**
   * Fuerzas de las restricciones `cuales` (índices en `modelo.restricciones`; todas si se omite)
   * sobre sus nudos, por caso (`casos[k]`, el caso k del modelo): 6 por nudo, en el orden
   * [maestro, ...esclavos]. Calcula también las de las restricciones de las que dependen (las que
   * tienen por maestro a uno de sus esclavos).
   */
  restricciones(casos: readonly ResultadoCaso[], cuales?: readonly number[]): Map<number, FuerzasRestriccion>[] {
    this.comprobar(casos);
    const lista = this.modelo.restricciones ?? [];
    // Restricciones de las que cada nudo es maestro
    const deMaestro = new Map<number, number[]>();
    lista.forEach((rs, ir) => {
      let l = deMaestro.get(rs.maestro);
      if (!l) deMaestro.set(rs.maestro, (l = []));
      l.push(ir);
    });
    // Cierre: las pedidas y todas las que cuelgan de sus esclavos
    const necesarias = new Set<number>();
    const pila = [...(cuales ?? lista.map((_, i) => i))];
    while (pila.length) {
      const ir = pila.pop()!;
      if (necesarias.has(ir)) continue;
      necesarias.add(ir);
      for (const s of lista[ir]!.esclavos) for (const j of deMaestro.get(s) ?? []) pila.push(j);
    }
    const esclavos = [...new Set([...necesarias].flatMap((ir) => lista[ir]!.esclavos))];
    const sumas = this.sumaEnNudos(esclavos, casos);
    return casos.map((r, k) => this.resolverRestricciones(lista, necesarias, deMaestro, esclavos, sumas[k]!, k, r));
  }

  /** Fuerzas de las restricciones de un caso, desde las hojas de las cadenas. */
  private resolverRestricciones(
    lista: readonly NonNullable<ModeloAnalitico["restricciones"]>[number][],
    necesarias: Set<number>,
    deMaestro: Map<number, number[]>,
    esclavos: readonly number[],
    suma: Float64Array,
    k: number,
    r: ResultadoCaso,
  ): Map<number, FuerzasRestriccion> {
    // C de los esclavos: Σ g − P − R
    const P = this.cargasCaso(k).nodales;
    const R = r.reacciones;
    const C = new Map<number, Float64Array>();
    esclavos.forEach((v, i) => {
      const c = new Float64Array(6);
      for (let q = 0; q < 6; q++) c[q] = suma[6 * i + q]! - P[6 * v + q]! - R[6 * v + q]!;
      C.set(v, c);
    });
    // Resolución desde las hojas: una restricción espera a las que tienen por maestro a sus esclavos
    const { xyz } = this.geo;
    const hechas = new Map<number, FuerzasRestriccion>();
    const resolver = (ir: number): FuerzasRestriccion => {
      const h = hechas.get(ir);
      if (h) return h;
      const rs = lista[ir]!;
      const mascara = COMPONENTES_RESTRICCION[rs.tipo];
      const f = new Float64Array(6 * (1 + rs.esclavos.length));
      const m = rs.maestro;
      let Fx = 0, Fy = 0, Fz = 0, Mx = 0, My = 0, Mz = 0;
      rs.esclavos.forEach((s, i) => {
        const c = Float64Array.from(C.get(s)!);
        for (const j of deMaestro.get(s) ?? []) {
          const fj = resolver(j);
          for (let q = 0; q < 6; q++) c[q] -= fj[q]!; // lo que le llega como maestro de j
        }
        for (let q = 0; q < 6; q++) if (!mascara[q] && !rs.eje) c[q] = 0;
        f.set(c, 6 * (i + 1));
        const dx = xyz[3 * s]! - xyz[3 * m]!;
        const dy = xyz[3 * s + 1]! - xyz[3 * m + 1]!;
        const dz = xyz[3 * s + 2]! - xyz[3 * m + 2]!;
        Fx += c[0]!;
        Fy += c[1]!;
        Fz += c[2]!;
        Mx += c[3]! + dy * c[2]! - dz * c[1]!;
        My += c[4]! + dz * c[0]! - dx * c[2]!;
        Mz += c[5]! + dx * c[1]! - dy * c[0]!;
      });
      // El cuerpo no tiene masa: lo que da al maestro cierra su equilibrio respecto a él
      f.set([-Fx, -Fy, -Fz, -Mx, -My, -Mz], 0);
      if (rs.tipo !== "articulacion") for (let q = 0; q < 6; q++) if (!mascara[q]) f[q] = 0;
      hechas.set(ir, f);
      return f;
    };
    for (const ir of necesarias) resolver(ir);
    return hechas;
  }
}
