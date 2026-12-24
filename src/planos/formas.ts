/**
 * Fase PL, PL4: la forma de una barra en el cuadro de despiece de una lámina: doblada como va en obra y sin
 * escala, con lo que mide cada tramo en cm. Es la de `CuadroDespiece` de la app, en mm de papel. Puro.
 */
import type { FormaBarra, PosicionDespiece } from "../comprobaciones/despieceMuros.ts";
import { anchoTexto, type OrigenPlano, type Primitiva, type Vec2 } from "./dibujo.ts";
import { cortaCaja, type Lienzo } from "./lienzo.ts";
import { COLUMNA, renglones, type Cuadro, type FilaCuadro } from "./formato.ts";

const TEXTO = 1.8;
const cent = (x: number) => String(Math.round(x * 100 + 1e-6));

/** La forma, centrada en un recuadro de w × h mm con su origen abajo a la izquierda. */
export function formaBarra(f: FormaBarra, w: number, h: number): Primitiva[] {
  // La dirección de cada tramo, girando a la izquierda con cada giro; el más largo, en horizontal
  const mayor = f.tramos.indexOf(Math.max(...f.tramos));
  let ang = -f.giros.slice(0, mayor).reduce((a, x) => a + x, 0);
  const dirs = f.tramos.map((_, i): Vec2 => {
    const d: Vec2 = [Math.cos(ang), Math.sin(ang)];
    ang += f.giros[i] ?? 0;
    return d;
  });
  const MINIMO = 2.4;
  const puntos = (k: number, minimo: number): Vec2[] => {
    const p: Vec2[] = [[0, 0]];
    f.tramos.forEach((l, i) => {
      const [x, y] = p[p.length - 1]!;
      const d = Math.max(l * k, minimo);
      p.push([x + d * dirs[i]![0], y + d * dirs[i]![1]]);
    });
    return p;
  };
  const mide = (p: readonly Vec2[], i: 0 | 1) => Math.max(...p.map((q) => q[i])) - Math.min(...p.map((q) => q[i]));
  const real = puntos(1, 0);
  const [uw, uh] = [w - 12, h - 5];
  let k = Math.min(uw / Math.max(mide(real, 0), 1e-6), uh / Math.max(mide(real, 1), 1e-6));
  let p = puntos(k, MINIMO);
  for (let i = 0; i < 6; i++) {
    const c = Math.min(uw / Math.max(mide(p, 0), 1e-6), uh / Math.max(mide(p, 1), 1e-6), 1);
    if (c >= 1) break;
    k *= c;
    p = puntos(k, MINIMO);
  }
  const [x0, y0] = [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1]))];
  const [ox, oy] = [(w - mide(p, 0)) / 2 - x0, (h - mide(p, 1)) / 2 - y0 - 0.8];
  const pts = p.map((q): Vec2 => [ox + q[0], oy + q[1]]);
  const r: Primitiva[] = [{ tipo: "linea", capa: "armadura", puntos: pts }];
  // Cada cifra, en el primer sitio donde no pisa la barra ni otra cifra
  const cajas: [number, number, number, number][] = [];
  type Sitio = [number, number, "izquierda" | "centro" | "derecha"];
  const texto = (t: string, ...sitios: Sitio[]) => {
    const w = anchoTexto(t, TEXTO);
    const caja = ([x, y, a]: Sitio): [number, number, number, number] => {
      const u = a === "izquierda" ? x : a === "derecha" ? x - w : x - w / 2;
      return [u - 0.2, u + w + 0.2, y - 1, y + 1];
    };
    const libre = (s: Sitio) => {
      const c = caja(s);
      return cajas.every((k) => c[1] < k[0] || c[0] > k[1] || c[3] < k[2] || c[2] > k[3]) && pts.every((q, i) => i === 0 || !cortaCaja(pts[i - 1]!, q, c));
    };
    const s = sitios.find(libre) ?? sitios[0]!;
    cajas.push(caja(s));
    r.push({ tipo: "texto", capa: "texto", p: [s[0], s[1]], texto: t, h: TEXTO, anclaH: s[2], anclaV: "medio" });
  };
  f.tramos.forEach((l, i) => {
    const [a, b] = [pts[i]!, pts[i + 1]!];
    const largo = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [dx, dy] = [(b[0] - a[0]) / largo, (b[1] - a[1]) / largo];
    const punta = i === 0 || i === f.tramos.length - 1;
    if (largo >= 7 || !punta) {
      // Encima de su línea, o a su izquierda si va de pie
      const [nx, ny] = dx < -1e-9 || (Math.abs(dx) < 1e-9 && dy < 0) ? [dy, -dx] : [-dy, dx];
      const d = Math.abs(nx) > 0.7 ? 1 + anchoTexto(cent(l), TEXTO) / 2 : 1.7;
      const [mx, my] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      texto(cent(l), [mx + d * nx, my + d * ny, "centro"], [mx - d * nx, my - d * ny, "centro"]);
      return;
    }
    // Una patilla tumbada, más allá de su punta; de pie, por fuera de la barra
    const lado = i === 0 ? -1 : 1;
    if (Math.abs(dx) > 0.7) {
      const q = i === 0 ? a : b;
      const s = Math.sign(dx) * lado;
      const m = (a[0] + b[0]) / 2;
      return void texto(cent(l), [q[0] + 0.8 * s, q[1], s > 0 ? "izquierda" : "derecha"], [m, q[1] + 1.7, "centro"], [m, q[1] - 1.7, "centro"]);
    }
    const m: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const c = (Math.max(...pts.map((q) => q[0])) + Math.min(...pts.map((q) => q[0]))) / 2;
    const s = Math.abs(m[0] - c) > 0.5 ? Math.sign(m[0] - c) : lado;
    texto(cent(l), [m[0] + 1.2 * s, m[1], s > 0 ? "izquierda" : "derecha"], [m[0] - 1.2 * s, m[1], s > 0 ? "derecha" : "izquierda"]);
  });
  return r;
}

/** Una posición en el cuadro de despiece: su marca, su forma, cuántas, su Ø, su largo y qué es. */
export function filaDespiece(p: PosicionDespiece): FilaCuadro {
  const W = COLUMNA - 6;
  const X = 45;
  const cerco = p.papel === "cercos";
  const que = renglones(`${p.que[0]!.toUpperCase()}${p.que.slice(1)}`, TEXTO, W - X);
  // Doblada en un quiebro del muro (no una patilla): más alta
  const dobla = [...p.forma.tramos].sort((a, b) => b - a)[1]! > 0.12 * Math.max(...p.forma.tramos) && p.forma.tramos.some((t, i, ts) => t > 0.5 && t < Math.max(...ts) - 1e-9 && i < ts.length) || p.forma.giros.length > 2;
  const alto = Math.max(dobla ? 15 : 9, 2.6 + (que.length + 1) * 2.8);
  const texto = (t: string, x: number, y: number, negrita = false): Primitiva => ({ tipo: "texto", capa: "texto", p: [x, y], texto: t, h: TEXTO, anclaV: "arriba", ...(negrita ? { negrita: true } : {}) });
  const forma = cerco ? [] : formaBarra(p.forma, X - 8, alto - 1).map((q): Primitiva => (q.tipo === "linea" ? { ...q, puntos: q.puntos.map((z) => [z[0] + 5, z[1]] as Vec2) } : q.tipo === "texto" ? { ...q, p: [q.p[0] + 5, q.p[1]] } : q));
  return {
    tipo: "dibujo",
    alto,
    dibujo: [texto(String(p.marca), 0, alto - 1, true), ...forma, ...(cerco ? [texto("cerco (desarrollo)", 8, alto - 1)] : []), texto(`${p.n}Ø${p.diametro} L=${cent(p.largo)}`, X, alto - 1, true), ...que.map((t, i) => texto(t, X, alto - 1 - (i + 1) * 2.8))],
  };
}

/** Las mismas celdas, en columnas bajo un dibujo: desde (u, v) de su lienzo, mm. Da hasta dónde llegan. */
export function celdasDespiece(l: Lienzo, ps: readonly PosicionDespiece[], u: number, v: number, columnas: number, de: (p: PosicionDespiece) => OrigenPlano): number {
  const filas = ps.map(filaDespiece) as Extract<FilaCuadro, { tipo: "dibujo" }>[];
  for (let i = 0; i < filas.length; i += columnas) {
    const alto = Math.max(...filas.slice(i, i + columnas).map((f) => f.alto));
    filas.slice(i, i + columnas).forEach((f, j) =>
      l.marcar(de(ps[i + j]!), () => {
        const en = (q: Vec2): Vec2 => l.en(u + j * COLUMNA + q[0], v + f.alto - q[1]);
        for (const q of f.dibujo) if (q.tipo === "linea") l.P.push({ ...q, puntos: q.puntos.map(en) });
        else if (q.tipo === "texto") l.P.push({ ...q, p: en(q.p) });
      }),
    );
    v += alto + 1.2;
  }
  return v;
}

export const cuadroDespiece = (titulo: string, ps: readonly PosicionDespiece[]): Cuadro => ({ titulo, filas: ps.map(filaDespiece) });
