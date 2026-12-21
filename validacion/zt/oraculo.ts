/**
 * Fase ZT2 (`docs/fem3d/comprobaciones.md` §8.49): el oráculo externo de los muros sobre su zapata
 * corrida. Dos muros de medianera en esquina, con la zapata sólo hacia dentro y unida a inglete, y un
 * pilar que nace en uno de ellos. Escribe el modelo analítico (`opensees-zt2.json`, sin sus muelles: sólo
 * la planta de la zapata y el balasto) para que `oraculo_corrida_terreno.py` ponga el terreno por su cuenta
 * en OpenSeesPy y deje el resultado en `src/compilador/__fixtures__/opensees-zt2.json`. La prueba es
 * `src/compilador/oraculo-zt2.test.ts`.
 *
 * Uso: bun validacion/zt/oraculo.ts && .venv312/Scripts/python.exe validacion/zt/oraculo_corrida_terreno.py
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import type { ModeloFisico, OpcionesCompilacion, Vec2 } from "../../src/compilador/fisico.ts";

const [A, B, VUELO, ASOMA] = [5, 4, 0.8, 0.15];
const BALASTO = 25000;
/** Los dos muros, en su orden, con el interior a su derecha: M1 baja por x = 0 y M2 va por y = 0. */
const PIEZAS: Record<string, Vec2[]> = {
  M1: [[-ASOMA, B], [-ASOMA, -ASOMA], [ASOMA + VUELO, ASOMA + VUELO], [ASOMA + VUELO, B]],
  M2: [[-ASOMA, -ASOMA], [A, -ASOMA], [A, ASOMA + VUELO], [ASOMA + VUELO, ASOMA + VUELO]],
};

export function modeloOraculo(): ModeloFisico {
  const muro = (id: string, puntos: Vec2[]) => ({ id, puntos, desde: "C", hasta: "N1", espesor: 0.3, material: "H", cimentacion: { balasto: BALASTO, piezas: [{ tramo: 1, poligono: PIEZAS[id]! }] } });
  return {
    plantas: [
      { id: "N1", altura: null, diafragma: "ninguno" },
      { id: "C", altura: 3 },
    ],
    materiales: [{ id: "H", tipo: "hormigon", fck: 30, peso: 0 }],
    secciones: [{ id: "p30", material: "H", forma: "rectangular", b: 0.3, h: 0.3 }],
    muros: [muro("M1", [[0, B], [0, 0]]), muro("M2", [[0, 0], [A, 0]])],
    pilares: [{ id: "P1", x: 3, y: 0, desde: "C", hasta: "N1", seccion: "p30", base: "ninguno" }],
    casos: [{ id: "G" }, { id: "W" }],
    cargas: [
      { tipo: "lineal", id: "q1", caso: "G", planta: "N1", puntos: [[0, B], [0, 0]], q: [0, 0, -120] },
      { tipo: "lineal", id: "q2", caso: "G", planta: "N1", puntos: [[0, 0], [A, 0]], q: [0, 0, -80] },
      { tipo: "puntual", id: "p", caso: "G", planta: "N1", x: 3, y: 0, F: [0, 0, -300] },
      { tipo: "lineal", id: "h", caso: "W", planta: "N1", puntos: [[0, 0], [A, 0]], q: [0, 6, 0] },
    ],
  };
}

/**
 * Sin empotramiento parcial ni cortante en las barras (OpenSees: Euler–Bernoulli). Con la malla a 0,2 m: el
 * terreno del oráculo va a trozos y el del compilador, lineal, y los dos convergen a lo mismo (el asiento se
 * separa un 1,3 % con h = 0,75; un 0,45 % con 0,375, y un 0,13 % con 0,2).
 */
export const OPCIONES_ORACULO: OpcionesCompilacion = { empotramientoCabeza: 1, cortante: false, tamanoMalla: 0.2 };

if (import.meta.main) {
  const c = compilar(modeloOraculo(), OPCIONES_ORACULO);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const { muelles: _, ...modelo } = c.modelo;
  const muros = modeloOraculo().muros!.map((m) => ({ id: m.id, A: m.puntos[0], B: m.puntos[1], pieza: PIEZAS[m.id], nudos: c.mapeo.terrenoMuros![m.id]!.tramos[0]!.nudos }));
  writeFileSync(join(import.meta.dirname, "opensees-zt2.json"), JSON.stringify({ modelo, balasto: BALASTO, muros }));
  console.log(`escrito validacion/zt/opensees-zt2.json: ${modelo.nudos.length} nudos, ${modelo.laminas!.length} láminas`);
}
