/**
 * L1 · s05: a qué plano va cada nudo y qué queda en el diafragma, en plantas con forjados mixtos.
 *  1) faldón y losa horizontal unidos por el alero del faldón (el caso de las pruebas, de control);
 *  2) faldón y losa horizontal separados 2 m, unidos sólo por vigas;
 *  3) una losa horizontal con un hueco y, en el hueco, una cubierta a cuatro aguas (un lucernario);
 *  4) un faldón con un hueco (un patio);
 *  5) dos cubiertas a un agua separadas en la misma planta;
 *  6) un faldón en una planta intermedia, con los pilares que siguen hacia arriba: ¿qué pasa cuando
 *     el faldón sube casi tanto, o más, que la planta de encima?
 */
import type { Losa, ModeloFisico, Vec2 } from "../../../../src/compilador/fisico.ts";
import { alabeo, calc, comp, diag, errores, fmt, nucleo, OP, reacciones } from "./comun.ts";

await nucleo();
const H = 3;
const base = (extra: Partial<ModeloFisico>): ModeloFisico =>
  ({
    plantas: [{ id: "N1", altura: null }, { id: "N0", altura: H }],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }],
    secciones: [
      { id: "p", material: "H", forma: "rectangular", b: 0.3, h: 0.3 },
      { id: "v", material: "H", forma: "rectangular", b: 0.3, h: 0.5 },
    ],
    casos: [{ id: "G", pesoPropio: true }, { id: "Vx" }],
    cargas: [],
    ...extra,
  }) as ModeloFisico;
const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const pil = (pts: Vec2[], hasta = "N1", desde = "N0") => pts.map(([x, y], i) => ({ id: `P${i + 1}`, x, y, desde, hasta, seccion: "p" }));
const malla = (xs: number[], ys: number[]): Vec2[] => ys.flatMap((y) => xs.map((x): Vec2 => [x, y]));

function informe(nombre: string, f: ModeloFisico, extra?: (r: Extract<ReturnType<typeof comp>, { valido: true }>) => void) {
  const r = comp(f, OP);
  console.log(`\n— ${nombre}\n    ${r.valido ? "compila" : "NO compila"} · ${diag(r)}`);
  if (!r.valido) {
    console.log("    " + errores(r));
    return;
  }
  const m = r.modelo;
  const d = (m.restricciones ?? []).filter((x) => x.tipo === "diafragma");
  let al = 0;
  m.laminas?.forEach((_, i) => (al = Math.max(al, alabeo(m, i))));
  for (const x of d) {
    const zs = x.esclavos.map((n) => m.nudos[n]!.z);
    console.log(`    diafragma ${x.id}: ${x.esclavos.length} nudos, z de ${fmt(Math.min(...zs), 6)} a ${fmt(Math.max(...zs), 6)} (maestro en z = ${fmt(m.nudos[x.maestro]!.z, 3)})`);
  }
  if (!d.length) console.log("    sin diafragma");
  const res = calc(m);
  console.log(`    alabeo máx. ${al.toExponential(1)} m · cálculo ${res.valido ? "válido" : "NO válido: " + res.diagnosticos}${res.valido ? ` · ΣFz(G) = ${fmt(reacciones(m, res.casos[0]!)[2]!, 3)} kN` : ""}`);
  extra?.(r);
}

// 1) unidos
informe(
  "1) losa horizontal (x de 0 a 6) y faldón (x de 6 a 12, sube 30 %) unidos en x = 6",
  base({
    pilares: pil(malla([0, 6, 12], [0, 6])),
    losas: [
      { id: "Hz", planta: "N1", material: "H", espesor: 0.25, contorno: rect(-0.15, -0.15, 6, 6.15) },
      { id: "F", planta: "N1", material: "H", espesor: 0.25, contorno: rect(6, -0.15, 12.15, 6.15), plano: [{ x: 6, y: 0 }, { x: 12, y: 0, dz: 1.8 }] },
    ],
    cargas: [{ tipo: "puntual", id: "vx", caso: "Vx", planta: "N1", x: 12, y: 0, F: [100, 0, 0] }],
  }),
);

// 2) separados, con vigas
informe(
  "2) losa horizontal (x de 0 a 5) y faldón (x de 7 a 13, sube 30 % desde x = 7), separados 2 m y unidos por vigas VX",
  base({
    pilares: pil(malla([0, 5, 7, 13], [0, 6])),
    vigas: [0, 6].map((y, i) => ({ id: `VX${i}`, planta: "N1", puntos: [[0, y], [13, y]] as Vec2[], seccion: "v" })),
    losas: [
      { id: "Hz", planta: "N1", material: "H", espesor: 0.25, contorno: rect(-0.15, -0.15, 5.15, 6.15) },
      { id: "F", planta: "N1", material: "H", espesor: 0.25, contorno: rect(6.85, -0.15, 13.15, 6.15), plano: [{ x: 7, y: 0 }, { x: 13, y: 0, dz: 1.8 }] },
    ],
  }),
  (r) => {
    const m = r.modelo;
    const ns = new Map<number, number>();
    m.barras!.forEach((b, i) => r.mapeo.barras[i]!.pieza === "VX0" && b.nudos.forEach((n) => ns.set(n, m.nudos[n]!.x)));
    const l = [...ns].sort((a, b) => a[1] - b[1]).filter(([, x]) => x > 4.9 && x < 7.3);
    console.log("    nudos de VX0 entre las dos losas: " + l.map(([n, x]) => `x=${fmt(x, 2)} z=${fmt(m.nudos[n]!.z, 3)}`).join(" · "));
  },
);

// 3) lucernario a cuatro aguas en el hueco de una losa horizontal
{
  const c: Vec2 = [6, 6];
  const q: Vec2[] = [[4, 4], [8, 4], [8, 8], [4, 8]];
  const faldones: Losa[] = [0, 1, 2, 3].map((i) => ({
    id: `F${i + 1}`,
    planta: "N1",
    material: "H",
    espesor: 0.2,
    eje1: i % 2 === 0 ? 0 : 90,
    contorno: [q[i]!, q[(i + 1) % 4]!, c],
    plano: [{ x: q[i]![0], y: q[i]![1] }, { x: q[(i + 1) % 4]![0], y: q[(i + 1) % 4]![1] }, { x: 6, y: 6, dz: 0.6 }],
  }));
  informe(
    "3) losa horizontal de 12 × 12 con un hueco de 4 × 4 y, en el hueco, una pirámide (cuatro faldones al 30 % que arrancan del borde del hueco, en la cota de la planta)",
    base({
      pilares: pil(malla([0, 4, 8, 12], [0, 4, 8, 12])),
      losas: [{ id: "Hz", planta: "N1", material: "H", espesor: 0.25, contorno: rect(-0.15, -0.15, 12.15, 12.15), huecos: [q] }, ...faldones],
    }),
  );
}

// 4) faldón con un hueco
informe(
  "4) un faldón de 12 × 8 al 30 % con un hueco de 2 × 2 (un patio) y un pilar dentro del hueco",
  base({
    pilares: pil([...malla([0, 6, 12], [0, 8]), [5, 4]]),
    losas: [{ id: "F", planta: "N1", material: "H", espesor: 0.25, contorno: rect(-0.15, -0.15, 12.15, 8.15), huecos: [rect(4, 3, 6, 5)], plano: [{ x: 0, y: 0 }, { x: 12, y: 0, dz: 3.6 }] }],
  }),
  (r) => {
    const n = r.mapeo.nudosPilar["P7@N1"]!;
    console.log(`    el pilar del hueco (x = 5): cabeza en z = ${fmt(r.modelo.nudos[n]!.z, 3)} (el plano allí: ${fmt(3 + 0.3 * 5, 3)}; la planta: 3,000)`);
  },
);

// 5) dos a un agua separadas
informe(
  "5) dos cubiertas a un agua separadas en la misma planta (x de 0 a 5, sube 30 %; x de 8 a 13, baja 40 %)",
  base({
    pilares: pil(malla([0, 5, 8, 13], [0, 6])),
    losas: [
      { id: "F1", planta: "N1", material: "H", espesor: 0.25, contorno: rect(-0.15, -0.15, 5.15, 6.15), plano: [{ x: 0, y: 0 }, { x: 5, y: 0, dz: 1.5 }] },
      { id: "F2", planta: "N1", material: "H", espesor: 0.25, contorno: rect(7.85, -0.15, 13.15, 6.15), plano: [{ x: 13, y: 0 }, { x: 8, y: 0, dz: 2 }] },
    ],
  }),
  (r) => {
    for (const [k, n] of Object.entries(r.mapeo.nudosPilar)) if (k.endsWith("@N1") && ["P1", "P2", "P3", "P4"].includes(k.split("@")[0]!)) console.log(`    ${k}: z = ${fmt(r.modelo.nudos[n]!.z, 3)}`);
  },
);

// 6) planta intermedia
console.log("\n6) faldón en la planta intermedia N1 (cota 3), con los pilares hasta N2 (cota 6): la losa sube dz en x = 6");
for (const dz of [1.8, 2.7, 2.95, 3, 3.3]) {
  const p = dz / 6;
  if (p > 1) continue;
  const f = base({
    plantas: [{ id: "N2", altura: null }, { id: "N1", altura: 3 }, { id: "N0", altura: 3 }],
    pilares: pil(malla([0, 6], [0, 6]), "N2"),
    losas: [
      { id: "T", planta: "N2", material: "H", espesor: 0.25, contorno: rect(-0.15, -0.15, 6.15, 6.15) },
      { id: "F", planta: "N1", material: "H", espesor: 0.25, contorno: rect(-0.15, -0.15, 6.15, 6.15), plano: [{ x: 0, y: 0 }, { x: 6, y: 0, dz }] },
    ],
  });
  const r = comp(f, OP);
  let txt = `   dz = ${dz} (p = ${(100 * p).toFixed(0)} %): ${r.valido ? "compila" : "NO compila"} · ${diag(r)}`;
  if (r.valido) {
    const m = r.modelo;
    const [n1, n2] = [r.mapeo.nudosPilar["P2@N1"]!, r.mapeo.nudosPilar["P2@N2"]!];
    const tramo = m.barras!.findIndex((b) => b.nudos.includes(n1) && b.nudos.includes(n2));
    const b = m.barras![tramo]!;
    const [a, c] = [m.nudos[b.nudos[0]]!, m.nudos[b.nudos[1]]!];
    const [di, dj] = [b.offsets?.i ?? [0, 0, 0], b.offsets?.j ?? [0, 0, 0]];
    const flex = c.z + dj[2] - (a.z + di[2]);
    const res = calc(m);
    txt += `\n       P2 (x = 6): nudo en N1 a z = ${fmt(m.nudos[n1]!.z, 3)}, en N2 a z = ${fmt(m.nudos[n2]!.z, 3)}; tramo N1–N2: de z = ${fmt(a.z, 3)} a ${fmt(c.z, 3)}, offsets ${JSON.stringify(b.offsets ?? {})}, tramo flexible = ${fmt(flex, 3)} m · cálculo ${res.valido ? "válido" : "NO válido: " + res.diagnosticos.slice(0, 200)}`;
  } else txt += "\n       " + errores(r);
  console.log(txt);
}
