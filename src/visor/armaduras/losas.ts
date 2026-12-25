/**
 * El armado de las losas en el espacio: la armadura base, barra a barra (`baseDibujada`), los refuerzos
 * de su despiece (`despieceLosas.ts`), con sus patillas y sus solapes, y los cercos. Puro.
 *
 * Las de la dirección Y van por dentro de las de X, como en la comprobación. En una losa inclinada, por su
 * plano. Los cercos, donde los pone la planta: los de un nervio, uno a uno, con sus ramas; los de un ábaco o
 * una maciza, rama a rama (van por metro). La armadura de punzonamiento, en `punzonamiento3d.ts`.
 */
import type { ArmadoProyecto } from "../../agente/armaduraBase.ts";
import type { ObraProyecto } from "../../agente/obra.ts";
import { regionesLosas } from "../../agente/render/armado.ts";
import { nerviosLosa, resolverAbacos } from "../../compilador/abacos.ts";
import { cotasPlantas } from "../../compilador/cotas.ts";
import type { ModeloFisico, Vec2 } from "../../compilador/fisico.ts";
import { cotaPlano, inclinacionFisico } from "../../compilador/inclinacion.ts";
import { puntoEnRegion } from "../../compilador/poligonos.ts";
import { DATOS_ARMADO } from "../../comprobaciones/armado.ts";
import { cercosDibujados, puntosCercos, puntosCercosMetro } from "../../comprobaciones/dibujoArmado.ts";
import { idElemento } from "../../editor/armadoBarras.ts";
import { losasDespiezadas } from "../../planos/forjados.ts";
import { baseDibujada } from "../armadoBase.ts";
import type { CaraDibujada } from "../armadoPlanta.ts";
import type { Barra3D, V3 } from "./espacio.ts";

/** Qué se ve de las losas: por defecto, todo. */
export interface OpcionesLosas {
  /** Sólo lo de una cara (sin los cercos), o sólo los cercos. */
  cara?: CaraDibujada;
  /** La armadura base (por defecto, sí). */
  base?: boolean;
}

export function barrasLosas(modelo: ModeloFisico, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined, op: OpcionesLosas = {}): Barra3D[] {
  const cara = op.cara ?? "todas";
  // (con los ábacos en su sitio, también los que se dan por pilares)
  const f = resolverAbacos(modelo).modelo;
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
      const prof = (armadura: string, o: number, base = a.base): number => {
        const cara = armadura.endsWith("inf") ? "inf" : "sup";
        const deX = armadura[0] === "y" ? (base?.[`x-${cara}`]?.diametro ?? 0) / 1000 : 0;
        const x = rec + deX + o / 2000;
        return cara === "sup" ? x : l.espesor - x;
      };
      const pone = (o: number, grupo: Barra3D["grupo"], ps: V3[], elige?: string) => r.push({ p: ps, d: o, grupo, pieza: l.id, ...(elige ? { elige } : {}), tipo: "losa", planta: p.id });
      for (const b of op.base === false ? [] : baseDibujada(l, a, regiones.get(l.id), cara, Infinity)) {
        const [o, h] = [b.diametro, prof(b.armadura, b.diametro, b.abacos ? a.abacos : a.base)];
        for (const [u, v] of b.tramos) pone(o, b.cara === "superior" ? "superior" : "longitudinal", [en(u, h), en(v, h)]);
      }
      for (const x of despiece.refuerzos) {
        if (cara !== "todas" && x.x.cara !== cara) continue;
        const o = x.diametro;
        const h = prof(x.x.armadura, o, l.reticular && !x.x.porNervio && a.abacos ? a.abacos : a.base);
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
      if (cara !== "todas" && cara !== "cercos") continue;
      const region = regiones.get(l.id);
      for (const z of cercosDibujados(l.eje1, a, !!l.reticular)) {
        const o = a.cercos![z.indice]!.cercos.diametro;
        const id = idElemento(l.id, { lista: "cercos", indice: z.indice });
        const [arribaC, abajoC] = [rec + o / 2000, l.espesor - rec - o / 2000];
        // Lo que separa del eje del nervio a sus ramas de fuera
        const media = l.reticular ? Math.max(l.reticular.nervio / 2 - rec - o / 2000, 0.01) : 0;
        for (const q of z.porMetro ? puntosCercosMetro(z) : puntosCercos(z, nerviosLosa(l))) {
          if (region && !puntoEnRegion(q, region)) continue;
          const lado = (t: number): Vec2 => [q[0] + t * z.n[0], q[1] + t * z.n[1]];
          const rama = (t: number) => pone(o, "cercos", [en(lado(t), arribaC), en(lado(t), abajoC)], id);
          if (z.porMetro || z.ramas < 2) rama(0);
          else {
            r.push({ p: [en(lado(-media), arribaC), en(lado(media), arribaC), en(lado(media), abajoC), en(lado(-media), abajoC)], cerrada: true, d: o, grupo: "cercos", pieza: l.id, elige: id, tipo: "losa", planta: p.id });
            for (let i = 1; i < z.ramas - 1; i++) rama(-media + (2 * media * i) / (z.ramas - 1));
          }
        }
      }
    }
  });
  return r;
}
