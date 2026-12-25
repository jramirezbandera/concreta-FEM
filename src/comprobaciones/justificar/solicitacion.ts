/**
 * JU1 (`docs/fem3d/justificacion.md` §3): de dónde sale lo que se solicita. Los esfuerzos de cada hipótesis en
 * la sección de la fila, por el factor de su combinación, y su suma.
 *
 * Con el sismo del programa no es una suma: sus casos combinan los modos y no tienen signo (VS-o). Va la parte
 * estática y, aparte, la amplitud del sismo.
 *
 * La suma se comprueba contra los esfuerzos con los que se ha comprobado la pieza; si no casa, `NoCuadra`.
 */
import type { Combinacion } from "../../combinaciones/generador.ts";
import type { Consultas } from "../../compilador/consultas.ts";
import { esfuerzosPartidos } from "../../motor/diagramaCompuesto.ts";
import { NoCuadra } from "./desarrollo.ts";

/** Las componentes de [N, Vy, Vz, T, My, Mz]. */
export const COMPONENTES = [
  { nombre: "N", unidad: "kN" },
  { nombre: "Vy", unidad: "kN" },
  { nombre: "Vz", unidad: "kN" },
  { nombre: "T", unidad: "kN·m" },
  { nombre: "My", unidad: "kN·m" },
  { nombre: "Mz", unidad: "kN·m" },
] as const;

export interface HipotesisSolicitacion {
  caso: string;
  nombre?: string;
  /** El factor de la combinación (γ·ψ) y, en una horizontal, el del segundo orden global por el que va multiplicado. */
  factor: number;
  segundoOrden?: number;
  /** Un caso del sismo del programa: cuenta en la amplitud, no en la suma. */
  sismo?: true;
  /** Por columna: lo que da la hipótesis y, con sus factores, lo que pone. */
  valores: number[];
  productos: number[];
}

export interface Solicitacion {
  comb: string;
  /** La combinación escrita: «1.35·G + 1.5·Q». */
  etiqueta: string;
  /** Dónde: «s = 4,70 m», «cabeza». */
  donde: string;
  columnas: { nombre: string; unidad: string }[];
  hipotesis: HipotesisSolicitacion[];
  /** La suma de lo estático. */
  suma: number[];
  /** Con el sismo del programa: su amplitud, que se suma o se resta. */
  amplitud?: number[];
  nota?: string;
}

/** Los factores de una combinación, por su id. */
export function combinacionDe(q: Consultas, comb: string): Combinacion | null {
  const r = q.combinaciones({ situaciones: ["ELU-PT", "ELU-ACC", "ELU-SIS", "ELS-C", "ELS-F", "ELS-CP", "GEO", "GEO-SIS"] });
  return r.valido ? (r.valor.find((c) => c.id === comb) ?? null) : null;
}

/** Una de la situación de incendio (`combinacionesIncendio`): tienen sus propios números, que pueden repetir los de las accidentales. */
export function combinacionIncendioDe(q: Consultas, comb: string): Combinacion | null {
  const r = q.combinaciones({ situaciones: ["ELU-ACC"], incendio: true });
  return r.valido ? (r.valor.find((c) => c.id === comb) ?? null) : null;
}

/** Por debajo de esto (kN, kN·m) dos cifras son la misma. */
const RUIDO = 1e-6;
const iguales = (a: number, b: number, escala: number) => Math.abs(a - b) <= RUIDO + 1e-9 * escala;

/**
 * El desglose de una combinación con lo que da cada caso (`deCaso`, las seis componentes con factor 1).
 * `esfuerzos`, los de la comprobación: tienen que salir. `componentes`, cómo se llama cada uno.
 */
export function desglosar(q: Consultas, c: Combinacion, columnas: readonly number[], donde: string, deCaso: (factores: Float64Array, k: number) => ArrayLike<number>, esfuerzos: readonly number[], componentes: readonly { nombre: string; unidad: string }[] = COMPONENTES): Solicitacion {
  const gz = new Map((c.amplificacion ?? []).map((x) => [x.caso, x.coeficiente]));
  const hipotesis: HipotesisSolicitacion[] = [];
  const [suma, amplitud] = [columnas.map(() => 0), columnas.map(() => 0)];
  let conSismo = false;
  q.fisico.casos.forEach((caso, k) => {
    const total = c.factores[k]!;
    if (total === 0) return;
    const uno = q.sup.factoresCaso(k);
    const e = deCaso(uno, k);
    const valores = columnas.map((x) => e[x]!);
    const productos = valores.map((v) => total * v);
    const sismo = !q.sup.esLineal(uno);
    conSismo ||= sismo;
    productos.forEach((p, i) => (sismo ? (amplitud[i]! += Math.abs(p)) : (suma[i]! += p)));
    const so = gz.get(caso.id);
    hipotesis.push({ caso: caso.id, ...(caso.nombre ? { nombre: caso.nombre } : {}), factor: so ? total / so : total, ...(so ? { segundoOrden: so } : {}), ...(sismo ? { sismo: true as const } : {}), valores, productos });
  });
  columnas.forEach((x, i) => {
    const [e, escala] = [esfuerzos[x]!, hipotesis.reduce((m, h) => Math.max(m, Math.abs(h.productos[i]!)), 0)];
    if (!(conSismo ? iguales(suma[i]! + amplitud[i]!, e, escala) || iguales(suma[i]! - amplitud[i]!, e, escala) : iguales(suma[i]!, e, escala)))
      throw new NoCuadra(`${componentes[x]!.nombre} en ${donde} con ${c.id}: las hipótesis suman ${suma[i]}${conSismo ? ` ± ${amplitud[i]}` : ""} y la comprobación lleva ${e}`);
  });
  return {
    comb: c.id,
    etiqueta: c.etiqueta,
    donde,
    columnas: columnas.map((x) => ({ ...componentes[x]! })),
    hipotesis,
    suma,
    ...(conSismo ? { amplitud, nota: "El sismo combina los modos de vibración y no tiene signo: se suma o se resta, lo que sea peor en cada esfuerzo." } : {}),
  };
}

/**
 * El desglose en una estación de una viga (m a lo largo de ella). En un salto del diagrama, o entre dos barras,
 * el lado que da los esfuerzos de la comprobación.
 */
export function solicitacionPieza(q: Consultas, id: string, comb: string | Combinacion, s: number, columnas: readonly number[], esfuerzos: readonly number[], donde: string): Solicitacion {
  const c = typeof comb === "string" ? combinacionDe(q, comb) : comb;
  if (!c) throw new NoCuadra(`no está la combinación ${comb}`);
  let fallo: unknown;
  for (const t of q.esfuerzosPiezas.tramos(id)) {
    if (s < t.s0 - 1e-9 || s > t.s1 + 1e-9) continue;
    const x = Math.min(t.s1 - t.s0, Math.max(0, s - t.s0));
    for (const lado of [1, -1] as const) {
      const p = esfuerzosPartidos(q.diagramaBarra(t.barra, c.factores), x, lado);
      if (!columnas.every((k) => [1, -1].some((g) => iguales(p.estatica[k]! + g * p.sismo[k]!, esfuerzos[k]!, Math.abs(esfuerzos[k]!) + p.sismo[k]!)))) continue;
      try {
        return desglosar(q, c, columnas, donde, (uno) => q.diagramaBarra(t.barra, uno).esfuerzosEn(x, lado), esfuerzos);
      } catch (e) {
        fallo = e;
      }
    }
  }
  throw fallo ?? new NoCuadra(`en s = ${s} de ${id} no salen los esfuerzos de ${c.id}`);
}
