/** Sin diafragma rígido (la masa en los nudos) y la junta que haría falta para deslizar. */
import { conDato } from "../../../validacion/es/sismo.ts";
import { comprobarEscaleras } from "../../../src/comprobaciones/escaleras.ts";
import { sismoDeEscalera } from "../../../src/comprobaciones/escalerasSismo.ts";
import type { ModeloFisico } from "../../../src/compilador/fisico.ts";
import { n1, todo } from "./base.ts";
for (const que of ["recta", "murete"] as const) for (const diafragma of [true, false]) {
  const b = conDato(que, "medio");
  const f = { ...b, cargas: [], escaleras: b.escaleras!.map((e) => ({ ...e, canto: 0.2 })), ...(diafragma ? {} : { plantas: b.plantas.map((p) => ({ ...p, diafragma: "ninguno" })) }) } as ModeloFisico;
  const { q, r } = todo(f);
  const s = sismoDeEscalera(q, q.escaleras[0]!)!;
  const mx = (k: "n" | "mz" | "m") => n1(Math.max(...s.cortes.map((c) => c[k])));
  console.log(que, diafragma ? "con diafragma" : "sin diafragma", `V sin ${q.sismoCalculado!.respuestas.map((x) => n1(x.basal, 0)).join("/")} con ${q.sismoCalculado!.conEscaleras!.respuestas.map((x) => n1(x.basal, 0)).join("/")}; n ${mx("n")} mz ${mx("mz")} m ${mx("m")}; modos ${r.modal!.modos.length}/${r.modal!.alternativa!.modos.length}`);
  if (diafragma) { const d = q.desplomes?.("P0-0") as unknown; const si = q.sismo(); if (si.valido) console.log("  desplazamientos por planta, mm:", JSON.stringify(si.valor.direcciones.map((x) => x.niveles.map((y) => Object.fromEntries(Object.entries(y).filter(([k, v]) => /despl|deriva|cota/i.test(k) && typeof v === "number"))))).slice(0, 700)); void d; }
  void comprobarEscaleras;
}
