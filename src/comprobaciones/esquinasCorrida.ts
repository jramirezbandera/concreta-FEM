/**
 * La esquina de una zapata corrida, como una pieza (MU5, `docs/fem3d/muros.md` §14).
 *
 * Las ventanas de 1 m de MU4 miran cada tramo como un rectángulo de su ancho hasta el vértice del eje.
 * En un quiebro eso no es la zapata: del lado de dentro, los rectángulos de los dos tramos se solapan (el
 * cuadrado de la esquina va en los dos) y, del de fuera, falta lo que los une. Con el mismo vuelo a los
 * dos lados del muro se compensa en el área, pero no en su sitio; con un lindero (la esquina de dos
 * medianeras), lo de dentro puede ser mucho más que lo de fuera, y las ventanas de la esquina cuentan
 * área de apoyo que no existe: del lado inseguro.
 *
 * Aquí se hace el **bloque de la esquina**: la zapata de verdad, de una pieza y unida a inglete
 * (`plantaCorridaDetalle`), en el trozo de los dos tramos que las ventanas de la esquina ven mal (las que
 * llegan a la junta del quiebro). El terreno se comprueba con el bloque entero (`corridas.ts`), que
 * sustituye a esas ventanas en la presión.
 *
 * - **Las piezas** del bloque son convexas (el trozo de cada tramo recortado por el final del brazo, y la
 *   cuña del chaflán si la hay), y no se solapan.
 * - **El área equivalente** (la del DB SE-C 4.3.1.3 para una zapata que no es un rectángulo): la parte
 *   de la zapata simétrica respecto al punto de paso de la carga, A' = P ∩ (2p − P). En un rectángulo es
 *   (B − 2eB)·(L − 2eL), la de siempre; con las piezas convexas, la suma de las intersecciones de cada
 *   una con la simétrica de cada otra.
 *
 * Puro: sin IO.
 */
import type { Vec2 } from "../compilador/fisico.ts";
import { plantaCorridaDetalle, type JuntaCorrida } from "./plantaCorrida.ts";

export type Poligono = Vec2[];

/** El área de un polígono (positiva) y su primer momento respecto al origen. */
export function areaMomento(p: readonly Vec2[]): { A: number; S: Vec2 } {
  let [A, Sx, Sy] = [0, 0, 0];
  for (let i = 0; i < p.length; i++) {
    const [a, b] = [p[i]!, p[(i + 1) % p.length]!];
    const cr = a[0] * b[1] - b[0] * a[1];
    A += cr;
    Sx += (a[0] + b[0]) * cr;
    Sy += (a[1] + b[1]) * cr;
  }
  const s = A < 0 ? -1 : 1;
  return { A: (s * A) / 2, S: [(s * Sx) / 6, (s * Sy) / 6] };
}

const antihorario = (p: Poligono): Poligono => (areaFirmada(p) < 0 ? [...p].reverse() : p);

function areaFirmada(p: readonly Vec2[]): number {
  let A = 0;
  for (let i = 0; i < p.length; i++) A += p[i]![0] * p[(i + 1) % p.length]![1] - p[(i + 1) % p.length]![0] * p[i]![1];
  return A / 2;
}

/** Lo del polígono con (x − O)·n ≥ 0. */
export function recortarSemiplano(p: readonly Vec2[], O: Vec2, n: Vec2): Poligono {
  const d = (x: Vec2) => (x[0] - O[0]) * n[0] + (x[1] - O[1]) * n[1];
  const r: Poligono = [];
  for (let i = 0; i < p.length; i++) {
    const [a, b] = [p[i]!, p[(i + 1) % p.length]!];
    const [da, db] = [d(a), d(b)];
    if (da >= 0) r.push(a);
    if ((da >= 0) !== (db >= 0)) {
      const t = da / (da - db);
      r.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    }
  }
  return r;
}

/** La intersección de dos polígonos convexos. */
export function interseccionConvexos(a: readonly Vec2[], b: readonly Vec2[]): Poligono {
  const B = antihorario([...b]);
  let r: Poligono = [...a];
  for (let i = 0; i < B.length && r.length >= 3; i++) {
    const [p, q] = [B[i]!, B[(i + 1) % B.length]!];
    // A la izquierda de p → q
    r = recortarSemiplano(r, p, [-(q[1] - p[1]), q[0] - p[0]]);
  }
  return r.length >= 3 ? r : [];
}

/** ¿Es convexo (sin contar los lados alineados)? */
export function convexo(p: readonly Vec2[]): boolean {
  let signo = 0;
  const escala = Math.max(1e-9, ...p.map((x) => Math.abs(x[0]) + Math.abs(x[1])));
  for (let i = 0; i < p.length; i++) {
    const [a, b, c] = [p[i]!, p[(i + 1) % p.length]!, p[(i + 2) % p.length]!];
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cr) <= 1e-12 * escala * escala) continue;
    const s = Math.sign(cr);
    if (signo && s !== signo) return false;
    signo = s;
  }
  return true;
}

/**
 * El área equivalente de una zapata de piezas convexas que no se solapan, con la carga en `p`: la parte
 * simétrica respecto a `p`, A' = área(P ∩ (2p − P)). 0 si `p` cae fuera.
 *
 * Es la suma de las áreas de `interseccionConvexos` de cada pieza con la simétrica de cada otra, con las
 * mismas cuentas en el mismo orden, sin crear los polígonos (al proponer se pide con cada carga de cada
 * vuelo) y sin mirar las parejas cuyas cajas quedan separadas.
 */
export function areaEquivalente(piezas: readonly (readonly Vec2[])[], p: Vec2): number {
  let A = 0;
  for (const x of piezas) for (const y of piezas) A += areaConSimetrica(x, y, p);
  return A;
}

/**
 * El área equivalente de unas piezas con muchas cargas, cuando sólo interesa la peor. Al mover la carga
 * un vector δ, la simétrica de cada pieza se traslada 2δ y barre como mucho 2·|δ| por su anchura, que no
 * pasa de medio perímetro: A' no baja más de 2·|δ|·Σ perímetros/2 desde la de una carga ya calculada
 * (`pasa`). En la esquina de una zapata corrida, de 2 000 cargas se calculan unas 100.
 */
export class AreasEquivalentes {
  private readonly piezas: readonly (readonly Vec2[])[];
  /** Lo que baja el área como mucho por metro que se mueve la carga, m. */
  private readonly pendiente: number;
  /** x, y y área de las ya calculadas, seguidas. */
  private hechas = new Float64Array(3 * 64);
  private n = 0;

  constructor(piezas: readonly (readonly Vec2[])[]) {
    this.piezas = piezas;
    let perimetro = 0;
    for (const q of piezas) q.forEach((a, i) => (perimetro += Math.hypot(q[(i + 1) % q.length]![0] - a[0], q[(i + 1) % q.length]![1] - a[1])));
    this.pendiente = perimetro * (1 + 1e-9);
  }

  /** `areaEquivalente(piezas, p)`, que queda para acotar las de las demás. */
  area(p: Vec2): number {
    const A = areaEquivalente(this.piezas, p);
    if (this.hechas.length < 3 * this.n + 3) {
      const mas = new Float64Array(2 * this.hechas.length);
      mas.set(this.hechas);
      this.hechas = mas;
    }
    this.hechas.set([p[0], p[1], A], 3 * this.n++);
    return A;
  }

  /** Si el área con la carga en `p` es seguro mayor que `minima` (> 0), sin calcularla; false si no se sabe. */
  pasa(p: Vec2, minima: number): boolean {
    const { hechas, pendiente } = this;
    // Desde la última: las cargas de una combinación van seguidas y juntas
    for (let i = this.n - 1; i >= 0; i--) {
      const libre = hechas[3 * i + 2]! - minima;
      if (!(libre > 0)) continue;
      const [dx, dy] = [p[0] - hechas[3 * i]!, p[1] - hechas[3 * i + 1]!];
      const radio = libre / pendiente;
      if (dx * dx + dy * dy < radio * radio) return true;
    }
    return false;
  }
}

/** Dos polígonos de trabajo de `areaConSimetrica` (x, y seguidos); crecen si hace falta. */
let trabajo: [Float64Array, Float64Array] = [new Float64Array(64), new Float64Array(64)];
/** Más separadas que esto, dos piezas no se cortan (el redondeo de recortar queda muy por debajo), m. */
const SEPARADAS = 1e-6;

/** El área de `x` ∩ (2p − `y`). */
function areaConSimetrica(x: readonly Vec2[], y: readonly Vec2[], p: Vec2): number {
  const [px, py] = [2 * p[0], 2 * p[1]];
  const m = y.length;
  let [ax0, ax1, ay0, ay1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const v of x) {
    if (v[0] < ax0) ax0 = v[0];
    if (v[0] > ax1) ax1 = v[0];
    if (v[1] < ay0) ay0 = v[1];
    if (v[1] > ay1) ay1 = v[1];
  }
  let [bx0, bx1, by0, by1] = [Infinity, -Infinity, Infinity, -Infinity];
  let firmada = 0;
  for (let i = 0; i < m; i++) {
    const [a, b] = [y[i]!, y[i + 1 < m ? i + 1 : 0]!];
    const [u0, v0, u1, v1] = [px - a[0], py - a[1], px - b[0], py - b[1]];
    if (u0 < bx0) bx0 = u0;
    if (u0 > bx1) bx1 = u0;
    if (v0 < by0) by0 = v0;
    if (v0 > by1) by1 = v0;
    firmada += u0 * v1 - u1 * v0;
  }
  if (bx0 > ax1 + SEPARADAS || ax0 > bx1 + SEPARADAS || by0 > ay1 + SEPARADAS || ay0 > by1 + SEPARADAS) return 0;
  const alReves = firmada / 2 < 0;
  // Cada recorte añade un vértice como mucho a un convexo (y dos a uno que no lo sea del todo)
  const largo = 4 * (x.length + 2 * m + 4);
  if (trabajo[0].length < largo) trabajo = [new Float64Array(largo), new Float64Array(largo)];
  let [r, s] = trabajo;
  let n = x.length;
  for (let i = 0; i < n; i++) {
    r[2 * i] = x[i]![0];
    r[2 * i + 1] = x[i]![1];
  }
  // Los lados de la simétrica en sentido antihorario: lo de la izquierda de cada uno
  for (let i = 0; i < m && n >= 3; i++) {
    const a = y[alReves ? m - 1 - i : i]!;
    const j = i + 1 < m ? i + 1 : 0;
    const b = y[alReves ? m - 1 - j : j]!;
    const [ox, oy, qx, qy] = [px - a[0], py - a[1], px - b[0], py - b[1]];
    const [nx, ny] = [-(qy - oy), qx - ox];
    let k = 0;
    let da = (r[0]! - ox) * nx + (r[1]! - oy) * ny;
    const primero = da;
    for (let e = 0; e < n; e++) {
      const f = e + 1 < n ? e + 1 : 0;
      const [cx, cy, dx, dy] = [r[2 * e]!, r[2 * e + 1]!, r[2 * f]!, r[2 * f + 1]!];
      const db = f === 0 ? primero : (dx - ox) * nx + (dy - oy) * ny;
      if (da >= 0) {
        s[2 * k] = cx;
        s[2 * k + 1] = cy;
        k++;
      }
      if (da >= 0 !== db >= 0) {
        const t = da / (da - db);
        s[2 * k] = cx + t * (dx - cx);
        s[2 * k + 1] = cy + t * (dy - cy);
        k++;
      }
      da = db;
    }
    [r, s, n] = [s, r, k];
  }
  if (n < 3) return 0;
  let A = 0;
  for (let i = 0; i < n; i++) {
    const j = i + 1 < n ? i + 1 : 0;
    A += r[2 * i]! * r[2 * j + 1]! - r[2 * j]! * r[2 * i + 1]!;
  }
  return ((A < 0 ? -1 : 1) * A) / 2;
}

/** Un tramo del muro, con lo que de él hace falta aquí (`TramoCorrida`). */
export interface TramoEsquina {
  tramo: number;
  s0: number;
  largo: number;
  A: readonly [number, number];
  u: readonly [number, number];
  valido: boolean;
  ventanas: readonly { desde: number; hasta: number }[];
}

/** El bloque de la zapata en un quiebro del muro. */
export interface BloqueEsquina {
  /** Los tramos (desde 0): `a` acaba en el quiebro y `c` empieza en él. */
  a: number;
  c: number;
  V: Vec2;
  /** Hasta dónde llega la junta desde el vértice, a lo largo del eje de cada tramo, m. */
  junta: [number, number];
  /** Las ventanas de cada tramo que la junta alcanza: su presión es la del bloque. Índices en `ventanas`. */
  ventanasA: number[];
  ventanasC: number[];
  /** El trozo de cada tramo que va en el bloque, en estaciones del muro, m. */
  brazoA: [number, number];
  brazoC: [number, number];
  /** Las piezas convexas del bloque, su área y su centro. */
  piezas: Poligono[];
  A: number;
  G: Vec2;
  /** El área y el primer momento de lo que vuela a cada lado del muro (para el peso de sus tierras). */
  izquierda: { A: number; S: Vec2 };
  derecha: { A: number; S: Vec2 };
  /** Con piezas que no son convexas (un tramo más corto que el ancho de su zapata): no se comprueba. */
  valido: boolean;
}

/** Por debajo de este seno, dos tramos seguidos van en línea: los rectángulos de las ventanas son la zapata. */
const EN_LINEA = 1e-9;

/**
 * Los bloques de las esquinas de una zapata corrida: uno en cada quiebro del eje (también el que cierra
 * un muro cerrado), con los vuelos de cada tramo ([izquierda, derecha], en el orden de los tramos).
 * Ninguno si los tramos no van seguidos desde 0 o alguno es nulo.
 */
export function bloquesEsquina(tramos: readonly TramoEsquina[], espesor: number, vuelos: readonly (readonly [number, number])[]): BloqueEsquina[] {
  const m = tramos.length;
  if (m < 2 || tramos.some((t, i) => t.tramo !== i || !(t.largo > 1e-9))) return [];
  const fin = (t: TramoEsquina): Vec2 => [t.A[0] + t.u[0] * t.largo, t.A[1] + t.u[1] * t.largo];
  const puntos: Vec2[] = [...tramos.map((t): Vec2 => [t.A[0], t.A[1]]), fin(tramos[m - 1]!)];
  const llena = plantaCorridaDetalle(puntos, espesor, vuelos);
  const sinIzq = plantaCorridaDetalle(puntos, espesor, vuelos.map((v) => [0, v[1]] as const));
  const sinDer = plantaCorridaDetalle(puntos, espesor, vuelos.map((v) => [v[0], 0] as const));
  const r: BloqueEsquina[] = [];
  for (const j of llena.juntas) {
    const [ta, tc] = [tramos[j.a]!, tramos[j.c]!];
    if (!ta.valido || !tc.valido) continue;
    if (Math.abs(ta.u[0] * tc.u[1] - ta.u[1] * tc.u[0]) < EN_LINEA) continue;
    const V = j.V;
    const proy = (x: Vec2, u: readonly [number, number]) => (x[0] - V[0]) * u[0] + (x[1] - V[1]) * u[1];
    const ja = Math.max(Math.abs(proy(j.izq.finA, ta.u)), Math.abs(proy(j.der.finA, ta.u)));
    const jc = Math.max(Math.abs(proy(j.izq.inicioC, tc.u)), Math.abs(proy(j.der.inicioC, tc.u)));
    const [finA, iniC] = [ta.s0 + ta.largo, tc.s0];
    const ventanasA = ta.ventanas.flatMap((w, k) => (w.hasta > finA - ja + 1e-9 ? [k] : []));
    const ventanasC = tc.ventanas.flatMap((w, k) => (w.desde < iniC + jc - 1e-9 ? [k] : []));
    const brazoA: [number, number] = [Math.max(ta.s0, ventanasA.length ? Math.min(...ventanasA.map((k) => ta.ventanas[k]!.desde)) : finA - ja), finA];
    const brazoC: [number, number] = [iniC, Math.min(iniC + tc.largo, ventanasC.length ? Math.max(...ventanasC.map((k) => tc.ventanas[k]!.hasta)) : iniC + jc)];
    const piezasDe = (p: { trozos: Vec2[][]; juntas: JuntaCorrida[] }): Poligono[] => {
      let pa: Poligono = p.trozos[j.a]!;
      let pc: Poligono = p.trozos[j.c]!;
      if (brazoA[0] > ta.s0 + 1e-9) pa = recortarSemiplano(pa, [ta.A[0] + (brazoA[0] - ta.s0) * ta.u[0], ta.A[1] + (brazoA[0] - ta.s0) * ta.u[1]], [ta.u[0], ta.u[1]]);
      if (brazoC[1] < iniC + tc.largo - 1e-9) pc = recortarSemiplano(pc, [tc.A[0] + (brazoC[1] - iniC) * tc.u[0], tc.A[1] + (brazoC[1] - iniC) * tc.u[1]], [-tc.u[0], -tc.u[1]]);
      const cuna = p.juntas.find((x) => x.c === j.c)?.cuna;
      return [pa, pc, ...(cuna ? [cuna] : [])].filter((x) => x.length >= 3 && areaMomento(x).A > 1e-12);
    };
    const piezas = piezasDe(llena);
    const suma = (ps: Poligono[]) =>
      ps.reduce(
        (x, y) => {
          const z = areaMomento(y);
          return { A: x.A + z.A, S: [x.S[0] + z.S[0], x.S[1] + z.S[1]] as Vec2 };
        },
        { A: 0, S: [0, 0] as Vec2 },
      );
    const total = suma(piezas);
    const resta = (x: { A: number; S: Vec2 }) => (total.A - x.A > 1e-12 ? { A: total.A - x.A, S: [total.S[0] - x.S[0], total.S[1] - x.S[1]] as Vec2 } : { A: 0, S: [0, 0] as Vec2 });
    r.push({
      a: j.a,
      c: j.c,
      V,
      junta: [ja, jc],
      ventanasA,
      ventanasC,
      brazoA,
      brazoC,
      piezas,
      A: total.A,
      G: total.A > 0 ? [total.S[0] / total.A, total.S[1] / total.A] : [V[0], V[1]],
      izquierda: resta(suma(piezasDe(sinIzq))),
      derecha: resta(suma(piezasDe(sinDer))),
      valido: piezas.length > 0 && piezas.every(convexo),
    });
  }
  return r;
}
