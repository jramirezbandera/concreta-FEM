// Estaciones sin valor, refuerzo que cubre sólo parte de la franja, y la base propuesta para varios espesores.
import { comprobarMuro, armadoMuroObra } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/comprobar/muros.ts";
import { proponerMuro } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/armar/muros.ts";
import type { DemandasMuro, EstacionMuro } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/demandas/muros.ts";
import type { ArmadoMuro } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/armadoMuros.ts";
const B = (d: number, s: number) => ({ diametro: d, separacion: s });
const franja = { id: "W:T1:V1", muro: "W", tramo: 0, direccion: "vertical", t0: 0, t1: 1, ancho: 1, l0: 0, l1: 3 } as any;
const est = (e: Partial<EstacionMuro>): EstacionMuro => ({ franja: franja.id, indice: 0, l: 1, tipo: "paso", lado: 0, s: 0.5, z: 1, izquierda: [], derecha: [], mIzquierda: 0, mDerecha: 0, combIzquierda: "", combDerecha: "", v: 0, combV: "", nTraccion: -Infinity, cpIzquierda: 0, cpDerecha: 0, nCp: 0, ...e });
const muro = (t: number, estaciones: EstacionMuro[], sinValor = 0): DemandasMuro => ({ muro: "W", espesor: t / 1000, material: { id: "HA", tipo: "hormigon", fck: 25 } as any, plantas: [], franjas: [{ franja, estaciones, sinValor }], machones: [], combinaciones: 1, sinELS: false, betaUno: true });
const a: ArmadoMuro = { vertical: { izquierda: B(10, 250), derecha: B(10, 250) }, horizontal: { izquierda: B(12, 250), derecha: B(12, 250) } };

console.log("── 1. Todas las estaciones de la franja sin valor (sinValor = 12, ninguna comprobada) ──");
const r1 = comprobarMuro(muro(250, [], 12), armadoMuroObra(a));
console.log("  cumple:", r1.cumple, "| pendientes:", r1.pendientes.length, "| filas:", r1.filas.map((f) => f.id).join(", "));

console.log("── 2. Un refuerzo de 10 cm de ancho en el centro de una franja de 1 m ──");
const e = est({ izquierda: [{ m: 45, n: -50, comb: "x" }], mIzquierda: 45 });
const sin = comprobarMuro(muro(250, [e]), armadoMuroObra(a)).filas.find((f) => f.id === "vertical-izquierda/flexion")!;
const con = comprobarMuro(muro(250, [e]), armadoMuroObra({ ...a, refuerzos: [{ direccion: "vertical", cara: "izquierda", s: [0.45, 0.55], z: [0.99, 1.01], barras: B(16, 250) }] })).filas.find((f) => f.id === "vertical-izquierda/flexion")!;
console.log(`  sin refuerzo: ${sin.aprovechamiento.toFixed(3)} ${sin.estado} (${sin.fila.limitStr}); con Ø16/250 en s ∈ [0,45; 0,55] (10 cm de 1 m, 2 cm de alto): ${con.aprovechamiento.toFixed(3)} ${con.estado} (${con.fila.limitStr})`);
const fuera = comprobarMuro(muro(250, [e]), armadoMuroObra({ ...a, refuerzos: [{ direccion: "vertical", cara: "izquierda", s: [0.55, 1.45], z: [0, 3], barras: B(16, 250) }] }));
console.log(`  con Ø16/250 en s ∈ [0,55; 1,45] (cubre el 45 % de la franja, no su centro): ${fuera.filas.find((f) => f.id === "vertical-izquierda/flexion")!.aprovechamiento.toFixed(3)}; sinEstaciones: ${JSON.stringify(fuera.sinEstaciones)}`);

console.log("── 3. La base propuesta, sin demandas, para varios espesores: ¿cumple sus reglas? ──");
for (const t of [150, 180, 200, 250, 300, 350, 400, 500, 600, 800, 1000]) {
  const p = proponerMuro({ ...muro(t, []), franjas: [] });
  const mal = p.comprobacion.filas.filter((f) => f.estado === "fail").map((f) => `${f.id}=${f.aprovechamiento.toFixed(2)}`);
  const av = p.armado;
  console.log(`  t=${t}: v ${av.vertical.izquierda.diametro}/${av.vertical.izquierda.separacion} · ${av.vertical.derecha.diametro}/${av.vertical.derecha.separacion} | h ${av.horizontal.izquierda.diametro}/${av.horizontal.izquierda.separacion} · ${av.horizontal.derecha.diametro}/${av.horizontal.derecha.separacion}; fallan: ${mal.join(", ") || "ninguna"}`);
}
