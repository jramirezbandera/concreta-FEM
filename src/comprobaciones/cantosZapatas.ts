/**
 * Los cantos de las zapatas de una obra (`docs/fem3d/comprobaciones.md` §8.70; `obra.armado.cantosZapatas`).
 *
 * Buscada cada una por su cuenta, las zapatas de un edificio salen con casi un canto por pilar, de 5 en
 * 5 cm, y así no se hacen. Aquí se eligen los pocos cantos con los que se queda la obra: cada zapata toma
 * el primero que le basta, y se vuelve a buscar con él (su lado y sus parrillas).
 *
 * - **Sin escribir nada,** como mucho `CANTOS_OBRA`. Uno más sólo si ahorra hormigón (`AHORRO_CANTO` por
 *   canto) y si se separa de los otros (`SEPARACION_CANTOS`).
 * - **Un número** (1 a 6): como mucho ésos, con las mismas reglas. **0:** cada zapata, el suyo.
 * - **Una lista** (m): ésos y ninguno más. La zapata a la que no le basta el mayor se queda sin propuesta.
 *
 * Los que ya están puestos y no se tocan (los que ha fijado el usuario, las zapatas que no se proponen) son
 * cantos de la obra: se aprovechan antes de añadir otro.
 *
 * Puro: sin IO.
 */
export type CantosZapatas = number | number[];

/** Cuántos cantos distintos como mucho, si no se dice. */
export const CANTOS_OBRA = 3;
export const MAXIMO_CANTOS = 6;
/** Lo que tiene que ahorrar un canto más, sobre todo el hormigón de las zapatas. */
export const AHORRO_CANTO = 0.05;
/** Lo que se separan dos cantos, m: con menos, en obra es el mismo. */
export const SEPARACION_CANTOS = 0.1;
/** A igual hormigón, mejor cantos que se distingan: por debajo de esta separación, un poco peor cuanto más juntos (1 % con 10 cm). */
const SEPARACION_COMODA = 0.2;

export function errorCantosZapatas(c: unknown): string | null {
  const m = (x: unknown) => typeof x === "number" && Number.isFinite(x) && x >= 0.2 && x <= 5;
  if (Array.isArray(c)) return c.length && c.every(m) && new Set(c).size === c.length ? null : "la lista de cantos de las zapatas lleva uno o varios distintos, de 0,20 a 5,00 m";
  return typeof c === "number" && Number.isInteger(c) && c >= 0 && c <= MAXIMO_CANTOS ? null : `el número de cantos distintos de las zapatas va de 1 a ${MAXIMO_CANTOS} (0, cada una el suyo); para decir cuáles, una lista en metros`;
}

const redondo = (x: number) => Math.round(x * 1000) / 1000;
const orden = (xs: Iterable<number>) => [...new Set([...xs].map(redondo))].sort((a, b) => a - b);

/**
 * Los cantos de la obra: los `presentes` y, de los que necesitan las zapatas por su cuenta (`h`, con la
 * superficie `area` de cada una), los que menos hormigón dan. De menor a mayor. `resto`: los m³ de las que no
 * se tocan (el ahorro de un canto más se mide sobre toda la obra).
 */
export function elegirCantos(necesarios: readonly { h: number; area: number }[], presentes: readonly number[], maximo: number, resto = 0): number[] {
  const P = orden(presentes);
  if (!necesarios.length) return P;
  const H = orden(necesarios.map((z) => z.h));
  const mayor = H[H.length - 1]!;
  const llega = P.some((p) => p >= mayor - 1e-9);
  // La que más pide tiene que caber: su canto va siempre, aunque ya se llegue al máximo
  const obligado = llega ? [] : [mayor];
  const libres = H.filter((h) => !P.includes(h) && !obligado.includes(h));
  const cabe = (S: readonly number[]) => S.every((x, i) => i === 0 || x - S[i - 1]! >= SEPARACION_CANTOS - 1e-9 || (P.includes(x) && P.includes(S[i - 1]!)) || (obligado.includes(x) && P.includes(S[i - 1]!)));
  const volumen = (S: readonly number[]) => necesarios.reduce((v, z) => v + z.area * S.find((s) => s >= z.h - 1e-9)!, resto);
  let mejor = { S: orden([...P, ...obligado]), coste: Infinity };
  const mirar = (extra: number[]) => {
    const S = orden([...P, ...obligado, ...extra]);
    if (extra.length && !cabe(S)) return;
    const junta = Math.min(SEPARACION_COMODA, ...S.slice(1).map((x, i) => x - S[i]!));
    const coste = volumen(S) * (1 + AHORRO_CANTO * extra.length + (extra.length ? (SEPARACION_COMODA - junta) / 10 : 0));
    if (coste < mejor.coste * (1 - 1e-12)) mejor = { S, coste };
  };
  const quedan = Math.max(0, maximo - P.length - obligado.length);
  const combinar = (desde: number, extra: number[]) => {
    mirar(extra);
    if (extra.length < quedan) for (let i = desde; i < libres.length; i++) combinar(i + 1, [...extra, libres[i]!]);
  };
  combinar(0, []);
  return mejor.S;
}

/** Los cantos que escribe el usuario, «0,60; 0,90» o «60 y 90» (cm): en metros, de menor a mayor, o lo que no vale. */
export function leerCantos(t: string): number[] | { error: string } {
  const xs = t.trim().split(/\s*;\s*|\s+y\s+|,\s+|\s+/).filter(Boolean);
  if (!xs.length) return { error: "Escriba uno o varios cantos, en metros: «0,90» o «0,60; 0,90»." };
  const v = xs.map((x) => Number(x.replace(",", ".")));
  const mal = xs[v.findIndex((x) => !Number.isFinite(x))];
  if (mal !== undefined) return { error: `«${mal}» no es un canto.` };
  // Nadie hace una zapata de 20 m: lo mayor que 20 son centímetros
  const m = orden(v.map((x) => (x >= 20 ? x / 100 : x)));
  const e = errorCantosZapatas(m);
  return e ? { error: `${e[0]!.toUpperCase()}${e.slice(1)}.` } : m;
}

const metros = (x: number) => x.toFixed(Math.abs(x * 100 - Math.round(x * 100)) < 1e-6 ? 2 : 3).replace(".", ",");
export const textoCantos = (c: readonly number[]): string => c.map(metros).join("; ");

/** Los cantos de las zapatas aisladas y combinadas de un armado, con cuántas tiene cada uno y las que lo llevan fijado. */
export function cantosDe(armado: { zapatas?: Record<string, ConCanto>; zapatasCombinadas?: Record<string, ConCanto> } | undefined, ids?: ReadonlySet<string>): { cantos: { h: number; n: number }[]; fijadas: string[] } {
  const cuenta = new Map<number, number>();
  const fijadas: string[] = [];
  const enCombinada = new Set(Object.values(armado?.zapatasCombinadas ?? {}).flatMap((z) => z?.pilares ?? []));
  for (const [id, z] of [...Object.entries(armado?.zapatas ?? {}).filter(([p]) => !enCombinada.has(p) && (!ids || ids.has(p))), ...Object.entries(armado?.zapatasCombinadas ?? {})]) {
    if (z?.h === undefined) continue;
    cuenta.set(redondo(z.h), (cuenta.get(redondo(z.h)) ?? 0) + 1);
    if (z.fijas?.includes("h")) fijadas.push(id);
  }
  return { cantos: [...cuenta].map(([h, n]) => ({ h, n })).sort((a, b) => a.h - b.h), fijadas };
}
interface ConCanto {
  h?: number;
  fijas?: string[];
  pilares?: string[];
}

/** El armado con el canto de sus zapatas sin fijar: al proponer, lo elige el programa. */
export function sinCantosFijados<A extends { zapatas?: Record<string, ConCanto>; zapatasCombinadas?: Record<string, ConCanto> }>(armado: A): A {
  const suelta = <Z extends ConCanto>(r: Record<string, Z>): Record<string, Z> =>
    Object.fromEntries(
      Object.entries(r).map(([id, z]) => {
        if (!z?.fijas?.includes("h")) return [id, z];
        const { fijas, ...resto } = z;
        const quedan = fijas.filter((k) => k !== "h");
        return [id, (quedan.length ? { ...resto, fijas: quedan } : resto) as Z];
      }),
    );
  return { ...armado, ...(armado.zapatas ? { zapatas: suelta(armado.zapatas) } : {}), ...(armado.zapatasCombinadas ? { zapatasCombinadas: suelta(armado.zapatasCombinadas) } : {}) };
}
