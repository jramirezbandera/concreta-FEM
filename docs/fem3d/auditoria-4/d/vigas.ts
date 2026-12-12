/**
 * Lo no mirado (§7), 4: `Consultas.viga` y las demandas de una viga inclinada (VX1, sube por el faldón:
 * dos vanos de 6 m en planta, 6,264 reales al 30 %) frente a la horizontal: apoyos, caras, luces y flecha.
 *   bun docs/fem3d/auditoria-4/d/vigas.ts
 */
import { cubierta } from "../../../../src/pruebas/cubiertas.ts";
import { demandasViga } from "../../../../src/comprobaciones/demandas/vigas.ts";
import { cargada, nucleo, resolver } from "../l4/comun.ts";
await nucleo();
for (const p of [0, 0.3, 1]) {
  const { q } = resolver(cargada(cubierta({ p, vigas: true })));
  for (const id of ["VX1", "VY1"]) {
    const v = q.viga(id);
    if (!v.valido) throw new Error("viga");
    console.log(`\n== ${100 * p} % · ${id}: axilSinValor ${v.valor.axilSinValor}`);
    console.log(`  apoyos: ${v.valor.apoyos.map((a) => `${a.pieza ?? a.tipo}@${a.s.toFixed(3)} [${a.cara0?.toFixed(3) ?? "—"}; ${a.cara1?.toFixed(3) ?? "—"}]`).join("  ")}`);
    console.log(`  vanos: ${v.valor.vanos.map((x) => `${x.desde.toFixed(3)}→${x.hasta.toFixed(3)} (luz ${(x.hasta - x.desde).toFixed(3)})`).join("  ")}`);
    const d = demandasViga(q, id);
    if (!d.valido) {
      console.log("  demandas: " + d.diagnosticos.map((x) => x.mensaje.slice(0, 120)).join(" | "));
      continue;
    }
    for (const vano of d.valor.vanos) console.log(`  vano ${vano.indice ?? ""}: L ${vano.luz?.toFixed(3)} · flecha ${JSON.stringify(vano.flecha, (k, x) => (typeof x === "number" ? Number(x.toPrecision(4)) : x))?.slice(0, 260)}`);
  }
}
