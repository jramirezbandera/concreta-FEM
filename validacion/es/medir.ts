/**
 * Fase ES: lo que decide cómo se calcula una escalera (`docs/fem3d/escaleras.md` §4).
 *
 *   bun validacion/es/medir.ts > validacion/es/out_medir.txt
 *
 * 1. Suelta: cuánto apoya en el muro del rellano y qué empuje da a los forjados, según lo que éstos la sujeten.
 * 2. En un edificio de pórticos: cuánto lo rigidiza de lado y cuánto se lleva.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import type { ModeloFisico } from "../../src/compilador/fisico.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { ANCHO, B, CM, edificio, L, LM, Q, suelta, T, type Suelta } from "./modelos.ts";

await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));

function resolver(f: ModeloFisico, h: number): { q: Consultas } {
  const op = { tamanoMalla: h };
  const c = compilar(f, op as never);
  if (!c.valido) throw new Error(c.diagnosticos.filter((d) => d.severidad === "error").map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  return { q: new Consultas(f, c, r.casos, op as never, r.modal) };
}
const n = (x: number, d = 1, w = 8) => x.toFixed(d).padStart(w);
const reac = (q: Consultas, id: string, caso: number): number[] => {
  const r = q.reacciones(id);
  if (!r.valido) return [0, 0, 0, 0, 0, 0];
  return [0, 1, 2, 3, 4, 5].map((i) => (r.valor as unknown as { resultante: ArrayLike<number> }).resultante[6 * caso + i]!);
};

// ── 1. Suelta ──
const pendiente = 1.5 / L;
const wt = 25 * T * Math.hypot(1, pendiente) + CM + Q;
const wm = 25 * T + 1 + Q;
const total = 2 * B * L * wt + ANCHO * LM * wm;
/** Cada tramo con su parte de la meseta, como una viga de la llegada al muro del fondo. */
const fondoViga = (2 * B * wt * (L * L) / 2 + ANCHO * LM * wm * (L + LM / 2)) / (L + LM);
const Mviga = (() => {
  const R0 = (wt * L * (L / 2 + LM) + (ANCHO / (2 * B)) * wm * LM * (LM / 2)) / (L + LM);
  return (R0 * R0) / (2 * wt);
})();
console.log(`Escalera de ida y vuelta: tramos de ${B} × ${L} m que suben 1,50, ojo de 0,20, meseta de ${LM}, losa de ${T * 100} cm. G + Q = ${n(total, 1, 0)} kN`);
console.log(`Como dos vigas de los forjados al muro del fondo: el muro recibe ${n(fondoViga, 1, 0)} kN (${n(fondoViga / ANCHO, 1, 0)} kN/m) y el momento es ${n(Mviga, 1, 0)} kN·m/m\n`);
console.log("lo horizontal  rellano    h      muro del fondo   lados    abajo Fx  Fz      arriba Fx  Fz      flecha del rellano   M máx, tramo 1");
for (const o of [["desliza", "fondo"], ["sujeta", "fondo"], ["desliza", "tres"], ["sujeta", "tres"], ["sujeta", "nada"]] as [Suelta["horizontal"], Suelta["rellano"]][])
  for (const h of [0.3, 0.15]) {
    const { q } = resolver(suelta({ horizontal: o[0], rellano: o[1] }), h);
    const s = (id: string) => reac(q, id, 0).map((x, i) => x + reac(q, id, 1)[i]!);
    const [a, b, f, l1, l2] = ["abajo", "arriba", "fondo", "lado1", "lado2"].map(s);
    const uz = Math.min(...q.casos[0]!.u.filter((_, i) => i % 6 === 2).map((x, i) => x + q.casos[1]!.u[6 * i + 2]!));
    let M = 0;
    const fr = q.franjas("E1");
    if (fr.valido)
      for (const x of fr.valor.filter((x) => x.direccion === 1)) {
        const e = q.armadoFranja(x.id, [[1, 1]]);
        if (e.valido) for (const y of e.valor) M = Math.max(M, Math.abs((y as unknown as { inferior: number }).inferior ?? 0));
      }
    console.log(`${o[0].padEnd(14)} ${o[1].padEnd(7)} ${n(h, 2, 5)} ${n(f![2]!)} (${n((100 * f![2]!) / fondoViga, 0, 3)} %) ${n(l1![2]! + l2![2]!)} ${n(a![0]!)} ${n(a![2]!)} ${n(b![0]!)} ${n(b![2]!)} ${n(1000 * uz, 2)} mm ${n(M)}`);
  }

// ── 2. En el edificio ──
console.log("\nEdificio de pórticos de 3 plantas y 15 × 10 m, con 300, 200 y 100 kN por planta (de arriba abajo) según X (a lo largo de los tramos) y según Y");
for (const donde of ["medio", "esquina"] as const)
for (const tipo of ["aire", "murete", "recta"] as const) {
  const [sin, con] = [null, tipo].map((c) => resolver(edificio(c, donde, tipo === "recta" ? "recta" : "u"), 0.5));
  for (const [caso, eje, nom] of [[2, 0, "X"], [3, 1, "Y"]] as const) {
    const cort = (q: Consultas) => [0, 5, 10, 15].flatMap((x) => [0, 5, 10].map((y) => Math.abs(reac(q, `P${x}-${y}`, caso)[eje]!)));
    const [vs, vc] = [cort(sin!.q), cort(con!.q)];
    const suma = (v: number[]) => v.reduce((a, b) => a + b, 0);
    const pie = reac(con!.q, "pie", caso);
    const d = (q: Consultas) => maxU(q, caso, eje);
    console.log(`${donde.padEnd(8)} ${tipo.padEnd(7)} ${nom}: desplazamiento ${n(1000 * Number(d(sin!.q)), 2)} → ${n(1000 * Number(d(con!.q)), 2)} mm · cortante en los pilares de la base ${n(suma(vs))} → ${n(suma(vc))} kN · pie de la escalera F = (${pie.slice(0, 3).map((x) => n(x, 0, 0)).join("; ")}) kN`);
  }
}
function maxU(q: Consultas, caso: number, eje: number): number {
  let m = 0;
  const u = q.casos[caso]!.u;
  for (let i = eje; i < u.length; i += 6) m = Math.max(m, Math.abs(u[i]!));
  return m;
}
