/**
 * Criterio 9 de LI1: una cubierta inclinada tiene los nudos, las barras, las láminas y las ecuaciones de la
 * misma planta horizontal sin diafragma (la malla se hace en planta).   bun validacion/li/coste.ts
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { cubierta } from "../../src/pruebas/cubiertas.ts";

await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
console.log("modelo                         nudos  barras  láminas  ecuaciones");
for (const vigas of [false, true]) {
  for (const [nombre, o] of [["horizontal, con diafragma", {}], ["horizontal, sin diafragma", { diafragma: "ninguno" as const }], ["a dos aguas, 30 %", { p: 0.3 }], ["a dos aguas, 100 %", { p: 1 }]] as const) {
    const r = compilar(cubierta({ ...o, vigas }), {});
    if (!r.valido) throw new Error(nombre);
    const c = calcular(r.modelo);
    if (!c.valido) throw new Error(nombre);
    console.log(`${(nombre + (vigas ? ", vigas" : "")).padEnd(30)} ${String(r.modelo.nudos.length).padStart(5)} ${String(r.modelo.barras?.length ?? 0).padStart(7)} ${String(r.modelo.laminas?.length ?? 0).padStart(8)} ${String(c.estadisticas.ecuaciones ?? "?").padStart(11)}`);
  }
}
