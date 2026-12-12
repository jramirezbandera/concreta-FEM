/**
 * Lo no mirado (§7), 2: los paños de viguetas inclinados (LI-h). Con CM = 1,5 kN/m² (real) y Q = 1 (proyección):
 *  - Σ Rz de cada caso frente a la cuenta a mano;
 *  - el reparto: reacción de cada pilar frente a la de la cubierta horizontal por 1/cos θ (CM) o igual (Q);
 *  - una vigueta interior: cortante de extremo y momento de vano frente a la biapoyada inclinada.
 *   bun docs/fem3d/auditoria-4/d/viguetas.ts
 */
import { cubiertaViguetas, INTEREJE, L, PP_PANO } from "../../../../src/pruebas/cubiertas.ts";
import { cargada, nucleo, resolver } from "../l4/comun.ts";
await nucleo();
const rz = (x: ReturnType<typeof resolver>, caso: string, pilar?: string) => {
  const k = x.c.modelo.casos.findIndex((c) => c.id === caso);
  const R = x.r.casos[k]!.reacciones;
  if (pilar) {
    const n = x.c.mapeo.nudosPilar[`${pilar}@N0`]!;
    return R[6 * n + 2]!;
  }
  let s = 0;
  for (let n = 0; n < x.c.modelo.nudos.length; n++) s += R[6 * n + 2]!;
  return s;
};
for (const direccion of [0, 90]) {
  const h = resolver(cargada(cubiertaViguetas({ p: 0, direccion })));
  for (const p of [0.3, 0.6]) {
    const x = resolver(cargada(cubiertaViguetas({ p, direccion })));
    const cos = 1 / Math.hypot(1, p);
    const A = 12 * 12;
    console.log(`\n== viguetas ${direccion === 0 ? "según la pendiente" : "según la horizontal"}, ${100 * p} %`);
    console.log(`  CM: ΣRz = ${rz(x, "CM").toFixed(3)}; a mano 1,5·A/cos = ${((1.5 * A) / cos).toFixed(3)}   |  Q: ΣRz = ${rz(x, "Q").toFixed(3)}; a mano 1·A = ${A.toFixed(3)}`);
    console.log(`  G (pp del paño ${PP_PANO} + vigas + pilares): inclinada ${rz(x, "G").toFixed(3)}, horizontal ${rz(h, "G").toFixed(3)}; pp de los paños a mano: +${((PP_PANO * A) * (1 / cos - 1)).toFixed(3)}`);
    for (const pl of ["P1", "P2", "P4", "P5"]) console.log(`  ${pl}: CM ${rz(x, "CM", pl).toFixed(3)} (horizontal/cos: ${(rz(h, "CM", pl) / cos).toFixed(3)}, ${(100 * (rz(x, "CM", pl) / (rz(h, "CM", pl) / cos) - 1)).toFixed(2)} %) · Q ${rz(x, "Q", pl).toFixed(3)} (horizontal: ${rz(h, "Q", pl).toFixed(3)}, ${(100 * (rz(x, "Q", pl) / rz(h, "Q", pl) - 1)).toFixed(2)} %)`);
    // Una vigueta interior: esfuerzos de extremo con CM
    const kc = x.c.modelo.casos.findIndex((c) => c.id === "CM");
    const E = x.r.casos[kc]!.esfuerzosBarras;
    const vs = x.c.mapeo.barras.flatMap((b, i) => (b.tipo === "vigueta" ? [{ i, pieza: b.pieza }] : []));
    const piezas = [...new Set(vs.map((v) => v.pieza))];
    const pz = piezas[Math.floor(piezas.length / 4)]!;
    const bs = vs.filter((v) => v.pieza === pz).map((v) => v.i);
    const [b0, b1] = [bs[0]!, bs[bs.length - 1]!];
    const B = x.c.modelo.barras!;
    const [A0, A1] = [x.c.modelo.nudos[B[b0]!.nudos[0]]!, x.c.modelo.nudos[B[b1]!.nudos[1]]!];
    const Lh = Math.hypot(A1.x - A0.x, A1.y - A0.y);
    const Lr = Math.hypot(Lh, A1.z - A0.z);
    const w = 1.5 * INTEREJE; // por metro real de vigueta según la pendiente; según la horizontal, 1,5·s/cos por metro de vigueta (s en planta)
    const wv = direccion === 0 ? w : w / cos;
    console.log(`  vigueta ${pz} (${bs.length} barras): de (${A0.x.toFixed(2)}; ${A0.y.toFixed(2)}; ${A0.z.toFixed(2)}) a (${A1.x.toFixed(2)}; ${A1.y.toFixed(2)}; ${A1.z.toFixed(2)}), L real ${Lr.toFixed(3)}`);
    console.log(`    extremo i: N ${E[12 * b0]!.toFixed(3)}, Vz ${E[12 * b0 + 2]!.toFixed(3)}, My ${E[12 * b0 + 4]!.toFixed(3)} · extremo j: N ${E[12 * b1 + 6]!.toFixed(3)}, Vz ${E[12 * b1 + 8]!.toFixed(3)}, My ${E[12 * b1 + 10]!.toFixed(3)}`);
    console.log(`    a mano (biapoyada, carga vertical ${wv.toFixed(4)} kN por metro real): carga total ${(wv * Lr).toFixed(3)}; Vz de extremo = ±w·L·cos/2 = ${((wv * Lr * (Lh / Lr)) / 2).toFixed(3)}; ΔN entre extremos = w·L·sen = ${((wv * Lr * (A1.z - A0.z)) / Lr).toFixed(3)}; biempotrada: M = w·cos·L²/12 = ${((wv * (Lh / Lr) * Lr * Lr) / 12).toFixed(3)}`);
    console.log(`    del modelo: |Vz_i| + |Vz_j| = ${(Math.abs(E[12 * b0 + 2]!) + Math.abs(E[12 * b1 + 8]!)).toFixed(3)} (a mano ${(wv * Lr * (Lh / Lr)).toFixed(3)}); N_j − N_i = ${(E[12 * b1 + 6]! - E[12 * b0]!).toFixed(3)}`);
  }
}
void L;
