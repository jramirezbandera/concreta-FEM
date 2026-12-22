/**
 * D1 a D4 (docs/fem3d/decisiones-por-confirmar.md §1): lo que cambia en las referencias congeladas con
 * las reglas de armado de la NCSE-02 (art. 4.5), el cortante con cercos de las losas con tracción y los
 * cercos del centro de las vigas.
 *
 *   bun validacion/co/cambiosSismo.ts [commit] > validacion/co/out_cambiosSismo.txt
 *
 * Compara los fixtures del commit (HEAD por defecto) con los de ahora, pieza a pieza: el armado, si
 * cumple, las filas nuevas y las que cambian de estado o de aprovechamiento (> 1e-9).
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const RAIZ = join(import.meta.dirname, "..", "..");
const commit = process.argv[2] ?? "HEAD";
type Fila = { id: string; aprovechamiento: number | null; estado: string };
type Pieza = Record<string, unknown> & { filas?: Fila[]; cumple?: boolean };

/** Las piezas de una referencia: todo objeto con sus filas, con su nombre. */
function piezas(x: unknown, donde: string, r = new Map<string, Pieza>()): Map<string, Pieza> {
  if (Array.isArray(x)) x.forEach((y, i) => piezas(y, `${donde}/${i}`, r));
  else if (x && typeof x === "object") {
    const o = x as Pieza;
    if (Array.isArray(o.filas)) {
      const id = ["pilar", "viga", "losa", "muro", "planta", "vano"].flatMap((k) => (typeof o[k] === "string" || typeof o[k] === "number" ? [String(o[k])] : [])).join("/");
      r.set(id ? `${donde.split("/")[0]} ${id}` : donde, o);
    } else for (const [k, y] of Object.entries(o)) piezas(y, donde ? `${donde}/${k}` : k, r);
  }
  return r;
}

for (const f of ["co1", "co2", "co3", "co4", "co5", "li5", "mu3", "mu4"]) {
  const ruta = `src/comprobaciones/__fixtures__/congelado-${f}.json`;
  const a = piezas(JSON.parse(execFileSync("git", ["show", `${commit}:${ruta}`], { cwd: RAIZ, maxBuffer: 1 << 28 }).toString()), "");
  const b = piezas(JSON.parse(readFileSync(join(RAIZ, ruta), "utf8")), "");
  let [armado, cumple, nuevas, cambian] = [0, 0, 0, 0];
  const lineas: string[] = [];
  for (const [id, y] of b) {
    const x = a.get(id);
    if (!x) {
      lineas.push(`  ${id}: pieza nueva en la referencia`);
      continue;
    }
    const { filas: fx, ...rx } = x;
    const { filas: fy, ...ry } = y;
    const textos = JSON.stringify(rx) !== JSON.stringify(ry);
    if (textos) armado++;
    if (x.cumple !== y.cumple) cumple++;
    // Un mismo id puede salir varias veces (por grupo de estaciones): se cuenta su vez
    const conVez = (fs: Fila[]) => {
      const n = new Map<string, number>();
      return fs.map((q) => {
        const k = n.get(q.id) ?? 0;
        n.set(q.id, k + 1);
        return { ...q, id: k ? `${q.id}#${k}` : q.id };
      });
    };
    const antes = new Map(conVez(fx!).map((q) => [q.id, q]));
    const ahora = conVez(fy!);
    const n = ahora.filter((q) => !antes.has(q.id));
    const c = ahora.filter((q) => antes.has(q.id) && (antes.get(q.id)!.estado !== q.estado || Math.abs((antes.get(q.id)!.aprovechamiento ?? 0) - (q.aprovechamiento ?? 0)) > 1e-9));
    nuevas += n.length;
    cambian += c.length;
    if (textos) lineas.push(`  ${id}: ${String(x.texto ?? "")} (${x.cumple ? "cumple" : "no cumple"})  →  ${String(y.texto ?? "sin propuesta")} (${y.cumple ? "cumple" : "no cumple"})`);
    else if (c.length) lineas.push(`  ${id}: ${c.map((q) => `${q.id} ${antes.get(q.id)!.aprovechamiento?.toFixed(4)} → ${q.aprovechamiento?.toFixed(4)}`).join(", ")}`);
  }
  console.log(`${f}: ${b.size} piezas; cambian de armado o de pendientes ${armado}, de cumplir ${cumple}; filas nuevas ${nuevas}, con otro valor ${cambian}`);
  for (const l of lineas) console.log(l);
}
