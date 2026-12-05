/**
 * Resultados · Muros del visor (fase MU2, `docs/fem3d/muros.md` §4.2): lo que enseña la pantalla de los
 * muros, todo de las consultas de `fem consultar muro` y `fem render --vista muro-…`:
 * - la planta con los muros que llegan a ella coloreados por una magnitud de sus franjas
 *   (`vistaMurosPlanta`), con una fila por muro y su máximo;
 * - un muro desarrollado (`vistaMuro`), con su consulta entera (machones, dinteles, la base por
 *   ventanas y sus franjas) y la geometría de sus franjas para elegirlas con un clic;
 * - el detalle de una franja: sus estaciones (`fem consultar franja <muro>:T<i>:V<j>`).
 *
 * Puro: sin IO.
 */
import type { ConjuntoCombinaciones } from "../agente/combinaciones.ts";
import { franjaDeMuro, muro as consultaMuro, type EstacionMuroConsulta, type MuroConsulta } from "../agente/muros.ts";
import { celdasMuro, vistaMuro, vistaMurosPlanta, type MagnitudMuro } from "../agente/render/muro.ts";
import { PlantaFisica } from "../agente/render/modelo.ts";
import type { Consultas } from "../compilador/consultas.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import type { Resultado } from "./datos.ts";
import { prepararEscena, type EscenaPreparada } from "./escena.ts";
import type { EleccionCombinaciones, Sesion } from "./sesion.ts";

const no = <T>(codigo: string, mensaje: string): Resultado<T> => ({ valido: false, diagnosticos: [{ codigo, severidad: "error", mensaje }] });

export interface CombinacionesMuros {
  descripcion: string;
  nombres: string[];
  etiquetas: string[];
}

const resumen = (c: ConjuntoCombinaciones): CombinacionesMuros => ({ descripcion: c.descripcion, nombres: c.nombres, etiquetas: c.etiquetas });

/** Una fila de la tabla de los muros de una planta. */
export interface FilaMuro {
  id: string;
  nombre?: string;
  desde: string;
  hasta: string;
  espesor: number;
  largo: number;
  /** El mayor valor de la magnitud en el muro, con su franja y su combinación; null sin franjas válidas. */
  maximo: { v: number; franja: string; comb: string } | null;
}

export interface DatosMuros {
  escena: EscenaPreparada;
  combinaciones: CombinacionesMuros;
  filas: FilaMuro[];
  /** Las plantas a las que llega algún muro. */
  plantas: string[];
}

/** La geometría de una franja en el muro desarrollado (s, z), para elegirla con un clic. */
export interface FranjaDesarrollada {
  id: string;
  direccion: "vertical" | "horizontal";
  /** Rectángulo [s0, z0, s1, z1]. */
  caja: [number, number, number, number];
}

export interface DatosMuro {
  escena: EscenaPreparada;
  combinaciones: CombinacionesMuros;
  consulta: MuroConsulta;
  franjas: FranjaDesarrollada[];
  diagnosticos: Diagnostico[];
}

export interface DatosFranjaMuro {
  franja: string;
  muro: string;
  tramo: number;
  direccion: "vertical" | "horizontal";
  planta?: string;
  ancho: number;
  combinaciones: string;
  estaciones: EstacionMuroConsulta[];
}

/** Las escenas ya hechas, por resultados (un cálculo nuevo da otras consultas). */
const escenas = new WeakMap<Consultas, Map<string, EscenaPreparada>>();

function escenaGuardada(q: Consultas, clave: string, hacer: () => EscenaPreparada): EscenaPreparada {
  let m = escenas.get(q);
  if (!m) escenas.set(q, (m = new Map()));
  const hecha = m.get(clave);
  if (hecha) return hecha;
  const e = hacer();
  m.set(clave, e);
  return e;
}

const datosVista = (s: Sesion) => ({ ...(s.proyecto.nombre ? { nombre: s.proyecto.nombre } : {}), huella: s.huella });

const largoMuro = (pts: readonly (readonly [number, number])[]) => pts.slice(1).reduce((a, B, i) => a + Math.hypot(B[0] - pts[i]![0], B[1] - pts[i]![1]), 0);

/** La planta con sus muros coloreados por la magnitud y una fila por muro. */
export function datosMuros(s: Sesion, planta: string, magnitud: MagnitudMuro, e: EleccionCombinaciones): Resultado<DatosMuros> {
  const q = s.q;
  if (!q) return no("visor/sin-resultados", "No hay resultados de esta huella.");
  if (!q.fisico.plantas.some((p) => p.id === planta)) return no("visor/planta", `La planta ${planta} no existe.`);
  const conj = s.conjunto(e, "esfuerzos");
  if (!conj.valido) return conj;
  const cj = conj.valor;
  const escena = escenaGuardada(q, JSON.stringify(["planta", planta, magnitud, e]), () => prepararEscena(vistaMurosPlanta(q, planta, magnitud, cj, datosVista(s))));
  const filas: FilaMuro[] = [];
  for (const { m } of new PlantaFisica(q.fisico, planta).muros()) {
    const cs = celdasMuro(q, cj, m.id, magnitud);
    const mx = cs && cs.celdas.length ? cs.celdas.reduce((a, c) => (c.v > a.v ? c : a), cs.celdas[0]!) : null;
    filas.push({ id: m.id, ...(m.nombre ? { nombre: m.nombre } : {}), desde: m.desde, hasta: m.hasta, espesor: m.espesor, largo: largoMuro(m.puntos), maximo: mx ? { v: mx.v, franja: mx.franja, comb: mx.comb } : null });
  }
  const plantas = q.fisico.plantas.map((p) => p.id).filter((p) => new PlantaFisica(q.fisico, p).muros().length > 0);
  return { valido: true, valor: { escena, combinaciones: resumen(cj), filas, plantas } };
}

/** Un muro desarrollado con su consulta entera y la geometría de sus franjas. */
export function datosMuro(s: Sesion, id: string, magnitud: MagnitudMuro, e: EleccionCombinaciones): Resultado<DatosMuro> {
  const q = s.q;
  if (!q) return no("visor/sin-resultados", "No hay resultados de esta huella.");
  if (!(q.fisico.muros ?? []).some((w) => w.id === id)) return no("visor/muro", `El muro ${id} no existe.`);
  const conj = s.conjunto(e, "esfuerzos");
  if (!conj.valido) return conj;
  const cj = conj.valor;
  const c = consultaMuro(q, cj, id, { todos: true });
  if (!c.valido) return c;
  const escena = escenaGuardada(q, JSON.stringify(["muro", id, magnitud, e]), () => prepararEscena(vistaMuro(q, id, magnitud, cj, datosVista(s))));
  const fr = q.franjasMuro(id);
  const franjas = (fr.valido ? fr.valor : []).map((f): FranjaDesarrollada => ({ id: f.id, direccion: f.direccion, caja: f.direccion === "vertical" ? [f.t0, f.l0, f.t1, f.l1] : [f.l0, f.t0, f.l1, f.t1] }));
  return { valido: true, valor: { escena, combinaciones: resumen(cj), consulta: c.valor, franjas, diagnosticos: c.diagnosticos ?? [] } };
}

/** Las estaciones de una franja de un muro. */
export function datosFranjaMuro(s: Sesion, id: string, e: EleccionCombinaciones): Resultado<DatosFranjaMuro> {
  const q = s.q;
  if (!q) return no("visor/sin-resultados", "No hay resultados de esta huella.");
  const conj = s.conjunto(e, "esfuerzos");
  if (!conj.valido) return conj;
  const r = franjaDeMuro(q, conj.valor, id);
  return r.valido ? { valido: true, valor: r.valor } : r;
}
