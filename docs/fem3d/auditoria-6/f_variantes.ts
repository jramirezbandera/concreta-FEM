/** Lo propuesto, comprobado sin el murete (la fábrica no tira), y por cuánto se puede multiplicar el sismo hasta que falla. `bun … f_variantes.ts <L|U|C|recta>`. */
import { comprobarEscaleras } from "../../../src/comprobaciones/escaleras.ts";
import { filasSismoEscalera, sismoDeEscalera } from "../../../src/comprobaciones/escalerasSismo.ts";
import type { Escalera, ModeloFisico, Vec2 } from "../../../src/compilador/fisico.ts";
import { caja, FORMAS } from "./b_escalera.ts";
import { n1, todo } from "./base.ts";
const murete = { apoyo: "murete", espesor: 0.24, material: "LP" } as const;
const rect = (x0: number, x1: number, y0: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const que = process.argv[2]!;
const casos: [string, ModeloFisico][] = [];
for (const ab of [0.08, 0.12, 0.16])
  for (const canto of [0.18, 0.2])
    if (que === "L") for (const [i, j] of [[9, 9], [6, 12], [12, 6]] as const) { const [a, b] = [2 + (i - 1) * 0.28, 3 + (j - 1) * 0.28]; casos.push([`L ${i}+${j} ab ${ab} h ${canto}`, caja({ forma: "L", canto, tabicas: [i, j], inicio: [2, 2.5], rellano: { en: "fondo", ...murete } } as Partial<Escalera>, [[2, 2], [a + 1, 2], [a + 1, b], [a, b], [a, 3], [2, 3]], [], ab)]); }
    else if (que === "C") casos.push([`C ab ${ab} h ${canto}`, caja({ forma: "C", canto, tabicas: [6, 6, 6], inicio: [2, 2.5], rellano: { en: "fondo", ...murete } } as Partial<Escalera>, rect(2, 4.4, 2, 5.4), [], ab)]);
    else if (que === "U") casos.push([`U ab ${ab} h ${canto}`, caja({ forma: "U", canto, tabicas: [9, 9], ojo: 0.1, inicio: [2, 2.5], rellano: { en: "fondo", ...murete } } as Partial<Escalera>, rect(2, 5.24, 2, 4.1), [], ab)]);
    else { const f = FORMAS.recta!(); casos.push([`recta ab ${ab} h ${canto + 0.02}`, { ...f, acciones: { sismo: { ...f.acciones!.sismo!, ab } }, escaleras: f.escaleras!.map((e) => ({ ...e, canto: canto + 0.02 })) } as ModeloFisico]); }
for (const [nombre, f] of casos) {
  const x = todo(f);
  const e = x.q.escaleras[0]!;
  const p = comprobarEscaleras(x.q, undefined, undefined, { proponer: true, filas: true });
  if (!p.valido) throw new Error("no");
  const y = p.valor.escaleras[0]!;
  const s = sismoDeEscalera(x.q, e)!;
  if (!y.armado) { console.log(`${nombre}: sin propuesta (${((y as { motivo?: string }).motivo ?? y.pendientes[0]?.motivo ?? "").slice(0, 110)})`); continue; }
  const m = f.materiales.find((g) => g.id === e.escalera.material) as never;
  const u = (k: typeof s) => Math.max(...filasSismoEscalera(k, e.escalera.canto, m, y.armado!).filas.map((g) => g.aprovechamiento ?? 9.99));
  let [lo, hi] = [1, 4];
  const por = (z: number) => ({ ...s, cortes: s.cortes.map((c) => ({ ...c, m: z * c.m, v: z * c.v, n: z * c.n, mz: z * c.mz, n12: z * c.n12 })) });
  for (let i = 0; i < 20; i++) { const z = (lo + hi) / 2; if (u(por(z)) <= 1) lo = z; else hi = z; }
  let sin = "";
  if (x.c.mapeo.escalerasSismo!.puntales.length) { const z = todo(f, (a) => ({ ...a, barras: [] })); z.c.mapeo.escalerasSismo!.puntales.length = 0; sin = `; levanta ${s.levanta}, sin murete ${n1(u(sismoDeEscalera(z.q, z.q.escaleras[0]!)!), 2)}`; }
  console.log(`${nombre}: ${y.texto}; sismo ${n1(u(s), 2)}, aguanta el sismo ×${n1(lo, 2)}${sin}`);
}
