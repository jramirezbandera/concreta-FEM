/**
 * Fase JU (`docs/fem3d/justificacion.md` §2 y §4): ninguna justificación cuenta otra cosa que la comprobación.
 * De tres ejemplos armados enteros (con viento y sismo, un voladizo, barras de dos diámetros y cubiertas a dos
 * cotas), cada fila de los pilares, las vigas y el punzonamiento se justifica por el worker: el desglose suma los esfuerzos de la
 * demanda y cada fórmula da el valor del módulo; si no, el pedido es un error. Las losas y las zapatas, en
 * `justificacionLosas.test.ts`; lo demás, en `justificacionResto.test.ts`. `validacion/ju/justificar.ts`
 * hace lo mismo con cualquier ejemplo y lo cuenta.
 */
import { describe, expect, it } from "vitest";
import { AGOTAMIENTO } from "../comprobaciones/pilares.ts";
import type { DibujoAgotamiento, DibujoSeccion } from "../comprobaciones/justificar/index.ts";
import { abrirArmado, justificarTodas, type TipoJustificado } from "../pruebas/justificaciones.ts";
import type { DatosJustificacion } from "./comprobaciones.ts";

describe.each(["nucleo", "vivienda", "muestrario"])("la justificación de %s", (nombre) => {
  it("llega al número de cada comprobación de sus vigas, sus pilares y su punzonamiento", async () => {
    // En los pilares, las de esfuerzos; en las vigas, el momento mínimo del apoyo sale de otra ley
    const { malas, cuenta, conSismo } = await justificarTodas(await abrirArmado(nombre), ["vigas", "pilares", "punzonamiento"], {
      desglose: (de, f, x) => x.comb !== undefined && f.armado.tipo === de && (de === "pilares" ? AGOTAMIENTO.test(x.id) : de === "punzonamiento" || (!x.regla && !/empotramiento$/.test(x.id))),
    });
    expect(malas).toEqual([]);
    for (const de of nombre === "nucleo" ? ["vigas", "pilares"] : ["vigas", "pilares", "punzonamiento"]) expect(cuenta[de] ?? 0, `${de} · ${JSON.stringify(cuenta)}`).toBeGreaterThan(20);
    if (nombre !== "vivienda") expect(conSismo).toBeGreaterThan(0);
  }, 240_000);
});

describe("lo que enseña", () => {
  it("la flexión de una viga: las hipótesis suman MEd, las fuerzas se equilibran y el momento es el suyo", async () => {
    const { fichas, justificar } = await abrirArmado("nucleo");
    const f = (await fichas("vigas")).find((x) => x.manda?.id.endsWith("bending") && x.manda.comb?.startsWith("ELU-PT"))!;
    const fila = f.filas.find((x) => x.id === f.manda!.id)!;
    const r = await justificar("vigas", f.clave, fila);
    if (!r.ok) throw new Error(r.diagnosticos[0]!.mensaje);
    const j = r.valor as DatosJustificacion;
    const paso = (s: string) => j.bloques.flatMap((b) => b.pasos).find((p) => p.simbolo === s)!.num;
    const s = j.solicitacion!;
    expect(s.hipotesis.reduce((t, h) => t + h.factor * (h.segundoOrden ?? 1) * h.valores[0]!, 0)).toBeCloseTo(s.suma[0]!, 9);
    expect(Math.abs(s.suma[0]!)).toBeCloseTo(paso("M_{Ed}"), 9);
    expect(Math.abs(paso("C") - paso("F_{s}"))).toBeLessThan(0.02);
    // El par del dibujo, a mano: el hormigón y el acero de la otra cara respecto al traccionado
    const g = j.bloques.find((b) => b.dibujo)!.dibujo as DibujoAgotamiento;
    expect((g.Fc * (g.d - g.zc) + g.Fsc * (g.d - g.dComp)) / 1000 / paso("M_{Rd}")).toBeCloseTo(1, 3);
  }, 120_000);

  it("el punzonamiento: las hipótesis suman VEd, y la flexión esviada de un pilar equilibra su axil", async () => {
    const { fichas, justificar } = await abrirArmado("muestrario");
    const paso = (j: DatosJustificacion, s: string) => j.bloques.flatMap((b) => b.pasos).find((p) => p.simbolo === s)!.num;
    const de = async (tipo: TipoJustificado, id: string) => {
      const f = (await fichas(tipo)).find((x) => x.filas.some((y) => y.id.endsWith(id)))!;
      const r = await justificar(tipo, f.clave, f.filas.find((y) => y.id.endsWith(id))!);
      if (!r.ok) throw new Error(r.diagnosticos[0]!.mensaje);
      return r.valor as DatosJustificacion;
    };
    const p = await de("punzonamiento", "punz-ved-vrdc");
    expect(p.solicitacion!.suma[0]! + (p.solicitacion!.amplitud?.[0] ?? 0)).toBeCloseTo(paso(p, "V_{Ed}"), 6);
    const e = await de("pilares", "biaxial-check");
    expect(paso(e, "N")).toBeCloseTo(paso(e, "N_{Ed}"), 3);
    const b = e.bloques.find((x) => x.dibujo)!;
    expect(b.tabla!.filas.length).toBe((b.dibujo as DibujoSeccion).barras.length);
  }, 120_000);

  it("una fila que ya no está (el armado cambió) lo dice, y no enseña la de antes", async () => {
    const { fichas, justificar } = await abrirArmado("nucleo");
    const f = (await fichas("vigas"))[0]!;
    const r = await justificar("vigas", f.clave, { ...f.filas[0]!, comb: "ELU-PT-999" });
    expect(r.ok).toBe(false);
  }, 120_000);
});
