/** Lo común de las medidas de la cimentación en el cálculo (`docs/fem3d/comprobaciones.md` §8.49). */
import { readFileSync } from "node:fs";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import type { ModeloFisico, OpcionesCompilacion } from "../../src/compilador/fisico.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";

const RAIZ = `${import.meta.dirname}/../..`;
export const iniciar = () => iniciarNucleo(readFileSync(`${RAIZ}/src/nucleo/pkg/nucleo_bg.wasm`));
export const leer = (nombre: string) => JSON.parse(readFileSync(`${RAIZ}/validacion/ejemplos/app/${nombre}.json`, "utf8"));

export function resolver(m: ModeloFisico, op: OpcionesCompilacion = {}) {
  const c = compilar(m, op);
  if (!c.valido) throw new Error(c.diagnosticos.filter((d) => d.severidad === "error").map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  return { c, r, q: new Consultas(m, c, r.casos, op, r.modal) };
}
