/**
 * Los módulos de Concreta de la release 261226.0 (docs/fem3d/comprobaciones.md §8.71): qué cambia en las
 * referencias congeladas al regenerarlas a sabiendas. De cada una: las piezas que pasan a cumplir o dejan de
 * hacerlo, lo que se propone distinto, y por comprobación cuántas suben, bajan, aparecen o desaparecen.
 *
 *   bun validacion/co/cambiosRefijado.ts <carpeta con las de antes: co1.json…> > validacion/co/out_cambiosRefijado.txt
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const FIXTURES = join(import.meta.dirname, "..", "..", "src", "comprobaciones", "__fixtures__");
const TITULOS: Record<string, string> = { co1: "los pilares", co2: "las vigas", co3: "las losas", co4: "el punzonamiento", co5: "las zapatas", ep1: "los encepados", ep4: "los encepados corridos", mu4: "las zapatas corridas", zt2: "la cimentación en el cálculo", ae: "el acero", li5: "las losas inclinadas" };

type J = null | boolean | number | string | J[] | { [k: string]: J };
const esObjeto = (x: J | undefined): x is { [k: string]: J } => typeof x === "object" && x !== null && !Array.isArray(x);
/** Los nombres con los que se empareja un elemento de una lista. */
const NOMBRES = ["id", "pilar", "viga", "losa", "muro", "encepado", "combinada", "planta", "indice", "seccion", "armadura", "refuerzos", "tramo"];
/** Lo que es armado o medidas: se compara entero. */
const PROPUESTA = /^(armado|zapata|encepado|micropilote|viga|texto|b|h|propuesta|refuerzos|cercos|base)$/;

interface Fila { id: string; u: number | null; estado?: J }
const filaDe = (x: J): Fila | null => {
  if (Array.isArray(x) && typeof x[0] === "string" && x.slice(1).some((y) => typeof y === "number" || y === null)) return { id: x[0], u: x.find((y) => typeof y === "number") as number | undefined ?? null };
  if (esObjeto(x) && typeof x["id"] === "string" && ("aprovechamiento" in x || "u" in x)) return { id: x["id"], u: (x["aprovechamiento"] ?? x["u"]) as number | null, estado: x["estado"]! };
  return null;
};

const cuenta = new Map<string, { sube: number; baja: number; nueva: number; falta: number; igual: number; max: number; min: number; ej: string }>();
const lineas: string[] = [];
const corto = (x: J | undefined) => { const t = JSON.stringify(x) ?? "—"; return t.length > 260 ? `${t.slice(0, 257)}…` : t; };
const suma = (id: string, a: number | null | undefined, b: number | null | undefined, donde: string) => {
  const k = id.replace(/\d+/g, "#");
  const c = cuenta.get(k) ?? { sube: 0, baja: 0, nueva: 0, falta: 0, igual: 0, max: 0, min: 0, ej: "" };
  cuenta.set(k, c);
  if (a === undefined) return void c.nueva++;
  if (b === undefined) return void c.falta++;
  const [p, q] = [a ?? Infinity, b ?? Infinity];
  if (p === q || Math.abs(p - q) <= 1e-6 * Math.max(1, Math.abs(p))) return void c.igual++;
  const d = q - p;
  if (d > 0) c.sube++;
  else c.baja++;
  if (d > c.max) [c.max, c.ej] = [d, `${donde} ${p.toFixed(3)} → ${q.toFixed(3)}`];
  if (d < c.min) c.min = d;
};
function comparar(a: J | undefined, b: J | undefined, donde: string): void {
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.concat(b).length && a.concat(b).every((x) => filaDe(x))) {
      const grupo = (l: J[]) => { const m = new Map<string, Fila[]>(); for (const x of l) { const f = filaDe(x)!; m.set(f.id, [...(m.get(f.id) ?? []), f]); } return m; };
      const [ga, gb] = [grupo(a), grupo(b)];
      for (const id of new Set([...ga.keys(), ...gb.keys()])) {
        const [la, lb] = [ga.get(id) ?? [], gb.get(id) ?? []];
        for (let i = 0; i < Math.max(la.length, lb.length); i++) suma(id, la[i]?.u, lb[i]?.u, donde);
      }
      return;
    }
    const clave = (x: J, i: number) => (esObjeto(x) && NOMBRES.some((n) => n in x) ? NOMBRES.filter((n) => n in x && typeof x[n] !== "object").map((n) => String(x[n])).join("@") : String(i));
    const mb = new Map(b.map((x, i) => [clave(x, i), x]));
    const ma = new Map(a.map((x, i) => [clave(x, i), x]));
    for (const [k, x] of ma) if (mb.has(k)) comparar(x, mb.get(k), `${donde}/${k}`); else lineas.push(`  ${donde}/${k}: ya no está`);
    for (const k of mb.keys()) if (!ma.has(k)) lineas.push(`  ${donde}/${k}: nuevo`);
    return;
  }
  if (esObjeto(a) && esObjeto(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const [x, y] = [a[k], b[k]];
      if (JSON.stringify(x) === JSON.stringify(y)) { if (Array.isArray(x)) comparar(x, y, donde); continue; }
      if (k === "cumple" || k === "resumen" || k.startsWith("resumen")) lineas.push(`  ${donde}: ${k} ${corto(x)} → ${corto(y)}`);
      else if (PROPUESTA.test(k)) lineas.push(`  ${donde}: ${k} ${corto(x)} → ${corto(y)}`);
      else comparar(x, y, /^\d|^[A-Z]/.test(k) || esObjeto(x) ? `${donde}/${k}` : donde);
    }
  }
}

for (const [k, titulo] of Object.entries(TITULOS)) {
  const [a, b] = [join(process.argv[2]!, `${k}.json`), join(FIXTURES, `congelado-${k}.json`)].map((r) => JSON.parse(readFileSync(r, "utf8")) as { [m: string]: J }) as [{ [m: string]: J }, { [m: string]: J }];
  console.log(`\n== ${k.toUpperCase()}, ${titulo}`);
  cuenta.clear();
  for (const m of Object.keys(b)) {
    lineas.length = 0;
    comparar(a[m], b[m], m);
    for (const l of [...new Set(lineas)]) console.log(l);
  }
  for (const [id, c] of [...cuenta].sort((x, y) => (x[0] < y[0] ? -1 : 1)))
    if (c.sube + c.baja + c.nueva + c.falta) console.log(`  · ${id}: suben ${c.sube} (hasta +${c.max.toFixed(3)}${c.ej ? `, ${c.ej}` : ""}), bajan ${c.baja} (hasta ${c.min.toFixed(3)}), nuevas ${c.nueva}, ya no están ${c.falta}, iguales ${c.igual}`);
}
