/**
 * Los muros en el editor (fase MU1, `docs/fem3d/muros.md` §4.1).
 *
 * - **El alzado desarrollado** de un muro (`alzadoMuro`): sus tramos uno detrás de otro, con las
 *   plantas que atraviesa (cotas sobre su base), sus huecos y sus empujes. Es lo que dibuja la ficha.
 * - **Los huecos, uno a uno:** cada uno se elige por su id de selección `<muro>/H<n>` (n, su orden en
 *   la lista; no se guarda), y se crea, se cambia o se borra con las reglas del compilador (en un
 *   tramo, sobre la base y bajo la cabeza, sin solaparse). Desde un alzado, con dos esquinas
 *   (`huecoDesdeAlzado`).
 * - **El empuje desde el terreno (MU-c):** p(z) con K₀ = 1 − sin φ (muro coaccionado, por defecto) o
 *   el Ka horizontal de Coulomb con δ (trasdós vertical y terreno horizontal), la sobrecarga y el
 *   nivel freático (con γw = 10 kN/m³). Lo que se guarda son las cargas `empuje` de siempre, una por
 *   tramo lineal de la ley.
 *
 * Puro: sin IO.
 */
import { cotasPlantas } from "../compilador/cotas.ts";
import type { CargaFisica, HuecoMuro, ModeloFisico, Muro, Vec2 } from "../compilador/fisico.ts";
import type { DatosAlzado } from "./dibujo/enganches.ts";
import type { Operacion } from "./operaciones.ts";
import { indiceIds, type Objeto } from "./referencias.ts";
import { idCarga } from "./tablas.ts";

/** ε_geom del compilador (fisico.ts): la holgura de las reglas de los huecos. */
const EPS = 1e-6;
/** Los huecos se guardan a 1e-9 m, como los dibujados (V2c2-1). */
const r9 = (v: number) => Math.round(v * 1e9) / 1e9 + 0;
/** El peso específico del agua, kN/m³. */
export const GAMMA_AGUA = 10;

// ─── Ids de selección ───────────────────────────────────────────────────────────────────────────

export const idHueco = (muro: string, i: number): string => `${muro}/H${i + 1}`;

/** El hueco de un id de selección: su muro y su índice; null si no lo es (o es un id del modelo). */
export function leerIdHueco(m: ModeloFisico, id: string): { muro: Muro; i: number } | null {
  const k = /^(.*)\/H([1-9]\d*)$/.exec(id);
  if (!k) return null;
  const w = (m.muros ?? []).find((x) => x.id === k[1]);
  const i = Number(k[2]) - 1;
  if (!w || i >= (w.huecos ?? []).length) return null;
  if (indiceIds(m).has(id)) return null;
  return { muro: w, i };
}

export const esIdHueco = (m: ModeloFisico, id: string): boolean => leerIdHueco(m, id) !== null;

/** El nombre corto de un hueco elegido: «H2 de M1». */
export function nombreHueco(id: string): string {
  const k = /^(.*)\/(H\d+)$/.exec(id);
  return k ? `${k[2]} de ${k[1]}` : id;
}

// ─── El alzado desarrollado ─────────────────────────────────────────────────────────────────────

export interface TramoMuro {
  /** Su índice en el muro (0, 1…). */
  i: number;
  /** Estaciones de sus extremos a lo largo del eje del muro, m. */
  s0: number;
  s1: number;
  a: Vec2;
  b: Vec2;
}

export interface HuecoAlzado extends HuecoMuro {
  id: string;
  i: number;
  /** El tramo en el que cae (−1 si en ninguno: el compilador lo rechaza). */
  tramo: number;
}

export interface EmpujeAlzado {
  id: string;
  caso: string;
  lado: "izquierdo" | "derecho";
  z0: number;
  z1: number;
  p0: number;
  p1: number;
}

export interface AlzadoMuro {
  muro: Muro;
  largo: number;
  /** Alto del muro, de su base a su cabeza, m; null si falta la cota de alguna planta. */
  alto: number | null;
  tramos: TramoMuro[];
  /** Las plantas que atraviesa, de la base a la cabeza, con su cota sobre la base del muro. */
  plantas: { id: string; z: number }[];
  huecos: HuecoAlzado[];
  empujes: EmpujeAlzado[];
}

const dist = (a: Vec2, b: Vec2) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Los tramos de la polilínea de un muro, con sus estaciones. */
export function tramosMuro(w: Pick<Muro, "puntos">): TramoMuro[] {
  const r: TramoMuro[] = [];
  let s = 0;
  for (let i = 0; i + 1 < w.puntos.length; i++) {
    const [a, b] = [w.puntos[i]!, w.puntos[i + 1]!];
    const l = dist(a, b);
    r.push({ i, s0: s, s1: s + l, a, b });
    s += l;
  }
  return r;
}

/** El tramo en el que cae entero [desde, hasta] (con la holgura del compilador), o −1. */
function tramoDe(tramos: readonly TramoMuro[], desde: number, hasta: number): number {
  return tramos.findIndex((t) => desde >= t.s0 - EPS && hasta <= t.s1 + EPS);
}

/** El alzado desarrollado del muro `id`, o null si no está. */
export function alzadoMuro(m: ModeloFisico, id: string): AlzadoMuro | null {
  const w = (m.muros ?? []).find((x) => x.id === id);
  if (!w) return null;
  const tramos = tramosMuro(w);
  const cotas = cotasPlantas(m.plantas);
  const [kh, kb] = [m.plantas.findIndex((p) => p.id === w.hasta), m.plantas.findIndex((p) => p.id === w.desde)];
  const zb = kb >= 0 ? cotas[kb] : null;
  const plantas: { id: string; z: number }[] = [];
  let alto: number | null = null;
  if (kh >= 0 && kb >= kh && zb !== null && zb !== undefined) {
    for (let k = kb; k >= kh; k--) {
      const c = cotas[k];
      if (c === null || c === undefined) {
        plantas.length = 0;
        break;
      }
      plantas.push({ id: m.plantas[k]!.id, z: c - zb });
    }
    if (plantas.length) alto = plantas[plantas.length - 1]!.z;
  }
  const huecos = (w.huecos ?? []).map((h, i) => ({ ...h, id: idHueco(w.id, i), i, tramo: tramoDe(tramos, h.desde, h.hasta) }));
  const empujes = (m.cargas ?? []).filter((c): c is Extract<CargaFisica, { tipo: "empuje" }> => c.tipo === "empuje" && c.muro === w.id).map((c) => ({ id: c.id, caso: c.caso, lado: c.lado, z0: c.z0, z1: c.z1, p0: c.p0, p1: c.p1 }));
  return { muro: w, largo: tramos.length ? tramos[tramos.length - 1]!.s1 : 0, alto, tramos, plantas, huecos, empujes };
}

// ─── Los huecos ─────────────────────────────────────────────────────────────────────────────────

export type ResultadoMuro = { ok: true; operacion: Operacion; etiqueta: string; elegidos: string[] } | { ok: false; mensaje: string };

const no = (mensaje: string): ResultadoMuro => ({ ok: false, mensaje });

/** Por qué no vale el hueco h en el muro del alzado (sin contar el hueco `excepto`), o null. */
export function problemaHueco(a: AlzadoMuro, h: HuecoMuro, excepto = -1): string | null {
  if (![h.desde, h.hasta, h.z0, h.z1].every(Number.isFinite)) return "Las cuatro medidas del hueco, con números.";
  if (!(h.hasta - h.desde > 0.01)) return "El hueco tiene que medir más de 1 cm de ancho.";
  if (!(h.z1 - h.z0 > 0.01)) return "El hueco tiene que medir más de 1 cm de alto.";
  if (h.z0 < -EPS) return "El hueco no puede empezar por debajo de la base del muro.";
  if (a.alto !== null && h.z1 > a.alto + EPS) return `El hueco no puede pasar de la cabeza del muro (${coma(a.alto)} m sobre su base).`;
  const t = tramoDe(a.tramos, h.desde, h.hasta);
  if (t < 0) return a.tramos.length > 1 ? "El hueco tiene que caer entero en un tramo del muro (no puede doblar una esquina)." : `El hueco tiene que caer dentro del muro (de 0 a ${coma(a.largo)} m).`;
  const otro = a.huecos.find((x) => x.i !== excepto && x.tramo === t && Math.min(x.hasta, h.hasta) - Math.max(x.desde, h.desde) > EPS && Math.min(x.z1, h.z1) - Math.max(x.z0, h.z0) > EPS);
  if (otro) return `Se solapa con el hueco ${nombreHueco(otro.id)}.`;
  return null;
}

const coma = (v: number) => String(Number(v.toFixed(3)) + 0).replace(".", ",");
const redondo = (h: HuecoMuro): HuecoMuro => ({ desde: r9(h.desde), hasta: r9(h.hasta), z0: r9(h.z0), z1: r9(h.z1) });
const conHuecos = (w: Muro, huecos: readonly HuecoMuro[]): Operacion => {
  const { huecos: _h, ...resto } = w;
  return { op: "cambiar", coleccion: "muros", id: w.id, objeto: (huecos.length ? { ...resto, huecos } : resto) as unknown as Objeto };
};

/** Un hueco nuevo en el muro `muro`. */
export function crearHueco(m: ModeloFisico, muro: string, h: HuecoMuro): ResultadoMuro {
  const a = alzadoMuro(m, muro);
  if (!a) return no(`No está el muro ${muro}.`);
  const p = problemaHueco(a, h);
  if (p) return no(p);
  const huecos = [...(a.muro.huecos ?? []), redondo(h)];
  return { ok: true, operacion: conHuecos(a.muro, huecos), etiqueta: `Hueco en el muro ${muro}`, elegidos: [idHueco(muro, huecos.length - 1)] };
}

/** El hueco `id` (de selección) con las medidas h. */
export function cambiarHueco(m: ModeloFisico, id: string, h: HuecoMuro): ResultadoMuro {
  const x = leerIdHueco(m, id);
  if (!x) return no(`No está el hueco ${nombreHueco(id)}.`);
  const a = alzadoMuro(m, x.muro.id)!;
  const p = problemaHueco(a, h, x.i);
  if (p) return no(p);
  const huecos = (x.muro.huecos ?? []).map((y, i) => (i === x.i ? redondo(h) : y));
  return { ok: true, operacion: conHuecos(x.muro, huecos), etiqueta: `Cambiar el hueco ${nombreHueco(id)}`, elegidos: [id] };
}

/** Borra los huecos elegidos (de uno o de varios muros), en un paso. */
export function borrarHuecos(m: ModeloFisico, ids: readonly string[]): ResultadoMuro {
  const porMuro = new Map<string, { w: Muro; quitar: Set<number> }>();
  for (const id of ids) {
    const x = leerIdHueco(m, id);
    if (!x) continue;
    const e = porMuro.get(x.muro.id) ?? { w: x.muro, quitar: new Set<number>() };
    e.quitar.add(x.i);
    porMuro.set(x.muro.id, e);
  }
  if (!porMuro.size) return no("No hay ningún hueco elegido.");
  const ops = [...porMuro.values()].map(({ w, quitar }) => conHuecos(w, (w.huecos ?? []).filter((_, i) => !quitar.has(i))));
  const n = [...porMuro.values()].reduce((s, e) => s + e.quitar.size, 0);
  return { ok: true, operacion: ops.length === 1 ? ops[0]! : { op: "lote", operaciones: ops }, etiqueta: n === 1 ? `Borrar el hueco ${nombreHueco(ids.find((id) => leerIdHueco(m, id))!)}` : `Borrar ${n} huecos`, elegidos: [...porMuro.keys()] };
}

// ─── Desde un alzado ────────────────────────────────────────────────────────────────────────────

/** El seno por debajo del cual un tramo es paralelo al plano del alzado (el del render). */
const SENO_PARALELO = 1e-6;

export interface MuroEnAlzado {
  muro: Muro;
  tramo: TramoMuro;
  /** La estación del punto a lo largo del muro y su altura sobre la base, m. */
  s: number;
  z: number;
}

/**
 * El muro paralelo al plano del alzado bajo q = (u, z), a menos de la profundidad del alzado: su
 * tramo, la estación de q a lo largo del muro y su altura sobre la base. El más cercano al plano.
 */
export function muroEnAlzado(m: ModeloFisico, a: DatosAlzado, q: Vec2, profundidad: number): MuroEnAlzado | null {
  const nor: Vec2 = [-a.dir[1], a.dir[0]];
  const cotas = cotasPlantas(m.plantas);
  const cota = (id: string) => cotas[m.plantas.findIndex((p) => p.id === id)] ?? null;
  let mejor: (MuroEnAlzado & { w: number }) | null = null;
  for (const w of m.muros ?? []) {
    const [zb, zc] = [cota(w.desde), cota(w.hasta)];
    if (zb === null || zc === null || q[1] < zb - EPS || q[1] > zc + EPS) continue;
    for (const t of tramosMuro(w)) {
      const l = t.s1 - t.s0;
      if (l <= 0) continue;
      const d: Vec2 = [(t.b[0] - t.a[0]) / l, (t.b[1] - t.a[1]) / l];
      if (Math.abs(d[0] * nor[0] + d[1] * nor[1]) >= SENO_PARALELO) continue;
      const wa = (t.a[0] - a.desde[0]) * nor[0] + (t.a[1] - a.desde[1]) * nor[1];
      if (Math.abs(wa) > profundidad + w.espesor / 2) continue;
      const [ua, ub] = [(t.a[0] - a.desde[0]) * a.dir[0] + (t.a[1] - a.desde[1]) * a.dir[1], (t.b[0] - a.desde[0]) * a.dir[0] + (t.b[1] - a.desde[1]) * a.dir[1]];
      if (q[0] < Math.min(ua, ub) - EPS || q[0] > Math.max(ua, ub) + EPS) continue;
      if (mejor && Math.abs(wa) >= mejor.w) continue;
      const s = t.s0 + Math.min(l, Math.max(0, ((q[0] - ua) / (ub - ua)) * l));
      mejor = { muro: w, tramo: t, s, z: q[1] - zb, w: Math.abs(wa) };
    }
  }
  if (!mejor) return null;
  const { w: _w, ...r } = mejor;
  return r;
}

/** La estación s en el tramo de un muro, tal como la ve el alzado (u): la que corresponde a u. */
function estacionEnTramo(a: DatosAlzado, t: TramoMuro, u: number): number {
  const l = t.s1 - t.s0;
  const [ua, ub] = [(t.a[0] - a.desde[0]) * a.dir[0] + (t.a[1] - a.desde[1]) * a.dir[1], (t.b[0] - a.desde[0]) * a.dir[0] + (t.b[1] - a.desde[1]) * a.dir[1]];
  return t.s0 + Math.min(l, Math.max(0, ((u - ua) / (ub - ua)) * l));
}

/**
 * El hueco del rectángulo de esquinas p y q (en el alzado, (u, z)) en el muro que hay bajo p: lo que
 * se sale del tramo o del muro se recorta a él.
 */
export function huecoDesdeAlzado(m: ModeloFisico, a: DatosAlzado, p: Vec2, q: Vec2, profundidad: number): ResultadoMuro {
  const en = muroEnAlzado(m, a, p, profundidad);
  if (!en) return no("En un alzado, el hueco va en un muro paralelo a él: empiece en el muro.");
  const zb = cotasPlantas(m.plantas)[m.plantas.findIndex((x) => x.id === en.muro.desde)]!;
  const [s1, s2] = [en.s, estacionEnTramo(a, en.tramo, q[0])].sort((x, y) => x - y) as [number, number];
  const [z1, z2] = [p[1] - zb, q[1] - zb].sort((x, y) => x - y) as [number, number];
  const al = alzadoMuro(m, en.muro.id)!;
  return crearHueco(m, en.muro.id, { desde: s1, hasta: s2, z0: Math.max(0, z1), z1: al.alto !== null ? Math.min(al.alto, z2) : z2 });
}

// ─── El empuje desde el terreno ─────────────────────────────────────────────────────────────────

export interface TerrenoEmpuje {
  /** Peso específico aparente de las tierras, kN/m³. */
  gamma: number;
  /** Ángulo de rozamiento interno, grados. */
  phi: number;
  /** Altura de las tierras sobre la base del muro (la rasante), m. */
  altura: number;
  /** Sobrecarga sobre la rasante, kN/m². */
  q?: number;
  /** Profundidad del nivel freático bajo la rasante, m (sin ella, no hay agua). */
  freatico?: number;
  /** Peso específico saturado, kN/m³ (por defecto, γ + 2). */
  gammaSat?: number;
  /** «reposo», K₀ = 1 − sin φ (muro coaccionado: el de sótano), o «activo», Ka de Coulomb. */
  coeficiente: "reposo" | "activo";
  /** Rozamiento terreno–muro para el activo, grados (por defecto, 0: Rankine). */
  delta?: number;
}

/** Un tramo lineal de la ley: z sobre la base del muro (z0 < z1), p0 en z0 y p1 en z1, kN/m². */
export interface TramoEmpuje {
  z0: number;
  z1: number;
  p0: number;
  p1: number;
}

/** El empuje activo no baja de 0,25 veces la tensión efectiva vertical (DB SE-C 6.2.5(9)c). */
export const KA_MINIMO = 0.25;

/** El coeficiente horizontal de empuje: K₀, o Ka de Coulomb con δ por cos δ (trasdós vertical y terreno horizontal), con su mínimo. */
export function coeficienteEmpuje(t: Pick<TerrenoEmpuje, "phi" | "coeficiente" | "delta">): number {
  const f = (t.phi * Math.PI) / 180;
  if (t.coeficiente === "reposo") return 1 - Math.sin(f);
  const d = ((t.delta ?? 0) * Math.PI) / 180;
  const raiz = Math.sqrt((Math.sin(f + d) * Math.sin(f)) / Math.cos(d));
  return Math.max(KA_MINIMO, ((Math.cos(f) ** 2) / (Math.cos(d) * (1 + raiz) ** 2)) * Math.cos(d));
}

/** Por qué no vale el terreno, o null. */
export function problemaTerreno(t: TerrenoEmpuje): string | null {
  if (!(t.gamma >= 10 && t.gamma <= 25)) return "El peso específico de las tierras, entre 10 y 25 kN/m³.";
  if (!(t.phi >= 10 && t.phi <= 50)) return "El ángulo de rozamiento interno, entre 10 y 50°.";
  if (!(t.altura > 0)) return "La altura de las tierras sobre la base del muro, mayor que 0.";
  if (t.q !== undefined && !(t.q >= 0)) return "La sobrecarga, 0 o más.";
  if (t.delta !== undefined && !(t.delta >= 0 && t.delta <= t.phi)) return "El rozamiento terreno–muro, entre 0 y φ.";
  if (t.freatico !== undefined && !(t.freatico >= 0)) return "La profundidad del nivel freático, 0 o más.";
  if (t.gammaSat !== undefined && !(t.gammaSat > GAMMA_AGUA && t.gammaSat <= 25)) return "El peso específico saturado, entre 10 y 25 kN/m³.";
  return null;
}

/**
 * La ley de empuje horizontal sobre el muro, de la base a la rasante, en tramos lineales: el del
 * terreno seco y, bajo el nivel freático, el sumergido más el agua.
 */
export function leyEmpuje(t: TerrenoEmpuje): { K: number; tramos: TramoEmpuje[] } {
  const K = coeficienteEmpuje(t);
  const H = t.altura;
  const q = t.q ?? 0;
  const dw = t.freatico !== undefined && t.freatico < H ? t.freatico : null;
  const gs = t.gammaSat ?? t.gamma + 2;
  // p a la profundidad d bajo la rasante
  const p = (d: number) => {
    if (dw === null || d <= dw) return K * (q + t.gamma * d);
    return K * (q + t.gamma * dw + (gs - GAMMA_AGUA) * (d - dw)) + GAMMA_AGUA * (d - dw);
  };
  const r = (v: number) => Math.round(v * 1e3) / 1e3 + 0;
  const tramos: TramoEmpuje[] = [];
  if (dw === null) tramos.push({ z0: 0, z1: r(H), p0: r(p(H)), p1: r(p(0)) });
  else {
    const zw = H - dw;
    tramos.push({ z0: 0, z1: r(zw), p0: r(p(H)), p1: r(p(dw)) });
    if (dw > 0) tramos.push({ z0: r(zw), z1: r(H), p0: r(p(dw)), p1: r(p(0)) });
  }
  return { K, tramos };
}

/**
 * Los empujes del terreno sobre el muro `muro` en el caso `caso`, del lado `lado`, como cargas
 * `empuje` (una por tramo de la ley). Con `sustituir`, los que el muro ya tenía en ese caso se borran
 * en el mismo paso.
 */
export function empujesDesdeTerreno(m: ModeloFisico, muro: string, lado: "izquierdo" | "derecho", caso: string, t: TerrenoEmpuje, sustituir: boolean): ResultadoMuro {
  const a = alzadoMuro(m, muro);
  if (!a) return no(`No está el muro ${muro}.`);
  if (!m.casos.some((c) => c.id === caso)) return no(`No hay ningún caso «${caso}».`);
  const p = problemaTerreno(t);
  if (p) return no(p);
  if (a.alto !== null && t.altura > a.alto + EPS) return no(`Las tierras no pueden pasar de la cabeza del muro (${coma(a.alto)} m sobre su base).`);
  const { tramos } = leyEmpuje(t);
  const viejos = sustituir ? a.empujes.filter((e) => e.caso === caso).map((e) => e.id) : [];
  const ocupados = new Set<string>();
  const ops: Operacion[] = viejos.length ? [{ op: "borrar", ids: viejos }] : [];
  const ids: string[] = [];
  for (const x of tramos) {
    if (!(x.z1 > x.z0)) continue;
    const id = idCarga(m, caso, ocupados);
    ocupados.add(id);
    ids.push(id);
    ops.push({ op: "crear", coleccion: "cargas", objeto: { tipo: "empuje", id, caso, muro, lado, z0: x.z0, z1: x.z1, p0: x.p0, p1: x.p1 } as unknown as Objeto });
  }
  return { ok: true, operacion: ops.length === 1 ? ops[0]! : { op: "lote", operaciones: ops }, etiqueta: `Empuje del terreno en el muro ${muro} (${caso})`, elegidos: [muro] };
}
