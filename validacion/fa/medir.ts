/**
 * Fase FA (`docs/fem3d/fabrica.md` §3): cuánto momento, cuánto viento y cuánta tracción toma un muro de
 * fábrica en el cálculo elástico de hoy, para decidir con qué rigidez entra en el modelo.
 *
 * Un edificio de hormigón de 2 × 2 vanos de 5 m, 3 plantas de 3 m, losas macizas de 22 cm y pilares de
 * 30 × 30, en el que una línea de pilares se cambia por un muro de fábrica (material «general» con
 * E = 1000·fk y G = 0,4·E, DB SE-F 4.6.5): la de en medio (muro interior) o la de fachada (extremo).
 * Con el viento según el plano del muro (Y) y perpendicular a él (X).
 *
 * Las variantes cambian sólo los multiplicadores de sus láminas en el modelo analítico: la flexión fuera
 * de su plano (m) y el cortante en su plano (f12).
 *
 *   bun validacion/fa/medir.ts > validacion/fa/out_medir.txt
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import type { OpcionesCompilacion } from "../../src/compilador/fisico.ts";
import type { MultiplicadoresLamina } from "../../src/elementos/lamina.ts";
import { calcular } from "../../src/motor/calcular.ts";
import type { LaminaAnalitica } from "../../src/motor/modelo.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { edificio, PLANTAS, VIENTO } from "./modelos.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));

const VARIANTES: [string, MultiplicadoresLamina][] = [
  ["entera", {}],
  ["m ×0,1", { m11: 0.1, m22: 0.1, m12: 0.1 }],
  ["m ×0,01", { m11: 0.01, m22: 0.01, m12: 0.01 }],
  ["m ×0,1 y f12 ×0,1", { m11: 0.1, m22: 0.1, m12: 0.1, f12: 0.1 }],
  ["m ×0,1 y f12 ×0,01", { m11: 0.1, m22: 0.1, m12: 0.1, f12: 0.01 }],
];

const n = (x: number, d = 1, w = 8) => x.toFixed(d).padStart(w);

for (const [donde, t, fk] of [["interior", 0.24, 4], ["interior", 0.115, 4], ["extremo", 0.24, 4]] as const) {
  const op: OpcionesCompilacion = {};
  const f = edificio(donde, t, fk);
  const c = compilar(f, op);
  if (!c.valido) throw new Error(c.diagnosticos.filter((d) => d.severidad === "error").map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  const deMuro = new Set(c.mapeo.muros!["M"]!);
  const originales = c.modelo.laminas!.slice();
  console.log(`\n== Muro ${donde} de ${t * 1000} mm, fk = ${fk} N/mm² (E = ${fk * 1000} MPa) ==`);
  for (const [nombre, mult] of VARIANTES) {
    const laminas: LaminaAnalitica[] = originales.map((l, i) => (deMuro.has(i) && Object.keys(mult).length ? { ...l, multiplicadores: mult } : l));
    const m = { ...c.modelo, laminas };
    const r = calcular(m);
    if (!r.valido) throw new Error(r.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
    const q = new Consultas(f, { modelo: m, mapeo: c.mapeo }, r.casos, op, r.modal);
    const machones = q.machones("M");
    if (!machones.valido) throw new Error("machones");
    console.log(`\n-- ${nombre}`);
    console.log("planta sección   N(ELU)/m   σd N/mm²   M(ELU)/m   e/t    | viento Y: V muro/total   e plano/L  σ borde (0,8G+1,5W) N/mm² | viento X: M/m   e/t con 0,8G");
    for (const ma of [...machones.valor].sort((a, b) => a.z0 - b.z0)) {
      const L = ma.hasta - ma.desde;
      const k = PLANTAS.indexOf(ma.planta as (typeof PLANTAS)[number]);
      const total = PLANTAS.slice(0, k + 1).reduce((s, p) => s + VIENTO[p], 0);
      for (const [nom, e] of [["base", ma.base], ["cabeza", ma.cabeza]] as const) {
        const v = (caso: number, comp: number) => e.esfuerzos[6 * caso + comp]!;
        const Nelu = -(1.35 * v(0, 0) + 1.5 * v(1, 0)) / L;
        const Melu = (1.35 * v(0, 4) + 1.5 * v(1, 4)) / L;
        const N08 = -0.8 * v(0, 0);
        const Mplano = 1.5 * Math.abs(v(3, 5)) + 0.8 * Math.abs(v(0, 5));
        const sigma = (N08 / (L * t) - (6 * Mplano) / (L * L * t)) / 1000;
        const Mx = Math.abs(0.8 * v(0, 4)) + 1.5 * Math.abs(v(2, 4));
        console.log(
          `${ma.planta.padEnd(6)} ${nom.padEnd(7)}${n(Nelu)}  ${n(Nelu / t / 1000, 3)}  ${n(Melu, 2)}  ${n(Math.abs(Melu / Nelu) / t, 3, 6)}   | ${n((100 * Math.abs(v(3, 1))) / total, 0, 5)} %   ${n(Mplano / N08 / L, 3)}   ${n(sigma, 3)}   | ${n((1.5 * Math.abs(v(2, 4))) / L, 2)}   ${n(Mx / N08 / t, 3)}`,
        );
      }
    }
    // Lo que cambia en el hormigón: el pie del pilar de esquina opuesta y el desplome
    const p = q.pilar("P10-0");
    if (p.valido) {
      const tr = p.valor.find((x) => x.planta === "P1")!;
      const max = (caso: number) => Math.max(...[tr.cabeza, tr.base].map((s) => Math.hypot(s.esfuerzos[6 * caso + 4]!, s.esfuerzos[6 * caso + 5]!)));
      console.log(`   pilar P10-0 en P1: |M| con G ${n(max(0), 2)}, con viento X ${n(max(2), 2)}, con viento Y ${n(max(3), 2)} kN·m`);
    }
  }
}
