// El empuje desde el terreno (editor) sobre un muro en ménsula de dos plantas: M y V de la base frente a la integral de la ley
import { nucleo, preparar, material, plantas } from "./lib.ts";
import { coeficienteEmpuje, leyEmpuje, empujesDesdeTerreno } from "D:/PROGRAMACION/Concreta FEM/src/editor/muros.ts";
import { aplicar } from "D:/PROGRAMACION/Concreta FEM/src/editor/operaciones.ts";
await nucleo();
// Coeficientes a mano
const rad = Math.PI / 180;
const kaCoulomb = (phi: number, delta: number) => { // fórmula general de Coulomb con α = 90°, β = 0
  const [f, d] = [phi * rad, delta * rad];
  return Math.sin(Math.PI / 2 + f) ** 2 / (Math.sin(Math.PI / 2) ** 2 * Math.sin(Math.PI / 2 - d) * (1 + Math.sqrt((Math.sin(f + d) * Math.sin(f)) / (Math.sin(Math.PI / 2 - d) * Math.sin(Math.PI / 2)))) ** 2);
};
for (const [phi, delta] of [[30, 0], [30, 20], [35, 23.33], [25, 10]]) {
  const k = coeficienteEmpuje({ phi, coeficiente: "activo", delta });
  console.log(`Ka·cosδ(φ=${phi}, δ=${delta}) = ${k.toFixed(5)}; Coulomb general·cosδ = ${(kaCoulomb(phi, delta) * Math.cos(delta * rad)).toFixed(5)}; Rankine = ${(Math.tan((45 - phi / 2) * rad) ** 2).toFixed(5)}`);
}
console.log("K0(30) =", coeficienteEmpuje({ phi: 30, coeficiente: "reposo" }));
const L = 12;
function base(): any {
  return {
    plantas: plantas(["P2", "P1", "P0"], [null, 3, 3]), materiales: [material], secciones: [],
    muros: [{ id: "M", puntos: [[0, 0], [L, 0]], desde: "P0", hasta: "P2", espesor: 0.3, material: "H" }],
    casos: [{ id: "T" }], cargas: [],
  };
}
const casosT = [
  { nombre: "seco, H=6 (cabeza)", t: { gamma: 18, phi: 30, altura: 6, coeficiente: "reposo" } },
  { nombre: "seco, H=4.2 (entre plantas), q=10", t: { gamma: 18, phi: 30, altura: 4.2, q: 10, coeficiente: "activo", delta: 20 } },
  { nombre: "freático a 1.3 m, H=4.2, q=5", t: { gamma: 18, phi: 30, altura: 4.2, q: 5, freatico: 1.3, gammaSat: 20, coeficiente: "reposo" } },
  { nombre: "freático en la rasante, H=3", t: { gamma: 18, phi: 30, altura: 3, freatico: 0, coeficiente: "reposo" } },
] as any[];
for (const lado of ["derecho", "izquierdo"] as const)
  for (const { nombre, t } of casosT) {
    let f = base();
    const r: any = empujesDesdeTerreno(f, "M", lado, "T", t, true);
    if (!r.ok) { console.log(nombre, "NO:", r.mensaje); continue; }
    const ops = r.operacion.op === "lote" ? r.operacion.operaciones : [r.operacion];
    f.cargas = ops.filter((o: any) => o.op === "crear").map((o: any) => o.objeto);
    // referencia: integral exacta de la ley teórica (sin redondeos)
    const K = coeficienteEmpuje(t);
    const H = t.altura, q = t.q ?? 0, dw = t.freatico !== undefined && t.freatico < H ? t.freatico : null, gs = t.gammaSat ?? t.gamma + 2;
    const p = (d: number) => (dw === null || d <= dw ? K * (q + t.gamma * d) : K * (q + t.gamma * dw + (gs - 10) * (d - dw)) + 10 * (d - dw));
    let V = 0, M = 0; const n = 200000;
    for (let i = 0; i < n; i++) { const z = ((i + 0.5) * H) / n; const pz = p(H - z); V += (pz * H) / n; M += (pz * z * H) / n; }
    const { fm, avisos } = preparar(f, { tamanoMalla: 0.75, modificadores: {} });
    const e = fm.estaciones("M:T1:V6")!.estaciones.find((x: any) => x.tipo === "base")!;
    const env = fm.envolvente("M:T1:V6", [[1]])![0]!;
    console.log(`${lado} | ${nombre}: cargas ${f.cargas.map((c: any) => `[z ${c.z0}–${c.z1}: ${c.p0}→${c.p1}]`).join("")} | M base FEM ${e.medios[0].toFixed(3)} (ref ${M.toFixed(3)}, ${((Math.abs(e.medios[0]) / M - 1) * 100).toFixed(2)} %) | V ${e.cortantes[0].toFixed(3)} (ref ${V.toFixed(3)}) | WA izq ${env.izquierda.toFixed(2)} der ${env.derecha.toFixed(2)} | ${avisos.join(";")}`);
  }
