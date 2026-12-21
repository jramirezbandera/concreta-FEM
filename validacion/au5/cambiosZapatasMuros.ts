/**
 * Auditoría 5, R5: lo que cambia en las referencias congeladas de las zapatas (CO5, MU4) y los muros
 * (MU3) frente a las del commit dado: los armados, los veredictos y las filas que ya estaban. Las
 * filas nuevas de F19 (`deslizamiento-giro`) y F29 (`atado/horquillas`) se cuentan aparte.
 *
 *   bun validacion/au5/cambiosZapatasMuros.ts [commit]     por defecto, HEAD
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const FICHEROS = ["congelado-co5.json", "congelado-mu3.json", "congelado-mu4.json"].map((f) => `src/comprobaciones/__fixtures__/${f}`);
const commit = process.argv[2] ?? "HEAD";
const NUEVAS = /(deslizamiento-giro|atado\/horquillas)$/;

type J = unknown;
const esFila = (x: J): x is { id: string; aprovechamiento?: number; estado?: string } => !!x && typeof x === "object" && typeof (x as { id?: unknown }).id === "string";

/** Las diferencias entre dos JSON, con las filas emparejadas por su id. */
function diferencias(a: J, b: J, ruta: string, out: string[], nuevas: { n: number; fallan: string[] }): void {
  if (Array.isArray(a) && Array.isArray(b) && (a.some(esFila) || b.some(esFila))) {
    // Las filas, emparejadas por su id y su orden de aparición (un id sale una vez por grupo)
    const clave = (xs: J[]) => {
      const n = new Map<string, number>();
      return xs.filter(esFila).map((x) => {
        const k = (n.get(x.id) ?? 0) + 1;
        n.set(x.id, k);
        return [`${x.id}#${k}`, x] as const;
      });
    };
    const deA = new Map(clave(a));
    const deB = new Map(clave(b));
    for (const [k, x] of deB) {
      const y = deA.get(k);
      if (!y) {
        if (NUEVAS.test(x.id)) {
          nuevas.n++;
          if (x.estado === "fail") nuevas.fallan.push(`${ruta}/${x.id} ${x.aprovechamiento?.toFixed(3)}`);
        } else out.push(`${ruta}: fila nueva ${k}`);
      } else diferencias(y, x, `${ruta}/${k}`, out, nuevas);
    }
    for (const k of deA.keys()) if (!deB.has(k)) out.push(`${ruta}: desaparece ${k}`);
    return;
  }
  if (a && b && typeof a === "object" && typeof b === "object") {
    const ks = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of ks) diferencias((a as Record<string, J>)[k], (b as Record<string, J>)[k], `${ruta}.${k}`, out, nuevas);
    return;
  }
  if (typeof a === "number" && typeof b === "number" && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a))) return;
  if (JSON.stringify(a) !== JSON.stringify(b)) out.push(`${ruta}: ${JSON.stringify(a)} → ${JSON.stringify(b)}`);
}

for (const f of FICHEROS) {
  const antes = JSON.parse(execFileSync("git", ["show", `${commit}:${f}`], { maxBuffer: 1 << 28 }).toString()) as Record<string, J>;
  const ahora = JSON.parse(readFileSync(f, "utf8")) as Record<string, J>;
  console.log(`\n# ${f.split("/").at(-1)}`);
  for (const m of Object.keys(ahora)) {
    const out: string[] = [];
    const nuevas = { n: 0, fallan: [] as string[] };
    diferencias(antes[m], ahora[m], m, out, nuevas);
    console.log(`## ${m}: ${nuevas.n} filas nuevas de giro u horquillas (${nuevas.fallan.length} fallan); ${out.length} cambios en lo demás`);
    for (const l of nuevas.fallan.slice(0, 8)) console.log(`  falla ${l}`);
    for (const l of out.slice(0, 20)) console.log(`  ${l}`);
    if (out.length > 20) console.log(`  … y ${out.length - 20} más`);
  }
}
