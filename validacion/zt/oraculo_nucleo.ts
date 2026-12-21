/**
 * Fase ZT2 (`docs/fem3d/comprobaciones.md` §8.49, ZT2-1): el momento de la base de un núcleo cerrado sobre su
 * zapata corrida excéntrica. La zapata del modelo del cálculo (muelles 6×6 y una barra a lo largo) frente a la
 * misma zapata mallada como losa sobre el terreno, en el motor y en OpenSeesPy (`oraculo_nucleo.py`).
 *
 * Uso: bun validacion/zt/oraculo_nucleo.ts && .venv312/Scripts/python.exe validacion/zt/oraculo_nucleo.py
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ModeloFisico, OpcionesCompilacion, Vec2 } from "../../src/compilador/fisico.ts";
import type { Consultas } from "../../src/compilador/consultas.ts";
import { modeloCalculo } from "../../src/agente/cimentacionCalculo.ts";
import { plantaCorrida } from "../../src/comprobaciones/plantaCorrida.ts";
import { iniciar, resolver } from "./comun.ts";

export const BALASTO = 15000;
const PUNTOS: Vec2[] = [[0, 0], [6, 0], [6, 5], [0, 5], [0, 0]];
const [T, H, VI, VD] = [0.25, 0.4, 0.7, 0.4];

/** Sin peso ni diafragma, con carga en la cabeza de los muros (G) y un viento según X (W). */
function edificio(): ModeloFisico {
  return {
    plantas: [{ id: "N1", altura: null, diafragma: "ninguno" }, { id: "C", altura: 3.4, diafragma: "ninguno" }],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25, peso: 0 }],
    secciones: [],
    muros: [{ id: "M", puntos: PUNTOS, desde: "C", hasta: "N1", espesor: T, material: "H" }],
    casos: [{ id: "G" }, { id: "W" }],
    cargas: [
      { tipo: "lineal", id: "g", caso: "G", planta: "N1", puntos: PUNTOS, q: [0, 0, -60] },
      { tipo: "lineal", id: "w", caso: "W", planta: "N1", puntos: [[0, 0], [0, 5]], q: [8, 0, 0] },
    ],
  };
}

export const modeloMuelles = (): ModeloFisico => {
  const barras = { diametro: 16, separacion: 200 };
  return modeloCalculo({ modelo: edificio(), armado: { zapatasCorridas: { M: { vueloIzquierda: VI, vueloDerecha: VD, h: H, inferior: { transversal: barras, longitudinal: barras } } } } }, BALASTO).modelo;
};
export const modeloLosa = (): ModeloFisico => {
  const pl = plantaCorrida(PUNTOS, T, [0, 1, 2, 3].map(() => [VI, VD] as const));
  return { ...edificio(), losas: [{ id: "L", planta: "C", contorno: pl.anillos[0]!, huecos: [pl.anillos[1]!], espesor: H, material: "H", pp: 0, cimentacion: { balasto: BALASTO } }] };
};
export const OPCIONES: OpcionesCompilacion = { cortante: false, tamanoMalla: 0.4 };

/** Por caso y tramo, el momento medio de la base del muro, kN·m/m. */
export function momentos(q: Consultas): number[][] {
  const p = q.perfilBaseMuro("M");
  if (!p.valido) throw new Error("sin perfil");
  return q.fisico.casos.map((_, k) => p.valor.map((t) => t.porMetro.reduce((s, v, j) => s + v[6 * k + 4]! * t.tributaria[j]!, 0) / t.tributaria.reduce((s, v) => s + v, 0)));
}

if (import.meta.main) {
  await iniciar();
  const f = (m: number[][]) => m.map((x) => x.map((v) => v.toFixed(2).padStart(8)).join("")).join("   |");
  for (const h of [0.75, 0.4, 0.2]) console.log("motor, muelles y barra, h", h, f(momentos(resolver(modeloMuelles(), { ...OPCIONES, tamanoMalla: h }).q)));
  for (const h of [0.75, 0.4, 0.2]) console.log("motor, losa mallada,    h", h, f(momentos(resolver(modeloLosa(), { ...OPCIONES, tamanoMalla: h }).q)));
  const { c } = resolver(modeloLosa(), OPCIONES);
  const cotaBase = Math.min(...c.modelo.nudos.map((n) => n.z));
  writeFileSync(join(import.meta.dirname, "opensees-zt2-nucleo.json"), JSON.stringify({ modelo: c.modelo, cimentacion: c.mapeo.cimentacion, puntos: PUNTOS, cotaBase }));
}
