/**
 * L6-1: el viento del programa en una cubierta de viguetas inclinadas (sin losas en la planta): toda la
 * fuerza de la planta va a la cabeza de UN pilar, con su momento de transporte como torsor, y la planta
 * no tiene diafragma (LI-a). Cortantes de los pilares del último tramo, y la viga de cumbrera en su
 * plano débil, frente a la misma cubierta de losas (repartida entre los nudos) y a la de viguetas
 * horizontales (diafragma).
 *   bun docs/fem3d/auditoria-4/l6/viento2.ts
 */
import type { ModeloFisico } from "../../../../src/compilador/fisico.ts";
import { cubiertaViguetas } from "../../../../src/pruebas/cubiertas.ts";
import { edificio, f2, nucleo, resolver } from "./comun.ts";

await nucleo();

function conViguetas(p: number, vigas = true): ModeloFisico {
  const v = cubiertaViguetas({ p });
  const f = edificio({ p, plantas: 1, viento: true, vigas, imperfeccion: false });
  return {
    ...f,
    secciones: v.secciones,
    vigas: vigas ? f.vigas : v.vigas!.map((x) => ({ ...x, planta: "C" })),
    losas: f.losas!.filter((l) => l.planta !== "C"),
    panos: v.panos!.map((x) => ({ ...x, planta: "C" })),
    cargas: f.cargas!.map((c) => ("losa" in c && (c.losa === "A" || c.losa === "B") ? (({ losa, ...x }) => ({ ...x, pano: losa }))(c as never) : c)),
  } as ModeloFisico;
}

const modelos: [string, ModeloFisico][] = [
  ["losas 30 %", edificio({ p: 0.3, plantas: 1, viento: true, vigas: true, imperfeccion: false })],
  ["viguetas 30 %", conViguetas(0.3)],
  ["viguetas horizontales", conViguetas(0)],
];
for (const caso of ["W+X+e", "W+Y+e"]) {
  console.log(`\n══ ${caso}: cortante en la dirección del viento de los pilares del tramo bajo la cubierta (kN) y torsor (kN·m)`);
  const filas: Record<string, string[]> = {};
  const cab: string[] = [];
  for (const [nombre, f] of modelos) {
    const x = resolver(f, { tamanoMalla: 0.75 });
    const kc = x.r.modelo.casos.findIndex((q) => q.id === caso);
    const eje = caso[2] === "X" ? 0 : 1;
    cab.push(nombre);
    const av = x.r.diagnosticos.filter((d) => /viento|pano\/|diafragma/.test(d.codigo)).map((d) => `${d.severidad}:${d.codigo}`);
    console.log(`   ${nombre}: diagnósticos ${av.join(", ") || "ninguno"}`);
    let suma = 0;
    for (const p of ["P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8", "P9"]) {
      const t = x.q.pilar(p);
      if (!t.valido) throw new Error("pilar");
      const tr = t.valor.find((y) => y.planta === "C")!;
      // esfuerzos en cabeza por caso base: [N, Vy, Vz, T, My, Mz] en ejes locales; con giro 0, Vz ~ X y Vy ~ Y (se da el módulo)
      const eb = tr.cabeza.esfuerzos;
      const V = Math.hypot(eb[6 * kc + 1]!, eb[6 * kc + 2]!);
      const T = eb[6 * kc + 3]!;
      suma += V;
      (filas[p] ??= []).push(`${f2(V)} (T ${f2(T)})`);
    }
    (filas["Σ|V|"] ??= []).push(f2(suma));
    // la viga de cumbrera VY1 (según Y, por x = 6): axil y flexión lateral (Mz) máximos
    const eb = x.res.casos[kc]!.esfuerzosBarras;
    let [N, Mz, Vy] = [0, 0, 0];
    x.r.mapeo.barras.forEach((b, i) => {
      if (b.tipo !== "viga" || !(b.pieza === "VY1" || b.pieza === "VX1")) return;
      for (const o of [0, 6]) {
        N = Math.max(N, Math.abs(eb[12 * i + o]!));
        Vy = Math.max(Vy, Math.abs(eb[12 * i + o + 1]!));
        Mz = Math.max(Mz, Math.abs(eb[12 * i + o + 5]!));
      }
    });
    (filas["vigas por P5: |N| máx"] ??= []).push(f2(N));
    (filas["vigas por P5: |Vy| lateral máx"] ??= []).push(f2(Vy));
    (filas["vigas por P5: |Mz| lateral máx"] ??= []).push(f2(Mz));
    void eje;
  }
  console.log(`pilar | ${cab.join(" | ")}`);
  for (const [k, v] of Object.entries(filas)) console.log(`${k} | ${v.join(" | ")}`);
}
