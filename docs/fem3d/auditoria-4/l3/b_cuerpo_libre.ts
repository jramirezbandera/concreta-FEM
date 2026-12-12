/**
 * L3, «el corte»: ¿la suma de las franjas en una estación cualquiera (de paso, no un apoyo) da el cuerpo
 * libre? ¿El momento y el axil son por metro real?
 *
 * La cubierta a dos aguas de la fase sobre nueve pilares, sin vigas, con la carga CM (1,5 kN/m² en
 * proyección: sin peso de los pilares). El cuerpo libre se cierra con las reacciones de las bases de los
 * pilares del lado tomado y la carga, sin nada del motor de cortes:
 * - dirección 1 (según la pendiente): la parte de A con x < s0 y los pilares P1, P4 y P7;
 * - dirección 2 (según la horizontal): la parte de A y de B con y < s0 y los pilares P1, P2 y P3. Aquí
 *   entran el axil (según y), el cortante (según la normal de cada faldón) y el rasante (según la línea
 *   de máxima pendiente de cada uno).
 */
import { cubierta, L } from "../../../../src/pruebas/cubiertas.ts";
import { nucleo, resolver, tabla } from "./comun.ts";

await nucleo();
const E = 0.15;
const filas1: (string | number)[][] = [];
const filas2: (string | number)[][] = [];
for (const h of [0.75, 0.375])
  for (const p of [0.3, 1.0]) {
    const f = cubierta({ p, medida: "proyeccion" });
    const R = resolver(f, { tamanoMalla: h }, { ancho: 0.25 });
    const k = 1; // CM
    const kd = Math.hypot(1, p);
    const c = R.casos[k]!;
    const base = (id: string) => {
      const n = R.r.mapeo.nudosPilar[`${id}@N0`]!;
      return Array.from(c.reacciones.subarray(6 * n, 6 * n + 6));
    };
    const suma = (ids: string[]) => ids.map(base).reduce((a, b) => a.map((x, i) => x + b[i]!), [0, 0, 0, 0, 0, 0]);

    // Dirección 1: la estación de paso más cercana a x = 3
    {
      const fr = R.ef.franjas("A").filter((x) => x.direccion === 1);
      const ests = fr.map((x) => R.ef.estaciones(x.id)!.estaciones);
      const s0 = ests[0]!.filter((e) => e.tipo === "paso" && e.valido).reduce((a, e) => (Math.abs(e.s - 3.05) < Math.abs(a - 3.05) ? e.s : a), Infinity);
      const es = ests.map((x) => x.find((e) => Math.abs(e.s - s0) < 1e-9 && e.valido)!);
      const S = (de: (e: (typeof es)[number]) => number) => es.reduce((a, e) => a + de(e) * e.anchoEnLosa, 0);
      const [M, V, N, ancho] = [S((e) => e.medios[3 * k]!), S((e) => e.cortantes[k]!), S((e) => e.axiles![k]!), S(() => 1)];
      const Rb = suma(["P1", "P4", "P7"]);
      const W = 1.5 * (s0 + E) * (2 * L + 2 * E);
      const xc = (s0 - E) / 2;
      const z0 = 3 + p * s0;
      const Mref = -z0 * Rb[0]! + s0 * Rb[2]! + Rb[4]! + (xc - s0) * W;
      const Nref = (-Rb[0]! + p * (W - Rb[2]!)) / kd;
      const Vref = (p * Rb[0]! + (W - Rb[2]!)) / kd;
      filas1.push([h, `${p * 100} %`, s0, ancho, (2 * L + 2 * E), M, Mref, `${((M / Mref - 1) * 100).toFixed(2)} %`, N, Nref, `${((N / Nref - 1) * 100).toFixed(2)} %`, Math.abs(V), Math.abs(Vref), `${((Math.abs(V) / Math.abs(Vref) - 1) * 100).toFixed(2)} %`]);
    }
    // Dirección 2: la estación de paso más cercana a y = 3, en A y en B
    {
      const todo: { e: NonNullable<ReturnType<typeof R.ef.estaciones>>["estaciones"][number]; losa: "A" | "B"; xc: number }[] = [];
      let s0 = NaN;
      for (const losa of ["A", "B"] as const) {
        const fr = R.ef.franjas(losa).filter((x) => x.direccion === 2);
        for (const x of fr) {
          const ests = R.ef.estaciones(x.id)!.estaciones;
          if (Number.isNaN(s0)) s0 = ests.filter((e) => e.tipo === "paso" && e.valido).reduce((a, e) => (Math.abs(e.s - 3.05) < Math.abs(a - 3.05) ? e.s : a), Infinity);
          const e = ests.find((q) => Math.abs(q.s - s0) < 1e-9 && q.valido);
          if (!e) throw new Error(`sin estación en ${x.id}`);
          todo.push({ e, losa, xc: (x.t0 + x.t1) / 2 });
        }
      }
      const zref = 3;
      let [Fy, Fz, Fx, Mx, anchoA, anchoB] = [0, 0, 0, 0, 0, 0];
      for (const { e, losa, xc } of todo) {
        const b = e.anchoEnLosa;
        const sg = losa === "A" ? -1 : 1; // Y de la losa: (−1, 0, sg·p)/k
        const [n, v, tr, mx] = [e.axiles![k]!, e.cortantes[k]!, e.rasantes![k]!, e.medios[3 * k]!];
        Fy += n * b;
        // la normal: A (−p, 0, 1)/k; B (p, 0, 1)/k
        Fz += (v / kd + (tr * sg * p) / kd) * b;
        Fx += ((v * (losa === "A" ? -p : p)) / kd - tr / kd) * b;
        const zi = 3 + p * (losa === "A" ? xc : 2 * L - xc);
        Mx += (mx * b) / kd - (zi - zref) * n * b;
        if (losa === "A") anchoA += b;
        else anchoB += b;
      }
      const Rb = suma(["P1", "P2", "P3"]);
      const W = 1.5 * (s0 + E) * (2 * L + 2 * E);
      const yc = (s0 - E) / 2;
      // ΣF = 0 y ΣMx = 0 del cuerpo (reacciones + carga + sección)
      const FyRef = -Rb[1]!;
      const FzRef = W - Rb[2]!;
      const FxRef = -Rb[0]!;
      const MxRef = s0 * Rb[2]! - zref * Rb[1]! - Rb[3]! + (yc - s0) * W;
      filas2.push([h, `${p * 100} %`, s0, anchoA, (L + E) * kd, Fy, FyRef, Fz, FzRef, `${((Fz / FzRef - 1) * 100).toFixed(2)} %`, Fx, FxRef, Mx, MxRef, `${((Mx / MxRef - 1) * 100).toFixed(2)} %`]);
    }
  }
console.log("Dirección 1 (franjas según la pendiente): Σ franjas de A en una estación de paso frente al cuerpo libre");
tabla(["h", "p", "s0", "Σ ancho", "ancho real", "ΣM", "M libre", "ΔM", "ΣN", "N libre", "ΔN", "|ΣV|", "|V libre|", "ΔV"], filas1);
console.log("\nDirección 2 (franjas según la horizontal): Σ franjas de A y de B en una estación de paso frente al cuerpo libre");
tabla(["h", "p", "s0", "Σ ancho A", "ancho real A", "ΣFy (N)", "libre", "ΣFz", "libre", "ΔFz", "ΣFx", "libre", "ΣMx", "libre", "ΔMx"], filas2);
