/**
 * «Por plantas» (CP, `docs/fem3d/cargas-planta.md`): las cargas muertas y la sobrecarga de uso de cada
 * planta, puestas de una vez en todos sus forjados.
 *
 * - **No hay ningún dato nuevo en el proyecto.** Lo que se ve sale de las cargas que ya hay, y lo que
 *   se escribe son las de siempre: una carga de superficie por forjado entero y caso, que después se
 *   elige, se cambia o se borra como cualquier otra.
 * - Una **fila** es lo que se carga junto: los forjados de una planta (losas y viguetas) y, aparte, sus
 *   faldones de cubierta de barras. Un forjado puede llevar lo suyo dentro de su fila.
 * - **Lo que es «de la planta»** de un forjado: sus cargas de superficie enteras (sin zona) y sólo
 *   verticales en el caso de cargas muertas y en los de uso (Q). Las demás (por zonas, lineales, de
 *   otros casos) no se tocan y se suman; se dice cuáles son las de superficie (`otras`).
 * - Los **casos** se reutilizan: el de cargas muertas (`casoCargasMuertas`) y el de uso con los ψ de la
 *   categoría; si no están, se crean los típicos en el mismo paso.
 *
 * Puro: sin IO.
 */
import { areaRegion, pesoLosa, ppDePano } from "../agente/sensatez.ts";
import type { CategoriaUso } from "../combinaciones/psi.ts";
import { geometriaFaldon } from "../compilador/faldones.ts";
import type { CargaFisica, CasoFisico, ModeloFisico, Planta } from "../compilador/fisico.ts";
import { inclinacionFisico } from "../compilador/inclinacion.ts";
import { PERMANENTES_PLANTA, sobrecargaCubierta, USOS_PLANTA, type UsoPlanta } from "../normas/cteCargasPlanta.ts";
import { casoCargasMuertas, casoTipico, crearCasos, USOS } from "./casos.ts";
import type { Operacion } from "./operaciones.ts";
import type { Objeto } from "./referencias.ts";
import { idCarga } from "./tablas.ts";

type CargaSuperficie = Extract<CargaFisica, { tipo: "superficie" }>;
type TipoForjado = "losa" | "pano" | "faldon";

/** El caso al que va una sobrecarga: uno del modelo o el de una categoría, que se crea si no está. */
export type CasoUso = { id: string } | { categoria: CategoriaUso };
/** La sobrecarga de un forjado, kN/m² hacia abajo; null, sin ella. */
export type UsoForjado = { q: number; caso: CasoUso } | null;

export interface ForjadoCargas {
  id: string;
  tipo: TipoForjado;
  nombre?: string;
  /** En planta, m². */
  area: number;
  /** Grados; 0, horizontal. */
  inclinacion: number;
  /** Lo que pone el programa, kN/m² (la media, con ábacos); null si no se sabe (un faldón pesa lo de sus barras). */
  pp: number | null;
  /** Cargas muertas, kN/m² hacia abajo; null, sin ellas. */
  cm: number | null;
  uso: UsoForjado;
  /** Los casos de uso si hay más de uno en el forjado (entonces `uso` es la suma en el primero). */
  variosUsos: string[];
  /** Las cargas del modelo de donde salen `cm` y `uso`. */
  cargasCm: string[];
  cargasUso: string[];
  /** Otras cargas de superficie sobre él, que no se tocan. */
  otras: string[];
  /** Lleva cargas muertas o uso por zonas: no está vacío, aunque no los lleve enteros. */
  zonas: { cm: boolean; uso: boolean };
}

export interface FilaPlanta {
  /** `<planta>` o `<planta>/faldones`. */
  clave: string;
  planta: string;
  faldones: boolean;
  /** Lo que se propone como cubierta: de tipo cubierta, la más alta con forjados o de faldones. */
  cubierta: boolean;
  /** Una losa de cimentación, un sótano: no se le propone nada. */
  sinTipico: boolean;
  forjados: ForjadoCargas[];
}

/** El caso de cargas muertas del modelo, o undefined si habría que crearlo. */
export function casoMuertas(m: ModeloFisico): string | undefined {
  const c = casoCargasMuertas(m);
  if (c) return c.crear.length ? undefined : c.id;
  // Sin un caso con el peso propio: uno permanente
  const G = (m.casos ?? []).filter((x) => x.accion?.tipo === "G");
  return (G.find((x) => x.id === "CM" || /muert/i.test(x.nombre ?? "")) ?? G[0])?.id;
}

const esUso = (c: CasoFisico | undefined): boolean => c?.accion?.tipo === "Q";

/** El caso de uso del modelo con los ψ de esa categoría. */
const casoDeCategoria = (m: ModeloFisico, k: CategoriaUso): string | undefined => (m.casos ?? []).find((c) => esUso(c) && c.accion!.psi === `uso-${k}`)?.id;

/** La categoría de un caso de uso; null si lleva sus ψ con números. */
export function categoriaDe(m: ModeloFisico, c: CasoUso): CategoriaUso | null {
  if ("categoria" in c) return c.categoria;
  const psi = (m.casos ?? []).find((x) => x.id === c.id)?.accion?.psi;
  return typeof psi === "string" && psi.startsWith("uso-") ? (psi.slice(4) as CategoriaUso) : null;
}

const redondo = (v: number) => Number(v.toPrecision(12));

/** Las filas del diálogo, de arriba abajo, con lo que ya hay en el modelo. */
export function filasPlantas(m: ModeloFisico): FilaPlanta[] {
  const cm = casoMuertas(m);
  const casos = new Map((m.casos ?? []).map((c) => [c.id, c]));
  const sobre = new Map<string, CargaSuperficie[]>();
  for (const c of m.cargas ?? []) {
    if (c.tipo !== "superficie") continue;
    const x = c.losa ?? c.pano ?? c.faldon;
    if (x !== undefined) sobre.set(x, [...(sobre.get(x) ?? []), c]);
  }
  const inclinado = inclinacionFisico(m);
  const materiales = new Map((m.materiales ?? []).map((x) => [x.id, x]));
  const grados = (id: string) => (Math.atan(inclinado.plano(id)?.pendiente ?? 0) * 180) / Math.PI;

  const leer = (x: { id: string; nombre?: string; contorno: ForjadoContorno["contorno"]; huecos?: ForjadoContorno["huecos"] }, tipo: TipoForjado, pp: () => number | null | undefined, inclinacion: number): ForjadoCargas => {
    const f: ForjadoCargas = { id: x.id, tipo, ...(x.nombre ? { nombre: x.nombre } : {}), area: areaRegion(x), inclinacion, pp: seguro(pp), cm: null, uso: null, variosUsos: [], cargasCm: [], cargasUso: [], otras: [], zonas: { cm: false, uso: false } };
    let q = 0;
    const usos: string[] = [];
    for (const c of sobre.get(x.id) ?? []) {
      const entera = c.zona === undefined && c.q[0] === 0 && c.q[1] === 0;
      if (entera && c.caso === cm) {
        f.cm = redondo((f.cm ?? 0) - c.q[2]);
        f.cargasCm.push(c.id);
      } else if (entera && esUso(casos.get(c.caso))) {
        q = redondo(q - c.q[2]);
        f.cargasUso.push(c.id);
        if (!usos.includes(c.caso)) usos.push(c.caso);
      } else {
        f.otras.push(c.id);
        if (c.zona !== undefined && c.q[2] !== 0) {
          if (c.caso === cm) f.zonas.cm = true;
          else if (esUso(casos.get(c.caso))) f.zonas.uso = true;
        }
      }
    }
    if (usos.length) f.uso = { q, caso: { id: usos[0]! } };
    if (usos.length > 1) f.variosUsos = usos;
    return f;
  };

  const filas: FilaPlanta[] = [];
  for (const p of m.plantas) {
    const losas = (m.losas ?? []).filter((x) => x.planta === p.id);
    const forjados = [
      ...losas.map((x) =>
        leer(x, "losa", () => {
          const mat = materiales.get(x.material);
          return mat && pesoLosa(x, mat) / areaRegion(x);
        }, grados(x.id)),
      ),
      ...(m.panos ?? []).filter((x) => x.planta === p.id).map((x) => leer(x, "pano", () => ppDePano(m, x), grados(x.id))),
    ];
    const faldones = (m.faldones ?? [])
      .filter((x) => x.planta === p.id)
      .map((x) => {
        const g = geometriaFaldon(m, x);
        return leer(x, "faldon", () => null, g.ok ? g.valor.pendiente : 0);
      });
    if (forjados.length) filas.push({ clave: p.id, planta: p.id, faldones: false, cubierta: false, sinTipico: p.tipo === "sotano" || (losas.length === forjados.length && losas.every((l) => l.cimentacion)), forjados });
    if (faldones.length) filas.push({ clave: `${p.id}/faldones`, planta: p.id, faldones: true, cubierta: true, sinTipico: false, forjados: faldones });
  }
  const plantas = new Map<string, Planta>(m.plantas.map((p) => [p.id, p]));
  // La más alta, si no es la única: una planta sola no se sabe si es cubierta
  const alta = filas.filter((x) => !x.sinTipico).length > 1 ? filas.find((x) => !x.sinTipico) : undefined;
  for (const x of filas) x.cubierta ||= plantas.get(x.planta)!.tipo === "cubierta" || x === alta;
  return filas;
}

type ForjadoContorno = Parameters<typeof areaRegion>[0];

/** Un pp que no se puede calcular (un material o una sección a medias) no tira el diálogo. */
function seguro(f: () => number | null | undefined): number | null {
  try {
    const v = f();
    return v !== undefined && v !== null && Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

/** Las plantas sin ningún forjado, que no llevan cargas repartidas. */
export function plantasSinForjado(m: ModeloFisico, filas: readonly FilaPlanta[]): string[] {
  const con = new Set(filas.map((x) => x.planta));
  return m.plantas.filter((p) => !con.has(p.id)).map((p) => p.id);
}

// ─── El uso ─────────────────────────────────────────────────────────────────────────────────────

/** La sobrecarga de un uso de la tabla 3.1 en ese forjado; `obra`, el uso del edificio (el de los ψ de una terraza). */
export function usoDe(u: UsoPlanta, x: Pick<ForjadoCargas, "inclinacion">, obra: CategoriaUso | undefined): UsoForjado {
  const q = u.clave === "G" ? sobrecargaCubierta(x.inclinacion) : u.q;
  return q > 0 ? { q, caso: { categoria: u.categoria ?? usoEdificio(obra) } } : null;
}

/** El uso del edificio que puede dar sus ψ a una planta: el de la obra, o residencial (no el de una cubierta). */
export const usoEdificio = (obra: CategoriaUso | undefined): CategoriaUso => (obra && obra !== "G1" && obra !== "G2" ? obra : "A");

/** El uso de la tabla 3.1 que es esa sobrecarga (su categoría y su valor), o undefined si es otro valor. */
export function usoReconocido(m: ModeloFisico, x: Pick<ForjadoCargas, "inclinacion">, v: UsoForjado, obra: CategoriaUso | undefined): UsoPlanta | undefined {
  if (!v) return undefined;
  const k = categoriaDe(m, v.caso);
  return USOS_PLANTA.find((u) => {
    const s = usoDe(u, x, obra);
    return !!s && s.q === v.q && categoriaDe(m, s.caso) === k;
  });
}

/** «Uso A · residencial», «Q2 (ψ propios)»: una sobrecarga que no es ninguna de la tabla. */
export function textoCasoUso(m: ModeloFisico, c: CasoUso): string {
  const k = categoriaDe(m, c);
  if (!k) return `Caso ${"id" in c ? c.id : ""}`;
  return `Uso ${k}, ${USOS.find(([x]) => x === k)?.[1] ?? ""}`;
}

/** El caso al que irá una sobrecarga: su id, y si hay que crearlo. */
export function destinoUso(m: ModeloFisico, c: CasoUso): { id: string; nuevo: boolean } {
  if ("id" in c) return { id: c.id, nuevo: false };
  const ya = casoDeCategoria(m, c.categoria);
  if (ya) return { id: ya, nuevo: false };
  const r = crearCasos(m, [casoTipico(`Q${c.categoria}`)!.caso]);
  return { id: r.ok ? r.ids[0]! : `Q${c.categoria}`, nuevo: true };
}

// ─── Lo típico ──────────────────────────────────────────────────────────────────────────────────

const permanente = (clave: string) => PERMANENTES_PLANTA.find((x) => x.clave === clave)!.q;

/**
 * Lo típico de un forjado, para partir de algo: en una planta, el solado (y la tabiquería en
 * viviendas) y el uso de la obra; en una cubierta, la invertida con grava o, inclinada, la teja, y el
 * uso de conservación según su inclinación. null donde no lo hay: sótanos, cimentación y faldones.
 */
export function tipicoForjado(fila: Pick<FilaPlanta, "faldones" | "cubierta" | "sinTipico">, x: Pick<ForjadoCargas, "inclinacion">, obra: CategoriaUso | undefined): { cm: number; uso: UsoForjado } | null {
  if (fila.sinTipico || fila.faldones) return null;
  const uso = (clave: string) => usoDe(USOS_PLANTA.find((u) => u.clave === clave)!, x, obra);
  if (fila.cubierta) return { cm: permanente(x.inclinacion >= 5 ? "teja" : "planaGrava"), uso: uso("G") };
  const k = usoEdificio(obra);
  const u = USOS_PLANTA.find((y) => y.categoria === k)!;
  return { cm: permanente("solado") + (k === "A" ? permanente("tabiqueria") : 0), uso: uso(u.clave) };
}

// ─── Aplicar ────────────────────────────────────────────────────────────────────────────────────

/** Lo que cambia en un forjado; lo que no está, se queda. */
export interface CambioForjado {
  cm?: number | null;
  uso?: UsoForjado;
}

export interface ResumenCambio {
  nuevas: number;
  cambian: number;
  /** Las que se quitan, con las que se juntan en una sola. */
  quitan: number;
  /** Los casos que se crean. */
  casos: string[];
}

export type AplicacionPlantas = { ok: true; operaciones: Operacion[]; etiqueta: string; resumen: ResumenCambio } | { ok: false; mensaje: string };

const mismoUso = (m: ModeloFisico, a: UsoForjado, b: UsoForjado): boolean => (!a || !b ? !a && !b : a.q === b.q && destinoUso(m, a.caso).id === destinoUso(m, b.caso).id);

/** ¿Deja algo distinto de lo que hay? (Escribir lo mismo no es un cambio, salvo que junte varias cargas en una.) */
export function hayCambio(m: ModeloFisico, x: ForjadoCargas, c: CambioForjado): boolean {
  if (c.cm !== undefined && (c.cm || null) !== x.cm) return true;
  return c.uso !== undefined && (x.variosUsos.length > 0 || !mismoUso(m, c.uso, x.uso));
}

/**
 * Las operaciones que dejan cada forjado con lo suyo: se cambia la carga que hay, se crea la que
 * falta y se quita la que sobra. Si un forjado llevaba varias en el mismo concepto y se cambia, queda
 * una sola con el total escrito.
 */
export function aplicarPlantas(m: ModeloFisico, filas: readonly FilaPlanta[], cambios: ReadonlyMap<string, CambioForjado>): AplicacionPlantas {
  const casos: Operacion[] = [];
  const resumen: ResumenCambio = { nuevas: 0, cambian: 0, quitan: 0, casos: [] };
  let mm = m;
  const crearCaso = (ops: readonly Operacion[], antesDe?: string | null) => {
    for (const o of ops) {
      if (o.op !== "crear") continue;
      const caso = o.objeto as unknown as CasoFisico;
      casos.push(antesDe === undefined ? o : { ...o, antesDe });
      mm = { ...mm, casos: [...(mm.casos ?? []), caso] };
      resumen.casos.push(caso.id);
    }
  };
  let muertas = casoMuertas(m);
  const casoCm = (): string | null => {
    if (muertas !== undefined) return muertas;
    const c = casoCargasMuertas(mm);
    if (c) {
      // Detrás del peso propio, como en los casos típicos
      const i = m.casos.findIndex((x) => x.pesoPropio);
      crearCaso(c.crear, m.casos[i + 1]?.id ?? null);
      return (muertas = c.id);
    }
    const t = crearCasos(mm, [casoTipico("CM")!.caso]);
    if (!t.ok) return null;
    crearCaso(t.operaciones);
    return (muertas = t.ids[0]!);
  };
  const casoU = (c: CasoUso): string | null => {
    if ("id" in c) return c.id;
    const ya = casoDeCategoria(mm, c.categoria);
    if (ya) return ya;
    const t = crearCasos(mm, [casoTipico(`Q${c.categoria}`)!.caso]);
    if (!t.ok) return null;
    crearCaso(t.operaciones);
    return t.ids[0]!;
  };

  const porId = new Map((m.cargas ?? []).map((c) => [c.id, c]));
  const usados = new Set<string>();
  const nuevoId = (caso: string) => {
    const id = idCarga(mm, caso, usados);
    usados.add(id);
    return id;
  };
  const cargas: Operacion[] = [];
  const quitar: string[] = [];
  const tocados: string[] = [];
  const poner = (x: ForjadoCargas, planta: string, hay: readonly string[], q: number | null, caso: () => string | null): string | null => {
    if (q === null || q === 0) {
      quitar.push(...hay);
      return null;
    }
    const k = caso();
    if (k === null) return "No se ha podido crear el caso de carga.";
    const primera = hay.map((id) => porId.get(id) as CargaSuperficie).find((c) => c.caso === k) ?? (hay.length ? (porId.get(hay[0]!) as CargaSuperficie) : undefined);
    if (!primera) {
      cargas.push({ op: "crear", coleccion: "cargas", objeto: { id: nuevoId(k), tipo: "superficie", caso: k, planta, q: [0, 0, -q], [x.tipo]: x.id } as unknown as Objeto });
      resumen.nuevas++;
      return null;
    }
    quitar.push(...hay.filter((id) => id !== primera.id));
    // El id que puso el programa por su caso («QA-3») sigue al caso nuevo
    const automatico = new RegExp(`^${primera.caso.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-\\d+$`);
    const id = primera.caso !== k && automatico.test(primera.id) ? nuevoId(k) : primera.id;
    cargas.push({ op: "cambiar", coleccion: "cargas", id: primera.id, objeto: { ...primera, id, caso: k, q: [0, 0, -q] } as unknown as Objeto });
    resumen.cambian++;
    return null;
  };

  for (const fila of filas)
    for (const x of fila.forjados) {
      const c = cambios.get(x.id);
      if (!c) continue;
      for (const v of [c.cm, c.uso?.q]) if (typeof v === "number" && !(Number.isFinite(v) && v >= 0)) return { ok: false, mensaje: `La carga de ${x.id} tiene que ser un número de kN/m², cero o más.` };
      const antes = cargas.length + quitar.length;
      const error =
        (c.cm !== undefined && hayCambio(m, x, { cm: c.cm }) ? poner(x, fila.planta, x.cargasCm, c.cm, casoCm) : null) ??
        (c.uso !== undefined && hayCambio(m, x, { uso: c.uso }) ? poner(x, fila.planta, x.cargasUso, c.uso?.q ?? null, () => casoU(c.uso!.caso)) : null);
      if (error) return { ok: false, mensaje: error };
      if (cargas.length + quitar.length > antes && !tocados.includes(fila.planta)) tocados.push(fila.planta);
    }
  resumen.quitan = quitar.length;
  const operaciones: Operacion[] = [...casos, ...cargas, ...(quitar.length ? [{ op: "borrar", ids: quitar } as Operacion] : [])];
  return { ok: true, operaciones, resumen, etiqueta: `Cargas de ${tocados.length === 1 ? tocados[0] : `${tocados.length} plantas`}` };
}

// ─── Un forjado nuevo ───────────────────────────────────────────────────────────────────────────

/**
 * Lo que llevan **todos** los forjados de la planta, igual en todos (las cargas muertas y el uso por
 * separado): es lo que le toca a uno que se dibuja después, para que no se quede sin cargas en
 * silencio. null si la planta no tiene forjados o no llevan lo mismo.
 */
export function cargasComunes(m: ModeloFisico, planta: string): { cm: number | null; uso: UsoForjado } | null {
  const xs = filasPlantas(m).find((f) => f.planta === planta && !f.faldones)?.forjados;
  if (!xs?.length) return null;
  const a = xs[0]!;
  const cm = a.cm !== null && xs.every((x) => x.cm === a.cm) ? a.cm : null;
  const uso = a.uso && xs.every((x) => !x.variosUsos.length && mismoUso(m, x.uso, a.uso)) ? a.uso : null;
  return cm === null && !uso ? null : { cm, uso };
}

/** Las operaciones que ponen las cargas comunes de su planta en un forjado recién creado en `m`. */
export function cargasForjadoNuevo(m: ModeloFisico, planta: string, id: string, comunes: { cm: number | null; uso: UsoForjado }): Operacion[] {
  const filas = filasPlantas(m).filter((f) => f.planta === planta && !f.faldones);
  const r = aplicarPlantas(m, filas, new Map([[id, { ...(comunes.cm !== null ? { cm: comunes.cm } : {}), ...(comunes.uso ? { uso: comunes.uso } : {}) }]]));
  return r.ok ? r.operaciones : [];
}
