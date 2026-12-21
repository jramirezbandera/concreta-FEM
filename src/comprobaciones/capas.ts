/**
 * R4 (F26, `docs/fem3d/auditoria-5.md`): que las barras de una parrilla de dos caras quepan, una sola
 * regla para las losas (macizas y ábacos) y los muros, en comprobar y en proponer.
 *
 * Una parrilla de dos caras son cuatro capas: en cada cara, la exterior (junto a la cara, con el
 * recubrimiento de la obra) y la interior (por dentro de ella). En una losa, la X por fuera y la Y por
 * dentro; en un muro, la horizontal por fuera y la vertical por dentro (MU3-a). Cada capa es la base
 * de esa dirección y cara más los refuerzos que se le suman, intercalados en la misma capa (como los
 * pone el módulo de forjados en una maciza: el canto útil, con el mayor diámetro).
 *
 * Dos reglas (CE Anejo 19 §8.2(2): la distancia libre entre barras y entre capas paralelas, al menos
 * máx(Ø, 20 mm), la del módulo de forjados de Concreta; sin el tamaño del árido, que no es un dato):
 *  - **El canto:** 2·recubrimiento + el mayor diámetro de cada una de las cuatro capas + la distancia
 *    libre entre las dos capas interiores ≤ el espesor. Con el mayor diámetro de cada capa en todo el
 *    elemento (la base y cualquier refuerzo), aunque los mayores de dos capas no coincidan en el mismo
 *    sitio: del lado seguro, y sin tener que saber dónde se cruzan.
 *  - **La separación libre en cada capa:** con la base y un refuerzo intercalados, n = 1000/sb +
 *    1000/sr barras por metro, la libre es 1000/n − el mayor Ø ≥ máx(Ø, 20 mm). Con el refuerzo que
 *    peor la deja (dos refuerzos de una misma capa no se pisan).
 *
 * Puro: sin IO.
 */

/** Barras de una capa: Ø y separación, mm. */
export interface BarrasCapa {
  diametro: number;
  separacion: number;
}

/** Una capa: su base y los refuerzos que se le suman (cada uno con su índice, para decir cuál manda). */
export interface Capa {
  base: BarrasCapa;
  refuerzos: readonly { indice: number; barras: BarrasCapa }[];
}

/** El estado de una regla de capas: una igualdad cabe (no el «≥ 1 falla» de los módulos de Concreta). */
export function estadoCapas(aprovechamiento: number): "ok" | "fail" {
  return aprovechamiento <= 1 + 1e-9 ? "ok" : "fail";
}

/** Distancia libre mínima entre barras o capas paralelas, mm (CE Anejo 19 §8.2(2), sin el árido). */
export function libreMinima(diametro: number): number {
  return Math.max(20, diametro);
}

/** El mayor diámetro de una capa (base y refuerzos), mm, y de dónde sale (−1: la base). */
export function mayorDiametro(c: Capa): { diametro: number; refuerzo: number } {
  let r = { diametro: c.base.diametro, refuerzo: -1 };
  for (const x of c.refuerzos) if (x.barras.diametro > r.diametro) r = { diametro: x.barras.diametro, refuerzo: x.indice };
  return r;
}

export interface CantoCapas {
  /** Lo que piden las cuatro capas, mm. */
  necesario: number;
  /** El espesor, mm. */
  espesor: number;
  aprovechamiento: number;
  /** La distancia libre entre las dos capas interiores que queda, mm (negativa si ni las barras caben). */
  libre: number;
  libreMinima: number;
  /** Los mayores diámetros, en el orden de las capas dadas. */
  diametros: number[];
}

/**
 * La regla del canto. `caras`: las dos caras, cada una con [exterior, interior]. `recubrimiento`, el
 * de la capa exterior (mm).
 */
export function cantoCapas(espesor: number, recubrimiento: number, caras: readonly [readonly [Capa, Capa], readonly [Capa, Capa]]): CantoCapas {
  const ds = caras.flatMap((c) => c.map((x) => mayorDiametro(x).diametro));
  const minima = libreMinima(Math.max(ds[1]!, ds[3]!));
  const barras = ds.reduce((s, x) => s + x, 0);
  const necesario = 2 * recubrimiento + barras + minima;
  const libre = espesor - 2 * recubrimiento - barras;
  return { necesario, espesor, aprovechamiento: espesor > 0 ? necesario / espesor : Infinity, libre, libreMinima: minima, diametros: ds };
}

export interface SeparacionCapa {
  /** La distancia libre entre barras de la capa, mm (con el refuerzo que peor la deja). */
  libre: number;
  libreMinima: number;
  aprovechamiento: number;
  /** El refuerzo con el que sale (−1: la base sola). */
  refuerzo: number;
}

/** La regla de la separación libre de una capa. */
export function separacionCapa(c: Capa): SeparacionCapa {
  const una = (b: BarrasCapa, r?: BarrasCapa) => {
    const n = 1000 / b.separacion + (r ? 1000 / r.separacion : 0);
    const d = Math.max(b.diametro, r?.diametro ?? 0);
    const libre = 1000 / n - d;
    const minima = libreMinima(d);
    return { libre, libreMinima: minima, aprovechamiento: libre > 0 ? minima / libre : Infinity };
  };
  let peor: SeparacionCapa = { ...una(c.base), refuerzo: -1 };
  for (const x of c.refuerzos) {
    const y = una(c.base, x.barras);
    if (y.aprovechamiento > peor.aprovechamiento) peor = { ...y, refuerzo: x.indice };
  }
  return peor;
}
