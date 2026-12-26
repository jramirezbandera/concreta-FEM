/**
 * Fase UN4 (`docs/fem3d/unidireccionales.md` §6): comprobar un forjado de chapa colaborante (CE Anejo 30 §9,
 * «Losas mixtas con chapa nervada en edificación»), en sus dos fases.
 *
 * **Mientras se hormigona,** la chapa sola es el encofrado: lleva el hormigón fresco y a la gente que lo
 * vierte (1,5 kN/m² en todo el vano), apoyada en las vigas y en los puntales. Cada trozo entre apoyos se
 * mira como biapoyado, aunque la chapa siga: es como sale el límite sin apear de las tablas del fabricante.
 *
 * **Ya fraguado,** la losa mixta lleva todas las cargas, también su peso (§9.3.3(2), que lo pide así también
 * para el rasante):
 *  - flexión positiva, con la chapa plastificada (§9.7.2);
 *  - **rasante,** con los m y k de la chapa (§9.7.3), que es lo que casi siempre manda;
 *  - cortante, sin armadura (§9.7.5 y Anejo 19 §6.2.2), con el menor ancho de los nervios;
 *  - donde el momento es negativo, los nervios comprimidos y la armadura de arriba, y su fisuración;
 *  - la malla y la cuantía mínimas (§9.2.1 y §9.8.1(2));
 *  - la flecha, con la sección fisurada. El Código deja tomar la media de la fisurada y la bruta sólo en un
 *    vano interior de una losa continua, y las tablas del fabricante van también con la fisurada.
 *
 * Sin puntales, el peso propio no le da flecha a la losa mixta: se la da a la chapa sola al hormigonar, que tiene
 * su propio límite (el del fabricante) y no se suma, porque la cara de arriba queda nivelada.
 *
 * Todo por franja de cálculo (`GeometriaChapa.b`). Puro: sin IO.
 */
import type { FichaChapa } from "../../compilador/fisico.ts";
import { fichaDeChapa } from "../../secciones/chapas.ts";
import { DATOS_ARMADO, type ArmadoChapa, type BarrasCada, type DatosArmado, type Exposicion } from "../armado.ts";
import { wkMax } from "../concreta/data/factors.ts";
import { rcElasticModulusMPa } from "../concreta/lib/frame-core/sections.ts";
import { makeCheck, makeCheckQty, toStatus, type CheckRow, type CheckStatus } from "../concreta/lib/calculations/types.ts";
import { dec } from "../concreta/lib/units/format.ts";
import type { DemandasChapa, GeometriaChapa, PuntoRasante } from "../demandas/chapas.ts";
import type { FlechaVano } from "../demandas/vigas.ts";
import { inerciaT, type PuntoVigueta } from "../demandas/viguetas.ts";
import { vrdcCara } from "./losas.ts";
import { FLECHA_TOTAL, flechaConFactor } from "./vigas.ts";
import { fisuraSuperior } from "./viguetas.ts";

const Es = 210000;
const ES_BARRAS = 200000;
/** γ del hormigón y de las barras; el de la chapa, 1,10, con el que da sus tablas el fabricante; el del rasante (CE Anejo 30 §9.7.3). */
export const GAMMAS_CHAPA = { hormigon: 1.5, barras: 1.15, chapa: 1.1, rasante: 1.25 } as const;
/** La carga de ejecución, kN/m², en todo el vano (EN 1991-1-6 la da en 3 × 3 m y la mitad fuera). */
export const CARGA_EJECUCION = 1.5;
/** La flecha de la chapa con el hormigón fresco: la de las tablas del fabricante, más estricta que el L/180 del CE Anejo 30 §9.6. */
export const FLECHA_OBRA = { denominador: 250, maxima: 20 } as const;

/** Lo que hay que cambiar si una fila falla. */
export type GrupoChapa = "puntales" | "malla" | "negativos" | "seccion";

export interface FilaChapa {
  id: string;
  descripcion: string;
  articulo: string;
  aprovechamiento: number;
  estado: CheckStatus;
  grupo: GrupoChapa;
  de?: Partial<PuntoVigueta>;
  fila: CheckRow;
}

export interface ComprobacionChapa {
  filas: FilaChapa[];
  pendientes: string[];
  cumple: boolean;
  llamadas: number;
}

export interface ArmadoChapaObra extends ArmadoChapa {
  recubrimiento: number;
  fyk: number;
  phiEf: number;
  exposicion: Exposicion;
  flechaActiva: number;
}

export function armadoChapa(a: ArmadoChapa, d?: DatosArmado): ArmadoChapaObra {
  const k = { ...DATOS_ARMADO, ...d };
  return { ...a, recubrimiento: k.recubrimiento, fyk: k.fyk, phiEf: k.phiEf, exposicion: k.exposicion, flechaActiva: k.flechaActiva };
}

/** mm² por metro de una parrilla en una dirección. */
export const areaCada = (b: BarrasCada | undefined): number => (b ? ((Math.PI * b.diametro ** 2) / 4) * (1000 / b.separacion) : 0);

// ─── Las resistencias, por franja ───────────────────────────────────────────────────────────────

/** El canto útil de la chapa, mm. */
export const cantoUtilChapa = (g: GeometriaChapa): number => g.h - g.ficha.centro;
const areaChapa = (g: GeometriaChapa) => (g.ficha.area * g.b) / 1000;
/** El menor ancho de los nervios de la franja, mm. */
export const nerviosChapa = (g: GeometriaChapa): number => (g.b * g.ficha.nervio) / g.ficha.paso;

/** El momento positivo resistente, kN·m (§9.7.2(5) y (6), figuras A30.9.5 y A30.9.6). */
export function momentoPositivoChapa(g: GeometriaChapa): number {
  const Np = (areaChapa(g) * g.fyp) / GAMMAS_CHAPA.chapa;
  const fcd = (0.85 * g.fck) / GAMMAS_CHAPA.hormigon;
  const Ncf = fcd * g.b * g.hc;
  // Con la fibra neutra en la chapa, sólo lo que tira contra todo el hormigón de encima, sin lo que la chapa resiste además por su cuenta (Mpr)
  if (Np > Ncf) return (Ncf * (cantoUtilChapa(g) - g.hc / 2)) / 1e6;
  return (Np * (cantoUtilChapa(g) - Np / (fcd * g.b) / 2)) / 1e6;
}

/** El cortante que aguanta el rasante con una luz de cortante Ls (m), kN (ec. 9.7). null sin m y k. */
export function rasanteChapa(g: GeometriaChapa, Ls: number): number | null {
  const { m, k } = g.ficha;
  if (m === undefined || k === undefined) return null;
  return Math.max(0, (g.b * cantoUtilChapa(g) * ((m * areaChapa(g)) / (g.b * 1000 * Ls) + k)) / GAMMAS_CHAPA.rasante / 1000);
}

/** La mayor luz sin apoyos intermedios con la chapa sola, m: la que da su resistencia con el hormigón fresco. */
export const luzSinPuntales = (g: GeometriaChapa): number => Math.sqrt((8 * momentoObra(g)) / cargaObra(g));
const cargaObra = (g: GeometriaChapa) => ((1.35 * g.pp + 1.5 * CARGA_EJECUCION) * g.b) / 1000;
const momentoObra = (g: GeometriaChapa) => (g.ficha.modulo * 1000 * (g.b / 1000) * g.fyp) / GAMMAS_CHAPA.chapa / 1e6;

/** La sección de arriba junto a los apoyos: su acero (mm² en la franja), su canto útil y su momento, con los nervios comprimidos. */
export function negativoChapa(g: GeometriaChapa, a: ArmadoChapaObra, lugar: "apoyos" | "centro"): { As: number; d: number; MRd: number; diametro: number; ejes: number } {
  const n = lugar === "apoyos" ? a.negativos : undefined;
  const As = ((areaCada(a.malla) + areaCada(n)) * g.b) / 1000;
  // Las barras, debajo de la malla
  const d = g.h - a.recubrimiento - (n ? a.malla.diametro + n.diametro / 2 : a.malla.diametro / 2);
  const bw = nerviosChapa(g);
  const fcd = (0.85 * g.fck) / GAMMAS_CHAPA.hormigon;
  // (sin contar más acero del que equilibra una fibra neutra a 0,45·d)
  const x = Math.min((As * a.fyk) / GAMMAS_CHAPA.barras / (fcd * bw), 0.45 * d);
  return { As, d, MRd: Math.max(0, (fcd * bw * x * (d - x / 2)) / 1e6), diametro: Math.max(a.malla.diametro, n?.diametro ?? 0), ejes: 1 / (1 / a.malla.separacion + (n ? 1 / n.separacion : 0)) };
}

/** E·I de la losa mixta fisurada, N·mm², con una fluencia φ: el hormigón de encima de la chapa y la chapa entera. */
export function rigidezChapa(g: GeometriaChapa, phiEf: number): number {
  const Eef = rcElasticModulusMPa(g.fck) / (1 + phiEf);
  const [Ap, d] = [areaChapa(g), cantoUtilChapa(g)];
  const nA = (Es / Eef) * Ap;
  let x = (-nA + Math.sqrt(nA * nA + 2 * g.b * nA * d)) / g.b;
  let Ic = (g.b * x ** 3) / 3;
  if (x > g.hc) {
    // El hormigón de los nervios no se cuenta
    x = (nA * d + (g.b * g.hc ** 2) / 2) / (g.b * g.hc + nA);
    Ic = (g.b * g.hc ** 3) / 12 + g.b * g.hc * (x - g.hc / 2) ** 2;
  }
  return Eef * Ic + Es * (Ap * (d - x) ** 2 + g.ficha.inercia * 1e4 * (g.b / 1000));
}

/** Lo mismo en un voladizo: los nervios comprimidos y la armadura de arriba. */
function rigidezVoladizo(g: GeometriaChapa, As: number, d: number, phiEf: number): number {
  const Eef = rcElasticModulusMPa(g.fck) / (1 + phiEf);
  const [bw, nA] = [nerviosChapa(g), (ES_BARRAS / Eef) * As];
  const x = (-nA + Math.sqrt(nA * nA + 2 * bw * nA * d)) / bw;
  return Eef * ((bw * x ** 3) / 3 + nA * (d - x) ** 2);
}

/** La misma losa con la chapa de otro espesor del catálogo; null si no lo hay. */
export function conEspesor(d: DemandasChapa, espesor: number): DemandasChapa | null {
  const ficha: FichaChapa | undefined = fichaDeChapa({ perfil: d.seccion.perfil, espesor });
  if (!ficha) return null;
  const pp = d.seccion.pp + ((ficha.peso - d.seccion.ficha.peso) * 9.80665) / 1000;
  return { ...d, seccion: { ...d.seccion, espesor, ficha, pp } };
}

// ─── La comprobación ────────────────────────────────────────────────────────────────────────────

export function comprobarChapa(d: DemandasChapa, a: ArmadoChapaObra): ComprobacionChapa {
  const g = d.seccion;
  const filas = new Map<string, FilaChapa>();
  const pendientes = [...d.pendientes];
  let llamadas = 0;
  const anotar = (id: string, grupo: GrupoChapa, fila: CheckRow, descripcion: string, de?: Partial<PuntoVigueta> | null) => {
    llamadas++;
    const u = Number.isFinite(fila.utilization) ? fila.utilization : fila.status === "fail" ? Infinity : 0;
    const p = filas.get(id);
    if (p && !(u > p.aprovechamiento)) return;
    filas.set(id, { id, descripcion, articulo: fila.article, aprovechamiento: u, estado: fila.status, grupo, ...(de ? { de } : {}), fila });
  };
  /** Una regla de armado: se cumple o no. */
  const regla = (id: string, grupo: GrupoChapa, descripcion: string, tiene: number, pide: number, unidad: string, articulo: string, maximo = false) => {
    const u = maximo ? tiene / pide : pide / tiene;
    anotar(id, grupo, { id, description: descripcion, value: `${dec(tiene, 0)} ${unidad}`, limit: `${maximo ? "≤" : "≥"} ${dec(pide, 0)} ${unidad}`, utilization: u, status: u <= 1 + 1e-9 ? "ok" : "fail", article: articulo }, descripcion);
  };

  // ─── Mientras se hormigona ───────────────────────────────────────────────────────────────────
  const EIp = Es * g.ficha.inercia * 1e4 * (g.b / 1000);
  const ppFranja = (g.pp * g.b) / 1000;
  const [qObra, MObra] = [cargaObra(g), momentoObra(g)];
  /** La flecha de la chapa sola con el hormigón fresco, m, en un trozo de luz `l` (m). */
  const flechaFresco = (l: number) => (((5 / 384) * ppFranja * (l * 1000) ** 4) / EIp) / 1000;
  for (const v of d.mayores) {
    const de = { vigueta: v.vigueta, vano: v.vano };
    if (v.voladizo) {
      if (!a.puntales) anotar("obra/voladizo", "puntales", makeCheckQty("obra", "", (qObra * v.luz ** 2) / 2, MObra, "moment", "EN 1993-1-3 §6.1.4 · CE Anejo 30 §9.3.2"), "Al hormigonar: el voladizo de la chapa sola, sin puntales", de);
      continue;
    }
    const l = v.luz / (a.puntales + 1);
    const entre = a.puntales ? `, con ${a.puntales} ${a.puntales === 1 ? "puntal" : "puntales"} por vano` : ", sin puntales";
    anotar("obra/flexion", "puntales", makeCheckQty("obra", "", (qObra * l ** 2) / 8, MObra, "moment", "EN 1993-1-3 §6.1.4 · CE Anejo 30 §9.3.2"), `Al hormigonar: flexión de la chapa sola${entre}`, de);
    const adm = Math.min((1000 * l) / FLECHA_OBRA.denominador, FLECHA_OBRA.maxima);
    const f = 1000 * flechaFresco(l);
    anotar("obra/flecha", "puntales", makeCheck("obra-flecha", "", f, adm, `δ = ${dec(f, 1)} mm`, `L/${FLECHA_OBRA.denominador} o ${FLECHA_OBRA.maxima} mm = ${dec(adm, 1)} mm`, "CE Anejo 30 §9.6"), `Al hormigonar: flecha de la chapa con el hormigón fresco${entre}`, de);
  }

  // ─── La losa mixta ───────────────────────────────────────────────────────────────────────────
  if (d.positivo) anotar("flexion", "seccion", makeCheckQty("bending", "", d.positivo.valor, momentoPositivoChapa(g), "moment", "CE Anejo 30 §9.7.2"), "Flexión: MEd ≤ MRd, con la chapa de armadura", d.positivo);
  if (g.ficha.m === undefined) pendientes.push(`la ficha de la chapa no trae los coeficientes m y k: el rasante, que es lo que suele mandar, no se puede comprobar`);
  else {
    let peor: { p: PuntoRasante; R: number } | null = null;
    for (const p of d.rasante) {
      const R = rasanteChapa(g, p.Ls)!;
      if (!peor || p.valor / R > peor.p.valor / peor.R) peor = { p, R };
    }
    if (peor) anotar("rasante", "seccion", makeCheckQty("rasante", "", peor.p.valor, peor.R, "force", "CE Anejo 30 §9.7.3"), `Rasante entre la chapa y el hormigón: VEd ≤ Vl,Rd, con Ls = ${dec(peor.p.Ls, 2)} m`, peor.p);
    const V = d.rasante.reduce<PuntoRasante | null>((m, p) => (p.valor > (m?.valor ?? 0) ? p : m), null);
    if (V) anotar("cortante/shear", "seccion", makeCheckQty("shear", "", V.valor, vrdcCara({ As: areaChapa(g), d: cantoUtilChapa(g) }, nerviosChapa(g), g.fck), "force", "CE Anejo 30 §9.7.5 · Anejo 19 §6.2.2"), "Cortante: VEd ≤ VRd,c, en los nervios", V);
  }
  const ap = negativoChapa(g, a, "apoyos");
  if (d.negativo.apoyos) anotar("negativos/bending", "negativos", makeCheckQty("bending", "", d.negativo.apoyos.valor, ap.MRd, "moment", "CE Anejo 30 §9.7.2(7)"), "Negativos sobre los apoyos: MEd ≤ MRd", d.negativo.apoyos);
  if (d.negativo.centro) anotar("malla/bending", "malla", makeCheckQty("bending", "", d.negativo.centro.valor, negativoChapa(g, a, "centro").MRd, "moment", "CE Anejo 30 §9.7.2(7)"), "Malla en el centro del vano, donde tracciona por arriba: MEd ≤ MRd", d.negativo.centro);
  if (d.cortanteNegativo) anotar("cortante/apoyos", "negativos", makeCheckQty("shear", "", d.cortanteNegativo.valor, vrdcCara(ap, nerviosChapa(g), g.fck), "force", "CE Anejo 30 §9.7.5 · Anejo 19 §6.2.2"), "Cortante junto a los apoyos, donde tracciona por arriba: VEd ≤ VRd,c", d.cortanteNegativo);
  if (d.cpNegativo) {
    const wk = fisuraSuperior({ bf: g.b, hf: g.hc, bw: nerviosChapa(g), h: g.h, fck: g.fck }, a.recubrimiento, ap.As, ap.d, ap.diametro, d.cpNegativo.valor, ap.ejes);
    const lim = wkMax[a.exposicion] ?? 0.3;
    anotar("negativos/cracking", "negativos", makeCheck("cracking", "", wk, lim, `wk = ${dec(wk, 3)} mm`, `wmax = ${dec(lim, 2)} mm`, "CE Anejo 30 §9.8.1 · Anejo 19 §7.3.4"), "Fisuración sobre los apoyos", d.cpNegativo);
  }
  // ─── La malla y la cuantía sobre los apoyos ───────────────────────────────────────────────────
  regla("malla/minima", "malla", "Malla: cuantía mínima en cada dirección", areaCada(a.malla), 80, "mm²/m", "CE Anejo 30 §9.2.1(4)");
  regla("malla/separacion", "malla", "Malla: separación entre barras", a.malla.separacion, Math.min(2 * g.h, 350), "mm", "CE Anejo 30 §9.2.1(5)", true);
  const cuantia = a.puntales ? 0.004 : 0.002;
  regla("negativos/minima", "negativos", `Armadura sobre los apoyos: el ${a.puntales ? "0,4 % (con puntales)" : "0,2 %"} del hormigón de encima de la chapa`, areaCada(a.malla) + areaCada(a.negativos), cuantia * g.hc * 1000, "mm²/m", "CE Anejo 30 §9.8.1(2)");

  // ─── La flecha ────────────────────────────────────────────────────────────────────────────────
  const EIt = rcElasticModulusMPa(g.fck) * inerciaT({ hf: g.hc, bw: g.b * (1 - g.ficha.hueco / g.ficha.alto), h: g.h }, g.b).I;
  for (const { vigueta, vano, flecha } of d.flechas) {
    const pp = flecha.pesoPropio;
    // Sin puntales, el peso propio lo lleva la chapa sola: su flecha no es de la losa mixta (si no se puede separar, se queda)
    const aparte = !a.puntales && !flecha.voladizo;
    const sin = (l: FlechaVano["caracteristica"]) => (aparte && pp ? l.map((c) => ({ ...c, relativa: c.relativa.map((x, i) => x - pp.relativa[i]!) })) : l);
    const suya: FlechaVano = { ...flecha, cuasipermanente: sin(flecha.cuasipermanente), caracteristica: sin(flecha.caracteristica), pesoPropio: aparte ? null : pp };
    const f = flechaConFactor(suya, a.phiEf, (_M, phiEf) => ({ k: EIt / (flecha.voladizo ? rigidezVoladizo(g, ap.As, ap.d, phiEf) : rigidezChapa(g, phiEf)), zeta: 1 }));
    const una = (id: string, descripcion: string, x: { valor: number; s: number; comb: string }, denominador: number, articulo: string) => {
      const adm = flecha.luz / denominador;
      const u = x.valor / adm;
      anotar(id, flecha.voladizo ? "negativos" : "seccion", { id, description: descripcion, value: `δ = ${dec(1000 * x.valor, 1)} mm`, limit: `${flecha.voladizo ? "2L" : "L"}/${denominador} = ${dec(1000 * adm, 1)} mm`, utilization: u, status: toStatus(u), article: articulo }, descripcion, { valor: x.valor, vigueta, vano, s: x.s, comb: x.comb });
    };
    una("flecha-total", aparte ? "Flecha total a plazo infinito, sin la de hormigonar (ELS cuasipermanente, sección fisurada)" : "Flecha total a plazo infinito (ELS cuasipermanente, sección fisurada)", f.total, FLECHA_TOTAL, "CE Anejo 30 §9.8.2 · CTE DB-SE 4.3.3.1(3)");
    una("flecha-activa", "Flecha activa (ELS característica, tras el peso propio)", f.activa, a.flechaActiva, "CE Anejo 30 §9.8.2 · CTE DB-SE 4.3.3.1(1)");
  }
  const lista = [...filas.values()];
  if (!d.vanos && !pendientes.length) pendientes.push("ninguna franja tiene un vano que comprobar");
  return { filas: lista, pendientes, cumple: !pendientes.length && lista.every((f) => f.estado !== "fail"), llamadas };
}
