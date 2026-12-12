/**
 * L2, los pilares partidos.
 *
 * 1. Rampa «fantasma» (E = 1e3 kN/m², t = 5 cm, sin peso ni carga): el pilar que parte tiene que
 *    comportarse como el mismo pilar sin partir (el modelo sin rampa), salvo los 5 cm rígidos bajo el nudo.
 *    Se compara, con G y con Vx, la reacción de la base de cada pilar partido y el desplome en cabeza, para
 *    cada variante del pilar (punto fijo, tramos con otra sección, acero, circular, girado, empotramiento
 *    de cabeza, liberaciones).
 * 2. Las barras del pilar partido: sección, vz, modificadores, empotramiento, estaciones.
 * 3. El peso propio con la rampa de verdad, a mano.
 * 4. Una carga de pilar a lo largo del tramo partido.
 */
import type { ModeloFisico, Vec2 } from "../../../../src/compilador/fisico.ts";
import { GAMMA, H, rampa, T_LOSA, X0, X1, Y0, Y1 } from "../../../../src/pruebas/rampas.ts";
import { comp, fmt, iniciar, OP, reaccion, resolver, type Valido } from "./util.ts";

await iniciar();

type Pilar = NonNullable<ModeloFisico["pilares"]>[number];
const A = (X1 - X0) * (Y1 - Y0);

/** El modelo de prueba con los pilares laterales cambiados; `fantasma`: la rampa casi sin rigidez; `sin`: sin rampa. */
function modelo(cambio: (p: Pilar) => Pilar, modo: "real" | "fantasma" | "sin", extra: Partial<ModeloFisico> = {}): ModeloFisico {
  const f = rampa({ pilaresLado: true });
  const pilares = f.pilares!.map((p) => (p.id.startsWith("PL") ? cambio(p) : p));
  const materiales = [
    ...f.materiales!,
    { id: "S", tipo: "acero" as const },
    { id: "F", tipo: "general" as const, E: 1e3, G: 5e2, peso: 0 },
  ];
  const secciones = [
    ...f.secciones!,
    { id: "p40", material: "H", forma: "rectangular" as const, b: 0.4, h: 0.4 },
    { id: "p3050", material: "H", forma: "rectangular" as const, b: 0.3, h: 0.5 },
    { id: "c40", material: "H", forma: "circular" as const, D: 0.4 },
    { id: "heb", material: "S", forma: "I" as const, perfil: { A: 149, Iy: 25170, Iz: 8560, It: 185, h: 300, b: 300, tf: 19, tw: 11 } },
  ];
  let losas = f.losas!;
  if (modo === "sin") losas = losas.filter((l) => l.id !== "R");
  if (modo === "fantasma") losas = losas.map((l) => (l.id === "R" ? { ...l, material: "F", espesor: 0.05 } : l));
  const cargas = f.cargas!.filter((c) => !(c.tipo === "superficie" && c.losa === "R" && modo !== "real"));
  return { ...f, materiales, secciones, pilares, losas, cargas, ...extra } as ModeloFisico;
}

const variantes: [string, (p: Pilar) => Pilar][] = [
  ["base (30×30 centrado)", (p) => p],
  ["punto fijo mitad-inferior/superior (la cara en el borde)", (p) => ({ ...p, fijo: p.id === "PL1" ? "mitad-superior" : "mitad-inferior" }) as Pilar],
  ["tramos: 40×40 abajo y 30×30 arriba, centrado", (p) => ({ ...p, seccion: "p", tramos: [{ planta: "P0", seccion: "p40" }] })],
  ["tramos: 40×40 abajo y 30×30 arriba, punto fijo en esquina", (p) => ({ ...p, fijo: "esquina-inferior-izquierda", tramos: [{ planta: "P0", seccion: "p40" }] }) as Pilar],
  ["30×50 (canto según X)", (p) => ({ ...p, seccion: "p3050" })],
  ["30×50 girado 90°", (p) => ({ ...p, seccion: "p3050", giro: 90 })],
  ["30×50 girado 30°", (p) => ({ ...p, seccion: "p3050", giro: 30 })],
  ["circular D40", (p) => ({ ...p, seccion: "c40" })],
  ["acero HEB300", (p) => ({ ...p, seccion: "heb" })],
  ["acero HEB300 girado 90°", (p) => ({ ...p, seccion: "heb", giro: 90 })],
  ["empotramiento de cabeza 0,5 y de base 0,5", (p) => ({ ...p, empotramiento: { base: 0.5, cabeza: 0.5 } })],
  ["cabeza articulada (liberaciones)", (p) => ({ ...p, liberaciones: { cabeza: [false, false, false, false, true, true] } }) as Pilar],
  ["base articulada", (p) => ({ ...p, base: "articulado" }) as Pilar],
];

console.log("=== 1. Rampa fantasma frente a sin rampa: el pilar partido, como el pilar entero");
console.log("variante | barras de PL1 | dif. máx. relativa de la reacción en la base de PL1/PL2 (G; Vx) | desplome en cabeza Vx (fantasma/sin − 1)");
for (const [nombre, cambio] of variantes) {
  const ra = comp(modelo(cambio, "sin"), OP, `sin · ${nombre}`);
  const rb = comp(modelo(cambio, "fantasma"), OP, `fantasma · ${nombre}`);
  if (!ra.valido || !rb.valido) continue;
  const [ma, mb] = [(ra as Valido).modelo, (rb as Valido).modelo];
  const [ca, cb] = [resolver(ma).casos, resolver(mb).casos];
  if (!ca || !cb) continue;
  const base = (r: Valido, id: string) => r.modelo.barras![r.mapeo.piezas[id]![0]!]!.nudos[0];
  const cabeza = (r: Valido, id: string) => {
    const bs = r.mapeo.piezas[id]!;
    return r.modelo.barras![bs[bs.length - 1]!]!.nudos[1];
  };
  const dif = (k: number) => {
    let peor = 0;
    for (const id of ["PL1", "PL2"]) {
      const [na, nb] = [base(ra as Valido, id), base(rb as Valido, id)];
      const esc = Math.max(...[0, 1, 2, 3, 4, 5].map((g) => Math.abs(ca[k]!.reacciones[6 * na + g]!)).slice(0, 3));
      const escM = Math.max(...[3, 4, 5].map((g) => Math.abs(ca[k]!.reacciones[6 * na + g]!)));
      for (const g of [0, 1, 2]) peor = Math.max(peor, Math.abs(ca[k]!.reacciones[6 * na + g]! - cb[k]!.reacciones[6 * nb + g]!) / esc);
      for (const g of [3, 4, 5]) if (escM > 1e-6) peor = Math.max(peor, Math.abs(ca[k]!.reacciones[6 * na + g]! - cb[k]!.reacciones[6 * nb + g]!) / escM);
    }
    return peor;
  };
  const ux = (r: Valido, c: typeof ca) => c[2]!.u[6 * cabeza(r, "PL1")]!;
  const ids = (rb as Valido).mapeo.piezas.PL1!.map((i) => mb.barras![i]!.id).join(",");
  console.log(`  >> ${nombre} | ${ids} | G ${dif(0).toExponential(2)}; Vx ${dif(2).toExponential(2)} | ${(ux(rb as Valido, cb) / ux(ra as Valido, ca) - 1).toExponential(2)}`);
}

console.log("\n=== 2. Las barras del pilar partido (rampa de verdad), variante «tramos + punto fijo + giro + empotramientos»");
{
  const f = modelo((p) => ({ ...p, fijo: "esquina-inferior-izquierda", giro: 0, tramos: [{ planta: "P0", seccion: "p40" }], empotramiento: { base: 0.6, cabeza: 0.5 }, liberaciones: { cabeza: [false, false, false, true, false, false] } }) as Pilar, "real");
  const r = comp(f, OP, "barras", true) as Valido;
  const m = r.modelo;
  for (const id of ["E1", "PL1"])
    for (const i of r.mapeo.piezas[id]!) {
      const b = m.barras![i]!;
      const [ni, nj] = [m.nudos[b.nudos[0]]!, m.nudos[b.nudos[1]]!];
      console.log(
        `  ${b.id}: i=(${fmt(ni.x)},${fmt(ni.y)},${fmt(ni.z)}) j=(${fmt(nj.x)},${fmt(nj.y)},${fmt(nj.z)}) off.i=${JSON.stringify(b.offsets?.i?.map((v) => +v.toFixed(3)))} off.j=${JSON.stringify(b.offsets?.j?.map((v) => +v.toFixed(3)))} A=${b.seccion.A.toFixed(4)} vz=${JSON.stringify(b.vz)} mod=${JSON.stringify(b.modificadores)} emp=${JSON.stringify(b.empotramiento)} lib=${JSON.stringify(b.liberaciones)} s=${JSON.stringify(r.mapeo.barras[i]!.s.map((v) => +v.toFixed(3)))}`,
      );
    }
}

console.log("\n=== 3. El peso propio con la rampa de verdad, a mano");
for (const [nombre, cambio, areas] of [
  ["30×30", (p: Pilar) => p, [0.09, 0.09]],
  ["40×40 abajo y 30×30 arriba", (p: Pilar) => ({ ...p, tramos: [{ planta: "P0", seccion: "p40" }] }), [0.16, 0.09]],
] as [string, (p: Pilar) => Pilar, [number, number]][]) {
  const r = comp(modelo(cambio, "real"), OP, nombre) as Valido;
  const { casos } = resolver(r.modelo);
  const losas = GAMMA * T_LOSA * (96 + (96 - A) + A * Math.hypot(1, H / (X1 - X0)));
  const pil = 6 * GAMMA * 0.09 * 2 * H + 2 * GAMMA * (areas[0] + areas[1]) * H;
  console.log(`  >> ${nombre}: ΣRz(G) = ${fmt(reaccion(r.modelo, casos![0]!), 6)} kN; a mano (losas ${fmt(losas, 4)} + pilares ${fmt(pil, 4)}) = ${fmt(losas + pil, 6)}; dif = ${(reaccion(r.modelo, casos![0]!) - losas - pil).toExponential(2)}`);
}

console.log("\n=== 4. Una carga de pilar a lo largo de PL1 (horizontal global, 2 kN/m de 0 a 6 m, y otra de 3,5 a 5,5 m que cruza el nudo de la rampa)");
{
  const f0 = modelo((p) => p, "real");
  const f: ModeloFisico = {
    ...f0,
    casos: [...f0.casos!, { id: "W1" }, { id: "W2" }],
    cargas: [
      ...f0.cargas!,
      { tipo: "pilar", id: "w1", caso: "W1", pilar: "PL1", ejes: "global", q: [2, 0, 0] },
      { tipo: "pilar", id: "w2", caso: "W2", pilar: "PL1", ejes: "local", q: [0, 0, 3], desde: 3.5, hasta: 5.5 },
    ],
  } as ModeloFisico;
  const r = comp(f, OP, "carga de pilar", true) as Valido;
  const { casos } = resolver(r.modelo);
  if (casos) {
    const k1 = r.modelo.casos.findIndex((c) => c.id === "W1");
    const k2 = r.modelo.casos.findIndex((c) => c.id === "W2");
    console.log(`  >> W1: ΣRx = ${fmt(reaccion(r.modelo, casos[k1]!, 0), 9)} (a mano −12); cargas de barra del caso: ${JSON.stringify(r.modelo.casos[k1]!.barras?.map((b) => ({ barra: r.modelo.barras![b.barra]!.id, a: "a" in b ? b.a : undefined, b: "b" in b ? b.b : undefined })))}; nodales: ${JSON.stringify(r.modelo.casos[k1]!.nodales?.map((n) => ({ z: r.modelo.nudos[n.nudo]!.z, f: n.f.map((v) => +v.toFixed(4)) })))}`);
    const R2 = [0, 1, 2].map((g) => reaccion(r.modelo, casos[k2]!, g));
    console.log(`  >> W2: ΣR = [${R2.map((v) => fmt(v, 9)).join(", ")}] (a mano: 6 kN en horizontal, según el eje z local del pilar = +X: −6, 0, 0); cargas de barra: ${JSON.stringify(r.modelo.casos[k2]!.barras?.map((b) => ({ barra: r.modelo.barras![b.barra]!.id, a: "a" in b ? b.a : undefined, b: "b" in b ? b.b : undefined })))}; nodales: ${JSON.stringify(r.modelo.casos[k2]!.nodales?.map((n) => ({ z: r.modelo.nudos[n.nudo]!.z, f: n.f.map((v) => +v.toFixed(4)) })))}`);
    // Momento de vuelco de W2 respecto a z = 0: 6 kN a z = 4,5
    const My = (r.modelo.apoyos ?? []).reduce((t, a) => t + casos[k2]!.reacciones[6 * a.nudo + 4]! + r.modelo.nudos[a.nudo]!.z * casos[k2]!.reacciones[6 * a.nudo + 0]! - r.modelo.nudos[a.nudo]!.x * casos[k2]!.reacciones[6 * a.nudo + 2]!, 0);
    console.log(`  >> W2: ΣMy de las reacciones respecto al origen = ${fmt(My, 6)} (a mano −6·4,5 = −27)`);
  }
}
void Y0;
void Y1;
