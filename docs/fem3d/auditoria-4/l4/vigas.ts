/**
 * L4: las vigas de hormigón de una cubierta inclinada llevan axil. ¿Qué hace `comprobar/vigas.ts`?
 *  (a) cubierta de losas con vigas (cubierta({p, vigas})): axilSinValor, el axil medido y la fila de flexotracción;
 *  (b) cubierta de viguetas (paños inclinados, LI-h): lo mismo.
 * Para cada viga: el axil de ELU (mayor tracción y mayor compresión, de las barras, combinación a combinación)
 * frente a lo que la comprobación ve.
 *
 *   bun docs/fem3d/auditoria-4/l4/vigas.ts
 */
import { cubierta, cubiertaViguetas } from "../../../../src/pruebas/cubiertas.ts";
import { demandasViga } from "../../../../src/comprobaciones/demandas/vigas.ts";
import { comprobarViga } from "../../../../src/comprobaciones/comprobar/vigas.ts";
import { proponerVano } from "../../../../src/comprobaciones/armar/vigas.ts";
import { armadoViga } from "../../../../src/comprobaciones/armado.ts";
import { cargada, elu, f1, f3, nucleo, resolver } from "./comun.ts";
import type { ModeloFisico } from "../../../../src/compilador/fisico.ts";

await nucleo();

function medir(nombre: string, f: ModeloFisico) {
  const { c, r, q } = resolver(f);
  const E = elu(q);
  console.log(`\n== ${nombre}`);
  console.log(`   avisos de compilación: ${c.diagnosticos.filter((d) => d.severidad !== "info").map((d) => d.codigo).join(", ") || "—"}`);
  const vigas = (f.vigas ?? []).map((v) => v.id);
  console.log("   viga   axilSinValor   N+ máx (kN)   N− máx (kN)   filas flexotracción   peor fila (sin axil)   pendientes");
  for (const id of vigas) {
    const pv = q.viga(id);
    if (!pv.valido) continue;
    // El axil de las barras de la viga, combinación a combinación (sin sismo: lineal)
    const barras = c.mapeo.piezas[id]!;
    let [nmax, nmin] = [-Infinity, Infinity];
    for (const fac of E.factores) {
      for (const b of barras) {
        for (const k of [0, 6]) {
          let n = 0;
          r.casos.forEach((cs, i) => (n += (fac[i] ?? 0) * cs.esfuerzosBarras[12 * b + k]!));
          // [N, Vy, Vz, T, My, Mz] de cada extremo, con el convenio de la barra (N > 0, tracción)
          const N = n;
          nmax = Math.max(nmax, N);
          nmin = Math.min(nmin, N);
        }
      }
    }
    const d = demandasViga(q, id);
    if (!d.valido) {
      console.log(`   ${id}: sin demandas (${d.diagnosticos.map((x) => x.codigo).join(",")})`);
      continue;
    }
    // Proponer y comprobar
    const armados = new Map<number, ReturnType<typeof proponerVano>>();
    d.valor.vanos.forEach((v, i) => armados.set(i, proponerVano(d.valor, v)));
    let k = 0;
    const cv = comprobarViga(d.valor, () => {
      const p = armados.get(k++);
      return p?.armado ? armadoViga(p.armado) : null;
    });
    const filas = cv.vanos.flatMap((v) => v.filas);
    const ft = filas.filter((x) => x.id.endsWith("flexotraccion"));
    const peorFt = ft.reduce((m, x) => Math.max(m, x.aprovechamiento), 0);
    const peor = filas.filter((x) => !x.id.endsWith("flexotraccion")).reduce((m, x) => (Number.isFinite(x.aprovechamiento) ? Math.max(m, x.aprovechamiento) : m), 0);
    // Lo mismo, forzando que el axil tiene valor (lo que haría la comprobación si lo viera)
    k = 0;
    const cf = comprobarViga({ ...d.valor, axilSinValor: false }, () => {
      const p = armados.get(k++);
      return p?.armado ? armadoViga(p.armado) : null;
    });
    const ftF = cf.vanos.flatMap((v) => v.filas).filter((x) => x.id.endsWith("flexotraccion"));
    const peorFtF = ftF.reduce((m, x) => Math.max(m, x.aprovechamiento), 0);
    const pendF = [...new Set(cf.vanos.flatMap((v) => v.pendientes.map((p) => p.motivo.slice(0, 40))))].filter((x) => x.includes("compresi"));
    const pend = [...new Set(cv.vanos.flatMap((v) => v.pendientes.map((p) => p.motivo.slice(0, 60))))];
    console.log(
      `   ${id.padEnd(5)}  ${String(pv.valor.axilSinValor).padEnd(12)}   ${f1(nmax).padStart(9)}     ${f1(nmin).padStart(9)}     ${String(ft.length).padStart(3)} (máx ${f3(peorFt)})         ${f3(peor)}   cumple=${cv.vanos.every((v) => v.cumple)}  ${pend.join(" | ")}  || forzando el axil: ${ftF.length} filas (máx ${f3(peorFtF)}) cumple=${cf.vanos.every((v) => v.cumple)} ${pendF.join("|")}`,
    );
  }
}

medir("cubierta de LOSAS con vigas, 30 %", cargada(cubierta({ p: 0.3, vigas: true })));
medir("cubierta de VIGUETAS (paños inclinados), 30 %, viguetas según la pendiente", cargada(cubiertaViguetas({ p: 0.3 })));
medir("cubierta de VIGUETAS (paños inclinados), 30 %, viguetas según la horizontal", cargada(cubiertaViguetas({ p: 0.3, direccion: 90 })));
medir("cubierta de VIGUETAS horizontal (control)", cargada(cubiertaViguetas({})));
