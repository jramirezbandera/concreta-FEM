/**
 * Los momentos de la losa maciza del 03 (F1, 1,35·(PP + CM) + 1,5·Qa), punto a punto: los mapas de las
 * capturas de CYPECAD (`leer_mapas.py`, cada 10 cm) frente a los del motor, con h = 0,75 y con h = 0,25.
 *
 *   bun validacion/sombra/encargo/momentos_losa.ts     escribe out_momentos_losa.txt
 *
 * Se da la dispersión en toda la losa y, en cortes de lado a lado, la media del momento a lo ancho (el
 * equilibrio del vano) y el máximo o el mínimo.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sha256 } from "../../../src/compilador/huella.ts";
import type { Vec2 } from "../../../src/compilador/fisico.ts";
import { triangulosCuadrilatero, valorEnTriangulo } from "../../../src/agente/render/isovalores.ts";
import { valoresCampo } from "../../../src/agente/render/resultados.ts";
import { iniciarNucleo } from "../../../src/nucleo/index.ts";
import { Sesion } from "../../../src/visor/sesion.ts";

const AQUI = import.meta.dirname, RAIZ = join(AQUI, "..", "..", "..");
const WASM = readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm"));
await iniciarNucleo(WASM);
const out: string[] = [];
const log = (l = "") => void (out.push(l), console.log(l));
const cype = JSON.parse(readFileSync(join(AQUI, ".datos", "mapas-03.json"), "utf8")) as Record<"m11" | "m22", [number, number, number][]>;
const q = (v: number[], p: number) => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(p * v.length))]!;

for (const h of [0.75, 0.25]) {
  const p = JSON.parse(readFileSync(join(AQUI, ".datos", "e-03", "proyecto.json"), "utf8"));
  p.modelo.acciones = { segundoOrden: { amplificar: false }, imperfeccion: { aplicar: false } };
  p.opciones = { ...p.opciones, tamanoMalla: h };
  const a = Sesion.abrir(JSON.stringify(p), sha256(new Uint8Array(WASM)));
  if (!a.valido) throw new Error(JSON.stringify(a.diagnosticos));
  const r = await a.sesion.calcular();
  if (!r.ok) throw new Error(JSON.stringify(r.diagnosticos));
  const s = a.sesion, m = s.compilado!.modelo;
  const f = Float64Array.from(s.q!.fisico.casos, (c) => (c.id === "PP" || c.id === "CM" ? 1.35 : c.id === "Qa" ? 1.5 : 0));
  log(`# h = ${h}`);
  for (const campo of ["m11", "m22"] as const) {
    const { laminas, v } = valoresCampo(s.rr!, "F1", campo, f);
    const valor = (x: Vec2): number | null => {
      for (let i = 0; i < laminas.length; i++) {
        const c = m.laminas![laminas[i]!]!.nudos.map((n): Vec2 => [m.nudos[n]!.x, m.nudos[n]!.y]);
        if (x[0] < Math.min(...c.map((y) => y[0])) || x[0] > Math.max(...c.map((y) => y[0])) || x[1] < Math.min(...c.map((y) => y[1])) || x[1] > Math.max(...c.map((y) => y[1]))) continue;
        for (const t of triangulosCuadrilatero(c, c.map((_, k) => v[4 * i + k]!))) {
          const z = valorEnTriangulo(t, x);
          if (z !== null && Number.isFinite(z)) return z;
        }
      }
      return null;
    };
    const par = cype[campo].flatMap(([x, y, c]) => { const z = valor([x, y]); return z === null ? [] : [{ x, y, c, z }]; });
    const dif = par.map((w) => w.z - w.c);
    const pos = par.filter((w) => w.c > 0.5 * Math.max(...par.map((o) => o.c)));
    log(`${campo}: ${par.length} puntos; motor − CYPE (kN·m/m): mediana ${q(dif, 0.5).toFixed(1)}, percentiles 5 y 95 ${q(dif, 0.05).toFixed(1)} y ${q(dif, 0.95).toFixed(1)}; en los vanos (CYPE > la mitad del máximo, ${pos.length}), cociente mediano ${q(pos.map((w) => w.z / w.c), 0.5).toFixed(3)} (${q(pos.map((w) => w.z / w.c), 0.05).toFixed(2)} a ${q(pos.map((w) => w.z / w.c), 0.95).toFixed(2)})`);
    // Cortes: vanos y apoyo interior
    const [k, o] = campo === "m11" ? (["x", "y"] as const) : (["y", "x"] as const);
    log("  corte | media CYPE / motor | mayor | menor");
    for (const c0 of campo === "m11" ? [0.4, 2.8, 5.7, 6.3, 8.9, 10.7] : [0.4, 2.4, 4.7, 5.3, 8.2, 10.2]) {
      const w = par.filter((z) => Math.abs(z[k] - c0) < 0.051).sort((x, y) => x[o] - y[o]);
      const md = (g: (z: (typeof w)[number]) => number) => w.reduce((t, z) => t + g(z), 0) / w.length;
      const ex = (g: (z: (typeof w)[number]) => number, i: 0 | 1) => (i ? Math.max(...w.map(g)) : Math.min(...w.map(g)));
      log(`  ${k} = ${c0} (${w.length}) | ${md((z) => z.c).toFixed(1)} / ${md((z) => z.z).toFixed(1)} | ${ex((z) => z.c, 1).toFixed(1)} / ${ex((z) => z.z, 1).toFixed(1)} | ${ex((z) => z.c, 0).toFixed(1)} / ${ex((z) => z.z, 0).toFixed(1)}`);
    }
    const peor = [...par].sort((x, y) => Math.abs(y.z - y.c) - Math.abs(x.z - x.c)).slice(0, 6);
    log(`  los que más se separan: ${peor.map((w) => `(${w.x}; ${w.y}) ${w.c}/${w.z.toFixed(1)}`).join(", ")}`);
  }
  log();
}
writeFileSync(join(AQUI, "out_momentos_losa.txt"), out.join("\n"));
