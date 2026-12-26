/**
 * Lo que lleva una viga centradora **dentro de la zapata excéntrica** (2026-12-26, con el módulo de zapatas
 * de la release 261226.0 de Concreta).
 *
 * La viga cruza la zapata: la carga baja en el eje del pilar (o del muro), el terreno sube repartido en el
 * lado B de la zapata y fuera sólo queda la descarga ΔN. El cortante se anula dentro, y ahí está el flector
 * máximo, no en la cara interior de la zapata, donde se tomaba (del 3 al 7 % menos); y el mayor cortante, en
 * la cara del pilar. Con y la distancia al eje del pilar hacia el interior y `yL` < 0 la del borde del lindero:
 *   M(y) = P·y − R·(y − yL)²/(2·B) − M0,   V(y) = P − R·(y − yL)/B
 * (M > 0, tracciona arriba), entre la cara del pilar y la de la zapata. Es lineal en las cargas con y fija: se
 * combina en `TRAMOS` + 1 secciones, con los signos pésimos del sismo en cada una, y entre ellas el máximo es
 * el de la parábola que pasa por tres (el de verdad, si la combinación es una sola).
 *
 * Puro: sin IO.
 */

/** El cortante (kN) y el momento (kN·m) de una viga centradora en una combinación. */
export interface EsfuerzoCentradora {
  Vd: number;
  Md: number;
  comb: string;
}

/** Los mayores esfuerzos dentro de la zapata: los momentos por la cara que traccionan, los de las combinaciones sísmicas también aparte y los de la ELS cuasipermanente; y el mayor cortante de ELU. */
export interface DentroZapata {
  superior?: EsfuerzoCentradora;
  inferior?: EsfuerzoCentradora;
  superiorSismo?: EsfuerzoCentradora;
  inferiorSismo?: EsfuerzoCentradora;
  cpSuperior?: EsfuerzoCentradora;
  cpInferior?: EsfuerzoCentradora;
  cortante?: EsfuerzoCentradora;
}

/** Por caso base: la carga que baja en el eje (P), la reacción del terreno (R) y el momento del pilar (M0, > 0 hacia el interior). */
export interface CargasCentradora {
  P: Float64Array;
  R: Float64Array;
  M0: Float64Array;
}

/** m, desde el eje del pilar hacia el interior: el borde del lindero (`yL`, negativo), la cara del pilar y la de la zapata. */
export interface GeometriaCentradora {
  yL: number;
  pilar: number;
  cara: number;
}

/** Una magnitud por caso base, en las combinaciones de ELU y de la ELS cuasipermanente (con el sismo, los dos signos de su amplitud). */
export type EscalarCentradora = (porCaso: (c: CargasCentradora) => Float64Array) => Record<"elu" | "cp", readonly { comb: string; situacion: string; valores: readonly number[] }[]> | null;

const TRAMOS = 8;

/** Los mayores esfuerzos de la viga entre la cara del pilar y la de la zapata; null si no hay con qué combinar. */
export function dentroDeZapata(g: GeometriaCentradora, escalar: EscalarCentradora): DentroZapata | null {
  const B = g.cara - g.yL;
  if (!(B > 0) || !(g.cara > g.pilar)) return {};
  const ys = Array.from({ length: TRAMOS + 1 }, (_, j) => g.pilar + ((g.cara - g.pilar) * j) / TRAMOS);
  const flectores = ys.map((y) => escalar((c) => c.P.map((P, k) => P * y - (c.R[k]! * (y - g.yL) ** 2) / (2 * B) - c.M0[k]!)));
  // El cortante es lineal: sus extremos, en las dos caras
  const cortantes = [g.pilar, g.cara].map((y) => escalar((c) => c.P.map((P, k) => P - (c.R[k]! * (y - g.yL)) / B)));
  if (flectores.some((x) => !x) || cortantes.some((x) => !x)) return null;
  const r: DentroZapata = {};
  const mayor = (k: keyof DentroZapata, e: EsfuerzoCentradora, por: "Md" | "Vd") => {
    if (e[por] > (r[k]?.[por] ?? 0)) r[k] = e;
  };
  for (const grupo of ["elu", "cp"] as const)
    flectores[0]![grupo].forEach(({ comb, situacion, valores }, i) => {
      for (let q = 0; q < valores.length; q++) {
        const m = flectores.map((f) => f![grupo][i]!.valores[q]!);
        const [v0, v1] = cortantes.map((f) => f![grupo][i]!.valores[q]!) as [number, number];
        for (const s of [1, -1] as const) {
          const [Md, t] = maximo(m.map((x) => s * x));
          if (!(Md > 0)) continue;
          const e = { Vd: Math.abs(v0 + (v1 - v0) * t), Md, comb };
          const cara = s > 0 ? "superior" : "inferior";
          if (grupo === "cp") mayor(cara === "superior" ? "cpSuperior" : "cpInferior", e, "Md");
          else {
            mayor(cara, e, "Md");
            if (situacion === "ELU-SIS") mayor(`${cara}Sismo`, e, "Md");
          }
        }
        if (grupo === "elu") for (const [v, x] of [[v0, m[0]!], [v1, m[TRAMOS]!]] as const) mayor("cortante", { Vd: Math.abs(v), Md: x, comb }, "Vd");
      }
    });
  return r;
}

/** El máximo de una ley muestreada en secciones iguales, con la parábola de la mayor y sus dos vecinas; y dónde, de 0 a 1. */
function maximo(m: readonly number[]): [number, number] {
  let j = 0;
  for (let i = 1; i < m.length; i++) if (m[i]! > m[j]!) j = i;
  const n = m.length - 1;
  if (j === 0 || j === n) {
    // En un extremo, el máximo puede quedar en el primer tramo
    const [a, b, c] = j === 0 ? [m[0]!, m[1]!, m[2]!] : [m[n]!, m[n - 1]!, m[n - 2]!];
    const [A, C] = [(a - 2 * b + c) / 2, (4 * b - 3 * a - c) / 2];
    const x = A < 0 ? -C / (2 * A) : 0;
    return x > 0 && x < 1 ? [a + C * x + A * x * x, (j === 0 ? x : n - x) / n] : [a, j / n];
  }
  const [a, b, c] = [m[j - 1]!, m[j]!, m[j + 1]!];
  const [A, C] = [(a - 2 * b + c) / 2, (c - a) / 2];
  const x = A < 0 ? -C / (2 * A) : 0;
  return [b + C * x + A * x * x, (j + x) / n];
}
