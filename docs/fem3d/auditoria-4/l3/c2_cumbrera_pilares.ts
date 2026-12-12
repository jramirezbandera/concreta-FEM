/**
 * L3, «la cumbrera», en la cubierta de prueba de la fase (`cubierta({p})`, 2 × 2 vanos de 6 m sobre nueve
 * pilares, sin vigas): la losa es continua a través de la cumbrera (lámina plegada). Entre los pilares de
 * la cumbrera (P2, P5, P8), ¿qué momento hay en la cumbrera y cuál lee la franja?
 *
 * - El mx de la losa A por la recta de la cumbrera (x = 6) y por rectas paralelas a 0,15, 0,25 y 0,5 m,
 *   por campos, en el tramo entre pilares (y de 1,5 a 4,5) y en el metro de P5 (y de 5,5 a 6,5).
 * - Lo que leen las franjas X de A que pasan por ahí: su estación más cercana a la cumbrera y su mínimo.
 * - Lo mismo en la cubierta a cuatro aguas: la limatesa.
 */
import { Cortes } from "../../../../src/motor/cortes.ts";
import { CamposLaminas } from "../../../../src/motor/campos.ts";
import { cubierta, L, piramide } from "../../../../src/pruebas/cubiertas.ts";
import { nucleo, resolver, tabla } from "./comun.ts";

await nucleo();

for (const h of [0.75, 0.25]) {
  for (const p of [0.3, 0.6]) {
    const R = resolver(cubierta({ p }), { tamanoMalla: h });
    const k = 0; // peso propio
    const kd = Math.hypot(1, p);
    const cortes = new Cortes(R.r.modelo);
    const campos = new CamposLaminas(R.r.modelo);
    const mx = (s: number, t0: number, t1: number): number => {
      const z = p * s + 3;
      const c = cortes.cortar({ origen: [s, t0, z], x: [1 / kd, 0, p / kd], vz: [-p / kd, 0, 1 / kd], y: [0, t1 - t0], z: [0, 0], soloLaminas: true, metodo: "campos" }, R.casos, campos);
      return c.valido ? c.esfuerzos[6 * k + 4]! / (t1 - t0) : NaN;
    };
    console.log(`\nCubierta a dos aguas sin vigas, p = ${p * 100} %, h = ${h}: mx de A (kN·m/m, peso propio) por campos, según la distancia a la cumbrera`);
    const filas: (string | number)[][] = [];
    for (const [nombre, t0, t1] of [["entre pilares (y de 1,5 a 4,5)", 1.5, 4.5], ["franja de y = 3 (2,5 a 3,5)", 2.5, 3.5]] as const) {
      const v = [1e-3, 0.15, 0.25, 0.5, 1].map((d) => mx(L - d, t0, t1));
      filas.push([nombre, ...v, `${((v[1]! / v[0]! - 1) * 100).toFixed(1)} %`, `${((v[2]! / v[0]! - 1) * 100).toFixed(1)} %`]);
    }
    tabla(["tramo", "a 1 mm", "a 0,15", "a 0,25", "a 0,5", "a 1 m", "0,15/cumbrera", "0,25/cumbrera"], filas);

    // Lo que leen las franjas
    const fr = R.ef.franjas("A").filter((x) => x.direccion === 1 && x.t0 > 1.4 && x.t1 < 4.6);
    const f2: (string | number)[][] = [];
    for (const x of fr) {
      const r = R.ef.estaciones(x.id)!;
      const es = r.estaciones.filter((e) => e.valido);
      const u = es[es.length - 1]!;
      const min = Math.min(...es.map((e) => e.medios[3 * k]!));
      const ref = mx(L - 1e-3, x.t0, x.t1);
      f2.push([x.id, `${x.t0.toFixed(2)}–${x.t1.toFixed(2)}`, `${u.s.toFixed(3)} (${u.tipo})`, u.medios[3 * k]!, min, ref, `${((min / ref - 1) * 100).toFixed(1)} %`, [...new Set([...r.diagnosticos, ...es.flatMap((e) => e.diagnosticos)].map((d) => d.codigo))].join(",")]);
    }
    tabla(["franja", "t", "última estación", "su mx", "mx mínimo de la franja", "mx en la cumbrera (campos)", "mínimo/cumbrera − 1", "avisos"], f2);
  }
}

// La limatesa de la cubierta a cuatro aguas: el momento normal a la limatesa en la losa F1, por campos
{
  const p = 0.3;
  for (const h of [0.75, 0.25]) {
    const R = resolver(piramide(p), { tamanoMalla: h });
    const k = 0;
    const cortes = new Cortes(R.r.modelo);
    const campos = new CamposLaminas(R.r.modelo);
    // F1: contorno (−e, −e), (12 + e, −e), (6, 6); sube según +y. La limatesa derecha va de (12, 0) a (6, 6).
    // Un corte por una recta paralela a la limatesa, a d (en planta) hacia dentro de F1, entre los puntos a
    // 1/4 y 3/4 de su largo. La normal al corte en el plano de la losa: la horizontal ⟂ a la limatesa,
    // (1, 1)/√2 en planta, subida al plano
    const g = [0, p];
    const nrm = [-g[0]! / Math.hypot(1, p), -g[1]! / Math.hypot(1, p), 1 / Math.hypot(1, p)];
    const en = (d: number) => {
      const u = [1 / Math.SQRT2, 1 / Math.SQRT2];
      const gz = g[0]! * u[0]! + g[1]! * u[1]!;
      const kx = Math.hypot(1, gz);
      const X = [u[0]! / kx, u[1]! / kx, gz / kx] as [number, number, number];
      // el origen: el punto a 1/4 de la limatesa desde (12, 0), corrido −d·u
      const A = [12 - 1.5 - d * u[0]!, 1.5 - d * u[1]!];
      const z = 3 + p * A[1]!;
      // y = z × x; el largo, hacia (6, 6): se toma el rango en los dos sentidos y se queda el que da láminas
      const lar = 3 * Math.SQRT2 * Math.hypot(1, (-g[0]! + g[1]!) / Math.SQRT2);
      for (const y of [[0, lar], [-lar, 0]] as [number, number][]) {
        const c = cortes.cortar({ origen: [A[0]!, A[1]!, z], x: X, vz: nrm as [number, number, number], y, z: [0, 0], soloLaminas: true, metodo: "campos" }, R.casos, campos);
        if (c.valido && c.laminas.length) return c.esfuerzos[6 * k + 4]! / lar;
      }
      return NaN;
    };
    const v = [1e-3, 0.15, 0.25, 0.5, 1].map(en);
    console.log(`\nCubierta a cuatro aguas, p = 30 %, h = ${h}: momento normal a la limatesa en F1 (kN·m/m, peso propio), en su tramo central`);
    tabla(["a 1 mm", "a 0,15", "a 0,25", "a 0,5", "a 1 m"], [v]);
    // Lo que leen las franjas de F1 que acaban en ese tramo de la limatesa (x de 7,5 a 10,5): Wood–Armer superior
    for (const dir of [1, 2] as const) {
      const fr = R.ef.franjas("F1").filter((x) => x.direccion === dir);
      const filas: (string | number)[][] = [];
      for (const x of fr) {
        const r = R.ef.estaciones(x.id)!;
        const es = r.estaciones.filter((e) => e.valido);
        if (!es.length) continue;
        // las estaciones cuyo punto cae a menos de 0,6 m (en planta) de la limatesa x + y = 12, entre x = 7,5 y 10,5
        const cerca = es.filter((e) => Math.abs(e.punto[0] + e.punto[1] - 12) / Math.SQRT2 < 0.6 && e.punto[0] > 7.5 && e.punto[0] < 10.5);
        if (!cerca.length) continue;
        const env = R.ef.envolvente(x.id, [[1, 0, 0]])!;
        const sup = Math.max(...cerca.map((e) => env[es.indexOf(e) >= 0 ? r.estaciones.indexOf(e) : 0]!.superior));
        const u = cerca[cerca.length - 1]!;
        filas.push([x.id, `(${u.punto[0].toFixed(2)}; ${u.punto[1].toFixed(2)})`, u.anchoEnLosa, u.medios[0]!, u.medios[1]!, u.medios[2]!, sup]);
      }
      console.log(`  franjas de F1, dirección ${dir}: su última estación junto a la limatesa (mx, my, mxy) y el mayor Wood–Armer superior a menos de 0,6 m`);
      tabla(["franja", "punto", "ancho en losa", "mx", "my", "mxy", "W–A superior"], filas);
    }
  }
}
