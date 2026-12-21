/**
 * Comprobador independiente de la malla de láminas (hueco 1 de `auditoria.md` §5 y hueco 2 de
 * `auditoria-2.md` §5). No usa nada del mallador: sólo el modelo analítico y, para la cobertura, el
 * contorno y los huecos dibujados de cada losa y los anchos de las vigas del mapeo.
 *
 * Lo que mira, en 3D:
 * - **arista-triple:** en un mismo plano, una arista no la usan más de dos láminas (en un encuentro
 *   de un muro con una losa que sigue a los dos lados la usan tres, en dos planos: vale);
 * - **orientacion / solape:** dos láminas coplanarias que comparten arista la recorren en sentidos
 *   contrarios (la misma normal) y quedan a lados distintos de ella;
 * - **degenerada:** cada cuadrilátero, estrictamente convexo en su plano;
 * - **duplicado:** dos nudos distintos de láminas en el mismo sitio (una grieta);
 * - **no-conforme:** al otro lado de una arista de borde hay otra lámina del mismo plano (un nudo
 *   colgante o una grieta);
 * - **solape:** el centro de una lámina cae dentro de otra del mismo plano;
 * - **vacio:** al otro lado de una arista de borde de una losa queda losa dibujada (lejos de su borde
 *   y fuera del ancho de las vigas) sin ninguna lámina.
 */
import type { Mapeo } from "../compilador/mapeo.ts";
import type { ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import type { ModeloAnalitico } from "../motor/modelo.ts";

export type TipoDefecto = "arista-triple" | "orientacion" | "degenerada" | "duplicado" | "no-conforme" | "solape" | "vacio";

export interface DefectoMalla {
  tipo: TipoDefecto;
  /** Índices de las láminas implicadas. */
  laminas: number[];
  /** Dónde, m. */
  donde: [number, number, number];
}

type V3 = [number, number, number];
const resta = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const suma = (a: V3, b: V3, k = 1): V3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const prod = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruz = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norma = (a: V3) => Math.sqrt(prod(a, a));

/** Tolerancias: plano (m), paralelismo de normales, nudos coincidentes (m) y paso al otro lado de una arista. */
const TOL_PLANO = 1e-6;
const TOL_ANGULO = 1e-6;
const TOL_DUPLICADO = 1e-7;
const PASO = 1e-5;

interface Lam {
  P: V3[];
  n: V3;
  c: V3;
  caja: [number, number, number, number, number, number];
}

export interface OpcionesConformidad {
  /** Margen junto al borde dibujado de una losa en el que no se busca un vacío, m: el arreglo mueve el borde hasta ~2·ε_snap (0,1 con el de por defecto). */
  margenBorde?: number;
}

export function defectosMalla(modelo: ModeloAnalitico, fisico?: ModeloFisico, mapeo?: Mapeo, o: OpcionesConformidad = {}): DefectoMalla[] {
  const laminas = modelo.laminas ?? [];
  const X = (i: number): V3 => {
    const n = modelo.nudos[i]!;
    return [n.x, n.y, n.z];
  };
  const L: Lam[] = laminas.map((l) => {
    const P = l.nudos.map(X);
    // Normal de Newell (vale con un cuadrilátero algo alabeado)
    let n: V3 = [0, 0, 0];
    for (let k = 0; k < 4; k++) n = suma(n, cruz(P[k]!, P[(k + 1) % 4]!));
    const m = norma(n);
    n = m > 0 ? [n[0] / m, n[1] / m, n[2] / m] : [0, 0, 0];
    const c: V3 = [(P[0]![0] + P[1]![0] + P[2]![0] + P[3]![0]) / 4, (P[0]![1] + P[1]![1] + P[2]![1] + P[3]![1]) / 4, (P[0]![2] + P[1]![2] + P[2]![2] + P[3]![2]) / 4];
    const caja: Lam["caja"] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const p of P)
      for (let a = 0; a < 3; a++) {
        caja[a] = Math.min(caja[a]!, p[a]!);
        caja[a + 3] = Math.max(caja[a + 3]!, p[a]!);
      }
    return { P, n, c, caja };
  });
  const defectos: DefectoMalla[] = [];
  const poner = (tipo: TipoDefecto, ls: number[], donde: V3) => defectos.push({ tipo, laminas: ls, donde: [donde[0], donde[1], donde[2]] });
  const coplanarias = (a: Lam, b: Lam) => norma(cruz(a.n, b.n)) < TOL_ANGULO && Math.abs(prod(a.n, resta(b.c, a.c))) < TOL_PLANO;

  // Rejilla 3D de las cajas, para buscar las láminas junto a un punto
  let lado = 0;
  for (const l of L) lado += Math.max(l.caja[3] - l.caja[0], l.caja[4] - l.caja[1], l.caja[5] - l.caja[2]);
  lado = Math.max(1e-3, (2 * lado) / Math.max(1, L.length));
  const celda = (x: number) => Math.floor(x / lado);
  const rejilla = new Map<string, number[]>();
  L.forEach((l, i) => {
    for (let a = celda(l.caja[0]); a <= celda(l.caja[3]); a++)
      for (let b = celda(l.caja[1]); b <= celda(l.caja[4]); b++)
        for (let c = celda(l.caja[2]); c <= celda(l.caja[5]); c++) {
          const k = `${a},${b},${c}`;
          const v = rejilla.get(k);
          if (v) v.push(i);
          else rejilla.set(k, [i]);
        }
  });
  /** Láminas coplanarias con la normal n por p que contienen p (sin contar las de `salvo`). */
  const contienen = (p: V3, n: V3, salvo: readonly number[]): number[] => {
    const r: number[] = [];
    for (const i of rejilla.get(`${celda(p[0])},${celda(p[1])},${celda(p[2])}`) ?? []) {
      if (salvo.includes(i)) continue;
      const l = L[i]!;
      if (norma(cruz(l.n, n)) >= TOL_ANGULO || Math.abs(prod(l.n, resta(p, l.c))) >= TOL_PLANO) continue;
      let dentro = true;
      for (let k = 0; k < 4 && dentro; k++) {
        const [A, B] = [l.P[k]!, l.P[(k + 1) % 4]!];
        if (prod(cruz(resta(B, A), resta(p, A)), l.n) <= 1e-14) dentro = false;
      }
      if (dentro) r.push(i);
    }
    return r;
  };

  // Degeneradas: estrictamente convexas en su plano
  L.forEach((l, i) => {
    if (norma(l.n) === 0) return poner("degenerada", [i], l.c);
    for (let k = 0; k < 4; k++) {
      const [A, B, C] = [l.P[k]!, l.P[(k + 1) % 4]!, l.P[(k + 2) % 4]!];
      if (!(prod(cruz(resta(B, A), resta(C, B)), l.n) > 0)) return poner("degenerada", [i], l.c);
    }
  });

  // Aristas: quién las usa y en qué sentido
  const aristas = new Map<string, { a: number; b: number; usos: { lam: number; directa: boolean }[] }>();
  laminas.forEach((l, i) => {
    for (let k = 0; k < 4; k++) {
      const [p, q] = [l.nudos[k]!, l.nudos[(k + 1) % 4]!];
      const clave = p < q ? `${p},${q}` : `${q},${p}`;
      const x = aristas.get(clave) ?? { a: Math.min(p, q), b: Math.max(p, q), usos: [] };
      x.usos.push({ lam: i, directa: p < q });
      aristas.set(clave, x);
    }
  });
  /** El lado de la arista A→B en el que queda el centro de la lámina, en su plano: +1 o −1. */
  const ladoDe = (A: V3, B: V3, l: Lam) => Math.sign(prod(cruz(resta(B, A), resta(l.c, A)), l.n));

  // Lo dibujado: las regiones de las losas (en planta) y los anchos de cada planta
  const losaDe = new Map((fisico?.losas ?? []).map((l) => [l.id, l] as const));
  const anchosPlanta = new Map<string, Vec2[][]>();
  for (const a of mapeo?.anchos ?? []) anchosPlanta.set(a.planta, [...(anchosPlanta.get(a.planta) ?? []), a.poligono]);
  const margen = o.margenBorde ?? 0.1;

  for (const { a, b, usos } of aristas.values()) {
    const [A, B] = [X(a), X(b)];
    const m: V3 = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2];
    // Por planos
    const grupos: { lam: number; directa: boolean }[][] = [];
    for (const u of usos) {
      const g = grupos.find((x) => coplanarias(L[x[0]!.lam]!, L[u.lam]!));
      if (g) g.push(u);
      else grupos.push([u]);
    }
    for (const g of grupos) {
      if (g.length > 2) {
        poner("arista-triple", g.map((u) => u.lam), m);
        continue;
      }
      if (g.length === 2) {
        const [u, v] = [g[0]!, g[1]!];
        if (u.directa === v.directa) poner("orientacion", [u.lam, v.lam], m);
        else if (ladoDe(A, B, L[u.lam]!) === ladoDe(A, B, L[v.lam]!)) poner("solape", [u.lam, v.lam], m);
        continue;
      }
      // Arista de borde en este plano: ¿qué hay al otro lado?
      const l = L[g[0]!.lam]!;
      const t = resta(B, A);
      const lt = norma(t);
      let s = cruz(l.n, [t[0] / lt, t[1] / lt, t[2] / lt]);
      if (prod(s, resta(l.c, m)) > 0) s = [-s[0], -s[1], -s[2]];
      // En tres puntos de la arista (no sólo en su medio, que puede caer justo en la línea entre dos láminas)
      const paso = Math.min(PASO, 1e-3 * lt);
      const otras = [...new Set([0.3, 0.5, 0.7].flatMap((x) => contienen(suma(suma(A, t, x), s, paso), l.n, [g[0]!.lam])))];
      if (otras.length) {
        poner("no-conforme", [g[0]!.lam, ...otras], m);
        continue;
      }
      const p = suma(m, s, paso);
      // ¿Losa dibujada sin láminas?
      const id = mapeo?.laminas?.[g[0]!.lam]?.losa;
      const losa = id !== undefined ? losaDe.get(id) : undefined;
      if (!losa) continue;
      const q: Vec2 = [p[0], p[1]];
      if (!dentroRegion(q, losa.contorno, losa.huecos ?? [])) continue;
      if (distanciaRegion(q, losa.contorno, losa.huecos ?? []) <= margen) continue;
      if ((anchosPlanta.get(losa.planta) ?? []).some((poli) => dentroPoligono(q, poli) || distanciaPoligono(q, poli) <= 1e-6)) continue;
      poner("vacio", [g[0]!.lam], m);
    }
  }

  // Solapes por el centro: el de una lámina dentro de otra del mismo plano
  L.forEach((l, i) => {
    const otras = contienen(l.c, l.n, [i]);
    if (otras.length) poner("solape", [i, ...otras], l.c);
  });

  // Nudos de láminas duplicados
  const usados = new Set<number>(laminas.flatMap((l) => l.nudos));
  const porCelda = new Map<string, number[]>();
  const q = (x: number) => Math.round(x / TOL_DUPLICADO);
  for (const i of usados) {
    const [x, y, z] = X(i);
    for (const dx of [-1, 0, 1])
      for (const dy of [-1, 0, 1])
        for (const dz of [-1, 0, 1])
          for (const j of porCelda.get(`${q(x) + dx},${q(y) + dy},${q(z) + dz}`) ?? [])
            if (norma(resta(X(i), X(j))) <= TOL_DUPLICADO) {
              const ls = laminas.flatMap((l, k) => (l.nudos.includes(i) || l.nudos.includes(j) ? [k] : []));
              poner("duplicado", ls, X(i));
            }
    const k = `${q(x)},${q(y)},${q(z)}`;
    porCelda.set(k, [...(porCelda.get(k) ?? []), i]);
  }
  return defectos;
}

function dentroPoligono(p: Vec2, poli: readonly Vec2[]): boolean {
  let dentro = false;
  for (let i = 0, j = poli.length - 1; i < poli.length; j = i++) {
    const [a, b] = [poli[i]!, poli[j]!];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) dentro = !dentro;
  }
  return dentro;
}

function distanciaPoligono(p: Vec2, poli: readonly Vec2[]): number {
  let d = Infinity;
  for (let i = 0; i < poli.length; i++) {
    const [a, b] = [poli[i]!, poli[(i + 1) % poli.length]!];
    const ab: Vec2 = [b[0] - a[0], b[1] - a[1]];
    const l2 = ab[0] * ab[0] + ab[1] * ab[1];
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / l2)) : 0;
    d = Math.min(d, Math.hypot(p[0] - a[0] - t * ab[0], p[1] - a[1] - t * ab[1]));
  }
  return d;
}

const dentroRegion = (p: Vec2, contorno: readonly Vec2[], huecos: readonly (readonly Vec2[])[]) => dentroPoligono(p, contorno) && !huecos.some((h) => dentroPoligono(p, h));
const distanciaRegion = (p: Vec2, contorno: readonly Vec2[], huecos: readonly (readonly Vec2[])[]) => Math.min(distanciaPoligono(p, contorno), ...huecos.map((h) => distanciaPoligono(p, h)));
