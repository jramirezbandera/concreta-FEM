/**
 * Fase MU (`docs/fem3d/muros.md` §3): lo que dan hoy los muros del muestrario en su base, para
 * decidir cómo se leen sus resultados (franjas) y cómo se dimensiona una zapata corrida.
 *
 * - En la base de cada tramo de M1 (sótano perimetral con empuje) y de M2 (núcleo con una puerta en la
 *   base), un corte horizontal por fuerzas nodales con `porLamina`: N (vertical), Vz y My (fuera del
 *   plano) de cada nudo, repartidos por su longitud tributaria a lo largo del muro (kN/m y kN·m/m), en
 *   los casos G (peso propio), CM y ET (empuje).
 * - En el centro del tramo largo de M1, el My de la base frente al muro de sótano como viga apoyada
 *   en cabeza y empotrada en la base (la referencia de una franja lejos de las esquinas): p uniforme
 *   y triangular, M = p₁H²/8 + (p₀ − p₁)H²/15.
 * - Con h = 0,75 (por defecto), 0,375 y 0,25.
 *
 *   bun validacion/mu/medir.ts > validacion/mu/out_medir.txt
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import type { ModeloFisico } from "../../src/compilador/fisico.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { CamposLaminas } from "../../src/motor/campos.ts";
import { Cortes } from "../../src/motor/cortes.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));

const proyecto = JSON.parse(readFileSync(join(RAIZ, "validacion", "ejemplos", "app", "muestrario.json"), "utf8"));
const { acciones: _a, ...fisico } = proyecto.modelo as ModeloFisico & { acciones?: unknown };
const CASOS = ["G", "CM", "ET"];

const f = (x: number, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : "—");

function calcularCon(h: number) {
  const r = compilar(fisico as ModeloFisico, { tamanoMalla: h });
  if (!r.valido) throw new Error(r.diagnosticos.filter((d) => d.severidad === "error").map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  const c = calcular(r.modelo);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join(" | "));
  return { r, casos: c.casos };
}

interface Perfil {
  s: number[];
  /** Por caso: kN/m y kN·m/m en cada nudo. */
  N: number[][];
  Vz: number[][];
  My: number[][];
  totales: number[][];
  valido: boolean;
}

/** El corte de la base de un tramo del muro, nudo a nudo. */
function perfilBase(h: number, muro: string, tramo: number): Perfil & { L: number } {
  const { r, casos } = calcularCon(h);
  const m = fisico.muros!.find((x) => x.id === muro)!;
  const A = m.puntos[tramo]!;
  const B = m.puntos[tramo + 1]!;
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
  const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
  const zb = (() => {
    // la cota de la base: la z mínima de los nudos del muro
    const nudos = (r.mapeo.muros?.[muro] ?? []).flatMap((l) => [...r.modelo.laminas![l]!.nudos]);
    return Math.min(...nudos.map((n) => r.modelo.nudos[n]!.z));
  })();
  const nombres = r.modelo.casos.map((c) => c.id);
  const indices = CASOS.map((c) => nombres.indexOf(c));
  const origen: [number, number, number] = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, zb];
  const cortes = new Cortes(r.modelo);
  const campos = new CamposLaminas(r.modelo);
  const d = 1e-3;
  // normal hacia abajo: el lado A (+x) es el de abajo… se quiere lo que el muro da a la base: x hacia
  // arriba y el lado A, el muro; los nudos de la base, en el plano.
  const res = cortes.cortar({ id: `${muro}:T${tramo + 1}:base`, origen, x: [0, 0, -1], vz: [-u[1], u[0], 0], y: [-L / 2 + d, L / 2 - d], z: [0, 0], metodo: "fuerzas-nodales", porLamina: true }, casos, campos);
  const nc = r.modelo.casos.length;
  // nudos del corte con su y
  const porY = new Map<number, Float64Array>();
  for (const pl of res.porLamina ?? []) {
    for (const n of pl.nudos) {
      const k = Math.round(n.y * 1e6) / 1e6;
      const acc = porY.get(k) ?? new Float64Array(6 * nc);
      for (let i = 0; i < 6 * nc; i++) acc[i] += n.esfuerzos[i]!;
      porY.set(k, acc);
    }
  }
  const ys = [...porY.keys()].sort((a, b) => a - b);
  const trib = ys.map((_y, i) => ((i < ys.length - 1 ? ys[i + 1]! : L / 2) - (i > 0 ? ys[i - 1]! : -L / 2)) / 2);
  const per = (comp: number) => indices.map((ci) => ys.map((y, i) => (porY.get(y)![6 * ci + comp]! / trib[i]!)));
  return {
    L,
    s: ys.map((y) => y + L / 2),
    N: per(0),
    Vz: per(2),
    My: per(4),
    totales: indices.map((ci) => [res.esfuerzos[6 * ci]!, res.esfuerzos[6 * ci + 2]!, res.esfuerzos[6 * ci + 4]!]),
    valido: res.valido,
  };
}

function resumen(p: Perfil & { L: number }, comp: "N" | "My" | "Vz", ci: number) {
  const v = p[comp][ci]!;
  const media = p.totales[ci]![comp === "N" ? 0 : comp === "Vz" ? 1 : 2]! / p.L;
  let mx = -Infinity;
  let mn = Infinity;
  let smx = 0;
  for (let i = 0; i < v.length; i++) {
    if (v[i]! > mx) [mx, smx] = [v[i]!, p.s[i]!];
    mn = Math.min(mn, v[i]!);
  }
  // el valor en 1 m centrado en el centro del tramo
  const centro = v.filter((_, i) => Math.abs(p.s[i]! - p.L / 2) <= 0.5);
  const enCentro = centro.reduce((a, b) => a + b, 0) / Math.max(1, centro.length);
  // por ventanas de 1 m: el mayor y el menor de las medias
  const ventanas: number[] = [];
  for (let s0 = 0; s0 + 1 <= p.L + 1e-9; s0 += 0.25) {
    const en = v.filter((_, i) => p.s[i]! >= s0 && p.s[i]! <= s0 + 1);
    if (en.length) ventanas.push(en.reduce((a, b) => a + b, 0) / en.length);
  }
  return { media, mx, mn, smx, enCentro, vmax: Math.max(...ventanas), vmin: Math.min(...ventanas) };
}

console.log("# validacion/mu/medir.ts: la base de los muros del muestrario (fase MU)\n");
console.log("Valores por metro de muro de cada nudo de la base (su fuerza nodal entre su longitud tributaria). «media» = resultante del tramo / L; «ventana 1 m» = media de los nudos en 1 m, la mayor y la menor a lo largo del tramo. N < 0 compresión (lo que el muro da a la base, con el convenio del corte).\n");

const H = 3.5;
const p0 = 36.5;
const p1 = 5;
const refMy = (p1 * H * H) / 8 + ((p0 - p1) * H * H) / 15;

for (const [muro, tramo, nombre] of [["M1", 0, "M1 tramo 1 (18 m, sótano con empuje)"], ["M1", 1, "M1 tramo 2 (11 m)"], ["M2", 1, "M2 tramo 2 (3 m, puerta de 1 m en la base)"]] as const) {
  console.log(`## ${nombre}\n`);
  console.log("| h | caso | comp. | media | máx (en s) | mín | ventana 1 m máx / mín | centro (1 m) | nudos | válido |");
  console.log("|---|---|---|---|---|---|---|---|---|---|");
  for (const h of [0.75, 0.375, 0.25]) {
    const p = perfilBase(h, muro, tramo);
    CASOS.forEach((caso, ci) => {
      for (const comp of ["N", "My"] as const) {
        if (caso === "ET" && comp === "N") continue;
        if (caso !== "ET" && comp === "My") continue;
        const r = resumen(p, comp, ci);
        console.log(`| ${h} | ${caso} | ${comp} | ${f(r.media)} | ${f(r.mx)} (${f(r.smx, 2)}) | ${f(r.mn)} | ${f(r.vmax)} / ${f(r.vmin)} | ${f(r.enCentro)} | ${p.s.length} | ${p.valido ? "sí" : "no"} |`);
      }
    });
  }
  if (muro === "M1" && tramo === 0) console.log(`\nReferencia del centro (ET): viga empotrada en la base y apoyada en cabeza, |My| = ${f(refMy, 2)} kN·m/m (sin la rigidez a giro de la losa de PB, que lo baja).\n`);
  else console.log("");
}

// el perfil entero de M1 tramo 1 con h = 0,375, cada metro
{
  const p = perfilBase(0.375, "M1", 0);
  console.log("## Perfil de M1 tramo 1, h = 0,375: media de los nudos de cada metro\n");
  console.log("| s (m) | N (G) kN/m | N (CM) kN/m | My (ET) kN·m/m | Vz (ET) kN/m |");
  console.log("|---|---|---|---|---|");
  for (let s0 = 0; s0 < p.L - 1e-9; s0 += 1) {
    const en = p.s.map((s, i) => [s, i] as const).filter(([s]) => s >= s0 && s < s0 + 1).map(([, i]) => i);
    const m = (arr: number[]) => en.reduce((a, i) => a + arr[i]!, 0) / Math.max(1, en.length);
    console.log(`| ${s0}–${s0 + 1} | ${f(m(p.N[0]!))} | ${f(m(p.N[1]!))} | ${f(m(p.My[2]!))} | ${f(m(p.Vz[2]!))} |`);
  }
}
