/**
 * Cuenta independiente: los esfuerzos de cada corte del primer tramo, por equilibrio desde las reacciones de su arranque, frente a los que lee
 * `sismoDeEscalera` de las láminas. Y lo que queda alrededor: modos, enlaces, armadura a través, quiebros, arranque.
 * `bun … c_equilibrio.ts <forma>`.
 */
import { partesAnejo } from "../../../src/motor/alternativa.ts";
import { respuestasModales } from "../../../src/motor/espectral.ts";
import { capacidadFranja } from "../../../src/comprobaciones/comprobar/muros.ts";
import { areaCada } from "../../../src/comprobaciones/comprobar/chapas.ts";
import { comprobarEscaleras } from "../../../src/comprobaciones/escaleras.ts";
import { sismoDeEscalera } from "../../../src/comprobaciones/escalerasSismo.ts";
import { FORMAS } from "./b_escalera.ts";
import { n1, todo } from "./base.ts";

const forma = process.argv[2]!;
const f = FORMAS[forma]!();
const { c, q, r } = todo(f);
const a = c.modelo.modal!.alternativa!;
const de = c.mapeo.escalerasSismo!;
const nn = c.modelo.nudos.length;
const nudo = (i: number) => (i < nn ? c.modelo.nudos[i]! : a.nudos[i - nn]!);
const alt = respuestasModales(r.modal!.alternativa!);
console.log(`== ${forma}`);
for (const [n, m, s] of [["sin", r.modal!, q.sismoCalculado!], ["con", r.modal!.alternativa!, q.sismoCalculado!.conEscaleras!]] as const)
  console.log(`  ${n}: ${m.modos.slice(0, 6).map((x) => `T ${n1(x.periodo, 3)} mX ${n1(100 * x.masaEfectiva[0]!, 0)} mY ${n1(100 * x.masaEfectiva[1]!, 0)}`).join(" | ")}; suma X ${n1(100 * m.modos.reduce((t, x) => t + x.masaEfectiva[0]!, 0), 1)} %; masa plantas ${n1(m.masas.diafragmas * 9.80665, 1)} kN, suelo ${n1((m.masas as unknown as { apoyos?: number }).apoyos ?? NaN, 2)}; V ${s.respuestas.map((x) => n1(x.basal, 0)).join("/")}`);
// Los enlaces: a qué distancia
const dist = a.restricciones!.flatMap((x) => (x as { maestro: number; esclavos: number[] }).esclavos.map((e) => { const [A, B] = [nudo((x as { maestro: number }).maestro), nudo(e)]; return { d: Math.hypot(A.x - B.x, A.y - B.y, A.z - B.z), dz: Math.abs(A.z - B.z) }; }));
console.log(`  enlaces: ${dist.length}, distancia máx ${n1(Math.max(...dist.map((x) => x.d)), 3)} m, dz máx ${n1(Math.max(...dist.map((x) => x.dz)), 3)} m`);
// El primer tramo, corte a corte y modo a modo
const suyas = de.laminas.map((l, i) => ({ l, i })).filter((x) => x.l.planta === q.escaleras[0]!.pisos[0]!.arriba && x.l.parte === "tramo" && x.l.k === 0);
const L0 = a.laminas![suyas[0]!.i]!;
const e1 = L0.eje1! as unknown as number[];
const le = Math.hypot(...e1); const u1 = e1.map((x) => x / le);
const pies = a.apoyos!.filter((p) => !p.coartados[3]).map((p) => p.nudo - nn);
const filas = suyas[0]!.l.filas; const cols = suyas[0]!.l.columnas;
const cruz = (x: number[], y: number[]) => [x[1]! * y[2]! - x[2]! * y[1]!, x[2]! * y[0]! - x[0]! * y[2]!, x[0]! * y[1]! - x[1]! * y[0]!];
const dot = (x: number[], y: number[]) => x[0]! * y[0]! + x[1]! * y[1]! + x[2]! * y[2]!;
const lat = [-u1[1]!, u1[0]!, 0].map((x) => x / Math.hypot(u1[0]!, u1[1]!));
const nor = cruz(u1, lat);
if (pies.length) {
  const peor = { N: 0, S: 0, Mz: 0, V: 0, M: 0 }; const tope = { N: 0, S: 0, Mz: 0, V: 0, M: 0 };
  const err = { N: 0, S: 0, Mz: 0, V: 0, M: 0 };
  for (const m of alt) {
    const { reacciones, laminas } = partesAnejo(a, m.anejo!);
    for (let fi = 0; fi < filas; fi++) {
      const en = suyas.filter((x) => x.l.fila === fi);
      const P = [0, 0, 0];
      for (const x of en) for (const y of a.laminas![x.i]!.nudos) { const z = nudo(y); P[0]! += z.x / (4 * cols); P[1]! += z.y / (4 * cols); P[2]! += z.z / (4 * cols); }
      const [R, M] = [[0, 0, 0], [0, 0, 0]];
      for (const p of pies) {
        const z = nudo(p + nn); const F = [0, 1, 2].map((k) => reacciones[6 * p + k]!);
        const mm = cruz([z.x - P[0]!, z.y - P[1]!, z.z - P[2]!], F);
        for (let k = 0; k < 3; k++) { R[k]! += F[k]!; M[k]! += mm[k]!; }
      }
      const b = en.reduce((t, x) => t + x.l.ancho, 0);
      let [N, S, V, Mm, Mz, y] = [0, 0, 0, 0, 0, 0];
      for (const x of [...en].sort((s, t) => s.l.columna - t.l.columna)) { const j = 8 * x.i; const w = x.l.ancho; N += laminas[j]! * w; S += laminas[j + 2]! * w; V += laminas[j + 6]! * w; Mm += laminas[j + 3]! * w; Mz += laminas[j]! * w * (y + w / 2 - b / 2); y += w; }
      Mz /= 1 - 1 / cols ** 2;
      const eq = { N: Math.abs(dot(R, u1)), S: Math.abs(dot(R, lat)), Mz: Math.abs(dot(M, nor)), V: Math.abs(dot(R, nor)), M: Math.abs(dot(M, lat)) };
      const la = { N: Math.abs(N), S: Math.abs(S), Mz: Math.abs(Mz), V: Math.abs(V), M: Math.abs(Mm) };
      for (const k of ["N", "S", "Mz", "V", "M"] as const) { tope[k] = Math.max(tope[k], eq[k]); err[k] = Math.max(err[k], Math.abs(eq[k] - la[k])); peor[k] = Math.max(peor[k], la[k]); }
    }
  }
  console.log("  primer tramo, equilibrio frente a láminas (mayor valor de los modos, kN y m; error máx.):", (["N", "S", "Mz", "V", "M"] as const).map((k) => `${k} ${n1(tope[k], 2)} / ${n1(peor[k], 2)} (err ${n1(err[k], 2)})`).join("; "));
}
// A través de los tramos: el rasante y el torsor, en el reparto
const nc = q.fisico.casos.length;
const porCaso = (n: number, g: (x: ReturnType<typeof partesAnejo>, o: Float64Array) => void) => { const pb = new Float64Array(q.nb * n); alt.forEach((m, i) => g(partesAnejo(a, m.anejo!), pb.subarray((q.nb - alt.length + i) * n, (q.nb - alt.length + i + 1) * n))); return q.sup.porLogico(pb, n).slice((nc - 4) * n).map(Math.abs); };
const env = (v: Float64Array, n: number, j: number) => Math.max(...[[1, 0, 0.3, 0], [0, 1, 0, 0.3], [0.3, 0, 1, 0], [0, 0.3, 0, 1], [1, 0, 0, 0.3], [0, 1, 0.3, 0], [0.3, 0, 0, 1], [0, 0.3, 1, 0]].map((s) => s.reduce((t, x, k) => t + x * v[k * n + j]!, 0)));
const p = comprobarEscaleras(q, undefined, undefined, { proponer: true, filas: true });
if (!p.valido) throw new Error("no comprueba");
const y = p.valor.escaleras[0]!;
const E = q.escaleras[0]!.escalera;
const armado = y.armado ?? { inferior: { diametro: 16, separacion: 200 }, superior: { diametro: 12, separacion: 150 }, reparto: { diametro: 8, separacion: 200 } };
const h = 1000 * E.canto;
const tr = de.laminas.map((l, i) => ({ l, i })).filter((x) => x.l.parte === "tramo");
const claves = [...new Set(tr.map((x) => `${x.l.planta}|${x.l.k}|${x.l.fila}`))];
let mejor = { u: 0, n: 0, m: 0, donde: "" };
for (const k of claves) {
  const ls = tr.filter((x) => `${x.l.planta}|${x.l.k}|${x.l.fila}` === k);
  const b = ls.reduce((t, x) => t + x.l.ancho, 0);
  const v = porCaso(4, (z, o) => { for (const x of ls) { const j = 8 * x.i; o[0]! += (z.laminas[j + 1]! * x.l.ancho) / b; o[1]! += (z.laminas[j + 2]! * x.l.ancho) / b; o[2]! += (z.laminas[j + 4]! * x.l.ancho) / b; o[3]! += (z.laminas[j + 5]! * x.l.ancho) / b; } });
  const [n, m] = [env(v, 4, 1), env(v, 4, 2) + env(v, 4, 3)];
  const d = h - 30 - armado.inferior.diametro - armado.reparto.diametro / 2;
  const As = areaCada(armado.reparto as never);
  const cap = capacidadFranja({ b: 1000, h, fck: 25, fyk: 500, yComp: h - d, AsComp: As, yTens: d, AsTens: As }, -n);
  const u = Math.max(m / cap.MRd, n / cap.NtRd);
  if (u > mejor.u) mejor = { u, n, m, donde: k };
}
console.log(`  reparto de los tramos (Ø${armado.reparto.diametro}/${armado.reparto.separacion}): n12 ${n1(mejor.n)} kN/m, m22+m12 ${n1(mejor.m)} kN·m/m → ${n1(mejor.u, 2)} en ${mejor.donde}`);
// La compresión: esbeltez del tramo más largo y su límite (CE Anejo 19 §5.8.3.1, con A = 0,7, B = 1,1, C = 0,7)
const s = sismoDeEscalera(q, q.escaleras[0]!)!;
const N = Math.max(...s.cortes.map((x) => x.n));
const lt = Math.max(...claves.map((k) => k.split("|").slice(0, 2).join("|")).map((k) => { const l = tr.find((x) => `${x.l.planta}|${x.l.k}` === k)!.l; return l.filas * l.largo; }));
const nu = N / ((25 / 1.5) * h);
const lambda = lt / (E.canto / Math.sqrt(12));
const EI = (0.3 * 27264e3 * E.canto ** 3) / 12;
console.log(`  apretón ${n1(N)} kN/m (${n1(100 * nu, 1)} % de fcd·h); esbeltez ${n1(lambda, 0)}, límite ${n1((20 * 0.7 * 1.1 * 0.7) / Math.sqrt(nu), 0)}; amplificación con 0,3·EI: ${n1(1 / (1 - N / ((Math.PI ** 2 * EI) / lt ** 2)), 2)}`);
if (pies.length) { const v = porCaso(3, (z, o) => { for (const x of pies) for (let k = 0; k < 3; k++) o[k]! += z.reacciones[6 * x + k]!; }); console.log(`  arranque con el sismo: Fx ${n1(env(v, 3, 0))} Fy ${n1(env(v, 3, 1))} Fz ±${n1(env(v, 3, 2))} kN; de gravedad (G) ${n1((q.escaleras[0]!.arranque!.porMetro[0]! + q.escaleras[0]!.arranque!.porMetro[1]!) * E.ancho)} kN`); }
const mu = q.escaleras[0]!.murete;
if (mu.length) console.log(`  al terreno por el murete, G sin masa en el edificio: ${n1(mu.reduce((t, w) => t + (w.porMetro[0]! + w.porMetro[1]!) * Math.hypot(w.linea[1][0] - w.linea[0][0], w.linea[1][1] - w.linea[0][1]), 0))} kN de ${n1(r.modal!.masas.diafragmas * 9.80665, 0)}`);
