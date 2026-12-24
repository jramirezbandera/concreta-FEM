/**
 * VS6 (`docs/fem3d/viento-sismo.md` §15): los modelos del oráculo externo del sismo con la masa en los
 * nudos. OpenSeesPy da la flexibilidad y LAPACK todos los modos; el motor, los de su Krylov y lo que los
 * completa. Se comparan los periodos y la masa de los modos que cuentan y, con el espectro, el cortante
 * en la base y los desplazamientos de unos nudos.
 *
 * Las losas, con vigas o con la malla más fina: en una losa plana con h = 1 m, DKMQ24 y ASDShellQ4 se
 * separan un 3–4 % en la flexibilidad horizontal, que se va al refinar (`malla.ts`, `out_malla.txt`).
 *
 * Barras de Euler–Bernoulli, sin empotramiento parcial y con la torsión de los pilares entera (lo que
 * tiene OpenSees), como en VS2.
 *
 * `bun validacion/vs6/modelos-oraculo.ts` escribe validacion/vs6/opensees-modelos.json (no se
 * versiona), que lee `oraculo_nudos.py`. La prueba es `src/motor/oraculo-vs6.test.ts`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import { MODIFICADORES_D4_ANTES, type ModeloFisico, type Vec2 } from "../../src/compilador/fisico.ts";
import { combinarModos, respuestaEspectral, respuestasModales, type RespuestaEspectral } from "../../src/motor/espectral.ts";
import type { ModeloAnalitico, ResultadoModal } from "../../src/motor/modelo.ts";
import { COEFICIENTE_RIESGO, COEFICIENTE_TERRENO, coeficienteModal, emplazamiento, factorAmortiguamiento } from "../../src/normas/ncse02.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { cubiertaConAcciones, L } from "../../src/pruebas/cubiertas.ts";
import { edificioObjetivo } from "../c1/banco.ts";
import { conSismo, modalDe } from "../vs2/modelos-oraculo.ts";

export const ESPECTRO = { ab: 0.16, K: 1.0, importancia: "normal", terreno: "III", mu: [2, 3], omega: 5 } as const;

const plano = (f: ModeloFisico): ModeloFisico => ({ ...f, acciones: { ...(f.acciones?.emplazamiento ? { emplazamiento: f.acciones.emplazamiento } : {}), sismo: f.acciones?.sismo ?? {}, imperfeccion: { aplicar: false } } }) as ModeloFisico;
export const semirrigido = (f: ModeloFisico): ModeloFisico => ({ ...f, plantas: f.plantas.map((p, k) => (k < f.plantas.length - 1 ? { ...p, diafragma: "ninguno" as const } : p)) });

/** N2 con la mitad derecha horizontal, con diafragma, y la izquierda inclinada bajando desde ella. */
export function graderio(): ModeloFisico {
  const f = cubiertaConAcciones(0, true, 2);
  const [a, b] = [-0.15, 2 * L + 0.15];
  const rect = (x0: number, x1: number): Vec2[] => [[x0, a], [x1, a], [x1, b], [x0, b]];
  return {
    ...f,
    losas: [
      { id: "GR", planta: "N2", material: "H", espesor: 0.25, contorno: rect(a, L), plano: [{ x: 0, y: 0, dz: -1.5 }, { x: L, y: 0 }] },
      { id: "HZ", planta: "N2", material: "H", espesor: 0.25, contorno: rect(L, b) },
      f.losas!.find((l) => l.id === "F1")!,
    ],
    cargas: f.cargas!.filter((c) => "losa" in c && c.losa === "F1"),
  } as ModeloFisico;
}

export function compilado(f: ModeloFisico, h = 1): ModeloAnalitico {
  const c = compilar(plano(f), { empotramientoCabeza: 1, cortante: false, modificadores: MODIFICADORES_D4_ANTES, tamanoMalla: h });
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  return c.modelo;
}

export interface ModeloOraculo {
  modelo: () => ModeloAnalitico;
  /** Diferencia relativa admitida en periodos y en respuesta. */
  periodo: number;
  /** El motor frente a OpenSees en el cortante de la base y los desplazamientos: por debajo, −; por encima, +. */
  respuesta: [number, number];
  vertical?: true;
}

export const MODELOS: Record<string, ModeloOraculo> = {
  "portico-3x3x2, sin diafragmas": { modelo: () => compilado(semirrigido(conSismo(edificioObjetivo(3, 3, 2)))), periodo: 1e-6, respuesta: [0.005, 0.03] },
  "losas y vigas, semirrígido": { modelo: () => compilado(semirrigido(cubiertaConAcciones(0, true, 2))), periodo: 0.01, respuesta: [0.02, 0.04] },
  graderio: { modelo: () => compilado(graderio()), periodo: 0.01, respuesta: [0.02, 0.04], vertical: true },
  "cubierta al 30 % con vigas": { modelo: () => compilado(cubiertaConAcciones(0.3, true, 2)), periodo: 0.01, respuesta: [0.02, 0.04], vertical: true },
  "cubierta al 30 %, una planta": { modelo: () => compilado(cubiertaConAcciones(0.3, false, 1), 0.5), periodo: 0.01, respuesta: [0.02, 0.04], vertical: true },
};

/** La masa de cada nudo de `nudosMasa`, de las fuerzas de inercia de los modos (f = ω²·m·φ), donde más se mueve. */
export function masasNudos(md: ResultadoModal): number[] {
  return Array.from(md.nudosMasa!, (n, i) => {
    let [mejor, m] = [0, 0];
    for (const x of md.modos)
      for (const d of [0, 1]) {
        const u = Math.abs(x.u[6 * n + d]!);
        if (u > mejor) [mejor, m] = [u, x.inercia![2 * i + d]! / (x.omega2 * x.u[6 * n + d]!)];
      }
    return m;
  });
}

export function respuestaMotor(md: ResultadoModal, eje: 0 | 1): RespuestaEspectral {
  const e = emplazamiento(ESPECTRO.ab, ESPECTRO.K, COEFICIENTE_RIESGO[ESPECTRO.importancia], COEFICIENTE_TERRENO[ESPECTRO.terreno]);
  const beta = factorAmortiguamiento(ESPECTRO.omega) / ESPECTRO.mu[eje];
  const g = e.ac * md.g;
  return respuestaEspectral(md, { direccion: eje === 0 ? [1, 0] : [0, 1], aceleracion: (T) => coeficienteModal(T, e.TA, e.TB, beta) * g, aceleracionMaxima: Math.max(1, 2.5 * beta) * g, regla: { tipo: "cqc" } });
}

/** Cortante en la base y desplazamiento de los nudos en la dirección del sismo. */
export function respuesta(md: ResultadoModal, nudos: readonly number[]): { basal: [number, number]; u: [number[], number[]] } {
  const de = (eje: 0 | 1): [number, number[]] => {
    const r = respuestaMotor(md, eje);
    const modos = respuestasModales(md);
    return [r.basal, nudos.map((n) => combinarModos(modos.map((m, i) => r.coeficientes[i]! * m.u[6 * n + eje]!), r.regla))];
  };
  const [x, y] = [de(0), de(1)];
  return { basal: [x[0], y[0]], u: [x[1], y[1]] };
}

/** Los nudos que se comparan: ocho repartidos entre los que tienen masa. */
export const variables = (md: ResultadoModal): number[] => Array.from({ length: 8 }, (_, i) => md.nudosMasa![Math.floor(((i + 0.5) * md.nudosMasa!.length) / 8)]!);

if (import.meta.main) {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
  const salida: Record<string, unknown> = {};
  for (const [nombre, x] of Object.entries(MODELOS)) {
    const completo = x.modelo();
    const md = modalDe(completo);
    const { casos: _c, modal: _m, ...modelo } = completo;
    const masas = masasNudos(md);
    const suma = masas.reduce((a, b) => a + b, 0);
    if (Math.abs(suma / md.masas.diafragmas - 1) > 1e-6) throw new Error(`${nombre}: las masas de los nudos suman ${suma} y vibran ${md.masas.diafragmas}`);
    salida[nombre] = {
      modelo,
      // Los diafragmas, sin masa: va en los nudos
      diafragmas: (modelo.restricciones ?? []).flatMap((r, i) => (r.tipo === "diafragma" ? [{ restriccion: i, m: 0, J: 0, cm: [modelo.nudos[r.maestro]!.x, modelo.nudos[r.maestro]!.y], z: modelo.nudos[r.maestro]!.z }] : [])),
      nudos: Array.from(md.nudosMasa!),
      masas,
      g: md.g,
      espectro: { ...ESPECTRO, C: COEFICIENTE_TERRENO[ESPECTRO.terreno], rho: COEFICIENTE_RIESGO[ESPECTRO.importancia] },
      variables: variables(md),
      motor: { periodos: md.modos.map((m) => m.periodo), residual: md.residual, ...respuesta(md, variables(md)) },
      ...(x.vertical ? { vertical: true } : {}),
    };
    console.log(`${nombre}: ${modelo.nudos.length} nudos (${masas.length} con masa), ${md.modos.length} modos, T1 = ${md.modos[0]!.periodo.toFixed(4)} s, residual ${md.residual!.map((v) => (100 * v).toFixed(1)).join(" / ")} %`);
  }
  writeFileSync(join(import.meta.dirname, "opensees-modelos.json"), JSON.stringify(salida));
}
