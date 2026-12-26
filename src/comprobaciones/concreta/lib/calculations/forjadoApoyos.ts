// Armadura en los apoyos del forjado, como comprobaciones.
//
// Las cifras son las que dibuja la vista «Vano» (forjadoLey.ts): hasta el
// 2026-12-25 sólo salían ahí, en ámbar, y el veredicto no se enteraba.

import { type ForjadosInputs } from '../../data/defaults.ts';
import { getFyd } from '../../data/materials.ts';
import { formatQuantity } from '../units/format.ts';
import { leyDelVano } from './forjadoLey.ts';
import type { ForjadosResult } from './rcSlabs.ts';
import { detailingStatus, type CheckRow } from './types.ts';

export function filasApoyos(inp: ForjadosInputs, result: ForjadosResult): { vano: CheckRow[]; apoyo: CheckRow[] } {
  const ley = leyDelVano(inp, result);
  const vano: CheckRow[] = [];
  const apoyo: CheckRow[] = [];
  if (!ley) return { vano, apoyo };
  const reticular = result.variant === 'reticular';
  const fyd = getFyd(inp.fyk as number);
  // Los dos lados de un vano simétrico dan lo mismo: una fila por tipo de apoyo.
  const vistos = new Set<string>();
  for (const a of ley.anclajes) {
    if (vistos.has(a.tipo)) continue;
    vistos.add(a.tipo);
    const extremo = a.tipo === 'extremo';
    if (a.inferior && a.inferior.AsMin > 0) {
      // En el extremo la barra ancla además FEd = |VEd|·al/z (9.3).
      const AsF = extremo ? (a.inferior.FEd * 1000) / fyd : 0;
      const min = Math.max(a.inferior.AsMin, AsF);
      const util = a.inferior.As > 0 ? min / a.inferior.As : Infinity;
      vano.push({
        id: `apoyo-inf-${a.tipo}`,
        description: `Armadura inferior que llega al apoyo ${a.tipo}`,
        value: `As = ${a.inferior.As.toFixed(0)} mm²`,
        limit: AsF > a.inferior.AsMin
          ? `≥ FEd/fyd = ${AsF.toFixed(0)} mm²`
          : `≥ ${a.inferior.beta === 0.5 ? '1/2 de la calculada en el vano' : '1/4 de la del vano'} = ${a.inferior.AsMin.toFixed(0)} mm²`,
        utilization: util,
        status: detailingStatus(util),
        article: !extremo ? 'CE Anejo 19 §9.2.1.5(1)' : a.inferior.beta === 0.5 ? 'CE Anejo 19 §9.3.1.2(1)' : 'CE Anejo 19 §9.2.1.4',
      });
    }
    if (extremo && a.superior && a.superior.MRdMin > 0) {
      const util = a.superior.MRd > 0 ? a.superior.MRdMin / a.superior.MRd : Infinity;
      apoyo.push({
        id: 'apoyo-sup-extremo',
        description: 'Armadura superior en el apoyo extremo (empotramiento parcial)',
        value: `MRd = ${formatQuantity(a.superior.MRd, 'moment', 'si')}`,
        limit: `≥ 0,15·Md+ = ${formatQuantity(a.superior.MRdMin, 'moment', 'si')}`,
        valueNum: a.superior.MRd, valueQty: 'moment',
        limitNum: a.superior.MRdMin, limitQty: 'moment',
        utilization: util,
        status: detailingStatus(util),
        article: reticular ? 'CE Anejo 19 §9.2.1.2(1)' : 'CE Anejo 19 §9.3.1.2(2)',
      });
    }
  }
  return { vano, apoyo };
}
