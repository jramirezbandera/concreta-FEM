/**
 * A4-5 (`docs/fem3d/auditoria-4.md` §14): un forjado inclinado que baja desde el diafragma de su planta
 * (un graderío) se mueve con él, y sus pilares reciben el sismo; una cubierta suelta, no.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { calcular } from "../motor/calcular.ts";
import { GRAVEDAD, type CasoCarga } from "../motor/modelo.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { cubiertaConAcciones, L } from "../pruebas/cubiertas.ts";
import { comprobarPilares } from "../comprobaciones/pilares.ts";
import { compilar } from "./compilar.ts";
import { Consultas } from "./consultas.ts";
import type { ModeloFisico, Vec2 } from "./fisico.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

/** N2 con la mitad derecha horizontal y la izquierda inclinada, unida a ella en x = 6 (de `y0` a `y1`). */
function graderio(o: { sube?: boolean; cuello?: number; sinHorizontal?: boolean } = {}): ModeloFisico {
  const f = cubiertaConAcciones(0, false, 2);
  const e = 0.15;
  const [a, b] = [-e, 2 * L + e];
  const dz = o.sube ? 1.5 : -1.5;
  const y1 = o.cuello ?? b;
  const rect = (x0: number, x1: number, y0: number, yf: number): Vec2[] => [[x0, y0], [x1, y0], [x1, yf], [x0, yf]];
  return {
    ...f,
    losas: [
      { id: "GR", planta: "N2", material: "H", espesor: 0.25, contorno: rect(a, L, a, b), plano: [{ x: 0, y: 0, dz }, { x: L, y: 0 }] },
      ...(o.sinHorizontal ? [] : [{ id: "HZ", planta: "N2", material: "H", espesor: 0.25, contorno: rect(L, b, a, y1) }]),
      f.losas!.find((l) => l.id === "F1")!,
    ],
    cargas: f.cargas!.filter((c) => "losa" in c && c.losa === "F1"),
  } as ModeloFisico;
}

function resolver(f: ModeloFisico) {
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return { c, r, q: new Consultas(f, c, r.casos, {}, r.modal) };
}
const sueltos = (q: Consultas, f: ModeloFisico) =>
  f.pilares!.filter((p) => {
    const t = q.pilar(p.id);
    if (!t.valido) throw new Error("sin pilar");
    return t.valor.at(-1)!.sinSismo === true;
  }).map((p) => p.id);
const codigos = (c: { diagnosticos: { codigo: string }[] }) => c.diagnosticos.map((d) => d.codigo).filter((x) => x.startsWith("sismo/"));

describe("A4-5: el sismo bajo un forjado inclinado", () => {
  it("el graderío unido al forjado de su planta: sus pilares están comprobados, sin el aviso de la cubierta", () => {
    const f = graderio();
    const { c, q } = resolver(f);
    expect(sueltos(q, f)).toEqual([]);
    expect(codigos(c)).toEqual(["sismo/forjado-inclinado-unido"]);
  });

  it("con una nota en sus tramos, que no cambia si cumplen; los de debajo y los del forjado horizontal, sin ella", () => {
    const f = graderio();
    const { q } = resolver(f);
    const armado = { esquinas: 16, cercos: { diametro: 8, separacion: 100 } };
    const r = comprobarPilares(q, { P1: { N1: armado, N2: armado }, P3: { N1: armado, N2: armado } } as never, {}, { ids: ["P1", "P3"] } as never);
    if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
    const [p1, p3] = r.valor.pilares;
    expect(p1!.tramos.map((t) => t.notas?.length ?? 0)).toEqual([0, 1]);
    expect(p1!.tramos[1]!.notas![0]).toMatch(/10 % cortos/);
    expect(p1!.tramos[1]!.pendientes).toEqual([]);
    expect(p3!.tramos.every((t) => t.notas === undefined)).toBe(true);
  });

  it("y es verdad: con la inercia repartida por la losa o llevada a los diafragmas, lo mismo a ≤ 15 %", () => {
    const f = graderio();
    const { c, r } = resolver(f);
    const masas = c.modelo.modal!.masas!;
    const extra: CasoCarga[] = [];
    for (const gdl of [0, 1] as const) {
      for (const m of masas) extra.push({ id: `d${gdl}-${m.caso}`, derivado: { de: m.caso, gdl, factor: 0.1 * m.fraccion } });
      extra.push({
        id: `c${gdl}`,
        nodales: r.modal!.diafragmas.map((d) => {
          const [F, M] = [0.1 * GRAVEDAD * d.masa, c.modelo.nudos[d.maestro]!];
          return { nudo: d.maestro, f: gdl ? [0, F, 0, 0, 0, F * (d.cm[0] - M.x)] : [F, 0, 0, 0, 0, -F * (d.cm[1] - M.y)] };
        }),
      });
    }
    const s = calcular({ ...c.modelo, modal: undefined, casos: [...c.modelo.casos, ...extra] });
    if (!s.valido) throw new Error("no calcula");
    const de = (id: string) => s.casos.find((x) => x.id === id)!.esfuerzosBarras;
    for (const p of ["P1", "P4", "P7"]) {
      const b = c.mapeo.piezas[p]!.at(-1)!;
      for (const gdl of [0, 1]) {
        const momento = (v: (k: number) => number) => Math.hypot(v(12 * b + 10), v(12 * b + 11));
        const real = momento((k) => masas.reduce((t, m) => t + de(`d${gdl}-${m.caso}`)[k]!, 0));
        const programa = momento((k) => de(`c${gdl}`)[k]!);
        expect(real).toBeGreaterThan(1);
        expect(Math.abs(programa / real - 1), `${p} ${gdl}`).toBeLessThan(0.15);
      }
    }
  });

  it("si sube por encima del diafragma, se une sólo por un cuello o no hay forjado, siguen sin comprobar", () => {
    for (const o of [{ sube: true }, { cuello: 2 }, { sinHorizontal: true }]) {
      const f = graderio(o);
      const { c, q } = resolver(f);
      expect(sueltos(q, f), JSON.stringify(o)).toEqual(expect.arrayContaining(["P1", "P4", "P7"]));
      expect(codigos(c), JSON.stringify(o)).toEqual(["sismo/cubierta-inclinada"]);
    }
  });

  it("la cubierta a dos aguas, con vigas o sin ellas: todos los pilares", () => {
    for (const vigas of [false, true]) {
      const f = cubiertaConAcciones(0.3, vigas, 2);
      const { c, q } = resolver(f);
      expect(sueltos(q, f).length).toBe(9);
      expect(codigos(c)).toEqual(["sismo/cubierta-inclinada"]);
    }
  });
});
