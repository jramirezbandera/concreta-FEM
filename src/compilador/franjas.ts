/**
 * Franjas de armado (fase F, `docs/fem3d/franjas.md`): franjas de ancho fijo que cubren cada losa
 * maciza o reticular de borde a borde en sus dos direcciones de armado. Sustituyen en la app a las
 * bandas del Anejo I (D5): no se proponen, colocan ni editan, y no se guardan; salen de la losa, de
 * su `eje1` y del ancho.
 *
 * - Direcciones (§2.1): la 1 es el `eje1` de la losa (el ángulo de armado: también orienta los
 *   nervios del reticular y la retícula de la malla) y la 2, su perpendicular. En la dirección k, d
 *   va a lo largo de la franja y n en transversal: (d, n) = (e1, e2) en la 1 y (e2, e1) en la 2, así
 *   que las franjas se numeran por su coordenada transversal creciente. s = p·d, t = p·n.
 * - Ancho (F-a, F-b): `anchoFranja` (1 m por defecto) en una maciza; el intereje en un reticular.
 * - Reparto (F-c): con W la extensión de la losa en t, n = ⌈W/b⌉ franjas iguales de ancho W/n ≤ b.
 *   En un reticular (desde el 2026-11-08), una franja por nervio, centrada en él y de un intereje,
 *   con los bordes a mitad de casetón; los nervios, por el punto de paso (`Reticular.paso`, la
 *   retícula del dibujo). Las dos de los extremos llegan al borde de la losa (de s/2 a 3s/2). Así el
 *   momento de cada franja es el de un nervio real: el medio por el ancho de la franja.
 * - Nombre: `<losa>:X<i>` en la dirección 1 y `<losa>:Y<i>` en la 2, con i desde 1.
 *
 * Caras de los pilares (§2.2): el momento en una cara sólo es exacto si la cara está en la malla
 * (E5-5; por campos, del −5 al −17 %, C5-2). En cada losa y dirección, las caras comunes de C5-g
 * (`carasComunes`) de los pilares que llegan a la losa se siembran como trazos exactos de lado a
 * lado de la losa (los trozos de la recta dentro de ella, sin sus huecos): son líneas de la rejilla
 * alineada, como las caras de banda de C5, y el corte de todas las franjas que cruzan la recta sigue
 * la malla. Sembrarlas sólo de lo ancho de las franjas que toca el pilar dejaba sus extremos fuera de
 * las líneas de la rejilla, que la rompían (×4 nudos en el edificio objetivo, sin plantillas). Con la
 * opción `franjas: false` no se siembra nada.
 */
import { tamanoMallaPlanta } from "./cimentacion.ts";
import { ejesNervios } from "./abacos.ts";
import { carasComunes, pilaresEnLosa, semiextension } from "./bandas.ts";
import { radioHuella, type Huella } from "./geometria2d.ts";
import { distanciaABorde, distanciaASegmento, puntoEnRegion } from "./poligonos.ts";
import { ANCHO_FRANJA, type Losa, type Vec2 } from "./fisico.ts";
import { direccionEje1 } from "./losas.ts";
import { SEPARACION_MINIMA } from "./rejilla.ts";
import type { Region } from "./poligonos.ts";
import type { Contexto, LosaCompilada } from "./validar.ts";

export { ANCHO_FRANJA };
/** Paso entre las estaciones de las franjas, m (F-d). */
export const PASO_ESTACIONES = 0.25;

export interface Franja {
  id: string;
  losa: string;
  planta: string;
  direccion: 1 | 2;
  /** A lo largo (d) y en transversal (n), unitarios, en planta. */
  d: Vec2;
  n: Vec2;
  /** Extensión transversal (t = p·n), m. */
  t0: number;
  t1: number;
  /** t1 − t0, m. */
  ancho: number;
  /** Extensión de la losa a lo largo de la franja (s = p·d), m. */
  s0: number;
  s1: number;
  /** Intereje, si la losa es reticular: cada franja lleva un nervio, y su momento (el medio por el ancho) es el de ese nervio. */
  intereje: number | null;
  /**
   * Fase LI: sólo en una losa inclinada, los metros reales (medidos en la losa) de un metro en planta a
   * lo largo (d) y a lo ancho (n) de la franja. s, t, `ancho`, `s0` y `s1` van siempre en planta.
   */
  escala?: { d: number; n: number };
}

/**
 * Una cara de los pilares de una losa en una dirección: la recta s = p·d, sembrada en los trozos
 * que caen en la losa.
 */
export interface CaraFranja {
  losa: string;
  direccion: 1 | 2;
  /** Coordenada de la cara a lo largo de d, m. */
  s: number;
  /** Lado del vano que mira: −1 en la cara de menor s de sus pilares (el vano está en s < cara), +1 en la de mayor s. */
  lado: -1 | 1;
  /** Trozos de la recta dentro de la losa (sin sus huecos), como intervalos de t, por t creciente. */
  tramos: [number, number][];
  /** Pilares de la cara, con su extensión transversal (la de su huella), por t. */
  pilares: { id: string; t0: number; t1: number }[];
}

/** Ejes de armado de una losa: (d, n) de cada dirección. */
export function ejesArmado(losa: Pick<Losa, "eje1">): { 1: { d: Vec2; n: Vec2 }; 2: { d: Vec2; n: Vec2 } } {
  const e1 = direccionEje1(losa.eje1 ?? 0);
  const e2 = direccionEje1((losa.eje1 ?? 0) + 90);
  return { 1: { d: e1, n: e2 }, 2: { d: e2, n: e1 } };
}

/** Ancho nominal de las franjas de una losa: el intereje en un reticular, si no `ancho`. */
export function anchoNominal(losa: Pick<Losa, "reticular">, ancho = ANCHO_FRANJA): number {
  return losa.reticular?.intereje ?? ancho;
}

/** Parte de un polígono con a ≤ p·n ≤ b (Sutherland–Hodgman contra una banda, que es convexa). */
function recortarBanda(p: readonly Vec2[], n: Vec2, a: number, b: number): Vec2[] {
  let r: Vec2[] = [...p];
  for (const [lim, sg] of [
    [a, 1],
    [b, -1],
  ] as const) {
    const f = (q: Vec2) => sg * (q[0] * n[0] + q[1] * n[1] - lim);
    const sal: Vec2[] = [];
    for (let i = 0; i < r.length; i++) {
      const P = r[i]!;
      const Q = r[(i + 1) % r.length]!;
      const fp = f(P);
      const fq = f(Q);
      if (fp >= 0) sal.push(P);
      if (fp >= 0 !== fq >= 0) {
        const u = fp / (fp - fq);
        sal.push([P[0] + u * (Q[0] - P[0]), P[1] + u * (Q[1] - P[1])]);
      }
    }
    r = sal;
    if (!r.length) break;
  }
  return r;
}

/**
 * Las franjas de una losa en sus dos direcciones (la 1 primero), por t creciente. `desfase` (en
 * fracciones del ancho, en [0, 1)) sólo sirve para medir cuánto importa su posición (criterio 4):
 * corre los bordes interiores hacia t menores, con una franja más, partida entre los dos bordes.
 */
export function franjasLosa(losa: Losa, ancho = ANCHO_FRANJA, desfase = 0): Franja[] {
  const b = anchoNominal(losa, ancho);
  const ejes = ejesArmado(losa);
  const intereje = losa.reticular?.intereje ?? null;
  const r: Franja[] = [];
  for (const k of [1, 2] as const) {
    const { d, n } = ejes[k];
    const ts = losa.contorno.map((q) => q[0] * n[0] + q[1] * n[1]);
    const tmin = Math.min(...ts);
    const tmax = Math.max(...ts);
    const W = tmax - tmin;
    if (!(W > 0) || !(b > 0)) continue;
    const ret = losa.reticular;
    const bordes = [tmin];
    if (ret && ret.nervio > 0 && ret.nervio < ret.intereje) {
      // Reticular (2026-11-08): una franja por nervio, centrada en él, con los bordes a mitad de los
      // casetones de los lados (eje ± s/2). Los nervios de la dirección son los que van según d, en su
      // coordenada transversal por el punto de paso (`ejesNervios`, la retícula del dibujo). Lo que
      // queda entre el borde de la losa y la primera o la última franja (< s/2, sin nervio) va con ella
      const s = ret.intereje;
      const c = s - ret.nervio;
      const P = ret.paso;
      // Con `desfase` (sólo para medir), los nervios corridos desfase·s hacia t menores
      const base = P ? P[0] * n[0] + P[1] * n[1] : desfase > 0 ? (ejesNervios(tmin, tmax, s, c)[0] ?? tmin) : undefined;
      const nervios = ejesNervios(tmin, tmax, s, c, base === undefined ? undefined : base - desfase * s);
      for (let i = 1; i < nervios.length; i++) bordes.push((nervios[i - 1]! + nervios[i]!) / 2);
    } else {
      // ⌈W/b⌉, sin que un redondeo de W = m·b añada una franja de ancho nulo
      const nf = Math.max(1, Math.ceil(W / b - 1e-9));
      for (let i = 1; i < nf; i++) bordes.push(tmin + (W * i) / nf);
      if (desfase > 0) for (let i = 1; i <= nf; i++) bordes[i] = tmin + (W * (i - desfase)) / nf;
    }
    bordes.push(tmax);
    for (let i = 0; i + 1 < bordes.length; i++) {
      const [t0, t1] = [bordes[i]!, bordes[i + 1]!];
      const trozo = recortarBanda(losa.contorno, n, t0, t1);
      const ss = trozo.map((q) => q[0] * d[0] + q[1] * d[1]);
      r.push({ id: `${losa.id}:${k === 1 ? "X" : "Y"}${i + 1}`, losa: losa.id, planta: losa.planta, direccion: k, d, n, t0, t1, ancho: t1 - t0, s0: Math.min(...ss), s1: Math.max(...ss), intereje });
    }
  }
  return r;
}

/**
 * Trozos de la recta s = p·d dentro de una región (contorno sin huecos), como intervalos de t = p·n
 * por t creciente: los cruces con los lados de todos sus polígonos, emparejados (par–impar). Un
 * vértice sobre la recta cuenta como del lado s ≥ 0, así que se cruza una sola vez.
 */
export function tramosRecta(region: Region, d: Vec2, n: Vec2, s: number, eps = 1e-9): [number, number][] {
  const ts: number[] = [];
  for (const p of [region.contorno, ...region.huecos])
    for (let i = 0; i < p.length; i++) {
      const A = p[i]!;
      const B = p[(i + 1) % p.length]!;
      const sa = A[0] * d[0] + A[1] * d[1] - s;
      const sb = B[0] * d[0] + B[1] * d[1] - s;
      if (sa >= 0 === sb >= 0) continue;
      const u = sa / (sa - sb);
      ts.push(A[0] * n[0] + A[1] * n[1] + u * ((B[0] - A[0]) * n[0] + (B[1] - A[1]) * n[1]));
    }
  ts.sort((a, b) => a - b);
  const r: [number, number][] = [];
  for (let i = 0; i + 1 < ts.length; i += 2) if (ts[i + 1]! - ts[i]! > eps) r.push([ts[i]!, ts[i + 1]!]);
  return r;
}

/**
 * Los trozos de la losa a lo largo de una franja: los intervalos de s (= p·d) en los que su banda
 * [t0, t1] toca la región (el contorno sin sus huecos), fundidos y por s creciente. Un hueco que
 * tapa la banda entera la parte; uno que tapa sólo una parte, no (las barras siguen por su lado).
 * Se mira en los bordes de la banda, en la t de cada vértice que cae dentro y entre ellas.
 */
export function tramosFranja(region: Region, f: Pick<Franja, "d" | "n" | "t0" | "t1">): [number, number][] {
  const eps = 1e-6 * Math.max(1, f.t1 - f.t0);
  const ts = [f.t0 + eps, f.t1 - eps];
  for (const p of [region.contorno, ...region.huecos])
    for (const v of p) {
      const t = v[0] * f.n[0] + v[1] * f.n[1];
      if (t > f.t0 + eps && t < f.t1 - eps) ts.push(t - eps, t + eps);
    }
  ts.sort((a, b) => a - b);
  const lineas = ts.flatMap((t, i) => (i + 1 < ts.length ? [t, (t + ts[i + 1]!) / 2] : [t]));
  const iv = lineas.flatMap((t) => tramosRecta(region, f.n, f.d, t)).sort((x, y) => x[0] - y[0]);
  const r: [number, number][] = [];
  for (const [a, b] of iv) {
    const u = r[r.length - 1];
    if (u && a <= u[1] + 1e-9) u[1] = Math.max(u[1], b);
    else r.push([a, b]);
  }
  return r;
}

/** El trozo de `tramosFranja` en el que cae s (a 1e-6), o null. */
export function trozoEn(trozos: readonly [number, number][], s: number): [number, number] | null {
  for (const t of trozos) if (s >= t[0] - 1e-6 && s <= t[1] + 1e-6) return t;
  return null;
}

/**
 * Como `tramosRecta`, sin lo que cae dentro del ancho de las vigas (fase LV: no es losa). Los anchos
 * son polígonos convexos: la recta corta cada uno en un intervalo.
 */
export function tramosRectaLosa(region: Region, anchos: readonly (readonly Vec2[])[], d: Vec2, n: Vec2, s: number, eps = 1e-9): [number, number][] {
  let r = tramosRecta(region, d, n, s, eps);
  for (const p of anchos)
    for (const [a, b] of tramosRecta({ contorno: p, huecos: [] }, d, n, s, eps))
      r = r.flatMap(([x, y]): [number, number][] => [...(a > x ? [[x, Math.min(y, a)] as [number, number]] : []), ...(b < y ? [[Math.max(x, b), y] as [number, number]] : [])].filter(([u, v]) => v - u > eps));
  return r;
}

/**
 * Esquinas entrantes de una región: los vértices de sus huecos que entran en la losa (convexos en el
 * hueco) y los cóncavos de su contorno. Junto a ellas el momento es singular (crece sin límite al
 * acercarse), así que la media de una franja que pasa por ellas no converge con la malla (SP-6,
 * `docs/fem3d/spr-abacos.md` §12). Sin los vértices alineados con sus vecinos (a ≤ 1e-9 rad). `hueco`: si
 * es de un hueco.
 */
export function esquinasEntrantes(region: Region): { p: Vec2; hueco: boolean }[] {
  const r: { p: Vec2; hueco: boolean }[] = [];
  const de = (p: readonly Vec2[], hueco: boolean) => {
    let area = 0;
    for (let i = 0; i < p.length; i++) {
      const [A, B] = [p[i]!, p[(i + 1) % p.length]!];
      area += A[0] * B[1] - B[0] * A[1];
    }
    if (area === 0) return;
    for (let i = 0; i < p.length; i++) {
      const [A, B, C] = [p[(i + p.length - 1) % p.length]!, p[i]!, p[(i + 1) % p.length]!];
      const u: Vec2 = [B[0] - A[0], B[1] - A[1]];
      const v: Vec2 = [C[0] - B[0], C[1] - B[1]];
      const giro = u[0] * v[1] - u[1] * v[0];
      if (!(Math.abs(giro) > 1e-9 * Math.hypot(...u) * Math.hypot(...v))) continue;
      // Convexo en su polígono si gira como él: entrante para la losa en un hueco; en el contorno, al revés
      if (giro > 0 === area > 0 === hueco) r.push({ p: B, hueco });
    }
  };
  de(region.contorno, false);
  for (const h of region.huecos) de(h, true);
  return r;
}

/**
 * Coseno mínimo con n (la transversal de la franja) de una viga o un muro que atraviesa la huella de
 * un pilar para que sea el apoyo de la losa en esa dirección (60°).
 */
export const COSENO_APOYO_PILAR = 0.5;

/** ¿Es la huella un rectángulo con sus lados según d y n? */
export function alineada(h: Huella, d: Vec2): boolean {
  if (h.forma?.tipo !== "rectangulo") return false;
  return Math.min(Math.abs(h.ez[0] * d[0] + h.ez[1] * d[1]), Math.abs(h.ey[0] * d[0] + h.ey[1] * d[1])) < 1e-9;
}

/**
 * Tramos de viga de la planta y de muro que llegan a ella, en planta: los que pueden hacer de apoyo
 * de la losa en la línea de un pilar.
 */
function lineasApoyo(ctx: Contexto, planta: string): [Vec2, Vec2][] {
  const k = ctx.planta.get(planta)!;
  const r: [Vec2, Vec2][] = [];
  const de = (pts: readonly Vec2[]) => {
    for (let i = 0; i + 1 < pts.length; i++) r.push([pts[i]!, pts[i + 1]!]);
  };
  for (const v of ctx.vigas) if (v.planta === planta) de(v.puntos);
  for (const m of ctx.muros) if (k >= m.kh && k <= m.kb) de(m.muro.puntos);
  return r;
}

/**
 * ¿Atraviesa la huella del pilar (centro P, semiextensiones ed a lo largo de d y en en n) una viga o
 * un muro que va más según n que según d (COSENO_APOYO_PILAR)? Entonces el apoyo de la losa en la
 * dirección d es esa línea, no la cara del pilar.
 */
function conApoyoLineal(P: Vec2, d: Vec2, n: Vec2, ed: number, en: number, lineas: readonly [Vec2, Vec2][], holgura: number): boolean {
  for (const [A, B] of lineas) {
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (!(L > 0)) continue;
    const u: Vec2 = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
    if (Math.abs(u[0] * n[0] + u[1] * n[1]) < COSENO_APOYO_PILAR) continue;
    // El punto del segmento más cercano al centro, dentro de la huella (su rectángulo en d, n)
    const w = Math.max(0, Math.min(L, (P[0] - A[0]) * u[0] + (P[1] - A[1]) * u[1]));
    const Q: Vec2 = [A[0] + w * u[0] - P[0], A[1] + w * u[1] - P[1]];
    if (Math.abs(Q[0] * d[0] + Q[1] * d[1]) <= ed + holgura && Math.abs(Q[0] * n[0] + Q[1] * n[1]) <= en + 1e-9) return true;
  }
  return false;
}

/**
 * Caras de los pilares de una losa (§2.2): en cada dirección, las caras comunes de C5-g de los
 * pilares con forma que llegan a la losa, una por recta y lado, de lado a lado de la losa. En orden
 * de dirección, lado y s.
 *
 * Un pilar atravesado por una viga o un muro que va según la transversal n no tiene caras en esa
 * dirección: el apoyo de la losa es esa línea, cuyo eje ya está en la malla (las franjas tienen allí
 * su estación de apoyo). Así, en una losa con vigas, las caras no cruzan la planta junto a vigas
 * oblicuas a un ángulo pequeño (astillas en la malla) ni la crecen sin necesidad.
 *
 * Una cara no pasa a menos de h (el tamaño de malla) de la huella de un pilar que no es suyo, ni de
 * una viga o un muro casi paralelos a ella (a menos de 45°; a menos de d_min de la rejilla si es
 * paralelo del todo): ahí se corta. Junto a un pilar ajeno
 * con los lados según los ejes, la cara que va por un lado de su huella sigue por él, y la que pasa
 * por dentro se corta en la huella (R0 de F2). En una planta no
 * ortogonal (circular, en abanico) la recta de una cara rozaba la huella de otro pilar o una viga
 * curva a unos centímetros, y la malla quedaba con astillas (G-4). Junto al extremo de una viga, la
 * holgura de h no se aplica si en ella hay un pilar por el que pasa la recta: la recta acaba en su
 * huella o sigue hasta la viga (F3.3: la holgura le quitaba la cara entera a un pilar a unos
 * decímetros del extremo de un zuncho, o dejaba un extremo suelto que deshacía la plantilla de otro).
 * Una viga a menos de h/2 de la huella (enrasada con una cara) cuenta como su apoyo.
 *
 * Sólo tienen caras los pilares rectangulares con los lados según los ejes de la losa y con la
 * huella dentro de la losa, o de borde si todos los lados del borde que tiene cerca van según d: la
 * cara de uno circular o girado la toca en una tangente o una esquina, y la de uno de borde paralela
 * al borde correría a unos centímetros de él; las dos dejan astillas en la malla (G-4). Las de uno de
 * borde que cortan el borde en perpendicular no (F3.3, `docs/fem3d/spr-abacos.md` §14): sin ellas, un
 * pilar por cuyo eje va el zuncho se quedaba sin estación en la dirección del zuncho si ninguna viga
 * ni otro pilar de su fila daba una recta por su huella, y su franja salía hasta un 73 % baja con
 * h = 0,75. Tampoco hay cara del lado de un vuelo de menos de h: correría casi pegada al borde. En las
 * franjas, junto a un pilar sin estación en sus caras, el aviso `franja/pilar-sin-cara`.
 */
export function carasFranjas(ctx: Contexto, l: LosaCompilada): CaraFranja[] {
  const pilares = pilaresEnLosa(ctx, l);
  const ejes = ejesArmado(l.losa);
  const lineas = lineasApoyo(ctx, l.losa.planta);
  const r: CaraFranja[] = [];
  for (const k of [1, 2] as const) {
    const { d, n } = ejes[k];
    // Fase LC: el tamaño de la malla de su planta (en una losa de cimentación, min(h, l/n))
    const h = tamanoMallaPlanta(ctx, ctx.planta.get(l.losa.planta)!);
    const todos = pilares.filter((p) => semiextension(p.huella, d) > 0 && semiextension(p.huella, n) > 0);
    // Una viga a menos de h/2 de la huella (enrasada con una cara del pilar) también es su apoyo
    const dentro = (p: (typeof todos)[number]) => puntoEnRegion(p.p, l.region) && [l.region.contorno, ...l.region.huecos].every((q) => distanciaABorde(p.p, q) > radioHuella(p.huella) + ctx.op.epsSnap);
    // Uno de borde cuyos lados del borde cercanos van todos según d: sus caras en esta dirección cortan
    // el borde en perpendicular, sin astillas (las paralelas al borde, en la otra, sí las dejarían)
    const bordeSegunD = (p: (typeof todos)[number]) => {
      const r = radioHuella(p.huella) + ctx.op.epsSnap;
      let cerca = false;
      for (const q of [l.region.contorno, ...l.region.huecos])
        for (let i = 0; i < q.length; i++) {
          const [A, B] = [q[i]!, q[(i + 1) % q.length]!];
          if (!(distanciaASegmento(p.p, A, B) <= r)) continue;
          if (Math.abs((B[0] - A[0]) * n[0] + (B[1] - A[1]) * n[1]) > 10 * ctx.op.epsGeom) return false;
          cerca = true;
        }
      return cerca;
    };
    const conForma = todos.filter((p) => alineada(p.huella, d) && (dentro(p) || bordeSegunD(p)) && !conApoyoLineal(p.p, d, n, semiextension(p.huella, d), semiextension(p.huella, n), lineas, ctx.op.tamanoMalla / 2));
    const tramos = carasComunes(conForma, d, 10 * ctx.op.epsGeom);
    const porRecta = new Map<string, CaraFranja>();
    for (const p of conForma) {
      const [sa, sb] = tramos.get(p.id)!;
      const tc = p.p[0] * n[0] + p.p[1] * n[1];
      const e = semiextension(p.huella, n);
      for (const [s, lado] of [
        [sa, -1],
        [sb, 1],
      ] as const) {
        // Sin vano de al menos h al otro lado de la cara (un vuelo corto): sin cara, que correría casi
        // pegada al borde de la losa
        const q = s + lado * h;
        // En uno de borde, el centro puede caer en el borde: se mira a los dos lados de él
        const tv = dentro(p) ? [tc] : [tc - e / 2, tc + e / 2];
        if (!tv.some((t) => puntoEnRegion([q * d[0] + t * n[0], q * d[1] + t * n[1]], l.region))) continue;
        const clave = `${lado}:${s}`;
        let c = porRecta.get(clave);
        if (!c) porRecta.set(clave, (c = { losa: l.losa.id, direccion: k, s, lado, tramos: tramosRecta(l.region, d, n, s), pilares: [] }));
        c.pilares.push({ id: p.id, t0: tc - e, t1: tc + e });
      }
    }
    // Fuera de los pilares ajenos, con su holgura. Junto a uno alineado no hay astilla posible si la
    // recta va por un lado de su huella (corre por él) o por dentro (se corta en la huella, como en
    // los suyos): cortarla a h dejaba su extremo suelto junto al pilar, y la plantilla de un pilar de
    // borde se iba a la triangulación (F2, R0)
    const tolLado = 10 * ctx.op.epsGeom;
    for (const c of porRecta.values()) {
      const suyos = new Set(c.pilares.map((p) => p.id));
      for (const p of todos) {
        if (suyos.has(p.id)) continue;
        const sp = p.p[0] * d[0] + p.p[1] * d[1];
        const ed = semiextension(p.huella, d);
        if (Math.abs(sp - c.s) > ed + h) continue;
        const recto = alineada(p.huella, d);
        if (recto && Math.abs(Math.abs(sp - c.s) - ed) <= tolLado) continue;
        const tp = p.p[0] * n[0] + p.p[1] * n[1];
        const en = semiextension(p.huella, n) + (recto && Math.abs(sp - c.s) < ed ? 0 : h);
        c.tramos = c.tramos.flatMap(([a, b]): [number, number][] => [...(tp - en > a ? [[a, Math.min(b, tp - en)] as [number, number]] : []), ...(tp + en < b ? [[Math.max(a, tp + en), b] as [number, number]] : [])].filter(([x, y]) => y - x > 1e-9));
      }
      // Ni por dentro de las huellas de sus pilares (la cara común de C5-g de uno mayor que el menor
      // de su línea va por dentro de él, a unos centímetros de su lado): ahí todo es rígido
      for (const p of todos) {
        if (!suyos.has(p.id)) continue;
        const sp = p.p[0] * d[0] + p.p[1] * d[1];
        if (!(Math.abs(sp - c.s) < semiextension(p.huella, d) - 1e-9)) continue;
        const tp = p.p[0] * n[0] + p.p[1] * n[1];
        const en = semiextension(p.huella, n);
        c.tramos = c.tramos.flatMap(([a, b]): [number, number][] => [...(tp - en > a ? [[a, Math.min(b, tp - en)] as [number, number]] : []), ...(tp + en < b ? [[Math.max(a, tp + en), b] as [number, number]] : [])].filter(([x, y]) => y - x > 1e-9));
      }
      // Ni junto a una viga o un muro casi paralelo a ella (a menos de 45°) a menos de h; si es
      // paralelo del todo, a menos de d_min, como dos líneas de la rejilla: entre los dos queda una fila
      // de elementos de proporción normal (con h, la cara de P3 de la vivienda se perdía por un zuncho
      // paralelo a 0,64 m)
      for (const [A, B] of lineas) {
        const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
        if (!(L > 0) || Math.abs(((B[0] - A[0]) * n[0] + (B[1] - A[1]) * n[1]) / L) < Math.SQRT1_2) continue;
        const [sa, sb] = [A[0] * d[0] + A[1] * d[1] - c.s, B[0] * d[0] + B[1] * d[1] - c.s];
        const umbral = Math.abs(sa - sb) <= tolLado ? SEPARACION_MINIMA * h : h;
        if (Math.min(Math.abs(sa), Math.abs(sb)) > umbral && sa * sb > 0) continue;
        const [ta, tb] = [A[0] * n[0] + A[1] * n[1], B[0] * n[0] + B[1] * n[1]];
        const [ba, bb] = [Math.min(ta, tb), Math.max(ta, tb)];
        // Sin la holgura de un extremo si en ella hay un pilar por el que pasa la recta: allí acaba en
        // su huella o sigue hasta la viga, y no queda un extremo suelto junto al pilar (ni se pierde su cara)
        const enRecta = todos.filter((p) => Math.abs(p.p[0] * d[0] + p.p[1] * d[1] - c.s) <= semiextension(p.huella, d) + tolLado).map((p) => {
          const tp = p.p[0] * n[0] + p.p[1] * n[1];
          const en = semiextension(p.huella, n);
          return [tp - en, tp + en] as const;
        });
        const lo = enRecta.some(([x, y]) => y > ba - h && x < ba) ? ba : ba - h;
        const hi = enRecta.some(([x, y]) => x < bb + h && y > bb) ? bb : bb + h;
        c.tramos = c.tramos.flatMap(([a, b]): [number, number][] => [...(lo > a ? [[a, Math.min(b, lo)] as [number, number]] : []), ...(hi < b ? [[Math.max(a, hi), b] as [number, number]] : [])].filter(([x, y]) => y - x > 1e-9));
      }
      // Sólo los trozos que llevan algún pilar suyo (o lo tocan, si se ha cortado su huella)
      c.tramos = c.tramos.filter(([a, b]) => c.pilares.some((p) => p.t1 >= a - 1e-9 && p.t0 <= b + 1e-9));
    }
    const caras = [...porRecta.values()].filter((c) => c.tramos.length).sort((a, b) => a.lado - b.lado || a.s - b.s);
    for (const c of caras) c.pilares.sort((a, b) => a.t0 - b.t0 || (a.id < b.id ? -1 : 1));
    r.push(...caras);
  }
  return r;
}

/** Extremos en planta de los trozos de una cara. */
export function segmentosCara(c: CaraFranja, ejes: { d: Vec2; n: Vec2 }): [Vec2, Vec2][] {
  const { d, n } = ejes;
  const P = (t: number): Vec2 => [c.s * d[0] + t * n[0], c.s * d[1] + t * n[1]];
  return c.tramos.map(([t0, t1]) => [P(t0), P(t1)]);
}
