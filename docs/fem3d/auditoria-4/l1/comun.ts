/**
 * Auditoría 4, parcela L1 (la cubierta inclinada en el compilador): lo común de los scripts.
 * Se lanzan desde la raíz: `bun docs/fem3d/auditoria-4/l1/<script>.ts`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { calcular } from "../../../../src/motor/calcular.ts";
import type { ModeloAnalitico, ResultadoCaso } from "../../../../src/motor/modelo.ts";
import { iniciarNucleo } from "../../../../src/nucleo/index.ts";
import { compilar, type ResultadoCompilacion } from "../../../../src/compilador/compilar.ts";
import type { ModeloFisico, OpcionesCompilacion } from "../../../../src/compilador/fisico.ts";

export type Valido = Extract<ResultadoCompilacion, { valido: true }>;

export async function nucleo(): Promise<void> {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
}

export const OP: OpcionesCompilacion = { tamanoMalla: 0.75 };

export function comp(f: ModeloFisico, op: OpcionesCompilacion = OP): ResultadoCompilacion {
  return compilar(f, op);
}

export function codigos(r: ResultadoCompilacion, niveles: readonly string[] = ["error", "aviso", "info"]): string[] {
  return [...new Set(r.diagnosticos.filter((d) => niveles.includes((d as { nivel?: string }).nivel ?? (d as { severidad?: string }).severidad ?? "error")).map((d) => d.codigo))];
}

export function diag(r: ResultadoCompilacion): string {
  const cuenta = new Map<string, number>();
  for (const d of r.diagnosticos) {
    const k = `${(d as { nivel?: string }).nivel ?? (d as { severidad?: string }).severidad ?? "?"}:${d.codigo}`;
    cuenta.set(k, (cuenta.get(k) ?? 0) + 1);
  }
  return [...cuenta].map(([k, n]) => (n > 1 ? `${k}×${n}` : k)).join(", ") || "(ninguno)";
}

export function errores(r: ResultadoCompilacion): string {
  return r.diagnosticos
    .filter((d) => ((d as { nivel?: string }).nivel ?? (d as { severidad?: string }).severidad) === "error")
    .map((d) => `${d.codigo}: ${d.mensaje.slice(0, 260)}`)
    .join("\n    ");
}

export interface Calculo {
  valido: boolean;
  casos: ResultadoCaso[];
  diagnosticos: string;
}

export function calc(m: ModeloAnalitico): Calculo {
  const r = calcular(m);
  return { valido: r.valido, casos: r.valido ? r.casos : [], diagnosticos: r.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje.slice(0, 200)}`).join(" | ") };
}

/** Resultante de las reacciones de un caso respecto al origen: [Fx, Fy, Fz, Mx, My, Mz]. */
export function reacciones(m: ModeloAnalitico, c: ResultadoCaso): number[] {
  const r = [0, 0, 0, 0, 0, 0];
  const suma = (n: number) => {
    const nd = m.nudos[n]!;
    const F = [c.reacciones[6 * n]!, c.reacciones[6 * n + 1]!, c.reacciones[6 * n + 2]!];
    const M = [c.reacciones[6 * n + 3]!, c.reacciones[6 * n + 4]!, c.reacciones[6 * n + 5]!];
    r[0]! += F[0]!;
    r[1]! += F[1]!;
    r[2]! += F[2]!;
    r[3]! += M[0]! + nd.y * F[2]! - nd.z * F[1]!;
    r[4]! += M[1]! + nd.z * F[0]! - nd.x * F[2]!;
    r[5]! += M[2]! + nd.x * F[1]! - nd.y * F[0]!;
  };
  const vistos = new Set<number>();
  for (const a of m.apoyos ?? []) if (!vistos.has(a.nudo)) (vistos.add(a.nudo), suma(a.nudo));
  return r;
}

export const fmt = (x: number, d = 3) => (Number.isFinite(x) ? x.toFixed(d) : String(x));
export const pct = (a: number, b: number) => (b === 0 ? "—" : `${(100 * (a / b - 1)).toFixed(2)} %`);

/** Área real de una lámina (dos triángulos). */
export function areaLamina(m: ModeloAnalitico, i: number): number {
  const P = m.laminas![i]!.nudos.map((n) => [m.nudos[n]!.x, m.nudos[n]!.y, m.nudos[n]!.z]);
  const a = [P[2]![0]! - P[0]![0]!, P[2]![1]! - P[0]![1]!, P[2]![2]! - P[0]![2]!];
  const b = [P[3]![0]! - P[1]![0]!, P[3]![1]! - P[1]![1]!, P[3]![2]! - P[1]![2]!];
  return 0.5 * Math.hypot(a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!);
}

/** Lo que se sale del plano el cuarto nudo de una lámina, m. */
export function alabeo(m: ModeloAnalitico, i: number): number {
  const P = m.laminas![i]!.nudos.map((n) => [m.nudos[n]!.x, m.nudos[n]!.y, m.nudos[n]!.z]);
  const u = [P[1]![0]! - P[0]![0]!, P[1]![1]! - P[0]![1]!, P[1]![2]! - P[0]![2]!];
  const v = [P[2]![0]! - P[0]![0]!, P[2]![1]! - P[0]![1]!, P[2]![2]! - P[0]![2]!];
  const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
  const L = Math.hypot(n[0]!, n[1]!, n[2]!);
  const w = [P[3]![0]! - P[0]![0]!, P[3]![1]! - P[0]![1]!, P[3]![2]! - P[0]![2]!];
  return Math.abs(w[0]! * n[0]! + w[1]! * n[1]! + w[2]! * n[2]!) / L;
}
