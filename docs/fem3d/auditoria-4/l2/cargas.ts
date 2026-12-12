/**
 * L2, las cargas y los apoyos: qué llega a la rampa y qué se pierde. De cada caso, la resultante de las
 * reacciones frente a la cuenta a mano, y adónde ha ido la carga (cotas de las láminas cargadas).
 */
import type { CargaFisica, ModeloFisico, Vec2 } from "../../../../src/compilador/fisico.ts";
import { H, rampa, X0, X1, Y0, Y1 } from "../../../../src/pruebas/rampas.ts";
import { comp, fmt, iniciar, OP, reaccion, resolver, type Valido } from "./util.ts";

await iniciar();
const A = (X1 - X0) * (Y1 - Y0); // 24 m² en planta
const AL1 = 96 - A;
const k = Math.hypot(1, H / (X1 - X0)); // 1/cos θ
const R = (x0: number, x1: number, y0: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

function probar(nombre: string, cargas: CargaFisica[], esperado: [number, number, number] | null, extra: Partial<ModeloFisico> = {}, quitar: string[] = []): void {
  const f0 = rampa();
  const f: ModeloFisico = {
    ...f0,
    casos: [{ id: "G", pesoPropio: true }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }, { id: "CM" }, { id: "HZ" }],
    cargas,
    ...extra,
    losas: (extra.losas ?? f0.losas!).filter((l) => !quitar.includes(l.id)),
  } as ModeloFisico;
  console.log(`\n=== ${nombre}`);
  let r;
  try {
    r = comp(f, OP, nombre, true);
  } catch {
    return;
  }
  if (!r.valido) return;
  const m = (r as Valido).modelo;
  const { casos } = resolver(m);
  if (!casos) return;
  for (const c of [1, 2, 3]) {
    const caso = m.casos[c]!;
    const nl = caso.laminas?.length ?? 0;
    const nn = caso.nodales?.length ?? 0;
    const nb = caso.barras?.length ?? 0;
    if (!nl && !nn && !nb) continue;
    const Rr = [0, 1, 2].map((g) => -reaccion(m, casos[c]!, g));
    // cotas (mín y máx) de los nudos de las láminas cargadas, por losa
    const porLosa = new Map<string, [number, number, number]>();
    for (const cl of caso.laminas ?? []) {
      const l = m.laminas![cl.lamina]!;
      const id = l.id.split(":")[0]!;
      const zs = l.nudos.map((n) => m.nudos[n]!.z);
      const v = porLosa.get(id) ?? [Infinity, -Infinity, 0];
      porLosa.set(id, [Math.min(v[0], ...zs), Math.max(v[1], ...zs), v[2] + 1]);
    }
    const nod = (caso.nodales ?? []).map((n) => `nudo z=${fmt(m.nudos[n.nudo]!.z, 2)} f=[${n.f.map((v) => fmt(v, 2)).join(",")}]`);
    console.log(`  >> caso ${caso.id}: resultante de las cargas (−ΣR) = [${Rr.map((v) => fmt(v, 4)).join(", ")}]${c === 1 || esperado ? "" : ""}; láminas cargadas: ${[...porLosa].map(([id, v]) => `${id} ×${v[2]} (z ${fmt(v[0], 2)}…${fmt(v[1], 2)})`).join(", ") || "—"}${nod.length ? `; nodales: ${nod.slice(0, 4).join(" | ")}` : ""}${nb ? `; de barra: ${nb}` : ""}`);
  }
  if (esperado) console.log(`     a mano: Q −Fz = ${fmt(esperado[0], 4)}; CM −Fz = ${fmt(esperado[1], 4)}; H = ${fmt(esperado[2], 4)}`);
}

// C1. superficie sin zona ni losa en P1: a L1 y a R, una vez cada una
probar("C1. superficie de toda la planta P1 (sin zona ni losa): Q en proyección, CM real", [
  { tipo: "superficie", id: "q", caso: "Q", planta: "P1", q: [0, 0, -1] },
  { tipo: "superficie", id: "cm", caso: "CM", planta: "P1", q: [0, 0, -1] },
], [AL1 + A, AL1 + A * k, 0]);

// C2. con una zona que cubre toda la planta y sin losa: ¿la rampa se queda sin carga, con aviso?
probar("C2. superficie con zona = toda la planta (0..12 × 0..8), sin losa", [
  { tipo: "superficie", id: "q", caso: "Q", planta: "P1", zona: R(0, 12, 0, 8), q: [0, 0, -1] },
  { tipo: "superficie", id: "cm", caso: "CM", planta: "P1", zona: R(0, 12, 0, 8), q: [0, 0, -1] },
], [AL1 + A, AL1 + A * k, 0]);

// C2b. con una zona dibujada justo sobre la rampa (x 3..9, y 2..6), sin losa
probar("C2b. superficie con zona = el contorno de la rampa, sin nombrar la losa", [
  { tipo: "superficie", id: "q", caso: "Q", planta: "P1", zona: R(X0, X1, Y0, Y1), q: [0, 0, -1] },
], [A, 0, 0]);

// C3. zona + losa R (media rampa)
probar("C3. superficie con losa R y zona = media rampa (x 3..6)", [
  { tipo: "superficie", id: "q", caso: "Q", planta: "P1", losa: "R", zona: R(X0, 6, Y0, Y1), q: [0, 0, -1] },
  { tipo: "superficie", id: "cm", caso: "CM", planta: "P1", losa: "R", zona: R(X0, 6, Y0, Y1), q: [0, 0, -1] },
], [A / 2, (A / 2) * k, 0]);

// C3b. medida forzada
probar("C3b. medida forzada: Q real y CM en proyección sobre R", [
  { tipo: "superficie", id: "q", caso: "Q", planta: "P1", losa: "R", q: [0, 0, -1], medida: "real" },
  { tipo: "superficie", id: "cm", caso: "CM", planta: "P1", losa: "R", q: [0, 0, -1], medida: "proyeccion" },
] as CargaFisica[], [A * k, A, 0]);

// C4. lineal en P1 a través de la rampa (x = 6, y 2..6)
probar("C4. lineal en P1 dentro de la rampa (x = 6, de y = 2 a 6), 1 kN/m", [
  { tipo: "lineal", id: "l", caso: "CM", planta: "P1", puntos: [[6, Y0], [6, Y1]], q: [0, 0, -1] },
], [0, 4, 0]);

// C4b. lineal a lo largo de la pendiente (y = 4, de x = 3 a 9)
probar("C4b. lineal en P1 a lo largo de la rampa (y = 4, de x = 3 a 9), 1 kN/m (por metro en planta, declarado)", [
  { tipo: "lineal", id: "l", caso: "CM", planta: "P1", puntos: [[X0, 4], [X1, 4]], q: [0, 0, -1] },
], [0, 6, 0]);

// C5. puntual en P1 dentro de la rampa y puntual en P0 bajo ella
probar("C5. puntual en P1 en (6, 4) [a la rampa] y puntual en P0 en (6, 4) [a L0]", [
  { tipo: "puntual", id: "p1", caso: "Q", planta: "P1", x: 6, y: 4, F: [0, 0, -10] },
  { tipo: "puntual", id: "p0", caso: "CM", planta: "P0", x: 6, y: 4, F: [0, 0, -10] },
], [10, 10, 0]);

// C6. lineal que cruza la costura de arriba: de la rampa a la losa L1 (y = 4, de x = 8 a 10)
probar("C6. lineal en P1 que pasa de la rampa a L1 (y = 4, de x = 8 a 10), 1 kN/m", [
  { tipo: "lineal", id: "l", caso: "CM", planta: "P1", puntos: [[8, 4], [10, 4]], q: [0, 0, -1] },
], [0, 2, 0]);

// C6b. lineal que cruza toda la planta por encima de la rampa (y = 4, de x = 0 a 12)
probar("C6b. lineal en P1 de lado a lado (y = 4, de x = 0 a 12): un tabique dibujado de una vez", [
  { tipo: "lineal", id: "l", caso: "CM", planta: "P1", puntos: [[0, 4], [12, 4]], q: [0, 0, -1] },
], [0, 12, 0]);

// C7. lineal por el borde lateral de la rampa (y = 2, de x = 3 a 9): un peto
probar("C7. lineal en P1 por el borde lateral de la rampa (y = 2, de x = 3 a 9): ¿a la rampa o al borde del hueco de L1?", [
  { tipo: "lineal", id: "l", caso: "CM", planta: "P1", puntos: [[X0, Y0], [X1, Y0]], q: [0, 0, -1] },
], [0, 6, 0]);

// C8. puntual horizontal en P1 dentro de la rampa
probar("C8. puntual horizontal en P1 en (6, 4), dentro de la rampa", [
  { tipo: "puntual", id: "h", caso: "HZ", planta: "P1", x: 6, y: 4, F: [10, 0, 0] },
], [0, 0, 10]);

// C9. apoyo puntual en P1 dentro de la rampa
probar("C9. apoyo puntual dibujado en P1 en (6, 4) (dentro de la rampa): ¿a qué cota apoya?", [
  { tipo: "superficie", id: "q", caso: "Q", planta: "P1", losa: "R", q: [0, 0, -1] },
], [A, 0, 0], { apoyos: [{ id: "AP", planta: "P1", x: 6, y: 4, coartados: [false, false, true, false, false, false] }] } as Partial<ModeloFisico>);

// C10. apoyo lineal de arranque dibujado en P0 CON losa L0 debajo (va a L0) y sin ella
probar("C10. apoyo lineal en P0 sobre el arranque, con L0", [
  { tipo: "superficie", id: "q", caso: "Q", planta: "P1", losa: "R", q: [0, 0, -1] },
], [A, 0, 0], { apoyosLineales: [{ id: "AL", planta: "P0", puntos: [[X0, Y0], [X0, Y1]], coartados: [false, false, true, false, false, false] }] } as Partial<ModeloFisico>);

// C11. apoyo lineal en P0 que cubre sólo media costura, sin L0
probar("C11. sin L0: apoyo lineal en P0 sólo en media costura (y 2..4)", [
  { tipo: "superficie", id: "q", caso: "Q", planta: "P1", losa: "R", q: [0, 0, -1] },
], [A, 0, 0], { apoyosLineales: [{ id: "AL", planta: "P0", puntos: [[X0, Y0], [X0, 4]], coartados: [true, true, true, false, false, false] }] } as Partial<ModeloFisico>, ["L0"]);

// C12. sin L0: apoyo lineal en P0 más largo que la costura (y 0..8)
probar("C12. sin L0: apoyo lineal en P0 más largo que el arranque (y 0..8)", [
  { tipo: "superficie", id: "q", caso: "Q", planta: "P1", losa: "R", q: [0, 0, -1] },
], [A, 0, 0], { apoyosLineales: [{ id: "AL", planta: "P0", puntos: [[X0, 0], [X0, 8]], coartados: [true, true, true, false, false, false] }] } as Partial<ModeloFisico>, ["L0"]);

// C13. sin L0: una carga lineal en P0 sobre el arranque (va a la rampa, dice el documento)
probar("C13. sin L0: apoyo lineal y carga lineal en P0 sobre el arranque", [
  { tipo: "lineal", id: "l", caso: "CM", planta: "P0", puntos: [[X0, Y0], [X0, Y1]], q: [0, 0, -1] },
], [0, 4, 0], { apoyosLineales: [{ id: "AL", planta: "P0", puntos: [[X0, Y0], [X0, Y1]], coartados: [true, true, true, false, false, false] }] } as Partial<ModeloFisico>, ["L0"]);

// C4c/C4d. lineales con los extremos dentro de la rampa (sin tocar su contorno)
probar("C4c. lineal en P1 dentro de la rampa sin tocar su borde (x = 6, de y = 2,5 a 5,5)", [
  { tipo: "lineal", id: "l", caso: "CM", planta: "P1", puntos: [[6, 2.5], [6, 5.5]], q: [0, 0, -1] },
], [0, 3, 0]);
probar("C4d. lineal en P1 a lo largo de la rampa sin tocar su borde (y = 4, de x = 3,5 a 8,5)", [
  { tipo: "lineal", id: "l", caso: "CM", planta: "P1", puntos: [[3.5, 4], [8.5, 4]], q: [0, 0, -1] },
], [0, 5, 0]);
// C4e. un extremo en el borde y otro dentro
probar("C4e. lineal en P1 con un extremo en el borde lateral y otro dentro (x = 6, de y = 2 a 5)", [
  { tipo: "lineal", id: "l", caso: "CM", planta: "P1", puntos: [[6, 2], [6, 5]], q: [0, 0, -1] },
], [0, 3, 0]);
// C5b. puntual en P1 sobre el borde lateral de la rampa (y = 2): ¿a la rampa (z = 4,5) o a L1 (z = 6)?
probar("C5b. puntual en P1 en (6, 2), en el borde lateral de la rampa = borde del hueco de L1", [
  { tipo: "puntual", id: "p1", caso: "Q", planta: "P1", x: 6, y: 2, F: [0, 0, -10] },
], [10, 0, 0]);
