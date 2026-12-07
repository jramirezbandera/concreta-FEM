// ¿La propuesta es «la de menos hormigón que cumple y es rígida»? Fuerza bruta sobre L, B, h (paso 0,1) con las barras de la tabla
import { proponerCombinada, comprobarCombinada, type CombinadaCompleta } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/combinadas.ts";
import { tablaBarrasZapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/armar/zapatas.ts";
import { sint, D0, fmt } from "./comun.ts";
const barras = tablaBarrasZapata();
for (const [N, luz] of [[2500, 4.5], [1500, 4.5], [3500, 4.5]] as const) {
  const ps = [{ pilar: "A", x: 0, y: 0 }, { pilar: "B", x: luz, y: 0 }];
  const D = sint(ps, [[[0, 0, N, 0, 0], [0, 0, 1.3 * N, 0, 0]]], { geo: [[1 / 1.4]], elu: [[1]] });
  D.resultante = (1.3 * luz) / 2.3;
  const p = proponerCombinada(D, { pilares: ["A", "B"] }, D0);
  const z = p.zapata!;
  const v0 = z.L * z.B * z.h;
  console.log(`N=${N}: propuesta ${z.L}×${z.B}×${z.h} = ${fmt(v0, 1)} m³ (cumple ${p.comprobacion.cumple}, rígida ${p.comprobacion.rigida}; manda ${p.comprobacion.filas.sort((a, b) => b.aprovechamiento - a.aprovechamiento).filter((f) => f.estado !== "warn").slice(0, 3).map((f) => f.id + " " + fmt(f.aprovechamiento)).join(", ")})`);
  let mejor: { v: number; z: CombinadaCompleta } | null = null;
  const pesada = barras.filter((b) => b.diametro >= 16);
  for (let L = luz + 0.8; L <= 9; L += 0.2)
    for (let B = 1.2; B <= 6; B += 0.2)
      for (let h = 0.5; h <= 1.6; h += 0.1) {
        const v = L * B * h;
        if (mejor && v >= mejor.v) continue;
        // unas pocas armaduras: de menos a más
        for (const bx of [pesada[0]!, pesada[Math.floor(pesada.length / 2)]!, pesada.at(-1)!])
          for (const by of [pesada[0]!, pesada[Math.floor(pesada.length / 2)]!, pesada.at(-1)!])
            for (const bs of [pesada[Math.floor(pesada.length / 2)]!, pesada.at(-1)!]) {
              const zz: CombinadaCompleta = { pilares: ["A", "B"], L: Math.round(L * 100) / 100, B: Math.round(B * 100) / 100, h: Math.round(h * 100) / 100, centro: z.centro!, inferior: { x: bx, y: by }, superior: bs };
              const c = comprobarCombinada(D, zz, D0, { parar: true });
              if (c.cumple && c.rigida && (!mejor || v < mejor.v)) mejor = { v, z: zz };
            }
      }
  if (mejor) {
    const c = comprobarCombinada(D, mejor.z, D0);
    console.log(`   fuerza bruta: ${mejor.z.L}×${mejor.z.B}×${mejor.z.h} = ${fmt(mejor.v, 1)} m³ (cumple ${c.cumple}, rígida ${c.rigida}) inf x Ø${mejor.z.inferior.x.diametro}/${mejor.z.inferior.x.separacion} y Ø${mejor.z.inferior.y.diametro}/${mejor.z.inferior.y.separacion} sup Ø${mejor.z.superior!.diametro}/${mejor.z.superior!.separacion} => la propuesta lleva ×${fmt(v0 / mejor.v, 2)} de hormigón`);
  }
}
