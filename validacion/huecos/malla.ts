/**
 * Huecos de validación (`auditoria.md` §5, hueco 1; `auditoria-2.md` §5, hueco 2): el comprobador
 * independiente de la malla (`src/pruebas/conformidadMalla.ts`) sobre los modelos de prueba del
 * repositorio con varios juegos de opciones.
 *
 *   bun validacion/huecos/malla.ts [rápido]
 *
 * Da, por modelo y opciones, cuántas láminas y los defectos que encuentra (por tipo, con dónde).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import type { ModeloFisico, OpcionesCompilacion, Vec2 } from "../../src/compilador/fisico.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { defectosMalla } from "../../src/pruebas/conformidadMalla.ts";
import { cubierta, piramide } from "../../src/pruebas/cubiertas.ts";
import { azar, fisicoAleatorio } from "../../src/pruebas/fisicoAleatorio.ts";
import { edificioGeometria, FAMILIAS } from "../../src/pruebas/geometrias.ts";
import { conLosasAleatorias } from "../../src/pruebas/losasAleatorias.ts";
import { conMurosAleatorios } from "../../src/pruebas/murosAleatorios.ts";
import { rampa } from "../../src/pruebas/rampas.ts";
import { reticulaAleatoria } from "../../src/pruebas/reticulasAleatorias.ts";

await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
const rapido = process.argv.includes("rápido") || process.argv.includes("rapido");

/** El ruido de la metamórfica de C3 (menor que ε_snap en todo). */
function conRuido(f: ModeloFisico, s: number): ModeloFisico {
  const r = azar(5100 + s);
  const e = (q: Vec2): Vec2 => [q[0] + (2 * r() - 1) * 0.015, q[1] + (2 * r() - 1) * 0.015];
  return {
    ...f,
    pilares: f.pilares!.map((p) => {
      const [x, y] = e([p.x, p.y]);
      return { ...p, x, y };
    }),
    vigas: f.vigas!.map((v) => ({ ...v, puntos: v.puntos.map(e) })),
    losas: f.losas!.map((l) => ({ ...l, contorno: l.contorno.map(e) })),
    muros: f.muros!.map((w) => ({ ...w, puntos: w.puntos.map(e) })),
  };
}

/** La retícula al azar con muros, como en las auditorías (`validacion/au2/astillas.ts`). */
function reticulaConMuros(semilla: number): ModeloFisico {
  const f = reticulaAleatoria(semilla);
  const conVb = { ...f, secciones: [...f.secciones, { id: "vb", material: "HA", forma: "rectangular" as const, b: 0.3, h: 0.5 }], casos: [...f.casos, { id: "V" }] };
  return conMurosAleatorios(conVb, semilla);
}

const modelos: [string, () => ModeloFisico][] = [];
const VARIANTES: [string, object][] = [["", {}], ["-hueco", { hueco: true }], ["-giro", { giro: 23 }], ["-circ", { circulares: true }]];
for (const fam of FAMILIAS) for (const [n, v] of rapido ? VARIANTES.slice(0, 2) : VARIANTES) modelos.push([`G-${fam}${n}`, () => edificioGeometria(fam, v)]);
for (let s = 1; s <= (rapido ? 6 : 24); s++) modelos.push([`ret${s}`, () => reticulaAleatoria(s)], [`ret${s}-muros`, () => reticulaConMuros(s)]);
for (const s of [1, 2, 3, 5, 8]) {
  const f = () => conMurosAleatorios(conLosasAleatorias(fisicoAleatorio(s), s), s);
  modelos.push([`c3-${s}`, f], [`c3-${s}-ruido`, () => conRuido(f(), s)]);
}
modelos.push(["cubierta", () => cubierta()], ["piramide", () => piramide()], ["rampa", () => rampa()]);
for (const n of ["vivienda", "muestrario", "nucleo", "edificio", "viviendas", "ejemplo", "1022"]) {
  const ruta = join(import.meta.dirname, "..", "..", "validacion", "ejemplos", "app", `${n}.json`);
  modelos.push([`app-${n}`, () => JSON.parse(readFileSync(ruta, "utf8")).modelo]);
}
const soloLv1 = process.argv.includes("lv1");
const juegos: [string, OpcionesCompilacion][] = soloLv1
  ? [["lv1", { refinoEsquinas: false }]]
  : rapido
  ? [["defecto", {}], ["sin-rejilla", { rejilla: false }]]
  : [["defecto", {}], ["sin-rejilla", { rejilla: false }], ["lv1", { refinoEsquinas: false }], ["eje", { unionLosaViga: "eje" }], ["sin-tiras", { tirasBorde: false }], ["h05", { tamanoMalla: 0.5 }]];

function distSeg(p: readonly number[], a: readonly number[], b: readonly number[]): number {
  const ab = [b[0]! - a[0]!, b[1]! - a[1]!];
  const l2 = ab[0]! ** 2 + ab[1]! ** 2;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0]! - a[0]!) * ab[0]! + (p[1]! - a[1]!) * ab[1]!) / l2)) : 0;
  return Math.hypot(p[0]! - a[0]! - t * ab[0]!, p[1]! - a[1]! - t * ab[1]!);
}

let total = 0;
let conDefectos = 0;
for (const [nombre, hacer] of modelos)
  for (const [jn, op] of juegos) {
    let f: ModeloFisico;
    try {
      f = hacer();
    } catch (e) {
      console.log(`${nombre} · ${jn}: no se genera (${(e as Error).message.slice(0, 80)})`);
      continue;
    }
    const c = compilar(f, op);
    if (!c.valido) {
      console.log(`${nombre} · ${jn}: no compila (${c.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.codigo).join(", ")})`);
      continue;
    }
    total++;
    const d = defectosMalla(c.modelo, f, c.mapeo);
    const n = c.modelo.laminas?.length ?? 0;
    if (!d.length) {
      console.log(`${nombre} · ${jn}: ${n} láminas, sin defectos`);
      continue;
    }
    conDefectos++;
    // De un vacío, a qué distancia queda el ancho de viga más cercano (lo que tendría que cubrirlo)
    const vacios = d.filter((x) => x.tipo === "vacio");
    let hueco = 0;
    for (const x of vacios) {
      let m = Infinity;
      for (const a of c.mapeo.anchos ?? []) for (let i = 0; i < a.poligono.length; i++) m = Math.min(m, distSeg(x.donde, a.poligono[i]!, a.poligono[(i + 1) % a.poligono.length]!));
      hueco = Math.max(hueco, m);
    }
    const por = new Map<string, number>();
    for (const x of d) por.set(x.tipo, (por.get(x.tipo) ?? 0) + 1);
    console.log(`${nombre} · ${jn}: ${n} láminas, ${[...por].map(([t, k]) => `${t} ${k}`).join(", ")}; primero en (${d[0]!.donde.map((x) => x.toFixed(4)).join(", ")})${vacios.length ? `; el ancho de viga más cercano a un vacío, a ≤ ${(1000 * hueco).toFixed(1)} mm` : ""}`);
  }
console.log(`\n${total} mallas comprobadas, ${conDefectos} con algún defecto`);
