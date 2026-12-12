/**
 * L5: lo que pasa con el plano de una losa inclinada cuando se toca la planta que nombra uno de sus
 * puntos (renombrar, borrar, cambiar su altura, insertar una planta entre medias), al subir o bajar la
 * losa de planta, al copiarla a otras plantas y al renumerar.
 *
 * bun docs/fem3d/auditoria-4/l5/editor-plantas.ts
 */
import type { Losa, ModeloFisico } from "../../../../src/compilador/fisico.ts";
import { copiarAPlantas } from "../../../../src/editor/edicion.ts";
import { aplicar, type Operacion } from "../../../../src/editor/operaciones.ts";
import { insertarPlantas, moverCota, conCambiosCota } from "../../../../src/editor/plantas.ts";
import { transformar } from "../../../../src/editor/transformar.ts";
import { cubierta } from "../../../../src/pruebas/cubiertas.ts";
import { rampa, X0, X1 } from "../../../../src/pruebas/rampas.ts";
import { aplicado, f, proyecto, resumenCompilado, type Resumen } from "./comun.ts";

const R = (m: ModeloFisico) => (m.losas ?? []).filter((l) => l.plano).map((l) => `${l.id}@${l.planta} plano=${JSON.stringify(l.plano)}`).join(" ; ");
const pend = (x: Record<string, number>) => Object.entries(x).map(([k, v]) => `${k} ${f(100 * v, 2)} %`).join(", ");
const linea = (t: string, r: Resumen) => console.log(`  ${t}: compila ${r.valido}; nudos ${r.nudos}; z ${f(r.zmin, 3)}…${f(r.zmax, 3)}; pendientes ${pend(r.pendientes)}; ΣFz ${r.fz.map((x) => f(x, 3)).join(" / ")}${r.errores.length ? `\n     errores: ${r.errores.join("\n              ")}` : ""}`);
function probar(titulo: string, m: ModeloFisico, op: Operacion | { error: string }): ModeloFisico | null {
  console.log(`\n## ${titulo}`);
  if ("error" in op) {
    console.log(`  no se puede: ${op.error}`);
    return null;
  }
  const a = aplicado(m, op);
  if (!a.ok) {
    console.log(`  aplicar: NO: ${a.error}`);
    return null;
  }
  console.log(`  ${R(a.modelo)}`);
  linea("antes  ", resumenCompilado(m));
  linea("después", resumenCompilado(a.modelo));
  return a.modelo;
}

const r0 = rampa({ pilaresLado: true });
const P0 = r0.plantas.find((p) => p.id === "P0")!;

// 1. Renombrar la planta que nombra el plano
probar("rampa: renombrar P0 → «Planta baja»", r0, { op: "cambiar", coleccion: "plantas", id: "P0", objeto: { ...P0, id: "Planta baja" } as never });

// 2. Borrar la planta que nombra el plano
{
  console.log("\n## rampa: borrar P0 (la planta que nombra un punto del plano de R, que es de P1)");
  const a = aplicar(proyecto(r0), { op: "borrar", ids: ["P0"] });
  console.log(`  sin decir qué hacer: ${a.ok ? "SE BORRA" : a.errores.map((e) => e.codigo).join()}; usos: ${a.ok ? "" : (a.usos ?? []).map((u) => `${u.id}[${u.ruta.join(".")}]`).join(", ")}`);
  const b = aplicar(proyecto(r0), { op: "borrar", ids: ["P0"], dependientes: "borrar" });
  if (b.ok) {
    const m = b.proyecto.modelo;
    console.log(`  en cascada: quedan losas ${(m.losas ?? []).map((l) => l.id).join(",")}; pilares ${(m.pilares ?? []).map((p) => p.id).join(",")}; cargas ${(m.cargas ?? []).map((c) => c.id).join(",")}`);
    linea("  compilado", resumenCompilado(JSON.parse(JSON.stringify(m)) as ModeloFisico));
  } else console.log(`  en cascada: NO: ${b.errores.map((e) => e.mensaje).join(" | ")}`);
  const c = aplicar(proyecto(r0), { op: "borrar", ids: ["P0"], dependientes: { reasignar: { P0: "C" } } });
  if (c.ok) {
    const m = JSON.parse(JSON.stringify(c.proyecto.modelo)) as ModeloFisico;
    console.log(`  reasignando a C: ${R(m)}; plantas ${m.plantas.map((p) => `${p.id}(${p.altura})`).join(",")}`);
    linea("  compilado", resumenCompilado(m));
  } else console.log(`  reasignando a C: NO: ${c.errores.map((e) => e.mensaje).join(" | ")}`);
}

// 3. Cambiar la altura de la planta de debajo: la rampa cuyo plano nombra la planta la sigue; la que va por dz, no
probar("rampa (plano por planta): la altura de P0 pasa de 3 a 3,5 m", r0, { op: "cambiar", coleccion: "plantas", id: "P0", objeto: { ...P0, altura: 3.5 } as never });
const rdz: ModeloFisico = { ...r0, losas: r0.losas!.map((l): Losa => (l.id === "R" ? { ...l, plano: [{ x: X1, y: 4 }, { x: X0, y: 4, dz: -3 }] } : l)) };
linea("\n## rampa con el plano por dz (−3 m), sin tocar", resumenCompilado(rdz));
probar("rampa (plano por dz −3): la altura de P0 pasa de 3 a 3,5 m", rdz, { op: "cambiar", coleccion: "plantas", id: "P0", objeto: { ...P0, altura: 3.5 } as never });
probar("rampa (plano por dz −3): la altura de P0 pasa de 3 a 2,8 m", rdz, { op: "cambiar", coleccion: "plantas", id: "P0", objeto: { ...P0, altura: 2.8 } as never });
// La rampa sola por dz, sin losa arriba que la delate (sin hueco: sólo la rampa y la losa de abajo)
const sola: ModeloFisico = { ...rdz, losas: rdz.losas!.filter((l) => l.id !== "L1"), cargas: rdz.cargas!.filter((c) => c.id !== "q-L1") };
linea("\n## rampa por dz, sin la losa de arriba (L1), sin tocar", resumenCompilado(sola));
{
  const m = probar("rampa por dz sin L1: la altura de P0 pasa de 3 a 3,5 m (deja de llegar a P0 por 0,5 m)", sola, { op: "cambiar", coleccion: "plantas", id: "P0", objeto: { ...P0, altura: 3.5 } as never });
  if (m) {
    const c = resumenCompilado(m);
    console.log(`  avisos: ${[...new Set(c.avisos)].join(", ")}`);
  }
}

// 4. moverCota de P0 (la de la rampa por planta)
{
  const ef = moverCota(r0.plantas, "P0", 2.5);
  if (ef.ok) {
    const ops: Operacion[] = r0.plantas.filter((p) => ef.cambios.some((c) => c.id === p.id)).map((p) => ({ op: "cambiar", coleccion: "plantas", id: p.id, objeto: conCambiosCota(p, ef.cambios) as never }));
    probar("rampa: moverCota(P0, 2,5)", r0, { op: "lote", operaciones: ops });
  } else console.log(`moverCota: ${ef.mensaje}`);
}

// 5. Insertar una planta entre P1 y P0
{
  const ins = insertarPlantas(r0, { n: 1, altura: 1.5, donde: "debajo", de: "P1" });
  probar("rampa: una planta nueva entre P1 y P0", r0, ins.ok ? ins.operacion : { error: ins.mensaje });
}

// 6. Bajar de planta la rampa (Mover desde un alzado: niveles −1) y copiarla a P0
{
  const t = transformar(r0, ["R"], { tipo: "mover", de: [0, 0], a: [0, 0] }, { niveles: -1 });
  probar("rampa: R baja una planta (niveles −1)", r0, t.ok ? t.operacion : { error: t.mensaje });
  const t2 = transformar(r0, ["R"], { tipo: "mover", de: [0, 0], a: [0, 0] }, { niveles: 1 });
  console.log(`\n## rampa: R sube una planta (niveles +1): ${t2.ok ? "sí" : `no: ${t2.mensaje}`}`);
  const c = copiarAPlantas(r0, ["R"], ["P0"]);
  if (c.ok) {
    console.log(`\n## rampa: R copiada a P0; avisos: ${(c.avisos ?? []).join(" | ") || "ninguno"}`);
    const a = aplicado(r0, c.operacion);
    if (a.ok) console.log(`  ${R(a.modelo)}`);
  } else console.log(`copiarAPlantas: ${c.errores.map((e) => e.mensaje).join()}`);
  const c2 = copiarAPlantas(r0, ["R"], ["C"]);
  if (c2.ok) {
    console.log(`\n## rampa: R copiada a C (sin planta debajo); avisos: ${(c2.avisos ?? []).join(" | ") || "ninguno"}`);
    const a = aplicado(r0, c2.operacion);
    if (a.ok) console.log(`  ${R(a.modelo)}`);
  } else console.log(`copiarAPlantas a C: ${c2.errores.map((e) => e.mensaje).join()}`);
}

// 7. La cubierta: cambiar la altura de la planta y copiar los faldones a N0
{
  const m = cubierta({ p: 0.3 });
  const N0 = m.plantas.find((p) => p.id === "N0")!;
  probar("cubierta: la altura de N0 pasa de 3 a 4 m", m, { op: "cambiar", coleccion: "plantas", id: "N0", objeto: { ...N0, altura: 4 } as never });
  const c = copiarAPlantas(m, ["A", "B"], ["N0"]);
  if (c.ok) {
    const a = aplicado(m, c.operacion);
    console.log(`\n## cubierta: A y B copiadas a N0; avisos: ${(c.avisos ?? []).join(" | ") || "ninguno"}\n  ${a.ok ? R(a.modelo) : a.error}`);
  }
}

// 8. Renumerar
{
  for (const [n, m] of [["rampa", r0], ["cubierta con vigas", cubierta({ p: 0.3, vigas: true })]] as const) {
    const x = probar(`${n}: Renumerar (con plantas)`, m, { op: "renumerar", plantas: true });
    if (x) console.log(`  cargas: ${(x.cargas ?? []).map((c) => `${c.id}→${(c as { losa?: string }).losa ?? ""}`).join(", ")}`);
  }
}
