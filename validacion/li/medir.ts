/**
 * Fase LI (`docs/fem3d/losas-inclinadas.md` §3): lo que hay que saber antes de decidir.
 *
 * Todavía no hay losas inclinadas en el modelo físico, así que todo se construye sobre el modelo
 * analítico de una planta compilada plana y sin diafragma rígido (un diafragma exige los nudos a la
 * misma cota, E1), subiendo después los nudos del forjado al plano de cada faldón: es la malla
 * «proyectada» (mallar en planta y dar a cada nudo su cota), la opción LI-b (a).
 *
 * 1. **¿Qué se pierde modelando la cubierta plana?** R (real: los nudos en su faldón, las cargas por
 *    superficie real) frente a F (lo que se puede hacer hoy: la losa horizontal en la cota del alero,
 *    con las mismas cargas, escaladas a la superficie real). A dos aguas (cumbrera en x = 6) y a un agua.
 * 2. **¿Empeora la malla proyectada con la pendiente?** Los elementos se estiran 1/cos θ según la
 *    pendiente. Error de h = 0,75 (por defecto) y 0,375 frente a h = 0,125, con cada pendiente; si no
 *    crece con ella, no hace falta mallar en el plano de la losa.
 *
 *   bun validacion/li/medir.ts > validacion/li/out_medir.txt
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compilar, type ResultadoCompilacion } from "../../src/compilador/compilar.ts";
import type { ModeloFisico } from "../../src/compilador/fisico.ts";
import { calcular } from "../../src/motor/calcular.ts";
import type { ModeloAnalitico } from "../../src/motor/modelo.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { casosValidos } from "../../src/pruebas/comparar.ts";
import { valido } from "../../src/pruebas/metamorficasFisicas.ts";

await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));

type Valido = Extract<ResultadoCompilacion, { valido: true }>;
type V2 = [number, number];
type Forma = "dos-aguas" | "un-agua";

const L = 6;
const ejes = [0, L, 2 * L];
const pilares = ejes.flatMap((y, j) => ejes.map((x, i) => ({ id: `P${3 * j + i + 1}`, x, y })));
const e = 0.15;

function fisico(conVigas: boolean): ModeloFisico {
  const losas = [
    { id: "A", planta: "N1", material: "H", espesor: 0.25, contorno: [[-e, -e], [L, -e], [L, 2 * L + e], [-e, 2 * L + e]] as V2[] },
    { id: "B", planta: "N1", material: "H", espesor: 0.25, contorno: [[L, -e], [2 * L + e, -e], [2 * L + e, 2 * L + e], [L, 2 * L + e]] as V2[] },
  ];
  const vigas = conVigas
    ? [
        ...ejes.map((x, i) => ({ id: `VY${i}`, planta: "N1", puntos: [[x, 0], [x, 2 * L]] as V2[], seccion: "v" })),
        ...ejes.map((y, i) => ({ id: `VX${i}`, planta: "N1", puntos: [[0, y], [2 * L, y]] as V2[], seccion: "v" })),
      ]
    : undefined;
  return {
    plantas: [
      { id: "N1", altura: null, diafragma: "ninguno" },
      { id: "N0", altura: 3 },
    ],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }],
    secciones: [
      { id: "p", material: "H", forma: "rectangular", b: 0.3, h: 0.3 },
      { id: "v", material: "H", forma: "rectangular", b: 0.3, h: 0.5 },
    ],
    pilares: pilares.map((p) => ({ ...p, desde: "N0", hasta: "N1", seccion: "p" })),
    vigas,
    losas,
    casos: [{ id: "G", pesoPropio: true }, { id: "CM" }, { id: "Vx" }],
    cargas: [
      ...losas.map((l) => ({ tipo: "superficie" as const, id: `cm-${l.id}`, caso: "CM", planta: "N1", losa: l.id, q: [0, 0, -1.5] as [number, number, number] })),
      { tipo: "puntual", id: "vx", caso: "Vx", planta: "N1", x: L, y: L, F: [100, 0, 0] },
    ],
  };
}

const subida = (forma: Forma, p: number, x: number) => (forma === "dos-aguas" ? p * (L - Math.abs(x - L)) : p * x);

/** R: los nudos del forjado, en su faldón. Las cargas de lámina y de barra van ya por superficie y longitud reales. */
function real(m: ModeloAnalitico, forma: Forma, p: number): ModeloAnalitico {
  const z0 = Math.max(...m.nudos.map((n) => n.z));
  return { ...m, nudos: m.nudos.map((n) => (Math.abs(n.z - z0) < 1e-9 ? { ...n, z: z0 + subida(forma, p, n.x) } : n)) };
}

/** F: la losa plana, con las cargas de R (escaladas a la superficie y a la longitud reales). */
function plano(m: ModeloAnalitico, R: ModeloAnalitico): ModeloAnalitico {
  const largo = (mod: ModeloAnalitico, i: number) => {
    const [a, b] = mod.barras![i]!.nudos;
    const A = mod.nudos[a]!;
    const B = mod.nudos[b]!;
    return Math.hypot(B.x - A.x, B.y - A.y, B.z - A.z);
  };
  const area = (mod: ModeloAnalitico, i: number) => {
    const P = mod.laminas![i]!.nudos.map((n) => mod.nudos[n]!);
    const d1 = [P[2]!.x - P[0]!.x, P[2]!.y - P[0]!.y, P[2]!.z - P[0]!.z];
    const d2 = [P[3]!.x - P[1]!.x, P[3]!.y - P[1]!.y, P[3]!.z - P[1]!.z];
    return 0.5 * Math.hypot(d1[1]! * d2[2]! - d1[2]! * d2[1]!, d1[2]! * d2[0]! - d1[0]! * d2[2]!, d1[0]! * d2[1]! - d1[1]! * d2[0]!);
  };
  const por = (v: readonly number[], k: number) => v.map((x) => x * k) as unknown as [number, number, number];
  return {
    ...m,
    casos: m.casos.map((c) => ({
      ...c,
      laminas: c.laminas?.map((cl) => {
        if (cl.tipo !== "superficie") return cl;
        const k = area(R, cl.lamina) / area(m, cl.lamina);
        const q = cl.q as readonly number[] | readonly (readonly number[])[];
        return { ...cl, q: (typeof q[0] === "number" ? por(q as number[], k) : (q as number[][]).map((v) => por(v, k))) as typeof cl.q };
      }),
      barras: c.barras?.map((cb) => {
        if (cb.tipo !== "distribuida") return cb;
        const k = largo(R, cb.barra) / largo(m, cb.barra);
        if (Math.abs(k - 1) < 1e-12 || /^P\d+:/.test(m.barras![cb.barra]!.id)) return cb;
        return { ...cb, qa: por(cb.qa, k), qb: cb.qb ? por(cb.qb, k) : undefined };
      }),
    })),
  };
}

interface Medida {
  carga: number;
  flecha: number;
  abertura: number;
  Mx: number;
  My: number;
  N: number;
  /** Pilar → [N en la cabeza, |M| en la cabeza, cortante en la base]. */
  pilares: Record<string, [number, number, number]>;
  /** Mayor |My| en los extremos de las barras de cada viga. */
  vigas: Record<string, number>;
  deriva: number;
  ecuaciones: number;
}

function medir(m: ModeloAnalitico, r: Valido): Medida {
  const res = calcular(m);
  const cs = casosValidos(res);
  const comb = (v: (c: (typeof cs)[number]) => Float64Array, i: number) => v(cs[0]!)[i]! + v(cs[1]!)[i]!;
  let flecha = 0;
  let abertura = 0;
  let Mx = 0;
  let My = 0;
  let N = 0;
  m.laminas!.forEach((l, i) => {
    for (const n of l.nudos) {
      flecha = Math.max(flecha, -comb((c) => c.u, 6 * n + 2));
      abertura = Math.max(abertura, Math.abs(comb((c) => c.u, 6 * n)));
    }
    Mx = Math.max(Mx, Math.abs(comb((c) => c.esfuerzosLaminas, 8 * i + 3)));
    My = Math.max(My, Math.abs(comb((c) => c.esfuerzosLaminas, 8 * i + 4)));
    N = Math.max(N, Math.abs(comb((c) => c.esfuerzosLaminas, 8 * i)), Math.abs(comb((c) => c.esfuerzosLaminas, 8 * i + 1)));
  });
  const pil: Medida["pilares"] = {};
  const vigas: Medida["vigas"] = {};
  let carga = 0;
  m.barras!.forEach((b, i) => {
    const p = /^(P\d+):/.exec(b.id)?.[1];
    const eb = (k: number) => comb((c) => c.esfuerzosBarras, 12 * i + k);
    if (p) {
      pil[p] = [eb(6), Math.hypot(eb(10), eb(11)), Math.hypot(eb(1), eb(2))];
      carga += Math.abs(eb(0));
      return;
    }
    const mb = r.mapeo.barras[i]!;
    if (mb.tipo === "viga") vigas[mb.pieza] = Math.max(vigas[mb.pieza] ?? 0, Math.abs(eb(4)), Math.abs(eb(10)));
  });
  const n5 = r.mapeo.nudosPilar["P5@N1"]!;
  const ecuaciones = (res as { estadisticas?: { ecuaciones?: number } }).estadisticas?.ecuaciones ?? 0;
  return { carga, flecha, abertura, Mx, My, N, pilares: pil, vigas, deriva: cs[2]!.u[6 * n5]!, ecuaciones };
}

const pct = (a: number, b: number) => (Math.abs(b) < 1e-6 ? "      —" : `${(100 * (a / b - 1)).toFixed(1).padStart(6)} %`);
const f2 = (v: number) => v.toFixed(2).padStart(9);
const lineas: string[] = [];
const out = (s = "") => lineas.push(s);

const PENDIENTES = [0.1, 0.3, 0.577, 1];
const filas: [string, (x: Medida) => number, number?][] = [
  ["carga total (kN)", (x) => x.carga],
  ["flecha máx (mm)", (x) => x.flecha, 1000],
  ["|ux| máx losa (mm)", (x) => x.abertura, 1000],
  ["losa máx |M11|", (x) => x.Mx],
  ["losa máx |M22|", (x) => x.My],
  ["losa máx |N| (kN/m)", (x) => x.N],
  ["P5 N (kN)", (x) => x.pilares.P5![0]],
  ["P4 N (kN)", (x) => x.pilares.P4![0]],
  ["P1 N (kN)", (x) => x.pilares.P1![0]],
  ["P4 |M| cabeza", (x) => x.pilares.P4![1]],
  ["P1 |M| cabeza", (x) => x.pilares.P1![1]],
  ["P4 V base (kN)", (x) => x.pilares.P4![2]],
  ["P1 V base (kN)", (x) => x.pilares.P1![2]],
  ["deriva P5 Vx (mm)", (x) => x.deriva, 1000],
];
const filasVigas: [string, (x: Medida) => number][] = [
  ["VY1 (cumbrera) |My|", (x) => x.vigas.VY1!],
  ["VY0 (alero) |My|", (x) => x.vigas.VY0!],
  ["VX1 (par) |My|", (x) => x.vigas.VX1!],
  ["VX0 (hastial) |My|", (x) => x.vigas.VX0!],
];

out("LI: cubierta de 2 × 2 vanos de 6 m sobre 9 pilares de 30 × 30 empotrados a 3 m (alero), losa maciza de 25, sin diafragma.");
out("Casos: G (peso propio) + CM (1,5 kN/m² de superficie real), y Vx (100 kN en la cabeza de P5).");
out("R: los nudos en su faldón (malla proyectada). F: la losa horizontal en la cota del alero, con las mismas cargas.");

out();
out("════════ 1. Modelarla plana (F) frente a la real (R), h = 0,25 ════════");
for (const conVigas of [false, true]) {
  const r = valido(compilar(fisico(conVigas), { tamanoMalla: 0.25 }));
  for (const forma of ["dos-aguas", "un-agua"] as Forma[]) {
    out();
    out(`── ${forma}, ${conVigas ? "con vigas de 30 × 50 en todos los ejes" : "losa sin vigas"}`);
    const M = PENDIENTES.map((p) => {
      const R = real(r.modelo, forma, p);
      return { p, R: medir(R, r), F: medir(plano(r.modelo, R), r) };
    });
    out(`   ${"pendiente".padEnd(22)}${M.map((x) => `${`${(100 * x.p).toFixed(0)} %: R`.padStart(12)}${"F".padStart(10)}${"F/R−1".padStart(9)}`).join("  ")}`);
    for (const [nombre, f, k = 1] of [...filas, ...(conVigas ? filasVigas : [])] as [string, (x: Medida) => number, number?][]) {
      out(`   ${nombre.padEnd(22)}${M.map((x) => `${f2(k * f(x.R)).padStart(12)}${f2(k * f(x.F)).padStart(10)}${pct(f(x.F), f(x.R)).padStart(9)}`).join("  ")}`);
    }
  }
}

out();
out("════════ 2. La malla proyectada con la pendiente: error de h frente a h = 0,125 (R, dos aguas) ════════");
for (const conVigas of [false, true]) {
  out();
  out(`── ${conVigas ? "con vigas" : "losa sin vigas"}`);
  const hs = [0.75, 0.375, 0.125];
  const rs = hs.map((h) => valido(compilar(fisico(conVigas), { tamanoMalla: h })));
  const tabla = [0, ...PENDIENTES].map((p) => ({ p, M: rs.map((r) => medir(p ? real(r.modelo, "dos-aguas", p) : r.modelo, r)) }));
  out(`   ecuaciones: ${hs.map((h, i) => `h = ${h}: ${tabla[0]!.M[i]!.ecuaciones}`).join("; ")}`);
  out(`   ${"pendiente".padEnd(22)}${tabla.map((t) => `${`${(100 * t.p).toFixed(0)} %: 0,75`.padStart(12)}${"0,375".padStart(9)}`).join("  ")}`);
  const sinPicos = filas.filter(([n]) => !n.startsWith("losa máx") && !n.startsWith("carga"));
  for (const [nombre, f] of [...sinPicos, ...(conVigas ? filasVigas : [])] as [string, (x: Medida) => number][]) {
    out(`   ${nombre.padEnd(22)}${tabla.map((t) => `${pct(f(t.M[0]!), f(t.M[2]!)).padStart(12)}${pct(f(t.M[1]!), f(t.M[2]!)).padStart(9)}`).join("  ")}`);
  }
}
console.log(lineas.join("\n"));
