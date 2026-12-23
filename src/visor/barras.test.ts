/**
 * Fase BN2 (`docs/fem3d/barras.md` §5): las barras entre dos niveles en el dibujo.
 * - Sólido: la sección barrida de extremo a extremo, una superficie cerrada con el volumen A·L (la
 *   circular, con el polígono del área exacta), y en la planta de su extremo alto.
 * - Alámbrico: su eje.
 * - Planta: su proyección en las plantas de sus dos extremos, con la flecha hacia el extremo alto (una
 *   vertical, un círculo).
 * - Alzado: de un extremo al otro, en (u, z), si los dos están cerca del plano; si lo cruza, un círculo.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { pieza } from "../agente/consultas.ts";
import { VERSION_ESQUEMA } from "../agente/proyecto.ts";
import { conjuntoPorDefecto } from "../agente/render/index.ts";
import { sha256 } from "../compilador/huella.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { Atendedor } from "./atender.ts";
import type { ClasesSolido } from "./comprobacionVistas.ts";
import type { DatosComprobaciones } from "./comprobaciones.ts";
import { datosViga } from "./datos.ts";
import type { Pedido } from "./protocolo.ts";
import type { Solido } from "./solido.ts";
import { Sesion } from "./sesion.ts";
import { vistaAlzado } from "../agente/render/alzado.ts";
import type { Primitiva } from "../agente/render/escena.ts";
import { vistaModelo } from "../agente/render/modelo.ts";
import { puntosBarra } from "../compilador/barras.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { cubiertaParYNudillo, porticoAcero, porticoArriostrado } from "../pruebas/barras.ts";
import { alambrico } from "./alambrico.ts";
import { piezasSolido, volumen } from "./solido.ts";

const objeto = (ps: readonly Primitiva[], id: string) => ps.filter((p) => p.tipo !== "texto" && "objeto" in p && p.objeto === id);

describe("BN2: las barras en el sólido y en el alámbrico", () => {
  for (const [nombre, f] of [["arriostrado", porticoArriostrado()], ["acero", porticoAcero()]] as [string, ModeloFisico][]) {
    it(`${nombre}: cada barra, cerrada y con su volumen`, () => {
      const { piezas } = piezasSolido(f);
      for (const b of f.barras!) {
        const p = piezas.find((x) => x.id === b.id)!;
        expect(p.tipo).toBe("barra");
        const [A, B] = puntosBarra(f.plantas, b)!;
        const L = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
        const s = f.secciones.find((x) => x.id === b.seccion)!;
        const area = s.forma === "circular" ? (Math.PI * s.D ** 2) / 4 : s.forma === "general" ? 0.05 ** 2 : 0;
        expect(volumen(p.caras) / (area * L), b.id).toBeCloseTo(1, 11);
        // Cerrada: el volumen no depende del origen
        expect(Math.abs(volumen(p.caras, [7, -3, 11]) - volumen(p.caras)) / volumen(p.caras), b.id).toBeLessThan(1e-11);
        const plantas = f.plantas.map((x) => x.id);
        expect(p.planta).toBe(Math.min(plantas.indexOf(b.inicio.planta), plantas.indexOf(b.fin.planta)));
      }
    });
  }
  it("el alámbrico: su eje, de extremo a extremo", () => {
    const f = porticoArriostrado();
    const a = alambrico(f);
    for (const b of f.barras!) {
      const k = a.objetos.findIndex((o) => o.id === b.id);
      expect(a.objetos[k]!.tipo).toBe("barra");
      const i = [...a.objeto].indexOf(k);
      const seg = Array.from(a.segmentos.subarray(6 * i, 6 * i + 6)).map((v, j) => v + a.origen[j % 3]!);
      const [A, B] = puntosBarra(f.plantas, b)!;
      for (let j = 0; j < 3; j++) {
        expect(seg[j]).toBeCloseTo(A[j]!, 5);
        expect(seg[3 + j]).toBeCloseTo(B[j]!, 5);
      }
    }
  });
});

describe("BN2: las barras en la planta y en el alzado", () => {
  const f = porticoArriostrado();
  it("en planta, en las de sus dos extremos, con la flecha hacia el alto", () => {
    const p1 = vistaModelo(f, "P1", { huella: "x" }).primitivas;
    const pc = vistaModelo(f, "C", { huella: "x" }).primitivas;
    const p2 = vistaModelo(f, "P2", { huella: "x" }).primitivas;
    // X1: de C (0, 0) a P1 (5, 0): en C y en P1, no en P2; la flecha, hacia +X
    for (const ps of [pc, p1]) {
      const [l, fl] = [objeto(ps, "X1").find((p) => p.tipo === "linea"), objeto(ps, "X1").find((p) => p.tipo === "flecha")];
      expect(l?.tipo === "linea" && l.puntos).toEqual([[0, 0], [5, 0]]);
      expect(fl?.tipo === "flecha" && fl.d).toEqual([1, 0]);
    }
    expect(objeto(p2, "X1")).toEqual([]);
    // T1: de P1 (0, 4) a P2 (1,5; 4); en P2 también
    expect(objeto(p2, "T1").some((p) => p.tipo === "linea")).toBe(true);
    // Una vertical: un círculo
    const g: ModeloFisico = { ...f, barras: [{ id: "V", inicio: { planta: "P1", x: 2.5, y: 0 }, fin: { planta: "P2", x: 2.5, y: 0 }, seccion: "t" }] };
    expect(objeto(vistaModelo(g, "P1", { huella: "x" }).primitivas, "V").map((p) => p.tipo)).toEqual(["marca"]);
  });
  it("en el alzado, de extremo a extremo en (u, z); si cruza el plano, un círculo", () => {
    const e = vistaAlzado(f, { desde: [-1, 4], hasta: [6, 4] }, { huella: "x" });
    const t1 = objeto(e.primitivas, "T1");
    expect(t1.length).toBe(1);
    expect(t1[0]!.tipo === "linea" && t1[0]!.puntos).toEqual([[1, 3], [2.5, 6]]);
    // T2 va de (5, 4) en C a (3,5; 3) en P1: cruza el plano y = 3,5 a la mitad
    const c = vistaAlzado(f, { desde: [0, 3.5], hasta: [6, 3.5], profundidad: 0.1 }, { huella: "x" });
    const t2 = objeto(c.primitivas, "T2");
    expect(t2.length).toBe(1);
    expect(t2[0]!.tipo === "marca" && t2[0]!.p).toEqual([4.25, 1.5]);
    // En el analítico no se dibuja el modelo físico
    expect(objeto(vistaAlzado(f, { desde: [-1, 4], hasta: [6, 4] }, { huella: "x" }, { modo: "analitico" }).primitivas, "T1").filter((p) => p.tipo === "linea" && p.estilo === "barra-alzado")).toEqual([]);
  });
});

describe("los extremos de una barra en Diagramas (VS-o)", () => {
  it("son los de «pieza», con sus esfuerzos", async () => {
    const wasm = readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm"));
    await iniciarNucleo(wasm);
    const a = Sesion.abrir(JSON.stringify({ esquema: VERSION_ESQUEMA, modelo: porticoArriostrado() }), sha256(new Uint8Array(wasm)));
    if (!a.valido) throw new Error("no abre");
    const s = a.sesion;
    expect((await s.calcular()).ok).toBe(true);
    const D = { tipo: "defecto" } as const;
    for (const id of ["X1", "T1", "T2"]) {
      const v = datosViga(s, id, "N", D);
      if (!v.valido) throw new Error(JSON.stringify(v.diagnosticos));
      const p = pieza(s.q!, conjuntoPorDefecto(s.q!, s.resumen!, "esfuerzos"), id);
      if (!p.valido) throw new Error("sin pieza");
      expect(v.valor.extremos).toEqual((p.valor as { extremos: unknown }).extremos);
      // cada extremo, con los seis esfuerzos de su punto
      for (const e of Object.values(v.valor.extremos!)) expect(e.esfuerzos).toHaveLength(6);
    }
  }, 120_000);
});

describe("MD3: las barras de una cubierta en Comprobación", () => {
  it("cada barra se elige y se colorea, en planta, en el alzado de su cercha y en el 3D", async () => {
    const wasm = readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm"));
    await iniciarNucleo(wasm);
    const at = new Atendedor(sha256(new Uint8Array(wasm)));
    const pedir = async <T>(p: Pedido): Promise<T> => {
      const r = await at.atender(p);
      if (!r.ok) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
      return r.valor as T;
    };
    const f = cubiertaParYNudillo();
    await pedir({ tipo: "abrir", texto: JSON.stringify({ esquema: VERSION_ESQUEMA, modelo: f }) });
    await pedir({ tipo: "calcular" });
    const tabla = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "vigas" });
    expect(f.barras!.every((b) => tabla.partes.some((p) => p.pieza === b.id))).toBe(true);
    const s = (at as unknown as { sesion: Sesion }).sesion;
    const coloreadas = (ps: readonly Primitiva[]) => new Set(ps.flatMap((p) => (p.tipo === "poligono" && p.relleno && p.estilo === "contorno" && p.objeto ? [p.objeto] : [])));
    for (const dibujo of [undefined, "armado"] as const) {
      const v = { vista: "comprobacion" as const, de: "vigas" as const, ...(dibujo ? { dibujo } : {}) };
      const planta = s.escenaA4("N1", v);
      if (!planta.valido) throw new Error("sin planta");
      for (const b of f.barras!) expect(coloreadas(planta.valor.primitivas).has(b.id), b.id).toBe(true);
      // En el centro de una correa, lejos de las demás, se elige ella
      expect((await pedir<{ objeto: string }>({ tipo: "elegir", fuente: { tipo: "planta", planta: "N1", vista: v }, punto: [1, 4.5], radio: 0.02, elegibles: ["viga", "barra"] })).objeto).toBe("CO10");
    }
    const alzado = s.alzadoA4({ eje: "B" }, undefined, undefined, undefined, undefined, { de: "vigas" });
    if (!alzado.valido) throw new Error("sin alzado");
    const enB = coloreadas(alzado.valor.primitivas);
    expect(["PI2", "PD2", "NU2", "TI2"].every((id) => enB.has(id))).toBe(true);
    expect(enB.has("PI1") || enB.has("CO10")).toBe(false);
    const sol = await pedir<Solido>({ tipo: "solido" });
    const cl = await pedir<ClasesSolido>({ tipo: "comprobacion-solido", de: "vigas" });
    sol.objeto.forEach((o, t) => {
      if (sol.objetos[o]!.tipo === "barra") expect(cl.clase[t]).toBeGreaterThan(0);
      if (sol.objetos[o]!.tipo === "pilar") expect(cl.clase[t]).toBe(0);
    });
  });
});
