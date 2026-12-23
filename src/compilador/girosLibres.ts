/**
 * Giros libres de los nudos de las barras (fase MD3, `docs/fem3d/madera.md` §8).
 *
 * En una cubierta de barras con las uniones articuladas hay nudos que no sujeta nadie al girar: una
 * cumbre en la que las dos piezas llegan articuladas, o una hilera continua, que puede rodar sobre su eje
 * porque los pares le llegan articulados. No es un fallo de la estructura (nada les da momento), pero la
 * matriz es singular y el cálculo lo daría por un mecanismo.
 *
 * Aquí se buscan esos giros, exactos: los modos con los desplazamientos nulos y sólo giros en los que
 * ninguna barra, apoyo ni restricción trabaja. A cada uno se le pone un muelle de giro a tierra en un nudo,
 * que lleva justo el momento que las cargas le dan al modo. Si es cero, el muelle no trabaja y el resultado
 * no depende de su rigidez; si alguna carga le da momento, el mecanismo es de verdad y no se toca: el
 * cálculo lo dirá. Los mecanismos con desplazamientos (una cubierta sin arriostrar) tampoco se tocan.
 */
import { marcoBarra } from "../elementos/barra.ts";
import type { ModeloAnalitico, Muelle, Vec3 } from "../motor/modelo.ts";

type Fila = { v: number; g: Vec3 }[];

const TOL = 1e-9;
const punto = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const EJES: readonly Vec3[] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

/** Lo que queda libre (base ortonormal) de un giro con las direcciones `fijas`; con los ejes globales donde se pueda. */
function libres(fijas: readonly Vec3[]): Vec3[] {
  const base: Vec3[] = [];
  const sin = (g: Vec3, bs: readonly Vec3[]): Vec3 => {
    let r: Vec3 = [...g];
    // Dos pasadas: la segunda quita lo que deja el redondeo de la primera
    for (let k = 0; k < 2; k++) for (const b of bs) r = ((p) => [r[0] - p * b[0], r[1] - p * b[1], r[2] - p * b[2]] as Vec3)(punto(r, b));
    return r;
  };
  for (const g of fijas) {
    const r = sin(g, base);
    const n = Math.hypot(...r);
    if (n > 1e-6) base.push([r[0] / n, r[1] / n, r[2] / n]);
  }
  const r: Vec3[] = [];
  while (base.length + r.length < 3) {
    // El eje global que más queda fuera de lo que ya hay
    const c = EJES.map((e) => sin(e, [...base, ...r])).sort((a, b) => Math.hypot(...b) - Math.hypot(...a))[0]!;
    const n = Math.hypot(...c);
    r.push([c[0] / n, c[1] / n, c[2] / n]);
  }
  return r;
}

export interface GiroLibre {
  muelle: Muelle;
  /** Las barras (índices) que giran con ese nudo. */
  nudos: number[];
}

/** Los muelles de los giros libres de los nudos de las barras `propias` (índices en `modelo.barras`). */
export function girosLibres(modelo: ModeloAnalitico, propias: Iterable<number>): GiroLibre[] {
  const barras = modelo.barras ?? [];
  const deNudo = new Map<number, number[]>();
  barras.forEach((b, i) => b.nudos.forEach((n) => deNudo.set(n, [...(deNudo.get(n) ?? []), i])));
  // Lo que sujeta un nudo sin mirar más: láminas, apoyos, muelles y restricciones
  const rigido = new Set<number>();
  for (const l of modelo.laminas ?? []) for (const n of l.nudos) rigido.add(n);
  const fijas = new Map<number, Vec3[]>();
  const fijar = (n: number, g: Vec3) => fijas.set(n, [...(fijas.get(n) ?? []), g]);
  for (const a of modelo.apoyos ?? []) EJES.forEach((e, k) => a.coartados[3 + k] && fijar(a.nudo, e));
  // Un muelle con algún giro, por fijo: es lo prudente (de menos se queda un mecanismo, que se avisa)
  for (const m of modelo.muelles ?? []) if (m.k.length === 36 || m.k.slice(3).some((x) => x > 0)) for (const n of m.nudos) rigido.add(n);
  /** Los giros atados entre dos nudos según un eje: la torsión de una barra o la articulación de una que descansa. */
  const lazos = new Map<number, { a: number; b: number; g: Vec3 }[]>();
  const lazo = (a: number, b: number, g: Vec3) => {
    const l = { a, b, g };
    for (const n of [a, b]) lazos.set(n, [...(lazos.get(n) ?? []), l]);
  };
  for (const r of modelo.restricciones ?? []) {
    if (r.tipo === "enlace-rigido") for (const n of [r.maestro, ...r.esclavos]) rigido.add(n);
    else if (r.tipo === "diafragma") for (const n of [r.maestro, ...r.esclavos]) fijar(n, EJES[2]!);
    else
      for (const n of r.esclavos) {
        const [m, e] = [modelo.nudos[r.maestro]!, modelo.nudos[n]!];
        const d: Vec3 = [e.x - m.x, e.y - m.y, e.z - m.z];
        // Con brazo, el giro del maestro mueve al esclavo: sólo queda el que va según el brazo
        if (Math.hypot(...d) > TOL) perpendiculares(d).forEach((g) => fijar(r.maestro, g));
        if (r.eje) lazo(n, r.maestro, unitario(r.eje));
      }
  }
  const visto = new Set<number>();
  barras.forEach((b) => {
    const [A, B] = b.nudos.map((n) => modelo.nudos[n]!) as [ModeloAnalitico["nudos"][number], ModeloAnalitico["nudos"][number]];
    const [oi, oj] = [b.offsets?.i ?? [0, 0, 0], b.offsets?.j ?? [0, 0, 0]] as [Vec3, Vec3];
    const { R } = marcoBarra([A.x + oi[0], A.y + oi[1], A.z + oi[2]], [B.x + oj[0], B.y + oj[1], B.z + oj[2]], b.vz);
    const [ex, ey, ez] = [0, 3, 6].map((k) => [R[k]!, R[k + 1]!, R[k + 2]!] as Vec3) as [Vec3, Vec3, Vec3];
    ([["i", 0, oi], ["j", 1, oj]] as const).forEach(([e, k, o]) => {
      const lib = b.liberaciones?.[e];
      const alfa = b.empotramiento?.[e] ?? 1;
      if (Math.hypot(...o) > TOL) perpendiculares(o).forEach((g) => fijar(b.nudos[k], g));
      if (alfa > 0 && !lib?.[4]) fijar(b.nudos[k], ey);
      if (alfa > 0 && !lib?.[5]) fijar(b.nudos[k], ez);
    });
    if (!b.liberaciones?.i?.[3] && !b.liberaciones?.j?.[3]) lazo(b.nudos[0], b.nudos[1], ex);
  });
  const base = new Map<number, Vec3[]>();
  const libresDe = (n: number): Vec3[] => {
    let r = base.get(n);
    if (!r) base.set(n, (r = rigido.has(n) ? [] : libres(fijas.get(n) ?? [])));
    return r;
  };
  const r: GiroLibre[] = [];
  for (const i of propias)
    for (const semilla of barras[i]!.nudos) {
      if (visto.has(semilla) || !libresDe(semilla).length) continue;
      // Los nudos atados entre sí por algún lazo que no esté ya sujeto
      const grupo = [semilla];
      visto.add(semilla);
      const filas: Fila[] = [];
      const puestos = new Set<object>();
      for (let k = 0; k < grupo.length; k++)
        for (const l of lazos.get(grupo[k]!) ?? []) {
          if (puestos.has(l)) continue;
          puestos.add(l);
          filas.push([{ v: l.a, g: l.g }, { v: l.b, g: [-l.g[0], -l.g[1], -l.g[2]] }]);
          for (const o of [l.a, l.b])
            if (!visto.has(o) && libresDe(o).length) {
              visto.add(o);
              grupo.push(o);
            }
        }
      r.push(...delGrupo(modelo, deNudo, grupo.sort((a, b) => a - b), filas, libresDe));
    }
  return r;
}

/** Los modos de un grupo de nudos (núcleo de sus lazos), con un muelle en cada uno. */
function delGrupo(modelo: ModeloAnalitico, deNudo: ReadonlyMap<number, number[]>, grupo: number[], filas: readonly Fila[], libresDe: (n: number) => Vec3[]): GiroLibre[] {
  const vars = grupo.flatMap((n) => libresDe(n).map((g) => ({ n, g })));
  const col = new Map<number, number[]>();
  vars.forEach((x, k) => col.set(x.n, [...(col.get(x.n) ?? []), k]));
  const M = filas.map((f) => {
    const x = new Float64Array(vars.length);
    for (const { v, g } of f) for (const k of col.get(v) ?? []) x[k] = x[k]! + punto(g, vars[k]!.g);
    return x;
  });
  // Escalonada reducida, con pivote total por filas
  const pivoteDe = new Map<number, number>();
  let fila = 0;
  for (let c = 0; c < vars.length && fila < M.length; c++) {
    let p = fila;
    for (let k = fila + 1; k < M.length; k++) if (Math.abs(M[k]![c]!) > Math.abs(M[p]![c]!)) p = k;
    if (Math.abs(M[p]![c]!) < 1e-6) continue;
    [M[fila], M[p]] = [M[p]!, M[fila]!];
    const piv = M[fila]!;
    const d = piv[c]!;
    for (let k = 0; k < piv.length; k++) piv[k] = piv[k]! / d;
    M.forEach((x, k) => {
      const f = x[c]!;
      if (k === fila || f === 0) return;
      for (let j = 0; j < x.length; j++) x[j] = x[j]! - f * piv[j]!;
    });
    pivoteDe.set(c, fila++);
  }
  const r: GiroLibre[] = [];
  for (let c = 0; c < vars.length; c++) {
    if (pivoteDe.has(c)) continue;
    const modo = new Map<number, Vec3>();
    const poner = (k: number, x: number) => {
      const { n, g } = vars[k]!;
      const t = modo.get(n) ?? [0, 0, 0];
      modo.set(n, [t[0] + x * g[0], t[1] + x * g[1], t[2] + x * g[2]]);
    };
    poner(c, 1);
    for (const [k, f] of pivoteDe) if (Math.abs(M[f]![c]!) > 1e-9) poner(k, -M[f]![c]!);
    if (daMomento(modelo, modo)) continue;
    const { n, g } = vars[c]!;
    // Su rigidez, la de una de sus barras: no trabaja, y así no estropea el condicionamiento
    const k = Math.max(1, ...(deNudo.get(n) ?? []).map((i) => ((b) => (b.seccion.E * Math.max(b.seccion.Iy, b.seccion.Iz)) / largo(modelo, b.nudos))(modelo.barras![i]!)));
    const K = new Array<number>(36).fill(0);
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) K[6 * (3 + a) + 3 + b] = k * g[a]! * g[b]!;
    r.push({ muelle: { id: `${modelo.nudos[n]!.id}:giro${r.filter((x) => x.muelle.nudos[0] === n).length + 1}`, nudos: [n], k: K }, nudos: [...modo.keys()] });
  }
  return r;
}

/** ¿Alguna carga trabaja en ese giro? Sólo pueden los momentos: en los nudos o puntuales en una barra que gira. */
function daMomento(modelo: ModeloAnalitico, modo: ReadonlyMap<number, Vec3>): boolean {
  for (const c of modelo.casos) {
    for (const x of c.nodales ?? []) {
      const t = modo.get(x.nudo);
      if (t && Math.abs(punto(t, x.f.slice(3))) > TOL) return true;
    }
    for (const x of c.barras ?? []) if (x.tipo === "puntual" && x.M?.some((m) => m !== 0) && modelo.barras![x.barra]!.nudos.some((n) => modo.has(n))) return true;
  }
  return false;
}

const largo = (m: ModeloAnalitico, [a, b]: readonly [number, number]) => ((A, B) => Math.max(1e-3, Math.hypot(B.x - A.x, B.y - A.y, B.z - A.z)))(m.nudos[a]!, m.nudos[b]!);
const unitario = (v: Vec3): Vec3 => ((n) => [v[0] / n, v[1] / n, v[2] / n] as Vec3)(Math.hypot(...v));
const perpendiculares = (d: Vec3): Vec3[] => libres([unitario(d)]);
