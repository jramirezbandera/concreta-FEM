/**
 * Fase EP1 (`docs/fem3d/encepados.md` §7): la referencia congelada de los encepados propuestos.
 *
 *   bun validacion/ep/congelarEncepados.ts   escribe src/comprobaciones/__fixtures__/congelado-ep1.json
 *
 * El terreno es de ejemplo (dos capas). De cada encepado se guarda el texto, si cumple, las reacciones y
 * cada fila con su aprovechamiento y su estado.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ArmadoProyecto } from "../../src/agente/armaduraBase.ts";
import type { ObraProyecto } from "../../src/agente/obra.ts";
import { leerProyecto } from "../../src/agente/proyecto.ts";
import type { ModeloFisico, OpcionesCompilacion } from "../../src/compilador/fisico.ts";
import { comprobarEncepados } from "../../src/comprobaciones/encepados.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { edificioZapatas } from "../co/modelosZapatas.ts";
import { consultasCorrida } from "../mu/modelosCorrida.ts";

const RAIZ = join(import.meta.dirname, "..", "..");

export const OBRA_EP: ObraProyecto = {
  terreno: { cota: 0, nivelFreatico: 4, capas: [{ espesor: 2, tipo: "granular", rflim: 0, nspt: 12, E: 10000 }, { espesor: 25, tipo: "cohesivo", rflim: 0.12, nspt: 20, su: 120, E: 25000 }] },
  micropilotes: { inyeccion: "IU" },
};

interface ModeloEP {
  modelo: ModeloFisico;
  opciones?: OpcionesCompilacion;
  armado?: ArmadoProyecto;
  obra?: ObraProyecto;
}

export const MODELOS_CONGELADOS_EP1: Record<string, () => ModeloEP> = {
  viento: () => ({ modelo: edificioZapatas() }),
  sismo: () => ({ modelo: edificioZapatas({ sismo: true }) }),
  // Con el tope escrito y riostras: dos micropilotes en los pilares que las tienen de lado
  "tope-y-vigas": () => ({ modelo: edificioZapatas(), obra: { micropilotes: { tope: { compresion: 600, traccion: 100, horizontal: 40 } } }, armado: { encepados: Object.fromEntries(["P1", "P2", "P3", "P4", "P5", "P6"].map((p) => [p, {}])), vigasCimentacion: { VC1: { de: "P1", a: "P2" }, VC2: { de: "P2", a: "P3" } } } }),
  vivienda: () => {
    const l = leerProyecto(readFileSync(join(RAIZ, "ejemplos", "vivienda", "proyecto.json"), "utf8"));
    if (!l.valido) throw new Error("la vivienda no se lee");
    return { modelo: l.proyecto.modelo, ...(l.proyecto.opciones ? { opciones: l.proyecto.opciones } : {}) };
  },
};

export function referenciaEP1(m: ModeloEP) {
  const q = consultasCorrida(m.modelo, m.opciones);
  const r = comprobarEncepados(q, m.armado, m.obra ?? OBRA_EP, { proponer: true, todos: true, filas: true });
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  const { segundos: _s, ...resumen } = r.valor.resumen as typeof r.valor.resumen & { segundos?: number };
  return {
    resumen: { ...resumen, hormigon: Math.round(resumen.hormigon * 1e6) / 1e6 },
    micropilote: r.valor.micropilote?.texto ?? null,
    encepados: r.valor.encepados.map((e) => ({ pilar: e.pilar, texto: e.texto ?? null, cumple: e.cumple, pendientes: e.pendientes.map((p) => p.motivo), maxima: e.maxima?.valor ?? null, minima: e.minima?.valor ?? null, filas: (e.filas ?? []).map((f) => ({ id: f.id, estado: f.estado, aprovechamiento: f.aprovechamiento })) })),
    vigas: (r.valor.vigas ?? []).map((v) => ({ id: v.id, texto: v.texto ?? null, cumple: v.cumple, momento: v.momento ?? null, aprovechamiento: v.aprovechamiento })),
  };
}
export type ReferenciaEP1 = ReturnType<typeof referenciaEP1>;

if (import.meta.main) {
  await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));
  const r: Record<string, ReferenciaEP1> = {};
  for (const [k, f] of Object.entries(MODELOS_CONGELADOS_EP1)) {
    r[k] = referenciaEP1(f());
    console.log(k, JSON.stringify(r[k]!.resumen), r[k]!.micropilote);
    for (const e of r[k]!.encepados) console.log("  ", e.pilar, e.cumple, e.texto, e.pendientes.join("; "));
    for (const v of r[k]!.vigas) console.log("  ", v.id, v.cumple, v.texto, v.momento?.toFixed(1));
  }
  writeFileSync(join(RAIZ, "src", "comprobaciones", "__fixtures__", "congelado-ep1.json"), `${JSON.stringify(r, null, 1)}\n`);
}
