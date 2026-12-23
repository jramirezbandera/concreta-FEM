/**
 * Fase EP4 (`docs/fem3d/encepados.md` §9): la referencia congelada de los encepados corridos propuestos.
 *
 *   bun validacion/ep/congelarCorridos.ts   escribe src/comprobaciones/__fixtures__/congelado-ep4.json
 *
 * Los muros de MU4, con su armado propuesto (una fila necesita el arranque del muro).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ArmadoProyecto } from "../../src/agente/armaduraBase.ts";
import type { ModeloFisico } from "../../src/compilador/fisico.ts";
import type { EncepadoCorrido } from "../../src/comprobaciones/armadoEncepadoCorrido.ts";
import { comprobarEncepados } from "../../src/comprobaciones/encepados.ts";
import { armadoPropuestoMuros, comprobarMuros } from "../../src/comprobaciones/muros.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { consultasCorrida, medianera, medianeraDosMuros, medianeraEnT, muroConPilar, nucleoU } from "../mu/modelosCorrida.ts";
import { OBRA_EP } from "./congelarEncepados.ts";
import { articulados } from "./modelosCorridos.ts";

const RAIZ = join(import.meta.dirname, "..", "..");

export const MODELOS_CONGELADOS_EP4: Record<string, { modelo: () => ModeloFisico; e: EncepadoCorrido }> = {
  "con-pilar": { modelo: muroConPilar, e: {} },
  "nucleo-u": { modelo: nucleoU, e: {} },
  medianera: { modelo: medianera, e: { lindero: "izquierda" } },
  "medianera-articulada": { modelo: () => articulados(medianera()), e: {} },
  "dos-muros-solera": { modelo: () => articulados(medianeraDosMuros()), e: { solera: true } },
  "en-t": { modelo: medianeraEnT, e: {} },
};

export function referenciaEP4({ modelo, e }: (typeof MODELOS_CONGELADOS_EP4)[string]) {
  const f = modelo();
  const q = consultasCorrida(f);
  const m = comprobarMuros(q, undefined, {}, { proponer: true });
  if (!m.valido) throw new Error(m.diagnosticos.map((d) => d.mensaje).join("\n"));
  const ids = f.muros!.map((w) => w.id);
  const muros = armadoPropuestoMuros(m.valor, undefined);
  const armado: ArmadoProyecto = { ...(muros ? { muros } : {}), encepadosCorridos: Object.fromEntries(ids.map((id) => [id, e])) };
  const r = comprobarEncepados(q, armado, OBRA_EP, { proponer: true, filas: true, ids });
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return {
    micropilote: r.valor.micropilote?.texto ?? null,
    micropilotes: r.valor.resumen.micropilotes,
    corridos: (r.valor.corridos ?? []).map((c) => ({ muro: c.muro, texto: c.texto ?? null, cumple: c.cumple, nota: c.nota ?? null, pendientes: c.pendientes.map((p) => p.motivo), maxima: c.maxima?.valor ?? null, minima: c.minima?.valor ?? null, filas: (c.filas ?? []).map((x) => ({ id: x.id, estado: x.estado, aprovechamiento: x.aprovechamiento })) })),
  };
}
export type ReferenciaEP4 = ReturnType<typeof referenciaEP4>;

if (import.meta.main) {
  await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));
  const r: Record<string, ReferenciaEP4> = {};
  for (const [k, f] of Object.entries(MODELOS_CONGELADOS_EP4)) {
    r[k] = referenciaEP4(f);
    console.log(k, r[k]!.micropilote);
    for (const c of r[k]!.corridos) console.log("  ", c.muro, c.cumple, c.texto, c.nota ?? "", c.pendientes.join("; "));
  }
  writeFileSync(join(RAIZ, "src", "comprobaciones", "__fixtures__", "congelado-ep4.json"), `${JSON.stringify(r, null, 1)}\n`);
}
