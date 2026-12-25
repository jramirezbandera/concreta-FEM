/**
 * Por dónde se pasa con las flechas del banco de armado (`docs/fem3d/comprobaciones.md` §8.68): los
 * pórticos de las vigas, en el orden con que se numeran en los planos (`porticosNumerados`), y las
 * demás partes, una a una en el orden de su tabla. Sólo ordena lo que ya está comprobado.
 */

/** Un pórtico de la obra: su nombre («P1 – P2 – P3»), su planta, su número en ella y sus vigas. */
export interface PorticoObra {
  nombre: string;
  planta: string;
  numero: number;
  vigas: string[];
}

export interface Parada {
  /** Las partes que se ven juntas en el banco: los vanos del pórtico, o una sola. */
  claves: string[];
  nombre: string;
  /** Dónde se está: «Pórtico 3 de 8 · N2» o «5 de 24». */
  sitio: string;
}

interface Parte {
  clave: string;
  pieza: string;
  parte: string;
  cumple: boolean;
}

/** Las paradas de una tabla. Con `porticos` (las vigas), primero ellos y después lo que no es de ninguno (barras, viguetas, vigas de acero o de madera). */
export function paradasDe(partes: readonly Parte[], porticos: readonly PorticoObra[] = []): Parada[] {
  const dePieza = new Map<string, string[]>();
  for (const p of partes) dePieza.set(p.pieza, [...(dePieza.get(p.pieza) ?? []), p.clave]);
  const enPortico = new Set(porticos.flatMap((p) => p.vigas));
  const vivos = porticos.map((p) => ({ p, claves: p.vigas.flatMap((v) => dePieza.get(v) ?? []) })).filter((x) => x.claves.length > 0);
  const deLaPlanta = (planta: string) => porticos.filter((p) => p.planta === planta).length;
  const sueltas = partes.filter((p) => !enPortico.has(p.pieza));
  return [
    ...vivos.map(({ p, claves }) => ({ claves, nombre: `${p.nombre} (${p.planta})`, sitio: `Pórtico ${p.numero} de ${deLaPlanta(p.planta)} · ${p.planta}` })),
    ...sueltas.map((p, i) => ({ claves: [p.clave], nombre: `${p.pieza} · ${p.parte}`, sitio: `${i + 1} de ${sueltas.length}` })),
  ];
}

/** La parte que se abre al llegar a una parada: la primera que no cumple o, si todas cumplen, la primera. */
export function parteDeParada(x: Parada, partes: readonly Parte[]): string {
  const suyas = new Set(x.claves);
  return partes.find((p) => suyas.has(p.clave) && !p.cumple)?.clave ?? x.claves[0]!;
}
