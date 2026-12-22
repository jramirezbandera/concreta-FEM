/**
 * Prueba en sombra: las cubiertas de madera calculadas por el usuario en CYPE 3D 2027 (GL24h, barras de
 * 100 × 70 a 200 × 140), con el motor. Son modelos de barras: se montan tal cual del listado
 * (`leer.py`: nudos, vínculos, barras, secciones, cargas) y se comparan los desplazamientos, las
 * reacciones y los esfuerzos de cada barra en sus tres estaciones, por hipótesis.
 *
 * El listado no dice qué extremos están articulados: se leen de los resultados (los de una pieza con
 * My = Mz = 0 en todas las hipótesis). En el 03 y el 05 falta el listado de cargas: salen de las
 * diferencias de N, Vy y Vz entre estaciones (el equilibrio de cada medio tramo, sin la rigidez).
 *
 *   bun validacion/sombra/madera/comparar.ts     escribe out_madera.txt
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { calcular } from "../../../src/motor/index.ts";
import { DiagramasBarras } from "../../../src/motor/barras.ts";
import type { BarraAnalitica, CargaBarra, ModeloAnalitico, Vec3 } from "../../../src/motor/modelo.ts";
import { iniciarNucleo } from "../../../src/nucleo/index.ts";

const AQUI = import.meta.dirname;
await iniciarNucleo(readFileSync(join(AQUI, "..", "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
const out: string[] = [];
const log = (l = "") => void (out.push(l), console.log(l));
type Esf = Record<"N" | "Vy" | "Vz" | "Mt" | "My" | "Mz", number[]>;
interface Datos {
  nudos: Record<string, { p: Vec3; fijo: boolean[]; dep: string; u: (number | null)[] }>;
  barras: Record<string, { pieza: string; perfil: string; L: number }>;
  secciones: Record<string, number[]>;
  cargas: { b: string; h: string; t: string; v: (number | null)[]; d: Vec3 }[];
  desp: Record<string, Record<string, (number | null)[]>>;
  reac: Record<string, Record<string, (number | null)[]>>;
  esf: Record<string, { x: number[]; h: Record<string, Esf> }>;
}
const E = 11600e3, G = 720e3;
const nombres: Record<string, string> = { "01": "01 Parhilera", "02": "02 Parhilera con tirante", "03": "03 Parhilera con tirante y cuadral", "04": "04 Par y nudillo", "05": "05 Par y nudillo ochavado" };
const med = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]! : NaN);

for (const m of process.argv.slice(2).length ? process.argv.slice(2) : ["03", "04", "05"]) {
  const d = JSON.parse(readFileSync(join(AQUI, ".datos", `${m}.json`), "utf8")) as Datos;
  const nid = Object.keys(d.nudos);
  const idx = new Map(nid.map((n, i) => [n, i]));
  const bid = Object.keys(d.barras);
  const libre = (b: string, k: 0 | 1): boolean => {
    const n = b.split("/")[k]!;
    if (!d.barras[b]!.pieza.split("/").includes(n)) return false;
    return Object.values(d.esf[b]!.h).every((e) => Math.abs(e.My[k ? e.My.length - 1 : 0]!) < 0.006 && Math.abs(e.Mz[k ? e.Mz.length - 1 : 0]!) < 0.006);
  };
  // La torsión también se libera (en el primer extremo de la pieza) si la pieza no lleva torsor en ningún caso
  const conT = new Set(bid.filter((b) => Object.values(d.esf[b]!.h).some((e) => e.Mt.some((v) => Math.abs(v) > 0.006))).map((b) => d.barras[b]!.pieza));
  const giro = new Set<string>();
  const ejes = new Map<string, { x: Vec3; y: Vec3; z: Vec3 }>();
  const barras: BarraAnalitica[] = bid.map((b) => {
    const [i, j] = b.split("/") as [string, string];
    const a = d.nudos[i]!.p, c = d.nudos[j]!.p;
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], L = Math.hypot(v[0]!, v[1]!, v[2]!);
    const x = v.map((t) => t / L) as unknown as Vec3;
    const vertical = Math.hypot(x[0], x[1]) < 1e-6;
    const r: Vec3 = vertical ? [1, 0, 0] : [0, 0, 1];
    const p = r[0] * x[0] + r[1] * x[1] + r[2] * x[2];
    const z0 = r.map((t, k) => t - p * x[k]!), nz = Math.hypot(z0[0]!, z0[1]!, z0[2]!);
    const z = z0.map((t) => t / nz) as unknown as Vec3;
    ejes.set(b, { x, z, y: [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]] });
    const [A, Avy, Avz, Iy, Iz, J] = d.secciones[d.barras[b]!.perfil]! as [number, number, number, number, number, number];
    const li = libre(b, 0), lj = libre(b, 1);
    if (!li) giro.add(i);
    if (!lj) giro.add(j);
    return { id: b, nudos: [idx.get(i)!, idx.get(j)!], seccion: { E, G, A: A * 1e-4, Avy: Avy * 1e-4, Avz: Avz * 1e-4, Iy: Iy * 1e-8, Iz: Iz * 1e-8, J: J * 1e-8 }, vz: r, liberaciones: { ...(li ? { i: [false, false, false, !conT.has(d.barras[b]!.pieza), true, true] as const } : {}), ...(lj ? { j: [false, false, false, false, true, true] as const } : {}) } } as BarraAnalitica;
  });
  // Vínculos: con «Plano» o «Recta» los GDL coartados son los marcados. Los giros de un nudo sin ninguna
  // barra empotrada en él no existen en el listado: se coartan (reacción nula)
  const apoyos = nid.flatMap((n) => {
    const f = d.nudos[n]!.fijo, g = !giro.has(n);
    const c = [f[0], f[1], f[2], f[3] || g, f[4] || g, f[5] || g] as boolean[];
    return c.some(Boolean) ? [{ id: n, nudo: idx.get(n)!, coartados: c }] : [];
  });
  const casos = ["Peso propio", "Q 1"].map((h) => {
    const cb: CargaBarra[] = [];
    if (d.cargas.length)
      for (const q of d.cargas.filter((c) => c.h === h)) {
        const [P1, P2, L1, L2] = q.v;
        const w = (p: number): Vec3 => [q.d[0] * p, q.d[1] * p, q.d[2] * p];
        const barra = bid.indexOf(q.b), L = (() => { const [i, j] = q.b.split("/"); const a = d.nudos[i!]!.p, c = d.nudos[j!]!.p; return Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]); })();
        if (q.t === "Uniforme") cb.push({ tipo: "distribuida", barra, ejes: "global", qa: w(P1!) });
        else cb.push({ tipo: "distribuida", barra, ejes: "global", qa: w(P1!), qb: w(q.t === "Trapecial" ? P2! : q.t.startsWith("Triangular") ? 0 : P1!), a: Math.min(L1!, L), b: Math.min(L2!, L) });
      }
    else
      bid.forEach((b, i) => {
        const e = d.esf[b]!, f = e.h[h]!;
        const [n0, n1] = b.split("/"), a = d.nudos[n0!]!.p, c = d.nudos[n1!]!.p, L = Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]);
        const X = e.x.map((x) => (x / e.x[e.x.length - 1]!) * L);
        for (let k = 0; k + 1 < X.length; k++) {
          const l = X[k + 1]! - X[k]!;
          const q = (["N", "Vy", "Vz"] as const).map((c2) => -(f[c2][k + 1]! - f[c2][k]!) / l) as unknown as Vec3;
          if (q.some((t) => t !== 0)) cb.push({ tipo: "distribuida", barra: i, ejes: "local", qa: q, a: X[k]!, b: X[k + 1]! });
        }
      });
    return { id: h, barras: cb };
  });
  const modelo = { nudos: nid.map((n) => ({ id: n, x: d.nudos[n]!.p[0], y: d.nudos[n]!.p[1], z: d.nudos[n]!.p[2] })), barras, apoyos, casos } as unknown as ModeloAnalitico;
  const r = calcular(modelo);
  log(`\n## ${nombres[m]}: ${nid.length} nudos, ${bid.length} barras, ${barras.reduce((t, b) => t + (b.liberaciones?.i ? 1 : 0) + (b.liberaciones?.j ? 1 : 0), 0)} extremos articulados`);
  if (!r.valido) { log(JSON.stringify(r.diagnosticos).slice(0, 900)); continue; }
  const D = new DiagramasBarras(modelo);
  casos.forEach((c, ic) => {
    const res = r.casos[ic]!;
    const K = ["N", "Vy", "Vz", "Mt", "My", "Mz"] as const;
    const dif: number[][] = [[], [], [], [], [], []], peor = K.map(() => ({ d: 0, t: "" })), mx = K.map(() => 0);
    bid.forEach((b, i) => {
      const e = d.esf[b]!, f = e.h[c.id]!;
      const di = D.diagrama(i, ic, res);
      const L = Math.hypot(...([0, 1, 2] as const).map((k) => d.nudos[b.split("/")[1]!]!.p[k] - d.nudos[b.split("/")[0]!]!.p[k]));
      e.x.forEach((x, k) => {
        const v = di.esfuerzosEn(Math.min(L, (x / e.x[e.x.length - 1]!) * L), k === 0 ? 1 : -1);
        K.forEach((q, j) => {
          const y = f[q][k]!;
          mx[j] = Math.max(mx[j]!, Math.abs(y));
          const w = Math.abs(v[j]! - y);
          dif[j]!.push(w);
          if (w > peor[j]!.d) peor[j] = { d: w, t: `${b} x=${x}: ${y} / ${v[j]!.toFixed(3)}` };
        });
      });
    });
    log(`${c.id}`);
    K.forEach((q, j) => { const s = [...dif[j]!].sort((a, b) => a - b); log(`  ${q}: mayor del listado ${mx[j]!.toFixed(3)}; |dif.| mediana ${med(s).toFixed(4)}, p95 ${s[Math.floor(0.95 * s.length)]!.toFixed(4)}, máxima ${peor[j]!.d.toFixed(4)} (${peor[j]!.t})`); });
    const u = res.u;
    for (const k of [0, 1, 2]) {
      const p = nid.map((n, i) => [d.desp[n]![c.id]![k] ?? 0, 1000 * u[6 * i + k]!, n] as const);
      const w = p.reduce((a, b) => (Math.abs(b[1] - b[0]) > Math.abs(a[1] - a[0]) ? b : a));
      const g = p.reduce((a, b) => (Math.abs(b[0]) > Math.abs(a[0]) ? b : a));
      log(`  u${"xyz"[k]}: el mayor, ${g[2]}: ${g[0]} / ${g[1].toFixed(3)} mm; |dif.| máxima ${Math.abs(w[1] - w[0]).toFixed(3)} (${w[2]}: ${w[0]} / ${w[1].toFixed(3)})`);
    }
    const S = [0, 1, 2].map((k) => Object.values(d.reac).reduce((t, v) => t + (v[c.id]?.[k] ?? 0), 0)), T = [0, 1, 2].map((k) => nid.reduce((t, _n, i) => t + res.reacciones[6 * i + k]!, 0));
    log(`  Suma de reacciones (kN): ${S.map((x) => x.toFixed(2)).join(", ")} / ${T.map((x) => x.toFixed(2)).join(", ")}`);
  });
}
writeFileSync(join(AQUI, "out_madera.txt"), out.join("\n").trimStart() + "\n");
