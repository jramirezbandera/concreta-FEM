/**
 * SM-4: los tres forjados del 01A con el reticular como un emparrillado de barras (la discretización de
 * la memoria de CYPECAD: barras a un tercio del intereje, I = ½·b·h³/12 y J = 2·I, unidas en la cara de
 * la viga a su eje y en la cara del pilar a su nudo), para ver el cortante de las vigas junto al pilar.
 * 1,35·(PP + CM) + 1,5·Qa.
 *
 *   bun validacion/sombra/encargo/cortante_emparrillado.ts [paso0] [b] [J de la viga]
 *     paso0  posición de la primera barra (0,233, la del DWG); b  separación (0,24)
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { KAPPA } from "../../../src/elementos/dkmq.ts";
import { DiagramasBarras } from "../../../src/motor/barras.ts";
import { calcular } from "../../../src/motor/calcular.ts";
import type { CargaNodal } from "../../../src/motor/modelo.ts";
import { iniciarNucleo } from "../../../src/nucleo/index.ts";
import { casosValidos } from "../../../src/pruebas/comparar.ts";
import { Constructor } from "../../../src/pruebas/constructor.ts";
import { hormigon, rectangular } from "../../../src/secciones/seccion3D.ts";

await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
const paso = Number(process.argv[2] ?? 0.233), b = Number(process.argv[3] ?? 0.24), JV = Number(process.argv[4] ?? 0.16);
const HA = hormigon(30), h = 0.3, e = 0.2, L = 12, H = 3;
const AB: [number, number][] = [[-1, 1.733], [3.773, 8.213], [10.253, 13]];
const enAb = (x: number, y: number) => AB.some(([a, c]) => x > a && x < c) && AB.some(([a, c]) => y > a && y < c);
const pos: number[] = [];
for (let x = paso; x < L - e; x += b) if (x > e + 1e-6) pos.push(+x.toFixed(9));
const m = new Constructor(), mapa = new Map<string, number>();
const nudo = (x: number, y: number, z: number) => {
  const k = `${x.toFixed(6)},${y.toFixed(6)},${z.toFixed(6)}`;
  let n = mapa.get(k);
  if (n === undefined) mapa.set(k, (n = m.nudo(x, y, z)));
  return n;
};
const P = [0, 6, 12];
const enPilar = (x: number, y: number) => P.find((p) => Math.abs(x - p) < e + 1e-9) !== undefined && P.find((p) => Math.abs(y - p) < e + 1e-9) !== undefined;
const Iy = (0.5 * b * h ** 3) / 12;
const barraLosa = (mac: boolean) => ({ E: HA.E, G: HA.G, A: b * h, Iy, Iz: (h * b ** 3) / 12, J: 2 * Iy, Avy: KAPPA * b * h, Avz: KAPPA * h * b * (mac ? 1 : 0.12 / 0.72) });
const v0 = rectangular(0.4, 0.3, HA), viga = { ...v0, Iy: v0.Iy * 0.6, J: v0.J * JV };
const p0 = rectangular(0.4, 0.4, HA), pil = { ...p0, A: p0.A * 2 };
const F: CargaNodal[] = [];
const vigasDe: { z: number; id: string; tramos: { b: number; s0: number; s1: number }[] }[] = [];
for (let pl = 0; pl <= 3; pl++) {
  const z = pl * H;
  for (const x of P) for (const y of P) {
    const n = nudo(x, y, z);
    if (!pl) { m.apoyo(n); continue; }
    const fin = nudo(x, y, z - h);
    m.enlace(n, [fin]);
    m.barra(nudo(x, y, z - H), fin, pil, [1, 0, 0], pl === 3 ? { empotramiento: { j: 0.3 } } : undefined);
  }
  if (!pl) continue;
  // Vigas de los cuatro lados: de cara a cara de pilar, con nudos donde llegan las barras de la losa
  for (const [dir, c] of [[0, 0], [0, L], [1, 0], [1, L]] as const) {
    const Q = (t: number) => (dir === 0 ? nudo(t, c, z) : nudo(c, t, z));
    for (const [a, w] of [[0, 6], [6, 12]] as const) {
      const ts = [a + e, ...pos.filter((t) => t > a + e + 1e-6 && t < w - e - 1e-6), w - e];
      m.enlace(Q(a), [Q(a + e)]);
      m.enlace(Q(w), [Q(w - e)]);
      const tr: { b: number; s0: number; s1: number }[] = [];
      for (let i = 0; i + 1 < ts.length; i++) {
        const [s0, s1] = [ts[i]!, ts[i + 1]!];
        tr.push({ b: m.barra(Q(s0), Q(s1), viga, [0, 0, 1]), s0: s0 - a, s1: s1 - a });
        // peso propio de la viga, cargas muertas (2 kN/m² en su ancho y 3 kN/m) y uso en su ancho
        const f = -(s1 - s0) * (1.35 * (0.4 * 0.3 * 25 + 0.4 * 2 + 3) + 1.5 * 0.4 * 2) / 2;
        F.push({ nudo: Q(s0), f: [0, 0, f, 0, 0, 0] }, { nudo: Q(s1), f: [0, 0, f, 0, 0, 0] });
      }
      vigasDe.push({ z, id: `F${pl} ${dir ? "Y" : "X"} ${c}: ${a}–${w}`, tramos: tr });
    }
  }
  // Losa
  const cortes = [e, ...pos, L - e];
  const ancho = (i: number) => { const a = i ? (pos[i - 1]! + pos[i]!) / 2 : e, w = i + 1 < pos.length ? (pos[i]! + pos[i + 1]!) / 2 : L - e; return w - a; };
  pos.forEach((x, i) => pos.forEach((y, j) => F.push({ nudo: nudo(x, y, z), f: [0, 0, -(1.35 * ((enAb(x, y) ? 7.5 : 4.487) + 2) + 1.5 * 2) * ancho(i) * ancho(j), 0, 0, 0] })));
  const dentro = new Set<number>();
  for (const dir of [0, 1]) for (const y of pos) {
    const S = (t: number) => (dir === 0 ? nudo(t, y, z) : nudo(y, t, z));
    const ptos = [...cortes];
    if (Math.abs(y - 6) < e) ptos.push(6 - e, 6 + e);
    const ts = [...new Set(ptos.map((t) => +t.toFixed(9)))].sort((p, t) => p - t);
    for (const t of [e, L - e]) {
      const borde = t === e ? 0 : L;
      const pilar = Math.abs(y - 6) < e;
      const eje = pilar ? 6 : y;
      const [mx, my] = dir === 0 ? [borde, eje] : [eje, borde];
      m.enlace(nudo(mx, my, z), [S(t)]);
    }
    for (const t of ts) { const [x, w] = dir === 0 ? [t, y] : [y, t]; if (enPilar(x, w) && t !== e && t !== L - e) dentro.add(S(t)); }
    for (let k = 0; k + 1 < ts.length; k++) {
      const c = (ts[k]! + ts[k + 1]!) / 2, [x, w] = dir === 0 ? [c, y] : [y, c];
      if (enPilar(x, w)) continue;
      m.barra(S(ts[k]!), S(ts[k + 1]!), barraLosa(enAb(x, w)), [0, 0, 1]);
    }
  }
  if (dentro.size) m.enlace(nudo(6, 6, z), [...dentro]);
}
m.caso("q", F);
const mod = m.modelo();
const [c] = casosValidos(calcular(mod));
const d = new DiagramasBarras(mod);
const f1 = (v: number) => v.toFixed(1).padStart(7);
console.log(`# Barras a ${b} m desde ${paso}; J de la viga ×${JV}; ${mod.nudos.length} nudos`);
const xs = [0.2, 0.25, 0.3, 0.4, 0.5, 0.75, 1, 1.5, 2, 3, 4, 4.5, 5, 5.25, 5.5, 5.6, 5.7, 5.7999];
console.log(`(m del eje de P1)      ${xs.map((x) => x.toFixed(2).padStart(7)).join("")}`);
for (const v of vigasDe.filter((x) => x.id.includes("Y 0: 0"))) {
  const en = (x: number, k: number) => { const t = v.tramos.find((q) => x >= q.s0 - 1e-9 && x < q.s1 - 1e-9)!; return d.diagrama(t.b, 0, c!).esfuerzosEn(x - t.s0, 1)[k]!; };
  for (const [n, k] of [["Vz", 2], ["My", 4], ["T", 3]] as const) console.log(`${v.id} ${n}`.padEnd(22), xs.map((x) => f1(en(x, k))).join(""));
}
// Lo que llega a P4 en cada forjado: el salto de su axil, las vigas y el resto (la losa)
for (let pl = 1; pl <= 3; pl++) {
  const vg = vigasDe.filter((v) => v.z === pl * H && /Y 0:/.test(v.id));
  const a = vg[0]!.tramos.at(-1)!, w = vg[1]!.tramos[0]!;
  const V = d.diagrama(a.b, 0, c!).esfuerzosEn(a.s1 - a.s0, -1)[2]! - d.diagrama(w.b, 0, c!).esfuerzosEn(0, 1)[2]!;
  const N = (nz: number) => { const i = mod.barras!.findIndex((q) => q.nudos[0] === mapa.get(`${(0).toFixed(6)},${(6).toFixed(6)},${nz.toFixed(6)}`) && q.vz[0] === 1); return i < 0 ? 0 : -d.diagrama(i, 0, c!).esfuerzosEn(0, 1)[0]!; };
  const s = N((pl - 1) * H) - N(pl * H);
  console.log(`F${pl} P4: salto de axil ${f1(s)} | losa ${f1(s - Math.abs(V))} | vigas ${f1(V)}`);
}
