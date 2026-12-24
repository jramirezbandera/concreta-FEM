/**
 * El cuadro de pilares (`docs/fem3d/comprobaciones.md` §8.60): los pilares en columnas y los tramos de
 * planta a planta en filas, de arriba abajo, con la sección y el armado de cada tramo.
 *
 * Puro, y sólo con el modelo físico y el armado del proyecto: no necesita el cálculo, así que vale para
 * dibujarlo en la app (también con los resultados desactualizados) y para sacarlo en un plano. La
 * sección armada de cada casilla la da `seccionPilarArmada` (`dibujoArmado.ts`).
 */
import { cotasPlantas } from "../compilador/cotas.ts";
import type { ModeloFisico, Pilar, Seccion } from "../compilador/fisico.ts";
import { medidasSeccion } from "../compilador/puntoFijo.ts";
import type { ArmadoTramoPilar, DatosArmado } from "./armado.ts";
import { solapesPilar } from "./solapes.ts";

export type MaterialPilar = "hormigon" | "acero" | "madera" | "otro";

/** Un tramo de un pilar en el cuadro. */
export interface TramoCuadro {
  /** «P1/N2»: la clave de su comprobación. */
  clave: string;
  pilar: string;
  /** La planta de su cabeza y la de su base. */
  cabeza: string;
  base: string;
  seccion: string;
  material: MaterialPilar;
  /** La sección de hormigón, mm; sin ella (un perfil, una T…), no se arma ni se dibuja con sus barras. */
  medidas?: { b: number; h: number } | { D: number };
  /** Los lados de la huella de cualquier sección, mm: para dibujarla a la escala del cuadro. */
  caja?: { b: number; h: number };
  armado?: ArmadoTramoPilar;
  /** El solape de sus barras en el pie, m (el de la mayor), si tiene armado. */
  solape?: number;
  /** Lo que no es como en el tramo de debajo. En el arranque, nada. */
  cambia: { seccion: boolean; barras: boolean };
}

/** Una casilla: el mismo tramo de todos los pilares de su columna. */
export interface CasillaCuadro extends Omit<TramoCuadro, "clave" | "pilar"> {
  tramos: { clave: string; pilar: string }[];
}

export interface ColumnaCuadro {
  /** Los pilares que son iguales en toda su altura (uno, sin agrupar). */
  pilares: string[];
  /** Una por fila; null donde el pilar no llega. */
  casillas: (CasillaCuadro | null)[];
}

export interface FilaCuadro {
  cabeza: string;
  base: string;
  /** Las cotas de las dos plantas, m (null si no se conocen). */
  zCabeza: number | null;
  zBase: number | null;
}

export interface CuadroPilares {
  filas: FilaCuadro[];
  columnas: ColumnaCuadro[];
  /** El mayor lado de todas las secciones, mm: con él, todas a la misma escala. */
  lado: number;
}

function materialDe(m: ModeloFisico, s: Seccion | undefined): MaterialPilar {
  const t = s && m.materiales.find((x) => x.id === s.material)?.tipo;
  return t === "hormigon" || t === "acero" || t === "madera" ? t : "otro";
}

function medidasMm(s: Seccion | undefined): TramoCuadro["medidas"] {
  if (s?.forma === "rectangular") return { b: s.b * 1000, h: s.h * 1000 };
  if (s?.forma === "circular") return { D: s.D * 1000 };
  return undefined;
}

/** Las barras longitudinales de un armado, en un texto que sólo es igual si son las mismas en el mismo sitio. */
const barrasDe = (a: ArmadoTramoPilar | undefined) => JSON.stringify(a ? [a.esquinas ?? 0, a.caraB?.n ? [a.caraB.n, a.caraB.diametro] : 0, a.caraH?.n ? [a.caraH.n, a.caraH.diametro] : 0, a.anillo ? [a.anillo.n, a.anillo.diametro] : 0] : null);
/** El armado entero, sin de quién es cada cosa: dos pilares iguales en obra lo son aunque uno esté fijado. */
export const huellaArmado = (a: ArmadoTramoPilar | undefined): string => {
  if (!a) return "";
  const c = (x: { diametro: number; separacion: number } | undefined) => (x ? [x.diametro, x.separacion] : 0);
  return `${barrasDe(a)}${JSON.stringify([c(a.cercos), c(a.cercosPie ?? a.cercos), c(a.cercosCabeza ?? a.cercos), ...(a.interiores ? [[a.interiores.caraB ?? null, a.interiores.caraH ?? null]] : [])])}`;
};

/** Los tramos de un pilar, de la cabeza a la base (como las plantas del modelo): uno por planta. */
export function tramosCuadro(m: ModeloFisico, p: Pilar, armado: Readonly<Record<string, ArmadoTramoPilar>> | undefined, datos?: DatosArmado): TramoCuadro[] {
  const ids = m.plantas.map((x) => x.id);
  const [a, b] = [ids.indexOf(p.hasta), ids.indexOf(p.desde)];
  if (a < 0 || b < 0 || a >= b) return [];
  const r: TramoCuadro[] = [];
  for (let k = a; k < b; k++) {
    const cabeza = ids[k]!;
    const seccion = p.tramos?.find((t) => t.planta === cabeza)?.seccion ?? p.seccion;
    const s = m.secciones.find((x) => x.id === seccion);
    const material = materialDe(m, s);
    const medidas = material === "hormigon" ? medidasMm(s) : undefined;
    const caja = medidasSeccion(s);
    const suyo = medidas ? armado?.[cabeza] : undefined;
    const mat = s && m.materiales.find((x) => x.id === s.material);
    const mayor = suyo ? Math.max(suyo.esquinas ?? 0, suyo.caraB?.n ? suyo.caraB.diametro : 0, suyo.caraH?.n ? suyo.caraH.diametro : 0, suyo.anillo?.diametro ?? 0) : 0;
    const solape = mayor && mat?.tipo === "hormigon" ? solapesPilar(mat.fck, datos)[mayor] : undefined;
    r.push({ clave: `${p.id}/${cabeza}`, pilar: p.id, cabeza, base: ids[k + 1]!, seccion, material, ...(medidas ? { medidas } : {}), ...(caja ? { caja: { b: caja.b * 1000, h: caja.h * 1000 } } : {}), ...(suyo ? { armado: suyo } : {}), ...(solape !== undefined ? { solape } : {}), cambia: { seccion: false, barras: false } });
  }
  for (const [i, t] of r.entries()) {
    const debajo = r[i + 1];
    if (debajo) t.cambia = { seccion: debajo.seccion !== t.seccion, barras: barrasDe(debajo.armado) !== barrasDe(t.armado) };
  }
  return r;
}

/**
 * El cuadro entero. Con `agrupar`, los pilares iguales (los mismos tramos, con la misma sección y el
 * mismo armado) van en una sola columna, en el sitio del primero.
 */
export function cuadroPilares(m: ModeloFisico, armado: Readonly<Record<string, Readonly<Record<string, ArmadoTramoPilar>>>> | undefined, datos?: DatosArmado, o: { agrupar?: boolean } = {}): CuadroPilares {
  const cotas = cotasPlantas(m.plantas);
  const pilares = (m.pilares ?? []).map((p) => ({ p, tramos: tramosCuadro(m, p, armado?.[p.id], datos) })).filter((x) => x.tramos.length);
  // Sólo las filas con algún tramo: ni la cubierta a la que no llega ninguno ni un sótano vacío
  const usadas = new Set(pilares.flatMap((x) => x.tramos.map((t) => t.cabeza)));
  const filas = m.plantas.slice(0, -1).flatMap((x, k): FilaCuadro[] => (usadas.has(x.id) ? [{ cabeza: x.id, base: m.plantas[k + 1]!.id, zCabeza: cotas[k] ?? null, zBase: cotas[k + 1] ?? null }] : []));
  const columnas: ColumnaCuadro[] = [];
  const porHuella = new Map<string, ColumnaCuadro>();
  for (const { p, tramos } of pilares) {
    const huella = o.agrupar ? tramos.map((t) => `${t.cabeza}|${t.seccion}|${huellaArmado(t.armado)}`).join(" ") : p.id;
    const ya = porHuella.get(huella);
    if (ya) {
      ya.pilares.push(p.id);
      for (const t of tramos) ya.casillas[filas.findIndex((f) => f.cabeza === t.cabeza)]!.tramos.push({ clave: t.clave, pilar: p.id });
      continue;
    }
    const porCabeza = new Map(tramos.map((t) => [t.cabeza, t]));
    const columna: ColumnaCuadro = {
      pilares: [p.id],
      casillas: filas.map((f) => {
        const t = porCabeza.get(f.cabeza);
        if (!t) return null;
        const { clave, pilar, ...resto } = t;
        return { ...resto, tramos: [{ clave, pilar }] };
      }),
    };
    porHuella.set(huella, columna);
    columnas.push(columna);
  }
  const lado = Math.max(1, ...pilares.flatMap((x) => x.tramos.flatMap((t) => (t.caja ? [t.caja.b, t.caja.h] : []))));
  return { filas, columnas, lado };
}
