// E3: descargasPorCaso (CO5-j6) frente a la estática a mano en ejes globales, para todas las orientaciones
// (linderos ±x, ±y, esquinas), con el edificio a 0° y con cada pilar girado por separado 90°/180°/270°
// (los linderos, reescritos en los ejes girados: la misma zapata física).
import { consultas, nucleo, n } from "./comun.ts";
import { edificioZapatas } from "D:/PROGRAMACION/Concreta FEM/validacion/co/modelosZapatas.ts";
import { OBRA, ZAPATAS_BORDE } from "D:/PROGRAMACION/Concreta FEM/validacion/co/medirCentradoras.ts";
import { comprobarZapatas } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/zapatas.ts";
import { datosZapata, descargasPorCaso, type ZapataCompleta } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/comprobar/zapatas.ts";
import { demandasZapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/demandas/zapatas.ts";
import type { Zapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/armado.ts";

await nucleo();
const base = edificioZapatas({ sinImperfeccion: true });
const DATOS = datosZapata(25, { recubrimientoZapatas: 50 }, OBRA.terreno);
const INF = { x: { diametro: 16, separacion: 150 }, y: { diametro: 16, separacion: 150 } };
// lindero global → en ejes de un pilar girado g (múltiplo de 90)
const girarLindero = (l: string, g: number): string => {
  // vector global del lindero
  const s = l[0] === "+" ? 1 : -1;
  const v = l[1] === "x" ? [s, 0] : [0, s];
  const t = (g * Math.PI) / 180;
  // en ejes locales: x' = (cos, sin), y' = (−sin, cos)
  const lx = Math.round(v[0]! * Math.cos(t) + v[1]! * Math.sin(t));
  const ly = Math.round(-v[0]! * Math.sin(t) + v[1]! * Math.cos(t));
  return lx !== 0 ? `${lx > 0 ? "+" : "-"}x` : `${ly > 0 ? "+" : "-"}y`;
};
let peor = 0;
const ref = new Map<string, string>();
for (const g of [0, 90, 180, 270]) {
  const f = { ...base, pilares: base.pilares!.map((p) => ({ ...p, ...(g ? { giro: g } : {}) })) };
  const q = consultas(f);
  const pos = (id: string) => { const p = f.pilares!.find((x) => x.id === id)!; return [p.x, p.y]; };
  const combs = q.combinaciones({ situaciones: ["GEO", "ELU-PT"] });
  if (!combs.valido) throw new Error("c");
  for (const [e, z0] of Object.entries(ZAPATAS_BORDE)) {
    // dimensiones en ejes globales: Bg según X global, Lg según Y global
    const [Bg, Lg, h] = [2.2, 2.6, 0.8];
    const z: ZapataCompleta = { ...z0, linderos: z0.linderos!.map((l) => girarLindero(l, g)) as Zapata["linderos"], B: g % 180 ? Lg : Bg, L: g % 180 ? Bg : Lg, h, inferior: INF };
    const D = demandasZapata(q, e);
    if (!D.valido) throw new Error("d");
    const otros = z.centradoras!.map((id) => ({ id, punto: pos(id) as [number, number] }));
    const casos = descargasPorCaso(D.valor, z, DATOS, otros);
    if (!casos) { console.log(g, e, "SIN casos"); continue; }
    // A mano, en globales: la reacción del pilar por caso (Fz, Mx, My globales), llevada a la cara inferior
    const rr = q.reacciones(e);
    if (!rr.valido) throw new Error("r");
    const R = rr.valor.resultante;
    const nb = R.length / 6;
    let [ex, ey] = [0, 0];
    for (const l of z0.linderos!) { const s = l[0] === "+" ? 1 : -1; if (l[1] === "x") ex = s * (0.2 - Bg / 2); else ey = s * (0.2 - Lg / 2); }
    const vx = z.centradoras!.find((i) => Math.abs(pos(i)[1]! - pos(e)[1]!) < 1e-6);
    const vy = z.centradoras!.find((i) => Math.abs(pos(i)[0]! - pos(e)[0]!) < 1e-6);
    const lx = vx ? pos(vx)[0]! - pos(e)[0]! : 0;
    const ly = vy ? pos(vy)[1]! - pos(e)[1]! : 0;
    const mano = { x: new Float64Array(nb), y: new Float64Array(nb) };
    for (let k = 0; k < nb; k++) {
      const [Hx, Hy, N] = [-R[6 * k]!, -R[6 * k + 1]!, R[6 * k + 2]!];
      const Mx = -R[6 * k + 3]! - h * Hy;
      const My = -R[6 * k + 4]! + h * Hx;
      let Rt: number;
      if (vx && vy) { Rt = (N - My / lx + Mx / ly) / (1 - ex / lx - ey / ly); mano.x[k] = (Rt * ex - My) / lx; mano.y[k] = (Rt * ey + Mx) / ly; }
      else if (vx) { Rt = (N - My / lx) / (1 - ex / lx); mano.x[k] = (Rt * ex - My) / lx; }
      else { Rt = (N + Mx / ly) / (1 - ey / ly); mano.y[k] = (Rt * ey + Mx) / ly; }
    }
    for (const [dir, a] of [["x", vx], ["y", vy]] as const) {
      if (!a) continue;
      const c = casos.get(a)!;
      let dif = 0;
      const firma: string[] = [];
      for (const cb of combs.valor) {
        const [u, v] = [q.combinar(c, 1, cb.factores)[0]!, q.combinar(mano[dir], 1, cb.factores)[0]!];
        dif = Math.max(dif, Math.abs(u - v));
        firma.push(u.toFixed(6));
      }
      peor = Math.max(peor, dif);
      const clave = `${e}→${a}`;
      if (g === 0) ref.set(clave, firma.join());
      const igual = ref.get(clave) === firma.join();
      if (dif > 1e-8 || !igual) console.log(`giro ${g} ${clave}: |código − mano| máx ${dif.toExponential(2)}; frente a giro 0: ${igual ? "igual" : "DISTINTO"}`);
    }
  }
  // y por el camino entero
  const zs: Record<string, Zapata> = Object.fromEntries(Object.entries(ZAPATAS_BORDE).map(([k, z]) => [k, { ...z, linderos: z.linderos!.map((l) => girarLindero(l, g)) as Zapata["linderos"] }]));
  const p = comprobarZapatas(q, zs, OBRA, { proponer: true });
  if (!p.valido) throw new Error("p");
  console.log(`giro de los pilares ${g}:`, p.valor.zapatas.map((z) => `${z.pilar} ${z.zapata?.B}x${z.zapata?.L}x${z.zapata?.h} ${n(z.aprovechamiento, 4)}`).join(" | "));
  console.log("   vigas:", p.valor.vigas!.map((v) => `${v.de}→${v.a} V${n(v.cortante, 3)} M${n(v.momento, 2)} ${v.texto} ${n(v.aprovechamiento, 4)}`).join(" | "));
}
console.log("peor |código − mano| =", peor.toExponential(2));
