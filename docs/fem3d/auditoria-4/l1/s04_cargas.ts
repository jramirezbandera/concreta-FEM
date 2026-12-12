/**
 * L1 · s04: la resultante de cada caso y su punto de aplicación, frente a la cuenta a mano.
 *
 * Cubierta a un agua: losa de 8,3 × 10,3 (x de −0,15 a 8,15; y de −0,15 a 10,15) que sube según +x con
 * pendiente p desde x = 0; pilares en x = 0, 4, 8 e y = 0, 5, 10; vigas VX (según la pendiente) y VY
 * (horizontales). Un caso por carga. La resultante se lee de las REACCIONES del cálculo (no de
 * `resultanteAnalitica`): [Fz, Mx, My] respecto al origen.
 */
import type { CargaFisica, ModeloFisico, Vec2 } from "../../../../src/compilador/fisico.ts";
import { calc, comp, diag, errores, fmt, nucleo, OP, reacciones, type Valido } from "./comun.ts";

await nucleo();
const e = 0.15;
const H = 3;
const [Lx, Ly] = [8, 10];
const A = (Lx + 2 * e) * (Ly + 2 * e);

const CASOS = ["G", "CMr", "Qp", "Wv", "Z", "LIN", "LINH", "BOR", "VG", "VL", "VP", "PU", "PIL"] as const;

function modelo(p: number, vigas = true): ModeloFisico {
  const xs = [0, 4, 8];
  const ys = [0, 5, 10];
  const cargas: CargaFisica[] = [
    { tipo: "superficie", id: "cmr", caso: "CMr", planta: "N1", losa: "A", q: [0, 0, -1.5] },
    { tipo: "superficie", id: "qp", caso: "Qp", planta: "N1", losa: "A", q: [0, 0, -1.5] },
    { tipo: "superficie", id: "wv", caso: "Wv", planta: "N1", losa: "A", q: [0, 0, -1.5] },
    { tipo: "superficie", id: "z", caso: "Z", planta: "N1", q: [0, 0, -1.5], zona: [[2, 1], [5, 1], [5, 4], [2, 4]] },
    { tipo: "lineal", id: "lin", caso: "LIN", planta: "N1", puntos: [[1, 2.5], [7, 2.5]], q: [0, 0, -2] },
    { tipo: "lineal", id: "linh", caso: "LINH", planta: "N1", puntos: [[2, 1], [2, 9]], q: [0, 0, -2] },
    { tipo: "borde", id: "bor", caso: "BOR", losa: "A", q: [0, 0, -3] },
    { tipo: "puntual", id: "pu", caso: "PU", planta: "N1", x: 2.5, y: 7.5, F: [0, 0, -50] },
    { tipo: "pilar", id: "pil", caso: "PIL", pilar: "P22", ejes: "global", q: [1, 0, 0], desde: 0, hasta: 1.5 },
    ...(vigas
      ? ([
          { tipo: "viga", id: "vg", caso: "VG", viga: "VX1", ejes: "global", q: [0, 0, -10] },
          { tipo: "viga", id: "vl", caso: "VL", viga: "VX1", ejes: "local", q: [0, 0, -10] },
          { tipo: "viga", id: "vp", caso: "VP", viga: "VX1", ejes: "global", q: [0, 0, -5], qb: [0, 0, -15], desde: 2, hasta: 5 },
        ] as CargaFisica[])
      : []),
  ];
  return {
    plantas: [{ id: "N1", altura: null }, { id: "N0", altura: H }],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }],
    secciones: [
      { id: "p", material: "H", forma: "rectangular", b: 0.3, h: 0.3 },
      { id: "v", material: "H", forma: "rectangular", b: 0.3, h: 0.5 },
    ],
    pilares: ys.flatMap((y, j) => xs.map((x, i) => ({ id: `P${j}${i}`, x, y, desde: "N0", hasta: "N1", seccion: "p" }))),
    ...(vigas
      ? {
          vigas: [
            ...ys.map((y, i) => ({ id: `VX${i}`, planta: "N1", puntos: [[0, y], [Lx, y]] as Vec2[], seccion: "v" })),
            ...xs.map((x, i) => ({ id: `VY${i}`, planta: "N1", puntos: [[x, 0], [x, Ly]] as Vec2[], seccion: "v" })),
          ],
        }
      : {}),
    losas: [{ id: "A", planta: "N1", material: "H", espesor: 0.25, contorno: [[-e, -e], [Lx + e, -e], [Lx + e, Ly + e], [-e, Ly + e]], ...(p ? { plano: [{ x: 0, y: 0 }, { x: Lx, y: 0, dz: p * Lx }] } : {}) }],
    casos: CASOS.map((id) => ({ id, ...(id === "G" ? { pesoPropio: true } : {}), ...(id === "Qp" ? { accion: { tipo: "Q", psi: "uso-A" } } : id === "Wv" ? { accion: { tipo: "W", psi: "viento" } } : {}) })),
    cargas: cargas.filter((c) => vigas || !["VG", "VL", "VP"].includes(c.caso)),
  } as ModeloFisico;
}

function resultantes(r: Valido): Map<string, number[]> {
  const res = calc(r.modelo);
  if (!res.valido) throw new Error(res.diagnosticos);
  return new Map(r.modelo.casos.map((c, i) => [c.id, reacciones(r.modelo, res.casos[i]!).map((v) => -v)]));
}

for (const p of [0.3, 1]) {
  const cos = 1 / Math.hypot(1, p);
  const r = comp(modelo(p), OP);
  const r0 = comp(modelo(0), OP);
  console.log(`\n=== p = ${p} (cos θ = ${cos.toFixed(4)}; 1/cos = ${(1 / cos).toFixed(4)}) · ${r.valido ? "compila" : "NO compila"} · ${diag(r)}`);
  if (!r.valido || !r0.valido) {
    console.log(errores(r));
    continue;
  }
  const [R, R0] = [resultantes(r), resultantes(r0)];
  // Referencias a mano: [Fz, x del centro de la carga, y del centro] con la geometría REAL
  const per = 2 * (Ly + 2 * e) + (2 * (Lx + 2 * e)) / cos;
  const ref: Record<string, { real: number; planta: number; x?: number; y?: number; nota: string }> = {
    CMr: { real: -1.5 * A / cos, planta: -1.5 * A, x: 4, y: 5, nota: "superficie, caso sin acción: por superficie real" },
    Qp: { real: -1.5 * A, planta: -1.5 * A, x: 4, y: 5, nota: "superficie, caso Q: en proyección (LI-c)" },
    Wv: { real: -1.5 * A / cos, planta: -1.5 * A, x: 4, y: 5, nota: "superficie, caso W: por superficie real" },
    Z: { real: (-1.5 * 9) / cos, planta: -1.5 * 9, x: 3.5, y: 2.5, nota: "zona de 3 × 3, sin acción: real" },
    LIN: { real: (-2 * 6) / cos, planta: -2 * 6, x: 4, y: 2.5, nota: "lineal según la pendiente (6 m en planta)" },
    LINH: { real: -2 * 8, planta: -2 * 8, x: 2, y: 5, nota: "lineal según la horizontal" },
    BOR: { real: -3 * per, planta: -3 * 2 * (Lx + Ly + 4 * e), x: 4, y: 5, nota: "borde: un peto por todo el contorno" },
    VG: { real: (-10 * 8) / cos, planta: -10 * 8, x: 4, y: 5, nota: "carga de viga global sobre VX1 (8 m en planta)" },
    VL: { real: -10 * 8, planta: -10 * 8, x: 4, y: 5, nota: "carga de viga LOCAL z: Fz = −q·L·cos = −80; además Fx = q·L·sen" },
    VP: { real: -30, planta: -30, x: 3.75, y: 5, nota: "trapecial de −5 a −15 entre las estaciones 2 y 5" },
    PU: { real: -50, planta: -50, x: 2.5, y: 7.5, nota: "puntual vertical" },
  };
  console.log("caso  |    Fz modelo |   Fz «real» | Fz «planta» | modelo/real | x, y modelo   | x, y ref.  | nota");
  for (const [id, f] of Object.entries(ref)) {
    const v = R.get(id)!;
    const [Fz, Mx, My] = [v[2]!, v[3]!, v[4]!];
    // Mx = y·Fz ; My = −x·Fz (cargas verticales)
    const [x, y] = [-My / Fz, Mx / Fz];
    console.log(
      `${id.padEnd(5)} | ${fmt(Fz, 4).padStart(12)} | ${fmt(f.real, 4).padStart(11)} | ${fmt(f.planta, 4).padStart(11)} | ${(Fz / f.real).toFixed(6).padStart(11)} | ${fmt(x, 4)}; ${fmt(y, 4)} | ${f.x}; ${f.y} | ${f.nota}`,
    );
  }
  {
    const v = R.get("VL")!;
    console.log(`VL: Fx del modelo = ${fmt(v[0]!, 4)} kN; con la carga en los ejes locales de la viga inclinada serían ${fmt(10 * 8 * p, 4)} kN (q·L_real·sen θ)`);
    const w = R.get("PIL")!;
    const hp = H + p * 8;
    console.log(`PIL: 1 kN/m según x en P22 (x = 8, de ${H} m en planta y ${fmt(hp, 2)} m reales), «desde 0 hasta 1,5»: Fx = ${fmt(w[0]!, 4)} kN (escrito: 1,5); My/Fx = brazo = ${fmt(w[4]! / w[0]!, 4)} m (escrito: 0,75)`);
  }
  // El peso propio: inclinada menos horizontal
  const [G, G0] = [R.get("G")![2]!, R0.get("G")![2]!];
  const dLosa = 25 * 0.25 * A * (1 / cos - 1);
  const dPil = 25 * 0.09 * 3 * (p * 4 + p * 8);
  const dVigasTope = 25 * 0.3 * 0.25 * 3 * 8 * (1 / cos - 1);
  console.log(`G: inclinada ${fmt(-G, 3)} − horizontal ${fmt(-G0, 3)} = ${fmt(G0 - G, 3)} kN`);
  console.log(`   a mano: losa γ·t·A·(1/cos − 1) = ${fmt(dLosa, 3)}; pilares γ·A_p·Σdz = ${fmt(dPil, 3)}; descuelgue de las 3 VX (0,30 × 0,25 × 8 m)·(1/cos − 1) = ${fmt(dVigasTope, 3)} → suma ${fmt(dLosa + dPil + dVigasTope, 3)}`);
  console.log(`   lo que queda para las vigas: ${fmt(G0 - G - dLosa - dPil, 3)} kN = ${((G0 - G - dLosa - dPil) / dVigasTope).toFixed(3)} del descuelgue entero`);
  // Sin vigas: exacto
  const [s, s0] = [comp(modelo(p, false), OP), comp(modelo(0, false), OP)];
  if (s.valido && s0.valido) {
    const [Gs, Gs0] = [resultantes(s).get("G")![2]!, resultantes(s0).get("G")![2]!];
    console.log(`   sin vigas: ${fmt(Gs0 - Gs, 6)} kN; a mano ${fmt(dLosa + dPil, 6)} (${((Gs0 - Gs) / (dLosa + dPil) - 1).toExponential(1)})`);
  }
  console.log(`   sinPerdidas (en planta): ${JSON.stringify(r.estadisticas.sinPerdidas)}`);
}
