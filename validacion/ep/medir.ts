/**
 * Fase EP (`docs/fem3d/encepados.md` §3): lo que llega a la base de pilares y muros en los ejemplos de
 * la app, y cuántos micropilotes saldrían. Mide para el plan; no comprueba nada.
 *
 *   bun validacion/ep/medir.ts <carpeta del clon de Concreta> [ejemplo…] > validacion/ep/out_medir.txt
 *
 * El módulo de encepados se importa del clon (no está copiado aquí). El reparto entre micropilotes es el
 * plano (N/n + M·x/Σx²), con el peso del encepado y con M llevado a su cara inferior (M + H·h), en todas
 * las combinaciones. Los topes por micropilote son supuestos, para ver el orden de magnitud.
 */
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { leerProyecto } from "../../src/agente/proyecto.ts";
import { demandasCorrida, murosConCorrida } from "../../src/comprobaciones/corridas.ts";
import { type CargaZapata, demandasZapata, pilaresConZapata } from "../../src/comprobaciones/demandas/zapatas.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { consultasCorrida } from "../mu/modelosCorrida.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));
const clon = resolve(process.argv[2]!);
const { calcPileCap } = await import(pathToFileURL(join(clon, "src/lib/calculations/pileCap.ts")).href);
const { pileCapDefaults } = await import(pathToFileURL(join(clon, "src/data/defaults.ts")).href);

const f = (x: number, n = 0) => x.toFixed(n);
const DP = 0.2;
const S = Math.max(3 * DP, 0.75);
/** Topes supuestos por micropilote (cálculo), kN. */
const TOPES = [400, 700];
const NS = [2, 3, 4, 6] as const;

const posiciones = (n: number, s: number): [number, number][] =>
  n === 2 ? [[-s / 2, 0], [s / 2, 0]]
  : n === 3 ? [[0, s / Math.sqrt(3)], [-s / 2, -s / (2 * Math.sqrt(3))], [s / 2, -s / (2 * Math.sqrt(3))]]
  : n === 4 ? [[-s / 2, -s / 2], [s / 2, -s / 2], [-s / 2, s / 2], [s / 2, s / 2]]
  : [-1, 0, 1].flatMap((k) => [[-s / 2, k * s], [s / 2, k * s]] as [number, number][]);
const area = (n: number, s: number) => (n === 2 ? (s + 0.7) * 1.1 : n === 3 ? 0.433 * (s + 1.2) ** 2 : n === 4 ? (s + 0.7) ** 2 : (s + 0.7) * (2 * s + 0.7));

/** Reacciones extremas de un grupo. La carga lleva los momentos como vectores: My mueve la resultante hacia +x; Mx, hacia −y. */
function reparto(n: number, s: number, h: number, cs: readonly CargaZapata[], girado: boolean) {
  const P = posiciones(n, s).map(([x, y]) => (girado ? [y, x] : [x, y]) as [number, number]);
  const [sx, sy] = [P.reduce((a, p) => a + p[0] ** 2, 0), P.reduce((a, p) => a + p[1] ** 2, 0)];
  const W = 25 * area(n, s) * h;
  let [max, min, libre] = [-Infinity, Infinity, 0];
  for (const c of cs) {
    const g = c.situacion === "ELU-PT" ? 1.35 : 1;
    // Lo que el grupo no puede equilibrar (dos micropilotes, el momento de su lado): a las vigas de atado
    if (sy < 1e-9) libre = Math.max(libre, Math.abs(c.Mx));
    if (sx < 1e-9) libre = Math.max(libre, Math.abs(c.My));
    for (const [x, y] of P) {
      const base = c.N / n + (sx > 1e-9 ? (c.My * x) / sx : 0) - (sy > 1e-9 ? (c.Mx * y) / sy : 0);
      max = Math.max(max, base + (g * W) / n);
      min = Math.min(min, base + W / n);
    }
  }
  return { max, min, libre };
}

const pedidos = process.argv.slice(3);
const ejemplos = pedidos.length ? pedidos : ["ejemplo", "vivienda", "viviendas", "muestrario", "nucleo", "edificio"];
console.log(`Micropilote de Ø${DP * 1000} mm (perforación), separados ${S} m. Topes supuestos de cálculo: ${TOPES.join(" y ")} kN.`);
for (const e of ejemplos) {
  const l = leerProyecto(readFileSync(join(RAIZ, "validacion", "ejemplos", "app", `${e}.json`), "utf8"));
  if (!l.valido) { console.log(`${e}: no se lee`); continue; }
  const q = consultasCorrida(l.proyecto.modelo, l.proyecto.opciones ?? {});
  const ids = pilaresConZapata(q);
  console.log(`\n== ${e}: ${ids.length} pilares con base, ${murosConCorrida(q).length} muros`);
  const cuenta = new Map<string, number>();
  const filas: string[] = [];
  let [traccion, sinGrupo, modulo, falla] = [0, 0, 0, 0];
  const motivos = new Map<string, number>();
  const hv: number[] = [];
  const paso = Math.max(1, Math.floor(ids.length / 40));
  const mirados = ids.filter((_, k) => k % paso === 0);
  for (const id of mirados) {
    const D = demandasZapata(q, id);
    if (!D.valido) { filas.push(`  ${id}: ${D.diagnosticos[0]?.mensaje}`); continue; }
    const h = 0.8;
    const cs = D.valor.cargas(h).elu;
    const Nmax = Math.max(...cs.map((c) => c.N));
    const Nmin = Math.min(...cs.map((c) => c.N));
    const Mmax = Math.max(...cs.map((c) => Math.hypot(c.Mx, c.My)));
    const Hmax = Math.max(...cs.map((c) => Math.hypot(c.Hx, c.Hy)));
    const texto: string[] = [];
    for (const R of TOPES) {
      let ok: string | null = null;
      for (const n of NS) {
        const r = [false, true].map((g) => reparto(n, S, h, cs, g)).sort((a, b) => a.max - b.max)[0]!;
        if (r.max > R) continue;
        ok = `${n} (${f(r.min)}…${f(r.max)}${n === 2 ? `; a las vigas ${f(r.libre)} kN·m` : ""})`;
        cuenta.set(`${R}:${n}`, (cuenta.get(`${R}:${n}`) ?? 0) + 1);
        if (R === TOPES[1]) {
          if (r.min < 0) traccion++;
          hv.push(Hmax / n);
          // El encepado con el módulo de Concreta, en todas las combinaciones que admite (dos micropilotes, sin el momento de su lado)
          let mal: string | null = null;
          for (const c of cs) {
            if (c.N <= 0) { mal = "N ≤ 0 en una combinación"; break; }
            const k = calcPileCap({ ...pileCapDefaults, n, d_p: DP * 1000, s: S * 1000, s_x: S * 1000, h_enc: h * 1000, plate_on: true, plate_shape: "cuad", d_plate: 250, b_col: D.valor.cx * 1000, h_col: D.valor.cy * 1000, N_Ed: c.N, Mx_Ed: n === 2 ? 0 : -c.Mx, My_Ed: c.My, R_adm: R, phi_tie: 20, fck: 30 });
            if (!k.valid) { mal = k.error; break; }
            const fila = k.checks.find((x: { status: string }) => x.status === "fail");
            if (fila) { mal = fila.id; break; }
          }
          modulo++;
          if (mal) { falla++; motivos.set(mal, (motivos.get(mal) ?? 0) + 1); }
        }
        break;
      }
      if (!ok) { cuenta.set(`${R}:más de 6`, (cuenta.get(`${R}:más de 6`) ?? 0) + 1); if (R === TOPES[1]) sinGrupo++; }
      texto.push(`${R} kN → ${ok ?? "más de 6"}`);
    }
    if (filas.length < 12) filas.push(`  ${id.padEnd(6)} N ${f(Nmin).padStart(5)}…${f(Nmax).padEnd(5)} M ${f(Mmax).padStart(4)} H ${f(Hmax).padStart(4)}   ${texto.join("   ")}`);
  }
  console.log(filas.join("\n"));
  if (mirados.length) {
    for (const R of TOPES) console.log(`  tope ${R}: ${[...NS, "más de 6"].map((n) => `${n}: ${cuenta.get(`${R}:${n}`) ?? 0}`).join(" · ")} (de ${mirados.length} mirados)`);
    console.log(`  con ${TOPES[1]}: alguno a tracción en ${traccion}; H por micropilote, máx ${f(Math.max(0, ...hv), 1)} kN; sin grupo ${sinGrupo}`);
    console.log(`  módulo de encepados (h = 0,80, placa de 250): no pasan ${falla} de ${modulo}: ${[...motivos].map(([m, k]) => `${m} (${k})`).join(", ")}`);
  }
  for (const w of murosConCorrida(q)) {
    const D = demandasCorrida(q, w);
    if (!D.valido) { console.log(`  muro ${w}: ${D.diagnosticos[0]?.mensaje}`); continue; }
    for (const t of D.valor.tramos) {
      let [N, Nn, M, H] = [0, Infinity, 0, 0];
      for (const v of t.ventanas) {
        if (v.sinMuro) continue;
        for (const c of D.valor.cargas(v.porCaso, 0.8, D.valor.elu)) {
          N = Math.max(N, c.N);
          Nn = Math.min(Nn, c.N);
          M = Math.max(M, Math.abs(c.M));
          H = Math.max(H, Math.abs(c.H));
        }
      }
      // La media del tramo, que es lo que reparte el muro como viga de gran canto
      let [Nt, Mt] = [0, 0];
      for (const c of D.valor.enteras(t.entero, 0.8, D.valor.elu)) { Nt = Math.max(Nt, c.N / t.largo); Mt = Math.max(Mt, Math.abs(c.M) / t.largo); }
      const W = 1.35 * 25 * 0.8 * 0.8;
      const una = TOPES.map((R) => f(R / (Nt + W), 2)).join(" / ");
      const dos = TOPES.map((R) => f(R / ((Nt + W) / 2 + Mt / S), 2)).join(" / ");
      console.log(`  muro ${w} T${t.tramo + 1} (${f(t.largo, 1)} m): por metro, N ${f(Nn)}…${f(N)} (media ${f(Nt)}), M hasta ${f(M)} (media ${f(Mt)}), H ${f(H)}; e = M/N ${f(Mt / Math.max(Nt, 1), 2)} m. Separación, una fila sin M: ${una} m; dos filas a ${S}: ${dos} m`);
    }
  }
}
