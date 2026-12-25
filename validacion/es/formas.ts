/**
 * Fase ES1 (`docs/fem3d/escaleras.md` §7, criterio 3): la viga quebrada del programa frente a la misma escalera
 * en la malla, con la llegada que desliza, en cada forma y con cada apoyo del rellano.
 *
 *   bun validacion/es/formas.ts > validacion/es/out_formas.txt
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import { calcularEscalera, tiroSujeta } from "../../src/compilador/escaleras.ts";
import type { ApoyoLineal, CargaFisica, Escalera, Losa, ModeloFisico, Vec2 } from "../../src/compilador/fisico.ts";
import { plantaEscalera } from "../../src/compilador/plantaEscalera.ts";
import { estacionesViga, momento } from "../../src/compilador/vigaQuebrada.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";

const T = 0.16;
const suma = (v: readonly number[]) => v.reduce((a, b) => a + b, 0);
const base: Escalera = {
  id: "E", desde: "B", hasta: "A", forma: "U", inicio: [0, 0], direccion: 0, giro: "izquierda", ancho: 1.1, ojo: 0.2, huella: 0.28, tabicas: [9, 9],
  canto: T, material: "H", rellano: { en: "fondo", apoyo: "murete", espesor: 0.12, material: "H" }, solado: 0.5, uso: 3,
};
const en = (x: "fondo" | "arranque" | "lados") => ({ ...base.rellano!, en: x }) as Escalera["rellano"];
const CASOS: [string, Escalera][] = [
  ["U, fondo", base],
  ["U, arranque", { ...base, rellano: en("arranque") }],
  ["U, lados", { ...base, rellano: en("lados") }],
  ["L, fondo", { ...base, forma: "L" }],
  ["recta con rellano, fondo", { ...base, forma: "recta" }],
  ["recta con rellano, arranque", { ...base, forma: "recta", rellano: en("arranque") }],
  ["recta con rellano, lados", { ...base, forma: "recta", rellano: en("lados") }],
  ["recta con rellano al aire", (({ rellano: _, ...e }) => ({ ...e, forma: "recta" }))(base) as Escalera],
];
const medio = (a: Vec2, b: Vec2): Vec2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** Lo que da la viga del programa y lo que da la malla de una misma cosa. */
export interface Comparacion {
  caso: string;
  que: string;
  viga: number;
  malla: number;
}

/** Con el núcleo ya iniciado. `sujeta`: los dos forjados, sin deslizar. `deArriba` recoge el momento de arriba junto al rellano. */
export function compararFormas(sujeta = false, deArriba: Comparacion[] = []): Comparacion[] {
  const salida: Comparacion[] = [];
  for (const [nombre, e] of CASOS) {
    const suelo = (id: string, planta: string): Losa => ({ id, planta, material: "H", espesor: 0.2, contorno: [[-9, -9], [9, -9], [9, 9], [-9, 9]] });
    const m0 = { plantas: [{ id: "A", altura: null }, { id: "R", altura: 1.5, tipo: "escalon" }, { id: "B", altura: 1.5 }], materiales: [{ id: "H", tipo: "hormigon", fck: 25 }], secciones: [], pilares: [], casos: [{ id: "G", pesoPropio: true }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }] } as unknown as ModeloFisico;
    const r = calcularEscalera({ ...m0, losas: [suelo("a", "A"), suelo("b", "B")] }, e);
    if (!r.ok) throw new Error(r.problemas.map((p) => p.mensaje).join("\n"));
    const x = r.valor;
    const p = x.pisos[0]!;
    const px = plantaEscalera(e);
    const todos = p.franjas.flatMap((g) => g.apoyos.map((a, i) => ({ ...a, franja: g.id, R: suma(g.reacciones.map((y) => y[i]!)) * g.ancho }))).filter((a) => a.tipo !== "otra");
    const [abajo, arriba] = [todos.find((a) => a.tipo === "abajo")!, todos.find((a) => a.tipo === "arriba")!];
    // Los tramos llegan al rellano por su lado más cercano
    const centro = medio(px.rellanos[0]![0]!, px.rellanos[0]![2]!);
    const pie = (t: Vec2[], a: Vec2): Vec2 => {
      const ms = t.map((q, i) => medio(q, t[(i + 1) % 4]!)).filter((q) => Math.hypot(q[0] - a[0], q[1] - a[1]) > 1.5);
      return ms.sort((u, v) => Math.hypot(u[0] - centro[0], u[1] - centro[1]) - Math.hypot(v[0] - centro[0], v[1] - centro[1]))[0]!;
    };
    const [ma, mb] = [medio(...abajo.linea), medio(...arriba.linea)];
    const [ra, rb] = [pie(px.tramos[0]!, ma), pie(px.tramos[1]!, mb)];
    const pt = (q: Vec2, planta?: string) => ({ x: q[0], y: q[1], ...(planta ? { planta } : {}) });
    const losas: Losa[] = [
      { id: "T1", planta: "R", material: "H", espesor: T, contorno: px.tramos[0]!, plano: [pt(ra), pt(ma, "B")] },
      { id: "M", planta: "R", material: "H", espesor: T, contorno: px.rellanos[0]! },
      { id: "T2", planta: "A", material: "H", espesor: T, contorno: px.tramos[1]!, eje1: e.forma === "L" ? 90 : 0, plano: [pt(mb), pt(rb, "R")] },
    ];
    const kMalla = Math.hypot(1, 1.5 / 2.24);
    const area = (q: Vec2[]) => Math.abs(q.reduce((s, a, i) => s + a[0] * q[(i + 1) % 4]![1] - q[(i + 1) % 4]![0] * a[1], 0)) / 2;
    const qt = suma(p.franjas[0]!.viga.trozos[0]!.q);
    const qm = (suma(p.total) - qt * (area(px.tramos[0]!) + area(px.tramos[1]!))) / area(px.rellanos[0]!);
    const sup = (losa: string, planta: string, q: number, plano: boolean): CargaFisica => ({ tipo: "superficie", id: `c${losa}`, caso: "G", planta, losa, q: [0, 0, -q], ...(plano ? { medida: "proyeccion" as const } : {}) });
    const uz = [false, false, true, false, false, false] as unknown as ApoyoLineal["coartados"];
    const fijo = [true, true, true, false, false, false] as unknown as ApoyoLineal["coartados"];
    const apoyos: ApoyoLineal[] = [
      { id: "abajo", planta: "B", puntos: abajo.linea, coartados: fijo },
      // La llegada desliza a lo largo de su tramo
      { id: "arriba", planta: "A", puntos: arriba.linea, coartados: (sujeta ? fijo : e.forma === "L" ? [true, false, true, false, false, false] : [false, true, true, false, false, false]) as unknown as ApoyoLineal["coartados"] },
      ...todos.filter((a) => a.tipo === "rellano" || a.tipo === "lado").map((a, i): ApoyoLineal => ({ id: `r${i}`, planta: "R", puntos: a.linea, coartados: uz })),
    ];
    const malla: ModeloFisico = { ...m0, plantas: m0.plantas.map((y) => ({ ...y, tipo: "planta", diafragma: "ninguno" })), losas, apoyosLineales: apoyos, cargas: [sup("T1", "R", qt - 25 * T * kMalla, true), sup("M", "R", qm - 25 * T, false), sup("T2", "A", qt - 25 * T * kMalla, true)] };
    const c = compilar(malla, { tamanoMalla: 0.15 });
    if (!c.valido) throw new Error(`${nombre}: ${c.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.mensaje).join("\n")}`);
    const res = calcular(c.modelo);
    if (!res.valido) throw new Error(res.diagnosticos.map((d) => d.mensaje).join("\n"));
    const q = new Consultas(malla, c, res.casos, { tamanoMalla: 0.15 }, res.modal);
    const R = (id: string) => {
      const y = q.reacciones(id);
      return y.valido ? (y.valor as unknown as { resultante: ArrayLike<number> }).resultante[2]! : NaN;
    };
    const rel = todos.filter((a) => a.tipo === "rellano" || a.tipo === "lado");
    const relMalla = suma(rel.map((_, i) => R(`r${i}`)));
    const M = (losa: string, dir: 1 | 2, cara: "inferior" | "superior") => {
      const fr = q.franjas(losa);
      if (!fr.valido) return NaN;
      const por = new Map<number, number[]>();
      for (const y of fr.valor.filter((y) => y.direccion === dir)) {
        const a = q.armadoFranja(y.id, [[1, 0]]);
        if (!a.valido) continue;
        a.valor.forEach((z, i) => (por.get(i) ?? por.set(i, []).get(i)!).push(Math.abs((z as unknown as Record<string, number>)[cara] ?? 0)));
      }
      return Math.max(0, ...[...por.values()].map((v) => suma(v) / v.length));
    };
    const Mviga = (g: (typeof p.franjas)[number]) => Math.max(...estacionesViga(g.viga, 0.02).map((s) => suma([0, 1, 2].map((k) => momento(g.viga, k, s)))));
    const [g1, g2] = [p.franjas[0]!, p.franjas[1]];
    if (sujeta) {
      // Lo que tira la llegada, a lo largo de su tramo, frente a la celosía de los dos tramos (`tiroSujeta`)
      const y = q.reacciones("arriba");
      const H = y.valido ? Math.abs((y.valor as unknown as { resultante: ArrayLike<number> }).resultante[e.forma === "L" ? 1 : 0]!) : NaN;
      salida.push({ caso: nombre, que: "tiro horizontal, kN", viga: suma(tiroSujeta(p)), malla: H });
      salida.push({ caso: nombre, que: "momento, el mayor", viga: Mviga(g1), malla: Math.max(M("T1", 1, "inferior"), M("T2", 1, "inferior"), M("M", 1, "inferior")) });
      salida.push({ caso: nombre, que: "momento de arriba, tramo", viga: suma(p.franjas[0]!.viga.trozos[0]!.q) * 2.24 ** 2 / 8, malla: Math.max(M("T1", 1, "superior"), M("T2", 1, "superior")) });
      continue;
    }
    const fila = (que: string, viga: number, malla: number) => salida.push({ caso: nombre, que, viga, malla });
    fila("arranque, kN", abajo.R, R("abajo"));
    fila("llegada, kN", arriba.R, R("arriba"));
    if (rel.length) fila("rellano, kN", suma(rel.map((a) => a.R)), relMalla);
    if (g2?.id === "2") {
      fila("momento del tramo 1", Mviga(g1), M("T1", 1, "inferior"));
      fila("momento del tramo 2", Mviga(g2), M("T2", 1, "inferior"));
    } else fila("momento, el mayor", Mviga(g1), Math.max(M("T1", 1, "inferior"), M("T2", 1, "inferior"), M("M", 1, "inferior")));
    // En la L y entre lados, el rellano sujeta los tramos sin que la viga lo vea: q·R²/8 (`src/comprobaciones/escaleras.ts`)
    if (e.forma === "L" || e.rellano?.en === "lados") deArriba.push({ caso: nombre, que: "momento de arriba en el rellano", viga: (suma(p.franjas[0]!.viga.trozos[0]!.q) * 2.24 ** 2) / 8, malla: Math.max(M("T1", 1, "superior"), M("T2", 1, "superior")) });
    const gr = p.franjas.find((g) => g.id === "rellano");
    if (gr) fila("momento del rellano, a través", Mviga(gr), M("M", 2, "inferior"));
  }
  return salida;
}

if (import.meta.main) {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
  console.log("Escaleras de 9 + 9 tabicas que suben 3,00 m, de 1,10 de ancho y losa de 16 cm. G + Q. kN y kN·m por metro de ancho.");
  console.log("Viga: lo que da el programa. Malla: láminas con h = 0,15; el momento, el mayor de cada tramo, medio en su ancho.");
  const escribir = (xs: readonly Comparacion[]) => {
    let caso = "";
    for (const x of xs) {
      if (x.caso !== caso) console.log(`\n${(caso = x.caso)}`);
      const f = (y: number) => y.toFixed(1).padStart(6);
      console.log(`  ${x.que.padEnd(32)} viga ${f(x.viga)}   malla ${f(x.malla)}   ${x.malla > 1 ? `${f(100 * (x.viga / x.malla - 1))} %` : ""}`);
    }
  };
  const deArriba: Comparacion[] = [];
  escribir(compararFormas(false, deArriba));
  console.log("\n\nEl momento de arriba donde el tramo llega a un rellano que lo sujeta (kN·m por metro): lo que se le pide.");
  escribir(deArriba);
  console.log("\n\nSi los dos forjados la sujetasen: lo que se supone que tira la llegada y lo que tira en la malla, y el momento.");
  escribir(compararFormas(true));
}
