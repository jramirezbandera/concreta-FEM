/**
 * Fase FA (`docs/fem3d/fabrica.md` §5.1): los muros de carga de fábrica en el cálculo.
 *
 * **Un muro de fábrica entra como columnas verticales sueltas** (FA-a): es la malla de cualquier muro, con
 * el alargamiento horizontal y la distorsión en su plano ×1e-4 y la flexión ×1e-3. Baja el peso y las cargas
 * hasta lo que tiene debajo, pero no se lleva el viento ni el sismo, no cuelga unos paños de otros y no
 * empotra los forjados (FA-b). Como un muro continuo, se llevaba hasta el 96 % del viento y dejaba sin él a
 * los pilares, y descargaba la losa en la que apoya: las dos cosas, del lado inseguro para el hormigón (§4).
 *
 * Con la flexión ×0,01, el pilar que más nota el viento perpendicular al muro perdía un 3 % de momento; con
 * ×1e-3, menos del 1 %, y ni γz ni los periodos lo acusan (`validacion/fa/out_flexion.txt`, `out_dinamica.txt`).
 *
 * **Nada puede depender de la fábrica para no moverse de lado.** Con esas rigideces el cálculo sale aunque
 * el edificio sea un mecanismo, con unos desplazamientos enormes; por eso `sinArriostrar` lo busca antes en
 * el modelo: un forjado, una viga o un pilar que apoya en un muro de fábrica tiene que estar unido, sin
 * pasar por ella, a algo sujeto en las dos direcciones horizontales. Un mecanismo que no se ve así (unos
 * pilares articulados en los dos extremos) sale con un desplome enorme, y lo avisa la sensatez.
 *
 * Puro: sin IO.
 */
import type { MultiplicadoresLamina } from "../elementos/lamina.ts";
import type { ModeloAnalitico } from "../motor/modelo.ts";
import { fkFabrica, NOMBRE_PIEZA_FABRICA } from "../normas/cteFabrica.ts";
import type { Material, ModeloFisico } from "./fisico.ts";

/** Los ejes de la lámina de un muro: 1, a lo largo; 2, vertical. */
export const MULTIPLICADORES_FABRICA: MultiplicadoresLamina = { f11: 1e-4, f12: 1e-4, m11: 1e-3, m22: 1e-3, m12: 1e-3 };

export const esFabrica = (m: Material | undefined): m is Extract<Material, { tipo: "fabrica" }> => m?.tipo === "fabrica";

/** Lo que es, en una palabra, para rotular un muro: «ladrillo» o «bloque». */
export const piezaFabrica = (m: Extract<Material, { tipo: "fabrica" }>): "ladrillo" | "bloque" => (m.pieza.startsWith("bloque") ? "bloque" : "ladrillo");

/** «ladrillo perforado, fk 4 N/mm²». */
export const textoFabrica = (m: Extract<Material, { tipo: "fabrica" }>): string => `${NOMBRE_PIEZA_FABRICA[m.pieza]}, fk ${String(fkFabrica(m)).replace(".", ",")} N/mm²`;

/** Los ids de los muros de fábrica. */
export function murosDeFabrica(f: Pick<ModeloFisico, "materiales"> & { readonly muros?: ModeloFisico["muros"] | undefined }): Set<string> {
  const deFabrica = new Set(f.materiales.filter(esFabrica).map((m) => m.id));
  return new Set((f.muros ?? []).filter((w) => deFabrica.has(w.material)).map((w) => w.id));
}

/**
 * Los nudos de los muros de fábrica unidos a algo (un forjado, una viga, un pilar) que sin ella no está
 * sujeto en las dos direcciones horizontales. `lamina(i)`: el muro de fábrica de la lámina i, o null.
 */
export function sinArriostrar(m: ModeloAnalitico, lamina: (i: number) => string | null): { muro: string; nudo: number }[] {
  const n = m.nudos.length;
  const padre = Int32Array.from({ length: n }, (_, i) => i);
  const raiz = (i: number): number => {
    while (padre[i] !== i) i = padre[i] = padre[padre[i]!]!;
    return i;
  };
  const unir = (a: number, b: number) => {
    const [x, y] = [raiz(a), raiz(b)];
    if (x !== y) padre[Math.max(x, y)] = Math.min(x, y);
  };
  /** Nudos con algo que no es fábrica. */
  const conAlgo = new Uint8Array(n);
  const juntar = (ns: readonly number[]) => {
    for (const x of ns) {
      conAlgo[x] = 1;
      unir(ns[0]!, x);
    }
  };
  for (const b of m.barras ?? []) juntar(b.nudos);
  (m.laminas ?? []).forEach((l, i) => lamina(i) === null && juntar(l.nudos));
  for (const r of m.restricciones ?? []) juntar([r.maestro, ...r.esclavos]);
  const sujeto = new Uint8Array(n);
  const sujetar = (nudo: number, x: boolean, y: boolean) => {
    if (conAlgo[nudo]) sujeto[raiz(nudo)]! |= (x ? 1 : 0) | (y ? 2 : 0);
  };
  for (const e of m.muelles ?? []) if (e.nudos.length === 2) juntar(e.nudos);
  for (const a of m.apoyos ?? []) sujetar(a.nudo, a.coartados[0], a.coartados[1]);
  for (const e of m.muelles ?? []) {
    if (e.nudos.length !== 1) continue;
    const k = (i: number) => (e.k.length === 36 ? e.k[7 * i]! : e.k[i]!);
    // Con ejes propios, cualquier rigidez a desplazamiento cuenta para las dos: es sólo un filtro
    const [x, y] = e.ejes ? [k(0) > 0 || k(1) > 0 || k(2) > 0, k(0) > 0 || k(1) > 0 || k(2) > 0] : [k(0) > 0, k(1) > 0];
    sujetar(e.nudos[0], x, y);
  }
  const r: { muro: string; nudo: number }[] = [];
  const vistos = new Set<string>();
  (m.laminas ?? []).forEach((l, i) => {
    const w = lamina(i);
    if (w === null) return;
    for (const x of l.nudos) {
      if (!conAlgo[x] || sujeto[raiz(x)] === 3) continue;
      const clave = `${w}|${x}`;
      if (!vistos.has(clave)) (vistos.add(clave), r.push({ muro: w, nudo: x }));
    }
  });
  return r;
}

export function hipotesisFabrica(ids: readonly string[]): string {
  const uno = ids.length === 1;
  return (
    `${uno ? "El muro de fábrica" : "Los muros de fábrica"} ${ids.join(", ")} ${uno ? "lleva" : "llevan"} su peso y las cargas verticales hasta lo que ${uno ? "tiene" : "tienen"} debajo, como columnas sueltas una al lado de otra ` +
    `(E = 1000·fk; el alargamiento horizontal y la distorsión en su plano ×0,0001 y la flexión ×0,001). No ${uno ? "cuenta" : "cuentan"} para el viento ni para el sismo, que van enteros al resto de la estructura, y no ${uno ? "empotra" : "empotran"} los forjados. ` +
    `Si en la obra ${uno ? "queda unido" : "quedan unidos"} a ella, la rigidez real es mayor: el edificio puede recibir más sismo y girar en planta, y eso no se ve aquí. Un hueco lo salva el forjado o la viga de encima: el dintel no se calcula.`
  );
}
