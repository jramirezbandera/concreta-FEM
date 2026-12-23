/**
 * Fase PL, PL4 (`docs/fem3d/planos.md` §13): el despiece de una zapata aislada o combinada. De sus
 * parrillas (el dato del proyecto) salen sus barras, con su forma, su largo y cuántas hay.
 *
 * Puro y sin números de cálculo, con las reglas de las zapatas corridas (MU5-g, `despieceMuros.ts`):
 *
 *  - **Parrilla inferior:** de borde a borde menos el recubrimiento, repartida a su separación. En cada
 *    punta, recta si su anclaje entero cabe en el vuelo del pilar menos el recubrimiento (lo que mide la
 *    comprobación, §9.8.2.1); si no, una patilla hacia arriba de 0,7·lb menos eso, y al menos 10 Ø.
 *  - **Parrilla superior:** igual, con una patilla de 10 Ø hacia abajo en cada punta.
 *  - Con más de 12 m, en piezas iguales con su solape.
 */
import type { BarrasZapata } from "./armado.ts";
import { ALFA_SOLAPE } from "./solapes.ts";
import { alModulo, conPatillas, patillaMinima, piezas, Posiciones, repartir, type Despiece, type FormaBarra } from "./despieceMuros.ts";
import { ANCLAJE_CON_PATILLA } from "./despieceVigas.ts";

export interface GeometriaDespieceZapata {
  /** Lo que mide según x (B en una aislada; a lo largo en una combinada) y según y, y su canto, m. */
  x: number;
  y: number;
  h: number;
  /** Los vuelos desde la cara del pilar de cada punta: [en el inicio, en el fin], m. */
  vuelosX: readonly [number, number];
  vuelosY: readonly [number, number];
}

export interface ArmadoDespieceZapata {
  inferior?: { x?: BarrasZapata; y?: BarrasZapata };
  superior?: { x?: BarrasZapata; y?: BarrasZapata };
}

/** `anclajes`: el básico de cada diámetro en la parrilla inferior, m; `recubrimiento`, mm. */
export function despieceZapata(g: GeometriaDespieceZapata, a: ArmadoDespieceZapata, datos: { recubrimiento: number; anclajes: Readonly<Record<number, number>> }): Despiece {
  const P = new Posiciones();
  const avisos: string[] = [];
  const rec = datos.recubrimiento / 1000;
  if (!(g.x > 2 * rec && g.y > 2 * rec && g.h > 2 * rec)) return P.fin(avisos);
  const lb = (o: number) => datos.anclajes[o] ?? (40 * o) / 1000;
  for (const cara of ["inferior", "superior"] as const)
    for (const d of ["x", "y"] as const) {
      const b = a[cara]?.[d];
      if (!b || !(b.diametro > 0 && b.separacion > 0)) continue;
      const o = b.diametro;
      const [largo, ancho, vuelos] = d === "x" ? [g.x, g.y, g.vuelosX] : [g.y, g.x, g.vuelosY];
      const patilla = (vuelo: number) => {
        if (cara === "superior") return patillaMinima(o);
        const cabe = Math.max(vuelo - rec, 0);
        return lb(o) <= cabe ? 0 : Math.max(alModulo(ANCLAJE_CON_PATILLA * lb(o) - cabe), patillaMinima(o));
      };
      const [p0, p1] = [patilla(vuelos[0]), patilla(vuelos[1])];
      const cabe = g.h - 2 * rec;
      if (Math.max(p0, p1) > cabe + 1e-9) avisos.push(`La patilla de las barras Ø${o} ${cara === "inferior" ? "inferiores" : "superiores"} (${Math.round(100 * Math.max(p0, p1))} cm) no cabe en el canto.`);
      const n = repartir(rec, ancho - rec, b.separacion / 1000).length;
      // La superior, en mala adherencia (CE A19 §8.4.2: η₁ = 0,7)
      const solape = alModulo((ALFA_SOLAPE * lb(o)) / (cara === "superior" ? 0.7 : 1));
      for (const q of piezas(rec, largo - rec, p0, p1, solape, (u, v) => v - u)) {
        const forma: FormaBarra = conPatillas(q.b - q.a, q.p0, q.p1);
        P.poner({ papel: cara === "superior" ? "superior" : d === "x" ? "longitudinal" : "transversal", que: `${cara} ${d.toUpperCase()}`, n, diametro: o, forma, origen: `${cara}.${d}` });
      }
    }
  return P.fin(avisos);
}
