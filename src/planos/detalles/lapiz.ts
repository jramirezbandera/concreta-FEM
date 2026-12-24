/**
 * Fase PL, PL5 (`docs/fem3d/planos.md` §15): con qué se dibuja un detalle constructivo. En metros, con la y
 * hacia arriba, y con las capas y plumas de los demás planos.
 *
 * Los rótulos se dan con lo que señalan y se colocan solos: en una columna a cada lado del dibujo, en
 * el orden de lo que señalan y sin pisarse. Puro.
 */
import { anchoTexto, cajaPrimitivas, esquinasTexto, mPorMm, type Capa, type Dibujo, type Primitiva, type Vec2 } from "../dibujo.ts";
import { renglones } from "../formato.ts";

const H = { titulo: 2.6, texto: 1.8, nota: 1.6 } as const;
/** Una columna de rótulos, y lo que la separa del dibujo, mm. */
const COLUMNA = 36;
const AIRE = 5;
const PASO = H.texto * 1.6;

export interface DetalleDibujado {
  dibujo: Dibujo;
  /** mm. */
  ancho: number;
  alto: number;
}

type Lado = "izq" | "der";

/** Una polilínea con sus quiebros redondeados: las barras se doblan, no se quiebran. */
export function doblada(ps: readonly Vec2[], r: number): Vec2[] {
  const s: Vec2[] = [ps[0]!];
  for (let i = 1; i < ps.length - 1; i++) {
    const [a, b, c] = [ps[i - 1]!, ps[i]!, ps[i + 1]!];
    const [la, lc] = [Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(c[0] - b[0], c[1] - b[1])];
    const t = Math.min(r, la / 2.2, lc / 2.2);
    const p: Vec2 = [b[0] + ((a[0] - b[0]) * t) / la, b[1] + ((a[1] - b[1]) * t) / la];
    const q: Vec2 = [b[0] + ((c[0] - b[0]) * t) / lc, b[1] + ((c[1] - b[1]) * t) / lc];
    for (let j = 0; j <= 4; j++) {
      const u = j / 4;
      s.push([(1 - u) ** 2 * p[0] + 2 * u * (1 - u) * b[0] + u * u * q[0], (1 - u) ** 2 * p[1] + 2 * u * (1 - u) * b[1] + u * u * q[1]]);
    }
  }
  s.push(ps[ps.length - 1]!);
  return s;
}

export const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/** De a a b, cada `paso` como mucho, con los dos extremos. */
export const cada = (a: number, b: number, paso: number): number[] => {
  const n = Math.max(1, Math.ceil(Math.abs(b - a) / paso - 1e-9));
  return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
};

export class Lapiz {
  readonly P: Primitiva[] = [];
  readonly escala: number;
  readonly k: number;
  private readonly rotulos: { texto: string; en: Vec2[]; lado: Lado }[] = [];

  constructor(escala = 25) {
    this.escala = escala;
    this.k = mPorMm(escala);
  }

  linea(capa: Capa, ps: readonly Vec2[], cerrada = false): void {
    this.P.push({ tipo: "linea", capa, puntos: ps.map((q): Vec2 => [q[0], q[1]]), ...(cerrada ? { cerrada } : {}) });
  }

  /**
   * Hormigón cortado: su contorno y su rayado. En los lados `rotos` (el i va del punto i al siguiente) la
   * pieza sigue: van con una línea de rotura. `sin`: los que no se dibujan (el hormigón es el mismo).
   * `partidos`: huecos que corta la rotura, sin su contorno.
   */
  corte(anillo: readonly Vec2[], rotos: readonly number[] = [], sin: readonly number[] = [], huecos: readonly Vec2[][] = [], partidos: readonly Vec2[][] = []): void {
    this.P.push({ tipo: "rayado", capa: "rayado", anillos: [[...anillo], ...huecos, ...partidos], angulo: 45, paso: 1.6 });
    this.lados(anillo, rotos, sin);
    for (const h of huecos) this.linea("forjados", h, true);
  }
  /** Hormigón visto de frente, sin cortar. */
  vista(anillo: readonly Vec2[], rotos: readonly number[] = [], sin: readonly number[] = []): void {
    this.lados(anillo, rotos, sin);
  }
  private lados(anillo: readonly Vec2[], rotos: readonly number[], sin: readonly number[]): void {
    anillo.forEach((a, i) => {
      const b = anillo[(i + 1) % anillo.length]!;
      if (rotos.includes(i)) this.rotura(a, b);
      else if (!sin.includes(i)) this.linea("forjados", [a, b]);
    });
  }
  rotura(a: Vec2, b: Vec2): void {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const u: Vec2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const en = (t: number, n: number): Vec2 => [a[0] + u[0] * t - u[1] * n, a[1] + u[1] * t + u[0] * n];
    const [m, q, s] = [L / 2, Math.min(1.4 * this.k, L / 6), 1.2 * this.k];
    this.linea("simbolos", [en(-s, 0), en(m - q, 0), en(m - q / 2, s), en(m + q / 2, -s), en(m + q, 0), en(L + s, 0)]);
  }

  /** Una barra, doblada en sus quiebros. `otra`: la de otra pieza, que ya se ha visto en su plano. */
  barra(ps: readonly Vec2[], otra = false): void {
    this.linea(otra ? "reparto" : "armadura", doblada(ps, 1.6 * this.k));
  }
  /** Barras vistas de punta. */
  puntos(ps: readonly Vec2[], diametro = 14): void {
    const r = Math.max(diametro / 2000, 0.32 * this.k);
    for (const [x, y] of ps) this.P.push({ tipo: "relleno", capa: "armadura", anillos: [Array.from({ length: 12 }, (_, j): Vec2 => [x + r * Math.cos((j * Math.PI) / 6), y + r * Math.sin((j * Math.PI) / 6)])] });
  }
  /** Una fila de barras de punta, de a a b. */
  fila(a: Vec2, b: Vec2, n: number, diametro = 14): void {
    this.puntos(Array.from({ length: n }, (_, i): Vec2 => [a[0] + ((b[0] - a[0]) * i) / Math.max(1, n - 1), a[1] + ((b[1] - a[1]) * i) / Math.max(1, n - 1)]), diametro);
  }
  /** Un cerco en sección, con sus dos ganchos en la esquina de arriba a la izquierda. */
  cerco(x0: number, y0: number, x1: number, y1: number, ganchos = true): void {
    const r = 0.9 * this.k;
    this.linea("cercos", doblada([[x0, (y0 + y1) / 2], [x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, (y0 + y1) / 2]], r));
    if (!ganchos) return;
    const g = Math.min(0.07, Math.min(x1 - x0, y1 - y0) / 2.5);
    this.linea("cercos", [[x0 + r, y1], [x0 + r + g * 0.7, y1 - g * 0.7]]);
    this.linea("cercos", [[x0, y1 - r], [x0 + g * 0.7, y1 - r - g * 0.7]]);
  }
  /** Cercos vistos de lado: rayas de (x0, y) a (x1, y) en cada y, o al revés si `de` es "x". */
  cercos(de: "x" | "y", valores: readonly number[], a: number, b: number): void {
    for (const v of valores) this.linea("cercos", de === "y" ? [[a, v], [b, v]] : [[v, a], [v, b]]);
  }
  /** Una junta de hormigonado, en dientes. */
  junta(a: Vec2, b: Vec2): void {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(2, Math.round(L / (1.4 * this.k)));
    const u: Vec2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const s = 0.45 * this.k;
    this.linea("simbolos", Array.from({ length: 2 * n + 1 }, (_, i): Vec2 => {
      const t = (L * i) / (2 * n);
      const w = i % 2 ? s : -s;
      return [a[0] + u[0] * t - u[1] * w, a[1] + u[1] * t + u[0] * w];
    }));
  }
  /** La raya del terreno, con sus trazos inclinados por el lado de la tierra (abajo o, de pie, a la izquierda de a → b). */
  terreno(ps: readonly Vec2[]): void {
    this.linea("simbolos", ps);
    for (let i = 1; i < ps.length; i++) {
      const [a, b] = [ps[i - 1]!, ps[i]!];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 3 * this.k) continue;
      const u: Vec2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      for (let t = 2 * this.k; t < L; t += 4 * this.k) {
        const p: Vec2 = [a[0] + u[0] * t, a[1] + u[1] * t];
        // A la derecha del recorrido, inclinado hacia atrás
        const d = 1.6 * this.k;
        this.linea("simbolos", [p, [p[0] + (u[1] - u[0]) * d * 0.75, p[1] + (-u[0] - u[1]) * d * 0.75]]);
      }
    }
  }
  /** Hormigón de limpieza: una franja con puntos sueltos. */
  limpieza(x0: number, y0: number, x1: number, y1: number): void {
    this.linea("huecos", rect(x0, y0, x1, y1), true);
    const r = 0.22 * this.k;
    cada(x0 + 2 * this.k, x1 - 2 * this.k, 3.2 * this.k).forEach((x, i) => this.P.push({ tipo: "circulo", capa: "rayado", c: [x, y0 + (y1 - y0) * (i % 2 ? 0.32 : 0.68)], r }));
  }
  /** Un casetón o una bovedilla: su hueco. */
  caseton(x0: number, y0: number, x1: number, y1: number): void {
    this.linea("casetones", rect(x0, y0, x1, y1), true);
    this.linea("casetones", [[x0, y0], [x1, y1]]);
    this.linea("casetones", [[x0, y1], [x1, y0]]);
  }
  /** Acero cortado o visto: relleno. */
  acero(anillo: readonly Vec2[]): void {
    this.P.push({ tipo: "relleno", capa: "rayado", anillos: [[...anillo]] });
    this.linea("forjados", anillo, true);
  }

  /** Una cota con su texto (una longitud por su nombre, no por una medida de una obra). `a` mm de papel del segmento, hacia la izquierda de a → b. */
  cota(a: Vec2, b: Vec2, d: number, texto: string): void {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n: Vec2 = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
    this.P.push({ tipo: "cota", capa: "cotas", a, b, por: [a[0] + n[0] * d * this.k, a[1] + n[1] * d * this.k], texto, h: H.texto });
  }
  /** Un texto en su sitio, sin línea. */
  texto(t: string, p: Vec2, o: { negrita?: boolean; h?: number; giro?: number } = {}): void {
    this.P.push({ tipo: "texto", capa: "texto", p, texto: t, h: o.h ?? H.texto, anclaH: "centro", anclaV: "medio", ...(o.negrita ? { negrita: true } : {}), ...(o.giro ? { giro: o.giro } : {}) });
  }
  /** Un rótulo a un lado, con una línea a cada punto que señala. */
  nota(lado: Lado, texto: string, ...en: Vec2[]): void {
    this.rotulos.push({ lado, texto, en });
  }

  /** El detalle acabado: con sus rótulos, su título y, debajo, sus reglas. */
  dibujo(id: string, titulo: string, reglas: readonly string[] = []): DetalleDibujado {
    const k = this.k;
    const [x0, y0, x1, y1] = cajaPrimitivas(this.P, k);
    const caja = { x0, y0, x1, y1 };
    for (const lado of ["izq", "der"] as const) {
      const suyos = this.rotulos.filter((r) => r.lado === lado).map((r) => ({ ...r, ls: renglones(r.texto, H.texto, COLUMNA), y: r.en.reduce((s, q) => s + q[1], 0) / r.en.length })).sort((a, b) => b.y - a.y);
      if (!suyos.length) continue;
      const alto = (r: { ls: string[] }) => (r.ls.length * PASO + 1.6) * k;
      // Cada uno a la altura de lo que señala; los que se pisan, juntos y centrados en su grupo
      const grupos: { rs: typeof suyos; c: number; h: number }[] = [];
      for (const r of suyos) {
        let g = { rs: [r], c: r.y, h: alto(r) };
        for (;;) {
          const u = grupos[grupos.length - 1];
          if (!u || u.c - u.h / 2 >= g.c + g.h / 2 - 1e-9) break;
          grupos.pop();
          const rs = [...u.rs, ...g.rs];
          const h = u.h + g.h;
          // El centro con el que cada uno queda, de media, a su altura
          let s = 0;
          let v = 0;
          for (const x of rs) {
            s += x.y + v + alto(x) / 2;
            v += alto(x);
          }
          g = { rs, h, c: s / rs.length - h / 2 };
        }
        grupos.push(g);
      }
      const borde = lado === "izq" ? caja.x0 - AIRE * k : caja.x1 + AIRE * k;
      for (const g of grupos) {
        let y = g.c + g.h / 2;
        for (const r of g.rs) {
          const w = Math.max(...r.ls.map((t) => anchoTexto(t, H.texto)));
          r.ls.forEach((t, i) => this.P.push({ tipo: "texto", capa: "texto", p: [borde, y - i * PASO * k], texto: t, h: H.texto, anclaV: "arriba", ...(lado === "izq" ? { anclaH: "derecha" } : {}) }));
          // La línea sale de la altura del primer renglón, con un tramo horizontal
          const yl = y - (H.texto / 2) * k;
          const s = lado === "izq" ? 1 : -1;
          const p: Vec2 = [borde + s * 0.8 * k, yl];
          const q: Vec2 = [borde + s * 2.6 * k, yl];
          for (const e of r.en) {
            this.linea("simbolos", [p, q, e]);
            this.P.push({ tipo: "relleno", capa: "simbolos", anillos: [Array.from({ length: 8 }, (_, j): Vec2 => [e[0] + 0.35 * k * Math.cos((j * Math.PI) / 4), e[1] + 0.35 * k * Math.sin((j * Math.PI) / 4)])] });
          }
          if (lado === "izq") caja.x0 = Math.min(caja.x0, borde - w * k);
          else caja.x1 = Math.max(caja.x1, borde + w * k);
          y -= alto(r);
          caja.y0 = Math.min(caja.y0, y + 1.6 * k);
        }
        caja.y1 = Math.max(caja.y1, g.c + g.h / 2);
      }
    }
    // El título, encima; las reglas, debajo
    const W = Math.max((caja.x1 - caja.x0) / k, 62);
    let y = caja.y1 + 5 * k;
    const ts = renglones(titulo, H.titulo, W, true);
    ts.forEach((t, i) => this.P.push({ tipo: "texto", capa: "texto", p: [caja.x0, y + (ts.length - 1 - i) * H.titulo * 1.5 * k], texto: t, h: H.titulo, negrita: true }));
    y = caja.y0 - 4.5 * k;
    for (const r of reglas)
      for (const t of renglones(r, H.nota, W)) {
        this.P.push({ tipo: "texto", capa: "texto", p: [caja.x0, y], texto: t, h: H.nota, anclaV: "arriba" });
        y -= H.nota * 1.55 * k;
      }
    const c = cajaPrimitivas(this.P, k);
    return { dibujo: { id, primitivas: this.P, escala: this.escala, caja: c }, ancho: (c[2] - c[0]) / k, alto: (c[3] - c[1]) / k };
  }
}

/** Los textos de un detalle que se pisan entre sí. Para las pruebas. */
export const cajasTextos = (d: Dibujo): { texto: string; e: Vec2[] }[] => d.primitivas.flatMap((p) => (p.tipo === "texto" ? [{ texto: p.texto, e: esquinasTexto(p, mPorMm(d.escala)) }] : []));
