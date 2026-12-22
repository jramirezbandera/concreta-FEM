/**
 * SM-1: qué cambia en los pilares al comprobarlos con la sección exacta a flexión esviada y, con el sismo,
 * con γc = 1,3 y γs = 1,0. Compara la referencia de CO1 de un commit (por defecto, HEAD) con la del árbol.
 *
 *   bun validacion/co/cambiosEsviada.ts [commit] > validacion/co/out_cambiosEsviada.txt
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ReferenciaCO1 } from "./congelar.ts";

const RUTA = "src/comprobaciones/__fixtures__/congelado-co1.json";
const RAIZ = join(import.meta.dirname, "..", "..");
type R = Record<string, ReferenciaCO1>;
const antes = JSON.parse(execFileSync("git", ["show", `${process.argv[2] ?? "HEAD"}:${RUTA}`], { cwd: RAIZ, maxBuffer: 1 << 28 }).toString()) as R;
const ahora = JSON.parse(readFileSync(join(RAIZ, RUTA), "utf8")) as R;
/** cm² de las barras de un texto como «4Ø16 + 2Ø12 (caras b)». */
const area = (t: string | null) => [...(t ?? "").split("·")[0]!.matchAll(/(\d+)Ø(\d+)/g)].reduce((s, m) => s + (Number(m[1]) * Math.PI * Number(m[2]) ** 2) / 400, 0);
for (const [n, a] of Object.entries(antes)) {
  const b = ahora[n]!;
  console.log(`\n## ${n}: cumplen ${a.resumen.cumplen} → ${b.resumen.cumplen} de ${b.resumen.tramos}; sin armado ${a.resumen.sinArmado} → ${b.resumen.sinArmado}`);
  let [sa, sb, iguales] = [0, 0, 0];
  const filas = new Map<string, number[]>();
  a.tramos.forEach((t, i) => {
    const u = b.tramos[i]!;
    if (t.texto && u.texto) (sa += area(t.texto)), (sb += area(u.texto));
    if (t.cumple && !u.cumple) console.log(`  DEJA DE CUMPLIR ${t.pilar} ${t.planta}`);
    if (t.texto !== u.texto) return console.log(`  ${t.pilar} ${t.planta}: ${t.texto ?? "sin propuesta"} → ${u.texto ?? "sin propuesta"}`);
    iguales++;
    for (const f of t.filas) {
      const g = u.filas.find((x) => x.id === f.id);
      if (!g) console.log(`  falta la fila ${f.id} en ${t.pilar} ${t.planta}`);
      else if (f.aprovechamiento && g.aprovechamiento && Math.abs(g.aprovechamiento / f.aprovechamiento - 1) > 1e-9) (filas.get(f.id) ?? filas.set(f.id, []).get(f.id)!).push(g.aprovechamiento / f.aprovechamiento);
    }
  });
  console.log(`  acero longitudinal de los que tienen propuesta antes y ahora (suma de áreas): ${sa.toFixed(0)} → ${sb.toFixed(0)} cm² (${((sb / sa - 1) * 100).toFixed(0)} %)`);
  console.log(`  con el mismo armado, ${iguales} tramos; sus filas que cambian (ahora / antes, mínimo y máximo):`);
  for (const [id, r] of filas) console.log(`    ${id}: ${Math.min(...r).toFixed(3)} a ${Math.max(...r).toFixed(3)} (${r.length})`);
}
