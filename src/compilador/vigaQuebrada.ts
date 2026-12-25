/**
 * Fase ES (`docs/fem3d/escaleras.md` §5.2): una franja de escalera de 1 m como una viga quebrada que
 * desliza. Con cargas verticales y sin empuje, sus momentos y sus reacciones son los de la viga horizontal
 * de la misma planta; lo que cambia es lo que mide de verdad cada trozo (ds = dx·k, con k = 1/cos θ), que sólo
 * cuenta si es hiperestática.
 *
 * Dos o tres apoyos simples, con vuelos si caben. Las cargas, uniformes por trozos. Exacta: los momentos son
 * parábolas y los productos se integran por Simpson, que lo es hasta el tercer grado.
 *
 * Puro: sin IO.
 */

/** Un trozo de la viga: de x0 a x1 (m, en planta), con su k = 1/cos θ y su carga por caso, kN/m (hacia abajo, positiva). */
export interface TrozoViga {
  x0: number;
  x1: number;
  k: number;
  q: readonly number[];
}

export interface VigaQuebrada {
  /** Largo en planta, m. */
  largo: number;
  /** Dónde están sus apoyos, m, de menor a mayor. */
  apoyos: number[];
  trozos: TrozoViga[];
  /** Las reacciones hacia arriba, kN: [caso][apoyo]. */
  reacciones: number[][];
}

const EPS = 1e-9;

/** El momento (tracción abajo, positivo) que dan unas reacciones y las cargas de un caso en x, kN·m. */
function momentoCon(apoyos: readonly number[], R: readonly number[], trozos: readonly TrozoViga[], caso: number, x: number): number {
  let M = 0;
  apoyos.forEach((a, i) => (M += R[i]! * Math.max(0, x - a)));
  for (const t of trozos) {
    if (t.x0 >= x) continue;
    const b = Math.min(t.x1, x);
    M -= t.q[caso]! * (b - t.x0) * (x - (t.x0 + b) / 2);
  }
  return M;
}

export function vigaQuebrada(largo: number, apoyos: readonly number[], trozos: readonly TrozoViga[]): VigaQuebrada {
  const casos = trozos[0]?.q.length ?? 0;
  const [a, c] = [apoyos[0]!, apoyos[apoyos.length - 1]!];
  const reacciones: number[][] = [];
  // Los puntos en que cambia algo: entre dos seguidos, todo son polinomios
  const xs = [...new Set([a, c, ...apoyos, ...trozos.flatMap((t) => [t.x0, t.x1])])].filter((x) => x >= a - EPS && x <= c + EPS).sort((p, q) => p - q);
  for (let k = 0; k < casos; k++) {
    let P = 0;
    let S = 0;
    for (const t of trozos) {
      const W = t.q[k]! * (t.x1 - t.x0);
      P += W;
      S += W * ((t.x0 + t.x1) / 2 - a);
    }
    const Rc = S / (c - a);
    const R0 = [P - Rc, Rc];
    if (apoyos.length === 2) {
      reacciones.push(R0);
      continue;
    }
    // El apoyo de en medio, como incógnita: la flecha en él es nula
    const b = apoyos[1]!;
    const unidad = (x: number) => (x <= b ? ((c - b) * (x - a)) / (c - a) : ((b - a) * (c - x)) / (c - a));
    let [num, den] = [0, 0];
    for (let i = 1; i < xs.length; i++) {
      const [x0, x1] = [xs[i - 1]!, xs[i]!];
      if (x1 - x0 < EPS) continue;
      const m = (x0 + x1) / 2;
      const s = (trozos.find((t) => m > t.x0 && m < t.x1)?.k ?? 1) * ((x1 - x0) / 6);
      const f = (x: number, w: number) => {
        const u = unidad(x);
        num += s * w * u * momentoCon([a, c], R0, trozos, k, x);
        den += s * w * u * u;
      };
      f(x0, 1);
      f(m, 4);
      f(x1, 1);
    }
    const Rb = num / den;
    reacciones.push([R0[0]! - (Rb * (c - b)) / (c - a), Rb, R0[1]! - (Rb * (b - a)) / (c - a)]);
  }
  return { largo, apoyos: [...apoyos], trozos: [...trozos], reacciones };
}

/** El momento de un caso en x, kN·m (por metro de ancho). Positivo, tracción abajo. */
export const momento = (v: VigaQuebrada, caso: number, x: number): number => momentoCon(v.apoyos, v.reacciones[caso]!, v.trozos, caso, x);

/** El cortante vertical de un caso a la izquierda o a la derecha de x, kN (lo que empuja hacia arriba la parte de la izquierda). */
export function cortante(v: VigaQuebrada, caso: number, x: number, lado: "izquierda" | "derecha"): number {
  let V = 0;
  v.apoyos.forEach((a, i) => {
    if (a < x - EPS || (lado === "derecha" && a <= x + EPS)) V += v.reacciones[caso]![i]!;
  });
  for (const t of v.trozos) if (t.x0 < x) V -= t.q[caso]! * (Math.min(t.x1, x) - t.x0);
  return V;
}

/**
 * La flecha elástica de un caso en cada x (m, hacia abajo, positiva), con una rigidez E·I de 1 kN·m² por metro: con
 * dos apoyos, respecto a su cuerda. Doble integración del momento por ds = dx·k en `n` pasos.
 */
export function flechasUnidad(v: VigaQuebrada, caso: number, xs: readonly number[], n = 800): number[] {
  const h = v.largo / n;
  const [giro, y] = [new Float64Array(n + 1), new Float64Array(n + 1)];
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * h;
    const c = momento(v, caso, x) * (v.trozos.find((t) => x > t.x0 && x < t.x1)?.k ?? 1) * h;
    giro[i + 1] = giro[i]! + c;
    y[i + 1] = y[i]! + giro[i]! * h + (c * h) / 2;
  }
  const en = (x: number) => {
    const i = Math.min(n - 1, Math.max(0, Math.floor(x / h)));
    return y[i]! + ((x - i * h) / h) * (y[i + 1]! - y[i]!);
  };
  const [a, b] = [v.apoyos[0]!, v.apoyos[v.apoyos.length - 1]!];
  const [ya, yb] = [en(a), en(b)];
  // `y` crece hacia arriba con momentos positivos (tracción abajo)
  return xs.map((x) => ya + ((yb - ya) * (x - a)) / (b - a) - en(x));
}

/** Las secciones en que se miran los esfuerzos: los extremos, los apoyos, los cambios de carga y cada `paso` m. */
export function estacionesViga(v: VigaQuebrada, paso = 0.1): number[] {
  const n = Math.max(1, Math.ceil(v.largo / paso));
  const xs = [...v.apoyos, ...v.trozos.flatMap((t) => [t.x0, t.x1]), ...Array.from({ length: n + 1 }, (_, i) => (v.largo * i) / n)].sort((a, b) => a - b);
  return xs.filter((x, i) => i === 0 || x - xs[i - 1]! > 1e-6);
}
