/**
 * CO6-k (`docs/fem3d/comprobaciones.md` §8.32): los refuerzos de una losa no cruzan un hueco.
 *
 * - `tramosFranja`: una franja que el hueco tapa entera se parte en dos trozos; una que tapa en parte, no.
 * - La retícula con núcleo de la app (un hueco de 6 × 5 m rodeado de muros): ningún refuerzo entra en
 *   el hueco por una franja que el hueco tapa entera, y lo propuesto cumple. Con el código de antes,
 *   un refuerzo x-sup de 8,2 m lo cruzaba de cara a cara y otros entraban 0,95 m en él.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { compilar } from "../../compilador/compilar.ts";
import { Consultas } from "../../compilador/consultas.ts";
import type { ModeloFisico } from "../../compilador/fisico.ts";
import { tramosFranja, trozoEn } from "../../compilador/franjas.ts";
import { calcular } from "../../motor/calcular.ts";
import { iniciarNucleo } from "../../nucleo/index.ts";
import { comprobarLosa, armadoLosa } from "../comprobar/losas.ts";
import { demandasLosa, direccionArmadura } from "../demandas/losas.ts";
import { proponerLosa } from "./losas.ts";

const RAIZ = join(import.meta.dirname, "..", "..", "..");

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));
});

describe("tramosFranja", () => {
  const region = { contorno: [[0, 0], [10, 0], [10, 8], [0, 8]] as [number, number][], huecos: [[[4, 3], [6, 3], [6, 5], [4, 5]] as [number, number][]] };
  const X = { d: [1, 0] as [number, number], n: [0, 1] as [number, number] };
  it("el hueco tapa la banda entera: dos trozos", () => {
    const t = tramosFranja(region, { ...X, t0: 3.5, t1: 4.5 });
    expect(t.length).toBe(2);
    expect(t[0]![0]).toBeCloseTo(0, 9);
    expect(t[0]![1]).toBeCloseTo(4, 9);
    expect(t[1]![0]).toBeCloseTo(6, 9);
    expect(t[1]![1]).toBeCloseTo(10, 9);
    expect(trozoEn(t, 4)).toBe(t[0]);
    expect(trozoEn(t, 5)).toBeNull();
  });
  it("el hueco tapa una parte: un trozo; sin hueco, la losa entera", () => {
    for (const [t0, t1] of [[2.5, 3.5], [4.5, 5.5], [0, 1]] as const) {
      const t = tramosFranja(region, { ...X, t0, t1 });
      expect(t.length).toBe(1);
      expect(t[0]![0]).toBeCloseTo(0, 9);
      expect(t[0]![1]).toBeCloseTo(10, 9);
    }
  });
});

describe("la retícula con núcleo: los refuerzos no cruzan el hueco", () => {
  it("ninguno entra en el hueco por una franja que el hueco tapa entera, y lo propuesto cumple", () => {
    const f = (JSON.parse(readFileSync(join(RAIZ, "validacion", "ejemplos", "app", "nucleo.json"), "utf8")) as { modelo: ModeloFisico }).modelo;
    const c = compilar(f, {});
    if (!c.valido) throw new Error(c.diagnosticos.map((x) => x.mensaje).join("\n"));
    const r = calcular(c.modelo);
    if (!r.valido) throw new Error(r.diagnosticos.map((x) => x.mensaje).join("\n"));
    const q = new Consultas(f, c, r.casos, {}, r.modal);
    const d = demandasLosa(q, "L-N1");
    if (!d.valido) throw new Error(d.diagnosticos.map((x) => x.mensaje).join("\n"));
    const hueco = f.losas!.find((l) => l.id === "L-N1")!.huecos![0]!;
    const p = proponerLosa(d.valor);
    expect(p.armado).not.toBeNull();
    const refuerzos = p.armado!.refuerzos ?? [];
    expect(refuerzos.length).toBeGreaterThan(0);
    let tapadas = 0;
    for (const x of refuerzos) {
      const dir = d.valor.direcciones[direccionArmadura(x.armadura) - 1]!;
      const proy = (v: readonly number[], e: readonly number[]) => v[0]! * e[0]! + v[1]! * e[1]!;
      const [hs, ht] = [hueco.map((v) => proy(v, dir.d)), hueco.map((v) => proy(v, dir.n))];
      const [hs0, hs1, ht0, ht1] = [Math.min(...hs), Math.max(...hs), Math.min(...ht), Math.max(...ht)];
      for (const fr of dir.franjas) {
        // Una franja del refuerzo que el hueco tapa entera
        if (!(fr.t0 >= ht0 - 1e-9 && fr.t1 <= ht1 + 1e-9)) continue;
        if (Math.min(fr.t1, x.t[1]) - Math.max(fr.t0, x.t[0]) <= 1e-6) continue;
        tapadas++;
        const dentro = Math.min(x.s[1], hs1) - Math.max(x.s[0], hs0);
        expect(dentro, `${x.armadura} s=[${x.s}] t=[${x.t}] entra en el hueco por ${fr.id}`).toBeLessThanOrEqual(1e-6);
      }
    }
    expect(tapadas).toBeGreaterThan(0);
    const comp = comprobarLosa(d.valor, armadoLosa(p.armado!));
    expect(comp.pendientes).toEqual([]);
    expect(comp.filas.filter((x) => x.estado === "fail").map((x) => x.id)).toEqual([]);
  });
});

describe("§8.67: los cercos de los nervios, tras los refuerzos", () => {
  it("un refuerzo que baja el canto útil baja también la separación máxima de los cercos: lo propuesto cumple", () => {
    // La cubierta de la vivienda con 35 cm: los cercos a 200 mm pasaban de 0,75·d (199 mm) al ponerse el Ø20
    const f = (JSON.parse(readFileSync(join(RAIZ, "validacion", "ejemplos", "app", "vivienda.json"), "utf8")) as { modelo: ModeloFisico }).modelo;
    f.losas!.find((l) => l.id === "L-CUB")!.espesor = 0.35;
    const c = compilar(f, {});
    if (!c.valido) throw new Error(c.diagnosticos.map((x) => x.mensaje).join("\n"));
    const r = calcular(c.modelo);
    if (!r.valido) throw new Error(r.diagnosticos.map((x) => x.mensaje).join("\n"));
    const d = demandasLosa(new Consultas(f, c, r.casos, {}, r.modal), "L-CUB");
    if (!d.valido) throw new Error(d.diagnosticos.map((x) => x.mensaje).join("\n"));
    const p = proponerLosa(d.valor);
    expect(p.sinRefuerzo).toEqual([]);
    expect(p.comprobacion!.filas.filter((x) => x.estado === "fail").map((x) => x.id)).toEqual([]);
    expect(p.comprobacion!.cumple).toBe(true);
    // Sólo se cierran los de las zonas que pisa ese Ø20; los demás siguen con los primeros de la tabla
    const grueso = p.armado!.refuerzos!.filter((x) => x.armadura === "y-inf" && x.barras.diametro === 20);
    expect(grueso).toHaveLength(1);
    const pisa = (a: readonly number[], b: readonly number[]) => Math.min(a[1]!, b[1]!) - Math.max(a[0]!, b[0]!) > 1e-6;
    for (const x of p.armado!.cercos!) expect(x.cercos.separacion, `${x.direccion} s=[${x.s}]`).toBe(x.direccion === "y" && pisa(x.s, grueso[0]!.s) && pisa(x.t, grueso[0]!.t) ? 150 : 200);
  }, 60_000);
});
