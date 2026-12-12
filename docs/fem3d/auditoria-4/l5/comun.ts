/**
 * Auditoría 4, parcela L5: utilidades comunes de los scripts.
 * Se lanzan desde la raíz: `bun docs/fem3d/auditoria-4/l5/<script>.ts`.
 */
import { VERSION_ESQUEMA, type Proyecto } from "../../../../src/agente/proyecto.ts";
import { resultanteAnalitica } from "../../../../src/compilador/cargas.ts";
import { compilar } from "../../../../src/compilador/compilar.ts";
import type { ModeloFisico } from "../../../../src/compilador/fisico.ts";
import { inclinacionFisico } from "../../../../src/compilador/inclinacion.ts";
import { aplicar, type Operacion } from "../../../../src/editor/operaciones.ts";
import { calcular } from "../../../../src/motor/calcular.ts";

export const proyecto = (modelo: ModeloFisico): Proyecto => ({ esquema: VERSION_ESQUEMA, modelo }) as Proyecto;

/** Todos los ids del modelo que tienen geometría. */
export function todos(m: ModeloFisico): string[] {
  const r: string[] = [];
  for (const c of ["pilares", "vigas", "barras", "apoyos", "cargas", "losas", "apoyosLineales", "muros", "panos"] as const) for (const o of (m[c] ?? []) as { id: string }[]) r.push(o.id);
  return r;
}

export function aplicado(m: ModeloFisico, o: Operacion): { ok: true; modelo: ModeloFisico } | { ok: false; error: string } {
  const a = aplicar(proyecto(m), o);
  if (!a.ok) return { ok: false, error: a.errores.map((e) => `${e.codigo}: ${e.mensaje}`).join(" | ") };
  return { ok: true, modelo: JSON.parse(JSON.stringify(a.proyecto.modelo)) as ModeloFisico };
}

export interface Resumen {
  valido: boolean;
  errores: string[];
  avisos: string[];
  nudos: number;
  zmax: number;
  zmin: number;
  pendientes: Record<string, number>;
  /** Suma de reacciones verticales por caso. */
  fz: number[];
}

export function resumenCompilado(m: ModeloFisico, conCalculo = false): Resumen {
  const c = compilar(m);
  const inc = inclinacionFisico(m);
  const pendientes: Record<string, number> = {};
  for (const l of [...(m.losas ?? []), ...(m.panos ?? [])]) {
    const p = inc.plano(l.id);
    if (p) pendientes[l.id] = p.pendiente;
  }
  const errores = c.diagnosticos.filter((d) => d.severidad === "error").map((d) => `${d.codigo}: ${d.mensaje.slice(0, 160)}`);
  const avisos = c.diagnosticos.filter((d) => d.severidad === "aviso").map((d) => d.codigo);
  if (!c.valido) return { valido: false, errores, avisos, nudos: 0, zmax: Number.NaN, zmin: Number.NaN, pendientes, fz: [] };
  const zs = c.modelo.nudos.map((n) => n.z);
  void conCalculo;
  void calcular;
  const fz = c.modelo.casos.map((_, i) => resultanteAnalitica(c.modelo, i, [0, 0, 0]).F[2]);
  return { valido: true, errores, avisos, nudos: c.modelo.nudos.length, zmax: Math.max(...zs), zmin: Math.min(...zs), pendientes, fz };
}

export const f = (x: number, d = 4) => (Number.isFinite(x) ? x.toFixed(d) : String(x));
