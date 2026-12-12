/**
 * Auditoría 4, parcela L2 (la rampa entre dos plantas): utilidades comunes de los scripts.
 * Se lanzan desde la raíz: `bun docs/fem3d/auditoria-4/l2/<script>.ts`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { calcular } from "../../../../src/motor/calcular.ts";
import type { ModeloAnalitico, ResultadoCalculo, ResultadoCaso } from "../../../../src/motor/modelo.ts";
import { iniciarNucleo } from "../../../../src/nucleo/index.ts";
import { compilar, type ResultadoCompilacion } from "../../../../src/compilador/compilar.ts";
import type { ModeloFisico, OpcionesCompilacion } from "../../../../src/compilador/fisico.ts";

export type Valido = Extract<ResultadoCompilacion, { valido: true }>;

export async function iniciar(): Promise<void> {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
}

export const OP: OpcionesCompilacion = { tamanoMalla: 0.75 };

/** Compila y devuelve el resultado; imprime los diagnósticos (código y, si `largo`, el mensaje). */
export function comp(f: ModeloFisico, op: OpcionesCompilacion = OP, nombre = "", largo = false): ResultadoCompilacion {
  let r: ResultadoCompilacion;
  try {
    r = compilar(f, op);
  } catch (e) {
    console.log(`  [${nombre}] compilar LANZA: ${(e as Error).message.split("\n")[0]}`);
    throw e;
  }
  const ds = r.diagnosticos.filter((d) => d.nivel !== "info");
  const txt = ds.map((d) => `${d.nivel}:${d.codigo}${largo ? ` «${d.mensaje.slice(0, 160)}»` : ""}`);
  console.log(`  [${nombre}] valido=${r.valido} diag=[${[...new Set(txt)].join(largo ? "\n      " : ", ")}]`);
  return r;
}

export function resolver(m: ModeloAnalitico): { r: ResultadoCalculo; casos: ResultadoCaso[] | null } {
  const r = calcular(m);
  if (!r.valido) {
    console.log(`  cálculo NO válido: ${[...new Set(r.diagnosticos.map((d) => `${d.codigo} «${d.mensaje.slice(0, 200)}»`))].join(" | ")}`);
    return { r, casos: null };
  }
  return { r, casos: r.casos };
}

export const reaccion = (m: ModeloAnalitico, c: ResultadoCaso, gdl = 2) => (m.apoyos ?? []).reduce((t, a) => t + c.reacciones[6 * a.nudo + gdl]!, 0);

export const nudosDe = (m: ModeloAnalitico, losa: string) => new Set(m.laminas!.filter((l) => l.id.startsWith(`${losa}:`)).flatMap((l) => [...l.nudos]));

/**
 * Pares de nudos en la misma posición 3D (a tol) que no son el mismo nudo. De cada par, si los une una
 * restricción (los dos en la misma, como maestro o esclavo) o una barra.
 */
export function coincidentes(m: ModeloAnalitico, tol = 1e-6): { a: number; b: number; unidos: boolean; pos: [number, number, number] }[] {
  const celdas = new Map<string, number[]>();
  const c = (v: number) => Math.round(v / (4 * tol));
  m.nudos.forEach((n, i) => {
    for (const dx of [0, 1]) for (const dy of [0, 1]) for (const dz of [0, 1]) {
      const k = `${Math.floor(n.x / (4 * tol)) + dx},${Math.floor(n.y / (4 * tol)) + dy},${Math.floor(n.z / (4 * tol)) + dz}`;
      let v = celdas.get(k);
      if (!v) celdas.set(k, (v = []));
      v.push(i);
    }
  });
  void c;
  const grupo = new Map<number, Set<number>>();
  (m.restricciones ?? []).forEach((r, ri) => {
    for (const n of [r.maestro, ...r.esclavos]) {
      let s = grupo.get(n);
      if (!s) grupo.set(n, (s = new Set()));
      s.add(ri);
    }
  });
  const vistos = new Set<string>();
  const out: { a: number; b: number; unidos: boolean; pos: [number, number, number] }[] = [];
  for (const v of celdas.values())
    for (let i = 0; i < v.length; i++)
      for (let j = i + 1; j < v.length; j++) {
        const [a, b] = [Math.min(v[i]!, v[j]!), Math.max(v[i]!, v[j]!)];
        if (a === b) continue;
        const [na, nb] = [m.nudos[a]!, m.nudos[b]!];
        if (Math.hypot(na.x - nb.x, na.y - nb.y, na.z - nb.z) > tol) continue;
        const k = `${a},${b}`;
        if (vistos.has(k)) continue;
        vistos.add(k);
        const [ga, gb] = [grupo.get(a), grupo.get(b)];
        const unidos = (!!ga && !!gb && [...ga].some((x) => gb.has(x))) || (m.barras ?? []).some((x) => (x.nudos[0] === a && x.nudos[1] === b) || (x.nudos[0] === b && x.nudos[1] === a));
        out.push({ a, b, unidos, pos: [na.x, na.y, na.z] });
      }
  return out;
}

/** Componentes conexas del modelo (barras, láminas, restricciones, muelles). Devuelve, por componente, sus nudos y si tiene algún apoyo. */
export function componentes(m: ModeloAnalitico): { nudos: number[]; apoyada: boolean }[] {
  const p = m.nudos.map((_, i) => i);
  const f = (x: number): number => (p[x] === x ? x : (p[x] = f(p[x]!)));
  const u = (a: number, b: number) => (p[f(a)] = f(b));
  for (const b of m.barras ?? []) u(b.nudos[0], b.nudos[1]);
  for (const l of m.laminas ?? []) for (let i = 1; i < 4; i++) u(l.nudos[0], l.nudos[i]!);
  for (const r of m.restricciones ?? []) for (const e of r.esclavos) u(r.maestro, e);
  const usados = new Set<number>();
  for (const b of m.barras ?? []) for (const n of b.nudos) usados.add(n);
  for (const l of m.laminas ?? []) for (const n of l.nudos) usados.add(n);
  for (const r of m.restricciones ?? []) for (const n of [r.maestro, ...r.esclavos]) usados.add(n);
  const g = new Map<number, number[]>();
  for (const n of usados) {
    const r = f(n);
    let v = g.get(r);
    if (!v) g.set(r, (v = []));
    v.push(n);
  }
  const apoyados = new Set([...(m.apoyos ?? []).map((a) => a.nudo), ...(m.muelles ?? []).flatMap((x) => [...x.nudos])]);
  return [...g.values()].map((nudos) => ({ nudos, apoyada: nudos.some((n) => apoyados.has(n)) }));
}

/** Nudos del modelo que no usa ningún elemento ni restricción ni apoyo (huérfanos). */
export function huerfanos(m: ModeloAnalitico): number[] {
  const usados = new Set<number>();
  for (const b of m.barras ?? []) for (const n of b.nudos) usados.add(n);
  for (const l of m.laminas ?? []) for (const n of l.nudos) usados.add(n);
  for (const r of m.restricciones ?? []) for (const n of [r.maestro, ...r.esclavos]) usados.add(n);
  return m.nudos.map((_, i) => i).filter((i) => !usados.has(i));
}

/** Resultante [Fx, Fy, Fz] de las reacciones de un caso. */
export const resultanteReacciones = (m: ModeloAnalitico, c: ResultadoCaso): [number, number, number] => [reaccion(m, c, 0), reaccion(m, c, 1), reaccion(m, c, 2)];

export const fmt = (x: number, d = 3) => (Number.isFinite(x) ? x.toFixed(d) : String(x));

/** Área real de las láminas de una losa en el modelo analítico (dos triángulos). */
export function areaLaminas(m: ModeloAnalitico, losa: string): number {
  let A = 0;
  for (const l of m.laminas!) {
    if (!l.id.startsWith(`${losa}:`)) continue;
    const P = l.nudos.map((n) => m.nudos[n]!);
    const tri = (a: (typeof P)[number], b: (typeof P)[number], c: (typeof P)[number]) => {
      const [ux, uy, uz] = [b.x - a.x, b.y - a.y, b.z - a.z];
      const [vx, vy, vz] = [c.x - a.x, c.y - a.y, c.z - a.z];
      return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    };
    A += tri(P[0]!, P[1]!, P[2]!) + tri(P[0]!, P[2]!, P[3]!);
  }
  return A;
}

/** Informe de un escenario: diagnósticos, lados de la rampa (compartidos, en restricción, apoyados, libres), componentes, coincidentes y flecha. */
export function informe(nombre: string, f: ModeloFisico, idRampa = "R", zBajo = 3, zAlto = 6, op = OP): void {
  console.log(`\n=== ${nombre}`);
  let r;
  try {
    r = comp(f, op, nombre, true);
  } catch {
    return;
  }
  if (!r.valido) return;
  const m = (r as Valido).modelo;
  const R = nudosDe(m, idRampa);
  if (!R.size) {
    console.log("  la rampa no tiene láminas");
    return;
  }
  const otros = new Set(m.laminas!.filter((l) => !l.id.startsWith(`${idRampa}:`)).flatMap((l) => [...l.nudos]));
  const enRestr = new Set((m.restricciones ?? []).flatMap((x) => [x.maestro, ...x.esclavos]));
  const apoy = new Set((m.apoyos ?? []).map((a) => a.nudo));
  const lado = (z: number) => [...R].filter((n) => Math.abs(m.nudos[n]!.z - z) < 1e-6);
  for (const [txt, z] of [["bajo", zBajo], ["alto", zAlto]] as const) {
    const l = lado(z);
    const comp2 = l.filter((n) => otros.has(n)).length;
    const res = l.filter((n) => !otros.has(n) && enRestr.has(n)).length;
    const ap = l.filter((n) => apoy.has(n)).length;
    const libres = l.filter((n) => !otros.has(n) && !enRestr.has(n) && !apoy.has(n)).length;
    console.log(`  lado ${txt} (z=${z}): ${l.length} nudos; compartidos con otra losa ${comp2}, en restricción ${res}, apoyados ${ap}, LIBRES ${libres}`);
  }
  const cs = componentes(m);
  console.log(`  componentes conexas: ${cs.length} (sin apoyo: ${cs.filter((c) => !c.apoyada).length})`);
  const co = coincidentes(m).filter((x) => !x.unidos);
  console.log(`  pares de nudos coincidentes sin unir: ${co.length}${co.length ? ` (p. ej. ${co.slice(0, 3).map((x) => `${x.a}/${x.b}@${x.pos.map((v) => fmt(v, 2)).join(",")}`).join("; ")})` : ""}`);
  console.log(`  hipótesis de rampas: ${(r as Valido).hipotesis.some((h) => h.includes("Rampas (LI2)")) ? "sí" : "NO (no es rampa)"}`);
  const { casos } = resolver(m);
  if (!casos) return;
  const uz = Math.min(...[...R].map((n) => casos[0]!.u[6 * n + 2]!));
  console.log(`  G: ΣRz=${fmt(reaccion(m, casos[0]!), 2)} kN; flecha mínima de la rampa uz=${fmt(1000 * uz, 2)} mm`);
}

