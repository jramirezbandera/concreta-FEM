/** Fase ES4 (`docs/fem3d/escaleras.md` §15): el sismo con las escaleras dentro y sin ellas. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { conjuntoCombinaciones } from "../agente/combinaciones.ts";
import { desempaquetarResultados, empaquetarResultados } from "../agente/resultados.ts";
import { largoAnejo, modeloAlternativo } from "../motor/alternativa.ts";
import { calcular } from "../motor/calcular.ts";
import type { ResultadoCalculo } from "../motor/modelo.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { edificio } from "../../validacion/es/modelos.ts";
import { conDato, respuesta } from "../../validacion/es/sismo.ts";
import { compilar } from "./compilar.ts";
import { Consultas } from "./consultas.ts";
import type { ModeloFisico } from "./fisico.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

function todo(f: ModeloFisico) {
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return { c, r, q: new Consultas(f, c, r.casos, {}, r.modal) };
}
type Valido = Extract<ResultadoCalculo, { valido: true }>;
const conDesliza = (f: ModeloFisico): ModeloFisico => ({ ...f, escaleras: f.escaleras!.map((e) => ({ ...e, deslizante: true })) });

describe("la escalera dentro del cálculo del sismo", () => {
  it("se lleva lo mismo que mallada con el edificio", () => {
    for (const que of ["recta", "murete"] as const) {
      const [ref, dentro, sin] = [respuesta(edificio(que, "medio"), false), respuesta(conDato(que, "medio"), true), respuesta(conDato(que, "medio"), false)];
      for (const g of [0, 1] as const) {
        expect(Math.abs(dentro.V[g] - ref.V[g])).toBeLessThan(0.02);
        expect(Math.abs(dentro.d[g] / ref.d[g] - 1)).toBeLessThan(0.09);
        expect(dentro.d[g]).toBeLessThan(sin.d[g]);
      }
    }
  }, 60000);

  it("si desliza, o sin sismo, no hay segundo cálculo; y el edificio es el mismo con él", () => {
    const f = conDato("recta", "medio");
    const [une, desliza] = [f, conDesliza(f)].map((x) => compilar(x)) as [ReturnType<typeof compilar>, ReturnType<typeof compilar>];
    if (!une.valido || !desliza.valido) throw new Error("no compila");
    expect(desliza.modelo.modal!.alternativa).toBeUndefined();
    expect(desliza.mapeo.escalerasSismo).toBeUndefined();
    const { alternativa, ...modal } = une.modelo.modal!;
    expect(alternativa!.laminas!.length).toBe(une.mapeo.escalerasSismo!.laminas.length);
    expect({ ...une.modelo, modal }).toEqual(desliza.modelo);
    const sinSismo = compilar({ ...f, acciones: {} } as ModeloFisico);
    if (!sinSismo.valido) throw new Error("no compila");
    expect(sinSismo.modelo.modal).toBeUndefined();
    expect(sinSismo.diagnosticos.some((d) => d.codigo === "escalera/sismo")).toBe(false);
    expect(une.diagnosticos.some((d) => d.codigo === "escalera/sismo")).toBe(false);
    expect(une.hipotesis.some((h) => h.includes("se calcula dos veces"))).toBe(true);
    // De serie no se piden: el edificio es el de una que desliza, y se dice
    const { escaleras: _, ...sismo } = f.acciones!.sismo!;
    const deSerie = compilar({ ...f, acciones: { sismo } } as ModeloFisico);
    if (!deSerie.valido) throw new Error("no compila");
    expect(deSerie.modelo).toEqual(desliza.modelo);
    expect(deSerie.diagnosticos.find((d) => d.codigo === "escalera/sismo")!.severidad).toBe("aviso");
    expect(deSerie.hipotesis.some((h) => h.includes("se calcula sin ella"))).toBe(true);
    expect(compilar({ ...f, acciones: { sismo: { ...sismo, escaleras: "si" } } } as unknown as ModeloFisico).valido).toBe(false);
  }, 30000);

  it("los modos con ella son casos del sismo de más, que no se mezclan con los otros", () => {
    const f = conDato("recta", "medio");
    const { c, r, q } = todo(f);
    const [sin, con] = [r.modal!, r.modal!.alternativa!];
    // Más rígido según X, y con la misma masa
    expect(con.masas.diafragmas).toBeCloseTo(sin.masas.diafragmas, 9);
    expect(con.modos[0]!.periodo).toBeLessThan(sin.modos[0]!.periodo);
    for (const m of con.modos) {
      expect(m.u.length).toBe(6 * c.modelo.nudos.length);
      expect(m.anejo!.length).toBe(largoAnejo(c.modelo.modal!.alternativa!));
      expect(Math.max(m.equilibrio.fuerzas, m.equilibrio.momentos)).toBeLessThan(1e-9);
    }
    // Lo recortado es lo que da el modelo entero, bit a bit
    const x = calcular(modeloAlternativo(c.modelo)!) as Valido;
    expect(con.modos[2]!.u).toEqual(x.modal!.modos[2]!.u.slice(0, 6 * c.modelo.nudos.length));
    // Los ocho casos, detrás
    const ids = q.fisico.casos.slice(-8).map((k) => k.id);
    expect(ids).toEqual(["EX+e", "EX-e", "EY+e", "EY-e", "EX+e-esc", "EX-e-esc", "EY+e-esc", "EY-e-esc"]);
    const k = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: ["ELU-SIS"] });
    const k0 = conjuntoCombinaciones(todo(conDesliza(f)).q, { tipo: "situaciones", situaciones: ["ELU-SIS"] });
    if (!k.valido || !k0.valido) throw new Error("sin combinaciones");
    expect(k.valor.factores.length).toBe(2 * k0.valor.factores.length);
    const n = q.fisico.casos.length;
    for (const y of k.valor.factores) expect([4, 8].filter((d) => Array.from(y).slice(n - d, n - d + 4 || undefined).some((z) => z !== 0)).length).toBe(1);
    // El sismo sin ella, el de antes; y el cortante en la base, mayor o menor, pero otro
    const s = q.sismo();
    if (!s.valido) throw new Error("sin sismo");
    expect(q.sismoCalculado!.conEscaleras!.respuestas[0].basal).not.toBeCloseTo(q.sismoCalculado!.respuestas[0].basal, 0);
    // Un pilar: lo peor de los dos
    const p = q.pilar("P5-5");
    expect(p.valido).toBe(true);
  }, 60000);

  it("los resultados guardados la llevan", () => {
    const { c, r, q } = todo(conDato("murete", "medio"));
    const { cabecera, bytes } = empaquetarResultados("h", c.modelo, r.casos, r.estadisticas, [], r.modal);
    const v = desempaquetarResultados(JSON.parse(JSON.stringify(cabecera)), bytes, c.modelo);
    if (!("casos" in v)) throw new Error(JSON.stringify(v));
    expect(v.modal!.alternativa!.modos.length).toBe(r.modal!.alternativa!.modos.length);
    for (const [a, b] of [[v.modal!, r.modal!], [v.modal!.alternativa!, r.modal!.alternativa!]] as const)
      a.modos.forEach((m, i) => {
        for (const k of ["u", "forma", "fuerzas", "esfuerzosLaminas", "anejo"] as const) expect(m[k]).toEqual(b.modos[i]![k]);
      });
    expect(new Consultas(conDato("murete", "medio"), c, v.casos, {}, v.modal).sismoCalculado!.respuestas).toEqual(q.sismoCalculado!.respuestas);
    // Sin ella, no valen
    const { alternativa: _, ...modal } = cabecera.modal!;
    expect("casos" in desempaquetarResultados({ ...cabecera, modal }, bytes, c.modelo)).toBe(false);
  }, 60000);
});
