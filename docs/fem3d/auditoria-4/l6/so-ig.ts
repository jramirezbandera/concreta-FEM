/**
 * L6: el segundo orden global y la imperfección global con la cubierta inclinada (nudos fuera del
 * diafragma, a cotas distintas).
 *  - M_H y M_Pδ del programa frente a una cuenta independiente: M_H = Σ F·(z − z0) con las cargas nodales
 *    del viento; M_Pδ(CM) = m·Σ p·A_real/4·δ nudo a nudo con las láminas (la carga muerta, por superficie real);
 *  - la imperfección: θ, l, m; ΣH = θ·ΣP; la altura de su resultante.
 *   bun docs/fem3d/auditoria-4/l6/so-ig.ts
 */
import type { ModeloFisico } from "../../../../src/compilador/fisico.ts";
import { rampa } from "../../../../src/pruebas/rampas.ts";
import { edificio, f2, nucleo, pct, reaccion, resolver } from "./comun.ts";

await nucleo();

for (const p of [0, 0.3, 0.6]) {
  const f = edificio({ p, plantas: 1, viento: true, vigas: true, cm: 1.5 });
  const x = resolver(f, { tamanoMalla: 0.75 });
  console.log(`\n══ cubierta al ${100 * p} % sobre un forjado, con el viento del programa`);
  const so = x.q.segundoOrdenCalculado();
  const ids = x.q.fisico.casos.map((c) => c.id);
  const kCM = ids.indexOf("CM");
  const nudos = x.r.modelo.nudos;
  // la carga muerta, nudo a nudo: 1,5 kN/m² por la superficie real de cada lámina de losa, a cuartos
  const P = new Float64Array(nudos.length);
  x.r.modelo.laminas!.forEach((l, i) => {
    if (!x.r.mapeo.laminas![i]!.losa) return;
    const X = l.nudos.map((n) => nudos[n]!);
    const d1 = [X[2]!.x - X[0]!.x, X[2]!.y - X[0]!.y, X[2]!.z - X[0]!.z];
    const d2 = [X[3]!.x - X[1]!.x, X[3]!.y - X[1]!.y, X[3]!.z - X[1]!.z];
    const A = 0.5 * Math.hypot(d1[1]! * d2[2]! - d1[2]! * d2[1]!, d1[2]! * d2[0]! - d1[0]! * d2[2]!, d1[0]! * d2[1]! - d1[1]! * d2[0]!);
    for (const n of l.nudos) P[n]! += (1.5 * A) / 4;
  });
  const Ptot = P.reduce((a, b) => a + b, 0);
  console.log(`   ΣP de CM por láminas ${f2(Ptot, 3)} kN; reacción del caso ${f2(reaccion(x, kCM)[2]!, 3)} kN (lo que cae en el ancho de las vigas va a ellas: la cuenta por láminas es una cota inferior)`);
  console.log("hipótesis | z0 | V | M_H programa | M_H a mano | dif. | M_Pδ(CM) programa | a mano (láminas) | dif. | C(G) | C(CM) | C(Q)");
  for (const h of so.horizontales.filter((y) => /^W\+[XY]\+e$|^IMP-X\(G\)$/.test(y.caso))) {
    const kc = x.r.modelo.casos.findIndex((c) => c.id === h.caso);
    const u = x.res.casos[kc]!.u;
    let MH = 0;
    for (const n of x.r.modelo.casos[kc]!.nodales ?? []) MH += (h.direccion[0] * n.f[0]! + h.direccion[1] * n.f[1]!) * (nudos[n.nudo]!.z - h.z0);
    let MP = 0;
    for (let n = 0; n < nudos.length; n++) MP += P[n]! * (h.direccion[0] * u[6 * n]! + h.direccion[1] * u[6 * n + 1]!);
    MP *= so.opciones.multiplicador;
    const esW = h.caso.startsWith("W");
    console.log(
      `${h.caso} | ${f2(h.z0)} | ${f2(h.V, 2)} | ${f2(h.MH, 3)} | ${esW ? f2(MH, 3) : "—"} | ${esW ? pct(h.MH, MH) : "—"} | ${f2(h.MPdelta[kCM]!, 5)} | ${f2(MP, 5)} | ${pct(h.MPdelta[kCM]!, MP)} | ${f2(h.C[ids.indexOf("G")]!, 5)} | ${f2(h.C[kCM]!, 5)} | ${f2(h.C[ids.indexOf("Q")]!, 5)}`,
    );
  }
  const s = x.q.segundoOrden();
  if (s.valido) console.log(`   lo peor: ${s.valor.maximos.map((m) => `${m.caso} Q ${f2(m.Q, 4)} γz ${f2(m.coeficiente ?? NaN, 4)}`).slice(0, 4).join("; ")}`);
  // la imperfección
  const im = x.q.imperfeccion()!;
  console.log(`   imperfección: θ = 1/${f2(1 / im.inclinacion, 1)}, l = ${f2(im.altura)} m (α_h ${f2(im.alfaH, 4)}), m = ${im.elementos} (${im.planta}; α_m ${f2(im.alfaM, 4)})`);
  for (const de of ["G", "CM"]) {
    const [kd, kg] = [x.r.modelo.casos.findIndex((c) => c.id === `IMP-X(${de})`), x.r.modelo.casos.findIndex((c) => c.id === de)];
    const [Rd, Rg] = [reaccion(x, kd), reaccion(x, kg)];
    console.log(`   IMP-X(${de}): ΣH = ${f2(-Rd[0]!, 5)} kN; θ·ΣP = ${f2(im.inclinacion * Rg[2]!, 5)} kN; altura de la resultante (My/ΣH) = ${f2(Rd[4]! / Rd[0]!, 3)} m`);
  }
}

// La rampa con pilares partidos: m de la imperfección y el segundo orden
{
  const base = rampa({ pilaresLado: true, vigas: true });
  const f = { ...base, casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }], cargas: base.cargas!.filter((c) => c.caso === "Q") } as ModeloFisico;
  const x = resolver(f, { tamanoMalla: 0.75 });
  const im = x.q.imperfeccion()!;
  console.log(`\n══ rampa con dos pilares partidos (8 pilares): imperfección θ = 1/${f2(1 / im.inclinacion, 1)}, l = ${f2(im.altura)} m, m = ${im.elementos} (${im.planta})`);
  const so = x.q.segundoOrdenCalculado();
  for (const h of so.horizontales) console.log(`   ${h.caso}: z0 ${f2(h.z0)}, V ${f2(h.V, 3)}, M_H ${f2(h.MH, 3)}, altura ${f2(h.MH / h.V, 3)} m`);
  const [kd, kg] = [x.r.modelo.casos.findIndex((c) => c.id === "IMP-X(G)"), x.r.modelo.casos.findIndex((c) => c.id === "G")];
  console.log(`   IMP-X(G): ΣH = ${f2(-reaccion(x, kd)[0]!, 5)}; θ·ΣP = ${f2(im.inclinacion * reaccion(x, kg)[2]!, 5)}`);
}
