/**
 * LI3 (LI-f): el viento y el sismo del programa con una cubierta inclinada, sin diafragma en sus
 * faldones. bun validacion/li/viento-sismo.ts
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import { cubiertaConAcciones as conAcciones } from "../../src/pruebas/cubiertas.ts";

await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));

for (const [p, vigas, plantas] of [[0, false, 1], [0.3, false, 1], [0, false, 2], [0.3, false, 2], [0, true, 2], [0.3, true, 2]] as const) {
  {
    const f = conAcciones(p, vigas, plantas);
    const r = compilar(f, { tamanoMalla: 0.75 });
    console.log(`\n── pendiente ${p}, ${vigas ? "con" : "sin"} vigas: ${r.valido ? "compila" : "NO compila"}`);
    for (const d of r.diagnosticos) if (d.severidad !== "info") console.log(`  [${d.severidad}] ${d.codigo}: ${d.mensaje.slice(0, 220)}`);
    if (!r.valido) continue;
    const res = calcular(r.modelo);
    console.log(`  cálculo: ${res.valido ? "válido" : "NO válido"}; casos ${r.modelo.casos.map((c) => c.id).join(" ")}`);
    for (const d of res.diagnosticos) if (d.severidad !== "info") console.log(`  [${d.severidad}] ${d.codigo}: ${d.mensaje.slice(0, 220)}`);
    if (!res.valido) continue;
    const m = res.modal;
    if (m) {
      console.log(`  masas: total ${m.masas.total.toFixed(2)} t, en diafragmas ${m.masas.diafragmas.toFixed(2)} t; diafragmas ${m.diafragmas.length}`);
      console.log(`  periodos: ${m.modos.slice(0, 3).map((x) => x.periodo.toFixed(4)).join(" ")}`);
    }
    try {
      const q = new Consultas(f, r, res.casos as never, { tamanoMalla: 0.75 }, res.modal);
      const s = q.sismo();
      if (s.valido) console.log(`  sismo: ${JSON.stringify((s.valor as { direcciones?: unknown }).direcciones ?? Object.keys(s.valor)).slice(0, 400)}`);
      else console.log("  sismo:", s.diagnosticos.map((d) => d.codigo));
    } catch (e) {
      console.log("  Consultas:", String(e).slice(0, 300));
    }
    // El viento: la resultante horizontal de W+X+e
    for (const id of ["W+X+e", "W+Y-e"]) {
      const kc = r.modelo.casos.findIndex((c) => c.id === id);
      if (kc < 0) continue;
      const c = res.casos[kc]!;
      const cargasW = f.cargas; void cargasW;
      const Rx = (r.modelo.apoyos ?? []).reduce((t, a) => t + c.reacciones[6 * a.nudo]!, 0);
      const Ry = (r.modelo.apoyos ?? []).reduce((t, a) => t + c.reacciones[6 * a.nudo + 1]!, 0);
      const Mz = (r.modelo.apoyos ?? []).reduce((t, a) => t + c.reacciones[6 * a.nudo + 5]! + r.modelo.nudos[a.nudo]!.x * c.reacciones[6 * a.nudo + 1]! - r.modelo.nudos[a.nudo]!.y * c.reacciones[6 * a.nudo]!, 0);
      console.log(`  ${id}: ΣRy ${Ry.toFixed(3)} ΣMz ${Mz.toFixed(3)} ΣRx ${Rx.toFixed(3)} kN; ux máx ${(1000 * Math.max(...Array.from({ length: r.modelo.nudos.length }, (_, n) => Math.abs(c.u[6 * n]!)))).toFixed(3)} mm`);
    }
  }
}
