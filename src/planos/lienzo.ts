/**
 * Fase PL, PL4: un dibujo suelto (el detalle de una zapata, el alzado de un muro) a su escala, escrito en
 * mm de papel desde su esquina de arriba a la izquierda, con la y hacia abajo. `en` pasa a los metros del
 * dibujo. Puro.
 */
import { cajaPrimitivas, mPorMm, type AnclaH, type AnclaV, type Capa, type Dibujo, type OrigenPlano, type Primitiva, type Vec2 } from "./dibujo.ts";

export class Lienzo {
  readonly P: Primitiva[] = [];
  readonly k: number;
  readonly escala: number;
  constructor(escala: number) {
    this.escala = escala;
    this.k = mPorMm(escala);
  }
  /** m del modelo en mm de papel. */
  mm(x: number): number {
    return x / this.k;
  }
  en(u: number, v: number): Vec2 {
    return [u * this.k, -v * this.k];
  }
  linea(capa: Capa, ps: readonly (readonly [number, number])[], cerrada = false): void {
    this.P.push({ tipo: "linea", capa, puntos: ps.map(([u, v]) => this.en(u, v)), ...(cerrada ? { cerrada } : {}) });
  }
  rect(capa: Capa, u: number, v: number, w: number, h: number): void {
    this.linea(capa, [[u, v], [u + w, v], [u + w, v + h], [u, v + h]], true);
  }
  circulo(capa: Capa, u: number, v: number, r: number): void {
    this.P.push({ tipo: "circulo", capa, c: this.en(u, v), r: r * this.k });
  }
  /** Una barra vista de punta: su Ø (mm) a escala y, como poco, 0,5 mm de papel. */
  punto(u: number, v: number, diametro: number): void {
    const r = Math.max(diametro / 2 / this.escala, 0.3);
    this.P.push({ tipo: "relleno", capa: "armadura", anillos: [Array.from({ length: 12 }, (_, j) => this.en(u + r * Math.cos((j * Math.PI) / 6), v + r * Math.sin((j * Math.PI) / 6)))] });
  }
  rayado(anillos: readonly (readonly (readonly [number, number])[])[], paso = 1.2): void {
    this.P.push({ tipo: "rayado", capa: "rayado", anillos: anillos.map((a) => a.map(([u, v]) => this.en(u, v))), angulo: 45, paso });
  }
  texto(t: string, u: number, v: number, h: number, o: { h?: AnclaH; v?: AnclaV; negrita?: boolean; giro?: number } = {}): void {
    this.P.push({ tipo: "texto", capa: "texto", p: this.en(u, v), texto: t, h, anclaV: o.v ?? "arriba", ...(o.h ? { anclaH: o.h } : {}), ...(o.negrita ? { negrita: true } : {}), ...(o.giro ? { giro: o.giro } : {}) });
  }
  /** Una cota entre dos puntos, con su línea por `por`. */
  cota(a: readonly [number, number], b: readonly [number, number], por: readonly [number, number], t: string, h = 1.8, sinReferencias = false): void {
    this.P.push({ tipo: "cota", capa: "cotas", a: this.en(...a), b: this.en(...b), por: this.en(...por), texto: t, h, ...(sinReferencias ? { sinReferencias } : {}) });
  }
  /** Lo que se dibuje dentro sale de eso (para pincharlo en la app). */
  marcar(de: OrigenPlano | undefined, dibujar: () => void): void {
    const desde = this.P.length;
    dibujar();
    if (de) for (let i = desde; i < this.P.length; i++) this.P[i]!.de ??= de;
  }
  /** Una línea de rotura: el trazo de a a b con su quiebro en medio. */
  rotura(u0: number, u1: number, v: number): void {
    const m = (u0 + u1) / 2;
    const q = Math.min(1.2, (u1 - u0) / 4);
    this.linea("simbolos", [[u0 - 0.8, v], [m - q, v], [m - q / 2, v - 1.2], [m + q / 2, v + 1.2], [m + q, v], [u1 + 0.8, v]]);
  }
  dibujo(id: string): { dibujo: Dibujo; ancho: number; alto: number } {
    const caja = cajaPrimitivas(this.P, this.k);
    return { dibujo: { id, primitivas: this.P, escala: this.escala, caja }, ancho: (caja[2] - caja[0]) / this.k, alto: (caja[3] - caja[1]) / this.k };
  }
}

/** Si el segmento a–b pasa por la caja [x0, x1, y0, y1]. */
export function cortaCaja(a: Vec2, b: Vec2, [x0, x1, y0, y1]: readonly [number, number, number, number]): boolean {
  let [t0, t1] = [0, 1];
  for (const [p, d, lo, hi] of [[a[0], b[0] - a[0], x0, x1], [a[1], b[1] - a[1], y0, y1]] as const) {
    if (Math.abs(d) < 1e-12) {
      if (p < lo || p > hi) return false;
      continue;
    }
    const [u, v] = [(lo - p) / d, (hi - p) / d];
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }
  return t0 <= t1;
}
