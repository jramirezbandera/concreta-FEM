/**
 * Fases LI8 y LI9 en el dibujo (`docs/fem3d/losas-inclinadas.md` §18.6 y §19.4): los pilares que una
 * rampa cruza y las barras que nacen en ella, donde los deja el cálculo.
 *
 * Dónde parte la rampa un pilar, dónde cambia su sección y dónde acaba dependen de la topología (qué
 * le llega a cada nudo), así que no se deducen del modelo físico: se leen del modelo compilado.
 * - Un pilar: cada barra suya va de nudo a nudo con la sección de su tramo (`mapeo.barras[i].tramo`).
 *   Las de un mismo tramo se juntan: queda, por tramo, de qué cota a qué cota va su sección.
 * - Una barra: la cota del nudo de cada extremo, más su zona rígida si el nudo es el de la planta de
 *   debajo (la rampa llega al pilar ahí y la barra arranca en el plano).
 * Sin rampas o sin compilar, nada cambia: quien dibuja sigue con las cotas de las plantas.
 */
import type { ModeloAnalitico } from "../motor/modelo.ts";
import { cotasPlantas } from "./cotas.ts";
import type { Barra, ModeloFisico, Pilar } from "./fisico.ts";
import { inclinacionFisico, type InclinacionFisico } from "./inclinacion.ts";
import type { Mapeo } from "./mapeo.ts";

/** Lo que el dibujo necesita de la compilación. */
export type CompiladoDibujo = { modelo: Pick<ModeloAnalitico, "nudos" | "barras">; mapeo: Pick<Mapeo, "barras" | "piezas"> };

/** Un trozo de pilar con una sección: de z0 a z1, con la del tramo de cabeza en la planta k. */
export interface TrozoPilar {
  k: number;
  z0: number;
  z1: number;
  seccion: string;
}

export interface DibujoRampa {
  /** Los trozos de un pilar que una rampa cambia, de abajo arriba; null si se dibuja como siempre. */
  pilar(p: Pick<Pilar, "id">): TrozoPilar[] | null;
  /** Las cotas de los extremos de una barra si una rampa mueve alguno; null si se dibuja como siempre. */
  barra(b: Pick<Barra, "id">): [number, number] | null;
}

const NADA: DibujoRampa = { pilar: () => null, barra: () => null };
const TOL = 1e-6;

/** ¿Tiene el modelo alguna rampa (LI2)? Sólo entonces el dibujo necesita la compilación. */
export function hayRampas(f: ModeloFisico, inc: InclinacionFisico = inclinacionFisico(f)): boolean {
  return inc.hay && (f.losas ?? []).some((l) => inc.esRampa(l.id));
}

export function dibujoRampa(f: ModeloFisico, comp: CompiladoDibujo | null | undefined, inc: InclinacionFisico = inclinacionFisico(f)): DibujoRampa {
  if (!comp || !hayRampas(f, inc)) return NADA;
  const plantas = f.plantas ?? [];
  const indice = new Map(plantas.map((p, i) => [p.id, i]));
  const cotas = cotasPlantas(plantas);
  const { nudos, barras = [] } = comp.modelo;
  const pilares = new Map<string, TrozoPilar[]>();
  for (const p of f.pilares ?? []) {
    const [a, b] = [indice.get(p.desde), indice.get(p.hasta)];
    if (a === undefined || b === undefined || b >= a || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    // Bajo un faldón, el pilar ya se dibuja en su sitio (la subida de su cabeza): no se toca
    let faldon = false;
    for (let k = b; k <= a; k++) if (inc.subida(k, p.x, p.y) !== 0) faldon = true;
    if (faldon) continue;
    const porTramo = new Map<number, [number, number]>();
    for (const i of comp.mapeo.piezas[p.id] ?? []) {
      const [mb, ba] = [comp.mapeo.barras[i], barras[i]];
      if (!mb || !ba || mb.tipo !== "pilar") continue;
      const [zi, zj] = [nudos[ba.nudos[0]]?.z, nudos[ba.nudos[1]]?.z];
      if (zi === undefined || zj === undefined) continue;
      const r = porTramo.get(mb.tramo);
      porTramo.set(mb.tramo, r ? [Math.min(r[0], zi, zj), Math.max(r[1], zi, zj)] : [Math.min(zi, zj), Math.max(zi, zj)]);
    }
    if (!porTramo.size) continue;
    let cambia = false;
    for (let k = a - 1; k >= b; k--) {
      const r = porTramo.get(k);
      const [z0, z1] = [cotas[k + 1], cotas[k]];
      if (z0 === null || z0 === undefined || z1 === null || z1 === undefined) continue;
      if (!r || Math.abs(r[0] - z0) > TOL || Math.abs(r[1] - z1) > TOL) cambia = true;
    }
    if (!cambia) continue;
    const ts: TrozoPilar[] = [];
    for (const [k, [z0, z1]] of [...porTramo].sort((x, y) => x[1][0] - y[1][0] || y[0] - x[0])) {
      if (!(z1 - z0 > TOL) || k < b || k >= a) continue;
      ts.push({ k, z0, z1, seccion: p.tramos?.find((t) => t.planta === plantas[k]!.id)?.seccion ?? p.seccion });
    }
    if (ts.length) pilares.set(p.id, ts);
  }
  const extremos = new Map<string, [number, number]>();
  for (const b of f.barras ?? []) {
    const [ki, kf] = [indice.get(b.inicio.planta), indice.get(b.fin.planta)];
    const is = comp.mapeo.piezas[b.id] ?? [];
    if (ki === undefined || kf === undefined || !is.length) continue;
    const [zi, zf] = [(cotas[ki] ?? Number.NaN) + (b.inicio.dz ?? 0), (cotas[kf] ?? Number.NaN) + (b.fin.dz ?? 0)];
    const [b0, b1] = [barras[is[0]!], barras[is[is.length - 1]!]];
    if (!b0 || !b1 || !Number.isFinite(zi) || !Number.isFinite(zf)) continue;
    // El extremo del tramo flexible: el nudo más su zona rígida
    const [ci, cf] = [(nudos[b0.nudos[0]]?.z ?? zi) + (b0.offsets?.i?.[2] ?? 0), (nudos[b1.nudos[1]]?.z ?? zf) + (b1.offsets?.j?.[2] ?? 0)];
    // Sólo el extremo cuyo nudo no está en la cota de su planta (y no por un faldón)
    const mueve = (k: number, e: { x: number; y: number }, z: number, n: number | undefined) => inc.subida(k, e.x, e.y) === 0 && n !== undefined && Math.abs(n - z) > TOL;
    const [mi, mf] = [mueve(ki, b.inicio, zi, nudos[b0.nudos[0]]?.z), mueve(kf, b.fin, zf, nudos[b1.nudos[1]]?.z)];
    if (mi || mf) extremos.set(b.id, [mi ? ci : zi, mf ? cf : zf]);
  }
  if (!pilares.size && !extremos.size) return NADA;
  return { pilar: (p) => pilares.get(p.id) ?? null, barra: (b) => extremos.get(b.id) ?? null };
}
