import { comprobarCombinada, cantosUtiles, cortanteResistente, areaPorMetro, type CombinadaCompleta } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/combinadas.ts";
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
let n = 0;
const out: string[] = [];
for (const N of [1000, 1500, 2000, 3000])
  for (const luz of [1.5, 2.5, 4])
    for (const B of [2, 3, 4, 5])
      for (const h of [0.5, 0.6, 0.7, 0.8, 1.0])
        for (const vuelo of [0.05, 0.15, 0.3, 0.5])
          for (const phi of [16, 20, 25]) {
            const ps = [{ pilar: "A", x: 0, y: 0 }, { pilar: "B", x: luz, y: 0 }];
            const D = sint(ps, [[[0, 0, N, 0, 0], [0, 0, N, 0, 0]]]);
            const z: CombinadaCompleta = { pilares: ["A", "B"], L: luz + 0.4 + 2 * vuelo, B, h, centro: luz / 2, inferior: { x: { diametro: phi, separacion: 100 }, y: { diametro: phi, separacion: 100 } }, superior: { diametro: phi, separacion: 100 } };
            const r = comprobarCombinada(D, z, { ...D0, balasto: 5000 });
            n++;
            if (!r.cumple) continue;
            const o14 = abierto(z, N, 2 * N, 0.4, 0.4, vuelo, 1.4);
            const o10 = abierto(z, N, 2 * N, 0.4, 0.4, vuelo, 1.0);
            if (o14 > 1.0) out.push(`N=${N} luz=${luz} B=${B} h=${h} vuelo=${vuelo} Ø${phi}/100: cumple; fila punz=${fmt(r.filas.find((x) => x.id === "punzonamiento-A")?.aprovechamiento ?? NaN)} max fila=${fmt(Math.max(...r.filas.map((f) => f.aprovechamiento)))} | abierto β1,4=${fmt(o14)} β1,0=${fmt(o10)}`);
          }
console.log(n, "probadas;", out.length, "cumplen con el perímetro abierto > 1 (β=1,4)");
out.sort((a, b) => Number(b.split("β1,0=")[1]) - Number(a.split("β1,0=")[1]));
console.log(out.slice(0, 15).join("\n"));
