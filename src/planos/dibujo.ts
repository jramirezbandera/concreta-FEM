/**
 * Fase PL (`docs/fem3d/planos.md` §3.2): el dibujo de un plano y la lámina en que va.
 *
 * Un **dibujo** está en metros del modelo, a tamaño real, y se hace para una escala: los textos, los
 * símbolos y los rayados van en mm de papel. Una **lámina** es una hoja en mm con su formato y unas
 * **ventanas**, cada una con un trozo de un dibujo a su escala. De la misma lámina salen el DXF
 * (`dxf.ts`), el PDF (`pdf.ts`) y lo que se ve en pantalla (`svg.ts`): los dos últimos, de `enPapel`,
 * así que son el mismo plano línea a línea.
 *
 * X a la derecha e Y hacia arriba, también en el papel (el origen, la esquina inferior izquierda).
 *
 * Puro: sin IO.
 */
import type { Vec2 } from "../compilador/fisico.ts";
import type { VanoPortico } from "../comprobaciones/porticos.ts";
import { trozosSegmento } from "../compilador/poligonos.ts";
import { negrita as NEGRITA, regular as REGULAR } from "./fuentes/arimo.ts";

export type { Vec2 };

// ─── Capas ──────────────────────────────────────────────────────────────────────────────────

export interface DefCapa {
  /** El nombre de la capa en el DXF. */
  nombre: string;
  /** Su color ACI: con una tabla de plumas por color, el que decide el grueso. */
  color: number;
  /** El grueso de la pluma, mm (en el PDF, y el `lineweight` de la capa del DXF). */
  pluma: number;
  linea?: "eje" | "trazos";
  /** El gris del PDF: 0, negro; 1, blanco. */
  gris?: number;
}

/**
 * Los colores son los de la tabla de plumas del estudio: rojo 0,10; amarillo 0,20; verde 0,30; cian y
 * gris 0,05; azul 0,40; blanco 0,13. El `lineweight` de cada capa dice lo mismo para quien no la use.
 */
export const CAPAS = {
  marco: { nombre: "EST-MARCO", color: 5, pluma: 0.4 },
  marcoFino: { nombre: "EST-MARCO-FINO", color: 7, pluma: 0.13 },
  texto: { nombre: "EST-TEXTO", color: 7, pluma: 0.13 },
  ejes: { nombre: "EST-EJES", color: 1, pluma: 0.1, linea: "eje" },
  burbujas: { nombre: "EST-EJES-NOMBRE", color: 7, pluma: 0.13 },
  cotas: { nombre: "EST-COTAS", color: 1, pluma: 0.1 },
  pilares: { nombre: "EST-PILARES", color: 3, pluma: 0.3 },
  pilaresFin: { nombre: "EST-PILARES-ACABAN", color: 3, pluma: 0.3 },
  pilaresDebajo: { nombre: "EST-PILARES-DEBAJO", color: 2, pluma: 0.2, linea: "trazos" },
  muros: { nombre: "EST-MUROS", color: 3, pluma: 0.3 },
  murosFin: { nombre: "EST-MUROS-ACABAN", color: 3, pluma: 0.3 },
  /** Los de ladrillo o de bloque, en sus capas: así se apagan o se cambian sin tocar los de hormigón. */
  fabrica: { nombre: "EST-FABRICA", color: 3, pluma: 0.3 },
  fabricaFin: { nombre: "EST-FABRICA-ACABA", color: 3, pluma: 0.3 },
  juntas: { nombre: "EST-FABRICA-JUNTAS", color: 7, pluma: 0.13 },
  vigas: { nombre: "EST-VIGAS", color: 2, pluma: 0.2 },
  barras: { nombre: "EST-BARRAS", color: 2, pluma: 0.2 },
  barrasDebajo: { nombre: "EST-BARRAS-DEBAJO", color: 2, pluma: 0.2, linea: "trazos" },
  forjados: { nombre: "EST-FORJADOS", color: 3, pluma: 0.3 },
  casetones: { nombre: "EST-CASETONES", color: 8, pluma: 0.05, gris: 0.35 },
  huecos: { nombre: "EST-HUECOS", color: 7, pluma: 0.13 },
  cimentacion: { nombre: "EST-CIMENTACION", color: 2, pluma: 0.2 },
  rayado: { nombre: "EST-RAYADO", color: 8, pluma: 0.05, gris: 0.35 },
  viguetas: { nombre: "EST-VIGUETAS", color: 8, pluma: 0.1, gris: 0.35 },
  puntales: { nombre: "EST-PUNTALES", color: 2, pluma: 0.2, linea: "trazos" },
  armadura: { nombre: "EST-ARMADURA", color: 5, pluma: 0.4 },
  armaduraOtra: { nombre: "EST-ARMADURA-OTRA-PARTE", color: 7, pluma: 0.13, linea: "trazos" },
  reparto: { nombre: "EST-ARMADURA-REPARTO", color: 7, pluma: 0.13 },
  cercos: { nombre: "EST-CERCOS", color: 7, pluma: 0.13 },
  pendiente: { nombre: "EST-PENDIENTES", color: 7, pluma: 0.35 },
  simbolos: { nombre: "EST-SIMBOLOS", color: 7, pluma: 0.13 },
  borrador: { nombre: "EST-BORRADOR", color: 9, pluma: 0.05, gris: 0.86 },
} as const satisfies Record<string, DefCapa>;
/** Las de una hoja de comprobación (`src/hojas/`), que sólo va a PDF. */
const CAPAS_HOJA = {
  hojaTexto: { nombre: "Texto", color: 7, pluma: 0.13 },
  hojaGris: { nombre: "Texto secundario", color: 8, pluma: 0.13, gris: 0.38 },
  hojaFilete: { nombre: "Filetes", color: 8, pluma: 0.1, gris: 0.72 },
  hojaFondo: { nombre: "Fondos", color: 9, pluma: 0.1, gris: 0.93 },
  hojaComprimido: { nombre: "Hormigón comprimido", color: 9, pluma: 0.1, gris: 0.8 },
  hojaDibujo: { nombre: "Dibujos", color: 7, pluma: 0.2 },
  hojaTrazos: { nombre: "Fibra neutra", color: 7, pluma: 0.13, linea: "trazos" },
} as const satisfies Record<string, DefCapa>;
export type Capa = keyof typeof CAPAS | keyof typeof CAPAS_HOJA;
export const defCapa = (c: Capa): DefCapa => (c in CAPAS ? CAPAS[c as keyof typeof CAPAS] : CAPAS_HOJA[c as keyof typeof CAPAS_HOJA]);

/** Los tipos de línea, en mm de papel: trazo, hueco, trazo, hueco… */
export const TRAZOS: Record<"eje" | "trazos", number[]> = { eje: [8, 1.5, 1, 1.5], trazos: [2, 1] };

// ─── Primitivas ─────────────────────────────────────────────────────────────────────────────

export type AnclaH = "izquierda" | "centro" | "derecha";
export type AnclaV = "base" | "medio" | "arriba";

/** Una armadura de un vano: su clave («V3/0») y su campo («inferior», «cercosInicio»…). */
export interface OrigenVano {
  clave: string;
  ruta: string;
}

/** Una parte armada, como en las comprobaciones: su pieza, su clave («P1/N2») y, en un pilar, su planta. */
export interface ParteOrigen {
  pieza: string;
  clave: string;
  planta?: string;
}

/**
 * De qué sale una línea o un texto, para pincharlo en la app (`zonas.ts`): un refuerzo o unos cercos de
 * una losa («L1/R3», «L1/C2»), los cercos de punzonamiento de un pilar en una planta, unas barras o unos
 * cercos de un pórtico («N1/3»), el armado de unas partes iguales (los tramos de un grupo de pilares, sus
 * zapatas, un muro o las viguetas de un forjado) o una pieza del modelo. No sale en el DXF ni en el PDF.
 */
export type OrigenPlano = { tipo: "elemento"; id: string } | { tipo: "punzonamiento"; pilar: string; planta: string } | { tipo: "barra"; portico: string; origen: OrigenVano[] } | { tipo: "armado"; de: "pilares" | "zapatas" | "muros" | "escaleras" | "encepados" | "viguetas" | "chapas"; partes: ParteOrigen[]; ruta?: string } | { tipo: "pieza"; id: string };

export interface TextoPlano {
  tipo: "texto";
  de?: OrigenPlano;
  capa: Capa;
  p: Vec2;
  texto: string;
  /** La altura de las mayúsculas, mm de papel. */
  h: number;
  /** Grados, antihorario. */
  giro?: number;
  anclaH?: AnclaH;
  anclaV?: AnclaV;
  negrita?: boolean;
  /** El nombre de su rótulo, para moverlo a mano (`ajustes.ts`). */
  rotulo?: string;
}

export interface CotaPlano {
  tipo: "cota";
  de?: OrigenPlano;
  capa: Capa;
  /** Lo que se acota. */
  a: Vec2;
  b: Vec2;
  /** Un punto de la línea de cota, que es paralela a `ab`. */
  por: Vec2;
  texto: string;
  /** Dónde va el centro de la cifra; sin él, en medio y encima de la línea. */
  cifra?: Vec2;
  h: number;
  /** Sin las líneas de referencia de `a` y `b` a la línea de cota. */
  sinReferencias?: boolean;
  /** Su nombre, para moverla a mano (`ajustes.ts`). */
  rotulo?: string;
}

export type Primitiva =
  | { tipo: "linea"; de?: OrigenPlano; capa: Capa; puntos: Vec2[]; cerrada?: boolean }
  | { tipo: "circulo"; de?: OrigenPlano; capa: Capa; c: Vec2; r: number }
  /** Relleno de un color (par-impar). */
  | { tipo: "relleno"; de?: OrigenPlano; capa: Capa; anillos: Vec2[][] }
  /** Rayado: rectas a `angulo` grados separadas `paso` mm de papel. */
  | { tipo: "rayado"; de?: OrigenPlano; capa: Capa; anillos: Vec2[][]; angulo: number; paso: number }
  | TextoPlano
  | CotaPlano;

export type Caja = [number, number, number, number];

export interface Dibujo {
  id: string;
  primitivas: Primitiva[];
  /** 1:escala. */
  escala: number;
  /** Lo que ocupa, m (con sus ejes y sus cotas). */
  caja: Caja;
  /** En el alzado de un pórtico, la x del pórtico en la x = 0 del dibujo, m. */
  x0?: number;
}

export interface Ventana {
  dibujo: Dibujo;
  /** Dónde va en la lámina, mm: [x, y, ancho, alto]. */
  rect: [number, number, number, number];
  /** El punto del dibujo que cae en su centro, m. */
  centro: Vec2;
  /** Una zona de una planta que no cabe entera: moverla dejaría un trozo sin dibujar. */
  fija?: true;
}

/** Un pórtico de una lámina: lo que hace falta para cambiar su armado, y los que se dibujan con él por ser iguales. */
export interface PorticoLamina {
  /** «N1/3»: su planta y su número. */
  id: string;
  /** «Pórtico 3 de Planta primera». */
  nombre: string;
  vanos: VanoPortico[];
  apoyos: { objeto: string }[];
  iguales: { nombre: string; vanos: Pick<VanoPortico, "clave" | "viga" | "invertida">[] }[];
}

export interface Lamina {
  id: string;
  /** El apartado del juego al que pertenece. */
  tipo: "generales" | "replanteo" | "cubiertas" | "forjados" | "porticos" | "pilares" | "cimentacion" | "muros" | "escaleras" | "alzados" | "perfiles" | "detalles" | "hoja";
  /** La planta que dibuja (la primera, si son varias) y todas las suyas. */
  planta?: string;
  plantas?: string[];
  /** «E-02». */
  numero: string;
  titulo: string;
  formato: string;
  ancho: number;
  alto: number;
  /** El texto de la escala del cajetín. */
  escala: string;
  ventanas: Ventana[];
  /** Los pórticos que dibuja, para editarlos desde ella. */
  porticos?: PorticoLamina[];
  /** Lo que va en la hoja, en mm. */
  papel: Primitiva[];
  /** Sus cuadros: qué primitivas de `papel` son de cada uno, con su nombre para moverlo. */
  cuadros?: { clave: string; desde: number; hasta: number }[];
  /** Las láminas entre las que se pueden pasar sus vistas llevan el mismo. */
  grupo?: string;
  /** Por qué no es definitiva; vacía, lo es. */
  borrador: string[];
  avisos: string[];
}

/** ¿Es la planta entera de un nivel (una vista que llena su lámina)? */
export const esPlanta = (l: Pick<Lamina, "tipo">): boolean => l.tipo === "replanteo" || l.tipo === "cubiertas" || l.tipo === "forjados";

/** m del modelo por mm de papel. */
export const mPorMm = (escala: number) => escala / 1000;

// ─── Textos ─────────────────────────────────────────────────────────────────────────────────

/** La altura de las mayúsculas de Arial, en milésimas de em: el CAD escala con ella el alto de un texto. */
const MAYUSCULA_ARIAL = 716;
/**
 * El cuerpo (em) de un texto de altura `h`. Con el de Arial, que es la letra del DXF: las anchuras de la
 * del PDF son las mismas, así que cada texto ocupa lo mismo en los dos (sus mayúsculas, un 4 % más bajas).
 */
export const cuerpo = (h: number) => (h * 1000) / MAYUSCULA_ARIAL;

/** El ancho de un texto, en las unidades de `h`. */
export function anchoTexto(texto: string, h: number, negrita = false): number {
  const f = negrita ? NEGRITA : REGULAR;
  let w = 0;
  for (const c of texto) w += (f.glifos[String(c.codePointAt(0))] ?? f.glifos["63"]!)[1];
  return (w / 1000) * cuerpo(h);
}

/** Los caracteres que la letra de los planos no tiene. */
export const sinGlifo = (texto: string): string[] => [...texto].filter((c) => !REGULAR.glifos[String(c.codePointAt(0))]);

const RAD = Math.PI / 180;
export const giroVector = (d: Vec2, g: number): Vec2 => [d[0] * Math.cos(g * RAD) - d[1] * Math.sin(g * RAD), d[0] * Math.sin(g * RAD) + d[1] * Math.cos(g * RAD)];

/** Las cuatro esquinas de un texto con un margen (mm), en las unidades del dibujo (`k`, unidades por mm). */
export function esquinasTexto(t: Pick<TextoPlano, "p" | "texto" | "h" | "giro" | "anclaH" | "anclaV" | "negrita">, k: number, margen = 0): Vec2[] {
  const w = anchoTexto(t.texto, t.h, t.negrita) * k;
  const h = t.h * k;
  const m = margen * k;
  const x = t.anclaH === "centro" ? -w / 2 : t.anclaH === "derecha" ? -w : 0;
  const y = t.anclaV === "medio" ? -h / 2 : t.anclaV === "arriba" ? -h : 0;
  return ([[x - m, y - m], [x + w + m, y - m], [x + w + m, y + h + m], [x - m, y + h + m]] as Vec2[]).map((q) => {
    const [dx, dy] = giroVector(q, t.giro ?? 0);
    return [t.p[0] + dx, t.p[1] + dy];
  });
}

/** El giro de un texto a lo largo de una dirección, legible desde abajo o desde la derecha: (−90, 90]. */
export function giroLegible(d: Vec2): number {
  let a = Math.atan2(d[1], d[0]) / RAD;
  if (a > 90 + 1e-6) a -= 180;
  if (a <= -90 + 1e-6) a += 180;
  return Math.round(a * 1e6) / 1e6;
}

// ─── Cotas ──────────────────────────────────────────────────────────────────────────────────

/** mm: lo que separa la referencia de lo acotado, lo que pasa de la línea, media marca oblicua y la cifra de la línea. */
const COTA = { separa: 1, pasa: 1, marca: 1, cifra: 0.7 } as const;

export interface PartesCota {
  lineas: Vec2[][];
  texto: TextoPlano;
  /** Los extremos de la línea de cota. */
  p: Vec2;
  q: Vec2;
}

/** Las líneas y la cifra de una cota, en las unidades del dibujo (`k`, unidades por mm). */
export function partesCota(c: CotaPlano, k: number): PartesCota {
  const L = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]);
  const u: Vec2 = L > 0 ? [(c.b[0] - c.a[0]) / L, (c.b[1] - c.a[1]) / L] : [1, 0];
  const n: Vec2 = [-u[1], u[0]];
  const s = (c.por[0] - c.a[0]) * n[0] + (c.por[1] - c.a[1]) * n[1];
  const en = (o: Vec2, t: number): Vec2 => [o[0] + n[0] * t, o[1] + n[1] * t];
  const [p, q] = [en(c.a, s), en(c.b, s)];
  const lado = Math.sign(s) || 1;
  const lineas: Vec2[][] = [[p, q]];
  if (!c.sinReferencias) {
    const desde = Math.min(COTA.separa * k, Math.abs(s));
    for (const o of [c.a, c.b]) lineas.push([en(o, lado * desde), en(o, s + lado * COTA.pasa * k)]);
  }
  const m = COTA.marca * k;
  for (const o of [p, q]) lineas.push([[o[0] - m * (u[0] + n[0]), o[1] - m * (u[1] + n[1])], [o[0] + m * (u[0] + n[0]), o[1] + m * (u[1] + n[1])]]);
  const giro = giroLegible(u);
  const arriba = giroVector([0, 1], giro);
  const d = (COTA.cifra + c.h / 2) * k;
  const centro: Vec2 = c.cifra ?? [(p[0] + q[0]) / 2 + arriba[0] * d, (p[1] + q[1]) / 2 + arriba[1] * d];
  return { lineas, p, q, texto: { tipo: "texto", capa: c.capa, p: centro, texto: c.texto, h: c.h, giro, anclaH: "centro", anclaV: "medio", ...(c.rotulo ? { rotulo: c.rotulo } : {}) } };
}

// ─── Rayados ────────────────────────────────────────────────────────────────────────────────

/** Las rectas de un rayado dentro de sus anillos (par-impar), en las unidades del dibujo; pasan por el origen, como en un sombreado de CAD. */
export function rectasRayado(anillos: readonly (readonly Vec2[])[], angulo: number, paso: number): [Vec2, Vec2][] {
  const u = giroVector([1, 0], angulo);
  const n: Vec2 = [-u[1], u[0]];
  const a = anillos.map((r) => r.map(([x, y]): Vec2 => [x * u[0] + y * u[1], x * n[0] + y * n[1]]));
  const vs = a.flat().map((q) => q[1]);
  const r: [Vec2, Vec2][] = [];
  if (!vs.length || !(paso > 0)) return r;
  for (let k = Math.ceil(Math.min(...vs) / paso + 1e-9); k * paso < Math.max(...vs) - 1e-9 * paso; k++) {
    const v = k * paso;
    const xs: number[] = [];
    for (const p of a)
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        const [xi, yi] = p[i]!;
        const [xj, yj] = p[j]!;
        if (yi > v !== yj > v) xs.push(xi + ((v - yi) * (xj - xi)) / (yj - yi));
      }
    xs.sort((x, y) => x - y);
    for (let i = 0; i + 1 < xs.length; i += 2) r.push([[xs[i]! * u[0] + v * n[0], xs[i]! * u[1] + v * n[1]], [xs[i + 1]! * u[0] + v * n[0], xs[i + 1]! * u[1] + v * n[1]]]);
  }
  return r;
}

// ─── La lámina, en papel ────────────────────────────────────────────────────────────────────

/** Lo que queda en el papel, en mm: líneas, círculos, rellenos y textos. */
export type PrimitivaPapel =
  | { tipo: "linea"; de?: OrigenPlano; capa: Capa; puntos: Vec2[]; cerrada?: boolean }
  | { tipo: "circulo"; de?: OrigenPlano; capa: Capa; c: Vec2; r: number }
  | { tipo: "relleno"; de?: OrigenPlano; capa: Capa; anillos: Vec2[][] }
  | TextoPlano;

export interface GrupoPapel {
  /** El recorte de una ventana, mm: [x, y, ancho, alto]; null, la hoja. */
  recorte: [number, number, number, number] | null;
  primitivas: PrimitivaPapel[];
}

/** Las primitivas de un dibujo ya resueltas (cotas y rayados, en líneas) y llevadas al papel. */
function resolver(ps: readonly Primitiva[], k: number, a: (p: Vec2) => Vec2): PrimitivaPapel[] {
  const r: PrimitivaPapel[] = [];
  for (const p of ps) {
    switch (p.tipo) {
      case "linea":
        r.push({ ...p, puntos: p.puntos.map(a) });
        break;
      case "circulo":
        r.push({ ...p, c: a(p.c), r: p.r / k });
        break;
      case "relleno":
        r.push({ ...p, anillos: p.anillos.map((x) => x.map(a)) });
        break;
      case "rayado":
        for (const s of rectasRayado(p.anillos, p.angulo, p.paso * k)) r.push({ tipo: "linea", capa: p.capa, puntos: s.map(a) });
        break;
      case "texto":
        r.push({ ...p, p: a(p.p) });
        break;
      case "cota": {
        const c = partesCota(p, k);
        const de = p.de ? { de: p.de } : {};
        for (const l of c.lineas) r.push({ tipo: "linea", capa: p.capa, puntos: l.map(a), ...de });
        r.push({ ...c.texto, p: a(c.texto.p), ...de });
      }
    }
  }
  return r;
}

/** De metros del dibujo de una ventana a mm de su lámina. */
export function aPapel(v: Ventana): (p: Vec2) => Vec2 {
  const k = mPorMm(v.dibujo.escala);
  const [cx, cy] = [v.rect[0] + v.rect[2] / 2, v.rect[1] + v.rect[3] / 2];
  return (p) => [cx + (p[0] - v.centro[0]) / k, cy + (p[1] - v.centro[1]) / k];
}

/** La lámina entera en mm: primero sus ventanas, recortadas, y luego lo de la hoja. */
export function enPapel(l: Lamina): GrupoPapel[] {
  return [...l.ventanas.map((v): GrupoPapel => ({ recorte: v.rect, primitivas: resolver(v.dibujo.primitivas, mPorMm(v.dibujo.escala), aPapel(v)) })), { recorte: null, primitivas: resolver(l.papel, 1, (p) => p) }];
}

/** La caja de unos puntos. */
export function cajaDe(ps: Iterable<Vec2>): Caja {
  const c: Caja = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of ps) {
    c[0] = Math.min(c[0], x);
    c[1] = Math.min(c[1], y);
    c[2] = Math.max(c[2], x);
    c[3] = Math.max(c[3], y);
  }
  return c;
}

/** La caja de unas primitivas, con sus textos (`k`, unidades por mm). */
export function cajaPrimitivas(ps: readonly Primitiva[], k: number): Caja {
  const q: Vec2[] = [];
  for (const p of ps) {
    if (p.tipo === "linea") q.push(...p.puntos);
    else if (p.tipo === "circulo") q.push([p.c[0] - p.r, p.c[1] - p.r], [p.c[0] + p.r, p.c[1] + p.r]);
    else if (p.tipo === "texto") q.push(...esquinasTexto(p, k));
    else if (p.tipo === "cota") {
      const c = partesCota(p, k);
      q.push(...c.lineas.flat(), ...esquinasTexto(c.texto, k));
    } else q.push(...p.anillos.flat());
  }
  return cajaDe(q);
}

/** Los trozos de una polilínea que quedan fuera de unos polígonos. */
export function fueraDe(puntos: readonly Vec2[], cerrada: boolean, poligonos: readonly (readonly Vec2[])[], dentro: (q: Vec2) => boolean): Vec2[][] {
  const r: Vec2[][] = [];
  const n = puntos.length;
  for (let i = 0; i < (cerrada ? n : n - 1); i++) {
    for (const [a, b] of trozosSegmento(puntos[i]!, puntos[(i + 1) % n]!, poligonos, (q) => !dentro(q))) {
      const u = r[r.length - 1];
      const z = u?.[u.length - 1];
      if (z && Math.hypot(z[0] - a[0], z[1] - a[1]) < 1e-9) u!.push(b);
      else r.push([a, b]);
    }
  }
  // Un anillo que empezaba a mitad de un trozo
  const [p, z] = [r[0], r[r.length - 1]];
  if (cerrada && r.length > 1 && p && z && p !== z && Math.hypot(p[0]![0] - z[z.length - 1]![0], p[0]![1] - z[z.length - 1]![1]) < 1e-9) {
    r.pop();
    r[0] = [...z, ...p.slice(1)];
  }
  return r;
}
