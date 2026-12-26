/**
 * Escena preparada para el visor (V1, `docs/fem3d/visor.md` §3.1; desde I2, para WebGL,
 * `docs/fem3d/interfaz.md` §14): la misma escena de A4 (`agente/render/escena.ts`), con las formas
 * agrupadas en capas listas para la GPU, para que el hilo principal sólo las suba. El orden de
 * dibujo se conserva: se agrupan las primitivas seguidas con el mismo estilo y relleno, nunca se
 * reordenan.
 *
 * Cada capa lleva:
 * - los abanicos de triángulos de sus anillos (v0, vi, vi+1), para rellenarlos por stencil con el
 *   número de vueltas («nonzero»), sin triangular, así que no falla con ningún polígono. Las bandas
 *   de isovalores ya vienen orientadas; en las áreas, los anillos de cada polígono se orientan por
 *   su profundidad (`orientarAnillos`), para que cada uno salga como su `<path>` par-impar del SVG y
 *   los de la capa que se solapan se sumen (con la paridad de toda la capa, el cruce de dos vigas
 *   quedaba hueco);
 * - los segmentos de sus contornos (los anillos, cerrados) o de sus líneas, para los trazos.
 *
 * Las coordenadas van en Float32 respecto a `origen` (el centro de la caja de la escena), para no
 * perder precisión lejos del origen del modelo. Los glifos y los textos tienen tamaño en píxeles,
 * así que pasan tal cual, en coordenadas del modelo: el visor los coloca en pantalla en cada
 * encuadre; también los de las líneas rotuladas (las isolíneas), que dependen de la escala. Elegir
 * un objeto con el ratón y su resaltado se resuelven aquí, sobre las primitivas exactas de la escena.
 *
 * Puro: sin IO.
 */
import { dentro, type Escena, type Estilo, type Primitiva, type Texto, type Vec2 } from "../agente/render/escena.ts";
import type { LineaRotulada } from "../agente/render/isovalores.ts";

type Caja = [number, number, number, number];

/** Una capa: primitivas seguidas con el mismo estilo, relleno y forma. */
export interface Capa {
  estilo: Estilo;
  /** «area»: polígonos con huecos; «region»: bandas de isovalores; «trazo»: líneas abiertas. */
  forma: "area" | "region" | "trazo";
  relleno?: string;
  /** Triángulos en abanico de sus anillos (regla «nonzero»): x, y de 3 vértices por triángulo, respecto al origen. Vacío en los trazos. */
  abanicos: Float32Array;
  /** Segmentos de sus contornos o sus líneas: x0, y0, x1, y1, respecto al origen. */
  segmentos: Float32Array;
  /** Caja de sus vértices, respecto al origen (el rectángulo que cubre el stencil). */
  caja: Caja;
  /**
   * VC6: los trozos de `abanicos` y `segmentos` (índices de sus números, [a0, a1) y [s0, s1)) de cada
   * primitiva con objeto, para quitar en la vista lo de los objetos ocultos (`filtrarObjetos`).
   */
  trozos?: TrozoCapa[];
}

/** VC6: lo que una primitiva con objeto pone en su capa. */
export interface TrozoCapa {
  objeto: string;
  a0: number;
  a1: number;
  s0: number;
  s1: number;
}

export type Glifo = Extract<Primitiva, { tipo: "marca" } | { tipo: "flecha" }>;

export interface EscenaPreparada {
  titulo: string;
  cabecera: string[];
  /** Centro de la caja de la escena, en coordenadas del modelo: el origen de las capas. */
  origen: Vec2;
  capas: Capa[];
  glifos: Glifo[];
  textos: Texto[];
  /** Las líneas con un rótulo que se repite (isolíneas): sus rótulos, con `rotulosLineas` en cada escala. */
  lineasRotuladas: LineaRotulada[];
  leyenda: Escena["leyenda"];
  tituloLeyenda?: string;
  notas: string[];
  extremos: Escena["extremos"];
  caja: Escena["caja"];
  /**
   * La caja de lo que se encuadra (en coordenadas del modelo): las piezas, las cargas y los
   * resultados, sin los ejes de replanteo, las cotas ni las líneas de nivel, que pasan de largo de lo
   * dibujado. Sin nada de eso (una planta sólo con ejes), la caja de la escena.
   */
  cajaEncuadre: Escena["caja"];
  /** Sólo lo dibujado, sin los cruces de la retícula. */
  cajaPiezas: Escena["caja"];
  mapa?: Escena["mapa"];
}

/** Lo que no cuenta en el encuadre: los ejes, sus cotas y las líneas de nivel de un alzado. */
const FUERA_ENCUADRE: ReadonlySet<Estilo> = new Set(["eje", "eje-burbuja", "cota", "nivel"]);

/** El origen de las capas de una escena: el centro de su caja. */
export const origenDe = (e: Pick<Escena, "caja">): Vec2 => [(e.caja[0] + e.caja[2]) / 2, (e.caja[1] + e.caja[3]) / 2];

const areaConSigno = (r: readonly Vec2[]): number => {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j]![0] + r[i]![0]) * (r[i]![1] - r[j]![1]);
  return a / 2;
};

/**
 * Qué anillos de un polígono par-impar hay que recorrer al revés para que su número de vueltas sea
 * su paridad: antihorario los de profundidad par (el contorno, una isla en un hueco), horario los de
 * profundidad impar (los huecos). Así, con la regla «nonzero», cada polígono se rellena como en el
 * SVG y los de una misma capa que se solapan se suman en vez de anularse (dos vigas que se cruzan).
 */
export function orientarAnillos(anillos: readonly (readonly Vec2[])[]): boolean[] {
  return anillos.map((r, i) => {
    if (!r.length) return false;
    let prof = 0;
    for (let j = 0; j < anillos.length; j++) if (j !== i && anillos[j]!.length && dentro(r[0]!, anillos[j]!)) prof++;
    return areaConSigno(r) > 0 === (prof % 2 === 1);
  });
}

/** Lo que se va juntando de una capa, en números de JS (se pasa a Float32 al final). */
class Acumulador {
  readonly abanicos: number[] = [];
  readonly segmentos: number[] = [];
  readonly caja: Caja = [Infinity, Infinity, -Infinity, -Infinity];
  private readonly o: Vec2;
  constructor(o: Vec2) {
    this.o = o;
  }
  private punto(q: Vec2): [number, number] {
    const x = q[0] - this.o[0];
    const y = q[1] - this.o[1];
    if (x < this.caja[0]) this.caja[0] = x;
    if (y < this.caja[1]) this.caja[1] = y;
    if (x > this.caja[2]) this.caja[2] = x;
    if (y > this.caja[3]) this.caja[3] = y;
    return [x, y];
  }
  /** Un anillo: su contorno y, con `relleno`, su abanico; `invertir` lo recorre al revés (v0, vi+1, vi). */
  anillo(r: readonly Vec2[], relleno: boolean, invertir = false): void {
    if (!r.length) return;
    const p = r.map((q) => this.punto(q));
    for (let i = 0; i < p.length; i++) {
      const a = p[i]!;
      const b = p[(i + 1) % p.length]!;
      this.segmentos.push(a[0], a[1], b[0], b[1]);
    }
    if (relleno)
      for (let i = 1; i + 1 < p.length; i++) {
        const [b, c] = invertir ? [p[i + 1]!, p[i]!] : [p[i]!, p[i + 1]!];
        this.abanicos.push(p[0]![0], p[0]![1], b[0], b[1], c[0], c[1]);
      }
  }
  /** Un polígono con huecos (par-impar), con sus anillos orientados para la regla «nonzero» (`orientarAnillos`). */
  poligono(anillos: readonly (readonly Vec2[])[]): void {
    const inv = orientarAnillos(anillos);
    anillos.forEach((r, i) => this.anillo(r, true, inv[i]));
  }
  linea(r: readonly Vec2[]): void {
    const p = r.map((q) => this.punto(q));
    for (let i = 1; i < p.length; i++) this.segmentos.push(p[i - 1]![0], p[i - 1]![1], p[i]![0], p[i]![1]);
  }
}

/**
 * Una obra que empieza (una retícula con un pilar puesto): si lo dibujado ocupa menos de la mitad de
 * lo que ocupan los cruces de sus ejes, se encuadra también la retícula; con «Encuadrar» se quedaban
 * fuera los cruces donde aún no había nada.
 */
function conReticula(c: Caja, e: Escena): Caja {
  const ejes = e.primitivas.flatMap((p) => (p.tipo === "linea" && p.estilo === "eje" && p.puntos.length >= 2 ? [[p.puntos[0]!, p.puntos[p.puntos.length - 1]!] as const] : []));
  const r: Caja = [...c];
  for (let i = 0; i < ejes.length; i++)
    for (let j = i + 1; j < ejes.length; j++) {
      const [[a, b], [p, q]] = [ejes[i]!, ejes[j]!];
      const [u, v]: Vec2[] = [[b[0] - a[0], b[1] - a[1]], [q[0] - p[0], q[1] - p[1]]];
      const det = u![0] * v![1] - u![1] * v![0];
      if (Math.abs(det) <= 1e-9 * Math.hypot(...u!) * Math.hypot(...v!)) continue;
      const s = ((p[0] - a[0]) * v![1] - (p[1] - a[1]) * v![0]) / det;
      const t = ((p[0] - a[0]) * u![1] - (p[1] - a[1]) * u![0]) / det;
      if (s < -1e-9 || s > 1 + 1e-9 || t < -1e-9 || t > 1 + 1e-9) continue;
      const [x, y] = [a[0] + s * u![0], a[1] + s * u![1]];
      [r[0], r[1], r[2], r[3]] = [Math.min(r[0], x), Math.min(r[1], y), Math.max(r[2], x), Math.max(r[3], y)];
    }
  const area = (k: Caja) => Math.max(0.1, k[2] - k[0]) * Math.max(0.1, k[3] - k[1]);
  return area(c) < 0.5 * area(r) ? r : c;
}

export function prepararEscena(e: Escena): EscenaPreparada {
  const origen = origenDe(e);
  const capas: (Omit<Capa, "abanicos" | "segmentos" | "caja"> & { a: Acumulador; t: TrozoCapa[] })[] = [];
  const glifos: Glifo[] = [];
  const textos: Texto[] = [];
  const lineasRotuladas: LineaRotulada[] = [];
  const capa = (estilo: Estilo, forma: Capa["forma"], relleno: string | undefined): Acumulador => {
    const ult = capas[capas.length - 1];
    if (ult && ult.estilo === estilo && ult.forma === forma && ult.relleno === relleno) return ult.a;
    const a = new Acumulador(origen);
    capas.push({ estilo, forma, ...(relleno !== undefined ? { relleno } : {}), a, t: [] });
    return a;
  };
  // VC6: lo que pone una primitiva con objeto, en su capa (la última)
  const trozo = (objeto: string | undefined, a: Acumulador, poner: () => void) => {
    const [a0, s0] = [a.abanicos.length, a.segmentos.length];
    poner();
    if (objeto !== undefined) capas[capas.length - 1]!.t.push({ objeto, a0, a1: a.abanicos.length, s0, s1: a.segmentos.length });
  };
  const ce: Caja = [Infinity, Infinity, -Infinity, -Infinity];
  const enCaja = (q: Vec2) => {
    if (q[0] < ce[0]) ce[0] = q[0];
    if (q[1] < ce[1]) ce[1] = q[1];
    if (q[0] > ce[2]) ce[2] = q[0];
    if (q[1] > ce[3]) ce[3] = q[1];
  };
  for (const p of e.primitivas) {
    if (p.tipo !== "texto" && !FUERA_ENCUADRE.has(p.estilo)) {
      if (p.tipo === "poligono" || p.tipo === "region") for (const r of p.anillos) r.forEach(enCaja);
      else if (p.tipo === "linea") p.puntos.forEach(enCaja);
      else enCaja(p.p);
    }
    switch (p.tipo) {
      case "poligono": {
        const a = capa(p.estilo, "area", p.relleno);
        trozo(p.objeto, a, () => a.poligono(p.anillos));
        break;
      }
      case "region": {
        const a = capa(p.estilo, "region", p.relleno);
        for (const r of p.anillos) a.anillo(r, true);
        break;
      }
      case "linea": {
        const a = capa(p.estilo, "trazo", undefined);
        trozo(p.objeto, a, () => a.linea(p.puntos));
        if (p.rotulo) lineasRotuladas.push({ puntos: p.puntos, texto: p.rotulo });
        break;
      }
      case "marca":
      case "flecha":
        glifos.push(p);
        break;
      case "texto":
        textos.push(p);
        break;
    }
  }
  return {
    titulo: e.titulo,
    cabecera: e.cabecera,
    origen,
    capas: capas.map(({ a, t, ...c }) => ({ ...c, abanicos: new Float32Array(a.abanicos), segmentos: new Float32Array(a.segmentos), caja: a.caja, ...(t.length ? { trozos: t } : {}) })),
    glifos,
    textos,
    lineasRotuladas,
    leyenda: e.leyenda,
    ...(e.tituloLeyenda ? { tituloLeyenda: e.tituloLeyenda } : {}),
    notas: e.notas,
    extremos: e.extremos,
    caja: e.caja,
    cajaEncuadre: conReticula(ce[0] <= ce[2] ? ce : e.caja, e),
    cajaPiezas: ce[0] <= ce[2] ? ce : e.caja,
    ...(e.mapa ? { mapa: e.mapa } : {}),
  };
}

const ESTILOS_EJES: ReadonlySet<Estilo> = new Set(["eje", "eje-burbuja", "cota"]);

/**
 * La escena sin los ejes de replanteo (rectas, burbujas y sus nombres) ni las cotas entre ellos: el
 * botón «Ejes» de la barra de la vista. Los demás rótulos de clase `eje` (las cotas de las plantas en
 * un alzado) se quedan: sólo se quitan los de un objeto con burbuja.
 */
export function sinEjes(e: EscenaPreparada): EscenaPreparada {
  const ejes = new Set<string>();
  for (const g of e.glifos) if (g.estilo === "eje-burbuja" && g.objeto) ejes.add(g.objeto);
  return {
    ...e,
    capas: e.capas.filter((c) => !ESTILOS_EJES.has(c.estilo)),
    glifos: e.glifos.filter((g) => g.estilo !== "eje-burbuja"),
    textos: e.textos.filter((t) => t.clase !== "cota" && !(t.clase === "eje" && t.objeto !== undefined && ejes.has(t.objeto))),
    leyenda: e.leyenda.filter((l) => !l.estilo || !ESTILOS_EJES.has(l.estilo)),
  };
}

// ─── Aislar y ocultar (VC6) ─────────────────────────────────────────────────────────────────────

/** Lo que se aísla y se oculta en una vista (los de `FiltroVista` que no son del 3D). */
export interface FiltroObjetos {
  aislados?: readonly string[] | null;
  ocultos?: readonly string[];
}

/**
 * ¿Se ve un objeto con un filtro? Como en el 3D: no si está oculto, y con aislados, sólo si es uno de
 * ellos; lo de una pieza («<losa>/R1», un refuerzo) va con ella. null: el filtro no quita nada.
 */
export function visibleConFiltro(f: FiltroObjetos | undefined | null): ((objeto: string) => boolean) | null {
  if (!f || (!f.aislados && !f.ocultos?.length)) return null;
  const aislados = f.aislados ? new Set(f.aislados) : null;
  const ocultos = new Set(f.ocultos ?? []);
  const pieza = (o: string) => {
    const k = o.lastIndexOf("/");
    return k > 0 ? o.slice(0, k) : o;
  };
  return (o) => !ocultos.has(o) && !ocultos.has(pieza(o)) && (!aislados || aislados.has(o) || aislados.has(pieza(o)));
}

/**
 * VC6: la escena sin lo de los objetos que no se ven (sus trozos de las capas, sus glifos, sus
 * textos y sus extremos). Lo que no es de ningún objeto (ejes, plantas, isobandas) se queda.
 */
export function filtrarObjetos(e: EscenaPreparada, ve: (objeto: string) => boolean): EscenaPreparada {
  const capas = e.capas.map((c) => {
    const fuera = c.trozos?.filter((t) => !ve(t.objeto));
    if (!fuera?.length) return c;
    const quita = (v: Float32Array, rangos: [number, number][]) => {
      const n = rangos.reduce((s, [a, b]) => s + (b - a), 0);
      const r = new Float32Array(v.length - n);
      let [k, i] = [0, 0];
      for (const [a, b] of rangos.sort((x, y) => x[0] - y[0])) {
        r.set(v.subarray(i, a), k);
        k += a - i;
        i = b;
      }
      r.set(v.subarray(i), k);
      return r;
    };
    // Sin sus trozos: los índices ya no valen (se filtra siempre la escena entera)
    const { trozos: _t, ...resto } = c;
    return { ...resto, abanicos: quita(c.abanicos, fuera.map((t) => [t.a0, t.a1])), segmentos: quita(c.segmentos, fuera.map((t) => [t.s0, t.s1])) };
  });
  const v = (o: string | undefined) => o === undefined || ve(o);
  return { ...e, capas, glifos: e.glifos.filter((g) => v(g.objeto)), textos: e.textos.filter((t) => v(t.objeto)), extremos: e.extremos.filter((x) => v(x.objeto)) };
}

// ─── Elegir con el ratón ────────────────────────────────────────────────────────────────────────

function distanciaSegmento(q: Vec2, a: Vec2, b: Vec2): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dy);
}

function areaAbs(r: readonly Vec2[]): number {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j]![0] - r[i]![0]) * (r[j]![1] + r[i]![1]);
  return Math.abs(a / 2);
}

/** Dentro de un polígono con huecos (par-impar). */
const dentroAnillos = (q: Vec2, anillos: readonly (readonly Vec2[])[]) => anillos.reduce((c, r) => (dentro(q, r) ? !c : c), false);

/** La tolerancia de un clic en una vista 2D, px. */
export const RADIO_CLIC = 6;

/** Lo que se resalta de unos objetos: sus formas como capas (relleno y trazo) y sus glifos. */
export interface Eleccion {
  /** El primero de `objetos` (el principal). */
  objeto: string;
  objetos: string[];
  origen: Vec2;
  /** Abanicos de sus polígonos y segmentos de sus contornos y líneas, respecto al origen. */
  abanicos: Float32Array;
  segmentos: Float32Array;
  caja: Caja;
  /** Dónde están sus glifos (m). */
  puntos: Vec2[];
}

/**
 * El objeto de la escena bajo el punto q (m), con una tolerancia de `radio` m para las líneas y los
 * glifos. Gana lo más pequeño: un glifo o una línea cercanos antes que un polígono, y de los
 * polígonos que lo contienen, el de menor área (un pilar antes que la losa que lo rodea). Las
 * rectas de los niveles pasan por todo, así que van detrás de todo. Un eje de replanteo sólo se
 * elige por su burbuja, entera (su recta no: al elegir un forjado o un pilar se cogía el eje).
 * A la misma medida, una carga gana a la pieza que tiene debajo (la de superficie en todo un forjado,
 * la lineal por el eje de una viga). `radio` es el de `RADIO_CLIC` px. Con `admite`, sólo lo que admite,
 * y un polígono también desde fuera, con su contorno a menos de `radio`.
 */
/**
 * `tras`: lo elegido hasta ahora. Si es una carga que está exactamente encima de otras (dos en el mismo
 * paño), el clic da la siguiente: sólo se podía elegir la primera.
 *
 * Una zona de incendio tapa media planta y su contorno suele ir por el eje de las vigas: se elige por su
 * rótulo o por su contorno, nunca por dentro. En el contorno gana a los forjados, pero no a las demás
 * piezas; otro clic en el mismo sitio pasa de la pieza a la zona (y de una zona a la de al lado).
 */
export function objetoEn(e: Escena, q: Vec2, radio: number, admite?: (objeto: string) => boolean, tras?: string): string | null {
  const pieza = piezaEn(e, q, radio, admite, tras);
  const zonas = zonasEn(e, q, radio, admite);
  if (!zonas.length) return pieza?.objeto ?? null;
  const rotulo = zonas.some((z) => z.rotulo);
  const ids = zonas.filter((z) => !rotulo || z.rotulo).map((z) => z.objeto);
  const lista = !pieza ? ids : rotulo ? [...ids, pieza.objeto] : pieza.superficie ? ids : [pieza.objeto, ...ids];
  return lista[(tras === undefined ? 0 : lista.indexOf(tras) + 1) % lista.length]!;
}

/** Lo que cubre un forjado entero: detrás del contorno de una zona de incendio. */
const SUPERFICIES: ReadonlySet<Estilo> = new Set<Estilo>(["losa", "losa-reticular", "pano", "pano-viguetas", "chapa-nervio", "vigueta", "nervio", "faldon", "forjado-direccion", "forjado-pendiente"]);

/** Las zonas de incendio con el rótulo o el contorno bajo q: primero las que lo contienen, después la más cercana. */
function zonasEn(e: Escena, q: Vec2, radio: number, admite?: (objeto: string) => boolean): { objeto: string; rotulo: boolean }[] {
  const px = radio / RADIO_CLIC;
  const r = new Map<string, { objeto: string; rotulo: boolean; dentro: boolean; d: number }>();
  for (const p of e.primitivas) {
    if (p.tipo !== "poligono" || p.estilo !== "zona-incendio" || p.objeto === undefined || (admite && !admite(p.objeto))) continue;
    const c = p.anillos[0]!;
    let d = Infinity;
    for (let i = 0; i < c.length; i++) d = Math.min(d, distanciaSegmento(q, c[i]!, c[(i + 1) % c.length]!));
    // El rótulo va centrado en su punto: ~6,5 px por carácter de 12 px
    const rotulo = e.primitivas.some((t) => t.tipo === "texto" && t.objeto === p.objeto && Math.abs(q[0] - t.p[0]) <= (t.texto.length * 3.25 + 4) * px && Math.abs(q[1] - t.p[1]) <= (t.tamano / 2 + 4) * px);
    if (rotulo || d <= radio) r.set(p.objeto, { objeto: p.objeto, rotulo, dentro: dentro(q, c), d });
  }
  return [...r.values()].sort((a, b) => Number(b.dentro) - Number(a.dentro) || a.d - b.d);
}

/** La pieza (todo menos las zonas de incendio) bajo q, y si es sólo la superficie de un forjado. */
function piezaEn(e: Escena, q: Vec2, radio: number, admite?: (objeto: string) => boolean, tras?: string): { objeto: string; superficie: boolean } | null {
  let mejor: { objeto: string; prioridad: number; medida: number; carga: boolean; superficie: boolean } | null = null;
  let iguales: string[] = [];
  const proponer = (objeto: string | undefined, prioridad: number, medida: number, estilo: Estilo) => {
    if (!objeto || (admite && !admite(objeto))) return;
    const carga = estilo.startsWith("carga-");
    const empate = !!mejor && prioridad === mejor.prioridad && Math.abs(medida - mejor.medida) <= 1e-9 * Math.max(1, medida);
    if (empate && carga && mejor!.carga && !iguales.includes(objeto)) iguales.push(objeto);
    if (!mejor || prioridad > mejor.prioridad || (empate ? carga && !mejor.carga : prioridad === mejor.prioridad && medida < mejor.medida)) [mejor, iguales] = [{ objeto, prioridad, medida, carga, superficie: SUPERFICIES.has(estilo) }, [objeto]];
  };
  for (const p of e.primitivas) {
    switch (p.tipo) {
      case "marca":
      case "flecha": {
        const d = Math.hypot(q[0] - p.p[0], q[1] - p.p[1]);
        const r = p.tipo === "marca" && p.estilo === "eje-burbuja" ? (radio * Math.max(RADIO_CLIC, p.radio)) / RADIO_CLIC : radio;
        if (d <= r) proponer(p.objeto, 3, d, p.estilo);
        break;
      }
      case "linea":
        if (p.estilo === "eje") break;
        for (let i = 1; i < p.puntos.length; i++) {
          const d = distanciaSegmento(q, p.puntos[i - 1]!, p.puntos[i]!);
          if (d <= radio) proponer(p.objeto, p.estilo === "nivel" ? 0 : 2, d, p.estilo);
        }
        break;
      case "poligono":
        if (p.estilo === "zona-incendio") break;
        if (dentroAnillos(q, p.anillos)) proponer(p.objeto, 1, areaAbs(p.anillos[0]!), p.estilo);
        else if (admite && p.objeto !== undefined && admite(p.objeto)) {
          // Con un filtro (Comprobación: sólo los pilares), lo que se quiere es pequeño: un clic junto a
          // su contorno (a menos del radio) también lo coge, detrás de lo que lo contiene
          let d = Infinity;
          for (const r of p.anillos) for (let i = 0; i < r.length; i++) d = Math.min(d, distanciaSegmento(q, r[i]!, r[(i + 1) % r.length]!));
          if (d <= radio) proponer(p.objeto, 0.5, d, p.estilo);
        }
        break;
      default:
        break;
    }
  }
  const k = tras === undefined ? -1 : iguales.indexOf(tras);
  if (k >= 0) return { objeto: iguales[(k + 1) % iguales.length]!, superficie: false };
  return mejor;
}

/** El objeto bajo un punto, ya resaltado (null si no hay ninguno). Con `admite`, sólo los que admite. */
export function elegir(e: Escena, q: Vec2, radio: number, admite?: (objeto: string) => boolean, tras?: string): Eleccion | null {
  const o = objetoEn(e, q, radio, admite, tras);
  return o ? resaltar(e, [o]) : null;
}

/** D1: lo dibujado dentro de un muro no se resalta con él: su huella basta, y un halo por horquilla la taparía. */
const SIN_HALO: ReadonlySet<Estilo> = new Set<Estilo>(["armado-borde", "armado-borde-falta", "armado-horquilla"]);

/** Todo lo que la escena dibuja de unos objetos, para resaltarlo (null si no dibuja ninguno). */
export function resaltar(e: Escena, objetos: readonly string[]): Eleccion | null {
  const ids = new Set(objetos);
  const origen = origenDe(e);
  const a = new Acumulador(origen);
  const puntos: Vec2[] = [];
  const vistos = new Set<string>();
  for (const p of e.primitivas) {
    if (!("objeto" in p) || p.objeto === undefined || !ids.has(p.objeto) || (p.tipo !== "texto" && SIN_HALO.has(p.estilo))) continue;
    vistos.add(p.objeto);
    if (p.tipo === "poligono") a.poligono(p.anillos);
    else if (p.tipo === "linea") a.linea(p.puntos);
    else if (p.tipo === "marca" || p.tipo === "flecha") puntos.push(p.p);
  }
  const presentes = objetos.filter((o) => vistos.has(o));
  if (!presentes.length) return null;
  return { objeto: presentes[0]!, objetos: presentes, origen, abanicos: new Float32Array(a.abanicos), segmentos: new Float32Array(a.segmentos), caja: a.caja, puntos };
}

// ─── Elegir por ventana ─────────────────────────────────────────────────────────────────────────

/** ¿Corta el segmento ab el rectángulo? */
function segmentoToca(a: Vec2, b: Vec2, c: Caja): boolean {
  const en = (q: Vec2) => q[0] >= c[0] && q[0] <= c[2] && q[1] >= c[1] && q[1] <= c[3];
  if (en(a) || en(b)) return true;
  // Liang–Barsky
  let [t0, t1] = [0, 1];
  const d: Vec2 = [b[0] - a[0], b[1] - a[1]];
  for (const [p, q] of [
    [-d[0], a[0] - c[0]],
    [d[0], c[2] - a[0]],
    [-d[1], a[1] - c[1]],
    [d[1], c[3] - a[1]],
  ] as const) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return false;
  }
  return true;
}

/**
 * Los objetos de una ventana (m): con «dentro», los que tienen todo lo dibujado dentro de ella (de
 * izquierda a derecha, como CYPECAD y AutoCAD); con «toca», los que tienen algo dentro o la cortan
 * (de derecha a izquierda). En el orden de la escena. Los ejes de replanteo, por sus burbujas. Las zonas de
 * incendio, no: una ventana es para piezas, y con ella Supr se las llevaría sin querer.
 */
export function elegirVentana(e: Escena, c: Caja, modo: "dentro" | "toca", admite?: (objeto: string) => boolean): string[] {
  const en = (q: Vec2) => q[0] >= c[0] && q[0] <= c[2] && q[1] >= c[1] && q[1] <= c[3];
  const estado = new Map<string, boolean>();
  const orden: string[] = [];
  const marcar = (o: string, v: boolean) => {
    if (!estado.has(o)) orden.push(o);
    estado.set(o, modo === "dentro" ? (estado.get(o) ?? true) && v : (estado.get(o) ?? false) || v);
  };
  const esquinas: Vec2[] = [
    [c[0], c[1]],
    [c[2], c[1]],
    [c[2], c[3]],
    [c[0], c[3]],
  ];
  for (const p of e.primitivas) {
    if (!("objeto" in p) || p.objeto === undefined || p.tipo === "texto") continue;
    if (admite && !admite(p.objeto)) continue;
    if ((p.tipo === "linea" && p.estilo === "eje") || (p.tipo === "poligono" && p.estilo === "zona-incendio")) continue;
    if (p.tipo === "marca" || p.tipo === "flecha") {
      marcar(p.objeto, en(p.p));
      continue;
    }
    const anillos = p.tipo === "linea" ? [p.puntos] : p.anillos;
    if (modo === "dentro") marcar(p.objeto, anillos.every((r) => r.every(en)));
    else {
      let toca = false;
      for (const r of anillos) {
        const n = p.tipo === "linea" ? r.length - 1 : r.length;
        for (let i = 0; i < n && !toca; i++) toca = segmentoToca(r[i]!, r[(i + 1) % r.length]!, c);
      }
      // La ventana entera dentro de un polígono también lo toca
      if (!toca && p.tipo !== "linea") toca = esquinas.some((q) => dentroAnillos(q, p.anillos));
      marcar(p.objeto, toca);
    }
  }
  return orden.filter((o) => estado.get(o));
}
