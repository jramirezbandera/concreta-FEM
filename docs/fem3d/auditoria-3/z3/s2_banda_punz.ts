// (a) La banda transversal c + h de un pilar de extremo: ¿cabe en la zapata? ¿se pisan dos bandas?
// (b) El punzonamiento de un pilar a pocos cm del extremo (ni lindero ni lejos).
import { comprobarCombinada, punzonamientoPilar, cantosUtiles, cortanteResistente, areaPorMetro, type CombinadaCompleta } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/combinadas.ts";
import { sint, D0, filas, fmt } from "./comun.ts";

const inf = { x: { diametro: 20, separacion: 150 }, y: { diametro: 16, separacion: 200 } };
const sup = { diametro: 20, separacion: 150 };
console.log("=== (a) banda transversal ===");
{
  // Pilar A en lindero (cara en el borde), B a 4 m. N=1800 cada uno, B=3,0, h=0,8
  const ps = [{ pilar: "A", x: 0, y: 0 }, { pilar: "B", x: 4, y: 0 }];
  const D = sint(ps, [[[0, 0, 1800, 0, 0], [0, 0, 1800, 0, 0]]]);
  for (const zz of [{ lindero: "inicio" as const, L: 6 }, { centro: 2, L: 4.7 }, { centro: 2, L: 6 }]) {
    const z: CombinadaCompleta = { pilares: ["A", "B"], B: 3, h: 0.8, inferior: inf, superior: sup, ...zz };
    const r = comprobarCombinada(D, z, D0);
    const { dy } = cantosUtiles(z, 50);
    // A mano: Td = (N/2)·(B/4 − 0,25·ay)/(0,85·dy); banda real = lo que cabe de [xA − (ax+h)/2, xA + (ax+h)/2] en la zapata
    const Td = (900 * (0.75 - 0.1)) / (0.85 * (dy / 1000));
    const x0 = r.centro - z.L / 2; // borde izquierdo desde el pilar A
    const bandaTeor = 0.4 + 0.8;
    const bandaReal = Math.min(bandaTeor / 2, 0 - x0) + bandaTeor / 2;
    const AsY = areaPorMetro(inf.y);
    const fyd = 500 / 1.15;
    console.log(`\n${JSON.stringify(zz)}: vuelo izq. desde el eje de A = ${fmt(-x0)} m`);
    console.log(filas(r, "transversal-A"));
    console.log(`  a mano: Td=${fmt(Td, 1)} kN; banda teórica ${bandaTeor} m -> As·fyd=${fmt((AsY * bandaTeor * fyd) / 1000, 1)}; banda que cabe en la zapata ${fmt(bandaReal)} m -> As·fyd=${fmt((AsY * bandaReal * fyd) / 1000, 1)} => aprovechamiento real ${fmt((Td * 1000) / (AsY * bandaReal * fyd))}`);
  }
  // Dos pilares a 0,9 m entre ejes: las bandas de 1,2 m se pisan 0,3 m
  const ps2 = [{ pilar: "A", x: 0, y: 0 }, { pilar: "B", x: 0.9, y: 0 }];
  const D2 = sint(ps2, [[[0, 0, 1800, 0, 0], [0, 0, 1800, 0, 0]]]);
  const z2: CombinadaCompleta = { pilares: ["A", "B"], L: 3.3, B: 3, h: 0.8, centro: 0.45, inferior: inf, superior: sup };
  const r2 = comprobarCombinada(D2, z2, D0);
  console.log("\ndos pilares a 0,90 m (bandas de 1,20 m: se pisan 0,30 m; juntas ocupan 2,10 m, no 2,40 m)");
  console.log(filas(r2, "transversal-"));
  const { dy } = cantosUtiles(z2, 50);
  const Td = (900 * 0.65) / (0.85 * (dy / 1000));
  console.log(`  a mano, las dos juntas: 2·Td=${fmt(2 * Td, 1)} kN frente a As·fyd de 2,10 m = ${fmt((areaPorMetro(inf.y) * 2.1 * (500 / 1.15)) / 1000, 1)} kN => ${fmt((2 * Td * 1000) / (areaPorMetro(inf.y) * 2.1 * (500 / 1.15)))}`);
}

console.log("\n=== (b) punzonamiento según el vuelo del pilar extremo ===");
{
  // Zapata ancha (B=3,2), pilar A 0,4×0,4 con N=2500; se varía el vuelo desde su cara al extremo
  const ps = [{ pilar: "A", x: 0, y: 0 }, { pilar: "B", x: 5, y: 0 }];
  const D = sint(ps, [[[0, 0, 2500, 0, 0], [0, 0, 2500, 0, 0]]]);
  for (const vuelo of [0, 0.005, 0.02, 0.05, 0.15, 0.3, 0.6, 1.0, 1.5]) {
    // simétrica: mismo vuelo a los dos lados
    const L = 5 + 0.4 + 2 * vuelo;
    const z: CombinadaCompleta = { pilares: ["A", "B"], L, B: 3.2, h: 0.7, centro: 2.5, inferior: inf, superior: sup };
    const r = comprobarCombinada(D, z, D0);
    const { dx, dy } = cantosUtiles(z, 50);
    const d = (dx + dy) / 2000;
    const pz = punzonamientoPilar(D.eje.pilares, 0, 2.5, L, 3.2, d);
    const f = r.filas.find((x) => x.id === "punzonamiento-A");
    // A mano, perímetro abierto hacia el borde (EC2 fig. 6.15): u(a) = ay + 2·(ax + vuelo) + π·a, área = (ax+vuelo+a)·(ay+2a) − (2 − π/2)·a² (dos esquinas redondeadas)
    const rhoP = Math.sqrt((areaPorMetro(inf.x) / (1000 * dx)) * (areaPorMetro(inf.y) / (1000 * dy)));
    const vRdc = (cortanteResistente(1, d * 1000, rhoP, 25) / (d * 1000)) * 1000;
    const sigma = 5000 / (L * 3.2);
    let peor = 0;
    let aPeor = 0;
    for (let j = 1; j <= 400; j++) {
      const a = (2 * d * j) / 400;
      if (a > 1.4) break; // no pasar de los bordes laterales (B/2 − ay/2 = 1,4)
      const u = 0.4 + 2 * (0.4 + vuelo) + Math.PI * a;
      const area = (0.4 + vuelo + a) * (0.4 + 2 * a) - (2 - Math.PI / 2) * a * a;
      const red = Math.max(0, 2500 - sigma * area);
      const vEd = (1.4 * red) / (u * d) / 1000; // β = 1,4 de borde
      const vRd = (vRdc * 2 * d) / a;
      if (vEd / vRd > peor) [peor, aPeor] = [vEd / vRd, a];
    }
    console.log(`vuelo=${fmt(vuelo)}  abiertos=${pz.abiertos} aMax=${fmt(pz.aMax)} (2d=${fmt(2 * d)})  fila=${f ? fmt(f.aprovechamiento) + " " + f.descripcion.slice(20) : "NO HAY FILA"}  | a mano, abierto al borde: ${fmt(peor)} (a=${fmt(aPeor)})  | cortante-x: ${r.filas.filter((x) => x.id === "cortante-x").map((x) => fmt(x.aprovechamiento) + " " + x.valor).join("; ")}  cumple=${r.cumple}`);
  }
}
