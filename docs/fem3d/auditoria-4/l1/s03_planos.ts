/**
 * L1 · s03: el plano y la tolerancia de `losa/planos-no-casan` (TOL_PLANOS = 1e-10 m).
 *  a) en qué dirección se mide la pendiente de «más de 45°»;
 *  b) un escalón real entre dos faldones: desde qué tamaño se avisa;
 *  c) una cubierta bien dibujada con las coordenadas redondeadas (al mm, a la micra…), girada 30°:
 *     dos aguas (plano por 2 y por 3 puntos) y cuatro aguas con cumbrera (dos trapecios y dos triángulos);
 *  d) la misma cubierta trasladada lejos del origen.
 */
import { planoDeLosa } from "../../../../src/compilador/inclinacion.ts";
import { cubierta, L } from "../../../../src/pruebas/cubiertas.ts";
import type { Losa, ModeloFisico, Vec2 } from "../../../../src/compilador/fisico.ts";
import { alabeo, comp, diag, nucleo, OP } from "./comun.ts";

await nucleo();

// a) la pendiente
console.log("a) pendiente: el plano por tres puntos con 0,75 según x y 0,75 según y (|∇z| = 1,06)");
{
  const r = planoDeLosa({ planta: "N1", plano: [{ x: 0, y: 0 }, { x: 1, y: 0, dz: 0.75 }, { x: 0, y: 1, dz: 0.75 }] }, () => 3);
  console.log("   →", JSON.stringify(r));
  const r2 = planoDeLosa({ planta: "N1", plano: [{ x: 0, y: 0 }, { x: 1, y: 0, dz: 0.7 }, { x: 0, y: 1, dz: 0.7 }] }, () => 3) as { pendiente: number };
  console.log("   0,70 y 0,70 → pendiente", r2.pendiente.toFixed(4), "(se mide |∇z|, la de máxima pendiente)");
}

// b) el escalón
console.log("\nb) escalón entre los dos faldones en la cumbrera (cubierta de pruebas, p = 0,3)");
for (const esc of [1e-2, 1e-3, 1e-6, 1e-9, 2e-10, 0.9e-10, 1e-11]) {
  const r = comp(cubierta({ p: 0.3, escalon: esc }), OP);
  let al = 0;
  if (r.valido) r.modelo.laminas!.forEach((_, i) => (al = Math.max(al, alabeo(r.modelo, i))));
  console.log(`   escalón ${esc.toExponential(1)} m: ${r.valido ? `compila (alabeo máx. ${al.toExponential(1)} m)` : "error"} · ${diag(r)}`);
}

// c) coordenadas redondeadas
const girar = (a: number) => {
  const [c, s] = [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)];
  return ([x, y]: Vec2): Vec2 => [c * x - s * y, s * x + c * y];
};
const red = (d: number) => (v: number) => Math.round(v / d) * d;

/** Dos aguas de 12 × 12 girada: contornos y pilares redondeados a `d`; el plano, por 2 o por 3 puntos (también redondeados). */
function dosAguas(giro: number, d: number, modo: "2" | "3" | "3-compartidos", mover: Vec2 = [0, 0]): ModeloFisico {
  const T0 = girar(giro);
  const R = red(d);
  const T = (q: Vec2): Vec2 => [R(T0(q)[0] + mover[0]), R(T0(q)[1] + mover[1])];
  const f = cubierta({ p: 0.3 });
  const p = 0.3;
  const e = 0.15;
  const pt = (x: number, y: number, dz?: number) => ({ x: T([x, y])[0], y: T([x, y])[1], ...(dz ? { dz } : {}) });
  const planoA: Losa["plano"] = modo === "2" ? [pt(0, 0), pt(L, 0, p * L)] : modo === "3" ? [pt(0, 0), pt(L, 0, p * L), pt(0, 9)] : [pt(L, -e, p * L), pt(L, 2 * L + e, p * L), pt(-e, -e, -p * e)];
  const planoB: Losa["plano"] = modo === "2" ? [pt(2 * L, 0), pt(L, 0, p * L)] : modo === "3" ? [pt(2 * L, 3), pt(L, 3, p * L), pt(2 * L, 9)] : [pt(L, -e, p * L), pt(L, 2 * L + e, p * L), pt(2 * L + e, -e, -p * e)];
  const cont = (x0: number, x1: number): Vec2[] => ([[x0, -e], [x1, -e], [x1, 2 * L + e], [x0, 2 * L + e]] as Vec2[]).map(T);
  return {
    ...f,
    pilares: f.pilares!.map((q) => ({ ...q, x: T([q.x, q.y])[0], y: T([q.x, q.y])[1], giro })),
    losas: [
      { ...f.losas![0]!, eje1: giro, contorno: cont(-e, L), plano: planoA },
      { ...f.losas![1]!, eje1: giro, contorno: cont(L, 2 * L + e), plano: planoB },
    ],
    cargas: [],
    casos: [{ id: "G", pesoPropio: true }],
  };
}

/** Cuatro aguas con cumbrera: planta de 16 × 12, cumbrera de (6, 6) a (10, 6), limatesas a 45°; por 3 puntos (los vértices). */
function cuatroAguas(giro: number, d: number, mover: Vec2 = [0, 0]): ModeloFisico {
  const T0 = girar(giro);
  const R = red(d);
  const T = (q: Vec2): Vec2 => [R(T0(q)[0] + mover[0]), R(T0(q)[1] + mover[1])];
  const p = 0.3;
  const h = p * 6;
  const [A, B, C, D, E, F]: Vec2[] = [[0, 0], [16, 0], [16, 12], [0, 12], [6, 6], [10, 6]];
  const pt = (q: Vec2, dz?: number) => ({ x: T(q)[0], y: T(q)[1], ...(dz ? { dz } : {}) });
  const losa = (id: string, c: Vec2[], plano: Losa["plano"], eje1: number): Losa => ({ id, planta: "N1", material: "H", espesor: 0.25, eje1: eje1 + giro, contorno: c.map(T), plano });
  return {
    plantas: [{ id: "N1", altura: null }, { id: "N0", altura: 3 }],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }],
    secciones: [{ id: "p", material: "H", forma: "rectangular", b: 0.3, h: 0.3 }],
    pilares: ([[0, 0], [8, 0], [16, 0], [0, 12], [8, 12], [16, 12], [0, 6], [16, 6], [6, 6], [10, 6]] as Vec2[]).map((q, i) => ({ id: `P${i + 1}`, x: T(q)[0], y: T(q)[1], giro, desde: "N0", hasta: "N1", seccion: "p" })),
    losas: [
      losa("S", [A!, B!, F!, E!], [pt(A!), pt(B!), pt(E!, h)], 0),
      losa("N", [C!, D!, E!, F!], [pt(C!), pt(D!), pt(F!, h)], 0),
      losa("O", [D!, A!, E!], [pt(D!), pt(A!), pt(E!, h)], 0),
      losa("E", [B!, C!, F!], [pt(B!), pt(C!), pt(F!, h)], 0),
    ],
    casos: [{ id: "G", pesoPropio: true }],
    cargas: [],
  };
}

console.log("\nc) la cubierta bien dibujada, con las coordenadas como las escribe un usuario");
const fila = (nombre: string, f: ModeloFisico) => {
  const r = comp(f, OP);
  const d = r.diagnosticos.find((x) => x.codigo === "losa/planos-no-casan");
  console.log(`   ${nombre.padEnd(62)} ${r.valido ? "compila" : "ERROR"} · ${diag(r)}${d ? ` · difieren ${(d.detalles as { diferencia: number }).diferencia.toExponential(2)} m` : ""}`);
};
for (const giro of [0, 30]) {
  for (const d of [1e-3, 1e-6, 1e-9, 1e-12]) {
    fila(`dos aguas, giro ${giro}°, coords a ${d.toExponential(0)} m, plano por 2 puntos`, dosAguas(giro, d, "2"));
    fila(`dos aguas, giro ${giro}°, coords a ${d.toExponential(0)} m, 3 puntos cualesquiera`, dosAguas(giro, d, "3"));
    fila(`dos aguas, giro ${giro}°, coords a ${d.toExponential(0)} m, 3 puntos (los 2 de la cumbrera)`, dosAguas(giro, d, "3-compartidos"));
    fila(`cuatro aguas con cumbrera, giro ${giro}°, coords a ${d.toExponential(0)} m, 3 vértices`, cuatroAguas(giro, d));
  }
}

console.log("\nd) trasladada lejos del origen (coordenadas exactas, sin redondear: d = 1e-15)");
for (const lejos of [0, 1000, 4000] as number[]) {
  for (const giro of [0, 30]) {
    fila(`dos aguas, giro ${giro}°, a (${lejos}; ${lejos}) m, 2 puntos`, dosAguas(giro, 1e-15, "2", [lejos, lejos]));
    fila(`dos aguas, giro ${giro}°, a (${lejos}; ${lejos}) m, 3 puntos (cumbrera)`, dosAguas(giro, 1e-15, "3-compartidos", [lejos, lejos]));
    fila(`cuatro aguas, giro ${giro}°, a (${lejos}; ${lejos}) m`, cuatroAguas(giro, 1e-15, [lejos, lejos]));
  }
}
