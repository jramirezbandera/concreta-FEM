/**
 * VS6: lo que cuesta el sismo con la masa en los nudos en los edificios objetivo de 7 plantas: con
 * diafragma en todas (VS2) y con todas semirrígidas. Las ecuaciones son del modelo (sin diafragmas hay
 * más: 3 por nudo de forjado en vez de 3 por planta); el análisis modal no añade ninguna.
 *
 * `bun validacion/vs6/banco.ts` → validacion/vs6/out_banco.txt
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import type { ModeloFisico } from "../../src/compilador/fisico.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { edificioObjetivoLosas } from "../c2/modelos.ts";
import { edificioUnidireccional } from "../c4/modelos.ts";
import { conSismo } from "../vs2/modelos-oraculo.ts";
import { respuestaMotor, semirrigido } from "./modelos-oraculo.ts";

const MB = (b: number) => (b / 2 ** 20).toFixed(0);
await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
const lineas = [
  "# VS6: el coste de la masa en los nudos en los edificios objetivo de 7 plantas",
  "",
  "edificio | ecuaciones | modos (y complementos) | vectores de Krylov | masa residual X / Y | memoria del núcleo, MiB (pico estimado) | por respuesta en los resultados, MiB | cálculo, s | de ello, modal, s | T1, s | V X / V Y, kN",
];
for (const [nombre, f0] of [
  ["losas", edificioObjetivoLosas(7)],
  ["unidireccional", edificioUnidireccional(7)],
] as [string, ModeloFisico][])
  for (const semi of [false, true]) {
    const c = compilar(conSismo(semi ? semirrigido(f0) : f0));
    if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
    const t = performance.now();
    const r = calcular(c.modelo);
    const s = (performance.now() - t) / 1000;
    if (!r.valido) throw new Error(r.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
    const md = r.modal!;
    const m = md.modos[0]!;
    const por = [m.u, m.reacciones, m.esfuerzosBarras, m.esfuerzosLaminas].reduce((a, v) => a + v.byteLength, 0);
    const V = ([0, 1] as const).map((e) => respuestaMotor(md, e).basal.toFixed(0));
    lineas.push(
      `${nombre}${semi ? ", semirrígido" : ""} | ${r.estadisticas.ecuaciones} | ${md.modos.length} (${md.complementos?.length ?? 0}) | ${md.gdl} | ${(md.residual ?? [0, 0]).map((v) => `${(100 * v).toFixed(2)} %`).join(" / ")} | ${MB(r.estadisticas.memoriaNucleo!.requerida)} (${MB(r.estadisticas.memoriaNucleo!.picoEstimado)}) | ${MB(por)} | ${s.toFixed(1)} | ${(r.estadisticas.tiempos.modal! / 1000).toFixed(1)} | ${m.periodo.toFixed(4)} | ${V.join(" / ")}`,
    );
    console.log(lineas[lineas.length - 1]);
  }
writeFileSync(join(import.meta.dirname, "out_banco.txt"), lineas.join("\n") + "\n");
