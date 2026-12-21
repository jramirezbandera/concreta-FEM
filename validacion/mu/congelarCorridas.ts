/**
 * Fase MU4 (docs/fem3d/muros.md §11): la referencia congelada de la zapata corrida.
 *
 *   bun validacion/mu/congelarCorridas.ts     escribe src/comprobaciones/__fixtures__/congelado-mu4.json
 *
 * Diez modelos (con el núcleo en U, que acaba en una zapata común): el muro suelto (centrada), el muro con un pilar, la medianera con sus tres maneras de
 * equilibrarse (uniforme, lineal y con centradoras), la esquina de dos medianeras con una carga en el
 * vértice (§14, uniforme y lineal), el muestrario y el núcleo de la app (con viento y el sismo del programa). De cada muro, la zapata propuesta, si cumple, lo pendiente y cada fila con
 * su aprovechamiento y su estado; de las zapatas aisladas, qué pilares la llevan y lo que reciben de
 * las centradoras. No la combinación que manda (entre dos casi iguales cambia con el último bit).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ObraProyecto } from "../../src/agente/obra.ts";
import type { Consultas } from "../../src/compilador/consultas.ts";
import type { ModeloFisico } from "../../src/compilador/fisico.ts";
import type { ZapataCorrida } from "../../src/comprobaciones/armadoCorridas.ts";
import type { ArmadoMuro } from "../../src/comprobaciones/armadoMuros.ts";
import { comprobarZapatas } from "../../src/comprobaciones/zapatas.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { consultasMU3, MODELOS_CONGELADOS_MU3 } from "./congelarMuros.ts";
import { consultasCorrida, medianera, medianeraL, muroConPilar, muroSuelto, nucleoU, OBRA_CORRIDA } from "./modelosCorrida.ts";

const RAIZ = join(import.meta.dirname, "..", "..");

interface ModeloMU4 {
  q: () => Consultas;
  obra: ObraProyecto;
  corridas?: Record<string, ZapataCorrida>;
  armadoMuros?: Record<string, ArmadoMuro>;
}

const ARMADO: ArmadoMuro = { vertical: { izquierda: { diametro: 16, separacion: 150 }, derecha: { diametro: 12, separacion: 200 } }, horizontal: { izquierda: { diametro: 10, separacion: 200 }, derecha: { diametro: 10, separacion: 200 } } };
const TERRENO = { terreno: { tensionAdmisible: 200 } } as ObraProyecto;
const ARMADO_FUERTE: ArmadoMuro = { vertical: { izquierda: { diametro: 16, separacion: 100 }, derecha: { diametro: 20, separacion: 100 } }, horizontal: { izquierda: { diametro: 10, separacion: 200 }, derecha: { diametro: 10, separacion: 200 } } };

/** La esquina de dos medianeras (`medianeraL`) con 300 kN más en el vértice (un pilar de las plantas de arriba). */
export function medianeraEsquina(): ModeloFisico {
  const f = medianeraL();
  return { ...f, cargas: [...(f.cargas ?? []), { tipo: "puntual", id: "esquina", caso: "CM", planta: "N1", x: 0, y: 0, F: [0, 0, -300] }] } as ModeloFisico;
}

export const MODELOS_CONGELADOS_MU4: Record<string, ModeloMU4> = {
  "muro-suelto": { q: () => consultasCorrida(muroSuelto()), obra: OBRA_CORRIDA },
  "muro-con-pilar": { q: () => consultasCorrida(muroConPilar()), obra: OBRA_CORRIDA },
  "medianera-uniforme": { q: () => consultasCorrida(medianera()), obra: OBRA_CORRIDA, corridas: { M: { lindero: "izquierda" } }, armadoMuros: { M: ARMADO } },
  "medianera-lineal": { q: () => consultasCorrida(medianera()), obra: OBRA_CORRIDA, corridas: { M: { lindero: "izquierda", reparto: "lineal" } } },
  "medianera-centradoras": { q: () => consultasCorrida(medianera()), obra: OBRA_CORRIDA, corridas: { M: { lindero: "izquierda", centradoras: { P1: {}, P2: {}, P3: {} } } } },
  "nucleo-comun": { q: () => consultasCorrida(nucleoU()), obra: OBRA_CORRIDA },
  // §14: la esquina de dos medianeras, con una carga en el vértice, con reparto uniforme y lineal
  "medianera-esquina": { q: () => consultasCorrida(medianeraEsquina()), obra: OBRA_CORRIDA, corridas: { M: { lindero: "derecha" } }, armadoMuros: { M: ARMADO_FUERTE } },
  "medianera-esquina-lineal": { q: () => consultasCorrida(medianeraEsquina()), obra: OBRA_CORRIDA, corridas: { M: { lindero: "derecha", reparto: "lineal" } } },
  muestrario: { q: () => consultasMU3(MODELOS_CONGELADOS_MU3.muestrario!()), obra: TERRENO },
  "nucleo-sismo": { q: () => consultasMU3(MODELOS_CONGELADOS_MU3["nucleo-sismo"]!()), obra: TERRENO },
};

export interface ReferenciaMU4 {
  resumen: { corridas: number; cumplen: number; noCumplen: number; sinZapata: number };
  corridas: { muro: string; zapata: ZapataCorrida | null; cumple: boolean; rigida: boolean | null; pendientes: string[]; modos: string[]; pilares: string[]; filas: { id: string; aprovechamiento: number | null; estado: string }[] }[];
  zapatas: { pilar: string; texto: string | null; cumple: boolean; descargas: [string, number, number][] }[];
}

export function referenciaMU4(m: ModeloMU4): ReferenciaMU4 {
  const r = comprobarZapatas(m.q(), undefined, m.obra, { proponer: true, filas: true, ...(m.corridas ? { corridas: m.corridas } : {}), ...(m.armadoMuros ? { armadoMuros: m.armadoMuros } : {}) });
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return {
    resumen: r.valor.resumenCorridas!,
    corridas: (r.valor.corridas ?? []).map((z) => ({
      muro: z.muro,
      zapata: z.zapata ?? null,
      cumple: z.cumple,
      rigida: z.rigida ?? null,
      pendientes: z.pendientes.map((p) => p.motivo),
      modos: (z.tramos ?? []).map((t) => t.modo),
      pilares: z.pilares,
      filas: (z.filas ?? []).map((f) => ({ id: f.id, aprovechamiento: Number.isFinite(f.aprovechamiento) ? f.aprovechamiento : null, estado: f.estado })),
    })),
    zapatas: r.valor.zapatas.map((z) => ({ pilar: z.pilar, texto: z.texto ?? null, cumple: z.cumple, descargas: (z.descargas ?? []).map((d) => [d.de, d.minima, d.maxima]) })),
  };
}

if (import.meta.main) {
  await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));
  const salida: Record<string, ReferenciaMU4> = {};
  for (const [nombre, m] of Object.entries(MODELOS_CONGELADOS_MU4)) {
    const t0 = performance.now();
    const s = (salida[nombre] = referenciaMU4(m));
    console.log(nombre, `${((performance.now() - t0) / 1000).toFixed(1)} s`, JSON.stringify(s.resumen), s.corridas.map((z) => `${z.muro}: ${z.modos.join("/")}, ${z.filas.length} filas, ${z.cumple ? "cumple" : `NO cumple (${z.pendientes.join("; ")})`}`).join("; "), `· ${s.zapatas.length} aisladas`);
  }
  writeFileSync(join(RAIZ, "src", "comprobaciones", "__fixtures__", "congelado-mu4.json"), JSON.stringify(salida, null, 1) + "\n", "utf8");
}
