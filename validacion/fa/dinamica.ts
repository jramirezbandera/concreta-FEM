/**
 * Fase FA (`docs/fem3d/fabrica.md` §5.1): que la flexión casi nula del muro de fábrica no falsee lo que
 * depende de cuánto se mueve la estructura: el segundo orden (γz) y los modos del sismo. El edificio de
 * `modelos.ts`, con sus acciones, la imperfección y el viento y el sismo del programa.
 *
 *   bun validacion/fa/dinamica.ts > validacion/fa/out_dinamica.txt
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import type { ModeloFisico } from "../../src/compilador/fisico.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { edificio } from "./modelos.ts";

await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
for (const donde of ["interior", "extremo"] as const) {
  const e = edificio(donde, 0.24, 4);
  const f = {
    ...e,
    materiales: e.materiales.map((m) => (m.id === "FAB" ? { id: "FAB", tipo: "fabrica", pieza: "perforado", fb: 10, fm: 5 } : m)),
    casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
    cargas: e.cargas!.filter((c) => c.caso === "G" || c.caso === "Q"),
    acciones: { viento: { zona: "A", aspereza: "IV", rasante: 0 }, sismo: { ab: 0.12, K: 1, terreno: "II", mu: 2 } },
  } as unknown as ModeloFisico;
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  const suyas = new Set(c.mapeo.muros!.M!);
  const suyos = new Set([...suyas].flatMap((i) => c.modelo.laminas![i]!.nudos as readonly number[]));
  console.log(`\n== Muro ${donde} ==`);
  for (const m of [0.1, 0.01, 0.001]) {
    const modelo = { ...c.modelo, laminas: c.modelo.laminas!.map((l, i) => (suyas.has(i) ? { ...l, multiplicadores: { f11: 1e-4, f12: 1e-4, m11: m, m22: m, m12: m } } : l)) };
    const r = calcular(modelo);
    if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
    const q = new Consultas(f, { modelo, mapeo: c.mapeo }, r.casos, {}, r.modal);
    const so = q.segundoOrden();
    const combs = q.combinaciones();
    if (!combs.valido) throw new Error("combinaciones");
    const gz: Record<string, number> = {};
    for (const x of combs.valor) for (const a of (x as { amplificacion?: { caso: string; coeficiente: number }[] }).amplificacion ?? []) gz[a.caso] = Math.max(gz[a.caso] ?? 0, a.coeficiente);
    const [mv, mr] = [0, 0].map((_, i) => {
      // El mayor desplazamiento horizontal con la imperfección, en los nudos del muro y en los demás
      let x = 0;
      r.casos.forEach((k, j) => {
        if (!c.modelo.casos[j]!.id.startsWith("IMP")) return;
        for (let n = 0; n < modelo.nudos.length; n++) if (suyos.has(n) === (i === 0)) x = Math.max(x, Math.hypot(k.u[6 * n]!, k.u[6 * n + 1]!));
      });
      return 1000 * x;
    });
    console.log(
      `flexión ×${m}: T ${r.modal!.modos.slice(0, 3).map((x) => x.periodo.toFixed(4)).join(" / ")} s · γz ${Object.entries(gz).map(([k, v]) => `${k} ${v.toFixed(4)}`).join(", ") || JSON.stringify(so).slice(0, 200)} · imperfección, u del muro ${mv!.toFixed(2)} mm y del resto ${mr!.toFixed(2)} mm`,
    );
  }
}
