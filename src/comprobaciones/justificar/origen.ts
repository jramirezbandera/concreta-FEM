/**
 * JU5 (`docs/fem3d/justificacion.md` §10): la justificación de las piezas de acero y de madera (vigas, pilares, barras y
 * viguetas). Se vuelven a comprobar y cada fila trae de qué ha salido (`../origenFila.ts`): su entrada va al desarrollo y
 * sus esfuerzos, al desglose por hipótesis.
 */
import type { Consultas } from "../../compilador/consultas.ts";
import type { CheckRow } from "../concreta/lib/calculations/types.ts";
import type { FlechaVano } from "../demandas/vigas.ts";
import type { OrigenFlecha } from "../comprobar/vigasAcero.ts";
import type { OrigenFlechaMadera } from "../madera/comprobar.ts";
import type { OrigenMadera } from "../madera/pieza.ts";
import { origenDe } from "../origenFila.ts";
import { desarrolloAcero, type DesarrolloAcero, type OrigenAcero } from "./acero.ts";
import { Desarrollo, NoCuadra } from "./desarrollo.ts";
import type { FilaJustificada, Justificacion } from "./index.ts";
import { desarrolloFlechaMadera, desarrolloMadera } from "./madera.ts";
import { combinacionDe, solicitacionPieza, type Solicitacion } from "./solicitacion.ts";

/** Un valor y el de la fila son el mismo; sin cociente en la fila (null), el desarrollo tampoco lo da. */
export const igualUso = (u: number, fila: number | null) => (fila === null ? !Number.isFinite(u) : Math.abs(u - fila) <= 1e-6 * Math.max(1, fila));

/** Una fila recién comprobada: lo que tienen en común las de un tramo, un vano y una barra. */
export interface FilaViva {
  id: string;
  aprovechamiento: number;
  informativa?: true;
  comb?: string;
  s?: number;
  fila: CheckRow;
}

/** De las filas recién comprobadas, la que se justifica. */
export function filaViva<T extends FilaViva>(filas: readonly T[], fila: FilaJustificada, vale: (f: T) => boolean = () => true): T {
  const suyas = filas.filter((x) => x.id === fila.id && vale(x));
  const f = suyas.find((x) => igualUso(x.aprovechamiento, fila.aprovechamiento) && x.comb === fila.comb && x.s === fila.s) ?? suyas[0];
  if (!f) throw new NoCuadra(`la comprobación ya no da la fila ${fila.id}`);
  if (!igualUso(f.aprovechamiento, fila.aprovechamiento)) throw new NoCuadra(`al repetir la comprobación sale ${f.aprovechamiento} y la tabla tiene ${fila.aprovechamiento}`);
  return f;
}

export function desarrolloOrigen(f: FilaViva): DesarrolloAcero | null {
  // Lo que no hace falta comprobar (un ala arriostrada) no lleva cuentas: se dice por qué
  if (f.informativa && !origenDe(f.fila)) {
    const d = new Desarrollo();
    d.bloque("No hay nada que comprobar", { nota: `${f.fila.description}.` });
    return { d, u: null };
  }
  const o = origenDe<OrigenAcero | OrigenMadera | OrigenFlechaMadera>(f.fila);
  const r = o?.que === "madera" ? desarrolloMadera(o) : o?.que === "flecha-madera" ? desarrolloFlechaMadera(o) : desarrolloAcero(f.fila.id, o);
  if (r && r.u !== null && !igualUso(r.u, Number.isFinite(f.aprovechamiento) ? f.aprovechamiento : null)) throw new NoCuadra(`el desarrollo da ${r.u} y la comprobación, ${f.aprovechamiento}`);
  return r;
}

export interface DeDonde {
  /** La estación de la fila en la pieza, m, y cómo se dice. */
  s: number;
  donde: string;
  /** Vuelve a leer la flecha del mismo tramo con cada hipótesis. */
  flecha?: (casos: CasosSueltos, f: FlechaVano) => FlechaVano | null;
}

/** La de una fila de una pieza `id` que viene de su origen. `lugar`, de dónde es; null, sin desglose. */
export function justificarOrigen(q: Consultas, id: string, f: FilaViva, lugar: DeDonde | null): Justificacion | null {
  const r = desarrolloOrigen(f);
  let solicitacion: Solicitacion | null = null;
  const o = origenDe<OrigenFlecha | OrigenFlechaMadera>(f.fila);
  if (lugar && f.comb !== undefined) {
    if (o?.que === "flecha" || o?.que === "flecha-madera") solicitacion = lugar.flecha ? desglosarFlecha(q, f.comb, o.s, o.f, (casos) => lugar.flecha!(casos, o.f), lugar.donde) : null;
    else if (r?.de) {
      // Lo que la comprobación pone a cero (el axil de una viga con diafragma) no se desglosa
      const columnas = r.de.columnas.filter((k) => k !== 0 || r.de!.esfuerzos[0] !== 0);
      if (columnas.length) solicitacion = solicitacionPieza(q, id, f.comb, lugar.s, columnas, r.de.esfuerzos, lugar.donde);
    }
  }
  if (!r) return solicitacion ? { solicitacion, bloques: [], sinDesarrollo: true } : null;
  return { ...(solicitacion ? { solicitacion } : {}), bloques: r.d.bloques, ...(r.limita ? { limita: r.limita } : {}) };
}

export interface CasosSueltos {
  descripcion: string;
  nombres: string[];
  etiquetas: string[];
  factores: Float64Array[];
}

/** La flecha elástica de cada hipótesis en la estación s, mm. `leer`, la del tramo con unos casos sueltos (en `cuasipermanente`). */
export function desglosarFlecha(q: Consultas, comb: string, s: number, de: FlechaVano, leer: (casos: CasosSueltos) => FlechaVano | null, donde: string, fisura = false): Solicitacion | null {
  const c = combinacionDe(q, comb);
  if (!c || !q.sup.esLineal(c.factores)) return null;
  const ks = q.fisico.casos.flatMap((_, k) => (c.factores[k] ? [k] : []));
  const flecha = leer({ descripcion: "casos", nombres: ks.map((k) => q.fisico.casos[k]!.id), etiquetas: [], factores: ks.map((k) => q.sup.factoresCaso(k)) });
  const suya = [...de.cuasipermanente, ...de.caracteristica].find((x) => x.comb === comb);
  if (!flecha || !suya) return null;
  const j = flecha.s.indexOf(s);
  if (j < 0) return null;
  const valores = flecha.cuasipermanente.map((x) => 1000 * x.relativa[j]!);
  const hipotesis = ks.map((k, i) => {
    const caso = q.fisico.casos[k]!;
    const so = c.amplificacion?.find((x) => x.caso === caso.id)?.coeficiente;
    const total = c.factores[k]!;
    return { caso: caso.id, ...(caso.nombre ? { nombre: caso.nombre } : {}), factor: so ? total / so : total, ...(so ? { segundoOrden: so } : {}), valores: [valores[i]!], productos: [total * valores[i]!] };
  });
  const suma = hipotesis.reduce((t, h) => t + h.productos[0]!, 0);
  if (Math.abs(suma - 1000 * suya.relativa[j]!) > 1e-6) throw new NoCuadra(`las flechas de las hipótesis suman ${suma} mm y la combinación da ${1000 * suya.relativa[j]!}`);
  return { comb, etiqueta: c.etiqueta, donde, columnas: [{ nombre: "δ elástica", unidad: "mm" }], hipotesis, suma: [suma], nota: fisura ? "La flecha del cálculo, con la sección sin fisurar y hacia abajo positiva; la fisuración y la fluencia, más abajo." : "La flecha elástica del cálculo, hacia abajo positiva." };
}
