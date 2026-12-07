/**
 * Referencia congelada de LI5 (`docs/fem3d/losas-inclinadas.md` §12 y §13):
 * - la comprobación con la tracción de membrana: de la cubierta a dos aguas al 30 % (maciza, con vigas y
 *   reticular), el armado propuesto de la losa A, el rasante y el axil de cada estación y las filas de
 *   su comprobación;
 * - los paños de viguetas inclinados: de la cubierta de viguetas al 30 % (según la pendiente y según la
 *   horizontal), los nudos, las reacciones y los esfuerzos de extremo de las viguetas de cada caso.
 * El test (src/comprobaciones/congelado-li5.test.ts) las rehace.
 *
 * Solo se regenera a sabiendas (un cambio validado aparte):
 *   bun validacion/li/congelar-li5.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import type { ModeloFisico } from "../../src/compilador/fisico.ts";
import { proponerLosa } from "../../src/comprobaciones/armar/losas.ts";
import { armadoLosa, comprobarLosa } from "../../src/comprobaciones/comprobar/losas.ts";
import { demandasLosa } from "../../src/comprobaciones/demandas/losas.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { cubierta, cubiertaViguetas } from "../../src/pruebas/cubiertas.ts";
import { consultas, cubiertaCargada, cubiertaReticular } from "./comprobacion.ts";

export const LOSAS_LI5: Record<string, () => ModeloFisico> = {
  "dos-aguas-30": () => cubierta({ p: 0.3 }),
  "dos-aguas-30-vigas": () => cubierta({ p: 0.3, vigas: true }),
  "dos-aguas-30-reticular": () => cubiertaReticular(cubierta({ p: 0.3 })),
};
export const PANOS_LI5: Record<string, () => ModeloFisico> = {
  "viguetas-30-pendiente": () => cubiertaViguetas({ p: 0.3 }),
  "viguetas-30-horizontal": () => cubiertaViguetas({ p: 0.3, direccion: 90 }),
};

export interface LosaCongelada {
  armado: unknown;
  cumple: boolean;
  pendientes: string[];
  filas: { id: string; franja?: string; aprovechamiento: number | null }[];
  estaciones: { franja: string; s: number; traccion: number; compresion: number; cp: number; pares: number }[];
}
export interface PanoCongelado {
  nudos: number;
  barras: number;
  /** Por caso: Σ Fz de las reacciones y, de las viguetas, Σ |N|, Σ |Vz| y Σ |My| de sus extremos. */
  casos: { fz: number; n: number; vz: number; my: number }[];
  /** Σ z de los nudos (los nudos, en su plano). */
  sumaZ: number;
}

const num = (x: number) => (Number.isFinite(x) ? x : null);

export function losaCongelada(nombre: string): LosaCongelada {
  const q = consultas(cubiertaCargada(LOSAS_LI5[nombre]!()));
  const dr = demandasLosa(q, "A");
  if (!dr.valido) throw new Error(`${nombre}: sin demandas`);
  const d = dr.valor;
  const p = proponerLosa(d);
  if (!p.armado) throw new Error(`${nombre}: sin propuesta (${p.motivo ?? ""})`);
  const c = comprobarLosa(d, armadoLosa(p.armado));
  return {
    armado: JSON.parse(JSON.stringify(p.armado)),
    cumple: c.cumple,
    pendientes: c.pendientes.map((x) => x.motivo),
    filas: c.filas.map((f) => ({ id: f.id, ...(f.franja ? { franja: f.franja } : {}), aprovechamiento: num(f.aprovechamiento) })),
    estaciones: d.direcciones.flatMap((x) =>
      x.estaciones.flatMap((e) => (e.axil ? [{ franja: e.franja, s: e.s, traccion: e.axil.traccion, compresion: e.axil.compresion, cp: e.axil.cp, pares: e.axil.inferior.length + e.axil.superior.length }] : [])),
    ),
  };
}

export function panoCongelado(nombre: string): PanoCongelado {
  const r = compilar(PANOS_LI5[nombre]!());
  if (!r.valido) throw new Error(`${nombre} no compila`);
  const res = calcular(r.modelo);
  if (!res.valido) throw new Error(`${nombre} no se calcula`);
  const vs = r.mapeo.barras.flatMap((b, i) => (b.tipo === "vigueta" ? [i] : []));
  return {
    nudos: r.modelo.nudos.length,
    barras: vs.length,
    sumaZ: r.modelo.nudos.reduce((s, n) => s + n.z, 0),
    casos: res.casos.map((c) => {
      let fz = 0;
      for (let n = 0; n < c.reacciones.length / 6; n++) fz += c.reacciones[6 * n + 2]!;
      const suma = (j: number) => vs.reduce((s, i) => s + Math.abs(c.esfuerzosBarras[12 * i + j]!) + Math.abs(c.esfuerzosBarras[12 * i + 6 + j]!), 0);
      return { fz, n: suma(0), vz: suma(2), my: suma(4) };
    }),
  };
}

if (import.meta.main) {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
  const salida = {
    losas: Object.fromEntries(Object.keys(LOSAS_LI5).map((n) => [n, losaCongelada(n)])),
    panos: Object.fromEntries(Object.keys(PANOS_LI5).map((n) => [n, panoCongelado(n)])),
  };
  writeFileSync(join(import.meta.dirname, "..", "..", "src", "comprobaciones", "__fixtures__", "congelado-li5.json"), `${JSON.stringify(salida)}\n`);
  for (const [n, l] of Object.entries(salida.losas)) console.log(n, l.cumple, l.filas.length, "filas", l.estaciones.length, "estaciones");
  for (const [n, p] of Object.entries(salida.panos)) console.log(n, p.nudos, "nudos", p.barras, "viguetas");
}
