/**
 * El viento perpendicular a los forjados inclinados que hacen de cubierta (`docs/fem3d/viento-cubiertas.md` §12):
 * qué losas y paños son, con la misma geometría que un faldón de barras para que `vientoCaras.ts` les ponga sus zonas,
 * y las cargas de superficie con que se aplican.
 *
 * - **Cuáles:** los que tienen `plano`, con 5° de pendiente o más (por debajo la cubierta es plana y la succión sobre
 *   un forjado se puede despreciar, DB SE-AE 3.3.4), que no son rampas y que no tienen encima otro forjado o faldón
 *   que tape la mitad o más (un graderío bajo cubierta).
 * - **La carga:** una de superficie por zona, con `sinSembrar`: la zona no entra en la malla de la losa, y cada lámina
 *   lleva la parte de la zona que le cae dentro. La fuerza es exacta; dentro de cada lámina va uniforme. En un paño, el
 *   reparto a las viguetas es exacto en fuerza y en momento, como el de cualquier zona.
 *
 * Puro: sin IO.
 */
import type { GeometriaFaldon } from "./faldones.ts";
import type { CargaFisica, ModeloFisico, PanoUnidireccional, Vec2 } from "./fisico.ts";
import { inclinacionFisico } from "./inclinacion.ts";
import { areaInterseccionRegiones, defectoPoligono, momentosRegion, type Region } from "./poligonos.ts";

type Superficie = Extract<CargaFisica, { tipo: "superficie" }>;
/** Una zona de viento sobre un forjado: la pone el programa, no se escribe en el modelo. */
export type CargaZona = Superficie & { zona: readonly Vec2[]; sinSembrar: true };
export const sinSembrar = (c: CargaFisica): c is CargaZona => (c as Partial<CargaZona>).sinSembrar === true;

/** Por debajo de esta pendiente la cubierta es plana, grados (la de las tablas del Anejo D). */
export const PENDIENTE_CUBIERTA = 5 - 1e-6;
/** Con esta parte tapada por algo de una planta de encima, no es cubierta. */
const TAPADO = 0.5;
/** Con esta área, m², el coeficiente es ya el de 10 m². */
const AREA_LOSA = 10;
const VANO_MINIMO = 0.3;

export interface ForjadoCubierta {
  g: GeometriaFaldon;
  tipo: "losa" | "pano";
  /** m² con los que se toma el coeficiente: lo que recoge una vigueta en su menor vano; en una losa, 10. */
  influencia: number;
}

const esAnillo = (p: unknown): p is readonly Vec2[] => Array.isArray(p) && p.length >= 3 && p.every((q) => Array.isArray(q) && q.length === 2 && q.every((x) => typeof x === "number" && Number.isFinite(x)));
const region = (x: { contorno: readonly Vec2[]; huecos?: readonly (readonly Vec2[])[] }): Region => ({ contorno: x.contorno, huecos: x.huecos ?? [] });
const valido = (x: { contorno: readonly Vec2[]; huecos?: readonly (readonly Vec2[])[] }): boolean => esAnillo(x.contorno) && defectoPoligono(x.contorno, 1e-6) === null && (x.huecos === undefined || (Array.isArray(x.huecos) && x.huecos.every((h) => esAnillo(h) && defectoPoligono(h, 1e-6) === null)));

/** Dónde corta el segmento a–b a la recta O + s·d; null si no la corta. */
function corte(O: Vec2, d: Vec2, a: Vec2, b: Vec2): number | null {
  const f = (p: Vec2) => (p[0] - O[0]) * -d[1] + (p[1] - O[1]) * d[0];
  const [fa, fb] = [f(a), f(b)];
  if (fa === fb || (fa > 1e-6 && fb > 1e-6) || (fa < -1e-6 && fb < -1e-6)) return null;
  const t = Math.min(1, Math.max(0, fa / (fa - fb)));
  return (a[0] + t * (b[0] - a[0]) - O[0]) * d[0] + (a[1] + t * (b[1] - a[1]) - O[1]) * d[1];
}

/** El menor vano de las viguetas de un paño, m en planta, entre las vigas y los muros que cruzan, por tres de sus rectas. */
function menorVano(m: ModeloFisico, p: PanoUnidireccional): number {
  const a = (p.direccion * Math.PI) / 180;
  const d: Vec2 = [Math.cos(a), Math.sin(a)];
  const e = p.contorno.map((q) => -q[0] * d[1] + q[1] * d[0]);
  const [e0, e1] = [Math.min(...e), Math.max(...e)];
  const k = m.plantas.findIndex((x) => x.id === p.planta);
  const nivel = (id: string) => m.plantas.findIndex((x) => x.id === id);
  const apoyos = [...(m.vigas ?? []).filter((v) => v.planta === p.planta).map((v) => v.puntos), ...(m.muros ?? []).filter((w) => nivel(w.hasta) <= k && k <= nivel(w.desde)).map((w) => w.puntos)];
  let menor = Infinity;
  for (const u of [0.25, 0.5, 0.75]) {
    const w = e0 + u * (e1 - e0);
    const O: Vec2 = [-d[1] * w, d[0] * w];
    const borde = p.contorno.flatMap((q, i) => corte(O, d, q, p.contorno[(i + 1) % p.contorno.length]!) ?? []).sort((x, y) => x - y);
    if (borde.length < 2) continue;
    const [s0, s1] = [borde[0]!, borde[borde.length - 1]!];
    const en = apoyos.flatMap((ps) => ps.slice(1).flatMap((q, i) => corte(O, d, ps[i]!, q) ?? [])).filter((s) => s > s0 - VANO_MINIMO && s < s1 + VANO_MINIMO).sort((x, y) => x - y);
    let suyo = Infinity;
    for (let i = 1; i < en.length; i++) if (en[i]! - en[i - 1]! >= VANO_MINIMO) suyo = Math.min(suyo, en[i]! - en[i - 1]!);
    menor = Math.min(menor, Number.isFinite(suyo) ? suyo : s1 - s0);
  }
  return Number.isFinite(menor) ? menor : 0;
}

const HECHOS = new WeakMap<ModeloFisico, ForjadoCubierta[]>();

/** Los forjados inclinados que reciben el viento como cubierta: los que pasan de la `rasante`. */
export function forjadosCubierta(m: ModeloFisico, rasante = -Infinity): readonly ForjadoCubierta[] {
  let r = HECHOS.get(m);
  if (!r) HECHOS.set(m, (r = buscar(m)));
  return r.filter(({ g }) => g.faldon.contorno.some((q) => g.plano[0] * q[0] + g.plano[1] * q[1] + g.plano[2] > rasante));
}

function buscar(m: ModeloFisico): ForjadoCubierta[] {
  const todos = [...(Array.isArray(m.losas) ? m.losas : []).map((x) => ({ x, tipo: "losa" as const })), ...(Array.isArray(m.panos) ? m.panos : []).map((x) => ({ x, tipo: "pano" as const }))].filter(({ x }) => typeof x === "object" && x !== null);
  if (!todos.some(({ x }) => x.plano !== undefined)) return [];
  const inc = inclinacionFisico(m);
  const nivel = new Map(m.plantas.map((p, k) => [p.id, k]));
  const encima = [...todos.filter(({ x }) => valido(x) && !inc.esRampa(x.id)).map(({ x }) => ({ k: nivel.get(x.planta) ?? Infinity, r: region(x) })), ...(m.faldones ?? []).filter(valido).map((x) => ({ k: nivel.get(x.planta) ?? Infinity, r: region(x) }))];
  return todos.flatMap(({ x, tipo }): ForjadoCubierta[] => {
    const pl = inc.plano(x.id);
    const k = nivel.get(x.planta);
    if (!pl || k === undefined || inc.esRampa(x.id) || !valido(x)) return [];
    const pendiente = (Math.atan(pl.pendiente) * 180) / Math.PI;
    if (pendiente < PENDIENTE_CUBIERTA) return [];
    const suya = region(x);
    const area = momentosRegion(suya).A;
    if (!(area > 0) || encima.reduce((s, y) => s + (y.k < k ? Math.max(0, areaInterseccionRegiones(suya, y.r)) : 0), 0) >= TAPADO * area) return [];
    const crece = 1 / pl.cos;
    const u: Vec2 = [-pl.gy / pl.pendiente || 0, pl.gx / pl.pendiente];
    const g: GeometriaFaldon = {
      faldon: { id: x.id, planta: x.planta, contorno: x.contorno, ...(x.huecos ? { huecos: x.huecos } : {}), apoya: [] },
      region: suya,
      plano: [pl.gx, pl.gy, pl.z0 - pl.gx * pl.x0 - pl.gy * pl.y0],
      pendiente,
      crece,
      normal: [-pl.gx * pl.cos || 0, -pl.gy * pl.cos || 0, pl.cos],
      area,
      areaReal: area * crece,
      u,
      v: [u[1], -u[0] || 0],
      apoyos: [],
      sinCarga: [],
    };
    return [{ g, tipo, influencia: tipo === "losa" ? AREA_LOSA : (x as PanoUnidireccional).intereje * menorVano(m, x as PanoUnidireccional) * crece }];
  });
}
