import { readFileSync } from "node:fs";
import { compilar } from "D:/PROGRAMACION/Concreta FEM/src/compilador/compilar.ts";
import { Consultas } from "D:/PROGRAMACION/Concreta FEM/src/compilador/consultas.ts";
import { calcular } from "D:/PROGRAMACION/Concreta FEM/src/motor/calcular.ts";
import { iniciarNucleo } from "D:/PROGRAMACION/Concreta FEM/src/nucleo/index.ts";
await iniciarNucleo(readFileSync("D:/PROGRAMACION/Concreta FEM/src/nucleo/pkg/nucleo_bg.wasm"));
export function calculado(f: any, opciones?: any): Consultas {
  const c = compilar(f, opciones);
  if (!c.valido) throw new Error(c.diagnosticos.map((d: any) => d.mensaje).join("; "));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d: any) => d.mensaje).join("; "));
  return new Consultas(f, c, r.casos, opciones ?? {}, r.modal);
}
