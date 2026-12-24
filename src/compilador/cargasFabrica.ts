/**
 * Fase FA, FA2 (`docs/fem3d/fabrica.md` §12): lo que hace falta del cálculo para comprobar un muro de
 * fábrica con el DB SE-F, por caso base y nudo a nudo.
 *
 * - **El axil de cada machón** en su base y en su cabeza, con las fuerzas nodales de sus propias láminas
 *   (compresión > 0). Los machones son los de C5 (`EsfuerzosMuros`): junto a un hueco, del alféizar a lo
 *   alto del hueco.
 * - **Lo que cada forjado deja en la cabeza de la planta,** nudo a nudo y por lados, porque la
 *   excentricidad de la norma (5.2.1(6)) sale de la diferencia entre los dos: `izquierda` y `derecha` del
 *   eje (en el sentido de sus puntos), `eje` (las vigas a lo largo del muro y la losa que sólo lo cubre) y `resto`, lo que llega sin un
 *   lado claro (una viga que acaba en el muro con su huella, una carga directa, un nudo de esquina).
 *   La suma de los cuatro es, exacto, lo que gana el muro en esa cota: su cabeza menos el pie de encima.
 * - **Los apoyos concentrados** (5.2.7): las vigas, los pilares y las barras que descansan en el muro.
 *
 * Una fuerza nodal g es la que el nudo hace sobre el elemento: hacia arriba (g_z > 0) en el pie de una
 * lámina comprimida y en el borde de un forjado que apoya. Puro: sin IO.
 */
import type { FuerzasNodales } from "../motor/fuerzasNodales.ts";
import type { ModeloAnalitico, ResultadoCaso } from "../motor/modelo.ts";
import { tramosMalla, type Machon } from "./esfuerzosMuros.ts";
import type { Vec2 } from "./fisico.ts";
import type { Mapeo } from "./mapeo.ts";
import { puntoEnRegion } from "./poligonos.ts";
import type { Contexto } from "./validar.ts";

/** Un nudo de una sección horizontal de un machón: su estación, el trozo que le toca y su axil. */
export interface NudoAxil {
  s: number;
  /** El trozo [a, b] del muro que le toca, m a lo largo del eje. */
  a: number;
  b: number;
  /** Axil del nudo por caso base, kN (compresión > 0). */
  N: Float64Array;
}

export interface MachonFabrica {
  id: string;
  /** 0, 1, … */
  tramo: number;
  planta: string;
  desde: number;
  hasta: number;
  z0: number;
  z1: number;
  base: NudoAxil[];
  cabeza: NudoAxil[];
}

/** Las componentes de `NudoForjado.F`, en su orden. */
export const LADOS_FORJADO = ["izquierda", "derecha", "eje", "resto"] as const;

/** Lo que el forjado de una cota deja en un nudo del muro. */
export interface NudoForjado {
  s: number;
  /** [izquierda, derecha, eje, resto] por caso base (4·nb), kN hacia abajo. */
  F: Float64Array;
}

export interface PlantaFabrica {
  planta: string;
  /** Cotas de su pie y de su cabeza, m. */
  z0: number;
  z1: number;
  /** El menor canto de los forjados que llegan a su cabeza, m (0 sin ninguno). */
  canto: number;
  /** Los forjados que llegan a su cabeza son todos de hormigón (y hay alguno). */
  deHormigon: boolean;
  /** Por tramo, si a su cabeza le llega algo por la izquierda y por la derecha. */
  lados: [boolean, boolean][];
  /** Por tramo del muro (0, 1, …), lo que deja el forjado de su cabeza. */
  forjado: NudoForjado[][];
}

export interface ApoyoConcentrado {
  objeto: string;
  tipo: "viga" | "pilar" | "barra";
  planta: string;
  tramo: number;
  s: number;
  /** Ancho de la pieza a lo largo del muro y, en un pilar, su otro lado, m (0 si no se conoce). */
  ancho: number;
  fondo?: number;
  /** La pieza sigue por los dos lados del muro: pisa todo su espesor. */
  pasa: boolean;
  /** De una viga o una barra: lo que entra en su ancho por la izquierda y por la derecha. */
  porLado?: [Float64Array, Float64Array];
  /**
   * Reacción por caso base, kN hacia abajo. La de una viga o una barra es todo lo que entra en el muro en su
   * ancho, por los dos lados: en una losa, la viga y la losa llegan juntas al apoyo y el cálculo se las reparte.
   */
  R: Float64Array;
}

export interface CargasFabrica {
  /** De abajo arriba. */
  plantas: PlantaFabrica[];
  machones: MachonFabrica[];
  apoyos: ApoyoConcentrado[];
}

const FINO = 1e-6;
const SENO_PARALELA = Math.sin((10 * Math.PI) / 180);
/** Lo que un forjado tiene que pasar de la cara del muro para que cargue por ese lado, m: menos es su tabica o un alero, y se toma centrado. */
export const VUELO_FABRICA = 0.3;

export function cargasFabrica(ctx: Contexto, modelo: ModeloAnalitico, mapeo: Mapeo, fuerzas: FuerzasNodales, casos: readonly ResultadoCaso[], muro: string, machones: readonly Machon[]): CargasFabrica | null {
  const m = ctx.muroDe.get(muro);
  if (!m) return null;
  const nb = casos.length;
  const laminas = modelo.laminas ?? [];
  const suyas = mapeo.muros?.[muro] ?? [];
  const deMuros = new Set(Object.values(mapeo.muros ?? {}).flat());
  const tramos = tramosMalla(m, modelo, mapeo, ctx.op.epsSnap);
  const g = new Map<number, Float64Array[]>();
  const deLamina = (l: number) => {
    let v = g.get(l);
    if (!v) g.set(l, (v = fuerzas.laminaCasos(l, casos)));
    return v;
  };

  /** Las láminas de cada tramo: las de sus cuatro nudos en él. */
  const sDe = tramos.map((t) => new Map(t.nudos.map((x) => [x.n, x.s] as const)));
  const porTramo = tramos.map((_, i) => suyas.filter((l) => laminas[l]!.nudos.every((n) => sDe[i]!.has(n))));

  /** Σ del axil de una fila de láminas en sus nudos a la cota z: su pie (signo 1) o su cabeza (−1). */
  const fila = (i: number, z: number, signo: 1 | -1, desde = -Infinity, hasta = Infinity): Map<number, { n: number; s: number; N: Float64Array }> => {
    const r = new Map<number, { n: number; s: number; N: Float64Array }>();
    for (const l of porTramo[i]!) {
      const ns = laminas[l]!.nudos;
      const zs = ns.map((n) => modelo.nudos[n]!.z);
      if (Math.abs((signo > 0 ? Math.min(...zs) : Math.max(...zs)) - z) > FINO) continue;
      const ss = ns.map((n) => sDe[i]!.get(n)!);
      const centro = ss.reduce((a, b) => a + b, 0) / ss.length;
      if (centro < desde || centro > hasta) continue;
      const casosL = deLamina(l);
      ns.forEach((n, k) => {
        if (Math.abs(zs[k]! - z) > FINO) return;
        let x = r.get(n);
        if (!x) r.set(n, (x = { n, s: ss[k]!, N: new Float64Array(nb) }));
        for (let c = 0; c < nb; c++) x.N[c]! += signo * casosL[c]![6 * k + 2]!;
      });
    }
    return r;
  };
  const conTrozo = (f: Map<number, { n: number; s: number; N: Float64Array }>, desde: number, hasta: number): NudoAxil[] => {
    const v = [...f.values()].sort((a, b) => a.s - b.s);
    return v.map((x, j) => ({ s: x.s, a: j ? (v[j - 1]!.s + x.s) / 2 : desde, b: j < v.length - 1 ? (x.s + v[j + 1]!.s) / 2 : hasta, N: x.N }));
  };

  // Lo que toca cada nudo de las cabezas que no es muro
  const barras = modelo.barras ?? [];
  const piezaDe = new Map<number, string>();
  for (const [id, bs] of Object.entries(mapeo.piezas)) for (const b of bs) piezaDe.set(b, id);
  const enNudo = new Map<number, { laminas: number[]; barras: number[] }>();
  const apunta = (n: number) => {
    let x = enNudo.get(n);
    if (!x) enNudo.set(n, (x = { laminas: [], barras: [] }));
    return x;
  };
  laminas.forEach((l, i) => !deMuros.has(i) && l.nudos.forEach((n) => apunta(n).laminas.push(i)));
  barras.forEach((b, i) => b.nudos.forEach((n) => apunta(n).barras.push(i)));
  const maestro = new Map<number, number>();
  const huella = new Map<number, number[]>();
  for (const x of modelo.restricciones ?? []) {
    if (x.tipo !== "enlace-rigido") continue;
    for (const e of x.esclavos) maestro.set(e, x.maestro);
    huella.set(x.maestro, [...(huella.get(x.maestro) ?? []), ...x.esclavos]);
  }
  /** De cuántos tramos de muro (de éste o de otros) es cada nudo. */
  const veces = new Map<number, number>();
  for (const w of ctx.muros) for (const t of w === m ? tramos : tramosMalla(w, modelo, mapeo, ctx.op.epsSnap)) for (const x of t.nudos) veces.set(x.n, (veces.get(x.n) ?? 0) + 1);

  // Una viga que entra de cara se une al muro en todo su canto: parte de su reacción llega por debajo de la cota.
  // Se cuenta en la cabeza, como lo demás del forjado: por tramo y cota, lo que va a cada columna
  const enlaces = (modelo.restricciones ?? []).flatMap((x, ir) => (x.tipo === "enlace-rigido" ? [ir] : []));
  const porDebajo = (i: number, z0: number, z1: number): { s: number; N: Float64Array }[] => {
    const r = new Map<number, { s: number; N: Float64Array }>();
    const suyos = enlaces.filter((ir) => {
      const x = modelo.restricciones![ir]!;
      return [x.maestro, ...x.esclavos].some((n) => Math.abs(modelo.nudos[n]!.z - z1) <= FINO) && x.esclavos.some((n) => sDe[i]!.has(n) && modelo.nudos[n]!.z < z1 - FINO && modelo.nudos[n]!.z > z0 + FINO);
    });
    if (!suyos.length) return [];
    fuerzas.restricciones(casos, suyos).forEach((porCaso, k) => {
      for (const ir of suyos)
        modelo.restricciones![ir]!.esclavos.forEach((n, j) => {
          const s = sDe[i]!.get(n);
          if (s === undefined || modelo.nudos[n]!.z > z1 - FINO || modelo.nudos[n]!.z < z0 + FINO) return;
          const c = Math.round(s * 1e6);
          let x = r.get(c);
          if (!x) r.set(c, (x = { s, N: new Float64Array(nb) }));
          // Lo que la restricción hace sobre su nudo j + 1 (el 0 es el maestro), hacia abajo
          x.N[k]! -= porCaso.get(ir)![6 * (j + 1) + 2]!;
        });
    });
    return [...r.values()];
  };
  /** Suma a cada nudo de una cabeza lo que entra por debajo en su columna. */
  const conLoDeDebajo = <T extends { s: number }>(nudos: readonly T[], de: readonly { s: number; N: Float64Array }[], poner: (x: T, k: number, v: number) => void) => {
    if (!nudos.length) return;
    for (const y of de) {
      const x = nudos.reduce((a, b) => (Math.abs(b.s - y.s) < Math.abs(a.s - y.s) ? b : a));
      for (let k = 0; k < nb; k++) poner(x, k, y.N[k]!);
    }
  };

  const plantas: PlantaFabrica[] = [];
  const debajoDe = new Map<string, { s: number; N: Float64Array }[]>();
  const apoyos: ApoyoConcentrado[] = [];
  for (let k = m.kb - 1; k >= m.kh; k--) {
    const [z0, z1] = [ctx.cotas[k + 1]!, ctx.cotas[k]!];
    const planta = ctx.plantas[k]!.id;
    let canto = Infinity;
    let [hormigon, otros] = [false, false];
    const lados = tramos.map((): [boolean, boolean] => [false, false]);
    const vistos = new Set<string>();
    const regiones = [...ctx.losas.filter((l) => l.losa.planta === planta), ...ctx.panos.filter((p) => p.pano.planta === planta)].map((x) => x.region);
    const forjado = tramos.map((t, i): NudoForjado[] => {
      /** Por qué lado sale una barra: 1 a la izquierda, −1 a la derecha y 0 si va con el muro (a menos de 10° de su eje). */
      const lateral = (b: number): -1 | 0 | 1 => {
        const [P, Q] = barras[b]!.nudos.map((x) => modelo.nudos[x]!) as [ModeloAnalitico["nudos"][number], ModeloAnalitico["nudos"][number]];
        const d = [lado([P.x, P.y]), lado([Q.x, Q.y])];
        if (Math.abs(d[1]! - d[0]!) <= SENO_PARALELA * Math.hypot(Q.x - P.x, Q.y - P.y) || Math.abs(d[1]! - d[0]!) <= FINO) return 0;
        return d[0]! + d[1]! > 0 ? 1 : -1;
      };
      /** ¿Sigue el forjado más allá de la cara, a ese lado y a esa altura del muro? */
      const pasa = (s: number, donde: 0 | 1): boolean => {
        const d = (donde ? -1 : 1) * (m.muro.espesor / 2 + VUELO_FABRICA);
        const l = Math.min(Math.max(s - t.s0, Math.min(0.02, t.largo / 2)), t.largo - Math.min(0.02, t.largo / 2));
        const P: Vec2 = [t.A[0] + l * t.u[0] - d * t.u[1], t.A[1] + l * t.u[1] + d * t.u[0]];
        return regiones.some((r) => puntoEnRegion(P, r));
      };
      const debajo = fila(i, z1, -1);
      const encima = fila(i, z1, 1);
      const lado = (p: Vec2) => -(p[0] - t.A[0]) * t.u[1] + (p[1] - t.A[1]) * t.u[0];
      return [...new Set([...debajo.keys(), ...encima.keys()])]
        .map((n): NudoForjado => {
          const [c, p] = [debajo.get(n), encima.get(n)];
          const F = new Float64Array(4 * nb);
          for (let b = 0; b < nb; b++) F[4 * b + 3] = (c?.N[b] ?? 0) - (p?.N[b] ?? 0);
          const aqui = (c ?? p)!.s;
          const [pasaI, pasaD] = [pasa(aqui, 0), pasa(aqui, 1)];
          if (pasaI) lados[i]![0] = true;
          if (pasaD) lados[i]![1] = true;
          const suma = (donde: 0 | 1 | 2, e: readonly Float64Array[], q: number) => {
            for (let b = 0; b < nb; b++) {
              const v = e[b]![6 * q + 2]!;
              F[4 * b + donde]! += v;
              F[4 * b + 3]! -= v;
            }
          };
          const toca = enNudo.get(n);
          for (const l of toca?.laminas ?? []) [canto, hormigon] = [Math.min(canto, laminas[l]!.material.t), true];
          // Un nudo de esquina reparte entre varios muros: sin lado
          if ((veces.get(n) ?? 1) === 1) {
            for (const l of toca?.laminas ?? []) {
              const ns = laminas[l]!.nudos;
              const cx = ns.reduce((a, x) => a + modelo.nudos[x]!.x, 0) / ns.length;
              const cy = ns.reduce((a, x) => a + modelo.nudos[x]!.y, 0) / ns.length;
              const izquierda = lado([cx, cy]) > 0;
              suma((izquierda ? pasaI : pasaD) ? (izquierda ? 0 : 1) : 2, deLamina(l), ns.indexOf(n));
            }
            for (const b of toca?.barras ?? []) {
              const l = lateral(b);
              const donde = l === 0 ? 2 : l > 0 ? 0 : 1;
              if (donde !== 2) lados[i]![donde] = true;
              suma(donde, fuerzas.barraCasos(b, casos), barras[b]!.nudos.indexOf(n));
            }
          }
          // Una viga que entra en el muro con su huella: el enlace reparte su reacción entre los nudos de la
          // huella, a partes iguales (la diferencia queda en `resto`; la suma de la huella es la de la viga)
          const mn = maestro.get(n);
          if (mn !== undefined && !sDe[i]!.has(mn)) {
            const suyos = huella.get(mn)!.filter((x) => sDe[i]!.has(x)).length;
            for (const b of enNudo.get(mn)?.barras ?? []) {
              if (mn === n && toca?.barras.includes(b)) continue;
              const id = piezaDe.get(b);
              if (id === undefined || !(ctx.vigaDe.has(id) || ctx.barraDe.has(id))) continue;
              const d = lateral(b);
              if (d === 0) continue;
              lados[i]![d > 0 ? 0 : 1] = true;
              const e = fuerzas.barraCasos(b, casos);
              const q = barras[b]!.nudos.indexOf(mn);
              for (let c2 = 0; c2 < nb; c2++) {
                const v = e[c2]![6 * q + 2]! / suyos;
                F[4 * c2 + (d > 0 ? 0 : 1)]! += v;
                F[4 * c2 + 3]! -= v;
              }
            }
          }
          // Las piezas que descansan aquí, por su nudo o por el que manda en su huella
          for (const v of new Set([n, maestro.get(n) ?? n])) {
            const porPieza = new Map<string, number[]>();
            for (const b of enNudo.get(v)?.barras ?? []) {
              const id = piezaDe.get(b);
              if (id === undefined) continue;
              const l = porPieza.get(id);
              if (l) l.push(b);
              else porPieza.set(id, [b]);
            }
            for (const [id, bs] of porPieza) {
              if (vistos.has(`${id}|${v}`)) continue;
              const tipo = ctx.vigaDe.has(id) ? "viga" : ctx.pilarDe.has(id) ? "pilar" : ctx.barraDe.has(id) ? "barra" : null;
              if (!tipo) continue;
              const ls = bs.map(lateral);
              // A lo largo del muro no descansa en un punto; un pilar que baja con el muro tampoco es una carga
              if (tipo !== "pilar" && ls.every((l) => l === 0)) continue;
              vistos.add(`${id}|${v}`);
              const R = new Float64Array(nb);
              for (const b of bs) {
                const e = fuerzas.barraCasos(b, casos);
                const q = barras[b]!.nudos.indexOf(v);
                for (let c2 = 0; c2 < nb; c2++) R[c2]! += e[c2]![6 * q + 2]!;
              }
              const P = modelo.nudos[v]!;
              const s = t.s0 + (P.x - t.A[0]) * t.u[0] + (P.y - t.A[1]) * t.u[1];
              const seccion = tipo === "viga" ? ctx.vigaDe.get(id)!.seccion : tipo === "pilar" ? ctx.pilarDe.get(id)!.seccion : ctx.barraDe.get(id)!.seccion;
              const h = ctx.secciones.get(seccion)?.huella;
              const [ancho, fondo] = !h ? [0, 0] : h.tipo === "circulo" ? [h.D * 0.886, h.D * 0.886] : tipo === "pilar" ? [Math.min(h.b, h.h), Math.max(h.b, h.h)] : [h.b, 0];
              apoyos.push({ objeto: id, tipo, planta, tramo: i, s, ancho, ...(tipo === "pilar" ? { fondo } : {}), pasa: ls.includes(1) && ls.includes(-1), R });
            }
          }
          return { s: aqui, F };
        })
        .sort((a, b) => a.s - b.s);
    });
    tramos.forEach((_, i) => {
      const de = porDebajo(i, z0, z1);
      if (!de.length) return;
      debajoDe.set(`${planta}|${i}`, de);
      conLoDeDebajo(forjado[i]!, de, (x, b, v) => (x.F[4 * b + 3]! += v));
    });
    for (const x of apoyos) {
      if (x.planta !== planta || x.tipo === "pilar" || !(x.ancho > 0)) continue;
      const suyos = forjado[x.tramo]!.filter((y) => Math.abs(y.s - x.s) <= x.ancho / 2 + 1e-3);
      if (!suyos.length) continue;
      x.R = new Float64Array(nb);
      x.porLado = [new Float64Array(nb), new Float64Array(nb)];
      for (const y of suyos)
        for (let b = 0; b < nb; b++) {
          x.porLado[0][b]! += y.F[4 * b]!;
          x.porLado[1][b]! += y.F[4 * b + 1]!;
          x.R[b]! += y.F[4 * b]! + y.F[4 * b + 1]!;
        }
    }
    // Un forjado de viguetas no tiene láminas: el canto de su sección
    for (const pn of ctx.panos) {
      if (pn.pano.planta !== planta) continue;
      canto = Math.min(canto, pn.seccion.canto || Infinity);
      if (pn.seccion.material === "hormigon") hormigon = true;
      else otros = true;
    }
    plantas.push({ planta, z0, z1, canto: Number.isFinite(canto) ? canto : 0, deHormigon: hormigon && !otros, lados, forjado });
  }

  const cabezaDe = (x: Machon): NudoAxil[] => {
    const r = conTrozo(fila(x.tramo, x.z1, -1, x.desde, x.hasta), x.desde, x.hasta);
    // Sólo si su cabeza es la cota: bajo un hueco ya ha entrado
    const p = plantas.find((y) => y.planta === x.planta);
    if (p && Math.abs(p.z1 - x.z1) <= FINO) conLoDeDebajo(r, (debajoDe.get(`${x.planta}|${x.tramo}`) ?? []).filter((y) => y.s >= x.desde - FINO && y.s <= x.hasta + FINO), (n, k, v) => (n.N[k]! += v));
    return r;
  };
  return {
    plantas,
    machones: machones.map((x) => ({
      id: x.id,
      tramo: x.tramo,
      planta: x.planta,
      desde: x.desde,
      hasta: x.hasta,
      z0: x.z0,
      z1: x.z1,
      base: conTrozo(fila(x.tramo, x.z0, 1, x.desde, x.hasta), x.desde, x.hasta),
      cabeza: cabezaDe(x),
    })),
    apoyos,
  };
}
