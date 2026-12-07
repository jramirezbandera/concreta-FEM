// E9: dos medianeras enfrentadas unidas por una sola viga, declarada centradora de las dos (ciclo), o de una sola.
import { consultas, nucleo, n } from "./comun.ts";
import { edificioSO } from "D:/PROGRAMACION/Concreta FEM/validacion/so/modelos.ts";
import { armadoPropuestoVigasCimentacion, armadoPropuestoZapatas, comprobarZapatas } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/zapatas.ts";
import { demandasZapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/demandas/zapatas.ts";
import type { Zapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/armado.ts";
await nucleo();
const OBRA = { terreno: { tensionAdmisible: 200, pesoEspecifico: 18, rozamiento: 0.5, tierras: 0.5 }, armado: { recubrimientoZapatas: 50 }, materiales: { zapatas: "H" } };
// Edificio de una crujía: sólo los pilares x = 0 y x = 6 (P1..P6), medianeras a los dos lados
const f0 = edificioSO({});
const f = { ...f0, pilares: f0.pilares!.filter((p) => p.x < 12), vigas: f0.vigas!.filter((v) => v.puntos.every((q) => q[0] <= 6)).map((v) => ({ ...v, puntos: v.puntos.map(([x, y]) => [Math.min(x, 6), y] as [number, number]) })).filter((v) => Math.hypot(v.puntos[1]![0] - v.puntos[0]![0], v.puntos[1]![1] - v.puntos[0]![1]) > 0), cargas: f0.cargas!.filter((c) => c.tipo === "puntual" && c.x <= 6).map((c) => (c.tipo === "puntual" && /^W/.test(c.id) ? { ...c, x: 0 } : c)), acciones: { imperfeccion: { aplicar: false }, segundoOrden: { amplificar: false } } };
const q = consultas(f as typeof f0);
for (const [nombre, Z] of [
  ["mutuas (P2↔P5)", { P2: { linderos: ["-x"], centradoras: ["P5"] }, P5: { linderos: ["+x"], centradoras: ["P2"] } }],
  ["sólo P2→P5", { P2: { linderos: ["-x"], centradoras: ["P5"] }, P5: { linderos: ["+x"] } }],
] as [string, Record<string, Zapata>][]) {
  const p = comprobarZapatas(q, Z, OBRA, { proponer: true, ids: ["P2", "P5"] });
  if (!p.valido) throw new Error(p.diagnosticos.map((d) => d.mensaje).join());
  console.log(`\n## ${nombre}`);
  for (const z of p.valor.zapatas) console.log(z.pilar, z.tipo, z.origen, z.texto, n(z.aprovechamiento, 3), "cumple", z.cumple, "|", z.pendientes.map((x) => x.motivo).join(" ; "));
  for (const v of p.valor.vigas ?? []) console.log(v.id, `${v.de}→${v.a}`, v.origen, v.texto, "V", n(v.cortante, 1), "M", n(v.momento, 1), "libre", n(v.libre, 2), "aprov", n(v.aprovechamiento, 3), "CUMPLE", v.cumple, "|", v.pendientes.map((x) => x.motivo).join(" ; "));
  const vg = armadoPropuestoVigasCimentacion(p.valor, undefined);
  console.log("vigas que se escribirían:", JSON.stringify(Object.fromEntries(Object.entries(vg).map(([k, v]) => [k, `${v.de}-${v.a} ${v.b}x${v.h} sup ${v.armado?.superior.n}Ø${v.armado?.superior.diametro}`]))));
  // A mano, la viga única con las dos zapatas centradas por ella (ELU máx N): M_A = R_A·e_A en el eje... sólo orden de magnitud
  const zs = armadoPropuestoZapatas(p.valor, Z);
  const [zA, zB] = [zs.P2!, zs.P5!];
  if (zA.B && zB.B) {
    const [DA, DB] = [demandasZapata(q, "P2"), demandasZapata(q, "P5")];
    if (DA.valido && DB.valido) {
      let peor = { M: 0, comb: "", sep: [0, 0] };
      for (const cA of DA.valor.cargas(zA.h!).elu) {
        const cB = DB.valor.cargas(zB.h!).elu.find((x) => x.comb === cA.comb)!;
        // Sistema: pilares en x=0 (A) y x=6 (B); R_A en x=eA, R_B en x=6−eB; cargas N_A, N_B y momentos My (comprimen +x)
        const [eA, eB] = [zA.B! / 2 - 0.2, zB.B! / 2 - 0.2];
        // ΣF: RA + RB = NA + NB ; ΣM en x=0: RA·eA + RB·(6 − eB) = NB·6 + MyA + MyB
        const RB = (cB.N * 6 + cA.My + cB.My - (cA.N + cB.N) * eA) / (6 - eB - eA);
        const RA = cA.N + cB.N - RB;
        // Momento de la viga en la cara interior de la zapata A (x = dA): fuerzas a la izquierda: NA en 0 (abajo), RA en eA (arriba), y MyA
        const dA = zA.B! - 0.2;
        const M = -cA.N * dA + RA * (dA - eA) + cA.My; // >0 tracciona abajo
        // Lo que comprueba el código por separado: ΔN_A·(ℓ − dA) con B articulado
        const RAs = (cA.N - cA.My / 6) / (1 - eA / 6);
        const Msep = -((RAs * eA - cA.My) / 6) * (6 - dA);
        if (Math.abs(M) > Math.abs(peor.M)) peor = { M, comb: cA.comb, sep: [Msep, RA - RAs] };
      }
      console.log(`a mano (una viga, las dos zapatas centradas): M en la cara de la zapata de P2 = ${n(peor.M, 1)} kN·m en ${peor.comb}; el código, con el otro extremo articulado: ${n(peor.sep[0], 1)}`);
    }
  }
}
