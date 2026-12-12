/**
 * L1 · s03b: una cubierta a dos aguas girada en planta, con las coordenadas redondeadas (lo que da un
 * calco de un DXF, redondeado a 1 mm por V2c4-c, o un usuario que teclea milímetros), y el `eje1`
 * calculado con la dirección exacta del plano redondeado para pasar `losa/eje1-inclinada`.
 * ¿Compila? ¿Qué error da, y en qué punto?
 *
 * Y el control: la misma cubierta sin girar con la cumbrera dibujada 1 mm fuera de escuadra.
 */
import { planoDeLosa } from "../../../../src/compilador/inclinacion.ts";
import { cubierta, L } from "../../../../src/pruebas/cubiertas.ts";
import type { Losa, ModeloFisico, Vec2 } from "../../../../src/compilador/fisico.ts";
import { comp, diag, nucleo, OP } from "./comun.ts";

await nucleo();
const e = 0.15;
const p = 0.3;

function dosAguas(giro: number, d: number, o: { pilaresCumbrera?: boolean; eje1?: "plano" | "giro"; modo?: "2" | "3" } = {}): ModeloFisico {
  const [c, s] = [Math.cos((giro * Math.PI) / 180), Math.sin((giro * Math.PI) / 180)];
  const R = (v: number) => Math.round(v / d) * d;
  const T = ([x, y]: Vec2): Vec2 => [R(c * x - s * y), R(s * x + c * y)];
  const f = cubierta({ p });
  const pt = (x: number, y: number, dz?: number) => ({ x: T([x, y])[0], y: T([x, y])[1], ...(dz ? { dz } : {}) });
  // Por 3 puntos: los dos vértices de la cumbrera (compartidos, con la misma cota) y un vértice del alero
  const planoA: Losa["plano"] = o.modo === "2" ? [pt(0, 0), pt(L, 0, p * L)] : [pt(L, -e, p * L), pt(L, 2 * L + e, p * L), pt(-e, -e, -p * e)];
  const planoB: Losa["plano"] = o.modo === "2" ? [pt(2 * L, 0), pt(L, 0, p * L)] : [pt(L, -e, p * L), pt(L, 2 * L + e, p * L), pt(2 * L + e, -e, -p * e)];
  const cont = (x0: number, x1: number): Vec2[] => ([[x0, -e], [x1, -e], [x1, 2 * L + e], [x0, 2 * L + e]] as Vec2[]).map(T);
  const eje = (pl: Losa["plano"]) => {
    if (o.eje1 === "giro") return giro;
    const r = planoDeLosa({ planta: "N1", plano: pl }, () => 3) as { gx: number; gy: number };
    return (Math.atan2(r.gy, r.gx) * 180) / Math.PI;
  };
  return {
    ...f,
    pilares: f.pilares!.filter((q) => o.pilaresCumbrera !== false || Math.abs(q.x - L) > 1e-9).map((q) => ({ ...q, x: T([q.x, q.y])[0], y: T([q.x, q.y])[1], giro })),
    losas: [
      { ...f.losas![0]!, eje1: eje(planoA), contorno: cont(-e, L), plano: planoA },
      { ...f.losas![1]!, eje1: eje(planoB), contorno: cont(L, 2 * L + e), plano: planoB },
    ],
    cargas: [],
    casos: [{ id: "G", pesoPropio: true }],
  };
}

const fila = (nombre: string, f: ModeloFisico) => {
  const r = comp(f, OP);
  const ds = r.diagnosticos.filter((x) => x.severidad === "error");
  console.log(`   ${nombre.padEnd(74)} ${r.valido ? "compila" : "ERROR"} · ${diag(r)}`);
  for (const x of ds.slice(0, 2)) console.log(`       ${x.codigo}: ${x.mensaje.slice(0, 210)}`);
};

console.log("Dos aguas (12 × 12, p = 30 %), girada, con las coordenadas redondeadas a d\n");
for (const giro of [30, 17]) {
  for (const d of [1e-3, 1e-4, 1e-6]) {
    fila(`giro ${giro}°, d = ${d.toExponential(0)} m, eje1 = el giro (${giro}°), 3 puntos (cumbrera compartida)`, dosAguas(giro, d, { eje1: "giro" }));
    fila(`giro ${giro}°, d = ${d.toExponential(0)} m, eje1 = el del plano, 3 puntos (cumbrera compartida)`, dosAguas(giro, d, { eje1: "plano" }));
    fila(`giro ${giro}°, d = ${d.toExponential(0)} m, eje1 = el del plano, 3 puntos, sin pilares en la cumbrera`, dosAguas(giro, d, { eje1: "plano", pilaresCumbrera: false }));
    fila(`giro ${giro}°, d = ${d.toExponential(0)} m, eje1 = el del plano, plano por 2 puntos`, dosAguas(giro, d, { eje1: "plano", modo: "2" }));
  }
}

console.log("\nControl sin girar: la cumbrera, dibujada 1 mm fuera de escuadra (un vértice en x = 6,001)");
{
  const f = cubierta({ p });
  const mover = (c: readonly Vec2[]): Vec2[] => c.map((q) => (Math.abs(q[0] - L) < 1e-9 && q[1] > L ? [L + 0.001, q[1]] : [q[0], q[1]]));
  const g: ModeloFisico = { ...f, losas: f.losas!.map((l) => ({ ...l, contorno: mover(l.contorno) })), cargas: [], casos: [{ id: "G", pesoPropio: true }] };
  fila("plano de A por 2 puntos (según x) y de B por 3: los de las pruebas", g);
}
