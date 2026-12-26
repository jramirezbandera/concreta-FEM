/**
 * Fase MU3, criterio 4 (docs/fem3d/muros.md §6 y §10): la referencia congelada de la comprobación de
 * los muros, con el armado que se propone de las tablas.
 *
 *   bun validacion/mu/congelarMuros.ts     escribe src/comprobaciones/__fixtures__/congelado-mu3.json
 *
 * Dos modelos: el muestrario (sótano perimetral y núcleo, sin viento ni sismo) y el núcleo de la app
 * (con viento y el sismo del programa). De cada muro, el armado propuesto (los refuerzos, a 5 cm), si
 * cumple, lo pendiente y cada fila con su aprovechamiento y su estado. No la combinación ni la estación
 * que mandan (entre dos casi iguales cambian con el último bit).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { leerProyecto } from "../../src/agente/proyecto.ts";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import type { ModeloFisico, OpcionesCompilacion } from "../../src/compilador/fisico.ts";
import type { DatosArmado } from "../../src/comprobaciones/armado.ts";
import type { ArmadoMuro } from "../../src/comprobaciones/armadoMuros.ts";
import { comprobarMuros } from "../../src/comprobaciones/muros.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";

const RAIZ = join(import.meta.dirname, "..", "..");

interface ModeloMU3 {
  modelo: ModeloFisico;
  opciones?: OpcionesCompilacion;
  datos?: DatosArmado;
}

const ejemplo = (ruta: string) => (): ModeloMU3 => {
  const l = leerProyecto(readFileSync(join(RAIZ, ruta), "utf8"));
  if (!l.valido) throw new Error(`${ruta} no se lee`);
  return { modelo: l.proyecto.modelo, ...(l.proyecto.opciones ? { opciones: l.proyecto.opciones } : {}), ...(l.proyecto.obra?.armado ? { datos: l.proyecto.obra.armado } : {}) };
};

export const MODELOS_CONGELADOS_MU3: Record<string, () => ModeloMU3> = {
  muestrario: ejemplo("ejemplos/muestrario/proyecto.json"),
  "nucleo-sismo": ejemplo("validacion/ejemplos/app/nucleo.json"),
};

export interface ReferenciaMU3 {
  resumen: { muros: number; cumplen: number; noCumplen: number; sinArmado: number };
  muros: { muro: string; armado: ArmadoMuro | null; cumple: boolean; pendientes: string[]; sinRefuerzo: number; filas: { id: string; aprovechamiento: number | null; estado: string }[] }[];
}

/** Las consultas de un modelo, calculado. */
export function consultasMU3(m: ModeloMU3): Consultas {
  const c = compilar(m.modelo, m.opciones);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return new Consultas(m.modelo, c, r.casos, m.opciones ?? {}, r.modal);
}

export function referenciaMU3(m: ModeloMU3, q = consultasMU3(m)): ReferenciaMU3 {
  const p = comprobarMuros(q, undefined, m.datos, { proponer: true, filas: true });
  if (!p.valido) throw new Error(p.diagnosticos.map((d) => d.mensaje).join("\n"));
  const { llamadas: _l, ...resumen } = p.valor.resumen;
  return {
    resumen,
    muros: p.valor.muros.map((w) => ({
      muro: w.muro,
      armado: w.armado ?? null,
      cumple: w.cumple,
      pendientes: w.pendientes.map((y) => y.motivo),
      sinRefuerzo: w.sinRefuerzo?.length ?? 0,
      filas: (w.filas ?? []).map((f) => ({ id: f.id, aprovechamiento: f.aprovechamiento, estado: f.estado })),
    })),
  };
}

if (import.meta.main) {
  await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));
  const salida: Record<string, ReferenciaMU3> = {};
  for (const [nombre, f] of Object.entries(MODELOS_CONGELADOS_MU3)) {
    salida[nombre] = referenciaMU3(f());
    const s = salida[nombre]!;
    console.log(nombre, JSON.stringify(s.resumen), s.muros.map((w) => `${w.muro}: ${w.armado?.refuerzos?.length ?? 0} refuerzos, ${w.filas.length} filas, ${w.cumple ? "cumple" : "no cumple"}`).join("; "));
  }
  writeFileSync(join(RAIZ, "src", "comprobaciones", "__fixtures__", "congelado-mu3.json"), JSON.stringify(salida, null, 1) + "\n", "utf8");
}
