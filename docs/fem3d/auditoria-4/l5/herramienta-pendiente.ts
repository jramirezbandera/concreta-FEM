/**
 * L5: la herramienta de la pendiente (un clic en el alero): el plano que escribe (`planoDesdeAlero`,
 * `ladoAlero`, el eje 1 de `forjadoConAlero`) en contornos girados, con coordenadas al milímetro (lo
 * que da calcar un DXF, V2c4-c), no rectangulares, y una rampa. ¿Compila siempre lo dibujado así?
 *
 * bun docs/fem3d/auditoria-4/l5/herramienta-pendiente.ts
 */
import { compilar } from "../../../../src/compilador/compilar.ts";
import type { Losa, ModeloFisico, Vec2 } from "../../../../src/compilador/fisico.ts";
import { inclinacionFisico } from "../../../../src/compilador/inclinacion.ts";
import { anguloTramo, ladoAlero, planoDesdeAlero } from "../../../../src/editor/dibujo/piezas.ts";
import { cubierta, piramide, L, e } from "../../../../src/pruebas/cubiertas.ts";
import { rampa } from "../../../../src/pruebas/rampas.ts";

const p = 0.3;
/** Como `forjadoConAlero` de piezas.ts: el plano desde el alero más cercano al clic y el eje 1 del alero si el de la losa no va según él. */
function conHerramienta(l: Losa, clic: Vec2, pend = p, dz0 = 0): Losa {
  const [a, b] = ladoAlero(l.contorno, clic);
  const { plano } = planoDesdeAlero(l.contorno, a, b, pend, dz0);
  const g = anguloTramo(a, b);
  const d = (((g - (l.eje1 ?? 0)) % 90) + 90) % 90;
  const eje1 = Math.min(d, 90 - d) <= 1e-6 ? l.eje1 : g;
  const { plano: _p, eje1: _e, ...resto } = l;
  return { ...resto, ...(eje1 ? { eje1 } : {}), plano };
}
function informe(titulo: string, m: ModeloFisico) {
  const c = compilar(m);
  const inc = inclinacionFisico(m);
  const er = c.diagnosticos.filter((d) => d.severidad === "error");
  console.log(`\n## ${titulo}`);
  for (const l of m.losas ?? []) if (l.plano) console.log(`  ${l.id}: eje1 ${l.eje1 ?? 0}; plano ${JSON.stringify(l.plano)}; pendiente ${inc.plano(l.id) ? (100 * inc.plano(l.id)!.pendiente).toFixed(6) : "—"} %`);
  console.log(`  compila: ${c.valido}${c.valido ? `; zmax ${Math.max(...c.modelo.nudos.map((n) => n.z)).toFixed(6)}` : ""}`);
  for (const d of er) console.log(`  ERROR ${d.codigo}: ${d.mensaje.slice(0, 230)}`);
}
const centro = (c: readonly Vec2[]): Vec2 => [c.reduce((s, q) => s + q[0], 0) / c.length, c.reduce((s, q) => s + q[1], 0) / c.length];
/** El punto medio del lado del contorno más alejado de `de` (el lado de fuera de un faldón: su alero). */
const lejos = (c: readonly Vec2[], de: Vec2): Vec2 => {
  let m: Vec2 = c[0]!;
  let d = -1;
  for (let i = 0; i < c.length; i++) {
    const q: Vec2 = [(c[i]![0] + c[(i + 1) % c.length]![0]) / 2, (c[i]![1] + c[(i + 1) % c.length]![1]) / 2];
    const x = Math.hypot(q[0] - de[0], q[1] - de[1]);
    if (x > d) [m, d] = [q, x];
  }
  return m;
};
const mm = (x: number) => Math.round(x * 1000) / 1000;
const alMilimetro = (m: ModeloFisico): ModeloFisico => ({
  ...m,
  pilares: m.pilares!.map((q) => ({ ...q, x: mm(q.x), y: mm(q.y) })),
  ...(m.vigas ? { vigas: m.vigas.map((v) => ({ ...v, puntos: v.puntos.map((q): Vec2 => [mm(q[0]), mm(q[1])]) })) } : {}),
  losas: m.losas!.map((l) => ({ ...l, contorno: l.contorno.map((q): Vec2 => [mm(q[0]), mm(q[1])]) })),
  cargas: m.cargas!.map((c) => (c.tipo === "puntual" ? { ...c, x: mm(c.x), y: mm(c.y) } : c)),
});
/** Los dos faldones de la cubierta, inclinados con la herramienta: un clic en el lado de fuera de cada uno. */
function dosAguas(m: ModeloFisico): ModeloFisico {
  // El alero de cada faldón (rectangular): el lado opuesto al que comparte con el otro (la cumbrera)
  const [A, B] = m.losas as [Losa, Losa];
  const alero = (l: Losa, otro: Losa): Vec2 => {
    const n = l.contorno.length;
    const cerca = (q: Vec2) => otro.contorno.some((r) => Math.hypot(r[0] - q[0], r[1] - q[1]) < 0.01);
    for (let i = 0; i < n; i++) {
      if (cerca(l.contorno[i]!) && cerca(l.contorno[(i + 1) % n]!)) {
        const [a, b] = [l.contorno[(i + 2) % n]!, l.contorno[(i + 3) % n]!];
        return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      }
    }
    throw new Error("sin cumbrera común");
  };
  return { ...m, losas: [conHerramienta({ ...A, plano: undefined } as Losa, alero(A, B)), conHerramienta({ ...B, plano: undefined } as Losa, alero(B, A))] };
}
void centro;

informe("dos aguas ortogonal, con la herramienta", dosAguas(cubierta({ p })));
for (const g of [30, 17.3, 45]) {
  informe(`dos aguas girada ${g}°, coordenadas exactas (doubles), con la herramienta`, dosAguas(cubierta({ p, giro: g })));
  informe(`dos aguas girada ${g}°, coordenadas al milímetro, con la herramienta`, dosAguas(alMilimetro(cubierta({ p, giro: g }))));
}
{
  // Control: la girada al milímetro, horizontal (sin plano), compila
  const m = alMilimetro(cubierta({ p: 0, giro: 30 }));
  const c = compilar(m);
  console.log(`\n## control: la girada 30° al milímetro, sin inclinar: compila ${c.valido} ${c.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.codigo).join()}`);
}
{
  // Cuatro aguas con la herramienta: cada triángulo, el clic en su lado de fuera
  const m = piramide(p);
  const cg: Vec2 = [L, L];
  informe("cuatro aguas ortogonal, con la herramienta", { ...m, losas: m.losas!.map((l) => conHerramienta({ ...l, plano: undefined } as Losa, lejos(l.contorno, cg))) });
}
{
  // Contorno en sentido horario y contorno no rectangular (trapecio) con el alero oblicuo
  const m = cubierta({ p });
  const A = m.losas![0]!;
  const horario: Losa = { ...A, contorno: [...A.contorno].reverse() };
  const mh: ModeloFisico = { ...m, losas: [conHerramienta({ ...horario, plano: undefined } as Losa, [-e, L]), conHerramienta({ ...m.losas![1]!, plano: undefined } as Losa, [2 * L + e, L])] };
  informe("dos aguas, el contorno de A en sentido horario", mh);
  const trapecio: Vec2[] = [[0, 0], [8, 0], [6, 5], [1, 5]];
  const base = cubierta({});
  const t: ModeloFisico = {
    ...base,
    pilares: trapecio.map((q, i) => ({ id: `P${i + 1}`, x: q[0], y: q[1], desde: "N0", hasta: "N1", seccion: "p" })),
    losas: [conHerramienta({ id: "A", planta: "N1", material: "H", espesor: 0.25, contorno: trapecio } as Losa, [7.2, 2.5])],
    cargas: [{ tipo: "superficie", id: "cm-A", caso: "CM", planta: "N1", losa: "A", q: [0, 0, -1.5] }],
  };
  informe("trapecio con el alero en el lado oblicuo (8;0)–(6;5)", t);
  const [a, b] = ladoAlero(trapecio, [7.2, 2.5]);
  const inc = inclinacionFisico(t);
  console.log(`  cota en el alero: ${[a, b].map((q) => inc.cotaLosa("A", q[0], q[1])!.toFixed(9)).join(" y ")} (la planta, 3); en los otros dos vértices: ${[trapecio[0]!, trapecio[3]!].map((q) => inc.cotaLosa("A", q[0], q[1])!.toFixed(6)).join(" y ")}`);
}
{
  // Una rampa con la herramienta: desnivel −3 (la planta de debajo) y 50 % en 6 m
  const r = rampa({ pilaresLado: true });
  const R = r.losas!.find((l) => l.id === "R")!;
  const m: ModeloFisico = { ...r, losas: r.losas!.map((l) => (l.id === "R" ? conHerramienta({ ...R, plano: undefined } as Losa, [3, 4], 0.5, -3) : l)) };
  informe("rampa con la herramienta (desnivel −3 m, 50 %, el alero en x = 3)", m);
  console.log(`  ¿rampa? ${inclinacionFisico(m).esRampa("R")}`);
}
