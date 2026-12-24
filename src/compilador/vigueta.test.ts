/**
 * La vigueta de un forjado unidireccional por sus medidas o por su perfil (fase UN,
 * `docs/fem3d/unidireccionales.md`): la de hormigón da el mismo modelo analítico que su T escrita, bit a
 * bit; la metálica con `continuas: false` trabaja vano a vano y, sin escribirlo, como antes.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { casosValidos } from "../pruebas/comparar.ts";
import { compilar } from "./compilar.ts";
import { desglosePano } from "./pesoForjado.ts";
import { EsfuerzosPiezas } from "./resultados.ts";
import type { ModeloFisico, PanoUnidireccional } from "./fisico.ts";
import { cantoDePano, materialDePano, resolverViguetas, seccionDePano } from "./vigueta.ts";

/** Dos vanos de L m en X sobre tres vigas, con viguetas según X. */
function modelo(pano: Partial<PanoUnidireccional>, L = 5): ModeloFisico {
  const pilar = (id: string, x: number, y: number) => ({ id, x, y, desde: "Cim", hasta: "N1", seccion: "P" });
  const pano0 = { id: "F1", planta: "N1", contorno: [[0, 0], [2 * L, 0], [2 * L, 4], [0, 4]], direccion: 0, intereje: 0.7, ...pano };
  return {
    plantas: [{ id: "N1", altura: null }, { id: "Cim", altura: 3 }],
    materiales: [{ id: "HA-25", tipo: "hormigon", fck: 25 }, { id: "S275", tipo: "acero" }, { id: "C24", tipo: "madera", clase: "C24" }],
    secciones: [
      { id: "P", material: "HA-25", forma: "rectangular", b: 0.4, h: 0.4 },
      { id: "V", material: "HA-25", forma: "rectangular", b: 0.4, h: 0.6 },
      { id: "T", material: "HA-25", forma: "T", bf: 0.7, hf: 0.05, bw: 0.12, h: 0.3 },
      { id: "IPE160", material: "S275", forma: "I", perfil: { A: 20.1, Iy: 869, Iz: 68.3, It: 3.6, h: 160, b: 82, tf: 7.4, tw: 5 } },
    ],
    pilares: [0, L, 2 * L].flatMap((x, i) => [pilar(`P${i}a`, x, 0), pilar(`P${i}b`, x, 4)]),
    vigas: [0, L, 2 * L].map((x, i) => ({ id: `V${i}`, planta: "N1", puntos: [[x, 0], [x, 4]], seccion: "V" })),
    panos: [pano0],
    casos: [{ id: "G", pesoPropio: true }, { id: "Q" }],
    cargas: [{ id: "q", tipo: "superficie", caso: "Q", planta: "N1", pano: "F1", q: [0, 0, -3] }],
  } as unknown as ModeloFisico;
}
const medidas = { vigueta: { ancho: 0.12, bovedilla: 0.25, capa: 0.05, material: "HA-25" } };
const metal = (p: Partial<PanoUnidireccional> = {}) => modelo({ seccion: "IPE160", capa: 0.05, ...p });
const bien = (f: ModeloFisico) => {
  const r = compilar(f);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return r;
};
const mensajes = (f: ModeloFisico) => compilar(f).diagnosticos.filter((d) => d.severidad === "error").map((d) => d.mensaje).join("\n");

describe("vigueta de hormigón por sus medidas", () => {
  it("el mismo modelo analítico que con su T escrita, bit a bit, y el mismo peso", () => {
    const a = bien(modelo(medidas));
    const b = bien(modelo({ seccion: "T" }));
    const sinNombre = (m: unknown) => JSON.stringify(m).replaceAll("F1:vigueta", "T");
    expect(sinNombre(a.modelo)).toBe(sinNombre(b.modelo));
    expect(a.hipotesis.join("\n")).toMatch(/de hormigón de 25\+5 con nervio de 12 cm/);
  });

  it("el modelo resuelto lleva la T; sin medidas, es el mismo objeto", () => {
    const f = modelo(medidas);
    const r = resolverViguetas(f);
    expect(r.panos![0]).toMatchObject({ seccion: "F1:vigueta" });
    expect(r.panos![0]).not.toHaveProperty("vigueta");
    expect(r.secciones.at(-1)).toEqual({ id: "F1:vigueta", material: "HA-25", forma: "T", bf: 0.7, hf: 0.05, bw: 0.12, h: 0.3 });
    expect(resolverViguetas(f)).toBe(r);
    const g = modelo({ seccion: "T" });
    expect(resolverViguetas(g)).toBe(g);
    expect([cantoDePano(f, f.panos![0]!), seccionDePano(f, f.panos![0]!)?.forma, materialDePano(f, f.panos![0]!)?.id]).toEqual([0.3, "T", "HA-25"]);
  });

  it("lo que no vale es un error que dice qué", () => {
    expect(mensajes(modelo({}))).toMatch(/falta la vigueta/);
    expect(mensajes(modelo({ ...medidas, seccion: "T" }))).toMatch(/a la vez/);
    expect(mensajes(modelo({ vigueta: { ...medidas.vigueta, ancho: 0.7 } }))).toMatch(/más estrecho que el intereje/);
    expect(mensajes(modelo({ vigueta: { ...medidas.vigueta, capa: 0 } }))).toMatch(/capa de compresión/);
    expect(mensajes(modelo({ vigueta: { ...medidas.vigueta, material: "S275" } }))).toMatch(/hormigón/);
    expect(mensajes(modelo({ vigueta: { ...medidas.vigueta, material: "nada" } }))).toMatch(/no existe/);
    expect(mensajes(modelo({ ...medidas, continuas: false }))).toMatch(/continuas/);
  });
});

describe("vigueta metálica", () => {
  beforeAll(async () => {
    await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
  });

  it("pesa los perfiles, la capa y la bovedilla en su canto; sin capa, el pp es obligatorio", () => {
    const f = metal();
    const [s, m] = [f.secciones.find((x) => x.id === "IPE160")!, f.materiales.find((x) => x.id === "S275")!];
    const A = 20.1e-4;
    const pp = 0.05 * 25 + (0.16 - A / 0.7) * 6 + (A * 78.5) / 0.7;
    const d = desglosePano(f.panos![0]!, s, m)!;
    expect(d.pp).toBeCloseTo(pp, 9);
    expect(d.perfiles).toBeCloseTo((A * 78.5) / 0.7, 9);
    expect(cantoDePano(f, f.panos![0]!)).toBeCloseTo(0.21, 12);
    expect(mensajes(metal({ capa: undefined }))).toMatch(/falta el peso propio/);
    expect(mensajes(metal({ capa: undefined, pp: 3 }))).toBe("");
  });

  it("con `continuas: false`, cada vano biapoyado (M = qL²/8 exacto); sin escribirlo, continua como antes", () => {
    const lee = (f: ModeloFisico) => {
      const r = bien(f);
      const ep = new EsfuerzosPiezas(r.modelo, r.mapeo, casosValidos(calcular(r.modelo)));
      // Una vigueta interior, en Q: el My en el centro de cada vano y en los extremos de cada barra
      const id = r.mapeo.panos!.F1![2]!;
      const barras = r.mapeo.piezas[id]!.map((b) => ({ x: r.modelo.barras![b]!.nudos.map((n) => r.modelo.nudos[n]!.x), d: ep.diagrama(b, 1) }));
      const en = (X: number) => {
        const b = barras.find((y) => X >= Math.min(...y.x) - 1e-9 && X <= Math.max(...y.x) + 1e-9)!;
        const L = b.x[1]! - b.x[0]!;
        return b.d.esfuerzosEn(X - b.x[0]!, 1)[4]! * Math.sign(L);
      };
      return { centro: [en(2.5), en(7.5)], apoyo: Math.abs(barras.find((b) => Math.min(...b.x) < 1e-9)!.d.esfuerzosEn(Math.abs(barras[0]!.x[1]! - barras[0]!.x[0]!), -1)[4]!) };
    };
    const [vano, cont, si] = [lee(metal({ continuas: false })), lee(metal()), lee(metal({ continuas: true }))];
    const M = (3 * 0.7 * 5 ** 2) / 8;
    for (const x of vano.centro) expect(Math.abs(x)).toBeCloseTo(M, 6);
    expect(vano.apoyo).toBeLessThan(1e-6);
    for (const x of cont.centro) expect(Math.abs(x)).toBeLessThan(0.75 * M);
    expect(si).toEqual(cont);
    expect(bien(metal({ continuas: false })).hipotesis.join(" ")).toMatch(/metálicas/);
  });
});
