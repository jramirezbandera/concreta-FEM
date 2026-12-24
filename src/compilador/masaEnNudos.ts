/**
 * VS6 (`docs/fem3d/viento-sismo.md` §15): cuándo la masa del sismo se queda en los nudos, y sus niveles.
 *
 * Los modos salen de los tres GDL de cada diafragma rígido (VS2) mientras todo lo que pesa es de alguno.
 * Dejan de valer, y la masa se queda en su sitio (`src/motor/modalNudos.ts`), con:
 * - una planta con forjado o vigas y sin diafragma rígido (semirrígida o de madera), que no sea la más
 *   baja ni la de una losa de cimentación;
 * - un forjado inclinado o una rampa, cuyos nudos van fuera del diafragma (LI-a);
 * - barras con algún nudo suelto: una cubierta de barras, un altillo;
 * - ningún diafragma en todo el modelo.
 *
 * Cada nivel es una planta: con él se dan las masas, los cortantes y la excentricidad accidental. Los
 * nudos entre plantas (las filas de un muro, una rampa, un pilar partido) van al más cercano.
 */
import type { ModeloAnalitico } from "../motor/modelo.ts";
import type { Mapeo } from "./mapeo.ts";
import { diafragmaDe } from "./piezas.ts";
import type { Contexto } from "./validar.ts";

export interface MasaEnNudos {
  nudos: NonNullable<NonNullable<ModeloAnalitico["modal"]>["nudos"]>;
  /** Por qué, para la hipótesis del cálculo. */
  motivo: string;
}

/** `propio(i)`: el nudo de la topología del nudo analítico i (con `z` o `rampa` si no está en la cota de su planta), si lo tiene. */
export function masaEnNudos(ctx: Contexto, modelo: ModeloAnalitico, mapeo: Mapeo, propio: (i: number) => { k: number; z?: number; rampa?: unknown } | undefined): MasaEnNudos | null {
  const restricciones = modelo.restricciones ?? [];
  const cimentacion = new Set(ctx.losas.filter((l) => l.losa.cimentacion !== undefined).map((l) => l.losa.planta));
  const sinDiafragma = ctx.plantas
    .filter((p, k) => k !== ctx.plantaBaja && !cimentacion.has(p.id) && diafragmaDe(ctx, k) !== "rigido" && (ctx.losas.some((l) => l.losa.planta === p.id) || ctx.panos.some((x) => x.pano.planta === p.id) || ctx.vigas.some((v) => v.planta === p.id)))
    .map((p) => p.id);
  const inclinados = [...ctx.losas.filter((l) => l.plano).map((l) => l.losa.id), ...ctx.panos.filter((p) => p.plano).map((p) => p.pano.id)];

  // Los nudos que se mueven con un diafragma, también por un enlace rígido, y los apoyados
  const sujeto = new Uint8Array(modelo.nudos.length);
  for (const r of restricciones) if (r.tipo === "diafragma") for (const n of [r.maestro, ...r.esclavos]) sujeto[n] = 1;
  for (const a of modelo.apoyos ?? []) if (a.coartados[0] && a.coartados[1]) sujeto[a.nudo] = 1;
  for (let cambia = true; cambia; ) {
    cambia = false;
    for (const r of restricciones)
      if (r.tipo === "enlace-rigido" && sujeto[r.maestro])
        for (const n of r.esclavos)
          if (!sujeto[n]) {
            sujeto[n] = 1;
            cambia = true;
          }
  }
  const barras = new Set<string>();
  (modelo.barras ?? []).forEach((b, i) => {
    if (mapeo.barras[i]!.tipo === "barra" && b.nudos.some((n) => !sujeto[n])) barras.add(mapeo.barras[i]!.pieza);
  });
  const ninguno = !restricciones.some((r) => r.tipo === "diafragma");
  if (!sinDiafragma.length && !inclinados.length && !barras.size && !ninguno) return null;

  const lista = (ids: readonly string[]) => (ids.length > 6 ? `${ids.slice(0, 6).join(", ")} y ${ids.length - 6} más` : ids.join(", "));
  const motivos = [
    ...(sinDiafragma.length ? [`${sinDiafragma.length === 1 ? "la planta" : "las plantas"} ${lista(sinDiafragma)} no ${sinDiafragma.length === 1 ? "tiene" : "tienen"} diafragma rígido`] : []),
    ...(inclinados.length ? [`${inclinados.length === 1 ? "el forjado inclinado" : "los forjados inclinados"} ${lista(inclinados)} no ${inclinados.length === 1 ? "es" : "son"} de ninguno`] : []),
    ...(barras.size ? [`${barras.size === 1 ? "la barra" : "las barras"} ${lista([...barras].sort())} no ${barras.size === 1 ? "llega" : "llegan"} a ninguno por algún extremo`] : []),
  ];
  const nivelDe = new Map(ctx.plantas.map((p, k) => [p.id, k] as const));
  return {
    motivo: motivos.length ? motivos.join("; ") : "ninguna planta tiene diafragma rígido",
    nudos: {
      niveles: ctx.plantas.map((p, k) => {
        const d = restricciones.findIndex((r, i) => r.tipo === "diafragma" && mapeo.restricciones[i]!.planta === p.id);
        return { id: p.id, z: ctx.cotas[k]!, ...(d >= 0 ? { diafragma: d } : {}) };
      }),
      nivel: modelo.nudos.map((_, i) => {
        const nd = propio(i);
        if (nd) return nd.z === undefined && nd.rampa === undefined ? nd.k : -1;
        return nivelDe.get(mapeo.nudos[i]!.planta) ?? -1;
      }),
    },
  };
}
