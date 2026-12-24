/**
 * Fase PL, PL5: las tablas de una lámina de datos (materiales, cargas, anclajes…), en mm de papel. Todas
 * del mismo ancho, en columnas; la que no cabe sigue en la siguiente con su título y su cabecera. Puro.
 */
import type { Primitiva, Vec2 } from "./dibujo.ts";
import { renglones } from "./formato.ts";

export interface ColumnaTabla {
  titulo: string;
  /** Su parte del ancho de la tabla. */
  ancho: number;
  centro?: true;
}

export interface Tabla {
  titulo: string;
  columnas: ColumnaTabla[];
  /** Sin cabecera: una lista de nombres y valores. */
  sinCabecera?: true;
  filas: string[][];
  notas?: string[];
}

const H = { titulo: 2.8, texto: 2, nota: 1.7 } as const;
const PASO = 3.2;
const PASO_NOTA = 2.7;
const M = 1.4;
/** Entre dos tablas, mm. */
const CALLE = 8;

type Rect = readonly [number, number, number, number];

/** Las tablas en sus columnas (de arriba abajo), hoja tras hoja: cada una, con las mismas columnas. */
export function ponerTablas(tablas: readonly Tabla[], columnas: readonly Rect[]): Primitiva[][] {
  const hojas: Primitiva[][] = [[]];
  let c = 0;
  let y = columnas[0]![1] + columnas[0]![3];
  const P = () => hojas[hojas.length - 1]!;
  const suelo = () => columnas[c]![1];
  const pasar = () => {
    if (++c === columnas.length) {
      c = 0;
      hojas.push([]);
    }
    y = columnas[c]![1] + columnas[c]![3];
  };
  const texto = (x: number, yy: number, t: string, h: number, o: { negrita?: boolean; centro?: boolean } = {}) => P().push({ tipo: "texto", capa: "texto", p: [x, yy], texto: t, h, anclaV: "arriba", ...(o.centro ? { anclaH: "centro" } : {}), ...(o.negrita ? { negrita: true } : {}) });
  const linea = (a: Vec2, b: Vec2, capa: "marco" | "marcoFino" = "marcoFino") => P().push({ tipo: "linea", capa, puntos: [a, b] });

  for (const t of tablas) {
    if (!t.filas.length) continue;
    const W = columnas[0]![2];
    const suma = t.columnas.reduce((s, x) => s + x.ancho, 0);
    const w = t.columnas.map((x) => (x.ancho / suma) * W);
    const celdas = (f: readonly string[], negrita: (i: number) => boolean) => t.columnas.map((_, i) => (f[i] ?? "").split("\n").flatMap((q) => (q ? renglones(q, H.texto, w[i]! - 2 * M, negrita(i)) : [""])));
    const altoDe = (r: readonly string[][]) => Math.max(1, ...r.map((x) => x.length)) * PASO + 1.6;
    const cab = t.sinCabecera ? null : celdas(t.columnas.map((x) => x.titulo), () => true);
    const enNegrita = (i: number) => (t.sinCabecera ? i === 1 : i === 0);
    const cuerpo = t.filas.map((f) => celdas(f, enNegrita));
    const altoCabeza = H.titulo + 2 + (cab ? altoDe(cab) : 0);
    const notas = (t.notas ?? []).flatMap((q) => renglones(q, H.nota, W));
    /** Dónde empieza el trozo que se está dibujando. */
    let arriba = 0;
    const fila = (r: readonly string[][], negrita: (i: number) => boolean) => {
      let x = columnas[c]![0];
      r.forEach((ls, i) => {
        const centro = !!t.columnas[i]!.centro;
        ls.forEach((q, k) => q && texto(centro ? x + w[i]! / 2 : x + M, y - 1.2 - k * PASO, q, H.texto, { negrita: negrita(i), centro }));
        x += w[i]!;
      });
      y -= altoDe(r);
      linea([columnas[c]![0], y], [columnas[c]![0] + W, y]);
    };
    const cabeza = (sigue: boolean) => {
      texto(columnas[c]![0], y, `${t.titulo}${sigue ? " (sigue)" : ""}`, H.titulo, { negrita: true });
      y -= H.titulo + 2;
      arriba = y;
      if (cab) fila(cab, () => true);
    };
    const cerrar = () => {
      const x0 = columnas[c]![0];
      P().push({ tipo: "linea", capa: "marco", puntos: [[x0, arriba], [x0 + W, arriba], [x0 + W, y], [x0, y]], cerrada: true });
      let x = x0;
      for (const q of w.slice(0, -1)) linea([(x += q), arriba], [x, y]);
    };
    // Con su cabecera, al menos una fila
    if (y < columnas[c]![1] + columnas[c]![3] && y - altoCabeza - altoDe(cuerpo[0]!) < suelo()) pasar();
    cabeza(false);
    cuerpo.forEach((r, i) => {
      if (i && y - altoDe(r) < suelo()) {
        cerrar();
        pasar();
        cabeza(true);
      }
      fila(r, enNegrita);
    });
    cerrar();
    y -= 1.6;
    for (const q of notas) {
      if (y - PASO_NOTA < suelo()) {
        // (unas notas sueltas no dirían de qué tabla son)
        pasar();
        texto(columnas[c]![0], y, `${t.titulo} (sigue)`, H.titulo, { negrita: true });
        y -= H.titulo + 2;
      }
      texto(columnas[c]![0], y, q, H.nota);
      y -= PASO_NOTA;
    }
    y -= CALLE;
  }
  return hojas.filter((h) => h.length);
}
