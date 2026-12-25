/**
 * Fase PL (`docs/fem3d/planos.md` §11): lo que se puede pinchar en una lámina. Cada línea y cada texto
 * de un dibujo puede llevar de qué sale (`de`): un refuerzo o unos cercos de una losa, unas barras o unos
 * cercos de un pórtico, los cercos de punzonamiento de un pilar, o una pieza del modelo. Aquí se juntan
 * por su origen, ya en el papel, y se dice cuál cae bajo un punto. En mm, con la y hacia abajo (la del SVG).
 *
 * Puro: sin IO. No cambia el dibujo ni los ficheros.
 */
import { enPapel, esquinasTexto, mPorMm, type Lamina, type OrigenPlano } from "./dibujo.ts";

export interface ZonaPlano {
  /** `claveOrigen(de)`: el mismo origen en dos ventanas son dos zonas con la misma clave. */
  clave: string;
  de: OrigenPlano;
  /** Las líneas, cada una [x0, y0, x1, y1…]. */
  lineas: number[][];
  /** Las que sólo lo acompañan (lo que cubre, sus cotas): si hay otra cosa igual de cerca, gana ella. */
  flojas: number[][];
  /** Las cajas de sus textos: cuatro esquinas. */
  cajas: number[][];
  /** Lo que ocupa: [x0, y0, x1, y1]. */
  caja: [number, number, number, number];
  /** La ventana en que se ve, igual: fuera de ella está recortado. */
  ventana: [number, number, number, number];
  /** En un pórtico, cómo se pasa de la x del papel a la suya: x = x[0] + x[1] · mm. */
  x?: [number, number];
}

export const claveOrigen = (o: OrigenPlano): string => JSON.stringify(o);

const FLOJAS: ReadonlySet<string> = new Set(["reparto", "cotas", "simbolos", "viguetas", "puntales"]);
const cent = (x: number) => Math.round(x * 100) / 100;

export function zonasLamina(l: Lamina): ZonaPlano[] {
  const y = (v: number) => l.alto - v;
  return enPapel(l).flatMap((g, i) => {
    const v = l.ventanas[i];
    if (!g.recorte || !v) return [];
    const [x0, y0, w, h] = g.recorte;
    const ventana: ZonaPlano["ventana"] = [x0, y(y0 + h), x0 + w, y(y0)];
    const k = mPorMm(v.dibujo.escala);
    const x: Pick<ZonaPlano, "x"> = v.dibujo.x0 === undefined ? {} : { x: [v.dibujo.x0 + v.centro[0] - (v.rect[0] + v.rect[2] / 2) * k, k] };
    const claves = new Map<OrigenPlano, string>();
    const r = new Map<string, ZonaPlano>();
    for (const p of g.primitivas) {
      if (!p.de) continue;
      let clave = claves.get(p.de);
      if (clave === undefined) claves.set(p.de, (clave = claveOrigen(p.de)));
      let z = r.get(clave);
      if (!z) r.set(clave, (z = { clave, de: p.de, lineas: [], flojas: [], cajas: [], caja: [Infinity, Infinity, -Infinity, -Infinity], ventana, ...x }));
      const plano = (ps: readonly (readonly number[])[]) => ps.flatMap((q) => [cent(q[0]!), cent(y(q[1]!))]);
      let puntos: number[];
      if (p.tipo === "texto") z.cajas.push((puntos = plano(esquinasTexto(p, 1, 0.5))));
      else if (p.tipo === "linea") {
        puntos = plano(p.cerrada ? [...p.puntos, p.puntos[0]!] : p.puntos);
        (FLOJAS.has(p.capa) ? z.flojas : z.lineas).push(puntos);
      } else if (p.tipo === "circulo") {
        puntos = plano([[p.c[0] - p.r, p.c[1]], [p.c[0] + p.r, p.c[1]]]);
        (FLOJAS.has(p.capa) ? z.flojas : z.lineas).push(puntos);
      } else continue;
      for (let i = 0; i < puntos.length; i += 2) {
        z.caja[0] = Math.min(z.caja[0], puntos[i]!);
        z.caja[1] = Math.min(z.caja[1], puntos[i + 1]!);
        z.caja[2] = Math.max(z.caja[2], puntos[i]!);
        z.caja[3] = Math.max(z.caja[3], puntos[i + 1]!);
      }
    }
    return [...r.values()];
  });
}

/** La distancia de un punto a una polilínea [x0, y0, x1, y1…]. */
function distancia(l: readonly number[], x: number, y: number): number {
  let d = Infinity;
  for (let i = 0; i + 3 < l.length; i += 2) {
    const [ax, ay, bx, by] = [l[i]!, l[i + 1]!, l[i + 2]!, l[i + 3]!];
    const l2 = (bx - ax) ** 2 + (by - ay) ** 2;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l2)) : 0;
    d = Math.min(d, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)));
  }
  return d;
}

/** ¿Está el punto en un cuadrilátero convexo? */
export function enCaja(c: readonly number[], x: number, y: number): boolean {
  let s = 0;
  for (let i = 0; i < c.length; i += 2) {
    const j = (i + 2) % c.length;
    const v = (c[j]! - c[i]!) * (y - c[i + 1]!) - (c[j + 1]! - c[i + 1]!) * (x - c[i]!);
    if (Math.abs(v) < 1e-9) continue;
    if (s && Math.sign(v) !== s) return false;
    s = Math.sign(v);
  }
  return true;
}

/**
 * Lo que hay bajo un punto, a no más de `radio` mm. El armado, antes que las piezas que tiene debajo; una
 * barra o un rótulo, antes que la línea de lo que cubre otra; y, de lo demás, lo más cercano.
 */
export function zonaEn(zonas: readonly ZonaPlano[], x: number, y: number, radio: number): ZonaPlano | null {
  let mejor: { z: ZonaPlano; orden: number; d: number } | null = null;
  for (const z of zonas) {
    const [a, b, c, d] = z.caja;
    if (x < a - radio || x > c + radio || y < b - radio || y > d + radio) continue;
    const v = z.ventana;
    if (x < v[0] || x > v[2] || y < v[1] || y > v[3]) continue;
    const pieza = z.de.tipo === "pieza" ? 2 : 0;
    const firme = z.cajas.some((q) => enCaja(q, x, y)) ? 0 : Math.min(...z.lineas.map((l) => distancia(l, x, y)), Infinity);
    const floja = firme <= radio ? Infinity : Math.min(...z.flojas.map((l) => distancia(l, x, y)), Infinity);
    if (firme > radio && floja > radio) continue;
    const [orden, dist] = firme <= radio ? [pieza, firme] : [pieza + 1, floja];
    if (!mejor || orden < mejor.orden || (orden === mejor.orden && dist < mejor.d)) mejor = { z, orden, d: dist };
  }
  return mejor?.z ?? null;
}
