/**
 * Fase ZT en la app (`docs/fem3d/comprobaciones.md` §8.43): la sesión del worker calcula el modelo con
 * la cimentación en el cálculo (el mismo que la CLI, con su huella), dibuja el del fichero, dice en su
 * estado que va y con qué balasto, da las losas de las zapatas para «σ terreno», y la ficha de la
 * zapata en Comprobación lleva la presión del cálculo. La app reabre el proyecto cuando cambia la
 * opción o las medidas de una zapata o de una viga de cimentación (`claveCimentacionCalculo`), y no
 * cuando cambia sólo el armado.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { MODELOS_ZT2 } from "../../validacion/zt/modelos.ts";
import { OBRA_CORRIDA } from "../../validacion/mu/modelosCorrida.ts";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import { claveCimentacionCalculo, modeloCalculo } from "../agente/cimentacionCalculo.ts";
import { VERSION_ESQUEMA } from "../agente/proyecto.ts";
import { compilar } from "../compilador/compilar.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { sha256 } from "../compilador/huella.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { Atendedor } from "./atender.ts";
import type { DatosComprobaciones, FichaComprobacion } from "./comprobaciones.ts";
import type { Pedido } from "./protocolo.ts";
import type { EstadoSesion } from "./sesion.ts";

const MODELO: ModeloFisico = {
  plantas: [
    { id: "P1", altura: null },
    { id: "C", altura: 3 },
  ],
  materiales: [{ id: "HA-25", tipo: "hormigon", fck: 25 }],
  secciones: [
    { id: "p30", material: "HA-25", forma: "rectangular", b: 0.3, h: 0.3 },
    { id: "v30", material: "HA-25", forma: "rectangular", b: 0.3, h: 0.5 },
  ],
  pilares: [
    { id: "A", x: 0, y: 0, desde: "C", hasta: "P1", seccion: "p30" },
    { id: "B", x: 5, y: 0, desde: "C", hasta: "P1", seccion: "p30" },
  ],
  vigas: [{ id: "V1", planta: "P1", puntos: [[0, 0], [5, 0]], seccion: "v30" }],
  casos: [
    { id: "G", pesoPropio: true, accion: { tipo: "G" } },
    { id: "Q", accion: { tipo: "Q", psi: "uso-A" } },
  ],
  cargas: [
    { tipo: "puntual", id: "FA", caso: "G", planta: "P1", x: 0, y: 0, F: [0, 0, -400] },
    { tipo: "puntual", id: "FB", caso: "G", planta: "P1", x: 5, y: 0, F: [0, 0, -600] },
    { tipo: "puntual", id: "QA", caso: "Q", planta: "P1", x: 0, y: 0, F: [0, 0, -100] },
  ],
};
const PAR = { x: { diametro: 16, separacion: 200 }, y: { diametro: 16, separacion: 200 } };
const ARMADO: ArmadoProyecto = {
  cimentacionEnCalculo: { balasto: 30000 },
  zapatas: { A: { B: 1.6, L: 1.6, h: 0.6, linderos: ["-x"], centradoras: ["B"], inferior: PAR }, B: { B: 2, L: 2, h: 0.6, inferior: PAR } },
  vigasCimentacion: { VC1: { de: "A", a: "B", b: 0.4, h: 0.6, armado: { inferior: { n: 3, diametro: 16 }, superior: { n: 4, diametro: 20 }, cercos: { diametro: 8, separacion: 150 } } } },
};
const OBRA = { terreno: { tensionAdmisible: 300 } };

let at: Atendedor;
const pedir = async <T,>(p: Pedido): Promise<T> => {
  const r = await at.atender(p);
  if (!r.ok) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return r.valor as T;
};

beforeAll(async () => {
  const wasm = readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm"));
  await iniciarNucleo(wasm);
  at = new Atendedor(sha256(new Uint8Array(wasm)));
});

describe("ZT en la sesión de la app", () => {
  it("calcula el modelo con la cimentación (la huella de la CLI), lo dice en su estado y la zapata lleva la presión del cálculo", async () => {
    await pedir({ tipo: "abrir", texto: JSON.stringify({ esquema: VERSION_ESQUEMA, modelo: MODELO, obra: OBRA, armado: ARMADO }), diferir: true });
    const e0 = await pedir<EstadoSesion>({ tipo: "estado" });
    const mc = modeloCalculo({ modelo: MODELO, armado: ARMADO, obra: OBRA });
    const c = compilar(mc.modelo);
    expect(e0.huella).toBe(c.huella);
    expect(e0.cimentacionEnCalculo).toEqual({ balasto: 30000, zapatas: 2, vigas: 1, combinadas: [], muros: [] });
    expect(e0.cimentacion).toEqual([
      { losa: "Z-A", planta: "C", zapata: "A" },
      { losa: "Z-B", planta: "C", zapata: "B" },
    ]);
    expect(e0.diagnosticos.some((d) => d.codigo === "cimentacion-calculo/hipotesis")).toBe(true);
    // Sin los avisos de pp nulo de las zapatas
    expect(e0.diagnosticos.some((d) => d.codigo === "forjado/pp-nulo" || d.codigo === "sensatez/pp")).toBe(false);
    await pedir({ tipo: "calcular" });
    // La zapata de A: su presión del cálculo, en sus datos
    const t = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "zapatas", armado: ARMADO, obraZapatas: { terreno: OBRA.terreno } });
    const clave = t.partes.find((x) => x.pieza === "A")!.clave;
    const f = await pedir<FichaComprobacion[] | FichaComprobacion>({ tipo: "comprobacion", de: "zapatas", clave, armado: ARMADO, obraZapatas: { terreno: OBRA.terreno } });
    const fichas = Array.isArray(f) ? f : [f];
    const datos = fichas.flatMap((x) => x.datos);
    expect(datos.find((d) => d.nombre === "En el cálculo")?.valor).toContain("Z-A");
    expect(datos.find((d) => d.nombre === "Presión del cálculo, máxima")?.valor).toBeGreaterThan(0);
    // σ terreno: cada zapata, con el peso suyo y de sus tierras aparte (no está en σ: su losa va sin peso)
    const dl = await pedir<{ terreno?: { losa: string; zapata?: { pilar: string; peso: number } }[] }>({ tipo: "losas", planta: "C", campo: "sigma", combinaciones: { tipo: "defecto" } } as unknown as Pedido);
    expect(dl.terreno?.map((x) => [x.losa, x.zapata?.pilar, x.zapata?.peso])).toEqual([
      ["Z-A", "A", 25 * 0.6],
      ["Z-B", "B", 25 * 0.6],
    ]);
    // Lo que la cimentación ha metido se puede mirar, aunque no sea del fichero
    const o = await pedir<{ tipo: string }>({ tipo: "objeto", id: "C-VC1" });
    expect(o.tipo).toBe("viga");
    // y sus esfuerzos, en Diagramas
    const dv = await pedir<{ id: string; vanos?: unknown[] }>({ tipo: "viga", id: "C-VC1", esfuerzo: "My", combinaciones: { tipo: "defecto" } } as unknown as Pedido);
    expect(dv.id).toBe("C-VC1");
  }, 120_000);

  it("ZT2: las corridas, sus centradoras y las combinadas, también en el estado y en sus fichas", async () => {
    const obra = OBRA_CORRIDA;
    for (const [nombre, estado] of [
      ["medianera-centradoras", { zapatas: 3, vigas: 2, combinadas: [], muros: ["M"] }],
      ["medianera-combinada", { zapatas: 1, vigas: 0, combinadas: ["ZC1"], muros: ["M"] }],
    ] as const) {
      const x = MODELOS_ZT2[nombre]!();
      const armado = { ...x.armado, cimentacionEnCalculo: { balasto: 20000 } };
      await pedir({ tipo: "abrir", texto: JSON.stringify({ esquema: VERSION_ESQUEMA, modelo: x.modelo, obra, armado }) });
      const e = await pedir<EstadoSesion>({ tipo: "estado" });
      expect(e.cimentacionEnCalculo).toEqual({ balasto: 20000, ...estado });
      if (nombre === "medianera-combinada") expect(e.cimentacion.find((c) => c.losa === "ZC-ZC1")?.zapata).toBe("P2, P3");
      await pedir({ tipo: "calcular" });
      const o = { armado, obraZapatas: { terreno: obra.terreno } };
      const t = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "zapatas", ...o });
      for (const clave of ["ZK:M", ...(nombre === "medianera-combinada" ? ["ZC:ZC1"] : [])]) {
        expect(t.partes.map((p) => p.clave)).toContain(clave);
        const f = await pedir<FichaComprobacion[] | FichaComprobacion>({ tipo: "comprobacion", de: "zapatas", clave, ...o });
        const datos = (Array.isArray(f) ? f : [f]).filter((y) => y.clave === clave).flatMap((y) => y.datos);
        expect(datos.find((d) => d.nombre === "En el cálculo")?.valor).toContain(clave === "ZK:M" ? "muelles bajo la base del muro M" : "losa ZC-ZC1");
        expect(datos.find((d) => d.nombre === "Presión del cálculo, máxima")?.valor).toBeGreaterThan(0);
      }
      // σ terreno: las losas de las aisladas y de la combinada, y la nota de la corrida, que no es una losa
      const dl = await pedir<{ terreno?: { losa: string; zapata?: { pilar: string } }[] }>({ tipo: "losas", planta: "N0", campo: "sigma", combinaciones: { tipo: "defecto" } } as unknown as Pedido);
      if (nombre === "medianera-combinada") expect(dl.terreno?.map((y) => [y.losa, y.zapata?.pilar])).toEqual([["Z-P1", "P1"], ["ZC-ZC1", "P2, P3"]]);
      expect(JSON.stringify(dl)).toContain("La zapata corrida de M va en el cálculo");
    }
  }, 120_000);

  it("sin la opción, lo de siempre: sin zapatas en el cálculo", async () => {
    const { cimentacionEnCalculo: _, ...sin } = ARMADO;
    await pedir({ tipo: "abrir", texto: JSON.stringify({ esquema: VERSION_ESQUEMA, modelo: MODELO, obra: OBRA, armado: sin }), diferir: true });
    const e = await pedir<EstadoSesion>({ tipo: "estado" });
    expect(e.cimentacionEnCalculo).toBeUndefined();
    expect(e.cimentacion).toEqual([]);
    expect(e.huella).toBe(compilar(MODELO).huella);
  });

  it("la clave del cálculo cambia con la opción, el balasto y las medidas; no con el armado", () => {
    const k = claveCimentacionCalculo(ARMADO);
    const { cimentacionEnCalculo: _, ...sin } = ARMADO;
    expect(claveCimentacionCalculo(sin)).toBe("");
    expect(k).not.toBe("");
    expect(claveCimentacionCalculo({ ...ARMADO, cimentacionEnCalculo: { balasto: 40000 } })).not.toBe(k);
    expect(claveCimentacionCalculo({ ...ARMADO, zapatas: { ...ARMADO.zapatas, B: { ...ARMADO.zapatas!.B!, B: 2.2 } } })).not.toBe(k);
    expect(claveCimentacionCalculo({ ...ARMADO, vigasCimentacion: { VC1: { ...ARMADO.vigasCimentacion!.VC1!, h: 0.7 } } })).not.toBe(k);
    // La parrilla de una zapata o el armado de una viga no entran en el cálculo
    expect(claveCimentacionCalculo({ ...ARMADO, zapatas: { ...ARMADO.zapatas, B: { ...ARMADO.zapatas!.B!, inferior: { x: { diametro: 20, separacion: 150 }, y: { diametro: 20, separacion: 150 } } } } })).toBe(k);
    expect(claveCimentacionCalculo({ ...ARMADO, pilares: {} })).toBe(k);
  });
});
