/**
 * El armado de las losas en el espacio: la armadura base, barra a barra (`baseDibujada`), y los refuerzos
 * de su despiece (`despieceLosas.ts`), con sus patillas y sus solapes. Puro.
 *
 * Las de la dirección Y van por dentro de las de X, como en la comprobación. En una losa inclinada, por su
 * plano. Los cercos de los nervios y la armadura de punzonamiento, sin dibujar.
 */
import type { ArmadoProyecto } from "../../agente/armaduraBase.ts";
import type { ObraProyecto } from "../../agente/obra.ts";
import { regionesLosas } from "../../agente/render/armado.ts";
import { cotasPlantas } from "../../compilador/cotas.ts";
import type { ModeloFisico, Vec2 } from "../../compilador/fisico.ts";
import { cotaPlano, inclinacionFisico } from "../../compilador/inclinacion.ts";
import { DATOS_ARMADO } from "../../comprobaciones/armado.ts";
import { idElemento } from "../../editor/armadoBarras.ts";
import { losasDespiezadas } from "../../planos/forjados.ts";
import { baseDibujada } from "../armadoBase.ts";
import type { Barra3D, V3 } from "./espacio.ts";

export function barrasLosas(f: ModeloFisico, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined): Barra3D[] {
  const r: Barra3D[] = [];
  const cotas = cotasPlantas(f.plantas);
  const rec = { ...DATOS_ARMADO, ...obra?.armado }.recubrimiento / 1000;
  const inc = inclinacionFisico(f);
  const regiones = regionesLosas(f.losas);
  f.plantas.forEach((p, k) => {
    for (const { l, despiece } of losasDespiezadas(f, armado, p.id, obra?.armado)) {
      const a = armado!.forjados![l.id]!;
      const plano = inc.hay ? inc.plano(l.id) : undefined;
      const arriba = (cotas[k] ?? 0) + (l.desnivel ?? 0);
      /** Un punto de la planta a `prof` m bajo la cara de arriba. */
      const en = (q: Vec2, prof: number): V3 => [q[0], q[1], (plano ? cotaPlano(plano, q[0], q[1]) : arriba) - prof * (plano ? Math.hypot(1, plano.gx, plano.gy) : 1)];
      /** A qué profundidad van las de una armadura: las de Y, por dentro de las de X. */
      const prof = (armadura: string, o: number): number => {
        const cara = armadura.endsWith("inf") ? "inf" : "sup";
        const deX = armadura[0] === "y" ? (a.base?.[`x-${cara}`]?.diametro ?? 0) / 1000 : 0;
        const x = rec + deX + o / 2000;
        return cara === "sup" ? x : l.espesor - x;
      };
      const pone = (o: number, grupo: Barra3D["grupo"], ps: V3[], elige?: string) => r.push({ p: ps, d: o, grupo, pieza: l.id, ...(elige ? { elige } : {}), tipo: "losa", planta: p.id });
      for (const b of baseDibujada(l, a, regiones.get(l.id), "todas", Infinity)) {
        const o = a.base![b.armadura]!.diametro;
        for (const [u, v] of b.tramos) pone(o, b.cara === "superior" ? "superior" : "longitudinal", [en(u, prof(b.armadura, o)), en(v, prof(b.armadura, o))]);
      }
      for (const x of despiece.refuerzos) {
        const o = x.diametro;
        const h = prof(x.x.armadura, o);
        const sube = x.x.cara === "inferior" ? -1 : 1;
        const id = idElemento(l.id, { lista: "refuerzos", indice: x.x.indice });
        const paso = x.lineas.length > 1 ? Math.abs(x.lineas[1]!.t - x.lineas[0]!.t) : 0.2;
        for (const linea of x.lineas)
          for (let m = 0; m < x.porLinea; m++) {
            // Junto a las de la base, no en su sitio; las de un nervio, una al lado de otra
            const t = linea.t + (x.x.porNervio ? (m - (x.porLinea - 1) / 2) * (o / 1000 + 0.02) : Math.min(0.03, paso / 4));
            const q = (s: number, lado = 0): Vec2 => [s * x.x.d[0] + (t + lado) * x.x.n[0], s * x.x.d[1] + (t + lado) * x.x.n[1]];
            for (const tr of linea.tramos) {
              const piezas = tr.piezas ?? [tr.s];
              piezas.forEach(([s0, s1], i) => {
                const lado = i % 2 ? o / 1000 + 0.002 : 0;
                const ps: V3[] = [en(q(s0, lado), h), en(q(s1, lado), h)];
                if (i === 0 && tr.patillas[0] > 0) ps.unshift(en(q(s0, lado), h + sube * tr.patillas[0]));
                if (i === piezas.length - 1 && tr.patillas[1] > 0) ps.push(en(q(s1, lado), h + sube * tr.patillas[1]));
                pone(o, "refuerzo", ps, id);
              });
            }
          }
      }
    }
  });
  return r;
}
