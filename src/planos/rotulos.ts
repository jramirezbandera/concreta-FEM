/**
 * Fase PL: dónde va cada texto de un plano sin pisar a otro (`docs/fem3d/planos.md` §5, criterio 5).
 *
 * Quien dibuja da, por cada rótulo, sus sitios posibles en orden de preferencia. Se queda el primero
 * que no pisa otro texto y cruza menos líneas; los sitios con una **guía** (una línea hasta lo que
 * nombran) cuentan como peores. Si todos pisan otro texto, el rótulo no se pone encima: lo dice
 * (`sinSitio`), y quien dibuja lo avisa y lo lleva al primero.
 *
 * Todo en las unidades del dibujo; `k`, las unidades por mm de papel. No depende de ningún azar: con
 * los mismos rótulos en el mismo orden, los mismos sitios.
 */
import { esquinasTexto, partesCota, type Capa, type CotaPlano, type TextoPlano, type Vec2 } from "./dibujo.ts";

export interface Sitio {
  textos: TextoPlano[];
  /** La línea hasta lo que nombra. */
  guia?: Vec2[];
  /** Lo que se añade a su coste (una línea cruzada, 1). */
  coste?: number;
}

const cruzaSegmento = (q: readonly Vec2[], a: Vec2, b: Vec2): boolean => {
  // Recorte del segmento con el cuadrilátero convexo antihorario
  let [t0, t1] = [0, 1];
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  for (let i = 0; i < q.length; i++) {
    const p = q[i]!;
    const s = q[(i + 1) % q.length]!;
    const [nx, ny] = [-(s[1] - p[1]), s[0] - p[0]];
    const f = nx * (a[0] - p[0]) + ny * (a[1] - p[1]);
    const g = nx * dx + ny * dy;
    if (Math.abs(g) < 1e-15) {
      if (f < 0) return false;
    } else if (g > 0) t0 = Math.max(t0, -f / g);
    else t1 = Math.min(t1, -f / g);
    if (t0 >= t1) return false;
  }
  return true;
};

/** ¿Se pisan dos cuadriláteros convexos? (ejes separadores; tocarse no cuenta) */
export function sePisan(a: readonly Vec2[], b: readonly Vec2[]): boolean {
  for (const p of [a, b])
    for (let i = 0; i < p.length; i++) {
      const u = p[i]!;
      const v = p[(i + 1) % p.length]!;
      const n: Vec2 = [v[1] - u[1], u[0] - v[0]];
      const l = Math.hypot(n[0], n[1]);
      if (l === 0) continue;
      let [amin, amax, bmin, bmax] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const q of a) {
        const t = (q[0] * n[0] + q[1] * n[1]) / l;
        amin = Math.min(amin, t);
        amax = Math.max(amax, t);
      }
      for (const q of b) {
        const t = (q[0] * n[0] + q[1] * n[1]) / l;
        bmin = Math.min(bmin, t);
        bmax = Math.max(bmax, t);
      }
      if (amax <= bmin + 1e-9 || bmax <= amin + 1e-9) return false;
    }
  return true;
}

export class Colocador {
  readonly k: number;
  /** Los textos puestos, con su margen. */
  readonly cajas: Vec2[][] = [];
  private readonly celda: number;
  private readonly deCajas = new Map<string, number[]>();
  private readonly segmentos: { a: Vec2; b: Vec2; peso: number }[] = [];
  private readonly deSegmentos = new Map<string, number[]>();
  /** Aire alrededor de un texto, mm. */
  static readonly MARGEN = 0.4;

  constructor(k: number) {
    this.k = k;
    this.celda = 15 * k;
  }

  private celdas(ps: readonly Vec2[]): string[] {
    const xs = ps.map((p) => p[0] / this.celda);
    const ys = ps.map((p) => p[1] / this.celda);
    const r: string[] = [];
    for (let i = Math.floor(Math.min(...xs)); i <= Math.floor(Math.max(...xs)); i++) for (let j = Math.floor(Math.min(...ys)); j <= Math.floor(Math.max(...ys)); j++) r.push(`${i} ${j}`);
    return r;
  }

  /** Líneas que un texto no debería cruzar. */
  linea(ps: readonly Vec2[], cerrada = false, peso = 1): void {
    for (let i = cerrada ? 0 : 1; i < ps.length; i++) {
      const [a, b] = [ps[i === 0 ? ps.length - 1 : i - 1]!, ps[i]!];
      // Troceada: un eje largo no llena la rejilla de su caja entera
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (4 * this.celda)));
      const j = this.segmentos.push({ a, b, peso }) - 1;
      const vistas = new Set<string>();
      for (let t = 0; t < n; t++) {
        const P = (x: number): Vec2 => [a[0] + ((b[0] - a[0]) * x) / n, a[1] + ((b[1] - a[1]) * x) / n];
        for (const c of this.celdas([P(t), P(t + 1)])) {
          if (vistas.has(c)) continue;
          vistas.add(c);
          this.deSegmentos.get(c)?.push(j) ?? this.deSegmentos.set(c, [j]);
        }
      }
    }
  }

  caja(t: TextoPlano): Vec2[] {
    return esquinasTexto(t, this.k, Colocador.MARGEN);
  }

  ocupar(q: Vec2[]): void {
    const i = this.cajas.push(q) - 1;
    for (const c of this.celdas(q)) this.deCajas.get(c)?.push(i) ?? this.deCajas.set(c, [i]);
  }

  pisa(q: readonly Vec2[]): boolean {
    return this.celdas(q).some((c) => (this.deCajas.get(c) ?? []).some((i) => sePisan(q, this.cajas[i]!)));
  }

  /** Los textos ya puestos por los que pasaría una línea. */
  tacha(a: Vec2, b: Vec2): number {
    const vistos = new Set<number>();
    for (const c of this.celdas([a, b])) for (const i of this.deCajas.get(c) ?? []) if (!vistos.has(i) && cruzaSegmento(this.cajas[i]!, a, b)) vistos.add(i);
    return vistos.size;
  }

  /** Lo que pesan las líneas que cruza. */
  cruces(q: readonly Vec2[]): number {
    const vistos = new Set<number>();
    let r = 0;
    for (const c of this.celdas(q))
      for (const i of this.deSegmentos.get(c) ?? []) {
        if (vistos.has(i)) continue;
        vistos.add(i);
        const s = this.segmentos[i]!;
        if (cruzaSegmento(q, s.a, s.b)) r += s.peso;
      }
    return r;
  }

  /** El mejor sitio, ya ocupado; `sinSitio` si todos pisan otro texto (y entonces, el primero). */
  poner(sitios: readonly Sitio[]): { sitio: Sitio; sinSitio: boolean } {
    let mejor: { sitio: Sitio; coste: number } | null = null;
    for (const s of sitios) {
      const fijo = s.coste ?? 0;
      if (mejor && fijo >= mejor.coste) continue;
      const cajas = s.textos.map((t) => this.caja(t));
      if (cajas.some((q) => this.pisa(q))) continue;
      const coste = fijo + cajas.reduce((x, q) => x + this.cruces(q), 0);
      if (!mejor || coste < mejor.coste - 1e-9) mejor = { sitio: s, coste };
      if (mejor.coste === 0) break;
    }
    const sitio = mejor?.sitio ?? sitios[0]!;
    for (const t of sitio.textos) this.ocupar(this.caja(t));
    if (sitio.guia) this.linea(sitio.guia);
    return { sitio, sinSitio: !mejor };
  }

  /**
   * Una cota: la cifra en medio y encima de su línea; si pisa algo, debajo, a los lados o más arriba.
   * `lineas`: otras líneas de cota posibles (sus puntos de paso), si la primera no tiene sitio limpio.
   */
  cota(c: Omit<CotaPlano, "cifra">, otras: readonly Vec2[] = []): { cota: CotaPlano; sinSitio: boolean } {
    const sitios: (Sitio & { cota: CotaPlano })[] = [];
    [c.por, ...otras].forEach((por, i) => {
      const base = { ...c, por };
      const p = partesCota(base, this.k);
      const t = p.texto;
      const a = ((t.giro ?? 0) * Math.PI) / 180;
      const [u, v]: [Vec2, Vec2] = [[Math.cos(a), Math.sin(a)], [-Math.sin(a), Math.cos(a)]];
      const L = Math.hypot(p.q[0] - p.p[0], p.q[1] - p.p[1]) / this.k;
      const w = Math.hypot(this.caja(t)[1]![0] - this.caja(t)[0]![0], this.caja(t)[1]![1] - this.caja(t)[0]![1]) / this.k;
      const alto = c.h + 1.4;
      const lados = L / 2 + w / 2 + 1;
      // [a lo largo, a través] en mm desde el sitio de siempre
      const saltos: [number, number, number][] = [[0, 0, 0], [0, -alto, 0.5], [lados, 0, 1], [-lados, 0, 1], [lados, -alto, 1.5], [-lados, -alto, 1.5], [0, alto, 1.5], [0, -2 * alto, 2]];
      for (const [x, y, coste] of saltos) {
        const cifra: Vec2 | undefined = x || y ? [t.p[0] + (u[0] * x + v[0] * y) * this.k, t.p[1] + (u[1] * x + v[1] * y) * this.k] : undefined;
        const cota: CotaPlano = cifra ? { ...base, cifra } : base;
        sitios.push({ textos: [cifra ? { ...t, p: cifra } : t], coste: coste + 0.4 * i, cota });
      }
    });
    const { sitio, sinSitio } = this.poner(sitios);
    const cota = (sitio as Sitio & { cota: CotaPlano }).cota;
    for (const l of partesCota(cota, this.k).lineas) this.linea(l);
    return { cota, sinSitio };
  }
}

/** Un rótulo de varias líneas, centrado en su alto: la primera, arriba. */
export function bloque(p: Vec2, lineas: readonly { texto: string; h: number; negrita?: boolean }[], k: number, o: { capa?: Capa; giro?: number; h?: "izquierda" | "centro" | "derecha"; v?: "arriba" | "medio" | "abajo" } = {}): TextoPlano[] {
  const AIRE = 0.8;
  const alto = lineas.reduce((s, l) => s + l.h, 0) + AIRE * (lineas.length - 1);
  // La cara de arriba del bloque, mm sobre p
  let y = o.v === "arriba" ? 0 : o.v === "abajo" ? alto : alto / 2;
  const a = ((o.giro ?? 0) * Math.PI) / 180;
  return lineas.map((l) => {
    const t: TextoPlano = { tipo: "texto", capa: o.capa ?? "texto", p: [p[0] - Math.sin(a) * y * k, p[1] + Math.cos(a) * y * k], texto: l.texto, h: l.h, anclaV: "arriba", ...(o.h && o.h !== "izquierda" ? { anclaH: o.h } : {}), ...(o.giro ? { giro: o.giro } : {}), ...(l.negrita ? { negrita: true } : {}) };
    y -= l.h + AIRE;
    return t;
  });
}
