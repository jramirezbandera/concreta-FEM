/**
 * La planta de una zapata corrida, de una pieza (MU5, `docs/fem3d/muros.md` §13): se hormigona entera y
 * en cada quiebro del muro los tramos se unen, sin muescas ni solapes. La dibuja el editor y la usan las
 * comprobaciones para la esquina como una pieza (`esquinasCorrida.ts`).
 *
 * Puro: sin IO.
 */
import type { Vec2 } from "../compilador/fisico.ts";

/**
 * - `anillos`: su contorno (el de fuera y, si el muro es cerrado, el de dentro): lo que se dibuja;
 * - `trozos`: el de cada tramo, a inglete con los de al lado (los bordes de cada lado, paralelos al eje,
 *   hasta que se cortan); con el mismo ancho, por la bisectriz;
 * - `cunas`: en un quiebro de más de 120°, el chaflán de fuera (los dos tramos acaban a escuadra por ese
 *   lado y la cuña los une).
 *
 * Los trozos y las cuñas cubren el contorno sin solaparse. Con la zapata común, el rectángulo.
 */
export interface PlantaCorrida {
  anillos: Vec2[][];
  trozos: Vec2[][];
  cunas: Vec2[][];
}

/** Un quiebro del eje: entre el tramo `a`, que acaba en `V`, y el `c`, que empieza en él. */
export interface JuntaCorrida {
  a: number;
  c: number;
  V: Vec2;
  /** Por lado (izquierda y derecha del eje): dónde acaba el borde de `a` y dónde empieza el de `c`. */
  izq: { finA: Vec2; inicioC: Vec2 };
  der: { finA: Vec2; inicioC: Vec2 };
  /** En un quiebro de más de 120°, la cuña del chaflán de fuera. */
  cuna?: Vec2[];
}

/** Por debajo de este seno, dos tramos seguidos van en línea (un escalón si cambia el ancho). */
const EN_LINEA = 1e-9;

/**
 * Dónde acaba la zapata en un extremo del eje, si no es a escuadra: una recta (por dos de sus puntos) con
 * la que se cortan los bordes de los dos lados. En la junta con otro muro (`juntasMuros.ts`): el inglete
 * de los dos, o el borde de la zapata del muro al que llega.
 */
export type CorteExtremo = readonly [Vec2, Vec2];

export interface CortesCorrida {
  inicio?: CorteExtremo;
  fin?: CorteExtremo;
}

interface TramoEje {
  A: Vec2;
  u: Vec2;
  largo: number;
}

function tramosEje(puntos: readonly Vec2[]): TramoEje[] {
  const r: TramoEje[] = [];
  for (let i = 0; i + 1 < puntos.length; i++) {
    const [A, B] = [puntos[i]!, puntos[i + 1]!];
    const largo = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (largo > 0) r.push({ A, u: [(B[0] - A[0]) / largo, (B[1] - A[1]) / largo], largo });
  }
  return r;
}

/**
 * La planta de una zapata corrida bajo el eje `puntos` de un muro de espesor `espesor`, con los vuelos de
 * cada tramo ([izquierda, derecha], m; uno por tramo de largo no nulo, en su orden). La izquierda, según
 * el sentido de los puntos, como en las comprobaciones.
 */
export function plantaCorrida(puntos: readonly Vec2[], espesor: number, vuelos: readonly (readonly [number, number])[], cortes: CortesCorrida = {}): PlantaCorrida {
  const { anillos, trozos, cunas } = plantaCorridaDetalle(puntos, espesor, vuelos, cortes);
  return { anillos, trozos, cunas };
}

/** `plantaCorrida`, con los quiebros del eje en los que se unen los tramos (`juntas`, en el orden de sus tramos `c`). */
export function plantaCorridaDetalle(puntos: readonly Vec2[], espesor: number, vuelos: readonly (readonly [number, number])[], cortes: CortesCorrida = {}): PlantaCorrida & { juntas: JuntaCorrida[]; cerrado: boolean } {
  const tr = tramosEje(puntos);
  const m = tr.length;
  if (!m) return { anillos: [], trozos: [], cunas: [], juntas: [], cerrado: false };
  const [p0, pz] = [puntos[0]!, puntos[puntos.length - 1]!];
  const cerrado = m > 2 && Math.hypot(pz[0] - p0[0], pz[1] - p0[1]) <= 1e-9;
  // Lado s: −1 la izquierda, +1 la derecha (n = (u_y, −u_x), la derecha del eje)
  const dist = (i: number, s: number) => espesor / 2 + (vuelos[i]?.[s < 0 ? 0 : 1] ?? 0);
  const desplazado = (i: number, s: number, Q: Vec2): Vec2 => {
    const [u, d] = [tr[i]!.u, s * dist(i, s)];
    return [Q[0] + d * u[1], Q[1] - d * u[0]];
  };
  const fin = (i: number): Vec2 => [tr[i]!.A[0] + tr[i]!.u[0] * tr[i]!.largo, tr[i]!.A[1] + tr[i]!.u[1] * tr[i]!.largo];
  // En cada junta (entre el tramo a y el c, en el punto V), por lado: dónde acaba a y dónde empieza c
  type Lado = { finA: Vec2; inicioC: Vec2 };
  const juntas = new Map<number, JuntaCorrida>();
  const junta = (a: number, c: number) => {
    const V = tr[c]!.A;
    const [ua, uc] = [tr[a]!.u, tr[c]!.u];
    const cr = ua[0] * uc[1] - ua[1] * uc[0];
    const pe = ua[0] * uc[0] + ua[1] * uc[1];
    const lado = (s: number): Lado & { bisel?: boolean } => {
      const [pa, pc] = [desplazado(a, s, V), desplazado(c, s, V)];
      if (Math.abs(cr) < EN_LINEA) return { finA: pa, inicioC: pc };
      // Fuera (lado convexo del quiebro) y a más de 120°: a escuadra, con la cuña
      if (s * cr > 0 && pe < -0.5) return { finA: pa, inicioC: pc, bisel: true };
      // El corte de las dos rectas: pa + t·ua = pc + r·uc
      const t = ((pc[0] - pa[0]) * uc[1] - (pc[1] - pa[1]) * uc[0]) / cr;
      const X: Vec2 = [pa[0] + t * ua[0], pa[1] + t * ua[1]];
      return { finA: X, inicioC: X };
    };
    const [izq, der] = [lado(-1), lado(1)];
    const bisel = izq.bisel ? izq : der.bisel ? der : null;
    const dentro = izq.bisel ? der : izq;
    juntas.set(c, { a, c, V, izq: { finA: izq.finA, inicioC: izq.inicioC }, der: { finA: der.finA, inicioC: der.inicioC }, ...(bisel ? { cuna: [bisel.finA, bisel.inicioC, dentro.finA] } : {}) });
  };
  for (let c = 1; c < m; c++) junta(c - 1, c);
  if (cerrado) junta(m - 1, 0);
  const igual = (p: Vec2, q: Vec2) => Math.abs(p[0] - q[0]) < 1e-12 && Math.abs(p[1] - q[1]) < 1e-12;
  const sinRepetidos = (ps: Vec2[]): Vec2[] => ps.filter((p, i) => !igual(p, ps[(i + ps.length - 1) % ps.length]!));
  // En el contorno, sin los puntos en medio de un lado recto (dos tramos en línea con el mismo vuelo)
  const sinAlineados = (ps: Vec2[]): Vec2[] =>
    ps.filter((p, i) => {
      const [a, c] = [ps[(i + ps.length - 1) % ps.length]!, ps[(i + 1) % ps.length]!];
      const cr = (p[0] - a[0]) * (c[1] - p[1]) - (p[1] - a[1]) * (c[0] - p[0]);
      return Math.abs(cr) > 1e-12 * Math.max(1, Math.hypot(c[0] - a[0], c[1] - a[1])) || (p[0] - a[0]) * (c[0] - p[0]) + (p[1] - a[1]) * (c[1] - p[1]) <= 0;
    });
  // En un extremo con su corte: el borde de ese lado, hasta la recta del corte (a escuadra si van paralelos)
  const cortado = (i: number, s: number, Q: Vec2, c: CorteExtremo | undefined): Vec2 => {
    const P = desplazado(i, s, Q);
    if (!c) return P;
    const u = tr[i]!.u;
    const [d0, d1] = [c[1][0] - c[0][0], c[1][1] - c[0][1]];
    const cr = u[0] * d1 - u[1] * d0;
    if (Math.abs(cr) < 1e-9 * Math.max(1e-12, Math.hypot(d0, d1))) return P;
    const t = ((c[0][0] - P[0]) * d1 - (c[0][1] - P[1]) * d0) / cr;
    return [P[0] + t * u[0], P[1] + t * u[1]];
  };
  const inicio = (i: number, s: number): Vec2 => {
    const j = juntas.get(i);
    return j ? (s < 0 ? j.izq : j.der).inicioC : cortado(i, s, tr[i]!.A, i === 0 && !cerrado ? cortes.inicio : undefined);
  };
  const final = (i: number, s: number): Vec2 => {
    const j = juntas.get(cerrado ? (i + 1) % m : i + 1);
    return j ? (s < 0 ? j.izq : j.der).finA : cortado(i, s, fin(i), i === m - 1 && !cerrado ? cortes.fin : undefined);
  };
  const trozos = tr.map((_, i) => sinRepetidos([inicio(i, -1), final(i, -1), final(i, 1), inicio(i, 1)]));
  const lista = [...juntas.values()];
  const cunas = lista.flatMap((j) => (j.cuna ? [j.cuna] : []));
  // Cada lado, de punta a punta (o en anillo): los puntos de cada tramo seguidos
  const cadena = (s: number): Vec2[] => sinRepetidos(tr.flatMap((_, i) => [inicio(i, s), final(i, s)]));
  const [izq, der] = [cadena(-1), cadena(1)];
  if (!cerrado) return { anillos: [sinAlineados([...izq, ...der.reverse()])], trozos, cunas, juntas: lista, cerrado };
  // Cerrado: el de mayor área es el de fuera
  const area = (a: Vec2[]) => Math.abs(a.reduce((x, p, i) => x + p[0] * a[(i + 1) % a.length]![1] - a[(i + 1) % a.length]![0] * p[1], 0));
  return { anillos: (area(izq) >= area(der) ? [izq, der] : [der, izq]).map(sinAlineados), trozos, cunas, juntas: lista, cerrado };
}
