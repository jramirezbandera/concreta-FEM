/**
 * Cuánto pesa cada hueco en el aprovechamiento: el momento de arriba en el quiebro (q·R²/8), el cortante y el rasante por equilibrio,
 * el segundo orden de una recta y el armado con las fuerzas sin reducir por μ. `bun … d_huecos.ts <forma> [canto]`.
 */
import { comprobarEscaleras, demandasEscalera } from "../../../src/comprobaciones/escaleras.ts";
import { filasSismoEscalera, sismoDeEscalera, axilDeCorte, type CorteSismo } from "../../../src/comprobaciones/escalerasSismo.ts";
import { capacidadFranja } from "../../../src/comprobaciones/comprobar/muros.ts";
import { areaCada } from "../../../src/comprobaciones/comprobar/chapas.ts";
import { partesAnejo } from "../../../src/motor/alternativa.ts";
import { respuestasModales } from "../../../src/motor/espectral.ts";
import type { ModeloFisico } from "../../../src/compilador/fisico.ts";
import { FORMAS } from "./b_escalera.ts";
import { n1, todo } from "./base.ts";

const [forma, canto] = [process.argv[2]!, Number(process.argv[3] ?? 0)];
const f0 = FORMAS[forma]!();
const f: ModeloFisico = canto ? { ...f0, escaleras: f0.escaleras!.map((e) => ({ ...e, canto })) } : f0;
const { c, q, r } = todo(f);
const e = q.escaleras[0]!; const E = e.escalera;
const a = c.modelo.modal!.alternativa!; const de = c.mapeo.escalerasSismo!;
const s = sismoDeEscalera(q, e)!;
const p = comprobarEscaleras(q, undefined, undefined, { proponer: true, filas: true });
if (!p.valido) throw new Error("no comprueba");
const y = p.valor.escaleras[0]!;
const mat = f.materiales.find((g) => g.id === E.material) as never;
console.log(`== ${forma} ${E.canto}: ${y.texto ?? "sin propuesta"} ${(y as { motivo?: string }).motivo ?? ""} ${y.pendientes.map((x) => x.motivo.slice(0, 160)).join(" / ")}`);
const u = (cs: CorteSismo[], arm: never) => filasSismoEscalera({ ...s, cortes: cs }, E.canto, mat, arm).filas.map((g) => `${g.id.replace("losa/sismo-", "")} ${n1(g.aprovechamiento ?? 9.99, 2)}`).join("; ");
const arm = (y.armado ?? { inferior: { diametro: 16, separacion: 150 }, superior: { diametro: 12, separacion: 150 }, reparto: { diametro: 8, separacion: 200 } }) as never as { inferior: { diametro: number }; superior: { diametro: number } };
const base = u(s.cortes, arm as never);
console.log("  tal cual:", base);
// Los cortes de las filas junto a un quiebro
const alt = respuestasModales(r.modal!.alternativa!);
const nc = q.fisico.casos.length;
const porCaso = (n: number, g: (x: ReturnType<typeof partesAnejo>, o: Float64Array) => void) => { const pb = new Float64Array(q.nb * n); alt.forEach((m, i) => g(partesAnejo(a, m.anejo!), pb.subarray((q.nb - alt.length + i) * n, (q.nb - alt.length + i + 1) * n))); return q.sup.porLogico(pb, n).slice((nc - 4) * n).map(Math.abs); };
const COMB = [[1, 0, 0.3, 0], [0, 1, 0, 0.3], [0.3, 0, 1, 0], [0, 0.3, 0, 1], [1, 0, 0, 0.3], [0, 1, 0.3, 0], [0.3, 0, 0, 1], [0, 0.3, 1, 0]];
const env = (v: Float64Array, n: number, j: number, k: number[]) => k.reduce((t, x, i) => t + x * v[i * n + j]!, 0);
const ksis = s.combinaciones.map((k) => k.f);
const nuevos: CorteSismo[] = [];
const ultimo = E.tabicas.length - 1;
if (forma === "L" || forma === "Ulados" || forma === "C")
  for (const pi of e.pisos)
    for (let k = 0; k <= ultimo; k++) {
      const ls = de.laminas.map((l, i) => ({ l, i })).filter((x) => x.l.planta === pi.arriba && x.l.parte === "tramo" && x.l.k === k);
      const filas = ls[0]!.l.filas;
      const enQ = [...(k < ultimo ? [filas - 1] : []), ...(k > 0 ? [0] : [])];
      const fr = forma === "C" ? pi.franjas.find((x) => x.id === String(k + 1))! : pi.franjas.find((x) => x.id === (k ? "2" : "1"))!;
      const t = fr.viga.trozos[forma === "C" && k === 1 ? 1 : 0]!;
      const R = Math.max(t.x1 - t.x0, forma === "C" ? E.ancho : 0);
      const sup = Math.max(...ksis.map((g) => t.q.reduce((z, w, i) => z + g[i]! * w, 0))) * (R * R) / 8;
      for (const fi of enQ) {
        const en = ls.filter((x) => x.l.fila === fi).sort((x, z) => x.l.columna - z.l.columna);
        const b = en.reduce((z, x) => z + x.l.ancho, 0); const lg = en[0]!.l.largo;
        const v = porCaso(8, (z, o) => { let [N, M, V, Mz, T, S, w0] = [0, 0, 0, 0, 0, 0, 0]; for (const x of en) { const j = 8 * x.i; const w = x.l.ancho; const L = z.laminas; N += L[j]! * w; M += L[j + 3]! * w; V += L[j + 6]! * w; Mz += L[j]! * w * (w0 + w / 2 - b / 2); T += L[j + 5]! * w; S += L[j + 2]! * w; w0 += w; } Mz /= 1 - 1 / en.length ** 2; o.set([(M + V * lg / 2) / b, (M - V * lg / 2) / b, T / b, N / b, S / b, (Mz + S * lg / 2) / b ** 2, (Mz - S * lg / 2) / b ** 2, V / b]); });
        for (const g of COMB) nuevos.push({ planta: pi.arriba, franja: "quiebro", x: 0, barras: "principal", inferior: 0, superior: sup, V: 0, m: Math.max(env(v, 8, 0, g), env(v, 8, 1, g)) + env(v, 8, 2, g), v: env(v, 8, 7, g), n: env(v, 8, 3, g), mz: Math.max(env(v, 8, 5, g), env(v, 8, 6, g)), n12: env(v, 8, 4, g), comb: "a mano" });
      }
    }
if (nuevos.length) { console.log(`  con q·R²/8 = ${n1(Math.max(...nuevos.map((x) => x.superior)))} arriba en los quiebros: ${u([...s.cortes, ...nuevos], arm as never)}`); console.log(`  sólo esos cortes, sin él: ${u(nuevos.map((x) => ({ ...x, superior: 0 })), arm as never)}; con él: ${u(nuevos, arm as never)}`); }
// μ = 2 → 1: el armado que pediría sin reducir
console.log("  con las fuerzas del sismo sin dividir por μ = 2:", u(s.cortes.map((x) => ({ ...x, m: 2 * x.m, v: 2 * x.v, n: 2 * x.n, mz: 2 * x.mz, n12: 2 * x.n12 })), arm as never));
console.log("  ×1,25:", u(s.cortes.map((x) => ({ ...x, m: 1.25 * x.m, v: 1.25 * x.v, n: 1.25 * x.n, mz: 1.25 * x.mz, n12: 1.25 * x.n12 })), arm as never));
// Segundo orden del apretón, con el axil medio y 0,3·EI
const claves = [...new Set(de.laminas.filter((l) => l.parte === "tramo").map((l) => `${l.planta}|${l.k}`))];
const lt = Math.max(...claves.map((k) => { const l = de.laminas.find((x) => x.parte === "tramo" && `${x.planta}|${x.k}` === k)!; return l.filas * l.largo; }));
const h = 1000 * E.canto; const EI = (0.3 * 27264e3 * E.canto ** 3) / 12;
let peor = { u: 0, t: "" };
for (const x of s.cortes.filter((z) => z.barras === "principal")) {
  const amp = 1 / (1 - x.n / ((Math.PI ** 2 * EI) / lt ** 2));
  const M = (x.inferior + x.m + x.n * (lt / 400)) * amp;
  const d = h - 30 - arm.inferior.diametro / 2;
  const cap = capacidadFranja({ b: 1000, h, fck: 25, fyk: 500, yComp: 30 + arm.superior.diametro / 2, AsComp: areaCada(arm.superior as never), yTens: d, AsTens: areaCada(arm.inferior as never) }, x.n);
  if (M / cap.MRd > peor.u) peor = { u: M / cap.MRd, t: `N ${n1(x.n)} kN/m (${n1((100 * x.n) / (16.667 * h), 1)} %), amplificación ${n1(amp, 2)}, M ${n1(x.inferior + x.m)} → ${n1(M)}, MRd ${n1(cap.MRd)}, axil del plano ${n1(axilDeCorte(x, h, 16.667))}` };
}
console.log(`  segundo orden (l ${n1(lt, 2)} m, λ ${n1(lt / (E.canto / Math.sqrt(12)), 0)}): ${n1(peor.u, 2)}; ${peor.t}`);
// Cortante y rasante de cada corte del primer tramo: por equilibrio y por las láminas, ya combinados
const nn = c.modelo.nudos.length; const nudo = (i: number) => (i < nn ? c.modelo.nudos[i]! : a.nudos[i - nn]!);
const pies = a.apoyos!.filter((z) => !z.coartados[3]).map((z) => z.nudo - nn);
const suyas = de.laminas.map((l, i) => ({ l, i })).filter((x) => x.l.planta === e.pisos[0]!.arriba && x.l.parte === "tramo" && x.l.k === 0);
const e1 = a.laminas![suyas[0]!.i]!.eje1! as unknown as number[]; const le = Math.hypot(...e1); const u1 = e1.map((x) => x / le);
const hl = Math.hypot(u1[0]!, u1[1]!); const lat = [-u1[1]! / hl, u1[0]! / hl, 0]; const nor = [-u1[2]! * lat[1]!, u1[2]! * lat[0]!, u1[0]! * lat[1]! - u1[1]! * lat[0]!];
const eq = porCaso(2, (z, o) => { for (const i of pies) for (let k = 0; k < 3; k++) { o[0]! += (z.reacciones[6 * i + k]! * nor[k]!) / E.ancho; o[1]! += (z.reacciones[6 * i + k]! * lat[k]!) / E.ancho; } });
const [Ve, Se] = [0, 1].map((j) => Math.max(...COMB.map((g) => env(eq, 2, j, g))));
const nf = suyas[0]!.l.filas; const cf = [];
for (let fi = 0; fi < nf; fi++) { const en = suyas.filter((x) => x.l.fila === fi); const v = porCaso(2, (z, o) => { for (const x of en) { o[0]! += (z.laminas[8 * x.i + 6]! * x.l.ancho) / E.ancho; o[1]! += (z.laminas[8 * x.i + 2]! * x.l.ancho) / E.ancho; } }); cf.push([0, 1].map((j) => Math.max(...COMB.map((g) => env(v, 2, j, g))))); }
console.log(`  primer tramo, V ${n1(Ve!, 2)} y rasante ${n1(Se!, 2)} kN/m por equilibrio (constantes); por láminas, fila a fila: V ${cf.map((x) => n1(x[0]!, 1)).join(" ")} | S ${cf.map((x) => n1(x[1]!, 1)).join(" ")}`);
void nudo; void demandasEscalera;
