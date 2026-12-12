/** L3: las dos partes del momento global de la dirección 2 (flexión y par de membrana), según la malla. */
import { cubierta, L } from "../../../../src/pruebas/cubiertas.ts";
import { nucleo, resolver, tabla } from "./comun.ts";
await nucleo();
const filas: (string | number)[][] = [];
for (const p of [0.3, 1.0])
  for (const h of [0.75, 0.375, 0.1875]) {
    const R = resolver(cubierta({ p, medida: "proyeccion" }), { tamanoMalla: h }, { ancho: 0.25 });
    const k = 1;
    const kd = Math.hypot(1, p);
    let [flex, memb, nmax, nmin] = [0, 0, -Infinity, Infinity];
    for (const losa of ["A", "B"] as const)
      for (const x of R.ef.franjas(losa).filter((q) => q.direccion === 2)) {
        const e = R.ef.estaciones(x.id)!.estaciones.find((q) => Math.abs(q.s - 3.1) < 1e-9 && q.valido)!;
        const xc = (x.t0 + x.t1) / 2;
        const zi = 3 + p * (losa === "A" ? xc : 2 * L - xc);
        flex += (e.medios[3 * k]! * e.anchoEnLosa) / kd;
        memb += -(zi - 3) * e.axiles![k]! * e.anchoEnLosa;
        nmax = Math.max(nmax, e.axiles![k]!);
        nmin = Math.min(nmin, e.axiles![k]!);
      }
    filas.push([`${p * 100} %`, h, flex, memb, flex + memb, nmax, nmin]);
  }
tabla(["p", "h", "Σ mx·b/k (flexión)", "−Σ z·N·b (membrana)", "total", "n máx", "n mín"], filas);
