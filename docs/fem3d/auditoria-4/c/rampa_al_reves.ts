/**
 * Coordinador · la rampa escrita en la planta de abajo, subiendo hasta la de arriba (lo natural para
 * quien dibuja «la rampa arranca en P0 y sube a P1»), en vez de en la de arriba bajando (LI2).
 * Y, en general, un faldón de una planta intermedia que sube hasta la cota de la planta de encima o
 * la pasa (L1, s05 caso 6).
 *
 * bun docs/fem3d/auditoria-4/c/rampa_al_reves.ts
 */
import { rampa, X0, X1 } from "../../../../src/pruebas/rampas.ts";
import type { ModeloFisico } from "../../../../src/compilador/fisico.ts";
import { comp, iniciar, OP, resolver, reaccion, nudosDe } from "../l2/util.ts";

await iniciar();

function probar(nombre: string, f: ModeloFisico): void {
  console.log(`\n=== ${nombre}`);
  const r = comp(f, OP, nombre, true);
  if (!r.valido) return;
  const m = r.modelo;
  const { casos } = resolver(m);
  const nR = nudosDe(m, "R");
  const zs = [...nR].map((n) => m.nudos[n]!.z);
  console.log(`  nudos de R: ${nR.size}, z de ${Math.min(...zs).toFixed(3)} a ${Math.max(...zs).toFixed(3)}`);
  // ¿Con qué comparte nudos R?
  const otras = new Map<string, number>();
  for (const l of m.laminas ?? []) {
    const id = l.id.split(":")[0]!;
    if (id === "R") continue;
    const n = l.nudos.filter((x) => nR.has(x)).length;
    if (n) otras.set(id, (otras.get(id) ?? 0) + n);
  }
  console.log(`  láminas de otras losas que comparten nudos con R: ${[...otras].map(([k, v]) => `${k} (${v})`).join(", ") || "ninguna"}`);
  // Barras de pilar invertidas o de largo nulo
  for (const b of m.barras ?? []) {
    const [A, B] = [m.nudos[b.nudos[0]]!, m.nudos[b.nudos[1]]!];
    const L = Math.hypot(B.x - A.x, B.y - A.y, B.z - A.z);
    const vertical = Math.hypot(B.x - A.x, B.y - A.y) < 1e-9;
    if (vertical && (B.z - A.z < 0.05 || L < 0.05)) console.log(`  barra ${b.id}: de z = ${A.z.toFixed(3)} a ${B.z.toFixed(3)} (largo ${L.toFixed(3)}), offsets ${JSON.stringify(b.offsets ?? {})}`);
  }
  if (casos) {
    const uz = Math.min(...[...nR].map((n) => casos[0]!.u[6 * n + 2]!));
    console.log(`  G: ΣRz = ${reaccion(m, casos[0]!).toFixed(2)} kN; flecha mínima de R = ${(1000 * uz).toFixed(2)} mm`);
  }
}

// 0. Control: la rampa de la fase (en P1, bajando a P0)
probar("0. control: R en P1, bajando a P0", rampa({ pilaresLado: true }));

// 1. La misma rampa, escrita en P0 y subiendo a P1; el hueco, en la losa de arriba, como en el control
{
  const f = rampa({ pilaresLado: true });
  const R = f.losas!.find((l) => l.id === "R")!;
  R.planta = "P0";
  R.plano = [
    { x: X0, y: 4 },
    { x: X1, y: 4, planta: "P1" },
  ];
  // En P0, la losa L0 necesita su hueco bajo la rampa (si no, se solapan)
  const L0 = f.losas!.find((l) => l.id === "L0")!;
  L0.huecos = [R.contorno];
  for (const c of f.cargas ?? []) if ("losa" in c && c.losa === "R") c.planta = "P0";
  probar("1. R en P0, subiendo a P1 (con hueco en L0 y en L1)", f);
}

// 2. Igual, sin la losa L0 (la rampa arranca del terreno, con un apoyo lineal) y con pilares a los lados
{
  const f = rampa({ pilaresLado: true, sinLosaAbajo: true });
  const R = f.losas!.find((l) => l.id === "R")!;
  R.planta = "P0";
  R.plano = [
    { x: X0, y: 4 },
    { x: X1, y: 4, planta: "P1" },
  ];
  for (const c of f.cargas ?? []) if ("losa" in c && c.losa === "R") c.planta = "P0";
  probar("2. R en P0, subiendo a P1, sobre un apoyo lineal en su arranque", f);
}

// 3. Un faldón en P0 que sube más que la planta (3,6 m en 6 m: el 60 %), con los pilares de los lados hasta P1
{
  const f = rampa({ pilaresLado: true, sinLosaAbajo: true });
  const R = f.losas!.find((l) => l.id === "R")!;
  R.planta = "P0";
  R.plano = [
    { x: X0, y: 4 },
    { x: X1, y: 4, dz: 3.6 },
  ];
  for (const c of f.cargas ?? []) if ("losa" in c && c.losa === "R") c.planta = "P0";
  probar("3. R en P0, sube 3,6 m (pasa de la planta P1, a 3 m)", f);
}

// 4. Como el 2, con dos pilares en el borde alto de la rampa (x = 9), de C a P1: su nudo de P0 sube a la cota de P1
{
  const f = rampa({ sinLosaAbajo: true });
  const R = f.losas!.find((l) => l.id === "R")!;
  R.planta = "P0";
  R.plano = [
    { x: X0, y: 4 },
    { x: X1, y: 4, planta: "P1" },
  ];
  f.pilares!.push({ id: "PA1", x: X1, y: 2.15, desde: "C", hasta: "P1", seccion: "p" }, { id: "PA2", x: X1, y: 5.85, desde: "C", hasta: "P1", seccion: "p" });
  for (const c of f.cargas ?? []) if ("losa" in c && c.losa === "R") c.planta = "P0";
  console.log("\n=== 4. R en P0, subiendo a P1, con pilares de C a P1 en su borde alto");
  const r = comp(f, OP, "4", true);
  if (r.valido) {
    const m = r.modelo;
    for (const b of m.barras ?? []) {
      if (!b.id.startsWith("PA1")) continue;
      const [A, B] = [m.nudos[b.nudos[0]]!, m.nudos[b.nudos[1]]!];
      console.log(`  barra ${b.id}: de z = ${A.z.toFixed(3)} a ${B.z.toFixed(3)}, offsets ${JSON.stringify(b.offsets ?? {})}`);
    }
    const { r: rc, casos } = resolver(m);
    console.log(`  cálculo válido: ${rc.valido}`);
    if (casos) {
      const iG = 0;
      (m.barras ?? []).forEach((b, i) => {
        if (b.id.startsWith("PA1")) console.log(`  ${b.id}: N en i = ${casos[iG]!.esfuerzosBarras[12 * i]!.toFixed(2)} kN, en j = ${casos[iG]!.esfuerzosBarras[12 * i + 6]!.toFixed(2)} kN`);
      });
      console.log(`  G: ΣRz = ${reaccion(m, casos[0]!).toFixed(2)} kN`);
    }
  }
}
