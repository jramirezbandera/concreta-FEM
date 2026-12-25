/**
 * Fase JU (`docs/fem3d/justificacion.md`): el desarrollo de una comprobación, de los datos al
 * aprovechamiento.
 *
 * No calcula por su cuenta. Los valores son los del módulo que comprueba (`modulo`), y cada paso se evalúa
 * además con su fórmula escrita y los valores de los anteriores: si no da lo mismo, `NoCuadra`, y la
 * justificación no se enseña. Es lo que impide que la explicación y el cálculo se separen sin que nadie lo vea.
 */
import { cifra, escribir, evaluar, leer } from "./expresion.ts";

export interface PasoJustificacion {
  /** Con marcas (`expresion.ts`): «V_{Rd,s}». */
  simbolo: string;
  /** Qué es, en palabras. */
  que?: string;
  /** La fórmula y la fórmula con sus números; un dato no las lleva. */
  formula?: string;
  sustitucion?: string;
  valor: string;
  unidad?: string;
  articulo?: string;
  /** Lo que hay que saber para seguirlo (una hipótesis, de dónde sale un dato). */
  nota?: string;
  /** El valor entero, sin redondear. */
  num: number;
}

/** El estado de agotamiento de una sección a flexión, para dibujarlo (mm, ‰, kN; las profundidades, desde la cara comprimida). */
export interface DibujoAgotamiento {
  tipo: "agotamiento";
  b: number;
  h: number;
  /** La cara que tracciona. */
  traccion: "inferior" | "superior";
  d: number;
  dComp: number;
  x: number;
  /** Lo que ocupan las barras de cada cara: cuántas y su Ø. */
  barras: { traccion: { n: number; diametro: number }[]; compresion: { n: number; diametro: number }[] };
  epsC: number;
  epsS: number;
  /** Compresión del hormigón y su profundidad, y fuerzas del acero de cada cara (la comprimida, + si comprime). */
  Fc: number;
  zc: number;
  Fs: number;
  Fsc: number;
}

/** Una sección de pilar agotada: lo que comprime, su fibra neutra y sus barras (mm desde el centro: x según el ancho, y según el canto). */
export interface DibujoSeccion {
  tipo: "seccion";
  forma: { b: number; h: number } | { D: number };
  comprimido: [number, number][];
  neutra?: [[number, number], [number, number]];
  barras: { x: number; y: number; diametro: number; tracciona: boolean }[];
}

/** Lo que no cabe en una fórmula por línea: las barras de una sección, una a una. */
export interface TablaJustificacion {
  cabecera: string[];
  filas: string[][];
  pie?: string[];
}

export interface BloqueJustificacion {
  titulo: string;
  pasos: PasoJustificacion[];
  nota?: string;
  tabla?: TablaJustificacion;
  dibujo?: DibujoAgotamiento | DibujoSeccion;
}

/** La fórmula escrita no da el valor del módulo: la justificación no vale. */
export class NoCuadra extends Error {}

export interface OpcionesPaso {
  que?: string;
  articulo?: string;
  nota?: string;
  /** El valor del módulo, que es el que vale; sin él, el de la fórmula. */
  modulo?: number;
  /** Lo que se pueden separar, en relativo (por defecto, 1e-6; más donde el módulo integra o tantea). */
  tolerancia?: number;
  /** Y en absoluto, donde el valor puede ser puro redondeo (una flecha nula). */
  ruido?: number;
}

export class Desarrollo {
  readonly bloques: BloqueJustificacion[] = [];
  private readonly simbolos = new Map<string, { nombre: string; valor: number }>();

  bloque(titulo: string, op: Pick<BloqueJustificacion, "nota" | "dibujo" | "tabla"> = {}): this {
    this.bloques.push({ titulo, pasos: [], ...op });
    return this;
  }

  /** Un dato: un valor que no se deduce aquí. */
  dato(id: string, nombre: string, valor: number, unidad = "", op: Omit<OpcionesPaso, "modulo" | "tolerancia" | "ruido"> = {}): number {
    this.anotar(id, nombre, valor, unidad, op);
    return valor;
  }

  /** Un paso: su fórmula con los símbolos de antes. Devuelve su valor (el del módulo, si lo hay). */
  paso(id: string, nombre: string, formula: string, unidad = "", op: OpcionesPaso = {}): number {
    const n = leer(formula);
    const propio = evaluar(n, (s) => this.valor(s));
    const v = op.modulo ?? propio;
    const cuadra = propio === v || Math.abs(propio - v) <= Math.max(op.ruido ?? 0, (op.tolerancia ?? 1e-6) * Math.max(Math.abs(v), Math.abs(propio), 1e-12));
    if (!cuadra) throw new NoCuadra(`${nombre} = ${formula} da ${propio} y la comprobación, ${v}`);
    const f = escribir(n, (s) => this.simbolos.get(s)!.nombre);
    const s = escribir(n, (x) => cifra(this.simbolos.get(x)!.valor));
    this.anotar(id, nombre, v, unidad, op, { formula: f, ...(s !== f ? { sustitucion: s } : {}) });
    return v;
  }

  tiene(id: string): boolean {
    return this.simbolos.has(id);
  }

  valor(id: string): number {
    const x = this.simbolos.get(id);
    if (!x) throw new Error(`La justificación usa «${id}» sin haberlo dado antes.`);
    return x.valor;
  }

  private anotar(id: string, nombre: string, valor: number, unidad: string, op: OpcionesPaso, f: Pick<PasoJustificacion, "formula" | "sustitucion"> = {}): void {
    if (!this.bloques.length) this.bloque("Datos");
    this.simbolos.set(id, { nombre, valor });
    this.bloques[this.bloques.length - 1]!.pasos.push({
      simbolo: nombre,
      ...(op.que ? { que: op.que } : {}),
      ...f,
      valor: cifra(valor),
      ...(unidad ? { unidad } : {}),
      ...(op.articulo ? { articulo: op.articulo } : {}),
      ...(op.nota ? { nota: op.nota } : {}),
      num: valor,
    });
  }
}
