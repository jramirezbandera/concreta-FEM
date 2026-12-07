// E5: centradora oblicua (hasta 15° se admite). La estática 3D pide un momento transversal ΔN·dv que el
// terreno tiene que equilibrar; ¿lo ve la comprobación de la zapata?
import { sintetica } from "D:/PROGRAMACION/Concreta FEM/validacion/co/modelosZapatas.ts";
import { comprobarZapata, datosZapata, type ZapataCompleta } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/comprobar/zapatas.ts";
import type { CargaZapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/demandas/zapatas.ts";

const carga = (comb: string, situacion: CargaZapata["situacion"], N: number, o: Partial<CargaZapata> = {}): CargaZapata => ({ comb, situacion, N, Hx: 0, Hy: 0, Mx: 0, My: 0, ...o });
const DATOS = datosZapata(25, { recubrimientoZapatas: 50 }, { tensionAdmisible: 200, pesoEspecifico: 18, rozamiento: 0.5, tierras: 0 });
const Z: ZapataCompleta = { B: 1.6, L: 2.4, h: 0.7, linderos: ["-x"], centradoras: ["P2"], inferior: { x: { diametro: 16, separacion: 150 }, y: { diametro: 16, separacion: 150 } } };
const D = sintetica([carga("G1", "GEO", 600)], [carga("E1", "ELU-PT", 850)], { cx: 0.4, cy: 0.4 });
const fila = (c: ReturnType<typeof comprobarZapata>, id: string) => c.filas.find((f) => f.id === id);
for (const ang of [0, 5, 10, 14.9]) {
  const dv = 5 * Math.tan((ang * Math.PI) / 180);
  const c = comprobarZapata(D, Z, DATOS, [{ id: "P2", punto: [5, dv] }]);
  const cen = c.centradoras[0]!;
  const dN = cen.descarga!.geo.G1![0];
  // A mano: N=600 en el pilar (0,0); R en (e, ey'); ΔN hacia abajo sobre la viga en (5, dv)
  const e = Z.B / 2 - 0.2;
  const R = 600 / (1 - e / 5);
  const dNm = (R * e) / 5;
  // ΣMx (vector) respecto al pilar: +ey'·R (R arriba en y=ey') − dv·ΔN = 0 → ey' = ΔN·dv/R
  const ey = (dNm * dv) / R;
  const W = 25 * Z.B * Z.L * Z.h;
  const eyTot = (R * ey) / (R + W);
  const qbCodigo = c.presion!.qb;
  const qbMano = (R + W) / (Z.B * (eyTot < Z.L / 20 ? Z.L : Z.L - 2 * eyTot));
  const sigMax = ((R + W) / (Z.B * Z.L)) * (1 + (6 * eyTot) / Z.L);
  console.log(`ángulo ${ang}°: luz ${cen.luz.toFixed(3)} dv ${dv.toFixed(3)} | ΔN código ${dN.toFixed(2)} mano ${dNm.toFixed(2)} | qb código ${qbCodigo.toFixed(1)} (σmax ${c.presion!.sigmaMax.toFixed(1)}, ${c.presion!.distribucion}) | a mano con el momento transversal ΔN·dv = ${(dNm * dv).toFixed(1)} kN·m: e_y ${eyTot.toFixed(3)} m → qb ${qbMano.toFixed(1)} (+${((qbMano / qbCodigo - 1) * 100).toFixed(1)} %), σmax ${sigMax.toFixed(1)} | bearing ${fila(c, "bearing")?.aprovechamiento.toFixed(3)} cumple ${c.cumple} pend ${c.pendientes.map((p) => p.motivo).join(";")}`);
}
