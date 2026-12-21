/**
 * Fase ZT2 (`docs/fem3d/comprobaciones.md` §8.49): los modelos de prueba de las zapatas corridas, las
 * combinadas y las centradoras en el cálculo (los de MU4, con sus zapatas escritas).
 */
import type { ModeloFisico } from "../../src/compilador/fisico.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import { compilar } from "../../src/compilador/compilar.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { modeloCalculo, type ModeloCalculo, type ProyectoCimentacion } from "../../src/agente/cimentacionCalculo.ts";
import { conCimentacion } from "../../src/comprobaciones/enCalculo.ts";
import { comprobarZapatas, type ComprobacionZapatas } from "../../src/comprobaciones/zapatas.ts";
import { medianera, medianeraDosMuros, medianeraEnT, medianeraL, muroConPilar, nucleoU, OBRA_CORRIDA } from "../mu/modelosCorrida.ts";

const barras = { diametro: 16, separacion: 150 };
const inferior = { transversal: barras, longitudinal: { diametro: 12, separacion: 200 } };
const par = { x: barras, y: barras };
const aislada = { B: 1.6, L: 1.6, h: 0.5, inferior: par };
const interiores = { P1: aislada, P2: aislada, P3: aislada };
const viga = { b: 0.4, h: 0.6, armado: { inferior: { n: 3, diametro: 16 }, superior: { n: 4, diametro: 16 }, cercos: { diametro: 8, separacion: 150 } } };
const hacia = (lindero: "izquierda" | "derecha") => ({ lindero, ...(lindero === "izquierda" ? { vueloDerecha: 1 } : { vueloIzquierda: 1 }), h: 0.5, inferior });

export const BALASTO = 20000;

export type Zapatas = NonNullable<ProyectoCimentacion["armado"]>;

export const MODELOS_ZT2: Record<string, () => { modelo: ModeloFisico; armado: Zapatas }> = {
  medianera: () => ({ modelo: medianera(), armado: { zapatasCorridas: { M: hacia("izquierda") }, zapatas: interiores } }),
  "medianera-articulada": () => {
    const m = medianera();
    return { modelo: { ...m, muros: m.muros!.map((w) => ({ ...w, base: "articulado" as const })) }, armado: { zapatasCorridas: { M: hacia("izquierda") }, zapatas: interiores } };
  },
  "medianera-centradoras": () => ({ modelo: medianera(), armado: { zapatasCorridas: { M: { ...hacia("izquierda"), centradoras: { P1: viga, P2: viga } } }, zapatas: interiores } }),
  "medianera-combinada": () => ({ modelo: medianera(), armado: { zapatasCorridas: { M: hacia("izquierda") }, zapatas: { P1: aislada }, zapatasCombinadas: { ZC1: { pilares: ["P2", "P3"], L: 5.6, B: 1.4, h: 0.7, inferior: par, superior: barras } } } }),
  esquina: () => ({ modelo: medianeraL(), armado: { zapatasCorridas: { M: hacia("derecha") }, zapatas: interiores } }),
  "esquina-dos-muros": () => ({ modelo: medianeraDosMuros(), armado: { zapatasCorridas: { M1: hacia("derecha"), M2: hacia("derecha") }, zapatas: interiores } }),
  te: () => ({ modelo: medianeraEnT(), armado: { zapatasCorridas: { M: hacia("izquierda"), MT: { vueloIzquierda: 0.4, vueloDerecha: 0.4, h: 0.5, inferior } }, zapatas: interiores } }),
  "pilar-en-muro": () => ({ modelo: muroConPilar(), armado: { zapatasCorridas: { M: { vueloIzquierda: 0.6, vueloDerecha: 0.6, h: 0.5, inferior } } } }),
  "nucleo-comun": () => ({ modelo: nucleoU(), armado: { zapatasCorridas: { U: { comun: { vuelo: 0.6 }, h: 0.8, inferior, superior: barras } } } }),
};

export interface CasoZT2 {
  mc: ModeloCalculo;
  q: Consultas;
  comprobacion: ComprobacionZapatas;
  diagnosticos: string[];
  /** Por caso, ΣFz aplicada en el modelo (kN). */
  aplicada: number[];
  ecuaciones: number;
}

/** El modelo con su cimentación en el cálculo (sin balasto, la base empotrada), calculado y con sus zapatas comprobadas. */
export function calcularZT2(x: { modelo: ModeloFisico; armado: Zapatas }, balasto: number | null = BALASTO): CasoZT2 {
  const p: ProyectoCimentacion = { modelo: x.modelo, obra: OBRA_CORRIDA, armado: { ...x.armado, ...(balasto === null ? {} : { cimentacionEnCalculo: { balasto } }) } };
  const mc = modeloCalculo(p);
  const c = compilar(mc.modelo);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  const q = conCimentacion(new Consultas(mc.modelo, c, r.casos, {}, r.modal), mc.cimentacion);
  const z = comprobarZapatas(q, p.armado!.zapatas, OBRA_CORRIDA, { corridas: p.armado!.zapatasCorridas, combinadas: p.armado!.zapatasCombinadas, filas: true });
  if (!z.valido) throw new Error(z.diagnosticos.map((d) => d.mensaje).join("\n"));
  return { mc, q, comprobacion: z.valor, diagnosticos: [...mc.diagnosticos, ...z.diagnosticos].map((d) => d.codigo), aplicada: r.casos.map((y) => y.cargas.F[2]), ecuaciones: r.estadisticas.ecuaciones };
}

/** ΣFz que devuelve el terreno, por caso: los muros, las losas de cimentación y las vigas apoyadas en él. */
export function delTerreno(x: CasoZT2): number[] {
  const { q, mc } = x;
  const s = new Array<number>(q.nb).fill(0);
  const c = mc.cimentacion!;
  for (const m of c.muros.keys()) {
    const t = q.terrenoMuro(m);
    if (!t.valido) throw new Error(m);
    t.valor.N.forEach((v, k) => (s[k]! += v));
  }
  // De los muelles de la losa (no de sus reacciones: el nudo de su borde lleva también el de la viga que sale de ella)
  for (const l of [...c.zapatas.values(), ...c.combinadas.values()]) {
    const t = q.mapeo.cimentacion![l]!;
    t.nudos.forEach((n, i) => q.casos.forEach((r, k) => (s[k]! += -r.u[6 * n + 2]! * t.balasto * t.areas[i]!)));
  }
  for (const v of Object.values(q.mapeo.terrenoVigas ?? {})) v.nudos.forEach((n, i) => q.casos.forEach((r, k) => (s[k]! += -r.u[6 * n + 2]! * v.balasto * v.b * v.longitudes[i]!)));
  return s;
}
