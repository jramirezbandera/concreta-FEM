/**
 * Los faldones que hay en una cubierta de barras (fase VC, `docs/fem3d/viento-cubiertas.md` §4), para
 * proponerlos: con un clic en la planta, todos de una vez o desde `fem faldones`.
 *
 * - **Un faldón** es el plano de dos o más pares: barras inclinadas entre 1° y 75°, no sólo a tracción, sin otra
 *   pieza encima a lo largo (las diagonales de una cercha van bajo su par; las de una fachada, bajo su viga) y paralelas.
 * - **Sus piezas** son las que tocan esos pares en su plano: las correas, la hilera y el durmiente, y las limatesas
 *   de su borde.
 * - **Su contorno,** el rectángulo que las envuelve según los pares, cortado por las limas (o, con pares distintos y
 *   sin limas, el polígono convexo). Los aleros llegan hasta donde llegan ellas.
 * - **Apoya** en las horizontales si hay alguna correa entre el alero y la cumbrera y van más juntas que los pares; si
 *   no, en los pares (con una carrera a media altura debajo, el tablero sigue yendo de par a par).
 *
 * Es una propuesta: se guarda como cualquier otro objeto y se corrige en Propiedades. Puro: sin IO.
 */
import { puntosBarra } from "../compilador/barras.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import { geometriaFaldon, repartirFaldon, SEPARACION_PLANO, type GeometriaFaldon } from "../compilador/faldones.ts";
import type { Faldon, ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { ejeBarraC, type EjeBarraC } from "../compilador/nudosBarras.ts";
import { distanciaABorde, distanciaEntreSegmentos, fraccionEnRegiones, momentosPoligono, puntoEnPoligono } from "../compilador/poligonos.ts";
import type { Vec3 } from "../motor/modelo.ts";
import type { Operacion } from "./operaciones.ts";
import { indiceIds, type Objeto } from "./referencias.ts";

const SENO = (g: number) => Math.sin((g * Math.PI) / 180);
const COSENO = (g: number) => Math.cos((g * Math.PI) / 180);
/** Lo que tiene que subir una barra para ser un par: 1°, la pendiente de un porche casi llano. */
const INCLINADA = Math.sin(Math.PI / 180);
/** Dos piezas se tocan en planta a esta distancia, m. */
const TOCA = 0.05;

interface Pieza {
  id: string;
  viga: boolean;
  e: EjeBarraC;
  planta: string;
}

export interface FaldonPropuesto {
  faldon: Omit<Faldon, "id">;
  pares: string[];
  /** Por qué no se puede repartir su carga tal como sale. */
  problema?: string;
}

const enPlanta = (P: Vec3): Vec2 => [P[0], P[1]];
const punto = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const tocan = (a: Pieza, b: Pieza) => distanciaEntreSegmentos(enPlanta(a.e.A), enPlanta(a.e.B), enPlanta(b.e.A), enPlanta(b.e.B)) <= TOCA;

/** La cota de una pieza en el punto de su eje más cercano a q en planta, o null si pasa a más de `TOCA`. */
function cotaEn(p: Pieza, q: Vec2): number | null {
  const [dx, dy] = [p.e.B[0] - p.e.A[0], p.e.B[1] - p.e.A[1]];
  const l2 = dx * dx + dy * dy;
  if (!(l2 > 0)) return null;
  const t = Math.min(1, Math.max(0, ((q[0] - p.e.A[0]) * dx + (q[1] - p.e.A[1]) * dy) / l2));
  return Math.hypot(p.e.A[0] + t * dx - q[0], p.e.A[1] + t * dy - q[1]) <= TOCA ? p.e.A[2] + t * (p.e.B[2] - p.e.A[2]) : null;
}

/** El polígono convexo de unos puntos, a la izquierda, sin los que quedan en un lado (cadena monótona). */
function envolvente(ps: readonly Vec2[]): Vec2[] {
  const o = [...ps].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const media = (l: readonly Vec2[]) => {
    const r: Vec2[] = [];
    for (const p of l) {
      for (;;) {
        const [a, b] = [r[r.length - 2], r[r.length - 1]];
        if (!a || !b) break;
        const c = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
        if (c > 1e-3 * Math.hypot(p[0] - a[0], p[1] - a[1])) break;
        r.pop();
      }
      r.push(p);
    }
    return r.slice(0, -1);
  };
  return [...media(o), ...media(o.reverse())];
}

/** Lo de un polígono convexo en lo que `d` no es negativo (`d`, lineal). */
function recortar(p: readonly Vec2[], d: (q: Vec2) => number): Vec2[] {
  const r: Vec2[] = [];
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length]!;
    const [da, db] = [d(a), d(b)];
    if (da >= -1e-9) r.push(a);
    if ((da > 1e-9 && db < -1e-9) || (da < -1e-9 && db > 1e-9)) r.push([a[0] + ((b[0] - a[0]) * da) / (da - db), a[1] + ((b[1] - a[1]) * da) / (da - db)]);
  });
  return envolvente(r);
}

/** Lo propuesto de cada modelo (no se cambian: cada edición hace otro), para el cursor. */
const PROPUESTOS = new WeakMap<ModeloFisico, FaldonPropuesto[]>();

/** Los faldones de las cubiertas de barras del modelo que todavía no están en él. */
export function proponerFaldones(m: ModeloFisico): FaldonPropuesto[] {
  let r = PROPUESTOS.get(m);
  if (!r) PROPUESTOS.set(m, (r = calcularPropuestos(m)));
  return r;
}

function calcularPropuestos(m: ModeloFisico): FaldonPropuesto[] {
  const piezas: Pieza[] = [];
  for (const b of m.barras ?? []) {
    const AB = b.soloTraccion ? null : puntosBarra(m.plantas, b);
    if (!AB) continue;
    const e = ejeBarraC(AB[0], AB[1]);
    if (e.L > 0) piezas.push({ id: b.id, viga: false, e, planta: AB[0][2] <= AB[1][2] ? b.inicio.planta : b.fin.planta });
  }
  if (!piezas.length) return [];
  const cotas = cotasPlantas(m.plantas);
  for (const v of m.vigas ?? []) {
    const z = cotas[m.plantas.findIndex((p) => p.id === v.planta)];
    if (z === null || z === undefined) continue;
    for (let i = 0; i + 1 < v.puntos.length; i++) {
      const e = ejeBarraC([...v.puntos[i]!, z] as unknown as Vec3, [...v.puntos[i + 1]!, z] as unknown as Vec3);
      if (e.L > 0) piezas.push({ id: v.id, viga: true, e, planta: v.planta });
    }
  }
  const cubierta = (p: Pieza) => {
    const M: Vec2 = [(p.e.A[0] + p.e.B[0]) / 2, (p.e.A[1] + p.e.B[1]) / 2];
    const z = (p.e.A[2] + p.e.B[2]) / 2;
    const paralela = (o: Pieza) => Math.abs(p.e.u[0] * o.e.u[1] - p.e.u[1] * o.e.u[0]) < SENO(5) * Math.hypot(p.e.u[0], p.e.u[1]) * Math.hypot(o.e.u[0], o.e.u[1]);
    return !piezas.some((o) => o !== p && (Math.abs(o.e.u[2]) > SENO(5) || paralela(o)) && ((x) => x !== null && x > z + SEPARACION_PLANO)(cotaEn(o, M)));
  };
  // Del más largo al más corto: el plano y la dirección los da el más largo
  const pares = piezas.sort((a, b) => b.e.L - a.e.L || (a.id < b.id ? -1 : 1)).filter((p) => !p.viga && Math.abs(p.e.u[2]) > INCLINADA && Math.abs(p.e.u[2]) < SENO(75) && cubierta(p));

  // Por planos: el que definen un par y la horizontal que lo cruza
  const grupos: { n: Vec3; d: number; h: Vec3; pares: Pieza[] }[] = [];
  for (const p of pares) {
    const l = Math.hypot(p.e.u[0], p.e.u[1]);
    const h: Vec3 = [-p.e.u[1] / l, p.e.u[0] / l, 0];
    let n: Vec3 = [p.e.u[1] * h[2] - p.e.u[2] * h[1], p.e.u[2] * h[0] - p.e.u[0] * h[2], p.e.u[0] * h[1] - p.e.u[1] * h[0]];
    if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
    const g = grupos.find((x) => punto(x.n, n) > COSENO(2) && Math.max(Math.abs(punto(x.n, p.e.A) - x.d), Math.abs(punto(x.n, p.e.B) - x.d)) <= SEPARACION_PLANO);
    if (g) g.pares.push(p);
    else grupos.push({ n, d: punto(n, p.e.A), h, pares: [p] });
  }

  const r: FaldonPropuesto[] = [];
  for (const g of grupos) {
    if (g.pares.length < 2) continue;
    const enPlano = (p: Pieza) => Math.max(Math.abs(punto(g.n, p.e.A) - g.d), Math.abs(punto(g.n, p.e.B) - g.d)) <= SEPARACION_PLANO;
    // Un enano corto cabe entero junto al plano, pero no va por él
    const suyas = piezas.filter((p) => !g.pares.includes(p) && Math.abs(p.e.u[2]) < SENO(75) && enPlano(p));
    const horizontales = suyas.filter((p) => Math.abs(punto(p.e.u, g.h)) > COSENO(5));
    // Los pares unidos por las mismas horizontales o por una lima (sobre un muro no hay durmiente) son un faldón; dos
    // cubiertas iguales y sueltas, dos
    const uniones = suyas.filter((p) => horizontales.includes(p) || (!p.viga && Math.abs(p.e.u[2]) > INCLINADA));
    const sueltos = new Set(g.pares);
    while (sueltos.size) {
      const [semilla] = sueltos;
      const [ps, us] = [[semilla!], new Set<Pieza>()];
      sueltos.delete(semilla!);
      for (let i = 0; i < ps.length; i++)
        for (const h of uniones) {
          if (us.has(h) || !tocan(ps[i]!, h)) continue;
          us.add(h);
          for (const p of sueltos) if (tocan(p, h) || (h.viga && horizontales.some((k) => k.id === h.id && tocan(p, k)))) (ps.push(p), sueltos.delete(p));
        }
      if (ps.length < 2) continue;
      const hs = new Set([...us].filter((p) => horizontales.includes(p)));
      const oblicuas = suyas.filter((p) => !p.viga && !hs.has(p) && Math.abs(p.e.u[2]) > INCLINADA && Math.abs(punto(p.e.u, g.h)) < COSENO(5));
      const puntos = (l: Iterable<Pieza>) => [...l].flatMap((p) => [enPlanta(p.e.A), enPlanta(p.e.B)]);
      // Con todos los pares iguales, o si lo cortan unas limas, un rectángulo hasta donde llegan sus piezas; si no, lo que envuelven
      // (según el par que mejor coincide con los demás: uno torcido, aunque sea el más largo, no lo tuerce)
      const tuerce = (p: Pieza) => ps.reduce((s, o) => s + Math.abs(p.e.u[0] * o.e.u[1] - p.e.u[1] * o.e.u[0]) / (Math.hypot(p.e.u[0], p.e.u[1]) * Math.hypot(o.e.u[0], o.e.u[1])), 0);
      const guia = ps.map((p) => ({ p, t: tuerce(p) })).reduce((a, b) => (b.t < a.t - 1e-9 ? b : a)).p.e.u;
      const lg = Math.hypot(guia[0], guia[1]);
      const V: Vec2 = Math.abs(guia[0]) < 1e-6 ? [0, 1] : Math.abs(guia[1]) < 1e-6 ? [1, 0] : [guia[0] / lg, guia[1] / lg];
      const H: Vec2 = [-V[1], V[0]];
      const en = (q: Vec2, e: Vec2) => q[0] * e[0] + q[1] * e[1];
      const rango = (l: readonly Vec2[], e: Vec2) => ((x) => [Math.min(...x), Math.max(...x)] as const)(l.map((q) => en(q, e)));
      const iguales = ps.every((p) => rango(puntos([p]), V).every((x, i) => Math.abs(x - rango(puntos(ps), V)[i]!) <= 0.1));
      const [hr, vr] = [rango(puntos([...ps, ...hs]), H), rango(puntos([...ps, ...hs]), V)];
      const limpio = (x: number) => Math.round(x * 1e9) / 1e9 + 0;
      const base = iguales || oblicuas.length ? envolvente([[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]): Vec2 => [limpio(hr[i!]! * H[0] + vr[j!]! * V[0]), limpio(hr[i!]! * H[1] + vr[j!]! * V[1])])) : envolvente(puntos([...ps, ...hs]));
      // Las limatesas y limahoyas: las que dejan a todos los pares a un lado. Cortan el faldón (el durmiente sigue hasta la esquina)
      const medio = (p: Pieza): Vec2 => [(p.e.A[0] + p.e.B[0]) / 2, (p.e.A[1] + p.e.B[1]) / 2];
      const lado = (p: Pieza, q: Vec2) => ((p.e.B[0] - p.e.A[0]) * (q[1] - p.e.A[1]) - (p.e.B[1] - p.e.A[1]) * (q[0] - p.e.A[0])) / Math.hypot(p.e.B[0] - p.e.A[0], p.e.B[1] - p.e.A[1]);
      const limas: Pieza[] = [];
      let contorno = base;
      for (const p of oblicuas) {
        const d = ps.map((q) => lado(p, medio(q)));
        const s = Math.sign(d.reduce((a, b) => a + b, 0));
        if (d.some((x) => s * x < -TOCA) || !(distanciaABorde(medio(p), base) <= 0.05 || puntoEnPoligono(medio(p), base) || d.every((x) => s * x < 2))) continue;
        limas.push(p);
        contorno = recortar(contorno.length ? envolvente([...contorno, enPlanta(p.e.A), enPlanta(p.e.B)]) : contorno, (q) => s * lado(p, q));
      }
      if (contorno.length < 3) continue;
      const v = (p: Pieza) => en(medio(p), V);
      const [v0, v1] = rango(puntos(ps), V);
      /** La separación media entre las líneas de unas piezas, a lo largo de e. */
      const separacion = (l: readonly number[]) => ((x) => (x.length < 2 ? Infinity : (x[x.length - 1]! - x[0]!) / (x.length - 1)))([...l].sort((a, b) => a - b).filter((y, i, o) => i === 0 || y - o[i - 1]! > 2 * TOCA));
      const hay = [...hs].some((p) => !p.viga && v(p) > v0 + 0.1 * (v1 - v0) && v(p) < v1 - 0.1 * (v1 - v0));
      const correas = hay && separacion([...hs].map(v)) < separacion(ps.map((p) => en(medio(p), H)));
      const apoya = [...new Set([...(correas ? [...hs] : ps), ...limas].map((p) => p.id))].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
      const faldon = { planta: [...ps].sort((a, b) => Math.min(a.e.A[2], a.e.B[2]) - Math.min(b.e.A[2], b.e.B[2]))[0]!.planta, contorno, apoya };
      if ((m.faldones ?? []).some((f) => f.planta === faldon.planta && f.apoya.filter((x) => apoya.includes(x)).length >= Math.min(2, apoya.length) && puntoEnPoligono(centro(contorno), f.contorno))) continue;
      const geo = geometriaFaldon(m, { id: "nuevo", ...faldon });
      const rep = geo.ok ? repartirFaldon(geo.valor) : geo;
      r.push({ faldon, pares: ps.map((p) => p.id).sort((a, b) => a.localeCompare(b, "es", { numeric: true })), ...(rep.ok ? {} : { problema: rep.problema.mensaje.replace(/^El faldón nuevo: /, "") }) });
    }
  }
  return r.sort((a, b) => a.faldon.contorno[0]![0] - b.faldon.contorno[0]![0] || a.faldon.contorno[0]![1] - b.faldon.contorno[0]![1]);
}

const centro = (p: readonly Vec2[]): Vec2 => ((x) => [x.Sx / x.A, x.Sy / x.A] as Vec2)(momentosPoligono(p));

/** El faldón propuesto en el que cae q (de varios, uno encima de otro, el primero). */
export const faldonPropuestoEn = (m: ModeloFisico, q: Vec2): FaldonPropuesto | null => proponerFaldones(m).find((x) => puntoEnPoligono(q, x.faldon.contorno)) ?? null;

/** Crear unos faldones propuestos, con su id. */
export function crearFaldones(m: ModeloFisico, ps: readonly FaldonPropuesto[]): { operacion: Operacion; ids: string[] } {
  const usados = indiceIds(m);
  const ids: string[] = [];
  let k = 1;
  const operaciones = ps.map((p): Operacion => {
    while (usados.has(`FA${k}`) || ids.includes(`FA${k}`)) k++;
    ids.push(`FA${k}`);
    return { op: "crear", coleccion: "faldones", objeto: { id: `FA${k}`, ...p.faldon } as unknown as Objeto };
  });
  return { operacion: operaciones.length === 1 ? operaciones[0]! : { op: "lote", operaciones }, ids };
}

/** Una pieza de la ficha de un faldón: la que recibe el tablero o la que podría. */
export interface PiezaFicha {
  id: string;
  a: Vec2;
  b: Vec2;
  apoya: boolean;
  /** Lo que recoge: kN por cada kN/m² real, y el ancho medio de tablero que le toca, m; sin ello, no recoge. */
  Q?: number;
  ancho?: number;
}

export interface FichaFaldon {
  contorno: readonly Vec2[];
  huecos: readonly (readonly Vec2[])[];
  piezas: PiezaFicha[];
  geometria: GeometriaFaldon | null;
  /** Por qué no se puede repartir. */
  problema?: string;
  avisos: string[];
}

/** Lo que dibuja y dice la ficha de un faldón: su geometría, las piezas de su plano y lo que recoge cada una. */
export function fichaFaldon(m: ModeloFisico, f: Faldon): FichaFaldon {
  const sinPrefijo = (t: string) => t.replace(`El faldón ${f.id}: `, "");
  const geo = geometriaFaldon(m, f);
  const g = geo.ok ? geo.valor : null;
  const rep = g ? repartirFaldon(g) : null;
  const region = { contorno: f.contorno, huecos: f.huecos ?? [] };
  const cotas = cotasPlantas(m.plantas);
  const piezas: PiezaFicha[] = [];
  const anadir = (id: string, A: Vec3, B: Vec3, posible: boolean) => {
    const apoya = f.apoya.includes(id);
    const [a, b] = [enPlanta(A), enPlanta(B)];
    if (!apoya) {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!posible || !(l > 0) || fraccionEnRegiones(a, b, [region]) * l < 0.2) return;
      const d = (P: Vec3) => (g ? Math.abs(P[2] - (g.plano[0] * P[0] + g.plano[1] * P[1] + g.plano[2])) / g.crece : 0);
      if (Math.max(d(A), d(B)) > SEPARACION_PLANO) return;
    }
    const t = rep?.ok ? rep.tramos.filter((x) => x.pieza === id) : [];
    const Q = t.reduce((s, x) => s + ((x.qa + x.qb) / 2) * (x.hasta - x.desde), 0) * (g?.crece ?? 1);
    const L = t.reduce((s, x) => s + (x.hasta - x.desde), 0);
    piezas.push({ id, a, b, apoya, ...(L > 0 ? { Q, ancho: Q / L } : {}) });
  };
  for (const x of m.barras ?? []) {
    const AB = puntosBarra(m.plantas, x);
    if (AB) anadir(x.id, AB[0], AB[1], !x.soloTraccion);
  }
  for (const v of m.vigas ?? []) {
    const z = cotas[m.plantas.findIndex((p) => p.id === v.planta)];
    if (z === null || z === undefined) continue;
    for (let i = 0; i + 1 < v.puntos.length; i++) anadir(v.id, [...v.puntos[i]!, z] as unknown as Vec3, [...v.puntos[i + 1]!, z] as unknown as Vec3, true);
  }
  const problema = !geo.ok ? geo.problema.mensaje : rep && !rep.ok ? rep.problema.mensaje : undefined;
  return {
    contorno: f.contorno,
    huecos: f.huecos ?? [],
    piezas,
    geometria: g,
    ...(problema ? { problema: sinPrefijo(problema) } : {}),
    avisos: rep?.ok ? rep.avisos.map((x) => sinPrefijo(x.mensaje)) : [],
  };
}
