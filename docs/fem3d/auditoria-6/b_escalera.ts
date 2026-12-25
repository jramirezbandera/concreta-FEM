/**
 * La propia escalera: lo que pide con el murete y sin él (la fábrica no tira), el rasante de los tramos frente a su reparto,
 * el momento de arriba en los quiebros que lo sujetan y el cortante con la cara más floja. `bun … b_escalera.ts <forma>`.
 */
import { conDato } from "../../../validacion/es/sismo.ts";
import type { Escalera, ModeloFisico, Vec2 } from "../../../src/compilador/fisico.ts";
import { comprobarEscaleras, demandasEscalera } from "../../../src/comprobaciones/escaleras.ts";
import { filasSismoEscalera, sismoDeEscalera } from "../../../src/comprobaciones/escalerasSismo.ts";
import { n1, todo } from "./base.ts";

const rect = (x0: number, x1: number, y0: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
export function caja(e: Partial<Escalera>, hueco: Vec2[], muros: { id: string; puntos: Vec2[] }[] = [], ab = 0.12): ModeloFisico {
  const pl = ["P2", "P1"];
  return {
    plantas: [{ id: "P2", altura: null }, { id: "P1", altura: 3 }, { id: "P0", altura: 3, diafragma: "ninguno" }],
    materiales: [{ id: "HA", tipo: "hormigon", fck: 25 }, { id: "LP", tipo: "fabrica", pieza: "macizo", fk: 4 }],
    secciones: [{ id: "p", material: "HA", forma: "rectangular", b: 0.3, h: 0.3 }, { id: "v", material: "HA", forma: "rectangular", b: 0.3, h: 0.4 }],
    pilares: ([[0, 0], [8, 0], [0, 7], [8, 7]] as Vec2[]).map(([x, y], i) => ({ id: `C${i + 1}`, x, y, desde: "P0", hasta: "P2", seccion: "p" })),
    vigas: pl.flatMap((p) => ([[[0, 0], [8, 0]], [[0, 7], [8, 7]], [[0, 0], [0, 7]], [[8, 0], [8, 7]]] as Vec2[][]).map((puntos, i) => ({ id: `V${p}${i}`, planta: p, puntos, seccion: "v" }))),
    muros: muros.map((w) => ({ ...w, desde: "P0", hasta: "P2", espesor: 0.2, material: "HA" })),
    losas: pl.map((p) => ({ id: `L${p}`, planta: p, material: "HA", espesor: 0.2, contorno: rect(0, 8, 0, 7), huecos: [hueco] })),
    casos: [{ id: "PP", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
    acciones: { sismo: { ab, K: 1, terreno: "II", mu: 2, escaleras: true } },
    escaleras: [{ id: "ES1", desde: "P0", hasta: "P2", inicio: [2, 2], direccion: 0, giro: "izquierda", ancho: 1, huella: 0.28, canto: 0.18, material: "HA", solado: 1, uso: 3, ...e }],
  } as unknown as ModeloFisico;
}
const murete = { apoyo: "murete", espesor: 0.14, material: "LP" } as const;
export const FORMAS: Record<string, () => ModeloFisico> = {
  recta: () => ({ ...conDato("recta", "medio"), cargas: [] }),
  U: () => ({ ...conDato("murete", "medio"), cargas: [] }),
  Ulados: () => caja({ forma: "U", tabicas: [9, 9], ojo: 0.1, inicio: [2, 2.5], rellano: { en: "lados", apoyo: "muro", muros: ["M1", "M2"] } }, rect(2, 5.24, 2, 4.1), [{ id: "M1", puntos: [[2, 1.9], [5.4, 1.9]] }, { id: "M2", puntos: [[2, 4.2], [5.4, 4.2]] }]),
  L: () => caja({ forma: "L", tabicas: [9, 9], inicio: [2, 2.5], rellano: { en: "fondo", ...murete } }, [[2, 2], [5.24, 2], [5.24, 5.24], [4.24, 5.24], [4.24, 3], [2, 3]]),
  C: () => caja({ forma: "C", tabicas: [6, 6, 6], inicio: [2, 2.5], rellano: { en: "fondo", ...murete } }, rect(2, 4.4, 2, 5.4)),
};
if (import.meta.main) {
  const forma = process.argv[2]!;
  const t0 = performance.now();
  const f = FORMAS[forma]!();
  const x = todo(f);
  const e = x.q.escaleras[0]!;
  const s = sismoDeEscalera(x.q, e)!;
  const max = (y: typeof s, b: string) => (["inferior", "superior", "V", "m", "v", "n", "mz", "n12"] as const).map((k) => `${k} ${n1(Math.max(0, ...y.cortes.filter((c) => c.barras === b).map((c) => c[k])))}`).join(" ");
  console.log(forma, `canto ${e.escalera.canto}; murete levanta: ${s.levanta}`);
  for (const b of ["principal", "transversal"]) console.log(`  con murete, ${b}: ${max(s, b)}`);
  const p = comprobarEscaleras(x.q, undefined, undefined, { proponer: true, filas: true });
  if (!p.valido) throw new Error("no comprueba");
  const y = p.valor.escaleras[0]!;
  console.log("  propuesto:", y.texto ?? "—", "| motivo:", JSON.stringify((y as { motivo?: string }).motivo ?? ""), "| cumple:", (y as { cumple?: boolean }).cumple, "| pendientes:", y.pendientes.map((z) => z.motivo.slice(0, 90)));
  for (const d of p.diagnosticos) console.log(`  aviso ${d.codigo}: ${d.mensaje.slice(0, 260)}`);
  for (const z of (y.filas ?? []).filter((w) => /sismo/.test(w.id))) console.log(`   ${z.id} ${n1(z.aprovechamiento ?? NaN, 2)} ${z.valor} | ${z.limite} | ${z.planta} ${z.franja} x=${n1(z.x ?? NaN, 2)}`);
  const d = demandasEscalera(x.q, e);
  if (!d.valido) throw new Error("");
  // El momento de arriba en los quiebros, en ELU persistente y en la situación sísmica
  const sup = Math.max(...d.valor.losa.direcciones[0]!.estaciones.map((w) => w.superior));
  console.log(`  arriba en ELU (con q·R²/8 en los quiebros): ${n1(sup)}; en la sísmica, sin él: ${n1(Math.max(...s.cortes.filter((c) => c.barras === "principal").map((c) => c.superior)))}`);
  for (const fr of e.pisos[0]!.franjas) { const t = fr.viga.trozos[0]!; console.log(`   franja ${fr.id} q por caso ${t.q.map((w) => n1(w, 2))} R ${n1(t.x1 - t.x0, 2)} → G q·R²/8 = ${n1(((t.q[0]! + t.q[1]!) * (t.x1 - t.x0) ** 2) / 8, 2)}`); }
  if (x.c.mapeo.escalerasSismo!.puntales.length) {
    const z = todo(f, (a) => ({ ...a, barras: [] }));
    z.c.mapeo.escalerasSismo!.puntales.length = 0;
    const w = sismoDeEscalera(z.q, z.q.escaleras[0]!)!;
    for (const b of ["principal", "transversal"]) console.log(`  SIN murete, ${b}: ${max(w, b)}`);
    const a = y.armado as never;
    if (a) {
      const m = f.materiales.find((g) => g.id === e.escalera.material) as never;
      for (const [n, k] of [["con", s], ["sin", w]] as const) console.log(`   filas ${n}: ${filasSismoEscalera(k, e.escalera.canto, m, a).filas.map((g) => `${g.id.replace("losa/sismo-", "")} ${n1(g.aprovechamiento ?? 9.99, 2)}`).join("; ")}`);
    }
  }
  console.log(`  ${n1((performance.now() - t0) / 1000)} s`);
}
