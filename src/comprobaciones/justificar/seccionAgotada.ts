/**
 * JU3 (`docs/fem3d/justificacion.md`): el estado de agotamiento de una sección de pilar, para enseñarlo. La
 * fibra neutra que equilibra el axil con el momento en su dirección, las deformaciones y las fuerzas.
 *
 * La comprobación no lo da: toma el momento resistente de la superficie de la sección (`flexionEsviada.ts`),
 * calculada por puntos. Aquí se busca el plano de verdad, con las mismas hipótesis (parábola-rectángulo, pivotes B
 * y C, acero con rama horizontal y sin el hormigón que ocupan las barras) y otra integración. Es de paso una
 * comprobación aparte: los dos momentos tienen que ser el mismo, salvo lo que se deja la interpolación.
 *
 * Unidades: mm, MPa, kN y kN·m; compresión positiva. v, según el canto h, y w, según el ancho b, desde el centro.
 */
import { Es } from "../concreta/data/materials.ts";
import type { SeccionEsviada } from "../comprobar/flexionEsviada.ts";
import { NoCuadra, type Desarrollo, type DibujoSeccion, type TablaJustificacion } from "./desarrollo.ts";

export interface BarraAgotada {
  v: number;
  w: number;
  area: number;
  /** Compresión positiva. */
  eps: number;
  sigma: number;
  /** Fuerza, kN, sin el hormigón que ocupa. */
  F: number;
}

export interface SeccionAgotada {
  /** La normal a la fibra neutra, hacia lo comprimido. */
  nv: number;
  nw: number;
  /** Profundidad de la fibra neutra desde el punto más comprimido y la de la sección, en esa dirección. */
  x: number;
  H: number;
  /** Deformación en el punto más comprimido y en el más alejado. */
  epsMax: number;
  epsMin: number;
  /** El hormigón: su fuerza, kN, y dónde. */
  Fc: number;
  vc: number;
  wc: number;
  barras: BarraAgotada[];
  N: number;
  My: number;
  Mz: number;
}

type Materiales = Pick<SeccionEsviada, "fcd" | "fyd" | "epsC2" | "epsCu" | "nExp">;

export const deformacion = (y: number, x: number, H: number, m: Pick<Materiales, "epsC2" | "epsCu">): number => (x <= H ? (m.epsCu * (x - y)) / x : (m.epsC2 * (x - y)) / (x - H * (1 - m.epsC2 / m.epsCu)));
export const tensionHormigon = (eps: number, m: Pick<Materiales, "fcd" | "epsC2" | "nExp">): number => (eps <= 0 ? 0 : eps >= m.epsC2 ? m.fcd : m.fcd * (1 - (1 - eps / m.epsC2) ** m.nExp));

/** Lo de unas barras con una fibra neutra. */
export function barrasAgotadas(barras: readonly { v: number; w: number; area: number }[], nv: number, nw: number, x: number, H: number, m: Materiales): BarraAgotada[] {
  return barras.map((b) => {
    const eps = deformacion(H / 2 - (b.v * nv + b.w * nw), x, H, m);
    const sigma = Math.max(-m.fyd, Math.min(m.fyd, Es * eps));
    return { ...b, eps, sigma, F: (b.area * (sigma - tensionHormigon(eps, m))) / 1000 };
  });
}

const TIRAS = 240;

/** Las fuerzas con una fibra neutra dada: el hormigón, por tiras paralelas a ella. */
function estado(s: SeccionEsviada, nv: number, nw: number, x: number): SeccionAgotada {
  const H = s.h * nv + s.b * nw;
  const hasta = Math.min(x, H);
  const dy = hasta / TIRAS;
  let [Fc, Sv, Sw] = [0, 0, 0];
  for (let i = 0; i < TIRAS; i++) {
    const y = (i + 0.5) * dy;
    const u = H / 2 - y;
    // La cuerda: de los dos bordes que corta la tira
    const porAncho = nv >= nw;
    const [n1, n2, m1, m2] = porAncho ? [nv, nw, s.h / 2, s.b / 2] : [nw, nv, s.b / 2, s.h / 2];
    const p0 = n2 > 1e-12 ? Math.max(-m2, (u - m1 * n1) / n2) : -m2;
    const p1 = n2 > 1e-12 ? Math.min(m2, (u + m1 * n1) / n2) : m2;
    if (!(p1 > p0)) continue;
    const f = (tensionHormigon(deformacion(y, x, H, s), s) * ((p1 - p0) / n1) * dy) / 1000;
    const medio = (p0 + p1) / 2;
    const otro = (u - medio * n2) / n1;
    Fc += f;
    Sv += f * (porAncho ? otro : medio);
    Sw += f * (porAncho ? medio : otro);
  }
  const barras = barrasAgotadas(s.barras, nv, nw, x, H, s);
  return {
    nv,
    nw,
    x,
    H,
    epsMax: deformacion(0, x, H, s),
    epsMin: deformacion(H, x, H, s),
    Fc,
    vc: Fc > 0 ? Sv / Fc : 0,
    wc: Fc > 0 ? Sw / Fc : 0,
    barras,
    N: Fc + barras.reduce((t, b) => t + b.F, 0),
    My: (Sv + barras.reduce((t, b) => t + b.F * b.v, 0)) / 1000,
    Mz: (Sw + barras.reduce((t, b) => t + b.F * b.w, 0)) / 1000,
  };
}

/** Busca por mitades el cero de una función creciente. */
function mitades(f: (x: number) => number, a: number, b: number, n: number): number {
  for (let i = 0; i < n; i++) {
    const m = (a + b) / 2;
    if (f(m) < 0) a = m;
    else b = m;
  }
  return (a + b) / 2;
}

/** El agotamiento con el axil N (kN) y el momento en la dirección de (My, Mz), en valor absoluto; null si no lo hay. */
export function agotarSeccion(s: SeccionEsviada, N: number, My: number, Mz: number): SeccionAgotada | null {
  const [my, mz] = [Math.abs(My), Math.abs(Mz)];
  if (!(Math.hypot(my, mz) > 0)) return null;
  const As = s.barras.reduce((t, b) => t + b.area, 0);
  if (N <= (-As * s.fyd) / 1000 || N >= (s.fcd * (s.b * s.h - As) + Math.min(s.fyd, Es * s.epsC2) * As) / 1000) return null;
  /** Con una dirección, la profundidad que da el axil (N crece con ella). Más allá de 90°, la sección del revés. */
  const conAxil = (f: number, sec = s): SeccionAgotada => {
    if (f > Math.PI / 2 + 1e-12) {
      const e = conAxil(Math.PI - f, { ...s, barras: s.barras.map((b) => ({ ...b, v: -b.v })) });
      return { ...e, nv: -e.nv, vc: -e.vc, My: -e.My, barras: e.barras.map((b) => ({ ...b, v: -b.v })) };
    }
    let [nv, nw] = [Math.cos(f) / s.h, Math.sin(f) / s.b];
    const l = Math.hypot(nv, nw);
    [nv, nw] = [nv / l, nw / l];
    const H = s.h * nv + s.b * nw;
    const lx = mitades((t) => estado(sec, nv, nw, Math.exp(t)).N - N, Math.log(1e-7 * H), Math.log(1e4 * H), 60);
    return estado(sec, nv, nw, Math.exp(lx));
  };
  if (mz <= 1e-9 * my) return conAxil(0);
  const falta = (e: SeccionAgotada) => my * e.Mz - mz * e.My;
  const recto = conAxil(Math.PI / 2);
  if (my <= 1e-9 * mz && Math.abs(recto.My) <= 1e-9 * recto.Mz) return recto;
  // Con más acero en una cara, la fibra neutra puede inclinarse más allá de la vertical para que el momento vaya en su dirección
  const [a, b] = falta(recto) >= 0 ? [0, Math.PI / 2] : [Math.PI / 2, Math.PI];
  return conAxil(mitades((f) => falta(conAxil(f)), a, b, 44));
}

/** El dibujo: el contorno cortado por la fibra neutra. x según el ancho e y según el canto. */
export function dibujoSeccion(forma: DibujoSeccion["forma"], nv: number, nw: number, x: number, H: number, barras: readonly { v: number; w: number; diametro: number; eps: number }[]): DibujoSeccion {
  const contorno: [number, number][] =
    "D" in forma
      ? Array.from({ length: 96 }, (_, i) => [(forma.D / 2) * Math.sin((i * Math.PI) / 48), (forma.D / 2) * Math.cos((i * Math.PI) / 48)] as [number, number])
      : [[-forma.b / 2, -forma.h / 2], [forma.b / 2, -forma.h / 2], [forma.b / 2, forma.h / 2], [-forma.b / 2, forma.h / 2]];
  /** Cuánto queda cada punto del lado comprimido de la fibra neutra. */
  const dentro = ([w, v]: [number, number]) => x - (H / 2 - (v * nv + w * nw));
  const comprimido: [number, number][] = [];
  const neutra: [number, number][] = [];
  contorno.forEach((p, i) => {
    const q = contorno[(i + 1) % contorno.length]!;
    const [a, b] = [dentro(p), dentro(q)];
    if (a >= 0) comprimido.push(p);
    if (a >= 0 !== b >= 0) {
      const t = a / (a - b);
      const c: [number, number] = [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])];
      comprimido.push(c);
      neutra.push(c);
    }
  });
  return { tipo: "seccion", forma, comprimido, ...(neutra.length === 2 ? { neutra: [neutra[0]!, neutra[1]!] } : {}), barras: barras.map((b) => ({ x: b.w, y: b.v, diametro: b.diametro, tracciona: b.eps < 0 })) };
}

const cifras = (x: number, k: number) => x.toFixed(k).replace("-", "−").replace(".", ",");
/** Con más barras que éstas, la tabla las da por tramos. */
const BARRAS_UNA_A_UNA = 14;
const TRAMOS_TABLA = 8;

/**
 * El agotamiento de una sección con el axil N (compresión positiva) en la dirección de (My, Mz), como un bloque del
 * desarrollo: la fibra neutra, las barras, el equilibrio y el momento. Devuelve su momento, kN·m. `nombres`, cómo se
 * llama cada barra (si no, por su Ø); `por`, «/m» en una franja.
 */
export function bloqueAgotamiento(d: Desarrollo, s: SeccionEsviada, N: number, My: number, Mz: number, op: { titulo?: string; nota?: string; nombres?: readonly string[]; por?: string; dibujo?: boolean } = {}): number {
  // Con el momento hacia abajo, la sección del revés
  const e = agotarSeccion(My < 0 ? { ...s, barras: s.barras.map((b) => ({ ...b, v: -b.v })) } : s, N, My, Mz);
  if (!e) throw new NoCuadra("la sección no equilibra ese axil");
  const [plano, por] = [Mz === 0, op.por ?? ""];
  const barras = e.barras.map((b, i) => ({ ...b, nombre: op.nombres?.[i] ?? `Ø${Math.round(Math.sqrt((4 * b.area) / Math.PI))}`, v: My < 0 ? -b.v : b.v }));
  const total = cifras(barras.reduce((t, b) => t + b.F, 0), 1);
  let tabla: TablaJustificacion;
  if (plano && barras.length > BARRAS_UNA_A_UNA) {
    const orden = [...barras].sort((p, q) => p.v - q.v);
    const n = Math.ceil(orden.length / TRAMOS_TABLA);
    const filas: string[][] = [];
    for (let i = 0; i < orden.length; i += n) {
      const g = orden.slice(i, i + n);
      const [a, b] = [g[0]!, g.at(-1)!];
      filas.push([String(g.length), `${cifras(a.v, 0)} a ${cifras(b.v, 0)}`, `${cifras(1000 * a.eps, 2)} a ${cifras(1000 * b.eps, 2)}`, `${cifras(a.sigma, 0)} a ${cifras(b.sigma, 0)}`, cifras(g.reduce((t, x) => t + x.F, 0), 1)]);
    }
    tabla = { cabecera: ["Barras", "Desde el centro, mm", "ε, ‰", "σ, N/mm²", `F, kN${por}`], filas, pie: ["Suma", "", "", "", total] };
  } else {
    const orden = [...barras].sort((p, q) => q.eps - p.eps);
    tabla = plano
      ? { cabecera: ["Barras", "Desde el centro, mm", "ε, ‰", "σ, N/mm²", `F, kN${por}`], filas: orden.map((b) => [b.nombre, cifras(b.v, 0), cifras(1000 * b.eps, 2), cifras(b.sigma, 0), cifras(b.F, 1)]), pie: ["Suma", "", "", "", total] }
      : { cabecera: ["Barras", "Según el ancho, mm", "Según el canto, mm", "ε, ‰", "σ, N/mm²", "F, kN"], filas: orden.map((b) => [b.nombre, cifras(b.w, 0), cifras(b.v, 0), cifras(1000 * b.eps, 2), cifras(b.sigma, 0), cifras(b.F, 1)]), pie: ["Suma", "", "", "", "", total] };
  }
  d.bloque(op.titulo ?? "Agotamiento de la sección", {
    nota: op.nota ?? "El mayor momento que la sección equilibra en esa dirección. Las secciones se mantienen planas y el hormigón no tracciona. La fibra neutra se busca por tanteo; aquí se comprueba que las fuerzas se equilibran. La compresión, positiva.",
    tabla,
    ...(op.dibujo === false ? {} : { dibujo: dibujoSeccion({ b: s.b, h: s.h }, My < 0 ? -e.nv : e.nv, e.nw, e.x, e.H, barras.map((q) => ({ ...q, diametro: Math.sqrt((4 * q.area) / Math.PI) }))) }),
  });
  d.dato("x", "x", e.x, "mm", { que: e.x > e.H ? "Fibra neutra: fuera de la sección, que va entera comprimida" : "Fibra neutra, desde el punto más comprimido", articulo: "CE Anejo 19 §6.1" });
  d.dato("ec", "ε_{c}", e.epsMax, "", { que: "Acortamiento en ese punto" });
  const SF = d.dato("SF", "ΣF_{s}", e.barras.reduce((t, q) => t + q.F, 0), `kN${por}`, { que: "Fuerza de las barras, sin el hormigón que ocupan" });
  d.dato("SMy", plano ? "ΣM_{s}" : "ΣM_{s,y}", e.barras.reduce((t, q) => t + q.F * q.v, 0) / 1000, `kN·m${por}`, { que: plano ? "Su momento, desde el centro" : "Su momento según el canto" });
  if (!plano) d.dato("SMz", "ΣM_{s,z}", e.barras.reduce((t, q) => t + q.F * q.w, 0) / 1000, "kN·m", { que: "Su momento según el ancho" });
  d.dato("Fc", "F_{c}", e.Fc, `kN${por}`, { que: "Compresión del hormigón, con el diagrama parábola-rectángulo" });
  d.dato("vc", plano ? "z_{c}" : "z_{c,y}", e.vc, "mm", { que: plano ? "Dónde, desde el centro" : "Dónde, según el canto desde el centro" });
  if (!plano) d.dato("wc", "z_{c,z}", e.wc, "mm", { que: "Dónde, según el ancho desde el centro" });
  const suma = d.paso("NR", "N", "Fc + SF", `kN${por}`, { que: Math.abs(N) < 1e-9 ? "Se equilibran: no hay axil" : N > 0 ? "Equilibra al axil" : "Equilibra a la tracción", ruido: 1e-6 });
  if (Math.abs(suma - N) > 1e-5 * (Math.abs(N) + Math.abs(SF) + e.Fc)) throw new NoCuadra(`las fuerzas de la sección suman ${suma} kN y el axil es ${N}`);
  if (plano) return d.paso("MRe", "M_{R}", "Fc*vc/1000 + SMy", `kN·m${por}`, { articulo: "CE Anejo 19 §6.1" });
  const Ry = d.paso("MRy", "M_{R,y}", "Fc*vc/1000 + SMy", "kN·m");
  const Rz = d.paso("MRz", "M_{R,z}", "Fc*wc/1000 + SMz", "kN·m");
  const R = Math.hypot(Ry, Rz);
  if (Math.abs(Ry * Math.abs(Mz) - Rz * Math.abs(My)) > 1e-3 * R * Math.hypot(My, Mz)) throw new NoCuadra("el momento de la sección no va en la dirección del solicitado");
  return d.paso("MRe", "M_{R}", "sqrt(MRy^2 + MRz^2)", "kN·m", { que: "En la dirección del momento solicitado", articulo: "CE Anejo 19 §6.1" });
}
