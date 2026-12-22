/**
 * Fase ZT3 (`docs/fem3d/comprobaciones.md` §8.50): el oráculo externo de los esfuerzos de la zapata corrida a
 * lo largo del muro. Los dos muros en esquina de `validacion/zt/oraculo.ts`, ahora con su zapata como barra.
 * Escribe el modelo analítico (`opensees-zt3.json`, sin los muelles del terreno) para que
 * `oraculo_largo.py` ponga el terreno punto a punto en OpenSeesPy y deje los esfuerzos de cada barra en
 * `src/comprobaciones/__fixtures__/opensees-zt3.json`. La prueba es `src/comprobaciones/corridaLargo.test.ts`.
 *
 * Uso: bun validacion/zt3/oraculo.ts && .venv312/Scripts/python.exe validacion/zt3/oraculo_largo.py
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import type { ModeloFisico } from "../../src/compilador/fisico.ts";
import { modeloOraculo, OPCIONES_ORACULO } from "../zt/oraculo.ts";

export function modeloLargo(): ModeloFisico {
  const f = modeloOraculo();
  return { ...f, muros: f.muros!.map((w) => ({ ...w, cimentacion: { ...w.cimentacion!, seccion: { canto: 0.5, anchos: [1.1], material: "H" } } })) };
}

if (import.meta.main) {
  const f = modeloLargo();
  const c = compilar(f, OPCIONES_ORACULO);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const { muelles: _, ...modelo } = c.modelo;
  const muros = f.muros!.map((m) => ({ id: m.id, A: m.puntos[0], B: m.puntos[1], pieza: m.cimentacion!.piezas[0]!.poligono, nudos: c.mapeo.terrenoMuros![m.id]!.tramos[0]!.nudos }));
  const zapatas = c.mapeo.barras.flatMap((b, i) => (b.zapata ? [{ barra: i, muro: b.pieza }] : []));
  writeFileSync(join(import.meta.dirname, "opensees-zt3.json"), JSON.stringify({ modelo, balasto: f.muros![0]!.cimentacion!.balasto, muros, zapatas }));
  console.log(`escrito validacion/zt3/opensees-zt3.json: ${modelo.nudos.length} nudos, ${zapatas.length} barras de zapata`);
}
