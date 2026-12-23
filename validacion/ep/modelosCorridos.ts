/**
 * Fase EP4 (`docs/fem3d/encepados.md` §9): los encepados corridos que se comprueban contra el oráculo de
 * Python (`oraculo_corrido.py`), con los muros de MU4.
 */
import type { EncepadoCorridoCompleto } from "../../src/comprobaciones/armadoEncepadoCorrido.ts";
import type { ModeloFisico } from "../../src/compilador/fisico.ts";
import { medianera, muroSuelto, nucleoU } from "../mu/modelosCorrida.ts";

export const articulados = (f: ModeloFisico): ModeloFisico => ({ ...f, muros: f.muros!.map((w) => ({ ...w, base: "articulado" as const })) });

const comunes = { cercos: { diametro: 12, separacion: 200, ramas: 4 }, caras: { diametro: 12, separacion: 150 } };

export const PLACA = 250;
export const PERFORACION = 180;
export const DATOS = { fck: 25, fyk: 500, recubrimiento: 50, tierras: 0.5, pesoEspecifico: 18 };

export const CORRIDOS: { nombre: string; muro: string; modelo: () => ModeloFisico; e: EncepadoCorridoCompleto }[] = [
  { nombre: "suelto al tresbolillo", muro: "M", modelo: muroSuelto, e: { filas: "tresbolillo", separacion: 1.9, entreFilas: 0.6, h: 0.6, inferior: { diametro: 16, n: 6 }, superior: { diametro: 16, n: 6 }, transversal: { diametro: 12, n: 6 }, ...comunes } },
  { nombre: "nucleo en U, dos filas", muro: "U", modelo: nucleoU, e: { filas: 2, separacion: 1.6, entreFilas: 0.9, h: 0.7, inferior: { diametro: 20, n: 7 }, superior: { diametro: 20, n: 7 }, transversal: { diametro: 16, n: 5, superior: 5 }, ...comunes } },
  { nombre: "medianera en una fila", muro: "M", modelo: () => articulados(medianera()), e: { filas: 1, separacion: 1.9, h: 0.6, lindero: "izquierda", solera: true, inferior: { diametro: 16, n: 4 }, superior: { diametro: 16, n: 4 }, transversal: { diametro: 12, n: 3 }, ...comunes } },
];
