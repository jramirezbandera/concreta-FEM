/**
 * L3, pregunta «el corte»: el plano, el origen, el ancho real y el signo de M, V y N.
 *
 * (1) El faldón de 6 × 2 m sobre tres apoyos lineales (el de franjas-li.test.ts), con las franjas según
 *     la pendiente, girado un ángulo cualquiera en planta (0° y 30°) y con pendientes del 10 al 100 %.
 *     En el apoyo intermedio, la suma de las franjas frente al cuerpo libre con las reacciones (exacto);
 *     en las estaciones de paso, frente a la viga continua de dos vanos (M y N).
 * (2) El faldón de 2 × 8 m que salva la luz en horizontal (franjas a través de la pendiente), girado
 *     0° y 30°: mx por metro real frente a p·cos θ·y·(b − y)/2.
 */
import type { ModeloFisico } from "../../../../src/compilador/fisico.ts";
import { giro, nucleo, resolver, tabla } from "./comun.ts";

await nucleo();
const [t, GAMMA_M, q] = [0.25, 20, 5];
const material = { id: "M", tipo: "general" as const, E: 3e7, G: 1.5e7, peso: GAMMA_M };
const casos: ModeloFisico["casos"] = [{ id: "G", pesoPropio: true }, { id: "S", accion: { tipo: "S", psi: "nieve-hasta-1000" } }, { id: "CM" }];

console.log("(1) Faldón sobre tres apoyos, franjas según la pendiente: apoyo intermedio (suma de franjas − cuerpo libre) y estaciones de paso");
const filas: (string | number)[][] = [];
for (const g of [0, 30])
  for (const p of [0.1, 0.3, 0.6, 1.0]) {
    const { T } = giro(g);
    const [a, b] = [6, 2];
    const f: ModeloFisico = {
      plantas: [{ id: "N1", altura: null, diafragma: "ninguno" }, { id: "N0", altura: 3 }],
      materiales: [material],
      secciones: [],
      pilares: [],
      losas: [{ id: "F", planta: "N1", material: "M", espesor: t, eje1: g, contorno: [T([0, 0]), T([a, 0]), T([a, b]), T([0, b])], plano: [{ x: T([0, 1])[0], y: T([0, 1])[1] }, { x: T([a, 1])[0], y: T([a, 1])[1], dz: p * a }] }],
      apoyosLineales: [
        { id: "bajo", planta: "N1", puntos: [T([0, 0]), T([0, b])], coartados: [true, true, true, false, false, false] },
        { id: "medio", planta: "N1", puntos: [T([a / 2, 0]), T([a / 2, b])], coartados: [false, false, true, false, false, false] },
        { id: "alto", planta: "N1", puntos: [T([a, 0]), T([a, b])], coartados: [false, false, true, false, false, false] },
      ],
      casos,
      cargas: [
        { tipo: "superficie", id: "nieve", caso: "S", planta: "N1", losa: "F", q: [0, 0, -q] },
        { tipo: "superficie", id: "solado", caso: "CM", planta: "N1", losa: "F", q: [0, 0, -q] },
      ],
    };
    const cos = 1 / Math.hypot(1, p);
    const sen = p * cos;
    const w = [(GAMMA_M * t) / cos, q, q / cos];
    const R = resolver(f, { tamanoMalla: 0.25 });
    const fr = R.ef.franjas("F").filter((x) => x.direccion === 1);
    const est = fr.map((x) => R.ef.estaciones(x.id)!);
    // s de un nudo: su x antes del giro
    const { c: cg, s: sg } = giro(g);
    const sDe = (n: { x: number; y: number }) => n.x * cg + n.y * sg;
    let [eM, eV, eN, ePM, ePN] = [0, 0, 0, 0, 0];
    for (const lado of [-1, 1] as const) {
      const es = est.map((x) => x.estaciones.find((e) => e.tipo === "apoyo" && Math.abs(e.s - a / 2) < 1e-9 && e.lado === lado)!);
      if (es.some((e) => !e || !e.valido)) throw new Error("sin estación de apoyo");
      R.casos.forEach((c, k) => {
        const reac = (x: number) => (R.r.modelo.apoyos ?? []).filter((ap) => Math.abs(sDe(R.r.modelo.nudos[ap.nudo]!) - x) < 1e-6).reduce((s, ap) => s + c.reacciones[6 * ap.nudo + 2]!, 0);
        const Rr = lado === -1 ? reac(0) : reac(a);
        const W = w[k]! * b * (a / 2);
        const M = Rr * (a / 2) - (W * (a / 2)) / 2;
        const Fz = -(Rr - W);
        const [N, V] = [Fz * (lado === -1 ? sen : -sen), Fz * cos];
        const suma = (de: (e: (typeof es)[number]) => number) => es.reduce((s, e) => s + de(e) * e.anchoEnLosa, 0);
        const esc = Math.abs(w[k]! * b * a);
        eM = Math.max(eM, Math.abs(suma((e) => e.medios[3 * k]!) - M) / (esc * a));
        eN = Math.max(eN, Math.abs(suma((e) => e.axiles![k]!) - N) / esc);
        // el signo de V es el del corte (el del lado tomado): con x hacia el otro lado, V = Fz·cos
        eV = Math.max(eV, Math.abs(suma((e) => e.cortantes[k]!) - V) / esc);
      });
    }
    // paso
    R.casos.forEach((c, k) => {
      const R0 = (R.r.modelo.apoyos ?? []).filter((ap) => Math.abs(sDe(R.r.modelo.nudos[ap.nudo]!)) < 1e-6).reduce((s, ap) => s + c.reacciones[6 * ap.nudo + 2]!, 0) / b;
      const Rm = (R.r.modelo.apoyos ?? []).filter((ap) => Math.abs(sDe(R.r.modelo.nudos[ap.nudo]!) - a / 2) < 1e-6).reduce((s, ap) => s + c.reacciones[6 * ap.nudo + 2]!, 0) / b;
      const [Mmax, Nmax] = [(w[k]! * a * a) / 32, w[k]! * (a / 2) * sen];
      for (const x of est)
        for (const e of x.estaciones.filter((e) => e.tipo === "paso" && e.valido)) {
          const V = R0 - w[k]! * e.s + (e.s > a / 2 ? Rm : 0);
          const M = R0 * e.s - (w[k]! * e.s * e.s) / 2 + (e.s > a / 2 ? Rm * (e.s - a / 2) : 0);
          ePM = Math.max(ePM, Math.abs(e.medios[3 * k]! - M) / Mmax);
          if (e.s > 0.5 && e.s < a - 0.5 && Math.abs(e.s - a / 2) > 0.5) ePN = Math.max(ePN, Math.abs(e.axiles![k]! - -V * sen) / Nmax);
        }
    });
    filas.push([`${g}°`, `${p * 100} %`, fr.length, eM.toExponential(1), eV.toExponential(1), eN.toExponential(1), `${(ePM * 100).toFixed(2)} %`, `${(ePN * 100).toFixed(2)} %`]);
  }
tabla(["giro", "pendiente", "franjas", "apoyo: ΔM/(W·a)", "ΔV/W", "ΔN/W", "paso: ΔM/Mmáx", "ΔN/Nmáx"], filas);

console.log("\n(2) Faldón que salva la luz en horizontal (franjas a través de la pendiente): mx por metro real y ancho");
const filas2: (string | number)[][] = [];
for (const g of [0, 30])
  for (const p of [0.1, 0.5, 1.0]) {
    const { T, c: cg, s: sg } = giro(g);
    const [a, b] = [2, 8];
    const f: ModeloFisico = {
      plantas: [{ id: "N1", altura: null, diafragma: "ninguno" }, { id: "N0", altura: 3 }],
      materiales: [material],
      secciones: [],
      pilares: [],
      losas: [{ id: "F", planta: "N1", material: "M", espesor: t, eje1: g, contorno: [T([0, 0]), T([a, 0]), T([a, b]), T([0, b])], plano: [{ x: T([0, 1])[0], y: T([0, 1])[1] }, { x: T([a, 1])[0], y: T([a, 1])[1], dz: p * a }] }],
      apoyosLineales: [
        { id: "uno", planta: "N1", puntos: [T([0, 0]), T([a, 0])], coartados: [true, true, true, false, false, false] },
        { id: "otro", planta: "N1", puntos: [T([0, b]), T([a, b])], coartados: [false, false, true, false, false, false] },
      ],
      casos,
      cargas: [
        { tipo: "superficie", id: "nieve", caso: "S", planta: "N1", losa: "F", q: [0, 0, -q] },
        { tipo: "superficie", id: "solado", caso: "CM", planta: "N1", losa: "F", q: [0, 0, -q] },
      ],
    };
    void cg;
    void sg;
    const cos = 1 / Math.hypot(1, p);
    const sen = p * cos;
    const pr = [GAMMA_M * t, q * cos, q];
    const ar = a / cos;
    const R = resolver(f, { tamanoMalla: 0.25 });
    const fr = R.ef.franjas("F").filter((x) => x.direccion === 2);
    const es = fr.map((x) => R.ef.estaciones(x.id)!.estaciones.filter((e) => e.valido && e.s > 1 && e.s < b - 1));
    let [eM, eA, eN, eT] = [0, 0, 0, 0];
    R.casos.forEach((_, k) => {
      const Mmax = (pr[k]! * cos * b * b) / 8;
      const Mp = (y: number) => (pr[k]! * sen * ar * y * (b - y)) / 2;
      es[0]!.forEach((e, j) => {
        const o = es[1]![j]!;
        const M = (pr[k]! * cos * e.s * (b - e.s)) / 2;
        eM = Math.max(eM, Math.abs((e.medios[3 * k]! + o.medios[3 * k]!) / 2 - M) / Mmax);
        eA = Math.max(eA, Math.abs(e.anchoEnLosa - ar / 2));
        const n = (Mp(e.s) * 12 * (ar / 4)) / ar ** 3;
        // la franja de abajo (t menores con giro 0: x menores), traccionada
        eN = Math.max(eN, Math.abs(e.axiles![k]! - n) / Math.abs(n));
        const v = pr[k]! * sen * (b / 2 - e.s);
        eT = Math.max(eT, Math.abs(Math.abs(e.rasantes![k]!) - Math.abs(v)) / ((pr[k]! * sen * b) / 2));
      });
    });
    filas2.push([`${g}°`, `${p * 100} %`, fr.length, `${(eM * 100).toFixed(2)} %`, eA.toExponential(1), `${(eN * 100).toFixed(1)} %`, `${(eT * 100).toFixed(1)} %`]);
  }
tabla(["giro", "pendiente", "franjas", "Δmx/Mmáx", "Δancho (m)", "Δn/n (mitad baja)", "Δrasante/máx"], filas2);
