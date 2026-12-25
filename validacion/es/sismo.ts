/**
 * Fase ES4 (`docs/fem3d/escaleras.md` §15): la escalera que el cálculo del sismo mete dentro (losas cosidas al nudo más
 * cercano de un edificio que no cambia su malla), frente a la misma escalera mallada con el edificio (`modelos.ts`,
 * rampas). Con las fuerzas horizontales de los casos X e Y: el desplazamiento de la cabeza y el cortante que
 * se lleva la escalera en la planta baja. `bun validacion/es/sismo.ts`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import type { Escalera, ModeloFisico } from "../../src/compilador/fisico.ts";
import { modeloAlternativo } from "../../src/motor/alternativa.ts";
import { calcular } from "../../src/motor/calcular.ts";
import type { ModeloAnalitico } from "../../src/motor/modelo.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { B, edificio, L, LM, LR, OJO, T } from "./modelos.ts";

await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));

const x0 = (donde: "medio" | "esquina", u: boolean) => (donde === "medio" ? 5 : 0) + (u ? 1.2 : 0.4);

/** El edificio sin la escalera en la malla y con ella como dato. */
export function conDato(que: "recta" | "murete", donde: "medio" | "esquina"): ModeloFisico {
  const u = que === "murete";
  const f = edificio(null, donde, u ? "u" : "recta");
  const e = {
    id: "ES1", desde: "P0", hasta: "P3", inicio: [x0(donde, u), 1.3 + B / 2], direccion: 0, ancho: B, canto: T, material: "H", solado: 1, uso: 3,
    ...(u
      ? { forma: "U", giro: "izquierda", ojo: OJO, huella: L / 8, tabicas: [9, 9], meseta: LM, rellano: { en: "fondo", apoyo: "murete", espesor: 0.12, material: "LP" } }
      : { forma: "recta", huella: LR / 16, tabicas: [17] }),
  } as unknown as Escalera;
  return {
    ...f,
    plantas: ["P3", "P2", "P1", "P0"].map((id, i) => ({ id, altura: i === 0 ? null : 3, ...(id === "P0" ? { diafragma: "ninguno" } : {}) })),
    materiales: [...f.materiales, { id: "LP", tipo: "fabrica", pieza: "macizo", fk: 4 }],
    casos: f.casos.map((c) => ({ ...c, accion: c.id === "Q" ? { tipo: "Q", psi: "uso-A" } : { tipo: "G" } })),
    acciones: { sismo: { ab: 0.12, K: 1, terreno: "II", mu: 2, escaleras: true } },
    escaleras: [e],
  } as unknown as ModeloFisico;
}

/** Cada caso horizontal: el desplazamiento de la cabeza, m, y el cortante en la base que no va por los pilares, en tanto por uno. */
export function respuesta(f: ModeloFisico, dentro: boolean): { d: [number, number]; V: [number, number]; ecuaciones: number } {
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.filter((x) => x.severidad === "error").map((x) => x.mensaje).join("\n"));
  if (dentro && c.mapeo.escalerasSismo?.fuera.length) throw new Error(c.mapeo.escalerasSismo.fuera[0]!.motivo);
  const m = (dentro ? modeloAlternativo(c.modelo)! : c.modelo) as ModeloAnalitico;
  const { modal: _, ...solo } = m;
  const r = calcular(solo);
  if (!r.valido) throw new Error(r.diagnosticos.map((x) => x.mensaje).join("\n"));
  const cabeza = c.mapeo.nudosPilar["P0-0@P3"]!;
  const pies = new Set(c.modelo.nudos.flatMap((n, i) => (c.mapeo.nudos[i]!.fisicos?.some((x) => /^P\d+-\d+$/.test(x)) && Math.abs(n.z - Math.min(...c.modelo.nudos.map((q) => q.z))) < 1e-6 ? [i] : [])));
  const [d, V]: [number[], number[]] = [[], []];
  for (const [k, g] of [["X", 0], ["Y", 1]] as const) {
    const x = r.casos[c.modelo.casos.findIndex((y) => y.id === k)]!;
    d.push(x.u[6 * cabeza + g]!);
    let [en, todo] = [0, 0];
    for (let n = 0; n < x.reacciones.length / 6; n++) {
      todo += x.reacciones[6 * n + g]!;
      if (pies.has(n)) en += x.reacciones[6 * n + g]!;
    }
    V.push(1 - en / todo);
  }
  return { d: d as [number, number], V: V as [number, number], ecuaciones: r.estadisticas.ecuaciones };
}

if (import.meta.main)
  for (const que of ["recta", "murete"] as const)
    for (const donde of ["medio", "esquina"] as const) {
      const sin = respuesta(conDato(que, donde), false);
      const ref = respuesta(edificio(que, donde), false);
      const dentro = respuesta(conDato(que, donde), true);
      const mm = (v: readonly number[]) => v.map((x) => (1000 * x).toFixed(3)).join(" / ");
      const pc = (v: readonly number[]) => v.map((x) => `${(100 * x).toFixed(1)} %`).join(" / ");
      console.log(`${que}, ${donde}: cabeza X / Y, mm: sin ${mm(sin.d)}; en la malla ${mm(ref.d)}; cosida ${mm(dentro.d)}; se lleva: en la malla ${pc(ref.V)}, cosida ${pc(dentro.V)}; ecuaciones ${sin.ecuaciones} + ${dentro.ecuaciones - sin.ecuaciones}`);
    }
