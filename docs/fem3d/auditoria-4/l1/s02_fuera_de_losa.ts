/**
 * L1 · s02: nudos que no son de ninguna losa en una planta con un faldón.
 *
 * Faldón a un agua de x = 0 (alero, dz = 0) a x = 6 (borde alto, dz = p·6), y = 0…10, sobre pilares en
 * x = 0 y 6. Las vigas VX siguen fuera de la losa, más allá del borde alto, hasta pilares en x = 6 + v
 * (una pérgola, un porche, un vuelo de vigas). ¿A qué cota van los nudos de fuera? ¿Hay algún aviso?
 */
import type { ModeloFisico, Vec2 } from "../../../../src/compilador/fisico.ts";
import { calc, comp, diag, errores, fmt, nucleo, OP, reacciones } from "./comun.ts";

await nucleo();
const H = 3;
const p = 0.3;

function modelo(v: number, o: { pilarFuera?: boolean; plano?: boolean; cargaFuera?: boolean } = {}): ModeloFisico {
  const ys = [0, 5, 10];
  const xs = [0, 6, ...(o.pilarFuera === false ? [] : [6 + v])];
  return {
    plantas: [{ id: "N1", altura: null }, { id: "N0", altura: H }],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }],
    secciones: [
      { id: "p", material: "H", forma: "rectangular", b: 0.3, h: 0.3 },
      { id: "v", material: "H", forma: "rectangular", b: 0.3, h: 0.5 },
    ],
    pilares: ys.flatMap((y, j) => xs.map((x, i) => ({ id: `P${j}${i}`, x, y, desde: "N0", hasta: "N1", seccion: "p" }))),
    vigas: [
      ...ys.map((y, i) => ({ id: `VX${i}`, planta: "N1", puntos: [[0, y], [6 + v, y]] as Vec2[], seccion: "v" })),
      ...[0, 6].map((x, i) => ({ id: `VY${i}`, planta: "N1", puntos: [[x, 0], [x, 10]] as Vec2[], seccion: "v" })),
    ],
    losas: [
      {
        id: "A",
        planta: "N1",
        material: "H",
        espesor: 0.25,
        contorno: [[-0.15, -0.15], [6.15, -0.15], [6.15, 10.15], [-0.15, 10.15]],
        ...(o.plano === false ? {} : { plano: [{ x: 0, y: 0 }, { x: 6, y: 0, dz: p * 6 }] }),
      },
    ],
    casos: [{ id: "G", pesoPropio: true }, { id: "Q" }],
    cargas: o.cargaFuera ? [{ tipo: "viga", id: "q", caso: "Q", viga: "VX1", ejes: "global", q: [0, 0, -10], desde: 6.5, hasta: 6 + v }] : [],
  } as ModeloFisico;
}

console.log("s02 · vigas que siguen fuera del faldón más allá de su borde alto (z del borde = 3 + 0,3·6,15 = 4,845)\n");
for (const v of [0.3, 1, 3]) {
  const r = comp(modelo(v), OP);
  console.log(`— las VX siguen ${v} m fuera, hasta un pilar: ${r.valido ? "compila" : "NO compila"} · ${diag(r)}`);
  if (!r.valido) {
    console.log("    " + errores(r));
    continue;
  }
  const m = r.modelo;
  // Los nudos de VX1 (y = 5), ordenados por x
  const ns = new Map<number, number>();
  m.barras!.forEach((b, i) => {
    if (r.mapeo.barras[i]!.pieza !== "VX1") return;
    for (const n of b.nudos) ns.set(n, m.nudos[n]!.x);
  });
  const lista = [...ns].sort((a, b) => a[1] - b[1]).filter(([, x]) => x > 5.5);
  console.log("    nudos de VX1 con x > 5,5: " + lista.map(([n, x]) => `x=${fmt(x, 2)} z=${fmt(m.nudos[n]!.z, 3)}`).join(" · "));
  // La barra más inclinada de las vigas
  let peor = 0;
  let cual = "";
  m.barras!.forEach((b, i) => {
    if (r.mapeo.barras[i]!.tipo !== "viga") return;
    const [a, c] = [m.nudos[b.nudos[0]]!, m.nudos[b.nudos[1]]!];
    const h = Math.hypot(c.x - a.x, c.y - a.y);
    const s = h > 1e-9 ? Math.abs(c.z - a.z) / h : Infinity;
    if (s > peor) [peor, cual] = [s, `${b.id}: de (${fmt(a.x, 2)}; ${fmt(a.y, 2)}; ${fmt(a.z, 3)}) a (${fmt(c.x, 2)}; ${fmt(c.y, 2)}; ${fmt(c.z, 3)})`];
  });
  console.log(`    barra de viga más inclinada: ${(100 * peor).toFixed(0)} % · ${cual}`);
  const pil = Object.entries(r.mapeo.nudosPilar)
    .filter(([k]) => k.endsWith("@N1") && k.startsWith("P1"))
    .map(([k, n]) => `${k} z=${fmt(m.nudos[n]!.z, 3)}`);
  console.log("    cabezas de los pilares de y = 5: " + pil.join(" · "));
  const res = calc(m);
  console.log(`    cálculo: ${res.valido ? "válido" : "NO válido: " + res.diagnosticos}${res.valido ? `, ΣFz(G) = ${fmt(reacciones(m, res.casos[0]!)[2]!, 2)} kN` : ""}`);
  console.log("    hipótesis LI: " + (r.hipotesis.find((h) => h.startsWith("Losas inclinadas")) ?? "").slice(0, 120) + "…");
}

console.log("\n— el mismo caso con la losa horizontal (control) y v = 3:");
{
  const r = comp(modelo(3, { plano: false }), OP);
  console.log(`    ${r.valido ? "compila" : "NO compila"} · ${diag(r)}`);
}
