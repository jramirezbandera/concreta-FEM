// Perfil de la base junto a una puerta: ¿se reparte la fuerza de la jamba dentro del hueco?
import { nucleo, preparar, material, plantas } from "./lib.ts";
import { ventanasBase } from "D:/PROGRAMACION/Concreta FEM/src/agente/muros.ts";
await nucleo();
const L = 6, H = 3;
const f: any = {
  plantas: plantas(["P1", "P0"], [null, H]), materiales: [material], secciones: [],
  muros: [{ id: "M", puntos: [[0, 0], [L, 0]], desde: "P0", hasta: "P1", espesor: 0.3, material: "H", huecos: [{ desde: 2.5, hasta: 3.5, z0: 0, z1: 2.1 }] }],
  casos: [{ id: "Q" }],
  cargas: [{ tipo: "lineal", id: "q", caso: "Q", planta: "P1", puntos: [[0, 0], [L, 0]], q: [0, 0, -100] }],
};
for (const h of [0.75, 0.25]) {
  const { c, casos, fm, avisos } = preparar(f, { tamanoMalla: h, modificadores: {} });
  console.log("h", h, avisos);
  const [p] = fm.perfilBase("M")!;
  console.log("valido", p.valido, "s", p.s.map((x) => x.toFixed(3)).join(" "));
  console.log("trib", p.tributaria.map((x) => x.toFixed(3)).join(" "));
  console.log("n/m ", p.porMetro.map((v) => v[0]!.toFixed(1)).join(" "));
  // reacciones nodales reales
  const R: [number, number][] = [];
  c.modelo.nudos.forEach((n: any, i: number) => { if (Math.abs(n.z) < 1e-9) R.push([n.x, casos[0]!.reacciones[6 * i + 2]!]); });
  R.sort((a, b) => a[0] - b[0]);
  const izq = R.filter((r) => r[0] <= 2.5 + 1e-6).reduce((a, r) => a + r[1], 0);
  const perfilIzq = p.s.reduce((a, s, j) => a + (s <= 2.5 + 1e-6 ? -p.porMetro[j]![0]! * p.tributaria[j]! : 0), 0);
  console.log("Fz machón izquierdo (reacciones)", izq.toFixed(2), " perfil Σ nudos s<=2.5", perfilIzq.toFixed(2));
  const vs = ventanasBase(p, L, 0, 1);
  for (const w of vs) {
    // referencia: reacciones de los nudos en la ventana, con la tributaria real dentro del muro (medio elemento a cada lado, sin el hueco)
    console.log(`ventana [${w.desde.toFixed(2)}, ${w.hasta.toFixed(2)}] n = ${w.porCaso[0]!.toFixed(1)} kN/m`);
  }
  // referencia de la ventana [1.5, 2.5]: fuerza real que baja por el muro en ese metro = Σ reacciones nudos en (1.5,2.5] con medio nudo en 1.5
  let ref = 0;
  for (const [x, r] of R) { if (x > 1.5 + 1e-6 && x <= 2.5 + 1e-6) ref += r; else if (Math.abs(x - 1.5) < 1e-6) ref += r / 2; }
  console.log("ref ventana [1.5,2.5] (reacciones nodales)", ref.toFixed(1), "kN en 1 m");
  const jamba = R.find((r) => Math.abs(r[0] - 2.5) < 1e-6)!;
  console.log("reacción del nudo de la jamba", jamba[1].toFixed(1));
}
