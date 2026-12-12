/**
 * Coordinador · un muro bajo una cubierta inclinada (su cabeza sigue al faldón: en la cumbrera sube
 * 1,80 m o 3,60 m sobre la cota de la planta). ¿Hasta dónde llegan sus franjas de armado, sus tramos de
 * pandeo y su comprobación? `franjasMuros.ts` toma como cabeza la cota de la planta (`cotas[m.kh]`).
 *
 * Modelo: `cubierta({ p, muro: true })`: el muro M va de (0; 3) a (12; 3), a través de la cumbrera (x = 6).
 *
 * bun docs/fem3d/auditoria-4/c/muro_hastial.ts
 */
import { cubierta } from "../../../../src/pruebas/cubiertas.ts";
import { demandasMuro } from "../../../../src/comprobaciones/demandas/muros.ts";
import { armadoMuroObra, comprobarMuro } from "../../../../src/comprobaciones/comprobar/muros.ts";
import { proponerMuro } from "../../../../src/comprobaciones/armar/muros.ts";
import { cargada, nucleo, resolver } from "../l4/comun.ts";

await nucleo();

for (const p of [0, 0.3, 0.6]) {
  console.log(`\n=== muro bajo la cubierta, pendiente ${100 * p} %`);
  let R: ReturnType<typeof resolver>;
  try {
    R = resolver(cargada(cubierta({ p, muro: true })));
  } catch (e) {
    console.log(`  ${(e as Error).message.split("\n").slice(0, 3).join(" | ")}`);
    continue;
  }
  const { c, q } = R;
  const m = c.modelo;
  // La malla del muro: sus láminas y hasta dónde llegan
  const lam = (m.laminas ?? []).filter((l) => l.id.startsWith("M:") || l.id.startsWith("M/") || l.id.startsWith("M@"));
  const ids = new Set((m.laminas ?? []).map((l) => l.id.split(":")[0]));
  const zs = lam.flatMap((l) => l.nudos.map((n) => m.nudos[n]!.z));
  const area = lam.reduce((s, l) => {
    const P = l.nudos.map((n) => m.nudos[n]!);
    const [a, b] = [[P[2]!.x - P[0]!.x, P[2]!.y - P[0]!.y, P[2]!.z - P[0]!.z], [P[3]!.x - P[1]!.x, P[3]!.y - P[1]!.y, P[3]!.z - P[1]!.z]];
    return s + 0.5 * Math.hypot(a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!);
  }, 0);
  console.log(`  prefijos de láminas: ${[...ids].join(", ")}`);
  console.log(`  láminas del muro: ${lam.length}; z de ${Math.min(...zs).toFixed(3)} a ${Math.max(...zs).toFixed(3)}; área ${area.toFixed(3)} m² (rectángulo 12 × 3 = 36; con el hastial, ${(36 + 6 * 6 * p).toFixed(3)})`);

  // Franjas
  const fr = q.franjasMuro("M");
  if (!fr.valido) {
    console.log(`  franjasMuro no válido: ${fr.diagnosticos.map((d) => d.codigo).join(", ")}`);
    continue;
  }
  let zMaxV = -Infinity;
  let zMaxH = -Infinity;
  let noValidas = 0;
  let total = 0;
  const tipos = new Map<string, number>();
  for (const f of fr.valor) {
    const r = q.franjaMuro(f.id);
    if (!r.valido) {
      console.log(`  ${f.id}: no válida (${r.diagnosticos.map((d) => d.codigo).join(", ")})`);
      continue;
    }
    for (const e of r.valor.estaciones) {
      total++;
      if (!e.valido) noValidas++;
      tipos.set(e.tipo, (tipos.get(e.tipo) ?? 0) + 1);
      if (f.direccion === "vertical") zMaxV = Math.max(zMaxV, e.l);
    }
    if (f.direccion === "horizontal") zMaxH = Math.max(zMaxH, f.t1);
  }
  const verticales = fr.valor.filter((f) => f.direccion === "vertical");
  const horizontales = fr.valor.filter((f) => f.direccion === "horizontal");
  console.log(`  franjas: ${verticales.length} verticales (l de ${Math.min(...verticales.map((f) => f.l0)).toFixed(2)} a ${Math.max(...verticales.map((f) => f.l1)).toFixed(2)}) y ${horizontales.length} horizontales (cotas hasta ${zMaxH.toFixed(2)})`);
  console.log(`  estaciones: ${total} (${noValidas} no válidas); por tipo: ${[...tipos].map(([k, v]) => `${k} ${v}`).join(", ")}; la más alta de las verticales, z = ${zMaxV.toFixed(3)}`);
  // La franja vertical del centro (bajo la cumbrera): su estación de «cabeza»
  const central = verticales.find((f) => f.t0 <= 6 && f.t1 >= 6) ?? verticales[Math.floor(verticales.length / 2)]!;
  const rc = q.franjaMuro(central.id);
  if (rc.valido) {
    const cab = rc.valor.estaciones.filter((e) => e.tipo === "cabeza" || e.tipo === "cota");
    for (const e of cab) console.log(`  ${central.id} (s de ${central.t0.toFixed(2)} a ${central.t1.toFixed(2)}): estación «${e.tipo}» en z = ${e.l.toFixed(3)}, lado ${e.lado}, válida ${e.valido}, n(G) = ${e.membrana[0]!.toFixed(2)} kN/m, mx(G) = ${e.medios[0]!.toFixed(3)}; el muro llega ahí a z = ${(3 + 6 * p).toFixed(2)}`);
  }

  // Machones, base, pandeo y comprobación
  const d = demandasMuro(q, "M");
  if (!d.valido) {
    console.log(`  demandasMuro no válido: ${d.diagnosticos.map((x) => `${x.codigo}: ${x.mensaje.slice(0, 160)}`).join(" | ")}`);
    continue;
  }
  console.log(`  plantas del muro (tramos entre forjados): ${JSON.stringify(d.valor.plantas).slice(0, 300)}`);
  const fd = d.valor.franjas.find((f) => f.id === central.id) as unknown as Record<string, unknown> | undefined;
  if (fd) console.log(`  demandas de ${central.id}: claves ${Object.keys(fd).join(", ")}; pandeo ${JSON.stringify(fd.pandeo ?? fd.tramos ?? null).slice(0, 300)}`);
  const pr = proponerMuro(d.valor);
  if (!pr.armado) {
    console.log(`  sin propuesta: ${JSON.stringify(pr).slice(0, 200)}`);
    continue;
  }
  const cm = comprobarMuro(d.valor, armadoMuroObra(pr.armado));
  console.log(`  propuesto: cumple=${cm.cumple}, aprovechamiento ${cm.aprovechamiento.toFixed(3)}, pendientes: ${cm.pendientes.map((x) => x.motivo.slice(0, 140)).join(" | ") || "ninguno"}`);
  const pand = cm.filas.filter((f) => /pandeo/i.test(f.id) || /pandeo/i.test(f.descripcion)).slice(0, 3);
  for (const f of pand) console.log(`    ${f.id}: ${f.descripcion.slice(0, 200)} → ${f.aprovechamiento.toFixed(3)}`);
}
