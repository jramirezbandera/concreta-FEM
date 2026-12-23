/**
 * Las fachadas que le faltan a una cubierta (fase VC, `docs/fem3d/viento-cubiertas.md` §8), para proponerlas: con un
 * clic en la planta, todas de una vez o desde `fem fachadas`. Son los lados del perímetro que da el compilador
 * (`contornoCubierta`) que tienen altura y no tienen ya fachada, con las piezas de su plano que las sujetan.
 *
 * Es una propuesta: se guarda como cualquier otro objeto y se corrige en Propiedades. Puro: sin IO.
 */
import { puntosBarra } from "../compilador/barras.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import { contornoCubierta, geometriaFachada, piezasFachada, PIE, repartirFachada, sinFachada, type GeometriaFachada } from "../compilador/fachadas.ts";
import type { Fachada, ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import type { Vec3 } from "../motor/modelo.ts";
import { proponerFaldones } from "./faldones.ts";
import type { Operacion } from "./operaciones.ts";
import { indiceIds, type Objeto } from "./referencias.ts";

export interface FachadaPropuesta {
  fachada: Omit<Fachada, "id">;
  /** Por qué no se puede repartir su viento tal como sale. */
  problema?: string;
}

const PROPUESTAS = new WeakMap<ModeloFisico, FachadaPropuesta[]>();

/** Las fachadas que faltan bajo las cubiertas del modelo (las de los faldones que ya están en él). */
export function proponerFachadas(m: ModeloFisico): FachadaPropuesta[] {
  let r = PROPUESTAS.get(m);
  if (!r) PROPUESTAS.set(m, (r = calcular(m)));
  return r;
}

const sinPrefijo = (t: string, id: string) => t.replace(`La fachada ${id}: `, "");

function calcular(m: ModeloFisico): FachadaPropuesta[] {
  const plantas = new Set((m.faldones ?? []).map((f) => f.planta));
  const rasante = m.acciones?.viento?.rasante;
  return [...plantas].flatMap((p) => contornoCubierta(m, p)).flatMap(({ muro, ...lado }): FachadaPropuesta[] => {
    if (muro) return [];
    const f = { ...lado, apoya: piezasFachada(m, lado) };
    const g = geometriaFachada(m, { ...f, id: "-" }, rasante);
    if (!g.ok || sinFachada(f, m.fachadas ?? []) < 0.5 * g.valor.L) return [];
    const r = repartirFachada(g.valor);
    return [{ fachada: f, ...(r.ok ? {} : { problema: sinPrefijo(r.problema.mensaje, "-") }) }];
  });
}

/** Lo que tiene y lo que le falta a la cubierta sin forjado de un modelo. */
export interface EstadoCubierta {
  faldones: { hay: number; faltan: number };
  fachadas: { hay: number; faltan: number };
}

/**
 * La cubierta sin forjado del modelo, o null si no la hay: ni se ve una vertiente en sus barras, ni tiene faldones ni
 * fachadas. En un edificio con todas sus plantas de forjado no hay nada de esto, y la app no enseña sus herramientas.
 */
export function estadoCubierta(m: ModeloFisico): EstadoCubierta | null {
  const r: EstadoCubierta = {
    faldones: { hay: m.faldones?.length ?? 0, faltan: proponerFaldones(m).filter((p) => !p.problema).length },
    fachadas: { hay: m.fachadas?.length ?? 0, faltan: m.faldones?.length ? proponerFachadas(m).length : 0 },
  };
  return r.faldones.hay || r.fachadas.hay || proponerFaldones(m).length ? r : null;
}

const distancia = (q: Vec2, [a, b]: readonly [Vec2, Vec2]): number => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.min(1, Math.max(0, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(a[0] + t * dx - q[0], a[1] + t * dy - q[1]);
};

/** La propuesta más cercana a un punto, a menos de `radio` m. */
export function fachadaPropuestaEn(m: ModeloFisico, planta: string | null, q: Vec2, radio: number): FachadaPropuesta | null {
  const r = proponerFachadas(m)
    .filter((p) => planta === null || p.fachada.planta === planta)
    .map((p) => ({ p, d: distancia(q, p.fachada.puntos) }))
    .sort((a, b) => a.d - b.d)[0];
  return r && r.d <= radio ? r.p : null;
}

/** Crear unas fachadas propuestas, con su id. */
export function crearFachadas(m: ModeloFisico, ps: readonly FachadaPropuesta[]): { operacion: Operacion; ids: string[] } {
  const usados = indiceIds(m);
  const ids: string[] = [];
  let k = 1;
  const operaciones = ps.map((p): Operacion => {
    while (usados.has(`FC${k}`) || ids.includes(`FC${k}`)) k++;
    ids.push(`FC${k}`);
    return { op: "crear", coleccion: "fachadas", objeto: { id: `FC${k}`, ...p.fachada } as unknown as Objeto };
  });
  return { operacion: operaciones.length === 1 ? operaciones[0]! : { op: "lote", operaciones }, ids };
}

/** Una pieza del plano de una fachada, en su alzado (s, z). */
export interface PiezaFachada {
  id: string;
  tipo: "barra" | "viga" | "pilar";
  a: Vec2;
  b: Vec2;
  apoya: boolean;
  /** m² de fachada que recoge. */
  Q?: number;
}

export interface FichaFachada {
  geometria: GeometriaFachada | null;
  piezas: PiezaFachada[];
  /** m² que bajan directamente al pie. */
  pie: number;
  problema?: string;
}

/** El alzado de una fachada, para su ficha: su contorno, las piezas de su plano y lo que recoge cada una. */
export function fichaFachada(m: ModeloFisico, f: Fachada): FichaFachada {
  const geo = geometriaFachada(m, f, m.acciones?.viento?.rasante);
  // Aunque una pieza no valga, el dibujo sale: sin ella
  const base = geo.ok ? geo : geometriaFachada(m, { ...f, apoya: [] }, m.acciones?.viento?.rasante);
  if (!base.ok) return { geometria: null, piezas: [], pie: 0, problema: sinPrefijo(geo.ok ? "" : geo.problema.mensaje, f.id) };
  const g = base.valor;
  const rep = geo.ok ? repartirFachada(g) : null;
  const Q = (id: string) => (rep?.ok ? rep.tramos.filter((t) => t.pieza === id).reduce((s, t) => s + ((t.qa + t.qb) / 2) * (t.hasta - t.desde), 0) : 0);
  const [a0] = f.puntos;
  const local = (P: Vec3): Vec2 => [(P[0] - a0[0]) * g.t[0] + (P[1] - a0[1]) * g.t[1], P[2]];
  const cotas = cotasPlantas(m.plantas);
  const z = (id: string) => cotas[m.plantas.findIndex((p) => p.id === id)] ?? NaN;
  const posibles = new Set([...f.apoya, ...piezasFachada(m, { ...f, trabaja: "vertical" }), ...piezasFachada(m, { ...f, trabaja: "horizontal" })]);
  const piezas: PiezaFachada[] = [];
  const poner = (id: string, tipo: PiezaFachada["tipo"], A: Vec3, B: Vec3) => {
    const q = Q(id);
    piezas.push({ id, tipo, a: local(A), b: local(B), apoya: f.apoya.includes(id), ...(q > 1e-9 ? { Q: q } : {}) });
  };
  for (const b of m.barras ?? []) {
    const AB = posibles.has(b.id) ? puntosBarra(m.plantas, b) : null;
    if (AB) poner(b.id, "barra", AB[0], AB[1]);
  }
  for (const v of m.vigas ?? []) if (posibles.has(v.id)) for (let i = 0; i + 1 < v.puntos.length; i++) poner(v.id, "viga", [...v.puntos[i]!, z(v.planta)] as unknown as Vec3, [...v.puntos[i + 1]!, z(v.planta)] as unknown as Vec3);
  for (const p of m.pilares ?? []) if (posibles.has(p.id)) poner(p.id, "pilar", [p.x, p.y, z(p.desde)], [p.x, p.y, z(p.hasta)]);
  const problema = !geo.ok ? geo.problema.mensaje : rep && !rep.ok ? rep.problema.mensaje : undefined;
  return { geometria: g, piezas: piezas.filter((p) => [...p.a, ...p.b].every(Number.isFinite)), pie: Q(PIE), ...(problema ? { problema: sinPrefijo(problema, f.id) } : {}) };
}
