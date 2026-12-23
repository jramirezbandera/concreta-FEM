/**
 * Lo medido para el plan de la fase MD (docs/fem3d/madera.md): las cubiertas 01, 02 y 04 con las combinaciones
 * persistentes, variando lo que hay que decidir. El módulo de barra de Concreta se importa de la ruta que se
 * le da (un árbol del commit de la copia), sin copiarlo.
 *
 *   bun validacion/sombra/madera/medir_plan.ts "<ruta de concreta-v2>"      escribe out_plan.txt
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { DiagramasBarras } from "../../../src/motor/barras.ts";
import { calcular } from "../../../src/motor/index.ts";
import { iniciarNucleo } from "../../../src/nucleo/index.ts";
import { montar, type Datos } from "./modelo.ts";

const AQUI = import.meta.dirname, RUTA = process.argv[2]!;
const { calcTimberFrameMember } = await import(pathToFileURL(join(RUTA, "src/lib/calculations/timberFrameMember.ts")).href);
await iniciarNucleo(readFileSync(join(AQUI, "..", "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
const out: string[] = [];
const log = (l = "") => void (out.push(l), console.log(l));

interface Mat { fm: number; ft: number; fc: number; fv: number; E05: number; gM: number; bc: number; lam: boolean }
const DB: Record<string, Mat> = {
  GL24h: { fm: 24, ft: 16.5, fc: 24, fv: 2.7, E05: 9400, gM: 1.25, bc: 0.1, lam: true },
  C24: { fm: 24, ft: 14, fc: 21, fv: 4, E05: 7400, gM: 1.3, bc: 0.2, lam: false },
};
const EN: Record<string, Mat> = {
  GL24h: { ...DB.GL24h!, ft: 19.2, fv: 3.5, E05: 9600 },
  C24: { ...DB.C24!, ft: 14.5 },
};
const kh = (m: Mat, h: number) => (m.lam ? (h < 600 ? Math.min((600 / h) ** 0.1, 1.1) : 1) : h < 150 ? Math.min((150 / h) ** 0.2, 1.3) : 1);
const KM = 0.7, KCR = 0.67;
interface Op { Ly: number; Lz: number; Lv: number; k: number; fuego?: boolean }
/** El mayor aprovechamiento de una sección (tracción, compresión con pandeo, flexión en los dos ejes, vuelco y cortante) */
function eta([N, Vy, Vz, , My, Mz]: number[], h: number, b: number, m: Mat, o: Op): number {
  const f = o.fuego ? (m.lam ? 1.15 : 1.25) : o.k / m.gM, K = (d: number) => (o.fuego ? 1 : kh(m, d));
  if (b <= 20 || h <= 20) return Infinity; // en incendio, menos de 20 mm no es una sección
  const A = b * h, s = (Math.abs(N!) * 1e3) / A;
  const sy = (Math.abs(My!) * 6e6) / (b * h * h) / (f * K(h) * m.fm), sz = (Math.abs(Mz!) * 6e6) / (h * b * b) / (f * K(b) * m.fm);
  const kc = (L: number, d: number) => {
    const l = ((L * 1000) / (d / Math.sqrt(12)) / Math.PI) * Math.sqrt(m.fc / m.E05);
    if (l <= 0.3) return 1;
    const q = 0.5 * (1 + m.bc * (l - 0.3) + l * l);
    return 1 / (q + Math.sqrt(q * q - l * l));
  };
  const cy = kc(o.Ly, h), cz = kc(o.Lz, b), mm = Math.max(sy + KM * sz, KM * sy + sz);
  const c = N! < 0 ? s / (f * m.fc) : 0, t = N! > 0 ? s / (f * K(Math.max(b, h)) * m.ft) : 0;
  let v = Math.max(t + mm, c * c + mm, (1.5e3 * Math.hypot(Vy!, Vz!)) / (KCR * A) / (f * m.fv));
  if (c > 0 && (cy < 1 || cz < 1)) v = Math.max(v, c / cy + sy + KM * sz, c / cz + KM * sy + sz);
  if (o.Lv > 0) {
    const sc = (0.78 * b * b * m.E05) / (h * (o.Lv * 1000 + 2 * h)), l = Math.sqrt(m.fm / sc);
    const kr = l <= 0.75 ? 1 : l <= 1.4 ? 1.56 - 0.75 * l : 1 / (l * l);
    v = Math.max(v, sy / kr, (sy / kr) ** 2 + c / cz);
  }
  return 100 * v;
}
const pct = (v: number[], p: number) => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(p * v.length))]!;

for (const n of ["01", "02", "04"]) {
  const d = JSON.parse(readFileSync(join(AQUI, ".datos", `${n}.json`), "utf8")) as Datos;
  const cype = JSON.parse(readFileSync(join(AQUI, ".datos", `${n}-comp.json`), "utf8")) as Record<string, { total: number }>;
  const { bid, modelo } = montar(d);
  const r = calcular(modelo);
  if (!r.valido) throw new Error("no calcula");
  const D = new DiagramasBarras(modelo), g = d.material === "C24" ? "C24" : "GL24h";
  const largo = new Map<string, number>();
  const Lb = bid.map((b) => { const [i, j] = b.split("/").map((q) => d.nudos[q]!.p); return Math.hypot(i![0] - j![0], i![1] - j![1], i![2] - j![2]); });
  bid.forEach((b, i) => largo.set(d.barras[b]!.pieza, (largo.get(d.barras[b]!.pieza) ?? 0) + Lb[i]!));
  // Un par con nudillo: la pieza inclinada que otra parte por dentro. DB SE-M tabla G.1, fila 6: 0,8·s
  // (s, el par entero) en su plano si s1 < 0,7·s (modo antimétrico); fuera del plano, entre nudos
  const trozos = new Map<string, number[]>();
  bid.forEach((b, i) => trozos.set(d.barras[b]!.pieza, [...(trozos.get(d.barras[b]!.pieza) ?? []), Lb[i]!]));
  const filas = bid.map((b, i) => {
    const [h, a] = d.barras[b]!.perfil.replace(/^[A-Z]+-/, "").split("x").map(Number) as [number, number];
    const L = Lb[i]!, P = largo.get(d.barras[b]!.pieza)!, dg = [0, 1].map((c) => D.diagrama(i, c, r.casos[c]!));
    const v = { db: 0, en: 0, mod: 0, pieza: 0, g1: 0, vuelco: 0, r30: 0, r60: 0 };
    const [p, q2] = b.split("/").map((x) => d.nudos[x]!.p), sen = Math.abs(p![2] - q2![2]) / L;
    const tr = trozos.get(d.barras[b]!.pieza)!, par = tr.length > 1 && sen > 0.2 && sen < 0.95;
    const Lg = par ? (Math.max(...tr) < 0.7 * P ? 0.8 : 1) * P : L;
    let esviada = false;
    for (let k = 0; k <= 10; k++) {
      const [G, Q] = dg.map((q) => q.esfuerzosEn((L * k) / 10, k === 0 ? 1 : -1)) as unknown as [number[], number[]];
      for (const gg of [0.8, 1.35]) for (const q of [0, 1.5]) {
        const S = G.map((x, c) => gg * x + q * Q[c]!), km = q ? 0.8 : 0.6, o: Op = { Ly: L, Lz: L, Lv: 0, k: km };
        const up = (c: keyof typeof v, x: number) => void (v[c] = Math.max(v[c], x));
        up("db", eta(S, h, a, DB[g]!, o)); up("en", eta(S, h, a, EN[g]!, o));
        up("pieza", eta(S, h, a, DB[g]!, { ...o, Ly: P, Lz: P })); up("g1", eta(S, h, a, DB[g]!, { ...o, Ly: Math.max(L, Lg) })); up("vuelco", eta(S, h, a, DB[g]!, { ...o, Lv: L }));
        const m = calcTimberFrameMember({ section: { gradeId: g, b: a, h, serviceClass: 1 }, Lef_y: L, Lef_z: L, Lltb: L, loadDuration: q ? "medium" : "permanent", N: S[0], M: S[4], V: S[2] });
        for (const t of m.checks) up("mod", 100 * t.utilization);
        if (Math.abs(S[5]!) > 0.05) esviada = true;
      }
      // Incendio: G + ψ1·Q con el ψ1 = 0,2 de la nieve por debajo de 1000 m; carbonización a cuatro caras
      for (const [R, c] of [[30, "r30"], [60, "r60"]] as const) {
        const e = (g === "C24" ? 0.8 : 0.7) * R + 7, S = G.map((x, j) => x + 0.2 * Q[j]!);
        v[c] = Math.max(v[c], eta(S, h - 2 * e, a - 2 * e, DB[g]!, { Ly: L, Lz: L, Lv: 0, k: 1, fuego: true }));
      }
    }
    return { b, a, h, L, P, par, esviada, c: cype[b]!.total, v };
  });
  log(`\n## ${n} (${g}), ${filas.length} barras; el listado, máx. ${Math.max(...filas.map((f) => f.c)).toFixed(1)} %`);
  const fila = (t: string, c: keyof (typeof filas)[0]["v"]) => {
    const q = filas.map((f) => f.v[c]), fin = q.filter(Number.isFinite), dif = filas.filter((f) => f.v.db > 10 && Number.isFinite(f.v[c])).map((f) => f.v[c] / f.v.db);
    log(`  ${t.padEnd(44)} > 100 %: ${String(q.filter((x) => x > 100).length).padStart(3)}${fin.length < q.length ? ` (${q.length - fin.length} sin sección)` : ""}; máx. ${Math.max(...fin) > 999 ? "> 999" : Math.max(...fin).toFixed(1)} %; razón a la base, mediana ${pct(dif, 0.5).toFixed(2)}, mín. ${Math.min(...dif).toFixed(2)}, máx. ${Math.max(...dif).toFixed(2)}`);
  };
  fila("Base: anejo E, β = 1 entre nudos, sin vuelco", "db");
  fila("Con EN 338:2016 y EN 14080:2013", "en");
  fila("Pandeo con la pieza entera, en los dos planos", "pieza");
  fila(`Pares con nudillo (${filas.filter((f) => f.par).length} barras) según la tabla G.1`, "g1");
  fila("Con vuelco entre nudos", "vuelco");
  fila("Módulo de barra de Concreta (N, My, Vz)", "mod");
  fila("Incendio R30, cuatro caras, G + 0,2·S", "r30");
  fila("Incendio R60, cuatro caras, G + 0,2·S", "r60");
  const s = filas.filter((f) => f.esviada), corto = filas.filter((f) => f.v.db > 10 && f.v.mod < 0.95 * f.v.en);
  log(`  Barras con flexión en los dos ejes (|Mz| > 0,05): ${s.length}. El módulo de barra queda más de un 5 % por debajo en ${corto.length}${corto.length ? `; la peor, ${corto.reduce((x, f) => (f.v.mod / f.v.en < x.v.mod / x.v.en ? f : x)).b}: ${corto.reduce((x, f) => (f.v.mod / f.v.en < x.v.mod / x.v.en ? f : x)).v.mod.toFixed(1)} frente a ${corto.reduce((x, f) => (f.v.mod / f.v.en < x.v.mod / x.v.en ? f : x)).v.en.toFixed(1)}` : ""}`);
}
writeFileSync(join(AQUI, "out_plan.txt"), out.join("\n").trimStart() + "\n");
