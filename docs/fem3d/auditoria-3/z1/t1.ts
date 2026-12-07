// Medianera con pilar girado: qb a mano frente al programa, con la fuerza hacia el lindero y al revés
import { calculado } from "./comun.ts";
import { pilarAislado } from "D:/PROGRAMACION/Concreta FEM/validacion/co/modelosZapatas.ts";
import { demandasZapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/demandas/zapatas.ts";
import { comprobarZapata, datosZapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/comprobar/zapatas.ts";
const P = 400, F = 20, Hp = 3, giro = 30, cx = 0.5, cy = 0.3;
const B = 1.8, L = 2.2, h = 0.6, tierras = 0.4, gs = 18;
const d = datosZapata(25, undefined, { tensionAdmisible: 200, pesoEspecifico: gs, rozamiento: 0.5, tierras });
const t = giro * Math.PI / 180;
for (const lind of ["+x", "-x", "+y", "-y"] as const) {
  for (const sentido of [1, -1]) {
    // fuerza global en la dirección local del lindero (sentido=1: hacia el lindero)
    const sg = lind[0] === "+" ? 1 : -1;
    const dl = lind[1] === "x" ? [Math.cos(t), Math.sin(t)] : [-Math.sin(t), Math.cos(t)];
    const Fx = sentido * sg * F * dl[0], Fy = sentido * sg * F * dl[1];
    const q = calculado(pilarAislado({ P, Fx, Fy, altura: Hp, giro, h: cx, b: cy }));
    const D = demandasZapata(q, "P1"); if (!D.valido) throw 1;
    const z = { B, L, h, linderos: [lind], inferior: { x: { diametro: 16, separacion: 200 }, y: { diametro: 16, separacion: 200 } } } as any;
    const c = comprobarZapata(D.valor, z, d);
    // a mano: combinación GEO con W principal: G + W. Lado perpendicular al lindero
    const [lado, otro, cp] = lind[1] === "x" ? [B, L, cx] : [L, B, cy];
    const pp = 25 * 0.3 * 0.5 * Hp; // peso del pilar
    const N = P + pp;
    const W = 25 * B * L * h + gs * tierras * (B * L - cx * cy);
    const ePilar = (lado - cp) / 2;             // del centro de la zapata hacia el lindero
    const M = sentido * F * (Hp + h);            // hacia el lindero
    const e = Math.abs(N * ePilar + M) / (N + W);
    const Beq = e < lado / 20 ? lado : lado - 2 * e;
    const qb = (N + W) / (Beq * otro);
    // sólo G: 
    const e0 = N * ePilar / (N + W); const qb0 = (N + W) / ((lado - 2 * e0) * otro);
    console.log(lind, sentido, "prog qb", c.presion?.qb.toFixed(3), c.presion?.comb, " mano G+W", qb.toFixed(3), " mano G", qb0.toFixed(3), "N prog", D.valor.cargas(h).geo.map((x) => x.N.toFixed(2)).join(","));
    const fv = c.filas.filter((f) => /overturn|sliding/.test(f.id)).map((f) => `${f.id}:${f.aprovechamiento.toFixed(3)}`).join(" ");
    // vuelco a mano hacia el lindero: dest = M (si >0), stab = N*cp/2 + W*lado/2
    const FSv = sentido > 0 ? (N * cp / 2 + W * lado / 2) / M : (N * (lado - cp / 2) + W * lado / 2) / -M;
    console.log("   ", fv, " mano vuelco u", (2 / FSv).toFixed(3), "desliz u", (1.5 / (0.5 * (N + W) / F)).toFixed(3));
  }
}
