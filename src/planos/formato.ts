/**
 * Fase PL (`docs/fem3d/planos.md` §3.5): la hoja. Un formato neutro (de A3 a A0) con su marco, su
 * cajetín y los cuadros de la lámina: a la derecha, en una columna, o abajo, en una franja, según
 * cómo quepa mejor el dibujo.
 *
 * Todo en mm de papel. Puro: sin IO.
 */
import { dibujarCajetin, type CajetinPropio } from "./cajetin.ts";
import type { DatosCajetin } from "./datos.ts";
import { anchoTexto, type Capa, type Primitiva, type Vec2 } from "./dibujo.ts";

export const FORMATOS = { A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] } as const;
export type Formato = keyof typeof FORMATOS;
export const ESCALAS = [50, 100, 200] as const;

/** Márgenes, mm: el izquierdo, para encuadernar. */
const MARGEN = { izquierda: 20, otros: 10 } as const;
/** El ancho de la columna (y de cada columna de la franja) y el alto de la franja y del cajetín, mm. */
export const COLUMNA = 90;
const FRANJA_NEUTRA = 74;
const CAJETIN_NEUTRO = 74;

/** Dónde van los cuadros: en una columna a la derecha, en una franja abajo o, sin dibujo, en toda la hoja. */
export type Disposicion = "columna" | "franja" | "cuadros";

export interface Hoja {
  ancho: number;
  alto: number;
  /** El marco. */
  marco: [number, number, number, number];
  /** Lo que queda para el dibujo: [x, y, ancho, alto]. */
  dibujo: [number, number, number, number];
  /** Las columnas de los cuadros, de arriba abajo y de izquierda a derecha. */
  columnas: [number, number, number, number][];
  cajetin: [number, number, number, number];
}

/** Un formato y, con un cajetín propio, lo que mide, mm. */
export type Papel = Formato | { formato: Formato; cajetin?: Vec2 };

export function hoja(f: Papel, d: Disposicion): Hoja {
  const { formato, cajetin: [CW, CAJETIN] = [COLUMNA, CAJETIN_NEUTRO] } = typeof f === "string" ? { formato: f } : f;
  const [ancho, alto] = FORMATOS[formato];
  // El propio puede ser más ancho que la columna de los cuadros, y más alto que la franja
  const [LADO, FRANJA] = [Math.max(COLUMNA, CW), Math.max(FRANJA_NEUTRA, CAJETIN)];
  const [x, y, w, h] = [MARGEN.izquierda, MARGEN.otros, ancho - MARGEN.izquierda - MARGEN.otros, alto - 2 * MARGEN.otros];
  const base = { ancho, alto, marco: [x, y, w, h] as [number, number, number, number], cajetin: [x + w - CW, y, CW, CAJETIN] as [number, number, number, number] };
  if (d === "columna") return { ...base, dibujo: [x, y, w - LADO, h], columnas: [[x + w - LADO, y + CAJETIN, COLUMNA, h - CAJETIN]] };
  const n = Math.floor((w - (d === "cuadros" ? LADO : CW)) / COLUMNA);
  if (d === "cuadros") return { ...base, dibujo: [x, y, 0, h], columnas: Array.from({ length: n + 1 }, (_, i) => (i < n ? [x + i * COLUMNA, y, COLUMNA, h] : [x + w - LADO, y + CAJETIN, COLUMNA, h - CAJETIN]) as [number, number, number, number]) };
  return { ...base, dibujo: [x, y + FRANJA, w, h - FRANJA], columnas: Array.from({ length: n }, (_, i) => [x + w - CW - COLUMNA * (n - i), y, COLUMNA, FRANJA] as [number, number, number, number]) };
}

export const rectangulo = ([x, y, w, h]: readonly number[]): Vec2[] => [[x!, y!], [x! + w!, y!], [x! + w!, y! + h!], [x!, y! + h!]];

/** Un texto en renglones de `ancho` mm como mucho. */
export function renglones(texto: string, h: number, ancho: number, negrita = false): string[] {
  const r: string[] = [];
  let actual = "";
  for (let p of texto.split(/\s+/).filter(Boolean)) {
    const junto = actual ? `${actual} ${p}` : p;
    if (anchoTexto(junto, h, negrita) <= ancho) {
      actual = junto;
      continue;
    }
    if (actual) r.push(actual);
    // Una palabra más larga que el renglón, partida
    while (anchoTexto(p, h, negrita) > ancho && p.length > 1) {
      let n = p.length - 1;
      while (n > 1 && anchoTexto(p.slice(0, n), h, negrita) > ancho) n--;
      r.push(p.slice(0, n));
      p = p.slice(n);
    }
    actual = p;
  }
  if (actual) r.push(actual);
  return r;
}

// ─── Los cuadros ────────────────────────────────────────────────────────────────────────────

export type FilaCuadro =
  /** Nombre y valor. */
  | { tipo: "dato"; nombre: string; valor: string }
  | { tipo: "nota"; texto: string }
  /** Un símbolo del dibujo (en una caja de 10 × 5 mm) y lo que es. */
  | { tipo: "simbolo"; dibujo: Primitiva[]; texto: string }
  /** Un dibujo de `alto` mm, a todo el ancho; su origen, abajo a la izquierda. */
  | { tipo: "dibujo"; dibujo: Primitiva[]; alto: number }
  | { tipo: "tabla"; celdas: string[]; cabecera?: boolean };

export interface Cuadro {
  titulo: string;
  filas: FilaCuadro[];
}

const H = { titulo: 2.2, texto: 1.8 } as const;
const PASO = 3.2;
const MARGEN_CUADRO = 3;

/** Una primitiva, desplazada. */
export const mover = (p: Primitiva, d: Vec2): Primitiva => {
  const m = (q: Vec2): Vec2 => [q[0] + d[0], q[1] + d[1]];
  if (p.tipo === "linea") return { ...p, puntos: p.puntos.map(m) };
  if (p.tipo === "circulo") return { ...p, c: m(p.c) };
  if (p.tipo === "texto") return { ...p, p: m(p.p) };
  if (p.tipo === "cota") return { ...p, a: m(p.a), b: m(p.b), por: m(p.por), ...(p.cifra ? { cifra: m(p.cifra) } : {}) };
  return { ...p, anillos: p.anillos.map((a) => a.map(m)) };
};

/**
 * Los cuadros, uno tras otro en las columnas; uno que no cabe entero sigue en la columna siguiente
 * con su título. `sobran`: los que no han cabido, desde la fila en que se han quedado.
 */
export function ponerCuadros(cuadros: readonly Cuadro[], columnas: readonly (readonly [number, number, number, number])[]): { primitivas: Primitiva[]; sobran: Cuadro[]; /** De qué cuadro es cada trozo de `primitivas` (uno partido en dos columnas son dos). */ partes: { titulo: string; desde: number; hasta: number }[] } {
  const P: Primitiva[] = [];
  let c = 0;
  let y = columnas[0] ? columnas[0][1] + columnas[0][3] - MARGEN_CUADRO : 0;
  const texto = (x: number, t: string, h: number, o: { negrita?: boolean; capa?: Capa } = {}) => P.push({ tipo: "texto", capa: o.capa ?? "texto", p: [x, y], texto: t, h, anclaV: "arriba", ...(o.negrita ? { negrita: true } : {}) });
  const sobran: Cuadro[] = [];
  const partes: { titulo: string; desde: number; hasta: number }[] = [];
  for (const q of cuadros) {
    if (!q.filas.length) continue;
    let puesto = false;
    for (let i = 0; i < q.filas.length; i++) {
      const f = q.filas[i]!;
      const w = COLUMNA - 2 * MARGEN_CUADRO;
      const NOMBRE = 34;
      const lineas = f.tipo === "dato" ? Math.max(renglones(f.valor, H.texto, w - NOMBRE, true).length, renglones(f.nombre, H.texto, NOMBRE - 2).length) : f.tipo === "nota" ? renglones(f.texto, H.texto, w).length : f.tipo === "simbolo" ? Math.max(1, renglones(f.texto, H.texto, w - 13).length) : 1;
      const alto = f.tipo === "dibujo" ? f.alto + 1 : f.tipo === "simbolo" ? Math.max(6, lineas * PASO + 1) : lineas * PASO + (f.tipo === "tabla" ? 0.4 : 0.6);
      const total = alto + (puesto ? 0 : H.titulo + 2.6);
      while (c < columnas.length && y - total < columnas[c]![1] + 1) {
        c++;
        puesto = false;
        if (columnas[c]) y = columnas[c]![1] + columnas[c]![3] - MARGEN_CUADRO;
      }
      const col = columnas[c];
      if (!col) {
        sobran.push({ titulo: q.titulo, filas: q.filas.slice(i) });
        break;
      }
      const x = col[0] + MARGEN_CUADRO;
      if (!puesto) {
        partes.push({ titulo: q.titulo, desde: P.length, hasta: P.length });
        texto(x, i ? `${q.titulo} (sigue)` : q.titulo, H.titulo, { negrita: true });
        y -= H.titulo + 1;
        P.push({ tipo: "linea", capa: "marcoFino", puntos: [[x, y], [x + w, y]] });
        y -= 1.6;
        puesto = true;
      }
      const y0 = y;
      if (f.tipo === "dato") {
        for (const t of renglones(f.nombre, H.texto, NOMBRE - 2)) (texto(x, t, H.texto), (y -= PASO));
        y = y0;
        for (const t of renglones(f.valor, H.texto, w - NOMBRE, true)) (texto(x + NOMBRE, t, H.texto, { negrita: true }), (y -= PASO));
      } else if (f.tipo === "nota") for (const t of renglones(f.texto, H.texto, w)) (texto(x, t, H.texto), (y -= PASO));
      else if (f.tipo === "simbolo") {
        for (const p of f.dibujo) P.push(mover(p, [x, y0 - 5]));
        y = y0 - (lineas === 1 ? 1.6 : 0);
        for (const t of renglones(f.texto, H.texto, w - 13)) (texto(x + 13, t, H.texto), (y -= PASO));
      } else if (f.tipo === "dibujo") for (const p of f.dibujo) P.push(mover(p, [x, y0 - f.alto]));
      else {
        const paso = w / f.celdas.length;
        f.celdas.forEach((t, j) => texto(x + j * paso, t, H.texto, { negrita: !!f.cabecera || j === 0 }));
      }
      y = y0 - alto;
      partes[partes.length - 1]!.hasta = P.length;
    }
    y -= 3;
  }
  return { primitivas: P, sobran, partes };
}

// ─── El marco y el cajetín ──────────────────────────────────────────────────────────────────

export function marcoYCajetin(h: Hoja, c: DatosCajetin & { obra: string; titulo: string; numero: string; escala: string; formato: string; borrador: boolean; nota?: string }, propio?: CajetinPropio): Primitiva[] {
  const P: Primitiva[] = [{ tipo: "linea", capa: "marco", puntos: rectangulo(h.marco), cerrada: true }];
  const linea = (a: Vec2, b: Vec2, capa: Capa = "marcoFino") => P.push({ tipo: "linea", capa, puntos: [a, b] });
  const [dx, dy, dw, dh] = h.dibujo;
  // La raya que separa el dibujo de los cuadros
  if (!dw) {
    // (una hoja de cuadros no lleva dibujo)
  } else if (dw < h.marco[2]) linea([dx + dw, dy], [dx + dw, dy + dh]);
  else linea([dx, dy], [dx + dw, dy]);
  const [x, y, w, a] = h.cajetin;
  const sello = () => {
    if (!c.borrador) return;
    // En diagonal sobre el dibujo, en gris y debajo de todo
    const ancho = dw || h.marco[2];
    const giro = (Math.atan2(dh, ancho) * 180) / Math.PI;
    P.unshift({ tipo: "texto", capa: "borrador", p: [dx + ancho / 2, dy + dh / 2], texto: "BORRADOR", h: Math.min(dh / 9, ancho / 16), giro, anclaH: "centro", anclaV: "medio", negrita: true });
  };
  if (propio) {
    P.push(...dibujarCajetin(propio, [x, y], c, !c.borrador));
    // La nota, fuera del marco: el cajetín es suyo
    if (c.nota) P.push({ tipo: "texto", capa: "texto", p: [h.marco[0], h.marco[1] - 3.5], texto: c.nota, h: 1.5 });
    sello();
    return P;
  }
  P.push({ tipo: "linea", capa: "marco", puntos: rectangulo(h.cajetin), cerrada: true });
  const m = 2.5;
  let Y = y + a;
  /** Una casilla: su nombre, pequeño, y su valor en los renglones que quepan. */
  const casilla = (x0: number, ancho: number, alto: number, nombre: string, valor: string, o: { h?: number; negrita?: boolean } = {}) => {
    P.push({ tipo: "texto", capa: "texto", p: [x0 + m, Y - 1.6], texto: nombre, h: 1.4, anclaV: "arriba" });
    let letra = o.h ?? 2.2;
    let r = renglones(valor, letra, ancho - 2 * m, o.negrita);
    const caben = (n: number) => 1.6 + 1.4 + 1.4 + n * letra * 1.55 <= alto + 0.6;
    while (!caben(r.length) && letra > 1.6) {
      letra -= 0.2;
      r = renglones(valor, letra, ancho - 2 * m, o.negrita);
    }
    while (!caben(r.length) && r.length > 1) {
      r = r.slice(0, -1);
      r[r.length - 1] = `${r[r.length - 1]!.replace(/.$/, "")}…`;
    }
    r.forEach((t, i) => P.push({ tipo: "texto", capa: "texto", p: [x0 + m, Y - 4.4 - i * letra * 1.55], texto: t, h: letra, anclaV: "arriba", ...(o.negrita ? { negrita: true } : {}) }));
  };
  const fila = (alto: number, casillas: [number, string, string, { h?: number; negrita?: boolean }?][]) => {
    let X = x;
    casillas.forEach(([ancho, nombre, valor, o], i) => {
      if (i) linea([X, Y], [X, Y - alto]);
      casilla(X, ancho, alto, nombre, valor, o);
      X += ancho;
    });
    Y -= alto;
    if (Y > y + 0.1) linea([x, Y], [x + w, Y]);
  };
  fila(14, [[w, "OBRA", c.obra, { h: 2.6, negrita: true }]]);
  fila(9.5, [[w, "SITUACIÓN", c.situacion ?? ""]]);
  fila(9.5, [[w, "PROMOTOR", c.promotor ?? ""]]);
  fila(9.5, [[62, "TÉCNICO", c.tecnico ?? ""], [w - 62, "COLEGIADO", c.colegiado ?? ""]]);
  fila(15, [[62, "PLANO", c.titulo, { h: 2.8, negrita: true }], [w - 62, "LÁMINA", c.numero, { h: 4.5, negrita: true }]]);
  fila(9.5, [[26, "ESCALA", `${c.escala} (${c.formato})`], [32, "EXPEDIENTE", c.expediente ?? ""], [w - 58, "FECHA", c.fecha ?? ""]]);
  if (c.nota) P.push({ tipo: "texto", capa: "texto", p: [x + m, y + 2.6], texto: c.nota, h: 1.5 });
  sello();
  return P;
}
