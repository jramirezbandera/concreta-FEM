/**
 * Fase PL, PL3 (`docs/fem3d/planos.md` §10): el despiece de los refuerzos de una losa maciza o reticular.
 * Del armado (cada refuerzo, un rectángulo con sus barras) salen las barras una a una: en cada nervio que
 * arma o cada separación, de dónde a dónde va, sus patillas y su largo.
 *
 * Puro y sin números de cálculo: no cambia lo que se comprueba. Las reglas de obra sólo alargan las
 * barras más allá de donde la comprobación cuenta con ellas, y son las del despiece de las vigas:
 *
 *  - **Una punta dentro de la losa** queda como está, recta: al proponer ya lleva su decalaje y su anclaje.
 *    A menos de 15 cm del borde, o de la cara del apoyo que lo remata, llega a él.
 *  - **En el borde del hormigón** (el de la losa o la cara de fuera de la viga o el muro que la remata, y
 *    el de un hueco), hasta el recubrimiento y con patilla: la mayor de 10 Ø y lo que le falta a lo recto
 *    desde la cara de dentro del apoyo hasta 0,7·lb, al alza a 5 cm. Si no cabe en el canto, la que cabe, y
 *    se avisa. En un borde sin viga ni muro, la de 10 Ø las superiores; las inferiores, rectas.
 *  - **Las barras de un refuerzo que doblan casi en el mismo sitio** (unas en el pilar y otras en su viga, a
 *    menos de 20 cm), iguales: la punta de la que menos entra y la patilla de la que más pide.
 *  - **En un borde con hormigón al otro lado** (otra losa, o un muro largo), sigue recta hasta anclarse:
 *    lb desde la cara del apoyo, al alza a 5 cm.
 *  - **Un hueco** corta la barra en dos, y un trozo de menos de 1 m se alarga hacia dentro de la losa hasta 1 m.
 *  - **Más de 12 m** (`BARRA_MAXIMA`): en piezas iguales que se solapan `SOLAPE`·lb.
 *  - **Cuántas:** a una separación, el ancho entre la separación, al alza, repartidas en el ancho; por
 *    nervio, las suyas en el eje de cada nervio que cae en el ancho.
 *
 * El anclaje, el básico a fyd (`lb,rqd`, CE A19 §8.4.3).
 */
import type { Vec2 } from "../compilador/fisico.ts";
import { puntoEnPoligono, puntoEnRegion, trozosSegmento, type Region } from "../compilador/poligonos.ts";
import { DATOS_ARMADO, DIAMETROS, type ArmadoForjado, type ArmaduraForjado, type BarrasForjado, type DatosArmado } from "./armado.ts";
import { getFyd } from "./concreta/data/materials.ts";
import { computeAnchorage, fctmAdherencia } from "./concreta/lib/calculations/rcSlabs.ts";
import { ANCLAJE_CON_PATILLA, APOYO_LARGO, BARRA_MAXIMA, MODULO_BARRA, PATILLA_MINIMA, pesoBarra, SOLAPE } from "./despieceVigas.ts";
import { nerviosDeRefuerzo, refuerzosDibujados, type RefuerzoDibujado } from "./dibujoArmado.ts";

/** Una punta a menos de esto del borde de la losa, o de la cara del apoyo que lo remata, llega a él, m. */
export const JUNTO_AL_BORDE = 0.15;
/** Dos barras de un refuerzo que doblan a menos de esto una de otra se cortan iguales, m. */
export const DOBLAN_JUNTAS = 0.2;
/** Lo menos que mide el trozo de barra que deja un hueco, si la losa da para ello, m. */
export const TROZO_MINIMO = 1;
/** Hasta dónde se mira por fuera de un refuerzo, m. */
const ALCANCE = 3;
const EPS = 1e-6;

/** Lo que rodea a una losa: por dónde puede seguir una barra suya y qué la sujeta en sus bordes. */
export interface EntornoLosa {
  /** La losa, con sus huecos. */
  region: Region;
  /** Otros forjados por los que sus barras siguen como si fueran el mismo (las viguetas que pasan de un paño al siguiente). */
  sigue?: readonly Region[];
  /** Canto, m. */
  canto: number;
  fck: number;
  eje1?: number;
  /** Los ejes de sus nervios, en un reticular: los que corren según el eje 2 (`x`) y según el 1 (`y`), `reticulaLosa`. */
  nervios?: { x: readonly number[]; y: readonly number[] };
  /** Otras losas a su misma cota. */
  vecinas: readonly Region[];
  /** Lo que sujeta sus bordes: vigas y muros de hormigón y pilares, con su canto en m (∞, en un muro o un pilar la patilla cabe siempre). */
  apoyos: readonly { anillo: readonly Vec2[]; canto: number }[];
  /** Metros reales por metro en planta, según el eje 1 y según el 2 (una losa inclinada). */
  escala?: { x: number; y: number };
}

export interface TramoBarra {
  /** De dónde a dónde va lo recto, en el s del refuerzo, m (en planta). */
  s: [number, number];
  /** La patilla de cada punta, m (0, recta). */
  patillas: [number, number];
  /** El largo de una barra con sus patillas y, si va en piezas, con sus solapes, m. */
  largo: number;
  /** De más de 12 m: cada pieza en planta; se cruzan lo que solapan. */
  piezas?: [number, number][];
}

export interface LineaRefuerzo {
  /** Por dónde va, en el t del refuerzo, m. */
  t: number;
  tramos: TramoBarra[];
}

export interface RefuerzoDespiezado {
  x: RefuerzoDibujado;
  barras: BarrasForjado;
  diametro: number;
  /** Barras en cada línea: las de cada nervio, o una. */
  porLinea: number;
  lineas: LineaRefuerzo[];
  /** Barras en total (las de dos trozos de un hueco cuentan dos; las piezas de una solapada, una). */
  n: number;
  /** El largo de la más corta y el de la más larga, m. */
  largos: [number, number];
  /** Lo que solapa una barra en piezas, m. */
  solape?: number;
  kg: number;
}

export interface DespieceLosa {
  refuerzos: RefuerzoDespiezado[];
  /** kg. */
  acero: number;
  /** Lo que no cabe, por armadura. */
  avisos: { armadura: ArmaduraForjado; texto: string }[];
}

const alModulo = (x: number) => Math.ceil(x / MODULO_BARRA - 1e-6) * MODULO_BARRA;
const abajo = (x: number) => Math.floor(x / MODULO_BARRA + 1e-6) * MODULO_BARRA;
/** Al cm, al alza: una barra no se corta más corta de lo que pide. */
const alCm = (x: number) => Math.ceil(x * 100 - 1e-6) / 100;
const cm = (x: number) => String(Math.round(x * 100));

/** El anclaje básico de una barra a fyd (`lb,rqd`), m, en un canto dado (m). */
export function anclajeBasico(diametro: number, fck: number, datos: DatosArmado | undefined, cara: "inferior" | "superior", canto: number): number {
  return computeAnchorage(diametro, fctmAdherencia(fck), getFyd(datos?.fyk ?? DATOS_ARMADO.fyk), cara === "superior" ? "sup" : "inf", 1000 * canto).lb_rqd / 1000;
}

/** Los tramos de la recta de un refuerzo en los que se cumple algo, en su s. */
function intervalos(x: Pick<RefuerzoDibujado, "d" | "n">, t: number, [a, b]: readonly [number, number], anillos: readonly (readonly Vec2[])[], dentro: (q: Vec2) => boolean): [number, number][] {
  const en = (s: number): Vec2 => [s * x.d[0] + t * x.n[0], s * x.d[1] + t * x.n[1]];
  const S = (q: Vec2) => q[0] * x.d[0] + q[1] * x.d[1];
  const r: [number, number][] = [];
  for (const [p, q] of trozosSegmento(en(a), en(b), anillos, dentro)) {
    const [u, v] = [S(p), S(q)];
    const z = r[r.length - 1];
    if (z && u - z[1] < 2e-3) z[1] = v;
    else r.push([u, v]);
  }
  return r;
}

/** Las barras de los refuerzos de una losa. */
export function despieceLosa(armado: Pick<ArmadoForjado, "refuerzos"> | undefined, e: EntornoLosa, datos?: DatosArmado): DespieceLosa {
  const rec = (datos?.recubrimiento ?? DATOS_ARMADO.recubrimiento) / 1000;
  const fyd = getFyd(datos?.fyk ?? DATOS_ARMADO.fyk);
  const fctm = fctmAdherencia(e.fck);
  const lb = new Map(DIAMETROS.map((o) => [o, (["inf", "sup"] as const).map((c) => computeAnchorage(o, fctm, fyd, c, 1000 * e.canto).lb_rqd / 1000)] as const));
  const suyas = [e.region, ...(e.sigue ?? [])];
  const anillosPropios = suyas.flatMap((r) => [r.contorno, ...r.huecos]);
  const regiones = [...suyas, ...e.vecinas];
  const anillosTodos = [...regiones.flatMap((r) => [r.contorno, ...r.huecos]), ...e.apoyos.map((a) => a.anillo)];
  const hormigon = (q: Vec2) => regiones.some((r) => puntoEnRegion(q, r)) || e.apoyos.some((a) => puntoEnPoligono(q, a.anillo));
  /** Las patillas que no caben: por diámetro y armadura, la que pide y la que cabe. */
  const cortas = new Map<string, [number, number]>();
  /** Dónde acaba una barra: recta, o con la patilla que le pide su anclaje (`pide`, sin redondear) y la que cabe. */
  type Punta = { x: number; pide?: number; cabe?: number };

  const refuerzos = refuerzosDibujados(e.eje1, armado).map((x): RefuerzoDespiezado => {
    const barras = armado!.refuerzos![x.indice]!.barras;
    const diametro = barras.diametro;
    const anclaje = (lb.get(diametro) ?? [40 * diametro / 1000, 57 * diametro / 1000])[x.cara === "superior" ? 1 : 0]!;
    const k = (x.armadura[0] === "x" ? e.escala?.x : e.escala?.y) ?? 1;
    const solape = alModulo(SOLAPE * anclaje);
    // Por dónde van
    const ancho = x.t[1] - x.t[0];
    const ejes = e.nervios ? nerviosDeRefuerzo(x, x.armadura[0] === "x" ? e.nervios.y : e.nervios.x) : [];
    const porLinea = barras.n ?? 1;
    const nSep = barras.separacion ? Math.max(1, Math.ceil(ancho / (barras.separacion / 1000) - 1e-6)) : 1;
    const ts = barras.n !== undefined ? (ejes.length ? ejes : [(x.t[0] + x.t[1]) / 2]) : Array.from({ length: nSep }, (_, i) => x.t[0] + ((i + 0.5) * ancho) / nSep);

    const enBruto = ts.map((t): { t: number; puntas: [Punta, Punta][] } => {
      const rango = [x.s[0] - ALCANCE, x.s[1] + ALCANCE] as const;
      const propios = intervalos(x, t, rango, anillosPropios, (q) => suyas.some((r) => puntoEnRegion(q, r)));
      const todo = intervalos(x, t, rango, anillosTodos, hormigon);
      const apoyos = e.apoyos.flatMap((a) => intervalos(x, t, rango, [a.anillo], (q) => puntoEnPoligono(q, a.anillo)).map((s) => ({ s, canto: a.canto })));
      /** Dónde acaba una barra que llega a `s` por un lado de un trozo de la losa. */
      const punta = (s: number, borde: number, sentido: 1 | -1): Punta => {
        const h = todo.find(([a, b]) => borde - sentido * 1e-3 >= a && borde - sentido * 1e-3 <= b);
        const fin = h ? h[sentido > 0 ? 1 : 0] : borde;
        // Los apoyos que rematan el borde, y su cara de dentro
        const enElBorde = apoyos.filter((a) => a.s[1] > Math.min(borde, fin) - 0.02 && a.s[0] < Math.max(borde, fin) + 0.02 && sentido * (a.s[sentido > 0 ? 0 : 1] - borde) < 0.02);
        // Un apoyo que corre a lo largo de la barra no la remata, si hay otro que la cruza
        const cruzan = enElBorde.filter((a) => sentido * (borde - a.s[sentido > 0 ? 0 : 1]) <= APOYO_LARGO + EPS);
        const suyos = cruzan.length ? cruzan : enElBorde;
        const cara = !suyos.length ? borde : sentido > 0 ? Math.min(...suyos.map((a) => a.s[0])) : Math.max(...suyos.map((a) => a.s[1]));
        if (sentido * (cara - s) > JUNTO_AL_BORDE + EPS && sentido * (borde - s) > JUNTO_AL_BORDE + EPS) return { x: s };
        if (!suyos.length) {
          const largo = (sentido * (fin - borde)) * k;
          if (largo > anclaje + rec) return { x: borde + (sentido * alModulo(anclaje)) / k };
          return { x: fin - (sentido * rec) / k, ...(x.cara === "superior" ? { pide: 0, cabe: abajo(e.canto - 2 * rec) } : {}) };
        }
        const disponible = sentido * (fin - cara) * k - rec;
        if (disponible > APOYO_LARGO && anclaje <= disponible + EPS) {
          const recta = cara + (sentido * Math.min(alModulo(anclaje), disponible)) / k;
          return { x: sentido > 0 ? Math.max(recta, s) : Math.min(recta, s) };
        }
        return { x: fin - (sentido * rec) / k, pide: ANCLAJE_CON_PATILLA * anclaje - disponible, cabe: abajo(Math.max(e.canto, ...suyos.map((a) => a.canto)) - 2 * rec) };
      };
      return {
        t,
        puntas: propios.flatMap(([a0, b0]): [Punta, Punta][] => {
          let [a, b] = [Math.max(a0, x.s[0]), Math.min(b0, x.s[1])];
          if (b - a < 0.1) return [];
          const [cortaA, cortaB] = [a0 > x.s[0] + JUNTO_AL_BORDE, b0 < x.s[1] - JUNTO_AL_BORDE];
          if (cortaA && !cortaB) b = Math.max(b, Math.min(b0, a + TROZO_MINIMO));
          if (cortaB && !cortaA) a = Math.min(a, Math.max(a0, b - TROZO_MINIMO));
          return [[punta(a, a0, -1), punta(b, b0, 1)]];
        }),
      };
    });
    // Las que doblan casi en el mismo sitio, iguales
    for (const [i, sentido] of [[0, -1], [1, 1]] as const) {
      const doblan = enBruto.flatMap((l) => l.puntas.map((q) => q[i])).filter((q) => q.pide !== undefined);
      const originales = doblan.map((q) => ({ ...q }));
      for (const [j, q] of doblan.entries()) {
        const juntas = originales.filter((o) => Math.abs(o.x - originales[j]!.x) < DOBLAN_JUNTAS - EPS);
        q.x = sentido > 0 ? Math.min(...juntas.map((o) => o.x)) : Math.max(...juntas.map((o) => o.x));
        q.pide = Math.max(...juntas.map((o) => o.pide! + sentido * (o.x - q.x) * k));
        q.cabe = Math.min(...juntas.map((o) => o.cabe!));
      }
    }
    const patilla = (q: Punta): number => {
      if (q.pide === undefined) return 0;
      const pide = alModulo(Math.max(q.pide, (PATILLA_MINIMA * diametro) / 1000));
      const cabe = Math.max(0, q.cabe!);
      if (q.pide > cabe + EPS) {
        const clave = `${diametro} ${x.armadura}`;
        const ya = cortas.get(clave);
        if (!ya || pide > ya[0]) cortas.set(clave, [pide, cabe]);
      }
      return Math.min(pide, cabe);
    };
    const lineas = enBruto.map(({ t, puntas }): LineaRefuerzo => {
      const tramos = puntas.map(([i, f]): TramoBarra => {
        const s: [number, number] = [i.x, f.x];
        const patillas: [number, number] = [patilla(i), patilla(f)];
        const recto = (s[1] - s[0]) * k;
        const largo = alCm(recto + patillas[0] + patillas[1]);
        if (largo <= BARRA_MAXIMA + EPS) return { s, patillas, largo };
        // Piezas iguales, las menos posibles
        let m = 2;
        const pieza = () => alModulo((recto + (m - 1) * solape) / m);
        while (pieza() + Math.max(...patillas) > BARRA_MAXIMA + EPS) m++;
        const L = pieza();
        const paso = (recto - L) / (m - 1);
        const piezas = Array.from({ length: m }, (_, j): [number, number] => [s[0] + (j * paso) / k, s[0] + (j * paso + L) / k]);
        return { s, patillas, largo: alCm(m * L + patillas[0] + patillas[1]), piezas };
      });
      return { t, tramos };
    }).filter((l) => l.tramos.length);

    const tramos = lineas.flatMap((l) => l.tramos);
    const largos = tramos.map((z) => z.largo);
    return {
      x,
      barras,
      diametro,
      porLinea,
      lineas,
      n: porLinea * tramos.length,
      largos: tramos.length ? [Math.min(...largos), Math.max(...largos)] : [0, 0],
      ...(tramos.some((z) => z.piezas) ? { solape } : {}),
      kg: porLinea * largos.reduce((a, b) => a + b, 0) * pesoBarra(diametro),
    };
  });
  const avisos = [...cortas].sort(([a], [b]) => (a < b ? -1 : 1)).map(([clave, [pide, cabe]]) => {
    const [o, armadura] = clave.split(" ") as [string, ArmaduraForjado];
    return { armadura, texto: `las barras Ø${o} ${armadura.endsWith("sup") ? "superiores" : "inferiores"} que acaban en un borde piden una patilla de ${cm(pide)} cm para anclarse y en el canto cabe una de ${cm(cabe)}.` };
  });
  return { refuerzos, acero: refuerzos.reduce((s, r) => s + r.kg, 0), avisos };
}
