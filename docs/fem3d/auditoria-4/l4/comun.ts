/** Auditoría 4, parcela L4: lo común de los scripts (se lanzan desde la raíz: `bun docs/fem3d/auditoria-4/l4/x.ts`). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../../../src/compilador/compilar.ts";
import { Consultas } from "../../../../src/compilador/consultas.ts";
import type { ModeloFisico } from "../../../../src/compilador/fisico.ts";
import { demandasLosa, type DemandasLosa } from "../../../../src/comprobaciones/demandas/losas.ts";
import { calcular } from "../../../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../../../src/nucleo/index.ts";
import { conjuntoCombinaciones } from "../../../../src/agente/combinaciones.ts";
import { SITUACIONES_ELU } from "../../../../src/comprobaciones/demandas/pilares.ts";

export async function nucleo(): Promise<void> {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
}

export function resolver(f: ModeloFisico) {
  const c = compilar(f);
  if (!c.valido) throw new Error("no compila: " + c.diagnosticos.filter((d) => d.severidad === "error").map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error("no calcula: " + r.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  return { c, r, q: new Consultas(f, c, r.casos, {}, r.modal) };
}

export function demandas(q: Consultas, id: string): DemandasLosa {
  const d = demandasLosa(q, id);
  if (!d.valido) throw new Error(d.diagnosticos.map((x) => x.mensaje).join("\n"));
  return d.valor;
}

export function elu(q: Consultas) {
  const e = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: [...SITUACIONES_ELU] });
  if (!e.valido) throw new Error("sin combinaciones de ELU");
  return e.valor;
}

/** Con acciones: G (pp), CM (G, 1,5) y Q (uso-G, 1), como `validacion/li/comprobacion.ts`. */
export function cargada(f: ModeloFisico, extra: Partial<ModeloFisico> = {}): ModeloFisico {
  const ids = [...(f.losas ?? []).map((l) => ({ losa: l.id })), ...(f.panos ?? []).map((p) => ({ pano: p.id }))];
  return {
    ...f,
    casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-G1" } }],
    cargas: [
      ...ids.map((l, i) => ({ tipo: "superficie" as const, id: `cm-${i}`, caso: "CM", planta: "N1", ...l, q: [0, 0, -1.5] as [number, number, number] })),
      ...ids.map((l, i) => ({ tipo: "superficie" as const, id: `q-${i}`, caso: "Q", planta: "N1", ...l, q: [0, 0, -1] as [number, number, number] })),
    ],
    acciones: { imperfeccion: { aplicar: false } },
    ...extra,
  } as ModeloFisico;
}

export const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : String(x));
export const f2 = (x: number) => (Number.isFinite(x) ? x.toFixed(2) : String(x));
export const f3 = (x: number) => (Number.isFinite(x) ? x.toFixed(3) : String(x));
