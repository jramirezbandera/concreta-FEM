/**
 * El diafragma de una planta que no lo tiene escrito (C1-d): rígido, salvo en la planta más baja, en la
 * de una losa de cimentación (LC) y en una planta de madera (MD-k).
 *
 * MD-k (`docs/fem3d/madera.md`): un entablado o un tablero sobre viguetas no es un diafragma rígido sin
 * más, así que una planta cuyos forjados son todos de viguetas de madera (o, si no tiene forjados, cuyas
 * vigas son todas de madera) no lo lleva por defecto. Un tablero clavado y calculado sí puede serlo:
 * entonces se escribe `"rigido"` en la planta.
 */
import type { ModeloFisico } from "./fisico.ts";

/** Las plantas de madera de un modelo (MD-k), por su id. Las que tienen el diafragma escrito también salen. */
export function plantasDeMadera(m: Pick<ModeloFisico, "materiales" | "secciones" | "vigas" | "losas" | "panos">): Set<string> {
  const r = new Set<string>();
  const maderas = new Set((m.materiales ?? []).filter((x) => x.tipo === "madera").map((x) => x.id));
  if (!maderas.size) return r;
  const secciones = new Set((m.secciones ?? []).filter((s) => maderas.has(s.material)).map((s) => s.id));
  const losas = new Set((m.losas ?? []).map((l) => l.planta));
  const todas = (piezas: readonly { planta: string; seccion?: string }[]): Map<string, boolean> => {
    const q = new Map<string, boolean>();
    for (const p of piezas) q.set(p.planta, (q.get(p.planta) ?? true) && p.seccion !== undefined && secciones.has(p.seccion));
    return q;
  };
  const panos = todas(m.panos ?? []);
  const vigas = todas(m.vigas ?? []);
  for (const planta of new Set([...panos.keys(), ...vigas.keys()])) if (!losas.has(planta) && (panos.get(planta) ?? vigas.get(planta))) r.add(planta);
  return r;
}
