/**
 * Fases UN1, UN2 y UN4 (`docs/fem3d/unidireccionales.md`): las viguetas de hormigón y las metálicas en Comprobación
 * (la tabla, la ficha, la propuesta y la planta), los números de `comprobarViguetas`; y el sólido de un forjado por sus medidas y de uno metálico.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { VERSION_ESQUEMA } from "../agente/proyecto.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { sha256 } from "../compilador/huella.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { Atendedor } from "./atender.ts";
import { consultasDe } from "../../validacion/ae/congelar.ts";
import { comprobarViguetas } from "../comprobaciones/viguetas.ts";
import { armadoDeBorrador, borradorArmado, gruposArmado, leerArmado, ponerArmado } from "../editor/armadoBarras.ts";
import type { DatosArmar, DatosComprobaciones, FichaComprobacion } from "./comprobaciones.ts";
import type { Pedido } from "./protocolo.ts";
import { perfilDeCatalogo } from "../secciones/perfiles.ts";
import { piezasSolido } from "./solido.ts";

/** Dos forjados de 5 × 4 m, uno de vigueta de hormigón y otro metálico, sobre tres vigas. */
const MODELO = {
  plantas: [{ id: "N1", altura: null }, { id: "Cim", altura: 3 }],
  materiales: [{ id: "HA-25", tipo: "hormigon", fck: 25 }, { id: "S275", tipo: "acero" }],
  secciones: [
    { id: "P", material: "HA-25", forma: "rectangular", b: 0.4, h: 0.4 },
    { id: "V", material: "HA-25", forma: "rectangular", b: 0.4, h: 0.6 },
    { id: "IPE160", material: "S275", forma: "I", perfil: perfilDeCatalogo("IPE", 160)!.perfil },
  ],
  pilares: [0, 5, 10].flatMap((x, i) => [0, 4].map((y, j) => ({ id: `P${i}${j}`, x, y, desde: "Cim", hasta: "N1", seccion: "P" }))),
  vigas: [0, 5, 10].map((x, i) => ({ id: `V${i}`, planta: "N1", puntos: [[x, 0], [x, 4]], seccion: "V" })),
  panos: [
    { id: "F1", planta: "N1", contorno: [[0, 0], [5, 0], [5, 4], [0, 4]], direccion: 0, intereje: 0.7, vigueta: { ancho: 0.12, bovedilla: 0.25, capa: 0.05, material: "HA-25" } },
    { id: "F2", planta: "N1", contorno: [[5, 0], [10, 0], [10, 4], [5, 4]], direccion: 0, intereje: 0.7, seccion: "IPE160", capa: 0.05, continuas: false },
  ],
  casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
  cargas: [{ id: "q", tipo: "superficie", caso: "Q", planta: "N1", pano: "F1", q: [0, 0, -2] }, { id: "q2", tipo: "superficie", caso: "Q", planta: "N1", pano: "F2", q: [0, 0, -2] }],
} as unknown as ModeloFisico;

let at: Atendedor;
const pedir = async <T>(p: Pedido): Promise<T> => {
  const r = await at.atender(p);
  if (!r.ok) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return r.valor as T;
};

beforeAll(async () => {
  const wasm = readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm"));
  await iniciarNucleo(wasm);
  at = new Atendedor(sha256(new Uint8Array(wasm)));
  await pedir({ tipo: "abrir", texto: JSON.stringify({ esquema: VERSION_ESQUEMA, modelo: MODELO }) });
  await pedir({ tipo: "calcular" });
});

describe("las viguetas en Comprobación", () => {
  it("salen en Vigas: las de hormigón sin armado, y las metálicas con su perfil", async () => {
    const d = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "vigas" });
    const x = d.partes.filter((p) => p.pieza.startsWith("F"));
    expect(x.map((p) => [p.clave, p.origen, p.seccion])).toEqual([
      ["F1/viguetas", "sin-armado", "25+5"],
      ["F2/viguetas", "acero", "IPE160"],
    ]);
    expect(x[1]).toMatchObject({ texto: "IPE 160 · S275", pendientes: [] });
    expect(x[1]!.aprovechamiento!).toBeGreaterThan(0.1);
    expect(d.resumen.piezas).toBe(5);
  });

  it("«Proponer» arma las de hormigón, y su tabla, su ficha y la planta salen con lo propuesto", async () => {
    const r = await pedir<DatosArmar>({ tipo: "armar", tipos: ["vigas"] });
    expect(Object.keys(r.armado.viguetas!)).toEqual(["F1"]);
    expect(r.resumen.vigas).toMatchObject({ partes: 4, propuestas: 4, sinPropuesta: 0 });
    const d = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "vigas", armado: r.armado });
    const p = d.partes.find((y) => y.pieza === "F1")!;
    const directo = comprobarViguetas(consultasDe(MODELO), { armado: r.armado.viguetas!, ids: ["F1"], filas: true });
    if (!directo.valido) throw new Error();
    expect(p).toMatchObject({ origen: "proyecto", cumple: true, texto: directo.valor.panos[0]!.texto });
    expect(p.aprovechamiento!).toBeCloseTo(directo.valor.panos[0]!.aprovechamiento!, 9);
    const f = await pedir<FichaComprobacion>({ tipo: "comprobacion", de: "vigas", clave: "F1/viguetas", armado: r.armado });
    expect(f.armado).toEqual({ tipo: "viguetas", armado: r.armado.viguetas!.F1 });
    expect(f.geometria).toMatchObject({ tipo: "viguetas", seccion: { bf: 700, bw: 120 } });
    expect(f.filas.map((y) => y.id).sort()).toEqual(directo.valor.panos[0]!.filas!.map((y) => y.id).sort());
    // «Sólo lo que falta» la conserva, y con sólo el forjado no se tocan las vigas
    const otra = await pedir<DatosArmar>({ tipo: "armar", tipos: ["vigas"], ids: ["F1"], soloSinArmado: true, armado: r.armado });
    expect(otra.armado).toEqual(r.armado);
    // El formulario lee y escribe ese armado
    const parte = { pieza: "F1", clave: "F1/viguetas", armado: f.armado };
    expect(leerArmado(r.armado, "vigas", parte)).toEqual(r.armado.viguetas!.F1);
    const grupos = gruposArmado(f.armado);
    const nuevo = armadoDeBorrador(r.armado.viguetas!.F1, grupos, { ...borradorArmado(r.armado.viguetas!.F1, grupos), "montaje.n": "2", "montaje.diametro": "8" });
    if (!nuevo.ok) throw new Error(nuevo.error);
    expect(ponerArmado(r.armado, "vigas", parte, nuevo.armado).viguetas!.F1!.montaje).toEqual({ n: 2, diametro: 8 });
    expect(ponerArmado(r.armado, "vigas", parte, null).viguetas).toBeUndefined();
  });
});

describe("una chapa colaborante en Comprobación (UN4)", () => {
  it("se propone, y su ficha, su formulario y la planta salen con los números de fem", async () => {
    const modelo = { ...MODELO, panos: [{ ...MODELO.panos![0]!, vigueta: undefined, intereje: 1, chapa: { perfil: "MT-76", espesor: 1.2, canto: 0.2, material: "HA-25" } }, MODELO.panos![1]!].map((p) => JSON.parse(JSON.stringify(p))) } as ModeloFisico;
    const otro = new Atendedor("x");
    const pide = async <T>(p: Pedido): Promise<T> => {
      const r = await otro.atender(p);
      if (!r.ok) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
      return r.valor as T;
    };
    await pide({ tipo: "abrir", texto: JSON.stringify({ esquema: VERSION_ESQUEMA, modelo }) });
    await pide({ tipo: "calcular" });
    const r = await pide<DatosArmar>({ tipo: "armar", tipos: ["vigas"], ids: ["F1"] });
    const directo = comprobarViguetas(consultasDe(modelo), { proponer: true, ids: ["F1"], filas: true });
    if (!directo.valido) throw new Error();
    const suyo = directo.valor.panos[0]!;
    expect(suyo.pendientes).toEqual([]);
    expect(suyo.cumple).toBe(true);
    const f = await pide<FichaComprobacion>({ tipo: "comprobacion", de: "vigas", clave: "F1/viguetas", armado: r.armado });
    expect(f).toMatchObject({ cumple: true, seccion: "MT-76/1,2 · 20 cm", texto: suyo.texto, geometria: { tipo: "chapas", h: 200, perfil: "MT-76" } });
    expect(f.aprovechamiento!).toBeCloseTo(suyo.aprovechamiento!, 9);
    const parte = { pieza: "F1", clave: "F1/viguetas", armado: f.armado };
    expect(leerArmado(r.armado, "vigas", parte)).toEqual(r.armado.chapas!.F1);
    const grupos = gruposArmado(f.armado);
    const nuevo = armadoDeBorrador(r.armado.chapas!.F1, grupos, { ...borradorArmado(r.armado.chapas!.F1, grupos), puntales: "2" });
    if (!nuevo.ok) throw new Error(nuevo.error);
    expect(ponerArmado(r.armado, "vigas", parte, nuevo.armado).chapas!.F1!.puntales).toBe(2);
    expect(ponerArmado(r.armado, "vigas", parte, null).chapas).toBeUndefined();
    // El sólido, una losa del canto total
    const zs = piezasSolido(modelo).piezas.find((y) => y.id === "F1")!.caras.flatMap((c) => c.p.map((q) => q[2]!));
    expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(0.2, 9);
  });
});

describe("el sólido", () => {
  it("la capa arriba y las viguetas debajo: 30 cm en el de 25+5; 21 en el IPE 160 con 5 de capa", () => {
    const z = (id: string) => {
      const p = piezasSolido(MODELO).piezas.find((y) => y.id === id)!;
      const zs = p.caras.flatMap((c) => c.p.map((q) => q[2]!));
      return [Math.max(...zs), Math.min(...zs)];
    };
    const [a, b] = [z("F1"), z("F2")];
    expect(a[0]).toBeCloseTo(3, 9);
    expect(a[1]).toBeCloseTo(2.7, 9);
    expect(b[0]).toBeCloseTo(3, 9);
    expect(b[1]).toBeCloseTo(2.79, 9);
  });
});
