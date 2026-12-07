// ¿Hay zapatas que el código da por buenas y cuyo perímetro abierto hacia el extremo (EC2 fig. 6.15) no cumple?
import { comprobarCombinada, cantosUtiles, cortanteResistente, areaPorMetro, proponerCombinada, type CombinadaCompleta } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/combinadas.ts";
import { sint, D0, fmt } from "./comun.ts";

function abierto(z: CombinadaCompleta, N: number, R: number, ax: number, ay: number, vuelo: number, beta: number) {
  const { dx, dy } = cantosUtiles(z, 50);
  const d = (dx + dy) / 2000;
  const rhoP = Math.sqrt((areaPorMetro(z.inferior.x) / (1000 * dx)) * (areaPorMetro(z.inferior.y) / (1000 * dy)));
  const vRdc = (cortanteResistente(1, d * 1000, rhoP, 25) / (d * 1000)) * 1000;
  const sigma = R / (z.L * z.B);
  const lat = z.B / 2 - ay / 2;
  let peor = 0;
  for (let j = 1; j <= 400; j++) {
    const a = (2 * d * j) / 400;
    if (a > lat) break;
    const u = ay + 2 * (ax + vuelo) + Math.PI * a;
    const area = (ax + vuelo + a) * (ay + 2 * a) - (2 - Math.PI / 2) * a * a;
    const vEd = (beta * Math.max(0, N - sigma * area)) / (u * d) / 1000;
    peor = Math.max(peor, vEd / ((vRdc * 2 * d) / a));
  }
  return peor;
}
// Propuestas del propio programa: dos pilares iguales a `luz`, N cada uno; σadm 250
console.log("N    luz | propuesta L×B×h | vuelo extremo | cumple | fila punz. | cortante-x | abierto β=1,4 | abierto β=1,0");
for (const N of [800, 1500, 2500, 3500])
  for (const luz of [2, 3, 4.5]) {
    const ps = [{ pilar: "A", x: 0, y: 0, cx: 0.5, cy: 0.5 }, { pilar: "B", x: luz, y: 0, cx: 0.5, cy: 0.5 }];
    const D = sint(ps, [[[0, 0, N, 0, 0], [0, 0, N, 0, 0]]], { geo: [[1 / 1.4]], elu: [[1]] });
    const p = proponerCombinada(D, { pilares: ["A", "B"] }, D0);
    if (!p.zapata) {
      console.log(N, luz, "sin propuesta:", p.motivo);
      continue;
    }
    const z = p.zapata;
    const vuelo = (z.L - luz - 0.5) / 2;
    const f = p.comprobacion.filas.find((x) => x.id === "punzonamiento-A");
    const cx = Math.max(0, ...p.comprobacion.filas.filter((x) => x.id === "cortante-x").map((x) => x.aprovechamiento));
    console.log(`${N} ${luz} | ${z.L}×${z.B}×${z.h} inf ${z.inferior.x.diametro}/${z.inferior.x.separacion}, ${z.inferior.y.diametro}/${z.inferior.y.separacion} | ${fmt(vuelo)} | ${p.comprobacion.cumple} | ${f ? fmt(f.aprovechamiento) : "sin fila"} | ${fmt(cx)} | ${fmt(abierto(z, N, 2 * N, 0.5, 0.5, vuelo, 1.4))} | ${fmt(abierto(z, N, 2 * N, 0.5, 0.5, vuelo, 1.0))}`);
  }
