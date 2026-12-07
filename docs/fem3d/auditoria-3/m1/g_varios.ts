// Muro de dos plantas con losa intermedia, ventana y puerta: Σ franjas = corte del tramo en cada estación nodal; salto en la cota
import { nucleo, preparar, material, plantas } from "./lib.ts";
import { Cortes } from "D:/PROGRAMACION/Concreta FEM/src/motor/cortes.ts";
import { EsfuerzosMuros } from "D:/PROGRAMACION/Concreta FEM/src/compilador/esfuerzosMuros.ts";
await nucleo();
const L = 7.3, H = 3;
const f: any = {
  plantas: plantas(["P2", "P1", "P0"], [null, H, H]), materiales: [material], secciones: [],
  muros: [{ id: "M", puntos: [[0, 0], [L, 0]], desde: "P0", hasta: "P2", espesor: 0.3, material: "H", huecos: [{ desde: 1.4, hasta: 2.6, z0: 1.0, z1: 2.2 }, { desde: 4.3, hasta: 5.2, z0: 3.0, z1: 5.1 }] }],
  losas: [{ id: "LS", planta: "P1", contorno: [[0, 0], [L, 0], [L, 5], [0, 5]], espesor: 0.25, material: "H", pp: 0 }],
  apoyosLineales: [{ id: "AL", planta: "P1", puntos: [[0, 5], [L, 5]], coartados: [true, true, true, false, false, false] }],
  casos: [{ id: "Q" }, { id: "E" }],
  cargas: [{ tipo: "superficie", id: "q", caso: "Q", planta: "P1", losa: "LS", q: [0, 0, -10] }, { tipo: "empuje", id: "e", caso: "E", muro: "M", lado: "derecho", z0: 0, z1: 6, p0: 40, p1: 0 }],
};
const op = { tamanoMalla: 0.75, modificadores: {}, planoForjado: "medio" };
const { fm, c, casos, avisos } = preparar(f, op);
console.log(avisos);
const cortes = new Cortes(c.modelo);
const vs = fm.franjas("M").filter((x: any) => x.direccion === "vertical");
console.log("franjas V:", vs.map((x: any) => `${x.id.slice(-2)}[${x.t0.toFixed(2)},${x.t1.toFixed(2)}]`).join(" "));
const est0 = fm.estaciones(vs[0].id)!.estaciones.filter((e: any) => e.lado !== 0);
// todas las rectas nodales (de todas las franjas)
const rectas = new Map<string, any>();
for (const v of vs) for (const e of fm.estaciones(v.id)!.estaciones) if (e.lado !== 0) rectas.set(`${e.l.toFixed(4)}|${e.lado}`, e);
for (const [k, e0] of [...rectas].sort()) {
  const [l, lado] = [e0.l, e0.lado];
  let S = [0, 0, 0, 0], W = 0, metodos = new Set<string>();
  for (const v of vs) {
    const e = fm.estaciones(v.id)!.estaciones.find((x: any) => Math.abs(x.l - l) < 1e-9 && x.lado === lado);
    if (!e) continue;
    metodos.add(e.metodo);
    W += e.anchoEnMuro;
    for (const kc of [0, 1]) { S[2 * kc] += e.medios[3 * kc] * e.anchoEnMuro; S[2 * kc + 1] += e.membrana[2 * kc] * e.anchoEnMuro; }
  }
  // corte independiente del tramo entero: lo del lado tomado
  const sx = lado === -1 ? 1 : -1;
  const r = cortes.cortar({ origen: [0, 0, l], x: [0, 0, sx], vz: [0, -1, 0], y: sx === 1 ? [-L, 0] : [0, L], soloLaminas: true } as any, casos as any);
  const laminasMuro = new Set(c.mapeo.muros.M);
  console.log(`${e0.tipo}@${l.toFixed(3)}${lado > 0 ? "+" : "-"} [${[...metodos]}] ancho ${W.toFixed(3)} | ΣMx Q=${S[0].toFixed(4)} E=${S[2].toFixed(4)} ΣN Q=${S[1].toFixed(4)} E=${S[3].toFixed(4)} | corte(valido=${r.valido}) My Q=${r.esfuerzos[4].toFixed(4)} E=${r.esfuerzos[10].toFixed(4)} N Q=${r.esfuerzos[0].toFixed(4)} E=${r.esfuerzos[6].toFixed(4)}`);
}
// salto del momento en la cota P1 en una franja lejos de los huecos
for (const id of ["M:T1:V4", "M:T1:V7"]) {
  const es = fm.estaciones(id)!.estaciones.filter((e: any) => e.tipo === "cota");
  console.log(id, es.map((e: any) => `cota${e.lado > 0 ? "+" : "-"} mx Q=${e.medios[0].toFixed(3)} E=${e.medios[3].toFixed(3)} n Q=${e.membrana[0].toFixed(2)}`).join(" | "));
}
// horizontales de la planta baja a la altura de la ventana
for (const id of ["M:T1:H2", "M:T1:H5", "M:T1:H6"]) {
  const r = fm.estaciones(id)!;
  console.log(id, `z[${r.franja.t0.toFixed(2)},${r.franja.t1.toFixed(2)}]`, r.estaciones.filter((e: any) => e.lado !== 0 || Math.abs(e.l - 2) < 0.01 || Math.abs(e.l - 4.75) < 0.01).map((e: any) => `${e.tipo}@${e.l.toFixed(2)}${e.lado ? (e.lado > 0 ? "+" : "-") : ""}${e.metodo[0]} w=${e.anchoEnMuro.toFixed(2)} mxE=${e.medios[3].toFixed(2)}${e.valido ? "" : "!"}`).join(" | "));
}
const em = new EsfuerzosMuros(f, c, casos as any, op as any);
console.log("machones:", em.machones("M")!.map((m: any) => `${m.id} [${m.desde.toFixed(2)},${m.hasta.toFixed(2)}] z ${m.z0.toFixed(2)}–${m.z1.toFixed(2)} ${m.base.valido && m.cabeza.valido ? "" : "NO VALIDO"}`).join("\n  "));
