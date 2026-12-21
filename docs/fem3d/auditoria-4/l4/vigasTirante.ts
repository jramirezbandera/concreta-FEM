/**
 * L4 (hipótesis original, véase el cierre en §15): las vigas-tirante de la cubierta de losas con vigas (VX0, VX1: 240 y 217 kN de tracción). La
 * comprobación de vigas (`comprobar/vigas.ts`) pone la fila «flexotracción» sólo en la cara que
 * tracciona por el momento, con el mayor momento de la zona y su N concomitante. Aquí, por fuerza bruta:
 * en cada sección (21 por barra) y cada combinación de ELU, la tracción de cada capa con el modelo de
 * dos capas (N en el centro de la sección):
 *    T_inf = N·(h/2 − c')/z + My/z,   T_sup = N·(d − h/2)/z − My/z     (z = d − c')
 * frente a As·fyd de la armadura propuesta en su zona. Aprovechamiento > 1: la capa no puede con lo suyo.
 *
 *   bun docs/fem3d/auditoria-4/l4/vigasTirante.ts
 */
import { cubierta } from "../../../../src/pruebas/cubiertas.ts";
import { demandasViga } from "../../../../src/comprobaciones/demandas/vigas.ts";
import { comprobarViga, armaduraZona } from "../../../../src/comprobaciones/comprobar/vigas.ts";
import { proponerVano } from "../../../../src/comprobaciones/armar/vigas.ts";
import { armadoViga, areaBarra } from "../../../../src/comprobaciones/armado.ts";
import { cargada, elu, f1, f3, nucleo, resolver } from "./comun.ts";

await nucleo();
for (const p of [0.1, 0.3]) {
  const f = cargada(cubierta({ p, vigas: true }));
  const { c, q } = resolver(f);
  const E = elu(q);
  const fyd = 500 / 1.15;
  console.log(`\n== cubierta de losas con vigas, ${100 * p} %`);
  for (const id of ["VX0", "VX1", "VY1"]) {
    const d = demandasViga(q, id);
    if (!d.valido) throw new Error("sin demandas");
    const props = d.valor.vanos.map((v) => proponerVano(d.valor, v));
    let k = 0;
    const cv = comprobarViga(d.valor, () => (props[k++]!.armado ? armadoViga(props[k - 1]!.armado!) : null));
    const filas = cv.vanos.flatMap((v) => v.filas);
    const peor = filas.reduce((m, x) => (Number.isFinite(x.aprovechamiento) ? Math.max(m, x.aprovechamiento) : m), 0);
    const ft = filas.filter((x) => x.id.endsWith("flexotraccion")).reduce((m, x) => Math.max(m, x.aprovechamiento), 0);
    const [h, rec] = [500, 30];
    let peorCapa = { u: 0, cara: "", s: NaN, N: NaN, M: NaN, comb: "", zona: "", arm: "" };
    for (const b of c.mapeo.piezas[id]!) {
      const sb = c.mapeo.barras[b]!.s;
      for (let ci = 0; ci < E.factores.length; ci++) {
        const dg = q.diagramaBarra(b, E.factores[ci]!) as unknown as { L: number; esfuerzosEn(x: number, lado?: -1 | 1): ArrayLike<number> };
        for (let i = 0; i <= 20; i++) {
          const x = (dg.L * i) / 20;
          const s = sb[1] + x;
          const vi = d.valor.vanos.findIndex((v) => s >= v.desde - 1e-6 && s <= v.hasta + 1e-6);
          if (vi < 0) continue;
          const v = d.valor.vanos[vi]!;
          // Corte de cara: sólo el límite desde el vano, excluyendo el interior del apoyo.
          if (sb[2] <= v.desde + 1e-8 || sb[1] >= v.hasta - 1e-8) continue;
          const a = props[vi]!.armado;
          if (!a) continue;
          const u = (s - v.desde) / (v.hasta - v.desde);
          const zona = u < 0.25 ? "inicio" : u > 0.75 ? "fin" : "centro";
          const { superior, cercos } = armaduraZona(armadoViga(a), zona);
          const inferior = a.inferior;
          const e = dg.esfuerzosEn(x, i === 0 ? 1 : -1);
          const [N, My] = [e[0]!, e[4]!];
          if (!(N > 1)) continue;
          const di = h - rec - cercos.diametro - inferior.diametro / 2;
          const cs = rec + cercos.diametro + superior.diametro / 2;
          if (Bun.env.ORACULO) console.log(JSON.stringify([p, id, s, N, My, cs, di, superior.n, superior.diametro, inferior.n, inferior.diametro, ft]));
          const z = di - cs;
          // My > 0: tracciona la cara inferior
          const Ti = (N * (h / 2 - cs)) / z + (My * 1000) / z;
          const Ts = (N * (di - h / 2)) / z - (My * 1000) / z;
          const [Ri, Rs] = [(inferior.n * areaBarra(inferior.diametro) * fyd) / 1000, (superior.n * areaBarra(superior.diametro) * fyd) / 1000];
          for (const [cara, T, R, arm] of [["inferior", Ti, Ri, `${inferior.n}Ø${inferior.diametro}`], ["superior", Ts, Rs, `${superior.n}Ø${superior.diametro}`]] as const)
            if (T / R > peorCapa.u) peorCapa = { u: T / R, cara, s, N, M: My, comb: E.nombres[ci]!, zona, arm };
        }
      }
    }
    console.log(
      `   ${id}: comprobación: peor fila ${f3(peor)} (flexotracción ${f3(ft)}), cumple=${cv.vanos.every((v) => v.cumple)} | fuerza bruta, capa peor: ${f3(peorCapa.u)} (${peorCapa.cara}, ${peorCapa.arm}, zona ${peorCapa.zona}, s = ${f1(peorCapa.s)} m, N = ${f1(peorCapa.N)} kN, My = ${f1(peorCapa.M)} kN·m, ${peorCapa.comb})`,
    );
  }
}
