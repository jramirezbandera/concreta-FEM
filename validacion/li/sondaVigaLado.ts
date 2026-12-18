/** Sonda: una viga a nivel de forjado junto a una losa inclinada (rampa, faldón y escalón). */
import { compilar } from "../../src/compilador/compilar.ts";
import type { ModeloFisico } from "../../src/compilador/fisico.ts";
import { rampa, X0, X1, Y0, Y1 } from "../../src/pruebas/rampas.ts";

const lados = (f: ModeloFisico): ModeloFisico => ({
  ...f,
  vigas: [
    ...(f.vigas ?? []),
    { id: "VA", planta: "P1", puntos: [[0, Y0], [12, Y0]], seccion: "v" },
    { id: "VB", planta: "P1", puntos: [[0, Y1], [12, Y1]], seccion: "v" },
  ],
});
const plano = (f: ModeloFisico, pl: unknown): ModeloFisico => ({ ...f, losas: f.losas!.map((l) => (l.id === "R" ? { ...l, plano: pl as never } : l)) });

function ver(nombre: string, f: ModeloFisico) {
  const r = compilar(f, { tamanoMalla: 0.75 });
  console.log(`\n== ${nombre}: valido=${r.valido}`);
  for (const d of r.diagnosticos.filter((d) => d.nivel !== "info")) console.log(`  ${d.codigo}: ${d.mensaje.slice(0, 160)}`);
  if (!r.valido) return;
  for (const v of ["VA", "VB", "V1"]) {
    const bs = r.mapeo.piezas[v];
    if (!bs) continue;
    const zs = bs.flatMap((i) => { const b = r.modelo.barras![r.mapeo.barras[i]!.barra ?? i]!; return [r.modelo.nudos[b.nudos[0]]!.z, r.modelo.nudos[b.nudos[1]]!.z]; });
    console.log(`  ${v}: z de ${Math.min(...zs).toFixed(3)} a ${Math.max(...zs).toFixed(3)}`);
  }
}

ver("rampa con vigas en P1 por sus lados", lados(rampa()));
ver("faldón (baja 1,5 m) con vigas por sus lados", lados(plano(rampa(), [{ x: X1, y: 4 }, { x: X0, y: 4, dz: -1.5 }])));
ver("escalón: faldón que arranca 0,40 m bajo la viga V1", plano(rampa({ vigas: true }), [{ x: X1, y: 4, dz: -0.4 }, { x: X0, y: 4, dz: -1.9 }]));

const faldon = [{ x: X1, y: 4 }, { x: X0, y: 4, dz: -1.5 }];
ver("faldón sin vigas", plano(rampa(), faldon));
// El faldón 0,30 m más estrecho que el hueco, con las vigas en el hueco que queda entre los dos
const estrecho = (f: ModeloFisico): ModeloFisico => ({ ...f, losas: f.losas!.map((l) => (l.id === "R" ? { ...l, contorno: [[X0, Y0 + 0.3], [X1, Y0 + 0.3], [X1, Y1 - 0.3], [X0, Y1 - 0.3]] } : l)) });
ver("faldón separado de la losa 0,30 m, vigas entre medias", { ...lados(estrecho(plano(rampa(), faldon))), vigas: [{ id: "VA", planta: "P1", puntos: [[0, Y0 + 0.15], [12, Y0 + 0.15]], seccion: "v" }, { id: "VB", planta: "P1", puntos: [[0, Y1 - 0.15], [12, Y1 - 0.15]], seccion: "v" }] });
