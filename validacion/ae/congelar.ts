/**
 * Fase AE (`docs/fem3d/acero.md`): la referencia congelada de las comprobaciones de acero del
 * edificio de `modelos.ts`, en S275, en S355 y con la cubierta cargada el triple.
 *
 *   bun validacion/ae/congelar.ts     escribe src/comprobaciones/__fixtures__/congelado-ae.json
 *
 * De cada tramo de pilar, vano de viga y barra se guarda su perfil, si cumple, lo pendiente y cada
 * fila con su aprovechamiento y su estado. No la combinación que manda: entre dos casi iguales cambia
 * con el último bit.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import type { ModeloFisico } from "../../src/compilador/fisico.ts";
import type { DatosAceroProyecto } from "../../src/comprobaciones/acero/perfil.ts";
import { comprobarBarras } from "../../src/comprobaciones/barras.ts";
import { comprobarPilares } from "../../src/comprobaciones/pilares.ts";
import { comprobarVigas } from "../../src/comprobaciones/vigas.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { edificioAcero } from "./modelos.ts";

const RAIZ = join(import.meta.dirname, "..", "..");

export const MODELOS_CONGELADOS_AE: Record<string, () => { modelo: ModeloFisico; acero?: DatosAceroProyecto }> = {
  "edificio-acero": () => ({ modelo: edificioAcero() }),
  "edificio-acero-s355": () => ({ modelo: edificioAcero({ acero: "S355" }) }),
  "edificio-acero-cubierta-x3": () => ({ modelo: edificioAcero({ cubierta: 3 }) }),
  "edificio-acero-escrito": () => ({ modelo: edificioAcero(), acero: { S4: { betaY: 2, betaZ: 1.5 }, "CUB-X0": { lcrSup: 2 }, "CUB-Y1": { lcrSup: 0, lcrInf: 2.5 }, D1: { betaY: 0.7, betaZ: 0.7 } } }),
};

interface Pieza {
  id: string;
  texto: string | null;
  cumple: boolean;
  pendientes: string[];
  filas: { id: string; aprovechamiento: number | null; estado: string }[];
}

export interface ReferenciaAE {
  resumen: { pilares: unknown; vigas: unknown; barras: unknown };
  tramos: Pieza[];
  vanos: Pieza[];
  barras: Pieza[];
}

export function consultasDe(modelo: ModeloFisico): Consultas {
  const c = compilar(modelo);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return new Consultas(modelo, c, r.casos, {}, r.modal);
}

export function referenciaAE(m: { modelo: ModeloFisico; acero?: DatosAceroProyecto }): ReferenciaAE {
  const q = consultasDe(m.modelo);
  const op = { filas: true, ...(m.acero ? { acero: m.acero } : {}) };
  const p = comprobarPilares(q, undefined, undefined, op);
  const v = comprobarVigas(q, undefined, undefined, op);
  const b = comprobarBarras(q, op);
  if (!p.valido || !v.valido || !b.valido) throw new Error([p, v, b].flatMap((x) => x.diagnosticos).map((d) => d.mensaje).join("\n"));
  const sinLlamadas = <T extends { llamadas: number }>(r: T) => {
    const { llamadas: _l, ...resto } = r;
    return resto;
  };
  const pieza = (id: string, t: { texto?: string; cumple: boolean; pendientes: { motivo: string }[]; filas?: { id: string; aprovechamiento: number | null; estado: string }[] }): Pieza => ({
    id,
    texto: t.texto ?? null,
    cumple: t.cumple,
    pendientes: t.pendientes.map((y) => y.motivo),
    filas: (t.filas ?? []).map((f) => ({ id: f.id, aprovechamiento: f.aprovechamiento, estado: f.estado })),
  });
  return {
    resumen: { pilares: sinLlamadas(p.valor.resumen), vigas: sinLlamadas(v.valor.resumen), barras: sinLlamadas(b.valor.resumen) },
    tramos: p.valor.pilares.flatMap((x) => x.tramos.map((t) => pieza(`${x.pilar}/${t.planta}`, t))),
    vanos: v.valor.vigas.flatMap((x) => x.vanos.map((t) => pieza(`${x.viga}/${t.vano}`, t))),
    barras: b.valor.barras.map((x) => pieza(x.barra, x)),
  };
}

if (import.meta.main) {
  await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));
  const salida: Record<string, ReferenciaAE> = {};
  for (const [nombre, f] of Object.entries(MODELOS_CONGELADOS_AE)) {
    const r = referenciaAE(f());
    salida[nombre] = r;
    const todas = [...r.tramos, ...r.vanos, ...r.barras];
    console.log(`${nombre}: ${r.tramos.length} tramos, ${r.vanos.length} vanos y ${r.barras.length} barras; no cumplen ${todas.filter((x) => !x.cumple).map((x) => x.id).join(", ") || "ninguna"}`);
  }
  writeFileSync(join(RAIZ, "src", "comprobaciones", "__fixtures__", "congelado-ae.json"), `${JSON.stringify(salida, null, 1)}\n`);
}
