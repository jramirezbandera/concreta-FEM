/**
 * El 3D sólido del modelo físico (I3, `docs/fem3d/interfaz.md` §6 y §16): cada pieza con su sección
 * extruida, como caras planas convexas con la normal hacia fuera, sus aristas y el objeto físico de
 * cada triángulo.
 *
 * Convenio de cotas, el del alzado de I2: la cota de una planta es la cara superior de su forjado.
 * - Losa: su región (contorno menos huecos) de c − e a c. Un reticular, maciza menos sus casetones:
 *   una retícula a su intereje, centrada en la losa y recortada por sus bordes, sus ábacos y las
 *   huellas de pilares, vigas y muros (su sitio es ilustrativo: el cálculo usa multiplicadores, D3).
 *   No lleva un zuncho que no esté en el modelo: un borde sin viga se ve abierto. Con un casetón
 *   que se queda en obra (todos menos el recuperable), su cara inferior aparte (`casetones`), que no cuenta en el volumen.
 *   Sin la huella de las vigas rectangulares de hormigón de su planta, que se hormigonan con ella:
 *   bajo una viga de menos canto que la losa, sólo lo que queda debajo.
 * - Paño: sus viguetas, las del compilador (C4-a), con su sección y la cara superior en c, y macizo
 *   del canto de la vigueta lo que no cae en la banda de un intereje de ninguna (junto a una viga
 *   o un muro paralelos, donde el compilador no pone vigueta, o el sobrante del ancho). Sin
 *   compilar, una placa del canto de la vigueta (y una nota). De chapa colaborante, la losa con su cara
 *   de abajo grecada en la dirección de los nervios (`lineaChapa`), que se pinta de acero.
 * - Viga: su sección a lo largo de cada tramo, con la cara superior en c y los tramos rectos unidos
 *   a inglete, también los de dos vigas que acaban en el mismo punto. Las rectangulares de hormigón
 *   van enteras bajo una losa (es la losa la que se recorta por su huella: una viga plana se ve
 *   entera); bajo un paño, y las demás bajo una losa o un paño, sólo lo que queda bajo su cara
 *   inferior (C2-g): las rectangulares, por la parte de su huella que cubre el paño o la losa (como
 *   el peso de A3); las demás, por su eje.
 * - Pilar: la huella de su sección (la de cada tramo, con su giro) de la cota de su base a la de su
 *   cabeza, menos lo que ocupa la losa o el paño de su cabeza (por su huella) y hasta la cara de abajo
 *   de las vigas rectangulares de hormigón que le llegan: son ellas las que pasan por el nudo. Si no,
 *   sus caras coincidirían con las de la viga y se verían las dos, a rayas.
 * - Muro: el eje con su espesor (a inglete en los quiebros), de forjado a forjado, sin sus huecos y
 *   menos la losa y las vigas de la cabeza de cada tramo, como un pilar.
 * - Bajo una losa inclinada, la cabeza de un pilar o de un muro sigue lo que tiene encima en cada
 *   punto: la cara de abajo de la viga o de la losa, o el plano de la cubierta (`prismasInclinados`).
 * - Apoyo: un símbolo (una pirámide invertida de 0,3 m), no una zapata.
 *
 * Las secciones se dibujan con su área: la circular, como un polígono de 32 lados de la misma área;
 * el perfil en I, con el alma ensanchada para que dé el A del catálogo (sin los acuerdos). Una
 * `general` con b y h es un rectángulo b×h; sin ellos, una barra fina de 5 cm marcada «sin forma».
 *
 * Cómo: cada prisma vertical sale de una descomposición en trapecios de su huella con las regiones
 * de las losas de la planta como capas (`descomponer`), y cada celda lleva sus intervalos de cota;
 * las paredes entre celdas son la diferencia de sus intervalos. Así la superficie es cerrada, sin
 * caras dentro (salvo donde se tocan prismas distintos de un reticular) y su volumen es exacto. Las
 * aristas son las de la unión de las caras de cada pieza: los bordes de cada plano que no cubre otra
 * cara del mismo plano, menos los quiebros de menos de 30° (los lados de un círculo).
 *
 * Coordenadas en Float32 respecto a `origen` (el del alámbrico), Z hacia arriba.
 *
 * Puro: sin IO.
 */
import { aparejo } from "../agente/render/aparejo.ts";
import { contornoDibujo, geometriaZapata, idZapata } from "../editor/zapatas.ts";
import type { VigaCimentacion, Zapata, ZapataCombinada } from "../comprobaciones/armado.ts";
import { geometriaCombinada, idCombinada } from "../editor/combinadas.ts";
import { dibujoEncepado, idEncepado, type Encepado, type EncepadosDibujo } from "../editor/encepados.ts";
import { dibujosCorridos, idEncepadoCorrido } from "../editor/encepadosCorridos.ts";
import { CANTO_PROVISIONAL as CANTO_PROVISIONAL_CORRIDA, contornoCorrida, cortesCorridas, idZapataCorrida, muroCimentado, type ZapataCorrida } from "../editor/zapatasCorridas.ts";
import { CANTO_PROVISIONAL, idVigaCimentacion, vigasCimentacionDibujo } from "../editor/vigasCimentacion.ts";
import { resolverAbacos, reticulaCasetones } from "../compilador/abacos.ts";
import { ejesBarra, puntosBarra } from "../compilador/barras.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import { cantoDePano, resolverViguetas } from "../compilador/vigueta.ts";
import { desnivelesVigasFisico, vigasBajoForjado } from "../compilador/desniveles.ts";
import { dibujoRampa } from "../compilador/dibujoRampa.ts";
import { cotaPlano, inclinacionFisico, type InclinacionFisico } from "../compilador/inclinacion.ts";
import type { Mapeo } from "../compilador/mapeo.ts";
import { fichaDeChapa, lineaChapa } from "../secciones/chapas.ts";
import { puntoEnRegion, trozosSegmento } from "../compilador/poligonos.ts";
import { distanciaARegion } from "../compilador/topologia.ts";
import { volumenesEscalera } from "../compilador/plantaEscalera.ts";
import { ejeSeccion, type PilarFijo } from "../compilador/puntoFijo.ts";
import type { FichaChapa, Material, ModeloFisico, Seccion, Vec2, Viga } from "../compilador/fisico.ts";
import type { ModeloAnalitico } from "../motor/modelo.ts";

export type Vec3 = [number, number, number];

/** Cara plana y convexa, con sus vértices en sentido antihorario visto desde fuera. */
export interface Cara {
  p: Vec3[];
  /** La chapa de un forjado colaborante: se pinta de acero, sea cual sea el color de su forjado. */
  chapa?: true;
}

export const TIPOS_SOLIDO = ["pilar", "viga", "barra", "losa", "pano", "muro", "escalera", "apoyo", "zapata"] as const;
export type TipoSolido = (typeof TIPOS_SOLIDO)[number];
export type MaterialSolido = Material["tipo"];

/** Una cota en cada punto de la planta: lineal en la franja en la que se usa. */
type Cota = (x: number, y: number) => number;

/** El sitio de otra viga que cruza una (la huella, convexa, y sus caras de abajo y de arriba): dentro, no lleva aristas. */
export interface NudoViga {
  huella: readonly Vec2[];
  z0: Cota;
  z1: Cota;
}

/** Una pieza física en una planta (un tramo de pilar o de muro, la de su cabeza). */
export interface PiezaSolida {
  id: string;
  tipo: TipoSolido;
  /** Índice de la planta. */
  planta: number;
  material: MaterialSolido | null;
  seccion: string | null;
  caras: Cara[];
  /** Sección sin forma conocida (una `general` sin b ni h): dibujada como barra fina. */
  sinForma?: true;
  /**
   * Líneas que se dibujan con las aristas sin serlo: en la cara superior de un reticular, los ejes de
   * sus nervios y el contorno de sus ábacos, que desde arriba quedan bajo la capa (como las rayas de
   * las viguetas de un paño). No son geometría: no cuentan en el volumen.
   */
  marcas?: [Vec3, Vec3][];
  /** La cara inferior de los casetones perdidos de un reticular: se pinta con su color y no cuenta en el volumen. */
  casetones?: Cara[];
  /** De una viga: los sitios de las que la cruzan, donde no lleva aristas. */
  nudos?: NudoViga[];
}

/** Lo que el sólido necesita de la compilación: las viguetas de los paños. */
export type CompiladoSolido = { modelo: Pick<ModeloAnalitico, "nudos" | "barras">; mapeo: Pick<Mapeo, "panos" | "piezas"> & Partial<Pick<Mapeo, "barras">> };

export interface Solido {
  origen: [number, number, number];
  /** x, y, z de los tres vértices de cada triángulo, respecto al origen, en sentido antihorario visto desde fuera. */
  triangulos: Float32Array;
  /** Índice en `objetos` y planta de cada triángulo. */
  objeto: Uint32Array;
  planta: Uint16Array;
  /** 1 en los triángulos de un casetón perdido (de su losa) y 2 en los de la chapa de un forjado colaborante, que se pintan con su color. */
  caseton: Uint8Array;
  /** Las aristas (dos extremos), con su objeto y su planta. */
  aristas: Float32Array;
  objetoArista: Uint32Array;
  plantaArista: Uint16Array;
  /**
   * Las hiladas y las juntas de los muros de fábrica, sobre sus caras, como las aristas (dos extremos, su
   * objeto y su planta). Aparte de ellas: son un símbolo (`aparejo.ts`), se pintan más tenues y no enganchan.
   */
  juntas: Float32Array;
  objetoJunta: Uint32Array;
  plantaJunta: Uint16Array;
  objetos: { id: string; tipo: TipoSolido; material: MaterialSolido | null; seccion: string | null }[];
  plantas: string[];
  /** Caja de lo dibujado, en coordenadas del modelo: [xmin, ymin, zmin, xmax, ymax, zmax]. */
  caja: [number, number, number, number, number, number];
  notas: string[];
}

// La forma de las secciones, común con la planta (`src/secciones/forma.ts`)
export { formaSeccion, LADOS_CIRCULO, LADO_SIN_FORMA } from "../secciones/forma.ts";
import { formaSeccion, LADO_SIN_FORMA } from "../secciones/forma.ts";
/** Un quiebro de menos de este ángulo entre dos caras no es arista (los lados de un círculo). */
const SENO_SUAVE = Math.cos((30 * Math.PI) / 180);
const EPS = 1e-9;

// ─── Intervalos de cota ─────────────────────────────────────────────────────────────────────────

type Iv = [number, number][];

function normalizarIv(iv: Iv): Iv {
  const a = iv.filter(([x, y]) => y - x > EPS).sort((p, q) => p[0] - q[0]);
  const r: Iv = [];
  for (const [x, y] of a) {
    const u = r[r.length - 1];
    if (u && x <= u[1] + EPS) u[1] = Math.max(u[1], y);
    else r.push([x, y]);
  }
  return r;
}

function restarIv(a: Iv, b: Iv): Iv {
  let r = a.map((x) => [...x] as [number, number]);
  for (const [b0, b1] of b) {
    const s: Iv = [];
    for (const [x, y] of r) {
      if (b1 <= x + EPS || b0 >= y - EPS) s.push([x, y]);
      else {
        if (b0 > x + EPS) s.push([x, b0]);
        if (b1 < y - EPS) s.push([b1, y]);
      }
    }
    r = s;
  }
  return r;
}

// ─── Descomposición en trapecios ────────────────────────────────────────────────────────────────

/** Una franja de una columna: entre dos aristas, con sus y en los dos lados (inferior, superior). */
export interface Franja {
  a0: number;
  a1: number;
  b0: number;
  b1: number;
  /** Dentro de la huella P (par-impar). */
  enP: boolean;
  /** Dentro de cada capa (par-impar). */
  capas: boolean[];
}

export interface Columna {
  xa: number;
  xb: number;
  /** Las franjas no degeneradas, de abajo arriba. */
  franjas: Franja[];
}

interface AristaL {
  xl: number;
  yl: number;
  xr: number;
  yr: number;
  capa: number;
}

/** Pendiente (|Δx|/|Δy| en los ejes de la descomposición) por debajo de la cual un lado se dibuja perpendicular a d. */
const VERTICAL = 1e-6;

const yEn = (e: AristaL, x: number): number => (x <= e.xl ? e.yl : x >= e.xr ? e.yr : e.yl + ((x - e.xl) * (e.yr - e.yl)) / (e.xr - e.xl));

/**
 * Descompone la huella P (anillos, par-impar) en trapecios, en el sistema (x, y) con x según `d`
 * (unitario) e y a su izquierda: columnas entre las abscisas de los vértices de P y de las capas,
 * de sus cruces y de los `cortes`; en cada una, las franjas entre aristas, con si están dentro de P
 * y de cada capa. Sirve igual para un polígono no convexo y para una región con huecos.
 */
export function descomponer(P: readonly (readonly Vec2[])[], capas: readonly (readonly (readonly Vec2[])[])[], d: Vec2, cortes: readonly number[] = []): Columna[] {
  const n: Vec2 = [-d[1], d[0]];
  const loc = (p: Vec2): Vec2 => [p[0] * d[0] + p[1] * d[1], p[0] * n[0] + p[1] * n[1]];
  const aristas: AristaL[] = [];
  const caja = [Infinity, Infinity, -Infinity, -Infinity];
  const poner = (anillos: readonly (readonly Vec2[])[], capa: number) => {
    for (const r of anillos) {
      const q = r.map(loc);
      // Un lado casi perpendicular a d (a menos de VERTICAL rad: un ábaco redondeado al µm, un borde
      // perpendicular a la dirección tomada de una viga) se endereza moviendo su segundo vértice. Si no,
      // cruza en un nanómetro de x medio metro de y, su cruce con el borde se pierde al fundir las
      // abscisas a EPS y la franja torcida deja una pared fuera de la losa
      // Desde un vértice al que no llega un lado casi perpendicular, para no mover uno ya usado
      const N = q.length;
      const casi = (a: Vec2, b: Vec2) => b[0] !== a[0] && Math.abs(b[0] - a[0]) <= VERTICAL * Math.abs(b[1] - a[1]);
      const s = q.findIndex((b, i) => !casi(q[(i + N - 1) % N]!, b));
      if (s >= 0)
        for (let k = 0; k < N - 1; k++) {
          const [a, j] = [q[(s + k) % N]!, (s + k + 1) % N];
          if (casi(a, q[j]!)) q[j] = [a[0], q[j]![1]];
        }
      for (let i = 0; i < q.length; i++) {
        const [a, b] = [q[i]!, q[(i + 1) % q.length]!];
        if (Math.abs(a[0] - b[0]) <= EPS && Math.abs(a[1] - b[1]) <= EPS) continue;
        const [l, r2] = a[0] <= b[0] ? [a, b] : [b, a];
        aristas.push({ xl: l[0], yl: l[1], xr: r2[0], yr: r2[1], capa });
        if (capa < 0) {
          caja[0] = Math.min(caja[0]!, l[0]);
          caja[2] = Math.max(caja[2]!, r2[0]);
          caja[1] = Math.min(caja[1]!, l[1], r2[1]);
          caja[3] = Math.max(caja[3]!, l[1], r2[1]);
        }
      }
    }
  };
  poner(P, -1);
  if (!Number.isFinite(caja[0])) return [];
  const [xmin, xmax] = [caja[0]!, caja[2]!];
  capas.forEach((c, k) => poner(c, k));
  // Sólo las aristas de las capas que pasan por las abscisas de P (también las de debajo: cuentan para la paridad)
  const utiles = aristas.filter((e) => e.capa < 0 || (e.xr >= xmin - EPS && e.xl <= xmax + EPS));
  const xs: number[] = [xmin, xmax];
  for (const e of utiles) for (const x of [e.xl, e.xr]) if (x > xmin && x < xmax) xs.push(x);
  for (const x of cortes) if (x > xmin && x < xmax) xs.push(x);
  // Cruces entre aristas: por orden de su menor y en las abscisas de P, sólo las que se solapan en y
  const rango = utiles.map((e) => {
    const [x0, x1] = [Math.max(e.xl, xmin), Math.min(e.xr, xmax)];
    const [y0, y1] = [yEn(e, x0), yEn(e, x1)];
    return { e, lo: Math.min(y0, y1) - EPS, hi: Math.max(y0, y1) + EPS };
  });
  rango.sort((a, b) => a.lo - b.lo);
  for (let i = 0; i < rango.length; i++) {
    const { e: a, hi } = rango[i]!;
    for (let j = i + 1; j < rango.length && rango[j]!.lo <= hi; j++) {
      const b = rango[j]!.e;
      if (a.capa === b.capa && a.capa < 0) continue;
      if (b.xl > a.xr || a.xl > b.xr) continue;
      const [rx, ry, sx, sy] = [a.xr - a.xl, a.yr - a.yl, b.xr - b.xl, b.yr - b.yl];
      const den = rx * sy - ry * sx;
      if (Math.abs(den) < 1e-14) continue;
      const [qx, qy] = [b.xl - a.xl, b.yl - a.yl];
      const t = (qx * sy - qy * sx) / den;
      const u = (qx * ry - qy * rx) / den;
      if (t <= 0 || t >= 1 || u < 0 || u > 1) continue;
      const x = a.xl + t * rx;
      if (x > xmin && x < xmax) xs.push(x);
    }
  }
  xs.sort((p, q) => p - q);
  const cols: number[] = [];
  for (const x of xs) if (!cols.length || x - cols[cols.length - 1]! > EPS) cols.push(x);
  const r: Columna[] = [];
  for (let c = 1; c < cols.length; c++) {
    const [xa, xb] = [cols[c - 1]!, cols[c]!];
    const xm = (xa + xb) / 2;
    const en = utiles.filter((e) => e.xl < xm && e.xr > xm);
    const ys = en.map((e) => ({ e, a: yEn(e, xa), b: yEn(e, xb), m: yEn(e, xm) })).sort((p, q) => p.m - q.m || p.a - q.a || p.b - q.b);
    let enP = false;
    const dentro = capas.map(() => false);
    const franjas: Franja[] = [];
    for (let i = 0; i < ys.length - 1; i++) {
      const e = ys[i]!.e;
      if (e.capa < 0) enP = !enP;
      else dentro[e.capa] = !dentro[e.capa];
      const [lo, hi] = [ys[i]!, ys[i + 1]!];
      if (hi.a - lo.a <= EPS && hi.b - lo.b <= EPS) continue;
      franjas.push({ a0: lo.a, a1: hi.a, b0: lo.b, b1: hi.b, enP, capas: [...dentro] });
    }
    r.push({ xa, xb, franjas });
  }
  return r;
}

/**
 * Las caras de los prismas verticales de una descomposición: cada franja de P con sus intervalos de
 * cota (`iv`); tapas arriba y abajo de cada intervalo y paredes donde el vecino no tiene esa cota.
 */
export function prismas(cols: readonly Columna[], d: Vec2, iv: (f: Franja, col: Columna) => Iv, caras: Cara[]): void {
  const n: Vec2 = [-d[1], d[0]];
  const g = (x: number, y: number, z: number): Vec3 => [x * d[0] + y * n[0], x * d[1] + y * n[1], z];
  const pared = (ax: number, ay: number, bx: number, by: number, I: Iv) => {
    if (Math.abs(ax - bx) <= EPS && Math.abs(ay - by) <= EPS) return;
    for (const [z0, z1] of I) caras.push({ p: [g(ax, ay, z0), g(bx, by, z0), g(bx, by, z1), g(ax, ay, z1)] });
  };
  let previa: { col: Columna; ivs: Iv[] } | null = null;
  const lateral = (x: number, L: { col: Columna; ivs: Iv[] } | null, R: { col: Columna; ivs: Iv[] } | null) => {
    const ys: number[] = [];
    L?.col.franjas.forEach((f, j) => L.ivs[j]!.length && ys.push(f.b0, f.b1));
    R?.col.franjas.forEach((f, j) => R.ivs[j]!.length && ys.push(f.a0, f.a1));
    ys.sort((p, q) => p - q);
    const u: number[] = [];
    for (const y of ys) if (!u.length || y - u[u.length - 1]! > EPS) u.push(y);
    const buscar = (s: { col: Columna; ivs: Iv[] } | null, m: number, lado: "a" | "b"): Iv => {
      if (!s) return [];
      const j = s.col.franjas.findIndex((f) => (lado === "a" ? f.a0 <= m && m <= f.a1 : f.b0 <= m && m <= f.b1));
      return j < 0 ? [] : s.ivs[j]!;
    };
    for (let k = 1; k < u.length; k++) {
      const [y0, y1] = [u[k - 1]!, u[k]!];
      const m = (y0 + y1) / 2;
      const [il, ir] = [buscar(L, m, "b"), buscar(R, m, "a")];
      pared(x, y0, x, y1, restarIv(il, ir));
      pared(x, y1, x, y0, restarIv(ir, il));
    }
  };
  for (const col of cols) {
    const ivs = col.franjas.map((f) => (f.enP ? normalizarIv(iv(f, col)) : []));
    const { xa, xb } = col;
    col.franjas.forEach((f, j) => {
      const I = ivs[j]!;
      if (!I.length) return;
      const plano: [number, number][] = [[xa, f.a0], [xb, f.b0]];
      if (f.b1 - f.b0 > EPS) plano.push([xb, f.b1]);
      if (f.a1 - f.a0 > EPS) plano.push([xa, f.a1]);
      if (plano.length >= 3)
        for (const [z0, z1] of I) {
          caras.push({ p: plano.map(([x, y]) => g(x, y, z1)) });
          caras.push({ p: plano.map(([x, y]) => g(x, y, z0)).reverse() });
        }
      // Paredes con la franja de debajo y la de encima (o el vacío)
      pared(xa, f.a0, xb, f.b0, restarIv(I, j > 0 ? ivs[j - 1]! : []));
      pared(xb, f.b1, xa, f.a1, restarIv(I, j < ivs.length - 1 ? ivs[j + 1]! : []));
    });
    const actual = { col, ivs };
    lateral(xa, previa && Math.abs(previa.col.xb - xa) <= EPS ? previa : null, actual);
    if (previa && Math.abs(previa.col.xb - xa) > EPS) lateral(previa.col.xb, previa, null);
    previa = actual;
  }
  if (previa) lateral(previa.col.xb, previa, null);
}

/**
 * Una losa de z0 a z1 sobre chapa nervada, con los nervios según `d`: la placa de su canto, en columnas a través
 * de los nervios cortadas en los quiebros de la chapa, con la cara de abajo llevada a su línea. El primer nervio,
 * a medio paso del borde.
 */
function losaDeChapa(region: readonly (readonly Vec2[])[], d: Vec2, ficha: FichaChapa, z0: number, z1: number, caras: Cara[]): void {
  // x, a través de los nervios
  const e: Vec2 = [-d[1], d[0]];
  const xs = region[0]!.map((q) => q[0] * e[0] + q[1] * e[1]);
  const x0 = Math.min(...xs);
  const linea = lineaChapa(ficha, 1000 * (Math.max(...xs) - x0)).map(([x, z]): Vec2 => [x0 + x / 1000, z / 1000]);
  const alto = (x: number): number => {
    let [i, j] = [0, linea.length - 1];
    while (j - i > 1) {
      const m = (i + j) >> 1;
      if (linea[m]![0] <= x) i = m;
      else j = m;
    }
    const [a, b] = [linea[i]!, linea[j]!];
    return b[0] - a[0] > EPS ? a[1] + ((b[1] - a[1]) * Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0])))) : a[1];
  };
  const placa: Cara[] = [];
  prismas(descomponer(region, [], e, linea.map((q) => q[0])), e, () => [[z0, z1]], placa);
  for (const { p } of placa) {
    const chapa = p.every((q) => q[2] === z0);
    caras.push({ p: p.map((q): Vec3 => (q[2] === z0 ? [q[0], q[1], z0 + alto(q[0] * e[0] + q[1] * e[1])] : q)), ...(chapa ? { chapa: true as const } : {}) });
  }
}

// ─── Secciones ──────────────────────────────────────────────────────────────────────────────────

/** Una sección con forma de prisma en planta (rectangular o general con b y h, o sin forma). */
const esRectangular = (s: Seccion) => s.forma === "rectangular" || s.forma === "general";

/** Recorta un polígono a la banda u ∈ [u0, u1] (Sutherland–Hodgman con dos semiplanos). */
export function recortarBanda(S: readonly Vec2[], u0: number, u1: number): Vec2[] {
  const corte = (P: Vec2[], dentro: (q: Vec2) => boolean, u: number): Vec2[] => {
    const r: Vec2[] = [];
    for (let i = 0; i < P.length; i++) {
      const [a, b] = [P[i]!, P[(i + 1) % P.length]!];
      const [ia, ib] = [dentro(a), dentro(b)];
      if (ia) r.push(a);
      if (ia !== ib) {
        const t = (u - a[1]) / (b[1] - a[1]);
        r.push([a[0] + t * (b[0] - a[0]), u]);
      }
    }
    return r;
  };
  let P = corte([...S], (q) => q[1] >= u0, u0);
  if (P.length >= 3) P = corte(P, (q) => q[1] <= u1, u1);
  return P.length >= 3 ? P : [];
}

const areaConSigno = (p: readonly Vec2[]) => p.reduce((s, a, i) => s + a[0] * p[(i + 1) % p.length]![1] - p[(i + 1) % p.length]![0] * a[1], 0) / 2;

/**
 * Las caras de una barra horizontal de sección S (antihoraria en (v, u), con u ≤ 0 y la cara
 * superior en u = 0) a lo largo de A + s·d, s ∈ [0, L], a la cota zc: por tramos de s, cada uno con
 * la sección recortada a u ≤ techo (0 entero); tapas en los extremos y donde cambia el techo.
 */
function barrido(S: readonly Vec2[], A: Vec2, d: Vec2, zc: number, tramos: readonly { s0: number; s1: number; techo: number }[], caras: Cara[], hueco?: readonly Vec2[]): void {
  const n: Vec2 = [-d[1], d[0]];
  const g = (s: number, v: number, u: number): Vec3 => [A[0] + s * d[0] + v * n[0], A[1] + s * d[1] + v * n[1], zc + u];
  const tapa = (s: number, Q: Vec2[], fuera: boolean, Qh: Vec2[] = []) => {
    if (Q.length < 3 || Math.abs(areaConSigno(Q)) <= EPS * EPS) return;
    for (const col of descomponer(Qh.length >= 3 ? [Q, Qh] : [Q], [], [1, 0]))
      for (const f of col.franjas) {
        if (!f.enP) continue;
        const pl: Vec2[] = [[col.xa, f.a0], [col.xb, f.b0]];
        if (f.b1 - f.b0 > EPS) pl.push([col.xb, f.b1]);
        if (f.a1 - f.a0 > EPS) pl.push([col.xa, f.a1]);
        if (pl.length < 3) continue;
        const p = pl.map(([v, u]) => g(s, v, u));
        caras.push({ p: fuera ? p : p.reverse() });
      }
  };
  const vivos = tramos.filter((t) => t.s1 - t.s0 > EPS);
  vivos.forEach((t, i) => {
    // El contorno y, en una sección hueca, el de su hueco (horario: sus caras miran hacia dentro)
    for (const R of hueco ? [S, hueco] : [S]) {
      const Q = t.techo >= 0 ? [...R] : recortarBanda(R, -Infinity, t.techo);
      if (Q.length >= 3)
        for (let k = 0; k < Q.length; k++) {
          const [p, q] = [Q[k]!, Q[(k + 1) % Q.length]!];
          if (Math.abs(p[0] - q[0]) <= EPS && Math.abs(p[1] - q[1]) <= EPS) continue;
          caras.push({ p: [g(t.s0, p[0], p[1]), g(t.s0, q[0], q[1]), g(t.s1, q[0], q[1]), g(t.s1, p[0], p[1])] });
        }
    }
    // Tapas: lo de este tramo que no tiene el de al lado (las secciones son S hasta su techo)
    const tA = i > 0 ? vivos[i - 1]!.techo : -Infinity;
    const tB = i < vivos.length - 1 ? vivos[i + 1]!.techo : -Infinity;
    const [uA, uB, u1] = [tA, tB, Math.min(0, t.techo)];
    if (t.techo > tA) tapa(t.s0, recortarBanda(S, uA, u1), false, hueco ? recortarBanda(hueco, uA, u1) : []);
    if (t.techo > tB) tapa(t.s1, recortarBanda(S, uB, u1), true, hueco ? recortarBanda(hueco, uB, u1) : []);
  });
}

/**
 * Las caras de una barra en el espacio (fase BN) de sección S (antihoraria en (v, u), centrada) de A a
 * B: v según su y local, u según su z local (`ejesBarra`). Las tapas, descompuestas en caras convexas.
 */
export function barridoEspacio(S: readonly Vec2[], A: readonly number[], B: readonly number[], ey: readonly number[], ez: readonly number[], caras: Cara[], hueco?: readonly Vec2[]): void {
  const g = (P: readonly number[], v: number, u: number): Vec3 => [P[0]! + v * ey[0]! + u * ez[0]!, P[1]! + v * ey[1]! + u * ez[1]!, P[2]! + v * ey[2]! + u * ez[2]!];
  for (const R of hueco ? [S, hueco] : [S])
    for (let k = 0; k < R.length; k++) {
      const [p, q] = [R[k]!, R[(k + 1) % R.length]!];
      if (Math.abs(p[0] - q[0]) <= EPS && Math.abs(p[1] - q[1]) <= EPS) continue;
      caras.push({ p: [g(A, p[0], p[1]), g(A, q[0], q[1]), g(B, q[0], q[1]), g(B, p[0], p[1])] });
    }
  for (const col of descomponer(hueco ? [S, hueco] : [S], [], [1, 0]))
    for (const f of col.franjas) {
      if (!f.enP) continue;
      const pl: Vec2[] = [[col.xa, f.a0], [col.xb, f.b0]];
      if (f.b1 - f.b0 > EPS) pl.push([col.xb, f.b1]);
      if (f.a1 - f.a0 > EPS) pl.push([col.xa, f.a1]);
      if (pl.length < 3) continue;
      caras.push({ p: pl.map(([v, u]) => g(B, v, u)) });
      caras.push({ p: pl.map(([v, u]) => g(A, v, u)).reverse() });
    }
}

// ─── Geometría en planta ────────────────────────────────────────────────────────────────────────

export type Tramo = { A: Vec2; B: Vec2; L: number; d: Vec2; s0: number };

export function tramosDe(p: readonly Vec2[]): Tramo[] {
  const r: Tramo[] = [];
  let s = 0;
  for (let i = 1; i < p.length; i++) {
    const [A, B] = [p[i - 1]!, p[i]!];
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (L > EPS) r.push({ A, B, L, d: [(B[0] - A[0]) / L, (B[1] - A[1]) / L], s0: s });
    s += L;
  }
  return r;
}

/**
 * Huellas a inglete de los tramos de una polilínea de ancho b: en cada quiebro, la bisectriz (si
 * el giro es de menos de 120°; si no, a escuadra). El área de cada una es b·L. Un muro cerrado
 * (el último punto, el primero) se une también en ese punto.
 */
export function huellasInglete(t: readonly Tramo[], b: number, cerrada: boolean): Vec2[][] {
  const w = b / 2;
  const nor = (d: Vec2): Vec2 => [-d[1], d[0]];
  const inglete = (a: Tramo | undefined, c: Tramo): Vec2 => {
    const nc = nor(c.d);
    if (!a) return nc;
    const na = nor(a.d);
    const m: Vec2 = [na[0] + nc[0], na[1] + nc[1]];
    const l = Math.hypot(m[0], m[1]);
    // Un giro de más de 120° (o vuelta atrás): a escuadra
    if (l < 1 || a.d[0] * c.d[0] + a.d[1] * c.d[1] < -0.5) return nc;
    const u: Vec2 = [m[0] / l, m[1] / l];
    const k = u[0] * nc[0] + u[1] * nc[1];
    return [u[0] / k, u[1] / k];
  };
  return t.map((c, i) => {
    const prev = i > 0 ? t[i - 1] : cerrada ? t[t.length - 1] : undefined;
    const next = i < t.length - 1 ? t[i + 1] : cerrada ? t[0] : undefined;
    const mA = inglete(prev, c);
    const mBraw = next ? inglete(c, next) : nor(c.d);
    // En B, el inglete se mide con la normal de c: el mismo vector sirve para los dos lados
    const ncB = nor(c.d);
    const kB = mBraw[0] * ncB[0] + mBraw[1] * ncB[1];
    const mB: Vec2 = next && kB > 0 ? [mBraw[0] / kB, mBraw[1] / kB] : ncB;
    return [
      [c.A[0] - w * mA[0], c.A[1] - w * mA[1]],
      [c.B[0] - w * mB[0], c.B[1] - w * mB[1]],
      [c.B[0] + w * mB[0], c.B[1] + w * mB[1]],
      [c.A[0] + w * mA[0], c.A[1] + w * mA[1]],
    ] as Vec2[];
  });
}

/** Distancia a la que dos extremos de viga son el mismo punto, m. */
const JUNTA = 1e-6;

/**
 * Las huellas de las vigas de una planta (las de `huellasInglete` de cada una), unidas también entre
 * vigas: donde se encuentran justo dos extremos (de dos vigas o los dos de una), cada una se corta
 * por la recta que pasa por el punto y por el cruce del borde izquierdo de cada una con el derecho
 * de la otra, mirando las dos desde él. Así una esquina de zunchos no deja el cuarto exterior sin
 * dibujar. Con el mismo ancho es la bisectriz y el área de cada una sigue siendo b·L; con anchos
 * distintos, la suma de las dos. Como en `huellasInglete`, a menos de 60° entre ellas o alineadas se
 * quedan a escuadra, y también si el corte pasa de la mitad del tramo.
 */
export function huellasVigas(vigas: readonly { puntos: readonly Vec2[]; b: number }[]): Vec2[][][] {
  const tr = vigas.map((v) => tramosDe(v.puntos));
  const hs = vigas.map((v, i) => huellasInglete(tr[i]!, v.b, false));
  // Cada extremo, con la dirección en la que sale la viga de él
  type Extremo = { i: number; fin: boolean; O: Vec2; u: Vec2; w: number; L: number };
  const ex: Extremo[] = [];
  tr.forEach((t, i) => {
    if (!t.length) return;
    const [a, z] = [t[0]!, t[t.length - 1]!];
    const w = vigas[i]!.b / 2;
    ex.push({ i, fin: false, O: a.A, u: a.d, w, L: a.L }, { i, fin: true, O: z.B, u: [-z.d[0], -z.d[1]], w, L: z.L });
  });
  ex.sort((p, q) => p.O[0] - q.O[0] || p.O[1] - q.O[1]);
  const visto = new Uint8Array(ex.length);
  /** Sus dos esquinas en el corte, desde el punto (izquierda y derecha mirando según u), o null si el corte pasa de medio tramo. */
  const esquinas = (e: Extremo, o: Extremo): [Vec2, Vec2] | null => {
    const [n, m]: Vec2[] = [[-e.u[1], e.u[0]], [-o.u[1], o.u[0]]];
    const det = n[0]! * m[1]! - n[1]! * m[0]!;
    // X con n·X = a y m·X = b: el borde a de esta, el b de la otra
    const X = (a: number, b: number): Vec2 => [(a * m[1]! - b * n[1]!) / det, (n[0]! * b - m[0]! * a) / det];
    const [izq, der] = [X(e.w, -o.w), X(-e.w, o.w)];
    const lejos = Math.max(izq[0] * e.u[0] + izq[1] * e.u[1], der[0] * e.u[0] + der[1] * e.u[1]);
    return lejos > e.L / 2 ? null : [izq, der];
  };
  for (let p = 0; p < ex.length; p++) {
    if (visto[p]) continue;
    const grupo = [p];
    for (let q = p + 1; q < ex.length && ex[q]!.O[0] - ex[p]!.O[0] <= JUNTA; q++)
      if (!visto[q] && Math.abs(ex[q]!.O[1] - ex[p]!.O[1]) <= JUNTA) grupo.push(q);
    for (const q of grupo) visto[q] = 1;
    if (grupo.length !== 2) continue;
    const [e1, e2] = [ex[grupo[0]!]!, ex[grupo[1]!]!];
    const cruz = e1.u[0] * e2.u[1] - e1.u[1] * e2.u[0];
    if (Math.abs(cruz) < 1e-9 || e1.u[0] * e2.u[0] + e1.u[1] * e2.u[1] > 0.5) continue;
    const [c1, c2] = [esquinas(e1, e2), esquinas(e2, e1)];
    if (!c1 || !c2) continue;
    for (const [e, [izq, der]] of [[e1, c1], [e2, c2]] as const) {
      const h = hs[e.i]!;
      const P = (x: Vec2): Vec2 => [e.O[0] + x[0], e.O[1] + x[1]];
      // La huella es [A der., B der., B izq., A izq.] según su tramo; en el final, la viga sale al revés
      if (!e.fin) [h[0]![0], h[0]![3]] = [P(der), P(izq)];
      else [h[h.length - 1]![2], h[h.length - 1]![1]] = [P(der), P(izq)];
    }
  }
  return hs;
}

/** Las huellas de las vigas rectangulares del modelo por su id, unidas por planta con `huellasVigas`. */
export function huellasVigasDe(f: ModeloFisico): Map<string, Vec2[][]> {
  const seccion = new Map(f.secciones.map((s) => [s.id, s]));
  const porPlanta = new Map<string, { id: string; puntos: Vec2[]; b: number }[]>();
  for (const v of porId(f.vigas)) {
    const sec = seccion.get(v.seccion);
    const fs = sec && esRectangular(sec) ? formaSeccion(sec) : null;
    if (fs) porPlanta.set(v.planta, [...(porPlanta.get(v.planta) ?? []), { id: v.id, puntos: v.puntos as Vec2[], b: fs.b }]);
  }
  const r = new Map<string, Vec2[][]>();
  for (const vs of porPlanta.values()) huellasVigas(vs).forEach((h, i) => r.set(vs[i]!.id, h));
  return r;
}

/** Lo que tapa una pieza en una planta: losas y paños, con su región y lo que ocupan bajo la cota. */
interface Tapa {
  id: string;
  anillos: Vec2[][];
  e: number;
  /** Fase DN: el desnivel de su cara superior respecto a la cota. */
  dz: number;
  /** Un paño (las vigas rectangulares de hormigón sólo se recortan por los paños). */
  pano?: true;
  /** De viguetas de madera: no recorta las vigas. Apoya encima de ellas o, enrasado, son las viguetas las que acaban en su cara. */
  madera?: true;
}

/** Una viga rectangular de hormigón en la losa de su planta: la huella de un tramo y su canto. */
interface VigaEnLosa {
  id: string;
  huella: Vec2[];
  caja: readonly number[];
  h: number;
  /** Fase DN: el desnivel de su cara superior (el del forjado más alto que la toca). */
  dv: number;
  /** Lo que baja su cara de abajo respecto a la cota de la planta en cada punto: h − dv, o con lo que sube y se inclina su eje. */
  bajo: Cota;
  /** Si va con una rampa (LI7), a media altura: su cara de arriba, respecto a la cota de la planta. */
  rampa?: Cota;
}

function cajaAnillos(an: readonly (readonly Vec2[])[]): [number, number, number, number] {
  const c: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of an)
    for (const q of r) {
      c[0] = Math.min(c[0], q[0]);
      c[1] = Math.min(c[1], q[1]);
      c[2] = Math.max(c[2], q[0]);
      c[3] = Math.max(c[3], q[1]);
    }
  return c;
}
const tocan = (a: readonly number[], b: readonly number[]) => a[0]! <= b[2]! + EPS && b[0]! <= a[2]! + EPS && a[1]! <= b[3]! + EPS && b[1]! <= a[3]! + EPS;

/** Cos y sen de un ángulo en grados, exactos en los múltiplos de 90°. */
function cosSen(grados: number): Vec2 {
  const g = ((grados % 360) + 360) % 360;
  const q = g / 90;
  return Number.isInteger(q) ? (([[1, 0], [0, 1], [-1, 0], [0, -1]] as const)[q] as Vec2) : [Math.cos((g * Math.PI) / 180), Math.sin((g * Math.PI) / 180)];
}

/** El intervalo de la recta A + s·d dentro de un polígono convexo, o null. */
function dentroDe(A: Vec2, d: Vec2, P: readonly Vec2[]): [number, number] | null {
  let area = 0;
  P.forEach((a, i) => {
    const b = P[(i + 1) % P.length]!;
    area += a[0] * b[1] - a[1] * b[0];
  });
  const g = area < 0 ? -1 : 1;
  let [s0, s1] = [-Infinity, Infinity];
  for (let i = 0; i < P.length; i++) {
    const [a, b] = [P[i]!, P[(i + 1) % P.length]!];
    const [nx, ny] = [-(b[1] - a[1]) * g, (b[0] - a[0]) * g]; // hacia dentro
    const v0 = nx * (A[0] - a[0]) + ny * (A[1] - a[1]);
    const v = nx * d[0] + ny * d[1];
    if (Math.abs(v) < 1e-12) {
      if (v0 < 0) return null;
    } else if (v > 0) s0 = Math.max(s0, -v0 / v);
    else s1 = Math.min(s1, -v0 / v);
  }
  return s1 - s0 > EPS ? [s0, s1] : null;
}

/** ¿Está q dentro de los anillos (par-impar)? */
function dentroAnillos(q: Vec2, an: readonly (readonly Vec2[])[]): boolean {
  let c = false;
  for (const p of an)
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [a, b] = [p[i]!, p[j]!];
      if (a[1] > q[1] !== b[1] > q[1] && q[0] < ((b[0] - a[0]) * (q[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
    }
  return c;
}

/**
 * La huella en planta de un tramo de pilar con el polígono de su sección: el canto h según ez (girado
 * `giro` desde +X) y el ancho b según ey = ez × X (cabecera de `fisico.ts`), centrada en su eje (con
 * un punto fijo, el centro de la sección `sec` del tramo, PF).
 */
export function huellaPilarSolido(p: PilarFijo, poligono: readonly Vec2[], sec?: Seccion): Vec2[] {
  const [c, s] = cosSen(p.giro ?? 0);
  const ez: Vec2 = [c, s];
  const ey: Vec2 = [s, -c];
  const [x, y] = ejeSeccion(p, sec);
  return poligono.map(([v, u]) => [x + v * ey[0] + u * ez[0], y + v * ey[1] + u * ez[1]] as Vec2);
}

// ─── Piezas ─────────────────────────────────────────────────────────────────────────────────────

/** Alto (m) de la pirámide de un apoyo y de la cuña de un apoyo lineal; su base, la mitad de ancha a cada lado. */
export const LADO_APOYO_3D = 0.3;

/**
 * Lo que baja la cara inferior de la losa de una planta en un punto (también en su borde) bajo la cota:
 * su espesor menos su desnivel (fase DN), para dibujar un apoyo bajo ella; 0 si no cae en ninguna.
 */
export function espesorLosaEn(f: ModeloFisico, planta: string, q: Vec2): number {
  for (const l of porId(f.losas)) {
    if (l.planta !== planta) continue;
    const r = { contorno: l.contorno, huecos: l.huecos ?? [] };
    if (puntoEnRegion(q, r) || distanciaARegion(q, r) <= 1e-6) return l.espesor - (l.desnivel ?? 0);
  }
  return 0;
}

/**
 * Cuña de un tramo de apoyo lineal: la arista en A–B a la cota z y la base, de ancho 2w, h por
 * debajo. Superficie cerrada, con la normal hacia fuera; su volumen, w·h·|AB|.
 */
export function cuna(A: Vec2, B: Vec2, z: number, w: number, h: number): Cara[] {
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
  const n: Vec2 = [(-(B[1] - A[1]) / L) * w, ((B[0] - A[0]) / L) * w];
  const a: Vec3 = [A[0], A[1], z];
  const b: Vec3 = [B[0], B[1], z];
  const [aM, aN]: [Vec3, Vec3] = [[A[0] + n[0], A[1] + n[1], z - h], [A[0] - n[0], A[1] - n[1], z - h]];
  const [bM, bN]: [Vec3, Vec3] = [[B[0] + n[0], B[1] + n[1], z - h], [B[0] - n[0], B[1] - n[1], z - h]];
  return [{ p: [aM, bM, bN, aN] }, { p: [a, b, bM, aM] }, { p: [b, a, aN, bN] }, { p: [a, aM, aN] }, { p: [b, bN, bM] }];
}

const porId = <T extends { id: string }>(xs: readonly T[] | undefined): T[] => [...(xs ?? [])].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/** `casetones: false`: los reticulares se dibujan sin sus casetones, como una maciza de su canto (§8.20: para ver el armado sin la retícula). */
export interface OpcionesSolido {
  casetones?: boolean;
}

/**
 * Las piezas del sólido, con sus caras en coordenadas del modelo (Float64). Con `compilado`, los
 * paños con sus viguetas; sin él, como placas.
 */
export function piezasSolido(f: ModeloFisico, compilado?: CompiladoSolido | null, o: OpcionesSolido = {}): { piezas: PiezaSolida[]; notas: string[] } {
  // MA2: los ábacos que usa el compilador (los de los pilares y los unidos)
  // UN: los forjados de vigueta de hormigón dados por sus medidas, con su T
  f = resolverAbacos(resolverViguetas(f)).modelo;
  const plantas = (f.plantas ?? []).map((p) => p.id);
  const indice = new Map(plantas.map((p, i) => [p, i]));
  const cotas = cotasPlantas(f.plantas ?? []);
  const cota = (k: number | undefined) => (k === undefined ? null : (cotas[k] ?? null));
  const seccion = new Map(f.secciones.map((s) => [s.id, s]));
  const material = new Map(f.materiales.map((m) => [m.id, m]));
  const matSec = (id: string): MaterialSolido | null => material.get(seccion.get(id)?.material ?? "")?.tipo ?? null;
  const piezas: PiezaSolida[] = [];
  const notas: string[] = [];
  const sinForma = new Set<string>();

  // Lo que tapa cada planta
  const tapas = new Map<number, Tapa[]>();
  // Fase LI: las losas inclinadas. Todo se construye con la losa horizontal en su planta, como en el
  // compilador, y al final cada vértice sube a donde le toca (`inclinarPiezas`). Una rampa no tapa
  // nada de su planta: va de ella a la de debajo
  const inc = inclinacionFisico(f);
  const rampa = dibujoRampa(f, compilado?.mapeo.barras ? { modelo: compilado.modelo, mapeo: { barras: compilado.mapeo.barras, piezas: compilado.mapeo.piezas } } : null, inc);
  if (inc.hay) {
    // Las vigas y los muros, con un vértice donde cruzan el borde de un faldón (una cumbrera): si no,
    // irían rectos de extremo a extremo, por dentro de la cubierta
    const partida = (k: number | undefined, ps: readonly Vec2[]): Vec2[] => {
      if (k === undefined || ps.length < 2) return ps as Vec2[];
      const r: Vec2[] = [ps[0]!];
      for (let i = 1; i < ps.length; i++) r.push(...inc.partir(k, ps[i - 1]!, ps[i]!).slice(1).map((x) => x.p));
      return r;
    };
    f = {
      ...f,
      ...(f.vigas ? { vigas: f.vigas.map((v) => ({ ...v, puntos: partida(indice.get(v.planta), v.puntos) })) } : {}),
      ...(f.muros ? { muros: f.muros.map((m) => ({ ...m, puntos: partida(indice.get(m.hasta), m.puntos) })) } : {}),
    };
  }
  for (const l of porId(f.losas)) {
    const k = indice.get(l.planta);
    if (k === undefined || !(l.espesor > 0) || inc.esRampa(l.id)) continue;
    tapas.set(k, [...(tapas.get(k) ?? []), { id: l.id, anillos: [l.contorno as Vec2[], ...((l.huecos ?? []) as Vec2[][])], e: l.espesor, dz: l.desnivel ?? 0 }]);
  }
  for (const p of porId(f.panos)) {
    const k = indice.get(p.planta);
    const e = cantoDePano(f, p);
    if (k === undefined || e === null) continue;
    tapas.set(k, [...(tapas.get(k) ?? []), { id: p.id, anillos: [p.contorno as Vec2[], ...((p.huecos ?? []) as Vec2[][])], e, dz: p.desnivel ?? 0, pano: true, ...(matSec(p.seccion!) === "madera" ? { madera: true as const } : {}) }]);
  }
  // Las vigas rectangulares de hormigón se hormigonan con la losa: su huella es de la viga en todo
  // su canto y la losa (maciza o reticular) se recorta por ella. Si no, una viga plana quedaba
  // entera dentro de la losa y no se veía, y el ábaco parecía no llegar a su cara
  const huellasV = huellasVigasDe(f);
  // Fase DN: el desnivel de cada viga y si hay alguno (sin ninguno, las bases no miran la losa de abajo)
  const desnivelViga = desnivelesVigasFisico(f);
  const bajo = vigasBajoForjado(f);
  const conDesnivel = [...(f.losas ?? []), ...(f.panos ?? [])].some((x) => (x.desnivel ?? 0) !== 0);
  const hormigonRect = (s: Seccion | undefined): s is Extract<Seccion, { forma: "rectangular" }> => !!s && s.forma === "rectangular" && material.get(s.material)?.tipo === "hormigon";
  const vigasLosa = new Map<number, VigaEnLosa[]>();
  /** Los tramos de una viga rectangular: su huella y las cotas de sus caras. */
  const enLosa = (v: Viga, sec: { h: number }): VigaEnLosa[] => {
    const k = indice.get(v.planta)!;
    const dv = desnivelViga.get(v.id) ?? 0;
    const tr = tramosDe(v.puntos);
    return (huellasV.get(v.id) ?? []).map((huella, i) => {
      let bajo: Cota = () => sec.h - dv;
      let conRampa = false;
      const t = tr[i];
      if (inc.hay && t) {
        // Como su dibujo (`inclinarPiezas`): cuelga del eje, con el canto en perpendicular a su pendiente
        const ps = inc.partirViga(v, t.A, t.B);
        const [da, db] = [ps[0]!.dz, ps[ps.length - 1]!.dz];
        const [mx, my] = [(t.A[0] + t.B[0]) / 2, (t.A[1] + t.B[1]) / 2];
        conRampa = Math.abs(inc.subidaViga(v, mx, my) - inc.subida(k, mx, my)) > 1e-6;
        const tg = (db - da) / t.L;
        if (da !== 0 || db !== 0) bajo = (x, y) => sec.h * Math.sqrt(1 + tg * tg) - dv - da - ((x - t.A[0]) * t.d[0] + (y - t.A[1]) * t.d[1]) * tg;
      }
      return { id: v.id, huella, caja: cajaAnillos([huella]), h: sec.h, dv, bajo, ...(conRampa ? { rampa: (x: number, y: number) => dv + inc.subidaViga(v, x, y) } : {}) };
    });
  };
  for (const v of porId(f.vigas)) {
    const k = indice.get(v.planta);
    const sec = seccion.get(v.seccion);
    if (k === undefined || !hormigonRect(sec)) continue;
    vigasLosa.set(k, [...(vigasLosa.get(k) ?? []), ...enLosa(v, sec)]);
  }
  const vigasEn = (k: number, region: readonly (readonly Vec2[])[]): VigaEnLosa[] => {
    const c = cajaAnillos(region);
    return (vigasLosa.get(k) ?? []).filter((v) => tocan(v.caja, c));
  };
  /** Las vigas de madera de una planta sobre la huella de un pilar que acaba en ella, por su huella y lo que baja su cara de abajo. */
  const vigasMadera = (k: number, P: readonly Vec2[]): VigaEnLosa[] => {
    const c = cajaAnillos([P]);
    return (f.vigas ?? []).flatMap((v) => {
      const sec = seccion.get(v.seccion);
      if (v.planta !== plantas[k] || !sec || sec.forma !== "rectangular" || matSec(v.seccion) !== "madera") return [];
      return enLosa(v, sec).filter((x) => tocan(x.caja, c));
    });
  };
  /**
   * Lo que queda de la losa en una franja que está en alguna de las vigas `vs` (sus capas desde `i0`):
   * bajo la que más baja, o nada; null si no está en ninguna. La losa, con la cara superior en zc + dz;
   * cada viga, con la suya en zc + dv (fase DN; sin desniveles, los números de antes).
   */
  const bajoVigas = (fr: Franja, i0: number, vs: readonly VigaEnLosa[], zc: number, e: number, dz = 0): Iv | null => {
    let h = -Infinity;
    vs.forEach((v, i) => {
      if (fr.capas[i0 + i]) h = Math.max(h, v.h - v.dv);
    });
    if (h === -Infinity) return null;
    return h + dz >= e - EPS ? [] : [[zc + dz - e, zc - h]];
  };
  const tapasCerca = (k: number, an: readonly (readonly Vec2[])[]): Tapa[] => {
    const c = cajaAnillos(an);
    return (tapas.get(k) ?? []).filter((t) => tocan(cajaAnillos(t.anillos), c));
  };
  /** La primera tapa en la que está una franja (las losas no se solapan). */
  const tapaDe = (ts: readonly Tapa[], fr: Franja): Tapa | null => {
    // Las demás capas de la franja, detrás de las tapas, no cuentan
    return ts.find((_, i) => fr.capas[i]) ?? null;
  };
  /**
   * Un vertical (un tramo de pilar o de muro) de la planta k + 1 a la k, por su huella: hasta lo que
   * tiene encima (la losa y las vigas de hormigón de su cabeza) y desde lo que tiene debajo (con
   * desnivel, la losa de su base; una viga peraltada, su cara de arriba). Una viga que va con una rampa
   * lo cruza a media altura: lo corta. `quitar`, los huecos de un muro.
   */
  const vertical = (P: readonly (readonly Vec2[])[], d: Vec2, k: number, z0: number, z1: number, o: { cabeza: boolean; base: boolean; suelto: boolean; /** Sigue por encima de su cabeza. */ sigue?: boolean; cortes?: readonly number[]; quitar?: (col: Columna) => Iv }, caras: Cara[]): void => {
    // (un forjado de viguetas de madera no corta el pilar que sigue por encima: pasa entre ellas)
    const ts = o.cabeza ? tapasCerca(k, [P[0]!]).filter((t) => !(t.madera && o.sigue)) : [];
    const vs = o.cabeza ? [...vigasEn(k, [P[0]!]).filter((v) => !v.rampa), ...(o.sigue ? [] : vigasMadera(k, P[0]!))] : [];
    const vr = inc.hay ? vigasEn(k, [P[0]!]).filter((v) => v.rampa) : [];
    const inclinado = (o.suelto && (inc.enPlanta(k) || inc.enPlanta(k + 1))) || vr.length > 0;
    // DN: la base, sobre la cara superior de la losa de abajo (sólo con algún desnivel, para no partir de más)
    const tb = o.base && (conDesnivel || inclinado) ? tapasCerca(k + 1, [P[0]!]).filter((t) => inclinado || t.dz !== 0) : [];
    const vb = o.base ? vigasEn(k + 1, [P[0]!]).filter((v) => v.dv > 0 && !v.rampa) : [];
    const cols = descomponer(P, [...ts.map((t) => t.anillos), ...vs.map((v) => [v.huella]), ...tb.map((t) => t.anillos), ...vb.map((v) => [v.huella]), ...vr.map((v) => [v.huella])], d, o.cortes);
    const [iv, ib, iw] = [ts.length, ts.length + vs.length, ts.length + vs.length + tb.length];
    const ir = iw + vb.length;
    const zk = cota(k) ?? z1;
    const cubre = <T,>(xs: readonly T[], fr: Franja, i0: number): T[] => xs.filter((_, i) => fr.capas[i0 + i]);
    if (!inclinado) {
      const entre = (fr: Franja): [number, number] => {
        const t = tapaDe(ts, fr);
        const b = cubre(tb, fr, ib)[0];
        return [Math.max(b ? z0 + b.dz : z0, ...cubre(vb, fr, iw).map((v) => z0 + v.dv)), Math.min(t ? z1 + t.dz - t.e : z1, ...cubre(vs, fr, iv).map((v) => z1 + v.dv - v.h))];
      };
      // Si acaba entero en las mismas cotas (bajo una viga de su ancho), de una pieza: partirlo no cambia nada
      let igual: [number, number] | null = null;
      let partido = !!o.quitar;
      for (const c of cols)
        for (const fr of c.franjas) {
          if (partido || !fr.enP) continue;
          const e = entre(fr);
          if (!igual) igual = e;
          else if (Math.abs(igual[0] - e[0]) > EPS || Math.abs(igual[1] - e[1]) > EPS) partido = true;
        }
      const una = !partido && igual ? igual : null;
      prismas(
        una ? descomponer(P, [], d) : cols,
        d,
        (fr, col) => {
          const [bajo, alto] = una ?? entre(fr);
          return alto - bajo > EPS ? restarIv([[bajo, alto]], o.quitar?.(col) ?? []) : [];
        },
        caras,
      );
      return;
    }
    // La cota de una losa en cada punto: la de su plano o la de su planta con su desnivel
    const superior = (t: Tapa, z: number): Cota => {
      const pl = inc.plano(t.id);
      return pl ? (x, y) => cotaPlano(pl, x, y) : () => z + t.dz;
    };
    prismasInclinados(
      cols,
      d,
      (fr, col) => {
        const t = tapaDe(ts, fr);
        const arriba: Cota[] = cubre(vs, fr, iv).map((v): Cota => (x, y) => z1 - v.bajo(x, y));
        if (t) {
          const [zt, e] = [superior(t, z1), t.e / (inc.plano(t.id)?.cos ?? 1)];
          arriba.push((x, y) => zt(x, y) - e);
        }
        if (!arriba.length) arriba.push((x, y) => z1 + inc.subida(k, x, y));
        const b = cubre(tb, fr, ib)[0];
        const abajo: Cota[] = [b ? superior(b, z0) : (x, y) => z0 + inc.subida(k + 1, x, y)];
        for (const v of cubre(vb, fr, iw)) abajo.push(() => z0 + v.dv);
        // Los huecos de un muro cortan la franja en trozos de cota fija por ese lado
        const quitar = o.quitar?.(col) ?? [];
        const trozos: TrozoPrisma[] = !quitar.length ? [{ abajo, arriba }] : restarIv([[-1e6, 1e6]], quitar).map(([a, c]) => ({ abajo: a > -1e6 ? [...abajo, () => a] : abajo, arriba: c < 1e6 ? [...arriba, () => c] : arriba }));
        // Bajo las vigas de una rampa y sobre ellas (con varias en el nudo, van a la misma cota)
        const rs = cubre(vr, fr, ir);
        if (!rs.length) return trozos;
        return trozos.flatMap((t) => [
          { abajo: t.abajo, arriba: [...t.arriba, ...rs.map((v): Cota => (x, y) => zk - v.bajo(x, y))] },
          { abajo: [...t.abajo, ...rs.map((v): Cota => (x, y) => zk + v.rampa!(x, y))], arriba: t.arriba },
        ]);
      },
      caras,
    );
  };
  /** Tramos de un vertical: [k de la cabeza, cota de la base, cota de la cabeza]. */
  const tramosVertical = (desde: string, hasta: string): [number, number, number][] => {
    const [a, b] = [indice.get(desde), indice.get(hasta)];
    if (a === undefined || b === undefined || b >= a) return [];
    const r: [number, number, number][] = [];
    for (let k = b; k < a; k++) {
      const [z0, z1] = [cota(k + 1), cota(k)];
      if (z0 !== null && z1 !== null) r.push([k, z0, z1]);
    }
    return r;
  };

  // Las vigas de madera no se hormigonan con el pilar: acaban en la cara del que sigue por encima
  // (`pasantes`) y apoyan en la cabeza del que acaba en su planta (`vigasMadera`)
  const nacen = new Set((f.pilares ?? []).map((p) => `${p.desde}|${p.x}|${p.y}`));
  const pasantes = new Map<number, Vec2[][]>();
  if ((f.vigas ?? []).some((v) => matSec(v.seccion) === "madera"))
    for (const p of f.pilares ?? []) {
      const [a, b] = [indice.get(p.desde), indice.get(p.hasta)];
      if (a === undefined || b === undefined) continue;
      for (let k = a - 1; k >= b; k--) {
        if (k === b && !nacen.has(`${p.hasta}|${p.x}|${p.y}`)) continue;
        const sec = seccion.get(p.tramos?.find((t) => t.planta === plantas[k])?.seccion ?? p.seccion);
        const fs = sec ? formaSeccion(sec) : null;
        if (fs) pasantes.set(k, [...(pasantes.get(k) ?? []), huellaPilarSolido(p, fs.poligono, sec)]);
      }
    }

  // Pilares: la huella de cada tramo, de la cota de su base a la de su cabeza menos su losa
  for (const p of porId(f.pilares)) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const ez = cosSen(p.giro ?? 0);
    // LI8 y LI9: el que una rampa parte o acaba, con cada sección de donde a donde va en el cálculo. La
    // base y la cabeza que siguen en la cota de una planta se recortan con su losa, como siempre
    const tr = rampa.pilar(p);
    const trozos: [number, number, number, string | null][] = tr ? tr.map((t) => [t.k, t.z0, t.z1, t.seccion]) : tramosVertical(p.desde, p.hasta).map(([k, z0, z1]) => [k, z0, z1, null]);
    for (const [k, z0, z1, sr] of trozos) {
      const sid = sr ?? p.tramos?.find((t) => t.planta === plantas[k])?.seccion ?? p.seccion;
      const sec = seccion.get(sid);
      const fs = sec ? formaSeccion(sec) : null;
      if (!fs) continue;
      if (fs.sinForma) sinForma.add(p.id);
      const huella = huellaPilarSolido(p, fs.poligono, sec);
      const [enCabeza, enBase] = [sr === null || Math.abs(z1 - (cota(k) ?? Number.NaN)) <= 1e-6, sr === null || Math.abs(z0 - (cota(k + 1) ?? Number.NaN)) <= 1e-6];
      const caras: Cara[] = [];
      vertical(fs.hueco ? [huella, huellaPilarSolido(p, fs.hueco, sec)] : [huella], ez, k, z0, z1, { cabeza: enCabeza, base: enBase, suelto: sr === null, sigue: plantas[k] !== p.hasta || nacen.has(`${plantas[k]}|${p.x}|${p.y}`) }, caras);
      piezas.push({ id: p.id, tipo: "pilar", planta: k, material: matSec(sid), seccion: sid, caras, ...(fs.sinForma ? { sinForma: true as const } : {}) });
    }
  }

  // Vigas: con la cara superior en la cota; bajo una losa o un paño, sólo lo que queda debajo (las
  // rectangulares de hormigón, enteras bajo una losa: es la losa la que se recorta)
  for (const v of porId(f.vigas)) {
    const k = indice.get(v.planta);
    const zc = cota(k);
    const sec = seccion.get(v.seccion);
    const fs = sec ? formaSeccion(sec) : null;
    if (k === undefined || zc === null || !sec || !fs) continue;
    if (fs.sinForma) sinForma.add(v.id);
    // DN: la cara superior, en el desnivel del forjado más alto que la toca
    const dv = desnivelViga.get(v.id) ?? 0;
    const zv = zc + dv;
    const tr = tramosDe(v.puntos);
    const caras: Cara[] = [];
    const S = fs.poligono.map(([x, u]) => [x, u - fs.h / 2] as Vec2);
    const Sh = fs.hueco?.map(([x, u]) => [x, u - fs.h / 2] as Vec2);
    if (esRectangular(sec)) {
      const hs = huellasV.get(v.id)!;
      const soloPanos = hormigonRect(sec);
      tr.forEach((t, i) => {
        const ts = tapasCerca(k, [hs[i]!]).filter((x) => !x.madera && (!soloPanos || x.pano));
        // Partida también por los bordes de los faldones: la cara de arriba de una viga de cumbrera va a dos aguas
        const cortan = matSec(v.seccion) === "madera" ? (pasantes.get(k) ?? []).filter((h) => tocan(cajaAnillos([h]), cajaAnillos([hs[i]!]))) : [];
        const faldones = inc.enPlanta(k) ? tapasCerca(k, [hs[i]!]).filter((x) => inc.plano(x.id)) : [];
        prismas(
          descomponer([hs[i]!], [...[...ts, ...faldones].map((x) => x.anillos), ...cortan.map((h) => [h])], t.d),
          t.d,
          (fr) => {
            if (cortan.some((_, j) => fr.capas[ts.length + faldones.length + j])) return [];
            const x = tapaDe(ts, fr);
            // Una peraltada, lo de debajo del paño y lo que sube por encima de él
            if (x && v.posicion === "peraltada" && zv > zc + x.dz + EPS) return [...(zc + x.dz - x.e > zv - fs.h + EPS ? [[zv - fs.h, zc + x.dz - x.e] as [number, number]] : []), [zc + x.dz, zv]];
            return [[zv - fs.h, x ? zc + x.dz - x.e : zv]];
          },
          caras,
        );
      });
    } else
      for (const t of tr) {
        // Por el eje: los cruces con los bordes de lo que tapa la planta
        const ts = tapasCerca(k, [[t.A, t.B]]).filter((x) => !x.madera);
        const ss = [0, t.L];
        for (const x of ts)
          for (const r of x.anillos)
            for (let i = 0; i < r.length; i++) {
              const [a, b] = [r[i]!, r[(i + 1) % r.length]!];
              const [rx, ry, sx, sy] = [t.B[0] - t.A[0], t.B[1] - t.A[1], b[0] - a[0], b[1] - a[1]];
              const den = rx * sy - ry * sx;
              if (Math.abs(den) < 1e-14) continue;
              const [qx, qy] = [a[0] - t.A[0], a[1] - t.A[1]];
              const tt = (qx * sy - qy * sx) / den;
              const uu = (qx * ry - qy * rx) / den;
              if (tt > 0 && tt < 1 && uu >= 0 && uu <= 1) ss.push(tt * t.L);
            }
        ss.sort((p, q) => p - q);
        const tramos: { s0: number; s1: number; techo: number }[] = [];
        for (let i = 1; i < ss.length; i++) {
          const [s0, s1] = [ss[i - 1]!, ss[i]!];
          if (s1 - s0 <= EPS) continue;
          const m = (s0 + s1) / 2;
          const q: Vec2 = [t.A[0] + m * t.d[0], t.A[1] + m * t.d[1]];
          const x = ts.find((y) => dentroAnillos(q, y.anillos));
          const techo = x ? x.dz - x.e - dv : 0;
          const u = tramos[tramos.length - 1];
          if (u && u.techo === techo) u.s1 = s1;
          else tramos.push({ s0, s1, techo });
        }
        barrido(S, t.A, t.d, zv, tramos, caras, Sh);
      }
    // Donde se cruza con otra viga o acaba dentro de ella, sus aristas no se ven: es el mismo hormigón
    const nudos: NudoViga[] = [];
    if (hormigonRect(sec)) {
      const caja = cajaAnillos(huellasV.get(v.id) ?? []);
      for (const o of vigasLosa.get(k) ?? []) {
        if (o.id === v.id || o.rampa || !tocan(o.caja, caja)) continue;
        nudos.push({ huella: o.huella, z0: (x, y) => zc - o.bajo(x, y), z1: (x, y) => zc + o.dv + inc.subida(k, x, y) });
      }
    }
    piezas.push({ id: v.id, tipo: "viga", planta: k, material: matSec(v.seccion), seccion: v.seccion, caras, ...(nudos.length ? { nudos } : {}), ...(fs.sinForma ? { sinForma: true as const } : {}) });
  }

  /** Las huellas de lo que maciza un reticular en la planta k: los pilares y muros que llegan a ella o salen de ella, y sus vigas. */
  const macizosEn = (k: number): Vec2[][] => {
    const r: Vec2[][] = [];
    const entre = (desde: string, hasta: string) => {
      const [a, b] = [indice.get(hasta), indice.get(desde)];
      return a !== undefined && b !== undefined && a <= k && k <= b;
    };
    for (const p of f.pilares ?? []) {
      if (!entre(p.desde, p.hasta) || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      // El tramo que llega a la planta o, en la de su base, el de encima
      const cabeza = plantas[indice.get(p.desde) === k ? k - 1 : k];
      const sec = seccion.get(p.tramos?.find((t) => t.planta === cabeza)?.seccion ?? p.seccion);
      const fs = sec ? formaSeccion(sec) : null;
      if (fs) r.push(huellaPilarSolido(p, fs.poligono, sec));
    }
    for (const v of f.vigas ?? []) {
      const sec = indice.get(v.planta) === k ? seccion.get(v.seccion) : undefined;
      const fs = sec ? formaSeccion(sec) : null;
      if (fs) r.push(...huellasInglete(tramosDe(v.puntos), fs.b, false));
    }
    for (const m of f.muros ?? []) {
      if (!(m.espesor > 0) || m.puntos.length < 2 || !entre(m.desde, m.hasta)) continue;
      const ult = m.puntos[m.puntos.length - 1]!;
      const cerrado = m.puntos.length > 2 && Math.abs(ult[0] - m.puntos[0]![0]) <= EPS && Math.abs(ult[1] - m.puntos[0]![1]) <= EPS;
      r.push(...huellasInglete(tramosDe(m.puntos), m.espesor, cerrado));
    }
    return r;
  };

  // Losas: maciza o reticular
  for (const l of porId(f.losas)) {
    const k = indice.get(l.planta);
    const zp = cota(k);
    if (k === undefined || zp === null || !(l.espesor > 0)) continue;
    // DN: la cara superior, en la cota más el desnivel
    const dz = l.desnivel ?? 0;
    const zc = zp + dz;
    const region = [l.contorno as Vec2[], ...((l.huecos ?? []) as Vec2[][])];
    const d = cosSen(l.eje1 ?? 0);
    const n: Vec2 = [-d[1], d[0]];
    const caras: Cara[] = [];
    const marcas: [Vec3, Vec3][] = [];
    const casetones: Cara[] = [];
    const ret = l.reticular;
    const e = l.espesor;
    const vs = vigasEn(k, region);
    const enViga = (q: Vec2) => vs.some((v) => dentroAnillos(q, [v.huella]));
    if (!ret || o.casetones === false || !(ret.capa > 0 && ret.capa < e && ret.nervio > 0 && ret.intereje > ret.nervio)) {
      prismas(descomponer(region, vs.map((v) => [v.huella]), d), d, (fr) => bajoVigas(fr, 0, vs, zp, e, dz) ?? [[zc - e, zc]], caras);
    } else {
      const { intereje: s, nervio: bw, capa: hf } = ret;
      const abacos = (ret.abacos ?? []) as Vec2[][];
      // La retícula de casetones, centrada en la caja de la losa (o por el punto de paso de los nervios)
      // y recortada por la zona aligerada: la
      // región menos los ábacos y las huellas de pilares, vigas y muros. Sin zuncho: si el borde no lleva
      // una viga en el modelo, se ve abierto, como se calcula
      const c = s - bw;
      const loc = region.flat().map((q): Vec2 => [q[0] * d[0] + q[1] * d[1], q[0] * n[0] + q[1] * n[1]]);
      const [X0, X1] = [Math.min(...loc.map((q) => q[0])), Math.max(...loc.map((q) => q[0]))];
      const [Y0, Y1] = [Math.min(...loc.map((q) => q[1])), Math.max(...loc.map((q) => q[1]))];
      /** Inicio de las celdas (las enteras, centradas) y la primera y la última que tocan [a, b]. */
      // Con el punto de paso de los nervios, un eje de cada familia pasa por él
      const P = ret.paso;
      const [ax, i0, i1] = reticulaCasetones(X0, X1, s, c, P && P[0] * d[0] + P[1] * d[1]);
      const [ay, j0, j1] = reticulaCasetones(Y0, Y1, s, c, P && P[0] * n[0] + P[1] * n[1]);
      const g = (x: number, y: number): Vec2 => [x * d[0] + y * n[0], x * d[1] + y * n[1]];
      const celdas: Vec2[][] = [];
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const [x, y] = [ax + i * s, ay + j * s];
          celdas.push([g(x, y), g(x + c, y), g(x + c, y + c), g(x, y + c)]);
        }
      const macizos = [...abacos, ...macizosEn(k)].filter((m) => tocan(cajaAnillos([m]), cajaAnillos(region)));
      const cols = descomponer(region, [celdas, ...macizos.map((m) => [m]), ...vs.map((v) => [v.huella])], d);
      const hueco = (fr: Franja) => fr.capas[0]! && !fr.capas.some((x, i) => i > 0 && x);
      prismas(cols, d, (fr) => bajoVigas(fr, 1 + macizos.length, vs, zp, e, dz) ?? (hueco(fr) ? [[zc - hf, zc]] : [[zc - e, zc]]), caras);
      // Casetón que se queda en obra (todos menos el recuperable; el de hormigón por defecto desde el
      // 2026-10-28): su cara inferior, enrasada con la de los nervios
      if ((ret.caseton ?? "hormigon") !== "recuperable")
        for (const col of cols)
          for (const fr of col.franjas) {
            if (!fr.enP || !hueco(fr)) continue;
            const plano: Vec2[] = [g(col.xa, fr.a0), g(col.xb, fr.b0)];
            if (fr.b1 - fr.b0 > EPS) plano.push(g(col.xb, fr.b1));
            if (fr.a1 - fr.a0 > EPS) plano.push(g(col.xa, fr.a1));
            if (plano.length >= 3) casetones.push({ p: plano.map((q): Vec3 => [q[0], q[1], zc - e]).reverse() });
          }
      // Marcas en la cara superior: sólo el contorno de los ábacos. La cara de arriba es lisa, como se
      // hormigona: los ejes de los nervios se veían como una retícula de casetones, como si la capa
      // fuera translúcida (UI2-34); los nervios se ven por debajo y en planta
      const marca = (a: Vec2, b: Vec2) => marcas.push([[a[0], a[1], zc], [b[0], b[1], zc]]);
      const R = { contorno: l.contorno as Vec2[], huecos: (l.huecos ?? []) as Vec2[][] };
      const enLosa = (q: Vec2) => puntoEnRegion(q, R);
      const bordes = [...region, ...vs.map((v) => v.huella)];
      for (const ab of abacos) for (let i = 0; i < ab.length; i++) for (const [a, b] of trozosSegmento(ab[i]!, ab[(i + 1) % ab.length]!, bordes, (q) => enLosa(q) && !enViga(q))) marca(a, b);
    }
    piezas.push({ id: l.id, tipo: "losa", planta: k, material: material.get(l.material)?.tipo ?? null, seccion: null, caras, ...(marcas.length ? { marcas } : {}), ...(casetones.length ? { casetones } : {}) });
  }
  if ((f.losas ?? []).some((l) => l.reticular))
    notas.push(
      "Los reticulares se dibujan con sus casetones a su intereje, centrados en la losa y en la dirección de su eje 1 y la perpendicular, recortados por los bordes, los ábacos y las huellas de pilares, vigas y muros. Su sitio es ilustrativo: el cálculo usa multiplicadores en toda la zona aligerada (D3). No se dibuja un zuncho que no esté en el modelo: un borde sin viga se ve abierto.",
    );

  // Paños: las viguetas del compilador; sin él, una placa del canto de la vigueta
  let sinViguetas = false;
  for (const p of porId(f.panos)) {
    const k = indice.get(p.planta);
    const zp = cota(k);
    // DN: la cara superior, en la cota más el desnivel
    const zc = zp === null ? null : zp + (p.desnivel ?? 0);
    const sec = seccion.get(p.seccion!);
    const fs = sec ? formaSeccion(sec) : null;
    if (k === undefined || zc === null || !fs) continue;
    const caras: Cara[] = [];
    // UN: la capa de hormigón sobre unas viguetas metálicas
    const capa = p.capa ?? 0;
    const ids = compilado?.mapeo.panos?.[p.id];
    // UN4: una losa sobre chapa colaborante (sus barras son franjas de cálculo)
    if (p.chapa) {
      const region = [p.contorno as Vec2[], ...((p.huecos ?? []) as Vec2[][])];
      const ficha = o.casetones === false ? undefined : fichaDeChapa(p.chapa);
      if (ficha) losaDeChapa(region, cosSen(p.direccion), ficha, zc - fs.h, zc, caras);
      else prismas(descomponer(region, [], cosSen(p.direccion)), cosSen(p.direccion), () => [[zc - fs.h, zc]], caras);
    } else if (ids && compilado) {
      const S = fs.poligono.map(([x, u]) => [x, u - fs.h / 2] as Vec2);
      const nudos = compilado.modelo.nudos;
      const barras = compilado.modelo.barras ?? [];
      const bandas: Vec2[][] = [];
      // Las de madera: las vigas enrasadas en las que se cuelgan (con estribos), por su huella
      const deMadera = matSec(p.seccion!) === "madera";
      const enrasadas = deMadera ? (f.vigas ?? []).filter((v) => v.planta === p.planta && !bajo.has(v.id)).flatMap((v) => huellasV.get(v.id) ?? []) : [];
      for (const id of ids) {
        const bs = compilado.mapeo.piezas[id] ?? [];
        if (!bs.length) continue;
        // Su eje es el del tramo flexible (i'→j'): la que pasa por una huella de pilar cuelga de su
        // nudo con un offset rígido, y por los nudos saldría corrida hasta el centro del pilar
        const ext: Vec2[] = bs.flatMap((b) => {
          const br = barras[b]!;
          const o = [br.offsets?.i, br.offsets?.j];
          return br.nudos.map((nn, i): Vec2 => [nudos[nn]!.x + (o[i]?.[0] ?? 0), nudos[nn]!.y + (o[i]?.[1] ?? 0)]);
        });
        const pts: Vec2[] = [...ext, ...bs.flatMap((b) => barras[b]!.nudos.map((nn): Vec2 => [nudos[nn]!.x, nudos[nn]!.y]))];
        // Sus extremos: los puntos más alejados a lo largo de ella (también los nudos: llega a su apoyo)
        const [a, b] = [ext[0]!, ext[ext.length - 1]!];
        const L0 = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (L0 <= EPS) continue;
        const dv: Vec2 = [(b[0] - a[0]) / L0, (b[1] - a[1]) / L0];
        const ss = pts.map((q) => (q[0] - a[0]) * dv[0] + (q[1] - a[1]) * dv[1]);
        const [s0, s1] = [Math.min(...ss), Math.max(...ss)];
        const A: Vec2 = [a[0] + s0 * dv[0], a[1] + s0 * dv[1]];
        const libres = restarIv(
          [[0, s1 - s0]],
          enrasadas.map((h) => dentroDe(A, dv, h)).filter((x) => x !== null),
        );
        for (const [u0, u1] of libres) barrido(S, [A[0] + u0 * dv[0], A[1] + u0 * dv[1]], dv, zc - capa, [{ s0: 0, s1: u1 - u0, techo: 0 }], caras);
        const [L, m] = [s1 - s0, p.intereje / 2];
        const nv: Vec2 = [-dv[1] * m, dv[0] * m];
        bandas.push([
          [A[0] - nv[0], A[1] - nv[1]],
          [A[0] + L * dv[0] - nv[0], A[1] + L * dv[1] - nv[1]],
          [A[0] + L * dv[0] + nv[0], A[1] + L * dv[1] + nv[1]],
          [A[0] + nv[0], A[1] + nv[1]],
        ]);
      }
      // Lo que no cubre la banda de ninguna vigueta (junto a una viga o un muro paralelos, o el
      // sobrante del ancho que no llega a un intereje), macizo con el canto de la vigueta
      // (en uno de madera no hay macizo: sólo el tablero)
      if (capa > 0) {
        const d = cosSen(p.direccion);
        prismas(descomponer([p.contorno as Vec2[], ...((p.huecos ?? []) as Vec2[][])], [], d), d, () => [[zc - capa, zc]], caras);
      }
      if (!fs.sinForma && p.intereje > 0 && !deMadera && p.capa === undefined) {
        const d = cosSen(p.direccion);
        prismas(descomponer([p.contorno as Vec2[], ...((p.huecos ?? []) as Vec2[][])], [bandas], d), d, (fr) => (fr.capas[0] ? [] : [[zc - fs.h, zc]]), caras);
      }
    } else {
      sinViguetas = true;
      prismas(descomponer([p.contorno as Vec2[], ...((p.huecos ?? []) as Vec2[][])], [], cosSen(p.direccion)), cosSen(p.direccion), () => [[zc - fs.h - capa, zc]], caras);
    }
    piezas.push({ id: p.id, tipo: "pano", planta: k, material: matSec(p.seccion!), seccion: p.seccion!, caras });
  }
  if (sinViguetas) notas.push("Sin compilar, los forjados unidireccionales se dibujan como placas del canto de su vigueta: sus viguetas las sitúa el compilador.");

  // Muros: por tramos de planta, sin huecos y menos la losa de la cabeza
  for (const m of porId(f.muros)) {
    if (!(m.espesor > 0) || m.puntos.length < 2) continue;
    const t = tramosDe(m.puntos);
    if (!t.length) continue;
    const ult = m.puntos[m.puntos.length - 1]!;
    const cerrado = m.puntos.length > 2 && Math.abs(ult[0] - m.puntos[0]![0]) <= EPS && Math.abs(ult[1] - m.puntos[0]![1]) <= EPS;
    const hs = huellasInglete(t, m.espesor, cerrado);
    const tv = tramosVertical(m.desde, m.hasta);
    const zb = cota(indice.get(m.desde));
    if (zb === null) continue;
    for (const [k, z0, z1] of tv) {
      const caras: Cara[] = [];
      t.forEach((tr, i) => {
        const ox = tr.A[0] * tr.d[0] + tr.A[1] * tr.d[1];
        const huecos = (m.huecos ?? []).filter((h) => h.hasta > tr.s0 + EPS && h.desde < tr.s0 + tr.L - EPS);
        const cortes = huecos.flatMap((h) => [ox + h.desde - tr.s0, ox + h.hasta - tr.s0]);
        const quitar = (col: Columna): Iv => {
          const sm = (col.xa + col.xb) / 2 - ox + tr.s0;
          return normalizarIv(huecos.filter((h) => h.desde < sm && sm < h.hasta).map((h) => [zb + h.z0, zb + h.z1]));
        };
        vertical([hs[i]!], tr.d, k, z0, z1, { cabeza: true, base: true, suelto: true, cortes, quitar }, caras);
      });
      piezas.push({ id: m.id, tipo: "muro", planta: k, material: material.get(m.material)?.tipo ?? null, seccion: null, caras });
    }
  }

  // Barras entre dos niveles (fase BN): la sección barrida de extremo a extremo, en la planta de su
  // extremo alto. Atraviesan pilares, vigas y losas sin recortarse (son pocas y finas)
  for (const b of porId(f.barras)) {
    const sec = seccion.get(b.seccion);
    const fs = sec ? formaSeccion(sec) : null;
    const AB = puntosBarra(f.plantas ?? [], b);
    const [ki, kf] = [indice.get(b.inicio.planta), indice.get(b.fin.planta)];
    if (!fs || !AB || ki === undefined || kf === undefined) continue;
    // LI9: la que nace en una rampa, desde donde arranca en el cálculo
    const zr = rampa.barra(b);
    const [A, B] = zr ? ([[AB[0][0], AB[0][1], zr[0]], [AB[1][0], AB[1][1], zr[1]]] as typeof AB) : AB;
    if (!(Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]) > EPS)) continue;
    if (fs.sinForma) sinForma.add(b.id);
    const { ey, ez } = ejesBarra(A, B, b.giro ?? 0);
    const caras: Cara[] = [];
    barridoEspacio(fs.poligono, A, B, ey, ez, caras, fs.hueco);
    piezas.push({ id: b.id, tipo: "barra", planta: Math.min(ki, kf), material: matSec(b.seccion), seccion: b.seccion, caras, ...(fs.sinForma ? { sinForma: true as const } : {}) });
  }

  // Apoyos, bajo la losa si caen en una (dentro, no se verían): el puntual, una pirámide invertida
  // con el vértice en el punto; el lineal, una cuña por tramo con la arista en su línea
  for (const a of porId(f.apoyos)) {
    const k = indice.get(a.planta);
    const z0 = cota(k);
    if (k === undefined || z0 === null) continue;
    const [x, y] = [a.x, a.y];
    const z = z0 - espesorLosaEn(f, a.planta, [x, y]);
    const [w, h] = [LADO_APOYO_3D / 2, LADO_APOYO_3D];
    const V: Vec3 = [x, y, z];
    const B: Vec3[] = [
      [x - w, y - w, z - h],
      [x + w, y - w, z - h],
      [x + w, y + w, z - h],
      [x - w, y + w, z - h],
    ];
    const caras: Cara[] = [{ p: [B[3]!, B[2]!, B[1]!, B[0]!] }];
    for (let i = 0; i < 4; i++) caras.push({ p: [B[i]!, B[(i + 1) % 4]!, V] });
    piezas.push({ id: a.id, tipo: "apoyo", planta: k, material: null, seccion: null, caras });
  }
  for (const a of porId(f.apoyosLineales)) {
    const k = indice.get(a.planta);
    const z0 = cota(k);
    if (k === undefined || z0 === null) continue;
    const caras: Cara[] = [];
    for (const t of tramosDe(a.puntos)) {
      const z = z0 - espesorLosaEn(f, a.planta, [(t.A[0] + t.B[0]) / 2, (t.A[1] + t.B[1]) / 2]);
      caras.push(...cuna(t.A, t.B, z, LADO_APOYO_3D / 2, LADO_APOYO_3D));
    }
    if (caras.length) piezas.push({ id: a.id, tipo: "apoyo", planta: k, material: null, seccion: null, caras });
  }

  if (sinForma.size) notas.push(`Sin forma (sección general sin b ni h), dibujadas como barras de ${LADO_SIN_FORMA * 100} cm: ${[...sinForma].sort().join(", ")}.`);
  if (inc.hay) inclinarPiezas(f, inc, piezas, cotas);
  piezas.push(...piezasEscaleras(f));
  return { piezas, notas };
}

/** ES3: las escaleras, con sus peldaños, sus rellanos y el murete o la viga en que apoyan; una pieza por planta y material. */
export function piezasEscaleras(f: ModeloFisico): PiezaSolida[] {
  const indice = new Map((f.plantas ?? []).map((p, i) => [p.id, i]));
  const r: PiezaSolida[] = [];
  for (const e of porId(f.escaleras)) {
    for (const v of volumenesEscalera(f, e)) {
      const planta = indice.get(v.planta);
      if (planta === undefined) continue;
      const g = (s: number, t: number, z: number): Vec3 => [v.origen[0] + s * v.d[0] - t * v.d[1], v.origen[1] + s * v.d[1] + t * v.d[0], z];
      const w = v.ancho / 2;
      const caras: Cara[] = [];
      // El perfil va antihorario en (s, z): su cara de fuera, a cada lado
      const n = v.perfil.length;
      for (let i = 0; i < n; i++) {
        const [a, b] = [v.perfil[i]!, v.perfil[(i + 1) % n]!];
        caras.push({ p: [g(a[0], w, a[1]), g(b[0], w, b[1]), g(b[0], -w, b[1]), g(a[0], -w, a[1])] });
      }
      const lateral = (q: Vec2[]) => {
        caras.push({ p: q.map((x) => g(x[0], -w, x[1])) }, { p: [...q].reverse().map((x) => g(x[0], w, x[1])) });
      };
      if (v.que !== "tramo") lateral(v.perfil);
      else {
        // Peldaño a peldaño, que cada trozo sea convexo: la línea de abajo y su huella
        const [A, B] = [v.perfil[0]!, v.perfil[1]!];
        const abajo = (s: number) => A[1] + ((B[1] - A[1]) * (s - A[0])) / (B[0] - A[0]);
        for (let i = 2; i + 1 < n; i += 2) {
          const [d, c] = [v.perfil[i]!, v.perfil[i + 1]!];
          lateral([[c[0], abajo(c[0])], [d[0], abajo(d[0])], d, c]);
        }
      }
      const material = f.materiales?.find((m) => m.id === (v.que === "murete" && e.rellano?.apoyo === "murete" ? e.rellano.material : e.material))?.tipo ?? null;
      const igual = r.find((x) => x.id === e.id && x.planta === planta && x.material === material);
      if (igual) igual.caras.push(...caras);
      else r.push({ id: e.id, tipo: "escalera", planta, material, seccion: null, caras });
    }
  }
  return r;
}

/**
 * Fase LI: lleva cada pieza a donde la dejan las losas inclinadas, como `inclinarModelo` con los nudos.
 * - Una losa o un paño de viguetas con plano: su cara superior, en el plano, y su canto e medido en perpendicular (e/cos θ
 *   en vertical): el volumen es el de su superficie real por su canto.
 * - Las vigas y los apoyos de la planta, cada vértice lo que sube su punto.
 * - Los pilares y los muros ya se construyen con la cabeza y la base en su sitio (`vertical`).
 * - Los extremos de una barra entre niveles, lo que sube cada uno.
 */
function inclinarPiezas(f: ModeloFisico, inc: InclinacionFisico, piezas: PiezaSolida[], cotas: readonly (number | null)[]): void {
  const losa = new Map<string, { desnivel?: number }>([...(f.losas ?? []), ...(f.panos ?? [])].map((l) => [l.id, l]));
  const barra = new Map((f.barras ?? []).map((b) => [b.id, b]));
  const viga = new Map((f.vigas ?? []).map((v) => [v.id, v]));
  const indice = new Map((f.plantas ?? []).map((p, i) => [p.id, i]));
  for (const pz of piezas) {
    let mover: ((q: Vec3) => number) | null = null;
    const k = pz.planta;
    const zk = cotas[k] ?? null;
    if (pz.tipo === "losa" || pz.tipo === "pano") {
      const pl = inc.plano(pz.id);
      const l = losa.get(pz.id);
      if (!pl || !l || zk === null) continue;
      const zc = zk + (l.desnivel ?? 0);
      mover = (q) => cotaPlano(pl, q[0], q[1]) - (zc - q[2]) / pl.cos;
    } else if (pz.tipo === "apoyo") {
      mover = (q) => q[2] + inc.subida(k, q[0], q[1]);
    } else if (pz.tipo === "viga") {
      // La cara de arriba, lo que sube cada punto (sigue a la losa); el resto de la sección cuelga del
      // eje: lo que sube su proyección sobre el eje, con el canto en perpendicular a la pendiente de la
      // viga (h/cos α en vertical). Una viga de cumbrera tiene la cara de abajo plana.
      const v = viga.get(pz.id);
      let zTop = -Infinity;
      for (const c of pz.caras) for (const q of c.p) if (q[2] > zTop) zTop = q[2];
      if (!v || !Number.isFinite(zTop)) mover = (q) => q[2] + inc.subida(k, q[0], q[1]);
      else {
        const trozos: { a: Vec2; b: Vec2; da: number; db: number }[] = [];
        for (let i = 1; i < v.puntos.length; i++) {
          const ps = inc.partirViga(v, v.puntos[i - 1]!, v.puntos[i]!);
          for (let j = 1; j < ps.length; j++) trozos.push({ a: ps[j - 1]!.p, b: ps[j]!.p, da: ps[j - 1]!.dz, db: ps[j]!.dz });
        }
        mover = (q) => {
          if (q[2] >= zTop - 1e-9) return q[2] + inc.subidaViga(v, q[0], q[1]);
          // El trozo del eje más cercano y lo que sube ahí
          // (más allá de los extremos de la viga, hasta la cara del pilar, su recta prolongada)
          let mejor: { d: number; dz: number; tg: number } | null = null;
          for (const t of trozos) {
            const [ex, ey] = [t.b[0] - t.a[0], t.b[1] - t.a[1]];
            const l2 = ex * ex + ey * ey;
            if (!(l2 > 0)) continue;
            const s0 = ((q[0] - t.a[0]) * ex + (q[1] - t.a[1]) * ey) / l2;
            const s = Math.min(1, Math.max(0, s0));
            const d = Math.hypot(q[0] - t.a[0] - s * ex, q[1] - t.a[1] - s * ey);
            if (!mejor || d < mejor.d - 1e-12) mejor = { d, dz: t.da + s0 * (t.db - t.da), tg: (t.db - t.da) / Math.sqrt(l2) };
          }
          if (!mejor) return q[2] + inc.subida(k, q[0], q[1]);
          // Bajo la cara de arriba, a la profundidad (zTop − z) medida en perpendicular a la viga
          return zTop + mejor.dz - (zTop - q[2]) * Math.sqrt(1 + mejor.tg * mejor.tg);
        };
      }
    } else if (pz.tipo === "barra") {
      const b = barra.get(pz.id);
      const AB = b && puntosBarra(f.plantas ?? [], b);
      const [ki, kf] = b ? [indice.get(b.inicio.planta), indice.get(b.fin.planta)] : [undefined, undefined];
      if (!AB || ki === undefined || kf === undefined) continue;
      const [A, B] = AB;
      const [dA, dB] = [inc.subida(ki, A[0], A[1]), inc.subida(kf, B[0], B[1])];
      if (dA === 0 && dB === 0) continue;
      const u: Vec3 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
      const L2 = u[0] * u[0] + u[1] * u[1] + u[2] * u[2];
      mover = (q) => {
        const t = Math.min(1, Math.max(0, ((q[0] - A[0]) * u[0] + (q[1] - A[1]) * u[1] + (q[2] - A[2]) * u[2]) / L2));
        return q[2] + dA + (dB - dA) * t;
      };
    }
    if (!mover) continue;
    const m = mover;
    const P = (q: Vec3): Vec3 => [q[0], q[1], m(q)];
    pz.caras = pz.caras.map((c) => ({ ...c, p: c.p.map(P) }));
    if (pz.marcas) pz.marcas = pz.marcas.map(([a, b]) => [P(a), P(b)]);
    if (pz.casetones) pz.casetones = pz.casetones.map((c) => ({ ...c, p: c.p.map(P) }));
  }
}

// ─── Prismas de caras inclinadas ────────────────────────────────────────────────────────────────

/** Un trozo de prisma: de la mayor de las cotas de `abajo` a la menor de las de `arriba`. */
interface TrozoPrisma {
  abajo: readonly Cota[];
  arriba: readonly Cota[];
}

/** El polígono convexo Q partido en los trozos en que cada función es la menor (`signo` 1) o la mayor (−1). */
function porEnvolvente(Q: readonly Vec2[], fs: readonly Cota[], signo: 1 | -1): { q: Vec2[]; f: Cota }[] {
  if (fs.length === 1) return [{ q: [...Q], f: fs[0]! }];
  const r: { q: Vec2[]; f: Cota }[] = [];
  fs.forEach((f, i) => {
    let q: Vec2[] = [...Q];
    for (let j = 0; j < fs.length && q.length >= 3; j++) {
      if (j === i) continue;
      const g = fs[j]!;
      // Con dos iguales manda la primera: no sale el trozo dos veces
      const dif = q.map((v) => signo * (g(v[0], v[1]) - f(v[0], v[1])));
      if (dif.every((d) => Math.abs(d) <= EPS)) {
        if (j < i) q = [];
        continue;
      }
      const s: Vec2[] = [];
      for (let k = 0; k < q.length; k++) {
        const [a, b, da, db] = [q[k]!, q[(k + 1) % q.length]!, dif[k]!, dif[(k + 1) % q.length]!];
        if (da >= -EPS) s.push(a);
        if ((da > EPS && db < -EPS) || (da < -EPS && db > EPS)) {
          const t = da / (da - db);
          s.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
        }
      }
      q = s;
    }
    if (q.length >= 3 && Math.abs(areaConSigno(q)) > 1e-10) r.push({ q, f });
  });
  return r;
}

/**
 * Como `prismas`, con las caras de arriba y de abajo inclinadas: cada franja de P, en los trozos que da
 * `de`, cada uno entre dos cotas que cambian de un punto a otro. Donde se cruzan dos (dos vigas de
 * distinta pendiente sobre un pilar), la franja se parte por su cruce. Las paredes entre dos trozos
 * vecinos quedan sólo donde uno pasa del otro.
 */
export function prismasInclinados(cols: readonly Columna[], d: Vec2, de: (f: Franja, col: Columna) => TrozoPrisma[], caras: Cara[]): void {
  const n: Vec2 = [-d[1], d[0]];
  const g = (x: number, y: number): Vec2 => [x * d[0] + y * n[0], x * d[1] + y * n[1]];
  const celdas: { q: Vec2[]; lo: Cota; hi: Cota }[] = [];
  for (const col of cols)
    for (const fr of col.franjas) {
      if (!fr.enP) continue;
      const Q: Vec2[] = [g(col.xa, fr.a0), g(col.xb, fr.b0)];
      if (fr.b1 - fr.b0 > EPS) Q.push(g(col.xb, fr.b1));
      if (fr.a1 - fr.a0 > EPS) Q.push(g(col.xa, fr.a1));
      if (Q.length < 3) continue;
      for (const t of de(fr, col))
        for (const a of porEnvolvente(Q, t.arriba, 1))
          for (const b of porEnvolvente(a.q, t.abajo, -1)) {
            const medio = b.q.reduce((s, v) => s + a.f(v[0], v[1]) - b.f(v[0], v[1]), 0) / b.q.length;
            if (medio > EPS) celdas.push({ q: b.q, lo: b.f, hi: (x, y) => Math.max(a.f(x, y), b.f(x, y)) });
          }
    }
  const v3 = (v: Vec2, z: Cota): Vec3 => [v[0], v[1], z(v[0], v[1])];
  // Los lados de cada celda, partidos en los vértices de las demás que caen en ellos: así dos vecinas comparten lados enteros
  const vertices = celdas.flatMap((c) => c.q);
  const lados = new Map<string, { a: Vec2; b: Vec2; lo: Cota; hi: Cota }[]>();
  const clave = (v: Vec2) => `${qk(v[0])},${qk(v[1])}`;
  for (const c of celdas) {
    caras.push({ p: c.q.map((v) => v3(v, c.hi)) });
    caras.push({ p: c.q.map((v) => v3(v, c.lo)).reverse() });
    for (let i = 0; i < c.q.length; i++) {
      const [a, b] = [c.q[i]!, c.q[(i + 1) % c.q.length]!];
      const l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
      if (l2 <= EPS * EPS) continue;
      const ts: { t: number; v: Vec2 }[] = [{ t: 0, v: a }, { t: 1, v: b }];
      for (const v of vertices) {
        const t = ((v[0] - a[0]) * (b[0] - a[0]) + (v[1] - a[1]) * (b[1] - a[1])) / l2;
        if (t <= 0 || t >= 1 || Math.hypot(v[0] - a[0] - t * (b[0] - a[0]), v[1] - a[1] - t * (b[1] - a[1])) > EPS) continue;
        ts.push({ t, v });
      }
      ts.sort((x, y) => x.t - y.t);
      for (let k = 1; k < ts.length; k++) {
        const [p, q] = [ts[k - 1]!.v, ts[k]!.v];
        const [kp, kq] = [clave(p), clave(q)];
        if (kp === kq) continue;
        const id = kp < kq ? `${kp}|${kq}` : `${kq}|${kp}`;
        const l = lados.get(id);
        const x = { a: p, b: q, lo: c.lo, hi: c.hi };
        if (l) l.push(x);
        else lados.set(id, [x]);
      }
    }
  }
  const pared = (a: Vec2, b: Vec2, lo: Cota, hi: Cota) => {
    const [a0, b0, b1, a1] = [v3(a, lo), v3(b, lo), v3(b, hi), v3(a, hi)];
    const p = [a0, b0];
    if (b1[2] - b0[2] > EPS) p.push(b1);
    if (a1[2] - a0[2] > EPS) p.push(a1);
    if (p.length >= 3) caras.push({ p });
  };
  for (const xs of lados.values()) {
    const [x, y] = xs;
    // Dos vecinas, una a cada lado: sólo lo que una pasa de la otra, si no se cruzan en el lado
    if (xs.length === 2 && x && y && clave(x.a) === clave(y.b)) {
      const mayor = (f: Cota, h: Cota) => f(...x.a) >= h(...x.a) - EPS && f(...x.b) >= h(...x.b) - EPS;
      const solapan = mayor(x.hi, y.lo) && mayor(y.hi, x.lo);
      if (solapan && (mayor(x.hi, y.hi) || mayor(y.hi, x.hi)) && (mayor(x.lo, y.lo) || mayor(y.lo, x.lo))) {
        if (mayor(x.hi, y.hi)) pared(x.a, x.b, y.hi, x.hi);
        else pared(y.a, y.b, x.hi, y.hi);
        if (mayor(y.lo, x.lo)) pared(x.a, x.b, x.lo, y.lo);
        else pared(y.a, y.b, y.lo, x.lo);
        continue;
      }
    }
    for (const w of xs) pared(w.a, w.b, w.lo, w.hi);
  }
}

// ─── Volumen, aristas y búferes ─────────────────────────────────────────────────────────────────

/**
 * Volumen encerrado por unas caras (teorema de la divergencia, en abanico desde `o`). Con una
 * superficie cerrada no depende de `o`: con dos orígenes distintos, la diferencia mide lo abierta
 * que está.
 */
export function volumen(caras: readonly Cara[], o: Vec3 = [0, 0, 0]): number {
  let v = 0;
  for (const { p } of caras) {
    const a = [p[0]![0] - o[0], p[0]![1] - o[1], p[0]![2] - o[2]];
    for (let i = 1; i < p.length - 1; i++) {
      const b = [p[i]![0] - o[0], p[i]![1] - o[1], p[i]![2] - o[2]];
      const c = [p[i + 1]![0] - o[0], p[i + 1]![1] - o[1], p[i + 1]![2] - o[2]];
      v += a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) + a[1]! * (b[2]! * c[0]! - b[0]! * c[2]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!);
    }
  }
  return v / 6;
}

/** Normal (unitaria) de una cara por Newell, o null si no tiene área. */
export function normalCara(p: readonly Vec3[]): Vec3 | null {
  let [x, y, z] = [0, 0, 0];
  for (let i = 0; i < p.length; i++) {
    const [a, b] = [p[i]!, p[(i + 1) % p.length]!];
    x += (a[1] - b[1]) * (a[2] + b[2]);
    y += (a[2] - b[2]) * (a[0] + b[0]);
    z += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const l = Math.hypot(x, y, z);
  return l > 1e-14 ? [x / l, y / l, z / l] : null;
}

const Q = 1e6;
const qk = (x: number) => Math.round(x * Q);
/** El vector con su primera componente no nula positiva, y el signo que se le cambió. */
function canonico(v: Vec3): [Vec3, number] {
  for (const c of v) {
    if (Math.abs(c) > 1e-9) return c > 0 ? [v, 1] : [[-v[0], -v[1], -v[2]], -1];
  }
  return [v, 1];
}

/** Índices de tuplas de enteros (claves de planos y de líneas) por un hash numérico. */
class Claves {
  private readonly cubos = new Map<number, number[]>();
  private readonly datos: number[] = [];
  private n = 0;
  private readonly ancho: number;
  constructor(ancho: number) {
    this.ancho = ancho;
  }
  indice(c: readonly number[]): number {
    let h = 0;
    for (const x of c) h = (Math.imul(h, 31) + (x | 0) + Math.imul((x / 4294967296) | 0, 7)) | 0;
    let cubo = this.cubos.get(h);
    if (cubo)
      for (const i of cubo) {
        let igual = true;
        for (let j = 0; j < this.ancho && igual; j++) igual = this.datos[i * this.ancho + j] === c[j];
        if (igual) return i;
      }
    else this.cubos.set(h, (cubo = []));
    cubo.push(this.n);
    for (const x of c) this.datos.push(x);
    return this.n++;
  }
}

/**
 * Las aristas de una pieza: en cada plano (sin orientar), el borde de la suma con signo de sus
 * caras (las que miran a un lado suman y las del otro restan, así que dos caras que se tapan no
 * dejan borde); y, de esos bordes, los que separan dos planos que se cortan con más de 30°.
 */
export function aristasDe(caras: readonly Cara[]): [Vec3, Vec3][] {
  interface Trozo {
    t0: number;
    t1: number;
    w: number;
    plano: number;
    n: Vec3;
  }
  const planosT = new Claves(4);
  const lineasT = new Claves(6);
  const lineas: { u: Vec3; o: Vec3; trozos: Trozo[] }[] = [];
  for (const { p } of caras) {
    const nn = normalCara(p);
    if (!nn) continue;
    const [n, sn] = canonico(nn);
    const off = n[0] * p[0]![0] + n[1] * p[0]![1] + n[2] * p[0]![2];
    const plano = planosT.indice([qk(n[0]), qk(n[1]), qk(n[2]), qk(off)]);
    for (let i = 0; i < p.length; i++) {
      const [a, b] = [p[i]!, p[(i + 1) % p.length]!];
      const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (l <= EPS) continue;
      const [u, su] = canonico([dx / l, dy / l, dz / l]);
      const ta = a[0] * u[0] + a[1] * u[1] + a[2] * u[2];
      const tb = b[0] * u[0] + b[1] * u[1] + b[2] * u[2];
      const o: Vec3 = [a[0] - ta * u[0], a[1] - ta * u[1], a[2] - ta * u[2]];
      const k = lineasT.indice([qk(u[0]), qk(u[1]), qk(u[2]), qk(o[0]), qk(o[1]), qk(o[2])]);
      if (k === lineas.length) lineas.push({ u, o, trozos: [] });
      lineas[k]!.trozos.push({ t0: Math.min(ta, tb), t1: Math.max(ta, tb), w: sn * su, plano, n });
    }
  }
  const r: [Vec3, Vec3][] = [];
  for (const { u, o, trozos } of lineas) {
    // Barrido a lo largo de la línea: en cada t, la suma con signo de cada plano que la cubre
    const planos: number[] = [];
    const normales: Vec3[] = [];
    const ev: { t: number; k: number; w: number }[] = [];
    for (const x of trozos) {
      let k = planos.indexOf(x.plano);
      if (k < 0) {
        k = planos.length;
        planos.push(x.plano);
        normales.push(x.n);
      }
      ev.push({ t: x.t0, k, w: x.w }, { t: x.t1, k, w: -x.w });
    }
    ev.sort((a, b) => a.t - b.t);
    const suma = new Array<number>(planos.length).fill(0);
    let abierta: number | null = null;
    const cerrar = (hasta: number) => {
      if (abierta === null) return;
      r.push([
        [o[0] + abierta * u[0], o[1] + abierta * u[1], o[2] + abierta * u[2]],
        [o[0] + hasta * u[0], o[1] + hasta * u[1], o[2] + hasta * u[2]],
      ]);
      abierta = null;
    };
    let i = 0;
    while (i < ev.length) {
      const t0 = ev[i]!.t;
      while (i < ev.length && ev[i]!.t - t0 <= EPS) {
        suma[ev[i]!.k]! += ev[i]!.w;
        i++;
      }
      if (i >= ev.length) {
        cerrar(t0);
        break;
      }
      let nb = 0;
      let a: Vec3 | null = null;
      let b: Vec3 | null = null;
      for (let k = 0; k < suma.length; k++)
        if (suma[k] !== 0) {
          nb++;
          if (nb === 1) a = normales[k]!;
          else b = normales[k]!;
        }
      const suave = nb === 2 && Math.abs(a![0] * b![0] + a![1] * b![1] + a![2] * b![2]) >= SENO_SUAVE;
      if (nb && !suave) abierta ??= t0;
      else cerrar(t0);
    }
  }
  return r;
}

/**
 * El sólido en búferes: triángulos (en abanico de cada cara) con su objeto y su planta,
 * y las aristas de cada pieza, en Float32 respecto a `origen`.
 */
export function solido(f: ModeloFisico, origen: [number, number, number], compilado?: CompiladoSolido | null, o: OpcionesSolido = {}): Solido {
  const { piezas, notas } = piezasSolido(f, compilado, o);
  return solidoDePiezas(f, origen, piezas, notas);
}

/**
 * CO5: las zapatas de los pilares (`armado.zapatas`, fuera del modelo), como prismas bajo la base de
 * su pilar: la cara superior en la cota de la planta (la base del pilar) y el canto h hacia abajo; sin
 * medidas, el contorno provisional del dibujo y 0,5 m. Su id es el de selección (`<pilar>/Z`).
 */
export function piezasZapatas(f: ModeloFisico, zapatas: Readonly<Record<string, Zapata>>, vigas?: Readonly<Record<string, VigaCimentacion>>, combinadas?: Readonly<Record<string, ZapataCombinada>>, corridas?: Readonly<Record<string, ZapataCorrida>>, enc?: EncepadosDibujo): PiezaSolida[] {
  const indice = new Map((f.plantas ?? []).map((p, i) => [p.id, i]));
  const cotas = cotasPlantas(f.plantas ?? []);
  const r: PiezaSolida[] = [];
  for (const id of Object.keys(zapatas).sort()) {
    const z = zapatas[id]!;
    const g = geometriaZapata(f, id);
    const k = g ? indice.get(g.planta) : undefined;
    const z1 = k === undefined ? null : (cotas[k] ?? null);
    if (!g || k === undefined || z1 === null) continue;
    const c = contornoDibujo(g, z).contorno;
    const z0 = z1 - (z.h ?? 0.5);
    const abajo = c.map(([x, y]) => [x, y, z0] as Vec3);
    const arriba = c.map(([x, y]) => [x, y, z1] as Vec3);
    // El contorno va antihorario visto desde arriba (contornoZapata): la tapa de abajo, al revés
    const caras: Cara[] = [{ p: [...arriba] }, { p: [...abajo].reverse() }];
    for (let i = 0; i < c.length; i++) {
      const j = (i + 1) % c.length;
      caras.push({ p: [abajo[i]!, abajo[j]!, arriba[j]!, arriba[i]!] });
    }
    r.push({ id: idZapata(id), tipo: "zapata", planta: k, material: "hormigon", seccion: null, caras });
  }
  // EP3: los encepados (`<pilar>/E`), con sus micropilotes debajo, de 3 m como mucho
  const prisma = (c: readonly (readonly number[])[], z0: number, z1: number): Cara[] => {
    const [abajo, arriba] = [z0, z1].map((z) => c.map((q) => [q[0]!, q[1]!, z] as Vec3)) as [Vec3[], Vec3[]];
    return [{ p: [...arriba] }, { p: [...abajo].reverse() }, ...c.map((_, i) => ({ p: [abajo[i]!, abajo[(i + 1) % c.length]!, arriba[(i + 1) % c.length]!, arriba[i]!] }))];
  };
  for (const id of Object.keys(enc?.encepados ?? {}).sort()) {
    const g = geometriaZapata(f, id);
    const k = g ? indice.get(g.planta) : undefined;
    const z1 = k === undefined ? null : (cotas[k] ?? null);
    if (!g || k === undefined || z1 === null) continue;
    const d = dibujoEncepado(g, enc!.encepados[id]!, enc!);
    const z0 = z1 - d.h;
    const caras = prisma(d.contorno, z0, z1);
    for (const c of d.micropilotes) caras.push(...prisma(Array.from({ length: 16 }, (_, i) => [c[0] + d.radio * Math.cos((i * Math.PI) / 8), c[1] + d.radio * Math.sin((i * Math.PI) / 8)]), z0 - d.largo, z0));
    r.push({ id: idEncepado(id), tipo: "zapata", planta: k, material: "hormigon", seccion: null, caras });
  }
  // ZC: las combinadas, igual (su id, `<id>/ZC`)
  for (const id of Object.keys(combinadas ?? {}).sort()) {
    const z = combinadas![id]!;
    const g = geometriaCombinada(f, id, z);
    const k = g ? indice.get(g.planta) : undefined;
    const z1 = k === undefined ? null : (cotas[k] ?? null);
    if (!g || k === undefined || z1 === null) continue;
    const z0 = z1 - (z.h ?? 0.5);
    const abajo = g.contorno.map(([x, y]) => [x, y, z0] as Vec3);
    const arriba = g.contorno.map(([x, y]) => [x, y, z1] as Vec3);
    const caras: Cara[] = [{ p: [...arriba] }, { p: [...abajo].reverse() }];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      caras.push({ p: [abajo[i]!, abajo[j]!, arriba[j]!, arriba[i]!] });
    }
    r.push({ id: idCombinada(id), tipo: "zapata", planta: k, material: "hormigon", seccion: null, caras });
  }
  // MU5: las zapatas corridas, bajo la base de su muro, de una pieza (`<muro>/ZK`) y unidas en los quiebros
  // del muro (`plantaCorrida`): las caras de arriba y de abajo, la de cada tramo a inglete y las cuñas de los
  // quiebros cerrados (en un mismo plano: no se ven sus juntas); las de los lados, sólo por el contorno.
  // Sin medidas, con los vuelos y el canto provisionales del dibujo. En la junta con otro muro (§15), cortada
  // como se hormigona: de una pieza con la del otro
  const juntas = cortesCorridas(f, corridas);
  const conSigno = (a: readonly Vec2[]) => a.reduce((s, p, i) => s + p[0] * a[(i + 1) % a.length]![1] - a[(i + 1) % a.length]![0] * p[1], 0);
  const deUnaPieza = (c: { anillos: readonly Vec2[][]; trozos: readonly Vec2[][]; cunas: readonly Vec2[][] }, z0: number, z1: number): Cara[] => {
    const caras: Cara[] = [];
    // Arriba y abajo: cada trozo, antihorario visto desde arriba
    for (const t of [...c.trozos, ...c.cunas]) {
      const cc = conSigno(t) < 0 ? [...t].reverse() : t;
      caras.push({ p: cc.map(([x, y]) => [x, y, z1] as Vec3) }, { p: cc.map(([x, y]) => [x, y, z0] as Vec3).reverse() });
    }
    // Los lados, por el contorno: el de fuera antihorario y el de dentro horario (la zapata, a su izquierda)
    c.anillos.forEach((anillo, k) => {
      const cc = (conSigno(anillo) < 0) === (k === 0) ? [...anillo].reverse() : anillo;
      for (let i = 0; i < cc.length; i++) {
        const [a, b] = [cc[i]!, cc[(i + 1) % cc.length]!];
        caras.push({ p: [[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]] });
      }
    });
    return caras;
  };
  // EP4: los encepados corridos (`<muro>/EC`), igual, con los primeros metros de sus micropilotes
  for (const [id, d] of dibujosCorridos(f, enc)) {
    const k = indice.get(d.muro.desde);
    const z1 = k === undefined ? null : (cotas[k] ?? null);
    if (k === undefined || z1 === null) continue;
    const z0 = z1 - d.h;
    const caras = deUnaPieza(d.planta, z0, z1);
    if (!caras.length) continue;
    for (const c of d.micropilotes) caras.push(...prisma(Array.from({ length: 16 }, (_, i) => [c[0] + d.radio * Math.cos((i * Math.PI) / 8), c[1] + d.radio * Math.sin((i * Math.PI) / 8)]), z0 - d.largo, z0));
    r.push({ id: idEncepadoCorrido(id), tipo: "zapata", planta: k, material: "hormigon", seccion: null, caras });
  }
  for (const id of Object.keys(corridas ?? {}).sort()) {
    const z = corridas![id]!;
    const w = (f.muros ?? []).find((m) => m.id === id);
    const k = w ? indice.get(w.desde) : undefined;
    const z1 = k === undefined ? null : (cotas[k] ?? null);
    if (!w || k === undefined || z1 === null || !muroCimentado(f, w)) continue;
    const c = contornoCorrida(w, z, juntas.get(id));
    const z0 = z1 - (z.h ?? CANTO_PROVISIONAL_CORRIDA);
    const caras = deUnaPieza(c, z0, z1);
    if (caras.length) r.push({ id: idZapataCorrida(id), tipo: "zapata", planta: k, material: "hormigon", seccion: null, caras });
  }
  // CO5-j: las vigas de cimentación, de cara a cara de las zapatas, con la cara de arriba en la misma cota
  // (sin sección, 0,40 × 0,50 provisional). Su id, el de selección (`<id>/VC`; una centradora sin viga en el
  // proyecto, `<de>–<a>/VC`, el de su fila en Comprobación)
  for (const v of vigasCimentacionDibujo(f, { zapatas: zapatas as Record<string, Zapata>, ...(corridas ? { zapatasCorridas: corridas as Record<string, ZapataCorrida> } : {}), ...(vigas ? { vigasCimentacion: vigas as Record<string, VigaCimentacion> } : {}), ...(enc ? { encepados: enc.encepados as Record<string, Encepado>, ...(enc.micropilote ? { micropilote: enc.micropilote } : {}) } : {}) }, enc?.perforacion)) {
    const k = indice.get(v.planta);
    const z1 = k === undefined ? null : (cotas[k] ?? null);
    if (k === undefined || z1 === null || v.banda.length !== 4) continue;
    const z0 = z1 - (v.h ?? CANTO_PROVISIONAL);
    const abajo = v.banda.map(([x, y]) => [x, y, z0] as Vec3);
    const arriba = v.banda.map(([x, y]) => [x, y, z1] as Vec3);
    const caras: Cara[] = [{ p: [...arriba] }, { p: [...abajo].reverse() }];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      caras.push({ p: [abajo[i]!, abajo[j]!, arriba[j]!, arriba[i]!] });
    }
    // La centradora de una zapata corrida es de ella: se elige y se colorea con ella
    const suya = v.corrida ? r.find((x) => x.id === idZapataCorrida(v.de)) : undefined;
    if (suya) suya.caras.push(...caras);
    else r.push({ id: idVigaCimentacion(v.id ?? `${v.de}–${v.a}`), tipo: "zapata", planta: k, material: "hormigon", seccion: null, caras });
  }
  return r;
}

/** El sólido de unas piezas (`piezasSolido`, y las zapatas detrás): los búferes de la GPU. */
/** Las partes del segmento a–b que quedan fuera de los nudos (de las otras vigas que cruzan la suya). */
export function fueraDeNudos(a: Vec3, b: Vec3, nudos: readonly NudoViga[]): [Vec3, Vec3][] {
  const P = (t: number): Vec3 => (t <= 0 ? a : t >= 1 ? b : [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])]);
  let libres: Iv = [[0, 1]];
  const largo = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  if (!(largo > EPS)) return [[a, b]];
  for (const n of nudos) {
    let [t0, t1] = [0, 1];
    // Un semiespacio más: los valores de una función lineal en t0 y t1, y el trozo en que pasa de `tol`
    const corta = (f0: number, f1: number, tol: number) => {
      const [u0, u1] = [t0, t1];
      if (f0 <= tol && f1 <= tol) t1 = t0;
      else if (f0 <= tol) t0 = u0 + ((tol - f0) / (f1 - f0)) * (u1 - u0);
      else if (f1 <= tol) t1 = u0 + ((f0 - tol) / (f0 - f1)) * (u1 - u0);
    };
    const signo = Math.sign(areaConSigno(n.huella)) || 1;
    for (let i = 0; i < n.huella.length && t1 - t0 > EPS; i++) {
      const [p, q] = [n.huella[i]!, n.huella[(i + 1) % n.huella.length]!];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (l <= EPS) continue;
      const lado = (v: Vec3) => (signo * ((q[0] - p[0]) * (v[1] - p[1]) - (q[1] - p[1]) * (v[0] - p[0]))) / l;
      // Estrictamente dentro: una arista por la cara de la otra viga se queda
      corta(lado(P(t0)), lado(P(t1)), 1e-5);
    }
    const alto = (v: Vec3) => n.z1(v[0], v[1]) - v[2];
    const bajo = (v: Vec3) => v[2] - n.z0(v[0], v[1]);
    for (const f of [alto, bajo]) if (t1 - t0 > EPS) corta(f(P(t0)), f(P(t1)), -1e-5);
    if ((t1 - t0) * largo > 1e-6) libres = restarIv(libres, [[t0, t1]]);
  }
  return libres.filter(([x, y]) => (y - x) * largo > 1e-6).map(([x, y]) => [P(x), P(y)]);
}

/** El aparejo sobre las caras verticales de una pieza de fábrica: cada cara, en su plano (a lo largo, cota). */
export function juntasDe(caras: readonly Cara[]): [Vec3, Vec3][] {
  const r: [Vec3, Vec3][] = [];
  for (const { p } of caras) {
    // La dirección horizontal de la cara: el lado que más se aparta en planta. Si algún punto se sale de esa recta, no es vertical
    let d: Vec2 | null = null;
    let l = 0;
    for (const q of p) {
      const x: Vec2 = [q[0] - p[0]![0], q[1] - p[0]![1]];
      const h = Math.hypot(x[0], x[1]);
      if (h > l) [l, d] = [h, [x[0] / h, x[1] / h]];
    }
    if (!d || l < 1e-6) continue;
    const u = d[0] < -1e-9 || (Math.abs(d[0]) <= 1e-9 && d[1] < 0) ? ([-d[0], -d[1]] as Vec2) : d;
    const n = u[0] * p[0]![1] - u[1] * p[0]![0];
    if (p.some((q) => Math.abs(u[0] * q[1] - u[1] * q[0] - n) > 1e-6)) continue;
    const en = (s: number, z: number): Vec3 => [s * u[0] - n * u[1], s * u[1] + n * u[0], z];
    for (const [a, b] of aparejo([p.map((q): Vec2 => [q[0] * u[0] + q[1] * u[1], q[2]])])) r.push([en(a[0], a[1]), en(b[0], b[1])]);
  }
  return r;
}

export function solidoDePiezas(f: ModeloFisico, origen: [number, number, number], piezas: readonly PiezaSolida[], notas: readonly string[]): Solido {
  const objetos: Solido["objetos"] = [];
  const indice = new Map<string, number>();
  let nt = 0;
  for (const p of piezas) for (const c of [...p.caras, ...(p.casetones ?? [])]) nt += c.p.length - 2;
  const tri = new Float32Array(9 * nt);
  const obj = new Uint32Array(nt);
  const pl = new Uint16Array(nt);
  const cas = new Uint8Array(nt);
  const ar: number[] = [];
  const oa: number[] = [];
  const pa: number[] = [];
  const ju: number[] = [];
  const oj: number[] = [];
  const pj: number[] = [];
  const caja: Solido["caja"] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  let t = 0;
  for (const p of piezas) {
    let k = indice.get(p.id);
    if (k === undefined) {
      k = objetos.length;
      indice.set(p.id, k);
      objetos.push({ id: p.id, tipo: p.tipo, material: p.material, seccion: p.seccion });
    }
    for (const [ci, { p: q, chapa }] of [...p.caras, ...(p.casetones ?? [])].entries()) {
      for (const v of q)
        for (let a = 0; a < 3; a++) {
          if (v[a]! < caja[a]!) caja[a] = v[a]!;
          if (v[a]! > caja[a + 3]!) caja[a + 3] = v[a]!;
        }
      for (let i = 1; i < q.length - 1; i++) {
        for (const [j, v] of [q[0]!, q[i]!, q[i + 1]!].entries()) for (let a = 0; a < 3; a++) tri[9 * t + 3 * j + a] = v[a]! - origen[a]!;
        obj[t] = k;
        pl[t] = p.planta;
        cas[t] = chapa ? 2 : ci < p.caras.length ? 0 : 1;
        t++;
      }
    }
    if (p.material === "fabrica")
      for (const [a, b] of juntasDe(p.caras)) {
        for (const v of [a, b]) for (let i = 0; i < 3; i++) ju.push(v[i]! - origen[i]!);
        oj.push(k);
        pj.push(p.planta);
      }
    const aristas = p.nudos ? aristasDe(p.caras).flatMap(([a, b]) => fueraDeNudos(a, b, p.nudos!)) : aristasDe(p.caras);
    for (const [a, b] of [...aristas, ...(p.marcas ?? [])]) {
      for (const v of [a, b]) for (let i = 0; i < 3; i++) ar.push(v[i]! - origen[i]!);
      oa.push(k);
      pa.push(p.planta);
    }
  }
  const vacio = !Number.isFinite(caja[0]);
  return {
    origen,
    triangulos: tri,
    objeto: obj,
    planta: pl,
    caseton: cas,
    aristas: Float32Array.from(ar),
    objetoArista: Uint32Array.from(oa),
    plantaArista: Uint16Array.from(pa),
    juntas: Float32Array.from(ju),
    objetoJunta: Uint32Array.from(oj),
    plantaJunta: Uint16Array.from(pj),
    objetos,
    plantas: (f.plantas ?? []).map((x) => x.id),
    caja: vacio ? [0, 0, 0, 1, 1, 1] : caja,
    notas: [...notas],
  };
}
