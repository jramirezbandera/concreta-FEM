/**
 * A4-5 (`docs/fem3d/auditoria-4.md` §9 y §14): a qué forjados inclinados les llega el sismo del programa.
 *
 * Los nudos de una losa inclinada van fuera del diafragma de su planta (LI-a), y el análisis modal pasa
 * su masa a los diafragmas entre los que quedan, según su cota. Hay dos casos muy distintos:
 * - **suelta** (una cubierta a dos aguas sobre sus pilares): las fuerzas del sismo van al forjado de
 *   debajo y los pilares que la sujetan se quedan sin acción sísmica (−97 %). No están comprobados;
 * - **unida** (el graderío que baja desde el forjado de su planta): tiene un lado entero cosido a un
 *   diafragma y queda por debajo de él. En su plano es rígida y se mueve con él, así que sus pilares
 *   reciben su parte del sismo. Lo único aproximado es por dónde entra la inercia (por los diafragmas,
 *   no repartida por la losa).
 *
 * Es «unida» si, con el diafragma al que se cose: el lado cosido mide al menos 1/`ALEJAMIENTO` de lo que
 * la losa se aleja de él (no vale un contacto en un punto ni un cuello) y lo que se mira no queda por
 * encima de él. Los paños de viguetas inclinados no tienen rigidez en su plano: siempre, sueltos.
 */
import type { ModeloAnalitico } from "../motor/modelo.ts";
import type { Mapeo } from "./mapeo.ts";
import type { Contexto } from "./validar.ts";

/** Lo más que se aleja una losa inclinada del lado por el que se une a un diafragma, en largos de ese lado. */
const ALEJAMIENTO = 2;
/** Lo que una cota puede pasar de la del diafragma sin contar como por encima, m. */
const TOL_COTA = 0.01;

class Grupos {
  private readonly padre: Int32Array;
  constructor(n: number) {
    this.padre = Int32Array.from({ length: n }, (_, i) => i);
  }
  de(i: number): number {
    while (this.padre[i] !== i) i = this.padre[i] = this.padre[this.padre[i]!]!;
    return i;
  }
  unir(a: number, b: number): void {
    const [x, y] = [this.de(a), this.de(b)];
    if (x !== y) this.padre[Math.max(x, y)] = Math.min(x, y);
  }
}

export interface SismoInclinadas {
  /**
   * Lo que sujeta un pilar cuya cabeza es este nudo: un forjado inclinado suelto (le falta la acción
   * sísmica), uno unido (le llega, aproximada) o ninguno (null).
   */
  cabeza(nudo: number): "suelta" | "unida" | null;
  /** ¿Queda suelta (entera o en parte) esta losa inclinada? */
  losaSuelta(id: string): boolean;
}

/** Los ids de las losas y los paños inclinados que no son rampas (los argumentos de `sismoInclinadas`). */
export function inclinadosDe(ctx: Contexto): [losas: Set<string>, panos: Set<string>] {
  return [new Set(ctx.losas.filter((l) => l.plano && !l.rampa).map((l) => l.losa.id)), new Set(ctx.panos.filter((p) => p.plano).map((p) => p.pano.id))];
}

/** `losas` y `panos`: los ids de los inclinados que no son rampas. */
export function sismoInclinadas(modelo: ModeloAnalitico, mapeo: Mapeo, losas: ReadonlySet<string>, panos: ReadonlySet<string>): SismoInclinadas {
  const nudos = modelo.nudos;
  const nn = nudos.length;
  const restricciones = modelo.restricciones ?? [];

  // Los nudos que se mueven como uno: los de cada enlace rígido (huellas de pilar, caras de viga)
  const rigido = new Grupos(nn);
  for (const r of restricciones) if (r.tipo === "enlace-rigido") for (const n of r.esclavos) rigido.unir(r.maestro, n);
  // El diafragma de cada grupo rígido (−1, ninguno)
  const diafragma = new Int32Array(nn).fill(-1);
  restricciones.forEach((r, i) => {
    if (r.tipo === "diafragma") for (const n of [r.maestro, ...r.esclavos]) diafragma[rigido.de(n)] = i;
  });

  // Las piezas de losa inclinada: láminas unidas por sus nudos o por un enlace rígido
  const pieza = new Grupos(nn);
  const deLosa = new Uint8Array(nn);
  const nudosDeLosa = new Map<string, number[]>();
  (modelo.laminas ?? []).forEach((l, i) => {
    const id = mapeo.laminas?.[i]?.losa;
    if (id === undefined || !losas.has(id)) return;
    const suyos = nudosDeLosa.get(id) ?? [];
    nudosDeLosa.set(id, suyos);
    const a = rigido.de(l.nudos[0]!);
    for (const n of l.nudos) {
      const g = rigido.de(n);
      deLosa[g] = 1;
      pieza.unir(a, g);
      suyos.push(n);
    }
  });

  // La cota hasta la que cada pieza se mueve con un diafragma (−∞, suelta)
  const nudosDePieza = new Map<number, Set<number>>();
  for (const ns of nudosDeLosa.values())
    for (const n of ns) {
      const k = pieza.de(rigido.de(n));
      let s = nudosDePieza.get(k);
      if (!s) nudosDePieza.set(k, (s = new Set()));
      s.add(n);
    }
  const cotaUnida = new Map<number, number>();
  for (const [k, ns] of nudosDePieza) {
    const lados = new Map<number, number[]>();
    for (const n of ns) {
      const d = diafragma[rigido.de(n)]!;
      if (d < 0) continue;
      const lado = lados.get(d);
      if (lado) lado.push(n);
      else lados.set(d, [n]);
    }
    let cota = -Infinity;
    for (const [d, lado] of lados) {
      const z = nudos[restricciones[d]!.maestro]!.z;
      if (z <= cota) continue;
      const [xs, ys] = [lado.map((n) => nudos[n]!.x), lado.map((n) => nudos[n]!.y)];
      const largo = Math.hypot(maximo(xs) + maximo(xs.map((x) => -x)), maximo(ys) + maximo(ys.map((y) => -y)));
      let lejos = 0;
      for (const n of ns) {
        let cerca = Infinity;
        for (let i = 0; i < xs.length; i++) cerca = Math.min(cerca, (nudos[n]!.x - xs[i]!) ** 2 + (nudos[n]!.y - ys[i]!) ** 2);
        lejos = Math.max(lejos, cerca);
      }
      if (Math.sqrt(lejos) <= ALEJAMIENTO * largo) cota = z;
    }
    cotaUnida.set(k, cota);
  }
  const suelto = (n: number): boolean => nudos[n]!.z > cotaUnida.get(pieza.de(rigido.de(n)))! + TOL_COTA;

  // Las vigas y viguetas por las que una cabeza sujeta un forjado inclinado sin tocarlo
  const vecinos = new Map<number, number[]>();
  const enPano = new Uint8Array(nn);
  (modelo.barras ?? []).forEach((b, i) => {
    const m = mapeo.barras[i]!;
    if (m.tipo === "pilar" || m.tipo === "barra") return;
    const [p, q] = [rigido.de(b.nudos[0]), rigido.de(b.nudos[1])];
    vecinos.set(p, [...(vecinos.get(p) ?? []), q]);
    vecinos.set(q, [...(vecinos.get(q) ?? []), p]);
    if (m.pano !== undefined && panos.has(m.pano)) enPano[p] = enPano[q] = 1;
  });

  return {
    cabeza(nudo) {
      const inicio = rigido.de(nudo);
      if (diafragma[inicio]! >= 0) return null;
      if (deLosa[inicio]) return suelto(nudo) ? "suelta" : "unida";
      // Sin losa en la cabeza: por sus vigas, hasta un diafragma o un forjado inclinado
      const vistos = new Set([inicio]);
      const cola = [inicio];
      let unida = false;
      for (let g = cola.pop(); g !== undefined; g = cola.pop()) {
        if (enPano[g]) return "suelta";
        if (deLosa[g]) {
          if (suelto(g)) return "suelta";
          unida = true;
          continue;
        }
        for (const v of vecinos.get(g) ?? [])
          if (!vistos.has(v) && diafragma[v]! < 0) {
            vistos.add(v);
            cola.push(v);
          }
      }
      return unida ? "unida" : null;
    },
    losaSuelta: (id) => (nudosDeLosa.get(id) ?? []).some(suelto),
  };
}

function maximo(v: readonly number[]): number {
  let m = -Infinity;
  for (const x of v) if (x > m) m = x;
  return m;
}
