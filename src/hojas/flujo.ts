/**
 * JU6 (`docs/fem3d/justificacion.md` §11): una hoja que se escribe de arriba abajo y pasa sola de página. Los textos
 * llevan las marcas de las fórmulas (`expresion.ts`: `_{…}`, `^{…}`) y se parten al ancho que tienen.
 *
 * Todo en mm de papel. Se escribe con la `y` hacia abajo desde el borde de arriba, y al ponerlo pasa a la de las
 * láminas de los planos, que escriben el PDF (`src/planos/pdf.ts`).
 */
import { anchoTexto, sinGlifo, type AnclaH, type Capa, type Primitiva, type Vec2 } from "../planos/dibujo.ts";

/** Lo que la letra de los planos no tiene (`fuentes/arimo.ts`), con lo que sí. Los exponentes van aparte. */
const SIN_LETRA: Readonly<Record<string, string>> = { "∞": "infinito", "‰": " por mil", "ℓ": "l", "∥": "//", "⊥": "perp.", "⇒": "→", "⅔": "2/3", "\u202f": " ", "\u2009": " ", "\u2011": "-", "½": "1/2" };
const EXPONENTES = "⁰¹²³⁴⁵⁶⁷⁸⁹⁻";
const CIFRAS = "0123456789−";
const RAYA = "\u0304";
/** Un subíndice o un exponente, respecto a su línea: su tamaño y lo que baja o sube. */
const [MENOR, BAJA, SUBE] = [0.7, 0.3, 0.55];

interface Trozo {
  t: string;
  /** −1, subíndice; 1, exponente. */
  nivel: -1 | 0 | 1;
}
export interface Linea {
  trozos: (Trozo & { x: number; ancho: number })[];
  ancho: number;
}

/** Un texto con marcas, en trozos de un mismo nivel. */
export function trozos(texto: string): Trozo[] {
  const r: Trozo[] = [];
  const pon = (t: string, nivel: Trozo["nivel"]) => {
    const u = r[r.length - 1];
    if (u && u.nivel === nivel) u.t += t;
    else if (t) r.push({ t, nivel });
  };
  for (const x of texto.split(/([_^]\{[^{}]*\})/)) {
    if (/^[_^]\{/.test(x)) {
      pon([...x.slice(2, -1)].map((c) => SIN_LETRA[c] ?? c).join(""), x[0] === "_" ? -1 : 1);
      continue;
    }
    for (const c of x) {
      const e = EXPONENTES.indexOf(c);
      // (¹, ² y ³ los tiene la letra; los demás exponentes, no)
      if (e >= 0 && !"¹²³".includes(c)) pon(CIFRAS[e]!, 1);
      else pon(SIN_LETRA[c] ?? c, 0);
    }
  }
  return r;
}

const medir = (t: string, h: number, nivel: Trozo["nivel"], negrita: boolean) => anchoTexto(t.replaceAll(RAYA, ""), nivel ? h * MENOR : h, negrita);

/** El texto partido en líneas que no pasan de `ancho` mm, con la letra a `h` mm de mayúscula. */
export function componer(texto: string, ancho: number, h: number, negrita = false): Linea[] {
  // Las palabras: lo que hay entre espacios, con sus subíndices
  const palabras: Trozo[][] = [[]];
  for (const z of trozos(texto))
    z.t.split(/ +/).forEach((t, i) => {
      if (i) palabras.push([]);
      if (t) palabras[palabras.length - 1]!.push({ t, nivel: z.nivel });
    });
  const espacio = anchoTexto(" ", h, negrita);
  const lineas: Linea[] = [];
  let l: Linea = { trozos: [], ancho: 0 };
  const cierra = () => {
    if (l.trozos.length) lineas.push(l);
    l = { trozos: [], ancho: 0 };
  };
  const pon = (z: Trozo, w: number) => {
    l.trozos.push({ ...z, x: l.ancho, ancho: w });
    l.ancho += w;
  };
  for (const p of palabras) {
    if (!p.length) continue;
    const w = p.reduce((s, z) => s + medir(z.t, h, z.nivel, negrita), 0);
    if (l.trozos.length && l.ancho + espacio + w > ancho + 1e-6) cierra();
    if (l.trozos.length) l.ancho += espacio;
    if (w <= ancho + 1e-6) for (const z of p) pon(z, medir(z.t, h, z.nivel, negrita));
    // Una palabra más larga que la línea se corta donde cae
    else
      for (const z of p)
        for (const c of z.t) {
          const wc = medir(c, h, z.nivel, negrita);
          if (l.trozos.length && l.ancho + wc > ancho) cierra();
          const u = l.trozos[l.trozos.length - 1];
          if (u && u.nivel === z.nivel && Math.abs(u.x + u.ancho - l.ancho) < 1e-9) {
            u.t += c;
            u.ancho += wc;
            l.ancho += wc;
          } else pon({ t: c, nivel: z.nivel }, wc);
        }
  }
  cierra();
  return lineas;
}

export interface Papel {
  ancho: number;
  alto: number;
  izquierda: number;
  derecha: number;
  arriba: number;
  abajo: number;
}
export const A4: Papel = { ancho: 210, alto: 297, izquierda: 18, derecha: 15, arriba: 24, abajo: 18 };

export interface EstiloTexto {
  h?: number;
  negrita?: boolean;
  capa?: Capa;
  ancla?: AnclaH;
  /** De una línea a la siguiente, en veces `h`. */
  entre?: number;
}
export const LETRA = 2;
const ENTRE = 1.8;

export interface ColumnaHoja {
  titulo: string;
  /** mm; las que no lo dan se reparten lo que queda. */
  ancho?: number;
  ancla?: AnclaH;
}

export class Flujo {
  readonly paginas: Primitiva[][] = [[]];
  readonly papel: Papel;
  /** Desde el borde de arriba, mm. */
  y: number;
  constructor(papel: Papel = A4) {
    this.papel = papel;
    this.y = papel.arriba;
  }

  /** El ancho útil. */
  get ancho(): number {
    return this.papel.ancho - this.papel.izquierda - this.papel.derecha;
  }
  private get tope(): number {
    return this.papel.alto - this.papel.abajo;
  }
  pagina(): void {
    this.paginas.push([]);
    this.y = this.papel.arriba;
  }
  /** Pasa de página si lo que viene no cabe entero (y en una vacía cabría algo más). */
  sitio(alto: number): boolean {
    if (this.y + alto <= this.tope || this.y <= this.papel.arriba + 1e-6) return false;
    this.pagina();
    return true;
  }
  baja(mm: number): void {
    this.y += mm;
  }

  /** De la hoja (x desde el margen, y hacia abajo) a la lámina. */
  punto(x: number, y: number): Vec2 {
    return [this.papel.izquierda + x, this.papel.alto - y];
  }
  pon(...ps: Primitiva[]): void {
    this.paginas[this.paginas.length - 1]!.push(...ps);
  }
  filete(x0: number, x1: number, y = this.y, capa: Capa = "hojaFilete"): void {
    this.pon({ tipo: "linea", capa, puntos: [this.punto(x0, y), this.punto(x1, y)] });
  }
  fondo(x: number, y: number, w: number, h: number, capa: Capa = "hojaFondo"): void {
    this.pon({ tipo: "relleno", capa, anillos: [[this.punto(x, y), this.punto(x + w, y), this.punto(x + w, y + h), this.punto(x, y + h)]] });
  }

  /** Unas líneas ya compuestas, con la de arriba tocando `y`. Devuelve lo que ocupan de alto. */
  escribir(ls: readonly Linea[], x: number, y: number, ancho: number, e: EstiloTexto = {}): number {
    const { h = LETRA, negrita = false, capa = "hojaTexto", ancla = "izquierda", entre = ENTRE } = e;
    ls.forEach((l, i) => {
      const x0 = x + (ancla === "derecha" ? ancho - l.ancho : ancla === "centro" ? (ancho - l.ancho) / 2 : 0);
      const base = y + h + i * entre * h;
      for (const z of l.trozos) {
        const hz = z.nivel ? h * MENOR : h;
        const yz = base + (z.nivel < 0 ? BAJA * h : z.nivel > 0 ? -SUBE * h : 0);
        const t = z.t.replaceAll(RAYA, "");
        const falta = sinGlifo(t);
        if (falta.length) throw new Error(`La letra de la hoja no tiene «${falta.join("")}» (en «${t}»).`);
        this.pon({ tipo: "texto", capa, p: this.punto(x0 + z.x, yz), texto: t, h: hz, ...(negrita ? { negrita } : {}) });
        // λ̄: la raya, encima de su letra
        for (let k = z.t.indexOf(RAYA); k > 0; k = z.t.indexOf(RAYA, k + 1)) {
          const [a, b] = [medir(z.t.slice(0, k - 1), h, z.nivel, negrita), medir(z.t.slice(0, k), h, z.nivel, negrita)];
          this.filete(x0 + z.x + a, x0 + z.x + b, yz - 1.25 * hz, "hojaDibujo");
        }
      }
    });
    return this.alto(ls.length, e);
  }
  alto(lineas: number, { h = LETRA, entre = ENTRE }: EstiloTexto = {}): number {
    return lineas ? h + (lineas - 1) * entre * h + 0.45 * h : 0;
  }

  /** Un párrafo a todo el ancho (o en su columna), que puede seguir en otra página. */
  parrafo(texto: string, e: EstiloTexto & { x?: number; ancho?: number } = {}): void {
    const { x = 0, ancho = this.ancho - x, h = LETRA, entre = ENTRE } = e;
    for (const l of componer(texto, ancho, h, e.negrita)) {
      this.sitio(1.45 * h);
      this.escribir([l], x, this.y, ancho, e);
      this.y += entre * h;
    }
  }

  /** Una tabla con su cabecera, que se repite si pasa de página. Las celdas se parten en líneas. */
  tabla(columnas: readonly ColumnaHoja[], filas: readonly { celdas: readonly string[]; negrita?: boolean; capa?: Capa }[], o: { x?: number; ancho?: number; h?: number; pie?: readonly string[] } = {}): void {
    const { x = 0, ancho = this.ancho - x, h = 1.75 } = o;
    const fijo = columnas.reduce((s, c) => s + (c.ancho ?? 0), 0);
    const libres = columnas.filter((c) => c.ancho === undefined).length;
    const anchos = columnas.map((c) => c.ancho ?? (ancho - fijo) / libres);
    const xs = anchos.map((_, i) => x + anchos.slice(0, i).reduce((s, w) => s + w, 0));
    const [MARGEN, AIRE] = [1, 1.1];
    const fila = (celdas: readonly string[], negrita: boolean, capa: Capa | undefined) => {
      const ls = celdas.map((t, i) => componer(t, anchos[i]! - 2 * MARGEN, h, negrita));
      const alto = 2 * AIRE + this.alto(Math.max(1, ...ls.map((l) => l.length)), { h });
      const pinta = () => {
        ls.forEach((l, i) => this.escribir(l, xs[i]! + MARGEN, this.y + AIRE, anchos[i]! - 2 * MARGEN, { h, negrita, ...(capa ? { capa } : {}), ...(columnas[i]!.ancla ? { ancla: columnas[i]!.ancla! } : {}) }));
        this.y += alto;
        this.filete(x, x + ancho);
      };
      return { alto, pinta };
    };
    const cabecera = () => {
      const c = fila(columnas.map((k) => k.titulo), true, undefined);
      this.fondo(x, this.y, ancho, c.alto);
      c.pinta();
      return c.alto;
    };
    const primera = filas[0] ? fila(filas[0].celdas, false, undefined).alto : 0;
    this.sitio(primera + 8);
    cabecera();
    const pie = o.pie && fila(o.pie, true, undefined);
    filas.forEach((f, i) => {
      const z = fila(f.celdas, !!f.negrita, f.capa);
      // El total no se queda solo en la página siguiente
      if (this.sitio(z.alto + (pie && i === filas.length - 1 ? pie.alto : 0))) cabecera();
      z.pinta();
    });
    pie?.pinta();
  }
}
