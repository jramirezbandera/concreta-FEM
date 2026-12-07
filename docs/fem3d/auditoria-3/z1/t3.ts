// Esquina con pilar girado: qb = Ntot/((B-2ex)(L-2ey)) a mano
import { calculado } from "./comun.ts";
import { pilarAislado } from "D:/PROGRAMACION/Concreta FEM/validacion/co/modelosZapatas.ts";
import { demandasZapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/demandas/zapatas.ts";
import { comprobarZapata, datosZapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/comprobar/zapatas.ts";
const P = 400, Hp = 3, giro = 30, cx = 0.5, cy = 0.3;
const B = 2.6, L = 3.0, h = 0.6, tierras = 0.4, gs = 18;
const d = datosZapata(25, undefined, { tensionAdmisible: 200, pesoEspecifico: gs, rozamiento: 0.5, tierras });
const t = giro * Math.PI / 180;
for (const lx of ["+x", "-x"] as const) for (const ly of ["+y", "-y"] as const) for (const [fa, fb] of [[12, 7], [-12, 7], [12, -7], [-12, -7]]) {
  // fa: componente local x hacia el lindero x (positiva hacia él); fb: local y hacia el lindero y
  const sx = lx[0] === "+" ? 1 : -1, sy = ly[0] === "+" ? 1 : -1;
  const flx = fa * sx, fly = fb * sy; // locales
  const Fx = flx * Math.cos(t) - fly * Math.sin(t), Fy = flx * Math.sin(t) + fly * Math.cos(t);
  const q = calculado(pilarAislado({ P, Fx, Fy, altura: Hp, giro, h: cx, b: cy }));
  const D = demandasZapata(q, "P1"); if (!D.valido) throw 1;
  const z = { B, L, h, linderos: [ly, lx], inferior: { x: { diametro: 16, separacion: 200 }, y: { diametro: 16, separacion: 200 } } } as any;
  const c = comprobarZapata(D.valor, z, d);
  const N = P, W = 25 * B * L * h + gs * tierras * (B * L - cx * cy);
  const qbDe = (conW: number) => {
    const ex = Math.abs(N * (B - cx) / 2 + conW * fa * (Hp + h)) / (N + W), ey = Math.abs(N * (L - cy) / 2 + conW * fb * (Hp + h)) / (N + W);
    return (N + W) / ((ex < B / 20 ? B : B - 2 * ex) * (ey < L / 20 ? L : L - 2 * ey));
  };
  console.log(lx, ly, fa, fb, "prog", c.presion?.qb.toFixed(3), c.presion?.comb, "mano máx(G, G+W)", Math.max(qbDe(0), qbDe(1)).toFixed(3));
}
