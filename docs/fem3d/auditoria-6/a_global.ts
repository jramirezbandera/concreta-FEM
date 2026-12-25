/** La masa, los periodos y el cortante en la base; lo que llega al arranque; y si una escalera fisurada pide a los pilares más que los dos cálculos. */
import { conDato } from "../../../validacion/es/sismo.ts";
import { partesAnejo } from "../../../src/motor/alternativa.ts";
import { respuestasModales } from "../../../src/motor/espectral.ts";
import { n1, todo } from "./base.ts";

const [que, donde] = [process.argv[2] as "recta", process.argv[3] as "medio"];
const f = { ...conDato(que, donde), cargas: [] } as ReturnType<typeof conDato>;
const t0 = performance.now();
const { c, q, r } = todo(f);
const s = q.sismoCalculado!;
const T = (m: typeof r.modal, k: number) => m!.modos[s.respuestas[k]!.dominante]!.periodo;
console.log(que, donde, `masa ${n1(r.modal!.masas.diafragmas * 9.80665, 0)} kN;`, [0, 1].map((k) => `${"XY"[k]}: sin T ${n1(T(r.modal, k), 3)} V ${n1(s.respuestas[k]!.basal, 0)}; con T ${n1(r.modal!.alternativa!.modos[s.conEscaleras!.respuestas[k]!.dominante]!.periodo, 3)} V ${n1(s.conEscaleras!.respuestas[k]!.basal, 0)}`).join(" | "));
const nl = 0;
/** Lo que llega al arranque: [Fx, Fy, Fz] de los cuatro casos. */
const a = c.modelo.modal!.alternativa!;
const alt = respuestasModales(r.modal!.alternativa!);
const pies = a.apoyos!.map((p) => p.nudo - c.modelo.nudos.length).filter((i) => a.apoyos!.find((p) => p.nudo - c.modelo.nudos.length === i)!.coartados[3] === false);
const porBase = new Float64Array(q.nb * 3);
alt.forEach((m, i) => { const x = partesAnejo(a, m.anejo!).reacciones; for (const p of pies) for (let k = 0; k < 3; k++) porBase[(q.nb - alt.length + i) * 3 + k]! += x[6 * p + k]!; });
const L = q.sup.porLogico(porBase, 3);
const nc = q.fisico.casos.length;
for (let k = nc - 4; k < nc; k++) console.log(`  arranque ${q.fisico.casos[k]!.id}: Fx ${n1(L[3 * k]!)} Fy ${n1(L[3 * k + 1]!)} Fz ${n1(L[3 * k + 2]!)} kN`);
console.log("  gravedad en el arranque, kN/m por caso", JSON.stringify(q.escaleras[0]!.arranque));
/** Esfuerzos de extremo de los pilares, por caso lógico, en valor absoluto. */
const barras = Object.entries(c.mapeo.piezas).filter(([id]) => /^P\d+-\d+/.test(id)).flatMap(([, b]) => b);
function pilares(x: typeof q, desde: number): Float64Array {
  const n = 12 * barras.length;
  const pb = new Float64Array(x.nb * n);
  x.casos.forEach((cs, i) => barras.forEach((b, j) => pb.set(cs.esfuerzosBarras.subarray(12 * b, 12 * b + 12), i * n + 12 * j)));
  const v = x.sup.porLogico(pb, n);
  const m = new Float64Array(n);
  const ncx = x.fisico.casos.length;
  for (let k = ncx - desde; k < ncx - desde + 4; k++) for (let j = 0; j < n; j++) m[j] = Math.max(m[j]!, Math.abs(v[k * n + j]!));
  return m;
}
const [sin, con] = [pilares(q, 8), pilares(q, 4)];
for (const factor of [0.05, 0.1, 0.25, 0.5]) {
  const y = todo(f, (z) => ({ ...z, laminas: z.laminas!.map((l) => ({ ...l, material: { ...l.material, E: factor * l.material.E } })) }));
  const v = pilares(y.q, 4);
  const peor = [0, 1, 2, 4, 5].map((g) => { let [m, tope] = [0, 0]; for (let j = 0; j < v.length; j++) if (j % 6 === g) tope = Math.max(tope, sin[j]!, con[j]!); for (let j = 0; j < v.length; j++) if (j % 6 === g && v[j]! > 0.2 * tope) m = Math.max(m, v[j]! / Math.max(sin[j]!, con[j]!)); return `${["N", "Vy", "Vz", "T", "My", "Mz"][g]} ${n1(m, 3)}`; });
  console.log(`  E x${factor}: V ${y.q.sismoCalculado!.conEscaleras!.respuestas.map((x) => n1(x.basal, 0)).join("/")}; pilares frente a la envolvente: ${peor.join(" ")}`);
}
console.log(`  ${n1((performance.now() - t0) / 1000)} s`, nl);
