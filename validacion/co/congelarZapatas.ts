/**
 * Fase CO5 (regla de oro 1; auditoría 3, Z1-H2): la referencia congelada de las zapatas, con lo que se
 * propone de las tablas en el edificio de 3 × 3 pilares de `modelosZapatas.ts` con viento:
 *
 *  - `centradas`: todas las zapatas centradas;
 *  - `borde`: las de borde de medianera y de esquina con sus centradoras (las de `medirCentradoras.ts`),
 *    con sus vigas;
 *  - `combinada`: P4 y P7 en una combinada, con la centradora de la medianera de P1 llegando a P4
 *    (A3-11).
 *
 *   bun validacion/co/congelarZapatas.ts   escribe src/comprobaciones/__fixtures__/congelado-co5.json
 *
 * De cada zapata, viga y combinada se guarda lo propuesto, si cumple, lo pendiente y cada fila con su
 * aprovechamiento y su estado; no la combinación que manda (entre dos casi iguales cambia con el último
 * bit).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import type { Zapata, ZapataCombinada } from "../../src/comprobaciones/armado.ts";
import { comprobarZapatas } from "../../src/comprobaciones/zapatas.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { edificioZapatas } from "./modelosZapatas.ts";

const RAIZ = join(import.meta.dirname, "..", "..");

/** P1…P9 en (0|6|12, 0|6|12): P(3i+j+1) en x = 6i, y = 6j. */
const BORDE: Record<string, Zapata> = {
  P1: { linderos: ["-x", "-y"], centradoras: ["P4", "P2"] },
  P2: { linderos: ["-x"], centradoras: ["P5"] },
  P3: { linderos: ["-x", "+y"], centradoras: ["P6", "P2"] },
  P4: { linderos: ["-y"], centradoras: ["P5"] },
  P6: { linderos: ["+y"], centradoras: ["P5"] },
  P7: { linderos: ["+x", "-y"], centradoras: ["P4", "P8"] },
  P8: { linderos: ["+x"], centradoras: ["P5"] },
  P9: { linderos: ["+x", "+y"], centradoras: ["P6", "P8"] },
};
// Cada zapata con su canto (`cantosZapatas: 0`): lo que se congeló. Los cantos de la obra (§8.70), en `cantosZapatas.test.ts`
const OBRA = { terreno: { tensionAdmisible: 200, pesoEspecifico: 18, rozamiento: 0.5, tierras: 0.5 }, armado: { recubrimientoZapatas: 50, cantosZapatas: 0 }, materiales: { zapatas: "H" } };

export const MODELOS_CONGELADOS_CO5: Record<string, { zapatas?: Record<string, Zapata>; combinadas?: Record<string, ZapataCombinada> }> = {
  centradas: {},
  borde: { zapatas: BORDE },
  combinada: { zapatas: { P1: { linderos: ["-x"], centradoras: ["P4"] } }, combinadas: { ZC1: { pilares: ["P4", "P7"] } } },
};

type Filas = { id: string; aprovechamiento: number | null; estado: string }[];
export interface ReferenciaCO5 {
  zapatas: { pilar: string; tipo: string; origen: string; texto: string | null; cumple: boolean; pendientes: string[]; filas: Filas }[];
  vigas: { id: string; de: string; a: string; tipo: string; texto: string | null; cumple: boolean; pendientes: string[]; filas: Filas }[];
  combinadas: { id: string; pilares: string[]; origen: string; texto: string | null; cumple: boolean; pendientes: string[]; filas: Filas }[];
}

let consultas: Consultas | null = null;
function q(): Consultas {
  if (consultas) return consultas;
  const f = edificioZapatas({});
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return (consultas = new Consultas(f, c, r.casos, {}, r.modal));
}

export function referenciaCO5(m: (typeof MODELOS_CONGELADOS_CO5)[string]): ReferenciaCO5 {
  const p = comprobarZapatas(q(), m.zapatas, OBRA as never, { proponer: true, filas: true, ...(m.combinadas ? { combinadas: m.combinadas } : {}) });
  if (!p.valido) throw new Error(p.diagnosticos.map((d) => d.mensaje).join("\n"));
  const filas = (l: { id: string; aprovechamiento: number | null; estado: string }[] | undefined): Filas => (l ?? []).map((f) => ({ id: f.id, aprovechamiento: f.aprovechamiento, estado: f.estado }));
  return {
    zapatas: p.valor.zapatas.map((z) => ({ pilar: z.pilar, tipo: z.tipo, origen: z.origen, texto: z.texto ?? null, cumple: z.cumple, pendientes: z.pendientes.map((x) => x.motivo), filas: filas(z.filas) })),
    vigas: (p.valor.vigas ?? []).map((v) => ({ id: v.id, de: v.de, a: v.a, tipo: v.tipo, texto: v.texto ?? null, cumple: v.cumple, pendientes: v.pendientes.map((x) => x.motivo), filas: filas(v.filas) })),
    combinadas: (p.valor.combinadas ?? []).map((z) => ({ id: z.id, pilares: z.pilares, origen: z.origen, texto: z.texto ?? null, cumple: z.cumple, pendientes: z.pendientes.map((x) => x.motivo), filas: filas(z.filas) })),
  };
}

if (import.meta.main) {
  await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));
  const r: Record<string, ReferenciaCO5> = {};
  for (const [nombre, m] of Object.entries(MODELOS_CONGELADOS_CO5)) {
    r[nombre] = referenciaCO5(m);
    console.log(`${nombre}: ${r[nombre]!.zapatas.length} zapatas, ${r[nombre]!.vigas.length} vigas, ${r[nombre]!.combinadas.length} combinadas`);
  }
  writeFileSync(join(RAIZ, "src", "comprobaciones", "__fixtures__", "congelado-co5.json"), `${JSON.stringify(r, null, 1)}\n`);
}
