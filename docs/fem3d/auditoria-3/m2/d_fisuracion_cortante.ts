// Fisuración con tracción de membrana (MU3-e) frente a la sección fisurada exacta; cara del cortante con M ≈ 0;
// VRd,c a mano; tracción pura sin momento en la ELS; machón con N NaN; material que no es hormigón.
import { comprobarMuro, armadoMuroObra } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/comprobar/muros.ts";
import type { DemandasMuro, EstacionMuro } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/demandas/muros.ts";
import type { ArmadoMuro } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/armadoMuros.ts";
import { fisuracionRC } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/concreta/lib/calculations/rcBeams.ts";
import { getConcrete } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/concreta/data/materials.ts";

function una(t: number, fck: number, direccion: "vertical" | "horizontal", e: Partial<EstacionMuro>, plantas: DemandasMuro["plantas"] = [], machones: DemandasMuro["machones"] = [], sinELS = true, material: any = { id: "HA", tipo: "hormigon", fck }): DemandasMuro {
  const franja = { id: `W:T1:${direccion === "vertical" ? "V" : "H"}1`, muro: "W", tramo: 0, direccion, t0: 0, t1: 1, ancho: 1, l0: 0, l1: 3 } as any;
  const estacion: EstacionMuro = { franja: franja.id, indice: 0, l: 1, tipo: "paso", lado: 0, s: 0.5, z: 1, izquierda: [], derecha: [], mIzquierda: 0, mDerecha: 0, combIzquierda: "", combDerecha: "", v: 0, combV: "", nTraccion: -Infinity, cpIzquierda: 0, cpDerecha: 0, nCp: 0, ...e };
  return { muro: "W", espesor: t / 1000, material, plantas, franjas: [{ franja, estaciones: [estacion], sinValor: 0 }], machones, combinaciones: 1, sinELS, betaUno: true };
}
const B = (d: number, s: number) => ({ diametro: d, separacion: s });
const fila = (r: ReturnType<typeof comprobarMuro>, id: string) => r.filas.find((f) => f.id === id);

// ── 1. Fisuración con tracción: σs del código frente a la sección fisurada con M y N de tracción ──
console.log("── 1. Fisuración con n de tracción (horizontal de un sótano) ──");
function sigmaExacta(b: number, h: number, d: number, As: number, fck: number, M_kNm: number, Nt_kN: number): number {
  const n = 200000 / (getConcrete(fck).Ecm * 1000);
  // incógnitas x y σc (borde comprimido): T − C = Nt; C·(h/2 − x/3) + T·(d − h/2) = M
  const f = (x: number) => {
    const C1 = 0.5 * b * x; // por unidad de σc
    const T1 = As * n * (d - x) / x;
    const sc = (Nt_kN * 1000) / (T1 - C1);
    return { res: C1 * sc * (h / 2 - x / 3) + T1 * sc * (d - h / 2) - M_kNm * 1e6, ss: n * sc * (d - x) / x, sc };
  };
  // T1 − C1 > 0 ⇔ x < x0 (la fibra neutra de la flexión simple); bisecar en (0, x0)
  let lo = 1e-6, hi = d;
  for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (As * n * (d - m) / m - 0.5 * b * m > 0) lo = m; else hi = m; }
  const x0 = lo;
  let a = 1e-6, c = x0 * (1 - 1e-9);
  // res(x→x0) → +∞·signo…; buscar el cambio de signo
  for (let i = 0; i < 300; i++) { const m = (a + c) / 2; if (f(m).res < 0) a = m; else c = m; }
  return f((a + c) / 2).ss;
}
for (const [t, r, dh, D, s] of [[300, 30, 0, 12, 200], [250, 30, 0, 12, 150], [200, 30, 0, 10, 150], [200, 40, 0, 12, 200]] as const) {
  const a: ArmadoMuro = { vertical: { izquierda: B(10, 250), derecha: B(10, 250) }, horizontal: { izquierda: B(D, s), derecha: B(D, s) } };
  const As = Math.PI * D * D / 4 * 1000 / s;
  const d = t - r - D / 2;
  for (const [M, N] of [[10, 0], [10, 50], [5, 100], [2, 150]] as const) {
    const res = comprobarMuro(una(t, 25, "horizontal", { cpIzquierda: M, nCp: N, izquierda: [{ m: M, n: N, comb: "x" }], mIzquierda: M }, [], [], false), armadoMuroObra(a, { recubrimiento: r } as any));
    const f = fila(res, "horizontal-izquierda/fisuracion");
    const Ms = M + N * (d - t / 2) / 1000;
    const cod = fisuracionRC({ b: 1000, h: t, cover: r, stirrupDiam: 0, stirrupLegs: 0, fck: 25, fyk: 500, exposureClass: "XC2", Md: 0, VEd: 0, Ms, nBars: As / (Math.PI * D * D / 4), barDiam: D, nBarsComp: 0, barDiamComp: 0, stirrupSpacing: 0, bondClass: "good" } as any, As, d);
    // Con e = M/N < d − t/2 la resultante cae entre las dos capas: toda la sección en tracción, las dos capas (iguales) trabajan
    const a2 = d - t / 2;
    const ex = N > 0 ? (M * 1000 / N < a2 ? (N * 1000 * (M * 1000 / N + a2)) / (2 * a2) / As : sigmaExacta(1000, t, d, As, 25, M, N)) : cod.sigmaS;
    // wk con la σs exacta: la misma fórmula del módulo, con el Ms que da esa σs
    const MsEq = Ms * ex / cod.sigmaS;
    const wkEx = fisuracionRC({ b: 1000, h: t, cover: r, stirrupDiam: 0, stirrupLegs: 0, fck: 25, fyk: 500, exposureClass: "XC2", Md: 0, VEd: 0, Ms: MsEq, nBars: As / (Math.PI * D * D / 4), barDiam: D, nBarsComp: 0, barDiamComp: 0, stirrupSpacing: 0, bondClass: "good" } as any, As, d).wk;
    console.log(`  t=${t} r=${r} Ø${D}/${s} M=${M} n=${N}: código ${f?.fila.valueStr} (σs=${cod.sigmaS.toFixed(0)}) | σs exacta = ${ex.toFixed(0)} MPa (${((cod.sigmaS / ex - 1) * 100).toFixed(1)} %), wk con ella = ${wkEx.toFixed(3)} (${(100 * (cod.wk / wkEx - 1)).toFixed(0)} %)`);
  }
}
console.log("── 1b. Tracción de membrana cuasipermanente sin momento: ¿hay fila de fisuración? ──");
{
  const a: ArmadoMuro = { vertical: { izquierda: B(10, 250), derecha: B(10, 250) }, horizontal: { izquierda: B(10, 200), derecha: B(10, 200) } };
  const res = comprobarMuro(una(250, 25, "horizontal", { cpIzquierda: 0, cpDerecha: 0, nCp: 200, izquierda: [{ m: 0, n: 280, comb: "x" }], derecha: [{ m: 0, n: 280, comb: "x" }] }, [], [], false), armadoMuroObra(a));
  console.log("  n cuasipermanente = 200 kN/m (σs = 200e3/785 = 255 MPa en tracción pura), M = 0: filas =", res.filas.filter((f) => /fisuracion|flexion/.test(f.id)).map((f) => `${f.id}=${f.aprovechamiento.toFixed(3)}`).join(", ") || "ninguna", "| cumple:", res.cumple);
}

// ── 2. Cortante fuera del plano: VRd,c a mano y la cara elegida con M ≈ 0 ──
console.log("── 2. Cortante fuera del plano ──");
{
  const vrdc = (fck: number, d: number, As: number, sig: number) => { const k = Math.min(1 + Math.sqrt(200 / d), 2); const rho = Math.min(As / (1000 * d), 0.02); return (Math.max(0.18 / 1.5 * k * Math.cbrt(100 * rho * fck), 0.035 * k ** 1.5 * Math.sqrt(fck)) + 0.15 * sig) * 1000 * d / 1000; };
  const a: ArmadoMuro = { vertical: { izquierda: B(20, 100), derecha: B(10, 300) }, horizontal: { izquierda: B(10, 200), derecha: B(10, 200) } };
  const t = 300;
  const dI = t - 30 - 10 - 10, dD = t - 30 - 10 - 5;
  const [vI, vD] = [vrdc(25, dI, Math.PI * 100 * 10, 0), vrdc(25, dD, Math.PI * 25 * 1000 / 300, 0)];
  console.log(`  a mano (EC2, vmín 0,035): VRd,c con la izquierda Ø20/100 = ${vI.toFixed(1)} kN/m; con la derecha Ø10/300 = ${vD.toFixed(1)} kN/m`);
  for (const [mI, mD, que] of [[0, 0, "M = 0 en las dos caras (base articulada, borde libre)"], [0.5, 0.4, "M casi igual"], [0, 30, "tracciona la derecha"]] as const) {
    const res = comprobarMuro(una(t, 25, "vertical", { v: 150, mIzquierda: mI, mDerecha: mD, nTraccion: -50 }), armadoMuroObra(a));
    const f = res.filas.find((x) => /cortante/.test(x.id))!;
    console.log(`  ${que}: fila ${f.id} ${f.fila.valueStr} | ${f.fila.limitStr} → ${f.aprovechamiento.toFixed(3)} ${f.estado}`);
  }
}

// ── 3. Robustez ──
console.log("── 3. Robustez ──");
{
  const a: ArmadoMuro = { vertical: { izquierda: B(10, 250), derecha: B(10, 250) }, horizontal: { izquierda: B(10, 200), derecha: B(10, 200) } };
  const r1 = comprobarMuro(una(250, 25, "vertical", {}, [], [], true, { id: "FAB", tipo: "general", E: 1e7, nu: 0.2, gamma: 18 }), armadoMuroObra(a));
  console.log("  material general:", r1.cumple, JSON.stringify(r1.pendientes).slice(0, 120));
  const r2 = comprobarMuro(una(250, 25, "vertical", {}, [], [{ id: "M", tramo: 1, planta: "P", largo: 2, demandas: [{ comb: "a", v: NaN, n: -100 }, { comb: "b", v: 10, n: NaN }], sinValor: 0 }]), armadoMuroObra(a));
  console.log("  machón con v o n NaN:", r2.filas.filter((f) => f.id.startsWith("machon")).map((f) => `${f.aprovechamiento} ${f.estado} ${f.fila.valueStr} ${f.fila.limitStr}`), "cumple:", r2.cumple);
  const r3 = comprobarMuro(una(250, 25, "vertical", { izquierda: [{ m: NaN, n: -100, comb: "a" }], v: NaN, mIzquierda: NaN }), armadoMuroObra(a));
  console.log("  estación con m y v NaN:", r3.filas.filter((f) => /flexion|cortante/.test(f.id)).map((f) => `${f.id} ${f.aprovechamiento} ${f.estado}`), "cumple:", r3.cumple);
  const r4 = comprobarMuro({ ...una(250, 25, "vertical", {}), franjas: [] }, armadoMuroObra(a));
  console.log("  muro sin ninguna franja ni machón:", "cumple:", r4.cumple, "filas:", r4.filas.length, "pendientes:", r4.pendientes.length);
  const r5 = comprobarMuro(una(250, 37, "vertical", { izquierda: [{ m: 20, n: -100, comb: "a" }], mIzquierda: 20 }), armadoMuroObra(a));
  console.log("  fck = 37 (fuera de la tabla):", r5.filas.find((f) => /flexion/.test(f.id))?.aprovechamiento.toFixed(3));
  // machón a tracción
  const r6 = comprobarMuro(una(250, 25, "vertical", {}, [], [{ id: "M", tramo: 1, planta: "P", largo: 1, demandas: [{ comb: "a", v: 100, n: 400 }], sinValor: 0 }]), armadoMuroObra(a));
  console.log("  machón de 1 m con N = +400 kN (tracción; NtRd de su vertical = 628·435/1000 = 273 kN):", r6.filas.filter((f) => f.id.startsWith("machon")).map((f) => `${f.aprovechamiento.toFixed(3)} ${f.estado} ${f.fila.limitStr}`), "cumple:", r6.cumple);
}
