/**
 * Fases ZT y ZT2 (`docs/fem3d/comprobaciones.md` §8.43 y §8.49): lo que las comprobaciones leen de la
 * cimentación que va en el cálculo: la presión de los muelles de una zapata, como información, y los
 * esfuerzos de una viga de cimentación o de una centradora.
 */
import type { Consultas } from "../compilador/consultas.ts";
import type { EsfuerzoCentradora } from "./comprobar/zapatas.ts";
import { demandasTramoViga } from "./demandas/vigas.ts";
import type { DemandasVigaCimentacion } from "./vigasAtado.ts";

/** El peso del hormigón de la zapata, kN/m³ (el del módulo de zapatas). */
const PESO_HORMIGON_ZAPATA = 25;
const SITUACIONES_GEO_ZT = ["GEO", "GEO-SIS"] as const;

/** La presión de los muelles de una zapata, kPa: la mayor de un punto, la media de su combinación y la menor (negativa, tira). */
export interface PresionTerreno {
  balasto: number;
  maxima: number;
  media: number;
  minima: number;
  comb: string;
}

/**
 * La presión de los muelles en las combinaciones de GEO (acciones características), con el peso de la
 * zapata y de sus tierras repartido (`propio`, por punto, kPa). `uz`: el asiento de cada punto por caso
 * base; `N`: la carga entera sobre el terreno por caso base, kN; `area`, m². Con el sismo del programa,
 * cada punto con su amplitud por los dos lados.
 */
function presiones(q: Consultas, t: { balasto: number; uz: Float64Array; n: number; N: Float64Array; area: number; propio(i: number): number }): PresionTerreno | undefined {
  const combs = q.combinaciones({ situaciones: SITUACIONES_GEO_ZT });
  if (!combs.valido || !combs.valor.length || !(t.area > 0) || !t.n) return undefined;
  const r = { balasto: t.balasto, maxima: -Infinity, media: 0, minima: Infinity, comb: "" };
  let g = 0;
  for (let i = 0; i < t.n; i++) g += t.propio(i) / t.n;
  for (const cb of combs.valor) {
    const [S, A] = q.sup.esLineal(cb.factores) ? [q.combinar(t.uz, t.n, cb.factores), new Float64Array(t.n)] : ((x) => [x.estatica, x.sismo])(q.sup.partir(t.uz, t.n, cb.factores));
    let [mx, mn] = [-Infinity, Infinity];
    for (let i = 0; i < t.n; i++) {
      const s = t.balasto * -S[i]! + t.propio(i);
      const a = t.balasto * Math.abs(A[i]!);
      mx = Math.max(mx, s + a);
      mn = Math.min(mn, s - a);
    }
    if (mx > r.maxima) Object.assign(r, { maxima: mx, media: (q.sup.esLineal(cb.factores) ? q.combinar(t.N, 1, cb.factores)[0]! : q.sup.partir(t.N, 1, cb.factores).estatica[0]!) / t.area + g, comb: cb.id });
    r.minima = Math.min(r.minima, mn);
  }
  return r;
}

/** La de una zapata que es una losa de cimentación del modelo (la aislada de un pilar o una combinada). */
export function presionLosa(q: Consultas, losa: string, h: number, d: { pesoEspecifico: number; tierras: number }): (PresionTerreno & { losa: string }) | undefined {
  const t = q.terreno(losa);
  if (!t.valido) return undefined;
  const T = t.valor;
  const n = T.nudos.length;
  const N = new Float64Array(q.nb);
  for (let k = 0; k < q.nb; k++) for (let i = 0; i < n; i++) N[k]! += T.balasto * -T.uz[k * n + i]! * T.areas[i]!;
  const g = PESO_HORMIGON_ZAPATA * h + d.pesoEspecifico * d.tierras;
  const r = presiones(q, { balasto: T.balasto, uz: T.uz, n, N, area: T.areas.reduce((a, b) => a + b, 0), propio: () => g });
  return r && { losa, ...r };
}

/** La de la zapata corrida de un muro; `propio`, el peso de la zapata y de sus tierras en cada tramo (desde 0), kPa. */
export function presionCorridaModelo(q: Consultas, muro: string, propio: (tramo: number) => number): PresionTerreno | undefined {
  const t = q.terrenoMuro(muro);
  if (!t.valido) return undefined;
  const T = t.valor;
  return presiones(q, { balasto: T.balasto, uz: T.uz, n: T.puntos.length, N: T.N, area: T.area, propio: (i) => propio(T.puntos[i]!.tramo) });
}

/**
 * Fase ZT: las demandas de una viga de cimentación que va en el cálculo (la viga `vm` del modelo, que
 * va del pilar `de` de su entrada del armado al `a`; `invertida`, si la comprobación la recorre al
 * revés): su vano entre las caras de las zapatas y, con sismo, la mayor flexión sísmica de cada cara.
 */
export function vigaDelModelo(q: Consultas, vm: string, invertida: boolean, luz: number, caraDe: number, caraA: number): Pick<DemandasVigaCimentacion, "modelo" | "flexionSismo"> | { motivo: string } {
  const [a, b] = invertida ? [caraA, luz - caraDe] : [caraDe, luz - caraA];
  if (!(b - a > 0.05)) return { motivo: "entre las dos zapatas no queda viga (se tocan o se pisan)" };
  const r = demandasTramoViga(q, vm, a, b);
  if (!r.valido) return { motivo: `no se leen sus esfuerzos del modelo (${r.diagnosticos.map((x) => x.mensaje).join("; ")})` };
  const modelo = r.valor.vanos[0];
  if (!modelo) return { motivo: "no se leen sus esfuerzos del modelo: entre las caras de las zapatas no tiene tramo flexible" };
  // Con sismo, sus momentos sísmicos (van con el axil de atado)
  const rs = demandasTramoViga(q, vm, a, b, ["ELU-SIS"]);
  const zs = rs.valido ? (rs.valor.vanos[0]?.zonas ?? []) : [];
  let [superior, inferior]: (EsfuerzoCentradora | undefined)[] = [undefined, undefined];
  for (const z of zs) {
    if (z.negativo.valor < 0 && -z.negativo.valor > (superior?.Md ?? 0)) superior = { Md: -z.negativo.valor, Vd: Math.abs(z.negativo.esfuerzos[2] ?? 0), comb: z.negativo.comb };
    if (z.positivo.valor > 0 && z.positivo.valor > (inferior?.Md ?? 0)) inferior = { Md: z.positivo.valor, Vd: Math.abs(z.positivo.esfuerzos[2] ?? 0), comb: z.positivo.comb };
  }
  return { modelo, ...(superior || inferior ? { flexionSismo: { ...(superior ? { superior } : {}), ...(inferior ? { inferior } : {}) } } : {}) };
}
