/**
 * L2: el coeficiente de empotramiento de la cabeza (CY-b, 0,3 por defecto) en un pilar partido.
 * Con una rampa fantasma (sin rigidez), el pilar partido debería ser el pilar entero. Se mide, con la carga
 * horizontal Vx, el desplome y el momento de la cabeza del pilar PL1 con empotramientoCabeza 0,3 (por
 * defecto) y 1, con la rampa fantasma y sin rampa; y con la malla más fina.
 */
import type { ModeloFisico } from "../../../../src/compilador/fisico.ts";
import { rampa } from "../../../../src/pruebas/rampas.ts";
import { comp, iniciar, resolver, type Valido } from "./util.ts";

await iniciar();
function modelo(modo: "fantasma" | "sin"): ModeloFisico {
  const f = rampa({ pilaresLado: true });
  const materiales = [...f.materiales!, { id: "F", tipo: "general" as const, E: 1e3, G: 5e2, peso: 0 }];
  let losas = f.losas!;
  if (modo === "sin") losas = losas.filter((l) => l.id !== "R");
  else losas = losas.map((l) => (l.id === "R" ? { ...l, material: "F", espesor: 0.05 } : l));
  return { ...f, materiales, losas, cargas: f.cargas!.filter((c) => !(c.tipo === "superficie" && c.losa === "R")) } as ModeloFisico;
}
console.log("empotramientoCabeza | h | ux cabeza PL1 sin rampa (mm) | con fantasma (mm) | dif | My cabeza PL1 sin (kN·m) | con fantasma | dif");
for (const h of [0.75, 0.375])
  for (const e of [0.3, 1, 0]) {
    const out: number[] = [];
    for (const modo of ["sin", "fantasma"] as const) {
      const r = comp(modelo(modo), { tamanoMalla: h, empotramientoCabeza: e }, `${modo} e=${e} h=${h}`) as Valido;
      const { casos } = resolver(r.modelo);
      const bs = r.mapeo.piezas.PL1!;
      const ult = bs[bs.length - 1]!;
      const n = r.modelo.barras![ult]!.nudos[1];
      out.push(1000 * casos![2]!.u[6 * n]!, casos![2]!.esfuerzosBarras[12 * ult + 6 + 4]!);
    }
    console.log(`  >> ${e} | ${h} | ${out[0]!.toFixed(4)} | ${out[2]!.toFixed(4)} | ${(100 * (out[2]! / out[0]! - 1)).toFixed(2)} % | ${out[1]!.toFixed(3)} | ${out[3]!.toFixed(3)} | ${(100 * (out[3]! / out[1]! - 1)).toFixed(1)} %`);
  }
