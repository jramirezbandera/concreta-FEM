/**
 * VS6: lo que separa al motor (DKMQ24) de OpenSees (ASDShellQ4) en la losa plana semirrígida del oráculo,
 * por malla: el desplazamiento medio con una aceleración uniforme, m·1 en cada nudo (una solución estática,
 * sin modos). Si baja al refinar, es de los elementos y no de los modos.
 *
 * Uso: bun validacion/vs6/malla.ts && .venv312/Scripts/python.exe validacion/vs6/malla.py
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { cubiertaConAcciones } from "../../src/pruebas/cubiertas.ts";
import { modalDe } from "../vs2/modelos-oraculo.ts";
import { compilado, masasNudos, semirrigido } from "./modelos-oraculo.ts";

await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
const salida: Record<string, unknown> = {};
for (const vigas of [false, true])
  for (const h of [1, 0.75, 0.5, 0.375]) {
    const m = compilado(semirrigido(cubiertaConAcciones(0, vigas, 1)), h);
    const md = modalDe(m);
    const [nudos, masas] = [Array.from(md.nudosMasa!), masasNudos(md)];
    const { casos: _c, modal: _m, ...modelo } = m;
    const u = [0, 1].map((d) => {
      const r = calcular({ ...m, modal: undefined, casos: [{ id: "a", nodales: nudos.map((nudo, i) => ({ nudo, f: d === 0 ? [masas[i]!, 0, 0, 0, 0, 0] : [0, masas[i]!, 0, 0, 0, 0] })) }] });
      if (!r.valido) throw new Error("no calcula");
      return nudos.reduce((s, n, i) => s + masas[i]! * r.casos[0]!.u[6 * n + d]!, 0) / masas.reduce((a, b) => a + b, 0);
    });
    salida[`${vigas ? "con vigas" : "sin vigas"}, h = ${h}`] = { modelo, nudos, masas, u, diafragmas: [] };
  }
writeFileSync(join(import.meta.dirname, "opensees-malla.json"), JSON.stringify(salida));
