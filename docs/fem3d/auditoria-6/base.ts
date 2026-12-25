/** Auditoría 6 (el sismo con las escaleras, ES4): lo común a sus scripts. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../../src/compilador/compilar.ts";
import { Consultas } from "../../../src/compilador/consultas.ts";
import type { ModeloFisico } from "../../../src/compilador/fisico.ts";
import { calcular } from "../../../src/motor/calcular.ts";
import type { ElementosAnadidos } from "../../../src/motor/modelo.ts";
import { iniciarNucleo } from "../../../src/nucleo/index.ts";

await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));

/** Compila y calcula; `cambia` retoca lo que se añade en el segundo análisis. */
export function todo(f: ModeloFisico, cambia?: (a: ElementosAnadidos) => ElementosAnadidos) {
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.mensaje).join("\n"));
  if (cambia && c.modelo.modal?.alternativa) c.modelo = { ...c.modelo, modal: { ...c.modelo.modal, alternativa: cambia(c.modelo.modal.alternativa) } };
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return { c, r, q: new Consultas(f, c, r.casos, {}, r.modal) };
}
export const n1 = (x: number, d = 1) => x.toFixed(d);
