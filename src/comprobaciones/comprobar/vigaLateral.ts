/**
 * CO2-o (`docs/fem3d/comprobaciones.md` §8.64): la flexión lateral de una viga de hormigón (Mz y Vy), la que
 * recoge una viga de borde cuando un forjado inclinado empuja de lado y no hay un diafragma que lo lleve.
 * El módulo de vigas de Concreta es de un solo plano: aquí van las dos direcciones a la vez.
 *
 *  - **Flexión esviada,** con la sección exacta de los pilares (SM-1, `flexionEsviada.ts`): MEd ≤ MRd(N) en
 *    la dirección del momento. La armadura de una viga no es simétrica según el canto, así que la
 *    superficie se hace entera para los dos signos de My. La compresión no se cuenta a favor.
 *  - **Cortante en las dos direcciones,** como en los pilares (CO1-c): √((Vy/VRdy)² + (Vz/VRdz)²) ≤ 1. De lado,
 *    la sección girada: el canto es el ancho, la armadura de tracción, la barra de arriba y la de abajo de
 *    esa cara, y los cercos, sus dos ramas horizontales. Con una sola barra por cara (CO2-p), las dos van en el
 *    medio del ancho y los ganchos no tienen ramas horizontales. La tracción baja lo que resiste el hormigón.
 *
 * Las barras: las corridas, de lado a lado del cerco; las de refuerzo, repartidas entre ellas (del lado
 * seguro). Las de piel no cuentan.
 *
 * Unidades: mm, MPa, kN y kN·m; N con tracción positiva y My con el signo de las vigas (positivo, tracciona abajo).
 */
import { getConcrete } from "../concreta/data/materials.ts";
import { getBarArea } from "../concreta/data/rebar.ts";
import { calcRcShear, type RcShearResult } from "../concreta/lib/calculations/rcBeams.ts";
import { gruposDe, ramasDe, type ArmadoViga, type BarrasSeccion, type CercosViga } from "../armado.ts";
import { momentoConSigno, superficieDosSignos, type SeccionEsviada, type SuperficieEsviada } from "./flexionEsviada.ts";
import { resistencias } from "./gammas.ts";

interface Seccion {
  b: number;
  h: number;
  fck: number;
}
interface ArmaduraZona {
  inferior: BarrasSeccion;
  superior: BarrasSeccion;
  cercos: CercosViga;
}

const GUARDADAS = new Map<string, SuperficieEsviada>();
const MAXIMO_GUARDADAS = 1024;

/** La superficie de agotamiento de la sección de una zona, para los dos signos de My. */
export function superficieViga(g: Seccion, a: Pick<ArmadoViga, "recubrimiento" | "fyk">, z: ArmaduraZona): SuperficieEsviada {
  const grupos = (x: BarrasSeccion) => gruposDe(x).map((y) => `${y.n}x${y.diametro}`).join("+");
  const clave = [g.b, g.h, g.fck, a.fyk, a.recubrimiento, z.cercos.diametro, grupos(z.inferior), grupos(z.superior)].join("|");
  let s = GUARDADAS.get(clave);
  if (s) return s;
  s = superficieDosSignos(seccionVigaEsviada(g, a, z));
  if (GUARDADAS.size >= MAXIMO_GUARDADAS) GUARDADAS.clear();
  GUARDADAS.set(clave, s);
  return s;
}

/** La sección de una zona con sus barras una a una: v crece hacia la cara de arriba. */
export function seccionVigaEsviada(g: Seccion, a: Pick<ArmadoViga, "recubrimiento" | "fyk">, z: ArmaduraZona): SeccionEsviada {
  const barras: { v: number; w: number; area: number }[] = [];
  // v crece hacia la cara de arriba: con My > 0 se comprime ella
  for (const [cara, lado] of [[z.inferior, -1], [z.superior, 1]] as const)
    gruposDe(cara).forEach((x, k) => {
      const c = a.recubrimiento + z.cercos.diametro + x.diametro / 2;
      const w = g.b / 2 - c;
      // Las corridas, con una en cada esquina; el refuerzo, entre ellas
      const total = k === 0 ? x.n - 1 : x.n + 1;
      for (let i = 0; i < x.n; i++) barras.push({ v: lado * (g.h / 2 - c), w: total > 0 ? -w + (2 * w * (k === 0 ? i : i + 1)) / total : 0, area: getBarArea(x.diametro) });
    });
  const mat = getConcrete(g.fck);
  const { fcd, fyd } = resistencias(g.fck, a.fyk);
  return { b: g.b, h: g.h, barras, fcd, fyd, epsC2: mat.eps_c2, epsCu: mat.eps_cu, nExp: mat.n };
}

/**
 * |MEd|/MRd en la dirección del momento con la tracción de N (la compresión no cuenta). Es el mayor entre el
 * momento dado y el lateral solo: así vale para todos los puntos con menos flexión vertical que él, que las
 * demandas no guardan (la sección es convexa y lo peor de un segmento está en un extremo).
 */
export function usoLateral(s: SuperficieEsviada, N: number, My: number, Mz: number): { u: number; M: number; MRd: number } {
  let r = { u: 0, M: 0, MRd: 0 };
  for (const my of [My, 0]) {
    const M = Math.hypot(my, Mz);
    if (!(M > 0)) continue;
    const MRd = momentoConSigno(s, -Math.max(0, N), my, Mz);
    const u = MRd !== null && MRd > 1e-9 ? M / MRd : Infinity;
    if (u > r.u) r = { u, M, MRd: MRd ?? 0 };
  }
  return r;
}

/** Lo que baja VRd,c (kN) con la tracción `N` (kN): 0,15·σcp·bw·d (CE A19 §6.2.2(1)). La compresión no cuenta. */
export const bajaTraccion = (g: Seccion, N: number, bw: number, d: number) => (0.15 * ((Math.max(0, N) * 1000) / (g.b * g.h)) * bw * d) / 1000;

/** La resistencia a cortante de lado, con la tracción `N` (kN): la sección girada. */
export function cortanteLateral(g: Seccion, a: Pick<ArmadoViga, "recubrimiento" | "fyk">, z: ArmaduraZona, N = 0): RcShearResult & { resiste: number } {
  const { fcd, fyd } = resistencias(g.fck, a.fyk);
  const [inf, sup] = [gruposDe(z.inferior)[0]!, gruposDe(z.superior)[0]!];
  const gancho = ramasDe(z.cercos) < 2;
  const d = gancho ? g.b / 2 : g.b - a.recubrimiento - z.cercos.diametro - Math.max(inf.diametro, sup.diametro) / 2;
  const Asw = !gancho && z.cercos.separacion > 0 ? (2 * getBarArea(z.cercos.diametro)) / z.cercos.separacion : 0;
  const c = calcRcShear({ b: g.h, d, fck: g.fck, fcd, fyd, As: getBarArea(inf.diametro) + getBarArea(sup.diametro), Asw, hasStirrups: Asw > 0, sigmaCp: (-Math.max(0, N) * 1000) / (g.b * g.h) });
  return { ...c, resiste: Math.max(c.VRdc, Math.min(c.VRds, c.VRdmax)) };
}
