/**
 * SM-1 (`docs/fem3d/comprobaciones.md` §8.53, decisión del usuario del 2026-12-22): la flexión esviada
 * de un pilar rectangular con la sección exacta, en lugar de la fórmula aproximada
 * (MEdy/MRdy)ᵃ + (MEdz/MRdz)ᵃ ≤ 1 del Código Estructural Anejo 19 §5.8.9(4), que el propio artículo deja
 * para cuando no se hace un cálculo preciso de la sección. Con axiles bajos (a = 1) esa fórmula es una
 * recta entre los dos momentos simples y se queda muy por debajo de la sección.
 *
 * Las hipótesis son las del módulo de pilares de Concreta (`calcNM`): parábola-rectángulo, los pivotes B
 * y C, el acero con rama horizontal y el hormigón desplazado por las barras comprimidas descontado. Con
 * el momento en un eje da lo mismo que el módulo (prueba en `flexionEsviada.test.ts`).
 *
 * **La superficie.** Para una serie de direcciones de la fibra neutra (un cuadrante: la sección y su
 * armado son simétricos respecto a los dos ejes) y de profundidades x, los (N, My, Mz) de agotamiento. El
 * hormigón se integra exacto: a trozos entre las esquinas, la fibra neutra y εc2, la tensión es de
 * segundo grado (fck ≤ 50), la cuerda y su centro, lineales, y tres puntos de Gauss bastan.
 *
 * **La resistencia** con un axil N: el corte de esa superficie, interpolado en línea recta entre sus
 * puntos. La superficie es convexa, así que lo interpolado queda por dentro (del lado seguro; menos de
 * un 0,6 %). El aprovechamiento es |MEd|/MRd en la dirección del momento, con N fijo.
 *
 * La superficie depende sólo de la sección, su armado y los γ, y se guarda: con el sismo se consulta
 * miles de veces por tramo.
 *
 * Unidades: mm, MPa; N en kN (compresión positiva) y M en kN·m.
 */
import { Es } from "../concreta/data/materials.ts";

export interface SeccionEsviada {
  /** Ancho (el plano de Mz) y canto (el de My). */
  b: number;
  h: number;
  /** Las barras: v según el canto y w según el ancho, desde el centro. */
  barras: readonly { v: number; w: number; area: number }[];
  fcd: number;
  fyd: number;
  epsC2: number;
  epsCu: number;
  nExp: number;
}

/** Direcciones de la fibra neutra en el cuadrante y profundidades por dirección. */
const DIRECCIONES = 31;
/** x/H: la serie geométrica hasta la sección entera y, con toda ella comprimida, hasta casi el pivote C. */
const PROFUNDIDADES: readonly number[] = [
  1e-6,
  ...Array.from({ length: 70 }, (_, k) => 0.015 * Math.pow(1 / 0.015, k / 69)),
  1.02, 1.04, 1.07, 1.1, 1.14, 1.19, 1.25, 1.32, 1.4, 1.5, 1.65, 1.85, 2.1, 2.5, 3, 4, 6, 10, 25,
];
const GAUSS = [-Math.sqrt(3 / 5), 0, Math.sqrt(3 / 5)] as const;
const PESOS = [5 / 9, 8 / 9, 5 / 9] as const;

export interface SuperficieEsviada {
  /** Por dirección, sus puntos por N creciente: [N, My, Mz] seguidos. */
  curvas: Float64Array[];
  /** Agotamiento a compresión y a tracción centradas, kN (los dos positivos). */
  NRdMax: number;
  NtRd: number;
}

function deformacion(y: number, x: number, H: number, s: SeccionEsviada): number {
  if (x <= H) return (s.epsCu * (x - y)) / x;
  return (s.epsC2 * (x - y)) / (x - H * (1 - s.epsC2 / s.epsCu));
}
function tension(eps: number, s: SeccionEsviada): number {
  if (eps <= 0) return 0;
  if (eps >= s.epsC2) return s.fcd;
  return s.fcd * (1 - Math.pow(1 - eps / s.epsC2, s.nExp));
}

/**
 * La superficie de agotamiento de la sección, en el cuadrante de My ≥ 0 y Mz ≥ 0. Con `libre`, sin recortar
 * al cuadrante: la de una armadura que no es simétrica según el canto, que `superficieDosSignos` junta.
 */
export function superficieEsviada(s: SeccionEsviada, libre = false): SuperficieEsviada {
  const { b, h } = s;
  let As = 0;
  for (const x of s.barras) As += x.area;
  const NRdMax = (s.fcd * (b * h - As) + Math.min(s.fyd, Es * s.epsC2) * As) / 1e3;
  const NtRd = (As * s.fyd) / 1e3;
  const curvas: Float64Array[] = [];
  for (let i = 0; i < DIRECCIONES; i++) {
    // La normal, repartida en la sección normalizada: a 45°, la fibra neutra va según la diagonal
    const f = (Math.PI / 2) * (i / (DIRECCIONES - 1));
    let nv = i === DIRECCIONES - 1 ? 0 : Math.cos(f) / h;
    let nw = Math.sin(f) / b;
    const l = Math.hypot(nv, nw);
    nv /= l;
    nw /= l;
    const H = h * nv + b * nw;
    const puntos: [number, number, number][] = [[-NtRd, 0, 0]];
    for (const r of PROFUNDIDADES) {
      const x = r * H;
      let N = 0;
      let My = 0;
      let Mz = 0;
      // Dónde cambia el trozo: las esquinas, la fibra neutra y εc2
      const fin = Math.min(x, H);
      const y2 = x <= H ? x * (1 - s.epsC2 / s.epsCu) : H * (1 - s.epsC2 / s.epsCu);
      const cortes = [0, b * nw, h * nv, y2, fin].filter((y) => y >= 0 && y <= fin).sort((p, q) => p - q);
      for (let k = 1; k < cortes.length; k++) {
        const [y0, y1] = [cortes[k - 1]!, cortes[k]!];
        const medio = (y1 - y0) / 2;
        if (!(medio > 1e-12 * H)) continue;
        for (let g = 0; g < 3; g++) {
          const y = y0 + medio * (1 + GAUSS[g]!);
          const u = H / 2 - y;
          // La cuerda a esa profundidad y su centro
          let largo: number;
          let v: number;
          let w: number;
          if (nv >= nw) {
            const w0 = nw > 1e-12 ? Math.max(-b / 2, (u - (h / 2) * nv) / nw) : -b / 2;
            const w1 = nw > 1e-12 ? Math.min(b / 2, (u + (h / 2) * nv) / nw) : b / 2;
            largo = (w1 - w0) / nv;
            w = (w0 + w1) / 2;
            v = (u - w * nw) / nv;
          } else {
            const v0 = nv > 1e-12 ? Math.max(-h / 2, (u - (b / 2) * nw) / nv) : -h / 2;
            const v1 = nv > 1e-12 ? Math.min(h / 2, (u + (b / 2) * nw) / nv) : h / 2;
            largo = (v1 - v0) / nw;
            v = (v0 + v1) / 2;
            w = (u - v * nv) / nw;
          }
          if (!(largo > 0)) continue;
          const F = tension(deformacion(y, x, H, s), s) * largo * medio * PESOS[g]!;
          N += F;
          My += F * v;
          Mz += F * w;
        }
      }
      for (const a of s.barras) {
        const eps = deformacion(H / 2 - (a.v * nv + a.w * nw), x, H, s);
        const F = a.area * (Math.max(-s.fyd, Math.min(s.fyd, Es * eps)) - tension(eps, s));
        N += F;
        My += F * a.v;
        Mz += F * a.w;
      }
      // En los dos ejes, el otro momento es cero por simetría (sin el redondeo, que sacaría el rayo del cuadrante)
      puntos.push([N / 1e3, libre ? My / 1e6 : i === DIRECCIONES - 1 ? 0 : Math.max(0, My / 1e6), i === 0 ? 0 : Math.max(0, Mz / 1e6)]);
    }
    puntos.push([NRdMax, 0, 0]);
    puntos.sort((p, q) => p[0] - q[0]);
    curvas.push(Float64Array.from(puntos.flat()));
  }
  return { curvas, NRdMax, NtRd };
}

/**
 * MRd (kN·m) con el axil `N` (kN, compresión positiva) en la dirección de (My, Mz), en valor absoluto;
 * null si la sección no equilibra ese axil. Sin momento, null también: no hay dirección.
 */
export function momentoEsviado(sup: SuperficieEsviada, N: number, My: number, Mz: number): number | null {
  return corteEnDireccion(sup, N, Math.abs(My), Math.abs(Mz));
}

function corteEnDireccion(sup: SuperficieEsviada, N: number, my: number, mz: number): number | null {
  const M = Math.hypot(my, mz);
  if (!(M > 0) || N <= -sup.NtRd || N >= sup.NRdMax) return null;
  let previo: [number, number] | null = null;
  for (const c of sup.curvas) {
    // El tramo de la curva que contiene N
    let lo = 0;
    let hi = c.length / 3 - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (c[3 * m]! <= N) lo = m;
      else hi = m;
    }
    const d = c[3 * hi]! - c[3 * lo]!;
    const t = d > 0 ? (N - c[3 * lo]!) / d : 0;
    const p: [number, number] = [c[3 * lo + 1]! + t * (c[3 * hi + 1]! - c[3 * lo + 1]!), c[3 * lo + 2]! + t * (c[3 * hi + 2]! - c[3 * lo + 2]!)];
    // El rayo del momento cruza el lado del corte que va de una dirección a la siguiente
    const giro = (q: [number, number]) => my * q[1] - mz * q[0];
    if (previo && giro(previo) <= 0 && giro(p) >= 0) {
      const [g0, g1] = [giro(previo), giro(p)];
      const k = g1 - g0 > 0 ? -g0 / (g1 - g0) : 0;
      return ((previo[0] + k * (p[0] - previo[0])) * my + (previo[1] + k * (p[1] - previo[1])) * mz) / M;
    }
    previo = p;
  }
  return null;
}

/**
 * La superficie de una sección con la armadura simétrica sólo según el ancho (una viga), para los dos signos
 * de My y Mz ≥ 0: la mitad que comprime la cara de v > 0 y, detrás, la de la sección volteada.
 */
export function superficieDosSignos(s: SeccionEsviada): SuperficieEsviada {
  const a = superficieEsviada(s, true);
  const b = superficieEsviada({ ...s, barras: s.barras.map((x) => ({ ...x, v: -x.v })) }, true);
  const vuelta = b.curvas.map((c) => c.map((x, i) => (i % 3 === 1 ? -x : x))).reverse();
  return { ...a, curvas: [...a.curvas, ...vuelta] };
}

/** Como `momentoEsviado`, con el signo de My, sobre una superficie de `superficieDosSignos`. */
export function momentoConSigno(sup: SuperficieEsviada, N: number, My: number, Mz: number): number | null {
  return corteEnDireccion(sup, N, My, Math.abs(Mz));
}

const GUARDADAS = new Map<string, SuperficieEsviada>();
const MAXIMO_GUARDADAS = 1024;

/** La superficie de una sección, guardada por sus datos. */
export function superficieGuardada(clave: string, seccion: () => SeccionEsviada): SuperficieEsviada {
  let s = GUARDADAS.get(clave);
  if (!s) {
    if (GUARDADAS.size >= MAXIMO_GUARDADAS) GUARDADAS.clear();
    GUARDADAS.set(clave, (s = superficieEsviada(seccion())));
  }
  return s;
}
