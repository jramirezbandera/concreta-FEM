// (a) Qué parrilla va debajo según el lindero; (b) pilar circular de medianera: dónde pone el módulo el pilar
import { sintetica } from "D:/PROGRAMACION/Concreta FEM/validacion/co/modelosZapatas.ts";
import { datosZapata, entradaBase, orientacion } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/comprobar/zapatas.ts";
import { calcIsolatedFooting, posicionPilar } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/concreta/lib/calculations/isolatedFooting.ts";
import { contornoZapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/armado.ts";
const d = datosZapata(25, { recubrimientoZapatas: 50 } as any, { tensionAdmisible: 200 });
const D = sintetica([], []);
for (const linderos of [[], ["-x"], ["-y"], ["+y"], ["-x", "-y"]] as const) {
  const z: any = { B: 2.4, L: 2.4, h: 0.6, linderos: [...linderos], inferior: { x: { diametro: 20, separacion: 200 }, y: { diametro: 12, separacion: 200 } } };
  const e = entradaBase(D, z, d, orientacion(z), {});
  const r = calcIsolatedFooting({ ...e, loadsAreFactored: true, N: 500 });
  // d del módulo para las barras x e y DE LA ZAPATA
  const cambia = orientacion(z).cambia;
  const [dzx, dzy] = cambia ? [r.d_y, r.d_x] : [r.d_x, r.d_y];
  console.log((linderos.join(",") || "centrada").padEnd(8), "d de inferior.x (Ø20) =", dzx, "mm · d de inferior.y (Ø12) =", dzy, "mm →", dzx > dzy ? "x debajo" : "y DEBAJO", "| croquis: «las de x, paralelas a B, van debajo» → x debajo daría", 600 - 50 - 10, "y", 600 - 50 - 20 - 6);
}
const Dc = sintetica([], [], { cx: 0.5, circular: true });
const zc: any = { B: 2.0, L: 2.0, h: 0.6, linderos: ["-x"], inferior: { x: { diametro: 16, separacion: 200 }, y: { diametro: 16, separacion: 200 } } };
const ec = entradaBase(Dc, zc, d, orientacion(zc), {});
const cont = contornoZapata(Dc, zc);
console.log("circular Ø0,50, medianera -x, B = 2: borde del lindero a", (0 - Math.min(...cont.map((p) => p[0]))).toFixed(4), "m del eje (dibujo y solapes); el módulo, a", (ec.B / 2 + posicionPilar(ec).cx).toFixed(4), "m (bc =", ec.bc.toFixed(4), ")");
