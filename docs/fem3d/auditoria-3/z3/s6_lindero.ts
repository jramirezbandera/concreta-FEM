// Propuestas del programa con lindero: la banda transversal del pilar del lindero, recortada a lo que cabe en la zapata
import { proponerCombinada, cantosUtiles, areaPorMetro, centroCombinada } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/combinadas.ts";
import { sint, D0, fmt } from "./comun.ts";
console.log("N(ELU) luz | propuesta | fila transversal-A (código) | con la banda que cabe | anclaje-x (vuelo usado)");
for (const N of [800, 1500, 2500, 3500])
  for (const luz of [3, 4.5]) {
    const ps = [{ pilar: "A", x: 0, y: 0, cx: 0.4, cy: 0.4 }, { pilar: "B", x: luz, y: 0, cx: 0.4, cy: 0.4 }];
    const D = sint(ps, [[[0, 0, N, 0, 0], [0, 0, 1.3 * N, 0, 0]]], { geo: [[1 / 1.4]], elu: [[1]] });
    D.resultante = (1.3 * luz) / 2.3;
    for (const lin of [true, false]) {
      const p = proponerCombinada(D, { pilares: ["A", "B"], ...(lin ? { lindero: "inicio" as const } : {}) }, D0);
      if (!p.zapata) { console.log(N, luz, lin, "sin propuesta:", p.motivo); continue; }
      const z = p.zapata;
      const c = centroCombinada(D.eje, z, z.L);
      const izq = c - z.L / 2; // borde izquierdo, desde el eje de A (negativo)
      const w = Math.min(0.4 + z.h, z.L);
      const cabe = Math.min(w / 2, -izq) + Math.min(w / 2, c + z.L / 2);
      const f = p.comprobacion.filas.find((x) => x.id === "transversal-A")!;
      const an = p.comprobacion.filas.find((x) => x.id === "anclaje-x")!;
      void cantosUtiles; void areaPorMetro;
      console.log(`${N} ${luz} ${lin ? "lindero" : "centro "} | ${z.L}×${z.B}×${z.h} y:Ø${z.inferior.y.diametro}/${z.inferior.y.separacion} | ${fmt(f.aprovechamiento)} (${f.descripcion.match(/banda de [\d,]+ m/)?.[0]}) | banda ${fmt(cabe, 2)} m -> ${fmt((f.aprovechamiento * w) / cabe)} | ${fmt(an.aprovechamiento)} ${an.estado} ${an.limite}; vuelos x: ${fmt(-izq - 0.2, 2)} / ${fmt(c + z.L / 2 - luz - 0.2, 2)}`);
    }
  }
