/**
 * L6: los pilares bajo un faldón en las consultas y las comprobaciones.
 *  - la longitud del tramo (`Consultas.pilar().longitud`, la del pandeo del acero) y la libre (la del
 *    hormigón) frente a la real entre nudos;
 *  - un pilar de acero bajo la cumbrera: Nby/Nbz con la altura de planta frente a su longitud real;
 *  - los desplomes (d/h) de la planta de la cubierta: con qué h;
 *  - un pilar de acero partido por una rampa: ¿queda pendiente, como el de hormigón?
 *   bun docs/fem3d/auditoria-4/l6/pilares.ts
 */
import type { ModeloFisico, Seccion } from "../../../../src/compilador/fisico.ts";
import { comprobarTramoAcero } from "../../../../src/comprobaciones/comprobar/pilaresAcero.ts";
import { demandasPilar } from "../../../../src/comprobaciones/demandas/pilares.ts";
import { comprobarPilares } from "../../../../src/comprobaciones/pilares.ts";
import { rampa } from "../../../../src/pruebas/rampas.ts";
import { CATALOGO_ACERO, esSerieI } from "../../../../src/secciones/catalogoAcero.ts";
import { edificio, f2, nucleo, pct, resolver } from "./comun.ts";

await nucleo();

function seccionCatalogo(id: string, material = "S275"): Seccion {
  const e = CATALOGO_ACERO.find((x) => x.id === id);
  if (!e) throw new Error(`${id} no está en el catálogo`);
  return (esSerieI(e.serie) ? { id, material, forma: "I", perfil: e.perfil } : { id, material, forma: "perfil", serie: e.serie, perfil: e.perfil }) as Seccion;
}

console.log("══ 1. Pilares de hormigón bajo la cubierta al 60 % (cumbrera a +3,60): longitudes del tramo de la cubierta");
{
  const x = resolver(edificio({ p: 0.6, plantas: 1, vigas: true }), { tamanoMalla: 0.75 });
  console.log("pilar | longitud (consulta) | libre (cabeza.s − base.s) | entre nudos (real) | canto del nudo");
  for (const p of ["P4", "P5", "P6"]) {
    const d = demandasPilar(x.q, p);
    if (!d.valido) throw new Error("demandas");
    const t = d.valor.tramos.find((y) => y.planta === "C")!;
    const [na, nb] = [x.r.mapeo.nudosPilar[`${p}@C`]!, x.r.mapeo.nudosPilar[`${p}@F1`]!];
    const real = x.r.modelo.nudos[na]!.z - x.r.modelo.nudos[nb]!.z;
    console.log(`${p} | ${f2(t.longitud, 3)} | ${f2(t.longitudLibre, 3)} | ${f2(real, 3)} | ${f2(real - t.longitudLibre, 3)}`);
  }
  // desplomes de la planta C con el caso Q… con una combinación cualquiera: G
  const fG = new Float64Array(x.q.nl);
  fG[0] = 1;
  const d = x.q.desplomes("C", fG);
  if (d.valido) console.log(`   desplomes de C: altura que divide = ${f2(d.valor.altura, 3)} m para todos los pilares (P5 mide ${f2(3 + 3.6, 2)} m)`);
}

console.log("\n══ 2. Pilares de acero HEB 140 bajo la cubierta al 60 % (cumbrera a +3,60 m: el pilar central mide 6,60 m y la planta, 3,00)");
{
  const b = edificio({ p: 0.6, plantas: 1, vigas: true, cm: 1.5 });
  const f = {
    ...b,
    materiales: [...b.materiales, { id: "S275", tipo: "acero" }],
    secciones: [...b.secciones, seccionCatalogo("HEB140")],
    // los pilares, de hormigón hasta F1 y de acero en el tramo de la cubierta
    pilares: b.pilares!.map((p) => ({ ...p, tramos: { C: "HEB140" } })),
  } as ModeloFisico;
  let x;
  try {
    x = resolver(f, { tamanoMalla: 0.75 });
  } catch (err) {
    // sin `tramos`: todo el pilar de acero
    console.log("   (con tramos por planta no compila: " + String(err).slice(0, 200) + "); todo el pilar de acero");
    x = resolver({ ...f, pilares: b.pilares!.map((p) => ({ ...p, seccion: "HEB140" })) } as ModeloFisico, { tamanoMalla: 0.75 });
  }
  const c = comprobarPilares(x.q, undefined, undefined, { filas: true });
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("; "));
  console.log("pilar | longitud usada | longitud real | fila | aprovechamiento con la usada | con la real | dif. | cumple (programa) | cumple (real)");
  for (const p of ["P4", "P5", "P2"]) {
    const d = demandasPilar(x.q, p);
    if (!d.valido) throw new Error("demandas");
    const t = d.valor.tramos.find((y) => y.planta === "C")!;
    const [na, nb] = [x.r.mapeo.nudosPilar[`${p}@C`]!, x.r.mapeo.nudosPilar[`${p}@F1`]!];
    const real = x.r.modelo.nudos[na]!.z - x.r.modelo.nudos[nb]!.z;
    const [a, r] = [comprobarTramoAcero(t, undefined, d.valor.betaUno), comprobarTramoAcero({ ...t, longitud: real }, undefined, d.valor.betaUno)];
    const delPrograma = c.valor.pilares.find((y) => y.pilar === p)!.tramos.find((y) => y.planta === "C")!;
    for (const id of ["Nby", "Nbz", "int1", "int2"]) {
      const [fa, fr] = [a.filas.find((y) => y.id.startsWith(id)), r.filas.find((y) => y.id.startsWith(id))];
      if (!fa || !fr) continue;
      console.log(`${p} | ${f2(t.longitud, 2)} | ${f2(real, 2)} | ${fa.id} | ${f2(fa.aprovechamiento, 3)} | ${f2(fr.aprovechamiento, 3)} | ${pct(fa.aprovechamiento, fr.aprovechamiento)} | ${a.cumple} | ${r.cumple}`);
    }
    console.log(`   ${p} en comprobarPilares: «${delPrograma.texto}» cumple ${delPrograma.cumple}, aprovechamiento ${f2(delPrograma.aprovechamiento ?? NaN, 3)} (${delPrograma.manda?.id}); pendientes: ${delPrograma.pendientes.map((y) => y.motivo).join("; ") || "ninguno"}`);
  }
}

console.log("\n══ 3. Un pilar partido por una rampa: de hormigón y de acero");
for (const acero of [false, true]) {
  const b = rampa({ pilaresLado: true, vigas: true });
  const f = {
    ...b,
    materiales: [...b.materiales, { id: "S275", tipo: "acero" }],
    secciones: [...b.secciones, seccionCatalogo("HEB200")],
    pilares: b.pilares!.map((p) => (acero && p.id.startsWith("PL") ? { ...p, seccion: "HEB200" } : p)),
    casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
    cargas: b.cargas!.filter((c) => c.caso === "Q"),
  } as ModeloFisico;
  const x = resolver(f, { tamanoMalla: 0.75 });
  const c = comprobarPilares(x.q, undefined, undefined, { filas: true, proponer: true, ids: ["PL1"] });
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("; "));
  for (const t of c.valor.pilares[0]!.tramos) console.log(`   PL1 (${acero ? "acero" : "hormigón"}) tramo ${t.plantaBase}→${t.planta}: origen ${t.origen}, cumple ${t.cumple}, aprovechamiento ${f2(t.aprovechamiento ?? NaN, 3)}; pendientes: ${t.pendientes.map((y) => y.motivo).join("; ") || "ninguno"}`);
  const tr = x.q.pilar("PL1");
  if (tr.valido) for (const t of tr.valor) console.log(`      consulta: tramo ${t.plantaBase}→${t.planta} longitud ${f2(t.longitud)} ${t.partido ? "(partido)" : ""}`);
}
