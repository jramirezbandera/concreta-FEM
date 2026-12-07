// En el edificio real: (1) equilibrio global de la presión con las reacciones (signos y giros de demandasCombinada);
// (2) invertir el orden de los pilares; (3) una combinada en diagonal (pilares girados respecto a la zapata).
import { readFileSync } from "node:fs";
import { edificioZapatas } from "D:/PROGRAMACION/Concreta FEM/validacion/co/modelosZapatas.ts";
import { OBRA } from "D:/PROGRAMACION/Concreta FEM/validacion/co/medirCentradoras.ts";
import { compilar } from "D:/PROGRAMACION/Concreta FEM/src/compilador/compilar.ts";
import { Consultas } from "D:/PROGRAMACION/Concreta FEM/src/compilador/consultas.ts";
import { calcular } from "D:/PROGRAMACION/Concreta FEM/src/motor/calcular.ts";
import { iniciarNucleo } from "D:/PROGRAMACION/Concreta FEM/src/nucleo/index.ts";
import { comprobarCombinada, demandasCombinada, leyCombinada, centroCombinada, type CombinadaCompleta } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/combinadas.ts";
import { datosZapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/comprobar/zapatas.ts";
import { fmt } from "./comun.ts";

await iniciarNucleo(readFileSync("D:/PROGRAMACION/Concreta FEM/src/nucleo/pkg/nucleo_bg.wasm"));
const f = edificioZapatas({ sinImperfeccion: true, W: 120 } as never);
const c = compilar(f);
if (!c.valido) throw new Error("compilar");
const r = calcular(c.modelo);
if (!r.valido) throw new Error("calcular");
const q = new Consultas(f, c, r.casos, {}, r.modal);
const d = datosZapata(25, undefined, OBRA.terreno);
const base = { h: 0.9, inferior: { x: { diametro: 16, separacion: 150 }, y: { diametro: 16, separacion: 150 } }, superior: { diametro: 20, separacion: 150 } };

function equilibrio(pilares: string[], L: number, B: number, centro: number) {
  const z: CombinadaCompleta = { pilares, L, B, centro, ...base };
  const D = demandasCombinada(q, "ZC", z);
  if (!D.valido) throw new Error(JSON.stringify(D.diagnosticos));
  const e = D.valor.eje;
  let peor = 0;
  let peorF = 0;
  for (const cb of D.valor.elu) {
    if (!q.sup.esLineal(cb.factores)) continue;
    const ley = leyCombinada(D.valor, z, d, cb.factores);
    // Independiente, en globales: P = ΣFz; X = My_tot/P; Y = −Mx_tot/P con M_tot = Σ[−M_i + r_i × (−F_i)], r_i = (x_i, y_i, h)
    let [P, Mx, My] = [0, 0, 0];
    for (const p of pilares) {
      const rr = q.reacciones(p);
      if (!rr.valido) throw new Error("reacciones");
      const R = q.combinar(rr.valor.resultante, 6, cb.factores);
      const [x, y] = rr.valor.punto;
      P += R[2]!;
      Mx += -R[3]! + (-y! * R[2]! + z.h * R[1]!);
      My += -R[4]! + (-z.h * R[0]! + x! * R[2]!);
    }
    const [X, Y] = [My / P, -Mx / P];
    // El código: centro de presiones a lo largo = centro + My_res/R desde el primer pilar; a lo ancho = −Mx_res/R
    const [, , Rc, Mxc, Myc] = ley.resultante;
    const s = centro + Myc! / Rc!;
    const t = -Mxc! / Rc!;
    const Xc = e.origen[0] + e.u[0] * s - e.u[1] * t;
    const Yc = e.origen[1] + e.u[1] * s + e.u[0] * t;
    // y la presión lineal: ∫p = R, ∫p·x = My
    const [p0, p1] = ley.p;
    const intP = ((p0 + p1) / 2) * L;
    const intPx = ((p1 - p0) * L * L) / 12;
    peor = Math.max(peor, Math.hypot(X - Xc, Y - Yc));
    peorF = Math.max(peorF, Math.abs(P - Rc!) / P, Math.abs(intP - P) / P, Math.abs(intPx - Myc!) / Math.max(1, Math.abs(Myc!)));
  }
  return { peor, peorF, D: D.valor, z };
}
for (const [ps, L, B, centro] of [[["P1", "P2"], 7.2, 2.4, 3], [["P1", "P4"], 7.2, 2.4, 3], [["P1", "P5"], 9.6, 2.4, 4.2], [["P1", "P2", "P3"], 13.2, 2.4, 6]] as const) {
  const a = equilibrio([...ps], L, B, centro);
  console.log(`${ps.join("–")}: centro de presiones del código frente al de las reacciones en globales: ${a.peor.toExponential(2)} m; fuerzas e integrales: ${a.peorF.toExponential(2)}`);
  // invertido
  const luz = Math.hypot(...[0, 1].map((k) => q.reacciones(ps[ps.length - 1]!).valor!.punto[k]! - q.reacciones(ps[0]!).valor!.punto[k]!));
  const inv = [...ps].reverse();
  const zi: CombinadaCompleta = { pilares: inv, L, B, centro: luz - centro, ...base };
  const Di = demandasCombinada(q, "ZC", zi);
  if (!Di.valido) throw new Error("inv");
  const c0 = comprobarCombinada(a.D, a.z, d);
  const ci = comprobarCombinada(Di.valor, zi, d);
  let dif = 0;
  let cual = "";
  for (const f0 of c0.filas) {
    const fi = ci.filas.find((x) => x.id === f0.id);
    if (!fi) {
      console.log("  falta la fila", f0.id);
      continue;
    }
    if (f0.aprovechamiento > 1e6) continue;
    const dd = Math.abs(fi.aprovechamiento - f0.aprovechamiento) / Math.max(1, f0.aprovechamiento);
    if (dd > dif) [dif, cual] = [dd, `${f0.id}: ${fmt(f0.aprovechamiento, 6)} / ${fmt(fi.aprovechamiento, 6)}`];
  }
  console.log(`  invertido el orden: ${c0.filas.length}/${ci.filas.length} filas; mayor diferencia ${dif.toExponential(2)} ${cual}; cumple ${c0.cumple}/${ci.cumple}`);
  if (ps[1] === "P5") {
    console.log("  diagonal: lados del pilar en los ejes de la zapata:", a.D.eje.pilares.map((p) => `${p.pilar} ax=${fmt(p.ax)} ay=${fmt(p.ay)}`).join(", "), "(pilar real 0,40 × 0,40 girado 45°: perímetro real 1,60 m; el de la caja", fmt(2 * (a.D.eje.pilares[0]!.ax + a.D.eje.pilares[0]!.ay)), "m)");
    for (const x of c0.filas.filter((x) => x.id.startsWith("punzonamiento") || x.id.startsWith("transversal") || x.id === "cortante-x" || x.id.startsWith("flexion"))) console.log(`    ${x.id.padEnd(24)} ${fmt(x.aprovechamiento)} ${x.valor} | ${x.limite}`);
  }
}
