/**
 * §8.59: otras secciones en una pieza de acero o de madera con los esfuerzos del cálculo. La que ya
 * tiene da su ficha tal cual; en una viga isostática sin peso, la candidata es lo que sale de recalcular
 * con ella; y lo que se escribe en el proyecto cambia sólo esas piezas y se deshace.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { edificioAcero } from "../../validacion/ae/modelos.ts";
import { edificioMadera } from "../../validacion/md/modelos.ts";
import { VERSION_ESQUEMA } from "../agente/proyecto.ts";
import type { ModeloFisico, Seccion } from "../compilador/fisico.ts";
import { sha256 } from "../compilador/huella.ts";
import { aplicar } from "../editor/operaciones.ts";
import { comoUna, type DatosSeccion } from "../editor/gestores.ts";
import { piezasConSuSeccion, ponerSeccion, seccionDePieza, seccionPilarEn } from "../editor/seccionPiezas.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { entradasDeSerie, seccionDeEntrada } from "../secciones/catalogoAcero.ts";
import { Atendedor } from "./atender.ts";
import type { DatosComprobaciones, FichaComprobacion } from "./comprobaciones.ts";
import type { DatosProbar } from "./probarSeccion.ts";
import type { Pedido } from "./protocolo.ts";

let motor = "";
beforeAll(async () => {
  const wasm = readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm"));
  await iniciarNucleo(wasm);
  motor = sha256(new Uint8Array(wasm));
});

async function abrir(modelo: ModeloFisico) {
  const at = new Atendedor(motor);
  const pedir = async <T>(p: Pedido): Promise<T> => {
    const r = await at.atender(p);
    if (!r.ok) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
    return r.valor as T;
  };
  await pedir({ tipo: "abrir", texto: JSON.stringify({ esquema: VERSION_ESQUEMA, modelo }) });
  await pedir({ tipo: "calcular" });
  return pedir;
}
const sinId = (s: Seccion): DatosSeccion => {
  const { id: _i, ...d } = s;
  return d as DatosSeccion;
};
const ipe = (t: string, material = "S275"): DatosSeccion => sinId(seccionDeEntrada(entradasDeSerie("IPE").find((e) => e.tamano === t)!, material) as Seccion);

/** Una viga de acero de 6 m articulada en dos pilares, con su carga; el material, sin peso. */
function biapoyada(seccion: DatosSeccion): ModeloFisico {
  return {
    plantas: [{ id: "N1", altura: null, diafragma: "ninguno" }, { id: "N0", altura: 3 }],
    materiales: [{ id: "S275", tipo: "acero", peso: 1e-9 }],
    secciones: [{ id: "V", ...seccion } as Seccion, { id: "P", ...sinId(seccionDeEntrada(entradasDeSerie("HEB").find((e) => e.tamano === "200")!, "S275") as Seccion) } as Seccion],
    pilares: [0, 6].map((x, i) => ({ id: `P${i + 1}`, x, y: 0, desde: "N0", hasta: "N1", seccion: "P" })),
    vigas: [{ id: "V1", planta: "N1", puntos: [[0, 0], [6, 0]], seccion: "V", liberaciones: { inicio: [false, false, false, false, true, true], fin: [false, false, false, false, true, true] } }],
    casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
    cargas: [
      { tipo: "viga", id: "cm", caso: "CM", viga: "V1", ejes: "global", q: [0, 0, -8] },
      { tipo: "viga", id: "q", caso: "Q", viga: "V1", ejes: "global", q: [0, 0, -10] },
    ],
  };
}

describe("probar otras secciones con los esfuerzos del cálculo", () => {
  it.each([["acero", edificioAcero], ["madera", edificioMadera]] as const)("la sección que ya tiene da su ficha tal cual (%s)", async (_n, modelo) => {
    const m = modelo();
    const pedir = await abrir(m);
    for (const de of ["pilares", "vigas"] as const) {
      const t = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de });
      for (const p of [t.partes[0]!, t.partes[t.partes.length >> 1]!, t.partes.at(-1)!]) {
        const pieza = { pieza: p.pieza, ...(de === "pilares" ? { planta: p.planta! } : {}) };
        const s = m.secciones.find((x) => x.id === seccionDePieza(m, pieza))!;
        const r = await pedir<DatosProbar>({ tipo: "probar-secciones", de, clave: p.clave, pieza, secciones: [sinId(s)] });
        const f = await pedir<FichaComprobacion>({ tipo: "comprobacion", de, clave: p.clave });
        expect(r.actual).toBe(s.id);
        expect(r.secciones[0]!.ficha).toEqual(f);
      }
    }
  }, 120_000);

  it("en una viga isostática sin peso, lo mismo que recalcular con la sección nueva", async () => {
    const [de, clave] = ["vigas", "V1/0"] as const;
    const antes = await abrir(biapoyada(ipe("300")));
    const r = (await antes<DatosProbar>({ tipo: "probar-secciones", de, clave, pieza: { pieza: "V1" }, secciones: [ipe("400"), ipe("240")] })).secciones;
    for (const [i, t] of (["400", "240"] as const).entries()) {
      const f = await (await abrir(biapoyada(ipe(t))))<FichaComprobacion>({ tipo: "comprobacion", de, clave });
      expect(r[i]!.id).toBe(`IPE${t}`);
      expect(r[i]!.ficha.cumple).toBe(f.cumple);
      expect(r[i]!.ficha.filas.map((x) => x.id)).toEqual(f.filas.map((x) => x.id));
      for (const [k, x] of r[i]!.ficha.filas.entries()) {
        const y = f.filas[k]!;
        if (x.aprovechamiento === null || y.aprovechamiento === null) expect(x.aprovechamiento, x.id).toBe(y.aprovechamiento);
        // (la flecha va por E·Iy: lo que se deforma por cortante, menos de un 3 %, no)
        else expect(Math.abs(x.aprovechamiento - y.aprovechamiento) / Math.max(1e-6, y.aprovechamiento), x.id).toBeLessThan(x.id.startsWith("flecha") ? 0.03 : 1e-6);
      }
    }
    // Con un acero típico que no está en el proyecto: se añade con la sección
    const [s355] = (await antes<DatosProbar>({ tipo: "probar-secciones", de, clave, pieza: { pieza: "V1" }, secciones: [ipe("400", "S355")] })).secciones;
    const resistencia = (x: FichaComprobacion) => Math.max(...x.filas.filter((y) => !y.id.startsWith("flecha")).map((y) => y.aprovechamiento ?? 0));
    expect(resistencia(s355!.ficha)).toBeLessThan(resistencia(r[0]!.ficha));
    const c = ponerSeccion(biapoyada(ipe("300")), [{ pieza: "V1" }], ipe("400", "S355"));
    expect(c.ok && c.operaciones.map((o) => ("coleccion" in o ? `${o.op} ${o.coleccion}` : o.op))).toEqual(["crear materiales", "crear secciones", "cambiar vigas"]);
    expect(r[0]!.aprovechamiento!).toBeLessThan(r[1]!.aprovechamiento!);
    expect(r[0]!.peso).toBeGreaterThan(r[1]!.peso);
  });

  it("en todas las de su sección manda la peor, y escribirla sólo cambia ésas y se deshace", async () => {
    const m = edificioAcero();
    const pedir = await abrir(m);
    const t = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "vigas" });
    const p = t.partes[0]!;
    const todas = piezasConSuSeccion(m, { pieza: p.pieza });
    expect(todas.length).toBeGreaterThan(1);
    const d = sinId(m.secciones.find((x) => x.id === seccionDePieza(m, { pieza: p.pieza }))!);
    const r = await pedir<DatosProbar>({ tipo: "probar-secciones", de: "vigas", clave: p.clave, pieza: { pieza: p.pieza }, todas: true, secciones: [d] });
    expect(r.piezas).toBe(todas.length);
    const suyas = new Set(todas.map((x) => x.pieza));
    expect(r.secciones[0]!.aprovechamiento).toBe(Math.max(...t.partes.filter((x) => suyas.has(x.pieza)).map((x) => x.aprovechamiento ?? -1)));
    expect(r.secciones[0]!.cumple).toBe(t.partes.filter((x) => suyas.has(x.pieza)).every((x) => x.cumple));

    // Un tramo de pilar: sólo el suyo
    const pilar = m.pilares![0]!;
    const planta = pilar.hasta;
    const nueva = sinId(seccionDeEntrada(entradasDeSerie("HEB").find((e) => e.tamano === "260")!, "S275") as Seccion);
    const c = ponerSeccion(m, [{ pieza: pilar.id, planta }], nueva);
    if (!c.ok) throw new Error(c.mensaje);
    const a = aplicar({ esquema: VERSION_ESQUEMA, modelo: m }, comoUna(c.operaciones));
    if (!a.ok) throw new Error(JSON.stringify(a.errores));
    const despues = a.proyecto.modelo.pilares!.find((x) => x.id === pilar.id)!;
    expect(seccionPilarEn(despues, planta)).toBe(c.id);
    expect(a.proyecto.modelo.pilares!.filter((x) => x.id !== pilar.id)).toEqual(m.pilares!.filter((x) => x.id !== pilar.id));
    for (const k of m.plantas.map((x) => x.id).filter((x) => x !== planta)) expect(seccionPilarEn(despues, k)).toBe(seccionPilarEn(pilar, k));
    // Y vuelve a como estaba
    const v = ponerSeccion(a.proyecto.modelo, [{ pieza: pilar.id, planta }], sinId(m.secciones.find((x) => x.id === seccionPilarEn(pilar, planta))!));
    if (!v.ok) throw new Error(v.mensaje);
    const w = aplicar(a.proyecto, comoUna(v.operaciones));
    expect(w.ok && w.proyecto.modelo.pilares).toEqual(m.pilares);
  });
});
