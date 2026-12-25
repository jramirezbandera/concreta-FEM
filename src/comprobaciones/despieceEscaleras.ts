/**
 * ES3 (`docs/fem3d/escaleras.md` §12): el despiece de una escalera. De su armado (el mismo en toda ella) salen sus
 * barras, cada una con su forma, su sitio en la sección y cuántas hay. No comprueba nada.
 *
 * Reglas, las de los detalles constructivos de escalera:
 *
 *  - **En un rincón la barra no se dobla siguiéndolo** (al estirarse empujaría el recubrimiento): cruza recta hasta la
 *    cara de enfrente y se ancla en ella. Son el de abajo, donde el tramo llega al rellano, para las inferiores, y el
 *    de arriba, donde del rellano sale otro tramo, para las superiores. Por fuera de un quiebro sí se dobla.
 *  - **En la llegada** las inferiores suben rectas hasta la cara de arriba del forjado, y una barra de entrega baja del
 *    forjado por la losa y se solapa con las superiores. Si la escalera desliza en ese apoyo, ninguna lo cruza.
 *  - **En el arranque,** unas esperas en las dos caras, con su solape. Sobre el cimiento o un forjado que sigue por
 *    debajo, bajan rectas hasta 20 cm, o lo que deje su canto, y doblan. Desde el borde de un hueco (las plantas de
 *    en medio), el forjado queda detrás: la losa llega hasta su canto y las esperas siguen rectas la pendiente
 *    hasta la cara de abajo del forjado, donde doblan. Es también un rincón: por arriba no lo siguen.
 *  - **En el borde libre del rellano,** patilla de cara a cara.
 *  - **El reparto** va por dentro, en las dos caras, y dobla en los cantos de la losa. En el rellano de una de ida y
 *    vuelta va de lado a lado; en los de una en L o en C no lo hay, porque los dos tramos se cruzan en él.
 *
 * Anclajes: lb (CE A19 §8.4.3); solapes: 1,5·lb. Al alza a 5 cm.
 */
import type { Escalera, Losa, ModeloFisico, PanoUnidireccional, Vec2 } from "../compilador/fisico.ts";
import { enEsquina, largoRellano, plantaEscalera } from "../compilador/plantaEscalera.ts";
import { distanciaASegmento, puntoEnRegion } from "../compilador/poligonos.ts";
import { cantoDePano } from "../compilador/vigueta.ts";
import { DATOS_ARMADO, type ArmadoEscalera, type BarrasCada, type DatosArmado } from "./armado.ts";
import { getFyd } from "./concreta/data/materials.ts";
import { computeAnchorage, fctmAdherencia } from "./concreta/lib/calculations/rcSlabs.ts";
import { alModulo, Posiciones, type Despiece, type FormaBarra, type PosicionDespiece } from "./despieceMuros.ts";
import { ANCLAJE_CON_PATILLA, BARRA_MAXIMA, PATILLA_MINIMA } from "./despieceVigas.ts";
import { ALFA_SOLAPE } from "./solapes.ts";

/** Lo que se mete como mucho una espera en el forjado o en el cimiento del arranque antes de doblar, m. */
export const ESPERA_RECTA = 0.2;

/** El forjado del que arranca un tramo: su canto y si el tramo sale de su borde, con el hueco delante. Sin él, el cimiento. */
export interface ApoyoArranque {
  canto: number;
  borde: boolean;
}

export interface PisoADespiezar {
  abajo: string;
  arriba: string;
  alto: number;
  /** La escalera de esa subida, si sus peldaños no son los de todas (`escaleraDelPiso`). */
  escalera?: Escalera;
  apoyo?: ApoyoArranque | null;
}

/** De qué forjado arranca la escalera en una planta; null si no hay ninguno (el cimiento). */
export function apoyoArranque(m: ModeloFisico, e: Escalera, planta: string): ApoyoArranque | null {
  const { G } = plantaEscalera(e);
  const en = (u: number): Vec2[] => [-0.4, 0, 0.4].map((v) => G(u, v * e.ancho));
  const forjado = (ps: readonly Vec2[]): number | null => {
    const cantos = [...(m.losas ?? []).map((l): [Losa | PanoUnidireccional, number | null] => [l, l.espesor]), ...(m.panos ?? []).map((p): [Losa | PanoUnidireccional, number | null] => [p, cantoDePano(m, p)])].flatMap(([l, canto]) =>
      l.planta === planta && !l.plano && canto && ps.some((q) => puntoEnRegion(q, { contorno: l.contorno as Vec2[], huecos: (l.huecos ?? []) as Vec2[][] })) ? [canto] : [],
    );
    return cantos.length ? Math.min(...cantos) : null;
  };
  // Por dónde bajan las esperas sobre un forjado que sigue; y lo que hay justo detrás del primer peldaño
  const debajo = forjado(en(0.15));
  if (debajo) return { canto: debajo, borde: false };
  const detras = en(-0.05);
  const f = forjado(detras);
  if (f) return { canto: f, borde: true };
  for (const v of m.vigas ?? []) {
    const s = m.secciones.find((x) => x.id === v.seccion);
    if (v.planta !== planta || s?.forma !== "rectangular") continue;
    if (detras.every((q) => v.puntos.some((p, i) => i > 0 && distanciaASegmento(q, v.puntos[i - 1]! as Vec2, p as Vec2) <= s.b / 2 + 1e-6))) return { canto: s.h, borde: true };
  }
  // Entre pantallas, con el hueco por el eje del muro: el forjado sigue al otro lado de él
  const mas = forjado(en(-0.35));
  return mas ? { canto: mas, borde: true } : null;
}

export type PapelEscalera = "inferior" | "superior" | "espera" | "entrega";

/** Una barra en la sección: por dónde va (x a lo largo, z desde la cota del arranque), m. */
export interface BarraCorte {
  papel: PapelEscalera;
  puntos: Vec2[];
  diametro: number;
  separacion: number;
  n: number;
  que: string;
  /** De qué armadura sale: la que se edita. */
  origen: "inferior" | "superior";
  /** Su número en el despiece. */
  marca?: number;
}

/** Un rellano en un corte; `fondo`, en qué punta tiene su borde de fuera (en una recta, el opuesto al primer tramo). */
export interface RellanoCorte {
  x0: number;
  x1: number;
  /** La cota de su cara de arriba, m. */
  z: number;
  fondo: "x0" | "x1";
}

/** Una sección a lo largo de un tramo con sus rellanos (en una recta, de la escalera entera). */
export interface CorteEscalera {
  nombre: string;
  /** El hormigón de la escalera, antihorario, y los forjados en que arranca y llega. */
  hormigon: Vec2[];
  arranca: number | null;
  /** El canto del forjado de cuyo borde sale, si tiene el hueco delante. */
  borde: number | null;
  llega: Vec2 | null;
  rellanos: RellanoCorte[];
  /** Dónde nace cada tramo del corte y sus tabicas. */
  tramos: { x: number; z: number; n: number }[];
  barras: BarraCorte[];
  /** El reparto, de punta. */
  puntos: { p: Vec2; diametro: number }[];
}

export interface PisoDespiezado {
  /** «PB → N1», cada una igual a las demás. */
  entre: string[];
  escalera: Escalera;
  /** Sus barras del despiece (con las de todas sus plantas). */
  posiciones: PosicionDespiece[];
  alto: number;
  tabica: number;
  cortes: CorteEscalera[];
}

export interface DespieceEscalera {
  pisos: PisoDespiezado[];
  despiece: Despiece;
}

export interface DatosDespieceEscalera {
  /** Al eje de las barras longitudinales se le suma medio diámetro, mm. */
  recubrimiento: number;
  /** lb de cada diámetro abajo y arriba, m. */
  anclaje: (diametro: number, cara: "inferior" | "superior") => number;
}

export function datosDespieceEscalera(e: Pick<Escalera, "canto">, fck: number, datos?: DatosArmado): DatosDespieceEscalera {
  const d = { ...DATOS_ARMADO, ...datos };
  const [fyd, fctm] = [getFyd(d.fyk), fctmAdherencia(fck)];
  return { recubrimiento: d.recubrimiento, anclaje: (o, cara) => computeAnchorage(o, fctm, fyd, cara === "inferior" ? "inf" : "sup", 1000 * e.canto).lb_rqd / 1000 };
}

/** La forma de una barra por sus puntos. */
function formaDe(ps: readonly Vec2[]): FormaBarra {
  const v = ps.slice(1).map((p, i): Vec2 => [p[0] - ps[i]![0], p[1] - ps[i]![1]]);
  return {
    tramos: v.map((x) => Math.hypot(x[0], x[1])),
    giros: v.slice(1).map((b, i) => Math.atan2(v[i]![0] * b[1] - v[i]![1] * b[0], v[i]![0] * b[0] + v[i]![1] * b[1])),
  };
}

/** Cuántas caben a una separación como mucho entre dos bordes a `largo`, con su recubrimiento. */
const cuantas = (largo: number, c: number, b: BarrasCada) => Math.max(2, Math.ceil((largo - 2 * c - b.diametro / 1000) / (b.separacion / 1000) - 1e-9) + 1);

/** Dónde apoya cada rellano de un corte en un murete o una viga de `ancho` m: el medio de él; null, si no se ve en ese corte. */
export function apoyoEnCorte(r: RellanoCorte, en: "fondo" | "arranque" | "lados", ancho: number): number | null {
  if (en === "fondo") return r.fondo === "x0" ? r.x0 + ancho / 2 : r.x1 - ancho / 2;
  return en === "arranque" && r.fondo === "x1" ? r.x0 : null;
}

/** La cota de la cara de abajo de la losa en una vertical de la sección. */
export function bajoLosa(c: Pick<CorteEscalera, "hormigon">, x: number): number {
  const zs = c.hormigon.flatMap((a, i) => {
    const b = c.hormigon[(i + 1) % c.hormigon.length]!;
    if (a[0] === b[0]) return a[0] === x ? [a[1], b[1]] : [];
    return (a[0] - x) * (b[0] - x) <= 0 ? [a[1] + ((x - a[0]) * (b[1] - a[1])) / (b[0] - a[0])] : [];
  });
  return Math.min(...zs);
}

export function despieceEscalera(e: Escalera, pisos: readonly PisoADespiezar[], a: ArmadoEscalera, datos: DatosDespieceEscalera): DespieceEscalera {
  // Las plantas con la misma altura, los mismos peldaños y el mismo arranque llevan las mismas barras
  const grupos = new Map<string, { entre: string[]; escalera: Escalera; alto: number; apoyo: ApoyoArranque | null }>();
  for (const p of pisos) {
    const apoyo = p.apoyo ?? null;
    const x = p.escalera ?? e;
    const k = `${p.alto.toFixed(3)} ${x.tabicas.join("+")} ${(x.meseta ?? 0).toFixed(3)} ${apoyo ? `${apoyo.borde} ${apoyo.canto.toFixed(3)}` : ""}`;
    const g = grupos.get(k) ?? { entre: [], escalera: x, alto: p.alto, apoyo };
    g.entre.push(`${p.abajo} → ${p.arriba}`);
    grupos.set(k, g);
  }
  const P = new Posiciones();
  const avisos: string[] = [];
  const r: (Omit<PisoDespiezado, "posiciones"> & { de: string })[] = [];
  for (const g of grupos.values()) {
    const { cortes, tabica } = cortesPiso(g.escalera, g.alto, g.apoyo, a, datos, avisos);
    const veces = g.entre.length;
    const coletilla = grupos.size > 1 ? ` (${g.entre.join(", ")})` : "";
    for (const c of cortes) for (const b of c.barras) b.marca = P.poner({ papel: PAPEL[b.papel], que: `${b.que}${coletilla}`, n: b.n * veces, diametro: b.diametro, forma: formaDe(b.puntos), origen: b.origen });
    for (const x of repartoPiso(g.escalera, a, datos, tabica)) P.poner({ ...x, que: `${x.que}${coletilla}`, n: x.n * veces });
    r.push({ entre: g.entre, escalera: g.escalera, alto: g.alto, tabica, cortes, de: coletilla });
  }
  const despiece = P.fin(avisos);
  for (const p of despiece.posiciones) if (p.largo > BARRA_MAXIMA + 1e-9) despiece.avisos.push(`La barra ${p.marca} pasa de ${BARRA_MAXIMA} m: hay que solaparla en obra.`);
  return { pisos: r.map(({ de, ...x }) => ({ ...x, posiciones: despiece.posiciones.filter((p) => p.que.endsWith(de)).map((p) => ({ ...p, que: p.que.slice(0, p.que.length - de.length) })) })), despiece };
}

const PAPEL = { inferior: "longitudinal", superior: "superior", espera: "espera", entrega: "superior" } as const;

function cortesPiso(e: Escalera, alto: number, apoyo: ApoyoArranque | null, a: ArmadoEscalera, D: DatosDespieceEscalera, avisos: string[]): { cortes: CorteEscalera[]; tabica: number } {
  const [n1, n2] = [e.tabicas[0]!, e.tabicas[1] ?? 0];
  const tabica = alto / e.tabicas.reduce((x, y) => x + y, 0);
  const H = e.huella;
  const m = tabica / H;
  const hip = Math.hypot(1, m);
  const [cos, sen] = [1 / hip, m / hip];
  const t = e.canto;
  const c = D.recubrimiento / 1000;
  const [oi, os] = [a.inferior.diametro, a.superior.diametro];
  const [ci, cs] = [c + oi / 2000, c + os / 2000];
  const meseta = largoRellano(e);
  const zr = n1 * tabica;
  const nI = cuantas(e.ancho, c, a.inferior);
  const nS = cuantas(e.ancho, c, a.superior);
  /** La paralela a la línea de los rincones, a p por debajo de ella (perpendicular), de un tramo que nace en (xo, zo). */
  const linea = (xo: number, zo: number, p: number) => ({ z: (x: number) => zo + m * (x - xo) - p / cos, x: (z: number) => xo + (z - zo + p / cos) / m });
  const largo = (p: Vec2, q: Vec2) => Math.hypot(q[0] - p[0], q[1] - p[1]);
  const pata = (o: number, cara: "inferior" | "superior", hecho: number) => alModulo(Math.max((PATILLA_MINIMA * o) / 1000, D.anclaje(o, cara) - hecho));
  const barra = (papel: PapelEscalera, que: string, puntos: Vec2[]): BarraCorte => {
    const de = papel === "inferior" || (papel === "espera" && /abajo/.test(que)) ? "inferior" : "superior";
    return { papel, puntos, que, origen: de, ...(de === "inferior" ? { diametro: oi, separacion: a.inferior.separacion, n: nI } : { diametro: os, separacion: a.superior.separacion, n: nS }) };
  };

  const cortes: CorteEscalera[] = [];
  const nuevo = (nombre: string): CorteEscalera => ({ nombre, hormigon: [], arranca: null, borde: null, llega: null, rellanos: [], tramos: [], barras: [], puntos: [] });
  const sube = (xo: number, zo: number, n: number): Vec2[] => Array.from({ length: n }, (_, i): Vec2[] => [[xo + i * H, zo + i * tabica], [xo + i * H, zo + (i + 1) * tabica]]).flat();

  /** Las esperas del arranque en (xo, zo), y el pie de las barras del tramo. */
  const arranque = (k: CorteEscalera, xo: number, zo: number): { inferior: Vec2; superior: Vec2 } => {
    const [li, ls] = [linea(xo, zo, t - ci), linea(xo, zo, cs)];
    k.arranca = zo;
    if (apoyo?.borde) {
      // La losa llega al canto del forjado, que queda detrás: la espera sigue la pendiente hasta su cara de abajo
      k.borde = apoyo.canto;
      for (const [cara, p, o] of [["inferior", t - ci - 0.02, oi], ["superior", cs + 0.02, os]] as const) {
        const lb = D.anclaje(o, cara);
        const solape = alModulo(ALFA_SOLAPE * lb);
        const l = linea(xo, zo, p);
        const Q: Vec2 = [l.x(zo - apoyo.canto + c + o / 2000), zo - apoyo.canto + c + o / 2000];
        const recta = Math.max(0, xo - Q[0]) / cos;
        const patilla = alModulo(Math.max((PATILLA_MINIMA * o) / 1000, ANCLAJE_CON_PATILLA * lb - recta));
        // En un forjado muy delgado la barra llega a su cara de abajo antes que al canto: la patilla cuenta desde él
        const x = Math.min(xo, Q[0]) - patilla;
        k.barras.push(barra("espera", `esperas, cara de ${cara === "inferior" ? "abajo" : "arriba"}`, [[x, Q[1]], Q, [xo + solape * cos, l.z(xo + solape * cos)]]));
      }
      return { inferior: [xo + c, li.z(xo + c)], superior: [xo + c, ls.z(xo + c)] };
    }
    const inferior: Vec2 = [li.x(zo + ci), zo + ci];
    const superior: Vec2 = [ls.x(zo + cs), zo + cs];
    for (const [cara, pie, o, dentro] of [["inferior", inferior, oi, 1], ["superior", superior, os, 1]] as const) {
      const lb = D.anclaje(o, cara);
      const solape = alModulo(ALFA_SOLAPE * lb);
      const recta = apoyo ? Math.min(ESPERA_RECTA, Math.max(0.05, Math.floor((apoyo.canto - c - o / 1000) * 100 + 1e-6) / 100)) : ESPERA_RECTA;
      const patilla = alModulo(Math.max((PATILLA_MINIMA * o) / 1000, ANCLAJE_CON_PATILLA * lb - recta));
      // Pegada a la barra con la que se solapa, por dentro de la losa
      const x = pie[0] + (cara === "inferior" ? -0.02 : 0.02) * dentro;
      k.barras.push(barra("espera", `esperas, cara de ${cara === "inferior" ? "abajo" : "arriba"}`, [[x - patilla, zo - recta], [x, zo - recta], [x, zo], [x + solape * cos, zo + solape * sen]]));
    }
    return { inferior, superior };
  };
  /** El final del tramo (xo, zo) de n tabicas en el forjado: por dónde siguen las inferiores, y dónde acaban las superiores (con su barra de entrega). */
  const llegada = (k: CorteEscalera, xo: number, zo: number, n: number): { inferior: Vec2[]; superior: Vec2 } => {
    const [xe, za] = [xo + (n - 1) * H, zo + n * tabica];
    const [li, ls] = [linea(xo, zo, t - ci), linea(xo, zo, cs)];
    k.llega = [xe, za];
    const superior: Vec2 = [xe - c, ls.z(xe - c)];
    if (e.deslizante) return { inferior: [[xe - c, li.z(xe - c)]], superior };
    const Ki: Vec2 = [li.x(za - ci), za - ci];
    const Ks: Vec2 = [ls.x(za - cs), za - cs];
    const solape = alModulo(ALFA_SOLAPE * D.anclaje(os, "superior"));
    const pie = Math.max(xo + H, xe - solape * cos);
    k.barras.push(barra("entrega", "entrega: del forjado a la losa, cara de arriba", [[Ks[0] + alModulo(D.anclaje(os, "superior")), Ks[1]], Ks, [pie, ls.z(pie)]]));
    return { inferior: [Ki, [Ki[0] + pata(oi, "inferior", largo([xe, li.z(xe)], Ki)), Ki[1]]], superior };
  };

  const x1 = (n1 - 1) * H;
  /** Las cotas de las barras de abajo y de arriba en un rellano. */
  const dentroRellano = (zr: number) => [zr - t + ci, zr - cs] as const;
  const fondo = (t - ci - cs) / sen;
  /** El rincón de abajo, del tramo de (xo, zo) al rellano de cota zr: la inferior del tramo sube recta a la cara de arriba del rellano; la del rellano entra en el tramo. */
  const rinconAbajo = (xo: number, zo: number, zr: number, tope: number) => {
    const li = linea(xo, zo, t - ci);
    const Q: Vec2 = [li.x(zr - ci), zr - ci];
    const cola = pata(oi, "inferior", fondo);
    if (Q[0] + cola > tope + 1e-9) avisos.push(`El rellano es corto para anclar en él las inferiores del tramo (Ø${oi}): dóblelas en su borde.`);
    const deTramo: Vec2[] = [Q, [Math.min(tope, Q[0] + cola), Q[1]]];
    const ls = linea(xo, zo, ci);
    const E: Vec2 = [ls.x(dentroRellano(zr)[0]), dentroRellano(zr)[0]];
    const deRellano: Vec2[] = [[E[0] - cola * cos, E[1] - cola * sen], E];
    return { deTramo, deRellano };
  };
  /** El rincón de arriba, donde nace el tramo de (xo, zr): la superior del tramo baja recta a la cara de abajo; la del rellano entra en el tramo. */
  const rinconArriba = (xo: number, zr: number, tope: number) => {
    const [li, ls] = [linea(xo, zr, t - cs), linea(xo, zr, cs)];
    const Q: Vec2 = [ls.x(zr - t + cs), zr - t + cs];
    const cola = pata(os, "superior", fondo);
    if (Q[0] - cola < tope - 1e-9) avisos.push(`El rellano es corto para anclar en él las superiores del tramo (Ø${os}): dóblelas en su borde.`);
    const E: Vec2 = [li.x(dentroRellano(zr)[1]), dentroRellano(zr)[1]];
    return { deTramo: [[Math.max(tope, Q[0] - cola), Q[1]], Q] as Vec2[], deRellano: [E, [E[0] + cola * cos, E[1] + cola * sen]] as Vec2[] };
  };
  const gancho = t - 2 * c - oi / 1000;

  /** Donde acaba por abajo la losa: en el suelo o en el canto del forjado del que sale. */
  const pieLosa: Vec2 = apoyo?.borde ? [0, -t / cos] : [t / cos / m, 0];
  const forma = !n2 ? "tramo" : e.forma === "recta" ? "entera" : "dos";
  if (forma === "tramo") {
    const k = nuevo("Sección");
    const pie = arranque(k, 0, 0);
    const fin = llegada(k, 0, 0, n1);
    k.tramos.push({ x: 0, z: 0, n: n1 });
    k.barras.unshift(barra("inferior", "longitudinal de abajo", [pie.inferior, ...fin.inferior]), barra("superior", "longitudinal de arriba", [pie.superior, fin.superior]));
    k.hormigon = [pieLosa, [x1, m * x1 - t / cos], ...[...sube(0, 0, n1)].reverse()];
    cortes.push(k);
  } else {
    const xf = x1 + meseta;
    const g = t / cos;
    // El primer tramo con su rellano y, en una recta, también el segundo
    const A = nuevo(forma === "entera" ? "Sección" : "Primer tramo y rellano");
    const pie = arranque(A, 0, 0);
    const ab = rinconAbajo(0, 0, zr, xf - c);
    A.rellanos.push({ x0: x1, x1: xf, z: zr, fondo: "x1" });
    A.tramos.push({ x: 0, z: 0, n: n1 });
    const doblez: Vec2 = [linea(0, 0, cs).x(zr - cs), zr - cs];
    const inicioRellano: Vec2 = [(zr - t + g) / m, zr - t];
    A.barras.unshift(barra("inferior", "de abajo, primer tramo", [pie.inferior, ...ab.deTramo]));
    const quiebroEn = (xo: number, zr: number): Vec2 => [linea(xo, zr, t - ci).x(dentroRellano(zr)[0]), dentroRellano(zr)[0]];
    /** El último tramo, de n tabicas, que nace en (xo, zr) de un rellano. */
    const ultimo = (k: CorteEscalera, xo: number, zr: number, n: number, bordeIzq: number) => {
      const fin = llegada(k, xo, zr, n);
      const ar = rinconArriba(xo, zr, bordeIzq);
      return { fin, ar, quiebro: quiebroEn(xo, zr) };
    };
    if (forma === "entera") {
      const s = ultimo(A, xf, zr, n2, x1 + c);
      A.tramos.push({ x: xf, z: zr, n: n2 });
      A.barras.splice(1, 0,
        barra("inferior", "de abajo, rellano y segundo tramo", [...ab.deRellano, s.quiebro, ...s.fin.inferior]),
        barra("superior", "de arriba, primer tramo y rellano", [pie.superior, doblez, ...s.ar.deRellano]),
        barra("superior", "de arriba, segundo tramo", [...s.ar.deTramo, s.fin.superior]),
      );
      const xe = xf + (n2 - 1) * H;
      A.hormigon = [pieLosa, inicioRellano, [xf + (g - t) / m, zr - t], [xe, zr + m * (xe - xf) - g], ...[...sube(0, 0, n1), ...sube(xf, zr, n2)].reverse()];
      cortes.push(A);
    } else {
      A.barras.splice(1, 0,
        barra("inferior", "de abajo, rellano, hacia el primer tramo", [...ab.deRellano, [xf - ci, dentroRellano(zr)[0]], [xf - ci, dentroRellano(zr)[0] + gancho]]),
        barra("superior", "de arriba, primer tramo y rellano", [pie.superior, doblez, [xf - cs, zr - cs], [xf - cs, zr - cs - gancho]]),
      );
      A.hormigon = [pieLosa, inicioRellano, [xf, zr - t], [xf, zr], ...[...sube(0, 0, n1)].reverse()];
      cortes.push(A);
      const enC = e.forma === "C";
      if (enC) {
        // El de en medio, de un rellano al otro
        const z2 = zr + n2 * tabica;
        const x2 = (n2 - 1) * H;
        const xg = x2 + meseta;
        const K = nuevo("Tramo de en medio y sus rellanos");
        K.rellanos.push({ x0: -meseta, x1: 0, z: zr, fondo: "x0" }, { x0: x2, x1: xg, z: z2, fondo: "x1" });
        K.tramos.push({ x: 0, z: zr, n: n2 });
        const [ar, ab2] = [rinconArriba(0, zr, -meseta + c), rinconAbajo(0, zr, z2, xg - c)];
        K.barras.push(
          barra("inferior", "de abajo, primer rellano y segundo tramo", [[-meseta + ci, dentroRellano(zr)[0] + gancho], [-meseta + ci, dentroRellano(zr)[0]], quiebroEn(0, zr), ...ab2.deTramo]),
          barra("inferior", "de abajo, segundo rellano, hacia el segundo tramo", [...ab2.deRellano, [xg - ci, dentroRellano(z2)[0]], [xg - ci, dentroRellano(z2)[0] + gancho]]),
          barra("superior", "de arriba, segundo tramo y segundo rellano", [...ar.deTramo, [linea(0, zr, cs).x(z2 - cs), z2 - cs], [xg - cs, z2 - cs], [xg - cs, z2 - cs - gancho]]),
          barra("superior", "de arriba, primer rellano, hacia el segundo tramo", [[-meseta + cs, zr - cs - gancho], [-meseta + cs, zr - cs], ...ar.deRellano]),
        );
        K.hormigon = [[-meseta, zr - t], [(g - t) / m, zr - t], [(z2 - zr - t + g) / m, z2 - t], [xg, z2 - t], [xg, z2], ...[...sube(0, zr, n2)].reverse(), [-meseta, zr]];
        cortes.push(K);
      }
      const n = e.tabicas[e.tabicas.length - 1]!;
      const zu = enC ? zr + n2 * tabica : zr;
      const [rellano, tramo] = enC ? ["segundo rellano", "tercer tramo"] : ["rellano", "segundo tramo"];
      const B = nuevo(enC ? "Rellano y tercer tramo" : "Rellano y segundo tramo");
      B.rellanos.push({ x0: -meseta, x1: 0, z: zu, fondo: "x0" });
      B.tramos.push({ x: 0, z: zu, n });
      const s = ultimo(B, 0, zu, n, -meseta + c);
      B.barras.unshift(
        barra("inferior", `de abajo, ${rellano} y ${tramo}`, [[-meseta + ci, dentroRellano(zu)[0] + gancho], [-meseta + ci, dentroRellano(zu)[0]], s.quiebro, ...s.fin.inferior]),
        barra("superior", `de arriba, ${tramo}`, [...s.ar.deTramo, s.fin.superior]),
        barra("superior", `de arriba, ${rellano}, hacia el ${tramo}`, [[-meseta + cs, zu - cs - gancho], [-meseta + cs, zu - cs], ...s.ar.deRellano]),
      );
      const xe = (n - 1) * H;
      B.hormigon = [[-meseta, zu - t], [(g - t) / m, zu - t], [xe, zu + m * xe - g], ...[...sube(0, zu, n)].reverse(), [-meseta, zu]];
      cortes.push(B);
    }
  }

  // El reparto, de punta: por dentro de las longitudinales, en las dos caras
  const or = a.reparto.diametro / 1000;
  const [pi, ps] = [t - c - oi / 1000 - or / 2, c + os / 1000 + or / 2];
  const tramoPuntos = (k: CorteEscalera, xo: number, zo: number, n: number) => {
    const s = (a.reparto.separacion / 1000) * cos;
    const x9 = xo + (n - 1) * H;
    const [li, ls] = [linea(xo, zo, pi), linea(xo, zo, ps)];
    for (let x = xo + 0.12; x < x9 - 0.03; x += s) {
      if (li.z(x) > zo + c || zo > 0 || k.borde) if (zo > 0 ? li.z(x) > zo - t + c : true) k.puntos.push({ p: [x, li.z(x)], diametro: a.reparto.diametro });
      if (ls.z(x) > zo + c || k.borde || (zo > 0 && ls.z(x) > zo - t + c)) k.puntos.push({ p: [x, ls.z(x)], diametro: a.reparto.diametro });
    }
  };
  const rellanoPuntos = (k: CorteEscalera) => {
    if (enEsquina(e.forma)) return;
    for (const { x0, x1: x9 } of k.rellanos) for (const [b, p] of [[a.rellano ?? a.reparto, pi], [a.reparto, ps]] as const) {
      const n = cuantas(x9 - x0, c + 0.03, b);
      for (let i = 0; i < n; i++) k.puntos.push({ p: [x0 + c + 0.03 + ((x9 - x0 - 2 * c - 0.06) * i) / (n - 1), zr - p], diametro: b.diametro });
    }
  };
  for (const k of cortes) for (const y of k.tramos) tramoPuntos(k, y.x, y.z, y.n);
  for (const k of cortes) rellanoPuntos(k);
  return { cortes, tabica };
}

/** El reparto de una planta: en los tramos, de lado a lado; en el rellano, según la forma. */
function repartoPiso(e: Escalera, a: ArmadoEscalera, D: DatosDespieceEscalera, tabica: number): Omit<PosicionDespiece, "marca" | "largo">[] {
  const c = D.recubrimiento / 1000;
  const hip = Math.hypot(1, tabica / e.huella);
  const enU = (ancho: number): FormaBarra => {
    const p = e.canto - 2 * c;
    return { tramos: [p, ancho - 2 * c, p], giros: [Math.PI / 2, Math.PI / 2] };
  };
  const n = e.tabicas.reduce((s, x) => s + 2 * cuantas((x - 1) * e.huella * hip, c, a.reparto), 0);
  const r: Omit<PosicionDespiece, "marca" | "largo">[] = [{ papel: "transversal", que: "reparto de los tramos, en las dos caras", n, diametro: a.reparto.diametro, forma: enU(e.ancho), origen: "reparto" }];
  if (e.tabicas.length > 1 && !enEsquina(e.forma)) {
    const W = e.forma === "U" ? 2 * e.ancho + (e.ojo ?? 0) : e.ancho;
    const mes = e.meseta ?? e.ancho;
    r.push({ papel: "transversal", que: "rellano, de lado a lado, cara de abajo", n: cuantas(mes, c, a.rellano ?? a.reparto), diametro: (a.rellano ?? a.reparto).diametro, forma: enU(W), origen: a.rellano ? "rellano" : "reparto" });
    r.push({ papel: "transversal", que: "rellano, de lado a lado, cara de arriba", n: cuantas(mes, c, a.reparto), diametro: a.reparto.diametro, forma: enU(W), origen: "reparto" });
  }
  return r;
}
