/**
 * Las comprobaciones de las barras de las cubiertas de madera (CTE DB SE-M), escritas aquí aparte y con los
 * esfuerzos del motor, frente al listado «Comprobaciones E.L.U. (Resumido)» de CYPE 3D, barra a barra.
 *
 * Combinaciones persistentes: {0,8; 1,35}·PP + {0; 1,5}·Q (la Q 1 y la nieve N 1 cargan lo mismo). Las
 * sísmicas no se rehacen modo a modo: con el sismo CQC del listado y todos los signos salen una cota.
 * Entonces lo de CYPE tiene que estar entre lo persistente y la mayor de las dos.
 *
 *   bun validacion/sombra/madera/comprobar.ts     escribe out_comprobaciones.txt
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DiagramasBarras } from "../../../src/motor/barras.ts";
import { calcular } from "../../../src/motor/index.ts";
import { iniciarNucleo } from "../../../src/nucleo/index.ts";
import { montar, type Datos } from "./modelo.ts";

const AQUI = import.meta.dirname;
await iniciarNucleo(readFileSync(join(AQUI, "..", "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
const out: string[] = [];
const log = (l = "") => void (out.push(l), console.log(l));

/**
 * Los valores que usa CYPE, en MPa: GL24h, los del DB SE-M (tabla E.3); C24, los de la EN 338:2009 (ft 14 y
 * fc 21; la tabla E.1 del DB da fc 22).
 * γM (2.3), βc (6.3.2) y factor de altura kh (2.2.1.2)
 */
const MAT = {
  GL24h: { fm: 24, ft: 16.5, fc: 24, fv: 2.7, E05: 9400, gM: 1.25, bc: 0.1, kh: (h: number) => (h < 600 ? Math.min((600 / h) ** 0.1, 1.1) : 1) },
  C24: { fm: 24, ft: 14, fc: 21, fv: 4, E05: 7400, gM: 1.3, bc: 0.2, kh: (h: number) => (h < 150 ? Math.min((150 / h) ** 0.2, 1.3) : 1) },
};
/** CYPE sólo hace la flexión esviada y el cortante con torsor donde hay las dos cosas (kN·m) */
const NADA = 0.005;
const KM = 0.7, KCR = 0.67; // sección rectangular (6.1.7) y fendas (6.1.8)
type S6 = [number, number, number, number, number, number]; // N, Vy, Vz, T, My, Mz (kN, m)
const K = ["Nt", "Nc", "My", "Mz", "Vy", "Vz", "Mx", "MyMz", "NtM", "NcM", "MV"] as const;
type Eta = Record<(typeof K)[number], number>;

/** Aprovechamientos (%) de una sección b × h (mm) de longitud L (m, β = 1 en los dos planos, sin vuelco) */
function comprobar([N, Vy, Vz, T, My, Mz]: S6, h: number, b: number, L: number, m: (typeof MAT)["C24"], kmod: number): Eta {
  const A = b * h, k = kmod / m.gM;
  const fmy = k * m.kh(h) * m.fm, fmz = k * m.kh(b) * m.fm, ft = k * m.kh(Math.max(b, h)) * m.ft, fc = k * m.fc, fv = k * m.fv;
  const sy = (Math.abs(My) * 1e6) / ((b * h * h) / 6) / fmy, sz = (Math.abs(Mz) * 1e6) / ((h * b * b) / 6) / fmz;
  const s = (Math.abs(N) * 1e3) / A;
  const chi = (d: number) => {
    const lr = ((L * 1000) / (d / Math.sqrt(12)) / Math.PI) * Math.sqrt(m.fc / m.E05);
    if (lr <= 0.3) return 1;
    const kk = 0.5 * (1 + m.bc * (lr - 0.3) + lr * lr);
    return 1 / (kk + Math.sqrt(kk * kk - lr * lr));
  };
  const cy = chi(h), cz = chi(b), t = N > 0 ? s / ft : 0, c = N < 0 ? s / fc : 0;
  const mm = Math.max(sy + KM * sz, KM * sy + sz);
  const [max, min] = [Math.max(b, h), Math.min(b, h)];
  // Torsión: módulo elástico de Saint-Venant (Roark) y kforma de 6.1.9
  const r = min / max, W = (max * min * min) / (3 * (1 + 0.6095 * r + 0.8865 * r ** 2 - 1.8023 * r ** 3 + 0.91 * r ** 4));
  const tor = (Math.abs(T) * 1e6) / W / (Math.min(1 + (0.15 * max) / min, 2) * fv);
  const vy = (1.5 * Math.abs(Vy) * 1e3) / (A * KCR) / fv, vz = (1.5 * Math.abs(Vz) * 1e3) / (A * KCR) / fv;
  const o: Eta = {
    Nt: t, Nc: c / Math.min(cy, cz), My: sy, Mz: sz, Vy: vy, Vz: vz, Mx: tor, MyMz: Math.abs(Mz) > NADA && Math.abs(My) > NADA ? mm : 0,
    NtM: N > 0 ? t + mm : 0,
    // Con λrel ≤ 0,3 en los dos planos (χ = 1) basta la sección (6.2.3); si no, el pandeo (6.3.2.3)
    NcM: N < 0 ? Math.max(c * c + mm, cy < 1 || cz < 1 ? Math.max(c / cy + sy + KM * sz, c / cz + KM * sy + sz) : 0) : 0,
    MV: Math.abs(T) > NADA ? tor + Math.max(vy, vz) : 0,
  };
  for (const q of K) o[q] *= 100;
  return o;
}
const mayor = (a: Eta, b: Eta) => { for (const q of K) if (b[q] > a[q]) a[q] = b[q]; };
const cero = (): Eta => Object.fromEntries(K.map((q) => [q, 0])) as Eta;
const nombres: Record<string, string> = { "01": "01 Parhilera", "02": "02 Parhilera con tirante", "03": "03 Parhilera con tirante y cuadral", "04": "04 Par y nudillo", "05": "05 Par y nudillo ochavado" };

for (const n of ["01", "02", "04", "03", "05"]) {
  const d = JSON.parse(readFileSync(join(AQUI, ".datos", `${n}.json`), "utf8")) as Datos;
  const fc = join(AQUI, ".datos", `${n}-comp.json`), hay = existsSync(fc);
  const cype = (hay ? JSON.parse(readFileSync(fc, "utf8")) : {}) as Record<string, Partial<Eta> & { total: number }>;
  const { bid, modelo } = montar(d);
  const r = calcular(modelo);
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos).slice(0, 500));
  const D = new DiagramasBarras(modelo);
  const m = MAT[d.material === "C24" ? "C24" : "GL24h"];
  const filas = bid.map((b, i) => {
    const s = d.barras[b]!, [h, a] = s.perfil.replace(/^[A-Z]+-/, "").split("x").map(Number) as [number, number];
    const L = Math.hypot(...([0, 1, 2] as const).map((k) => d.nudos[b.split("/")[1]!]!.p[k] - d.nudos[b.split("/")[0]!]!.p[k]));
    const dg = [0, 1].map((c) => D.diagrama(i, c, r.casos[c]!));
    const per = cero(), sis = cero();
    // En los décimos de la barra, como las posiciones que nombra el listado
    for (let k = 0; k <= 10; k++) {
      const x = (L * k) / 10, [G, Q] = dg.map((g) => g.esfuerzosEn(x, k === 0 ? 1 : -1)) as unknown as [number[], number[]];
      for (const g of [0.8, 1.35])
        for (const q of [0, 1.5]) mayor(per, comprobar([0, 1, 2, 3, 4, 5].map((c) => g * G[c]! + q * Q[c]!) as S6, h, a, L, m, q ? 0.8 : 0.6));
    }
    const e = d.esf[b]!, X = e.h["Sismo X (CQC)"]!, Y = e.h["Sismo Y (CQC)"]!;
    e.x.forEach((x, k) => {
      const G = dg[0]!.esfuerzosEn(Math.min(L, (x / e.x[e.x.length - 1]!) * L), k === 0 ? 1 : -1);
      const E = (["N", "Vy", "Vz", "Mt", "My", "Mz"] as const).map((q) => Math.max(Math.abs(X[q][k]!) + 0.3 * Math.abs(Y[q][k]!), 0.3 * Math.abs(X[q][k]!) + Math.abs(Y[q][k]!)));
      for (const sn of [-1, 1]) mayor(sis, comprobar(E.map((v, c) => (c === 0 ? G[0]! + sn * v : Math.abs(G[c]!) + v)) as S6, h, a, L, m, 1.1));
    });
    return { b, s, per, sis, c: cype[b]! };
  });
  log(`\n## ${nombres[n]} (${d.material ?? "GL24h"}), ${bid.length} barras`);
  if (!hay) {
    // El listado no trae las comprobaciones: sólo lo de aquí
    const v = filas.map((f) => ({ f, p: Math.max(...K.map((k) => f.per[k])), s: Math.max(...K.map((k) => f.sis[k])) })).sort((x, y) => Math.max(y.p, y.s) - Math.max(x.p, x.s));
    log(`  Sin comprobaciones en el listado. Aquí, por encima del 100 %: ${v.filter((t) => t.p > 100).length} con las persistentes y ${v.filter((t) => t.s > 100).length} con la cota del sismo. Las mayores:`);
    for (const t of v.slice(0, 6)) log(`    ${t.f.b} (${t.f.s.pieza}, ${t.f.s.perfil}): ${t.p.toFixed(1)} % (${K.reduce((a, b) => (t.f.per[b] > t.f.per[a] ? b : a))}); sismo ≤ ${t.s.toFixed(1)} %`);
    continue;
  }
  log("Comprobación: barras en que manda lo persistente / la sísmica / fuera de los dos; |dif.| máxima (puntos de %) donde manda lo persistente");
  for (const q of [...K, "total"] as const) {
    const v = filas.map((f) => ({ b: f.b, c: f.c[q] ?? 0, p: q === "total" ? Math.max(...K.map((k) => f.per[k])) : f.per[q], s: q === "total" ? Math.max(...K.map((k) => f.sis[k])) : f.sis[q] }));
    const tol = (c: number) => Math.max(0.35, 0.01 * c);
    const ig = v.filter((t) => Math.abs(t.c - t.p) <= tol(t.c)), si = v.filter((t) => !ig.includes(t) && t.c > t.p && t.c <= t.s + tol(t.c)), no = v.filter((t) => !ig.includes(t) && !si.includes(t));
    const w = ig.reduce((x, t) => (Math.abs(t.c - t.p) > Math.abs(x.c - x.p) ? t : x), ig[0]!);
    const g = v.reduce((x, t) => (t.c > x.c ? t : x));
    log(`  ${q.padEnd(5)} ${ig.length} / ${si.length} / ${no.length}; máx. ${w ? Math.abs(w.c - w.p).toFixed(2) : "-"}; la mayor, ${g.b}: ${g.c.toFixed(1)} / ${g.p.toFixed(1)}${g.s > g.p ? ` (sismo ≤ ${g.s.toFixed(1)})` : ""}${no.length ? `; fuera: ${no.slice(0, q === "total" ? 12 : 4).map((t) => `${t.b} ${t.c} / ${t.p.toFixed(1)}…${t.s.toFixed(1)}`).join("; ")}` : ""}`);
  }
  const mal = filas.filter((f) => f.c.total > 100);
  log(`  No cumplen según CYPE: ${mal.length}. Aquí, con las persistentes: ${filas.filter((f) => Math.max(...K.map((k) => f.per[k])) > 100).length}`);
  for (const f of mal) log(`    ${f.b} (${f.s.pieza}, ${f.s.perfil}): ${f.c.total} / ${Math.max(...K.map((k) => f.per[k])).toFixed(1)} %`);
}
writeFileSync(join(AQUI, "out_comprobaciones.txt"), out.join("\n").trimStart() + "\n");
