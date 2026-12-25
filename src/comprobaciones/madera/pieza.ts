/**
 * Fase MD (`docs/fem3d/madera.md`): la pieza de madera de una sección del modelo, y quien recoge, de todas
 * sus demandas, la peor de cada fila (`seccion.ts`) para darla con sus números.
 *
 * Puro: sin IO.
 */
import { getGammaM, getKmod, getTimberGrade, type LoadDurationClass, type TimberGrade } from "../concreta/data/timberGrades.ts";
import { makeCheck, type CheckRow } from "../concreta/lib/calculations/types.ts";
import { dec } from "../concreta/lib/units/format.ts";
import type { Consultas } from "../../compilador/consultas.ts";
import type { Material, Seccion } from "../../compilador/fisico.ts";
import type { Duracion, Situacion } from "../../combinaciones/generador.ts";
import { CLASE_SERVICIO_DEFECTO, type ClaseServicio, type DatosMaderaProyecto, type MaderaObra } from "./datos.ts";
import { FILAS_MADERA, type SeccionPreparada } from "./seccion.ts";
import type { Proteccion } from "../incendio/datos.ts";
import { apuntar } from "../origenFila.ts";
import { SITUACIONES_ELU } from "../demandas/pilares.ts";

export const esMadera = (m: Material): m is Extract<Material, { tipo: "madera" }> => m.tipo === "madera";

export interface PiezaMadera {
  grado: TimberGrade;
  /** mm: el ancho (según y local) y el canto (según z). */
  b: number;
  h: number;
  /** «160 × 240 · GL24h» (mm). */
  texto: string;
}

/** La sección de una pieza de madera, o por qué no se comprueba (MD-l: sólo rectangular). */
export function piezaMadera(s: Seccion, m: Material): PiezaMadera | { motivo: string } {
  if (!esMadera(m)) return { motivo: `el material ${m.id} no es madera` };
  const grado = getTimberGrade(m.clase);
  if (!grado) return { motivo: `la clase ${m.clase} no está en el catálogo de madera` };
  if (s.forma !== "rectangular") return { motivo: `la sección ${s.id} es de madera y no es rectangular: sólo se comprueban las rectangulares, macizas o laminadas` };
  const mm = (x: number) => Number((1000 * x).toPrecision(9));
  const [b, h] = [mm(s.b), mm(s.h)];
  return { grado, b, h, texto: `${dec(b, Number.isInteger(b) ? 0 : 1)} × ${dec(h, Number.isInteger(h) ? 0 : 1)} · ${m.clase}` };
}

/** Lo de la madera del proyecto que las comprobaciones necesitan (`obra.madera` y `armado.madera`). */
export interface ContextoMadera {
  obra?: MaderaObra;
  piezas?: DatosMaderaProyecto;
}

export const claseServicioDe = (c: ContextoMadera | undefined, pieza: string): ClaseServicio => c?.piezas?.[pieza]?.claseServicio ?? c?.obra?.claseServicio ?? CLASE_SERVICIO_DEFECTO;

const DURACION: Record<Duracion, LoadDurationClass> = { permanente: "permanent", larga: "long", media: "medium", corta: "short", instantanea: "instantaneous" };

export interface FactorMadera {
  kmod: number;
  gammaM: number;
  duracion: Duracion;
}

const COMBINACIONES = new WeakMap<Consultas, Map<string, { duracion: Duracion; situacion: Situacion }>>();

/**
 * kmod y γM de una combinación de ELU (tablas 2.3 y 2.4): kmod, por la acción de duración más corta de la
 * combinación y la clase de servicio; γM, 1,0 en las situaciones extraordinarias y en la sísmica (MD-c).
 */
export function factoresMadera(q: Consultas, grado: TimberGrade, servicio: ClaseServicio): (comb: string) => FactorMadera {
  let m = COMBINACIONES.get(q);
  if (!m) {
    COMBINACIONES.set(q, (m = new Map()));
    const r = q.combinaciones({ situaciones: [...SITUACIONES_ELU] });
    if (r.valido) for (const c of r.valor) m.set(c.id, { duracion: c.duracion, situacion: c.situacion });
  }
  const hechos = new Map<string, FactorMadera>();
  return (comb) => {
    let f = hechos.get(comb);
    if (!f) {
      // Una combinación que no está (no debería) va con la permanente y γM entero: lo peor
      const c = m!.get(comb) ?? { duracion: "permanente" as const, situacion: "ELU-PT" as const };
      f = { kmod: getKmod(DURACION[c.duracion], servicio), gammaM: c.situacion === "ELU-PT" ? getGammaM(grado.type) : 1, duracion: c.duracion };
      hechos.set(comb, f);
    }
    return f;
  };
}

/** Dónde y con qué se da el mayor aprovechamiento de una fila. */
export interface PeorFila<L> {
  fila: number;
  u: number;
  comb: string;
  esfuerzos: number[];
  factor: FactorMadera | null;
  lugar: L;
  s?: number;
  pesimos?: true;
}

/** De todas las demandas de una pieza, la peor de cada fila. */
export class RecogerMadera<L> {
  readonly peores = new Map<number, PeorFila<L>>();
  evaluaciones = 0;

  poner(sec: SeccionPreparada, factor: FactorMadera | null, d: { comb: string; esfuerzos: ArrayLike<number>; s?: number; pesimos?: true }, lugar: L): void {
    const r = sec.evaluar(d.esfuerzos, factor ? factor.kmod / factor.gammaM : 1);
    this.evaluaciones++;
    for (let i = 0; i < r.length; i++) {
      const u = r[i]!;
      if (Number.isNaN(u)) continue;
      const p = this.peores.get(i);
      if (p && !(u > p.u)) continue;
      this.peores.set(i, { fila: i, u, comb: d.comb, esfuerzos: Array.from(d.esfuerzos), factor, lugar, ...(d.s !== undefined ? { s: d.s } : {}), ...(d.pesimos ? { pesimos: true as const } : {}) });
    }
  }

  /** La fila de mayor aprovechamiento. */
  mayor(): PeorFila<L> | null {
    let m: PeorFila<L> | null = null;
    for (const p of this.peores.values()) if (!m || p.u > m.u) m = p;
    return m;
  }
}

/** JU5: de qué sale una fila de madera: su sección, sus esfuerzos y su kmod. */
export interface OrigenMadera {
  que: "madera";
  sec: SeccionPreparada;
  w: PeorFila<unknown>;
  /** En incendio: cómo se llega a la sección que queda. */
  fuego?: Quemado;
}

/** Lo que se quema de una sección: la entera (mm), los minutos, cuántas caras pierde de ancho y de canto, y el revestimiento que cuenta. */
export interface Quemado {
  b: number;
  h: number;
  t: number;
  caras: [number, number];
  proteccion: Proteccion | null;
  betaN: number;
}

const ART = (a: string) => `CTE DB SE-M ${a}`;

/** La fila de una comprobación, con sus números. */
export function filaMadera(sec: SeccionPreparada, p: PeorFila<unknown>): CheckRow {
  const id = FILAS_MADERA[p.fila]!;
  const [n2, n3] = [(x: number) => dec(x, 2), (x: number) => dec(x, 3)];
  const k = p.factor ? `; kmod = ${n2(p.factor.kmod)}, γM = ${n2(p.factor.gammaM)}${sec.entrada.ksys ? `, ksys = ${n2(sec.entrada.ksys)}` : ""}` : "";
  const My = p.esfuerzos[4]!;
  const lado = My >= 0 ? 0 : 1;
  const textos: Record<(typeof FILAS_MADERA)[number], [string, string]> = {
    flexion: ["Flexión en los dos ejes  σm,y/fm,y + km·σm,z/fm,z", ART("6.1.7")],
    flexotraccion: ["Flexión y tracción  σt/ft,0 + σm,y/fm,y + km·σm,z/fm,z", ART("6.2.2")],
    flexocompresion: ["Flexión y compresión  (σc/fc,0)² + σm,y/fm,y + km·σm,z/fm,z", ART("6.2.3")],
    "pandeo-y": [`Pandeo en el plano del canto, con la flexión (λrel = ${n2(sec.lambdaRelY)}, χc = ${n2(sec.chiY)})`, ART("6.3.2")],
    "pandeo-z": [`Pandeo en el plano del ancho, con la flexión (λrel = ${n2(sec.lambdaRelZ)}, χc = ${n2(sec.chiZ)})`, ART("6.3.2")],
    vuelco: [`Vuelco lateral con el borde ${lado ? "inferior" : "superior"} comprimido (λrel,m = ${n2(sec.lambdaM[lado])}, kcrit = ${n2(sec.kcrit[lado])})`, ART("6.3.3")],
    "cortante-z": ["Cortante según el canto  τd/fv (kcr = 0,67)", ART("6.1.8")],
    "cortante-y": ["Cortante según el ancho  τd/fv (kcr = 0,67)", ART("6.1.8")],
    torsion: ["Torsión  τtor/(kforma·fv)", ART("6.1.9")],
    "cortante-torsion": ["Cortante y torsión, sumados (el DB no da regla: del lado seguro)", ART("6.1.8 y 6.1.9")],
  };
  const [descripcion, articulo] = textos[id];
  const r = makeCheck(id, `${descripcion}${k}`, p.u, 1, n3(p.u), "1,000", articulo);
  apuntar(r, { que: "madera", sec, w: p } satisfies OrigenMadera);
  return r;
}
