// Sección: capacidadFranja frente a una cuenta a mano (bloque rectangular), simetría de caras, frontera.
import { capacidadFranja, comprobarMuro, armadoMuroObra } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/comprobar/muros.ts";
import { frontera, type DemandasMuro, type EstacionMuro, type PuntoMN } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/demandas/muros.ts";
import type { ArmadoMuro } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/armadoMuros.ts";

// ── 1. MRd a mano: bloque rectangular 0,8x, εcu 3,5 ‰, acero elastoplástico, N>0 compresión ──
function mrdMano(b: number, h: number, fck: number, fyk: number, yC: number, AsC: number, yT: number, AsT: number, N_kN: number): number {
  const fcd = fck / 1.5, fyd = fyk / 1.15, Es = 200000;
  const NM = (x: number) => {
    const a = Math.min(0.8 * x, h);
    let N = fcd * b * a, M = fcd * b * a * (h / 2 - a / 2);
    for (const [y, A] of [[yC, AsC], [yT, AsT]] as const) {
      const eps = 0.0035 * (x - y) / x; // >0 compresión
      const s = Math.max(-fyd, Math.min(fyd, Es * eps));
      N += A * s; M += A * s * (h / 2 - y);
    }
    return { N, M };
  };
  let lo = 1e-6, hi = 5 * h;
  for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (NM(m).N < N_kN * 1000) lo = m; else hi = m; }
  return NM((lo + hi) / 2).M / 1e6;
}
console.log("── 1. capacidadFranja frente al bloque rectangular a mano ──");
let peor = 0;
for (const [h, fck, AsT, AsC, yT, yC] of [[300, 25, 565, 565, 254, 46], [250, 30, 314, 314, 205, 45], [200, 25, 1005, 262, 157, 40], [300, 25, 262, 1340, 252, 48]] as const)
  for (const N of [-300, -100, -20, 0, 200, 800, 1500, 2500, 3500]) {
    const c = capacidadFranja({ b: 1000, h, fck, fyk: 500, yComp: yC, AsComp: AsC, yTens: yT, AsTens: AsT }, N);
    const m = mrdMano(1000, h, fck, 500, yC, AsC, yT, AsT, N);
    const dif = c.mode === "ok" ? (c.MRd - m) / Math.max(Math.abs(m), 5) : NaN;
    if (Number.isFinite(dif)) peor = Math.max(peor, Math.abs(dif));
    if (!(Math.abs(dif) < 0.04)) console.log(`  h=${h} AsT=${AsT} AsC=${AsC} N=${N}: código ${c.MRd.toFixed(2)} (${c.mode}) NtRd=${c.NtRd.toFixed(0)}, mano ${m.toFixed(2)}`);
  }
console.log("  peor diferencia relativa (modo ok):", peor.toFixed(4));

// ── 2. Tracción con armado asimétrico: tracción centrada N = −0,8·NtRd, M = 0 ──
console.log("── 2. Tracción centrada con armado asimétrico ──");
{
  const s = { b: 1000, h: 250, fck: 25, fyk: 500 };
  const fyd = 500 / 1.15;
  const [A1, A2] = [1005, 262]; // pesada, ligera
  const Nt = 0.8 * (A1 + A2) * fyd / 1000;
  const pes = capacidadFranja({ ...s, yComp: 45, AsComp: A2, yTens: 205, AsTens: A1 }, -Nt);
  const lig = capacidadFranja({ ...s, yComp: 45, AsComp: A1, yTens: 205, AsTens: A2 }, -Nt);
  console.log(`  N = −${Nt.toFixed(0)} kN (0,8·NtRd); la tracción centrada sólo resiste 2·min(As)·fyd = ${(2 * A2 * fyd / 1000).toFixed(0)} kN`);
  console.log(`  MRd con la cara pesada traccionada: ${pes.MRd.toFixed(2)} (${pes.mode}); con la ligera: ${lig.MRd.toFixed(2)} (${lig.mode})`);
}

// ── utilidades para muros de mentira ──
function una(t: number, fck: number, direccion: "vertical" | "horizontal", e: Partial<EstacionMuro>, plantas: DemandasMuro["plantas"] = [], machones: DemandasMuro["machones"] = [], sinELS = true): DemandasMuro {
  const franja = { id: `W:T1:${direccion === "vertical" ? "V" : "H"}1`, muro: "W", tramo: 0, direccion, t0: 0, t1: 1, ancho: 1, l0: 0, l1: 3 } as any;
  const estacion: EstacionMuro = { franja: franja.id, indice: 0, l: 1, tipo: "paso", lado: 0, s: 0.5, z: 1, izquierda: [], derecha: [], mIzquierda: 0, mDerecha: 0, combIzquierda: "", combDerecha: "", v: 0, combV: "", nTraccion: -Infinity, cpIzquierda: 0, cpDerecha: 0, nCp: 0, ...e };
  return { muro: "W", espesor: t / 1000, material: { id: "HA", tipo: "hormigon", fck } as any, plantas, franjas: [{ franja, estaciones: [estacion], sinValor: 0 }], machones, combinaciones: 1, sinELS, betaUno: true };
}
const B = (d: number, s: number) => ({ diametro: d, separacion: s });

// ── 3. Simetría de caras ──
console.log("── 3. Simetría: intercambiar caras (armado y demanda) da las mismas filas ──");
{
  const a: ArmadoMuro = { vertical: { izquierda: B(16, 150), derecha: B(10, 250) }, horizontal: { izquierda: B(12, 200), derecha: B(8, 200) } };
  const a2: ArmadoMuro = { vertical: { izquierda: a.vertical.derecha, derecha: a.vertical.izquierda }, horizontal: { izquierda: a.horizontal.derecha, derecha: a.horizontal.izquierda } };
  for (const dir of ["vertical", "horizontal"] as const) {
    const pts: PuntoMN[] = [{ m: 40, n: -300, comb: "a" }, { m: 25, n: 60, comb: "b" }, { m: 10, n: -1500, comb: "c" }];
    const pts2: PuntoMN[] = [{ m: 12, n: -200, comb: "a" }];
    const e1 = { izquierda: pts, derecha: pts2, mIzquierda: 40, mDerecha: 12, v: 80, nTraccion: 60, cpIzquierda: 20, cpDerecha: 5, nCp: 30, planta: "P" };
    const e2 = { izquierda: pts2, derecha: pts, mIzquierda: 12, mDerecha: 40, v: 80, nTraccion: 60, cpIzquierda: 5, cpDerecha: 20, nCp: 30, planta: "P" };
    const pl = [{ planta: "P", z0: 0, z1: 3 }];
    const r1 = comprobarMuro(una(300, 25, dir, e1, pl, [], false), armadoMuroObra(a));
    const r2 = comprobarMuro(una(300, 25, dir, e2, pl, [], false), armadoMuroObra(a2));
    const swap = (id: string) => id.replace("izquierda", "X").replace("derecha", "izquierda").replace("X", "derecha");
    const m1 = new Map(r1.filas.map((f) => [f.id, f.aprovechamiento]));
    let mal = 0;
    for (const f of r2.filas) { const v = m1.get(swap(f.id)); if (v === undefined || Math.abs(v - f.aprovechamiento) > 1e-12 * Math.max(1, Math.abs(v))) { mal++; console.log("   distinta:", f.id, f.aprovechamiento, v); } }
    console.log(`  ${dir}: ${r1.filas.length} filas / ${r2.filas.length}; distintas: ${mal}`);
  }
}

// ── 4. La frontera con la sección real (asimétrica, con tracción): flexión y pandeo ──
console.log("── 4. Frontera frente a todos los pares (flexión y pandeo), sección real ──");
{
  let semilla = 11;
  const azar = () => ((semilla = (semilla * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const armados: ArmadoMuro[] = [
    { vertical: { izquierda: B(10, 250), derecha: B(10, 250) }, horizontal: { izquierda: B(10, 200), derecha: B(10, 200) } },
    { vertical: { izquierda: B(20, 100), derecha: B(10, 300) }, horizontal: { izquierda: B(10, 200), derecha: B(10, 200) } },
    { vertical: { izquierda: B(10, 300), derecha: B(20, 100) }, horizontal: { izquierda: B(10, 200), derecha: B(10, 200) } },
  ];
  let difFlex = 0, difPan = 0, casos = 0, peorPan = 0, peorFlex = 0, sube = 0, peorSube = 0, cruza = 0;
  for (const t of [200, 300])
    for (const H of [3, 6])
      for (const a of armados)
        for (let k = 0; k < 300; k++) {
          const puntos: PuntoMN[] = [];
          const escM = [5, 20, 60][k % 3]!;
          const escN = [100, 600, 3000][(k / 3 | 0) % 3]!;
          for (let i = 0; i < 80; i++) puntos.push({ m: azar() < 0.3 ? 0 : escM * azar(), n: -escN * azar() + 0.15 * escN * (azar() < 0.5 ? 1 : 0) * azar(), comb: `c${i}` });
          const pl = [{ planta: "P", z0: 0, z1: H }];
          const fila = (pts: PuntoMN[], que: string) => comprobarMuro(una(t, 25, "vertical", { izquierda: pts, planta: "P" }, pl), armadoMuroObra(a)).filas.find((f) => f.id === `vertical-izquierda/${que}`)?.aprovechamiento ?? 0;
          const fr = frontera(puntos);
          const [f1, f2] = [fila(puntos, "flexion"), fila(fr, "flexion")];
          const [p1, p2] = [fila(puntos, "pandeo"), fila(fr, "pandeo")];
          casos++;
          if (p1 > Math.max(f1, p2) * (1 + 1e-12)) { sube++; peorSube = Math.max(peorSube, p1 / Math.max(f1, p2) - 1); if (p1 > 1 && Math.max(f1, p2) <= 1) cruza++; if (sube <= 6) console.log(`   MANDA MENOS t=${t} H=${H}: pandeo todos ${p1.toFixed(4)}, pandeo frontera ${p2.toFixed(4)}, flexión ${f1.toFixed(4)}`); }
          if (f1 !== f2) { difFlex++; peorFlex = Math.max(peorFlex, f1 / f2 - 1); }
          if (p1 !== p2) { difPan++; peorPan = Math.max(peorPan, Number.isFinite(p1) && Number.isFinite(p2) ? p1 / p2 - 1 : Infinity); if (false) console.log(`   pandeo t=${t} H=${H}: todos ${p1.toFixed(4)}, frontera ${p2.toFixed(4)}; flexión ${f1.toFixed(4)}`); }
        }
  console.log(`  el máximo del muro baja en ${sube} nubes (peor +${(100 * peorSube).toFixed(2)} %), pasa de no cumplir a cumplir en ${cruza}`);
  console.log(`  ${casos} nubes: flexión distinta en ${difFlex} (peor +${(100 * peorFlex).toFixed(2)} %), pandeo distinto en ${difPan} (peor +${(100 * peorPan).toFixed(2)} %)`);
}
