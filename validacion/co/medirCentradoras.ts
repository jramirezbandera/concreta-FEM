/**
 * CO5-j (`docs/fem3d/comprobaciones.md` §8.35): las vigas centradoras y de atado, medidas en el
 * edificio de 3 × 3 pilares de las zapatas (`modelosZapatas.ts`), con viento o con el sismo del
 * programa: los pilares de borde, de medianera hacia fuera con su centradora al interior; los de
 * esquina, de esquina con dos; y riostras entre los demás.
 *
 *   bun validacion/co/medirCentradoras.ts [sismo] > validacion/co/out_medirCentradoras.txt
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import type { VigaCimentacion, Zapata } from "../../src/comprobaciones/armado.ts";
import { armadoPropuestoVigasCimentacion, armadoPropuestoZapatas, comprobarZapatas } from "../../src/comprobaciones/zapatas.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { edificioZapatas } from "./modelosZapatas.ts";

await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));

/** P1…P9 en (0|6|12, 0|6|12): P(3i+j+1) en x = 6i, y = 6j. */
export const ZAPATAS_BORDE: Record<string, Zapata> = {
  P1: { linderos: ["-x", "-y"], centradoras: ["P4", "P2"] },
  P2: { linderos: ["-x"], centradoras: ["P5"] },
  P3: { linderos: ["-x", "+y"], centradoras: ["P6", "P2"] },
  P4: { linderos: ["-y"], centradoras: ["P5"] },
  P6: { linderos: ["+y"], centradoras: ["P5"] },
  P7: { linderos: ["+x", "-y"], centradoras: ["P4", "P8"] },
  P8: { linderos: ["+x"], centradoras: ["P5"] },
  P9: { linderos: ["+x", "+y"], centradoras: ["P6", "P8"] },
};
export const OBRA = { terreno: { tensionAdmisible: 200, pesoEspecifico: 18, rozamiento: 0.5, tierras: 0.5 }, armado: { recubrimientoZapatas: 50 }, materiales: { zapatas: "H" } };

if (import.meta.main) {
  const sismo = process.argv.includes("sismo");
  const f = edificioZapatas(sismo ? { sismo: true } : {});
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  const q = new Consultas(f, c, r.casos, {}, r.modal);
  const n = (x: number | null | undefined, d = 2) => (x === null || x === undefined ? "—" : x.toFixed(d));
  const t0 = performance.now();
  const p = comprobarZapatas(q, ZAPATAS_BORDE, OBRA, { proponer: true });
  if (!p.valido) throw new Error(p.diagnosticos.map((d) => d.mensaje).join("\n"));
  console.log(`# Edificio de 3 × 3 pilares ${sismo ? "con el sismo del programa" : "con viento"}: zapatas de borde con centradoras (${((performance.now() - t0) / 1000).toFixed(1)} s)\n`);
  console.log("zapata  tipo        propuesta                                                        aprov.  descargas que le llegan (kN, característica)");
  for (const z of p.valor.zapatas)
    console.log(`${z.pilar.padEnd(7)} ${z.tipo.padEnd(11)} ${(z.texto ?? "sin propuesta").padEnd(64)} ${n(z.aprovechamiento).padStart(6)}  ${(z.descargas ?? []).map((d) => `${d.de}: ${n(d.minima, 1)}…${n(d.maxima, 1)}`).join("; ")}${z.pendientes.length ? `  ! ${z.pendientes.map((x) => x.motivo).join("; ")}` : ""}`);
  console.log("\nviga  de→a     tipo        luz   libre  V (kN)  M (kN·m)  N atado  propuesta                                   aprov.  manda");
  for (const v of p.valor.vigas ?? [])
    console.log(
      `${v.id.padEnd(5)} ${`${v.de}→${v.a}`.padEnd(8)} ${v.tipo.padEnd(11)} ${n(v.luz)}  ${n(v.libre)}  ${n(v.cortante, 1).padStart(6)}  ${n(v.momento, 1).padStart(8)}  ${n(v.axil?.valor, 1).padStart(7)}  ${(v.texto ?? "sin propuesta").padEnd(43)} ${n(v.aprovechamiento).padStart(6)}  ${v.manda?.id ?? ""}${v.pendientes.length ? `  ! ${v.pendientes.map((x) => x.motivo).join("; ")}` : ""}`,
    );
  console.log(`\nresumen: ${JSON.stringify(p.valor.resumen)} ${JSON.stringify(p.valor.resumenVigas)}`);
  console.log(`avisos: ${p.diagnosticos.map((d) => d.codigo).join(", ")}`);
  // Lo propuesto, comprobado como del proyecto: lo mismo
  const zapatas = armadoPropuestoZapatas(p.valor, ZAPATAS_BORDE);
  const vigas: Record<string, VigaCimentacion> = armadoPropuestoVigasCimentacion(p.valor, undefined);
  const k = comprobarZapatas(q, zapatas, OBRA, { vigas });
  if (!k.valido) throw new Error("comprobar");
  console.log(`\ncomprobado como del proyecto: ${JSON.stringify(k.valor.resumen)} ${JSON.stringify(k.valor.resumenVigas)}`);
  console.log(`avisos: ${k.diagnosticos.map((d) => d.codigo).join(", ")}`);
}
