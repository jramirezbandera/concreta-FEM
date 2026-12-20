import { generarCombinaciones } from "./src/combinaciones/generador.ts";
import { psiUso } from "./src/combinaciones/psi.ts";
for (const n of [4, 8, 12]) {
  const casos = [{ id: "G", tipo: "G" }, ...Array.from({ length: n }, (_, i) =>
    ({ id: "Q" + i, tipo: "Q", psi: psiUso("A"), simultaneo: "uso-A" }))];
  const t = performance.now();
  const r = generarCombinaciones(casos, { situaciones: ["ELU-PT"] });
  console.log(n, r.length, (performance.now() - t).toFixed(1), "ms");
}