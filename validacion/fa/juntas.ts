/**
 * Fase FA (`docs/fem3d/fabrica.md` §3): la junta de la cabeza de un muro de fábrica con su forjado.
 *
 * `medir.ts` dice que rebajar el cortante de las láminas (f12) no quita al muro del viento. Aquí se separa
 * la cabeza del muro de cada planta del forjado que sostiene: sus nudos se doblan y se unen sólo en vertical
 * y perpendicular al muro, con el deslizamiento en su plano y los giros libres. Aquí, con muelles muy
 * rígidos entre nudos coincidentes (sólo para medir; en el programa, una restricción por transformación).
 *
 *  1. El edificio de `medir.ts` con su muro interior y con el extremo.
 *  2. Un casetón de fábrica de 3 × 4 m en la cubierta de un edificio de hormigón, sin pilares que suban.
 *
 *   bun validacion/fa/juntas.ts > validacion/fa/out_juntas.txt
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import type { ModeloFisico } from "../../src/compilador/fisico.ts";
import type { MultiplicadoresLamina } from "../../src/elementos/lamina.ts";
import { calcular } from "../../src/motor/calcular.ts";
import type { LaminaAnalitica, ModeloAnalitico, Muelle } from "../../src/motor/modelo.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { edificio } from "./modelos.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));

const K = 1e8;
const REDUCIDA: MultiplicadoresLamina = { m11: 0.1, m22: 0.1, m12: 0.1 };
const n = (x: number, d = 1, w = 8) => (Number.isFinite(x) ? x.toFixed(d) : "—").padStart(w);

/** El modelo con la cabeza de los muros dados separada de sus forjados en las cotas dadas. */
function conJunta(m: ModeloAnalitico, deMuro: ReadonlySet<number>, cotas: readonly number[], mult: MultiplicadoresLamina | null, junta: boolean): ModeloAnalitico {
  const nudos = m.nudos.slice();
  const muelles: Muelle[] = [...(m.muelles ?? [])];
  const doble = new Map<number, number>();
  const laminas = (m.laminas ?? []).map((l, i): LaminaAnalitica => {
    if (!deMuro.has(i)) return l;
    const zs = l.nudos.map((x) => m.nudos[x]!.z);
    const alto = Math.max(...zs);
    const enCabeza = junta && cotas.some((z) => Math.abs(z - alto) < 1e-6);
    const P = l.nudos.map((x) => m.nudos[x]!);
    const h = [P[1]!.x - P[0]!.x, P[1]!.y - P[0]!.y];
    const L = Math.hypot(h[0]!, h[1]!);
    const u = [h[0]! / L, h[1]! / L];
    const ns = l.nudos.map((x) => {
      if (!enCabeza || Math.abs(m.nudos[x]!.z - alto) > 1e-6) return x;
      let d = doble.get(x);
      if (d === undefined) {
        d = nudos.length;
        nudos.push({ ...m.nudos[x]!, id: `${m.nudos[x]!.id}'` } as (typeof nudos)[number]);
        doble.set(x, d);
        muelles.push({ id: `junta-${x}`, nudos: [x, d], k: [0, K, K, 0, 0, 0], ejes: [u[0]!, u[1]!, 0, -u[1]!, u[0]!, 0, 0, 0, 1] });
      }
      return d;
    }) as unknown as LaminaAnalitica["nudos"];
    return { ...l, nudos: ns, ...(mult ? { multiplicadores: mult } : {}) };
  });
  return { ...m, nudos, laminas, muelles };
}

console.log("1. El edificio de medir.ts: 3 plantas, muro de 240 mm (fk = 4) y pilares de 30 × 30");
for (const donde of ["interior", "extremo"] as const) {
  const f = edificio(donde, 0.24, 4);
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const deMuro = new Set(c.mapeo.muros!["M"]!);
  console.log(`\n== Muro ${donde} ==\nvariante             N(ELU)/m P1 base   M(ELU)/m P2 cabeza   V muro con viento Y (P1 / P2 / P3), %   |M| pilar P10-0 con G / viento X / viento Y   desplome Y en cubierta, mm`);
  for (const [nombre, mult, junta] of [["continuo", null, false], ["continuo, m ×0,1", REDUCIDA, false], ["junta", null, true], ["junta, m ×0,1", REDUCIDA, true]] as const) {
    const m = conJunta(c.modelo, deMuro, [3, 6, 9], mult, junta);
    const r = calcular(m);
    if (!r.valido) throw new Error(`${nombre}: ${r.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join("\n")}`);
    const q = new Consultas(f, { modelo: m, mapeo: c.mapeo }, r.casos, {}, r.modal);
    const ma = q.machones("M");
    if (!ma.valido) throw new Error("machones");
    const de = (p: string) => ma.valor.find((x) => x.planta === p)!;
    const v = (x: { esfuerzos: Float64Array }, caso: number, comp: number) => x.esfuerzos[6 * caso + comp]!;
    const L = 10;
    const elu = (x: { esfuerzos: Float64Array }, comp: number) => (1.35 * v(x, 0, comp) + 1.5 * v(x, 1, comp)) / L;
    const T = { P3: 15, P2: 45, P1: 75 } as Record<string, number>;
    const p = q.pilar("P10-0");
    if (!p.valido) throw new Error("pilar");
    const tr = p.valor.find((x) => x.planta === "P1")!;
    const mp = (caso: number) => Math.max(...[tr.cabeza, tr.base].map((s) => Math.hypot(s.esfuerzos[6 * caso + 4]!, s.esfuerzos[6 * caso + 5]!)));
    const cub = m.nudos.findIndex((x) => Math.abs(x.z - 9) < 1e-6 && Math.abs(x.x - 10) < 1e-6 && Math.abs(x.y - 0) < 1e-6);
    const dy = 1000 * r.casos[3]!.u[6 * cub + 1]!;
    console.log(`${nombre.padEnd(20)} ${n(-elu(de("P1").base, 0))}          ${n(elu(de("P2").cabeza, 4), 2)}              ${["P1", "P2", "P3"].map((k) => n((100 * Math.abs(v(de(k).base, 3, 1))) / T[k]!, 0, 4)).join(" / ")}                    ${[0, 2, 3].map((k) => n(mp(k), 2, 6)).join(" / ")}                 ${n(dy, 3)}`);
  }
}

console.log("\n2. Un casetón de 3 × 4 m y 2,60 m de alto en la cubierta de un edificio de 2 plantas; muros de 120 y 240 mm; viento de 10 kN en su techo");
const caseton = (t: number): ModeloFisico => {
  const E = 4e6;
  const p = [0, 5, 10];
  return {
    plantas: [{ id: "TECHO", altura: 0 }, { id: "CUB", altura: 2.6 }, { id: "P1", altura: 3 }, { id: "CIM", altura: 3 }],
    materiales: [{ id: "HA-25", tipo: "hormigon", fck: 25 }, { id: "FAB", tipo: "general", E, G: 0.4 * E, peso: 15 }],
    secciones: [{ id: "P30", material: "HA-25", forma: "rectangular", b: 0.3, h: 0.3 }],
    casos: [{ id: "G", pesoPropio: true }, { id: "Q" }, { id: "WX" }, { id: "WY" }],
    pilares: p.flatMap((x) => p.map((y) => ({ id: `P${x}-${y}`, x, y, desde: "CIM", hasta: "CUB", seccion: "P30" }))),
    vigas: [],
    losas: [
      ...["CUB", "P1"].map((planta) => ({ id: `L-${planta}`, planta, material: "HA-25", espesor: 0.22, contorno: [[-0.15, -0.15], [10.15, -0.15], [10.15, 10.15], [-0.15, 10.15]] })),
      { id: "L-TECHO", planta: "TECHO", material: "HA-25", espesor: 0.15, contorno: [[1, 5.5], [4, 5.5], [4, 9.5], [1, 9.5]] },
    ],
    muros: [{ id: "M", puntos: [[1, 5.5], [4, 5.5], [4, 9.5], [1, 9.5], [1, 5.5]], desde: "CUB", hasta: "TECHO", espesor: t, material: "FAB", base: "ninguno" }],
    cargas: [
      { tipo: "superficie", id: "cm", caso: "G", planta: "TECHO", losa: "L-TECHO", q: [0, 0, -1.5] },
      { tipo: "superficie", id: "q", caso: "Q", planta: "TECHO", losa: "L-TECHO", q: [0, 0, -1] },
      { tipo: "puntual", id: "wx", caso: "WX", planta: "TECHO", x: 2.5, y: 7.5, F: [10, 0, 0] },
      { tipo: "puntual", id: "wy", caso: "WY", planta: "TECHO", x: 2.5, y: 7.5, F: [0, 10, 0] },
    ],
  } as unknown as ModeloFisico;
};
for (const t of [0.12, 0.24]) {
  const f = caseton(t);
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const deMuro = new Set(c.mapeo.muros!["M"]!);
  const zs = c.modelo.nudos.map((x) => x.z);
  const techo = Math.max(...zs);
  for (const [nombre, junta] of [["continuo, m ×0,1", false], ["junta, m ×0,1", true]] as const) {
    const m = conJunta(c.modelo, deMuro, [techo], REDUCIDA, junta);
    const r = calcular(m);
    if (!r.valido) {
      console.log(`\n== ${t * 1000} mm, ${nombre}: no se calcula: ${r.diagnosticos.filter((d) => d.severidad === "error").map((d) => `${d.codigo}: ${d.mensaje}`).join(" | ").slice(0, 300)}`);
      continue;
    }
    const q = new Consultas(f, { modelo: m, mapeo: c.mapeo }, r.casos, {}, r.modal);
    const ma = q.machones("M");
    if (!ma.valido) throw new Error("machones");
    const nt = m.nudos.findIndex((x) => Math.abs(x.z - techo) < 1e-6);
    console.log(`\n== ${t * 1000} mm, ${nombre}: el techo se mueve ${n(1000 * r.casos[2]!.u[6 * nt]!, 3, 6)} mm (viento X) y ${n(1000 * r.casos[3]!.u[6 * nt + 1]!, 3, 6)} mm (viento Y)`);
    console.log("machón     L     N(G)   N(ELU)/m  σd N/mm² |  viento X: V    e/L (0,8G+1,5W)  |  viento Y: V    e/L (0,8G+1,5W)");
    for (const x of ma.valor) {
      const L = x.hasta - x.desde;
      const v = (caso: number, comp: number) => x.base.esfuerzos[6 * caso + comp]!;
      const elu = -(1.35 * v(0, 0) + 1.5 * v(1, 0)) / L;
      const e = (w: number) => {
        const N = -(0.8 * v(0, 0) + 1.5 * v(w, 0));
        const N2 = -(0.8 * v(0, 0) - 1.5 * v(w, 0));
        const M = Math.abs(1.5 * v(w, 5)) + Math.abs(0.8 * v(0, 5));
        return N > 0 && N2 > 0 ? M / Math.min(N, N2) / L : Number.NaN;
      };
      console.log(`${x.id.padEnd(9)} ${n(L, 2, 5)} ${n(-v(0, 0))}  ${n(elu)}  ${n(elu / t / 1000, 3)}  |  ${n(Math.abs(v(2, 1)), 2)}   ${n(e(2), 3)}          |  ${n(Math.abs(v(3, 1)), 2)}   ${n(e(3), 3)}`);
    }
  }
}

console.log("\n3. El mismo casetón de 120 mm, con las permanentes: lo que baja por cada paño y lo que flecta la losa debajo");
{
  const f = caseton(0.12);
  const c = compilar(f);
  if (!c.valido) throw new Error("casetón");
  const deMuro = new Set(c.mapeo.muros!["M"]!);
  const cub = Math.max(...c.modelo.nudos.map((x) => x.z)) - 2.6;
  const flecha = (m: ModeloAnalitico, u: Float64Array, x: number, y: number) => {
    const i = m.nudos.findIndex((p) => Math.abs(p.z - cub) < 1e-6 && Math.abs(p.x - x) < 1e-6 && Math.abs(p.y - y) < 1e-6);
    return -1000 * u[6 * i + 2]!;
  };
  console.log("variante                                  N(G) de cada paño, kN (T1 / T2 / T3 / T4)      flecha bajo el centro de T1 / T3, mm");
  for (const [nombre, mult] of [
    ["m ×0,1", REDUCIDA],
    ["m ×0,1 y f11 ×0,01", { ...REDUCIDA, f11: 0.01 }],
    ["m ×0,1, f11 y f12 ×0,01", { ...REDUCIDA, f11: 0.01, f12: 0.01 }],
    ["todo ×0,001 (el muro, sólo como peso)", { m11: 1e-3, m22: 1e-3, m12: 1e-3, f11: 1e-3, f22: 1e-3, f12: 1e-3 }],
  ] as const) {
    const m = conJunta(c.modelo, deMuro, [], mult, false);
    const r = calcular(m);
    if (!r.valido) throw new Error(nombre);
    const q = new Consultas(f, { modelo: m, mapeo: c.mapeo }, r.casos, {}, r.modal);
    const ma = q.machones("M");
    if (!ma.valido) throw new Error("machones");
    console.log(`${nombre.padEnd(40)} ${ma.valor.map((x) => n(-x.base.esfuerzos[0]!, 1, 7)).join(" / ")}          ${n(flecha(m, r.casos[0]!.u, 2.5, 5.5), 3, 6)} / ${n(flecha(m, r.casos[0]!.u, 2.5, 9.5), 3, 6)}`);
  }
}

console.log("\n4. Sin junta, el muro como columnas verticales sueltas (m ×0,1, f11 y f12 reducidos): lo que le queda de viento Y");
for (const donde of ["interior", "extremo"] as const) {
  const f = edificio(donde, 0.24, 4);
  const c = compilar(f);
  if (!c.valido) throw new Error("edificio");
  const deMuro = new Set(c.mapeo.muros!["M"]!);
  console.log(`== Muro ${donde} ==\nf11 y f12     V muro (P1 / P2 / P3), %     |M| pilar P10-0 con viento Y     N(ELU)/m P1 base   e/t en P1, P2 y P3 (cabeza, ELU)`);
  for (const x of [1, 0.01, 0.001, 0.0001]) {
    const m = conJunta(c.modelo, deMuro, [], { ...REDUCIDA, f11: x, f12: x }, false);
    const r = calcular(m);
    if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
    const q = new Consultas(f, { modelo: m, mapeo: c.mapeo }, r.casos, {}, r.modal);
    const ma = q.machones("M");
    const p = q.pilar("P10-0");
    if (!ma.valido || !p.valido) throw new Error("consultas");
    const de = (k: string) => ma.valor.find((y) => y.planta === k)!;
    const T = { P3: 15, P2: 45, P1: 75 } as Record<string, number>;
    const tr = p.valor.find((y) => y.planta === "P1")!;
    const mp = Math.max(...[tr.cabeza, tr.base].map((s) => Math.hypot(s.esfuerzos[6 * 3 + 4]!, s.esfuerzos[6 * 3 + 5]!)));
    const elu = (e: Float64Array, comp: number) => 1.35 * e[comp]! + 1.5 * e[6 + comp]!;
    const et = (k: string) => Math.abs(elu(de(k).cabeza.esfuerzos, 4) / elu(de(k).cabeza.esfuerzos, 0)) / 0.24;
    console.log(`×${String(x).padEnd(10)} ${["P1", "P2", "P3"].map((k) => n((100 * Math.abs(de(k).base.esfuerzos[6 * 3 + 1]!)) / T[k]!, 1, 5)).join(" / ")}          ${n(mp, 2)}                    ${n(-elu(de("P1").base.esfuerzos, 0) / 10)}          ${["P1", "P2", "P3"].map((k) => n(et(k), 3, 6)).join(" / ")}`);
  }
}
