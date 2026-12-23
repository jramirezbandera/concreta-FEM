/**
 * EP4: lo que el oráculo de Python necesita de cada muro: sus ejes, lo acumulado de su reacción en la base
 * a lo largo de él (por caso) y los factores de las combinaciones de ELU, y dónde van los micropilotes.
 *
 *     bun validacion/ep/volcarCorridos.ts && python validacion/ep/oraculo_corrido.py
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { colocarMicropilotes } from "../../src/comprobaciones/armadoEncepadoCorrido.ts";
import { demandasCorrida } from "../../src/comprobaciones/corridas.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { consultasCorrida } from "../mu/modelosCorrida.ts";
import { CORRIDOS, DATOS, PERFORACION, PLACA } from "./modelosCorridos.ts";

await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
const PASO = 0.05;
const r6 = (x: number) => Number(x.toPrecision(8));
const l = CORRIDOS.map(({ nombre, muro, modelo, e }) => {
  const q = consultasCorrida(modelo());
  const D = demandasCorrida(q, muro);
  if (!D.valido) throw new Error(D.diagnosticos.map((d) => d.mensaje).join("\n"));
  const w = q.fisico.muros!.find((x) => x.id === muro)!;
  const p = colocarMicropilotes({ id: muro, puntos: w.puntos, espesor: w.espesor, puertas: [], pilares: [] }, e, PERFORACION, PLACA)!;
  const nb = D.valor.nb;
  const uno = new Float64Array(nb * nb);
  for (let k = 0; k < nb; k++) uno[k * nb + k] = 1;
  const factores = D.valor.partes(uno, nb, D.valor.elu).map((c) => ({ comb: c.comb, situacion: c.situacion, f: c.estatica }));
  const tramos = D.valor.tramos.map((t) => {
    const n = Math.round(t.largo / PASO);
    return { largo: t.largo, acumulado: Array.from({ length: n + 1 }, (_, i) => Array.from(i ? t.entreConPlano(t.s0, t.s0 + (i * t.largo) / n) : new Float64Array(4 * nb), r6)) };
  });
  return { nombre, muro, puntos: w.puntos, espesor: w.espesor, alturaSujeta: D.valor.tramos.map((t) => t.alturaSujeta), e, micropilotes: p.micropilotes.map((m) => m.P), borde: p.borde, nb, factores, tramos };
});
writeFileSync(join(import.meta.dirname, "corridos-datos.json"), `${JSON.stringify({ datos: DATOS, placa: PLACA, perforacion: PERFORACION, casos: l })}\n`);
