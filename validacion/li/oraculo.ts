/**
 * Fase LI, criterio 4 (`docs/fem3d/losas-inclinadas.md` §6): el oráculo externo. Escribe en
 * `validacion/li/opensees-li.json` el modelo analítico de la cubierta a dos aguas al 30 % (sin vigas y con
 * ellas), sin peso y con cargas puntuales, para que `oraculo_cubierta.py` lo monte en OpenSeesPy
 * (ASDShellQ4 con los mismos nudos, ya en su plano) y escriba desplazamientos y reacciones en
 * `src/compilador/__fixtures__/opensees-li.json`. La prueba es `src/compilador/oraculo-li.test.ts`.
 *
 * Uso: bun validacion/li/oraculo.ts && .venv312/Scripts/python.exe validacion/li/oraculo_cubierta.py
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import { MODIFICADORES_D4_ANTES, type ModeloFisico, type OpcionesCompilacion } from "../../src/compilador/fisico.ts";
import { cubierta, L } from "../../src/pruebas/cubiertas.ts";
import { rampa, type OpcionesRampa } from "../../src/pruebas/rampas.ts";

/** La cubierta a dos aguas al 30 %, sin peso: cargas verticales en el centro de cada recuadro y en otro punto del faldón A, y una horizontal en cada dirección sobre el pilar central. */
export function modeloOraculo(vigas: boolean, p = 0.3): ModeloFisico {
  const f = cubierta({ p, vigas, diafragma: "ninguno" });
  const puntual = (id: string, caso: string, x: number, y: number, F: [number, number, number]) => ({ tipo: "puntual" as const, id, caso, planta: "N1", x, y, F });
  return {
    ...f,
    materiales: [{ id: "H", tipo: "hormigon", fck: 25, peso: 0 }],
    casos: [{ id: "V" }, { id: "HX" }, { id: "HY" }],
    cargas: [
      puntual("v1", "V", L / 2, L / 2, [0, 0, -100]),
      puntual("v2", "V", (3 * L) / 2, L / 2, [0, 0, -60]),
      puntual("v3", "V", L / 2, (3 * L) / 2, [0, 0, -80]),
      puntual("v4", "V", (3 * L) / 2, (3 * L) / 2, [0, 0, -40]),
      puntual("v5", "V", 4.5, 1.5, [0, 0, -50]),
      puntual("hx", "HX", L, L, [100, 0, 0]),
      puntual("hy", "HY", L, L, [0, 100, 0]),
    ],
  };
}

/**
 * LI2: la rampa de `src/pruebas/rampas.ts` entre sus dos losas, sin peso ni diafragmas: cargas verticales
 * en la rampa (centro y un cuarto) y en la losa de arriba, y una horizontal en cada dirección en la
 * esquina de la losa de arriba.
 */
export function modeloOraculoRampa(o: OpcionesRampa): ModeloFisico {
  const f = rampa({ ...o, diafragma: "ninguno" });
  const puntual = (id: string, caso: string, x: number, y: number, F: [number, number, number]) => ({ tipo: "puntual" as const, id, caso, planta: "P1", x, y, F });
  return {
    ...f,
    materiales: [{ id: "H", tipo: "hormigon", fck: 25, peso: 0 }],
    casos: [{ id: "V" }, { id: "HX" }, { id: "HY" }],
    cargas: [
      puntual("v1", "V", 6, 4, [0, 0, -100]),
      puntual("v2", "V", 4.5, 3, [0, 0, -60]),
      puntual("v3", "V", 7.5, 5, [0, 0, -40]),
      puntual("v4", "V", 10.5, 4, [0, 0, -50]),
      puntual("hx", "HX", 12, 8, [100, 0, 0]),
      puntual("hy", "HY", 12, 8, [0, 100, 0]),
    ],
  };
}

export const MODELOS_ORACULO: Record<string, () => ModeloFisico> = {
  rampa: () => modeloOraculoRampa({}),
  "rampa-pilares": () => modeloOraculoRampa({ pilaresLado: true }),
  "rampa-vigas": () => modeloOraculoRampa({ vigas: true }),
  "sin-vigas": () => modeloOraculo(false),
  "con-vigas": () => modeloOraculo(true),
  // El control: la misma cubierta, horizontal y sin diafragma (lo que separa a los dos elementos sin la pendiente)
  "plana-sin-vigas": () => modeloOraculo(false, 0),
  "plana-con-vigas": () => modeloOraculo(true, 0),
};

/** Sin empotramiento parcial (OpenSees no lo tiene) ni cortante en las barras (Euler–Bernoulli), con la malla a 0,375 m. */
export const OPCIONES_ORACULO: OpcionesCompilacion = { empotramientoCabeza: 1, cortante: false, tamanoMalla: 0.375, modificadores: MODIFICADORES_D4_ANTES };

if (import.meta.main) {
  const salida: Record<string, unknown> = {};
  for (const [nombre, f] of Object.entries(MODELOS_ORACULO)) {
    const c = compilar(f(), OPCIONES_ORACULO);
    if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
    salida[nombre] = c.modelo;
    console.log(`${nombre}: ${c.modelo.nudos.length} nudos, ${c.modelo.laminas!.length} láminas, ${c.modelo.barras!.length} barras`);
  }
  writeFileSync(join(import.meta.dirname, "opensees-li.json"), JSON.stringify(salida));
}
