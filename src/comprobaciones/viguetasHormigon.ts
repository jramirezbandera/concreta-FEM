/**
 * Fase UN2: las viguetas de hormigón de un paño, con el armado del proyecto o con el que se propone. Lo une
 * a las demás viguetas `viguetas.ts`.
 */
import type { Consultas } from "../compilador/consultas.ts";
import type { Material, Seccion } from "../compilador/fisico.ts";
import { textoArmadoViguetas, type ArmadoViguetas, type DatosArmado } from "./armado.ts";
import { proponerViguetas } from "./armar/viguetas.ts";
import { armadoViguetas, comprobarViguetasHormigon, type ComprobacionViguetasHormigon } from "./comprobar/viguetas.ts";
import { demandasViguetas } from "./demandas/viguetas.ts";

export interface HormigonViguetas {
  origen: "proyecto" | "propuesto" | "sin-armado";
  texto?: string;
  armado?: ArmadoViguetas;
  aviso?: string;
  comprobacion: ComprobacionViguetasHormigon | null;
  pendientes: string[];
  vanos: number;
  luz: number;
  llamadas: number;
}

export function armarViguetas(q: Consultas, pano: string, ids: readonly string[], seccion: Seccion, material: Material, op: { armado?: Record<string, ArmadoViguetas>; datos?: DatosArmado; proponer?: boolean; soloSinArmado?: boolean }): HormigonViguetas {
  const nada = { origen: "sin-armado" as const, comprobacion: null, vanos: 0, luz: 0, llamadas: 0 };
  const d = demandasViguetas(q, pano, ids, seccion, material);
  if ("motivo" in d) return { ...nada, pendientes: [d.motivo] };
  if (!d.valido) return { ...nada, pendientes: d.diagnosticos.map((x) => x.mensaje) };
  const { vanos, luz } = d.valor;
  const suyo = op.armado?.[pano];
  if (op.proponer && !(op.soloSinArmado && suyo)) {
    const p = proponerViguetas(d.valor, op.datos, suyo);
    if (!p.armado) return { ...nada, vanos, luz, llamadas: p.probados, pendientes: [p.motivo!] };
    return { origen: "propuesto", texto: textoArmadoViguetas(p.armado), armado: p.armado, ...(p.aviso ? { aviso: p.aviso } : {}), comprobacion: p.comprobacion, pendientes: p.comprobacion!.pendientes, vanos, luz, llamadas: p.probados };
  }
  if (!suyo) return { ...nada, vanos, luz, pendientes: ["las viguetas no tienen armado en el proyecto"] };
  const c = comprobarViguetasHormigon(d.valor, armadoViguetas(suyo, op.datos));
  return { origen: "proyecto", texto: textoArmadoViguetas(suyo), armado: suyo, comprobacion: c, pendientes: c.pendientes, vanos, luz, llamadas: c.llamadas };
}
