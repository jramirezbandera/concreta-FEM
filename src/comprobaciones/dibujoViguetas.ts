/**
 * Fase UN2: dónde va cada barra de una vigueta de hormigón en la sección de su nervio, para dibujarla: en
 * una capa o, si no caben, en dos, con lo que pide el Código entre ellas (20 mm o su diámetro). Las de
 * arriba, repartidas en la capa de hormigón si caben en ella (`enLaCapa`, como se comprueban). Puro.
 */
import type { BarrasCara } from "./armado.ts";

export interface BarraNervio {
  /** mm desde el eje del nervio y desde la cara de arriba. */
  x: number;
  y: number;
  diametro: number;
  ruta: string;
}

/** Las de arriba, repartidas en la capa a los dos lados del nervio y simétricas: la suelta, en el eje. mm. */
export function barrasEnCapa(grupos: readonly { b: BarrasCara; ruta: string }[], bw: number, rec: number): BarraNervio[] {
  const todas = [...grupos].sort((p, q) => (q.b.n % 2) - (p.b.n % 2)).flatMap(({ b, ruta }) => Array.from({ length: b.n }, () => ({ diametro: b.diametro, ruta })));
  const D = Math.max(0, ...todas.map((q) => q.diametro));
  const paso = Math.max(bw / 2, D + 20);
  // Del centro hacia fuera: 0, o ±paso/2, ±3·paso/2…
  const xs = todas.map((_, i) => (i - (todas.length - 1) / 2) * paso).sort((a, b) => Math.abs(a) - Math.abs(b) || a - b);
  return todas.map((q, i) => ({ x: xs[i]!, y: rec + D / 2, ...q }));
}

/** `rec`: el recubrimiento hasta la barra (con el cerco, si lo hay), mm. */
export function barrasEnNervio(grupos: readonly { b: BarrasCara; ruta: string }[], s: { bw: number; h: number }, rec: number, cara: "inferior" | "superior"): { barras: BarraNervio[]; caben: boolean } {
  const todas = grupos.flatMap(({ b, ruta }) => Array.from({ length: b.n }, () => ({ diametro: b.diametro, ruta }))).sort((a, b) => b.diametro - a.diametro);
  if (!todas.length) return { barras: [], caben: true };
  const D = todas[0]!.diametro;
  const hueco = Math.max(20, D);
  const libre = s.bw - 2 * rec;
  const porCapa = Math.max(1, Math.floor((libre + hueco) / (D + hueco) + 1e-9));
  const capas = Math.ceil(todas.length / porCapa);
  const barras: BarraNervio[] = [];
  for (let c = 0; c < capas; c++) {
    const fila = todas.slice(c * porCapa, (c + 1) * porCapa);
    // Las gordas, a los lados
    const orden = fila.filter((_, i) => i % 2 === 0).concat(fila.filter((_, i) => i % 2 === 1).reverse());
    const paso = fila.length > 1 ? (libre - D) / (fila.length - 1) : 0;
    const fondo = rec + D / 2 + c * (D + hueco);
    orden.forEach((q, i) => barras.push({ x: fila.length > 1 ? -(libre - D) / 2 + i * paso : 0, y: cara === "inferior" ? s.h - fondo : fondo, diametro: q.diametro, ruta: q.ruta }));
  }
  return { barras, caben: capas <= 2 && libre >= D - 1e-9 };
}
