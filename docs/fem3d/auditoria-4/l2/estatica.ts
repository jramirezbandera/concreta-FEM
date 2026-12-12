/**
 * L2, oráculos de estática.
 *
 * E1. La rampa como biela entre dos diafragmas rígidos: los pilares de P0 a P1, biarticulados (no llevan
 *     cortante); la carga horizontal de P1 (100 kN según +X) sólo puede bajar por la rampa. Por estática:
 *     el axil total de la rampa es T = H/cos θ (tracción: la rampa sube hacia +X y tira de P1 hacia −X),
 *     su componente vertical T·sen θ = H·tan θ = 50 kN carga los pilares de arriba (Σ N = −50) y descarga
 *     P0, y la media de F11 en la rampa es T/b.
 * E2. La rampa sola, empotrada arriba (apoyo lineal en P1 con los seis GDL) y apoyada abajo en un rodillo
 *     vertical (apoyo lineal en P0 con uz): la viga inclinada empotrada-apoyada con flexión, axil y cortante
 *     (Timoshenko, ν = 0): R abajo y M arriba.
 */
import type { ModeloFisico } from "../../../../src/compilador/fisico.ts";
import { H, rampa, X0, X1, Y0, Y1 } from "../../../../src/pruebas/rampas.ts";
import { areaLaminas, comp, fmt, iniciar, nudosDe, reaccion, resolver, type Valido } from "./util.ts";

await iniciar();
const p = H / (X1 - X0);
const cos = 1 / Math.hypot(1, p);
const sen = p * cos;
const b = Y1 - Y0;

console.log("=== E1. La rampa, biela entre dos diafragmas rígidos (pilares de arriba biarticulados)");
for (const h of [0.75, 0.375]) {
  const f0 = rampa();
  const lib = [false, false, false, false, true, true] as const;
  const pilares = f0.pilares!.flatMap((q) => [
    { ...q, id: `${q.id}a`, hasta: "P0" },
    { ...q, id: `${q.id}b`, desde: "P0", base: "ninguno" as const, liberaciones: { base: lib, cabeza: lib } },
  ]);
  const f = { ...f0, pilares } as ModeloFisico;
  const r = comp(f, { tamanoMalla: h }, `E1 h=${h}`, true);
  if (!r.valido) continue;
  const v = r as Valido;
  const m = v.modelo;
  const { casos } = resolver(m);
  if (!casos) continue;
  const c = casos[2]!; // Vx
  const Rx = reaccion(m, c, 0);
  // Σ N de los pilares de arriba (esfuerzo N en su extremo i; convenio: tracción +)
  let sumN = 0;
  let sumV = 0;
  for (const q of f0.pilares!) {
    const i = v.mapeo.piezas[`${q.id}b`]![0]!;
    sumN += c.esfuerzosBarras[12 * i]!;
    sumV += Math.hypot(c.esfuerzosBarras[12 * i + 1]!, c.esfuerzosBarras[12 * i + 2]!);
  }
  // Media de F11 en la rampa, ponderada por el área
  let [sF, sA, sF12] = [0, 0, 0];
  m.laminas!.forEach((l, i) => {
    if (!l.id.startsWith("R:")) return;
    const P = l.nudos.map((n) => m.nudos[n]!);
    const tri = (a: (typeof P)[number], b2: (typeof P)[number], c2: (typeof P)[number]) => 0.5 * Math.hypot((b2.y - a.y) * (c2.z - a.z) - (b2.z - a.z) * (c2.y - a.y), (b2.z - a.z) * (c2.x - a.x) - (b2.x - a.x) * (c2.z - a.z), (b2.x - a.x) * (c2.y - a.y) - (b2.y - a.y) * (c2.x - a.x));
    const A = tri(P[0]!, P[1]!, P[2]!) + tri(P[0]!, P[2]!, P[3]!);
    sF += A * c.esfuerzosLaminas[8 * i]!;
    sF12 += A * c.esfuerzosLaminas[8 * i + 2]!;
    sA += A;
  });
  const T = 100 / cos;
  console.log(`  >> h=${h}: ΣRx = ${fmt(Rx, 6)} (−100); Σ|V| de los pilares de arriba = ${sumV.toExponential(2)} kN (0); Σ N de los pilares de arriba = ${fmt(sumN, 4)} kN (a mano −H·tan θ = ${fmt(-100 * p, 4)}); media de F11 en la rampa = ${fmt(sF / sA, 3)} kN/m (a mano T/b = ${fmt(T / b, 3)}; dif ${fmt(100 * (sF / sA / (T / b) - 1), 2)} %); media de F12 = ${fmt(sF12 / sA, 3)} (0); área real de la rampa ${fmt(areaLaminas(m, "R"), 6)} (a mano ${fmt((24 / cos), 6)})`);
  // Equilibrio global de momentos respecto al eje Y por el origen: Σ(z·Rx − x·Rz + My) + 100·6 = 0
  const My = (m.apoyos ?? []).reduce((t, a) => t + c.reacciones[6 * a.nudo + 4]! + m.nudos[a.nudo]!.z * c.reacciones[6 * a.nudo]! - m.nudos[a.nudo]!.x * c.reacciones[6 * a.nudo + 2]!, 0);
  console.log(`     momento de las reacciones respecto al eje Y en el origen = ${fmt(My, 6)} (a mano −100·6 = −600)`);
  // Con la carga según Y (no hay caso: se mira sólo el desplazamiento) — los nudos de la rampa entre cotas, fuera de los diafragmas
  const enD = new Set(m.restricciones!.filter((x) => x.tipo === "diafragma").flatMap((x) => [x.maestro, ...x.esclavos]));
  const R = nudosDe(m, "R");
  const dentro = [...R].filter((n) => enD.has(n));
  console.log(`     nudos de la rampa en algún diafragma: ${dentro.length} (cotas: ${[...new Set(dentro.map((n) => m.nudos[n]!.z.toFixed(3)))].join(", ")}); de ${R.size}`);
}

console.log("\n=== E2. La rampa sola, empotrada arriba y con rodillo vertical abajo: la viga inclinada empotrada-apoyada");
{
  const [a, bb, t] = [6, 2, 0.25];
  const q = 5;
  const [E, G, peso] = [3e7, 1.5e7, 20];
  const pp = 0.5;
  const c2 = 1 / Math.hypot(1, pp);
  const s2 = pp * c2;
  const f: ModeloFisico = {
    plantas: [{ id: "P1", altura: null, diafragma: "ninguno" }, { id: "P0", altura: pp * a, diafragma: "ninguno" }],
    materiales: [{ id: "M", tipo: "general", E, G, peso }],
    secciones: [],
    pilares: [],
    losas: [{ id: "F", planta: "P1", material: "M", espesor: t, contorno: [[0, 0], [a, 0], [a, bb], [0, bb]], plano: [{ x: a, y: 1 }, { x: 0, y: 1, planta: "P0" }] }],
    apoyosLineales: [
      { id: "bajo", planta: "P0", puntos: [[0, 0], [0, bb]], coartados: [false, false, true, false, false, false] },
      { id: "alto", planta: "P1", puntos: [[a, 0], [a, bb]], coartados: [true, true, true, true, true, true] },
    ],
    casos: [{ id: "G", pesoPropio: true }, { id: "S", accion: { tipo: "S", psi: "nieve-hasta-1000" } }, { id: "CM" }],
    cargas: [
      { tipo: "superficie", id: "nieve", caso: "S", planta: "P1", losa: "F", q: [0, 0, -q] },
      { tipo: "superficie", id: "solado", caso: "CM", planta: "P1", losa: "F", q: [0, 0, -q] },
    ],
  };
  // Por metro de ancho: EI, EA, GAs (5/6); w por metro en horizontal
  const EI = (E * t ** 3) / 12;
  const EA = E * t;
  const GAs = (G * t * 5) / 6;
  const w = [(peso * t) / c2, q, q / c2];
  for (const h of [0.25, 0.125]) {
    const r = comp(f, { tamanoMalla: h }, `E2 h=${h}`, true);
    if (!r.valido) continue;
    const m = (r as Valido).modelo;
    const { casos } = resolver(m);
    if (!casos) continue;
    casos.slice(0, 3).forEach((c, k) => {
      // δ vertical en el rodillo = 0: R·[L³/3EI + L·(sen²/EA + cos²/GAs)]/cos = w·[L⁴/8EI + L²/2·(sen²/EA + cos²/GAs)]/cos
      const fl = s2 * s2 / EA + c2 * c2 / GAs;
      const Rb = (w[k]! * (a ** 4 / (8 * EI) + (a * a / 2) * fl)) / (a ** 3 / (3 * EI) + a * fl);
      const Mtop = Rb * a - (w[k]! * a * a) / 2;
      const bajo = (m.apoyos ?? []).filter((x) => m.nudos[x.nudo]!.x < 1e-9).reduce((s, x) => s + c.reacciones[6 * x.nudo + 2]!, 0) / bb;
      // Momento de empotramiento: Σ(My + brazos) de las reacciones de arriba respecto a la línea x = a, z = cota, por metro
      const arriba = (m.apoyos ?? []).filter((x) => m.nudos[x.nudo]!.x > a - 1e-9);
      const Me = arriba.reduce((s, x) => s + c.reacciones[6 * x.nudo + 4]!, 0) / bb;
      const Hx = arriba.reduce((s, x) => s + c.reacciones[6 * x.nudo]!, 0) / bb;
      console.log(`  >> h=${h} caso ${m.casos[k]!.id}: R abajo = ${fmt(bajo, 5)} kN/m (viga: ${fmt(Rb, 5)}; 3wL/8 = ${fmt((3 * w[k]! * a) / 8, 5)}; dif ${fmt(100 * (bajo / Rb - 1), 3)} %); M de empotramiento (ΣMy de reacción) = ${fmt(Me, 5)} kN·m/m (viga: ${fmt(-Mtop, 5)} en valor absoluto ${fmt(Math.abs(Mtop), 5)}; dif ${fmt(100 * (Math.abs(Me) / Math.abs(Mtop) - 1), 3)} %); ΣRx arriba = ${Hx.toExponential(2)} (0); ΣRz = ${fmt(reaccion(m, c) / bb, 6)} (wL = ${fmt(w[k]! * a, 6)})`);
    });
  }
}
void X0;
void Y0;
