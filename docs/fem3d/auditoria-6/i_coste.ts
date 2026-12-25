/** Lo que cuesta el cálculo sin el murete: ms de `calcular` y tamaño de los resultados, en el edificio de tres plantas. */
import { conDato } from "../../../validacion/es/sismo.ts";
import { empaquetarResultados } from "../../../src/agente/resultados.ts";
import { compilar } from "../../../src/compilador/compilar.ts";
import { calcular } from "../../../src/motor/calcular.ts";
import type { ModeloAnalitico } from "../../../src/motor/modelo.ts";
import "./base.ts";
const c = compilar({ ...conDato("murete", "medio"), cargas: [] });
if (!c.valido) throw new Error("no compila");
const a = c.modelo.modal!.alternativa!;
const { soloComprimen: _, ...dos } = a;
const { alternativa: _a, ...uno } = c.modelo.modal!;
const variantes: [string, ModeloAnalitico][] = [["sin escaleras", { ...c.modelo, modal: uno }], ["con ellas", { ...c.modelo, modal: { ...uno, alternativa: dos } }], ["y sin el murete", c.modelo]];
const ms = variantes.map(() => Infinity);
for (let k = 0; k < 4; k++) variantes.forEach(([, m], i) => { const t = performance.now(); calcular(m); ms[i] = Math.min(ms[i]!, performance.now() - t); });
variantes.forEach(([n, m], i) => { const r = calcular(m); if (!r.valido) throw new Error(n); console.log(`${n}: ${ms[i]!.toFixed(0)} ms, ${(empaquetarResultados("h", m, r.casos, r.estadisticas, [], r.modal).bytes.byteLength / 2 ** 20).toFixed(1)} MiB`); });
