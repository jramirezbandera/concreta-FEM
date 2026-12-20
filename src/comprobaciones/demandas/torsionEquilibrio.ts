/**
 * Auditoría 5, F20 (`docs/fem3d/auditoria-5.md` §8): la torsión de un vano que hace falta para el
 * equilibrio (CE Anejo 19 §6.3.1(1)), más allá de la que marca el compilador (C4-k, las viguetas en
 * voladizo). Se busca en el modelo analítico, sin las barras del vano:
 *
 *  - **lo que cuelga de él:** una pieza unida al vano que sin él no llega a ningún apoyo (un voladizo
 *    atravesado, un pilar corto apeado). Su momento sólo lo puede equilibrar la torsión de la viga;
 *  - **un par aplicado** según su eje (un momento, o una carga excéntrica), si ningún forjado unido al vano
 *    lo puede tomar;
 *  - **un quiebro** de su eje en planta, sin un forjado que lo sujete: con la flexión sale torsión.
 *
 * Lo que no se encuentra así no se da por compatibilidad sin más: por encima del torsor de fisuración, la
 * comprobación lo arma como si fuera de equilibrio (`comprobar/vigas.ts`), que es siempre seguro, porque
 * los esfuerzos del modelo están en equilibrio.
 */
import type { Consultas } from "../../compilador/consultas.ts";

/** Par (kN·m) desde el que una carga cuenta como par aplicado. */
const PAR_MINIMO = 0.01;
/** Coseno del ángulo entre dos barras seguidas desde el que el eje se quiebra (5°). */
const COS_QUIEBRO = Math.cos((5 * Math.PI) / 180);

interface Grafo {
  /** Por nudo, sus elementos: barras (b), láminas (nb + l) y enlaces rígidos o muelles entre nudos (detrás). */
  deNudo: number[][];
  nudos: (readonly number[])[];
  nb: number;
  nl: number;
  tierra: Uint8Array;
  /** Elementos que hay de cada nudo al apoyo más cercano (-1, si no llega): guía la búsqueda. */
  distancia: Int32Array;
  /** Pares aplicados por nudo y por barra en cada caso: [nudo o barra, Mx, My, Mz] en globales. */
  enNudo: Map<number, [number, number, number][]>;
  enBarra: Map<number, { M: readonly number[]; local: boolean }[]>;
}

const GRAFOS = new WeakMap<Consultas, Grafo>();

function grafo(q: Consultas): Grafo {
  const hecho = GRAFOS.get(q);
  if (hecho) return hecho;
  const m = q.modelo;
  const barras = m.barras ?? [];
  const laminas = m.laminas ?? [];
  const nudos: (readonly number[])[] = [...barras.map((b) => b.nudos), ...laminas.map((l) => l.nudos)];
  const tierra = new Uint8Array(m.nudos.length);
  for (const a of m.apoyos ?? []) if (a.coartados.some(Boolean)) tierra[a.nudo] = 1;
  for (const k of m.muelles ?? []) {
    if (k.nudos.length === 1) tierra[k.nudos[0]] = 1;
    else nudos.push(k.nudos);
  }
  // Un diafragma sólo sujeta en su plano: no equilibra un par de eje horizontal
  for (const r of m.restricciones ?? []) if (r.tipo === "enlace-rigido") nudos.push([r.maestro, ...r.esclavos]);
  const deNudo: number[][] = Array.from({ length: m.nudos.length }, () => []);
  nudos.forEach((ns, e) => ns.forEach((n) => deNudo[n]!.push(e)));
  const enNudo: Grafo["enNudo"] = new Map();
  const enBarra: Grafo["enBarra"] = new Map();
  for (const c of m.casos) {
    const suma = new Map<number, [number, number, number]>();
    for (const x of c.nodales ?? []) {
      if (!x.f[3] && !x.f[4] && !x.f[5]) continue;
      const s = suma.get(x.nudo) ?? [0, 0, 0];
      for (let i = 0; i < 3; i++) s[i]! += x.f[3 + i]!;
      suma.set(x.nudo, s);
    }
    for (const [n, s] of suma) (enNudo.get(n) ?? enNudo.set(n, []).get(n)!).push(s);
    for (const x of c.barras ?? []) if (x.tipo === "puntual" && x.M) (enBarra.get(x.barra) ?? enBarra.set(x.barra, []).get(x.barra)!).push({ M: x.M, local: x.ejes === "local" });
  }
  const distancia = new Int32Array(m.nudos.length).fill(-1);
  let frente: number[] = [];
  tierra.forEach((x, n) => {
    if (!x) return;
    distancia[n] = 0;
    frente.push(n);
  });
  while (frente.length) {
    const otro: number[] = [];
    for (const n of frente)
      for (const e of deNudo[n]!)
        for (const k of nudos[e]!)
          if (distancia[k] === -1) {
            distancia[k] = distancia[n]! + 1;
            otro.push(k);
          }
    frente = otro;
  }
  const g: Grafo = { deNudo, nudos, nb: barras.length, nl: laminas.length, tierra, distancia, enNudo, enBarra };
  GRAFOS.set(q, g);
  return g;
}

export type MotivoTorsion = "cuelga" | "par" | "quiebro";

/**
 * Por qué la torsión del trozo [desde, hasta] (m a lo largo de la viga) es de equilibrio, o null si no se
 * sabe. `libres`: si el extremo de inicio y el del fin no tienen apoyo (un voladizo).
 */
export function torsionDeEquilibrio(q: Consultas, id: string, desde: number, hasta: number, libres: readonly [boolean, boolean]): MotivoTorsion | null {
  const g = grafo(q);
  const eps = 1e-6;
  const suyas = (q.mapeo.piezas[id] ?? []).filter((b) => q.mapeo.barras[b]!.s[3] > desde + eps && q.mapeo.barras[b]!.s[0] < hasta - eps);
  if (!suyas.length) return null;
  const propias = new Set(suyas);
  const eje = (b: number): [number, number, number] => {
    const [ni, nj] = q.modelo.barras![b]!.nudos;
    const [i, j] = [q.modelo.nudos[ni]!, q.modelo.nudos[nj]!];
    const L = Math.hypot(j.x - i.x, j.y - i.y, j.z - i.z) || 1;
    return [(j.x - i.x) / L, (j.y - i.y) / L, (j.z - i.z) / L];
  };
  const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  // Los nudos del vano entre sus apoyos (y el de un extremo libre)
  const dentro = new Map<number, number>();
  for (const b of suyas) {
    const s = q.mapeo.barras[b]!.s;
    const [i, j] = q.modelo.barras![b]!.nudos;
    for (const [n, x] of [[i, s[0]], [j, s[3]]] as const) if ((x > desde + eps || libres[0]) && (x < hasta - eps || libres[1])) dentro.set(n, b);
  }
  let forjado = false;
  const visto = new Set<number>();
  for (const n0 of dentro.keys()) {
    if (visto.has(n0)) continue;
    // Lo unido a este nudo, sin las barras del vano
    const cola = [n0];
    const suyos = new Set([n0]);
    let [tierra, piezas, losa] = [false, 0, false];
    while (cola.length && !tierra) {
      const n = cola.pop()!;
      if (g.tierra[n]) tierra = true;
      const nuevos: number[] = [];
      for (const e of g.deNudo[n]!) {
        if (propias.has(e)) continue;
        if (e < g.nb + g.nl) piezas++;
        if ((e >= g.nb && e < g.nb + g.nl) || (e < g.nb && q.mapeo.barras[e]?.tipo === "vigueta")) losa = true;
        for (const m of g.nudos[e]!)
          if (!suyos.has(m)) {
            suyos.add(m);
            nuevos.push(m);
          }
      }
      // Primero, hacia el apoyo: casi siempre llega sin recorrer el edificio
      cola.push(...nuevos.sort((a, b) => g.distancia[b]! - g.distancia[a]!));
    }
    if (tierra) {
      // ¿Es un forjado lo que le llega a este nudo (o a su cara, por el enlace)? El que está más allá no lo sujeta
      forjado ||= losa && cerca(g, q, n0, propias);
      visto.add(n0);
      continue;
    }
    for (const n of suyos) visto.add(n);
    if (piezas > 0) return "cuelga";
  }
  if (forjado) return null;
  for (const [n, b] of dentro) if ((g.enNudo.get(n) ?? []).some((M) => Math.abs(dot(M, eje(b))) > PAR_MINIMO)) return "par";
  for (const b of suyas) if ((g.enBarra.get(b) ?? []).some((x) => Math.abs(x.local ? x.M[0]! : dot(x.M, eje(b))) > PAR_MINIMO)) return "par";
  for (let k = 1; k < suyas.length; k++) if (Math.abs(dot(eje(suyas[k - 1]!), eje(suyas[k]!))) < COS_QUIEBRO) return "quiebro";
  return null;
}

/** ¿Hay una lámina o una vigueta en el nudo, o al otro lado de un enlace rígido suyo (la cara de la viga)? */
function cerca(g: Grafo, q: Consultas, n: number, propias: ReadonlySet<number>): boolean {
  const de = (x: number) => g.deNudo[x]!.some((e) => !propias.has(e) && ((e >= g.nb && e < g.nb + g.nl) || (e < g.nb && q.mapeo.barras[e]?.tipo === "vigueta")));
  return de(n) || g.deNudo[n]!.some((e) => e >= g.nb + g.nl && g.nudos[e]!.some(de));
}
